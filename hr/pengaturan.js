// Layar Pengaturan HR, dibagi empat tab: Akun (akun.js), Usaha (aturan gaji), Waktu (shift dan template jadwal), Lainnya (lokasi dan hari libur).
import { idBaru, simpan } from './data.js?v=0e778b0a';
import { MAKAN_LEMBUR_JAM, TELAT_BAWAAN, bacaTitik, bebasAbsen, daftarTanggal, jadwalBerlaku, lokasiUsaha, semuaMinggu, tambahHari, tanggalDari, ubahJamShift } from './gaji.js?v=0e778b0a';
import { layarAkun } from './akun.js?v=0e778b0a';
import { bagianTemplat } from './jadwal.js?v=0e778b0a';
import { pasangPeta } from './peta.js?v=0e778b0a';
import { $, angka, bersyarat, dialog, gambar, html, ikon, isian, isianRp, kerjakan, kosong, kotak, pilihan, rp, tglHari, tglSedang, toast } from './ui.js?v=0e778b0a';

let hr; // data dan fungsi dari hr.js
let bagianKini = 'akun', usahaAtur = ''; // tab yang terbuka, dan usaha yang sedang diatur
export const bukaBagian = (id) => { bagianKini = id; };
const idPendek = () => idBaru('perusahaan').slice(0, 8);
const hariIni = () => tanggalDari(Date.now());
const pekerja = (u) => hr.karyawan.filter((k) => k.perusahaanId === u.id && (!k.berhenti || k.berhenti >= hariIni()));
const urutTanggal = (daftar) => [...daftar].sort((x, y) => (x.tanggal < y.tanggal ? -1 : 1));

const simpanUsaha = async (u, data, pesan) => {
    await simpan(['perusahaan', u.id, data, 'bidang']);
    toast(pesan);
    await hr.segarkan();
};

// ---------- Ringkasan aturan dalam kalimat ----------
const nilaiKomponen = (k, n = k.jumlah) => ({
    persen: `${String(n).replace('.', ',')}% dari gaji pokok`, hadir: `${rp(n)} per hari masuk`, bulan: `${rp(n)} per bulan`,
}[k.cara]);
const ringkasGaji = (a) => [
    a.tutupTanggal ? `Ditutup tanggal ${a.tutupTanggal}` : 'Ditutup akhir bulan',
    `Gaji sehari: gaji pokok dibagi ${a.pembagi === 'bulan' ? 'jumlah hari di bulan itu' : a.pembagi ? `${a.pembagi} hari` : 'jumlah hari kerja'}`,
    a.lemburPerJam ? `Lembur ${rp(a.lemburPerJam)} per jam` : 'Lembur tidak dibayar, kecuali diatur per orang',
    a.lemburLiburPerJam && `Lembur di hari libur ${rp(a.lemburLiburPerJam)} per jam`,
    'Lembur otomatis: 30 menit setelah jam pulang dihitung 1 jam, lalu bertambah 1 jam setiap sejam berikutnya, paling lama sampai jam 12 malam',
    a.makanLembur && `Uang makan tambahan ${rp(a.makanLembur)} kalau lembur lebih dari ${a.makanLemburJam ?? MAKAN_LEMBUR_JAM} jam`,
    a.pembulatan && `Gaji diterima dibulatkan ke atas, kelipatan ${rp(a.pembulatan)}`,
];
const lewatSejam = (batas, jam = 1) => `${jam} jam ${batas} menit`;
const ringkasPotongan = (a) => {
    const telat = a.telatCara === 'tingkat'
        ? (a.telatTingkat ?? []).map((t) => `mulai ${t.menit} menit ${rp(t.jumlah)}`).join(', ')
        : a.telatNominal && `${rp(a.telatNominal)} ${{ menit: 'per menit', jam: `per jam, jadi 2 jam mulai ${lewatSejam(a.telatBatasMenit ?? 30)}` }[a.telatCara] ?? 'setiap kali'}`;
    return [
        `Terlambat ${(a.toleransiMenit ?? 0) + 1} menit atau lebih: ${telat || 'tidak dipotong'}`,
        a.makanHangusMenit && `Uang makan hangus kalau telat ${a.makanHangusMenit} menit atau lebih`,
        `Tidak masuk tanpa izin: ${a.alpaCara === 'nominal' ? `${rp(a.alpaNominal ?? 0)} per hari` : 'potong gaji sehari'}`,
        `Sakit: ${a.sakitDipotong ? 'potong gaji sehari' : 'tidak dipotong'}`,
        `Izin keperluan pribadi: ${a.izinDipotong ? 'potong gaji sehari' : 'tidak dipotong'}`,
        `Pulang lebih awal: ${a.pulangCepatCara ? `${rp(a.pulangCepatNominal ?? 0)} ${{ menit: 'per menit', jam: `per jam, jadi 2 jam mulai ${lewatSejam(a.telatBatasMenit ?? TELAT_BAWAAN.telatBatasMenit)}` }[a.pulangCepatCara] ?? 'setiap kali'}` : 'tidak dipotong'}`,
        `Lupa absen pulang: ${a.lupaPulangNominal ? `${rp(a.lupaPulangNominal)} setiap kali` : 'tidak dipotong'}`,
    ];
};

