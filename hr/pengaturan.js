// Layar Pengaturan HR: usaha, lokasi absen, shift, aturan gaji, tunjangan dan potongan tetap, hari libur.
import { cari, idBaru, rapikanEmail, simpan } from './data.js?v=fc5f7298';
import { bacaTitik, daftarTanggal, lokasiUsaha, tambahHari, tanggalDari, ubahJamShift } from './gaji.js?v=fc5f7298';
import { pasangPeta } from './peta.js?v=fc5f7298';
import { $, angka, bersyarat, dialog, gambar, html, ikon, isian, isianRp, kerjakan, kosong, kotak, pilihan, rp, tglHari, tglSedang, toast } from './ui.js?v=fc5f7298';

let hr; // data dan fungsi dari hr.js
let manager = []; // akun manager usaha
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
    `Gaji sehari: gaji pokok dibagi ${a.pembagi ? `${a.pembagi} hari` : 'jumlah hari kerja'}`,
    a.lemburPerJam ? `Lembur ${rp(a.lemburPerJam)} per jam` : 'Lembur tidak dibayar, kecuali diatur per orang',
    a.lemburLiburPerJam && `Lembur di hari libur ${rp(a.lemburLiburPerJam)} per jam`,
    a.lemburOtomatis ? `Lembur otomatis dari absen pulang; sisa ${a.lemburBatasMenit ?? 30} menit ke atas dihitung 1 jam` : 'Lembur hanya dari pengajuan',
    a.pembulatan && `Gaji diterima dibulatkan ke atas, kelipatan ${rp(a.pembulatan)}`,
];
const ringkasPotongan = (a) => {
    const telat = a.telatCara === 'tingkat'
        ? (a.telatTingkat ?? []).map((t) => `mulai ${t.menit} menit ${rp(t.jumlah)}`).join(', ')
        : a.telatNominal && `${rp(a.telatNominal)} ${{ menit: 'per menit', jam: `per jam; sisa ${a.telatBatasMenit ?? 30} menit ke atas dihitung 1 jam` }[a.telatCara] ?? 'setiap kali'}`;
    return [
        `Telat lebih dari ${a.toleransiMenit ?? 0} menit: ${telat || 'tidak dipotong'}`,
        a.makanHangusMenit && `Uang makan hangus kalau telat ${a.makanHangusMenit} menit atau lebih`,
        `Tidak masuk tanpa izin: ${a.alpaCara === 'nominal' ? `${rp(a.alpaNominal ?? 0)} per hari` : 'potong gaji sehari'}`,
        `Izin keperluan pribadi: ${a.izinDipotong ? 'potong gaji sehari' : 'tidak dipotong'}`,
        `Pulang lebih awal: ${a.pulangCepatCara ? `${rp(a.pulangCepatNominal ?? 0)} ${a.pulangCepatCara === 'menit' ? 'per menit' : 'setiap kali'}` : 'tidak dipotong'}`,
        `Lupa absen pulang: ${a.lupaPulangNominal ? `${rp(a.lupaPulangNominal)} setiap kali` : 'tidak dipotong'}`,
    ];
};

// ---------- Layar ----------
const IKON_ATUR = {
    'pilih-usaha': ['storefront'], 'atur-usaha': ['storefront'], lokasi: ['map-pin', 'merah'], shift: ['clock', 'biru'],
    'atur-gaji': ['calculator', 'hijau'], 'atur-potongan': ['scissors', 'jingga'], komponen: ['coins', 'hijau'], libur: ['calendar-x', 'merah'], manager: ['user-gear', 'emas'],
};
const barisAtur = (aksi, id, judul, ket) => html`<li><button class="baris" data-aksi="${aksi}" data-id="${id}">${kotak(...IKON_ATUR[aksi])}<span><strong>${judul}</strong>${[ket].flat().map((k) => k && html`<small>${k}</small>`)}</span>${ikon('caret-right')}</button></li>`;
const bagian = (judul, isi, { tambah, aksi, ket } = {}) => html`<section class="bagian"><div class="kepala"><h2>${judul}</h2>${tambah && html`<button class="tombol" data-aksi="${aksi}" data-id="">${ikon('plus')}${tambah}</button>`}</div>${ket && html`<p class="ket ringkas">${ket}</p>`}${isi}</section>`;

