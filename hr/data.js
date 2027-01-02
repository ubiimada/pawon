// Satu-satunya file yang berbicara dengan Firebase. Waktu dari database selalu diubah menjadi milidetik.
// Memakai Firestore Lite: tiap bacaan satu permintaan sendiri. Versi lengkapnya menumpang satu jalur yang terus terbuka;
// jalur itu bisa mati diam-diam saat HP terkunci, dan daftar yang gagal dimuat dikembalikan kosong, bukan sebagai kegagalan.
import { deleteApp, initializeApp } from 'https://www.gstatic.com/firebasejs/11.6.1/firebase-app.js';
import { EmailAuthProvider, createUserWithEmailAndPassword, getAuth, onAuthStateChanged, reauthenticateWithCredential, sendPasswordResetEmail, signInWithEmailAndPassword, signOut, updatePassword } from 'https://www.gstatic.com/firebasejs/11.6.1/firebase-auth.js';
import { Timestamp, collection, doc, getDoc, getDocs, getFirestore, limit, query, runTransaction, serverTimestamp, where, writeBatch } from 'https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore-lite.js';
import { firebaseConfig } from './firebase-config.js?v=0e778b0a';

export const tersambung = Boolean(firebaseConfig);
const app = tersambung && initializeApp(firebaseConfig);
const auth = app && getAuth(app);
// Email buat password dan lupa password dikirim dalam bahasa Indonesia
if (auth) auth.languageCode = 'id';
const db = app && getFirestore(app);

const keMs = (nilai) => {
    if (nilai?.toMillis) return nilai.toMillis();
    if (Array.isArray(nilai)) return nilai.map(keMs);
    if (nilai && typeof nilai === 'object') return Object.fromEntries(Object.entries(nilai).map(([k, v]) => [k, keMs(v)]));
    return nilai;
};
const isi = (d) => ({ ...keMs(d.data()), id: d.id });

export const waktuServer = serverTimestamp;
export const waktu = (ms) => Timestamp.fromMillis(ms);
export const idBaru = (koleksi) => doc(collection(db, koleksi)).id;

// Bacaan yang belum dijawab 2,5 detik diminta lagi tanpa membatalkan yang lama, dan jawaban pertama yang dipakai.
// Menyerah setelah 20 detik. Penolakan database tidak diulang.
const COBA = 3, JEDA_COBA = 2500, BATAS_AKHIR = 15000;
const GANGGUAN = ['unknown', 'unavailable', 'internal', 'deadline-exceeded'];
const galat = (code) => Object.assign(new Error(code), { code });
let terakhirTersambung = 0;
const baca = (minta) => new Promise((beres, gagal) => {
    let ke = 0, berjalan = 0, penunda;
    const tutup = (akhir, hasil) => { clearTimeout(penunda); ke = COBA; akhir(hasil); };
    const coba = () => {
        ke++;
        berjalan++;
        penunda = setTimeout(ke < COBA ? coba : () => gagal(galat('unavailable')), ke < COBA ? JEDA_COBA : BATAS_AKHIR);
        minta().then((hasil) => { terakhirTersambung = Date.now(); tutup(beres, hasil); }, (error) => {
            berjalan--;
            if (!GANGGUAN.includes(error.code)) return tutup(gagal, error);
            if (ke < COBA) {
                clearTimeout(penunda);
                penunda = setTimeout(coba, 700 * ke);
            } else if (!berjalan) tutup(gagal, error);
        });
    };
    coba();
});
// Penyimpanan tidak diulang sendiri, karena yang pertama mungkin sudah masuk. Kalau sudah lama tidak ada jawaban dari database,
// koneksinya dicek dulu dengan satu bacaan kecil, jadi kegagalan di situ berarti pasti belum tersimpan.
const BATAS_SIMPAN = 30000, LAMA_DIAM = 15000;
const tungguSimpan = async (kirim) => {
    const uid = auth.currentUser?.uid;
    if (!uid) throw galat('auth/unauthenticated');
    if (Date.now() - terakhirTersambung > LAMA_DIAM) await baca(() => getDoc(doc(db, 'akun', uid)));
    let penunda;
    return Promise.race([kirim(), new Promise((_, gagal) => { penunda = setTimeout(() => gagal(galat('simpan-lama')), BATAS_SIMPAN); })])
        .then((hasil) => { terakhirTersambung = Date.now(); return hasil; })
        .finally(() => clearTimeout(penunda));
};

export const ambil = async (koleksi, id) => {
    const d = await baca(() => getDoc(doc(db, koleksi, id)));
    return d.exists() ? isi(d) : null;
};
// syarat: [field, operator, nilai]
export const cari = async (koleksi, ...syarat) => (await baca(() => getDocs(query(collection(db, koleksi), ...syarat.map((s) => where(...s)))))).docs.map(isi);

