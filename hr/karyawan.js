// Layar karyawan: absen, riwayat, izin, dan slip gaji miliknya sendiri.
import { ambil, cari, gantiSandi, idBaru, keluar, pesanGagal, simpan, waktuServer } from './data.js?v=0e778b0a';
import { absenDitahan, bebasAbsen, cutiAktif, cutiMulai, daftarTanggal, dikunciSp, hariKe, hariKerja, jamDari, lokasiUsaha, masaKerja, rekapKehadiran, rentangShift, shiftPada, sisaCuti, sisaHutang, spAktif, statusHari, susunPengajuan, tambahHari, tanggalDari } from './gaji.js?v=0e778b0a';
import { MENU, bersihkanFoto, bukaHr, dialogPribadi, jumlahMenunggu } from './hr.js?v=0e778b0a';
import { isiNotifikasi, jumlahBaru, muatPemberitahuan, susunNotifikasi, tandaiDibaca } from './notifikasi.js?v=0e778b0a';
import { bacaPribadi, bedaData, isianPribadi, jawabPengajuan, labelData, periksaHp } from './pengajuan.js?v=0e778b0a';
import { $, gantiJam, DATA_PRIBADI, IKON_PENGAJUAN, namaStatusKerja, kelengkapan, naikkanAngka, rayakan, JENIS_PENGAJUAN, STATUS_PENGAJUAN, batang, bersyarat, cincin, dialog, durasi, gambar, geserBulan, html, ikon, inisial, isiSlip, isian, isianFoto, isianPengajuan, pasangFoto, jamAbsen, kerjakan, jamShift, ketLembur, ketRekap, teksMasaKerja, warnaPulang, kosong, kotak, namaBulan, pilihBulan, ringkasPengajuan, rp, salam, status, tglHari, tglPanjang, tglSedang, toast, ubin, memuat } from './ui.js?v=0e778b0a';

const TAB = [['profil', 'Profil', 'user'], ['riwayat', 'Riwayat', 'calendar-blank'], ['absen', 'Beranda', 'house'], ['izin', 'Pengajuan', 'paper-plane-tilt'], ['gaji', 'Gaji', 'wallet']];
const LEBAR_FOTO = 320;
const BATAS_AKURASI = 50; // sama dengan kelonggaran di firestore.rules

let app, uidSaya, akunSaya, idSaya, saya, usaha, atasan, pengajuan, perubahan, tab, bulan, detik, terbuka, denyut, nomorGambar = 0, digambar = 0;
let pemberitahuan = { sp: [], catatan: [] }, absenTerbaru = []; // bahan lonceng notifikasi
let tim = []; // karyawan yang pengajuannya dijawab orang ini

// akun: dokumen akun yang masuk. HR yang tersambung ke data karyawannya juga memakai layar ini.
export const bukaKaryawan = async (el, karyawanId, uid, akun = {}) => {
    app = el;
    uidSaya = uid;
    akunSaya = akun;
    idSaya = karyawanId;
    clearInterval(detik);
    // Semua isi beranda diminta sekaligus, supaya tidak saling menunggu di jaringan lambat
    const profil = muatProfil(), dataTim = muatTim();
    const beranda = muatBeranda(profil, dataTim);
    beranda.catch(() => {}); // kegagalannya ditampilkan oleh tampil()
    await Promise.all([profil, dataTim, muatPengajuan()]);
    berandaAwal = beranda;
    tab = 'absen';
    bulan = tanggalDari(Date.now()).slice(0, 7);
    gambar(app, html`<div class="hp">
        <header><button type="button" class="tombol-profil" data-tab="profil" aria-label="Profil ${saya.nama}">${inisial(saya.nama, saya.foto)}</button><p><small data-salam></small><strong>${saya.nama}</strong><span>${[saya.jabatan, usaha.nama].filter(Boolean).join(', ')}</span></p><button type="button" class="tombol-atur" data-segarkan aria-label="Segarkan data">${ikon('arrows-clockwise')}</button><button type="button" class="tombol-atur tombol-lonceng" data-tab="notifikasi" aria-label="Notifikasi">${ikon('bell')}<span class="lencana" hidden></span></button><button type="button" class="tombol-atur" data-tab="pengaturan" aria-label="Pengaturan">${ikon('gear-six')}</button></header>
        ${pegangHr() && html`<button type="button" class="tombol ke-hr" data-ke-hr>${ikon('arrow-left')}Kembali ke layar HR</button>`}
        <main></main>
    </div>
    <nav class="menu-bawah" aria-label="Menu">${TAB.map(([id, nama, i]) => (id === 'absen' ? html`<button type="button" class="menu-tengah" data-tab="absen"><span>${ikon(i)}</span>${nama}</button>` : html`<button type="button" data-tab="${id}">${ikon(i)}${nama}</button>`))}</nav>`);
    app.querySelectorAll('[data-tab]').forEach((t) => t.addEventListener('click', () => pindah(t.dataset.tab)));
    $('[data-segarkan]', app)?.addEventListener('click', async (e) => {
        const b = e.currentTarget;
        if (b.classList.contains('putar')) return;
        b.classList.add('putar');
        try { await tampil(); toast('Data sudah diperbarui'); } finally { b.classList.remove('putar'); }
    });
    $('[data-ke-hr]', app)?.addEventListener('click', (e) => keHr(e.currentTarget, 'hari-ini'));
    $('main', app).addEventListener('click', tekan);
    await tampil();
    if (pegangHr()) bersihkanFoto(); // terakhir, karena ikut mengunduh foto
};
// SP 3: absen masuk dan pengajuan ditutup sampai SP-nya habis atau dicabut HR
const terkunci = () => dikunciSp(saya, tanggalDari(Date.now()));
const ketKunci = () => `Absen masuk dan pengajuan ditutup karena SP 3, sampai ${tglSedang(saya.sp.sampai)}. Hubungi HR.`;
// Beranda tidak menampilkan SP; tombol yang tertutup hanya menunjukkan tempat penjelasannya
const KUNCI_SINGKAT = 'Sedang ditutup. Penjelasannya ada di menu Profil.';

const notifikasi = () => susunNotifikasi({ ...pemberitahuan, absensi: absenTerbaru, pengajuan, perubahan }, Date.now());
const aturLonceng = () => {
    const tombol = $('.tombol-lonceng', app);
    if (!tombol) return; // kerangka layarnya belum digambar
    const lencana = $('.lencana', tombol), baru = jumlahBaru(idSaya, notifikasi());
    tombol.classList.toggle('berdering', baru > Number(lencana.textContent));
    lencana.hidden = !baru;
    lencana.textContent = baru || '';
    tombol.setAttribute('aria-label', baru ? `Notifikasi, ${baru} baru` : 'Notifikasi');
};
const layarNotifikasi = async () => {
    await muatProfil();
    [absenTerbaru, pemberitahuan] = await Promise.all([muatAbsensi(tanggalDari(Date.now()).slice(0, 7)), muatPemberitahuan(saya), muatPengajuan()]);
    const daftar = notifikasi(), isi = isiNotifikasi(idSaya, daftar);
    tandaiDibaca(idSaya, daftar);
    return isi;
};
const pegangHr = () => akunSaya.peran === 'hr';
const keHr = (tombol, menu) => {
    clearInterval(detik);
    return kerjakan(tombol, () => bukaHr(app, uidSaya, akunSaya, menu));
};
// HR absen dari mana saja; lokasinya tetap dicatat
const bebasTempat = () => akunSaya.peran === 'hr' || bebasAbsen(saya);

