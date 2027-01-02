// Layar HR dan manager usaha: semua usaha, karyawan, kehadiran, pengajuan, gaji, dan hutang.
// Manager melihat usaha yang dipegangnya, owner melihat semua usaha; keduanya hanya bisa mengirim catatan, tidak mengubah apa pun.
import { ambil, buatLogin, cari, gantiSandi, hapusFotoSebelum, idBaru, keluar, kirimLinkSandi, lupakanLogin, pesanGagal, rapikanEmail, simpan, simpanBertahap, simpanDenganNomor, waktu, waktuServer } from './data.js?v=0e778b0a';
import { bebasAbsen, cutiAktif, daftarTanggal, hariKerja, dikunciSp, hitungGaji, jadwalBerlaku, jamDari, kontrakHabis, masaKerja, periodeGaji, rekapKehadiran, rentangShift, semuaMinggu, sisaCuti, sisaHutang, spAktif, statusHari, susunPengajuan, tambahHari, tanggalDari, waktuDari } from './gaji.js?v=0e778b0a';
import { bukaKaryawan } from './karyawan.js?v=0e778b0a';
import { aksiJadwal, bacaJadwal, gantiSatuTanggal, isianJadwal, jadwalSama, layarJadwal, pasangJadwal } from './jadwal.js?v=0e778b0a';
import { bacaPribadi, isiData, isianPribadi, jawabPengajuan, labelData, langkahJawabData, periksaHp } from './pengajuan.js?v=0e778b0a';
import { aksiAkun } from './akun.js?v=0e778b0a';
import { aksiCatatan, dialogSp, layarCatatan } from './catatan.js?v=0e778b0a';
import { aksiPengaturan, bukaBagian, gantiUsahaAtur, layarPengaturan } from './pengaturan.js?v=0e778b0a';
import { bukuExcel, cetakRekap, excelRekap, hasilRekap, pilihRekap, tabelRekap, unduhBuku } from './rekap.js?v=0e778b0a';
import { $, DATA_PRIBADI, IKON_PENGAJUAN, naikkanAngka, JENIS_PENGAJUAN, STATUS_KERJA, TINGKATAN, kelengkapan, MENGUBAH_DATA, STATUS_PENGAJUAN, angka, batang, bersyarat, cincin, dialog, durasi, gambar, geserBulan, html, ikon, inisial, isiSlip, isian, isianFoto, isianPengajuan, pasangFoto, isianRp, jamAbsen, jamShift, kerjakan, ketLembur, lipatForm, namaStatusKerja, teksMasaKerja, warnaPulang, kosong, kotak, namaBulan, pilihBulan, pilihan, ringkasPengajuan, rp, status, tglHari, tglPanjang, tglSedang, toast, ubin, memuat } from './ui.js?v=0e778b0a';

export const MENU = [
    ['hari-ini', 'Hari ini', 'sun-horizon'], ['pengajuan', 'Pengajuan', 'paper-plane-tilt'], ['jadwal', 'Jadwal', 'calendar-dots'],
    ['kehadiran', 'Kehadiran', 'calendar-check'], ['gaji', 'Gaji', 'wallet'], ['hutang', 'Hutang', 'handshake'], ['catatan', 'Catatan dan SP', 'note-pencil'], ['karyawan', 'Karyawan', 'users'], ['pengaturan', 'Pengaturan', 'gear'],
];
let app, uid, akunSaya, tab, bulan, usahaDipilih, cariNama, cariPengajuan = '', jenisPengajuan = '', nomorGambar = 0;
let usaha = [], karyawan = [], menunggu = [];
let perubahan = []; // perubahan data diri yang menunggu, hanya untuk HR
let pribadi = new Map(); // data pribadi per karyawan, hanya dimuat untuk HR
// Manager dan owner tidak absen di aplikasi; HR yang tersambung ke data karyawannya punya beranda absen
const PELIHAT = { manager: 'Manager', owner: 'Owner' }; // peran yang hanya melihat
export const ikutAbsen = (akun) => Boolean(akun.karyawanId) && !PELIHAT[akun.peran];
const absenSaya = () => ikutAbsen(akunSaya);
let digambar = 0; // kapan layar terakhir diperbarui
let rekapan = null; // pilihan rekap absen yang sedang dibuka: { awal, akhir, ids }
let layar = {}; // data yang sedang tampil, dipakai saat tombol ditekan

// Yang dipakai bersama layar Jadwal dan Pengaturan
const bersama = {
    get usaha() { return usaha; }, get karyawan() { return karyawan; },
    get usahaDipilih() { return usahaDipilih; }, set usahaDipilih(id) { usahaDipilih = id; },
    get lihatSaja() { return lihatSaja(); },
    tingkat: (k) => tingkat(k), ajakanGrup: () => ajakanGrup(),
    tampil: (diam) => tampil(diam), segarkan: () => segarkan(true), muat: (...a) => muat(...a), pengajuanSejak: (t) => pengajuanSejak(t),
    pemilikKomponen: async (id) => orang((await cari('upah')).find((u) => u.komponen?.[id] !== undefined)?.id)?.nama,
    buatLogin: (email) => buatLogin(email), kirimUndangan: (akun) => kirimUndangan(akun), infoAkun: (...a) => infoAkun(...a),
    // Tab Akun
    get akunSaya() { return akunSaya; }, get uid() { return uid; },
    ubahAkunSaya: (data) => { akunSaya = { ...akunSaya, ...data }; },
    gantiPassword: () => dialogSandi(),
};

const hariIni = () => tanggalDari(Date.now());
const usahaDari = (id) => usaha.find((u) => u.id === id);
const orang = (id) => karyawan.find((k) => k.id === id);
const dalamPilihan = (k) => k && (!usahaDipilih || k.perusahaanId === usahaDipilih);
const bekerjaDi = (k, awal, akhir) => (k.mulaiKerja ?? '') <= akhir && (!k.berhenti || k.berhenti >= awal);
const urutNama = (a, b) => a.nama.localeCompare(b.nama, 'id');
const kelompokkan = (daftar) => Map.groupBy ? Map.groupBy(daftar, (d) => d.karyawanId) : daftar.reduce((m, d) => m.set(d.karyawanId, [...(m.get(d.karyawanId) ?? []), d]), new Map());

const lihatSaja = () => akunSaya.peran in PELIHAT;
const perUsaha = () => akunSaya.peran === 'manager';
// Data lama belum punya tingkatan, jadi ditebak: yang punya tim dianggap supervisor
const tingkat = (k) => k.tingkat || (k.id === akunSaya.karyawanId ? 'hr' : tim(k.id).length ? 'supervisor' : 'staff');
// HR dan owner tidak terikat satu usaha. Tempatnya dokumen usaha "grup", dengan aturan gaji sendiri dan tanpa jadwal (`bebasAbsen` di gaji.js).
const GRUP = { id: 'grup', nama: 'Murni Grup' };
const tingkatGrup = (t) => ['hr', 'owner'].includes(t);
// asal: usaha orang-orang yang masuk. Pertama kali dibuat, aturannya disalin dari sana; shiftnya ikut supaya jadwal mereka tetap berlaku.
const isiGrup = (asal) => {
    const { tutup, ...dasar } = usahaDari(GRUP.id) ?? { ...asal[0], ...GRUP };
    const shift = new Map([...(dasar.shift ?? []), ...asal.flatMap((u) => u.shift ?? [])].map((s) => [s.id, s]));
    const templat = new Map([...(dasar.templat ?? []), ...asal.flatMap((u) => u.templat ?? [])].map((t) => [t.id, t]));
    return { ...dasar, shift: [...shift.values()], templat: [...templat.values()] };
};
const langkahGrup = ({ id, ...data }) => (usahaDari(id)?.shift?.length === data.shift.length && (usahaDari(id).templat?.length ?? 0) === data.templat.length ? [] : [['perusahaan', id, data, 'ganti']]);
const hutangPindah = async (id, perusahaanId) => (await cari('hutang', ['karyawanId', '==', id])).filter((h) => sisaHutang(h) > 0).map((h) => ['hutang', h.id, { perusahaanId }]);
// Pemilik akun HR selalu dianggap HR, walau tingkatannya di data karyawan tertulis lain
const tingkatDiGrup = (k) => (k.id === akunSaya.karyawanId && !tingkatGrup(tingkat(k)) ? 'hr' : tingkat(k));
const belumDiGrup = () => karyawan.filter((k) => tingkatGrup(tingkatDiGrup(k)) && k.perusahaanId !== GRUP.id && (!k.berhenti || k.berhenti >= hariIni()));
const ajakanGrup = () => !lihatSaja() && belumDiGrup().length > 0 && html`<ul class="daftar jarak-atas"><li><button class="baris" data-aksi="pindah-grup">${kotak('buildings', 'emas')}<span><strong>Pindahkan HR dan owner ke Murni Grup</strong><small>${belumDiGrup().map((k) => k.nama).join(', ')} masih tercatat di satu usaha</small></span>${ikon('caret-right')}</button></li></ul>`;
const pindahGrup = () => {
    const daftar = belumDiGrup();
    dialog({
        judul: 'Pindahkan ke Murni Grup', tombol: 'Pindahkan',
        isi: html`<ul class="daftar">${daftar.map((k) => html`<li class="baris">${inisial(k.nama, k.foto)}<div><strong>${k.nama}</strong><small>${k.jabatan}, ${usahaDari(k.perusahaanId)?.nama}</small></div></li>`)}</ul>
            <p class="ket" style="margin-top:16px">Gaji dan riwayat absennya tetap. Di Murni Grup tidak ada jadwal: mereka bebas absen kapan saja dan dari mana saja, jadi tidak dihitung telat atau tanpa kabar. Gajinya dihitung di Murni Grup, dan manager usaha tidak lagi melihat datanya.</p>`,
        simpan: async () => {
            const langkah = await Promise.all(daftar.map(async (k) => [
                ['karyawan', k.id, { perusahaanId: GRUP.id, tingkat: tingkatDiGrup(k) }],
                ...(await ambil('upah', k.id) ? [['upah', k.id, { perusahaanId: GRUP.id }]] : []),
                ...await hutangPindah(k.id, GRUP.id),
            ]));
            await simpan(...langkahGrup(isiGrup(daftar.map((k) => usahaDari(k.perusahaanId)))), ...langkah.flat());
            toast('Dipindahkan ke Murni Grup');
            await segarkan(true);
        },
    });
};
const namaTingkat = (k) => TINGKATAN.find(([id]) => id === tingkat(k))?.[1];
// Manager hanya boleh membaca dokumen usahanya, jadi setiap pencarian disaring per usaha.
// Syaratnya hanya boleh berupa "==": gabungan dengan rentang butuh indeks tambahan di Firebase.
const muat = async (koleksi, ...syarat) => (perUsaha()
    ? (await Promise.all((akunSaya.usaha ?? []).map((id) => cari(koleksi, ['perusahaanId', '==', id], ...syarat)))).flat()
    : cari(koleksi, ...syarat));
const muatPerubahan = async () => (lihatSaja() ? [] : cari('perubahan', ['status', '==', 'menunggu']));
const muatInduk = async () => {
    [usaha, karyawan, menunggu, perubahan] = await Promise.all([
        perUsaha() ? Promise.all((akunSaya.usaha ?? []).map((id) => ambil('perusahaan', id))).then((d) => d.filter(Boolean)) : cari('perusahaan'),
        muat('karyawan'), muat('pengajuan', ['status', '==', 'menunggu']), muatPerubahan(),
    ]);
    usaha.sort(urutNama);
    karyawan.sort(urutNama);
};
// Pengajuan yang selesai pada atau setelah tanggal itu
const pengajuanSejak = async (awal) => (perUsaha() ? await muat('pengajuan') : await cari('pengajuan', ['selesai', '>=', awal])).filter((p) => p.selesai >= awal);
// Absen dan pengajuan yang menyentuh rentang tanggal, dikelompokkan per karyawan
const muatRentang = async (awal, akhir) => {
    const bulanan = async () => {
        const daftarBulan = [...new Set(daftarTanggal(awal, akhir).map((t) => t.slice(0, 7)))];
        return (await Promise.all(daftarBulan.map((b) => muat('absensi', ['bulan', '==', b])))).flat().filter((a) => a.tanggal >= awal && a.tanggal <= akhir);
    };
    const [absensi, pengajuan] = await Promise.all([
        perUsaha() ? bulanan() : cari('absensi', ['tanggal', '>=', awal], ['tanggal', '<=', akhir]),
        pengajuanSejak(awal),
    ]);
    return { absensi: kelompokkan(absensi), pengajuan: kelompokkan(pengajuan.filter((p) => p.mulai <= akhir)) };
};

// Untuk lencana di beranda HR dan manager
export const jumlahMenunggu = async (akun) => (akun.peran === 'manager'
    ? (await Promise.all((akun.usaha ?? []).map((id) => cari('pengajuan', ['perusahaanId', '==', id], ['status', '==', 'menunggu'])))).flat()
    : (await Promise.all(['pengajuan', 'perubahan'].map((koleksi) => cari(koleksi, ['status', '==', 'menunggu'])))).flat()).length;

// Foto absen lebih dari 2 bulan dihapus sekali sehari saat HR membuka aplikasi. Jam dan lokasi absennya tetap.
const UMUR_FOTO = 60;
export const bersihkanFoto = async () => {
    const kunci = 'murni-hr-hapus-foto';
    if (localStorage.getItem(kunci) === hariIni()) return;
    try {
        for (let n = 0; n < 5 && (await hapusFotoSebelum(tambahHari(hariIni(), -UMUR_FOTO))) === 100; n++);
        localStorage.setItem(kunci, hariIni());
    } catch (error) {
        console.warn('Foto absen lama belum terhapus, dicoba lagi saat aplikasi dibuka', error);
    }
};