const layarDaftar = async () => {
    const baris = (u) => barisAtur('pilih-usaha', u.id, u.nama, `${pekerja(u).length} karyawan, ${lokasiUsaha(u).length} lokasi absen, ${(u.shift ?? []).length} shift`);
    const buka = hr.usaha.filter((u) => !u.tutup), tutup = hr.usaha.filter((u) => u.tutup);
    manager = (await cari('akun', ['peran', '==', 'manager'])).sort((x, y) => (x.nama ?? '').localeCompare(y.nama ?? '', 'id'));
    const atasan = [...new Set(hr.karyawan.filter((k) => k.atasanId && (!k.berhenti || k.berhenti >= hariIni())).map((k) => k.atasanId))].map((id) => hr.karyawan.find((k) => k.id === id)).filter(Boolean);
    const namaUsaha = (m) => (m.usaha ?? []).map((id) => hr.usaha.find((u) => u.id === id)?.nama).filter(Boolean).join(', ') || 'Belum ada usaha';
    const akses = html`${bagian('Manager usaha', manager.length ? html`<ul class="daftar">${manager.map((m) => barisAtur('manager', m.id, m.nama ?? m.email, [m.email, m.aktif ? namaUsaha(m) : 'Tidak aktif']))}</ul>` : kosong('Belum ada manager', 'Manager bisa melihat karyawan, absen, pengajuan, dan gaji usaha yang dipegangnya, tanpa bisa mengubah apa pun.'), { tambah: 'Tambah manager', aksi: 'manager' })}
        ${bagian('Approval line', atasan.length ? html`<ul class="daftar">${atasan.map((a) => {
            const tim = hr.karyawan.filter((k) => k.atasanId === a.id && (!k.berhenti || k.berhenti >= hariIni()));
            return html`<li><button class="baris" data-aksi="ubah-karyawan" data-id="${a.id}">${kotak('users-three', 'emas')}<span><strong>${a.nama}</strong><small>Menjawab pengajuan ${tim.map((k) => k.nama).join(', ')}</small></span>${ikon('caret-right')}</button></li>`;
        })}</ul>` : kosong('Semua pengajuan dijawab HR', 'Pilih atasan di data karyawan bawahannya. Atasan menyetujui pengajuan dari HP-nya.'), { ket: atasan.length > 0 && 'Atasan diatur di data karyawan bawahannya, lewat menu Karyawan.' })}`;
    return html`<div class="alat"><p>Pilih usaha untuk mengatur lokasi, shift, dan aturan gajinya.</p><button class="tombol utama ujung" data-aksi="tambah-usaha">${ikon('plus')}Tambah usaha</button></div>
        ${buka.length ? html`<ul class="daftar">${buka.map(baris)}</ul>` : kosong('Belum ada usaha', 'Mulai dari sini. Setiap karyawan terdaftar di salah satu usaha.')}
        ${tutup.length > 0 && html`<section class="bagian"><h2>Sudah tutup</h2><ul class="daftar">${tutup.map(baris)}</ul></section>`}
        ${akses}`;
};