// Antartab menu bawah, isi baru bergeser dari arah tab yang dituju
const pindah = (tujuan) => {
    const urutan = (id) => TAB.findIndex(([t]) => t === id);
    const dari = urutan(tab), ke = urutan(tujuan);
    tab = tujuan;
    scrollTo(0, 0);
    return tampil(dari < 0 || ke < 0 || dari === ke ? null : ke > dari ? 'kanan' : 'kiri');
};

const muatProfil = async () => {
    const k = await ambil('karyawan', idSaya);
    // Nama atasan hanya untuk ditampilkan; kalau tidak terbaca, pengajuan tetap terkirim
    const [u, a] = await Promise.all([ambil('perusahaan', k.perusahaanId), k.atasanId ? ambil('karyawan', k.atasanId).catch(() => null) : null]);
    [saya, usaha, atasan] = [k, u, a];
};
const muatTim = async () => { tim = (await cari('karyawan', ['atasanId', '==', idSaya])).filter((k) => !k.berhenti || k.berhenti >= tanggalDari(Date.now())); };
const penjawab = () => (saya.atasanId ? (atasan?.nama ?? 'atasanmu') : 'HR');
const muatPengajuan = async () => {
    const [p, daftar] = await Promise.all([ambil('perubahan', idSaya), cari('pengajuan', ['karyawanId', '==', idSaya])]);
    perubahan = p;
    pengajuan = daftar.sort((a, b) => (a.mulai < b.mulai ? 1 : -1));
};
const muatAbsensi = (b) => cari('absensi', ['karyawanId', '==', idSaya], ['bulan', '==', b]);

// HP sering dibiarkan terbuka semalaman. Begitu tanggalnya berganti, atau aplikasi dibuka lagi setelah lama ditinggal,
// isinya diminta ulang; kalau tidak, absen pagi ini akan terkirim sebagai absen kemarin dan ditolak.
const MENIT_BASI = 10;
const gantiHari = () => tanggalDari(digambar) !== tanggalDari(Date.now());
const segarkanYangLama = async () => {
    if (!app || !$('.hp', app) || document.querySelector('dialog[open]')) return;
    if (!gantiHari() && Date.now() - digambar < MENIT_BASI * 6e4) return;
    if (bulan === tanggalDari(digambar).slice(0, 7)) bulan = tanggalDari(Date.now()).slice(0, 7);
    digambar = Date.now();
    await muatPengajuan().catch(() => {}); // kalau internetnya putus, tampil() yang memberi tahu
    await tampil();
};
document.addEventListener('visibilitychange', () => { if (!document.hidden) segarkanYangLama(); });

