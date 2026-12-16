// Aturan kehadiran dan hitungan gaji. Tidak menyentuh layar atau database, jadi bisa diuji dengan Node.
// Tanggal ditulis "YYYY-MM-DD", bulan "YYYY-MM", jam "HH:MM", dan waktu berupa milidetik.

// Semua usaha dianggap di WITA. firestore.rules memakai selisih yang sama.
const ZONA_JAM = 8;

const iso = (ms) => new Date(ms + ZONA_JAM * 36e5).toISOString();
export const tanggalDari = (ms) => iso(ms).slice(0, 10);
export const jamDari = (ms) => iso(ms).slice(11, 16);
export const waktuDari = (tanggal, jam) => Date.parse(`${tanggal}T${jam}:00Z`) - ZONA_JAM * 36e5;
export const tambahHari = (tanggal, n) => new Date(Date.parse(`${tanggal}T00:00Z`) + n * 864e5).toISOString().slice(0, 10);
export const hariKe = (tanggal) => new Date(`${tanggal}T00:00Z`).getUTCDay();

export const daftarTanggal = (awal, akhir) => {
    const hasil = [];
    for (let t = awal; t <= akhir; t = tambahHari(t, 1)) hasil.push(t);
    return hasil;
};

const akhirBulan = (bulan) => {
    const [tahun, b] = bulan.split('-').map(Number);
    return new Date(Date.UTC(tahun, b, 0)).toISOString().slice(0, 10);
};

// tutupTanggal 0 berarti akhir bulan. Tutup tanggal 25 berarti 26 bulan lalu sampai 25 bulan ini.
export const periodeGaji = (bulan, tutupTanggal = 0) => {
    if (!tutupTanggal) return { awal: `${bulan}-01`, akhir: akhirBulan(bulan) };
    const bulanLalu = tambahHari(`${bulan}-01`, -1).slice(0, 7);
    const dua = String(tutupTanggal).padStart(2, '0');
    return { awal: tambahHari(`${bulanLalu}-${dua}`, 1), akhir: `${bulan}-${dua}` };
};

// Jadwal disimpan per tanggal berlaku, supaya mengganti jadwal tidak mengubah hari yang sudah lewat.
export const shiftPada = (karyawan, perusahaan, tanggal) => {
    const urut = [...(karyawan.jadwal ?? [])].sort((a, b) => (a.mulai < b.mulai ? -1 : 1));
    const berlaku = urut.filter((j) => j.mulai <= tanggal).at(-1) ?? urut[0];
    const id = berlaku?.hari[hariKe(tanggal)];
    return (perusahaan.shift ?? []).find((s) => s.id === id) ?? null;
};

export const rentangShift = (tanggal, shift) => ({
    masuk: waktuDari(tanggal, shift.masuk),
    pulang: waktuDari(shift.pulang <= shift.masuk ? tambahHari(tanggal, 1) : tanggal, shift.pulang),
});

const bekerjaPada = (karyawan, tanggal) =>
    (!karyawan.mulaiKerja || tanggal >= karyawan.mulaiKerja) && (!karyawan.berhenti || tanggal <= karyawan.berhenti);

// kode: luar, libur, hadir, sakit, izin, cuti, alpa, belum (hari ini atau nanti), lewati (sebelum absen dipakai)
export const statusHari = ({ karyawan, perusahaan, tanggal, absen, pengajuan = [], sekarang }) => {
    const shift = shiftPada(karyawan, perusahaan, tanggal);
    if (absen) {
        const jadwal = shift && rentangShift(tanggal, shift);
        const menit = (ms) => Math.max(0, Math.floor(ms / 60000));
        const menitTelat = jadwal ? menit(absen.masuk - jadwal.masuk) : 0;
        return {
            kode: 'hadir',
            shift,
            menitTelat: menitTelat > (perusahaan.aturan?.toleransiMenit ?? 0) ? menitTelat : 0,
            menitPulangCepat: jadwal && absen.pulang ? menit(jadwal.pulang - absen.pulang) : 0,
            lupaPulang: !absen.pulang && tanggal < tanggalDari(sekarang) && sekarang > (jadwal?.pulang ?? 0) + 5 * 36e5,
        };
    }
    if (!bekerjaPada(karyawan, tanggal)) return { kode: 'luar', shift };
    if (!shift) return { kode: 'libur', shift };
    const libur = (perusahaan.libur ?? []).find((l) => l.tanggal === tanggal);
    if (libur) return { kode: 'libur', shift, keterangan: libur.nama };
    const izin = pengajuan.find((p) => p.status === 'disetujui' && p.jenis !== 'lembur' && p.mulai <= tanggal && p.selesai >= tanggal);
    if (izin) return { kode: izin.jenis, shift };
    if (tanggal >= tanggalDari(sekarang)) return { kode: 'belum', shift };
    if (perusahaan.mulaiAbsen && tanggal < perusahaan.mulaiAbsen) return { kode: 'lewati', shift };
    return { kode: 'alpa', shift };
};

