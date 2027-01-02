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
export const seninDari = (tanggal) => tambahHari(tanggal, -((hariKe(tanggal) + 6) % 7));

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

const shiftBerlaku = (perusahaan, id, tanggal, karyawan = {}) => {
    // `shiftLama`: shift usaha sebelumnya, supaya hari sebelum pindah usaha tetap dihitung dengan jadwalnya waktu itu
    const shift = [...(perusahaan.shift ?? []), ...(karyawan.shiftLama ?? [])].find((s) => s.id === id);
    if (!shift) return null;
    // Jam lama disimpan di `dulu`, supaya mengganti jam shift tidak mengubah hitungan telat yang sudah lewat
    const lama = (shift.dulu ?? []).filter((d) => tanggal < d.sebelum).sort((a, b) => (a.sebelum < b.sebelum ? -1 : 1))[0];
    return lama ? { ...shift, masuk: lama.masuk, pulang: lama.pulang } : shift;
};
export const ubahJamShift = (shift, masuk, pulang, mulai) => {
    if (shift.masuk === masuk && shift.pulang === pulang) return shift;
    const sebelumnya = shiftBerlaku({ shift: [shift] }, shift.id, tambahHari(mulai, -1));
    return { ...shift, masuk, pulang, dulu: [...(shift.dulu ?? []).filter((d) => d.sebelum < mulai), { sebelum: mulai, masuk: sebelumnya.masuk, pulang: sebelumnya.pulang }] };
};
// Yang tergabung di Murni Grup (HR dan owner) tidak punya jadwal: boleh absen kapan saja dan dari mana saja.
// Jadwal yang masih tersimpan dari usaha lamanya diabaikan.
export const bebasAbsen = (karyawan) => karyawan.perusahaanId === 'grup';
// Jadwal disimpan per tanggal berlaku, supaya mengganti jadwal tidak mengubah hari yang sudah lewat.
export const jadwalBerlaku = (karyawan, tanggal) => {
    if (bebasAbsen(karyawan)) return undefined;
    const urut = [...(karyawan.jadwal ?? [])].sort((a, b) => (a.mulai < b.mulai ? -1 : 1));
    return urut.filter((j) => j.mulai <= tanggal).at(-1) ?? urut[0];
};
// Jadwal bergantian: `hari` dan `lembur` adalah minggu 1, `lanjutan` berisi minggu berikutnya,
// dan `acuan` adalah Senin salah satu minggu 1. Minggu dimulai hari Senin.
export const semuaMinggu = (jadwal) => (jadwal ? [jadwal, ...(jadwal.lanjutan ?? [])] : []);
export const mingguKe = (jadwal, tanggal) => {
    const n = semuaMinggu(jadwal).length;
    if (n < 2 || !jadwal.acuan) return 0;
    const lewat = Math.round((Date.parse(seninDari(tanggal)) - Date.parse(jadwal.acuan)) / 6048e5);
    return ((lewat % n) + n) % n;
};
const mingguBerlaku = (karyawan, tanggal) => {
    const jadwal = jadwalBerlaku(karyawan, tanggal);
    return semuaMinggu(jadwal)[mingguKe(jadwal, tanggal)];
};
// Orang tanpa jadwal sama sekali (HR, manager, atau owner) tidak punya hari libur, jadi absennya tidak ditahan
const punyaJadwal = (karyawan, tanggal) => semuaMinggu(jadwalBerlaku(karyawan, tanggal)).some((m) => m.hari.some(Boolean));
// Id shift menurut jadwal; kosong berarti libur
const idJadwal = (karyawan, tanggal) => mingguBerlaku(karyawan, tanggal)?.hari[hariKe(tanggal)] ?? '';
// Jam lembur wajib menurut jadwal, di `lembur` sejajar dengan `hari`
export const lemburBiasa = (karyawan, tanggal) => mingguBerlaku(karyawan, tanggal)?.lembur?.[hariKe(tanggal)] ?? 0;
export const shiftBiasa = (karyawan, perusahaan, tanggal) => shiftBerlaku(perusahaan, idJadwal(karyawan, tanggal), tanggal, karyawan);
// `khusus` berisi perubahan satu tanggal, misalnya tukar shift. Nilai kosong berarti libur.
// Lembur wajib mengikuti harinya, bukan shiftnya; `lemburTanggal` menggantinya untuk satu tanggal.
// Kalau ada, shiftnya membawa `lembur` (jam) dan `selesai` (jam pulang setelah lembur).
// `lemburLibur` menandai shift yang dipasang HR di hari libur orang itu: jam kerjanya dibayar lembur, dan bukan hari kerja wajib.
export const shiftPada = (karyawan, perusahaan, tanggal) => {
    if (bebasAbsen(karyawan)) return null;
    const khusus = karyawan.khusus?.[tanggal];
    const shift = khusus === undefined ? shiftBiasa(karyawan, perusahaan, tanggal) : shiftBerlaku(perusahaan, khusus, tanggal, karyawan);
    const lembur = shift && (karyawan.lemburTanggal?.[tanggal] ?? lemburBiasa(karyawan, tanggal));
    const libur = shift && khusus && karyawan.lemburLibur?.[tanggal] && { lemburLibur: true };
    return lembur || libur ? { ...shift, ...libur, ...(lembur && { lembur, selesai: jamDari(waktuDari(tanggal, shift.pulang) + lembur * 36e5) }) } : shift;
};
// Orang yang sengaja dijadwalkan pada hari libur usaha tetap dihitung masuk kerja
export const liburUsaha = (karyawan, perusahaan, tanggal) =>
    !karyawan.khusus?.[tanggal] && (perusahaan.libur ?? []).find((l) => l.tanggal === tanggal);