const tampil = async (arah) => {
    const nomor = ++nomorGambar;
    clearInterval(detik);
    digambar = Date.now();
    $('[data-salam]', app).textContent = `${salam(Number(jamDari(digambar).slice(0, 2)))},`;
    app.querySelectorAll('[data-tab]').forEach((t) => (t.dataset.tab === tab ? t.setAttribute('aria-current', 'page') : t.removeAttribute('aria-current')));
    const main = $('main', app);
    if (arah) main.dataset.arah = arah;
    else delete main.dataset.arah;
    gambar(main, memuat());
    try {
        const isi = await { absen: layarAbsen, riwayat: layarRiwayat, izin: layarIzin, gaji: layarGaji, profil: layarProfil, notifikasi: layarNotifikasi, pengaturan: layarPengaturan, tim: layarTim }[tab]();
        if (nomor !== nomorGambar) return; // sudah pindah layar selagi memuat
        gambar(main, isi);
        naikkanAngka(main);
        aturLonceng();
        if (tab === 'absen') {
            const jam = () => {
                if (gantiHari()) return segarkanYangLama();
                if ($('.jam', main)) gantiJam($('.jam', main), jamDari(Date.now()));
                const laju = $('.laju-shift', main);
                if (laju) { $('span', laju).style.width = `${bagianShift(Date.now())}%`; $('p', laju).textContent = teksSisa(Date.now()); }
                $('.tombol-absen:not(:disabled)', main)?.classList.toggle('waktunya', waktunyaAbsen(Date.now()));
                const ingat = $('#pengingat', main), teks = pengingat(Date.now());
                if (ingat && ingat.textContent !== teks) { ingat.textContent = teks; ingat.hidden = !teks; }
            };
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

// Tombol absen berdenyut hanya di rentang ini: masuk sejak 1 jam sebelum shift sampai shift selesai, pulang sejak shift selesai
const MENIT_SEBELUM_MASUK = 60;
const rentangDenyut = (tanggal, s, absen) => {
    if (!s.shift || absen?.pulang) return null;
    const r = rentangShift(tanggal, s.shift);
    if (absen) return [r.selesai, Infinity];
    return s.kode === 'belum' ? [r.masuk - MENIT_SEBELUM_MASUK * 6e4, r.pulang] : null;
};
// Kalimat pengingat di beranda selama rentang itu
const pengingat = (t) => {
    if (!waktunyaAbsen(t)) return '';
    const { jenis, shift, tanggal } = terbuka, r = rentangShift(tanggal, shift);
    if (jenis === 'pulang') return `Shiftmu selesai jam ${jamDari(r.selesai)}. Jangan lupa absen pulang.`;
    const lewat = Math.floor((t - r.masuk) / 6e4);
    return lewat > 0 ? `Kamu belum absen masuk. Shift sudah mulai ${durasi(lewat)} lalu.` : `Jangan lupa absen masuk sebelum jam ${shift.masuk}.`;
};
// Selagi bekerja: persen shift yang sudah berjalan dan sisa waktunya
const bagianShift = (t) => {
    const r = rentangShift(terbuka.tanggal, terbuka.shift);
    return Math.min(100, Math.max(0, (t - r.masuk) / (r.selesai - r.masuk) * 100));
};
const teksSisa = (t) => {
    const menit = Math.ceil((rentangShift(terbuka.tanggal, terbuka.shift).selesai - t) / 6e4);
    return menit > 0 ? `Selesai ${durasi(menit)} lagi` : 'Shift selesai';
};
const waktunyaAbsen = (t) => !!denyut && t >= denyut[0] && t < denyut[1];

// Saat aplikasi dibuka, isi beranda sudah diminta lebih dulu oleh bukaKaryawan
let berandaAwal = null;
const muatBeranda = async (profil, dataTim) => {
    const sekarang = Date.now(), hariIni = tanggalDari(sekarang), kemarin = tambahHari(hariIni, -1), bulanIni = hariIni.slice(0, 7);
    // Lonceng menyusul, supaya tombol absen tidak menunggu catatan dan SP
    profil.then(() => muatPemberitahuan(saya)).then((kabar) => { pemberitahuan = kabar; aturLonceng(); }, () => {});
    const [absensi, lama, menungguHr, hadirTim] = await Promise.all([
        muatAbsensi(bulanIni), kemarin.startsWith(bulanIni) ? null : cariAbsen(kemarin),
        pegangHr() ? jumlahMenunggu(akunSaya) : 0, Promise.resolve(dataTim).then(() => muatKehadiranTim(profil)), profil,
    ]);
    absenTerbaru = absensi;
    return { sekarang, hariIni, kemarin, bulanIni, absensi, lama, menungguHr, hadirTim };
};
const layarAbsen = async () => {
    // Setelah itu diminta ulang setiap kali dibuka: jadwal bisa diganti HR selagi aplikasi terbuka
    const baruDibuka = !!berandaAwal, siap = berandaAwal ?? muatBeranda(muatProfil());
    berandaAwal = null;
    const { sekarang, hariIni, kemarin, bulanIni, absensi, lama, menungguHr, hadirTim } = await siap;
    const menungguTim = pengajuanTim.filter((p) => p.status === 'menunggu').length;
    const absenIni = absensi.find((a) => a.tanggal === hariIni), absenKemarin = lama ?? absensi.find((a) => a.tanggal === kemarin);
    const { rekap } = rekapKehadiran({ karyawan: saya, perusahaan: usaha, absensi, pengajuan, awal: `${bulanIni}-01`, akhir: hariIni, sekarang });
    const hariWajib = rekap.hadir + jumlahIzin(rekap) + rekap.alpa;
    // Shift malam: absen kemarin masih terbuka sampai 5 jam setelah shift selesai
    const shiftKemarin = shiftPada(saya, usaha, kemarin);
    // Tanpa jadwal (Murni Grup atau lembur hari libur), absen kemarin bisa ditutup sampai 16 jam setelah masuk
    const batasKemarin = shiftKemarin ? rentangShift(kemarin, shiftKemarin).selesai + 5 * 36e5 : absenKemarin ? absenKemarin.masuk + 16 * 36e5 : 0;
    const masihKemarin = !absenIni && absenKemarin && !absenKemarin.pulang && sekarang < batasKemarin;
    const tanggal = masihKemarin ? kemarin : hariIni;
    const absen = masihKemarin ? absenKemarin : absenIni;
    terbuka = { tanggal, jenis: absen ? 'pulang' : 'masuk' };
    const hitung = () => statusHari({ karyawan: saya, perusahaan: usaha, tanggal, absen, pengajuan, sekarang });
    let s = hitung();
    // Lemburnya mungkin baru saja disetujui
    if (!baruDibuka && absenDitahan(saya, tanggal, s)) { await muatPengajuan(); s = hitung(); }
    terbuka.shift = s.shift;
    const kunci = terkunci(), ditahan = terbuka.ditahan = !kunci && absenDitahan(saya, tanggal, s);
    const lemburMenunggu = ditahan && pengajuan.some((p) => p.jenis === 'lembur' && p.status === 'menunggu' && p.mulai === tanggal);
    denyut = kunci && !absen ? null : rentangDenyut(tanggal, s, absen);
    const bebas = bebasAbsen(saya), jadwal = s.shift ? `${s.shift.nama}, ${jamShift(s.shift)}${s.shift.lemburLibur ? ', lembur di hari libur' : ''}` : bebas ? 'Bebas, kapan saja' : 'Tidak ada jadwal';
    const keterangan = { libur: s.jamLembur > 0 ? `Lembur di hari libur, ${String(s.jamLembur).replace('.', ',')} jam` : s.keterangan ? `Libur: ${s.keterangan}` : 'Hari ini libur', cuti: 'Kamu sedang cuti', sakit: 'Izin sakit disetujui', izin: 'Izin disetujui' }[s.kode];

    const bekerja = s.shift && absen && !absen.pulang;

    return html`<section class="absen">
        <p class="tanggal">${tglPanjang(tanggal)}</p>
        <div class="absen-atas"><p class="jam" aria-hidden="true">${jamDari(sekarang)}</p>
            <p class="jadwal-hari"><small>${bebas ? (tanggal === hariIni ? 'Jam absen' : 'Absen kemarin') : tanggal === hariIni ? 'Jadwal hari ini' : 'Shift kemarin'}</small>${keterangan ?? jadwal}</p></div>
        ${bekerja && html`<div class="laju-shift"><div class="batang" aria-hidden="true"><span style="width:${bagianShift(sekarang)}%"></span></div><p>${teksSisa(sekarang)}</p></div>`}
        <p id="pengingat" class="pengingat" role="status" ${!pengingat(sekarang) && 'hidden'}>${pengingat(sekarang)}</p>
        <div class="dua-absen">
            <button class="tombol-absen ${waktunyaAbsen(sekarang) && 'waktunya'}" ${kunci && !absen ? html`data-aksi="terkunci" aria-disabled="true"` : html`data-aksi="absen"`} ${(absen || ditahan) && 'disabled'}>${ikon('sign-in')}Absen masuk</button>
            <button class="tombol-absen ${waktunyaAbsen(sekarang) && 'waktunya'}" data-aksi="absen" ${(!absen || absen.pulang) && 'disabled'}>${ikon('sign-out')}Absen pulang</button>
        </div>
        ${ditahan && html`<p class="ket-absen">${lemburMenunggu ? `Pengajuan lemburmu menunggu jawaban ${penjawab()}. Absen terbuka setelah disetujui.` : 'Absen ditutup di hari libur. Kalau masuk untuk lembur, ajukan dulu atau minta HR mengubah jadwalmu.'}</p>
            <button type="button" class="tombol terang" ${lemburMenunggu ? html`data-aksi="ulang"` : html`data-aksi="ajukan" data-id="lembur"`}>${lemburMenunggu ? 'Cek lagi' : 'Ajukan lembur'}</button>`}
        ${absen?.pulang && html`<p class="ket-absen">Absen hari ini selesai</p>`}
        ${absen && html`<div class="catatan-absen">
            <div><small>Masuk</small><strong class="${s.menitTelat ? 'jam-telat' : 'jam-tepat'}">${jamDari(absen.masuk)}</strong>${status(s)}</div>
            <div><small>Pulang</small><strong class="${warnaPulang(s)}">${absen.pulang ? jamDari(absen.pulang) : '–'}</strong>${s.menitPulangCepat > (usaha.aturan?.toleransiMenit ?? 0) && html`<span class="status jingga">${durasi(s.menitPulangCepat)} lebih awal</span>`}${ketLembur(s)}</div>
        </div>`}
    </section>
    ${pegangHr() && html`<section class="bagian"><h2>Menu HR</h2><div class="aksi-cepat">${MENU.map(([id, nama, i]) => html`<button type="button" data-hr="${id}"><span class="dengan-lencana">${kotak(i)}${id === 'pengajuan' && menungguHr > 0 && html`<span class="lencana" aria-label="${menungguHr} menunggu">${menungguHr}</span>`}</span>${nama}</button>`)}</div></section>`}
    ${tim.length > 0 && kartuTim(hadirTim, menungguTim)}
    <section class="bagian"><h2>Pengajuan</h2><div class="aksi-cepat">${Object.entries(JENIS_PENGAJUAN).filter(([jenis]) => !(bebas && jenis === 'shift')).map(([jenis, nama]) => jenis === 'profil'
        ? html`<button type="button" data-aksi="ubah-data">${kotak(...IKON_PENGAJUAN[jenis])}${nama}</button>`
        : html`<button type="button" data-aksi="ajukan" data-id="${jenis}">${kotak(...IKON_PENGAJUAN[jenis])}${nama}</button>`)}<button type="button" data-tab-isi="izin">${kotak('list-checks')}Riwayat</button></div></section>
    ${!bebas && html`<section class="bagian"><h2>Jadwal berikutnya</h2><ul class="geser-jadwal" tabindex="0" aria-label="Jadwal tujuh hari berikutnya">${daftarTanggal(tambahHari(hariIni, 1), tambahHari(hariIni, 7)).map((t) => {
        const h = statusHari({ karyawan: saya, perusahaan: usaha, tanggal: t, pengajuan, sekarang }), masuk = h.kode === 'belum';
        const [hari, tgl] = tglHari(t).split(', ');
        return html`<li class="${!masuk && 'tenang'}"><small>${hari}</small><strong>${tgl}</strong>${masuk ? html`<span>${h.shift.nama}</span><span>${h.shift.masuk} – ${h.shift.pulang}</span>${h.shift.lembur && html`<small>Lembur sampai ${h.shift.selesai}</small>`}` : status(h)}${saya.khusus?.[t] !== undefined && html`<small>${h.shift?.lemburLibur ? 'Lembur di hari libur' : 'Diubah HR'}</small>`}</li>`;
    })}</ul></section>`}
    <section class="bagian"><h2>Bulan ini</h2>
        <div class="kartu kartu-cincin">${!bebas && cincin(rekap.hadir, hariWajib)}<div><strong>${bebas ? `Masuk ${rekap.hadir} hari` : hariWajib ? `Masuk ${rekap.hadir} dari ${hariWajib} hari kerja` : 'Belum ada hari kerja'}</strong><small>${namaBulan(bulanIni)}, sampai hari ini</small></div></div>
        ${ubinRekap(rekap)}</section>`;
};
// Dicari lewat query karena aturan menolak membaca dokumen yang belum ada
const cariAbsen = async (tanggal) => (await cari('absensi', ['karyawanId', '==', idSaya], ['tanggal', '==', tanggal]))[0];

const jarakMeter = (a, b) => {
    const rad = Math.PI / 180;
    const h = Math.sin((b.lat - a.lat) * rad / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin((b.lng - a.lng) * rad / 2) ** 2;
    return 2 * 6371e3 * Math.asin(Math.sqrt(h));
};

const dialogAbsen = () => {
    const { tanggal, jenis, shift } = terbuka;
    const lemburBelum = jenis === 'pulang' && shift?.lembur && Date.now() < rentangShift(tanggal, shift).selesai;
    let kamera, pantau, lokasi, siap = false, ditutup = false;
    const el = dialog({
        judul: `Absen ${jenis}`,
        tombol: 'Ambil foto dan kirim',
        isi: html`${lemburBelum && html`<p class="info awas">Hari ini kamu wajib lembur sampai ${shift.selesai}. Kalau absen pulang sekarang, lemburnya tercatat belum selesai.</p>`}<div class="kamera"><video autoplay playsinline muted aria-label="Kamera depan"></video></div>
            <p id="info-kamera" class="ket">Menyalakan kamera...</p>
            <p id="info-lokasi">Mencari lokasi...</p>
            <p id="tip-izin" class="ket" hidden></p>`,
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
                await simpan(['absensi', id, data], ['foto', `${id}_${jenis}`, { karyawanId: saya.id, tanggal, gambar: kanvas.toDataURL('image/jpeg', 0.6) }]);
            } catch (error) {
                throw error.code === 'permission-denied' ? new Error('Absen ditolak. Pastikan tanggal dan jam HP sudah benar, lalu coba lagi.') : error;
            } finally { clearTimeout(lambat); }
            const tepat = jenis === 'masuk' && shift && !terbuka.ditahan && Date.now() <= rentangShift(tanggal, shift).masuk + (usaha.aturan?.toleransiMenit ?? 0) * 6e4 + 59999;
            rayakan(tepat ? 'Tepat waktu, absen masuk tercatat' : `Absen ${jenis} tercatat`, jamDari(Date.now()), tepat);
            tampil();
        },
    });
    const kirim = $('[type=submit]', el);
    const periksa = () => { kirim.disabled = !(siap && lokasi); };
    periksa();

    (async () => {
        try {
            const cekIzin = async (nama) => { try { return (await navigator.permissions?.query({ name: nama }))?.state; } catch { return ''; } };
            const [izinCam, izinGeo] = await Promise.all([cekIzin('camera'), cekIzin('geolocation')]);
            const tipIzin = $('#tip-izin', el);
            if (tipIzin && (izinCam === 'prompt' || izinGeo === 'prompt' || izinCam === 'denied' || izinGeo === 'denied')) {
                tipIzin.textContent = 'Tip: saat diminta izin kamera atau lokasi, pilih "Izinkan saat menggunakan aplikasi" (bukan "Hanya kali ini") agar tidak perlu menyetujui ulang.';
                tipIzin.hidden = false;
            }
            kamera = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 640 } } });
            if (ditutup) return kamera.getTracks().forEach((t) => t.stop());
            const video = $('video', el);
            video.srcObject = kamera;
            await video.play();
            if (!video.videoWidth) await new Promise((resolve) => {
                video.addEventListener('loadedmetadata', resolve, { once: true });
                setTimeout(resolve, 2000);
            });
            siap = video.videoWidth > 0;
            $('#info-kamera', el).textContent = siap ? 'Pastikan wajahmu terlihat jelas.' : 'Kamera belum siap. Tutup lalu buka lagi.';
        } catch {
            $('#info-kamera', el).textContent = 'Kamera tidak bisa dipakai. Izinkan kamera di pengaturan browser, lalu buka lagi.';
        }
        periksa();
    })();

    const infoLokasi = $('#info-lokasi', el);
    // HR dan Murni Grup tetap bisa absen walau lokasi tidak terbaca
    const tanpaLokasi = (pesan) => {
        if (bebasTempat() && !lokasi) { lokasi = { nama: 'Lokasi tidak terbaca' }; periksa(); }
        infoLokasi.textContent = bebasTempat() ? `${pesan} Absen tetap bisa dikirim.` : pesan;
    };
    if (!navigator.geolocation) return tanpaLokasi('HP ini tidak mendukung lokasi.');
    const daftarTitik = lokasiUsaha(usaha).filter((l) => Number.isFinite(l.lat) && Number.isFinite(l.lng) && Number.isFinite(l.radius));
    if (!daftarTitik.length) return tanpaLokasi('Titik lokasi usaha belum diatur.');
    pantau = navigator.geolocation.watchPosition(({ coords }) => {
        // Titik yang paling dekat dengan batas areanya. Radius tiap lokasi bisa berbeda.
        const titik = daftarTitik.map((l) => ({ ...l, mentah: jarakMeter({ lat: coords.latitude, lng: coords.longitude }, l) })).sort((a, b) => (a.mentah - a.radius) - (b.mentah - b.radius))[0];
        // Jarak dikurangi ketidakpastian GPS, paling banyak 50 meter
        const jarak = Math.floor(titik.mentah), akurasi = Math.round(coords.accuracy), tempat = usaha.lokasi ? titik.nama : usaha.nama;
        const dalam = titik.mentah - Math.min(akurasi, BATAS_AKURASI) <= titik.radius;
        const gps = { lat: coords.latitude, lng: coords.longitude, jarak, akurasi, ...(usaha.lokasi && { lokasiId: titik.id }) };
        lokasi = dalam ? { ...gps, nama: tempat } : bebasTempat() ? { ...gps, nama: `Di luar ${tempat}` } : null;
        gambar(infoLokasi, dalam
            ? html`<span class="status hijau">${ikon('map-pin')} Di ${tempat}, ${jarak} meter dari titik absen</span>`
            : bebasTempat() ? html`<span class="status biru">${ikon('map-pin')} ${jarak.toLocaleString('id-ID')} meter dari ${tempat}. Kamu bisa absen dari mana saja.</span>`
            : html`<span class="status merah">${ikon('map-pin')} Kamu ${jarak.toLocaleString('id-ID')} meter dari ${tempat}. Absen bisa dilakukan dalam ${titik.radius} meter.</span>`);
        periksa();
    }, (error) => {
        if (lokasi && error.code !== 1) return; // titik terakhir masih dipakai
        tanpaLokasi(error.code === 1 ? 'Lokasi belum diizinkan. Izinkan lokasi di pengaturan browser, lalu buka lagi.' : 'Lokasi belum ditemukan. Nyalakan GPS atau pindah ke tempat terbuka.');
    }, { enableHighAccuracy: true, maximumAge: 10000, timeout: 15000 });
};