export const layarPengaturan = async (ktx) => {
    hr = ktx;
    const u = hr.usaha.find((x) => x.id === hr.usahaDipilih);
    if (!u) return layarDaftar();
    const a = u.aturan ?? {}, orang = pekerja(u), lokasi = lokasiUsaha(u), komponen = u.komponen ?? [];
    const jadwalKini = (k) => urutTanggal((k.jadwal ?? []).map((j) => ({ ...j, tanggal: j.mulai }))).filter((j, i) => !i || j.mulai <= hariIni()).at(-1);
    const dipakai = (s) => orang.filter((k) => jadwalKini(k)?.hari.includes(s.id)).length;
    const ketShift = (s) => {
        const ganti = (s.dulu ?? []).find((d) => d.sebelum > hariIni());
        return [`${s.masuk} – ${s.pulang}${s.pulang <= s.masuk ? ' besoknya' : ''}, dipakai ${dipakai(s)} karyawan`, ganti && `Sampai ${tglSedang(tambahHari(ganti.sebelum, -1))} masih ${ganti.masuk} – ${ganti.pulang}`];
    };
    const libur = urutTanggal(u.libur ?? []), nanti = libur.filter((l) => l.tanggal >= hariIni()), lewat = libur.filter((l) => l.tanggal < hariIni()).reverse();
    const barisLibur = (l) => barisAtur('libur', l.tanggal, l.nama, tglSedang(l.tanggal));
    return html`<div class="alat"><button class="tombol" data-aksi="pilih-usaha" data-id="">${ikon('arrow-left')}Semua usaha</button></div>
        ${u.tutup && html`<p class="info awas">Usaha ini sudah ditutup. Catatan absen dan gajinya tetap tersimpan.</p>`}
        <ul class="daftar">${barisAtur('atur-usaha', u.id, u.nama, `Absen dihitung mulai ${tglSedang(u.mulaiAbsen)}`)}</ul>
        ${bagian('Lokasi absen', html`<ul class="daftar">${lokasi.map((l) => barisAtur('lokasi', l.id, l.nama, `Absen dalam ${l.radius} meter`))}</ul>`,
            { tambah: 'Tambah lokasi', aksi: 'lokasi', ket: lokasi.length > 1 && 'Karyawan bisa absen di lokasi mana pun dari daftar ini.' })}
        ${bagian('Shift', u.shift?.length ? html`<ul class="daftar">${u.shift.map((s) => barisAtur('shift', s.id, s.nama, ketShift(s)))}</ul>` : kosong('Belum ada shift', 'Jadwal karyawan disusun dari shift.'), { tambah: 'Tambah shift', aksi: 'shift' })}
        ${bagian('Gaji', html`<ul class="daftar">${barisAtur('atur-gaji', '', 'Perhitungan gaji', ringkasGaji(a))}${barisAtur('atur-potongan', '', 'Potongan kehadiran', ringkasPotongan(a))}</ul>`,
            { ket: 'Perubahan berlaku untuk semua bulan yang gajinya belum diselesaikan.' })}
        ${bagian('Tunjangan dan potongan tetap', komponen.length
            ? html`<ul class="daftar">${komponen.map((k) => barisAtur('komponen', k.id, k.nama, `${k.jenis === 'potongan' ? 'Potongan' : 'Tunjangan'}, ${k.jumlah ? nilaiKomponen(k) : 'hanya untuk karyawan yang diisi sendiri'}`))}</ul>`
            : kosong('Belum ada', 'Misalnya uang transport, tunjangan jabatan, atau iuran. Dihitung otomatis setiap bulan.'), { tambah: 'Tambah', aksi: 'komponen' })}
        ${bagian('Hari libur usaha', html`${nanti.length ? html`<ul class="daftar">${nanti.map(barisLibur)}</ul>` : kosong('Belum ada hari libur berikutnya', 'Di hari libur, karyawan tidak dianggap bolos.')}
            ${lewat.length > 0 && html`<h3 style="margin:20px 0 8px">Sudah lewat</h3><ul class="daftar">${lewat.slice(0, 12).map(barisLibur)}</ul>`}`, { tambah: 'Tambah hari libur', aksi: 'libur' })}`;
};

