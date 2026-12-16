// Layar karyawan: absen, riwayat, izin, dan slip gaji miliknya sendiri.
import { ambil, cari, gantiSandi, idBaru, keluar, pesanGagal, simpan, waktuServer } from './data.js?v=6a7095cd';
import { daftarTanggal, jamDari, rekapKehadiran, rentangShift, shiftPada, sisaHutang, statusHari, tambahHari, tanggalDari } from './gaji.js?v=6a7095cd';
import { $, JENIS_PENGAJUAN, STATUS_PENGAJUAN, dialog, durasi, gambar, geserBulan, html, ikon, isiSlip, isian, kerjakan, kosong, namaBulan, pilihBulan, pilihan, ringkasPengajuan, rp, status, tglHari, tglPanjang, toast } from './ui.js?v=6a7095cd';

const TAB = [['absen', 'Absen', 'fingerprint'], ['riwayat', 'Riwayat', 'calendar-blank'], ['izin', 'Izin', 'paper-plane-tilt'], ['gaji', 'Gaji', 'wallet']];
const LEBAR_FOTO = 320;
const BATAS_AKURASI = 50; // sama dengan kelonggaran di firestore.rules

let app, saya, usaha, pengajuan, tab, bulan, detik, terbuka, nomorGambar = 0;

export const bukaKaryawan = async (el, karyawanId) => {
    app = el;
    saya = await ambil('karyawan', karyawanId);
    usaha = await ambil('perusahaan', saya.perusahaanId);
    await muatPengajuan();
    tab = 'absen';
    bulan = tanggalDari(Date.now()).slice(0, 7);
    gambar(app, html`<div class="hp">
        <header><p>${saya.nama}<small>${saya.jabatan}, ${usaha.nama}</small></p><button type="button" class="tombol-ikon" id="akun" aria-label="Akun">${ikon('user-circle')}</button></header>
        <main></main>
    </div>
    <nav class="menu-bawah" aria-label="Menu">${TAB.map(([id, nama, i]) => html`<button type="button" data-tab="${id}">${ikon(i)}${nama}</button>`)}</nav>`);
    $('#akun').addEventListener('click', dialogAkun);
    $('.menu-bawah').addEventListener('click', (e) => {
        const tombol = e.target.closest('[data-tab]');
        if (tombol) { tab = tombol.dataset.tab; tampil(); }
    });
    $('main', app).addEventListener('click', tekan);
    await tampil();
};

const muatPengajuan = async () => {
    pengajuan = (await cari('pengajuan', ['karyawanId', '==', saya.id])).sort((a, b) => (a.mulai < b.mulai ? 1 : -1));
};
const muatAbsensi = (b) => cari('absensi', ['karyawanId', '==', saya.id], ['bulan', '==', b]);

const tampil = async () => {
    const nomor = ++nomorGambar;
    clearInterval(detik);
    app.querySelectorAll('[data-tab]').forEach((t) => (t.dataset.tab === tab ? t.setAttribute('aria-current', 'page') : t.removeAttribute('aria-current')));
    const main = $('main', app);
    gambar(main, html`<p class="memuat">Memuat...</p>`);
    try {
        const isi = await { absen: layarAbsen, riwayat: layarRiwayat, izin: layarIzin, gaji: layarGaji }[tab]();
        if (nomor !== nomorGambar) return; // sudah pindah layar selagi memuat
        gambar(main, isi);
        if (tab === 'absen') {
            const jam = () => { if ($('.jam', main)) $('.jam', main).textContent = jamDari(Date.now()); };
            jam();
            detik = setInterval(jam, 1000);
        }
    } catch (error) {
        if (nomor === nomorGambar) gambar(main, html`${kosong('Data belum bisa dimuat', pesanGagal(error))}<p style="text-align:center;margin-top:16px"><button class="tombol" data-aksi="ulang">Coba lagi</button></p>`);
    }
};