// ---------- Riwayat ----------
const WARNA_HARI = { sakit: 'biru', izin: 'biru', cuti: 'biru', alpa: 'merah', hadir: 'hijau' };
// Daftar di bawahnya berisi keterangan yang sama, jadi kalender ini tidak dibacakan pembaca layar
const kalender = (hari, hariIni) => {
    const per = new Map(hari.map((h) => [h.tanggal, h]));
    const semua = daftarTanggal(`${bulan}-01`, tambahHari(`${geserBulan(bulan, 1)}-01`, -1));
    return html`<div class="kartu kalender" aria-hidden="true"><div class="kotak-hari">${['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'].map((n) => html`<small>${n}</small>`)}${semua.map((t, i) => {
        const h = per.get(t), warna = h && (h.lemburKurang ? 'merah' : h.menitTelat ? 'jingga' : WARNA_HARI[h.kode]);
        return html`<span class="${warna ?? ''} ${t === hariIni && 'ini'}" ${!i && html`style="grid-column:${(hariKe(t) + 6) % 7 + 1}"`}>${Number(t.slice(8))}</span>`;
    })}</div><p class="arti"><span class="hijau">Masuk</span><span class="jingga">Telat</span><span class="biru">Izin, sakit, cuti</span><span class="merah">Tanpa kabar, lembur kurang</span></p></div>`;
};
// Satu hari di riwayat sendiri atau di check log anggota tim
let hariRiwayat = [];
const barisHari = (h, sendiri) => sendiri
    ? html`<li><button type="button" class="baris" data-aksi="detail-hari" data-id="${h.tanggal}"><div><strong>${tglHari(h.tanggal)}</strong>${status(h)} ${ketLembur(h)}${h.lupaPulang && html`<small>Absen pulang tidak tercatat. Ajukan perbaikan absen.</small>`}${h.absen?.koreksi && html`<small>Dikoreksi HR: ${h.absen.koreksi.alasan}</small>`}${h.absen?.perbaikan && html`<small>Diperbaiki lewat pengajuan</small>`}</div>${h.absen && html`<div class="kanan">${jamAbsen(h.absen, h)}</div>`}${ikon('caret-right')}</button></li>`
    : html`<li class="baris"><div><strong>${tglHari(h.tanggal)}</strong>${status(h)} ${ketLembur(h)}${h.lupaPulang && html`<small>Absen pulang tidak tercatat.</small>`}${h.absen?.koreksi && html`<small>Dikoreksi HR: ${h.absen.koreksi.alasan}</small>`}${h.absen?.perbaikan && html`<small>Diperbaiki lewat pengajuan</small>`}</div>${h.absen && html`<div class="kanan">${jamAbsen(h.absen, h)}</div>`}</li>`;