// ---------- Layar ----------
const IKON_ATUR = {
    'atur-usaha': ['storefront'], lokasi: ['map-pin', 'merah'], shift: ['clock', 'biru'],
    'atur-gaji': ['calculator', 'hijau'], 'atur-potongan': ['scissors', 'jingga'], komponen: ['coins', 'hijau'], libur: ['calendar-x', 'merah'],
};
const barisAtur = (aksi, id, judul, ket) => html`<li><button class="baris" data-aksi="${aksi}" data-id="${id}">${kotak(...IKON_ATUR[aksi])}<span><strong>${judul}</strong>${[ket].flat().filter(Boolean).map((k) => html`<small>${k}</small>`)}</span>${ikon('caret-right')}</button></li>`;
const bagian = (judul, isi, { tambah, aksi, ket } = {}) => html`<section class="bagian"><div class="kepala"><h2>${judul}</h2>${tambah && html`<button class="tombol" data-aksi="${aksi}" data-id="">${ikon('plus')}${tambah}</button>`}</div>${ket && html`<p class="ket ringkas">${ket}</p>`}${isi}</section>`;

const BAGIAN = [['akun', 'Akun'], ['usaha', 'Usaha'], ['waktu', 'Waktu'], ['lainnya', 'Lainnya']];
const usahaKini = () => hr.usaha.find((x) => x.id === usahaAtur);

const tabUsaha = (u) => {
    const a = u.aturan ?? {}, komponen = u.komponen ?? [];
    return html`<ul class="daftar">${barisAtur('atur-usaha', u.id, u.nama, `${pekerja(u).length} karyawan, absen dihitung mulai ${tglSedang(u.mulaiAbsen)}`)}</ul>
        ${bagian('Gaji', html`<ul class="daftar">${barisAtur('atur-gaji', '', 'Perhitungan gaji', ringkasGaji(a))}${barisAtur('atur-potongan', '', 'Potongan kehadiran', ringkasPotongan(a))}</ul>`,
            { ket: 'Perubahan berlaku untuk semua bulan yang gajinya belum diselesaikan.' })}
        ${bagian('Tunjangan dan potongan tetap', komponen.length
            ? html`<ul class="daftar">${komponen.map((k) => barisAtur('komponen', k.id, k.nama, `${k.jenis === 'potongan' ? 'Potongan' : 'Tunjangan'}, ${k.jumlah ? nilaiKomponen(k) : 'hanya untuk karyawan yang diisi sendiri'}`))}</ul>`
            : kosong('Belum ada', 'Misalnya uang transport, tunjangan jabatan, atau iuran. Dihitung otomatis setiap bulan.'), { tambah: 'Tambah', aksi: 'komponen' })}`;
};

const diGrup = (u) => bebasAbsen({ perusahaanId: u.id });
const tabWaktu = (u) => {
    if (diGrup(u)) return html`<p class="info">Murni Grup tidak memakai shift dan jadwal. HR dan owner bebas absen kapan saja.</p>`;
    const orang = pekerja(u);
    const dipakai = (s) => orang.filter((k) => semuaMinggu(jadwalBerlaku(k, hariIni())).some((m) => m.hari.includes(s.id))).length;
    const ketShift = (s) => {
        const ganti = (s.dulu ?? []).find((d) => d.sebelum > hariIni());
        return [`${s.masuk} – ${s.pulang}${s.pulang <= s.masuk ? ' besoknya' : ''}, dipakai ${dipakai(s)} karyawan`, ganti && `Sampai ${tglSedang(tambahHari(ganti.sebelum, -1))} masih ${ganti.masuk} – ${ganti.pulang}`];
    };
    return html`${bagian('Shift', u.shift?.length ? html`<ul class="daftar">${u.shift.map((s) => barisAtur('shift', s.id, s.nama, ketShift(s)))}</ul>` : kosong('Belum ada shift', 'Template jadwal disusun dari shift.'), { tambah: 'Tambah shift', aksi: 'shift' })}
        ${u.shift?.length > 0 && bagianTemplat(hr, u)}`;
};

const tabLainnya = (u) => {
    if (diGrup(u)) return html`<p class="info">Murni Grup tidak memakai lokasi absen dan hari libur. HR dan owner bebas absen dari mana saja.</p>`;
    const lokasi = lokasiUsaha(u), libur = urutTanggal(u.libur ?? []), nanti = libur.filter((l) => l.tanggal >= hariIni()), lewat = libur.filter((l) => l.tanggal < hariIni()).reverse();
    const barisLibur = (l) => barisAtur('libur', l.tanggal, l.nama, tglSedang(l.tanggal));
    return html`${bagian('Lokasi absen', html`<ul class="daftar">${lokasi.map((l) => barisAtur('lokasi', l.id, l.nama, `Absen dalam ${l.radius} meter`))}</ul>`,
            { tambah: 'Tambah lokasi', aksi: 'lokasi', ket: lokasi.length > 1 && 'Karyawan bisa absen di lokasi mana pun dari daftar ini.' })}
        ${bagian('Hari libur usaha', html`${nanti.length ? html`<ul class="daftar">${nanti.map(barisLibur)}</ul>` : kosong('Belum ada hari libur berikutnya', 'Di hari libur, karyawan tidak dianggap bolos.')}
            ${lewat.length > 0 && html`<h3 style="margin:20px 0 8px">Sudah lewat</h3><ul class="daftar">${lewat.slice(0, 12).map(barisLibur)}</ul>`}`, { tambah: 'Tambah hari libur', aksi: 'libur' })}`;
};

