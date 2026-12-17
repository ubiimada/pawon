// Menjawab pengajuan. Dipakai HR di hr.js dan atasan di karyawan.js.
// Perbaikan absen, ganti shift, dan ganti profil langsung mengubah datanya dalam kiriman yang sama.
import { simpan, waktu, waktuServer } from './data.js?v=751fad5d';
import { efekPengajuan } from './gaji.js?v=751fad5d';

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

export const jawabPengajuan = (...a) => simpan(...langkahJawab(...a));
