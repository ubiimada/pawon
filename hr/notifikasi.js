// Isi lonceng di beranda. Dirangkai dari data yang sudah ada, jadi tidak ada koleksi notifikasi tersendiri.
// Yang sudah dibaca dicatat di HP masing-masing.
import { cari } from './data.js?v=0e778b0a';
import { jamDari, tambahHari, tanggalDari, waktuDari } from './gaji.js?v=0e778b0a';
import { labelData } from './pengajuan.js?v=0e778b0a';
import { IKON_PENGAJUAN, JENIS_PENGAJUAN, geserBulan, html, ikon, kosong, kotak, ringkasPengajuan, tglHari, tglSedang } from './ui.js?v=0e778b0a';

const UMUR = 60, UMUR_ABSEN = 7; // hari
const PENGIRIM = { hr: 'HR', owner: 'Owner', manager: 'Manager' };

// Catatan dan SP tidak boleh menahan beranda: kalau gagal dimuat, absen tetap jalan
export const muatPemberitahuan = async (saya) => {
    const bulan = tanggalDari(Date.now()).slice(0, 7);
    const aman = (janji) => janji.catch((error) => { console.warn('Notifikasi belum bisa dimuat', error); return []; });
    const [sp, ...catatan] = await Promise.all([
        saya.sp === undefined ? [] : aman(cari('sp', ['karyawanId', '==', saya.id])),
        ...[bulan, geserBulan(bulan, -1)].flatMap((b) => [
            aman(cari('catatan', ['karyawanId', '==', saya.id], ['bulan', '==', b])),
            aman(cari('catatan', ['perusahaanId', '==', saya.perusahaanId], ['karyawanId', '==', ''], ['bulan', '==', b])),
        ]),
    ]);
    return { sp, catatan: catatan.flat() };
};

const JAWABAN = { disetujui: ['hijau', 'disetujui'], ditolak: ['merah', 'ditolak'] };
export const susunNotifikasi = ({ sp, catatan, absensi, pengajuan, perubahan }, sekarang) => {
    const sejak = (hari) => waktuDari(tambahHari(tanggalDari(sekarang), -hari), '00:00');
    const absen = absensi.flatMap((a) => [
        { waktu: a.masuk, gambar: ['sign-in', 'hijau'], judul: 'Absen masuk berhasil' },
        a.pulang && { waktu: a.pulang, gambar: ['sign-out', 'biru'], judul: 'Absen pulang berhasil' },
    ]).filter((n) => n && n.waktu >= sejak(UMUR_ABSEN));
    const lain = [
        ...pengajuan.filter((p) => JAWABAN[p.status]).map((p) => ({
            waktu: p.dijawab ?? p.dibuat, gambar: [IKON_PENGAJUAN[p.jenis][0], JAWABAN[p.status][0]], judul: `${JENIS_PENGAJUAN[p.jenis]} ${JAWABAN[p.status][1]}`,
            isi: ringkasPengajuan(p), tambahan: p.balasan && `Alasan: ${p.balasan}`,
        })),
        ...(JAWABAN[perubahan?.status] ? [{ waktu: perubahan.dijawab, gambar: ['identification-card', JAWABAN[perubahan.status][0]], judul: `Perubahan data ${JAWABAN[perubahan.status][1]}`, isi: labelData(perubahan.kolom ?? []), tambahan: perubahan.balasan && `Alasan: ${perubahan.balasan}` }] : []),
        ...catatan.map((c) => ({ waktu: c.dibuat, gambar: ['note', 'emas'], judul: `Catatan dari ${PENGIRIM[c.peran]}${c.nama ? `, ${c.nama}` : ''}`, isi: c.isi })),
        ...sp.flatMap((s) => [
            { waktu: s.dibuat, gambar: ['warning', 'merah'], judul: `Kamu mendapat SP ${s.tingkat}`, isi: s.alasan, tambahan: `Berlaku sampai ${tglSedang(s.sampai)}` },
            s.dicabut && { waktu: s.dicabut, gambar: ['check-circle', 'hijau'], judul: `SP ${s.tingkat} dicabut`, isi: 'SP ini tidak berlaku lagi.' },
        ]),
    ].filter((n) => n && n.waktu >= sejak(UMUR));
    return [...absen, ...lain].sort((a, b) => b.waktu - a.waktu);
};

const kunci = (id) => `murni-hr-notif-${id}`;
// HP yang baru dipakai menganggap semua yang lebih dari sehari sudah dibaca
const dibaca = (id) => Number(localStorage.getItem(kunci(id))) || Date.now() - 864e5;
export const jumlahBaru = (id, daftar) => { const batas = dibaca(id); return daftar.filter((n) => n.waktu > batas).length; };
// Memakai waktu notifikasinya, bukan jam HP yang bisa meleset
export const tandaiDibaca = (id, daftar) => { if (daftar.length) localStorage.setItem(kunci(id), String(Math.max(dibaca(id), daftar[0].waktu))); };

export const isiNotifikasi = (id, daftar) => {
    const batas = dibaca(id);
    return html`<div class="kepala-kembali"><button type="button" class="tombol-ikon" data-tab-isi="absen" aria-label="Kembali ke beranda">${ikon('arrow-left')}</button><h1>Notifikasi</h1></div>${daftar.length ? html`<ul class="daftar">${daftar.map((n) => html`<li class="baris notif ${n.waktu > batas && 'baru'}">${kotak(...n.gambar)}<div><strong>${n.judul}${n.waktu > batas && html`<span class="sembunyi">, baru</span>`}</strong>${n.isi && html`<p class="isi-catatan">${n.isi}</p>`}${n.tambahan && html`<small>${n.tambahan}</small>`}<small>${tglHari(tanggalDari(n.waktu))}, ${jamDari(n.waktu)}</small></div></li>`)}</ul>`
        : kosong('Belum ada notifikasi', 'Kabar absen, jawaban pengajuan, dan catatan dari HR, manager, atau owner muncul di sini.')}`;
};