// Usaha lama hanya punya satu titik di lat, lng, dan radius
export const lokasiUsaha = (p) => p.lokasi
    ? Object.entries(p.lokasi).map(([id, l]) => ({ ...l, id })).sort((a, b) => a.nama.localeCompare(b.nama, 'id'))
    : [{ id: 'utama', nama: 'Lokasi utama', lat: p.lat, lng: p.lng, radius: p.radius }];
// Menerima "2.16, 117.49" atau alamat panjang dari Google Maps
export const bacaTitik = (teks) => {
    const n = '(-?\\d+(?:\\.\\d+)?)';
    const pola = [`!3d${n}!4d${n}`, `[?&](?:q|query|ll|destination)=${n}(?:,|%2C)\\+?${n}`, `@${n},${n}`, `^\\s*\\(?${n}\\s*,\\s*${n}\\)?\\s*$`];
    const cocok = pola.map((x) => teks.match(new RegExp(x))).find(Boolean);
    const [lat, lng] = cocok ? [Number(cocok[1]), Number(cocok[2])] : [];
    return cocok && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng } : null;
};

// selesai: waktu boleh pulang, sesudah lembur wajib kalau ada
export const rentangShift = (tanggal, shift) => {
    const pulang = waktuDari(shift.pulang <= shift.masuk ? tambahHari(tanggal, 1) : tanggal, shift.pulang);
    return { masuk: waktuDari(tanggal, shift.masuk), pulang, selesai: pulang + (shift.lembur ?? 0) * 36e5 };
};

// Lama bekerja dalam bulan penuh; null kalau belum mulai atau tanggalnya tidak ada
export const masaKerja = (karyawan, hariIni) => {
    const akhir = karyawan.berhenti && karyawan.berhenti < hariIni ? karyawan.berhenti : hariIni;
    if (!karyawan.mulaiKerja || karyawan.mulaiKerja > akhir) return null;
    const [t1, b1, h1] = karyawan.mulaiKerja.split('-').map(Number), [t2, b2, h2] = akhir.split('-').map(Number);
    const bulan = (t2 - t1) * 12 + b2 - b1 - (h2 < h1 ? 1 : 0);
    return { tahun: Math.floor(bulan / 12), bulan: bulan % 12 };
};
// Hak mengajukan cuti mulai aktif setelah 1 tahun bekerja. Kosong berarti tanggal mulai kerjanya tidak tercatat, jadi tidak dibatasi.
export const cutiMulai = (karyawan) => {
    if (!karyawan.mulaiKerja) return '';
    const [tahun, bulan, hari] = karyawan.mulaiKerja.split('-').map(Number);
    return new Date(Date.UTC(tahun + 1, bulan - 1, hari)).toISOString().slice(0, 10);
};
export const cutiAktif = (karyawan, hariIni) => hariIni >= cutiMulai(karyawan);