const isiBagian = () => {
    if (!usahaKini()) usahaAtur = (hr.usaha.find((u) => u.id === hr.usahaDipilih) ?? hr.usaha.find((u) => !u.tutup) ?? hr.usaha[0])?.id ?? '';
    const u = usahaKini(), tambah = bagianKini === 'usaha' && html`<button class="tombol ${!u && 'utama'} ujung" data-aksi="tambah-usaha">${ikon('plus')}Tambah usaha</button>`;
    if (!u) return html`${kosong('Belum ada usaha', 'Mulai dari tab Usaha. Setiap karyawan terdaftar di salah satu usaha.')}<div class="alat jarak-atas">${tambah}</div>`;
    return html`<div class="alat">${hr.usaha.length > 1 ? html`<select id="usaha-atur" aria-label="Usaha yang diatur">${hr.usaha.map((x) => html`<option value="${x.id}" ${x === u && 'selected'}>${x.nama}${x.tutup && ' (sudah tutup)'}</option>`)}</select>` : html`<strong>${u.nama}</strong>`}${tambah}</div>
        ${u.tutup && html`<p class="info awas">Usaha ini sudah ditutup. Catatan absen dan gajinya tetap tersimpan.</p>`}
        ${{ usaha: tabUsaha, waktu: tabWaktu, lainnya: tabLainnya }[bagianKini](u)}`;
};

export const layarPengaturan = async (ktx) => {
    hr = ktx;
    return html`<nav class="tab-atur" aria-label="Bagian pengaturan">${BAGIAN.map(([id, nama]) => html`<button type="button" data-aksi="bagian-atur" data-id="${id}" ${id === bagianKini && html`aria-current="true"`}>${nama}</button>`)}</nav>
        ${bagianKini === 'akun' ? await layarAkun(hr) : isiBagian()}`;
};
const gantiBagian = async (id) => {
    bagianKini = id;
    await hr.tampil(id !== 'akun'); // hanya Akun yang mengambil data dulu
    $('.tab-atur [aria-current]')?.focus({ preventScroll: true });
};
export const gantiUsahaAtur = async (id) => {
    usahaAtur = id;
    await hr.tampil(true);
    $('#usaha-atur')?.focus({ preventScroll: true });
};

// ---------- Bagian isian yang dipakai beberapa dialog ----------
const tombolHapus = (teks) => html`<div class="aksi-dialog"><button type="button" class="tombol" data-hapus>${ikon('trash')}${teks}</button></div>`;
const saatHapus = (d, kerja) => $('[data-hapus]', d)?.addEventListener('click', (e) => kerjakan(e.currentTarget, async () => { await kerja(); d.close(); }));

const isianTitik = (l) => html`<div class="kolom"><label for="cari-peta">Titik lokasi</label>
        <div class="cari-peta"><input type="search" id="cari-peta" data-cari-peta placeholder="Cari nama tempat atau jalan" autocomplete="off" enterkeyhint="search"><button type="button" class="tombol" data-tombol-cari>Cari</button></div>
        <div data-hasil-peta></div>
        <div class="peta">Memuat peta...</div>
        <p class="ket">Ketuk peta untuk menaruh pin, lalu geser sampai tepat. Lingkaran adalah area absennya.</p>
        <div class="aksi-dialog" style="margin-top:12px"><button type="button" class="tombol" data-di-sini>${ikon('crosshair')}Pakai lokasi sekarang</button><button type="button" class="tombol" data-google>${ikon('map-trifold')}Buka Google Maps</button></div></div>
    <div class="berdampingan">${isian('titik', 'Koordinat', { nilai: l?.lat !== undefined ? `${l.lat}, ${l.lng}` : '', atribut: 'required autocomplete="off" placeholder="2.1637, 117.4997" data-salah="pilih titiknya di peta dulu."', ket: 'Terisi dari peta. Bisa juga ditempel dari Google Maps.' })}
    ${isian('radius', 'Jarak absen (meter)', { jenis: 'number', nilai: l?.radius ?? 50, atribut: 'min="20" max="1000" required', ket: 'Ada kelonggaran sampai 50 meter kalau GPS kurang tepat' })}</div>`;