// ---------- Absen ----------
const layarAbsen = async () => {
    const sekarang = Date.now(), hariIni = tanggalDari(sekarang), kemarin = tambahHari(hariIni, -1);
    const [absenIni, absenKemarin] = await Promise.all([hariIni, kemarin].map((t) => cariAbsen(t)));
    // Shift malam: absen kemarin masih terbuka sampai 5 jam setelah shift selesai
    const shiftKemarin = shiftPada(saya, usaha, kemarin);
    const masihKemarin = !absenIni && absenKemarin && !absenKemarin.pulang && shiftKemarin && sekarang < rentangShift(kemarin, shiftKemarin).pulang + 5 * 36e5;
    const tanggal = masihKemarin ? kemarin : hariIni;
    const absen = masihKemarin ? absenKemarin : absenIni;
    terbuka = { tanggal, jenis: absen ? 'pulang' : 'masuk' };
    const s = statusHari({ karyawan: saya, perusahaan: usaha, tanggal, absen, pengajuan, sekarang });
    const jadwal = s.shift ? `${s.shift.nama}, ${s.shift.masuk} – ${s.shift.pulang}` : 'Tidak ada jadwal';
    const keterangan = { libur: s.keterangan ? `Libur: ${s.keterangan}` : 'Hari ini libur', cuti: 'Kamu sedang cuti', sakit: 'Izin sakit disetujui', izin: 'Izin disetujui' }[s.kode];

    return html`<section class="absen">
        <p class="redup">${tglPanjang(tanggal)}</p>
        <p class="jam" aria-hidden="true">${jamDari(sekarang)}</p>
        <p>${keterangan ?? jadwal}</p>
        ${absen?.pulang
            ? html`<button class="tombol-absen" disabled>Absen hari ini selesai</button>`
            : html`<button class="tombol-absen" data-aksi="absen">Absen ${terbuka.jenis}</button>`}
    </section>
    ${absen && html`<div class="catatan-absen">
        <div><small>Masuk</small><strong>${jamDari(absen.masuk)}</strong>${status(s)}</div>
        <div><small>Pulang</small><strong>${absen.pulang ? jamDari(absen.pulang) : '–'}</strong>${s.menitPulangCepat > 0 && html`<span class="status jingga">${durasi(s.menitPulangCepat)} lebih awal</span>`}</div>
    </div>`}`;
};
// Dicari lewat query karena aturan menolak membaca dokumen yang belum ada
const cariAbsen = async (tanggal) => (await cari('absensi', ['karyawanId', '==', saya.id], ['tanggal', '==', tanggal]))[0];