// ---------- Surat peringatan ----------
// Berlaku 3 bulan sejak diberikan; dapat lagi selagi masih aktif berarti naik satu tingkat. Setelah habis, mulai lagi dari SP 1.
export const SP_TERTINGGI = 3;
const BULAN_SP = 3;
// Hari terakhir berlakunya. 30 November ditambah 3 bulan menjadi akhir Februari.
const akhirSp = (tanggal) => {
    const [t, b, h] = tanggal.split('-').map(Number), hariAkhir = new Date(Date.UTC(t, b - 1 + BULAN_SP + 1, 0)).getUTCDate();
    return tambahHari(new Date(Date.UTC(t, b - 1 + BULAN_SP, Math.min(h, hariAkhir))).toISOString().slice(0, 10), -1);
};
export const spAktif = (karyawan, hariIni) => (karyawan.sp && hariIni <= karyawan.sp.sampai ? karyawan.sp : null);
// aktif: SP yang masih berlaku, kalau ada
export const buatSp = (aktif, tanggal) => ({ tingkat: Math.min(SP_TERTINGGI, (aktif?.tingkat ?? 0) + 1), tanggal, sampai: akhirSp(tanggal) });
// SP yang paling baru dan tidak dicabut
export const spTerakhir = (daftar) => daftar.filter((s) => !s.dicabut).sort((a, b) => b.dibuat - a.dibuat)[0];
// SP 3 kehilangan hak absen masuk dan mengirim pengajuan. Aturan yang sama ada di firestore.rules (dikunciSp).
export const dikunciSp = (karyawan, hariIni) => spAktif(karyawan, hariIni)?.tingkat === SP_TERTINGGI;

// Kontrak atau masa percobaan yang habis dalam 30 hari atau sudah lewat. sisa: hari sampai berakhir, negatif kalau sudah lewat.
const HARI_INGAT_KONTRAK = 30;
export const kontrakHabis = (karyawan, hariIni) => {
    if (!karyawan.akhirKontrak || (karyawan.berhenti && karyawan.berhenti <= hariIni)) return null;
    const sisa = Math.round((Date.parse(karyawan.akhirKontrak) - Date.parse(hariIni)) / 864e5);
    return sisa <= HARI_INGAT_KONTRAK ? { sisa } : null;
};

const bekerjaPada = (karyawan, tanggal) =>
    (!karyawan.mulaiKerja || tanggal >= karyawan.mulaiKerja) && (!karyawan.berhenti || tanggal <= karyawan.berhenti);

// Sisa menit sebanyak `batas` atau lebih dihitung satu jam penuh: 30 menit jadi 1 jam, 1 jam 29 menit tetap 1 jam, 1 jam 30 menit jadi 2 jam.
// Lembur selalu otomatis dari absen pulang dengan batas 30 menit, sama untuk semua usaha dan tidak bisa diubah HR (permintaan pemilik).
export const bulatJam = (menit, batas = 30) => Math.floor(menit / 60) + (menit % 60 >= batas ? 1 : 0);
// Yang otomatis hanya dihitung sampai jam 12 malam di tanggal shiftnya; selebihnya lewat pengajuan atau diubah HR.
const batasLembur = (tanggal, pulang, selesai) => Math.min(pulang, Math.max(selesai, waktuDari(tambahHari(tanggal, 1), '00:00')));
// Telat yang lewat toleransi paling sedikit dihitung satu jam
export const jamTelat = (menit, aturan = {}) => (menit > 0 ? Math.max(1, bulatJam(menit, aturan.telatBatasMenit ?? 30)) : 0);

// Bawaan pemilik: telat mulai menit ke-10 dihitung 1 jam, bertambah 1 jam setiap sejam berikutnya. Bisa diubah per usaha.
// toleransiMenit adalah menit terakhir yang belum dianggap telat.
export const TELAT_BAWAAN = { toleransiMenit: 9, telatCara: 'jam', telatBatasMenit: 10 };

// Uang makan tambahan berlaku kalau lemburnya lebih dari jam ini
export const MAKAN_LEMBUR_JAM = 2;

export const JENIS_LIBUR = ['sakit', 'izin', 'cuti'];
const disetujui = (pengajuan, jenis, tanggal) => pengajuan.filter((p) => p.status === 'disetujui' && p.jenis === jenis && p.mulai <= tanggal && p.selesai >= tanggal);

