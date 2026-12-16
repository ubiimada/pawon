// Satu-satunya file yang berbicara dengan Firebase. Waktu dari database selalu diubah menjadi milidetik.
import { deleteApp, initializeApp } from 'https://www.gstatic.com/firebasejs/11.6.1/firebase-app.js';
import { EmailAuthProvider, createUserWithEmailAndPassword, getAuth, onAuthStateChanged, reauthenticateWithCredential, signInWithEmailAndPassword, signOut, updatePassword } from 'https://www.gstatic.com/firebasejs/11.6.1/firebase-auth.js';
import { Timestamp, collection, doc, getDoc, getDocs, getFirestore, query, serverTimestamp, where, writeBatch } from 'https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js';
import { firebaseConfig } from './firebase-config.js?v=d36a23fc';

export const tersambung = Boolean(firebaseConfig);
const app = tersambung && initializeApp(firebaseConfig);
const auth = app && getAuth(app);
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
export const simpan = (...langkah) => {
    const batch = writeBatch(db);
    for (const [koleksi, id, data, cara] of langkah) {
        const ref = doc(db, koleksi, id);
        if (data === null) batch.delete(ref);
        else batch.set(ref, data, cara === 'bidang' ? { mergeFields: Object.keys(data) } : { merge: cara !== 'ganti' });
    }
    return batch.commit();
};

// Firebase perlu email, jadi nomor HP diubah menjadi alamat yang tidak pernah bisa menerima surat.
// Angka urut naik setiap PIN dibuat ulang, karena aplikasi tidak bisa mengganti PIN akun orang lain.
export const rapikanHp = (teks) => teks.replace(/\D/g, '').replace(/^62/, '0');
const emailHp = (hp, ke) => `${hp}.${ke}@karyawan.murni.invalid`;

export const pantauLogin = (next) => onAuthStateChanged(auth, next);
export const keluar = () => signOut(auth);

export const masuk = async (nama, sandi) => {
    let email = nama.trim();
    if (!email.includes('@')) {
        const hp = rapikanHp(email);
        const terdaftar = hp && await ambil('nomor_hp', hp);
        if (!terdaftar) throw Object.assign(new Error('Nomor belum terdaftar'), { code: 'auth/invalid-credential' });
        email = emailHp(hp, terdaftar.ke);
    }
    await signInWithEmailAndPassword(auth, email, sandi);
};

export const gantiSandi = async (lama, baru) => {
    await reauthenticateWithCredential(auth.currentUser, EmailAuthProvider.credential(auth.currentUser.email, lama));
    await updatePassword(auth.currentUser, baru);
};

// Sesi terpisah, supaya membuat akun karyawan tidak mengeluarkan HR dari akunnya.
export const buatLogin = async (hp, pin) => {
    const appLain = initializeApp(firebaseConfig, `buat-login-${Date.now()}`);
    try {
        let ke = (await ambil('nomor_hp', hp))?.ke ?? 0;
        for (;;) {
            ke++;
            try {
                const { user } = await createUserWithEmailAndPassword(getAuth(appLain), emailHp(hp, ke), pin);
                return { uid: user.uid, ke };
            } catch (error) {
                // Sisa percobaan yang terputus sebelum datanya tersimpan
                if (error.code !== 'auth/email-already-in-use' || ke > 50) throw error;
            }
        }
    } finally {
        await deleteApp(appLain);
    }
};

const PESAN = {
    'auth/invalid-credential': 'Nomor HP, email, PIN, atau password salah.',
    'auth/wrong-password': 'PIN lama salah.',
    'auth/too-many-requests': 'Terlalu banyak percobaan. Tunggu beberapa menit, lalu coba lagi.',
    'auth/network-request-failed': 'Tidak ada internet. Cek sinyal, lalu coba lagi.',
    'auth/weak-password': 'PIN minimal 6 angka.',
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