const jarakMeter = (a, b) => {
    const rad = Math.PI / 180;
    const h = Math.sin((b.lat - a.lat) * rad / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin((b.lng - a.lng) * rad / 2) ** 2;
    return 2 * 6371e3 * Math.asin(Math.sqrt(h));
};

const dialogAbsen = () => {
    const { tanggal, jenis } = terbuka;
    let kamera, pantau, lokasi, siap = false, ditutup = false;
    const el = dialog({
        judul: `Absen ${jenis}`,
        tombol: 'Ambil foto dan kirim',
        isi: html`<div class="kamera"><video autoplay playsinline muted aria-label="Kamera depan"></video></div>
            <p id="info-kamera" class="ket">Menyalakan kamera...</p>
            <p id="info-lokasi">Mencari lokasi...</p>`,
        tutup: () => {
            ditutup = true;
            kamera?.getTracks().forEach((t) => t.stop());
            if (pantau !== undefined) navigator.geolocation.clearWatch(pantau);
        },
        simpan: async () => {
            const video = $('video', el);
            const kanvas = document.createElement('canvas');
            kanvas.width = LEBAR_FOTO;
            kanvas.height = Math.round(LEBAR_FOTO * video.videoHeight / video.videoWidth);
            kanvas.getContext('2d').drawImage(video, 0, 0, kanvas.width, kanvas.height);
            const id = `${saya.id}_${tanggal}`;
            const data = jenis === 'masuk'
                ? { karyawanId: saya.id, tanggal, bulan: tanggal.slice(0, 7), masuk: waktuServer(), lokasiMasuk: lokasi }
                : { pulang: waktuServer(), lokasiPulang: lokasi };
            const lambat = setTimeout(() => toast('Sinyal lemah. Biarkan layar ini terbuka sampai absen terkirim.'), 8000);
            try {
                await simpan(['absensi', id, data], ['foto', `${id}_${jenis}`, { karyawanId: saya.id, gambar: kanvas.toDataURL('image/jpeg', 0.6) }]);
            } catch (error) {
                throw error.code === 'permission-denied' ? new Error('Absen ditolak. Pastikan tanggal dan jam HP sudah benar, lalu coba lagi.') : error;
            } finally { clearTimeout(lambat); }
            toast(`Absen ${jenis} tercatat`);
            tampil();
        },
    });
    const kirim = $('[type=submit]', el);
    const periksa = () => { kirim.disabled = !(siap && lokasi && lokasi.jarak <= usaha.radius + BATAS_AKURASI); };
    periksa();

    (async () => {
        try {
            kamera = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 640 } } });
            if (ditutup) return kamera.getTracks().forEach((t) => t.stop());
            const video = $('video', el);
            video.srcObject = kamera;
            await video.play();
            siap = true;
            $('#info-kamera', el).textContent = 'Pastikan wajahmu terlihat jelas.';
        } catch {
            $('#info-kamera', el).textContent = 'Kamera tidak bisa dipakai. Izinkan kamera di pengaturan browser, lalu buka lagi.';
        }
        periksa();
    })();

    const infoLokasi = $('#info-lokasi', el);
    if (!navigator.geolocation) return void (infoLokasi.textContent = 'HP ini tidak mendukung lokasi.');
    pantau = navigator.geolocation.watchPosition(({ coords }) => {
        const mentah = jarakMeter({ lat: coords.latitude, lng: coords.longitude }, usaha);
        // Jarak dikurangi ketidakpastian GPS, paling banyak 50 meter
        const jarak = Math.floor(mentah), akurasi = Math.round(coords.accuracy);
        lokasi = mentah - Math.min(akurasi, BATAS_AKURASI) <= usaha.radius ? { lat: coords.latitude, lng: coords.longitude, jarak, akurasi } : null;
        gambar(infoLokasi, lokasi
            ? html`<span class="status hijau">${ikon('map-pin')} Di ${usaha.nama}, ${jarak} meter dari titik absen</span>`
            : html`<span class="status merah">${ikon('map-pin')} Kamu ${jarak.toLocaleString('id-ID')} meter dari ${usaha.nama}. Absen bisa dilakukan dalam ${usaha.radius} meter.</span>`);
        periksa();
    }, (error) => {
        infoLokasi.textContent = error.code === 1 ? 'Lokasi belum diizinkan. Izinkan lokasi di pengaturan browser, lalu buka lagi.' : 'Lokasi belum ditemukan. Nyalakan GPS atau pindah ke tempat terbuka.';
    }, { enableHighAccuracy: true, maximumAge: 10000 });
};

// ---------- Riwayat ----------
const layarRiwayat = async () => {
    const sekarang = Date.now(), hariIni = tanggalDari(sekarang);
    const akhirBulan = tambahHari(`${geserBulan(bulan, 1)}-01`, -1);
    const akhir = akhirBulan < hariIni ? akhirBulan : hariIni;
    const { rekap, hari } = rekapKehadiran({ karyawan: saya, perusahaan: usaha, absensi: await muatAbsensi(bulan), pengajuan, awal: `${bulan}-01`, akhir, sekarang });
    const tampak = hari.filter((h) => h.kode !== 'luar').reverse();
    const bagian = [`${rekap.hadir} hari masuk`, rekap.telat && `${rekap.telat} kali telat`, rekap.alpa && `${rekap.alpa} hari tanpa kabar`, rekap.sakit + rekap.izin + rekap.cuti && `${rekap.sakit + rekap.izin + rekap.cuti} hari izin, sakit, atau cuti`].filter(Boolean);
    return html`<div class="kepala"><h1>Riwayat</h1>${pilihBulan(bulan)}</div>
        ${tampak.length ? html`<p class="ringkas">${bagian.join(', ')}.</p>
        <ul class="daftar">${tampak.map((h) => html`<li class="baris">
            <div><strong>${tglHari(h.tanggal)}</strong>${status(h)}${h.lupaPulang && html`<small>Absen pulang tidak tercatat. Lapor ke HR.</small>`}${h.absen?.koreksi && html`<small>Dikoreksi HR: ${h.absen.koreksi.alasan}</small>`}</div>
            ${h.absen && html`<div class="kanan">${jamDari(h.absen.masuk)} – ${h.absen.pulang ? jamDari(h.absen.pulang) : '...'}</div>`}
        </li>`)}</ul>` : kosong('Belum ada catatan', `Absen bulan ${namaBulan(bulan)} akan muncul di sini.`)}`;
};