// langkah: [koleksi, id, data] menggabungkan, [koleksi, id, data, 'ganti'] menimpa, [koleksi, id, null] menghapus.
// 'bidang' menimpa hanya bidang yang disebut. Penggabungan biasa tidak bisa menghapus isi di dalam bidang, misalnya satu lokasi.
// Semua langkah berhasil bersama atau gagal bersama. Batas Firestore 500 langkah.
const tulisLangkah = (penulis, langkah) => {
    for (const [koleksi, id, data, cara] of langkah) {
        const ref = doc(db, koleksi, id);
        if (data === null) penulis.delete(ref);
        else penulis.set(ref, data, cara === 'bidang' ? { mergeFields: Object.keys(data) } : { merge: cara !== 'ganti' });
    }
};
export const simpan = (...langkah) => {
    const batch = writeBatch(db);
    tulisLangkah(batch, langkah);
    return tungguSimpan(() => batch.commit());
};
export const simpanBertahap = async (...langkah) => {
    for (let i = 0; i < langkah.length; i += 400) await simpan(...langkah.slice(i, i + 400));
};

// Foto absen sebelum tanggal itu, paling banyak 100 sekali jalan supaya HR tidak mengunduh terlalu banyak.
// Mengembalikan jumlah yang dihapus.
export const hapusFotoSebelum = async (tanggal) => {
    const { docs } = await baca(() => getDocs(query(collection(db, 'foto'), where('tanggal', '<', tanggal), limit(100))));
    if (docs.length) await simpan(...docs.map((d) => ['foto', d.id, null]));
    return docs.length;
};

// ID karyawan urut dan tidak pernah dipakai ulang, termasuk milik karyawan yang sudah berhenti.
// buatLangkah(nomor) menerima daftar nomor baru dan mengembalikan langkah simpan.
// terpakai: ID yang sudah ada, termasuk yang ditulis HR sendiri, supaya dilewati.
export const simpanDenganNomor = (jumlah, terpakai, buatLangkah) => tungguSimpan(() => runTransaction(db, async (tx) => {
    const ref = doc(db, 'pengaturan', 'nomor');
    let terakhir = (await tx.get(ref)).data()?.karyawan ?? 0;
    const nomor = [];
    while (nomor.length < jumlah) {
        const baru = `MG-${String(++terakhir).padStart(4, '0')}`;
        if (!terpakai.has(baru)) nomor.push(baru);
    }
    tx.set(ref, { karyawan: terakhir }, { merge: true });
    tulisLangkah(tx, buatLangkah(nomor));
    return nomor;
}));

export const pantauLogin = (next) => onAuthStateChanged(auth, next);
export const rapikanEmail = (teks) => teks.trim().toLowerCase();
export const emailSaya = () => auth?.currentUser?.email ?? '';

// HP diingat sampai 7 hari sejak login, setelah itu diminta masuk lagi.
// Email terakhir disimpan supaya tidak perlu diketik ulang. Password tidak pernah disimpan aplikasi.
const KUNCI_MASUK = 'murni-hr-masuk', KUNCI_EMAIL = 'murni-hr-email', UMUR_LOGIN = 7 * 864e5;
export const emailTerakhir = () => localStorage.getItem(KUNCI_EMAIL) ?? '';
// Password yang baru saja diketik di layar masuk, hanya diingat selama halaman ini terbuka
let sandiDiketik = '';
// Contoh: kfm4-t7wq, tanpa huruf dan angka yang mirip
const SANDI_SEMENTARA = /^[a-z2-9]{4}-[a-z2-9]{4}$/;
const buatSandiSementara = () => {
    const huruf = 'abcdefghjkmnpqrstuvwxyz23456789';
    const acak = [...crypto.getRandomValues(new Uint8Array(8))].map((n) => huruf[n % huruf.length]).join('');
    return `${acak.slice(0, 4)}-${acak.slice(4)}`;
};
// Benar kalau orangnya sudah membuat password sendiri, misalnya lewat email Lupa password
export const sudahSandiSendiri = () => sandiDiketik !== '' && !SANDI_SEMENTARA.test(sandiDiketik);
export const buatSandiSendiri = async (baru) => {
    if (baru === sandiDiketik || SANDI_SEMENTARA.test(baru)) throw new Error('Pakai password lain, bukan password sementara.');
    await updatePassword(auth.currentUser, baru);
    sandiDiketik = baru;
};

export const masuk = async (email, sandi) => {
    // Dicatat sebelum login, karena layar langsung memeriksa umur login begitu akun masuk
    localStorage.setItem(KUNCI_MASUK, String(Date.now()));
    sandiDiketik = sandi;
    await signInWithEmailAndPassword(auth, rapikanEmail(email), sandi);
    localStorage.setItem(KUNCI_EMAIL, rapikanEmail(email));
    // Minta browser tidak membersihkan data login saat memori HP hampir penuh
    navigator.storage?.persist?.().catch(() => {});
};
export const loginKedaluwarsa = () => {
    const sejak = Number(localStorage.getItem(KUNCI_MASUK));
    // Login dari versi sebelum aturan ini mulai dihitung sekarang
    if (!sejak) localStorage.setItem(KUNCI_MASUK, String(Date.now()));
    return sejak > 0 && Date.now() - sejak > UMUR_LOGIN;
};
export const keluar = () => { localStorage.removeItem(KUNCI_MASUK); return signOut(auth); };