// kode: luar, libur, bebas (Murni Grup yang tidak absen), hadir, sakit, izin, cuti, alpa, belum (hari ini atau nanti), lewati (sebelum absen dipakai)
// jamLembur: jam yang diubah HR, lalu pengajuan lembur yang disetujui, lalu hitungan otomatis dari absen pulang.
// Lembur wajib yang diselesaikan selalu dihitung, paling sedikit sejumlah jam di jadwal. Kalau pulang sebelum selesai,
// lemburKurang berisi menit kurangnya dan jamnya kembali ke hitungan biasa.
export const statusHari = ({ karyawan, perusahaan, tanggal, absen, pengajuan = [], sekarang }) => {
    const aturan = perusahaan.aturan ?? {};
    const diajukan = disetujui(pengajuan, 'lembur', tanggal), jamDiajukan = diajukan.reduce((t, p) => t + p.jam, 0);
    const shift = shiftPada(karyawan, perusahaan, tanggal);
    if (absen && shift?.lemburLibur) {
        // Dibayar menurut jam yang dijalani, jadi datang terlambat atau pulang awal tidak dipotong lagi
        const jadwal = rentangShift(tanggal, shift), diubahHr = typeof absen.lemburJam === 'number';
        const mulai = absen.masuk - jadwal.masuk <= (aturan.toleransiMenit ?? 0) * 6e4 + 59999 ? jadwal.masuk : absen.masuk;
        const dijalani = absen.pulang ? bulatJam(Math.max(0, Math.floor((batasLembur(tanggal, absen.pulang, jadwal.selesai) - mulai) / 6e4))) : 0;
        return {
            kode: 'hadir', shift, menitTelat: 0, menitPulangCepat: 0, menitLembur: 0, lemburKurang: 0,
            lupaPulang: !absen.pulang && tanggal < tanggalDari(sekarang) && sekarang > jadwal.selesai + 5 * 36e5,
            jamLembur: diubahHr ? absen.lemburJam : diajukan.length ? jamDiajukan : dijalani,
            asalLembur: diubahHr ? 'hr' : diajukan.length ? 'pengajuan' : dijalani ? 'libur' : '',
        };
    }
    if (absen) {
        const jadwal = shift && rentangShift(tanggal, shift);
        const menit = (ms) => Math.max(0, Math.floor(ms / 60000));
        const menitTelat = jadwal ? menit(absen.masuk - jadwal.masuk) : 0;
        const menitLembur = jadwal && absen.pulang ? menit(batasLembur(tanggal, absen.pulang, jadwal.pulang) - jadwal.pulang) : 0;
        const otomatis = bulatJam(menitLembur);
        const wajib = shift?.lembur ?? 0, diubahHr = typeof absen.lemburJam === 'number';
        const biasa = diajukan.length ? jamDiajukan : otomatis, tuntas = wajib > 0 && absen.pulang >= jadwal.selesai;
        return {
            kode: 'hadir',
            shift,
            menitTelat: menitTelat > (aturan.toleransiMenit ?? 0) ? menitTelat : 0,
            menitPulangCepat: jadwal && absen.pulang ? menit(jadwal.pulang - absen.pulang) : 0,
            lupaPulang: !absen.pulang && !bebasAbsen(karyawan) && tanggal < tanggalDari(sekarang) && sekarang > (jadwal ? jadwal.selesai + 5 * 36e5 : absen.masuk + 16 * 36e5),
            menitLembur,
            lemburKurang: wajib && absen.pulang && !tuntas && !diubahHr ? Math.ceil((jadwal.selesai - absen.pulang) / 60000) : 0,
            jamLembur: diubahHr ? absen.lemburJam : tuntas ? Math.max(wajib, biasa) : biasa,
            asalLembur: diubahHr ? 'hr' : tuntas && wajib >= biasa ? 'jadwal' : diajukan.length ? 'pengajuan' : otomatis ? 'otomatis' : '',
        };
    }
    // Lembur yang disetujui baru dibayar kalau orangnya absen. Sebelum harinya lewat, jamnya tetap ditampilkan.
    const lembur = tanggal < tanggalDari(sekarang)
        ? { jamLembur: 0, asalLembur: '', lemburTanpaAbsen: jamDiajukan }
        : { jamLembur: jamDiajukan, asalLembur: diajukan.length ? 'pengajuan' : '' };
    if (!bekerjaPada(karyawan, tanggal)) return { kode: 'luar', shift, ...lembur };
    const izin = pengajuan.find((p) => p.status === 'disetujui' && JENIS_LIBUR.includes(p.jenis) && p.mulai <= tanggal && p.selesai >= tanggal);
    if (bebasAbsen(karyawan)) return { kode: izin?.jenis ?? 'bebas', shift, ...lembur };
    if (!shift) return { kode: 'libur', shift, ...lembur };
    const libur = liburUsaha(karyawan, perusahaan, tanggal);
    if (libur) return { kode: 'libur', shift, keterangan: libur.nama, ...lembur };
    if (shift.lemburLibur && tanggal < tanggalDari(sekarang)) return { kode: 'libur', shift, ...lembur };
    if (izin) return { kode: izin.jenis, shift, ...lembur };
    if (tanggal >= tanggalDari(sekarang)) return { kode: 'belum', shift, ...lembur };
    if (perusahaan.mulaiAbsen && tanggal < perusahaan.mulaiAbsen) return { kode: 'lewati', shift, ...lembur };
    return { kode: 'alpa', shift, ...lembur };
};