// ---------- Izin ----------
const hariKerja = (p) => daftarTanggal(p.mulai, p.selesai).filter((t) => shiftPada(saya, usaha, t) && !(usaha.libur ?? []).some((l) => l.tanggal === t)).length;
const sisaCuti = () => {
    const tahun = tanggalDari(Date.now()).slice(0, 4);
    return (saya.jatahCuti ?? 0) - pengajuan.filter((p) => p.jenis === 'cuti' && p.status === 'disetujui' && p.mulai.startsWith(tahun)).reduce((t, p) => t + hariKerja(p), 0);
};
const layarIzin = async () => {
    await muatPengajuan();
    return html`<div class="kepala"><h1>Izin dan lembur</h1><button class="tombol utama" data-aksi="ajukan">${ikon('plus')}Ajukan</button></div>
        <p class="ringkas">Sisa cuti tahun ini ${sisaCuti()} hari.</p>
        ${pengajuan.length ? html`<ul class="daftar">${pengajuan.map((p) => html`<li class="baris">
            <div><strong>${JENIS_PENGAJUAN[p.jenis]}</strong><small>${ringkasPengajuan(p)}</small><small>${p.alasan}</small>${p.balasan && html`<small>HR: ${p.balasan}</small>`}</div>
            <div class="kanan"><span class="status ${STATUS_PENGAJUAN[p.status][0]}">${STATUS_PENGAJUAN[p.status][1]}</span>${p.status === 'menunggu' && html`<br><button class="tautan" data-aksi="batal-pengajuan" data-id="${p.id}">Batalkan</button>`}</div>
        </li>`)}</ul>` : kosong('Belum ada pengajuan', 'Sakit, izin, cuti, dan lembur diajukan dari sini, lalu dijawab HR.')}`;
};
const dialogAjukan = () => {
    const hariIni = tanggalDari(Date.now());
    const el = dialog({
        judul: 'Ajukan izin atau lembur',
        tombol: 'Kirim ke HR',
        isi: html`${pilihan('jenis', 'Jenis', Object.entries(JENIS_PENGAJUAN))}
            <div class="berdampingan">${isian('mulai', 'Mulai', { jenis: 'date', nilai: hariIni, atribut: 'required' })}<div data-bukan-lembur>${isian('selesai', 'Sampai', { jenis: 'date', nilai: hariIni, atribut: 'required' })}</div>
            <div data-lembur hidden>${isian('jam', 'Lama lembur (jam)', { jenis: 'number', nilai: 1, atribut: 'min="0.5" max="12" step="0.5" required inputmode="decimal"' })}</div></div>
            <div class="kolom"><label for="f-alasan">Alasan</label><textarea id="f-alasan" name="alasan" rows="3" maxlength="300" required data-salah="tulis alasannya dulu."></textarea></div>`,
        pasang: (d) => $('#f-jenis', d).addEventListener('change', (e) => {
            const lembur = e.target.value === 'lembur';
            $('[data-lembur]', d).hidden = !lembur;
            $('[data-bukan-lembur]', d).hidden = lembur;
            $('label[for=f-mulai]', d).textContent = lembur ? 'Tanggal' : 'Mulai';
        }),
        simpan: async ({ jenis, mulai, selesai, jam, alasan }) => {
            const lembur = jenis === 'lembur';
            const data = { karyawanId: saya.id, jenis, mulai, selesai: lembur ? mulai : selesai, ...(lembur && { jam: Number(jam) }), alasan: alasan.trim(), status: 'menunggu', dibuat: waktuServer() };
            if (data.selesai < data.mulai) throw new Error('Tanggal "Sampai" lebih awal dari "Mulai".');
            if (daftarTanggal(data.mulai, data.selesai).length > 100) throw new Error('Pengajuan paling lama 100 hari.');
            if (pengajuan.some((p) => p.status !== 'ditolak' && (p.jenis === 'lembur') === lembur && p.mulai <= data.selesai && p.selesai >= data.mulai)) throw new Error('Sudah ada pengajuan di tanggal itu.');
            if (jenis === 'cuti' && hariKerja(data) > sisaCuti()) throw new Error(`Sisa cuti kamu ${sisaCuti()} hari, yang diajukan ${hariKerja(data)} hari.`);
            await simpan(['pengajuan', idBaru('pengajuan'), data]);
            toast('Pengajuan terkirim ke HR');
            tampil();
        },
    });
    return el;
};