// Peta dibuka di sekitar lokasi yang sudah ada
const pasangTitik = (d) => {
    const dekat = [usahaKini(), ...hr.usaha].filter(Boolean).flatMap(lokasiUsaha).find((l) => l.lat !== undefined);
    pasangPeta(d, dekat && { lat: dekat.lat, lng: dekat.lng });
};
const titikDari = (f) => {
    const t = bacaTitik(f.titik);
    if (!t) throw new Error(/goo\.gl/.test(f.titik) ? 'Titik lokasi: tautan pendek tidak bisa dibaca. Pilih titiknya di peta, atau tekan lama di Google Maps lalu salin angka koordinatnya.' : 'Titik lokasi: tulis seperti 2.1637, 117.4997.');
    return { ...t, radius: Number(f.radius) };
};
// Titik juga ditulis di tempat lama, karena aturan database versi pertama membaca radius dari sana
const bidangLokasi = (lokasi) => {
    const semua = Object.values(lokasi);
    return { lokasi, lat: semua[0].lat, lng: semua[0].lng, radius: Math.max(...semua.map((l) => l.radius)) };
};

const isianShift = (s) => html`${isian('shiftNama', 'Nama shift', { nilai: s?.nama, atribut: 'required maxlength="30" placeholder="Pagi"' })}
    <div class="berdampingan">${isian('masuk', 'Jam masuk', { jenis: 'time', nilai: s?.masuk, atribut: 'required' })}${isian('pulang', 'Jam pulang', { jenis: 'time', nilai: s?.pulang, atribut: 'required', ket: 'Kalau lebih awal dari jam masuk, dihitung besoknya' })}</div>`;
const periksaJam = (f) => { if (f.masuk === f.pulang) throw new Error('Jam masuk dan jam pulang sama.'); };

// ---------- Usaha ----------
const ATURAN_AWAL = { tutupTanggal: 0, ...TELAT_BAWAAN, telatNominal: 0, alpaCara: 'sehari', alpaNominal: 0, lemburPerJam: 0, pembagi: 'bulan', sakitDipotong: true, izinDipotong: true };

const tambahUsaha = () => {
    const sumber = hr.usaha.filter((u) => !diGrup(u));
    dialog({
        judul: 'Tambah usaha', tombol: 'Tambah usaha',
        isi: html`${isian('nama', 'Nama usaha', { atribut: 'required maxlength="80"' })}${isianTitik()}
            ${sumber.length > 0 && pilihan('salin', 'Shift, aturan gaji, dan hari libur', [...sumber.map((u) => [u.id, `Salin dari ${u.nama}`]), ['', 'Isi dari awal']], sumber[0].id, 'Bisa diubah lagi setelah ini')}
            <div data-kalau="salin=">${isianShift()}</div>`,
        pasang: (d) => { pasangTitik(d); bersyarat(d); },
        simpan: async (f) => {
            const contoh = sumber.find((u) => u.id === f.salin), id = idBaru('perusahaan');
            if (!contoh) periksaJam(f);
            const petaShift = new Map();
            const shiftBaru = contoh
                ? (contoh.shift ?? []).map(({ dulu, ...s }) => { const idBaruShift = idPendek(); petaShift.set(s.id, idBaruShift); return { ...s, id: idBaruShift }; })
                : [{ id: idPendek(), nama: f.shiftNama.trim(), masuk: f.masuk, pulang: f.pulang }];
            const petakanMinggu = (m) => ({ ...m, hari: (m.hari ?? []).map((h) => petaShift.get(h) ?? h) });
            const templatBaru = contoh ? (contoh.templat ?? []).map((t) => ({ ...petakanMinggu(t), ...(t.lanjutan && { lanjutan: t.lanjutan.map(petakanMinggu) }) })) : [];
            await simpan(['perusahaan', id, {
                nama: f.nama.trim(), mulaiAbsen: hariIni(), ...bidangLokasi({ [idPendek()]: { nama: 'Lokasi utama', ...titikDari(f) } }),
                shift: shiftBaru,
                aturan: contoh?.aturan ?? ATURAN_AWAL, komponen: contoh?.komponen ?? [], libur: contoh?.libur ?? [], templat: templatBaru,
            }]);
            toast('Usaha ditambahkan');
            usahaAtur = id;
            await hr.segarkan();
        },
    });
};

const aturUsaha = () => {
    const u = usahaKini(), aktif = pekerja(u), pernahDipakai = hr.karyawan.some((k) => k.perusahaanId === u.id);
    const konfirmasiHapus = () => dialog({
        judul: `Hapus ${u.nama}?`, tombol: 'Hapus usaha', bahaya: true,
        isi: html`<p>Lokasi, shift, dan aturannya ikut terhapus dan tidak bisa dikembalikan. Belum ada karyawan di usaha ini.</p>`,
        simpan: async () => { await simpan(['perusahaan', u.id, null]); usahaAtur = ''; if (hr.usahaDipilih === u.id) hr.usahaDipilih = ''; toast('Usaha dihapus'); await hr.segarkan(); },
    });
    dialog({
        judul: u.nama,
        isi: html`${isian('nama', 'Nama usaha', { nilai: u.nama, atribut: 'required maxlength="80"' })}
            ${isian('mulaiAbsen', 'Absen mulai dihitung', { jenis: 'date', nilai: u.mulaiAbsen, atribut: 'required', ket: 'Hari sebelum tanggal ini tidak dianggap bolos' })}
            <div class="aksi-dialog"><button type="button" class="tombol" id="tutup-usaha" ${!u.tutup && aktif.length > 0 && 'disabled'}>${u.tutup ? 'Buka lagi usaha ini' : 'Tutup usaha'}</button>
                ${!pernahDipakai && html`<button type="button" class="tombol" id="hapus-usaha">${ikon('trash')}Hapus usaha</button>`}</div>
            ${!u.tutup && aktif.length > 0 && html`<p class="ket" style="margin-top:8px">Usaha bisa ditutup setelah ${aktif.length} karyawannya dipindah atau berhenti.</p>`}`,
        pasang: (d) => {
            $('#tutup-usaha', d).addEventListener('click', (e) => kerjakan(e.currentTarget, async () => { await simpanUsaha(u, { tutup: !u.tutup }, u.tutup ? 'Usaha dibuka lagi' : 'Usaha ditutup'); d.close(); }));
            $('#hapus-usaha', d)?.addEventListener('click', () => { d.close(); konfirmasiHapus(); });
        },
        simpan: (f) => simpanUsaha(u, { nama: f.nama.trim(), mulaiAbsen: f.mulaiAbsen }, 'Usaha disimpan'),
    });
};