// ---------- Bagian isian yang dipakai beberapa dialog ----------
const usahaKini = () => hr.usaha.find((x) => x.id === hr.usahaDipilih);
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
const ATURAN_AWAL = { tutupTanggal: 0, toleransiMenit: 10, telatCara: 'kejadian', telatNominal: 0, alpaCara: 'sehari', alpaNominal: 0, lemburPerJam: 0, izinDipotong: false };

const tambahUsaha = () => {
    const sumber = hr.usaha;
    dialog({
        judul: 'Tambah usaha', tombol: 'Tambah usaha',
        isi: html`${isian('nama', 'Nama usaha', { atribut: 'required maxlength="80"' })}${isianTitik()}
            ${sumber.length > 0 && pilihan('salin', 'Shift, aturan gaji, dan hari libur', [...sumber.map((u) => [u.id, `Salin dari ${u.nama}`]), ['', 'Isi dari awal']], sumber[0].id, 'Bisa diubah lagi setelah ini')}
            <div data-kalau="salin=">${isianShift()}</div>`,
        pasang: (d) => { pasangTitik(d); bersyarat(d); },
        simpan: async (f) => {
            const contoh = sumber.find((u) => u.id === f.salin), id = idBaru('perusahaan');
            if (!contoh) periksaJam(f);
            await simpan(['perusahaan', id, {
                nama: f.nama.trim(), mulaiAbsen: hariIni(), ...bidangLokasi({ [idPendek()]: { nama: 'Lokasi utama', ...titikDari(f) } }),
                shift: contoh ? (contoh.shift ?? []).map(({ dulu, ...s }) => s) : [{ id: idPendek(), nama: f.shiftNama.trim(), masuk: f.masuk, pulang: f.pulang }],
                aturan: contoh?.aturan ?? ATURAN_AWAL, komponen: contoh?.komponen ?? [], libur: contoh?.libur ?? [],
            }]);
            toast('Usaha ditambahkan');
            hr.usahaDipilih = id;
            await hr.segarkan();
        },
    });
};