// Absen masuk di hari libur ditahan sampai pengajuan lemburnya disetujui atau HR memasang shift di tanggal itu.
// s: hasil statusHari tanggal itu
export const absenDitahan = (karyawan, tanggal, s) => s.kode === 'libur' && s.asalLembur !== 'pengajuan' && punyaJadwal(karyawan, tanggal);

// Shift yang wajib dijalani; lembur di hari libur tidak termasuk
const wajibMasuk = (karyawan, perusahaan, tanggal) => {
    const shift = shiftPada(karyawan, perusahaan, tanggal);
    return Boolean(shift) && !shift.lemburLibur;
};
export const hariKerja = (karyawan, perusahaan, p) =>
    daftarTanggal(p.mulai, p.selesai).filter((t) => bebasAbsen(karyawan) || (wajibMasuk(karyawan, perusahaan, t) && !liburUsaha(karyawan, perusahaan, t))).length;
export const sisaCuti = (karyawan, perusahaan, pengajuan, tahun) =>
    (karyawan.jatahCuti ?? 0) - pengajuan.filter((p) => p.jenis === 'cuti' && p.status === 'disetujui' && p.mulai.startsWith(tahun)).reduce((t, p) => t + hariKerja(karyawan, perusahaan, p), 0);

// Pengajuan yang bentrok kalau tanggalnya sama
const KELOMPOK = { sakit: 'tidak masuk', izin: 'tidak masuk', cuti: 'tidak masuk', lembur: 'lembur', absen: 'absen', shift: 'shift', profil: 'profil' };
export const JENIS_SEMUA = Object.keys(KELOMPOK);

// Isian pengajuan menjadi data pengajuan. `lama` adalah pengajuan karyawan itu yang sudah ada.
// Untuk ganti shift, `shiftNama` ikut disimpan supaya riwayatnya tetap terbaca walau shiftnya dihapus.
export const susunPengajuan = (f, karyawan, perusahaan, lama, hariIni = tanggalDari(Date.now())) => {
    const jenis = f.jenis;
    if (!KELOMPOK[jenis]) throw new Error('Pilih jenis pengajuan.');
    const satuHari = ['lembur', 'absen', 'profil'].includes(jenis) || (jenis === 'shift' && f.sifat === 'permanen');
    const data = { karyawanId: karyawan.id, perusahaanId: karyawan.perusahaanId, atasanId: karyawan.atasanId ?? '', jenis, mulai: f.mulai, selesai: satuHari ? f.mulai : f.selesai, alasan: (f.alasan ?? '').trim() };
    if (jenis === 'profil') data.mulai = data.selesai = hariIni;
    if (!data.mulai) throw new Error('Isi tanggalnya.');
    if (data.selesai < data.mulai) throw new Error('Tanggal "Sampai" lebih awal dari "Mulai".');
    if (daftarTanggal(data.mulai, data.selesai).length > 100) throw new Error('Pengajuan paling lama 100 hari.');
    if (jenis === 'lembur') data.jam = Number(f.jam);
    if (jenis === 'absen') {
        if (data.mulai > hariIni) throw new Error('Perbaikan absen hanya untuk hari ini atau yang sudah lewat.');
        if (!/^\d\d:\d\d$/.test(f.jamMasuk ?? '')) throw new Error('Isi jam masuk yang benar.');
        Object.assign(data, { jamMasuk: f.jamMasuk, jamPulang: f.jamPulang || '' });
    }
    if (jenis === 'shift') {
        const shift = (perusahaan.shift ?? []).find((s) => s.id === f.shiftId);
        if (!shift) throw new Error('Pilih shift yang diinginkan.');
        if (f.sifat === 'sementara' && daftarTanggal(data.mulai, data.selesai).length > 31) throw new Error('Ganti shift sementara paling lama 31 hari. Untuk seterusnya, pilih permanen.');
        if (data.mulai < hariIni) throw new Error('Ganti shift hanya untuk hari ini atau nanti.');
        Object.assign(data, { sifat: f.sifat === 'permanen' ? 'permanen' : 'sementara', shiftId: shift.id, shiftNama: `${shift.nama}, ${shift.masuk} – ${shift.pulang}` });
    }
    if (jenis === 'profil') {
        const nama = (f.nama ?? '').trim(), hp = (f.hp ?? '').replace(/[^\d+]/g, '');
        if (!nama) throw new Error('Isi nama lengkap.');
        if (hp && !/^(\+?62|0)\d{8,13}$/.test(hp)) throw new Error('Nomor HP: tulis lengkap, misalnya 081234567890.');
        if (nama === karyawan.nama && hp === (karyawan.hp ?? '')) throw new Error('Belum ada yang diubah.');
        Object.assign(data, { nama, hp });
    }
    if (!data.alasan && jenis !== 'profil') throw new Error('Tulis alasannya dulu.');
    const bentrok = lama.some((p) => p.status !== 'ditolak' && KELOMPOK[p.jenis] === KELOMPOK[jenis]
        && (jenis === 'profil' ? p.status === 'menunggu' : p.mulai <= data.selesai && p.selesai >= data.mulai));
    if (bentrok) throw new Error(jenis === 'profil' ? 'Masih ada pengajuan ganti profil yang menunggu.' : 'Sudah ada pengajuan yang sama di tanggal itu.');
    const sisa = sisaCuti(karyawan, perusahaan, lama, data.mulai.slice(0, 4)), hari = hariKerja(karyawan, perusahaan, data);
    if (jenis === 'cuti' && hari > sisa) throw new Error(`Sisa cuti ${sisa} hari, yang diajukan ${hari} hari.`);
    return data;
};

