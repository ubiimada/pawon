// Menjawab pengajuan. Dipakai HR di hr.js dan atasan di karyawan.js.
// Perbaikan absen, ganti shift, dan ganti profil langsung mengubah datanya dalam kiriman yang sama.
import { ambil, simpan, waktu, waktuServer } from './data.js?v=c0a7f268';
import { efekPengajuan } from './gaji.js?v=c0a7f268';
import { DATA_PRIBADI, html, isian, pilihan, tglSedang } from './ui.js?v=c0a7f268';

// p: pengajuan, k: data karyawan pemiliknya, oleh: uid yang menjawab
export const langkahJawab = (p, k, jawaban, balasan, oleh) => {
    const langkah = [['pengajuan', p.id, { status: jawaban, balasan, dijawabOleh: oleh, dijawab: waktuServer() }]];
    if (jawaban !== 'disetujui') return langkah;
    const efek = efekPengajuan(p, k);
    if (efek.karyawan) langkah.push(['karyawan', k.id, efek.karyawan, 'bidang']);
    if (efek.absen) {
        const { masuk, pulang, ...data } = efek.absen.data;
        langkah.push(['absensi', efek.absen.id, { ...data, masuk: waktu(masuk), ...(pulang && { pulang: waktu(pulang) }) }]);
    }
    return langkah;
};

// Dibaca ulang dulu: selagi daftarnya terbuka, pengajuannya bisa dibatalkan atau dijawab orang lain, dan jadwalnya bisa berubah
export const jawabPengajuan = async (p, jawaban, balasan, oleh) => {
    // Aturan database menolak atasan membaca dokumen yang sudah dihapus
    const kini = await ambil('pengajuan', p.id).catch((error) => { if (error.code === 'permission-denied') return null; throw error; });
    if (!kini) throw new Error('Pengajuan ini sudah dibatalkan.');
    if (kini.status !== p.status) throw new Error('Pengajuan ini sudah dijawab.');
    await simpan(...langkahJawab(kini, await ambil('karyawan', kini.karyawanId), jawaban, balasan, oleh));
};

// ---------- Data diri ----------
// Formnya dipakai HR (langsung tersimpan) dan karyawan (menunggu persetujuan HR di koleksi perubahan).
export const periksaHp = (teks) => {
    const hp = teks.replace(/[^\d+]/g, '');
    if (hp && !/^(\+?62|0)\d{8,13}$/.test(hp)) throw new Error('Nomor HP: tulis lengkap, misalnya 081234567890.');
    return hp;
};
export const isianPribadi = (p) => DATA_PRIBADI.map(([judul, daftar]) => html`<fieldset><legend>${judul}</legend><div class="berdampingan">${daftar.map(([n, label, o]) => (o.opsi
    ? pilihan(n, label, [['', 'Belum diisi'], ...o.opsi.map((x) => [x, x])], p?.[n] ?? '', o.ket)
    : o.panjang ? html`<div class="kolom lebar"><label for="f-${n}">${label}</label><textarea id="f-${n}" name="${n}" rows="2" maxlength="300">${p?.[n] ?? ''}</textarea></div>`
    : isian(n, label, { jenis: o.jenis, nilai: p?.[n] ?? '', atribut: `maxlength="100" ${o.atribut ?? ''}`, ket: o.ket })))}</div></fieldset>`);
const KOLOM_PRIBADI = DATA_PRIBADI.flatMap(([, d]) => d).map(([n]) => n);
export const bacaPribadi = (f) => {
    const data = Object.fromEntries(KOLOM_PRIBADI.map((n) => [n, (f[n] ?? '').trim()]));
    data.daruratHp = periksaHp(data.daruratHp);
    for (const n of ['rekening', 'bpjsKesehatan', 'bpjsTk', 'npwp']) data[n] = data[n].replace(/[\s.-]/g, '');
    if (data.rekening && !/^\d{6,20}$/.test(data.rekening)) throw new Error('Nomor rekening hanya berisi angka.');
    data.tanggungan = data.tanggungan === '' ? '' : Number(data.tanggungan);
    return data;
};

const KOLOM_PROFIL = ['nama', 'hp', 'foto'];
const LABEL = { foto: 'Foto profil', nama: 'Nama lengkap', hp: 'Nomor HP', ...Object.fromEntries(DATA_PRIBADI.flatMap(([judul, d]) => d.map(([n, label]) => [n, judul === 'Kontak darurat' ? `Kontak darurat: ${label.toLowerCase()}` : label]))) };
export const labelData = (kolom) => kolom.map((n) => LABEL[n]).filter(Boolean).join(', ');
export const isiData = (n, v) => (v === '' || v === undefined || v === null ? 'Kosong' : n === 'tanggalLahir' ? tglSedang(v) : `${v}`);
// Hanya yang berbeda dari data sekarang yang dikirim ke HR
export const bedaData = (baru, lama) => Object.fromEntries(Object.entries(baru).filter(([n, v]) => `${v}` !== `${lama[n] ?? ''}`));

// Nilainya dihapus dari kiriman setelah dijawab, supaya NIK dan rekening tidak tersimpan di dua tempat
export const langkahJawabData = (p, jawaban, balasan, oleh) => {
    const kolom = Object.keys(p.data).filter((n) => LABEL[n]);
    const ambil = (cocok) => Object.fromEntries(kolom.filter(cocok).map((n) => [n, p.data[n]]));
    const profil = ambil((n) => KOLOM_PROFIL.includes(n)), pribadi = ambil((n) => !KOLOM_PROFIL.includes(n));
    return [
        ['perubahan', p.id, { karyawanId: p.karyawanId, status: jawaban, balasan, kolom, dijawabOleh: oleh, dijawab: waktuServer() }, 'ganti'],
        ...(jawaban === 'disetujui' && Object.keys(profil).length ? [['karyawan', p.karyawanId, profil, 'bidang']] : []),
        ...(jawaban === 'disetujui' && Object.keys(pribadi).length ? [['pribadi', p.karyawanId, { ...pribadi, karyawanId: p.karyawanId }, 'bidang']] : []),
    ];
};