const dialogDetailHari = (tanggal) => {
    const h = hariRiwayat.find((x) => x.tanggal === tanggal);
    if (!h) return;
    const lokasi = (l) => (l?.nama ? `${l.nama}${Number.isFinite(l.jarak) ? ` (${l.jarak} m)` : ''}` : '');
    dialog({
        judul: tglPanjang(h.tanggal),
        isi: html`<ul class="daftar">
            <li class="baris"><div><small>Status</small><strong>${status(h)} ${ketLembur(h)}</strong></div></li>
            <li class="baris"><div><small>Jadwal</small><strong>${h.shift ? `${h.shift.nama}, ${jamShift(h.shift)}` : bebasAbsen(saya) ? 'Bebas absen' : 'Tidak ada jadwal'}</strong></div></li>
            ${h.absen && html`<li class="baris"><div><small>Absen masuk</small><strong>${jamDari(h.absen.masuk)}</strong>${lokasi(h.absen.lokasiMasuk) && html`<small>${lokasi(h.absen.lokasiMasuk)}</small>`}</div></li>
                <li class="baris"><div><small>Absen pulang</small><strong>${h.absen.pulang ? jamDari(h.absen.pulang) : 'Belum tercatat'}</strong>${lokasi(h.absen.lokasiPulang) && html`<small>${lokasi(h.absen.lokasiPulang)}</small>`}</div></li>`}
            ${h.absen?.koreksi && html`<li class="baris"><div><small>Dikoreksi HR</small><strong>${h.absen.koreksi.alasan}</strong></div></li>`}
            ${h.absen?.perbaikan && html`<li class="baris"><div><small>Keterangan</small><strong>Diperbaiki lewat pengajuan</strong></div></li>`}
            ${h.lupaPulang && html`<li class="baris"><div><small>Catatan</small><strong>Absen pulang tidak tercatat. Kamu bisa mengajukan perbaikan absen.</strong></div></li>`}
        </ul>`,
    });
};
const layarRiwayat = async () => {
    const sekarang = Date.now(), hariIni = tanggalDari(sekarang);
    const akhirBulan = tambahHari(`${geserBulan(bulan, 1)}-01`, -1);
    const akhir = akhirBulan < hariIni ? akhirBulan : hariIni;
    const { rekap, hari } = rekapKehadiran({ karyawan: saya, perusahaan: usaha, absensi: await muatAbsensi(bulan), pengajuan, awal: `${bulan}-01`, akhir, sekarang });
    const tampak = hari.filter((h) => h.kode !== 'luar').reverse();
    hariRiwayat = tampak;
    return html`<div class="kepala"><h1>Riwayat</h1>${pilihBulan(bulan, hariIni.slice(0, 7))}</div>
        ${tampak.length ? html`${kalender(hari, hariIni)}${ubinRekap(rekap)}${ketRekap(rekap) && html`<p class="ket ringkas" style="margin-top:12px">Total bulan ini: ${ketRekap(rekap)}.</p>`}
        <section class="bagian"><h2>Per hari</h2><ul class="daftar">${tampak.map((h) => barisHari(h, true))}</ul></section>` : kosong('Belum ada catatan', `Absen bulan ${namaBulan(bulan)} akan muncul di sini.`)}`;
};

// ---------- Perubahan data diri: foto, nama, dan data pribadi, hanya dijawab HR ----------
const barisPerubahan = () => perubahan && html`<li class="baris">${kotak('identification-card')}
    <div><strong>Perubahan data</strong><small>${labelData(perubahan.kolom ?? Object.keys(perubahan.data))}</small>${perubahan.balasan && html`<small>Jawaban: ${perubahan.balasan}</small>`}</div>
    <div class="kanan"><span class="status ${STATUS_PENGAJUAN[perubahan.status][0]}">${STATUS_PENGAJUAN[perubahan.status][1]}</span>${perubahan.status === 'menunggu' && html`<br><button class="tautan" data-aksi="batal-data">Batalkan</button>`}</div></li>`;