// ---------- Lokasi dan shift ----------
const aturLokasi = (id) => {
    const u = usahaKini(), semua = Object.fromEntries(lokasiUsaha(u).map(({ id: kunci, ...l }) => [kunci, l])), l = semua[id];
    dialog({
        judul: l ? l.nama : 'Tambah lokasi absen',
        isi: html`${isian('nama', 'Nama lokasi', { nilai: l?.nama, atribut: 'required maxlength="40" placeholder="Misalnya Gudang"', ket: 'Karyawan melihat nama ini saat absen' })}${isianTitik(l)}${l && Object.keys(semua).length > 1 && tombolHapus('Hapus lokasi')}`,
        pasang: (d) => {
            pasangTitik(d);
            saatHapus(d, () => { const { [id]: _, ...sisa } = semua; return simpanUsaha(u, bidangLokasi(sisa), 'Lokasi dihapus'); });
        },
        simpan: (f) => simpanUsaha(u, bidangLokasi({ ...semua, [id || idPendek()]: { nama: f.nama.trim(), ...titikDari(f) } }), 'Lokasi disimpan'),
    });
};

const aturShift = (id) => {
    const u = usahaKini(), semua = u.shift ?? [], s = semua.find((x) => x.id === id);
    dialog({
        judul: s ? `Shift ${s.nama}` : 'Tambah shift',
        isi: html`${isianShift(s)}${s && html`${isian('mulai', 'Kalau jam diubah, berlaku mulai', { jenis: 'date', nilai: hariIni(), atribut: 'required', ket: 'Hari sebelum tanggal ini tetap dihitung dengan jam lama' })}${tombolHapus('Hapus shift')}`}`,
        pasang: (d) => saatHapus(d, async () => {
            const pemakai = hr.karyawan.find((k) => k.perusahaanId === u.id && ((k.jadwal ?? []).some((j) => semuaMinggu(j).some((m) => m.hari.includes(id))) || Object.values(k.khusus ?? {}).includes(id)));
            if (pemakai) throw new Error(`Shift ini ada di jadwal ${pemakai.nama}, sekarang atau dulu, jadi tidak bisa dihapus.`);
            const templat = (u.templat ?? []).find((t) => semuaMinggu(t).some((m) => m.hari.includes(id)));
            if (templat) throw new Error(`Shift ini ada di template jadwal ${templat.nama}. Ubah templatenya dulu.`);
            await simpanUsaha(u, { shift: semua.filter((x) => x !== s) }, 'Shift dihapus');
        }),
        simpan: (f) => {
            const nama = f.shiftNama.trim();
            periksaJam(f);
            if (semua.some((x) => x !== s && x.nama.toLowerCase() === nama.toLowerCase())) throw new Error(`Sudah ada shift bernama ${nama}.`);
            const shift = s ? semua.map((x) => (x === s ? { ...ubahJamShift(s, f.masuk, f.pulang, f.mulai), nama } : x)) : [...semua, { id: idPendek(), nama, masuk: f.masuk, pulang: f.pulang }];
            return simpanUsaha(u, { shift }, 'Shift disimpan');
        },
    });
};