// mulai: menu yang langsung dibuka, misalnya dari ikon di beranda
export const bukaHr = async (el, idPengguna, akun, mulai) => {
    app = el;
    uid = idPengguna;
    akunSaya = akun;
    await muatInduk();
    tab = mulai ?? (usaha.length || lihatSaja() ? 'hari-ini' : 'pengaturan');
    if (!usaha.length) bukaBagian('usaha');
    bulan = hariIni().slice(0, 7);
    usahaDipilih = usaha.length === 1 ? usaha[0].id : '';
    cariNama = '';
    rekapan = null;
    const menu = MENU.filter(([id]) => !(lihatSaja() && id === 'pengaturan'));
    gambar(app, html`<div class="hr ${lihatSaja() && 'lihat-saja'}">
        <div class="latar-menu" aria-hidden="true"></div>
        <nav aria-label="Menu"><p><img src="ikon.svg" alt="">Asta Socia</p>${lihatSaja() && html`<p class="peran">${perUsaha() ? 'Manager' : `Owner, ${GRUP.nama}`}: ${akunSaya.nama ?? ''}</p>`}
            ${absenSaya() && html`<button type="button" data-beranda>${ikon('house')}Beranda</button>`}
            ${menu.map(([id, nama, i]) => html`<button type="button" data-tab="${id}">${ikon(i)}${nama}${id === 'pengajuan' && html`<span class="jumlah" hidden></span>`}</button>`)}
            <button type="button" class="dorong" data-sandi>${ikon('key')}Ganti password</button>
            <button type="button" data-keluar>${ikon('sign-out')}Keluar</button>
        </nav>
        <div class="hr-isi"><header class="hr-atas"><h1></h1><select id="pilih-usaha" aria-label="Usaha"></select></header><main></main>
        <nav class="menu-bawah" aria-label="Menu utama">${absenSaya() && html`<button type="button" data-beranda>${ikon('house')}Beranda</button>`}${(absenSaya() ? ['pengajuan', 'jadwal', 'gaji'] : ['hari-ini', 'pengajuan', 'jadwal', 'gaji']).map((id) => MENU.find((m) => m[0] === id)).map(([id, nama, i]) => html`<button type="button" data-tab="${id}">${ikon(i)}${nama}${id === 'pengajuan' && html`<span class="jumlah" hidden></span>`}</button>`)}<button type="button" class="buka-menu">${ikon('list')}Lainnya</button></nav></div>
    </div>`);
    const wadah = $('.hr', app);
    const tutupMenu = () => { wadah.classList.remove('menu-terbuka'); document.body.classList.remove('kunci-gulir'); };
    $('.buka-menu', app).addEventListener('click', (e) => { e.stopPropagation(); wadah.classList.add('menu-terbuka'); document.body.classList.add('kunci-gulir'); });
    wadah.addEventListener('click', (e) => {
        const menu = e.target.closest('[data-tab]');
        if (menu?.dataset.bagian) bukaBagian(menu.dataset.bagian);
        if (menu) { tab = menu.dataset.tab; rekapan = null; scrollTo(0, 0); tampil(); }
        if (menu || e.target.closest('.latar-menu')) tutupMenu();
    });
    app.querySelectorAll('[data-beranda]').forEach((b) => b.addEventListener('click', () => bukaKaryawan(app, akunSaya.karyawanId, uid, akunSaya)));
    $('[data-keluar]', app).addEventListener('click', (e) => kerjakan(e.currentTarget, keluar));
    $('[data-sandi]', app).addEventListener('click', dialogSandi);
    $('#pilih-usaha').addEventListener('change', (e) => { usahaDipilih = e.target.value; tampil(); });
    $('main', app).addEventListener('click', tekan);
    $('main', app).addEventListener('change', (e) => {
        if (e.target.dataset.jadwal) gantiSatuTanggal(e.target);
        if (e.target.id === 'usaha-atur') gantiUsahaAtur(e.target.value);
        if (e.target.id === 'saring-akun') { saringAkun = e.target.value; gambar($('#hasil-cari'), daftarKaryawan()); }
        if (e.target.id === 'saring-pengajuan') { jenisPengajuan = e.target.value; gambar($('#hasil-pengajuan'), daftarPengajuan()); }
    });
    $('main', app).addEventListener('input', (e) => {
        if (e.target.id === 'cari') { cariNama = e.target.value; gambar($('#hasil-cari'), daftarKaryawan()); }
        if (e.target.id === 'cari-pengajuan') { cariPengajuan = e.target.value; gambar($('#hasil-pengajuan'), daftarPengajuan()); }
    });
    await tampil();
    if (akunSaya.peran === 'hr') bersihkanFoto(); // terakhir, karena ikut mengunduh foto
};

const perbaruiLencana = () => app.querySelectorAll('.jumlah').forEach((badge) => {
    badge.textContent = menunggu.length + perubahan.length;
    badge.hidden = badge.textContent === '0';
});

// diam: mengganti isi tanpa layar memuat, supaya posisi gulir tidak melompat
const tampil = async (diam) => {
    const nomor = ++nomorGambar;
    digambar = Date.now();
    app.querySelectorAll('[data-tab]').forEach((t) => (t.dataset.tab === tab ? t.setAttribute('aria-current', 'page') : t.removeAttribute('aria-current')));
    $('h1', app).textContent = MENU.find(([id]) => id === tab)[1];
    const main = $('main', app), pilih = $('#pilih-usaha');
    pilih.hidden = tab === 'pengaturan' || usaha.length < 2 || (tab === 'kehadiran' && Boolean(rekapan)); // rekap punya pilihan usahanya sendiri
    gambar(pilih, html`<option value="">Semua usaha</option>${usaha.map((u) => html`<option value="${u.id}" ${u.id === usahaDipilih && 'selected'}>${u.nama}</option>`)}`);
    perbaruiLencana();
    $('.buka-menu', app).classList.toggle('aktif', !$('.menu-bawah [aria-current]', app));
    if (diam !== true) gambar(main, memuat());
    try {
        const isi = await { 'hari-ini': layarHariIni, pengajuan: layarPengajuan, jadwal: () => layarJadwal(bersama), kehadiran: layarKehadiran, gaji: layarGaji, hutang: layarHutang, catatan: () => layarCatatan(bersama), karyawan: layarKaryawan, pengaturan: () => layarPengaturan(bersama) }[tab]();
        if (nomor !== nomorGambar) return;
        perbaruiLencana();
        const geser = diam === true ? [...main.querySelectorAll('.gulir')].map((g) => g.scrollLeft) : [];
        main.toggleAttribute('data-diam', diam === true); // isi yang hanya diperbarui tidak dianimasikan ulang
        gambar(main, isi);
        if (diam !== true) naikkanAngka(main);
        main.querySelectorAll('.gulir').forEach((g, i) => {
            // Di HP, tabel jadwal langsung menampilkan hari ini
            const kolom = $('.hari-ini', g);
            g.scrollLeft = geser[i] ?? (kolom ? kolom.offsetLeft - $('th', g).offsetWidth : 0);
        });
    } catch (error) {
        if (nomor === nomorGambar) gambar(main, html`${kosong('Data belum bisa dimuat', pesanGagal(error))}<p style="text-align:center;margin-top:16px"><button class="tombol" data-aksi="ulang">Coba lagi</button></p>`);
    }
};
const segarkan = async (diam) => { await muatInduk(); await tampil(diam); };
// Layar yang ditinggal lama diperbarui saat dibuka lagi; kalau tanggalnya sudah berganti, menu apa pun
const MENIT_BASI = 15;
document.addEventListener('visibilitychange', async () => {
    if (document.hidden || !app || !$('.hr', app) || document.querySelector('dialog[open]')) return;
    const lama = tanggalDari(digambar), ganti = lama !== hariIni();
    if (!ganti && (!['hari-ini', 'pengajuan'].includes(tab) || Date.now() - digambar < MENIT_BASI * 6e4)) return;
    if (ganti && bulan === lama.slice(0, 7)) bulan = hariIni().slice(0, 7);
    try { await segarkan(true); } catch (error) { toast(pesanGagal(error)); }
});

// ---------- Hari ini ----------
// Tujuh hari sebelum hari ini: berapa yang masuk dari yang dijadwalkan
const grafikMinggu = (tanggal, sekarang, absensi, pengajuan) => {
    const hari = daftarTanggal(tambahHari(tanggal, -7), tambahHari(tanggal, -1)).map((t) => {
        const s = karyawan.filter((k) => dalamPilihan(k) && !bebasAbsen(k) && bekerjaDi(k, t, t)).map((k) => statusHari({ karyawan: k, perusahaan: usahaDari(k.perusahaanId), tanggal: t, absen: absensi.get(k.id)?.find((a) => a.tanggal === t), pengajuan: pengajuan.get(k.id), sekarang }).kode);
        return { t, masuk: s.filter((x) => x === 'hadir').length, wajib: s.filter((x) => ['hadir', 'alpa', 'sakit', 'izin', 'cuti'].includes(x)).length };
    });
    if (!hari.some((h) => h.wajib)) return '';
    return html`<figure class="kartu grafik"><figcaption><strong>7 hari terakhir</strong><small>Yang masuk dari yang dijadwalkan</small></figcaption>
        <ol>${hari.map((h) => html`<li aria-label="${tglHari(h.t)}: ${h.masuk} dari ${h.wajib} orang masuk"><b>${h.wajib ? `${h.masuk}/${h.wajib}` : '–'}</b><span><i style="height:${h.wajib ? h.masuk / h.wajib * 100 : 0}%"></i></span><small>${tglHari(h.t).split(',')[0]}</small></li>`)}</ol></figure>`;
};
// Kontrak dan masa percobaan yang perlu diperbarui
const teksKontrak = ({ sisa }) => (sisa < 0 ? `Sudah habis ${-sisa} hari lalu` : sisa ? `Habis ${sisa} hari lagi` : 'Habis hari ini');
const tandaKontrak = (k) => {
    const habis = kontrakHabis(k, hariIni());
    return habis && html`<span class="status ${habis.sisa < 0 ? 'merah' : 'jingga'}">${teksKontrak(habis)}</span>`;
};
const daftarKontrak = () => {
    const perlu = karyawan.filter((k) => dalamPilihan(k) && kontrakHabis(k, hariIni())).sort((a, b) => (a.akhirKontrak < b.akhirKontrak ? -1 : 1));
    return perlu.length > 0 && html`<section class="bagian jarak-bawah"><h2>Kontrak perlu diperbarui (${perlu.length})</h2><ul class="daftar">${perlu.map((k) => html`<li><button class="baris" data-aksi="${lihatSaja() ? 'ubah-karyawan' : 'kontrak'}" data-id="${k.id}">${inisial(k.nama, k.foto)}<span><strong>${k.nama}</strong><small>${namaStatusKerja(k)}</small>${tandaKontrak(k)}</span>${ikon('caret-right')}</button></li>`)}</ul></section>`;
};
const dialogKontrak = (k) => dialog({
    judul: `Kontrak ${k.nama}`,
    isi: html`<p class="ringkas">${namaStatusKerja(k)}.${masaKerja(k, hariIni()) ? ` Sudah bekerja ${teksMasaKerja(masaKerja(k, hariIni())).toLowerCase()}.` : ''}</p>
        ${pilihan('statusKerja', 'Status kerja', STATUS_KERJA, k.statusKerja)}
        <div data-kalau="statusKerja=kontrak|percobaan">${isian('akhirKontrak', 'Diperpanjang sampai', { jenis: 'date', nilai: k.akhirKontrak, atribut: `required min="${hariIni()}" data-salah="pilih tanggal berakhir yang baru."` })}</div>
        <p class="ket">Kalau diangkat menjadi karyawan tetap, pilih Tetap. Tanggal berakhirnya ikut dihapus. Yang tidak diperpanjang ditandai berhenti dari menu Karyawan.</p>`,
    pasang: bersyarat,
    simpan: async ({ statusKerja, akhirKontrak = '' }) => {
        await simpan(['karyawan', k.id, { statusKerja, akhirKontrak }]);
        toast(`Status kerja ${k.nama} disimpan`);
        await segarkan(true);
    },
});
// Membuka WhatsApp dengan pesan yang sudah terisi; HR sendiri yang mengirimnya
const nomorWa = (hp) => (hp ?? '').replace(/\D/g, '').replace(/^0/, '62');
const tombolIngat = (k, pesan) => {
    const nomor = nomorWa(k.hp);
    return nomor && html`<a class="tombol ingat" href="https://wa.me/${nomor}?text=${encodeURIComponent(pesan)}" target="_blank" rel="noopener" aria-label="Ingatkan ${k.nama} lewat WhatsApp">${ikon('whatsapp-logo')}<span>Ingatkan</span></a>`;
};
const layarHariIni = async () => {
    const tanggal = hariIni(), sekarang = Date.now();
    const { absensi, pengajuan } = await muatRentang(tambahHari(tanggal, -7), tanggal);
    const daftar = karyawan.filter((k) => dalamPilihan(k) && bekerjaDi(k, tanggal, tanggal)).map((k) => {
        const perusahaan = usahaDari(k.perusahaanId), absen = absensi.get(k.id)?.find((a) => a.tanggal === tanggal);
        return { k, absen, ...statusHari({ karyawan: k, perusahaan, tanggal, absen, pengajuan: pengajuan.get(k.id), sekarang }) };
    });
    if (!daftar.length) return kosong('Belum ada karyawan', 'Tambahkan lewat menu Karyawan.');
    // Yang perlu diingatkan: belum masuk padahal shiftnya sudah mulai, atau belum pulang 30 menit setelah selesai
    const lewatPulang = (d) => d.absen && !d.absen.pulang && d.shift && sekarang > rentangShift(tanggal, d.shift).selesai + 30 * 6e4;
    const lewatJadwal = (d) => d.kode === 'belum' && sekarang > waktuDari(tanggal, d.shift.masuk);
    const kelompok = [
        ['Seharusnya sudah masuk', daftar.filter(lewatJadwal)],
        ['Belum absen pulang', daftar.filter(lewatPulang)],
        ['Sudah masuk', daftar.filter((d) => d.absen && !lewatPulang(d)).sort((a, b) => a.absen.masuk - b.absen.masuk)],
        ['Belum waktunya masuk', daftar.filter((d) => d.kode === 'belum' && !lewatJadwal(d))],
        ['Izin, sakit, atau cuti', daftar.filter((d) => ['izin', 'sakit', 'cuti'].includes(d.kode))],
        ['Libur', daftar.filter((d) => d.kode === 'libur')],
        ['Bebas absen, belum masuk', daftar.filter((d) => d.kode === 'bebas')],
    ].filter(([, isi]) => isi.length);
    layar = { hari: daftar.map((d) => ({ ...d, tanggal })) };
    const sudah = daftar.filter((d) => d.absen).length, izin = daftar.filter((d) => ['izin', 'sakit', 'cuti'].includes(d.kode)).length;
    const berjadwal = daftar.filter((d) => !bebasAbsen(d.k)), sudahWajib = berjadwal.filter((d) => d.absen).length, wajib = berjadwal.filter((d) => d.absen || d.kode === 'belum').length;
    const minta = [...menunggu, ...perubahan].filter((p) => dalamPilihan(orang(p.karyawanId))).length;
    return html`<div class="kepala"><p class="redup">${tglPanjang(tanggal)}</p><button type="button" class="tombol" data-aksi="segarkan">${ikon('arrows-clockwise')}Segarkan</button></div>
    ${!akunSaya.karyawanId && !lihatSaja() && html`<ul class="daftar jarak-atas"><li><button class="baris" data-aksi="lengkapi-saya">${kotak('fingerprint', 'emas')}<span><strong>Absen juga dari aplikasi ini</strong><small>Lengkapi datamu dulu. Berandamu lalu menampilkan jadwal dan tombol absen.</small></span>${ikon('caret-right')}</button></li></ul>`}
    ${minta > 0 && html`<ul class="daftar jarak-atas"><li><button class="baris" data-tab="pengajuan">${kotak('paper-plane-tilt', 'emas')}<span><strong>${minta} pengajuan menunggu jawaban</strong><small>${lihatSaja() ? 'Dijawab HR atau atasan masing-masing' : 'Cuti, izin, lembur, perubahan data, dan lainnya'}</small></span>${ikon('caret-right')}</button></li></ul>`}
    ${ajakanGrup()}
    ${daftarKontrak()}
    <div class="ringkasan">
        <div class="kartu kartu-cincin">${cincin(sudahWajib, wajib)}<div><strong>${wajib ? `${sudahWajib} dari ${wajib} orang sudah masuk` : 'Tidak ada yang dijadwalkan'}</strong><small>Tidak termasuk yang libur dan izin</small></div></div>
        ${grafikMinggu(tanggal, sekarang, absensi, pengajuan)}
        <div class="ubin-ubin">${ubin('check-circle', 'hijau', sudah, 'Sudah masuk')}${ubin('clock-countdown', 'jingga', daftar.filter((d) => d.menitTelat).length, 'Telat')}${ubin('warning-circle', 'merah', daftar.filter(lewatJadwal).length, 'Belum datang')}${ubin('file-text', 'biru', izin, 'Izin, sakit, cuti')}</div>
    </div>
    ${!lihatSaja() && html`<section class="bagian"><h2>Aksi cepat</h2><div class="aksi-cepat">
        <button type="button" data-aksi="catat-pengajuan">${kotak('file-text', 'biru')}Catat izin</button>
        <button type="button" data-aksi="tambah-hutang">${kotak('handshake', 'jingga')}Catat hutang</button>
        <button type="button" data-aksi="tambah-karyawan">${kotak('user-plus', 'hijau')}Karyawan baru</button>
        <button type="button" data-tab="kehadiran">${kotak('calendar-check')}Kehadiran</button></div></section>`}
    ${kelompok.map(([judul, isi]) => html`<section class="bagian"><h2>${judul} (${isi.length})</h2><ul class="daftar">${isi.map((d) => html`<li class="${(lewatJadwal(d) || lewatPulang(d)) && 'dengan-wa'}"><button class="baris" data-aksi="hari" data-id="${d.k.id}" data-tanggal="${tanggal}">${inisial(d.k.nama, d.k.foto)}
        <span><strong>${d.k.nama}</strong><small>${d.k.jabatan}${dikunciSp(d.k, tanggal) && ', absen ditutup karena SP 3'}${!usahaDipilih && `, ${usahaDari(d.k.perusahaanId).nama}`}</small></span>
        <span class="kanan">${d.absen ? html`${jamAbsen(d.absen, d)}<br>${status(d)} ${ketLembur(d)}` : d.shift ? html`<small>${d.shift.nama}</small>${d.shift.masuk}` : ''}</span>
    </button>${dikunciSp(d.k, tanggal) && !d.absen ? '' : lewatJadwal(d) ? tombolIngat(d.k, `Halo ${d.k.nama}, kamu belum absen masuk hari ini. Shiftmu mulai jam ${d.shift.masuk}. Buka Asta Socia untuk absen, atau kabari HR kalau berhalangan.`)
        : lewatPulang(d) && tombolIngat(d.k, `Halo ${d.k.nama}, kamu belum absen pulang hari ini. Buka Asta Socia untuk absen pulang.`)}</li>`)}</ul></section>`)}`;
};

