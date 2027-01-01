import { initializeApp } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-app.js";
import { getAuth, onAuthStateChanged, signInWithEmailAndPassword, sendPasswordResetEmail, signOut } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-auth.js";
// KITA MENAMBAHKAN getDoc & setDoc DI BARIS BAWAH INI
import { getFirestore, doc, collection, setDoc, updateDoc, deleteDoc, addDoc, onSnapshot, getDoc } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";

const firebaseConfig = {
    apiKey: "AIzaSyCRH_6JZoRvKRgbEU_WNNtSOFZ2d83kfys",
    authDomain: "bebek-emas.firebaseapp.com",
    projectId: "bebek-emas",
    storageBucket: "bebek-emas.firebasestorage.app",
    messagingSenderId: "50335358089",
    appId: "1:50335358089:web:4cdae41ba35803c5f53a58"
};

const app = initializeApp(firebaseConfig);
const db = getFirestore(app);
const auth = getAuth(app);

// Path POS (Sinkronisasi Laporan POS)
const posAppId = 'bebek-emas-pos-v3';
// Keuangan tiap usaha punya koleksi sendiri. Pawon tanpa awalan karena datanya sudah ada sejak awal.
let awalanUsaha = null;
const pakaiUsaha = (kode) => { awalanUsaha = kode === 'pawon' ? '' : `${kode}_`; };
const namaKoleksi = (colName) => {
    if (!colName.startsWith('finance_')) return colName;
    if (awalanUsaha === null) throw new Error('Usaha belum dipilih.');
    return awalanUsaha + colName;
};
const getPosCol = (colName) => collection(db, 'artifacts', posAppId, 'public', 'data', namaKoleksi(colName));
const getPosDoc = (colName, docId) => doc(db, 'artifacts', posAppId, 'public', 'data', namaKoleksi(colName), docId);

// Export (bagikan) fungsi Firebase agar bisa dipakai oleh file app.js
export { auth, db, onAuthStateChanged, signInWithEmailAndPassword, sendPasswordResetEmail, signOut, onSnapshot, pakaiUsaha, getPosCol, getPosDoc, updateDoc, addDoc, deleteDoc, getDoc, setDoc };