export const rekapKehadiran = ({ karyawan, perusahaan, absensi, pengajuan, awal, akhir, sekarang }) => {
    const rekap = { hadir: 0, telat: 0, menitTelat: 0, sakit: 0, izin: 0, cuti: 0, alpa: 0, lupaPulang: 0 };
    const hari = daftarTanggal(awal, akhir).map((tanggal) => {
        const absen = absensi.find((a) => a.tanggal === tanggal);
        const s = statusHari({ karyawan, perusahaan, tanggal, absen, pengajuan, sekarang });
        if (s.kode in rekap) rekap[s.kode]++;
        if (s.menitTelat) { rekap.telat++; rekap.menitTelat += s.menitTelat; }
        if (s.lupaPulang) rekap.lupaPulang++;
        return { tanggal, absen, ...s };
    });
    return { rekap, hari };
};

export const sisaHutang = (hutang, kecualiPeriode) =>
    hutang.jumlah - Object.entries(hutang.bayar ?? {}).reduce((t, [kunci, n]) => t + (kunci === kecualiPeriode ? 0 : n), 0);

// absensi, pengajuan, dan hutang harus sudah disaring untuk karyawan ini.
export const hitungGaji = ({ karyawan, upah, perusahaan, bulan, absensi, pengajuan, hutang = [], tambahan = [], sekarang }) => {
    const aturan = perusahaan.aturan ?? {};
    const { awal, akhir } = periodeGaji(bulan, aturan.tutupTanggal);
    const { rekap } = rekapKehadiran({ karyawan, perusahaan, absensi, pengajuan, awal, akhir, sekarang });

    const terjadwal = daftarTanggal(awal, akhir).filter((t) => shiftPada(karyawan, perusahaan, t));
    const dijalani = terjadwal.filter((t) => bekerjaPada(karyawan, t)).length;
    const bagian = terjadwal.length ? dijalani / terjadwal.length : 0;
    const ketBagian = bagian < 1 ? `${dijalani} dari ${terjadwal.length} hari kerja` : '';
    const sehari = terjadwal.length ? (upah.pokok ?? 0) / terjadwal.length : 0;
    const jamLembur = pengajuan
        .filter((p) => p.jenis === 'lembur' && p.status === 'disetujui' && p.mulai >= awal && p.mulai <= akhir)
        .reduce((t, p) => t + p.jam, 0);

    const baris = (kunci, nama, jumlah, ket = '') => ({ kunci, nama, jumlah: Math.round(jumlah), ket });
    const berisi = (b) => b.jumlah > 0;
    const pendapatan = [
        baris('pokok', 'Gaji pokok', (upah.pokok ?? 0) * bagian, ketBagian),
        baris('tunjangan', 'Tunjangan', (upah.tunjangan ?? 0) * bagian, ketBagian),
        baris('makan', 'Uang makan', (upah.makan ?? 0) * rekap.hadir, `${rekap.hadir} hari masuk`),
        baris('lembur', 'Lembur', (aturan.lemburPerJam ?? 0) * jamLembur, `${String(jamLembur).replace('.', ',')} jam`),
        ...tambahan.filter((t) => t.jenis === 'bonus').map((t) => baris('bonus', t.nama, t.jumlah)),
    ].filter(berisi);

    const perAlpa = aturan.alpaCara === 'nominal' ? aturan.alpaNominal ?? 0 : sehari;
    const telat = aturan.telatCara === 'menit'
        ? baris('telat', 'Terlambat', rekap.menitTelat * (aturan.telatNominal ?? 0), `${rekap.menitTelat} menit`)
        : baris('telat', 'Terlambat', rekap.telat * (aturan.telatNominal ?? 0), `${rekap.telat} kali`);
    const potongan = [
        telat,
        baris('alpa', 'Tidak masuk tanpa izin', rekap.alpa * perAlpa, `${rekap.alpa} hari`),
        baris('izin', 'Izin', aturan.izinDipotong ? rekap.izin * sehari : 0, `${rekap.izin} hari`),
        baris('bpjs', 'BPJS', upah.bpjs ?? 0),
        ...tambahan.filter((t) => t.jenis === 'potongan').map((t) => baris('lain', t.nama, t.jumlah)),
    ].filter(berisi);

    const jumlahkan = (daftar) => daftar.reduce((t, b) => t + b.jumlah, 0);
    const kotor = jumlahkan(pendapatan);

    // Cicilan tidak pernah membuat gaji minus; yang tidak terpotong tetap jadi sisa hutang.
    let tersedia = Math.max(0, kotor - jumlahkan(potongan));
    const bayarHutang = {};
    for (const h of hutang) {
        const cicil = Math.min(h.cicilan, sisaHutang(h, bulan), tersedia);
        if (cicil <= 0) continue;
        tersedia -= cicil;
        bayarHutang[h.id] = cicil;
        potongan.push(baris('hutang', 'Potongan hutang', cicil, `sisa Rp ${(sisaHutang(h, bulan) - cicil).toLocaleString('id-ID')}`));
    }

    const totalPotongan = jumlahkan(potongan);
    return { awal, akhir, pendapatan, potongan, kotor, totalPotongan, bersih: kotor - totalPotongan, rekap: { ...rekap, jamLembur }, bayarHutang };
};