// ---------- Satu hari satu karyawan: foto, lokasi, koreksi ----------
// kembali: membuka lagi daftar tanggal asalnya
const dialogHari = (h, kembali) => {
    const { k, tanggal, absen, shift } = h;
    const asalLembur = { jadwal: 'lembur wajib di jadwalnya selesai', otomatis: 'dihitung dari absen pulang', libur: 'masuk di hari liburnya', pengajuan: 'dari pengajuan yang disetujui', hr: 'diubah HR' }[h.asalLembur];
    const rincian = absen ? [
        ['Telat', h.menitTelat ? durasi(h.menitTelat) : 'Tidak telat', h.menitTelat > 0 && `Jadwal masuk ${shift.masuk}`],
        ['Lembur', h.jamLembur > 0 ? `${String(h.jamLembur).replace('.', ',')} jam` : 'Tidak ada', asalLembur && `${asalLembur[0].toUpperCase()}${asalLembur.slice(1)}`],
        shift?.lembur && ['Lembur wajib', h.lemburKurang ? `Kurang ${durasi(h.lemburKurang)}` : absen.pulang ? 'Selesai' : 'Belum absen pulang', `${String(shift.lembur).replace('.', ',')} jam, sampai ${shift.selesai}`],
        h.menitPulangCepat > (usahaDari(k.perusahaanId).aturan?.toleransiMenit ?? 0) && ['Pulang awal', durasi(h.menitPulangCepat), `Jadwal pulang ${shift.pulang}`],
    ].filter(Boolean) : [];
    const el = dialog({
        judul: k.nama,
        isi: html`<p>${tglPanjang(tanggal)}<br>${status(h, true)} ${ketLembur(h, true)}${h.shift && html` <span class="redup">Jadwal ${jamShift(h.shift)}</span>`}</p>
            ${absen && html`<div class="foto-absen" style="margin-top:16px">${['masuk', 'pulang'].map((jenis) => {
                const lokasi = absen[jenis === 'masuk' ? 'lokasiMasuk' : 'lokasiPulang'];
                const warna = jenis === 'masuk' ? (h.menitTelat ? 'jam-telat' : 'jam-tepat') : warnaPulang(h);
                return html`<div><div data-foto="${jenis}"></div><strong>${jenis === 'masuk' ? 'Masuk' : 'Pulang'} <span class="${absen[jenis] && warna}">${absen[jenis] ? jamDari(absen[jenis]) : '–'}</span></strong>${lokasi && html`<br><small>${lokasi.jarak === undefined ? lokasi.nama : `${lokasi.nama ? `${lokasi.nama}, ` : ''}${lokasi.jarak.toLocaleString('id-ID')} meter dari titik absen`}</small>`}</div>`;
            })}</div>`}
            ${absen?.koreksi && html`<p class="info">Dikoreksi ${tglSedang(tanggalDari(absen.koreksi.waktu))}: ${absen.koreksi.alasan}</p>`}
            ${absen?.perbaikan && html`<p class="info">Jamnya diperbaiki lewat pengajuan yang sudah disetujui.</p>`}
            ${rincian.length > 0 && html`<ul class="daftar jarak-atas">${rincian.map(([judul, isi, ket]) => html`<li class="baris"><div><strong>${judul}</strong>${ket && html`<small>${ket}</small>`}</div><span class="kanan"><strong>${isi}</strong></span></li>`)}</ul>`}
            ${kembali && html`<div class="aksi-dialog"><button type="button" class="tombol" id="semua-tanggal">${ikon('arrow-left')}Semua tanggal</button></div>`}
            ${!lihatSaja() && html`<div class="aksi-dialog"><button type="button" class="tombol" id="koreksi">${ikon('pencil-simple')}${absen ? 'Koreksi jam' : 'Catat absen manual'}</button>${absen && html`<button type="button" class="tombol" id="ubah-lembur">${ikon('clock-clockwise')}Ubah jam lembur</button>`}</div>`}`,
        pasang: (d) => {
            $('#semua-tanggal', d)?.addEventListener('click', () => { d.close(); kembali(); });
            $('#koreksi', d)?.addEventListener('click', () => { d.close(); dialogKoreksi(h); });
            $('#ubah-lembur', d)?.addEventListener('click', () => { d.close(); dialogLembur(h); });
        },
    });
    if (absen) ['masuk', 'pulang'].filter((j) => absen[j]).forEach(async (jenis) => {
        const tempat = $(`[data-foto=${jenis}]`, el);
        try {
            const foto = await ambil('foto', `${k.id}_${tanggal}_${jenis}`);
            gambar(tempat, foto ? html`<img src="${foto.gambar}" alt="Foto absen ${jenis} ${k.nama}">` : html`<small>Tanpa foto</small>`);
        } catch (error) { tempat.textContent = pesanGagal(error); }
    });
};
const dialogKoreksi = ({ k, tanggal, absen, shift }) => dialog({
    judul: `${absen ? 'Koreksi' : 'Catat'} absen ${k.nama}`,
    isi: html`<p class="ringkas">${tglPanjang(tanggal)}</p><div class="berdampingan">
        ${isian('masuk', 'Jam masuk', { jenis: 'time', nilai: absen ? jamDari(absen.masuk) : shift?.masuk, atribut: 'required' })}
        ${isian('pulang', 'Jam pulang', { jenis: 'time', nilai: absen?.pulang ? jamDari(absen.pulang) : '', ket: 'Kosongkan kalau belum pulang' })}</div>
        ${isian('alasan', 'Alasan', { atribut: 'required maxlength="200" placeholder="Misalnya: HP mati, dicek lewat CCTV" data-salah="tulis alasannya dulu."', ket: 'Karyawan bisa melihat alasan ini' })}`,
    simpan: async ({ masuk, pulang, alasan }) => {
        const pulangPada = pulang && waktuDari(pulang <= masuk ? tambahHari(tanggal, 1) : tanggal, pulang);
        await simpan(['absensi', `${k.id}_${tanggal}`, {
            ...(absen && Object.fromEntries(Object.entries(absen).filter(([f]) => ['lokasiMasuk', 'lokasiPulang'].includes(f)))),
            ...(typeof absen?.lemburJam === 'number' && { lemburJam: absen.lemburJam }),
            karyawanId: k.id, perusahaanId: k.perusahaanId, tanggal, bulan: tanggal.slice(0, 7), masuk: waktu(waktuDari(tanggal, masuk)),
            ...(pulangPada && { pulang: waktu(pulangPada) }),
            koreksi: { oleh: uid, waktu: waktuServer(), alasan: alasan.trim(), ...(absen && { semula: `${jamDari(absen.masuk)} – ${absen.pulang ? jamDari(absen.pulang) : ''}` }) },
        }, 'ganti']);
        toast('Absen diperbarui');
        tampil();
    },
});

// Mengganti jam lembur satu hari. Kosong berarti kembali ke hitungan otomatis atau pengajuan.
const dialogLembur = ({ k, tanggal, absen, jamLembur }) => dialog({
    judul: `Jam lembur ${k.nama}`,
    isi: html`<p class="ringkas">${tglPanjang(tanggal)}</p>${isian('jam', 'Jam lembur', { jenis: 'number', nilai: typeof absen.lemburJam === 'number' ? absen.lemburJam : '', atribut: `min="0" max="16" step="0.5" inputmode="decimal" placeholder="${jamLembur}"`, ket: 'Isi 0 kalau tidak ada lembur. Kosongkan untuk kembali ke hitungan aplikasi.' })}`,
    simpan: async ({ jam }) => {
        await simpan(['absensi', `${k.id}_${tanggal}`, { lemburJam: jam === '' ? null : Number(jam) }]);
        toast('Jam lembur disimpan');
        tampil();
    },
});

// ---------- Pengajuan ----------
const layarPengajuan = async () => {
    [menunggu, perubahan] = await Promise.all([muat('pengajuan', ['status', '==', 'menunggu']), muatPerubahan()]);
    const tahun = hariIni().slice(0, 4), batas = tambahHari(hariIni(), -60);
    // Cuti sejak awal tahun ikut dimuat untuk menghitung sisanya
    const semua = await pengajuanSejak(batas < `${tahun}-01-01` ? batas : `${tahun}-01-01`);
    layar = { pengajuan: [...menunggu, ...semua], semua, riwayat: semua.filter((p) => p.status !== 'menunggu' && p.selesai >= batas).sort((a, b) => (a.mulai < b.mulai ? 1 : -1)) };
    return html`<div class="alat"><input type="search" id="cari-pengajuan" class="cari" placeholder="Cari nama karyawan" aria-label="Cari pengajuan" value="${cariPengajuan}"><select id="saring-pengajuan" aria-label="Jenis pengajuan"><option value="">Semua jenis</option>${Object.entries(JENIS_PENGAJUAN).filter(([j]) => j !== 'profil').map(([j, nama]) => html`<option value="${j}" ${j === jenisPengajuan && 'selected'}>${nama}</option>`)}</select><button type="button" class="tombol ujung" data-aksi="segarkan">${ikon('arrows-clockwise')}Segarkan</button></div>
    <div id="hasil-pengajuan">${daftarPengajuan()}</div>`;
};
// Terpisah supaya mencari dan menyaring tidak membaca database lagi
const daftarPengajuan = () => {
    const { semua, riwayat } = layar;
    const ketCuti = (p) => {
        const k = orang(p.karyawanId), u = usahaDari(k.perusahaanId);
        return `${hariKerja(k, u, p)} hari kerja, sisa cuti ${sisaCuti(k, u, semua.filter((x) => x.karyawanId === k.id), p.mulai.slice(0, 4))} hari${cutiAktif(k, hariIni()) ? '' : ', belum 1 tahun bekerja'}`;
    };
    const atasanDari = (p) => p.atasanId && orang(p.atasanId)?.nama;
    const baris = (p) => html`<li class="baris baris-pengajuan">${kotak(...IKON_PENGAJUAN[p.jenis])}<div><strong>${orang(p.karyawanId).nama}</strong><small>${JENIS_PENGAJUAN[p.jenis]}, ${ringkasPengajuan(p)}${!usahaDipilih && `, ${usahaDari(orang(p.karyawanId).perusahaanId)?.nama ?? ''}`}</small>${p.alasan && html`<small>${p.alasan}</small>`}${p.status === 'menunggu' && p.jenis === 'cuti' && html`<small>${ketCuti(p)}</small>`}${p.balasan && html`<small>Alasan ditolak: ${p.balasan}</small>`}${atasanDari(p) && html`<small>Atasan: ${atasanDari(p)}</small>`}</div>
        <div class="kanan">${p.status === 'menunggu' && !lihatSaja()
            ? html`<div class="aksi"><button class="tombol" data-aksi="tolak" data-id="${p.id}">Tolak</button><button class="tombol utama" data-aksi="setujui" data-id="${p.id}">Setujui</button></div>`
            : html`<span class="status ${STATUS_PENGAJUAN[p.status][0]}">${STATUS_PENGAJUAN[p.status][1]}</span>${!lihatSaja() && !(p.status === 'disetujui' && MENGUBAH_DATA.includes(p.jenis)) && html`<br><button class="tautan" data-aksi="batal-jawab" data-id="${p.id}">Ubah jawaban</button>`}`}</div></li>`;
    const kata = cariPengajuan.trim().toLowerCase();
    const saring = (daftar) => daftar.filter((p) => {
        const k = orang(p.karyawanId);
        return dalamPilihan(k) && (!jenisPengajuan || p.jenis === jenisPengajuan) && (!kata || k.nama.toLowerCase().includes(kata));
    });
    const perlu = saring(menunggu).sort((a, b) => (a.mulai < b.mulai ? -1 : 1)), sudah = saring(riwayat), ubahData = perubahan.filter((p) => dalamPilihan(orang(p.karyawanId)) && (!kata || orang(p.id).nama.toLowerCase().includes(kata)));
    return html`${ubahData.length > 0 && html`<div class="kepala"><h2>Perubahan data</h2></div><ul class="daftar jarak-bawah">${ubahData.map((p) => html`<li><button class="baris" data-aksi="periksa-data" data-id="${p.id}">${inisial(orang(p.id).nama, orang(p.id).foto)}<span><strong>${orang(p.id).nama}</strong><small>${labelData(Object.keys(p.data))}</small></span><span class="status jingga">Periksa</span>${ikon('caret-right')}</button></li>`)}</ul>`}<div class="kepala"><h2>${lihatSaja() ? 'Menunggu jawaban' : 'Perlu dijawab'}</h2>${!lihatSaja() && html`<button class="tombol" data-aksi="catat-pengajuan">${ikon('plus')}Catat izin atau lembur</button>`}</div>${perlu.length ? html`<ul class="daftar">${perlu.map(baris)}</ul>` : kosong(kata || jenisPengajuan ? 'Tidak ada yang cocok' : 'Semua sudah dijawab')}
        ${sudah.length > 0 && html`<section class="bagian"><h2>Sudah dijawab, 60 hari terakhir</h2><ul class="daftar">${sudah.map(baris)}</ul></section>`}`;
};
const catatPengajuan = () => {
    if (!pilihKaryawan().length) return toast('Tambahkan karyawan dulu.');
    dialog({
        judul: 'Catat izin atau lembur',
        isi: html`<p class="ringkas">Untuk karyawan yang menyampaikannya langsung ke HR. Langsung tercatat sebagai disetujui. Jam absen, jadwal, dan profil diubah langsung di menunya masing-masing.</p>${pilihan('karyawanId', 'Karyawan', pilihKaryawan())}${isianPengajuan(hariIni(), 'izin', { jenisnya: ['cuti', 'izin', 'sakit', 'lembur'] })}<p class="ket" data-kalau="jenis=cuti">HR tetap bisa mencatat cuti untuk yang belum 1 tahun bekerja.</p>`,
        pasang: bersyarat,
        simpan: async (f) => {
            const k = orang(f.karyawanId), lama = await cari('pengajuan', ['karyawanId', '==', k.id]);
            await simpan(['pengajuan', idBaru('pengajuan'), { ...susunPengajuan(f, k, usahaDari(k.perusahaanId), lama), status: 'disetujui', dijawabOleh: uid, dibuat: waktuServer() }]);
            toast(`${JENIS_PENGAJUAN[f.jenis]} ${k.nama} dicatat`);
            tampil(true);
        },
    });
};
const jawab = async (id, jawaban, balasan = '') => {
    const p = layar.pengajuan.find((x) => x.id === id);
    await jawabPengajuan(p, jawaban, balasan, uid).catch((error) => { if (!error.code) tampil(true); throw error; });
    menunggu = menunggu.filter((x) => x.id !== id);
    toast({ disetujui: 'Pengajuan disetujui', ditolak: 'Pengajuan ditolak', menunggu: 'Pengajuan kembali menunggu jawaban' }[jawaban]);
    // Ganti shift dan ganti profil mengubah data karyawan yang sedang dimuat
    await (jawaban === 'disetujui' && MENGUBAH_DATA.includes(p.jenis) ? segarkan(true) : tampil());
};

