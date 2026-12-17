// Layar karyawan: absen, riwayat, izin, dan slip gaji miliknya sendiri.
import { ambil, cari, gantiSandi, idBaru, keluar, pesanGagal, simpan, waktuServer } from './data.js?v=d0d77517';
import { daftarTanggal, hariKe, hariKerja, jamDari, lokasiUsaha, rekapKehadiran, rentangShift, shiftPada, sisaCuti, sisaHutang, statusHari, susunPengajuan, tambahHari, tanggalDari } from './gaji.js?v=d0d77517';
import { jawabPengajuan } from './pengajuan.js?v=d0d77517';
import { $, IKON_PENGAJUAN, JENIS_PENGAJUAN, STATUS_PENGAJUAN, batang, bersyarat, cincin, dialog, durasi, gambar, geserBulan, html, ikon, inisial, isiSlip, isian, isianPengajuan, jamAbsen, kerjakan, ketLembur, kosong, kotak, namaBulan, pilihBulan, ringkasPengajuan, rp, salam, status, tglHari, tglPanjang, tglSedang, toast, ubin } from './ui.js?v=d0d77517';

const TAB = [['absen', 'Beranda', 'house'], ['riwayat', 'Riwayat', 'calendar-blank'], ['izin', 'Pengajuan', 'paper-plane-tilt'], ['gaji', 'Gaji', 'wallet']];
const LEBAR_FOTO = 320;
const BATAS_AKURASI = 50; // sama dengan kelonggaran di firestore.rules

let app, uidSaya, saya, usaha, atasan, pengajuan, tab, bulan, detik, terbuka, nomorGambar = 0;
let tim = []; // karyawan yang pengajuannya dijawab orang ini

export const bukaKaryawan = async (el, karyawanId, uid) => {
    app = el;
    uidSaya = uid;
    await muatProfil(karyawanId);
    await Promise.all([muatPengajuan(), muatTim()]);
    tab = 'absen';
    bulan = tanggalDari(Date.now()).slice(0, 7);
    gambar(app, html`<div class="hp">
        <header><p><small>${salam(Number(jamDari(Date.now()).slice(0, 2)))},</small>${saya.nama}</p><button type="button" class="tombol-profil" data-tab="profil" aria-label="Profil ${saya.nama}">${inisial(saya.nama)}</button></header>
        <main></main>
    </div>
    <nav class="menu-bawah" aria-label="Menu">${TAB.map(([id, nama, i], n) => html`${n === 2 && html`<button type="button" class="absen-cepat" data-absen-cepat><span>${ikon('fingerprint')}</span>Absen</button>`}<button type="button" data-tab="${id}">${ikon(i)}${nama}</button>`)}</nav>`);
    app.querySelectorAll('[data-tab]').forEach((t) => t.addEventListener('click', () => pindah(t.dataset.tab)));
    $('[data-absen-cepat]', app).addEventListener('click', (e) => kerjakan(e.currentTarget, async () => {
        await pindah('absen');
        const tombol = $('.tombol-absen', app);
        if (tombol?.disabled) toast('Absen hari ini sudah selesai');
        else if (tombol) dialogAbsen();
    }));
    $('main', app).addEventListener('click', tekan);
    await tampil();
};

const pindah = (tujuan) => { tab = tujuan; scrollTo(0, 0); return tampil(); };

const muatProfil = async (id) => {
    saya = await ambil('karyawan', id);
    usaha = await ambil('perusahaan', saya.perusahaanId);
    // Nama atasan hanya untuk ditampilkan; kalau tidak terbaca, pengajuan tetap terkirim
    atasan = saya.atasanId ? await ambil('karyawan', saya.atasanId).catch(() => null) : null;
};
const muatTim = async () => { tim = (await cari('karyawan', ['atasanId', '==', saya.id])).filter((k) => !k.berhenti || k.berhenti >= tanggalDari(Date.now())); };
const penjawab = () => (saya.atasanId ? (atasan?.nama ?? 'atasanmu') : 'HR');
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
        const isi = await { absen: layarAbsen, riwayat: layarRiwayat, izin: layarIzin, gaji: layarGaji, profil: layarProfil, tim: layarTim }[tab]();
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