// HR langsung menyimpan; karyawan mengirim yang berubah saja untuk disetujui HR
const dialogUbahData = async () => {
    const pribadi = await ambil('pribadi', saya.id);
    if (pegangHr()) return dialogPribadi(saya, pribadi, async () => {
        await muatProfil();
        gambar($('.tombol-profil', app), inisial(saya.nama, saya.foto));
        await tampil();
    });
    await muatPengajuan();
    const lama = { ...pribadi, nama: saya.nama, hp: saya.hp, foto: saya.foto }, menunggu = perubahan?.status === 'menunggu';
    const nilai = { ...lama, ...(menunggu && perubahan.data) };
    dialog({
        judul: 'Ubah data diri', lebar: true, tombol: 'Kirim ke HR',
        isi: html`<p class="ringkas">${menunggu ? 'Perubahanmu masih menunggu HR. Kalau dikirim lagi, yang ini menggantikannya.' : 'Data baru dipakai setelah disetujui HR.'}</p>
            ${isianFoto(saya.nama, nilai.foto)}
            <div class="berdampingan">${isian('nama', 'Nama lengkap', { nilai: nilai.nama, atribut: 'required maxlength="80"' })}${isian('hp', 'Nomor HP', { jenis: 'tel', nilai: nilai.hp, atribut: 'inputmode="tel" autocomplete="tel"' })}</div>
            ${isianPribadi(nilai)}<p class="ket">Email masuk, jabatan, dan ID karyawan hanya bisa diganti HR.</p>`,
        pasang: pasangFoto,
        simpan: async (f) => {
            const data = bedaData({ ...bacaPribadi(f), nama: f.nama.trim(), hp: periksaHp(f.hp), foto: f.foto }, lama);
            if (!Object.keys(data).length) throw new Error('Belum ada yang diubah.');
            await simpan(['perubahan', saya.id, { karyawanId: saya.id, data, status: 'menunggu', dibuat: waktuServer() }, 'ganti']);
            toast('Perubahan data terkirim ke HR');
            await muatPengajuan();
            await tampil();
        },
    });
};