// Perubahan data diri hanya dijawab HR, karena berisi NIK dan rekening
const periksaData = async (id) => {
    const [p, lamaPribadi] = await Promise.all([ambil('perubahan', id), ambil('pribadi', id)]);
    if (p?.status !== 'menunggu') { toast('Perubahan ini sudah dijawab atau dibatalkan'); return segarkan(true); }
    const k = orang(id), lama = { ...lamaPribadi, nama: k.nama, hp: k.hp, foto: k.foto };
    const jawabData = async (jawaban, balasan = '') => {
        // Karyawan bisa mengirim ulang selagi dialog ini terbuka
        const terbaru = await ambil('perubahan', id);
        if (terbaru?.status !== 'menunggu' || Object.keys({ ...terbaru.data, ...p.data }).some((n) => terbaru.data[n] !== p.data[n])) throw new Error(`${k.nama} baru saja mengubah isinya. Tutup, lalu periksa lagi.`);
        await simpan(...langkahJawabData(p, jawaban, balasan, uid));
        toast(jawaban === 'disetujui' ? `Data ${k.nama} diperbarui` : 'Perubahan data ditolak');
        await segarkan(true);
    };
    const nilai = (n, v) => (n === 'foto' ? inisial(k.nama, v) : isiData(n, v));
    dialog({
        judul: `Perubahan data ${k.nama}`, tombol: 'Setujui',
        isi: html`<ul class="daftar beda-data">${Object.entries(p.data).filter(([n]) => labelData([n])).map(([n, v]) => html`<li class="baris"><div><small>${labelData([n])}</small><div class="lama-baru"><span class="redup">${nilai(n, lama[n])}</span>${ikon('arrow-right')}<strong>${nilai(n, v)}</strong></div></div></li>`)}</ul>
            <div class="aksi-dialog"><button type="button" class="tombol" id="tolak-data">Tolak</button></div>`,
        pasang: (d) => $('#tolak-data', d).addEventListener('click', () => {
            d.close();
            dialog({ judul: 'Tolak perubahan data?', tombol: 'Tolak perubahan', bahaya: true, isi: isian('balasan', 'Alasan', { atribut: 'required maxlength="200" data-salah="tulis alasannya dulu."', ket: `Dibaca ${k.nama}` }), simpan: ({ balasan }) => jawabData('ditolak', balasan.trim()) });
        }),
        simpan: () => jawabData('disetujui'),
    });
};

// ---------- Kehadiran ----------
const layarKehadiran = async () => {
    const sekarang = Date.now(), awal = rekapan?.awal ?? `${bulan}-01`;
    const akhirBulan = tambahHari(`${geserBulan(bulan, 1)}-01`, -1), akhir = rekapan?.akhir ?? (akhirBulan < hariIni() ? akhirBulan : hariIni());
    const { absensi, pengajuan } = await muatRentang(awal, akhir);
    const daftar = karyawan.filter((k) => (rekapan ? rekapan.ids.includes(k.id) : dalamPilihan(k)) && bekerjaDi(k, awal, akhir)).map((k) => ({
        k, ...rekapKehadiran({ karyawan: k, perusahaan: usahaDari(k.perusahaanId), absensi: absensi.get(k.id) ?? [], pengajuan: pengajuan.get(k.id), awal, akhir, sekarang }),
    }));
    layar = { daftar, hari: daftar.flatMap((d) => d.hari.map((h) => ({ ...h, k: d.k }))) };
    if (rekapan) return hasilRekap(bersama, rekapan, daftar);
    return html`<div class="alat">${pilihBulan(bulan)}${karyawan.length > 0 && html`<button class="tombol utama ujung" data-aksi="buat-rekap">${ikon('list-checks')}Buat rekap</button>`}</div>${daftar.length ? tabelRekap(daftar) : kosong('Belum ada karyawan di bulan ini')}`;
};
const buatRekap = () => pilihRekap(bersama, { bulan, hariIni: hariIni(), lama: rekapan, bekerjaDi, pakai: async (pilihan) => { rekapan = pilihan; scrollTo(0, 0); await tampil(); } });
const dialogRekap = (id) => {
    const hari = layar.hari.filter((h) => h.k.id === id && h.kode !== 'luar').reverse();
    dialog({
        judul: `${orang(id).nama}, ${rekapan ? `${tglSedang(rekapan.awal)} – ${tglSedang(rekapan.akhir)}` : namaBulan(bulan)}`, lebar: true,
        isi: html`<ul class="daftar">${hari.map((h) => html`<li><button type="button" class="baris" data-tanggal="${h.tanggal}"><span><strong>${tglHari(h.tanggal)}</strong>${status(h, true)} ${ketLembur(h, true)}${h.lupaPulang && html`<small>Lupa absen pulang</small>`}</span><span class="kanan">${h.absen ? jamAbsen(h.absen, h) : ''}</span></button></li>`)}</ul>`,
        pasang: (d) => d.addEventListener('click', (e) => {
            const t = e.target.closest('[data-tanggal]');
            if (t) { d.close(); dialogHari(hari.find((h) => h.tanggal === t.dataset.tanggal), () => dialogRekap(id)); }
        }),
    });
};

// ---------- Gaji ----------
const layarGaji = async () => {
    if (!usahaDipilih) return html`${kosong('Pilih usaha dulu', 'Gaji dihitung per usaha, karena aturan dan tanggal tutupnya bisa berbeda.')}<div class="alat" style="margin-top:16px;justify-content:center">${usaha.filter((u) => !u.tutup).map((u) => html`<button class="tombol" data-aksi="pilih-usaha" data-id="${u.id}">${u.nama}</button>`)}</div>`;
    const perusahaan = usahaDari(usahaDipilih), { awal, akhir } = periodeGaji(bulan, perusahaan.aturan?.tutupTanggal);
    const [semuaSlip, rentang, upah, hutang, tambahan] = await Promise.all([
        muat('slip', ['bulan', '==', bulan]), muatRentang(awal, akhir), muat('upah'), muat('hutang'), muat('tambahan', ['bulan', '==', bulan]),
    ]);
    const slip = semuaSlip.filter((s) => s.perusahaanId === usahaDipilih).sort(urutNama);
    const terkunci = slip.length > 0;
    const pekerja = karyawan.filter((k) => dalamPilihan(k) && bekerjaDi(k, awal, akhir));
    const daftar = terkunci ? slip : pekerja.map((k) => ({
        karyawanId: k.id, perusahaanId: k.perusahaanId, bulan, nama: k.nama, nomor: k.nomor ?? '', jabatan: k.jabatan, perusahaan: perusahaan.nama,
        tambahan: tambahan.find((t) => t.id === `${k.id}_${bulan}`)?.daftar ?? [],
        ...hitungGaji({
            karyawan: k, perusahaan, bulan, sekarang: Date.now(),
            upah: upah.find((u) => u.id === k.id) ?? {},
            absensi: rentang.absensi.get(k.id) ?? [], pengajuan: rentang.pengajuan.get(k.id) ?? [],
            hutang: hutang.filter((h) => h.karyawanId === k.id),
            tambahan: tambahan.find((t) => t.id === `${k.id}_${bulan}`)?.daftar,
        }),
    }));
    const jumlah = (f) => daftar.reduce((t, s) => t + s[f], 0);
    const minus = daftar.filter((s) => s.bersih < 0), tanpaUpah = terkunci ? [] : daftar.filter((s) => !s.pendapatan.some((b) => b.kunci === 'pokok'));
    const tanpaAbsen = terkunci ? [] : daftar.filter((s) => s.rekap.lemburTanpaAbsen);
    const sebut = (kunci) => (terkunci ? '' : daftar.filter((s) => s.rekap[kunci]).map((s) => `${s.nama} ${s.rekap[kunci]} hari`).join(', '));
    const lupaPulang = sebut('lupaPulang'), tanpaKabar = sebut('alpa');
    const belumDijawab = [...rentang.pengajuan.values()].flat().filter((p) => p.status === 'menunggu' && dalamPilihan(orang(p.karyawanId)));
    const peringatan = terkunci ? [] : [
        akhir >= hariIni() && `Periode ini baru selesai ${tglSedang(akhir)}. Angkanya masih berubah.`,
        belumDijawab.length && `${belumDijawab.length} pengajuan di periode ini belum dijawab.`,
        tanpaUpah.length && `Gaji pokok belum diisi atau nol: ${tanpaUpah.map((s) => s.nama).join(', ')}.`,
        tanpaAbsen.length && `Lembur sudah disetujui tetapi tidak ada absennya, jadi tidak dibayar: ${tanpaAbsen.map((s) => `${s.nama} ${s.rekap.lemburTanpaAbsen} hari`).join(', ')}. Kalau sebenarnya masuk, catat absennya di menu Kehadiran.`,
        tanpaKabar && `Tanpa kabar: ${tanpaKabar}. Kalau sebenarnya masuk tetapi lupa absen, catat absennya di menu Kehadiran.`,
        lupaPulang && `Lupa absen pulang, jadi lemburnya belum terhitung: ${lupaPulang}. Isi jam pulangnya di menu Kehadiran.`,
        minus.length && `Potongan lebih besar dari pendapatan: ${minus.map((s) => s.nama).join(', ')}.`,
    ].filter(Boolean);
    layar = { daftar, terkunci, awal, akhir, perusahaan, hutang, minus, peringatan };
    return html`<div class="alat">${pilihBulan(bulan, geserBulan(hariIni().slice(0, 7), 1))}<span class="redup">${tglSedang(awal)} – ${tglSedang(akhir)}</span>
        ${daftar.length > 0 && html`<span class="ujung"><button class="tombol" data-aksi="excel">${ikon('file-xls')}Excel</button> ${!lihatSaja() && (terkunci
            ? html`<button class="tombol" data-aksi="buka-gaji">${ikon('lock-open')}Buka lagi</button>`
            : html`<button class="tombol utama" data-aksi="kunci-gaji">${ikon('lock')}Selesaikan gaji</button>`)}</span>`}</div>
        ${terkunci && html`<p class="info">Gaji bulan ini sudah selesai. Karyawan bisa melihat slipnya.</p>`}
        ${!terkunci && lihatSaja() && daftar.length > 0 && html`<p class="info">Perkiraan sementara. Angkanya bisa berubah sampai HR menyelesaikan gaji bulan ini.</p>`}
        ${peringatan.length > 0 && html`<div class="info awas">${peringatan.map((p) => html`<p>${p}</p>`)}</div>`}
        ${daftar.length ? html`<div class="gulir tabel-gaji"><table><thead><tr><th>Nama</th><th>Masuk</th><th>Telat</th><th>Tanpa kabar</th><th>Pendapatan</th><th>Potongan</th><th>Diterima</th></tr></thead>
            <tbody>${daftar.map((s) => html`<tr data-aksi="slip" data-id="${s.karyawanId}"><th scope="row"><button class="tautan">${s.nama}</button><br><small>${s.jabatan}</small></th><td>${s.rekap.hadir}</td><td class="${!s.rekap.telat && 'nol'}">${s.rekap.telat}</td><td class="${!s.rekap.alpa && 'nol'}">${s.rekap.alpa}</td><td>${rp(s.kotor)}</td><td class="${!s.totalPotongan && 'nol'}">${rp(s.totalPotongan)}</td><td><strong>${rp(s.bersih)}</strong></td></tr>`)}</tbody>
            <tfoot><tr><td>Total ${daftar.length} orang</td><td></td><td></td><td></td><td>${rp(jumlah('kotor'))}</td><td>${rp(jumlah('totalPotongan'))}</td><td>${rp(jumlah('bersih'))}</td></tr></tfoot></table></div>` : kosong('Belum ada karyawan di periode ini')}`;
};
const dialogSlip = (id) => {
    const s = layar.daftar.find((d) => d.karyawanId === id), { terkunci } = layar;
    dialog({
        judul: terkunci ? 'Slip gaji' : 'Slip gaji sementara',
        isi: html`${!terkunci && html`<p class="info awas tidak-dicetak">Gaji bulan ini belum diselesaikan, jadi angkanya masih bisa berubah.</p>`}${isiSlip(s)}<div class="aksi-dialog"><button type="button" class="tombol" onclick="print()">${ikon('printer')}${terkunci ? 'Cetak atau simpan PDF' : 'Cetak sementara'}</button>${!terkunci && !lihatSaja() && html`<button type="button" class="tombol" data-tambah="bonus">${ikon('plus')}Bonus</button><button type="button" class="tombol" data-tambah="potongan">${ikon('minus')}Potongan</button>`}</div>
            ${!terkunci && !lihatSaja() && s.tambahan.length > 0 && html`<div class="tidak-dicetak" style="margin-top:16px"><ul class="daftar">${s.tambahan.map((t, i) => html`<li class="baris"><div>${t.nama}<small>${t.jenis === 'bonus' ? 'Bonus' : 'Potongan'} ${rp(t.jumlah)}</small></div><button type="button" class="tombol-ikon" data-hapus="${i}" aria-label="Hapus ${t.nama}">${ikon('trash')}</button></li>`)}</ul></div>`}`,
        pasang: (d) => d.addEventListener('click', (e) => {
            const tambah = e.target.closest('[data-tambah]'), hapus = e.target.closest('[data-hapus]');
            const ubah = async (daftar) => {
                await simpan(['tambahan', `${id}_${s.bulan}`, { karyawanId: id, perusahaanId: s.perusahaanId, bulan: s.bulan, daftar }]);
                await tampil();
                dialogSlip(id);
            };
            if (hapus) kerjakan(hapus, async () => { await ubah(s.tambahan.filter((_, i) => i !== Number(hapus.dataset.hapus))); d.close(); });
            if (tambah) {
                const jenis = tambah.dataset.tambah;
                d.close();
                dialog({
                    judul: `${jenis === 'bonus' ? 'Bonus' : 'Potongan'} untuk ${s.nama}`,
                    isi: html`${isian('nama', 'Nama', { nilai: jenis === 'bonus' ? 'Bonus' : '', atribut: 'required maxlength="60"', ket: 'Muncul di slip gaji' })}${isianRp('jumlah', 'Jumlah')}`,
                    simpan: async ({ nama, jumlah }) => {
                        if (!angka(jumlah)) throw new Error('Isi jumlahnya dulu.');
                        await ubah([...s.tambahan, { jenis, nama: nama.trim(), jumlah: angka(jumlah) }]);
                    },
                });
            }
        }),
    });
};
const kunciGaji = () => {
    const { daftar, minus, peringatan, hutang } = layar;
    if (minus.length) return toast('Ada gaji yang minus. Perbaiki dulu potongannya.');
    dialog({
        judul: `Selesaikan gaji ${namaBulan(bulan)}?`, tombol: 'Selesaikan gaji',
        isi: html`<p>${daftar.length} slip, total ${rp(daftar.reduce((t, s) => t + s.bersih, 0))}. Angkanya dikunci, slip tampil di HP karyawan, dan cicilan hutang tercatat.</p>${peringatan.length > 0 && html`<div class="info awas" style="margin-top:16px">${peringatan.map((p) => html`<p>${p}</p>`)}</div>`}`,
        simpan: async () => {
            const langkah = daftar.flatMap(({ tambahan, ...s }) => [
                ['slip', `${s.karyawanId}_${bulan}`, { ...s, dikunci: waktuServer(), dikunciOleh: uid }, 'ganti'],
                ...Object.entries(s.bayarHutang).map(([id, n]) => ['hutang', id, { bayar: { ...hutang.find((h) => h.id === id).bayar, [bulan]: n } }]),
            ]);
            await simpanBertahap(...langkah);
            toast('Gaji selesai. Slip sudah bisa dilihat karyawan.');
            tampil();
        },
    });
};
const bukaGaji = () => {
    const { daftar } = layar;
    dialog({
        judul: `Buka lagi gaji ${namaBulan(bulan)}?`, tombol: 'Buka lagi',
        isi: html`<p>Slip ditarik dari HP karyawan, cicilan hutang bulan ini dibatalkan, dan gaji dihitung ulang dari data terbaru.</p>`,
        simpan: async () => {
            const idHutang = [...new Set(daftar.flatMap((s) => Object.keys(s.bayarHutang)))];
            const hutangSegar = await Promise.all(idHutang.map((id) => ambil('hutang', id)));
            const langkahHutang = hutangSegar.filter(Boolean).map(({ bayar, id, ...h }) => {
                const { [bulan]: __, ...sisa } = bayar ?? {};
                return ['hutang', id, { ...h, bayar: sisa }, 'ganti'];
            });
            await simpanBertahap(...daftar.map((s) => ['slip', s.id, null]), ...langkahHutang);
            toast('Gaji dibuka lagi');
            tampil();
        },
    });
};
const unduhExcel = async () => {
    const { daftar, perusahaan, terkunci } = layar;
    // Tunjangan dan potongan buatan HR mendapat kolom sendiri, mengikuti yang muncul di slip
    const buatan = (bagian) => [...new Map(daftar.flatMap((s) => s[bagian]).filter((b) => b.kunci.startsWith('k_')).map((b) => [b.kunci, b.nama]))];
    const KOLOM = [['pokok', 'Gaji pokok'], ['tunjangan', 'Tunjangan'], ['makan', 'Uang makan'], ['makanLembur', 'Uang makan lembur'], ...buatan('pendapatan'), ['lembur', 'Lembur'], ['bonus', 'Bonus'], ['bulat', 'Pembulatan'], ['telat', 'Pot. telat'], ['pulangCepat', 'Pot. pulang awal'], ['lupaPulang', 'Pot. lupa absen pulang'],
        ['alpa', 'Pot. tanpa kabar'], ['sakit', 'Pot. sakit'], ['izin', 'Pot. izin'], ['bpjs', 'BPJS'], ...buatan('potongan'), ['hutang', 'Hutang'], ['lain', 'Pot. lain']];
    const buku = await bukuExcel(), lembar = buku.addWorksheet(namaBulan(bulan));
    lembar.addRow([`Gaji ${perusahaan.nama}, ${namaBulan(bulan)}${terkunci ? '' : ' (belum selesai)'}`]).font = { bold: true, size: 14 };
    lembar.addRow([]);
    lembar.addRow(['ID', 'Nama', 'Jabatan', 'Hari masuk', 'Lama telat (menit)', 'Jam lembur', ...KOLOM.map(([, nama]) => nama), 'Diterima']).font = { bold: true };
    for (const s of daftar) {
        const nilai = (kunci) => [...s.pendapatan, ...s.potongan].filter((b) => b.kunci === kunci).reduce((t, b) => t + b.jumlah, 0);
        lembar.addRow([s.nomor ?? '', s.nama, s.jabatan, s.rekap.hadir, s.rekap.menitTelat ?? 0, s.rekap.jamLembur ?? 0, ...KOLOM.map(([kunci]) => nilai(kunci)), s.bersih]);
    }
    const akhir = daftar.length + 3;
    lembar.addRow(['', 'Total', '', '', '', '', ...[...KOLOM, 0].map((_, i) => {
        const huruf = lembar.getColumn(i + 7).letter;
        return { formula: `SUM(${huruf}4:${huruf}${akhir})`, result: daftar.reduce((t, _s, b) => t + lembar.getRow(b + 4).getCell(i + 7).value, 0) };
    })]).font = { bold: true };
    lembar.columns.forEach((k, i) => { k.width = i === 0 ? 10 : i < 3 ? 22 : 15; if (i > 5) k.numFmt = '#,##0'; });
    await unduhBuku(buku, `Gaji ${perusahaan.nama} ${bulan}`);
};