// Perubahan data yang ikut tersimpan saat pengajuan disetujui. Waktu berupa milidetik.
// absen: isi dokumen absensi yang digabung, karyawan: bidang profil yang ditimpa.
export const efekPengajuan = (p, karyawan) => {
    if (p.jenis === 'absen') {
        const masuk = waktuDari(p.mulai, p.jamMasuk);
        const pulang = p.jamPulang && waktuDari(p.jamPulang <= p.jamMasuk ? tambahHari(p.mulai, 1) : p.mulai, p.jamPulang);
        return { absen: { id: `${p.karyawanId}_${p.mulai}`, data: { karyawanId: p.karyawanId, perusahaanId: p.perusahaanId ?? karyawan.perusahaanId, tanggal: p.mulai, bulan: p.mulai.slice(0, 7), masuk, ...(pulang && { pulang }), perbaikan: p.id } } };
    }
    if (p.jenis === 'shift' && p.sifat === 'permanen') {
        // Hari libur dan pergantian minggunya tetap. Tidak lagi mengikuti template, karena shiftnya sudah berbeda.
        const { templat, ...kini } = jadwalBerlaku(karyawan, p.mulai) ?? { hari: Array(7).fill(p.shiftId) };
        const pakai = (m) => ({ ...m, hari: m.hari.map((h) => (h ? p.shiftId : '')) });
        const baru = { ...pakai(kini), mulai: p.mulai, ...(kini.lanjutan && { lanjutan: kini.lanjutan.map(pakai) }) };
        return { karyawan: { jadwal: [...(karyawan.jadwal ?? []).filter((j) => j.mulai < p.mulai).sort((a, b) => (a.mulai < b.mulai ? -1 : 1)), baru] } };
    }
    if (p.jenis === 'shift') {
        // Hari libur orang itu tetap libur
        const khusus = { ...(karyawan.khusus ?? {}) };
        for (const t of daftarTanggal(p.mulai, p.selesai)) if (khusus[t] ?? idJadwal(karyawan, t)) khusus[t] = p.shiftId;
        return { karyawan: { khusus } };
    }
    if (p.jenis === 'profil') return { karyawan: { nama: p.nama, hp: p.hp } };
    return {};
};
export const rekapKehadiran = ({ karyawan, perusahaan, absensi, pengajuan, awal, akhir, sekarang }) => {
    const rekap = { hadir: 0, telat: 0, menitTelat: 0, jamTelat: 0, sakit: 0, izin: 0, cuti: 0, alpa: 0, lupaPulang: 0, pulangCepat: 0, menitPulangCepat: 0, jamPulangCepat: 0, jamLembur: 0, lemburKurang: 0, lemburTanpaAbsen: 0 };
    const hari = daftarTanggal(awal, akhir).map((tanggal) => {
        const absen = absensi.find((a) => a.tanggal === tanggal);
        const s = statusHari({ karyawan, perusahaan, tanggal, absen, pengajuan, sekarang });
        if (s.kode in rekap) rekap[s.kode]++;
        if (s.menitTelat) { rekap.telat++; rekap.menitTelat += s.menitTelat; rekap.jamTelat += jamTelat(s.menitTelat, perusahaan.aturan); }
        rekap.jamLembur += s.jamLembur;
        if (s.lemburKurang) rekap.lemburKurang++;
        if (s.lemburTanpaAbsen) rekap.lemburTanpaAbsen++;
        if (s.lupaPulang) rekap.lupaPulang++;
        if (s.menitPulangCepat > (perusahaan.aturan?.toleransiMenit ?? 0)) { rekap.pulangCepat++; rekap.menitPulangCepat += s.menitPulangCepat; rekap.jamPulangCepat += jamTelat(s.menitPulangCepat, { ...TELAT_BAWAAN, ...perusahaan.aturan }); }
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
    const { rekap, hari } = rekapKehadiran({ karyawan, perusahaan, absensi, pengajuan, awal, akhir, sekarang });

    // Tanpa jadwal sama sekali, gaji pokok dihitung dari semua tanggal di periode ini
    // Pembagi 'bulan': gaji sehari dan bagian gaji dihitung dari semua tanggal, termasuk hari libur
    const berjadwal = aturan.pembagi !== 'bulan' && (punyaJadwal(karyawan, akhir) || punyaJadwal(karyawan, awal));
    const terjadwal = daftarTanggal(awal, akhir).filter((t) => !berjadwal || wajibMasuk(karyawan, perusahaan, t));
    const dijalani = terjadwal.filter((t) => bekerjaPada(karyawan, t)).length;
    const bagian = terjadwal.length ? dijalani / terjadwal.length : 0;
    const ketBagian = bagian < 1 ? `${dijalani} dari ${terjadwal.length} hari${berjadwal ? ' kerja' : ''}` : '';
    const pokok = upah.pokok ?? 0;
    const pembagi = Number(aturan.pembagi) || terjadwal.length;
    const sehari = pembagi ? pokok / pembagi : 0;

    const diHariLibur = (h) => !bebasAbsen(karyawan) && (!wajibMasuk(karyawan, perusahaan, h.tanggal) || Boolean(liburUsaha(karyawan, perusahaan, h.tanggal)));
    const jamLembur = rekap.jamLembur;
    const tarif = upah.lembur || (aturan.lemburPerJam ?? 0), tarifLibur = aturan.lemburLiburPerJam || tarif;
    const jamLibur = tarifLibur === tarif ? 0 : hari.filter(diHariLibur).reduce((t, h) => t + h.jamLembur, 0);
    const ketJam = (jam) => `${String(jam).replace('.', ',')} jam`;

    const hangus = aturan.makanHangusMenit ? hari.filter((h) => h.menitTelat >= aturan.makanHangusMenit).length : 0;
    const hariMakan = rekap.hadir - hangus;
    // Uang makan tambahan di hari yang lemburnya lebih dari batas jam ini
    const hariMakanLembur = aturan.makanLembur ? hari.filter((h) => h.absen && h.jamLembur > (aturan.makanLemburJam ?? MAKAN_LEMBUR_JAM)).length : 0;

    const baris = (kunci, nama, jumlah, ket = '') => ({ kunci, nama, jumlah: Math.round(jumlah), ket });
    const berisi = (b) => b.jumlah > 0;
    // Tunjangan dan potongan buatan HR. Nilai di upah.komponen mengganti nilai dari usaha; 0 berarti tidak ikut.
    const komponen = (jenis) => (perusahaan.komponen ?? []).filter((k) => k.jenis === jenis).map((k) => {
        const n = upah.komponen?.[k.id] ?? k.jumlah;
        if (k.cara === 'persen') return baris(`k_${k.id}`, k.nama, pokok * bagian * n / 100, `${String(n).replace('.', ',')}% gaji pokok`);
        if (k.cara === 'hadir') return baris(`k_${k.id}`, k.nama, n * rekap.hadir, `${rekap.hadir} hari masuk`);
        return baris(`k_${k.id}`, k.nama, n * (jenis === 'pendapatan' ? bagian : 1), jenis === 'pendapatan' ? ketBagian : '');
    });
    const pendapatan = [
        baris('pokok', 'Gaji pokok', pokok * bagian, ketBagian),
        baris('tunjangan', 'Tunjangan', (upah.tunjangan ?? 0) * bagian, ketBagian),
        baris('makan', 'Uang makan', (upah.makan ?? 0) * hariMakan, `${hariMakan} hari masuk${hangus ? `, ${hangus} hari hangus karena telat` : ''}`),
        baris('makanLembur', 'Uang makan lembur', (aturan.makanLembur ?? 0) * hariMakanLembur, `${hariMakanLembur} hari lembur`),
        ...komponen('pendapatan'),
        baris('lembur', 'Lembur', tarif * (jamLembur - jamLibur), ketJam(jamLembur - jamLibur)),
        baris('lembur', 'Lembur hari libur', tarifLibur * jamLibur, ketJam(jamLibur)),
        ...tambahan.filter((t) => t.jenis === 'bonus').map((t) => baris('bonus', t.nama, t.jumlah)),
    ].filter(berisi);

    const perTingkat = (menit) => (aturan.telatTingkat ?? []).filter((t) => menit >= t.menit).reduce((a, t) => (t.menit >= a.menit ? t : a), { menit: 0, jumlah: 0 }).jumlah;
    const telat = {
        menit: () => baris('telat', 'Terlambat', rekap.menitTelat * (aturan.telatNominal ?? 0), `${rekap.menitTelat} menit`),
        jam: () => baris('telat', 'Terlambat', rekap.jamTelat * (aturan.telatNominal ?? 0), `${rekap.jamTelat} jam, ${rekap.telat} kali`),
        tingkat: () => baris('telat', 'Terlambat', hari.reduce((t, h) => t + (h.menitTelat ? perTingkat(h.menitTelat) : 0), 0), `${rekap.telat} kali`),
    }[aturan.telatCara]?.() ?? baris('telat', 'Terlambat', rekap.telat * (aturan.telatNominal ?? 0), `${rekap.telat} kali`);
    const [nPulang, ketPulang] = {
        menit: [rekap.menitPulangCepat, `${rekap.menitPulangCepat} menit`], jam: [rekap.jamPulangCepat, `${rekap.jamPulangCepat} jam, ${rekap.pulangCepat} kali`],
        kejadian: [rekap.pulangCepat, `${rekap.pulangCepat} kali`],
    }[aturan.pulangCepatCara] ?? [0, ''];
    // Pembagi tetap bisa lebih kecil dari jumlah hari kerja, jadi potongan bolos, sakit, dan izin bersama-sama dibatasi gaji pokoknya
    const alpa = aturan.alpaCara === 'nominal' ? rekap.alpa * (aturan.alpaNominal ?? 0) : Math.min(rekap.alpa * sehari, pokok * bagian);
    const sisaPokok = Math.max(0, Math.round(pokok * bagian) - (aturan.alpaCara === 'nominal' ? 0 : Math.round(alpa)));
    const sakit = aturan.sakitDipotong ? Math.min(Math.round(rekap.sakit * sehari), sisaPokok) : 0;
    const potongan = [
        telat,
        baris('pulangCepat', 'Pulang lebih awal', nPulang * (aturan.pulangCepatNominal ?? 0), ketPulang),
        baris('lupaPulang', 'Lupa absen pulang', rekap.lupaPulang * (aturan.lupaPulangNominal ?? 0), `${rekap.lupaPulang} kali`),
        baris('alpa', 'Tidak masuk tanpa izin', alpa, `${rekap.alpa} hari`),
        baris('sakit', 'Sakit', sakit, `${rekap.sakit} hari`),
        baris('izin', 'Izin', aturan.izinDipotong ? Math.min(rekap.izin * sehari, sisaPokok - sakit) : 0, `${rekap.izin} hari`),
        baris('bpjs', 'BPJS', upah.bpjs ?? 0),
        ...komponen('potongan'),
        ...tambahan.filter((t) => t.jenis === 'potongan').map((t) => baris('lain', t.nama, t.jumlah)),
    ].filter(berisi);

    const jumlahkan = (daftar) => daftar.reduce((t, b) => t + b.jumlah, 0);
    const kotor = jumlahkan(pendapatan);

    // Cicilan tidak pernah membuat gaji minus; yang tidak terpotong tetap jadi sisa hutang.
    let tersedia = Math.max(0, kotor - jumlahkan(potongan));
    const bayarHutang = {};
    for (const h of hutang) {
        if (h.tanggal > akhir) continue; // dicatat setelah periode ini, jadi dipotong mulai penggajian berikutnya
        const cicil = Math.min(h.cicilan, sisaHutang(h, bulan), tersedia);
        if (cicil <= 0) continue;
        tersedia -= cicil;
        bayarHutang[h.id] = cicil;
        potongan.push(baris('hutang', 'Potongan hutang', cicil, `sisa Rp ${(sisaHutang(h, bulan) - cicil).toLocaleString('id-ID')}`));
    }

    const totalPotongan = jumlahkan(potongan), bersih = kotor - totalPotongan;
    const bulat = aturan.pembulatan && bersih > 0 ? Math.ceil(bersih / aturan.pembulatan) * aturan.pembulatan - bersih : 0;
    if (bulat) pendapatan.push(baris('bulat', 'Pembulatan', bulat));
    return { awal, akhir, pendapatan, potongan, kotor: kotor + bulat, totalPotongan, bersih: bersih + bulat, rekap, bayarHutang };
};