// ---------- Beranda dan absen ----------
const jumlahIzin = (r) => r.sakit + r.izin + r.cuti;
const ubinRekap = (r) => html`<div class="ubin-ubin">${ubin('check-circle', 'hijau', r.hadir - r.telat, 'Tepat waktu')}${ubin('clock-countdown', 'jingga', r.telat, 'Telat')}${ubin('file-text', 'biru', jumlahIzin(r), 'Izin, sakit, cuti')}${ubin('warning-circle', 'merah', r.alpa, 'Tanpa kabar')}</div>`;

const layarAbsen = async () => {
    await muatProfil(saya.id); // jadwal bisa diganti HR selagi aplikasi terbuka
    const sekarang = Date.now(), hariIni = tanggalDari(sekarang), kemarin = tambahHari(hariIni, -1);
    const bulanIni = hariIni.slice(0, 7);
    const [absensi, lama] = await Promise.all([muatAbsensi(bulanIni), kemarin.startsWith(bulanIni) ? null : cariAbsen(kemarin)]);
    const absenIni = absensi.find((a) => a.tanggal === hariIni), absenKemarin = lama ?? absensi.find((a) => a.tanggal === kemarin);
    const { rekap } = rekapKehadiran({ karyawan: saya, perusahaan: usaha, absensi, pengajuan, awal: `${bulanIni}-01`, akhir: hariIni, sekarang });
    const hariWajib = rekap.hadir + jumlahIzin(rekap) + rekap.alpa;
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
        <p class="tanggal">${tglPanjang(tanggal)}</p>
        <p class="jam" aria-hidden="true">${jamDari(sekarang)}</p>
        <p>${keterangan ?? jadwal}</p>
        ${absen?.pulang
            ? html`<button class="tombol-absen" disabled>Absen hari ini selesai</button>`
            : html`<button class="tombol-absen" data-aksi="absen">Absen ${terbuka.jenis}</button>`}
        ${absen && html`<div class="catatan-absen">
            <div><small>Masuk</small><strong class="${s.menitTelat ? 'jam-telat' : 'jam-tepat'}">${jamDari(absen.masuk)}</strong>${status(s)}</div>
            <div><small>Pulang</small><strong class="${s.jamLembur > 0 && 'jam-lembur'}">${absen.pulang ? jamDari(absen.pulang) : '–'}</strong>${s.menitPulangCepat > (usaha.aturan?.toleransiMenit ?? 0) && html`<span class="status jingga">${durasi(s.menitPulangCepat)} lebih awal</span>`}${ketLembur(s)}</div>
        </div>`}
    </section>
    ${tim.length > 0 && kartuTim()}
    <section class="bagian"><h2>Pengajuan</h2><div class="aksi-cepat">${Object.entries(JENIS_PENGAJUAN).map(([jenis, nama]) => html`<button type="button" data-aksi="ajukan" data-id="${jenis}">${kotak(...IKON_PENGAJUAN[jenis])}${nama}</button>`)}<button type="button" data-tab-isi="izin">${kotak('list-checks')}Riwayat</button></div></section>
    <section class="bagian"><h2>Jadwal berikutnya</h2><ul class="geser-jadwal" tabindex="0" aria-label="Jadwal tujuh hari berikutnya">${daftarTanggal(tambahHari(hariIni, 1), tambahHari(hariIni, 7)).map((t) => {
        const h = statusHari({ karyawan: saya, perusahaan: usaha, tanggal: t, pengajuan, sekarang }), masuk = h.kode === 'belum';
        const [hari, tgl] = tglHari(t).split(', ');
        return html`<li class="${!masuk && 'tenang'}"><small>${hari}</small><strong>${tgl}</strong>${masuk ? html`<span>${h.shift.nama}</span><span>${h.shift.masuk} – ${h.shift.pulang}</span>` : status(h)}${saya.khusus?.[t] !== undefined && html`<small>Diubah HR</small>`}</li>`;
    })}</ul></section>
    <section class="bagian"><h2>Bulan ini</h2>
        <div class="kartu kartu-cincin">${cincin(rekap.hadir, hariWajib)}<div><strong>${hariWajib ? `Masuk ${rekap.hadir} dari ${hariWajib} hari kerja` : 'Belum ada hari kerja'}</strong><small>${namaBulan(bulanIni)}, sampai hari ini</small></div></div>
        ${ubinRekap(rekap)}</section>`;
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
                ? { karyawanId: saya.id, perusahaanId: saya.perusahaanId, tanggal, bulan: tanggal.slice(0, 7), masuk: waktuServer(), lokasiMasuk: lokasi }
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
    const periksa = () => { kirim.disabled = !(siap && lokasi); };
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
        // Titik yang paling dekat dengan batas areanya. Radius tiap lokasi bisa berbeda.
        const titik = lokasiUsaha(usaha).map((l) => ({ ...l, mentah: jarakMeter({ lat: coords.latitude, lng: coords.longitude }, l) })).sort((a, b) => (a.mentah - a.radius) - (b.mentah - b.radius))[0];
        // Jarak dikurangi ketidakpastian GPS, paling banyak 50 meter
        const jarak = Math.floor(titik.mentah), akurasi = Math.round(coords.accuracy), tempat = usaha.lokasi ? titik.nama : usaha.nama;
        lokasi = titik.mentah - Math.min(akurasi, BATAS_AKURASI) <= titik.radius ? { lat: coords.latitude, lng: coords.longitude, jarak, akurasi, nama: tempat } : null;
        gambar(infoLokasi, lokasi
            ? html`<span class="status hijau">${ikon('map-pin')} Di ${tempat}, ${jarak} meter dari titik absen</span>`
            : html`<span class="status merah">${ikon('map-pin')} Kamu ${jarak.toLocaleString('id-ID')} meter dari ${tempat}. Absen bisa dilakukan dalam ${titik.radius} meter.</span>`);
        periksa();
    }, (error) => {
        infoLokasi.textContent = error.code === 1 ? 'Lokasi belum diizinkan. Izinkan lokasi di pengaturan browser, lalu buka lagi.' : 'Lokasi belum ditemukan. Nyalakan GPS atau pindah ke tempat terbuka.';
    }, { enableHighAccuracy: true, maximumAge: 10000 });
};

// ---------- Riwayat ----------
const WARNA_HARI = { sakit: 'biru', izin: 'biru', cuti: 'biru', alpa: 'merah', hadir: 'hijau' };
// Daftar di bawahnya berisi keterangan yang sama, jadi kalender ini tidak dibacakan pembaca layar
const kalender = (hari, hariIni) => {
    const per = new Map(hari.map((h) => [h.tanggal, h]));
    const semua = daftarTanggal(`${bulan}-01`, tambahHari(`${geserBulan(bulan, 1)}-01`, -1));
    return html`<div class="kartu kalender" aria-hidden="true"><div class="kotak-hari">${['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'].map((n) => html`<small>${n}</small>`)}${semua.map((t, i) => {
        const h = per.get(t), warna = h && (h.menitTelat ? 'jingga' : WARNA_HARI[h.kode]);
        return html`<span class="${warna ?? ''} ${t === hariIni && 'ini'}" ${!i && html`style="grid-column:${(hariKe(t) + 6) % 7 + 1}"`}>${Number(t.slice(8))}</span>`;
    })}</div><p class="arti"><span class="hijau">Masuk</span><span class="jingga">Telat</span><span class="biru">Izin, sakit, cuti</span><span class="merah">Tanpa kabar</span></p></div>`;
};
const layarRiwayat = async () => {
    const sekarang = Date.now(), hariIni = tanggalDari(sekarang);
    const akhirBulan = tambahHari(`${geserBulan(bulan, 1)}-01`, -1);
    const akhir = akhirBulan < hariIni ? akhirBulan : hariIni;
    const { rekap, hari } = rekapKehadiran({ karyawan: saya, perusahaan: usaha, absensi: await muatAbsensi(bulan), pengajuan, awal: `${bulan}-01`, akhir, sekarang });
    const tampak = hari.filter((h) => h.kode !== 'luar').reverse();
    return html`<div class="kepala"><h1>Riwayat</h1>${pilihBulan(bulan)}</div>
        ${tampak.length ? html`${kalender(hari, hariIni)}${ubinRekap(rekap)}
        <section class="bagian"><h2>Per hari</h2><ul class="daftar">${tampak.map((h) => html`<li class="baris">
            <div><strong>${tglHari(h.tanggal)}</strong>${status(h)} ${ketLembur(h)}${h.lupaPulang && html`<small>Absen pulang tidak tercatat. Ajukan perbaikan absen.</small>`}${h.absen?.koreksi && html`<small>Dikoreksi HR: ${h.absen.koreksi.alasan}</small>`}${h.absen?.perbaikan && html`<small>Diperbaiki lewat pengajuan</small>`}</div>
            ${h.absen && html`<div class="kanan">${jamAbsen(h.absen, h)}</div>`}
        </li>`)}</ul></section>` : kosong('Belum ada catatan', `Absen bulan ${namaBulan(bulan)} akan muncul di sini.`)}`;
};

// ---------- Izin ----------
const layarIzin = async () => {
    await muatPengajuan();
    const tahun = tanggalDari(Date.now()).slice(0, 4), jatah = saya.jatahCuti ?? 0, sisa = sisaCuti(saya, usaha, pengajuan, tahun);
    return html`<div class="kepala"><h1>Pengajuan</h1><button class="tombol utama" data-aksi="ajukan">${ikon('plus')}Ajukan</button></div>
        <div class="kartu-gelap"><small>Sisa cuti ${tahun}</small><p class="angka-besar">${sisa} hari</p>${batang(sisa, jatah)}<small>${jatah - sisa} dari ${jatah} hari sudah dipakai</small></div>
        <p class="ket ringkas" style="margin-top:16px">Pengajuanmu dijawab ${penjawab()}.</p>
        ${pengajuan.length ? html`<section class="bagian"><h2>Pengajuanmu</h2><ul class="daftar">${pengajuan.map((p) => html`<li class="baris">${kotak(...IKON_PENGAJUAN[p.jenis])}
            <div><strong>${JENIS_PENGAJUAN[p.jenis]}</strong><small>${ringkasPengajuan(p)}</small>${p.alasan && html`<small>${p.alasan}</small>`}${p.balasan && html`<small>Jawaban: ${p.balasan}</small>`}</div>
            <div class="kanan"><span class="status ${STATUS_PENGAJUAN[p.status][0]}">${STATUS_PENGAJUAN[p.status][1]}</span>${p.status === 'menunggu' && html`<br><button class="tautan" data-aksi="batal-pengajuan" data-id="${p.id}">Batalkan</button>`}</div>
        </li>`)}</ul></section>` : kosong('Belum ada pengajuan', 'Cuti, izin, sakit, lembur, perbaikan absen, ganti shift, dan ganti profil diajukan dari sini.')}`;
};
const dialogAjukan = (jenis) => dialog({
    judul: jenis ? `Ajukan ${JENIS_PENGAJUAN[jenis].toLowerCase()}` : 'Ajukan',
    tombol: `Kirim ke ${saya.atasanId ? 'atasan' : 'HR'}`,
    isi: html`${isianPengajuan(tanggalDari(Date.now()), jenis, { saya, usaha })}<p class="ket">Dijawab ${penjawab()}.</p>`,
    pasang: bersyarat,
    simpan: async (f) => {
        await muatPengajuan();
        await simpan(['pengajuan', idBaru('pengajuan'), { ...susunPengajuan(f, saya, usaha, pengajuan), status: 'menunggu', dibuat: waktuServer() }]);
        toast(`Pengajuan terkirim ke ${penjawab()}`);
        pindah('izin');
    },
});

// ---------- Gaji ----------
let slip = [];
const layarGaji = async () => {
    const [daftarSlip, hutang] = await Promise.all([cari('slip', ['karyawanId', '==', saya.id]), cari('hutang', ['karyawanId', '==', saya.id])]);
    slip = daftarSlip.sort((a, b) => (a.bulan < b.bulan ? 1 : -1));
    const aktif = hutang.filter((h) => sisaHutang(h) > 0), [terbaru, ...sebelumnya] = slip;
    return html`<div class="kepala"><h1>Slip gaji</h1></div>
        ${terbaru ? html`<div class="kartu-gelap"><small>${namaBulan(terbaru.bulan)}</small><p class="angka-besar">${rp(terbaru.bersih)}</p><small>Pendapatan ${rp(terbaru.kotor)}, potongan ${rp(terbaru.totalPotongan)}</small><button class="tombol terang" data-aksi="slip" data-id="${terbaru.id}">${ikon('receipt')}Lihat slip</button></div>
            ${sebelumnya.length > 0 && html`<section class="bagian"><h2>Bulan sebelumnya</h2><ul class="daftar">${sebelumnya.map((s) => html`<li><button class="baris" data-aksi="slip" data-id="${s.id}">${kotak('receipt')}<span><strong>${namaBulan(s.bulan)}</strong></span><span class="kanan">${rp(s.bersih)}</span>${ikon('caret-right')}</button></li>`)}</ul></section>`}`
        : kosong('Belum ada slip', 'Slip muncul di sini setelah HR menyelesaikan gaji bulan itu.')}
        ${aktif.length > 0 && html`<section class="bagian"><h2>Hutang</h2><ul class="daftar">${aktif.map((h) => html`<li class="baris">${kotak('handshake', 'jingga')}<div><strong>${h.keterangan}</strong><small>Sisa ${rp(sisaHutang(h))} dari ${rp(h.jumlah)}, dipotong ${rp(h.cicilan)} per bulan</small>${batang(h.jumlah - sisaHutang(h), h.jumlah)}</div></li>`)}</ul></section>`}`;
};

// ---------- Profil ----------
const layarProfil = async () => {
    const sekarang = Date.now(), hariIni = tanggalDari(sekarang), awal = `${hariIni.slice(0, 7)}-01`;
    const { rekap } = rekapKehadiran({ karyawan: saya, perusahaan: usaha, absensi: await muatAbsensi(hariIni.slice(0, 7)), pengajuan, awal, akhir: hariIni, sekarang });
    const baris = (gambarnya, judul, isi) => html`<li class="baris">${gambarnya}<div><small>${judul}</small><strong>${isi}</strong></div></li>`;
    return html`<div class="kartu-gelap profil">${inisial(saya.nama)}<h1>${saya.nama}</h1><p>${saya.jabatan}, ${usaha.nama}</p>
            <dl><div><dt>Masuk bulan ini</dt><dd>${rekap.hadir}</dd></div><div><dt>Telat bulan ini</dt><dd>${rekap.telat}</dd></div><div><dt>Sisa cuti</dt><dd>${sisaCuti(saya, usaha, pengajuan, hariIni.slice(0, 4))}</dd></div></dl></div>
        <section class="bagian"><ul class="daftar">
            ${saya.nomor && baris(kotak('identification-card'), 'ID karyawan', saya.nomor)}
            ${saya.email && baris(kotak('envelope-simple'), 'Email', saya.email)}
            ${saya.hp && baris(kotak('phone'), 'Nomor HP', saya.hp)}
            ${saya.atasanId && baris(kotak('user-circle'), 'Atasan', atasan?.nama ?? '–')}
            ${saya.mulaiKerja && baris(kotak('calendar-check'), 'Mulai kerja', tglSedang(saya.mulaiKerja))}
            ${baris(kotak('map-pin'), 'Lokasi absen', lokasiUsaha(usaha).map((l) => (usaha.lokasi ? l.nama : usaha.nama)).join(', '))}
        </ul></section>
        <section class="bagian"><ul class="daftar">
            <li><button type="button" class="baris" data-aksi="ajukan" data-id="profil">${kotak('user-circle')}<span><strong>Ganti nama atau nomor HP</strong><small>Diajukan dulu, lalu disetujui</small></span>${ikon('caret-right')}</button></li>
            <li><button type="button" class="baris" data-aksi="ganti-sandi">${kotak('key', 'emas')}<span><strong>Ganti password</strong></span>${ikon('caret-right')}</button></li>
            <li><button type="button" class="baris" data-aksi="keluar">${kotak('sign-out', 'merah')}<span><strong>Keluar</strong></span>${ikon('caret-right')}</button></li>
        </ul></section>`;
};
const dialogSandi = () => {
    const baru = 'required minlength="8" autocomplete="new-password" data-salah="minimal 8 karakter."';
    dialog({
        judul: 'Ganti password',
        isi: html`${isian('lama', 'Password sekarang', { jenis: 'password', atribut: 'required autocomplete="current-password"' })}${isian('baru', 'Password baru', { jenis: 'password', atribut: baru, ket: 'Minimal 8 karakter' })}${isian('ulang', 'Ulangi password baru', { jenis: 'password', atribut: baru })}`,
        simpan: async ({ lama, baru: sandi, ulang }) => {
            if (sandi !== ulang) throw new Error('Password baru dan ulangannya berbeda.');
            await gantiSandi(lama, sandi).catch((error) => { throw error.code === 'auth/invalid-credential' ? new Error('Password sekarang salah.') : error; });
            toast('Password sudah diganti');
        },
    });
};

// ---------- Tim: untuk karyawan yang menjadi atasan ----------
let pengajuanTim = [];
const anggota = (id) => tim.find((k) => k.id === id);
const muatPengajuanTim = async () => {
    // Pengajuan orang yang sudah tidak di timnya tidak dijawab lagi dari sini
    pengajuanTim = (await cari('pengajuan', ['atasanId', '==', saya.id])).filter((p) => anggota(p.karyawanId));
};
const kartuTim = () => html`<ul class="daftar jarak-atas"><li><button class="baris" data-tab-isi="tim">${kotak('users-three', 'emas')}<span><strong>Tim saya</strong><small>${tim.length} orang. Pengajuan mereka kamu yang menjawab.</small></span>${ikon('caret-right')}</button></li></ul>`;
const usahaDari = async (k) => (k.perusahaanId === usaha.id ? usaha : ambil('perusahaan', k.perusahaanId));

const layarTim = async () => {
    await muatTim();
    await muatPengajuanTim();
    const hariIni = tanggalDari(Date.now()), sekarang = Date.now(), batas = tambahHari(hariIni, -30);
    const menunggu = pengajuanTim.filter((p) => p.status === 'menunggu').sort((a, b) => (a.mulai < b.mulai ? -1 : 1));
    const sudah = pengajuanTim.filter((p) => p.status !== 'menunggu' && p.selesai >= batas).sort((a, b) => (a.mulai < b.mulai ? 1 : -1));
    const hadir = await Promise.all(tim.map(async (k) => {
        const [absen] = await cari('absensi', ['karyawanId', '==', k.id], ['tanggal', '==', hariIni]);
        return { k, absen, ...statusHari({ karyawan: k, perusahaan: await usahaDari(k), tanggal: hariIni, absen, pengajuan: pengajuanTim.filter((p) => p.karyawanId === k.id), sekarang }) };
    }));
    const ketCuti = async (p) => {
        const k = anggota(p.karyawanId), u = await usahaDari(k);
        return `${hariKerja(k, u, p)} hari kerja, sisa cuti ${sisaCuti(k, u, pengajuanTim.filter((x) => x.karyawanId === k.id), p.mulai.slice(0, 4))} hari`;
    };
    const baris = async (p) => html`<li class="baris baris-pengajuan">${kotak(...IKON_PENGAJUAN[p.jenis])}<div><strong>${anggota(p.karyawanId).nama}</strong><small>${JENIS_PENGAJUAN[p.jenis]}, ${ringkasPengajuan(p)}</small>${p.alasan && html`<small>${p.alasan}</small>`}${p.status === 'menunggu' && p.jenis === 'cuti' && html`<small>${await ketCuti(p)}</small>`}${p.balasan && html`<small>Alasan ditolak: ${p.balasan}</small>`}</div>
        <div class="kanan">${p.status === 'menunggu'
            ? html`<div class="aksi"><button class="tombol" data-aksi="tolak-tim" data-id="${p.id}">Tolak</button><button class="tombol utama" data-aksi="setujui-tim" data-id="${p.id}">Setujui</button></div>`
            : html`<span class="status ${STATUS_PENGAJUAN[p.status][0]}">${STATUS_PENGAJUAN[p.status][1]}</span>`}</div></li>`;
    return html`<div class="kepala"><h1>Tim saya</h1></div>
        <section class="bagian"><h2>Perlu dijawab</h2>${menunggu.length ? html`<ul class="daftar">${await Promise.all(menunggu.map(baris))}</ul>` : kosong('Semua sudah dijawab')}</section>
        <section class="bagian"><h2>Hari ini</h2><ul class="daftar">${hadir.map((d) => html`<li class="baris">${inisial(d.k.nama)}<div><strong>${d.k.nama}</strong><small>${d.k.jabatan}</small></div>
            <div class="kanan">${d.absen ? html`${jamAbsen(d.absen, d)}<br>${status(d)}` : d.kode === 'belum' ? html`<small>${d.shift.nama}</small> ${d.shift.masuk}` : status(d)}</div></li>`)}</ul></section>
        ${sudah.length > 0 && html`<section class="bagian"><h2>Sudah dijawab, 30 hari terakhir</h2><ul class="daftar">${await Promise.all(sudah.map(baris))}</ul></section>`}
        <p class="ket" style="margin-top:16px">Jawabanmu langsung berlaku. Kalau keliru, minta HR mengubahnya.</p>`;
};
const jawabTim = async (id, jawaban, balasan = '') => {
    const p = pengajuanTim.find((x) => x.id === id);
    await jawabPengajuan(p, anggota(p.karyawanId), jawaban, balasan, uidSaya);
    toast(jawaban === 'disetujui' ? 'Pengajuan disetujui' : 'Pengajuan ditolak');
    tampil();
};

const tekan = (e) => {
    const geser = e.target.closest('[data-bulan]');
    if (geser) {
        const baru = geserBulan(bulan, Number(geser.dataset.bulan));
        if (baru <= tanggalDari(Date.now()).slice(0, 7)) { bulan = baru; tampil(); }
        return;
    }
    const ke = e.target.closest('[data-tab-isi]');
    if (ke) return pindah(ke.dataset.tabIsi);
    const tombol = e.target.closest('[data-aksi]');
    if (!tombol) return;
    const { aksi, id } = tombol.dataset;
    if (aksi === 'ulang') tampil();
    if (aksi === 'absen') dialogAbsen();
    if (aksi === 'ganti-sandi') dialogSandi();
    if (aksi === 'setujui-tim') kerjakan(tombol, () => jawabTim(id, 'disetujui'));
    if (aksi === 'tolak-tim') dialog({ judul: 'Tolak pengajuan?', tombol: 'Tolak pengajuan', bahaya: true, isi: isian('balasan', 'Alasan', { atribut: 'required maxlength="200" data-salah="tulis alasannya dulu."', ket: 'Yang mengajukan akan membacanya' }), simpan: ({ balasan }) => jawabTim(id, 'ditolak', balasan.trim()) });
    if (aksi === 'keluar') kerjakan(tombol, keluar);
    if (aksi === 'ajukan') dialogAjukan(id);
    if (aksi === 'batal-pengajuan') kerjakan(tombol, async () => { await simpan(['pengajuan', id, null]); toast('Pengajuan dibatalkan'); tampil(); });
    if (aksi === 'slip') dialog({
        judul: 'Slip gaji',
        isi: html`${isiSlip(slip.find((s) => s.id === id))}<div class="aksi-dialog"><button type="button" class="tombol" onclick="print()">${ikon('printer')}Cetak atau simpan PDF</button></div>`,
    });
};