// ---------- Hutang ----------
const layarHutang = async () => {
    const semua = (await muat('hutang')).filter((h) => dalamPilihan(orang(h.karyawanId)));
    layar = { hutang: semua };
    const aktif = semua.filter((h) => sisaHutang(h) > 0), lunas = semua.filter((h) => sisaHutang(h) <= 0);
    const baris = (h) => html`<li><button class="baris" data-aksi="hutang" data-id="${h.id}" ${lihatSaja() && 'disabled'}>${inisial(orang(h.karyawanId).nama, orang(h.karyawanId).foto)}<span><strong>${orang(h.karyawanId).nama}</strong><small>${h.keterangan}, ${tglSedang(h.tanggal)}</small>${sisaHutang(h) > 0 && batang(h.jumlah - sisaHutang(h), h.jumlah)}</span><span class="kanan">${sisaHutang(h) > 0 ? html`${rp(sisaHutang(h))}<small>dari ${rp(h.jumlah)}</small>` : html`<span class="status hijau">Lunas</span><small>${rp(h.jumlah)}</small>`}</span></button></li>`;
    return html`<div class="alat"><p>Sisa hutang karyawan <strong>${rp(aktif.reduce((t, h) => t + sisaHutang(h), 0))}</strong></p>${!lihatSaja() && html`<button class="tombol utama ujung" data-aksi="tambah-hutang">${ikon('plus')}Catat hutang</button>`}</div>
        ${aktif.length ? html`<ul class="daftar">${aktif.map(baris)}</ul>` : kosong('Tidak ada hutang berjalan', 'Hutang yang dicatat di sini dipotong otomatis dari gaji sampai lunas.')}
        ${lunas.length > 0 && html`<section class="bagian"><h2>Lunas</h2><ul class="daftar">${lunas.map(baris)}</ul></section>`}`;
};
const pilihKaryawan = () => karyawan.filter((k) => dalamPilihan(k) && !k.berhenti).map((k) => [k.id, k.nama]);
const tambahHutang = () => {
    if (!pilihKaryawan().length) return toast('Tambahkan karyawan dulu.');
    dialog({
        judul: 'Catat hutang',
        isi: html`${pilihan('karyawanId', 'Karyawan', pilihKaryawan())}${isian('keterangan', 'Keterangan', { nilai: 'Kasbon', atribut: 'required maxlength="80"' })}${isian('tanggal', 'Tanggal', { jenis: 'date', nilai: hariIni(), atribut: 'required', ket: 'Mulai dipotong di penggajian pertama setelah tanggal ini.' })}<div class="berdampingan">${isianRp('jumlah', 'Jumlah hutang')}${isianRp('cicilan', 'Potong per bulan')}</div>`,
        simpan: async ({ karyawanId, keterangan, tanggal, jumlah, cicilan }) => {
            const total = angka(jumlah), cicil = angka(cicilan);
            if (!total || !cicil) throw new Error('Isi jumlah hutang dan potongan per bulan.');
            if (cicil > total) throw new Error('Potongan per bulan lebih besar dari hutangnya.');
            await simpan(['hutang', idBaru('hutang'), { karyawanId, perusahaanId: orang(karyawanId).perusahaanId, keterangan: keterangan.trim(), tanggal, jumlah: total, cicilan: cicil, bayar: {} }]);
            toast('Hutang dicatat');
            tampil();
        },
    });
};
const dialogHutang = (h) => {
    const bayar = Object.entries(h.bayar ?? {}).sort(([a], [b]) => (a < b ? -1 : 1));
    dialog({
        judul: `Hutang ${orang(h.karyawanId).nama}`,
        isi: html`<p class="ringkas">${tglSedang(h.tanggal)}, sisa <strong>${rp(sisaHutang(h))}</strong></p>
            ${isian('keterangan', 'Keterangan', { nilai: h.keterangan, atribut: 'required maxlength="80"' })}
            <div class="berdampingan">${isianRp('jumlah', 'Jumlah hutang', h.jumlah)}${isianRp('cicilan', 'Potong per bulan', h.cicilan)}</div>${sisaHutang(h) > 0 && isianRp('tunai', 'Bayar tunai hari ini', 0, 'Kosongkan kalau tidak ada. Gaji tidak dipotong untuk jumlah ini.')}
            ${bayar.length > 0 && html`<h3 style="margin-bottom:8px">Sudah dibayar</h3><ul class="daftar">${bayar.map(([kunci, n]) => html`<li class="baris"><div>${kunci.startsWith('tunai') ? `Tunai, ${tglSedang(tanggalDari(Number(kunci.split('_')[1])))}` : `Gaji ${namaBulan(kunci)}`}</div><div class="kanan">${rp(n)}</div></li>`)}</ul>`}
            ${!bayar.length && html`<div class="aksi-dialog"><button type="button" class="tombol" id="hapus-hutang">${ikon('trash')}Hapus, salah catat</button></div>`}`,
        pasang: (d) => $('#hapus-hutang', d)?.addEventListener('click', () => {
            d.close();
            dialog({
                judul: 'Hapus hutang ini?', tombol: 'Hapus hutang', bahaya: true,
                isi: html`<p>${h.keterangan} ${orang(h.karyawanId).nama}, ${rp(h.jumlah)}. Catatannya tidak bisa dikembalikan.</p>`,
                simpan: async () => { await simpan(['hutang', h.id, null]); toast('Hutang dihapus'); tampil(); },
            });
        }),
        simpan: async ({ keterangan, jumlah, cicilan, tunai }) => {
            const n = angka(tunai), total = angka(jumlah), sudah = h.jumlah - sisaHutang(h);
            if (!total || !angka(cicilan)) throw new Error('Isi jumlah hutang dan potongan per bulan.');
            if (total < sudah) throw new Error(`Yang sudah dibayar ${rp(sudah)}, jadi jumlah hutangnya tidak bisa lebih kecil.`);
            if (n > total - sudah) throw new Error(`Sisa hutangnya ${rp(total - sudah)}.`);
            await simpan(['hutang', h.id, { keterangan: keterangan.trim(), jumlah: total, cicilan: angka(cicilan), ...(n && { bayar: { [`tunai_${Date.now()}`]: n } }) }]);
            toast('Hutang diperbarui');
            tampil();
        },
    });
};

// ---------- Karyawan ----------
// Yang sudah berhenti pindah ke arsip di bawah daftar; pencarian melihat keduanya
const daftarKaryawan = () => {
    const kata = cariNama.trim().toLowerCase();
    const cocok = karyawan.filter((k) => dalamPilihan(k) && (!saringAkun || (statusAkun(k) === saringAkun && masihKerja(k))) && `${k.nama} ${k.jabatan} ${namaTingkat(k)} ${k.hp ?? ''} ${k.email ?? ''} ${k.nomor ?? ''}`.toLowerCase().includes(kata));
    if (!cocok.length && saringAkun && !kata) return kosong('Tidak ada', `Tidak ada karyawan dengan status ${STATUS_AKUN[saringAkun][1].toLowerCase()}.`);
    if (!cocok.length) return kata ? kosong('Tidak ditemukan', `Tidak ada karyawan yang cocok dengan "${cariNama}".`) : kosong('Belum ada karyawan', 'Setiap karyawan yang ditambahkan mendapat email untuk membuat password.');
    const arsip = cocok.filter((k) => k.berhenti && k.berhenti <= hariIni()), bekerja = cocok.filter((k) => !arsip.includes(k));
    const baris = (k) => html`<li><button class="baris" data-aksi="ubah-karyawan" data-id="${k.id}">${inisial(k.nama, k.foto)}<span><strong>${k.nama}</strong><small>${[k.nomor, k.jabatan, tingkat(k) !== 'staff' && namaTingkat(k), !usahaDipilih && usahaDari(k.perusahaanId)?.nama].filter(Boolean).join(', ')}</small></span><span class="kanan">${k.berhenti ? html`<small>Berhenti ${tglSedang(k.berhenti)}</small>` : html`${spAktif(k, hariIni()) && html`<span class="status merah">SP ${k.sp.tingkat}</span> `}${!lihatSaja() && statusAkun(k) !== 'aktif' && html`<span class="status ${STATUS_AKUN[statusAkun(k)][0]}">${STATUS_AKUN[statusAkun(k)][1]}</span> `}${tandaKontrak(k)} ${tandaData(k)}<small>${tim(k.id).length ? `Atasan ${tim(k.id).length} orang` : ''}</small>`}</span>${ikon('caret-right')}</button></li>`;
    return html`${bekerja.length > 0 && html`<ul class="daftar">${bekerja.map(baris)}</ul>`}
        ${arsip.length > 0 && html`<details class="lipat arsip" ${(kata || !bekerja.length) && 'open'}><summary>${kotak('archive')}<span><strong>Arsip karyawan berhenti</strong><small>${arsip.length} orang, data dan slipnya tetap tersimpan</small></span>${ikon('caret-down')}</summary><ul class="daftar">${arsip.map(baris)}</ul></details>`}`;
};
// Hanya untuk HR; manager dan owner tidak membaca data pribadi
const tandaData = (k) => {
    if (lihatSaja()) return '';
    const { isi, dari } = kelengkapan(pribadi.get(k.id));
    return isi < dari ? html`<span class="status jingga">Data ${isi}/${dari}</span>` : '';
};
const belumLengkap = () => karyawan.filter((k) => dalamPilihan(k) && (!k.berhenti || k.berhenti >= hariIni()) && kelengkapan(pribadi.get(k.id)).isi < kelengkapan().dari);
const tim = (id) => karyawan.filter((x) => x.atasanId === id && (!x.berhenti || x.berhenti >= hariIni()));
const tanpaNomor = () => karyawan.filter((k) => !k.nomor);
const masihKerja = (k) => !k.berhenti || k.berhenti >= hariIni();
let akunOrang = new Map(); // id karyawan ke akun terbukanya, hanya dimuat untuk HR
let saringAkun = ''; // pilihan status akun di daftar karyawan
const petaAkun = (akun) => new Map(akun.filter((a) => a.aktif && a.karyawanId).map((a) => [a.karyawanId, a]));
// Aktif berarti pernah masuk dan sudah memakai password sendiri. Dicatat app.js di `aktivasi`; akun HR tidak perlu.
const STATUS_AKUN = { aktif: ['hijau', 'Aktif'], belum: ['jingga', 'Belum aktif'], tanpa: ['', 'Belum punya akun'] };
const statusDariAkun = (a) => (!a ? 'tanpa' : a.peran === 'hr' || a.aktivasi ? 'aktif' : 'belum');
const statusAkun = (k) => statusDariAkun(akunOrang.get(k.id));
const berstatus = (s) => karyawan.filter((k) => dalamPilihan(k) && masihKerja(k) && statusAkun(k) === s);
const terakhirDiundang = (a) => (a.diundang ? `Undangan terakhir ${tglSedang(tanggalDari(a.diundang))}, ${jamDari(a.diundang)}` : 'Undangan dikirim saat akunnya dibuat');
const kirimUndangan = async (a) => {
    await kirimLinkSandi(a.email);
    await simpan(['akun', a.id, { diundang: waktuServer() }]);
};
const dialogUndangan = () => {
    const daftar = berstatus('belum');
    dialog({
        judul: 'Karyawan belum aktif', tombol: 'Kirim undangan', lebar: true,
        isi: html`<p class="ringkas">Mereka sudah punya akun, tetapi belum pernah masuk. Undangan berisi tautan baru untuk membuat password.</p>
            ${daftar.length > 1 && html`<label class="centang"><input type="checkbox" data-semua checked><span>Pilih semua</span></label>`}
            <div class="pilih-orang">${daftar.map((k) => html`<label class="centang"><input type="checkbox" name="orang" value="${k.id}" checked><span>${k.nama}<small>${akunOrang.get(k.id).email}</small><small>${terakhirDiundang(akunOrang.get(k.id))}</small></span></label>`)}</div>
            <p class="ket" style="margin-top:12px">Tautannya hanya berlaku sebentar, jadi kirim saat orangnya siap membuka email. Minta cek juga folder Spam.</p>`,
        pasang: (d) => $('[data-semua]', d)?.addEventListener('change', (e) => d.querySelectorAll('[name=orang]').forEach((i) => { i.checked = e.target.checked; })),
        simpan: async (_f, form) => {
            const dipilih = [...form.querySelectorAll('[name=orang]:checked')];
            if (!dipilih.length) throw new Error('Pilih karyawannya dulu.');
            let terkirim = 0;
            for (const i of dipilih) {
                // Yang sudah terkirim dilepas centangnya, supaya percobaan berikutnya tidak mengirim dua kali
                try { await kirimUndangan(akunOrang.get(i.value)); } catch (error) { throw new Error(`${terkirim} undangan terkirim, lalu berhenti di ${orang(i.value).nama}. ${pesanGagal(error)}`); }
                i.checked = false;
                terkirim++;
            }
            toast(`${terkirim} undangan dikirim`);
            await tampil(true);
        },
    });
};
const layarKaryawan = async () => {
    if (!lihatSaja()) {
        const [daftarPribadi, akun] = await Promise.all([cari('pribadi'), cari('akun')]);
        pribadi = new Map(daftarPribadi.map((p) => [p.id, p]));
        akunOrang = petaAkun(akun);
    }
    return usaha.length ? html`<div class="alat"><input type="search" id="cari" class="cari" placeholder="Cari nama, ID, jabatan, atau email" aria-label="Cari karyawan" value="${cariNama}">${!lihatSaja() && html`<select id="saring-akun" class="saring-akun" aria-label="Status akun"><option value="">Semua status akun</option>${Object.entries(STATUS_AKUN).map(([s, [, nama]]) => html`<option value="${s}" ${s === saringAkun && 'selected'}>${nama} (${berstatus(s).length})</option>`)}</select><button class="tombol utama ujung" data-aksi="tambah-karyawan">${ikon('plus')}Tambah karyawan</button>`}</div>
    ${!lihatSaja() && tanpaNomor().length > 0 && html`<div class="info awas"><p>${tanpaNomor().length} karyawan lama belum punya ID karyawan.</p><p style="margin-top:8px"><button class="tombol" data-aksi="beri-nomor">Beri ID sekarang</button></p></div>`}
    ${!lihatSaja() && berstatus('belum').length > 0 && html`<ul class="daftar jarak-bawah"><li><button class="baris" data-aksi="undangan">${kotak('envelope-simple', 'jingga')}<span><strong>${berstatus('belum').length} karyawan belum aktif</strong><small>Belum membuat password. Lihat daftarnya dan kirim undangan baru.</small></span>${ikon('caret-right')}</button></li></ul>`}
    ${!lihatSaja() && belumLengkap().length > 0 && html`<div class="info"><p>${belumLengkap().length} karyawan data pribadinya belum lengkap, misalnya NIK, alamat, kontak darurat, atau rekening. Buka orangnya, lalu tekan Isi data pribadi.</p></div>`}
    <div id="hasil-cari">${daftarKaryawan()}</div>` : kosong('Tambahkan usaha dulu', 'Karyawan selalu terdaftar di salah satu usaha.');
};