// ---------- Aturan gaji ----------
const aturGaji = () => {
    const u = usahaKini(), a = u.aturan ?? {};
    dialog({
        judul: 'Perhitungan gaji',
        isi: html`${pilihan('tutupTanggal', 'Gaji ditutup', [[0, 'Akhir bulan'], ...Array.from({ length: 28 }, (_, i) => [i + 1, `Tanggal ${i + 1}`])], a.tutupTanggal ?? 0, 'Tutup tanggal 25 berarti gaji dihitung dari tanggal 26 bulan lalu')}
            ${pilihan('pembagi', 'Gaji sehari', [['bulan', 'Gaji pokok dibagi jumlah hari di bulan itu'], [0, 'Gaji pokok dibagi jumlah hari kerja'], ...[25, 26, 30].map((n) => [n, `Gaji pokok dibagi ${n} hari`])], a.pembagi ?? 0, 'Dipakai untuk potongan tidak masuk, sakit, dan izin')}
            <div class="berdampingan">${isianRp('lemburPerJam', 'Lembur per jam', a.lemburPerJam)}${isianRp('lemburLiburPerJam', 'Lembur per jam di hari libur', a.lemburLiburPerJam, 'Kosongkan kalau sama')}</div>
            <div class="info"><p><strong>Lembur dihitung otomatis dari absen pulang.</strong> Pulang 30 menit setelah jam pulang dihitung 1 jam, 1 jam 30 menit jadi 2 jam, dan seterusnya sampai jam 12 malam. Aturan ini sama untuk semua usaha dan tidak bisa diubah.</p>
                <p class="ket">Lewat jam 12 malam harus dengan pengajuan. HR bisa mengubah jamnya per hari di menu Kehadiran. Pengajuan lembur yang disetujui menggantikan hitungan otomatis di tanggal itu.</p></div>
            <div class="berdampingan">${isianRp('makanLembur', 'Uang makan tambahan saat lembur', a.makanLembur, 'Per hari. Kosongkan kalau tidak ada.')}
                ${isian('makanLemburJam', 'Diberikan kalau lembur lebih dari (jam)', { jenis: 'number', nilai: a.makanLemburJam ?? MAKAN_LEMBUR_JAM, atribut: 'min="0" max="16" step="0.5" required' })}</div>
            ${pilihan('pembulatan', 'Gaji yang diterima', [[0, 'Tidak dibulatkan'], ...[100, 500, 1000].map((n) => [n, `Dibulatkan ke atas, kelipatan ${rp(n)}`])], a.pembulatan ?? 0)}`,
        simpan: (f) => simpanUsaha(u, { aturan: { ...a, tutupTanggal: Number(f.tutupTanggal), pembagi: f.pembagi === 'bulan' ? 'bulan' : Number(f.pembagi), makanLembur: angka(f.makanLembur), makanLemburJam: Number(f.makanLemburJam), lemburPerJam: angka(f.lemburPerJam), lemburLiburPerJam: angka(f.lemburLiburPerJam), pembulatan: Number(f.pembulatan) } }, 'Perhitungan gaji disimpan'),
    });
};

const barisTingkat = (t = {}) => html`<div class="baris-ubah" data-tingkat><input type="number" name="tingkatMenit" aria-label="Telat mulai, menit" min="1" max="600" value="${t.menit}" placeholder="Menit" required data-salah="isi mulai menit ke berapa.">
    <input name="tingkatJumlah" aria-label="Potongan" data-rupiah inputmode="numeric" value="${t.jumlah && t.jumlah.toLocaleString('id-ID')}" placeholder="Potongan (Rp)" required data-salah="isi potongannya.">
    <button type="button" class="tombol-ikon" data-buang aria-label="Hapus tingkat">${ikon('trash')}</button></div>`;