const aturUsaha = () => {
    const u = usahaKini(), aktif = pekerja(u), pernahDipakai = hr.karyawan.some((k) => k.perusahaanId === u.id);
    const konfirmasiHapus = () => dialog({
        judul: `Hapus ${u.nama}?`, tombol: 'Hapus usaha', bahaya: true,
        isi: html`<p>Lokasi, shift, dan aturannya ikut terhapus dan tidak bisa dikembalikan. Belum ada karyawan di usaha ini.</p>`,
        simpan: async () => { await simpan(['perusahaan', u.id, null]); hr.usahaDipilih = ''; toast('Usaha dihapus'); await hr.segarkan(); },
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
            const pemakai = hr.karyawan.find((k) => k.perusahaanId === u.id && ((k.jadwal ?? []).some((j) => j.hari.includes(id)) || Object.values(k.khusus ?? {}).includes(id)));
            if (pemakai) throw new Error(`Shift ini ada di jadwal ${pemakai.nama}, sekarang atau dulu, jadi tidak bisa dihapus.`);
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
            ${pilihan('pembagi', 'Gaji sehari', [[0, 'Gaji pokok dibagi jumlah hari kerja'], ...[25, 26, 30].map((n) => [n, `Gaji pokok dibagi ${n} hari`])], a.pembagi ?? 0, 'Dipakai untuk potongan tidak masuk')}
            <div class="berdampingan">${isianRp('lemburPerJam', 'Lembur per jam', a.lemburPerJam)}${isianRp('lemburLiburPerJam', 'Lembur per jam di hari libur', a.lemburLiburPerJam, 'Kosongkan kalau sama')}</div>
            <fieldset><legend>Lembur otomatis</legend><label class="centang"><input type="checkbox" name="lemburOtomatis" ${a.lemburOtomatis && 'checked'}>Hitung lembur dari absen pulang yang lewat jam pulang shift</label>
                ${isian('lemburBatasMenit', 'Dihitung 1 jam kalau lebihnya paling sedikit (menit)', { jenis: 'number', nilai: a.lemburBatasMenit ?? 30, atribut: 'min="1" max="59" required', ket: 'Dengan 30: pulang telat 29 menit tidak dihitung, 30 menit jadi 1 jam, 1 jam 30 menit jadi 2 jam' })}
                <p class="ket">Langsung masuk gaji. HR bisa mengubah jamnya per hari di menu Kehadiran. Pengajuan lembur yang disetujui menggantikan hitungan otomatis di tanggal itu.</p></fieldset>
            ${pilihan('pembulatan', 'Gaji yang diterima', [[0, 'Tidak dibulatkan'], ...[100, 500, 1000].map((n) => [n, `Dibulatkan ke atas, kelipatan ${rp(n)}`])], a.pembulatan ?? 0)}`,
        simpan: (f) => simpanUsaha(u, { aturan: { ...a, tutupTanggal: Number(f.tutupTanggal), pembagi: Number(f.pembagi), lemburPerJam: angka(f.lemburPerJam), lemburLiburPerJam: angka(f.lemburLiburPerJam), lemburOtomatis: f.lemburOtomatis === 'on', lemburBatasMenit: Number(f.lemburBatasMenit), pembulatan: Number(f.pembulatan) } }, 'Perhitungan gaji disimpan'),
    });
};

const barisTingkat = (t = {}) => html`<div class="baris-ubah" data-tingkat><input type="number" name="tingkatMenit" aria-label="Telat mulai, menit" min="1" max="600" value="${t.menit}" placeholder="Menit" required data-salah="isi mulai menit ke berapa.">
    <input name="tingkatJumlah" aria-label="Potongan" data-rupiah inputmode="numeric" value="${t.jumlah && t.jumlah.toLocaleString('id-ID')}" placeholder="Potongan (Rp)" required data-salah="isi potongannya.">
    <button type="button" class="tombol-ikon" data-buang aria-label="Hapus tingkat">${ikon('trash')}</button></div>`;
const aturPotongan = () => {
    const u = usahaKini(), a = u.aturan ?? {};
    dialog({
        judul: 'Potongan kehadiran', lebar: true,
        isi: html`<h3 style="margin-bottom:12px">Telat</h3><div class="berdampingan">
                ${isian('toleransiMenit', 'Toleransi (menit)', { jenis: 'number', nilai: a.toleransiMenit ?? 10, atribut: 'min="0" max="120" required', ket: 'Berlaku juga untuk pulang lebih awal' })}
                ${pilihan('telatCara', 'Cara memotong', [['kejadian', 'Sama setiap kali telat'], ['menit', 'Per menit telat'], ['jam', 'Per jam telat'], ['tingkat', 'Bertingkat menurut lamanya']], a.telatCara)}
                <div data-kalau="telatCara=kejadian|menit|jam">${isianRp('telatNominal', 'Potongan telat', a.telatNominal, 'Per kali, per menit, atau per jam sesuai pilihan. Kosongkan kalau tidak dipotong.')}</div>
                <div data-kalau="telatCara=jam">${isian('telatBatasMenit', 'Jam berikutnya dihitung kalau lebihnya paling sedikit (menit)', { jenis: 'number', nilai: a.telatBatasMenit ?? 30, atribut: 'min="1" max="59" required' })}</div></div>
            <p class="ket" data-kalau="telatCara=jam" style="margin-bottom:16px">Telat yang lewat toleransi paling sedikit dihitung 1 jam. Contoh toleransi 29 dan batas 30: telat 20 menit tidak dipotong, 30 menit 1 jam, 1 jam 29 menit 1 jam, 1 jam 30 menit 2 jam.</p>
            <div data-kalau="telatCara=tingkat" style="margin-bottom:16px"><p class="ket" style="margin-bottom:8px">Tulis mulai menit ke berapa dan potongannya. Setiap kali telat, yang dipakai hanya tingkat tertinggi yang tercapai.</p>
                <div id="tingkat">${(a.telatTingkat?.length ? a.telatTingkat : [{}]).map(barisTingkat)}</div><button type="button" class="tombol" id="tambah-tingkat">${ikon('plus')}Tambah tingkat</button></div>
            ${isian('makanHangusMenit', 'Uang makan hangus kalau telat (menit)', { jenis: 'number', nilai: a.makanHangusMenit || '', atribut: 'min="1" max="600" placeholder="Tidak hangus"' })}
            <fieldset><legend>Tidak masuk</legend><div class="berdampingan">
                ${pilihan('alpaCara', 'Tidak masuk tanpa izin', [['sehari', 'Potong gaji sehari'], ['nominal', 'Potong nominal tetap']], a.alpaCara)}
                <div data-kalau="alpaCara=nominal">${isianRp('alpaNominal', 'Potongan per hari', a.alpaNominal)}</div></div>
                <label class="centang"><input type="checkbox" name="izinDipotong" ${a.izinDipotong && 'checked'}>Izin keperluan pribadi dipotong gaji sehari</label></fieldset>
            <fieldset style="margin-top:8px"><legend>Absen pulang</legend><div class="berdampingan">
                ${pilihan('pulangCepatCara', 'Pulang lebih awal', [['', 'Tidak dipotong'], ['kejadian', 'Potong setiap kali'], ['menit', 'Potong per menit']], a.pulangCepatCara)}
                <div data-kalau="pulangCepatCara=kejadian|menit">${isianRp('pulangCepatNominal', 'Potongan pulang awal', a.pulangCepatNominal)}</div>
                ${isianRp('lupaPulangNominal', 'Lupa absen pulang, setiap kali', a.lupaPulangNominal, 'Kosongkan kalau tidak dipotong')}</div></fieldset>`,
        pasang: (d) => {
            bersyarat(d);
            $('#tambah-tingkat', d).addEventListener('click', () => { const el = document.createElement('div'); gambar(el, barisTingkat()); $('#tingkat', d).append(el.firstChild); });
            d.addEventListener('click', (e) => e.target.closest('[data-buang]')?.parentElement.remove());
        },
        simpan: (f, form) => {
            const tingkat = f.telatCara !== 'tingkat' ? [] : [...form.querySelectorAll('[data-tingkat]')]
                .map((el) => ({ menit: Number($('[name=tingkatMenit]', el).value), jumlah: angka($('[name=tingkatJumlah]', el).value) })).sort((x, y) => x.menit - y.menit);
            if (f.telatCara === 'tingkat' && !tingkat.length) throw new Error('Tambahkan paling tidak satu tingkat potongan telat.');
            if (new Set(tingkat.map((t) => t.menit)).size < tingkat.length) throw new Error('Ada dua tingkat dengan menit yang sama.');
            return simpanUsaha(u, { aturan: {
                ...a, toleransiMenit: Number(f.toleransiMenit), telatCara: f.telatCara, telatNominal: angka(f.telatNominal), telatTingkat: tingkat, makanHangusMenit: Number(f.makanHangusMenit),
                ...(f.telatCara === 'jam' && { telatBatasMenit: Number(f.telatBatasMenit) }),
                alpaCara: f.alpaCara, alpaNominal: angka(f.alpaNominal), izinDipotong: f.izinDipotong === 'on',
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
    const u = usahaKini(), semua = u.libur ?? [], l = semua.find((x) => x.tanggal === tanggal), lain = hr.usaha.filter((x) => !x.tutup && x !== u);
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

// ---------- Manager usaha ----------
const aturManager = (id) => {
    const m = manager.find((x) => x.id === id);
    const pilihUsaha = hr.usaha.filter((u) => !u.tutup || m?.usaha?.includes(u.id));
    dialog({
        judul: m ? (m.nama ?? m.email) : 'Tambah manager usaha', tombol: m ? 'Simpan' : 'Tambah dan kirim email',
        isi: html`${isian('nama', 'Nama', { nilai: m?.nama, atribut: 'required maxlength="80"' })}
            ${m ? html`<p class="ringkas">Masuk dengan <strong>${m.email}</strong></p>` : isian('email', 'Email', { jenis: 'email', atribut: 'required autocomplete="off"', ket: 'Email buat password dikirim ke sini' })}
            <fieldset><legend>Usaha yang dipegang</legend><div class="pilih-orang">${pilihUsaha.map((u) => html`<label class="centang"><input type="checkbox" name="usaha" value="${u.id}" ${m?.usaha?.includes(u.id) && 'checked'}><span>${u.nama}</span></label>`)}</div></fieldset>
            <p class="ket">Manager bisa melihat karyawan, jadwal, absen, pengajuan, gaji, dan hutang usaha ini, tanpa bisa mengubah apa pun.</p>
            ${pilihan('karyawanId', 'Data karyawannya', [['', 'Tidak absen di aplikasi'], ...hr.karyawan.filter((k) => !k.berhenti || k.id === m?.karyawanId).map((k) => [k.id, `${k.nama}, ${k.jabatan}`])], m?.karyawanId ?? '', 'Pilih kalau manager ini juga absen dan menerima slip gaji. Tambahkan dulu datanya di menu Karyawan; emailnya boleh dikosongkan.')}
            ${m && html`<div class="aksi-dialog">${m.aktif && html`<button type="button" class="tombol" id="kirim-ulang">${ikon('envelope-simple')}Kirim ulang email buat password</button>`}<button type="button" class="tombol" id="ubah-aktif">${m.aktif ? 'Tutup akses' : 'Buka lagi aksesnya'}</button></div>`}`,
        pasang: (d) => {
            $('#kirim-ulang', d)?.addEventListener('click', (e) => kerjakan(e.currentTarget, async () => { await hr.kirimLinkSandi(m.email); toast(`Email dikirim ke ${m.email}`); }));
            $('#ubah-aktif', d)?.addEventListener('click', (e) => kerjakan(e.currentTarget, async () => {
                await simpan(['akun', m.id, { aktif: !m.aktif }]);
                d.close();
                toast(m.aktif ? 'Akses manager ditutup' : 'Akses manager dibuka lagi');
                await hr.tampil(true);
            }));
        },
        simpan: async (f, form) => {
            const dipilih = [...form.querySelectorAll('[name=usaha]:checked')].map((i) => i.value);
            if (!dipilih.length) throw new Error('Pilih paling tidak satu usaha.');
            const data = { peran: 'manager', nama: f.nama.trim(), usaha: dipilih, karyawanId: f.karyawanId };
            if (m) {
                await simpan(['akun', m.id, data, 'bidang']);
                toast('Manager disimpan');
            } else {
                const email = rapikanEmail(f.email);
                if (manager.some((x) => x.email === email) || hr.karyawan.some((k) => k.email === email)) throw new Error('Email ini sudah dipakai akun lain di Murni HR.');
                const uid = await hr.buatLogin(email).catch((error) => { throw error.code === 'auth/email-already-in-use' ? new Error('Email ini sudah terdaftar. Pakai email lain.') : error; });
                await simpan(['akun', uid, { ...data, email, aktif: true }]);
                toast(`Manager ditambahkan. Email buat password dikirim ke ${email}`);
            }
            await hr.tampil(true);
        },
    });
};

export const aksiPengaturan = { manager: aturManager, 'tambah-usaha': tambahUsaha, 'atur-usaha': aturUsaha, lokasi: aturLokasi, shift: aturShift, 'atur-gaji': aturGaji, 'atur-potongan': aturPotongan, komponen: aturKomponen, libur: aturLibur };