// Urut menurut tanggal mulai kerja, supaya yang paling lama bekerja mendapat nomor terkecil
const beriNomor = async () => {
    const daftar = tanpaNomor().sort((a, b) => ((a.mulaiKerja ?? '') < (b.mulaiKerja ?? '') ? -1 : 1));
    await simpanDenganNomor(daftar.length, petaNomor(await cari('karyawan')), (nomor) => daftar.map((k, i) => ['karyawan', k.id, { nomor: nomor[i] }]));
    toast(`${daftar.length} karyawan mendapat ID`);
    await segarkan(true);
};

const periksaEmail = (teks, id) => {
    const email = rapikanEmail(teks);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Email: tulis lengkap, misalnya nama@gmail.com.');
    const pemakai = karyawan.find((k) => k.email === email && k.id !== id);
    if (pemakai) throw new Error(`Email sudah dipakai ${pemakai.nama}${pemakai.berhenti ? ', yang sudah berhenti' : ''}.`);
    return email;
};
const petaNomor = (daftar, kecuali) => new Map(daftar.filter((k) => k.nomor && k.id !== kecuali).map((k) => [k.nomor.toUpperCase(), k]));
const periksaNomor = (teks, terpakai) => {
    const nomor = teks.trim().toUpperCase();
    if (!/^[A-Z0-9][A-Z0-9./-]{0,19}$/.test(nomor)) throw new Error('ID karyawan: pakai huruf, angka, titik, garis miring, atau tanda hubung, paling banyak 20 karakter.');
    const pemakai = terpakai.get(nomor);
    if (pemakai) throw new Error(`ID ${nomor} sudah dipakai ${pemakai.nama}${pemakai.berhenti ? ', yang ada di arsip' : ''}. Pakai ID lain.`);
    return nomor;
};
const shiftTerpakai = (k, u) => {
    const dipakai = new Set([...(k.jadwal ?? []).flatMap((j) => semuaMinggu(j).flatMap((m) => m.hari)), ...Object.values(k.khusus ?? {})]);
    return [...new Map([...(k.shiftLama ?? []), ...(u?.shift ?? [])].map((s) => [s.id, s])).values()].filter((s) => dipakai.has(s.id));
};
// Membuat akun masuk dengan password sementara. Akun lama orang itu ditutup. Hasilnya { langkah, sandi }.
// Kalau email itu dulu pernah dipakai, akun lamanya dibuka lagi. Passwordnya tidak bisa diganti dari sini,
// jadi orangnya membuat password lewat email dan sandi kosong.
const langkahLogin = async (k, email) => {
    const semua = await cari('akun', ['karyawanId', '==', k.id]);
    const lama = semua.find((a) => a.email === email);
    if (lama) {
        await kirimLinkSandi(email);
        return { langkah: semua.map((a) => ['akun', a.id, a === lama ? { aktif: true, diundang: waktuServer() } : { aktif: false }]) };
    }
    // Data karyawan yang dihapus permanen meninggalkan akun tertutup tanpa pemilik; emailnya boleh dipakai lagi
    const bekas = (await cari('akun', ['email', '==', email])).find((a) => a.peran === 'karyawan' && !a.aktif && !a.karyawanId);
    if (bekas) {
        await kirimLinkSandi(email);
        return { langkah: [['akun', bekas.id, { karyawanId: k.id, aktif: true, aktivasi: null, sandiSementara: false, diundang: waktuServer() }], ...semua.map((a) => ['akun', a.id, { aktif: false }])] };
    }
    const { uid: uidBaru, sandi = '' } = await buatLogin(email).catch((error) => {
        throw error.code === 'auth/email-already-in-use' ? new Error('Email ini sudah terdaftar di akun lain, misalnya akun HR, manager, atau owner. Pakai email lain.') : error;
    });
    return { sandi, langkah: [['akun', uidBaru, { peran: 'karyawan', karyawanId: k.id, email, aktif: true, sandiSementara: Boolean(sandi), diundang: waktuServer() }], ...semua.map((a) => ['akun', a.id, { aktif: false }])] };
};
// lagi: isian awal untuk menambah orang berikutnya, hanya setelah karyawan baru disimpan
const infoAkun = (k, email, sandi, lagi) => {
    if (email) lupakanLogin(email);
    const pesan = `Halo ${k.nama}, akun Asta Socia kamu sudah jadi.\n\nBuka: ${location.origin}${location.pathname}\nEmail: ${email}\nPassword sementara: ${sandi}\n\nSetelah masuk, kamu diminta membuat password sendiri. Jangan teruskan pesan ini ke orang lain.`;
    dialog({
        judul: lagi ? `${k.nama} ditambahkan` : sandi ? 'Akun dibuat' : 'Undangan terkirim',
        isi: html`${k.nomor && html`<p class="ringkas">ID karyawan <strong>${k.nomor}</strong></p>`}${sandi ? html`<dl class="akun-baru"><dt>Email</dt><dd>${email}</dd><dt>Password sementara</dt><dd class="sandi">${sandi}</dd></dl>
            <p>Kirim langsung ke ${k.nama}, jangan ke grup. Saat pertama masuk, ${k.nama} diminta membuat password sendiri.</p>
            <div class="aksi-dialog"><a class="tombol utama" href="https://wa.me/${nomorWa(k.hp)}?text=${encodeURIComponent(pesan)}" target="_blank" rel="noopener">${ikon('whatsapp-logo')}Kirim lewat WhatsApp</a><button type="button" class="tombol" data-salin>${ikon('copy')}Salin pesan</button></div>
            <p class="ket" style="margin-top:12px">${!k.hp && 'Nomor HP-nya belum ada, jadi pilih sendiri kontaknya di WhatsApp. '}Password ini hanya tampil sekali. Kalau terlewat, buka datanya lalu kirim undangan lewat email.</p>` : email ? html`<p>Undangan dikirim ke <strong>${email}</strong>. ${k.nama} membuat password dari sana, lalu masuk ke aplikasi. Statusnya berubah menjadi Aktif setelah masuk pertama kali.</p><p class="ket" style="margin-top:12px">Kalau tidak ada di kotak masuk, minta cek folder Spam. Tautannya hanya berlaku sebentar; kalau sudah lewat, kirim undangan baru dari menu Karyawan.</p>`
            : html`<p>Belum punya akun, karena emailnya dikosongkan. Buka datanya lalu tekan Buat akun kalau emailnya sudah ada.</p>`}
            ${lagi && html`<div class="aksi-dialog"><button type="button" class="tombol ${!sandi && 'utama'}" data-lagi>${ikon('plus')}Tambah karyawan lagi</button><button type="button" class="tombol" data-tutup>Selesai</button></div>`}`,
        pasang: (d) => {
            $('[data-lagi]', d)?.addEventListener('click', (e) => kerjakan(e.currentTarget, async () => { d.close(); await dialogKaryawan(undefined, false, lagi); }));
            $('[data-salin]', d)?.addEventListener('click', (e) => kerjakan(e.currentTarget, async () => {
                await navigator.clipboard.writeText(pesan).catch(() => { throw new Error('Tidak bisa menyalin di perangkat ini. Salin passwordnya sendiri.'); });
                toast('Pesan disalin');
            }));
        },
    });
};

