// Satu-satunya file yang berbicara dengan Firebase. Waktu dari database selalu diubah menjadi milidetik.
import { deleteApp, initializeApp } from 'https://www.gstatic.com/firebasejs/11.6.1/firebase-app.js';
import { EmailAuthProvider, createUserWithEmailAndPassword, getAuth, onAuthStateChanged, reauthenticateWithCredential, sendPasswordResetEmail, signInWithEmailAndPassword, signOut, updatePassword } from 'https://www.gstatic.com/firebasejs/11.6.1/firebase-auth.js';
import { Timestamp, collection, doc, getDoc, getDocs, getFirestore, limit, query, runTransaction, serverTimestamp, where, writeBatch } from 'https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js';
import { firebaseConfig } from './firebase-config.js?v=8519ba17';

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
const isi = (d) => ({ ...keMs(d.data({ serverTimestamps: 'estimate' })), id: d.id });

export const waktuServer = serverTimestamp;
export const waktu = (ms) => Timestamp.fromMillis(ms);
export const idBaru = (koleksi) => doc(collection(db, koleksi)).id;

export const ambil = async (koleksi, id) => {
    const d = await getDoc(doc(db, koleksi, id));
    return d.exists() ? isi(d) : null;
};
// syarat: [field, operator, nilai]
export const cari = async (koleksi, ...syarat) => (await getDocs(query(collection(db, koleksi), ...syarat.map((s) => where(...s))))).docs.map(isi);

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
    return batch.commit();
};

// Foto absen sebelum tanggal itu, paling banyak 100 sekali jalan supaya HR tidak mengunduh terlalu banyak.
// Mengembalikan jumlah yang dihapus.
export const hapusFotoSebelum = async (tanggal) => {
    const { docs } = await getDocs(query(collection(db, 'foto'), where('tanggal', '<', tanggal), limit(100)));
    if (docs.length) await simpan(...docs.map((d) => ['foto', d.id, null]));
    return docs.length;
};

// ID karyawan urut dan tidak pernah dipakai ulang, termasuk milik karyawan yang sudah berhenti.
// buatLangkah(nomor) menerima daftar nomor baru dan mengembalikan langkah simpan.
// terpakai: ID yang sudah ada, termasuk yang ditulis HR sendiri, supaya dilewati.
export const simpanDenganNomor = (jumlah, terpakai, buatLangkah) => runTransaction(db, async (tx) => {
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
});

export const pantauLogin = (next) => onAuthStateChanged(auth, next);
export const rapikanEmail = (teks) => teks.trim().toLowerCase();
export const emailSaya = () => auth?.currentUser?.email ?? '';

// HP diingat sampai 7 hari sejak login, setelah itu diminta masuk lagi.
// Email terakhir disimpan supaya tidak perlu diketik ulang. Password tidak pernah disimpan aplikasi.
const KUNCI_MASUK = 'murni-hr-masuk', KUNCI_EMAIL = 'murni-hr-email', UMUR_LOGIN = 7 * 864e5;
export const emailTerakhir = () => localStorage.getItem(KUNCI_EMAIL) ?? '';
export const masuk = async (email, sandi) => {
    // Dicatat sebelum login, karena layar langsung memeriksa umur login begitu akun masuk
    localStorage.setItem(KUNCI_MASUK, String(Date.now()));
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
export const kirimLinkSandi = async (email, a = auth) => {
    try {
        await sendPasswordResetEmail(a, rapikanEmail(email), { url: location.origin + location.pathname });
    } catch (error) {
        if (error.code !== 'auth/unauthorized-continue-uri') throw error;
        await sendPasswordResetEmail(a, rapikanEmail(email));
    }
};

// Sesi terpisah, supaya membuat akun orang lain tidak mengeluarkan HR dari akunnya.
// Password awal acak dan tidak pernah dipakai: pemilik akun membuat passwordnya sendiri lewat email.
// Kalau internet putus sesudah akunnya jadi, percobaan berikutnya memakai akun itu, bukan ditolak karena emailnya sudah terdaftar.
const KUNCI_LOGIN_BARU = 'murni-hr-login-baru';
const loginBaru = () => JSON.parse(localStorage.getItem(KUNCI_LOGIN_BARU) ?? '{}');
export const buatLogin = async (alamat) => {
    const email = rapikanEmail(alamat), tertunda = loginBaru()[email];
    if (tertunda) {
        await kirimLinkSandi(email);
        return tertunda;
    }
    const appLain = initializeApp(firebaseConfig, `buat-login-${Date.now()}`);
    try {
        const authLain = getAuth(appLain);
        authLain.languageCode = 'id';
        const acak = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(24))));
        const { user } = await createUserWithEmailAndPassword(authLain, email, acak);
        localStorage.setItem(KUNCI_LOGIN_BARU, JSON.stringify({ ...loginBaru(), [email]: user.uid }));
        await kirimLinkSandi(email, authLain);
        return user.uid;
    } finally {
        await deleteApp(appLain);
    }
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
    'unavailable': 'Tidak ada internet. Cek sinyal, lalu coba lagi.',
    'permission-denied': 'Ditolak database. Muat ulang halaman, lalu coba lagi.',
};
export const pesanGagal = (error) => {
    if (PESAN[error.code]) return PESAN[error.code];
    // Error biasa tanpa kode berisi pesan yang memang ditulis untuk pengguna
    if (error.constructor === Error && !error.code) return error.message;
    console.error(error);
    return `Gagal karena masalah di aplikasi (${error.code ?? error.name}). Muat ulang halaman, lalu coba lagi.`;
};