const aturPotongan = () => {
    const u = usahaKini(), a = u.aturan ?? {};
    dialog({
        judul: 'Potongan kehadiran', lebar: true,
        isi: html`<div class="kepala"><h3>Terlambat</h3><button type="button" class="tombol" id="telat-bawaan">Pakai aturan bawaan</button></div><div class="berdampingan">
                ${isian('mulaiTelat', 'Dihitung terlambat mulai (menit)', { jenis: 'number', nilai: (a.toleransiMenit ?? TELAT_BAWAAN.toleransiMenit) + 1, atribut: 'min="1" max="121" required', ket: 'Setelah jam masuk. Berlaku juga untuk pulang lebih awal.' })}
                ${pilihan('telatCara', 'Cara memotong', [['kejadian', 'Sama setiap kali telat'], ['menit', 'Per menit telat'], ['jam', 'Per jam telat'], ['tingkat', 'Bertingkat menurut lamanya']], a.telatCara ?? TELAT_BAWAAN.telatCara)}
                <div data-kalau="telatCara=kejadian|menit|jam">${isianRp('telatNominal', 'Potongan telat', a.telatNominal, 'Per kali, per menit, atau per jam sesuai pilihan. Kosongkan kalau tidak dipotong.')}</div>
                <div id="wadah-batas-menit" ${a.telatCara !== 'jam' && a.pulangCepatCara !== 'jam' && 'hidden'}>${isian('telatBatasMenit', 'Jam berikutnya bertambah kalau lebihnya (menit)', { jenis: 'number', nilai: a.telatBatasMenit ?? (a.telatCara === 'jam' ? 30 : TELAT_BAWAAN.telatBatasMenit), atribut: 'min="1" max="59" required' })}</div></div>
            <p class="ket" data-kalau="telatCara=jam" id="contoh-telat" style="margin-bottom:16px"></p>
            <div data-kalau="telatCara=tingkat" style="margin-bottom:16px"><p class="ket" style="margin-bottom:8px">Tulis mulai menit ke berapa dan potongannya. Setiap kali telat, yang dipakai hanya tingkat tertinggi yang tercapai.</p>
                <div id="tingkat">${(a.telatTingkat?.length ? a.telatTingkat : [{}]).map(barisTingkat)}</div><button type="button" class="tombol" id="tambah-tingkat">${ikon('plus')}Tambah tingkat</button></div>
            ${isian('makanHangusMenit', 'Uang makan hangus kalau telat (menit)', { jenis: 'number', nilai: a.makanHangusMenit || '', atribut: 'min="1" max="600" placeholder="Tidak hangus"' })}
            <fieldset><legend>Tidak masuk</legend><div class="berdampingan">
                ${pilihan('alpaCara', 'Tidak masuk tanpa izin', [['sehari', 'Potong gaji sehari'], ['nominal', 'Potong nominal tetap']], a.alpaCara)}
                <div data-kalau="alpaCara=nominal">${isianRp('alpaNominal', 'Potongan per hari', a.alpaNominal)}</div></div>
                <label class="centang"><input type="checkbox" name="sakitDipotong" ${a.sakitDipotong && 'checked'}>Sakit dipotong gaji sehari</label>
                <label class="centang"><input type="checkbox" name="izinDipotong" ${a.izinDipotong && 'checked'}>Izin keperluan pribadi dipotong gaji sehari</label></fieldset>
            <fieldset style="margin-top:8px"><legend>Absen pulang</legend><div class="berdampingan">
                ${pilihan('pulangCepatCara', 'Pulang lebih awal', [['', 'Tidak dipotong'], ['kejadian', 'Potong setiap kali'], ['menit', 'Potong per menit'], ['jam', 'Potong per jam']], a.pulangCepatCara, 'Batas menitnya sama dengan terlambat')}
                <div data-kalau="pulangCepatCara=kejadian|menit|jam">${isianRp('pulangCepatNominal', 'Potongan pulang awal', a.pulangCepatNominal)}</div>
                ${isianRp('lupaPulangNominal', 'Lupa absen pulang, setiap kali', a.lupaPulangNominal, 'Kosongkan kalau tidak dipotong')}</div></fieldset>`,
        pasang: (d) => {
            bersyarat(d);
            const mulai = $('[name=mulaiTelat]', d), batas = $('[name=telatBatasMenit]', d), cara = $('[name=telatCara]', d), pulangCara = $('[name=pulangCepatCara]', d), wadahBatas = $('#wadah-batas-menit', d);
            const aturBatas = () => {
                const tampilBatas = cara.value === 'jam' || pulangCara.value === 'jam';
                wadahBatas.hidden = !tampilBatas;
                batas.disabled = !tampilBatas;
            };
            aturBatas();
            d.addEventListener('change', aturBatas);
            const contoh = () => { $('#contoh-telat', d).textContent = `Terlambat ${mulai.value} menit dihitung 1 jam, ${lewatSejam(batas.value)} jadi 2 jam, ${lewatSejam(batas.value, 2)} jadi 3 jam, dan seterusnya.`; };
            contoh();
            d.addEventListener('input', contoh);
            $('#telat-bawaan', d).addEventListener('click', () => {
                mulai.value = TELAT_BAWAAN.toleransiMenit + 1;
                batas.value = TELAT_BAWAAN.telatBatasMenit;
                cara.value = TELAT_BAWAAN.telatCara;
                cara.dispatchEvent(new Event('change', { bubbles: true }));
                contoh();
                toast('Aturan bawaan diisi. Periksa potongan per jamnya, lalu simpan.');
            });
            $('#tambah-tingkat', d).addEventListener('click', () => { const el = document.createElement('div'); gambar(el, barisTingkat()); $('#tingkat', d).append(el.firstChild); });
            d.addEventListener('click', (e) => e.target.closest('[data-buang]')?.parentElement.remove());
        },
        simpan: (f, form) => {
            const tingkat = f.telatCara !== 'tingkat' ? [] : [...form.querySelectorAll('[data-tingkat]')]
                .map((el) => ({ menit: Number($('[name=tingkatMenit]', el).value), jumlah: angka($('[name=tingkatJumlah]', el).value) })).sort((x, y) => x.menit - y.menit);
            if (f.telatCara === 'tingkat' && !tingkat.length) throw new Error('Tambahkan paling tidak satu tingkat potongan telat.');
            if (new Set(tingkat.map((t) => t.menit)).size < tingkat.length) throw new Error('Ada dua tingkat dengan menit yang sama.');
            return simpanUsaha(u, { aturan: {
                ...a, toleransiMenit: Number(f.mulaiTelat) - 1, telatCara: f.telatCara, telatNominal: angka(f.telatNominal), telatTingkat: tingkat, makanHangusMenit: Number(f.makanHangusMenit),
                ...((f.telatCara === 'jam' || f.pulangCepatCara === 'jam') && { telatBatasMenit: Number(f.telatBatasMenit) }),
                alpaCara: f.alpaCara, alpaNominal: angka(f.alpaNominal), sakitDipotong: f.sakitDipotong === 'on', izinDipotong: f.izinDipotong === 'on',
                pulangCepatCara: f.pulangCepatCara, pulangCepatNominal: angka(f.pulangCepatNominal), lupaPulangNominal: angka(f.lupaPulangNominal),
            } }, 'Potongan disimpan');
        },
    });
};