// ---------- Gaji ----------
let slip = [];
const layarGaji = async () => {
    const [daftarSlip, hutang] = await Promise.all([cari('slip', ['karyawanId', '==', saya.id]), cari('hutang', ['karyawanId', '==', saya.id])]);
    slip = daftarSlip.sort((a, b) => (a.bulan < b.bulan ? 1 : -1));
    const aktif = hutang.filter((h) => sisaHutang(h) > 0);
    return html`<div class="kepala"><h1>Slip gaji</h1></div>
        ${slip.length ? html`<ul class="daftar">${slip.map((s) => html`<li><button class="baris" data-aksi="slip" data-id="${s.id}"><span><strong>${namaBulan(s.bulan)}</strong></span><span class="kanan">${rp(s.bersih)}</span>${ikon('caret-right')}</button></li>`)}</ul>`
        : kosong('Belum ada slip', 'Slip muncul di sini setelah HR menyelesaikan gaji bulan itu.')}
        ${aktif.length > 0 && html`<section class="bagian"><h2>Hutang</h2><ul class="daftar">${aktif.map((h) => html`<li class="baris"><div><strong>${h.keterangan}</strong><small>Dipotong ${rp(h.cicilan)} per bulan</small></div><div class="kanan"><small>Sisa</small>${rp(sisaHutang(h))}</div></li>`)}</ul></section>`}`;
};

const dialogAkun = () => dialog({
    judul: saya.nama,
    isi: html`<p>${saya.jabatan}, ${usaha.nama}<br><span class="redup">${saya.hp}</span></p><div class="aksi-dialog"><button type="button" class="tombol" id="ganti-pin">Ganti PIN</button><button type="button" class="tombol" id="keluar">Keluar</button></div>`,
    pasang: (d) => {
        $('#keluar', d).addEventListener('click', (e) => kerjakan(e.currentTarget, keluar));
        $('#ganti-pin', d).addEventListener('click', () => {
            d.close();
            const pin = 'required inputmode="numeric" pattern="[0-9]{6,}" data-salah="minimal 6 angka."';
            dialog({
                judul: 'Ganti PIN',
                isi: html`${isian('lama', 'PIN sekarang', { jenis: 'password', atribut: 'required autocomplete="current-password" inputmode="numeric"' })}${isian('baru', 'PIN baru', { jenis: 'password', atribut: `${pin} autocomplete="new-password"`, ket: 'Minimal 6 angka' })}${isian('ulang', 'Ulangi PIN baru', { jenis: 'password', atribut: `${pin} autocomplete="new-password"` })}`,
                simpan: async ({ lama, baru, ulang }) => {
                    if (baru !== ulang) throw new Error('PIN baru dan ulangannya berbeda.');
                    await gantiSandi(lama, baru).catch((error) => { throw error.code === 'auth/invalid-credential' ? new Error('PIN sekarang salah.') : error; });
                    toast('PIN sudah diganti');
                },
            });
        });
    },
});

const tekan = (e) => {
    const geser = e.target.closest('[data-bulan]');
    if (geser) {
        const baru = geserBulan(bulan, Number(geser.dataset.bulan));
        if (baru <= tanggalDari(Date.now()).slice(0, 7)) { bulan = baru; tampil(); }
        return;
    }
    const tombol = e.target.closest('[data-aksi]');
    if (!tombol) return;
    const { aksi, id } = tombol.dataset;
    if (aksi === 'ulang') tampil();
    if (aksi === 'absen') dialogAbsen();
    if (aksi === 'ajukan') dialogAjukan();
    if (aksi === 'batal-pengajuan') kerjakan(tombol, async () => { await simpan(['pengajuan', id, null]); toast('Pengajuan dibatalkan'); tampil(); });
    if (aksi === 'slip') dialog({
        judul: 'Slip gaji',
        isi: html`${isiSlip(slip.find((s) => s.id === id))}<div class="aksi-dialog"><button type="button" class="tombol" onclick="print()">${ikon('printer')}Cetak atau simpan PDF</button></div>`,
    });
};