// ID yang sudah dipakai langsung diberitahukan selagi diketik; saat disimpan diperiksa lagi ke database
const KET_NOMOR = (k) => (k?.nomor ? 'Boleh diganti, asal belum dipakai karyawan lain' : 'Boleh ditulis sendiri. Kosongkan untuk dibuat otomatis.');
const pasangNomor = (d, k) => {
    const i = $('[name=nomor]', d), ket = $('.ket', i.parentElement);
    i.addEventListener('input', () => {
        const letak = i.selectionStart;
        i.value = i.value.toUpperCase();
        i.setSelectionRange(letak, letak);
        const pemakai = petaNomor(karyawan, k?.id).get(i.value.trim());
        ket.textContent = pemakai ? `Sudah dipakai ${pemakai.nama}${pemakai.berhenti ? ', yang ada di arsip' : ''}` : KET_NOMOR(k);
        ket.classList.toggle('salah', Boolean(pemakai));
    });
};
// untukSaya: HR membuat data karyawannya sendiri, langsung disambungkan ke akun HR tanpa akun karyawan terpisah
// contoh: usaha dan jadwal orang yang baru saja ditambahkan, supaya tidak dipilih ulang
const dialogKaryawan = async (k, untukSaya = false, contoh = {}) => {
    if (lihatSaja()) return infoKaryawan(k);
    const [upah, dataPribadi, akunnya] = k ? await Promise.all([ambil('upah', k.id).then((u) => u ?? {}), ambil('pribadi', k.id), cari('akun', ['karyawanId', '==', k.id])]) : [{}, null, []];
    // HR dan manager masuk dengan akun perannya, jadi tidak dibuatkan akun karyawan
    const akunPeran = akunnya.find((a) => a.aktif && a.peran !== 'karyawan'), akunnyaAktif = akunnya.find((a) => a.aktif), statusnya = statusDariAkun(akunnyaAktif);
    const jadwal = k ? jadwalBerlaku(k, hariIni()) : contoh.jadwal;
    const nanti = k?.jadwal?.filter((j) => j.mulai > hariIni()) ?? [];
    const isiUsaha = (id) => (id === GRUP.id ? grup : usahaDari(id)), pilihShift = (perusahaanId) => isianJadwal(isiUsaha(perusahaanId), jadwal);
    // Kosong berarti ikut nilai usaha; 0 berarti tidak ikut
    const isianKomponen = (perusahaanId) => (isiUsaha(perusahaanId).komponen ?? []).map((x) => {
        const nilai = upah.komponen?.[x.id], petunjuk = x.jumlah ? `Ikut usaha: ${x.cara === 'persen' ? `${x.jumlah}%` : x.jumlah.toLocaleString('id-ID')}` : 'Tidak ada';
        return x.cara === 'persen' ? isian(`k_${x.id}`, `${x.nama} (%)`, { jenis: 'number', nilai: nilai ?? '', atribut: `min="0" max="100" step="0.01" placeholder="${petunjuk}"` }) : isianRp(`k_${x.id}`, `${x.nama} ${x.cara === 'hadir' ? 'per hari masuk' : 'per bulan'}`, nilai, '', petunjuk);
    });
    const bagianKomponen = (perusahaanId) => (isiUsaha(perusahaanId).komponen?.length ? html`<p class="ket" style="margin-bottom:12px">Kosongkan untuk ikut nilai usaha. Isi 0 kalau ${k ? k.nama : 'karyawan ini'} tidak ikut.</p><div class="berdampingan">${isianKomponen(perusahaanId)}</div>` : '');
    const usahaAwal = k?.perusahaanId ?? contoh.perusahaanId ?? (usahaDipilih || (usaha.find((u) => !u.tutup && u.id !== GRUP.id) ?? usaha[0]).id);
    const tingkatAwal = k ? tingkat(k) : untukSaya ? 'hr' : 'staff', usahaForm = tingkatGrup(tingkatAwal) ? GRUP.id : usahaAwal;
    const usahaJadwal = usahaForm === GRUP.id ? (usaha.find((u) => !u.tutup && u.id !== GRUP.id) ?? usaha[0]).id : usahaForm;
    const grup = isiGrup(k || !usahaDari(GRUP.id) ? [usahaDari(usahaAwal)] : []);
    const belumIsi = k ? DATA_PRIBADI.flatMap(([, d]) => d).filter(([n, , o]) => o.penting && !`${dataPribadi?.[n] ?? ''}`.trim()).map(([, label]) => label.toLowerCase()) : [];
    const tombolEmail = (teks) => html`<button type="button" class="tombol" data-email>${teks}</button>`;
    const bagianAkun = () => {
        if (akunPeran) return html`<p class="ringkas">Masuk dengan akun ${PELIHAT[akunPeran.peran]?.toLowerCase() ?? 'HR'}, diatur di Pengaturan, tab Akun.</p>`;
        if (statusnya === 'tanpa') return html`<div class="info awas"><p>${k.nama} belum punya akun, jadi belum bisa masuk ke aplikasi.</p><div class="aksi-dialog">${tombolEmail('Buat akun')}</div></div>`;
        return html`<div class="info ${statusnya === 'belum' && 'awas'}"><p><span class="status ${STATUS_AKUN[statusnya][0]}">${STATUS_AKUN[statusnya][1]}</span> ${akunnyaAktif.email}</p>
            ${statusnya === 'belum' && html`<p class="ket">Belum membuat password. ${terakhirDiundang(akunnyaAktif)}.</p>`}
            <div class="aksi-dialog"><button type="button" class="tombol" id="kirim-ulang">${ikon('envelope-simple')}${statusnya === 'belum' ? 'Kirim undangan baru' : 'Kirim email ganti password'}</button>${tombolEmail('Ganti email')}</div></div>`;
    };
    // Atasan boleh dari usaha mana pun, asal masih bekerja dan bukan bawahannya sendiri
    const bawahan = (id, sudah = new Set()) => tim(id).filter((x) => !sudah.has(x.id)).flatMap((x) => (sudah.add(x.id), [x.id, ...bawahan(x.id, sudah)]));
    const calonAtasan = karyawan.filter((x) => x.id !== k?.id && (!x.berhenti || x.berhenti >= hariIni()) && !(k && bawahan(k.id).includes(x.id)))
        .sort((a, b) => (tingkat(a) === 'staff') - (tingkat(b) === 'staff')); // supervisor ke atas lebih dulu
    dialog({
        judul: k ? `${k.nama}${k.nomor ? `, ${k.nomor}` : ''}` : untukSaya ? 'Data karyawan saya' : 'Tambah karyawan', lebar: true, tombol: untukSaya ? 'Simpan dan lanjut' : 'Simpan',
        isi: html`${!k && html`<p class="ringkas">${untukSaya ? 'Langkah 1 dari 2. Sesudah ini kamu mengisi data pribadi. Gaji boleh dikosongkan dulu.' : 'Isi bagian ini dan jadwalnya, lalu simpan. Bagian yang tertutup sudah terisi nilai umum dan bisa dilengkapi belakangan.'}</p>`}
            ${k && !k.berhenti && bagianAkun()}
            ${isian('nama', 'Nama lengkap', { nilai: k?.nama ?? (untukSaya ? akunSaya.nama : ''), atribut: 'required maxlength="80" autocomplete="off"' })}
            <div class="berdampingan">${!k && !untukSaya && isian('email', 'Email', { jenis: 'email', atribut: 'autocomplete="off"', ket: 'Untuk masuk ke aplikasi. Password sementaranya muncul setelah disimpan. Boleh menyusul, tetapi dia belum bisa absen.' })}
            ${isian('hp', 'Nomor HP', { jenis: 'tel', nilai: k?.hp, atribut: 'inputmode="tel" autocomplete="off"', ket: 'Dipakai untuk mengingatkan lewat WhatsApp kalau belum absen' })}
            <div data-kalau="tingkat=staff|supervisor|manager">${pilihan('perusahaanId', 'Usaha', usaha.filter((u) => u.id !== GRUP.id && (!u.tutup || u.id === usahaAwal)).map((u) => [u.id, u.nama]), usahaAwal)}</div><div class="kolom" data-kalau="tingkat=hr|owner"><label>Usaha</label><p><strong>${GRUP.nama}</strong></p><p class="ket">HR dan owner tidak terikat satu usaha</p></div>
            ${isian('nomor', 'ID karyawan', { nilai: k?.nomor, atribut: `maxlength="20" autocomplete="off" autocapitalize="characters" ${k?.nomor ? 'required' : 'placeholder="Otomatis"'}`, ket: KET_NOMOR(k) })}
            ${isian('jabatan', 'Jabatan', { nilai: k?.jabatan, atribut: 'required maxlength="60" list="daftar-jabatan" autocomplete="off"' })}<datalist id="daftar-jabatan">${[...new Set(karyawan.map((x) => x.jabatan))].sort().map((j) => html`<option value="${j}"></option>`)}</datalist>
            ${pilihan('tingkat', 'Tingkatan', TINGKATAN, tingkatAwal, 'Untuk pengelompokan dan rekap, bukan hak akses')}
            ${isian('mulaiKerja', 'Mulai kerja', { jenis: 'date', nilai: k?.mulaiKerja ?? hariIni(), atribut: 'required', ket: [masaKerja(k ?? {}, hariIni()) && `Sudah bekerja ${teksMasaKerja(masaKerja(k, hariIni())).toLowerCase()}.`, 'Hak cuti aktif 1 tahun setelah tanggal ini.'].filter(Boolean).join(' ') })}</div>
            <p class="info" data-kalau="tingkat=hr|owner">Di Murni Grup tidak perlu jadwal. ${untukSaya ? 'Kamu' : 'Orangnya'} bebas absen kapan saja dan dari mana saja. Uang makannya tetap dihitung dari hari masuk.</p>
            <fieldset class="setelah-kolom" data-kalau="tingkat=staff|supervisor|manager"><legend>Jadwal</legend><div id="jadwal">${pilihShift(usahaJadwal)}</div>
            ${k && isian('jadwalMulai', 'Kalau jadwal diubah, berlaku mulai', { jenis: 'date', nilai: hariIni(), atribut: 'required', ket: 'Hari sebelum tanggal ini tetap memakai jadwal lama. Untuk satu tanggal saja, pakai menu Jadwal.' })}
            ${nanti.length > 0 && html`<ul class="daftar">${nanti.map((j) => html`<li class="baris"><div>Jadwal baru mulai ${tglSedang(j.mulai)}</div><button type="button" class="tombol" data-batal="${j.mulai}">Batalkan</button></li>`)}</ul>`}</fieldset>
            ${lipatForm('Status kerja, atasan, dan cuti', k ? [namaStatusKerja(k) || 'Tetap', k.atasanId ? `atasan ${orang(k.atasanId)?.nama ?? '-'}` : 'pengajuan dijawab HR', `cuti ${k.jatahCuti ?? 12} hari`].join(', ') : 'Karyawan tetap, pengajuan dijawab HR, cuti 12 hari', html`<div class="berdampingan">
                ${pilihan('statusKerja', 'Status kerja', STATUS_KERJA, k?.statusKerja ?? 'tetap')}
                <div data-kalau="statusKerja=kontrak|percobaan">${isian('akhirKontrak', 'Berakhir pada', { jenis: 'date', nilai: k?.akhirKontrak, atribut: 'required', ket: 'Tanggal kontrak atau masa percobaan selesai' })}</div>
                ${pilihan('atasanId', 'Atasan (approval line)', [['', 'Tidak ada, dijawab HR'], ...calonAtasan.map((x) => [x.id, `${x.nama}, ${x.jabatan}${tingkat(x) !== 'staff' ? ` (${namaTingkat(x)})` : ''}`])], k?.atasanId ?? '', 'Atasan menyetujui pengajuan orang ini dari HP-nya')}
                ${isian('jatahCuti', 'Jatah cuti per tahun (hari)', { jenis: 'number', nilai: k?.jatahCuti ?? 12, atribut: 'min="0" max="60" required' })}</div>`)}
            ${lipatForm('Gaji', upah.pokok ? `Pokok ${rp(upah.pokok)} per bulan` : 'Belum diisi. Perlu diisi sebelum menghitung gaji.', html`<div class="berdampingan">${isianRp('pokok', 'Gaji pokok per bulan', upah.pokok)}${isianRp('tunjangan', 'Tunjangan per bulan', upah.tunjangan)}${isianRp('makan', 'Uang makan per hari masuk', upah.makan)}${isianRp('bpjs', 'Potongan BPJS per bulan', upah.bpjs)}${isianRp('lembur', 'Lembur per jam', upah.lembur, '', 'Ikut usaha')}</div><div id="komponen">${bagianKomponen(usahaForm)}</div>`)}
            ${lipatForm('Foto profil', k?.foto ? 'Sudah ada' : 'Boleh diisi karyawannya sendiri', isianFoto(k?.nama ?? '?', k?.foto))}
            ${k && lipatForm('Data pribadi', (({ isi, dari }) => (isi === dari ? `Semua ${dari} data penting sudah terisi` : `${isi} dari ${dari} data penting terisi`))(kelengkapan(dataPribadi)), html`${belumIsi.length > 0 && html`<p class="ringkas">Yang belum: ${belumIsi.join(', ')}.</p>`}
                <div class="aksi-dialog" style="margin-top:0"><button type="button" class="tombol" id="isi-pribadi">${ikon('identification-card')}Isi data pribadi</button></div><p class="ket">Simpan dulu perubahan di form ini sebelum membuka data pribadi.</p>`)}
            ${k && !k.berhenti && lipatForm('Surat peringatan', spAktif(k, hariIni()) ? `SP ${k.sp.tingkat} aktif sampai ${tglSedang(k.sp.sampai)}` : 'Tidak ada SP aktif', html`<div class="aksi-dialog" style="margin-top:0"><button type="button" class="tombol" id="kelola-sp">${ikon('warning')}Beri atau lihat SP</button></div><p class="ket">Simpan dulu perubahan di form ini sebelum membuka SP.</p>`)}
            ${k && lipatForm('Berhenti atau hapus', k.berhenti ? `Berhenti ${tglSedang(k.berhenti)}, datanya di arsip` : 'Untuk yang resign atau data percobaan', html`<p class="ringkas">Karyawan yang resign ditandai berhenti: akunnya ditutup dan datanya pindah ke arsip. Hapus permanen hanya untuk data percobaan atau salah input.</p>
                <div class="aksi-dialog" style="margin-top:0">${k.berhenti ? html`<button type="button" class="tombol" id="aktifkan">Aktifkan lagi</button>` : html`<button type="button" class="tombol" id="berhentikan">${ikon('archive')}Tandai berhenti</button>`}<button type="button" class="tombol" id="hapus-karyawan">${ikon('trash')}Hapus permanen</button></div>`)}`,
        pasang: (d) => {
            bersyarat(d);
            pasangFoto(d);
            pasangNomor(d, k);
            $('#isi-pribadi', d)?.addEventListener('click', () => { d.close(); dialogPribadi(k, dataPribadi); });
            let dipakai = usahaForm;
            const gantiUsaha = () => {
                const id = tingkatGrup($('#f-tingkat', d).value) ? GRUP.id : $('#f-perusahaanId', d).value;
                if (id === dipakai) return;
                dipakai = id;
                if (id !== GRUP.id) gambar($('#jadwal', d), pilihShift(id));
                gambar($('#komponen', d), bagianKomponen(id));
            };
            $('#f-perusahaanId', d).addEventListener('change', gantiUsaha);
            $('#f-tingkat', d).addEventListener('change', gantiUsaha);
            pasangJadwal(d);
            d.querySelectorAll('[data-batal]').forEach((b) => b.addEventListener('click', () => kerjakan(b, async () => {
                await simpan(['karyawan', k.id, { jadwal: k.jadwal.filter((j) => j.mulai !== b.dataset.batal) }, 'bidang']);
                d.close();
                toast('Jadwal baru dibatalkan');
                await segarkan(true);
            })));
            $('#kirim-ulang', d)?.addEventListener('click', (e) => kerjakan(e.currentTarget, async () => { await kirimUndangan(akunnyaAktif); toast(`${statusnya === 'aktif' ? 'Email ganti password' : 'Undangan'} dikirim ke ${akunnyaAktif.email}`); d.close(); await tampil(true); }));
            $('[data-email]', d)?.addEventListener('click', () => { d.close(); dialogEmail(k); });
            $('#aktifkan', d)?.addEventListener('click', () => { d.close(); dialogEmail(k); });
            $('#kelola-sp', d)?.addEventListener('click', (e) => kerjakan(e.currentTarget, async () => { await dialogSp(bersama, k); d.close(); }));
            $('#berhentikan', d)?.addEventListener('click', () => { d.close(); dialogBerhenti(k); });
            $('#hapus-karyawan', d)?.addEventListener('click', (e) => kerjakan(e.currentTarget, async () => { const isi = await dataMilik(k); d.close(); dialogHapus(k, isi); }));
        },
        simpan: async (f) => {
            // Murni Grup tanpa jadwal. Manager juga tidak harus punya; tanpa jadwal, setiap hari dihitung libur.
            const perusahaanId = tingkatGrup(f.tingkat) ? GRUP.id : f.perusahaanId, diGrup = perusahaanId === GRUP.id;
            const isiJadwal = !diGrup && bacaJadwal(f, isiUsaha(perusahaanId), untukSaya || akunPeran?.peran === 'hr' || f.tingkat === 'manager');
            const pindah = k && perusahaanId !== k.perusahaanId;
            const id = k?.id ?? idBaru('karyawan');
            const email = k ? k.email : f.email?.trim() && periksaEmail(f.email);
            // Dibaca ulang dari database: HR lain bisa menambah ID, dan atasan bisa mengganti shift selagi form ini terbuka
            const semua = await cari('karyawan'), kini = semua.find((x) => x.id === k?.id) ?? {};
            const terpakai = petaNomor(semua, k?.id), nomorSendiri = f.nomor.trim() && periksaNomor(f.nomor, terpakai);
            const berubah = !diGrup && (!k || !jadwalSama(isiJadwal, jadwal));
            const mulai = k ? f.jadwalMulai : f.mulaiKerja;
            const profil = {
                nama: f.nama.trim(), perusahaanId, jabatan: f.jabatan.trim(), tingkat: f.tingkat, hp: periksaHp(f.hp), mulaiKerja: f.mulaiKerja, jatahCuti: Number(f.jatahCuti), atasanId: f.atasanId,
                statusKerja: f.statusKerja, akhirKontrak: f.akhirKontrak ?? '',
                ...(berubah && { jadwal: [...(kini.jadwal ?? []).filter((j) => (pindah ? j.mulai < mulai : j.mulai !== mulai)), { mulai, ...isiJadwal }] }),
                // Hari sebelum pindah tetap dihitung dengan shift usaha lamanya
                ...(pindah && { shiftLama: shiftTerpakai(kini, usahaDari(k.perusahaanId)) }),
                // Shift usaha lama tidak ada di usaha yang baru
                ...(pindah && perusahaanId !== GRUP.id && {
                    khusus: Object.fromEntries(Object.entries(kini.khusus ?? {}).filter(([t]) => t < mulai)),
                    lemburTanggal: Object.fromEntries(Object.entries(kini.lemburTanggal ?? {}).filter(([t]) => t < mulai)),
                    lemburLibur: Object.fromEntries(Object.entries(kini.lemburLibur ?? {}).filter(([t]) => t < mulai)),
                }),
                ...(email && { email }),
                ...(nomorSendiri && { nomor: nomorSendiri }),
                ...(f.foto !== (k?.foto ?? '') && { foto: f.foto }),
            };
            const komponen = Object.fromEntries((isiUsaha(perusahaanId).komponen ?? []).filter((x) => f[`k_${x.id}`]).map((x) => [x.id, x.cara === 'persen' ? Number(f[`k_${x.id}`]) : angka(f[`k_${x.id}`])]));
            const langkah = [...(perusahaanId === GRUP.id ? langkahGrup(grup) : []), ['karyawan', id, profil, 'bidang'], ['upah', id, { ...Object.fromEntries(['pokok', 'tunjangan', 'makan', 'bpjs', 'lembur'].map((u) => [u, angka(f[u])])), komponen, karyawanId: id, perusahaanId }, 'bidang']];
            // Hutang yang belum lunas ikut pindah supaya tetap terlihat manager usaha barunya
            if (pindah) langkah.push(...await hutangPindah(id, perusahaanId));
            if (k) {
                if (!k.nomor && !nomorSendiri) await simpanDenganNomor(1, terpakai, ([nomor]) => [...langkah, ['karyawan', id, { nomor }]]);
                else await simpan(...langkah);
                await segarkan(true);
                return toast('Data karyawan disimpan');
            }
            const login = email ? await langkahLogin({ id }, email) : { langkah: [] };
            langkah.push(...login.langkah);
            if (untukSaya) langkah.push(['akun', uid, { karyawanId: id }]);
            if (nomorSendiri) await simpan(...langkah);
            const [nomor] = nomorSendiri ? [nomorSendiri] : await simpanDenganNomor(1, terpakai, ([n]) => [...langkah, ['karyawan', id, { nomor: n }]]);
            if (untukSaya) return sambungkanSaya(id);
            await segarkan(true);
            infoAkun({ nama: profil.nama, nomor, hp: profil.hp }, email, login.sandi, diGrup ? {} : { perusahaanId, jadwal: { mulai, ...isiJadwal } });
        },
    });
};
const infoKaryawan = (k) => dialog({
    judul: k.nama,
    isi: html`<ul class="daftar">${[['ID karyawan', k.nomor], ['Jabatan', k.jabatan], ['Tingkatan', namaTingkat(k)], ['Usaha', usahaDari(k.perusahaanId)?.nama], ['Email', k.email], ['Nomor HP', k.hp], ['Atasan', k.atasanId && orang(k.atasanId)?.nama], ['Mulai kerja', k.mulaiKerja && tglSedang(k.mulaiKerja)], ['Lama bekerja', teksMasaKerja(masaKerja(k, hariIni()))], ['Status kerja', namaStatusKerja(k)], ['Surat peringatan', spAktif(k, hariIni()) && `SP ${k.sp.tingkat} aktif sampai ${tglSedang(k.sp.sampai)}`], ['Berhenti', k.berhenti && tglSedang(k.berhenti)]]
        .filter(([, v]) => v).map(([judul, isi]) => html`<li class="baris"><div><small>${judul}</small><strong>${isi}</strong></div></li>`)}</ul>`,
});
// Dipakai juga dari halaman profil HR di karyawan.js, yang menggambar ulang layarnya sendiri lewat selesai
export const dialogPribadi = (k, p = {}, selesai = () => segarkan(true)) => dialog({
    judul: `Data pribadi ${k.nama}`, lebar: true,
    isi: html`<p class="ringkas">Hanya HR dan ${k.nama} yang bisa melihat data pribadi ini. Boleh diisi sebagian dulu. Foto profil juga terlihat atasan, manager, dan owner.</p>${isianFoto(k.nama, k.foto)}${isianPribadi(p)}`,
    pasang: pasangFoto,
    simpan: async (f) => {
        await simpan(['pribadi', k.id, { ...bacaPribadi(f), karyawanId: k.id }, 'ganti'], ...(f.foto !== (k.foto ?? '') ? [['karyawan', k.id, { foto: f.foto }]] : []));
        toast('Data pribadi disimpan');
        await selesai();
    },
});
const dialogEmail = (k) => dialog({
    judul: k.berhenti ? `Aktifkan lagi ${k.nama}` : k.email ? `Email masuk ${k.nama}` : `Buat akun ${k.nama}`, tombol: 'Buat akun',
    isi: html`${isian('email', 'Email', { jenis: 'email', nilai: k.email, atribut: 'required autocomplete="off"' })}<p>${k.email ? `Akun lama ${k.nama} langsung tidak bisa dipakai. ` : ''}Setelah ini muncul password sementara untuk kamu kirim lewat WhatsApp.</p>`,
    simpan: async ({ email: teks }) => {
        const email = periksaEmail(teks, k.id);
        const { langkah, sandi } = await langkahLogin(k, email);
        await simpan(...langkah, ['karyawan', k.id, { email, berhenti: '' }]);
        await segarkan();
        infoAkun(k, email, sandi);
    },
});
// Akun HR dan manager tidak ikut ditutup atau dihapus; hanya sambungannya ke data karyawan yang dilepas
const lepasAkun = (akun) => {
    if (akun.some((a) => a.peran === 'hr' && a.id !== uid)) throw new Error('Data ini dipakai akun HR lain. Minta dia menggantinya dulu di Pengaturan, tab Akun.');
    return akun.map((a) => ['akun', a.id, a.peran === 'karyawan' ? { karyawanId: '', aktif: false } : { karyawanId: '' }]);
};
// Kalau data milik akun HR ini sendiri yang dilepas, menunya digambar ulang karena Beranda ikut hilang
const sesudahLepas = async (id) => {
    if (id !== akunSaya.karyawanId) return segarkan();
    akunSaya = { ...akunSaya, karyawanId: '' };
    bukaBagian('akun');
    await bukaHr(app, uid, akunSaya, 'pengaturan');
};
const dialogBerhenti = (k) => dialog({
    judul: `${k.nama} berhenti?`, tombol: 'Tandai berhenti', bahaya: true,
    isi: html`${isian('berhenti', 'Hari kerja terakhir', { jenis: 'date', nilai: hariIni(), atribut: `required max="${hariIni()}" data-salah="pilih hari ini atau sebelumnya, karena akunnya langsung ditutup."`, ket: 'Kalau masih bekerja sampai tanggal nanti, tandai di hari terakhirnya' })}<p>${k.id === akunSaya.karyawanId ? 'Data ini dilepas dari akun HR-mu, dan kamu tetap bisa masuk sebagai HR.' : 'Akunnya langsung ditutup, jadi slip terakhir perlu diberikan oleh HR.'} Catatan absen dan gajinya tetap tersimpan di arsip. ID ${k.nomor ?? ''} tidak dipakai orang lain.</p>${tim(k.id).length > 0 && html`<p class="info awas" style="margin-top:12px">${k.nama} masih atasan ${tim(k.id).length} orang. Pengajuan mereka kembali dijawab HR.</p>`}`,
    simpan: async ({ berhenti }) => {
        const akun = await cari('akun', ['karyawanId', '==', k.id]);
        const peran = akun.filter((a) => a.peran === 'hr');
        await simpan(['karyawan', k.id, { berhenti }], ...lepasAkun(peran), ...akun.filter((a) => !peran.includes(a)).map((a) => ['akun', a.id, { aktif: false }]), ...tim(k.id).map((x) => ['karyawan', x.id, { atasanId: '' }]));
        toast(`${k.nama} ditandai berhenti`);
        await sesudahLepas(k.id);
    },
});