// ---------- Izin ----------
const layarIzin = async () => {
    await muatPengajuan();
    const tahun = tanggalDari(Date.now()).slice(0, 4), jatah = saya.jatahCuti ?? 0, sisa = sisaCuti(saya, usaha, pengajuan, tahun);
    return html`<div class="kepala"><h1>Pengajuan</h1><button class="tombol utama" data-aksi="ajukan">${ikon('plus')}Ajukan</button></div>
        ${bolehCuti() ? html`<div class="kartu-gelap"><small>Sisa cuti ${tahun}</small><p class="angka-besar">${sisa} hari</p>${batang(sisa, jatah)}<small>${jatah - sisa} dari ${jatah} hari sudah dipakai</small></div>`
            : html`<div class="kartu-gelap"><small>Cuti belum aktif</small><p class="angka-besar">${tglSedang(cutiMulai(saya))}</p><small>Hak cuti aktif setelah 1 tahun bekerja. Kamu mulai bekerja ${tglSedang(saya.mulaiKerja)}.</small></div>`}
        <p class="ket ringkas" style="margin-top:16px">Pengajuanmu dijawab ${penjawab()}. Perubahan data diri selalu dijawab HR.</p>
        ${pengajuan.length || perubahan ? html`<section class="bagian"><h2>Pengajuanmu</h2><ul class="daftar">${barisPerubahan()}${pengajuan.map((p) => html`<li class="baris">${kotak(...IKON_PENGAJUAN[p.jenis])}
            <div><strong>${JENIS_PENGAJUAN[p.jenis]}</strong><small>${ringkasPengajuan(p)}</small>${p.alasan && html`<small>${p.alasan}</small>`}${p.balasan && html`<small>Jawaban: ${p.balasan}</small>`}</div>
            <div class="kanan"><span class="status ${STATUS_PENGAJUAN[p.status][0]}">${STATUS_PENGAJUAN[p.status][1]}</span>${p.status === 'menunggu' && html`<br><button class="tautan" data-aksi="batal-pengajuan" data-id="${p.id}">Batalkan</button>`}</div>
        </li>`)}</ul></section>` : kosong('Belum ada pengajuan', 'Cuti, izin, sakit, lembur, perbaikan absen, dan ganti shift diajukan dari sini.')}`;
};
const bolehCuti = () => cutiAktif(saya, tanggalDari(Date.now()));
const ketCutiBelum = () => `Hak cutimu aktif setelah 1 tahun bekerja, mulai ${tglPanjang(cutiMulai(saya))}. Kalau perlu tidak masuk sebelum itu, ajukan izin.`;
const dialogAjukan = (jenis) => (terkunci() ? toast(KUNCI_SINGKAT) : jenis === 'cuti' && !bolehCuti() ? dialog({
    judul: 'Cuti belum bisa diajukan', tombol: 'Ajukan izin',
    isi: html`<p>${ketCutiBelum()}</p>`,
    simpan: () => { dialogAjukan('izin'); },
}) : dialog({
    judul: jenis ? `Ajukan ${JENIS_PENGAJUAN[jenis].toLowerCase()}` : 'Ajukan',
    tombol: `Kirim ke ${saya.atasanId ? 'atasan' : 'HR'}`,
    isi: html`${!bolehCuti() && html`<p class="info awas" data-kalau="jenis=cuti">${ketCutiBelum()}</p>`}${isianPengajuan(tanggalDari(Date.now()), jenis, { usaha, ...(bebasAbsen(saya) && { jenisnya: ['cuti', 'izin', 'sakit', 'lembur', 'absen'] }) })}<p class="ket">Dijawab ${penjawab()}.</p>`,
    pasang: bersyarat,
    simpan: async (f) => {
        if (terkunci()) throw new Error(ketKunci());
        if (f.jenis === 'cuti' && !bolehCuti()) throw new Error(`Cuti baru bisa diajukan mulai ${tglSedang(cutiMulai(saya))}. Pilih izin kalau perlu tidak masuk.`);
        await muatPengajuan();
        await simpan(['pengajuan', idBaru('pengajuan'), { ...susunPengajuan(f, saya, usaha, pengajuan), status: 'menunggu', dibuat: waktuServer() }]);
        toast(`Pengajuan terkirim ke ${penjawab()}`);
        pindah('izin');
    },
}));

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
const alasanSp = (sp) => pemberitahuan.sp.find((s) => !s.dicabut && s.tingkat === sp.tingkat && s.tanggal === sp.tanggal)?.alasan;
const layarProfil = async () => {
    const sekarang = Date.now(), hariIni = tanggalDari(sekarang), awal = `${hariIni.slice(0, 7)}-01`;
    await muatProfil();
    const [absensi, pribadi, kabar] = await Promise.all([muatAbsensi(hariIni.slice(0, 7)), ambil('pribadi', saya.id), muatPemberitahuan(saya)]);
    [absenTerbaru, pemberitahuan] = [absensi, kabar];
    const { rekap } = rekapKehadiran({ karyawan: saya, perusahaan: usaha, absensi, pengajuan, awal, akhir: hariIni, sekarang });
    const { isi, dari } = kelengkapan(pribadi), sp = spAktif(saya, hariIni);
    const baris = (gambarnya, judul, isi) => html`<li class="baris">${gambarnya}<div><small>${judul}</small><strong>${isi}</strong></div></li>`;
    return html`<div class="kartu-gelap profil">${inisial(saya.nama, saya.foto)}<button type="button" class="tombol terang" data-aksi="ubah-data">${ikon('camera')}${saya.foto ? 'Ganti foto' : 'Tambah foto'}</button><h1>${saya.nama}</h1><p>${saya.jabatan}, ${usaha.nama}</p>
            <dl><div><dt>Masuk bulan ini</dt><dd>${rekap.hadir}</dd></div><div><dt>Telat bulan ini</dt><dd>${rekap.telat}</dd></div><div><dt>Sisa cuti</dt><dd>${bolehCuti() ? sisaCuti(saya, usaha, pengajuan, hariIni.slice(0, 4)) : '–'}</dd></div></dl></div>
        ${sp && html`<section class="kartu-sp" aria-label="Surat peringatan">${kotak('warning', 'merah')}<div><strong>SP ${sp.tingkat} aktif</strong><p>${sp.tingkat === 3 ? ketKunci() : `Berlaku sampai ${tglSedang(sp.sampai)}. Kalau dapat lagi sebelum itu, naik menjadi SP ${sp.tingkat + 1}.`}</p>${alasanSp(sp) && html`<p class="isi-catatan">Alasan: ${alasanSp(sp)}</p>`}</div></section>`}
        <section class="bagian"><ul class="daftar">
            ${baris(kotak(sp ? 'warning' : 'seal-check', sp ? 'merah' : 'hijau'), 'Status karyawan', sp ? `SP ${sp.tingkat} aktif` : 'Aktif, tanpa SP')}
            ${saya.nomor && baris(kotak('identification-card'), 'ID karyawan', saya.nomor)}
            ${saya.email && baris(kotak('envelope-simple'), 'Email', saya.email)}
            ${saya.hp && baris(kotak('phone'), 'Nomor HP', saya.hp)}
            ${saya.atasanId && baris(kotak('user-circle'), 'Atasan', atasan?.nama ?? '–')}
            ${saya.mulaiKerja && baris(kotak('calendar-check'), 'Mulai kerja', tglSedang(saya.mulaiKerja))}
            ${masaKerja(saya, hariIni) && baris(kotak('medal'), 'Lama bekerja', teksMasaKerja(masaKerja(saya, hariIni)))}
            ${!bolehCuti() && baris(kotak('airplane-tilt'), 'Hak cuti', `Aktif mulai ${tglSedang(cutiMulai(saya))}`)}
            ${saya.statusKerja && baris(kotak('briefcase'), 'Status kerja', namaStatusKerja(saya))}
            ${baris(kotak('map-pin'), 'Lokasi absen', lokasiUsaha(usaha).map((l) => (usaha.lokasi ? l.nama : usaha.nama)).join(', '))}
        </ul></section>
        <section class="bagian"><h2>Data pribadi</h2>
            <div class="kartu kartu-cincin">${cincin(isi, dari)}<div><strong>${isi < dari ? `${isi} dari ${dari} data penting terisi` : 'Data penting sudah lengkap'}</strong><small>${isi < dari ? `${dari - isi} belum diisi.${pegangHr() ? '' : ' Isi sendiri, lalu HR menyetujuinya.'}` : 'Semua data yang dibutuhkan HR sudah ada.'}</small></div></div>
            <div class="aksi-dialog"><button type="button" class="tombol ${isi < dari && 'utama'}" data-aksi="ubah-data">${ikon('identification-card')}${isi < dari ? 'Lengkapi data saya' : 'Ubah data saya'}</button></div>
            ${perubahan && html`<ul class="daftar jarak-atas">${barisPerubahan()}</ul>`}
            ${DATA_PRIBADI.map(([judul, daftar]) => html`<h3 class="sub-judul">${judul}</h3><ul class="daftar">${daftar.map(([n, label]) => {
                const v = n === 'tanggalLahir' && pribadi?.[n] ? tglSedang(pribadi[n]) : `${pribadi?.[n] ?? ''}`;
                return html`<li class="baris"><div><small>${label}</small>${v ? html`<strong>${v}</strong>` : html`<span class="data-kosong">Belum diisi</span>`}</div></li>`;
            })}</ul>`)}
            <p class="ket ringkas">Hanya kamu dan HR yang bisa melihat data ini.</p>
        </section>`;
};
const layarPengaturan = async () => {
    const tombol = (aksi, gambarnya, judul, ket = '') => html`<li><button type="button" class="baris" ${aksi}>${gambarnya}<span><strong>${judul}</strong>${ket && html`<small>${ket}</small>`}</span>${ikon('caret-right')}</button></li>`;
    return html`<div class="kepala-kembali"><button type="button" class="tombol-ikon" data-tab-isi="absen" aria-label="Kembali ke beranda">${ikon('arrow-left')}</button><h1>Pengaturan</h1></div>
        <section class="bagian"><h2>Akun</h2><ul class="daftar">
            ${saya.email && html`<li class="baris">${kotak('envelope-simple')}<div><small>Masuk dengan</small><strong>${saya.email}</strong></div></li>`}
            ${tombol(html`data-aksi="ganti-sandi"`, kotak('key', 'emas'), 'Ganti password')}
        </ul></section>
        <section class="bagian"><h2>Profil</h2><ul class="daftar">
            ${tombol(html`data-tab-isi="profil"`, kotak('identification-card'), 'Profil dan data pribadi', 'NIK, alamat, kontak darurat, rekening')}
            ${tombol(html`data-aksi="ubah-data"`, kotak('user-circle'), 'Ubah data diri', pegangHr() ? 'Foto dan data pribadi' : 'Foto, nama, nomor HP, data pribadi. Disetujui HR.')}
        </ul></section>
        ${akunSaya.peran === 'hr' && html`<section class="bagian"><h2>HR</h2><ul class="daftar">${tombol(html`data-hr="pengaturan"`, kotak('gear'), 'Pengaturan HR', 'Akun, usaha dan gaji, shift dan template jadwal, lokasi absen')}</ul></section>`}
        <section class="bagian"><ul class="daftar">${tombol(html`data-aksi="keluar"`, kotak('sign-out', 'merah'), 'Keluar')}</ul></section>`;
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
let pengajuanTim = [], hariIniTim = [];
const anggota = (id) => tim.find((k) => k.id === id);
const muatPengajuanTim = async () => {
    // Pengajuan orang yang sudah tidak di timnya tidak dijawab lagi dari sini
    pengajuanTim = (await cari('pengajuan', ['atasanId', '==', idSaya])).filter((p) => anggota(p.karyawanId) && !(p.jenis === 'profil' && p.status === 'menunggu')); // ganti profil jenis lama dijawab HR
};
const usahaDari = async (k) => (k.perusahaanId === usaha.id ? usaha : ambil('perusahaan', k.perusahaanId));

// Setiap anggota tim: jadwal dan absen hari ini (hariIniTim), serta rekap bulan ini untuk profil dan check log-nya (laporan)
let laporan = [];
const muatKehadiranTim = async (profil) => {
    if (!tim.length) {
        pengajuanTim = [];
        return [];
    }
    const sekarang = Date.now(), hariIni = tanggalDari(sekarang), b = hariIni.slice(0, 7);
    const [absensiTim] = await Promise.all([Promise.all(tim.map((k) => cari('absensi', ['karyawanId', '==', k.id], ['bulan', '==', b]))), muatPengajuanTim(), profil]);
    const usahaTim = await Promise.all(tim.map(usahaDari));
    const data = tim.map((k, i) => {
        const dasar = { karyawan: k, perusahaan: usahaTim[i], pengajuan: pengajuanTim.filter((p) => p.karyawanId === k.id), sekarang };
        return { k, u: usahaTim[i], dasar, absensi: absensiTim[i], absen: absensiTim[i].find((a) => a.tanggal === hariIni) };
    });
    hariIniTim = data.map(({ k, u, dasar, absen }) => ({ k, absen, toleransi: u.aturan?.toleransiMenit ?? 0, tanggal: hariIni, sekarang, ...statusHari({ ...dasar, tanggal: hariIni, absen }) }));
    laporan = data.map(({ k, u, dasar, absensi }) => ({ k, namaUsaha: u.nama, ...rekapKehadiran({ ...dasar, absensi, awal: `${b}-01`, akhir: hariIni }) }));
    return hariIniTim;
};
// Kondisi hari ini satu anggota: warna titik di foto profil dan keterangan di kanan
const hariTim = (d) => {
    const lewat = d.kode === 'belum' && d.shift && d.sekarang > rentangShift(d.tanggal, d.shift).masuk + d.toleransi * 6e4;
    const titik = d.absen ? (d.menitTelat || d.lemburKurang ? 'merah' : 'hijau') : lewat ? 'merah' : '';
    const kanan = d.absen ? html`${jamAbsen(d.absen, d)}<br>${status(d)} ${ketLembur(d)}` : d.kode === 'belum' ? html`<span class="status ${lewat && 'merah'}">Belum absen</span>` : status(d);
    return { titik, kanan };
};
const fotoTim = (k, titik) => html`<span class="dengan-titik">${inisial(k.nama, k.foto)}${titik && html`<span class="titik ${titik}"></span>`}</span>`;

// Tim saya: tertutup hanya foto profil, dibuka berisi jadwal dan jam absen hari ini. Rincian ada di profil anggota.
const jadwalTim = (d) => (d.shift ? `${d.shift.nama}, ${jamShift(d.shift)}` : bebasAbsen(d.k) ? 'Bebas absen' : 'Tidak ada jadwal');
const kartuTim = (hadir, menunggu) => {
    const data = hadir.map((d) => ({ d, ...hariTim(d) }));
    const sudah = hadir.filter((d) => d.absen).length;
    return html`<section class="bagian"><details class="lipat">
        <summary><span><h2>Tim saya</h2><small>${hadir.length} orang, ${sudah} sudah absen</small>${menunggu > 0 && html`<small class="perlu">${menunggu} pengajuan menunggu</small>`}</span>
            <span class="tumpuk">${data.slice(0, 4).map((x) => fotoTim(x.d.k, x.titik))}${data.length > 4 && html`<span class="inisial">+${data.length - 4}</span>`}</span>${ikon('caret-down')}</summary>
        <ul class="daftar">
            <li><button class="baris" data-tab-isi="tim">${kotak('paper-plane-tilt', menunggu ? 'emas' : '')}<span><strong>${menunggu ? `${menunggu} pengajuan menunggu` : 'Pengajuan tim'}</strong><small>Setujui atau tolak dari sini</small></span>${ikon('caret-right')}</button></li>
            ${data.map(({ d, titik, kanan }) => html`<li><button class="baris" data-aksi="log-tim" data-id="${d.k.id}" aria-label="Profil ${d.k.nama}">${fotoTim(d.k, titik)}
                <span><strong>${d.k.nama}</strong><small>${jadwalTim(d)}</small></span><span class="kanan">${kanan}</span></button></li>`)}
        </ul></details></section>`;
};
// Profil anggota tim: hari ini, rekap bulan ini, lalu check log per hari
const dialogLogTim = (id) => {
    const l = laporan.find((x) => x.k.id === id), d = hariIniTim.find((x) => x.k.id === id);
    const { titik, kanan } = hariTim(d), r = l.rekap;
    const tampak = l.hari.filter((h) => h.kode !== 'luar').reverse();
    const lain = ketRekap(r);
    dialog({
        judul: l.k.nama,
        isi: html`<div class="profil-tim">${fotoTim(l.k, titik)}<p><strong>${l.k.jabatan || 'Karyawan'}</strong><small>${[l.k.nomor, l.namaUsaha].filter(Boolean).join(', ')}</small></p></div>
            <h3>Hari ini</h3><ul class="daftar"><li class="baris"><span><strong>${jadwalTim(d)}</strong></span><span class="kanan">${kanan}</span></li></ul>
            <h3>${namaBulan(tanggalDari(Date.now()).slice(0, 7))}, sampai hari ini</h3>${ubinRekap(r)}${lain && html`<p class="ket ringkas">Total: ${lain}.</p>`}
            <h3>Check log</h3>${tampak.length ? html`<ul class="daftar">${tampak.map((h) => barisHari(h, false))}</ul>` : kosong('Belum ada catatan', 'Absen bulan ini akan muncul di sini.')}`,
    });
};

const layarTim = async () => {
    await muatTim();
    await muatPengajuanTim();
    const hariIni = tanggalDari(Date.now()), batas = tambahHari(hariIni, -30);
    const menunggu = pengajuanTim.filter((p) => p.status === 'menunggu').sort((a, b) => (a.mulai < b.mulai ? -1 : 1));
    const sudah = pengajuanTim.filter((p) => p.status !== 'menunggu' && p.selesai >= batas).sort((a, b) => (a.mulai < b.mulai ? 1 : -1));
    const ketCuti = async (p) => {
        const k = anggota(p.karyawanId), u = await usahaDari(k);
        return `${hariKerja(k, u, p)} hari kerja, sisa cuti ${sisaCuti(k, u, pengajuanTim.filter((x) => x.karyawanId === k.id), p.mulai.slice(0, 4))} hari${cutiAktif(k, hariIni) ? '' : ', belum 1 tahun bekerja'}`;
    };
    const baris = async (p) => html`<li class="baris baris-pengajuan">${kotak(...IKON_PENGAJUAN[p.jenis])}<div><strong>${anggota(p.karyawanId).nama}</strong><small>${JENIS_PENGAJUAN[p.jenis]}, ${ringkasPengajuan(p)}</small>${p.alasan && html`<small>${p.alasan}</small>`}${p.status === 'menunggu' && p.jenis === 'cuti' && html`<small>${await ketCuti(p)}</small>`}${p.balasan && html`<small>Alasan ditolak: ${p.balasan}</small>`}</div>
        <div class="kanan">${p.status === 'menunggu'
            ? html`<div class="aksi"><button class="tombol" data-aksi="tolak-tim" data-id="${p.id}">Tolak</button><button class="tombol utama" data-aksi="setujui-tim" data-id="${p.id}">Setujui</button></div>`
            : html`<span class="status ${STATUS_PENGAJUAN[p.status][0]}">${STATUS_PENGAJUAN[p.status][1]}</span>`}</div></li>`;
    return html`<div class="kepala-kembali"><button type="button" class="tombol-ikon" data-tab-isi="absen" aria-label="Kembali ke beranda">${ikon('arrow-left')}</button><h1>Tim saya</h1></div>
        <section class="bagian"><h2>Perlu dijawab</h2>${menunggu.length ? html`<ul class="daftar">${await Promise.all(menunggu.map(baris))}</ul>` : kosong('Semua sudah dijawab')}</section>
        ${sudah.length > 0 && html`<section class="bagian"><h2>Sudah dijawab, 30 hari terakhir</h2><ul class="daftar">${await Promise.all(sudah.map(baris))}</ul></section>`}
        <p class="ket" style="margin-top:16px">Jawabanmu langsung berlaku. Kalau keliru, minta HR mengubahnya.</p>`;
};
const jawabTim = async (id, jawaban, balasan = '') => {
    const p = pengajuanTim.find((x) => x.id === id);
    await jawabPengajuan(p, jawaban, balasan, uidSaya).catch((error) => { if (!error.code) tampil(); throw error; });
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
    const menuHr = e.target.closest('[data-hr]');
    if (menuHr) return keHr(menuHr, menuHr.dataset.hr);
    const tombol = e.target.closest('[data-aksi]');
    if (!tombol) return;
    const { aksi, id } = tombol.dataset;
    if (aksi === 'ulang') tampil();
    if (aksi === 'detail-hari') dialogDetailHari(id);
    if (aksi === 'absen') dialogAbsen();
    if (aksi === 'terkunci') toast(KUNCI_SINGKAT);
    if (aksi === 'log-tim') dialogLogTim(id);
    if (aksi === 'ganti-sandi') dialogSandi();
    if (aksi === 'ubah-data') kerjakan(tombol, dialogUbahData);
    if (aksi === 'batal-data') kerjakan(tombol, async () => { await simpan(['perubahan', saya.id, null]); toast('Perubahan data dibatalkan'); await muatPengajuan(); tampil(); });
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