export const gantiSandi = async (lama, baru) => {
    await reauthenticateWithCredential(auth.currentUser, EmailAuthProvider.credential(auth.currentUser.email, lama));
    await updatePassword(auth.currentUser, baru);
};

// Email berisi tautan untuk membuat password. Setelahnya tombol "Lanjutkan" kembali ke aplikasi,
// kalau alamat aplikasi sudah terdaftar di Authorized domains; kalau belum, email tetap dikirim tanpa tombol itu.
export const kirimLinkSandi = async (email) => {
    try {
        await sendPasswordResetEmail(auth, rapikanEmail(email), { url: location.origin + location.pathname });
    } catch (error) {
        if (error.code !== 'auth/unauthorized-continue-uri') throw error;
        await sendPasswordResetEmail(auth, rapikanEmail(email));
    }
};

// Sesi terpisah, supaya membuat akun orang lain tidak mengeluarkan HR dari akunnya.
// Hasilnya { uid, sandi }: password sementara dikirim HR lewat WhatsApp dan wajib diganti saat pertama masuk (app.js).
// Kalau internet putus sesudah akunnya jadi, percobaan berikutnya memakai akun itu, bukan ditolak karena emailnya sudah terdaftar.
// Catatannya dihapus dengan lupakanLogin setelah datanya tersimpan, supaya password sementara tidak tertinggal di HP HR.
const KUNCI_LOGIN_BARU = 'murni-hr-login-baru';
const loginBaru = () => { try { return JSON.parse(localStorage.getItem(KUNCI_LOGIN_BARU) ?? '{}'); } catch { return {}; } };
export const buatLogin = async (alamat) => {
    const email = rapikanEmail(alamat), tertunda = loginBaru()[email];
    if (tertunda?.sandi) return tertunda;
    // Catatan dari versi lama hanya berisi uid, jadi passwordnya tetap dibuat lewat email
    if (tertunda) {
        await kirimLinkSandi(email);
        return { uid: tertunda.uid ?? tertunda };
    }
    const appLain = initializeApp(firebaseConfig, `buat-login-${Date.now()}`);
    try {
        const authLain = getAuth(appLain);
        const sandi = buatSandiSementara();
        const { user } = await createUserWithEmailAndPassword(authLain, email, sandi);
        const login = { uid: user.uid, sandi };
        localStorage.setItem(KUNCI_LOGIN_BARU, JSON.stringify({ ...loginBaru(), [email]: login }));
        return login;
    } finally {
        await deleteApp(appLain);
    }
};

export const lupakanLogin = (alamat) => {
    const { [rapikanEmail(alamat)]: _, ...sisa } = loginBaru();
    localStorage.setItem(KUNCI_LOGIN_BARU, JSON.stringify(sisa));
};

const PESAN = {
    'auth/invalid-credential': 'Email atau password salah.',
    'auth/wrong-password': 'Password salah.',
    'auth/invalid-email': 'Alamat email belum benar.',
    'auth/missing-email': 'Isi alamat email dulu.',
    'auth/too-many-requests': 'Terlalu banyak percobaan. Tunggu beberapa menit, lalu coba lagi.',
    'auth/network-request-failed': 'Tidak ada internet. Cek sinyal, lalu coba lagi.',
    'auth/weak-password': 'Password minimal 8 karakter.',
    'auth/email-already-in-use': 'Email ini sudah dipakai akun lain.',
    'auth/requires-recent-login': 'Keluar lalu masuk lagi, kemudian ulangi.',
    'unavailable': 'Internet terputus atau terlalu lambat. Cek sinyal, lalu coba lagi.',
    'unknown': 'Internet terputus atau terlalu lambat. Cek sinyal, lalu coba lagi.',
    'simpan-lama': 'Belum ada jawaban dari database. Muat ulang, lalu cek apakah sudah tersimpan sebelum mencoba lagi.',
    'permission-denied': 'Ditolak database. Muat ulang halaman, lalu coba lagi.',
};
export const pesanGagal = (error) => {
    if (PESAN[error.code]) return PESAN[error.code];
    // Error biasa tanpa kode berisi pesan yang memang ditulis untuk pengguna
    if (error.constructor === Error && !error.code) return error.message;
    console.error(error);
    return `Gagal karena masalah di aplikasi (${error.code ?? error.name}). Muat ulang halaman, lalu coba lagi.`;
};