// ---------- Hapus permanen ----------
const KOLEKSI_MILIK = [['absensi', 'hari absen'], ['pengajuan', 'pengajuan'], ['slip', 'slip gaji final'], ['tambahan', 'tambahan gaji'], ['hutang', 'hutang'], ['sp', 'SP'], ['catatan', 'catatan']];
const dataMilik = async (k) => Object.fromEntries(await Promise.all(KOLEKSI_MILIK.map(async ([koleksi]) => [koleksi, await cari(koleksi, ['karyawanId', '==', k.id])])));
const dialogHapus = (k, milik) => {
    const ada = KOLEKSI_MILIK.filter(([koleksi]) => milik[koleksi].length);
    dialog({
        judul: `Hapus permanen ${k.nama}?`, tombol: 'Hapus permanen', bahaya: true,
        isi: html`<p>Profil, gaji, jadwal, dan data pribadinya dihapus${ada.length > 0 && html`, beserta ${ada.map(([koleksi, nama]) => `${milik[koleksi].length} ${nama}`).join(', ')}`}. <strong>Tidak bisa dikembalikan.</strong></p>
            ${k.id === akunSaya.karyawanId && html`<p class="ringkas" style="margin-top:12px">Data ini terhubung ke akunmu. Akun HR-mu tetap ada; sesudah ini kamu bisa mengisi data yang asli di Pengaturan, tab Akun.</p>`}
            ${milik.slip.length > 0 && html`<p class="info awas" style="margin-top:12px">Sudah ada slip gaji final. Kalau ${k.nama} benar-benar pernah bekerja, batalkan dan pakai Tandai berhenti supaya riwayat gajinya tersimpan.</p>`}
            <div style="margin-top:16px">${isian('yakin', `Ketik "${k.nama}" untuk menghapus`, { atribut: 'required autocomplete="off"' })}</div>`,
        simpan: async ({ yakin }) => {
            if (yakin.trim().toLowerCase() !== k.nama.trim().toLowerCase()) throw new Error('Namanya belum sama.');
            const akun = lepasAkun(await cari('akun', ['karyawanId', '==', k.id]));
            // Profilnya dihapus paling akhir: kalau terputus di tengah, orangnya masih ada di daftar dan bisa dihapus ulang
            const langkah = [
                ...milik.absensi.flatMap((a) => [['absensi', a.id, null], ['foto', `${a.id}_masuk`, null], ['foto', `${a.id}_pulang`, null]]),
                ...['pengajuan', 'slip', 'tambahan', 'hutang', 'sp', 'catatan'].flatMap((koleksi) => milik[koleksi].map((x) => [koleksi, x.id, null])),
                ...karyawan.filter((x) => x.atasanId === k.id).map((x) => ['karyawan', x.id, { atasanId: '' }]),
                ...akun, ['upah', k.id, null], ['perubahan', k.id, null], ['pribadi', k.id, null], ['karyawan', k.id, null],
            ];
            for (let i = 0; i < langkah.length; i += 400) await simpan(...langkah.slice(i, i + 400));
            toast(`Data ${k.nama} dihapus`);
            await sesudahLepas(k.id);
        },
    });
};

const dialogSandi = () => dialog({
    judul: 'Ganti password',
    isi: html`${isian('lama', 'Password sekarang', { jenis: 'password', atribut: 'required autocomplete="current-password"' })}${isian('baru', 'Password baru', { jenis: 'password', atribut: 'required minlength="8" autocomplete="new-password" data-salah="minimal 8 karakter."', ket: 'Minimal 8 karakter' })}${isian('ulang', 'Ulangi password baru', { jenis: 'password', atribut: 'required autocomplete="new-password"' })}`,
    simpan: async ({ lama, baru, ulang }) => {
        if (baru !== ulang) throw new Error('Password baru tidak sama.');
        await gantiSandi(lama, baru).catch((error) => { throw error.code === 'auth/invalid-credential' ? new Error('Password sekarang salah.') : error; });
        toast('Password sudah diganti');
    },
});

const BOLEH_LIHAT = ['ulang', 'segarkan', 'hari', 'rekap', 'buat-rekap', 'excel-rekap', 'cetak-rekap', 'tutup-rekap', 'pilih-usaha', 'slip', 'excel', 'ubah-karyawan', 'minggu', 'kirim-catatan', 'hapus-catatan'];
// Akun HR memakai data karyawan miliknya supaya bisa absen, mengajukan, dan menerima slip.
// Digambar ulang seluruhnya karena menunya ikut berubah (ada Beranda), lalu lanjut ke data pribadi.
const sambungkanSaya = async (karyawanId) => {
    akunSaya = { ...akunSaya, karyawanId };
    bukaBagian('akun');
    await bukaHr(app, uid, akunSaya, 'pengaturan');
    dialogPribadi(orang(karyawanId), await ambil('pribadi', karyawanId));
};
const lengkapiSaya = async () => {
    const saya = orang(akunSaya.karyawanId);
    return saya ? dialogPribadi(saya, await ambil('pribadi', saya.id)) : pilihDataSaya();
};
const pilihDataSaya = () => {
    const terhubung = orang(akunSaya.karyawanId);
    if (!usaha.length) throw new Error('Tambahkan usaha dulu di menu Pengaturan.');
    const aktif = karyawan.filter((k) => k !== terhubung && (!k.berhenti || k.berhenti >= hariIni()));
    if (!aktif.length && !terhubung) return dialogKaryawan(undefined, true);
    dialog({
        judul: terhubung ? 'Ganti data karyawan' : 'Lengkapi data saya', tombol: 'Lanjut',
        isi: html`${terhubung && html`<p class="ringkas">Sekarang terhubung ke <strong>${terhubung.nama}</strong>. Data itu tetap ada di menu Karyawan sampai kamu menghapusnya.</p>`}${pilihan('karyawanId', 'Namamu di daftar karyawan', [['', 'Pilih'], ['baru', 'Belum ada, buat baru'], ...aktif.map((k) => [k.id, `${k.nama}, ${k.jabatan}`])], '', 'Beranda absen di akunmu memakai data ini. Kamu tetap masuk dengan akun HR.', 'required')}`,
        simpan: async ({ karyawanId }) => {
            if (karyawanId === 'baru') return dialogKaryawan(undefined, true);
            await simpan(['akun', uid, { karyawanId }]);
            await sambungkanSaya(karyawanId);
        },
    });
};

const tekan = (e) => {
    const geser = e.target.closest('[data-bulan]');
    if (geser) {
        const baru = geserBulan(bulan, Number(geser.dataset.bulan));
        // Periode gaji yang tutup di tengah bulan sudah berjalan di bulan sebelumnya
        if (baru <= geserBulan(hariIni().slice(0, 7), tab === 'gaji' ? 1 : 0)) { bulan = baru; tampil(); }
        return;
    }
    const tombol = e.target.closest('[data-aksi]');
    if (!tombol) return;
    const { aksi, id, tanggal, templat, untuk } = tombol.dataset;
    // Manager dan owner hanya bisa membuka tampilan; tombol ubah memang tidak digambar, ini pengaman kedua
    if (lihatSaja() && !BOLEH_LIHAT.includes(aksi)) return;
    ({
        ulang: () => tampil(),
        segarkan: () => kerjakan(tombol, async () => { await segarkan(); toast('Data sudah diperbarui'); }),
        hari: () => dialogHari(layar.hari.find((h) => h.k.id === id && h.tanggal === tanggal)),
        rekap: () => dialogRekap(id),
        'buat-rekap': buatRekap,
        'excel-rekap': () => kerjakan(tombol, () => excelRekap(bersama, rekapan, layar.daftar)),
        'cetak-rekap': cetakRekap,
        'tutup-rekap': () => { rekapan = null; tampil(); },
        'catat-pengajuan': catatPengajuan,
        'periksa-data': () => kerjakan(tombol, () => periksaData(id)),
        'lengkapi-saya': () => kerjakan(tombol, lengkapiSaya),
        'ganti-data-saya': () => kerjakan(tombol, pilihDataSaya),
        setujui: () => kerjakan(tombol, () => jawab(id, 'disetujui')),
        tolak: () => dialog({ judul: 'Tolak pengajuan?', tombol: 'Tolak pengajuan', bahaya: true, isi: isian('balasan', 'Alasan', { atribut: 'required maxlength="200" data-salah="tulis alasannya dulu."', ket: 'Karyawan akan membacanya' }), simpan: ({ balasan }) => jawab(id, 'ditolak', balasan.trim()) }),
        'batal-jawab': () => kerjakan(tombol, () => jawab(id, 'menunggu')),
        'pilih-usaha': () => { usahaDipilih = id; scrollTo(0, 0); tampil(); },
        slip: () => dialogSlip(id),
        'kunci-gaji': kunciGaji,
        'buka-gaji': bukaGaji,
        excel: () => kerjakan(tombol, unduhExcel),
        'tambah-hutang': tambahHutang,
        hutang: () => dialogHutang(layar.hutang.find((h) => h.id === id)),
        'tambah-karyawan': () => kerjakan(tombol, () => dialogKaryawan()),
        'ubah-karyawan': () => kerjakan(tombol, () => dialogKaryawan(orang(id))),
        kontrak: () => dialogKontrak(orang(id)),
        'pindah-grup': pindahGrup,
        undangan: dialogUndangan,
        'beri-nomor': () => kerjakan(tombol, beriNomor),
        ...aksiJadwal, ...aksiPengaturan, ...aksiAkun, ...aksiCatatan,
    })[aksi](id, tanggal, templat, untuk);
};