const aturKomponen = (id) => {
    const u = usahaKini(), semua = u.komponen ?? [], k = semua.find((x) => x.id === id);
    const ketOrang = 'Kosongkan kalau hanya untuk orang tertentu. Nilai per orang diisi di data karyawan.';
    dialog({
        judul: k ? k.nama : 'Tambah tunjangan atau potongan',
        isi: html`${isian('nama', 'Nama', { nilai: k?.nama, atribut: 'required maxlength="40" placeholder="Misalnya Uang transport"', ket: 'Muncul di slip gaji' })}
            <div class="berdampingan">${pilihan('jenis', 'Jenis', [['pendapatan', 'Tunjangan, menambah gaji'], ['potongan', 'Potongan, mengurangi gaji']], k?.jenis)}
            ${pilihan('cara', 'Dihitung', [['bulan', 'Tetap per bulan'], ['hadir', 'Per hari masuk'], ['persen', 'Persen dari gaji pokok']], k?.cara)}</div>
            <div data-kalau="cara=bulan|hadir">${isianRp('jumlah', 'Jumlah untuk semua karyawan', k?.cara !== 'persen' && k?.jumlah, ketOrang)}</div>
            <div data-kalau="cara=persen">${isian('persen', 'Persen untuk semua karyawan', { jenis: 'number', nilai: k?.cara === 'persen' ? k.jumlah : '', atribut: 'min="0" max="100" step="0.01" placeholder="0"', ket: ketOrang })}</div>${k && tombolHapus('Hapus')}`,
        pasang: (d) => {
            bersyarat(d);
            saatHapus(d, () => simpanUsaha(u, { komponen: semua.filter((x) => x !== k) }, `${k.nama} dihapus. Slip yang sudah selesai tidak berubah.`));
        },
        simpan: async (f) => {
            const punyaSendiri = k && f.cara !== k.cara && await hr.pemilikKomponen(id);
            if (punyaSendiri) throw new Error(`Cara hitungnya tidak bisa diganti karena ${punyaSendiri} punya nilai sendiri. Tambahkan yang baru saja.`);
            const baru = { id: k?.id ?? idPendek(), nama: f.nama.trim(), jenis: f.jenis, cara: f.cara, jumlah: f.cara === 'persen' ? Number(f.persen) : angka(f.jumlah) };
            await simpanUsaha(u, { komponen: k ? semua.map((x) => (x === k ? baru : x)) : [...semua, baru] }, `${baru.nama} disimpan`);
        },
    });
};

// ---------- Hari libur ----------
const aturLibur = (tanggal) => {
    const u = usahaKini(), semua = u.libur ?? [], l = semua.find((x) => x.tanggal === tanggal), lain = hr.usaha.filter((x) => !x.tutup && !diGrup(x) && x !== u);
    dialog({
        judul: l ? l.nama : 'Tambah hari libur',
        isi: html`${isian('nama', 'Nama', { nilai: l?.nama, atribut: 'required maxlength="60" placeholder="Misalnya Idulfitri"' })}
            <div class="berdampingan">${isian('mulai', l ? 'Tanggal' : 'Mulai', { jenis: 'date', nilai: l?.tanggal ?? hariIni(), atribut: 'required' })}${!l && isian('selesai', 'Sampai', { jenis: 'date', nilai: hariIni(), atribut: 'required' })}</div>
            ${!l && lain.length > 0 && html`<label class="centang"><input type="checkbox" name="semuaUsaha">Berlaku juga untuk ${lain.map((x) => x.nama).join(', ')}</label>`}${l && tombolHapus('Hapus hari libur')}`,
        pasang: (d) => {
            const mulai = $('[name=mulai]', d), selesai = $('[name=selesai]', d);
            if (selesai) mulai.addEventListener('change', () => { if (selesai.value < mulai.value) selesai.value = mulai.value; });
            saatHapus(d, () => simpanUsaha(u, { libur: semua.filter((x) => x !== l) }, 'Hari libur dihapus'));
        },
        simpan: async (f) => {
            const nama = f.nama.trim(), hari = daftarTanggal(f.mulai, f.selesai ?? f.mulai);
            if (!hari.length) throw new Error('Tanggal "Sampai" lebih awal dari "Mulai".');
            if (hari.length > 31) throw new Error('Hari libur paling lama 31 hari.');
            const gabung = (x) => urutTanggal([...(x.libur ?? []).filter((y) => y !== l && !hari.includes(y.tanggal)), ...hari.map((t) => ({ tanggal: t, nama }))]);
            await simpan(...[u, ...(f.semuaUsaha ? lain : [])].map((x) => ['perusahaan', x.id, { libur: gabung(x) }, 'bidang']));
            toast(`${nama} disimpan, mulai ${tglHari(f.mulai)}`);
            await hr.segarkan();
        },
    });
};

export const aksiPengaturan = { 'bagian-atur': gantiBagian, 'tambah-usaha': tambahUsaha, 'atur-usaha': aturUsaha, lokasi: aturLokasi, shift: aturShift, 'atur-gaji': aturGaji, 'atur-potongan': aturPotongan, komponen: aturKomponen, libur: aturLibur };
