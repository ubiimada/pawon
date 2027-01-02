import { initializeFirestore, persistentLocalCache, persistentMultipleTabManager, waitForPendingWrites, terminate, clearIndexedDbPersistence, writeBatch, increment, doc, onSnapshot, collection, getDoc, getDocs, query, where } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";
import { initializeApp } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-app.js";
import { getAuth, onAuthStateChanged, signInAnonymously, signInWithEmailAndPassword, setPersistence, browserSessionPersistence, sendPasswordResetEmail, signOut } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-auth.js";

const appId = 'bebek-emas-pos-v3'; 

const firebaseConfig = {
    apiKey: "AIzaSyCRH_6JZoRvKRgbEU_WNNtSOFZ2d83kfys",
    authDomain: "bebek-emas.firebaseapp.com",
    projectId: "bebek-emas",
    storageBucket: "bebek-emas.firebasestorage.app",
    messagingSenderId: "50335358089",
    appId: "1:50335358089:web:4cdae41ba35803c5f53a58"
};

// Staf memakai sesi perangkat, yang diaktifkan manager sekali. Manager punya sesi sendiri,
// jadi masuk sebagai manager tidak menghapus aktivasi perangkatnya.
const buatSesi = (nama) => {
    const app = initializeApp(firebaseConfig, nama);
    // Data disimpan juga di perangkat, jadi transaksi saat internet putus tetap terkirim nanti
    return { auth: getAuth(app), db: initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) }) };
};
const sesiPerangkat = buatSesi('perangkat');
const sesiManager = buatSesi('manager');
let { auth, db } = sesiPerangkat; // Sesi yang sedang dipakai

const getColRef = (colName) => collection(db, 'artifacts', appId, 'public', 'data', colName);
const getDocRef = (colName, docId) => doc(db, 'artifacts', appId, 'public', 'data', colName, docId);

let currentUser = null;
let menusDB = [], stocksDB = [], transactionsDB = [], expensesDB = [], mutasiDB = [], closeRegistersDB = [], savedBillsDB = [], requestsDB = [], trashedBillsDB = [];
let cart = [], tipeOrder = 'DineIn', isCloudReady = false;
let discountInfo = { type: '%', value: 0, amount: 0 }; 
let subtotalCart = 0;
let activeKategoriKasir = 'ALL';
let mutasiDraftHariIni = [];

window.thermalPrinter = null; 
window.lastPrintedPayload = null;
window.mutasiDrafts = JSON.parse(localStorage.getItem('mutasiDrafts')) || {};

// UTILITIES
const esc = (teks) => String(teks ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const formatIDR = (num) => "Rp " + (parseFloat(num) || 0).toLocaleString('id-ID');
const formatRataIDR = (num) => formatIDR(Math.round(num)); // Rata-rata tidak perlu pecahan rupiah
const formatTgl = (ymd) => String(ymd || '').split('-').reverse().join('/');
const NAMA_DIVISI = { koki: 'Koki', barista: 'Barista', waiter: 'Waiter', staff_dapur: 'Staff Dapur' };
const namaDivisi = (role) => NAMA_DIVISI[role] || esc(role);
// Angka ringkasan berhitung ke nilai barunya. Jaring pengaman memastikan angka akhirnya selalu tepat.
const angkaNaik = (id, nilai, format = formatIDR) => {
    const el = document.getElementById(id);
    if (!el) return;
    if (el._nilai === nilai) return;
    clearTimeout(el._selesai);
    const dari = el._nilai ?? 0;
    el._nilai = nilai;
    if (dari === nilai || document.hidden || matchMedia('(prefers-reduced-motion: reduce)').matches) { el.innerText = format(nilai); return; }
    const mulai = performance.now();
    const langkah = (t) => {
        if (el._nilai !== nilai) return;
        const p = Math.min(1, Math.max(0, (t - mulai) / 600));
        el.innerText = format(p === 1 ? nilai : Math.round(dari + (nilai - dari) * (1 - (1 - p) ** 3)));
        if (p < 1) requestAnimationFrame(langkah);
    };
    requestAnimationFrame(langkah);
    el._selesai = setTimeout(() => { el.innerText = format(nilai); }, 700);
};

// Kartu yang bisa ditekan juga bisa dibuka lewat keyboard
document.addEventListener('keydown', (e) => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[role="button"]')) { e.preventDefault(); e.target.click(); }
});

const namaKategori = (k) => k.charAt(0).toUpperCase() + k.slice(1).toLowerCase();
const barisKosong = (kolom, pesan) => `<tr><td colspan="${kolom}" class="p-8 text-center text-sm text-slate-600 font-medium">${pesan}</td></tr>`;
const formatIDRPlain = (num) => (parseFloat(num) || 0).toLocaleString('id-ID');
// Item hasil gabung nota bernama "Menu (Dr: Tamu)". Stok dan rekap memakai nama menu aslinya.
const namaMenuAsli = (nama) => nama.split(' (Dr:')[0].trim();
const formatDec = (num) => { const n = Number(num); return Number.isFinite(n) ? Math.round(n * 100) / 100 : 0; };
const katAtas = (m) => String(m?.kategori || 'LAINNYA').toUpperCase();
const jamDariWaktu = (waktu) => String(waktu || '').substring(11, 16);
const getTodayYMD = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().split('T')[0]; };
const getYMDLalu = (hari) => { const d = new Date(); d.setDate(d.getDate() - hari); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().split('T')[0]; };
const ymdLokal = (waktu) => { const d = new Date(waktu); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().split('T')[0]; };
const geserTanggal = (ymd, hari) => { const d = new Date(ymd + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + hari); return d.toISOString().split('T')[0]; };
const getTimestampStr = () => { const d = new Date(); return `${d.getDate().toString().padStart(2,'0')}/${(d.getMonth()+1).toString().padStart(2,'0')}/${d.getFullYear()} ${d.getHours().toString().padStart(2,'0')}:${d.getMinutes().toString().padStart(2,'0')}`; };

window.getCleanNumber = (val) => { 
    if (!val) return 0; 
    if (typeof val === 'number') return val; 
    return parseFloat(val.toString().replace(/\./g, '')) || 0; 
};

window.formatNumberInput = (el) => { 
    let val = el.value.replace(/[^0-9]/g, ''); 
    if (val !== '') el.value = parseInt(val, 10).toLocaleString('id-ID'); 
    else el.value = ''; 
};

let loadingTimer = null;
window.showLoading = (msg) => { 
    clearTimeout(loadingTimer);
    document.getElementById('loadingText').innerText = msg || 'Memproses...'; 
    const ov = document.getElementById('loadingOverlay'); 
    ov.classList.remove('hidden'); 
    loadingTimer = setTimeout(() => ov.classList.remove('opacity-0'), 10); 
};

window.hideLoading = () => { 
    clearTimeout(loadingTimer);
    const ov = document.getElementById('loadingOverlay'); 
    ov.classList.add('opacity-0'); 
    loadingTimer = setTimeout(() => ov.classList.add('hidden'), 300); 
};

let toastTimer = null;
window.showToast = (msg, type = 'info') => { 
    clearTimeout(toastTimer);
    const toast = document.getElementById('toast');
    const icon = document.getElementById('toastIcon');
    document.getElementById('toastMsg').innerText = msg;
    const isErr = type === 'error';
    if (icon) icon.className = `fas ${isErr ? 'fa-exclamation-circle' : type === 'info' ? 'fa-info-circle' : 'fa-check-circle'} text-lg shrink-0`;
    toast.className = `fixed top-4 right-4 left-4 sm:left-auto sm:max-w-md z-[130] px-4 py-3 rounded-xl shadow-2xl text-sm font-semibold flex items-center space-x-3 text-white ${isErr ? 'bg-rose-700' : 'bg-emerald-700'}`;
    toast.style.animation = 'none';
    void toast.offsetWidth; // Picu ulang animasi turun saat toast muncul beruntun
    toast.style.animation = '';
    toastTimer = setTimeout(() => toast.classList.add('hidden'), isErr ? 6000 : 3500); 
};

// Tutup modal lewat tombol Escape atau klik area gelap di luar kotak dialog
const MODAL_DAPAT_DITUTUP = ['modalSplitBill', 'modalBayar', 'modalCash', 'modalMixPay', 'modalDiskon', 'modalParkBill', 'modalMenu', 'modalStok', 'modalDetailTbManager', 'modalEditTbManager', 'modalEditMutasiManager', 'modalStruk', 'modalExcelLaporanStok', 'modalExcelTb', 'modalGantiKasir', 'modalKirim', 'customModal'];
const tutupModalAtas = (el) => {
    if (!el || sedangMengirim) return;
    if (el.id === 'customModal') return window.closeModal?.();
    if (el.id === 'modalSplitBill') return window.closeSplitModal?.();
    if (el.id === 'modalBayar') return window.tutupBayar?.();
    if (el.id === 'modalCash') return window.tutupBayarCash?.();
    if (el.id === 'modalDiskon') return window.closeDiscountModal?.();
    if (el.id === 'modalParkBill') return window.closeParkModal?.();
    if (el.id === 'modalMenu') return window.closeModalMenu?.();
    if (el.id === 'modalStok') return window.closeModalStok?.();
    if (el.id === 'modalGantiKasir') return window.tutupGantiKasir?.();
    if (el.id === 'modalKirim') return window.tutupModalKirim?.();
    el.classList.add('hidden');
};
document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    const terbuka = [...MODAL_DAPAT_DITUTUP].reverse().map(id => document.getElementById(id)).find(el => el && !el.classList.contains('hidden'));
    if (terbuka) { e.preventDefault(); tutupModalAtas(terbuka); }
});
document.addEventListener('click', (e) => {
    if (MODAL_DAPAT_DITUTUP.includes(e.target?.id) && !e.target.classList.contains('hidden')) tutupModalAtas(e.target);
});

// Semua perubahan data lewat sini: satu batch tersimpan utuh atau tidak sama sekali.
// Saat offline, Firestore menyimpannya di perangkat dan mengirimnya begitu internet kembali.
let sedangMengirim = false; // Tombol yang tertekan dua kali tidak boleh menyimpan dua kali
let serverLambat = false; // Setelah sekali tidak dijawab, kiriman berikutnya tidak ditunggu lama
async function kirim(pesanProses, pesanBerhasil, isi, { senyap = false } = {}) {
    if (sedangMengirim) return false;
    if (!auth.currentUser) { showToast("Sesi berakhir. Muat ulang, lalu masuk lagi.", "error"); return false; }
    sedangMengirim = true;
    showLoading(pesanProses);
    let masihMenunggu = true;
    try {
        const batch = writeBatch(db);
        isi(batch);
        const commit = batch.commit();
        commit.then(() => { serverLambat = false; }, err => {
            if (masihMenunggu) return;
            console.error(err);
            window.showModal("Data gagal terkirim", `"${pesanBerhasil}" ditolak server. Periksa kembali datanya, lalu hubungi manager.`, () => {});
        });
        const batasTunggu = new Promise(selesai => setTimeout(() => selesai('lokal'), navigator.onLine && !serverLambat ? 4000 : 300));
        const hasil = await Promise.race([commit.then(() => 'server'), batasTunggu]);
        if (hasil === 'lokal') serverLambat = true;
        if (!senyap) showToast(hasil === 'server' ? pesanBerhasil : `${pesanBerhasil} Disimpan di perangkat, dikirim saat internet kembali.`);
        return true;
    } catch (err) {
        console.error(err);
        showToast(err.code === 'permission-denied' ? "Ditolak. Akun ini tidak punya akses untuk itu." : "Gagal menyimpan. Coba lagi.", "error");
        return false;
    } finally {
        sedangMengirim = false;
        masihMenunggu = false;
        hideLoading();
    }
}

const daftarMenuTerkait = (stok) => (stok.menuTerkait || '').split(',').map(m => m.trim()).filter(Boolean);

const hitungPerMenu = (items) => items.reduce((jumlah, c) => {
    const nama = namaMenuAsli(c.nama).toLowerCase();
    jumlah[nama] = (jumlah[nama] || 0) + c.qty;
    return jumlah;
}, {});

// increment() dihitung di server, jadi dua perangkat tidak saling menimpa angka stok
const geserStok = (batch, stok, selisih) => {
    if (!selisih) return;
    const baru = typeof stok.stokSaatIni === 'number' ? increment(formatDec(selisih)) : formatDec((parseFloat(stok.stokSaatIni) || 0) + selisih);
    batch.set(getDocRef('stocks', stok.id), { stokSaatIni: baru }, { merge: true });
};

// Kalau sudah ada hitungan fisik yang lebih baru, stok mengikuti hitungan itu dan tidak digeser mutasi lama
const adaHitunganLebihBaru = (idStok, tanggal) => mutasiDB.some(x => x.idStok === idStok && x.tanggal > tanggal);

// Stok yang kembali dikurangi stok yang terpakai
const sesuaikanStok = (batch, itemKembali, itemTerpakai) => {
    const kembali = hitungPerMenu(itemKembali), terpakai = hitungPerMenu(itemTerpakai);
    stocksDB.forEach(stok => {
        const menus = new Set(daftarMenuTerkait(stok).map(m => m.toLowerCase()));
        let selisih = 0;
        menus.forEach(m => { selisih += (kembali[m] || 0) - (terpakai[m] || 0); });
        geserStok(batch, stok, selisih);
    });
};

// Setelah tutup buku dikunci, perubahan nota dan pengeluaran akan membuat laporannya tidak cocok
const bukuTerkunci = (tanggal) => {
    const buku = cariTutupBuku(tanggal);
    return currentUser.role === 'kasir' && Boolean(buku) && !buku.isUnlocked;
};
const tolakBukuTerkunci = (tanggal) => {
    if (!bukuTerkunci(tanggal)) return false;
    showToast("Tutup buku tanggal ini sudah dikunci. Minta manager membuka kuncinya dulu.", "error");
    return true;
};

window.showModal = (title, body, onConfirm) => { 
    document.getElementById('modalTitle').innerText = title; 
    document.getElementById('modalBody').innerText = body; 
    const btnConfirm = document.getElementById('modalBtnConfirm'); 
    const newBtn = btnConfirm.cloneNode(true); 
    btnConfirm.parentNode.replaceChild(newBtn, btnConfirm); 
    newBtn.onclick = async () => { window.closeModal(); await onConfirm(); }; 
    document.getElementById('customModal').classList.remove('hidden'); 
};
window.closeModal = () => document.getElementById('customModal').classList.add('hidden');

// KIRIM DATA YANG AKAN DIKUNCI
// Perangkat dipakai bergantian, jadi nama pengisi selalu diminta dan tidak diisi otomatis
let lanjutKirim = null;
const bacaNamaPengisi = (role = currentUser.role) => { try { return JSON.parse(localStorage.getItem('namaPengisi'))?.[role] || []; } catch { return []; } };
const simpanNamaPengisi = (role, daftar) => {
    let semua = {};
    try { semua = JSON.parse(localStorage.getItem('namaPengisi')) || {}; } catch { /* Daftar rusak dibuat ulang */ }
    localStorage.setItem('namaPengisi', JSON.stringify({ ...semua, [role]: daftar.slice(0, 6) }));
};
const namaSama = (a, b) => a.toLowerCase() === b.toLowerCase();
const ingatNama = (role, nama) => simpanNamaPengisi(role, [nama, ...bacaNamaPengisi(role).filter(n => !namaSama(n, nama))]);
// Hasilnya kosong kalau yang diketik belum berupa nama
const rapikanNama = (teks) => {
    const nama = teks.replace(/[<>&"]/g, '').replace(/\s+/g, ' ').trim();
    return /\p{L}.*\p{L}/u.test(nama) ? nama : '';
};

const tampilkanGalatNama = (pesan = '') => {
    document.getElementById('galatNamaPengisi').innerText = pesan;
    document.getElementById('galatNamaPengisi').classList.toggle('hidden', !pesan);
};

window.bukaModalKirim = ({ judul, peringatan, ringkasan, onKirim }) => {
    lanjutKirim = onKirim;
    document.getElementById('kirimJudul').innerText = judul;
    document.getElementById('kirimPeringatan').innerText = peringatan;
    document.getElementById('kirimRingkasan').innerHTML = ringkasan.map(([label, nilai, warna = 'text-slate-900']) => `<div class="flex justify-between gap-3"><dt class="text-slate-600">${esc(label)}</dt><dd class="font-bold text-right ${warna}">${esc(nilai)}</dd></div>`).join('');
    document.getElementById('namaPengisi').value = '';
    tampilkanGalatNama();
    const nama = bacaNamaPengisi().sort((a, b) => (b === currentUser.nama) - (a === currentUser.nama)); // Kasir yang sedang jaga di depan
    document.getElementById('pilihanNama').innerHTML = nama.map(n => `<button type="button" onclick="pilihNamaPengisi(this.innerText)" class="px-4 min-h-[44px] bg-slate-100 hover:bg-slate-200 text-slate-800 text-sm font-semibold rounded-xl transition">${esc(n)}</button>`).join('');
    document.getElementById('pilihanNama').classList.toggle('hidden', nama.length === 0);
    document.getElementById('modalKirim').classList.remove('hidden');
};
window.tutupModalKirim = () => { lanjutKirim = null; document.getElementById('modalKirim').classList.add('hidden'); };
window.pilihNamaPengisi = (nama) => { document.getElementById('namaPengisi').value = nama; tampilkanGalatNama(); };

window.kirimDenganNama = async (event) => {
    event.preventDefault();
    const nama = rapikanNama(document.getElementById('namaPengisi').value);
    if (!nama) {
        tampilkanGalatNama("Isi nama orang yang mengisi data ini.");
        return document.getElementById('namaPengisi').focus();
    }
    const lanjut = lanjutKirim;
    if (!lanjut) return;
    ingatNama(currentUser.role, nama);
    window.tutupModalKirim();
    await lanjut(nama);
};

// NAMA KASIR
// Satu perangkat kasir dipakai bergantian. Nama yang dipilih dicatat di nota, struk, pengeluaran, dan pembatalan,
// dan tetap dipakai sampai diganti lewat tombol di bar atas.
const KUNCI_KASIR = 'kasirAktif';
const namaKasirAktif = () => localStorage.getItem(KUNCI_KASIR) || '';

const tampilkanKasirAktif = () => {
    const kasir = currentUser.role === 'kasir';
    document.getElementById('btnGantiKasir').classList.toggle('hidden', !kasir);
    document.getElementById('btnGantiKasir').classList.toggle('flex', kasir);
    document.getElementById('labelUserRole').innerText = kasir ? 'Kasir' : currentUser.role === 'admin' ? `${currentUser.nama} (Manager)` : currentUser.nama;
    document.getElementById('namaKasirAktif').innerText = namaKasirAktif() || 'Pilih nama';
};

const gambarDaftarKasir = () => {
    const daftar = bacaNamaPengisi('kasir'), aktif = namaKasirAktif();
    document.getElementById('daftarKasir').innerHTML = daftar.map((n, i) => n === aktif
        ? `<div class="flex items-center justify-between gap-3 px-4 min-h-[52px] rounded-xl border-2 border-amber-500 bg-amber-50"><span class="min-w-0 break-words text-base font-bold text-slate-900">${esc(n)}</span><span class="shrink-0 text-sm font-semibold text-amber-900"><i class="fas fa-check mr-1.5" aria-hidden="true"></i>Sedang jaga</span></div>`
        : `<div class="flex items-stretch rounded-xl border-2 border-slate-200"><button type="button" onclick="pilihKasir(${i})" class="flex-1 min-w-0 px-4 min-h-[52px] text-left break-words text-base font-semibold text-slate-900 hover:bg-slate-50 rounded-l-xl transition">${esc(n)}</button><button type="button" onclick="hapusNamaKasir(${i})" aria-label="Hapus ${esc(n)} dari daftar" class="w-12 shrink-0 text-slate-500 hover:text-rose-600 transition"><i class="fas fa-times"></i></button></div>`).join('');
};
const tampilkanGalatKasir = (pesan = '') => {
    document.getElementById('galatKasir').innerText = pesan;
    document.getElementById('galatKasir').classList.toggle('hidden', !pesan);
};
window.bukaGantiKasir = () => {
    // Nama yang sudah dipakai tetap muncul walau daftarnya pernah terhapus
    if (namaKasirAktif() && !bacaNamaPengisi('kasir').includes(namaKasirAktif())) ingatNama('kasir', namaKasirAktif());
    document.getElementById('namaKasirBaru').value = '';
    tampilkanGalatKasir();
    gambarDaftarKasir();
    document.getElementById('modalGantiKasir').classList.remove('hidden');
};
window.tutupGantiKasir = () => document.getElementById('modalGantiKasir').classList.add('hidden');
const pakaiKasir = (nama) => {
    localStorage.setItem(KUNCI_KASIR, nama);
    currentUser.nama = nama;
    tampilkanKasirAktif();
    window.tutupGantiKasir();
    showToast(`Kasir sekarang ${nama}.`);
};
window.pilihKasir = (index) => pakaiKasir(bacaNamaPengisi('kasir')[index]);
window.hapusNamaKasir = (index) => {
    simpanNamaPengisi('kasir', bacaNamaPengisi('kasir').filter((_, i) => i !== index));
    gambarDaftarKasir();
};
window.tambahKasir = (event) => {
    event.preventDefault();
    const nama = rapikanNama(document.getElementById('namaKasirBaru').value);
    if (!nama) {
        tampilkanGalatKasir("Isi nama kasirnya dulu.");
        return document.getElementById('namaKasirBaru').focus();
    }
    ingatNama('kasir', nama);
    pakaiKasir(nama);
};

// PRINTER & BLUETOOTH
const resetTombolPrinter = () => {
    window.thermalPrinter = null;
    const btn = document.getElementById('btnPrinterStatus');
    if (!btn) return;
    btn.innerHTML = `<i class="fas fa-print"></i><span class="hidden sm:inline">PRINTER</span>`;
    btn.classList.replace('bg-emerald-500/20', 'bg-white/10');
    btn.classList.replace('text-emerald-400', 'text-slate-200');
    btn.classList.replace('border-emerald-500/50', 'border-white/15');
};
window.connectPrinter = async () => {
    try {
        if (!navigator.bluetooth) return showToast("Browser tidak dukung Web Bluetooth", "error");
        const device = await navigator.bluetooth.requestDevice({ acceptAllDevices: true, optionalServices: ['000018f0-0000-1000-8000-00805f9b34fb', 'e7810a71-73ae-499d-8c15-faa9aef0c3f2'] });
        device.addEventListener('gattserverdisconnected', () => {
            resetTombolPrinter();
            showToast("Printer terputus.", "error");
        });
        const server = await device.gatt.connect(); 
        window.thermalPrinter = server; 
        showToast("Printer " + device.name + " terhubung!", "success");
        const btn = document.getElementById('btnPrinterStatus'); 
        btn.innerHTML = `<i class="fas fa-print"></i><span class="hidden sm:inline ml-1">PRINTER AKTIF</span>`; 
        btn.classList.replace('bg-white/10', 'bg-emerald-500/20'); 
        btn.classList.replace('text-slate-200', 'text-emerald-400'); 
        btn.classList.replace('border-white/15', 'border-emerald-500/50');
    } catch (err) { 
        console.error(err); 
        showToast("Batal hubungkan printer.", "error"); 
    }
};

window.kirimNotaWA = () => {
    let noWa = document.getElementById('inputWaNota').value.trim();
    if(!noWa) return showToast("Masukkan nomor WA pelanggan!", "error");
    
    // Buang spasi, strip, dan tanda +, lalu ubah awalan 0 menjadi kode negara 62
    noWa = noWa.replace(/\D/g, '');
    if(noWa.startsWith('0')) noWa = '62' + noWa.substring(1);
    else if(!noWa.startsWith('62')) noWa = '62' + noWa;
    if(noWa.length < 10) return showToast("Nomor WA kurang lengkap.", "error");

    const p = window.lastPrintedPayload;
    if(!p) return showToast("Data nota tidak ditemukan!", "error");

    // ==========================================
    // AREA EDIT TEKS WHATSAPP
    // ==========================================
    // Gunakan tanda bintang (*) untuk membuat teks TebaL (Bold) di WA
    // Gunakan kode \n untuk Enter (Pindah ke baris baru bawahnya)
    
    let text = `*PAWON NUSANTARA*\n`;
    text += `Jl. ST Aminuddin | 0821 5431 6995\n`;
    text += `--------------------------------\n`;
    
    // Detail Informasi Nota
    text += `Nota: #${p.noNota} | Kasir: ${p.kasir}\n`;
    text += `Cust: ${p.customer} / Meja: ${p.meja}\n`;
    text += `Waktu: ${p.waktu}\n`;
    text += `--------------------------------\n`;
    
    // Daftar Pesanan (Jangan ubah bagian ini agar harga otomatis)
    p.cart.forEach(c => {
        let harga = p.tipeOrder === 'DineIn' ? c.hargaDineIn : c.hargaGojek;
        text += `▪ ${c.nama} (x${c.qty})\n   Rp ${formatIDRPlain(harga * c.qty)}\n`;
    });
    
    text += `--------------------------------\n`;
    text += `Subtotal : Rp ${formatIDRPlain(p.subtotal)}\n`;
    if(p.diskonRp > 0) text += `Diskon   : - Rp ${formatIDRPlain(p.diskonRp)}\n`;
    if(p.dpRp > 0) text += `DP (Lunas): - Rp ${formatIDRPlain(p.dpRp)}\n`;
    
    let totalAkhir = p.total !== undefined ? p.total : (p.subtotal - p.diskonRp - (p.dpRp||0));
    text += `*${p.dpRp > 0 ? 'SISA BAYAR' : 'TOTAL'} : Rp ${formatIDRPlain(totalAkhir)}*\n`;
    text += `Tipe Order: ${p.tipeOrder}\n`;
    
    if(p.pembayaran === 'MIX') {
        text += `Metode   : MIX PAY\n(Cash: Rp ${formatIDRPlain(p.mixCash)} | TF: Rp ${formatIDRPlain(p.mixTf)})\n`;
    } else {
        text += `Metode   : ${p.pembayaran}\n`;
    }
    if (p.kembalian > 0) text += `Diterima : Rp ${formatIDRPlain(p.uangDiterima)}\nKembali  : Rp ${formatIDRPlain(p.kembalian)}\n`;
    text += `--------------------------------\n\n`; // \n ganda untuk spasi extra
    
    // Teks Bawah (Footer / Ucapan Terima Kasih)
    text += `Terima kasih atas kunjungan Anda!\n`;
    text += `Jangan lupa follow IG kami *@rmpawonnusantara* untuk promo menarik lainnya.`;
    
    // ==========================================

    // Eksekusi buka tab baru ke WhatsApp
    const url = `https://wa.me/${noWa}?text=${encodeURIComponent(text)}`;
    window.open(url, '_blank');
    document.getElementById('inputWaNota').value = ''; // Reset form
};

window.printReceiptAction = async () => {
    if (window.thermalPrinter && window.thermalPrinter.connected && window.lastPrintedPayload) {
        try {
            showToast("Mencetak...", "info"); 
            const services = await window.thermalPrinter.getPrimaryServices();
            if (services.length > 0) {
                const service = services[0]; 
                const characteristics = await service.getCharacteristics();
                if (characteristics.length > 0) {
                    const char = characteristics.find(c => c.properties.write || c.properties.writeWithoutResponse) || characteristics[0];
                    let enc = new TextEncoder(); 
                    let p = window.lastPrintedPayload; 
                    let escpos = [0x1B, 0x40, 0x1B, 0x61, 0x01]; 
                    
                    escpos.push(...enc.encode("PAWON NUSANTARA\nJl. ST Aminuddin\n0821 5431 6995\n")); 
                    escpos.push(...enc.encode(p.waktu + "\n"));
                    escpos.push(0x1B, 0x61, 0x00); 
                    escpos.push(...enc.encode("-".repeat(32) + "\n"));
                    escpos.push(...enc.encode("Nota: #" + p.noNota + "  Kasir: " + p.kasir + "\n")); 
                    escpos.push(...enc.encode("Cust: " + p.customer + "/" + p.meja + "\n"));
                    escpos.push(...enc.encode("-".repeat(32) + "\n"));
                    
                    p.cart.forEach(c => { 
                        let harga = p.tipeOrder === 'DineIn' ? c.hargaDineIn : c.hargaGojek; 
                        escpos.push(...enc.encode(`${c.nama} x${c.qty}\n    ${formatIDRPlain(harga * c.qty)}\n`)); 
                    });
                    
                    escpos.push(...enc.encode("-".repeat(32) + "\n"));
                    escpos.push(...enc.encode(`Subtotal: ${formatIDRPlain(p.subtotal)}\n`)); 
                    escpos.push(...enc.encode(`Diskon  : -${formatIDRPlain(p.diskonRp)}\n`));
                    if (p.dpRp > 0) escpos.push(...enc.encode(`DP(Lunas): -${formatIDRPlain(p.dpRp)}\n`));
                    
                    let totalCetak = p.total !== undefined ? p.total : (p.subtotal - p.diskonRp - (p.dpRp||0));
                    escpos.push(...enc.encode(`TOTAL   : ${formatIDRPlain(totalCetak)}\n`));
                    escpos.push(...enc.encode(`Tipe    : ${p.tipeOrder}\n`));
                    
                    if(p.pembayaran === 'MIX') {
                        escpos.push(...enc.encode(`Bayar   : MIX\nCASH    : ${formatIDRPlain(p.mixCash)}\nTF      : ${formatIDRPlain(p.mixTf)}\n`));
                    } else {
                        escpos.push(...enc.encode(`Bayar   : ${p.pembayaran}\n`));
                    }
                    if (p.kembalian > 0) escpos.push(...enc.encode(`Diterima: ${formatIDRPlain(p.uangDiterima)}\nKembali : ${formatIDRPlain(p.kembalian)}\n`));
                    
                    escpos.push(...enc.encode("-".repeat(32) + "\n")); 
                    escpos.push(0x1B, 0x61, 0x01); 
                    escpos.push(...enc.encode("TERIMA KASIH\n\n\n\n\n")); 

                    let data = new Uint8Array(escpos);
                    for (let i = 0; i < data.length; i += 20) { 
                        if (char.properties.writeWithoutResponse) await char.writeValueWithoutResponse(data.slice(i, i + 20)); 
                        else await char.writeValue(data.slice(i, i + 20)); 
                    }
                    showToast("Selesai mencetak!", "success"); 
                    return; 
                }
            }
        } catch(e) { 
            console.error("Print error:", e); 
            return showToast("Printer gagal mencetak. Sambungkan ulang printer, lalu coba lagi.", "error");
        }
    } 
    window.print();
};

window.cetakStrukPreview = (payload, baruDibayar = false) => {
    const berhasil = document.getElementById('strukBerhasil');
    berhasil.classList.toggle('hidden', !baruDibayar);
    berhasil.classList.toggle('flex', baruDibayar);
    document.getElementById('strukBerhasilJudul').innerText = payload.kembalian > 0 ? 'Kembalian' : 'Pembayaran tercatat';
    document.getElementById('strukBerhasilNilai').innerText = formatIDR(payload.kembalian > 0 ? payload.kembalian : payload.total);
    document.getElementById('strukWaktu').innerText = payload.waktu;
    document.getElementById('strukNota').innerText = "Nota: #" + payload.noNota;
    document.getElementById('strukKasir').innerText = "Kasir: " + payload.kasir;
    document.getElementById('strukCustomerDetail').innerText = payload.customer + " / " + payload.meja;
    
    let itemsHtml = '';
    payload.cart.forEach(c => {
        let harga = payload.tipeOrder === 'DineIn' ? c.hargaDineIn : c.hargaGojek;
        itemsHtml += `<div class="flex justify-between"><span>${esc(c.nama)} x${c.qty}</span><span>${formatIDRPlain(harga * c.qty)}</span></div>`;
    });
    document.getElementById('strukItems').innerHTML = itemsHtml;
    
    document.getElementById('strukSubtotal').innerText = formatIDRPlain(payload.subtotal);
    document.getElementById('strukDiskon').innerText = "- " + formatIDRPlain(payload.diskonRp);
    
    let totalCetak = payload.total !== undefined ? payload.total : (payload.subtotal - payload.diskonRp - (payload.dpRp||0));
    const potonganGojek = payload.tipeOrder === 'Gojek' ? Math.max(0, (payload.subtotal || 0) - (payload.diskonRp || 0) - (payload.dpRp || 0) - totalCetak) : 0;
    const gojekRow = document.getElementById('strukGojekRow');
    if (potonganGojek > 0) {
        gojekRow.classList.remove('hidden');
        document.getElementById('strukGojekFee').innerText = "- " + formatIDRPlain(potonganGojek);
    } else {
        gojekRow.classList.add('hidden');
    }
    
    const dpRow = document.getElementById('strukDpRow');
    if(payload.dpRp > 0) {
        dpRow.classList.remove('hidden');
        document.getElementById('strukDpVal').innerText = "- " + formatIDRPlain(payload.dpRp);
    } else {
        if(dpRow) dpRow.classList.add('hidden');
    }
    
    document.getElementById('strukTipe').innerText = payload.tipeOrder;
    document.getElementById('strukMetode').innerText = payload.pembayaran === 'MIX'
        ? `MIX (Cash ${formatIDRPlain(payload.mixCash || 0)}, TF ${formatIDRPlain(payload.mixTf || 0)})`
        : payload.pembayaran;
    
    document.getElementById('strukTotal').innerText = formatIDRPlain(totalCetak);
    
    document.getElementById('strukKembalianRow').classList.toggle('hidden', !(payload.kembalian > 0));
    document.getElementById('strukKembalian').innerText = `${formatIDRPlain(payload.uangDiterima)} / ${formatIDRPlain(payload.kembalian)}`;
    
    document.getElementById('modalStruk').classList.remove('hidden');
};

function getGojekFee(totalAfterDisc) {
    if (totalAfterDisc <= 0) return { fee: 0, finalTotal: 0 };
    const fee = Math.round((totalAfterDisc * 0.20) + 1000);
    return { fee: fee, finalTotal: Math.max(0, Math.floor((totalAfterDisc - fee) / 1000) * 1000) };
}

// INIT APP & SYNC
// Data yang dimuat tiap peran. firestore.rules harus mengizinkan perangkat membaca semuanya.
const KOLEKSI_DIVISI = ['menus', 'stocks', 'transactions', 'stock_mutations', 'requests'];
const KOLEKSI_PER_PERAN = {
    admin: ['menus', 'stocks', 'transactions', 'expenses', 'close_registers', 'stock_mutations', 'requests'],
    kasir: ['menus', 'stocks', 'transactions', 'expenses', 'close_registers', 'saved_bills', 'trashed_bills'],
    koki: KOLEKSI_DIVISI,
    barista: KOLEKSI_DIVISI,
    waiter: KOLEKSI_DIVISI,
    staff_dapur: KOLEKSI_DIVISI
};

const PERAN_STAF = { kasir: 'Kasir Utama', koki: 'Kepala Koki', barista: 'Barista', waiter: 'Waiter', staff_dapur: 'Staff Dapur' };
const KUNCI_PERAN = 'peranAktif'; // Bertahan saat halaman disegarkan, hilang saat aplikasi ditutup
let peranMenunggu = null; // Peran yang ditekan di perangkat yang belum aktif

const refStaf = (sesi, uid) => doc(sesi.db, 'artifacts', appId, 'public', 'data', 'staff', uid);
async function bacaStaf(sesi) {
    const snap = await getDoc(refStaf(sesi, sesi.auth.currentUser.uid));
    return snap.exists() ? snap.data() : null;
}

function tampilkanPesanMasuk(pesan = '') {
    document.getElementById('loginPesan').innerText = pesan;
    document.getElementById('loginPesan').classList.toggle('hidden', !pesan);
}

window.tampilkanPilihan = (pesan = '') => {
    peranMenunggu = null;
    document.getElementById('panelPeran').classList.remove('hidden');
    document.getElementById('formManager').classList.add('hidden');
    document.getElementById('viewLanding').classList.remove('hidden');
    tampilkanPesanMasuk(pesan);
    hideLoading();
};

// Dipakai untuk dua hal: manager masuk, dan manager mengaktifkan perangkat untuk staf
window.tampilkanFormManager = (peran = null) => {
    peranMenunggu = peran;
    document.getElementById('formManagerJudul').innerText = peran ? "Aktifkan perangkat ini" : "Masuk sebagai manager";
    document.getElementById('formManagerInfo').innerText = peran ? "Cukup sekali. Setelah aktif, staf tinggal memilih peran." : "";
    document.getElementById('barisNamaPerangkat').classList.toggle('hidden', !peran);
    document.getElementById('namaPerangkat').required = Boolean(peran);
    document.getElementById('btnLogin').innerText = peran ? "Aktifkan" : "Masuk";
    document.getElementById('panelPeran').classList.add('hidden');
    document.getElementById('formManager').classList.remove('hidden');
    document.getElementById('viewLanding').classList.remove('hidden');
    tampilkanPesanMasuk();
    hideLoading();
    document.getElementById(peran ? 'namaPerangkat' : 'loginEmail').focus();
};

function mulaiSesi(sesi, pengguna) {
    ({ auth, db } = sesi);
    currentUser = pengguna;
    sessionStorage.setItem(KUNCI_PERAN, pengguna.role);
    // Sesi berakhir saat aplikasi terbuka: muat ulang supaya data pengguna lama tidak tertinggal
    onAuthStateChanged(auth, user => { if (!user && !sedangKeluar) location.reload(); });
    setupRealtimeSync();
}

window.masukStaf = async (peran) => {
    showLoading("Membuka " + PERAN_STAF[peran] + "...");
    const akses = sesiPerangkat.auth;
    try {
        await akses.authStateReady();
        if (!akses.currentUser) await signInAnonymously(akses);
        const perangkat = await bacaStaf(sesiPerangkat);
        if (perangkat?.role !== 'perangkat' || perangkat.aktif !== true) return window.tampilkanFormManager(peran);
        mulaiSesi(sesiPerangkat, { uid: akses.currentUser.uid, nama: (peran === 'kasir' && namaKasirAktif()) || PERAN_STAF[peran], role: peran });
    } catch (err) {
        console.error(err);
        window.tampilkanPilihan("Perangkat tidak bisa diperiksa. Cek internet, lalu coba lagi.");
    }
};

async function initApp() {
    const peran = sessionStorage.getItem(KUNCI_PERAN);
    if (PERAN_STAF[peran]) return window.masukStaf(peran);
    try {
        if (peran === 'admin') {
            await sesiManager.auth.authStateReady();
            const staf = sesiManager.auth.currentUser && await bacaStaf(sesiManager);
            if (staf?.role === 'admin' && staf.aktif === true) return masukManager(staf);
        }
    } catch (err) {
        console.error(err);
    }
    window.tampilkanPilihan();
    // Data staf yang belum terkirim ikut dikirim selagi layar pilihan terbuka
    await sesiPerangkat.auth.authStateReady();
    if (sesiPerangkat.auth.currentUser) bacaStaf(sesiPerangkat).catch(console.error);
}

// PEMUATAN DATA
// Beberapa hari terakhir dipantau langsung. Tanggal yang lebih lama diambil saat dibuka lalu disimpan di arsip,
// supaya tidak dibaca (dan dihitung ke jatah Firebase) lagi setiap kali layar digambar.
const HARI_PANTAUAN = { transactions: 3, stock_mutations: 3, expenses: 3, close_registers: 7 }; // Tutup buku lebih lama, untuk angsulan
const awalPantauan = {}, dataPantauan = {}, pantauanSiap = {};
const arsip = {}, tanggalTermuat = {}, sedangDiambil = {};

const pasangData = (col) => {
    const data = [...(arsip[col] || []), ...(dataPantauan[col] || [])];
    if (col === 'menus') menusDB = data;
    else if (col === 'stocks') stocksDB = data;
    else if (col === 'transactions') transactionsDB = data;
    else if (col === 'expenses') expensesDB = data;
    else if (col === 'stock_mutations') mutasiDB = data;
    else if (col === 'close_registers') closeRegistersDB = data;
    else if (col === 'saved_bills') savedBillsDB = data;
    else if (col === 'requests') requestsDB = data;
    else if (col === 'trashed_bills') trashedBillsDB = data;
};

const ambilArsip = (col, dari, sampai) => {
    const kunci = `${col} ${dari} ${sampai}`;
    sedangDiambil[kunci] ??= (async () => {
        const snap = await getDocs(query(getColRef(col), where('tanggal', '>=', dari), where('tanggal', '<=', sampai)));
        // Saat offline Firestore menjawab dari simpanan perangkat, yang bisa kosong walau datanya ada
        if (snap.metadata?.fromCache) throw new Error('OFFLINE');
        arsip[col] = [...(arsip[col] || []).filter(x => x.tanggal < dari || x.tanggal > sampai), ...snap.docs.map(docItem => ({...docItem.data(), id: docItem.id}))];
        tanggalTermuat[col] ??= new Set();
        for (let t = dari; t <= sampai; t = geserTanggal(t, 1)) tanggalTermuat[col].add(t);
        pasangData(col);
    })().finally(() => delete sedangDiambil[kunci]);
    return sedangDiambil[kunci];
};

// Menunggu data paling lama 15 detik sambil menampilkan layar tunggu. Hasilnya false kalau gagal.
async function tungguData(janji) {
    showLoading("Memuat data...");
    let batasWaktu;
    try {
        await Promise.race([
            janji,
            new Promise((_, tolak) => { batasWaktu = setTimeout(() => tolak(new Error('TIMEOUT')), 15000); })
        ]);
        return true;
    } catch (err) {
        console.error(err);
        showToast(err.message === 'TIMEOUT' ? "Internet lambat. Coba lagi." : "Data gagal dimuat. Cek internet, lalu coba lagi.", "error");
        return false;
    } finally {
        clearTimeout(batasWaktu);
        hideLoading();
    }
}

// Memastikan data [koleksi, dari, sampai] sudah ada sebelum layar digambar. Hasilnya false kalau gagal.
async function muatRentang(daftar) {
    const tugas = [];
    for (const [col, dari, sampai] of daftar) {
        if (dari > sampai) { showToast("Tanggal awal harus sebelum tanggal akhir.", "error"); return false; }
        if (geserTanggal(dari, 366) < sampai) { showToast("Pilih rentang paling lama 1 tahun.", "error"); return false; }
        if (!dataPantauan[col]) tugas.push(() => pantauanSiap[col]);
        const kurang = [];
        for (let t = dari; t <= sampai && t < awalPantauan[col]; t = geserTanggal(t, 1)) if (!tanggalTermuat[col]?.has(t)) kurang.push(t);
        if (kurang.length) tugas.push(() => ambilArsip(col, kurang[0], kurang.at(-1)));
    }
    return tugas.length ? tungguData(Promise.all(tugas.map(jalankan => jalankan()))) : true;
}

// Dipanggil setelah mengubah data yang mungkin sudah di luar pantauan langsung, supaya dibaca ulang
const lupakanArsip = (col, tanggal) => tanggalTermuat[col]?.delete(tanggal);

// Tiap tab digambar ulang hanya kalau data yang ditampilkannya berubah
const DATA_TAB = {
    dashboard: ['transactions', 'expenses', 'stocks', 'stock_mutations', 'requests'],
    rekapmenu: ['transactions', 'menus'],
    laporan: ['transactions', 'close_registers'],
    pengeluaran: ['expenses'],
    tutupbuku: ['transactions', 'expenses', 'close_registers', 'saved_bills'],
    kelolastok: ['stocks'],
    mutasistok: ['stocks', 'stock_mutations', 'requests', 'transactions'],
    laporanstok: ['stock_mutations'],
    notatersimpan: ['saved_bills'],
    tongsampah: ['trashed_bills']
};
const GAMBAR_TAB = {
    dashboard: () => window.renderManagerDashboard(),
    rekapmenu: () => window.renderRekapMenuTab(),
    laporan: () => window.renderLaporanUI(),
    pengeluaran: () => window.renderPengeluaranUI(),
    tutupbuku: () => window.renderTutupBukuUI(),
    kelolastok: () => window.renderKelolaStok(),
    mutasistok: () => window.loadMutasiDataUI(),
    laporanstok: () => window.renderLaporanStokUI(),
    notatersimpan: () => window.renderSavedBillsUI(),
    tongsampah: () => window.renderTrashUI(),
    riwayat: () => window.renderRiwayatUI()
};
let tabAktif = '';
let gambarTertunda = null;
// Satu penjualan mengubah beberapa koleksi sekaligus, jadi layarnya cukup digambar sekali
const jadwalkanGambar = (col) => {
    if (!DATA_TAB[tabAktif]?.includes(col)) return;
    clearTimeout(gambarTertunda);
    gambarTertunda = setTimeout(() => GAMBAR_TAB[tabAktif]?.(), 100);
};

// Perangkat sering dibiarkan menyala semalaman. Tanggal di layar ikut berganti mulai pukul 4 pagi,
// supaya tutup buku yang dikerjakan lewat tengah malam tidak pindah tanggal sendiri.
let hariTampil = getTodayYMD();
const gantiHari = () => {
    const hariIni = getTodayYMD();
    if (!isCloudReady || hariIni === hariTampil || new Date().getHours() < 4) return;
    if (!document.getElementById('modalKirim').classList.contains('hidden')) return;
    ['filterTglLaporan', 'tbInputTanggal', 'filterTglMutasi', 'filterTglMutasiManager'].forEach(id => {
        const el = document.getElementById(id);
        if (el.value === hariTampil) el.value = hariIni;
    });
    [['dashStartDate', 'dashEndDate'], ['rmStartDate', 'rmEndDate'], ['lsStartDate', 'lsEndDate'], ['riwayatStartDate', 'riwayatEndDate']].forEach(([idAwal, idAkhir]) => {
        const awal = document.getElementById(idAwal), akhir = document.getElementById(idAkhir);
        if (akhir.value !== hariTampil) return;
        awal.value = geserTanggal(awal.value, Math.round((new Date(hariIni) - new Date(hariTampil)) / 864e5));
        akhir.value = hariIni;
    });
    hariTampil = hariIni;
    GAMBAR_TAB[tabAktif]?.();
};
setInterval(gantiHari, 60000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) gantiHari(); });

function setupRealtimeSync() {
    let initialLoad = { menus: false, stocks: false };
    const checkReady = () => {
        if (initialLoad.menus && initialLoad.stocks && !isCloudReady) {
            isCloudReady = true;
            hideLoading();
            proceedLogin(currentUser);
        }
    };
    
    const handleSync = (col) => {
        let dbRef = getColRef(col);
        if (HARI_PANTAUAN[col]) {
            awalPantauan[col] = getYMDLalu(HARI_PANTAUAN[col]);
            dbRef = query(getColRef(col), where('tanggal', '>=', awalPantauan[col]));
        } else if (col === 'trashed_bills') {
            // Tong sampah hanya menampilkan 48 jam terakhir
            dbRef = query(getColRef(col), where('deleteTimestamp', '>=', Date.now() - 48 * 60 * 60 * 1000));
        }

        let tandaiSiap;
        pantauanSiap[col] = new Promise(selesai => { tandaiSiap = selesai; });
        onSnapshot(dbRef, snap => {
            dataPantauan[col] = snap.docs.map(docItem => ({...docItem.data(), id: docItem.id}));
            pasangData(col);
            tandaiSiap();
            if (col in initialLoad) { initialLoad[col] = true; checkReady(); }
            if (!isCloudReady) return;
            if (currentUser.role === 'kasir' && col === 'menus') { renderKategoriFilterKasir(); renderKasirMenu(); renderKelolaMenu(); }
            if (currentUser.role === 'kasir' && col === 'saved_bills') tampilkanJumlahNota();
            jadwalkanGambar(col);
        }, err => {
            console.error(col, err);
            hideLoading();
            showToast(err.code === 'permission-denied' ? `Akses data ${col} ditolak. Hubungi manager.` : `Data ${col} gagal dimuat. Cek internet.`, 'error');
        });
    };
    
    KOLEKSI_PER_PERAN[currentUser.role].forEach(handleSync);
};

// LOGIN & AUTHENTICATION
function masukManager(staf) {
    const { uid, email } = sesiManager.auth.currentUser;
    mulaiSesi(sesiManager, { uid, nama: staf.nama || email, role: 'admin' });
}

window.loginManager = async (event) => {
    event.preventDefault();
    const tombol = document.getElementById('btnLogin');
    const kolomPassword = document.getElementById('loginPassword');
    const peran = peranMenunggu;
    tombol.disabled = true;
    tampilkanPesanMasuk();
    try {
        // Sesi manager berakhir saat aplikasi ditutup, karena perangkatnya dipakai bersama
        await setPersistence(sesiManager.auth, browserSessionPersistence);
        await signInWithEmailAndPassword(sesiManager.auth, document.getElementById('loginEmail').value.trim(), kolomPassword.value);
        kolomPassword.value = '';
        const staf = await bacaStaf(sesiManager);
        if (staf?.role !== 'admin' || staf.aktif !== true) {
            await signOut(sesiManager.auth);
            return tampilkanPesanMasuk("Akun ini bukan akun manager.");
        }
        if (!peran) { showLoading("Memuat data..."); return masukManager(staf); }

        const batch = writeBatch(sesiManager.db);
        batch.set(refStaf(sesiManager, sesiPerangkat.auth.currentUser.uid), { nama: document.getElementById('namaPerangkat').value.trim(), role: 'perangkat', aktif: true });
        await batch.commit();
        await signOut(sesiManager.auth);
        await window.masukStaf(peran);
    } catch (err) {
        console.error(err);
        const pesan = {
            'auth/network-request-failed': "Tidak ada internet. Coba lagi setelah tersambung.",
            'auth/too-many-requests': "Terlalu banyak percobaan. Tunggu beberapa menit.",
            'auth/user-disabled': "Akun ini dinonaktifkan."
        };
        tampilkanPesanMasuk(pesan[err.code] || (String(err.code).startsWith('auth/') ? "Email atau password salah." : "Belum berhasil. Cek internet, lalu coba lagi."));
    } finally {
        tombol.disabled = false;
    }
};

window.lupaPassword = async () => {
    const email = document.getElementById('loginEmail').value.trim();
    if (!email) return tampilkanPesanMasuk("Isi email dulu, lalu tekan Lupa password.");
    try {
        await sendPasswordResetEmail(sesiManager.auth, email);
        tampilkanPesanMasuk("Kalau email ini terdaftar, tautan ganti password sudah dikirim.");
    } catch (err) {
        console.error(err.code);
        tampilkanPesanMasuk("Tautan gagal dikirim. Periksa email dan internet.");
    }
};

function proceedLogin(accountData) {
    try {
        currentUser = accountData; 
        tampilkanKasirAktif();
        document.getElementById('viewLanding').classList.add('hidden');
        
        const allTabs = ['dashboard', 'rekapmenu', 'kasir', 'notatersimpan', 'laporan', 'pengeluaran', 'tutupbuku', 'kelolamenu', 'kelolastok', 'mutasistok', 'laporanstok', 'tongsampah', 'riwayat'];
        allTabs.forEach(t => {
            const el = document.getElementById(`tab-${t}`);
            if (el) el.classList.add('hidden');
        });

        if (currentUser.role === 'admin') {
        ['dashboard', 'rekapmenu', 'tutupbuku', 'kelolastok', 'mutasistok', 'laporanstok', 'riwayat'].forEach(t => document.getElementById(`tab-${t}`).classList.remove('hidden'));
        
        // Setup default H-7 untuk dashboard Manager
        const strStart = getYMDLalu(6);
        const strEnd = getTodayYMD();
        
        document.getElementById('dashStartDate').value = strStart; 
        document.getElementById('dashEndDate').value = strEnd;
        document.getElementById('rmStartDate').value = strStart; 
        document.getElementById('rmEndDate').value = strEnd;
        document.getElementById('lsStartDate').value = strStart; 
        document.getElementById('lsEndDate').value = strEnd;
        document.getElementById('riwayatStartDate').value = strStart; 
        document.getElementById('riwayatEndDate').value = strEnd;
        
        window.switchTab('dashboard');
        
    } else {
        
        if (currentUser.role === 'kasir') {
            ['kasir', 'notatersimpan', 'laporan', 'pengeluaran', 'tutupbuku', 'kelolamenu', 'tongsampah'].forEach(t => {
                const el = document.getElementById(`tab-${t}`);
                if (el) el.classList.remove('hidden');
            });
            window.switchTab('kasir'); 
            document.getElementById('filterTglLaporan').value = getTodayYMD(); 
            let dateInput = document.getElementById('tbInputTanggal'); 
            if(dateInput) dateInput.value = getTodayYMD();
            
            // Beri jeda 50ms agar browser bisa merender layar putihnya dulu sebelum diisi data berat
            setTimeout(() => {
                renderKategoriFilterKasir(); 
                renderKasirMenu();
                renderCart();
                renderKelolaMenu(); 
                tampilkanJumlahNota();
            }, 50);
        } else {
            ['kelolastok', 'mutasistok'].forEach(t => {
                const el = document.getElementById(`tab-${t}`);
                if (el) el.classList.remove('hidden');
            });
            document.getElementById('filterTglMutasi').value = getTodayYMD(); 
            window.switchTab('kelolastok'); 
            
            // Beri jeda 50ms untuk staf lain agar layar render dulu
            setTimeout(() => {
                renderKelolaStok();
            }, 50);
        }
    }
    showToast(`Masuk sebagai ${currentUser.nama}.`);
    } catch (error) {
        console.error("Error UI:", error);
        showToast("Memulihkan tampilan...", "info");
    }
}

let sedangKeluar = false;
window.logout = async () => { 
    if (cart.length > 0) {
        return window.showModal("Keluar?", "Pesanan di keranjang belum dibayar atau ditunda. Kalau keluar, perubahannya hilang.", () => { cart = []; return window.logout(); });
    }
    if (currentUser.role !== 'admin') {
        // Perangkat tetap aktif. Data yang belum terkirim tersimpan di perangkat dan dikirim dari layar pilihan.
        sessionStorage.removeItem(KUNCI_PERAN);
        return location.reload();
    }
    showLoading("Mengirim data terakhir...");
    const terkirim = await Promise.race([waitForPendingWrites(db).then(() => true), new Promise(selesai => setTimeout(() => selesai(false), 5000))]);
    if (!terkirim) {
        hideLoading();
        return showToast("Masih ada data yang belum terkirim. Sambungkan internet dulu, lalu keluar.", "error");
    }
    sedangKeluar = true;
    sessionStorage.removeItem(KUNCI_PERAN);
    try {
        await signOut(auth);
        // Data tidak ditinggal di perangkat bersama. Gagal kalau tab lain masih terbuka, dan itu tidak apa-apa.
        await terminate(db);
        await clearIndexedDbPersistence(db);
    } catch (err) {
        console.error(err);
    }
    location.reload();
};

window.switchTab = (tabName) => {
    document.querySelectorAll('.tab-btn').forEach(b => { 
        b.classList.remove('border-amber-500', 'text-amber-700'); 
        b.classList.add('border-transparent', 'text-slate-500'); 
    });
    const activeTab = document.getElementById(`tab-${tabName}`); 
    if(activeTab) { 
        activeTab.classList.remove('border-transparent', 'text-slate-500'); 
        activeTab.classList.add('border-amber-500', 'text-amber-700'); 
        activeTab.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
    }
    
    document.querySelectorAll('.view-panel').forEach(v => v.classList.add('hidden')); 
    const activeView = document.getElementById(`view-${tabName}`); 
    if(activeView) activeView.classList.remove('hidden');

    tabAktif = tabName;
    GAMBAR_TAB[tabName]?.();
};

// DISKON
let tipeDiskonDipilih = '%'; // Baru berlaku setelah "Terapkan"
window.openDiscountModal = () => { 
    document.getElementById('inputDiscountVal').value = discountInfo.value ? Math.round(discountInfo.value).toLocaleString('id-ID') : ''; 
    setDiscountType(discountInfo.type); 
    document.getElementById('modalDiskon').classList.remove('hidden'); 
};
window.closeDiscountModal = () => document.getElementById('modalDiskon').classList.add('hidden');
window.setDiscountType = (type) => { 
    tipeDiskonDipilih = type; 
    const kelas = (aktif) => `flex-1 py-3 rounded-lg text-sm font-bold transition ${aktif ? 'bg-white shadow-sm text-rose-600' : 'text-slate-600 hover:text-slate-800'}`;
    document.getElementById('btnDiscPercent').className = kelas(type === '%'); 
    document.getElementById('btnDiscNominal').className = kelas(type === 'Rp'); 
};
window.applyDiscount = () => { 
    const nilai = getCleanNumber(document.getElementById('inputDiscountVal').value);
    if (tipeDiskonDipilih === '%' && nilai > 100) return showToast("Diskon persen paling banyak 100.", "error");
    discountInfo = { type: tipeDiskonDipilih, value: nilai, amount: 0 };
    window.closeDiscountModal(); 
    window.renderCart(); 
};

// SIMPAN NOTA (TUNDA)
// Nota tunda yang isinya sedang di keranjang. Nota baru dihapus dari daftar setelah dibayar atau ditunda lagi,
// jadi pesanan tidak hilang kalau halaman tertutup di tengah jalan.
let notaTundaAktif = [];
let dpNota = 0; // DP dari nota lama yang sudah dibayar sebelumnya

const notaAktifBerubah = () => {
    if (notaTundaAktif.every(id => savedBillsDB.some(s => s.id === id))) return false;
    showToast("Nota ini sudah dibayar atau diubah di perangkat lain. Kosongkan keranjang, lalu buka lagi dari Nota Tersimpan.", "error");
    return true;
};

const dataNotaTunda = (nama, isiCart, diskon, dp) => ({
    waktu: getTimestampStr(),
    timestamp: Date.now(),
    kasir: currentUser.nama,
    namaTunda: nama,
    customer: document.getElementById('cartCustomer').value || 'Umum',
    meja: document.getElementById('cartMeja').value || '-',
    cart: isiCart,
    tipeOrder: tipeOrder,
    discountInfo: diskon,
    dpTelahDibayar: dp
});

window.bukaModalSimpanNota = () => { 
    if(editingTrxId) return showToast("Simpan atau batalkan edit nota dulu.", "error");
    if(cart.length === 0) return showToast("Pesanan masih kosong.", "error"); 
    const cust = document.getElementById('cartCustomer').value; 
    const meja = document.getElementById('cartMeja').value; 
    let autoName = document.getElementById('inputParkName').value; 
    if(cust && meja) autoName = cust + " - " + meja; 
    else if (cust && !autoName.includes(cust)) autoName = cust; 
    else if (meja && !autoName.includes(meja)) autoName = "Meja " + meja;
    document.getElementById('inputParkName').value = autoName; 
    document.getElementById('modalParkBill').classList.remove('hidden'); 
};
window.closeParkModal = () => document.getElementById('modalParkBill').classList.add('hidden');
window.simpanNotaTunda = async () => {
    if (notaAktifBerubah()) return;
    const name = document.getElementById('inputParkName').value || 'Tanpa Nama'; 
    const berhasil = await kirim("Menyimpan nota...", "Nota disimpan.", batch => {
        batch.set(doc(getColRef('saved_bills')), dataNotaTunda(name, cart, discountInfo, dpNota));
        notaTundaAktif.forEach(id => batch.delete(getDocRef('saved_bills', id)));
    });
    if (!berhasil) return;
    window.closeParkModal(); 
    window.clearCart();
};

const tampilkanJumlahNota = () => {
    document.getElementById('badgeSavedBills').innerText = savedBillsDB.length;
    document.getElementById('badgeSavedBills').classList.toggle('hidden', savedBillsDB.length === 0);
};

const sisaNotaTunda = (sb) => {
    const subtotal = sb.cart.reduce((sum, c) => sum + (sb.tipeOrder === 'DineIn' ? c.hargaDineIn : c.hargaGojek) * c.qty, 0);
    return hitungTagihan(subtotal, sb.discountInfo, sb.tipeOrder, sb.dpTelahDibayar || 0).sisa;
};

window.renderSavedBillsUI = () => {
    const container = document.getElementById('savedBillsContainer'); container.innerHTML = '';
    if(savedBillsDB.length === 0) { 
        container.innerHTML = `<div class="col-span-full p-8 text-center text-slate-600 bg-white border border-slate-200 border-dashed rounded-3xl"><i class="fas fa-folder-open text-4xl mb-3 opacity-50 block"></i>Belum ada nota tersimpan. Tekan Tunda di layar Kasir untuk menyimpan pesanan yang belum dibayar.</div>`; 
        return; 
    }
    [...savedBillsDB].sort((a,b)=> b.timestamp - a.timestamp).forEach(sb => {
        let itemsPreview = sb.cart.map(c=>c.nama).slice(0,2).join(', '); 
        if(sb.cart.length > 2) itemsPreview += ` (+${sb.cart.length-2} item)`;
        
        const sisa = sisaNotaTunda(sb);
        
        const sedangDibuka = notaTundaAktif.includes(sb.id);
        let actionBtn = '';
        if (sedangDibuka) {
            actionBtn = `<button onclick="switchTab('kasir')" class="flex-1 py-3 bg-slate-100 text-slate-700 font-bold text-sm rounded-xl border border-slate-200">Sedang dibuka</button>`;
        } else if (cart.length === 0) {
            actionBtn = `<button data-id="${esc(sb.id)}" onclick="bukaSavedBill(this.dataset.id)" class="flex-1 py-3 tombol-emas hover:brightness-105 text-slate-900 font-bold text-sm rounded-xl transition">Buka nota</button>`;
        } else {
            actionBtn = `<button data-id="${esc(sb.id)}" onclick="bukaSavedBill(this.dataset.id)" class="flex-1 py-3 bg-amber-500 hover:bg-amber-400 text-slate-900 font-bold text-sm rounded-xl transition">Gabung ke kasir</button>`;
        }
        const hapusBtn = sedangDibuka ? '' : `<button data-id="${esc(sb.id)}" onclick="hapusSavedBill(this.dataset.id)" aria-label="Hapus nota" class="w-11 h-11 bg-rose-50 text-rose-600 hover:bg-rose-600 hover:text-white rounded-xl transition flex items-center justify-center border border-rose-100"><i class="fas fa-trash-alt"></i></button>`;
        const dpInfo = sb.dpTelahDibayar > 0 ? `<p class="text-xs text-emerald-700 mt-1">Sudah dipotong DP ${formatIDR(sb.dpTelahDibayar)}</p>` : '';

        container.innerHTML += `<div class="p-5 rounded-3xl border border-slate-200 bg-white shadow-sm flex flex-col justify-between"><div><div class="flex justify-between items-start mb-2 text-xs text-slate-600"><span>${esc(sb.waktu)}</span><span>${sb.tipeOrder === 'DineIn' ? 'Dine in' : esc(sb.tipeOrder)}</span></div><h4 class="text-base font-bold text-slate-800 mb-1 leading-tight">${esc(sb.namaTunda)}</h4><p class="text-xs text-slate-600 mb-3">${esc(itemsPreview) || 'Belum ada menu.'}</p><p class="text-lg font-bold text-slate-800">${formatIDR(sisa)}</p>${dpInfo}</div><div class="flex space-x-2 mt-4 pt-4 border-t border-slate-100">${actionBtn}${hapusBtn}</div></div>`;
    });
};

window.bukaSavedBill = (id) => { 
    if (editingTrxId) return showToast("Simpan atau batalkan edit nota dulu.", "error");
    if (notaTundaAktif.includes(id)) return window.switchTab('kasir');
    const asli = savedBillsDB.find(s=>s.id===id); 
    if(!asli) return; 
    const sb = JSON.parse(JSON.stringify(asli)); // Keranjang tidak boleh mengubah data di daftar

    if (cart.length === 0) {
        cart = sb.cart; 
        discountInfo = sb.discountInfo || { type: '%', value: 0, amount: 0 }; 
        document.getElementById('cartCustomer').value = sb.customer !== 'Umum' ? sb.customer : ''; 
        document.getElementById('cartMeja').value = sb.meja !== '-' ? sb.meja : ''; 
        document.getElementById('inputParkName').value = sb.namaTunda;
        dpNota = sb.dpTelahDibayar || 0;
        notaTundaAktif = [id];
        setTipeOrder(sb.tipeOrder || 'DineIn');
        window.switchTab('kasir');
        window.bukaKeranjang();
        return;
    }

    window.showModal("Gabung nota", `Gabungkan semua pesanan "${sb.namaTunda}" ke tagihan yang sedang dibuka?`, () => {
        const originName = sb.customer !== 'Umum' ? sb.customer : (sb.meja !== '-' ? `Meja ${sb.meja}` : sb.namaTunda);

        // Diskon tiap nota tetap berlaku untuk pesanannya sendiri, kecuali persentasenya memang sama
        const diskonNota = sb.discountInfo || { type: '%', value: 0 };
        const persenSama = discountInfo.type === '%' && diskonNota.type === '%' && discountInfo.value === diskonNota.value;
        if (!persenSama) {
            const subtotalNota = sb.cart.reduce((sum, c) => sum + (tipeOrder === 'DineIn' ? c.hargaDineIn : c.hargaGojek) * c.qty, 0);
            const totalDiskon = discountInfo.amount + hitungDiskon(subtotalNota, diskonNota);
            discountInfo = { type: 'Rp', value: totalDiskon, amount: totalDiskon };
        }
        dpNota += sb.dpTelahDibayar || 0;
        notaTundaAktif.push(id);

        sb.cart.forEach(item => {
            const mergeName = `${namaMenuAsli(item.nama)} (Dr: ${originName})`;
            const existing = cart.find(c => c.nama === mergeName);
            if (existing) existing.qty += item.qty;
            else cart.push({ ...item, nama: mergeName });
        });
        window.switchTab('kasir'); 
        window.renderCart();
        window.bukaKeranjang();
        showToast("Nota digabung.");
    });
};

// ID-nya disamakan dengan data asal. firestore.rules memeriksanya supaya data tidak hilang tanpa masuk tong sampah.
const pindahKeSampah = (batch, koleksi, data) => {
    batch.set(getDocRef('trashed_bills', data.id), { ...data, ...(koleksi === 'transactions' && { status: 'Batal/Void' }), dibatalkanOleh: currentUser.nama, dibatalkanUid: currentUser.uid, deleteTimestamp: Date.now(), originalSource: koleksi });
    batch.delete(getDocRef(koleksi, data.id));
};

window.hapusSavedBill = (id) => { 
    window.showModal("Pindah ke Tong Sampah", "Pindahkan nota tunda ini ke tong sampah?", async () => { 
        const sb = savedBillsDB.find(s=>s.id===id);
        if (!sb || notaTundaAktif.includes(id)) return;
        await kirim("Memindahkan...", "Nota dipindah ke Tong Sampah.", batch => pindahKeSampah(batch, 'saved_bills', sb));
    }); 
};

// KASIR & KERANJANG
window.renderKategoriFilterKasir = () => {
    const container = document.getElementById('containerFilterKategoriKasir'); 
    if(!container) return;
    
    const standardKategories = ['MAKANAN', 'MINUMAN', 'TAMBAHAN']; 
    let allKats = [...new Set(menusDB.map(m => katAtas(m)))]; 
    allKats = [...new Set([...standardKategories, ...allKats])]; 
    
    let html = `<button onclick="setFilterKategoriKasir('ALL')" id="btnKat-ALL" class="btn-kat-kasir px-5 min-h-[44px] rounded-xl text-sm font-bold transition whitespace-nowrap ${activeKategoriKasir ==='ALL' ? 'bg-amber-50 text-amber-800 border border-amber-200' : 'text-slate-500 hover:bg-slate-50'}">Semua</button>`;
    allKats.forEach(kat => { 
        html += `<button onclick="setFilterKategoriKasir(this.dataset.kategori)" data-kategori="${esc(kat)}" class="btn-kat-kasir px-5 min-h-[44px] rounded-xl text-sm font-bold transition whitespace-nowrap ${activeKategoriKasir === kat ?'bg-amber-50 text-amber-800 border border-amber-200' : 'text-slate-500 hover:bg-slate-50'}">${esc(kat.charAt(0) + kat.slice(1).toLowerCase())}</button>`; 
    });
    container.innerHTML = html;
};

window.setFilterKategoriKasir = (kat) => { 
    activeKategoriKasir = kat; 
    renderKategoriFilterKasir(); 
    renderKasirMenu(); 
};

const IKON_KATEGORI = { MAKANAN: 'fa-utensils', MINUMAN: 'fa-mug-hot', TAMBAHAN: 'fa-bowl-rice', SNACK: 'fa-cookie-bite', ONGKIR: 'fa-motorcycle' };
window.renderKasirMenu = () => {
    const container = document.getElementById('containerMenuKasir'); 
    const keyword = document.getElementById('searchMenu').value.toLowerCase(); 
    container.innerHTML = '';
    
    let filtered = menusDB.filter(m => m.nama.toLowerCase().includes(keyword) && (activeKategoriKasir === 'ALL' || katAtas(m) === activeKategoriKasir)); 
    filtered.sort((a, b) => (parseInt(a.urutan) || 999) - (parseInt(b.urutan) || 999));
    
    const standardKategories = ['MAKANAN', 'MINUMAN', 'TAMBAHAN']; 
    let allKats = [...new Set(filtered.map(m => katAtas(m)))];
    
    allKats.sort((a,b) => { 
        let aIdx = standardKategories.indexOf(a); 
        let bIdx = standardKategories.indexOf(b); 
        aIdx = aIdx === -1 ? 99 : aIdx; bIdx = bIdx === -1 ? 99 : bIdx; 
        return aIdx - bIdx; 
    });
    
    allKats.forEach(kategori => {
        let itemsInGroup = filtered.filter(m => katAtas(m) === kategori); 
        if (itemsInGroup.length === 0) return;
        
        let html = `<div class="mb-4" data-kategori="${esc(kategori)}"><h4 class="flex items-center gap-2 text-base font-bold text-slate-800 mb-2.5"><span class="ikon-kategori ikon-judul" aria-hidden="true"><i class="fas ${IKON_KATEGORI[kategori] ||'fa-tag'}"></i></span>${esc(kategori.charAt(0) + kategori.slice(1).toLowerCase())}</h4><div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3">`;
        
        itemsInGroup.forEach(item => { 
            const harga = tipeOrder === 'DineIn' ? item.hargaDineIn : item.hargaGojek;
            const jmlDiKeranjang = cart.filter(c => c.id === item.id).reduce((s, c) => s + c.qty, 0);
            html += `<button type="button" data-id="${esc(item.id)}" onclick="addToCart(this.dataset.id)" class="kartu-menu ${jmlDiKeranjang ? 'di-keranjang' : ''} p-3 rounded-2xl shadow-sm text-left flex flex-col justify-between min-h-[96px]">${jmlDiKeranjang ? `<span class="badge-menu" aria-label="${jmlDiKeranjang} di keranjang">×${jmlDiKeranjang}</span>` : ''}<span class="font-semibold text-sm text-slate-900 leading-snug break-words pr-2">${esc(item.nama)}</span><span class="flex items-end justify-between gap-1 mt-2"><span class="text-sm font-bold text-amber-800 whitespace-nowrap">${formatIDR(harga)}</span><span class="ikon-kategori" aria-hidden="true"><i class="fas ${IKON_KATEGORI[kategori] ||'fa-tag'}"></i></span></span></button>`;
        });
        html += `</div></div>`; 
        container.innerHTML += html;
    });
};

window.setTipeOrder = (tipe) => { 
    tipeOrder = tipe; 
    document.getElementById('btnDineIn').className = tipe === 'DineIn' ? 'px-4 min-h-[44px] rounded-lg text-sm font-bold tombol-emas text-slate-900 transition' : 'px-4 min-h-[44px] rounded-lg text-sm font-bold text-slate-600 hover:text-slate-800 transition'; 
    document.getElementById('btnGojek').className = tipe === 'Gojek' ? 'px-4 min-h-[44px] rounded-lg text-sm font-bold tombol-emas text-slate-900 transition' : 'px-4 min-h-[44px] rounded-lg text-sm font-bold text-slate-600 hover:text-slate-800 transition'; 
    window.renderKasirMenu(); 
    window.renderCart(); 
};

let barisDiubah = ''; // Pesanan yang barusan ditekan, ditandai sebentar di daftar
window.addToCart = (id) => { 
    const menu = menusDB.find(m => m.id === id); 
    if (!menu) return; 
    const existing = cart.find(c => c.id === id && !c.nama.includes(' (Dr:')); 
    barisDiubah = menu.nama;
    if (existing) existing.qty++; 
    else cart.push({ id: menu.id, nama: menu.nama, hargaDineIn: parseFloat(menu.hargaDineIn) || 0, hargaGojek: parseFloat(menu.hargaGojek) || 0, qty: 1 }); 
    window.renderCart(); 
};

window.updateQty = (index, delta) => { 
    barisDiubah = cart[index].nama;
    cart[index].qty += delta; 
    if (cart[index].qty <= 0) cart.splice(index, 1); 
    // Diskon pesanan yang dibatalkan tidak boleh terbawa ke pelanggan berikutnya
    if (cart.length === 0 && !editingTrxId && notaTundaAktif.length === 0) discountInfo = { type: '%', value: 0, amount: 0 };
    window.renderCart(); 
};

window.clearCart = () => { 
    cart = []; 
    document.getElementById('cartCustomer').value = ''; 
    document.getElementById('cartMeja').value = ''; 
    document.getElementById('inputParkName').value = ''; // Reset nama tunda sebelumnya
    discountInfo = { type: '%', value: 0, amount: 0 }; 
    dpNota = 0;
    notaTundaAktif = [];
    window.tutupKeranjang();
    setTipeOrder('DineIn'); // Reset otomatis ke Dine In & menyegarkan keranjang
};

window.kosongkanKeranjang = () => {
    if (editingTrxId) return window.batalEditNota();
    if (cart.length === 0) return window.clearCart(); // Nama, meja, dan nota yang masih terbuka ikut dilepas
    const pesan = notaTundaAktif.length ? "Perubahan pada keranjang hilang. Nota tersimpannya tetap ada di daftar." : "Semua pesanan di keranjang akan hilang.";
    window.showModal("Kosongkan keranjang?", pesan, () => window.clearCart());
};

// Di HP, keranjang tampil sebagai layar penuh dengan animasi naik/turun
const perbaruiBadgeMenu = () => {
    const jumlahMap = new Map();
    cart.forEach(c => jumlahMap.set(c.id, (jumlahMap.get(c.id) || 0) + c.qty));
    document.querySelectorAll('#containerMenuKasir .kartu-menu').forEach(btn => {
        const jml = jumlahMap.get(btn.dataset.id) || 0;
        btn.classList.toggle('di-keranjang', jml > 0);
        let badge = btn.querySelector('.badge-menu');
        if (jml > 0) {
            if (!badge) { badge = document.createElement('span'); badge.className = 'badge-menu'; btn.prepend(badge); }
            const teks = `×${jml}`;
            if (badge.innerText !== teks) {
                badge.innerText = teks;
                badge.setAttribute('aria-label', `${jml} di keranjang`);
                badge.style.animation = 'none'; void badge.offsetWidth; badge.style.animation = '';
            }
        } else if (badge) badge.remove();
    });
};
window.bukaKeranjang = () => {
    const p = document.getElementById('panelKeranjang');
    p.classList.remove('tutup-hp');
    p.classList.replace('hidden', 'flex');
    if (window.innerWidth < 768 && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
        p.classList.add('buka-hp');
        setTimeout(() => p.classList.remove('buka-hp'), 260);
    }
};
window.tutupKeranjang = () => {
    const p = document.getElementById('panelKeranjang');
    if (p.classList.contains('hidden')) return;
    if (window.innerWidth < 768 && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
        p.classList.add('tutup-hp');
        setTimeout(() => { p.classList.replace('flex', 'hidden'); p.classList.remove('tutup-hp'); }, 180);
    } else p.classList.replace('flex', 'hidden');
};

const hitungDiskon = (subtotal, diskon) => {
    const nilai = diskon?.value || 0;
    return Math.min(subtotal, Math.round(diskon?.type === '%' ? subtotal * (nilai / 100) : nilai));
};

// Satu-satunya tempat menghitung tagihan. "sisa" adalah uang yang harus diterima sekarang.
const hitungTagihan = (subtotal, diskon, tipe, dp) => {
    const diskonRp = hitungDiskon(subtotal, diskon);
    const gojek = tipe === 'Gojek' ? getGojekFee(subtotal - diskonRp) : { fee: 0, finalTotal: subtotal - diskonRp };
    const dpDipakai = Math.min(dp, gojek.finalTotal);
    return { diskonRp, gojekFee: gojek.fee, total: gojek.finalTotal, dpDipakai, sisa: gojek.finalTotal - dpDipakai };
};
const tagihanKeranjang = () => hitungTagihan(subtotalCart, discountInfo, tipeOrder, editingTrxId ? (originalTrxData.dpRp || 0) : dpNota);

window.renderCart = () => {
    document.getElementById('jumlahKeranjang').innerText = cart.reduce((sum, c) => sum + c.qty, 0);
    perbaruiBadgeMenu();
    const container = document.getElementById('cartItemsContainer'); 
    if (cart.length === 0) { 
        subtotalCart = 0;
        container.innerHTML = `<div class="h-full flex flex-col items-center justify-center text-slate-600 text-center px-6"><i class="fas fa-basket-shopping text-4xl text-slate-300 mb-3"></i>${notaTundaAktif.length ? '<p class="text-sm font-semibold">Nota tersimpan masih terbuka</p><p class="text-sm mt-1">Tambahkan menu untuk nota ini. Untuk pelanggan lain, tekan ikon tong sampah dulu.</p>' : '<p class="text-sm font-semibold">Belum ada pesanan</p><p class="text-sm mt-1">Tekan menu untuk menambahkannya.</p>'}</div>`; 
        document.getElementById('cartTotalText').innerText = "Rp 0"; 
        document.getElementById('totalKeranjangHP').innerText = "Rp 0";
        document.getElementById('cartDpContainer').classList.add('hidden');
        document.getElementById('cartDiscountText').innerText = "- Rp 0";
        document.getElementById('infoDiskon').classList.add('hidden');
        return; 
    }
    
    container.innerHTML = ''; 
    subtotalCart = 0;
    
    cart.forEach((item, index) => {
        const harga = tipeOrder === 'DineIn' ? item.hargaDineIn : item.hargaGojek; 
        subtotalCart += harga * item.qty;
        container.innerHTML += `<div class="${item.nama === barisDiubah ? 'baru-diubah ' : ''}flex items-center justify-between bg-white pl-3 pr-1.5 py-1 rounded-xl border border-slate-200"><div class="flex-1 min-w-0 pr-2"><h5 class="font-semibold text-sm text-slate-800 leading-tight break-words">${esc(item.nama)}</h5><span class="text-xs text-slate-600">${formatIDR(harga)}</span></div><div class="flex items-center bg-slate-100 rounded-xl p-1"><button onclick="updateQty(${index}, -1)" aria-label="Kurangi" class="w-10 h-10 hover:bg-white text-slate-700 rounded-lg flex items-center justify-center transition"><i class="fas fa-minus text-xs"></i></button><span class="font-bold text-sm text-slate-800 w-7 text-center">${item.qty}</span><button onclick="updateQty(${index}, 1)" aria-label="Tambah" class="w-10 h-10 hover:bg-white text-slate-700 rounded-lg flex items-center justify-center transition"><i class="fas fa-plus text-xs"></i></button></div></div>`;
    });
    
    if (barisDiubah) container.querySelector('.baru-diubah')?.scrollIntoView({ block: 'nearest' });
    barisDiubah = '';
    
    const tagihan = tagihanKeranjang();
    discountInfo.amount = tagihan.diskonRp;
    document.getElementById('cartDiscountText').innerText = `- ${formatIDR(tagihan.diskonRp)}`; 
    document.getElementById('infoDiskon').innerText = `Diskon ${formatIDR(tagihan.diskonRp)}`;
    document.getElementById('infoDiskon').classList.toggle('hidden', tagihan.diskonRp === 0);
    document.getElementById('bayarDiskon').innerText = `- ${formatIDR(tagihan.diskonRp)}`;
    document.getElementById('btnBayarDiskon').innerText = tagihan.diskonRp ? 'Ubah' : 'Isi diskon';
    document.getElementById('bayarTotal').innerText = formatIDR(tagihan.sisa);
    document.getElementById('cartTotalText').innerText = formatIDR(tagihan.sisa);
    document.getElementById('totalKeranjangHP').innerText = formatIDR(tagihan.sisa);
    document.getElementById('cartDpContainer').classList.toggle('hidden', tagihan.dpDipakai === 0);
    document.getElementById('cartDpText').innerText = "- " + formatIDR(tagihan.dpDipakai);
};

// BAYAR TERPISAH (SPLIT BILL)
// "item": tiap orang membayar pesanannya dan mendapat nota sendiri. "rata": satu nota, uangnya dari beberapa orang.
let splitTerbuka = false;
let modeSplit = 'item';
let pilihanSplit = []; // Jumlah porsi yang dipilih, urutannya sama dengan cart
let bayarRata = ['CASH', 'CASH']; // Cara bayar tiap orang

const hargaItem = (item) => tipeOrder === 'DineIn' ? item.hargaDineIn : item.hargaGojek;

// Jatah diskon rupiah untuk sisa pesanan, dibulatkan ke ribuan supaya tagihan tiap orang tidak ganjil
const bagiDiskonRp = (diskon, subtotal, subtotalSisa) => {
    const jatah = Math.round(diskon * subtotalSisa / (subtotal + subtotalSisa || 1) / 1000) * 1000;
    return Math.max(diskon - subtotal, Math.min(jatah, diskon, subtotalSisa)); // Diskon tidak boleh melebihi harga pesanannya
};

// Diskon dan DP bagian ini dihitung sebagai selisih dari sisanya, supaya jumlah semua nota tepat sama dengan total awal
const hitungBagian = () => {
    const isi = [], sisa = [];
    cart.forEach((item, i) => {
        const diambil = pilihanSplit[i] || 0;
        if (diambil > 0) isi.push({ ...item, qty: diambil });
        if (item.qty > diambil) sisa.push({ ...item, qty: item.qty - diambil });
    });
    const subtotal = isi.reduce((sum, c) => sum + hargaItem(c) * c.qty, 0);
    const subtotalSisa = subtotalCart - subtotal;
    const diskonPenuh = hitungDiskon(subtotalCart, discountInfo);
    const diskonSisaRp = discountInfo.type === '%' ? hitungDiskon(subtotalSisa, discountInfo) : bagiDiskonRp(diskonPenuh, subtotal, subtotalSisa);
    const diskonRp = diskonPenuh - diskonSisaRp;
    const infoDiskon = (rp) => discountInfo.type === '%' ? { ...discountInfo, amount: rp } : { type: 'Rp', value: rp, amount: rp };
    const total = subtotal - diskonRp;
    const totalSisa = subtotalSisa - diskonSisaRp;
    const dpDipakai = Math.min(total, Math.max(0, dpNota - totalSisa)); // DP dipakai dulu oleh sisa pesanan
    return {
        isi, sisa, subtotal, totalSisa,
        diskon: infoDiskon(diskonRp), diskonSisa: infoDiskon(diskonSisaRp), dpSisa: dpNota - dpDipakai,
        tagihan: { diskonRp, gojekFee: 0, total, dpDipakai, sisa: total - dpDipakai }
    };
};

// Yang sedang dibayar: satu bagian, atau seluruh keranjang
const yangDibayar = () => splitTerbuka && modeSplit === 'item' ? hitungBagian() : { isi: cart, sisa: [], subtotal: subtotalCart, diskon: discountInfo, tagihan: tagihanKeranjang() };
const tagihanBayar = () => yangDibayar().tagihan;

const namaMeja = () => document.getElementById('inputParkName').value || document.getElementById('cartCustomer').value || (document.getElementById('cartMeja').value ? `Meja ${document.getElementById('cartMeja').value}` : 'Sisa pesanan');

// Sisa pesanan selalu disimpan sebagai nota tunda, supaya tidak hilang kalau halaman tertutup sebelum semua orang membayar
const simpanSisa = (batch, bagian) => {
    notaTundaAktif.forEach(id => batch.delete(getDocRef('saved_bills', id)));
    if (bagian.sisa.length === 0) return null;
    const ref = doc(getColRef('saved_bills'));
    batch.set(ref, dataNotaTunda(namaMeja(), bagian.sisa, bagian.diskonSisa, bagian.dpSisa));
    return ref.id;
};
const lanjutkanSisa = (bagian, idSisa) => {
    if (bagian.sisa.length === 0) {
        window.closeSplitModal();
        return window.clearCart();
    }
    cart = bagian.sisa;
    discountInfo = bagian.diskonSisa;
    dpNota = bagian.dpSisa;
    notaTundaAktif = [idSisa];
    window.renderCart();
    mulaiPilihan();
};

const mulaiPilihan = () => {
    pilihanSplit = cart.map(() => 0);
    document.getElementById('inputSplitName').value = '';
    renderSplit();
};

window.bukaModalSplit = () => {
    if (editingTrxId) return showToast("Simpan atau batalkan edit nota dulu.", "error");
    if (cart.length === 0) return showToast("Pesanan masih kosong.", "error");
    if (tipeOrder === 'Gojek') return showToast("Pesanan Gojek dibayar lewat aplikasi, jadi tidak bisa dipisah.", "error");
    splitTerbuka = true;
    modeSplit = 'item';
    bayarRata = ['CASH', 'CASH'];
    mulaiPilihan();
    document.getElementById('modalSplitBill').classList.remove('hidden');
};
window.closeSplitModal = () => { splitTerbuka = false; document.getElementById('modalSplitBill').classList.add('hidden'); };
window.setModeSplit = (mode) => { modeSplit = mode; renderSplit(); };
window.ubahPilihanSplit = (index, delta) => {
    pilihanSplit[index] = Math.min(cart[index].qty, Math.max(0, pilihanSplit[index] + delta));
    renderSplit();
};
window.pilihSemuaSplit = () => {
    const semua = cart.every((item, i) => pilihanSplit[i] === item.qty);
    pilihanSplit = cart.map(item => semua ? 0 : item.qty);
    renderSplit();
};
window.ubahJumlahOrang = (delta) => {
    const jumlah = Math.min(20, Math.max(2, bayarRata.length + delta));
    bayarRata = Array.from({ length: jumlah }, (_, i) => bayarRata[i] || 'CASH');
    renderSplit();
};
window.setBayarRata = (index, metode) => { bayarRata[index] = metode; renderSplit(); };

// Dibulatkan ke ribuan supaya mudah dibayar; orang terakhir membayar sisanya
const bagianRata = () => {
    const total = tagihanKeranjang().sisa, orang = bayarRata.length;
    let per = Math.ceil(total / orang / 1000) * 1000;
    if (total - per * (orang - 1) <= 0) per = Math.floor(total / orang);
    return bayarRata.map((_, i) => i === orang - 1 ? total - per * (orang - 1) : per);
};

const renderSplit = () => {
    const perItem = modeSplit === 'item';
    const kelasMode = (aktif) => `flex-1 min-h-[44px] rounded-lg text-sm font-bold transition ${aktif ? 'bg-white shadow-sm text-slate-900' : 'text-slate-600 hover:text-slate-900'}`;
    [['btnSplitItem', perItem], ['btnSplitRata', !perItem]].forEach(([id, aktif]) => {
        document.getElementById(id).className = kelasMode(aktif);
        document.getElementById(id).setAttribute('aria-pressed', aktif);
    });
    document.getElementById('splitPerItem').classList.toggle('hidden', !perItem);
    document.getElementById('splitRata').classList.toggle('hidden', perItem);
    document.getElementById('splitAksiItem').classList.toggle('hidden', !perItem);
    document.getElementById('btnBayarRata').classList.toggle('hidden', perItem);

    if (!perItem) {
        const bagian = bagianRata();
        const tombol = (i, metode, label, kelas) => `<button type="button" onclick="setBayarRata(${i}, '${metode}')" aria-pressed="${bayarRata[i] === metode}" class="px-3 min-h-[44px] rounded-lg text-sm font-bold transition ${bayarRata[i] === metode ? `${kelas} text-white` :'text-slate-600'}">${label}</button>`;
        document.getElementById('jumlahOrang').innerText = `${bayarRata.length} orang`;
        document.getElementById('daftarOrang').innerHTML = bagian.map((rp, i) => `<div class="flex items-center justify-between gap-2 py-2"><div><p class="text-sm text-slate-600">Orang ${i + 1}</p><p class="text-base font-bold text-slate-900">${formatIDR(rp)}</p></div><div class="flex bg-slate-100 rounded-xl p-1">${tombol(i, 'CASH', 'Cash', 'tombol-cash')}${tombol(i, 'TRANSFER', 'Transfer', 'tombol-transfer')}</div></div>`).join('');
        document.getElementById('splitLabelTotal').innerText = 'Total meja';
        document.getElementById('splitTotal').innerText = formatIDR(tagihanKeranjang().sisa);
        document.getElementById('splitSisa').innerText = 'Dicatat sebagai satu nota.';
        return;
    }

    document.getElementById('splitItemsContainer').innerHTML = cart.map((item, i) => {
        const n = pilihanSplit[i];
        return `<div class="flex items-stretch rounded-xl border-2 overflow-hidden transition ${n ?'border-amber-500 bg-amber-50' : 'border-slate-200 bg-white'}">
            <button type="button" onclick="ubahPilihanSplit(${i}, 1)" aria-label="Tambah ${esc(item.nama)}, dipilih ${n} dari ${item.qty}" class="flex-1 min-w-0 min-h-[56px] px-3 py-2 text-left flex items-center justify-between gap-3">
                <span class="min-w-0"><span class="block text-sm font-semibold text-slate-900 leading-snug break-words">${esc(item.nama)}</span><span class="block text-sm text-slate-600">${formatIDR(hargaItem(item))}</span></span>
                <span class="shrink-0 text-sm font-bold ${n ?'text-amber-900' : 'text-slate-600'}">${n} dari ${item.qty}</span>
            </button>
            ${n ? `<button type="button" onclick="ubahPilihanSplit(${i}, -1)" aria-label="Kurangi ${esc(item.nama)}" class="w-12 shrink-0 border-l border-amber-300 text-amber-900"><i class="fas fa-minus text-sm"></i></button>` : ''}
        </div>`;
    }).join('');
    const { isi, sisa, tagihan, totalSisa, dpSisa } = hitungBagian();
    const semua = isi.length > 0 && sisa.length === 0;
    document.getElementById('btnPilihSemua').innerText = semua ? 'Batal pilih' : 'Pilih semua';
    document.getElementById('splitLabelTotal').innerText = tagihan.dpDipakai > 0 ? 'Bayar (sudah dipotong DP)' : 'Bayar';
    document.getElementById('splitTotal').innerText = formatIDR(tagihan.sisa);
    document.getElementById('splitSisa').innerText = semua ? 'Ini pembayaran terakhir.' : `Sisa meja ${formatIDR(Math.max(0, totalSisa - dpSisa))}${dpSisa > 0 ? ', sudah dipotong DP' : ''}`;
    document.querySelectorAll('#splitAksiItem button').forEach(btn => { btn.disabled = isi.length === 0; });
};

window.simpanBagianSplit = async () => {
    const bagian = hitungBagian();
    if (bagian.isi.length === 0 || notaAktifBerubah()) return;
    const nama = document.getElementById('inputSplitName').value.trim() || `${namaMeja()} - Pecahan`;
    let idSisa = null;
    const berhasil = await kirim("Memisah nota...", "Disimpan di Nota Tersimpan.", batch => {
        batch.set(doc(getColRef('saved_bills')), dataNotaTunda(nama, bagian.isi, bagian.diskon, bagian.tagihan.dpDipakai));
        idSisa = simpanSisa(batch, bagian);
    });
    if (berhasil) lanjutkanSisa(bagian, idSisa);
};

window.bayarBagiRata = () => {
    const jumlah = (metode) => bagianRata().reduce((sum, rp, i) => sum + (bayarRata[i] === metode ? rp : 0), 0);
    const cash = jumlah('CASH'), tf = jumlah('TRANSFER');
    const rincian = [cash && `${formatIDR(cash)} cash`, tf && `${formatIDR(tf)} transfer`].filter(Boolean).join(' dan ');
    window.showModal("Uang sudah lengkap?", `Pastikan ${rincian || formatIDR(0)} dari ${bayarRata.length} orang sudah diterima.`, () => {
        if (cash && tf) return window.prosesBayar('MIX', { mixCash: cash, mixTf: tf });
        return window.prosesBayar(tf ? 'TRANSFER' : 'CASH');
    });
};

// PILIH METODE BAYAR (layar mendatar)
window.bukaBayar = () => {
    if (cart.length === 0) return showToast("Keranjang masih kosong.", "error");
    document.getElementById('modalBayar').classList.remove('hidden');
};
window.tutupBayar = () => document.getElementById('modalBayar').classList.add('hidden');
window.pilihMetode = (bukaMetode) => {
    window.tutupBayar();
    bukaMetode();
};

// BAYAR CASH
window.bukaBayarCash = () => {
    if (cart.length === 0) return showToast("Keranjang masih kosong.", "error");
    const { sisa } = tagihanBayar();
    document.getElementById('cashTagihan').innerText = formatIDR(sisa);
    document.getElementById('cashDiterima').value = '';
    const pecahan = [...new Set([sisa, ...[20000, 50000, 100000].map(p => Math.ceil(sisa / p) * p)])].sort((a, b) => a - b);
    document.getElementById('cashPilihan').innerHTML = pecahan.map(n => `<button type="button" onclick="isiCash(${n})" class="py-3 px-2 bg-slate-100 hover:bg-slate-200 text-slate-800 text-sm font-bold rounded-xl">${n === sisa ? 'Uang pas' : formatIDR(n)}</button>`).join('');
    window.hitungKembalian();
    document.getElementById('modalCash').classList.remove('hidden');
    document.getElementById('cashDiterima').focus();
};
window.tutupBayarCash = () => document.getElementById('modalCash').classList.add('hidden');
window.isiCash = (nominal) => {
    document.getElementById('cashDiterima').value = nominal.toLocaleString('id-ID');
    window.hitungKembalian();
};
window.hitungKembalian = () => {
    const selisih = getCleanNumber(document.getElementById('cashDiterima').value) - tagihanBayar().sisa;
    document.getElementById('cashKembalianLabel').innerText = selisih < 0 ? 'Kurang' : 'Kembalian';
    const el = document.getElementById('cashKembalian');
    el.innerText = formatIDR(Math.abs(selisih));
    el.className = `text-2xl font-bold ${selisih < 0 ? 'text-rose-600' : 'text-emerald-700'}`;
    document.getElementById('btnProsesCash').disabled = selisih < 0;
};
window.prosesCash = (event) => {
    event.preventDefault();
    const diterima = getCleanNumber(document.getElementById('cashDiterima').value);
    const { sisa } = tagihanBayar();
    if (diterima < sisa) return;
    window.tutupBayarCash();
    return window.prosesBayar('CASH', { uangDiterima: diterima, kembalian: diterima - sisa });
};

// MIX PAY
window.bukaMixPay = () => {
    if(cart.length === 0) return showToast("Keranjang masih kosong.", "error");
    document.getElementById('mixTotalTagihan').innerText = formatIDR(tagihanBayar().sisa); 
    document.getElementById('mixInputCash').value = ''; 
    document.getElementById('mixInputTf').value = ''; 
    document.getElementById('modalMixPay').classList.remove('hidden');
};

window.hitungMix = (sumber) => {
    const dari = document.getElementById(sumber === 'CASH' ? 'mixInputCash' : 'mixInputTf');
    const ke = document.getElementById(sumber === 'CASH' ? 'mixInputTf' : 'mixInputCash');
    const sisa = Math.max(0, tagihanBayar().sisa - getCleanNumber(dari.value));
    ke.value = sisa > 0 ? sisa.toLocaleString('id-ID') : '';
};

window.prosesMixPay = () => {
    const cashPay = getCleanNumber(document.getElementById('mixInputCash').value); 
    const tfPay = getCleanNumber(document.getElementById('mixInputTf').value);
    const { sisa } = tagihanBayar();
    if (cashPay <= 0 || tfPay <= 0) return showToast("Isi nominal cash dan transfer.", "error"); 
    if (cashPay + tfPay !== sisa) return showToast(`Cash dan transfer harus pas ${formatIDR(sisa)}.`, "error"); 
    document.getElementById('modalMixPay').classList.add('hidden'); 
    return window.prosesBayar('MIX', { mixCash: cashPay, mixTf: tfPay });
};

window.bayarTransfer = () => {
    if (cart.length === 0) return showToast("Keranjang masih kosong.", "error");
    window.showModal("Pembayaran transfer", `Pastikan ${formatIDR(tagihanBayar().sisa)} sudah masuk.`, () => window.prosesBayar('TRANSFER'));
};

// PROSES BAYAR UTAMA
window.prosesBayar = async (metode, rincian = {}) => {
    if (cart.length === 0) return showToast("Keranjang masih kosong.", "error"); 
    if (notaAktifBerubah()) return;
    
    const bagian = yangDibayar();
    if (bagian.isi.length === 0) return showToast("Pilih pesanan yang dibayar dulu.", "error");
    const { tagihan } = bagian;
    const namaPembayar = splitTerbuka && modeSplit === 'item' ? document.getElementById('inputSplitName').value.trim() : '';
    const dateStr = getTodayYMD(); 
    // Nota batal ikut dihitung supaya nomornya tidak terpakai lagi
    const nomorTerakhir = Math.max(0, ...[...transactionsDB, ...trashedBillsDB].filter(t => t.tanggal === dateStr).map(t => parseInt(t.noNota) || 0));
    
    const payload = { 
        waktu: getTimestampStr(), 
        tanggal: dateStr, 
        timestamp: Date.now(), 
        kasir: currentUser.nama, 
        kasirUid: currentUser.uid,
        tipeOrder: tipeOrder, 
        pembayaran: metode, 
        total: tagihan.sisa, // Hanya uang yang diterima sekarang
        totalBayar: tagihan.total, 
        subtotal: bagian.subtotal, 
        diskonRp: tagihan.diskonRp,
        dpRp: tagihan.dpDipakai, 
        gojekFee: tagihan.gojekFee, 
        cart: bagian.isi, 
        customer: namaPembayar || document.getElementById('cartCustomer').value || 'Umum', 
        meja: document.getElementById('cartMeja').value || '-', 
        noNota: (nomorTerakhir + 1).toString().padStart(2, '0'), 
        status: 'Aktif', 
        discountInfo: bagian.diskon,
        ...rincian
    };
    const terkunci = bukuTerkunci(dateStr);

    let idSisa = null;
    const berhasil = await kirim("Memproses pembayaran...", "Pembayaran tercatat.", batch => {
        batch.set(doc(getColRef('transactions')), payload);
        idSisa = simpanSisa(batch, bagian);
    });
    if (!berhasil) return;

    window.lastPrintedPayload = payload; 
    lanjutkanSisa(bagian, idSisa);
    // Dipisah dari pembayaran: kalau stok bermasalah, uang yang sudah diterima tetap tercatat
    const stokBerhasil = await kirim("Memotong stok...", "Pembayaran tercatat.", batch => sesuaikanStok(batch, [], payload.cart), { senyap: true });
    cetakStrukPreview(payload, true); 
    if (!stokBerhasil) showToast("Pembayaran sudah tercatat, jangan diulang. Stoknya gagal dipotong, beri tahu manager.", "error");
    else if (terkunci) showToast("Tercatat, tapi tutup buku hari ini sudah dikunci. Minta manager membuka kunci agar totalnya diperbarui.", "error");
};

// EDIT NOTA
let editingTrxId = null; 
let originalTrxData = null;

window.editNotaManager = (id) => {
    const trx = transactionsDB.find(t => t.id === id); 
    if (!trx || tolakBukuTerkunci(trx.tanggal)) return;
    if (cart.length > 0) return showToast("Bayar, tunda, atau kosongkan keranjang dulu sebelum mengedit nota.", "error");
    
    editingTrxId = id; 
    originalTrxData = JSON.parse(JSON.stringify(trx)); 
    cart = JSON.parse(JSON.stringify(trx.cart)); 
    discountInfo = trx.discountInfo ? { ...trx.discountInfo } : { type: 'Rp', value: trx.diskonRp || 0, amount: trx.diskonRp || 0 };
    
    document.getElementById('cartCustomer').value = trx.customer; 
    document.getElementById('cartMeja').value = trx.meja; 
    document.getElementById('editMetodeMix').hidden = trx.pembayaran !== 'MIX';
    document.getElementById('editMetodeBayar').value = trx.pembayaran || 'CASH'; 
    document.getElementById('titleKeranjang').innerText = "Edit nota #" + trx.noNota;
    document.getElementById('bayarNormalDiv').classList.add('hidden'); 
    document.getElementById('bayarEditDiv').classList.remove('hidden');
    document.getElementById('panelKeranjang').classList.add('mode-edit');
    setTipeOrder(trx.tipeOrder); 
    window.switchTab('kasir');
    window.bukaKeranjang();
};

window.batalEditNota = () => { 
    editingTrxId = null; 
    originalTrxData = null; 
    document.getElementById('titleKeranjang').innerText = "Pesanan"; 
    clearCart(); 
    document.getElementById('bayarNormalDiv').classList.remove('hidden'); 
    document.getElementById('bayarEditDiv').classList.add('hidden');
    document.getElementById('panelKeranjang').classList.remove('mode-edit');
    window.switchTab('laporan');
};

const isiNota = (items) => items.map(c => `${c.qty} ${c.nama}`).join(', ');
const ringkasNota = (nota) => ({ total: nota.total, pembayaran: nota.pembayaran, isi: isiNota(nota.cart) });

window.simpanEditNota = async () => {
    if (!editingTrxId || tolakBukuTerkunci(originalTrxData.tanggal)) return; 
    if (cart.length === 0) return showToast("Nota tidak boleh kosong. Batalkan nota lewat tombol hapus di Laporan Nota.", "error");
    if (!transactionsDB.some(t => t.id === editingTrxId)) return showToast("Nota ini sudah dibatalkan di perangkat lain.", "error");
    
    const tagihan = tagihanKeranjang();
    const payload = { 
        total: tagihan.sisa,
        dpRp: tagihan.dpDipakai, 
        totalBayar: tagihan.total, 
        subtotal: subtotalCart, 
        diskonRp: tagihan.diskonRp, 
        gojekFee: tagihan.gojekFee, 
        cart: cart, 
        customer: document.getElementById('cartCustomer').value || 'Umum', 
        meja: document.getElementById('cartMeja').value || '-', 
        tipeOrder: tipeOrder, 
        discountInfo: discountInfo, 
        pembayaran: document.getElementById('editMetodeBayar').value,
        dieditOleh: currentUser.nama,
        dieditUid: currentUser.uid,
        dieditPada: getTimestampStr()
    };

    if (payload.pembayaran !== originalTrxData.pembayaran || tagihan.sisa !== originalTrxData.total) {
        payload.uangDiterima = null; // Kembalian lama tidak berlaku lagi
        payload.kembalian = null;
    }
    // Nota MIX yang totalnya berubah: transfer tetap, selisihnya masuk ke cash
    if (payload.pembayaran === 'MIX') {
        if (tagihan.sisa !== originalTrxData.total) {
            const mixTf = originalTrxData.mixTf || 0;
            if (tagihan.sisa < mixTf) return showToast("Total baru lebih kecil dari uang transfer. Ganti metode bayarnya.", "error");
            payload.mixTf = mixTf;
            payload.mixCash = tagihan.sisa - mixTf;
        }
    } else if (originalTrxData.pembayaran === 'MIX') {
        payload.mixCash = 0;
        payload.mixTf = 0;
    }
    
    // Untuk menu Batal & Edit milik manager
    payload.dieditTimestamp = Date.now();
    payload.riwayatEdit = [...(originalTrxData.riwayatEdit || []), { timestamp: payload.dieditTimestamp, oleh: currentUser.nama, dari: ringkasNota(originalTrxData), jadi: ringkasNota(payload) }];

    const berhasil = await kirim("Menyimpan perubahan...", "Nota diperbarui.", batch => {
        batch.set(getDocRef('transactions', editingTrxId), payload, { merge: true });
        sesuaikanStok(batch, originalTrxData.cart, cart);
    });
    if (!berhasil) return;
    lupakanArsip('transactions', originalTrxData.tanggal);
    window.batalEditNota();
};

// LAPORAN TRANSAKSI
window.renderLaporanUI = async () => {
    const filterTgl = document.getElementById('filterTglLaporan').value; 
    const filterTipe = document.getElementById('filterTipeLaporan') ? document.getElementById('filterTipeLaporan').value : 'ALL'; 
    const filterMetode = document.getElementById('filterMetodeLaporan') ? document.getElementById('filterMetodeLaporan').value : 'ALL';
    
    if(!filterTgl) return; 
    const yesterdayStr = geserTanggal(filterTgl, -1); 
    const termuat = await muatRentang([['transactions', filterTgl, filterTgl], ['close_registers', filterTgl, filterTgl]]);
    const catatanAngsulan = termuat && await muatAngsulan(filterTgl);
    if (document.getElementById('filterTglLaporan').value !== filterTgl) return;
    
    let totCash = 0, totTF = 0; 
    const tbl = document.getElementById('tblLaporanTrx'); 
    tbl.innerHTML = '';
    if (!termuat) {
        ['totLaporanCash', 'totLaporanTF', 'totLaporanOmset', 'totLaporanAngsulanText'].forEach(id => { document.getElementById(id).innerText = '-'; });
        tbl.innerHTML = barisKosong(7, "Nota tanggal ini belum bisa dimuat. Cek internet, lalu tekan tombol segarkan di atas.");
        return false;
    }
    
    const angsulanAwal = catatanAngsulan.angsulanDitinggal || 0;
    document.getElementById('totLaporanAngsulanText').innerText = catatanAngsulan ? formatIDR(angsulanAwal) : '-';

    let filteredTrx = transactionsDB.filter(t => t.tanggal === filterTgl && t.status === 'Aktif');
    
    if(filterTipe !== 'ALL') filteredTrx = filteredTrx.filter(t => t.tipeOrder === filterTipe); 
    if(filterMetode !== 'ALL') filteredTrx = filteredTrx.filter(t => t.pembayaran === filterMetode || (filterMetode === 'MIX' && t.pembayaran === 'MIX'));

    let baris = ''; // Dikumpulkan dulu: menambah ke tabel satu per satu lambat saat notanya ratusan
    filteredTrx.sort((a,b) => b.timestamp - a.timestamp).forEach(item => {
        if (item.pembayaran === 'CASH') totCash += item.total; 
        else if (item.pembayaran === 'TRANSFER') totTF += item.total; 
        else if (item.pembayaran === 'MIX') { 
            totCash += (item.mixCash || 0); 
            totTF += (item.mixTf || 0); 
        }
        
        let btnEdit = ''; 
        if (currentUser && currentUser.role === 'kasir') { 
            btnEdit = `<button data-id="${esc(item.id)}" onclick="editNotaManager(this.dataset.id)" title="Edit nota" aria-label="Edit nota" class="w-11 h-11 text-blue-600 hover:text-white hover:bg-blue-600 rounded-xl transition border border-slate-200 mr-2"><i class="fas fa-edit text-sm"></i></button>`; 
        }
        
        let gojekTag = item.gojekFee > 0 ? `<br><span class="text-xs text-rose-500 bg-rose-50 px-1 rounded inline-block mt-0.5 border border-rose-100">Pot. App: -${formatIDRPlain(item.gojekFee)}</span>` : ''; 
        let payBadgeColor = item.pembayaran === 'CASH' ? 'bg-emerald-100 text-emerald-700' : (item.pembayaran === 'MIX' ? 'bg-purple-100 text-purple-700' : 'bg-blue-100 text-blue-700');
        
        baris += `<tr data-id="${esc(item.id)}" onclick="if (!event.target.closest('button')) lihatStruk(this.dataset.id)" class="cursor-pointer hover:bg-slate-50 transition border-b border-slate-50"><td class="p-4 pl-5 font-black text-slate-800">#${esc(item.noNota)}</td><td class="p-4 text-slate-500 font-bold">${esc(jamDariWaktu(item.waktu))}</td><td class="p-4 font-black">${esc(item.customer)} <span class="text-xs text-slate-500">(${esc(item.meja)})</span></td><td class="p-4 text-xs font-bold text-slate-600">${esc(item.kasir)}</td><td class="p-4 text-center"><span class="px-2 py-1 rounded-md text-xs font-black ${payBadgeColor}">${{ CASH: 'Cash', TRANSFER: 'Transfer', MIX: 'Campur' }[item.pembayaran] || esc(item.pembayaran)}</span><span class="tipe-order block mt-1 text-xs text-slate-600 font-semibold">${item.tipeOrder === 'DineIn' ? 'Dine in' : esc(item.tipeOrder)}</span></td><td class="p-4 text-right font-black tracking-tight text-slate-800">${formatIDR(item.total)}${gojekTag}</td><td class="py-2 px-4 text-center whitespace-nowrap"><button data-id="${esc(item.id)}" onclick="lihatStruk(this.dataset.id)" title="Lihat struk" aria-label="Lihat struk" class="w-11 h-11 text-emerald-700 hover:text-white hover:bg-emerald-700 rounded-xl transition border border-slate-200 mr-2"><i class="fas fa-receipt text-sm"></i></button>${btnEdit}<button data-id="${esc(item.id)}" onclick="hapusNota(this.dataset.id)" title="Batalkan nota" aria-label="Batalkan nota" class="w-11 h-11 text-rose-600 hover:text-white hover:bg-rose-600 rounded-xl transition border border-slate-200"><i class="fas fa-trash-alt text-sm"></i></button></td></tr>`;
    });
    
    tbl.innerHTML = baris || barisKosong(7, "Belum ada nota untuk pilihan ini.");
    document.getElementById('totLaporanCash').innerText = formatIDR(totCash); 
    document.getElementById('totLaporanTF').innerText = formatIDR(totTF); 
    document.getElementById('totLaporanOmset').innerText = formatIDR(totCash + totTF);
};

window.lihatStruk = (id) => {
    const trx = transactionsDB.find(t => t.id === id);
    if (!trx) return showToast("Nota ini sudah tidak ada. Mungkin dibatalkan di perangkat lain.", "error");
    window.lastPrintedPayload = trx;
    cetakStrukPreview(trx);
};

window.hapusNota = (id) => { 
    const trx = transactionsDB.find(t => t.id === id); 
    if (!trx || trx.status !== 'Aktif' || tolakBukuTerkunci(trx.tanggal)) return;
    window.showModal("Batalkan transaksi", `Nota #${trx.noNota} dibatalkan, stok dikembalikan, dan nota dipindah ke Tong Sampah.`, async () => { 
        if (!transactionsDB.some(t => t.id === id)) return showToast("Nota ini sudah dibatalkan di perangkat lain.", "error");
        const berhasil = await kirim("Membatalkan nota...", "Nota dibatalkan.", batch => {
            sesuaikanStok(batch, trx.cart, []);
            pindahKeSampah(batch, 'transactions', trx);
        });
        if (!berhasil) return;
        lupakanArsip('transactions', trx.tanggal);
        window.renderLaporanUI();
    }); 
};

// PENGELUARAN
window.renderPengeluaranUI = () => { 
    let totOut = 0; 
    const tbl = document.getElementById('tblPengeluaran'); 
    tbl.innerHTML = ''; 
    
    expensesDB.filter(e => e.tanggal === getTodayYMD()).sort((a,b) => b.timestamp - a.timestamp).forEach(o => { 
        totOut += o.nominal; 
        tbl.innerHTML += `<tr class="hover:bg-slate-50 transition border-b border-slate-50"><td class="p-4 pl-5 text-slate-500 font-bold">${esc(jamDariWaktu(o.waktu))}</td><td class="p-4 font-black text-slate-800">${esc(o.deskripsi)}</td><td class="p-4 text-right font-black text-rose-600 tracking-tight">${formatIDR(o.nominal)}</td><td class="p-4 text-center"><button data-id="${esc(o.id)}" onclick="hapusPengeluaran(this.dataset.id)" title="Hapus pengeluaran" aria-label="Hapus pengeluaran" class="w-11 h-11 text-rose-600 hover:bg-rose-50 rounded-xl transition"><i class="fas fa-trash-alt"></i></button></td></tr>`;
    });
    if (!tbl.innerHTML) tbl.innerHTML = barisKosong(4, "Belum ada pengeluaran hari ini.");
    document.getElementById('totOutHarian').innerText = "Total: " + formatIDR(totOut); 
};

window.simpanPengeluaran = async () => { 
    if (tolakBukuTerkunci(getTodayYMD())) return;
    const deskripsi = document.getElementById('outDeskripsi').value.trim(); 
    const nominal = getCleanNumber(document.getElementById('outNominal').value); 
    if (!deskripsi || nominal <= 0) return showToast("Isi keterangan dan nominalnya.", "error"); 
    
    const berhasil = await kirim("Menyimpan...", "Pengeluaran dicatat.", batch => batch.set(doc(getColRef('expenses')), { 
        waktu: getTimestampStr(), 
        tanggal: getTodayYMD(), 
        timestamp: Date.now(), 
        kasir: currentUser.nama, 
        deskripsi: deskripsi, 
        nominal: nominal 
    })); 
    if (!berhasil) return;
    document.getElementById('outDeskripsi').value = ''; 
    document.getElementById('outNominal').value = ''; 
};

window.hapusPengeluaran = (id) => { 
    const data = expensesDB.find(e => e.id === id);
    if (!data || tolakBukuTerkunci(data.tanggal)) return;
    window.showModal("Hapus pengeluaran", `"${data.deskripsi}" sebesar ${formatIDR(data.nominal)} dipindah ke Tong Sampah. Manager bisa melihatnya.`, () =>
        kirim("Menghapus...", "Pengeluaran dipindah ke Tong Sampah.", batch => pindahKeSampah(batch, 'expenses', data)));
};

// TUTUP BUKU
// Satu tanggal satu tutup buku, siapa pun kasirnya, karena totalnya mencakup semua nota hari itu.
// Catatan angsulan dari manager tidak punya penjualanCash, jadi tidak dianggap tutup buku.
const cariTutupBuku = (tanggal) => closeRegistersDB.find(c => c.tanggal === tanggal && c.penjualanCash !== undefined);

// Angsulan dari tutup buku didahulukan. Catatan manager dipakai kalau tanggal itu tidak punya tutup buku.
const cariAngsulan = (tanggal) => cariTutupBuku(tanggal) || closeRegistersDB.find(c => c.tanggal === tanggal);

// Uang yang ditinggal di laci pada tutup buku terakhir sebelum tanggal ini, walau ada hari libur di antaranya.
// Hasilnya {} kalau belum pernah ada, atau false kalau datanya gagal dimuat.
const muatAngsulan = async (tanggal) => {
    const kemarin = geserTanggal(tanggal, -1);
    for (const hari of [HARI_PANTAUAN.close_registers, 60]) {
        const awal = geserTanggal(tanggal, -hari);
        if (!await muatRentang([['close_registers', awal, kemarin]])) return false;
        const terakhir = closeRegistersDB.map(c => c.tanggal).filter(t => t >= awal && t <= kemarin).sort().at(-1);
        if (terakhir) return cariAngsulan(terakhir);
    }
    return {};
};

// Nota tersimpan dari tanggal ini atau sebelumnya, yang uangnya belum masuk hitungan tutup buku
const notaBelumDibayar = (tanggal) => {
    const daftar = savedBillsDB.filter(s => geserTanggal(tanggal, 1) > ymdLokal(s.timestamp));
    return { jumlah: daftar.length, total: daftar.reduce((sum, s) => sum + sisaNotaTunda(s), 0) };
};

let tbGlobal = { cash: 0, tf: 0, out: 0, angsulanAwal: 0 };
let isianTutupBuku = ''; // Tutup buku yang angkanya sedang tampil di kolom isian

window.renderTutupBukuUI = async () => {
    if(currentUser && currentUser.role === 'admin') {
        document.getElementById('tb-kasir-view').classList.add('hidden'); 
        document.getElementById('tb-manager-view').classList.remove('hidden');
        
        if(!document.getElementById('filterTbManager').value) { 
            const d = new Date(); 
            document.getElementById('filterTbManager').value = `${d.getFullYear()}-${(d.getMonth()+1).toString().padStart(2,'0')}`; 
        } 
        return window.renderManagerTutupBuku();
    } else {
        document.getElementById('tb-manager-view').classList.add('hidden'); 
        document.getElementById('tb-kasir-view').classList.remove('hidden');
        
        let dateInput = document.getElementById('tbInputTanggal'); 
        if(!dateInput.value) dateInput.value = getTodayYMD(); 
        const selectedDate = dateInput.value;
        const btnSubmit = document.getElementById('btnSubmitTb'); 
        const alertLock = document.getElementById('tbLockAlert');
        const infoNota = document.getElementById('tbNotaTerbuka');
        
        const catatanAngsulan = await muatRentang([['transactions', selectedDate, selectedDate], ['expenses', selectedDate, selectedDate], ['close_registers', selectedDate, selectedDate]])
            && await muatAngsulan(selectedDate);
        if (dateInput.value !== selectedDate) return false;
        if (!catatanAngsulan) {
            document.getElementById('tbAngsulanAsal').innerText = '';
            infoNota.classList.add('hidden');
            ['tbAngsulanAwalText', 'tbTotalCash', 'tbTotalTF', 'tbTotalOut', 'tbSetoranCash'].forEach(id => { document.getElementById(id).innerText = '-'; });
            btnSubmit.classList.add('hidden'); 
            alertLock.innerText = 'Data tanggal ini belum bisa dimuat. Cek internet, lalu tekan tombol segarkan di atas.'; 
            alertLock.className = 'bg-rose-50 text-rose-700 font-bold text-sm p-3 rounded-xl text-center mb-4 border border-rose-200'; 
            return false;
        }
        
        tbGlobal.cash = 0; 
        tbGlobal.tf = 0; 
        tbGlobal.out = 0;
        
        transactionsDB.filter(t => t.tanggal === selectedDate && t.status === 'Aktif').forEach(t => { 
            if(t.pembayaran === 'CASH') tbGlobal.cash += t.total; 
            else if(t.pembayaran === 'TRANSFER') tbGlobal.tf += t.total; 
            else if(t.pembayaran === 'MIX') { tbGlobal.cash += (t.mixCash || 0); tbGlobal.tf += (t.mixTf || 0); } 
        });
        
        expensesDB.filter(e => e.tanggal === selectedDate).forEach(e => { tbGlobal.out += e.nominal; });
        
        const existing = cariTutupBuku(selectedDate); 
        const terkunci = Boolean(existing) && !existing.isUnlocked;
        // Yang sudah dikunci menampilkan angka saat dikirim, sama seperti yang dilihat manager
        tbGlobal.angsulanAwal = (terkunci ? existing.angsulanAwal : catatanAngsulan.angsulanDitinggal) || 0;
        document.getElementById('tbAngsulanAsal').innerText = terkunci ? '' : !catatanAngsulan.tanggal ? ', belum ada catatan' : catatanAngsulan.tanggal === geserTanggal(selectedDate, -1) ? ', dari kemarin' : `, dari ${formatTgl(catatanAngsulan.tanggal)}`;

        const belumDibayar = notaBelumDibayar(selectedDate);
        infoNota.classList.toggle('hidden', terkunci || !belumDibayar.jumlah);
        document.getElementById('tbNotaTerbukaTeks').innerText = `${belumDibayar.jumlah} nota belum dibayar, ${formatIDR(belumDibayar.total)}. Belum masuk hitungan di atas.`;
        
        document.getElementById('tbAngsulanAwalText').innerText = formatIDR(tbGlobal.angsulanAwal); 
        document.getElementById('tbTotalCash').innerText = "+ " + formatIDR(tbGlobal.cash); 
        document.getElementById('tbTotalTF').innerText = "+ " + formatIDR(tbGlobal.tf); 
        document.getElementById('tbTotalOut').innerText = "- " + formatIDR(tbGlobal.out); 

        // Kolom diisi dari tutup buku yang tersimpan, supaya revisi tidak menghapus angsulan yang lupa diketik ulang.
        // Ketikan kasir tidak ditimpa selama tutup bukunya masih yang sama.
        const isian = [selectedDate, existing?.id, existing?.isUnlocked, existing?.setoranCashReal, existing?.angsulanDitinggal].join('|');
        [['tbInputFisik', existing?.setoranCashReal], ['tbInputAngsulan', existing?.angsulanDitinggal]].forEach(([id, nilai]) => {
            const kolom = document.getElementById(id);
            if (isian !== isianTutupBuku) kolom.value = existing ? (nilai || 0).toLocaleString('id-ID') : '';
            kolom.disabled = terkunci;
        });
        isianTutupBuku = isian;
        window.hitungSetoran();
        
        if (existing) { 
            if (!existing.isUnlocked) { 
                btnSubmit.classList.add('hidden'); 
                alertLock.classList.remove('hidden'); 
                alertLock.innerHTML = '<i class="fas fa-lock mr-2"></i> Tutup buku sudah dikirim oleh ' + esc(existing.kasir) + ' dan dikunci.'; 
                alertLock.className = 'bg-slate-100 text-slate-500 font-bold text-xs p-3 rounded-xl text-center mb-4 border border-slate-200'; 
            } else { 
                btnSubmit.classList.remove('hidden'); 
                alertLock.classList.remove('hidden'); 
                btnSubmit.innerHTML = '<i class="fas fa-edit"></i><span>Kirim revisi</span>'; 
                btnSubmit.className = 'w-full min-h-[52px] tombol-emas hover:brightness-105 text-slate-900 font-bold text-base rounded-xl transition flex items-center justify-center space-x-2'; 
                alertLock.innerHTML = '<i class="fas fa-unlock mr-2"></i> Mode Revisi Aktif. Silakan perbarui total setoran.'; 
                alertLock.className = 'bg-blue-50 text-blue-600 font-bold text-xs p-3 rounded-xl text-center mb-4 border border-blue-200'; 
            } 
        } else { 
            btnSubmit.classList.remove('hidden'); 
            alertLock.classList.add('hidden'); 
            btnSubmit.innerHTML = '<i class="fas fa-paper-plane"></i><span>Kirim tutup buku</span>'; 
            btnSubmit.className = 'w-full min-h-[52px] tombol-emas hover:brightness-105 text-slate-900 font-bold text-base rounded-xl transition flex items-center justify-center space-x-2'; 
        }
        return true;
    }
};

window.renderManagerTutupBuku = async () => {
    const bln = document.getElementById('filterTbManager').value; 
    const container = document.getElementById('tbManagerList'); 
    if(!bln) return;
    
    const [tahun, bulan] = bln.split('-').map(Number);
    const akhirBulan = new Date(Date.UTC(tahun, bulan, 0)).toISOString().split('T')[0];
    if (!await muatRentang([['close_registers', bln + '-01', akhirBulan]])) return false;
    if (document.getElementById('filterTbManager').value !== bln) return;
    
    container.innerHTML = ''; 
    const data = closeRegistersDB.filter(c => c.tanggal.startsWith(bln) && c.penjualanCash !== undefined).sort((a,b) => b.timestamp - a.timestamp);
    
    if(data.length === 0) { 
        container.innerHTML = `<div class="col-span-full p-8 text-center text-slate-500 font-bold bg-white border border-slate-200 border-dashed rounded-3xl mt-2"><i class="fas fa-folder-open text-3xl mb-2 opacity-50 block"></i>Belum ada data Tutup Buku di bulan ini.</div>`; 
        return; 
    }
    
    data.forEach(d => { 
        let seharusnya = Math.max(0, (d.setoranCashReal || 0) - (d.selisihSetoran || 0));
        const selisih = d.selisihSetoran;
        const status = selisih == null ? '<span class="text-slate-600">Tidak dicatat</span>' : selisih === 0 ? '<span class="text-emerald-700">Cocok</span>' : selisih > 0 ? `<span class="text-blue-700">Lebih ${formatIDR(selisih)}</span>` : `<span class="text-rose-700">Kurang ${formatIDR(-selisih)}</span>`;
        const kunci = d.isUnlocked ? '<span class="text-amber-800"><i class="fas fa-unlock mr-1.5"></i>Sedang direvisi kasir</span>' : '<i class="fas fa-lock mr-1.5"></i>Terkunci';
        container.innerHTML += `<div role="button" tabindex="0" data-id="${esc(d.id)}" onclick="bukaDetailTbManager(this.dataset.id)" class="kotak p-4 cursor-pointer hover:border-amber-400 transition"><div class="flex justify-between items-baseline gap-2"><span class="font-bold text-slate-900">${formatTgl(d.tanggal)}</span><span class="text-sm text-slate-600 truncate">${esc(d.kasir)}</span></div><p class="text-xl font-bold text-slate-900 mt-2">${formatIDR(d.setoranCashReal)}</p><p class="text-sm text-slate-600">dari ${formatIDR(seharusnya)} seharusnya</p><div class="flex justify-between gap-2 mt-3 pt-3 border-t border-slate-100 text-sm font-semibold">${status}<span class="text-slate-600 font-medium">${kunci}</span></div></div>`;
    });
};

window.bukaDetailTbManager = (id) => {
    const tb = closeRegistersDB.find(c => c.id === id); 
    if(!tb) return;
    
    document.getElementById('detailTbTgl').innerText = tb.tanggal; 
    document.getElementById('detailTbKasir').innerText = tb.kasir; 
    document.getElementById('detailTbAwal').innerText = formatIDR(tb.angsulanAwal); 
    document.getElementById('detailTbOut').innerText = formatIDR(tb.pengeluaran); 
    document.getElementById('detailTbCash').innerText = formatIDR(tb.penjualanCash); 
    document.getElementById('detailTbTf').innerText = formatIDR(tb.penjualanTf); 
    document.getElementById('detailTbAngsulan').innerText = formatIDR(tb.angsulanDitinggal); 
    document.getElementById('detailTbSetoran').innerText = formatIDR(tb.setoranCashReal);
    
    let elSelisih = document.getElementById('detailTbSelisih'); 
    elSelisih.innerText = tb.selisihSetoran == null ? 'Tidak dicatat' : tb.selisihSetoran === 0 ? 'PAS (KLOP)' : (tb.selisihSetoran > 0 ? `+ ${formatIDR(tb.selisihSetoran)}` : `- ${formatIDR(Math.abs(tb.selisihSetoran))}`); 
    elSelisih.className = `font-black ${tb.selisihSetoran == null ? 'text-slate-600' : tb.selisihSetoran === 0 ? 'text-emerald-600' : (tb.selisihSetoran > 0 ? 'text-blue-600' : 'text-rose-600')}`;
    
    document.getElementById('btnUnlockTb').onclick = () => bukaKunciTbManager(id); 
    document.getElementById('btnEditTbFull').onclick = () => { document.getElementById('modalDetailTbManager').classList.add('hidden'); bukaModalEditTbManager(id); };
    
    if(tb.isUnlocked) document.getElementById('btnUnlockTb').classList.add('hidden'); 
    else document.getElementById('btnUnlockTb').classList.remove('hidden'); 
    
    document.getElementById('modalDetailTbManager').classList.remove('hidden');
};

window.bukaKunciTbManager = async (id) => { 
    const berhasil = await kirim("Membuka kunci...", "Kasir bisa merevisi tutup buku ini.", batch => batch.set(getDocRef('close_registers', id), { isUnlocked: true }, { merge: true }));
    if (!berhasil) return;
    lupakanArsip('close_registers', closeRegistersDB.find(c => c.id === id)?.tanggal);
    document.getElementById('modalDetailTbManager').classList.add('hidden'); 
    renderManagerTutupBuku(); 
};

window.bukaModalEditTbManager = (id) => { 
    const tb = closeRegistersDB.find(c => c.id === id); 
    if(!tb) return; 
    
    document.getElementById('editTbDocId').value = tb.id; 
    document.getElementById('editTbAngsulanAwal').value = tb.angsulanAwal ? tb.angsulanAwal.toLocaleString('id-ID') : 0; 
    document.getElementById('editTbCash').value = tb.penjualanCash ? tb.penjualanCash.toLocaleString('id-ID') : 0; 
    document.getElementById('editTbTf').value = tb.penjualanTf ? tb.penjualanTf.toLocaleString('id-ID') : 0; 
    document.getElementById('editTbOut').value = tb.pengeluaran ? tb.pengeluaran.toLocaleString('id-ID') : 0; 
    document.getElementById('editTbSetoran').value = tb.setoranCashReal ? tb.setoranCashReal.toLocaleString('id-ID') : 0; 
    document.getElementById('editTbAngsulan').value = tb.angsulanDitinggal ? tb.angsulanDitinggal.toLocaleString('id-ID') : 0; 
    document.getElementById('modalEditTbManager').classList.remove('hidden'); 
};

window.simpanEditTbManager = async () => {
    const id = document.getElementById('editTbDocId').value; 
    const aAwal = getCleanNumber(document.getElementById('editTbAngsulanAwal').value); 
    const pCash = getCleanNumber(document.getElementById('editTbCash').value); 
    const pTf = getCleanNumber(document.getElementById('editTbTf').value); 
    const pOut = getCleanNumber(document.getElementById('editTbOut').value); 
    const setoran = getCleanNumber(document.getElementById('editTbSetoran').value); 
    const angsulan = getCleanNumber(document.getElementById('editTbAngsulan').value);
    
    if(!id) return; 
    const setoranSistem = (aAwal + pCash + pTf) - pOut - angsulan; 
    const berhasil = await kirim("Menyimpan...", "Tutup buku diperbarui.", batch => batch.set(getDocRef('close_registers', id), { 
        angsulanAwal: aAwal, penjualanCash: pCash, penjualanTf: pTf, pengeluaran: pOut, 
        setoranCashReal: setoran, angsulanDitinggal: angsulan, selisihSetoran: setoran - Math.max(0, setoranSistem), 
        totalOmsetKotor: pCash + pTf, isEdited: true, editedAt: getTimestampStr(), editedBy: currentUser.nama 
    }, { merge: true }));
    if (!berhasil) return;
    document.getElementById('modalEditTbManager').classList.add('hidden'); 
    lupakanArsip('close_registers', closeRegistersDB.find(c => c.id === id)?.tanggal);
    window.renderManagerTutupBuku(); 
};

window.hitungSetoran = () => { 
    const angsulanBesok = getCleanNumber(document.getElementById('tbInputAngsulan').value); 
    const setoranSistem = tbGlobal.angsulanAwal + tbGlobal.cash + tbGlobal.tf - tbGlobal.out - angsulanBesok; 
    const fisikStr = document.getElementById('tbInputFisik').value; 
    const fisikReal = getCleanNumber(fisikStr); 
    
    document.getElementById('tbSetoranCash').innerText = formatIDR(Math.max(0, setoranSistem)); 
    const elSelisih = document.getElementById('tbSelisihSetoran'); 
    
    if(fisikStr === '') { 
        elSelisih.innerText = "Rp 0"; elSelisih.className = "text-xl font-black text-slate-800"; 
    } else { 
        const selisih = fisikReal - Math.max(0, setoranSistem); 
        if (selisih === 0) { elSelisih.innerText = "PAS (KLOP)"; elSelisih.className = "text-xl font-black text-emerald-600"; } 
        else if (selisih > 0) { elSelisih.innerText = "+ " + formatIDR(selisih) + " (LEBIH)"; elSelisih.className = "text-xl font-black text-blue-600"; } 
        else { elSelisih.innerText = "- " + formatIDR(Math.abs(selisih)) + " (MINUS)"; elSelisih.className = "text-xl font-black text-rose-600"; } 
    } 
};

window.simpanTutupBuku = async () => {
    const selectedDate = document.getElementById('tbInputTanggal').value; 
    if (selectedDate > getTodayYMD()) return showToast("Tanggal itu belum tiba. Pilih tanggal yang benar.", "error");
    if (!await window.renderTutupBukuUI()) return; // Hitung ulang, siapa tahu ada nota baru sejak layar dibuka
    const existing = cariTutupBuku(selectedDate); 
    
    if (existing && !existing.isUnlocked) return showToast("Sudah Tutup Buku!", "error"); 
    const fisikStr = document.getElementById('tbInputFisik').value; 
    if(fisikStr === '') return showToast("Isi total cash dan transfer dulu.", "error");
    
    const setoranDiisi = getCleanNumber(fisikStr);
    const angsulanDiisi = getCleanNumber(document.getElementById('tbInputAngsulan').value);
    const selisihSekarang = setoranDiisi - Math.max(0, tbGlobal.angsulanAwal + tbGlobal.cash + tbGlobal.tf - tbGlobal.out - angsulanDiisi);
    const belumDibayar = notaBelumDibayar(selectedDate);
    window.bukaModalKirim({
        judul: "Kirim tutup buku?",
        peringatan: "Setelah dikirim, tutup buku langsung dikunci. Hanya manager yang bisa membukanya lagi.",
        ringkasan: [
            ["Tanggal", formatTgl(selectedDate)],
            ...(belumDibayar.jumlah ? [["Nota belum dibayar", `${belumDibayar.jumlah} nota, ${formatIDR(belumDibayar.total)}`, 'text-rose-700']] : []),
            ["Angsulan ditinggal", formatIDR(angsulanDiisi)],
            ["Total setoran", formatIDR(setoranDiisi)],
            ["Selisih", selisihSekarang === 0 ? "Pas" : `${selisihSekarang > 0 ? "Lebih" : "Kurang"} ${formatIDR(Math.abs(selisihSekarang))}`, selisihSekarang === 0 ? 'text-emerald-700' : 'text-rose-700']
        ],
        onKirim: async (namaPengisi) => { 
        if (!await window.renderTutupBukuUI()) return; // Nota bisa bertambah selagi nama diisi
        const existingSekarang = cariTutupBuku(selectedDate);
        if (existingSekarang && !existingSekarang.isUnlocked) return showToast("Tutup buku tanggal ini sudah dikirim perangkat lain.", "error");
        const angsulanBesok = getCleanNumber(document.getElementById('tbInputAngsulan').value); 
        const setoranSistem = tbGlobal.angsulanAwal + tbGlobal.cash + tbGlobal.tf - tbGlobal.out - angsulanBesok; 
        const fisikReal = getCleanNumber(fisikStr); 
        const selisih = fisikReal - Math.max(0, setoranSistem); 
        
        const payload = { 
            tanggal: selectedDate, waktu: getTimestampStr(), timestamp: Date.now(), 
            kasir: namaPengisi, penjualanCash: tbGlobal.cash, penjualanTf: tbGlobal.tf, 
            pengeluaran: tbGlobal.out, angsulanAwal: tbGlobal.angsulanAwal, 
            angsulanDitinggal: angsulanBesok, setoranCashReal: fisikReal, 
            selisihSetoran: selisih, totalOmsetKotor: tbGlobal.cash + tbGlobal.tf, isUnlocked: false 
        }; 
        
        const berhasil = await kirim("Menyimpan...", "Tutup buku tersimpan.", batch => batch.set(existingSekarang ? getDocRef('close_registers', existingSekarang.id) : doc(getColRef('close_registers')), payload, { merge: true }));
        if (!berhasil) return;
        lupakanArsip('close_registers', selectedDate);
        window.renderTutupBukuUI(); 
        }
    });
};

// MANAJEMEN MENU
window.renderKelolaMenu = () => { 
    const tbl = document.getElementById('tblKelolaMenu'); tbl.innerHTML = ''; 
    let categories = [...new Set(menusDB.map(m => katAtas(m)))]; 
    const defaultCats = ['MAKANAN', 'MINUMAN', 'TAMBAHAN']; 
    categories = [...new Set([...defaultCats, ...categories])]; 
    
    const dl = document.getElementById('listKategori'); 
    if(dl) { dl.innerHTML = ''; categories.forEach(c => dl.innerHTML += `<option value="${esc(c)}"></option>`); } 
    
    categories.forEach(cat => { 
        const items = menusDB.filter(m => katAtas(m) === cat).sort((a,b) => (parseInt(a.urutan)||999) - (parseInt(b.urutan)||999)); 
        if (items.length > 0) { 
            tbl.innerHTML += `<tr><td colspan="5" class="p-3 pl-5 bg-slate-50 font-black text-slate-600 text-sm border-y border-slate-100">${esc(namaKategori(cat))}</td></tr>`; 
            items.forEach(m => { tbl.innerHTML += `<tr class="hover:bg-slate-50 transition border-b border-slate-50"><td class="p-4 pl-5 font-black text-slate-800">${esc(m.nama)}</td><td class="p-4 text-center font-bold text-slate-500">${m.urutan || 999}</td><td class="p-4 text-right font-black text-slate-700 tracking-tight">${formatIDR(m.hargaDineIn)}</td><td class="p-4 text-right font-black text-slate-700 tracking-tight">${formatIDR(m.hargaGojek)}</td><td class="py-1.5 px-4 text-center whitespace-nowrap"><button data-id="${esc(m.id)}" onclick="editMenu(this.dataset.id)" title="Edit menu" aria-label="Edit ${esc(m.nama)}" class="w-11 h-11 text-blue-600 hover:bg-blue-50 rounded-xl transition mr-2"><i class="fas fa-edit"></i></button><button data-id="${esc(m.id)}" onclick="hapusMenu(this.dataset.id)" title="Hapus menu" aria-label="Hapus ${esc(m.nama)}" class="w-11 h-11 text-rose-600 hover:bg-rose-50 rounded-xl transition"><i class="fas fa-trash-alt"></i></button></td></tr>`; }); 
        } 
    }); 
};

window.openModalMenu = () => { document.getElementById('menuId').value = ''; document.getElementById('menuNama').value = ''; document.getElementById('menuKategori').value = ''; document.getElementById('menuUrutan').value = ''; document.getElementById('menuHargaDineIn').value = ''; document.getElementById('menuHargaGojek').value = ''; document.getElementById('modalMenu').classList.remove('hidden'); };
window.closeModalMenu = () => document.getElementById('modalMenu').classList.add('hidden');
window.simpanMenuData = async () => { 
    const id = document.getElementById('menuId').value; 
    const payload = { 
        nama: document.getElementById('menuNama').value.trim(), 
        kategori: document.getElementById('menuKategori').value.trim().toUpperCase() || 'UMUM', 
        urutan: parseInt(document.getElementById('menuUrutan').value) || 999, 
        hargaDineIn: getCleanNumber(document.getElementById('menuHargaDineIn').value), 
        hargaGojek: getCleanNumber(document.getElementById('menuHargaGojek').value) 
    }; 
    const lama = menusDB.find(m => m.id === id);
    const gantiNama = !lama || lama.nama !== payload.nama;
    if (!payload.nama) return showToast("Nama menu wajib diisi.", "error"); 
    // Stok terhubung lewat nama menu yang dipisah koma
    if (gantiNama && payload.nama.includes(',')) return showToast("Nama menu tidak boleh memakai koma.", "error");
    if (gantiNama && menusDB.some(m => m.id !== id && m.nama.trim().toLowerCase() === payload.nama.toLowerCase())) return showToast("Sudah ada menu dengan nama itu.", "error");

    const berhasil = await kirim("Menyimpan menu...", "Menu disimpan.", batch => {
        batch.set(id ? getDocRef('menus', id) : doc(getColRef('menus')), payload, { merge: true });
        if (!lama || !gantiNama) return;
        // Stok yang terhubung ikut memakai nama baru
        stocksDB.forEach(stok => {
            const daftar = daftarMenuTerkait(stok);
            const baru = daftar.map(n => n.toLowerCase() === lama.nama.trim().toLowerCase() ? payload.nama : n);
            if (baru.some((n, i) => n !== daftar[i])) batch.set(getDocRef('stocks', stok.id), { menuTerkait: baru.join(', ') }, { merge: true });
        });
    });
    if (berhasil) window.closeModalMenu(); 
};
window.editMenu = (id) => { const m = menusDB.find(item => item.id === id); if (!m) return; document.getElementById('menuId').value = m.id; document.getElementById('menuNama').value = m.nama; document.getElementById('menuKategori').value = m.kategori; document.getElementById('menuUrutan').value = m.urutan || ''; document.getElementById('menuHargaDineIn').value = m.hargaDineIn ? m.hargaDineIn.toLocaleString('id-ID') : ''; document.getElementById('menuHargaGojek').value = m.hargaGojek ? m.hargaGojek.toLocaleString('id-ID') : ''; document.getElementById('modalMenu').classList.remove('hidden'); };
window.hapusMenu = (id) => { 
    const menu = menusDB.find(m => m.id === id);
    window.showModal("Hapus menu", `Hapus "${menu?.nama}" dari daftar menu?`, () => kirim("Menghapus...", "Menu dihapus.", batch => batch.delete(getDocRef('menus', id)))); 
};

// MANAJEMEN STOK GUDANG
window.renderKelolaStok = () => { 
    const container = document.getElementById('containerKelolaStok'); 
    container.innerHTML = ''; 
    let userStocks = currentUser.role === 'admin' ? stocksDB : stocksDB.filter(s => s.role === currentUser.role); 
    const roles = [...new Set(userStocks.map(s => s.role))].filter(r => r);
    if (roles.length === 0) container.innerHTML = '<p class="p-8 text-center text-sm text-slate-600 font-medium">Belum ada barang untuk divisi ini. Tekan Tambah barang untuk mulai mencatat stok.</p>';
    
    roles.forEach(role => {
        const items = userStocks.filter(s => s.role === role);
        if(items.length > 0) {
            let sectionHTML = `<div class="mb-6"><h4 class="judul-kotak mb-3">${namaDivisi(role)}</h4><div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3">`;
            
            items.forEach(s => { 
                const isLow = (parseFloat(s.stokSaatIni)||0) <= (parseFloat(s.stokMinimal)||0); 
                const bgClass = isLow ? 'bg-rose-50 border-rose-300' : 'bg-white border-slate-200';
                const textClass = isLow ? 'text-rose-600' : 'text-slate-800';
                const labelMenipis = isLow ? `<span class="inline-flex items-center mt-1.5 text-xs font-bold text-rose-700"><i class="fas fa-exclamation-circle mr-1"></i>Menipis</span>` : '';
                
                sectionHTML += `<div class="relative p-4 rounded-2xl border ${bgClass} flex flex-col justify-between"><button data-id="${esc(s.id)}" onclick="editStok(this.dataset.id)" title="Edit barang" aria-label="Edit ${esc(s.nama)}" class="absolute top-1 right-1 w-11 h-11 text-slate-500 hover:text-blue-600 hover:bg-white rounded-xl transition"><i class="fas fa-edit text-sm"></i></button><div><h4 class="font-bold text-sm ${textClass} leading-snug pr-9 line-clamp-2">${esc(s.nama)}</h4><p class="text-xs text-slate-600 font-medium mt-1">Minimal ${formatDec(s.stokMinimal)}</p>${labelMenipis}</div><div class="mt-4 flex items-end justify-between border-t ${isLow ?'border-rose-200' : 'border-slate-200'} pt-2"><span class="text-2xl font-black ${isLow ?'text-rose-600' : 'text-slate-800'} tracking-tighter">${formatDec(s.stokSaatIni)}</span><span class="text-xs text-slate-500 font-bold mb-1">${esc(s.satuan)}</span></div></div>`; 
            });
            sectionHTML += `</div></div>`; 
            container.innerHTML += sectionHTML;
        }
    });
};

window.openModalStok = () => { document.getElementById('stokId').value = ''; document.getElementById('stokNama').value = ''; document.getElementById('stokSatuan').value = ''; document.getElementById('stokMinimal').value = ''; document.getElementById('stokSaatIni').value = ''; document.getElementById('stokSaatIni').disabled = false; document.getElementById('stokRolePIC').value = currentUser.role !== 'admin' ? currentUser.role : 'koki'; document.getElementById('stokRolePIC').disabled = currentUser.role !== 'admin'; const container = document.getElementById('containerCheckMenu'); container.innerHTML = ''; menusDB.forEach(m => { container.innerHTML += `<label class="flex items-center space-x-2 text-xs font-black text-slate-600 bg-white p-3 rounded-xl border border-slate-200 cursor-pointer hover:border-amber-400 transition shadow-sm"><input type="checkbox" value="${esc(m.nama)}" class="chk-menu rounded text-amber-500 w-4 h-4"><span class="truncate">${esc(m.nama)}</span></label>`; }); document.getElementById('btnHapusStok').classList.add('hidden'); document.getElementById('modalStok').classList.remove('hidden'); };
window.closeModalStok = () => document.getElementById('modalStok').classList.add('hidden');
window.simpanStokData = async () => { 
    const id = document.getElementById('stokId').value; 
    const payload = { 
        role: document.getElementById('stokRolePIC').value, 
        nama: document.getElementById('stokNama').value.trim(), 
        satuan: document.getElementById('stokSatuan').value.trim(), 
        stokMinimal: parseFloat(document.getElementById('stokMinimal').value) || 0, 
        menuTerkait: Array.from(document.querySelectorAll('.chk-menu:checked')).map(c => c.value).join(', ') 
    }; 
    if(!payload.nama) return showToast("Nama barang wajib diisi.", "error"); 
    if (!id) payload.stokSaatIni = parseFloat(document.getElementById('stokSaatIni').value) || 0; 
    const berhasil = await kirim("Menyimpan barang...", "Barang disimpan.", batch => batch.set(id ? getDocRef('stocks', id) : doc(getColRef('stocks')), payload, { merge: true }));
    if (berhasil) window.closeModalStok(); 
};
window.editStok = (id) => { const s = stocksDB.find(item => item.id === id); if (!s) return; window.openModalStok(); document.getElementById('btnHapusStok').classList.remove('hidden'); document.getElementById('stokId').value = s.id; document.getElementById('stokNama').value = s.nama; document.getElementById('stokSatuan').value = s.satuan; document.getElementById('stokMinimal').value = s.stokMinimal; document.getElementById('stokSaatIni').value = s.stokSaatIni; document.getElementById('stokRolePIC').value = s.role || 'koki'; document.getElementById('stokSaatIni').disabled = true; const selected = (s.menuTerkait || '').split(',').map(m => m.trim().toLowerCase()); document.querySelectorAll('.chk-menu').forEach(c => { if (selected.includes(c.value.toLowerCase())) c.checked = true; }); };
window.hapusStok = (id) => { 
    const stok = stocksDB.find(x => x.id === id);
    window.showModal("Hapus barang", `Hapus "${stok?.nama}" dari stok?`, async () => {
        if (await kirim("Menghapus...", "Barang dihapus.", batch => batch.delete(getDocRef('stocks', id)))) window.closeModalStok();
    }); 
};

// MUTASI STOK
window.loadMutasiDataUI = async () => {
    if(currentUser && currentUser.role === 'admin') {
        document.getElementById('mutasi-staff-view').classList.add('hidden'); 
        document.getElementById('mutasi-manager-view').classList.remove('hidden');
        if(!document.getElementById('filterTglMutasiManager').value) { document.getElementById('filterTglMutasiManager').value = getTodayYMD(); } 
        return window.renderManagerMutasi();
    } else {
        document.getElementById('mutasi-manager-view').classList.add('hidden'); 
        document.getElementById('mutasi-staff-view').classList.remove('hidden');
        
        const tglFilter = document.getElementById('filterTglMutasi').value; 
        if(!tglFilter) return; 
        
        // Beberapa hari sebelumnya ikut diambil untuk mencari sisa stok terakhir
        const termuat = await muatRentang([['transactions', tglFilter, tglFilter], ['stock_mutations', geserTanggal(tglFilter, -3), tglFilter]]);
        if (document.getElementById('filterTglMutasi').value !== tglFilter) return;
        if (!termuat) {
            mutasiDraftHariIni = [];
            document.getElementById('btnSubmitMutasi').classList.add('hidden');
            document.getElementById('mutasiLockedAlert').classList.add('hidden');
            document.getElementById('tblMutasiStok').innerHTML = barisKosong(9, "Mutasi tanggal ini belum bisa dimuat. Cek internet, lalu tekan tombol segarkan di atas.");
            return false;
        }

        let targetStocks = stocksDB.filter(s => s.role === currentUser.role); 
        targetStocks.sort((a, b) => a.nama.localeCompare(b.nama));
        
        const mutasiHariIni = mutasiDB.filter(m => m.tanggal === tglFilter && m.role === currentUser.role); 
        const isLocked = mutasiHariIni.length > 0 && !mutasiHariIni.some(m => m.isUnlocked); 
        const sudahRequest = requestsDB.some(r => r.tanggal === tglFilter && r.role === currentUser.role && r.type === 'unlock_mutasi');
        
        if(isLocked) { 
            document.getElementById('btnSubmitMutasi').classList.add('hidden'); 
            document.getElementById('mutasiPengirim').innerText = mutasiHariIni[0].petugas ? ` oleh ${mutasiHariIni[0].petugas}` : '';
            document.getElementById('mutasiLockedAlert').classList.remove('hidden'); 
            const btnAjukan = document.getElementById('btnAjukanBuka');
            if(sudahRequest) { btnAjukan.innerText = "Menunggu Persetujuan..."; btnAjukan.disabled = true; btnAjukan.classList.add('opacity-50', 'cursor-not-allowed', 'bg-slate-400'); btnAjukan.classList.remove('bg-rose-600', 'hover:bg-rose-700'); } 
            else { btnAjukan.innerText = "Ajukan Buka Kunci"; btnAjukan.disabled = false; btnAjukan.classList.remove('opacity-50', 'cursor-not-allowed', 'bg-slate-400'); btnAjukan.classList.add('bg-rose-600', 'hover:bg-rose-700'); }
        } else { 
            document.getElementById('btnSubmitMutasi').classList.remove('hidden'); 
            document.getElementById('mutasiLockedAlert').classList.add('hidden'); 
        }

        let itemTerjualHariIni = {}; 
        transactionsDB.filter(t => t.tanggal === tglFilter && t.status === 'Aktif').forEach(t => { 
            t.cart.forEach(c => { itemTerjualHariIni[namaMenuAsli(c.nama).toLowerCase()] = (itemTerjualHariIni[namaMenuAsli(c.nama).toLowerCase()] || 0) + c.qty; }); 
        });
        
        mutasiDraftHariIni = [];
        targetStocks.forEach(stokItem => {
            let potongKasir = 0; 
            if(stokItem.menuTerkait) { 
                const menus = stokItem.menuTerkait.split(',').map(m => m.trim().toLowerCase()); 
                for(let terjual in itemTerjualHariIni) { if(menus.includes(terjual)) potongKasir += itemTerjualHariIni[terjual]; } 
            }
            
            const draftKey = `${currentUser.role}_${tglFilter}_${stokItem.id}`; 
            const dLocal = window.mutasiDrafts[draftKey] || {};
            let dataTersimpan = mutasiDB.find(m => m.tanggal === tglFilter && m.idStok === stokItem.id); 
            
            // Cari mutasi terakhir sebelum tanggal yang sedang dibuka
            let riwayatMutasi = mutasiDB.filter(m => m.idStok === stokItem.id && m.tanggal < tglFilter);
            riwayatMutasi.sort((a, b) => a.tanggal.localeCompare(b.tanggal));
            let mutasiTerakhir = riwayatMutasi.length > 0 ? riwayatMutasi[riwayatMutasi.length - 1] : null;

            let sisaKemarin;
            if (dataTersimpan) {
                // Jika sudah pernah disimpan di hari yang sama, gunakan data tersebut
                sisaKemarin = dataTersimpan.sisaKemarin;
            } else if (mutasiTerakhir && mutasiTerakhir.fisik !== '') {
                // Ambil angka FISIK REAL dari laporan H-1 (atau laporan mutasi terakhir)
                sisaKemarin = parseFloat(mutasiTerakhir.fisik) || 0;
            } else {
                // Fallback jika belum pernah mutasi sama sekali
                sisaKemarin = formatDec((parseFloat(stokItem.stokSaatIni) || 0) + potongKasir);
            }
            
            // Ketikan yang belum dikirim didahulukan, termasuk saat revisi
            const ketikan = !isLocked ? dLocal : {};
            const masuk = ketikan.masuk ?? dataTersimpan?.masuk ?? 0; 
            const manual = ketikan.manual ?? dataTersimpan?.manual ?? 0; 
            const rusak = ketikan.rusak ?? dataTersimpan?.rusak ?? 0; 
            const seharusnya = formatDec(sisaKemarin + masuk - potongKasir - manual - rusak); 
            const fisik = ketikan.fisik ?? dataTersimpan?.fisik ?? ''; 
            const selisih = (fisik !== '') ? formatDec(fisik - seharusnya) : 0;
            
            mutasiDraftHariIni.push({ idStok: stokItem.id, nama: stokItem.nama, satuan: stokItem.satuan, docId: dataTersimpan ? dataTersimpan.id : null, sisaKemarin, masuk, potongKasir, manual, rusak, seharusnya, fisik, selisih, isLocked, draftKey });
        });
        window.renderMutasiTable();
    }
};

window.renderMutasiTable = () => {
    const tbl = document.getElementById('tblMutasiStok');
    const tglFilter = document.getElementById('filterTglMutasi')?.value || '';
    const kunciStruktur = `${tglFilter}|${currentUser?.role || ''}|${Boolean(mutasiDraftHariIni[0]?.isLocked)}|${mutasiDraftHariIni.map(m => m.idStok).join(',')}`;
    let adaPerubahan = mutasiDraftHariIni.some(m => m.fisik !== '' || m.masuk > 0 || m.manual > 0 || m.rusak > 0);

    // Jika susunan baris sama, perbarui angka hasil hitung saja supaya ketikan desimal & fokus tidak hilang saat kasir menjual
    if (mutasiDraftHariIni.length > 0 && tbl.dataset.kunci === kunciStruktur && tbl.rows.length === mutasiDraftHariIni.length) {
        mutasiDraftHariIni.forEach((m, idx) => {
            const tr = tbl.rows[idx];
            if (tr.cells[3]) tr.cells[3].innerText = formatDec(m.potongKasir);
            const elShrs = document.getElementById(`td-shrs-${idx}`);
            if (elShrs) elShrs.innerText = m.seharusnya;
            const elSelisih = document.getElementById(`td-slsh-${idx}`);
            if (elSelisih) {
                elSelisih.innerText = m.selisih;
                elSelisih.className = `p-2 sm:p-3 text-center font-black text-sm sm:text-lg bg-slate-50 ${m.selisih < 0 ? 'text-rose-600 bg-rose-50' : (m.selisih > 0 ? 'text-emerald-600 bg-emerald-50' : 'text-slate-500')}`;
            }
        });
        document.getElementById('mutasiAlert').classList.toggle('hidden', !(adaPerubahan && !mutasiDraftHariIni[0]?.isLocked));
        return;
    }

    const kolomAktif = document.activeElement?.dataset?.mutasi;
    tbl.innerHTML = '';
    tbl.dataset.kunci = kunciStruktur;
    
    mutasiDraftHariIni.forEach((m, idx) => {
        let selisihColor = "text-slate-500"; 
        if (m.selisih < 0) selisihColor = "text-rose-600 bg-rose-50"; 
        if (m.selisih > 0) selisihColor = "text-emerald-600 bg-emerald-50"; 
        const dis = m.isLocked ? 'disabled' : ''; 
        const inputClass = `w-full text-center bg-white border border-slate-200 rounded-lg p-2 font-black outline-none transition shadow-sm text-slate-700 ${m.isLocked ? 'opacity-50' : 'focus:ring-2 focus:ring-blue-400'}`;
        
        tbl.innerHTML += `<tr class="hover:bg-slate-50 transition border-b border-slate-50"><td class="p-2 sm:p-3 pl-3 sm:pl-4 font-black text-slate-800 whitespace-nowrap">${esc(m.nama)} <span class="text-xs text-slate-500 font-bold block sm:inline">(${esc(m.satuan)})</span></td><td data-label="Awal" class="p-2 sm:p-3 text-center text-slate-500 font-black bg-slate-50 border-l border-slate-100">${formatDec(m.sisaKemarin)}</td><td data-label="Masuk (+)" class="p-2 sm:p-3 text-center bg-emerald-50/20"><input type="number" min="0" step="any" value="${m.masuk||''}" inputmode="decimal" aria-label="Masuk ${esc(m.nama)}" data-mutasi="${esc(m.idStok)}-masuk" oninput="updateMutasiRow(${idx}, 'masuk', this.value)" class="${inputClass}" ${dis}></td><td data-label="Kasir (-)" class="p-2 sm:p-3 text-center font-black text-rose-500 bg-rose-50/20">${formatDec(m.potongKasir)}</td><td data-label="Manual (-)" class="p-2 sm:p-3 text-center bg-rose-50/20"><input type="number" min="0" step="any" value="${m.manual||''}" inputmode="decimal" aria-label="Keluar manual ${esc(m.nama)}" data-mutasi="${esc(m.idStok)}-manual" oninput="updateMutasiRow(${idx}, 'manual', this.value)" class="${inputClass}" ${dis}></td><td data-label="Rusak (-)" class="p-2 sm:p-3 text-center bg-rose-50/20"><input type="number" min="0" step="any" value="${m.rusak||''}" inputmode="decimal" aria-label="Rusak ${esc(m.nama)}" data-mutasi="${esc(m.idStok)}-rusak" oninput="updateMutasiRow(${idx}, 'rusak', this.value)" class="${inputClass}" ${dis}></td><td data-label="Sistem (=)" class="p-2 sm:p-3 text-center font-black text-blue-700 bg-blue-50/30 text-sm sm:text-base" id="td-shrs-${idx}">${m.seharusnya}</td><td data-label="Fisik (hitungan asli)" class="p-2 sm:p-3 text-center bg-amber-50/50 border-x border-amber-200"><input type="number" min="0" step="any" value="${esc(m.fisik)}" inputmode="decimal" aria-label="Fisik ${esc(m.nama)}" data-mutasi="${esc(m.idStok)}-fisik" oninput="updateMutasiRow(${idx}, 'fisik', this.value)" placeholder="Wajib" class="w-full text-center font-black text-amber-900 border-2 border-amber-400 rounded-lg p-2 outline-none transition shadow-sm bg-amber-50 placeholder:text-amber-700/70 placeholder:font-semibold ${m.isLocked ?'opacity-50' : 'focus:ring-2 focus:ring-amber-500'}" ${dis}></td><td data-label="Selisih" class="p-2 sm:p-3 text-center font-black text-sm sm:text-lg bg-slate-50 ${selisihColor}" id="td-slsh-${idx}">${m.selisih}</td></tr>`;
    });
    
    if (mutasiDraftHariIni.length === 0) tbl.innerHTML = barisKosong(9, "Belum ada barang untuk divisi ini. Tambahkan dulu di Stok Gudang.");
    if (kolomAktif) tbl.querySelector(`[data-mutasi="${CSS.escape(kolomAktif)}"]`)?.focus();
    document.getElementById('mutasiAlert').classList.toggle('hidden', !(adaPerubahan && !mutasiDraftHariIni[0]?.isLocked));
};

window.updateMutasiRow = (idx, field, val) => { 
    const item = mutasiDraftHariIni[idx]; 
    item[field] = (val === '') ? (field === 'fisik' ? '' : 0) : Math.max(0, parseFloat(val) || 0); 
    item.seharusnya = formatDec(item.sisaKemarin + (item.masuk || 0) - item.potongKasir - (item.manual || 0) - (item.rusak || 0)); 
    item.selisih = (item.fisik !== '') ? formatDec(item.fisik - item.seharusnya) : 0; 
    
    document.getElementById(`td-shrs-${idx}`).innerText = item.seharusnya; 
    const elSelisih = document.getElementById(`td-slsh-${idx}`); 
    elSelisih.innerText = item.selisih; 
    elSelisih.className = `p-2 sm:p-3 text-center font-black text-sm sm:text-lg bg-slate-50 ${item.selisih < 0 ? 'text-rose-600 bg-rose-50' : (item.selisih > 0 ? 'text-emerald-600 bg-emerald-50' : 'text-slate-500')}`;
    document.getElementById('mutasiAlert').classList.remove('hidden'); 
    
    window.mutasiDrafts[item.draftKey] = { masuk: item.masuk, manual: item.manual, rusak: item.rusak, fisik: item.fisik };
    localStorage.setItem('mutasiDrafts', JSON.stringify(window.mutasiDrafts)); 
};

window.simpanMutasiStok = async () => {
    if (mutasiDraftHariIni.length === 0) return showToast("Belum ada barang untuk divisi ini.", "error");
    if (mutasiDraftHariIni.some(m => m.fisik === '')) return showToast("Semua kolom Fisik wajib diisi.", "error"); 
    const tglFilter = document.getElementById('filterTglMutasi').value; 
    if (tglFilter > getTodayYMD()) return showToast("Tanggal itu belum tiba. Pilih tanggal yang benar.", "error");
    const isToday = (tglFilter === getTodayYMD());
    // Mutasi sesudah tanggal ini menentukan boleh tidaknya stok digeser
    if (!isToday && !await muatRentang([['stock_mutations', tglFilter, getTodayYMD()]])) return;

    const jumlahSelisih = mutasiDraftHariIni.filter(m => m.selisih !== 0).length;
    window.bukaModalKirim({
        judul: "Kirim mutasi stok?",
        peringatan: "Setelah dikirim, data langsung dikunci. Untuk mengubahnya kamu perlu mengajukan buka kunci ke manager.",
        ringkasan: [
            ["Tanggal", formatTgl(tglFilter)],
            ["Divisi", namaDivisi(currentUser.role)],
            ["Jumlah barang", String(mutasiDraftHariIni.length)],
            ["Barang yang selisih", jumlahSelisih ? String(jumlahSelisih) : "Tidak ada", jumlahSelisih ? 'text-rose-700' : 'text-emerald-700']
        ],
        onKirim: async (namaPengisi) => { 
        const mutasiSekarang = mutasiDB.filter(m => m.tanggal === tglFilter && m.role === currentUser.role);
        if (mutasiSekarang.length > 0 && !mutasiSekarang.some(m => m.isUnlocked)) return showToast("Mutasi tanggal ini sudah dikirim perangkat lain.", "error");
        const dikirim = [...mutasiDraftHariIni];
        const gerak = (x) => (Number(x.masuk) || 0) - (Number(x.manual) || 0) - (Number(x.rusak) || 0) + (Number(x.selisih) || 0);
        const berhasil = await kirim("Menyimpan mutasi...", "Mutasi disimpan.", batch => dikirim.forEach(m => {
            const docId = m.docId || mutasiSekarang.find(x => x.idStok === m.idStok)?.id || null;
            const dataLama = docId ? mutasiDB.find(x => x.id === docId) : null; 
            batch.set(docId ? getDocRef('stock_mutations', docId) : doc(getColRef('stock_mutations')), { tanggal: tglFilter, timestamp: Date.now(), role: currentUser.role, petugas: namaPengisi, idStok: m.idStok, namaBarang: m.nama, sisaKemarin: m.sisaKemarin, masuk: m.masuk, potongKasir: m.potongKasir, manual: m.manual, rusak: m.rusak, seharusnya: m.seharusnya, fisik: m.fisik, selisih: m.selisih, isUnlocked: false }, { merge: true }); 
            
            const stokMaster = stocksDB.find(x => x.id === m.idStok);
            if (!stokMaster) return;
            if (isToday) batch.set(getDocRef('stocks', m.idStok), { stokSaatIni: m.fisik }, { merge: true }); 
            else if (!adaHitunganLebihBaru(m.idStok, tglFilter)) geserStok(batch, stokMaster, formatDec(gerak(m) - (dataLama ? gerak(dataLama) : 0)));
        }));
        if (!berhasil) return;
        dikirim.forEach(m => delete window.mutasiDrafts[m.draftKey]);
        localStorage.setItem('mutasiDrafts', JSON.stringify(window.mutasiDrafts)); 
        lupakanArsip('stock_mutations', tglFilter);
        window.loadMutasiDataUI(); 
        }
    });
};

window.ajukanBukaKunci = async () => {
    const tgl = document.getElementById('filterTglMutasi').value; 
    if (requestsDB.some(x => x.tanggal === tgl && x.role === currentUser.role && x.type === 'unlock_mutasi')) return showToast("Pengajuan sudah dikirim. Tunggu manager.");
    await kirim("Mengirim pengajuan...", "Pengajuan terkirim.", batch => batch.set(doc(getColRef('requests')), { type: 'unlock_mutasi', role: currentUser.role, pemohon: currentUser.nama, tanggal: tgl, timestamp: Date.now() })); 
};

window.renderManagerMutasi = async () => {
    const tgl = document.getElementById('filterTglMutasiManager').value; 
    if (tgl && !await muatRentang([['stock_mutations', tgl, tgl]])) return false;
    if (document.getElementById('filterTglMutasiManager').value !== tgl) return;
    const pic = document.getElementById('filterPicMutasiManager').value; 
    const tbl = document.getElementById('tblMutasiManager'); 
    tbl.innerHTML = '';
    
    let data = mutasiDB.filter(m => m.tanggal === tgl); 
    if (pic !== 'ALL') data = data.filter(m => m.role === pic); 
    data.sort((a, b) => a.namaBarang.localeCompare(b.namaBarang));
    
    const btnBuka = document.getElementById('btnBukaKunciManager'); 
    if (pic !== 'ALL' && data.some(m => !m.isUnlocked)) { btnBuka.classList.remove('hidden'); } 
    else { btnBuka.classList.add('hidden'); }
    
    if(data.length === 0) { 
        tbl.innerHTML = `<tr><td colspan="10" class="p-8 text-center text-slate-500 font-bold border-b border-dashed border-slate-200"><i class="fas fa-folder-open text-3xl mb-2 opacity-50 block"></i>Belum ada mutasi yang dikirim di tanggal ini.</td></tr>`; return; 
    }
    
    data.forEach(m => {
        let selisihColor = "text-slate-500"; 
        if (m.selisih < 0) selisihColor = "text-rose-600 bg-rose-50"; 
        if (m.selisih > 0) selisihColor = "text-emerald-600 bg-emerald-50";
        tbl.innerHTML += `<tr class="hover:bg-slate-50 transition border-b border-slate-50"><td class="p-2 sm:p-3 pl-3 sm:pl-4 font-black text-slate-800 whitespace-nowrap">${esc(m.namaBarang)} <span class="text-xs text-slate-500 font-medium block">${namaDivisi(m.role)}${m.petugas && m.petugas !== PERAN_STAF[m.role] ? `, diisi ${esc(m.petugas)}` : ''}</span></td><td class="p-2 sm:p-3 text-center text-slate-500 font-black border-l border-slate-100">${formatDec(m.sisaKemarin)}</td><td class="p-2 sm:p-3 text-center font-black text-emerald-600 bg-emerald-50/20">${formatDec(m.masuk)}</td><td class="p-2 sm:p-3 text-center font-black text-rose-500 bg-rose-50/20">${formatDec(m.potongKasir)}</td><td class="p-2 sm:p-3 text-center font-black text-rose-500 bg-rose-50/20">${formatDec(m.manual)}</td><td class="p-2 sm:p-3 text-center font-black text-rose-500 bg-rose-50/20">${formatDec(m.rusak)}</td><td class="p-2 sm:p-3 text-center font-black text-blue-700 bg-blue-50/30 text-sm sm:text-base border-l border-slate-100">${formatDec(m.seharusnya)}</td><td class="p-2 sm:p-3 text-center font-black text-amber-800 bg-amber-50 border-x border-amber-200 text-sm sm:text-base">${esc(m.fisik)}</td><td class="p-2 sm:p-3 text-center font-black text-sm sm:text-lg ${selisihColor}">${formatDec(m.selisih)}</td><td class="p-2 sm:p-3 text-center"><button data-id="${esc(m.id)}" onclick="bukaModalEditMutasiManager(this.dataset.id)" class="w-11 h-11 text-blue-600 hover:text-white hover:bg-blue-600 rounded-xl transition border border-slate-200 flex items-center justify-center mx-auto" title="Koreksi fisik" aria-label="Koreksi fisik ${esc(m.namaBarang)}"><i class="fas fa-edit text-xs"></i></button></td></tr>`;
    });
};

const bukaKunciMutasi = async (tgl, role) => {
    const berhasil = await kirim("Membuka kunci...", "Kunci mutasi dibuka.", batch => {
        mutasiDB.filter(m => m.tanggal === tgl && m.role === role).forEach(m => batch.set(getDocRef('stock_mutations', m.id), { isUnlocked: true }, { merge: true }));
        requestsDB.filter(x => x.tanggal === tgl && x.role === role && x.type === 'unlock_mutasi').forEach(x => batch.delete(getDocRef('requests', x.id)));
    });
    if (berhasil) lupakanArsip('stock_mutations', tgl);
    return berhasil;
};

window.bukaKunciMutasiManager = () => {
    const pic = document.getElementById('filterPicMutasiManager').value; 
    const tgl = document.getElementById('filterTglMutasiManager').value; 
    if (pic === 'ALL') return showToast("Pilih satu divisi dulu.", "error");
    window.showModal("Buka kunci mutasi", `Buka kunci mutasi ${NAMA_DIVISI[pic] || pic} tanggal ${formatTgl(tgl)} supaya bisa diisi ulang?`, () => bukaKunciMutasi(tgl, pic));
};

window.bukaModalEditMutasiManager = (id) => { 
    const mut = mutasiDB.find(m => m.id === id); 
    if(!mut) return; 
    document.getElementById('editMutasiDocId').value = mut.id; 
    document.getElementById('editMutasiItemName').innerText = `${mut.namaBarang} (${NAMA_DIVISI[mut.role] || mut.role})`; 
    document.getElementById('editMutasiSeharusnya').innerText = formatDec(mut.seharusnya); 
    document.getElementById('editMutasiFisik').value = mut.fisik; 
    document.getElementById('modalEditMutasiManager').classList.remove('hidden'); 
};

window.simpanEditMutasiManager = async () => {
    const id = document.getElementById('editMutasiDocId').value; 
    const fisik = parseFloat(document.getElementById('editMutasiFisik').value); 
    const mut = mutasiDB.find(m => m.id === id); 
    if(!mut || isNaN(fisik)) return showToast("Isi angka fisiknya.", "error");
    // Mutasi sesudah tanggal ini menentukan boleh tidaknya stok digeser
    if (mut.tanggal < getTodayYMD() && !await muatRentang([['stock_mutations', mut.tanggal, getTodayYMD()]])) return;
    const selisihBaru = formatDec(fisik - mut.seharusnya); 
    const koreksi = formatDec(selisihBaru - mut.selisih);
    const berhasil = await kirim("Mengoreksi...", "Angka fisik dikoreksi.", batch => {
        batch.set(getDocRef('stock_mutations', id), { fisik: fisik, selisih: selisihBaru, dikoreksiOleh: currentUser.nama }, { merge: true }); 
        // Selisihnya yang digeser, supaya penjualan setelah mutasi dikirim tidak ikut terhapus
        const stokMaster = stocksDB.find(x => x.id === mut.idStok); 
        if (stokMaster && !adaHitunganLebihBaru(mut.idStok, mut.tanggal)) geserStok(batch, stokMaster, koreksi);
    });
    if (!berhasil) return;
    document.getElementById('modalEditMutasiManager').classList.add('hidden'); 
    lupakanArsip('stock_mutations', mut.tanggal);
    window.renderManagerMutasi();
};

window.renderLaporanStokUI = async () => {
    const sd = document.getElementById('lsStartDate').value; 
    const ed = document.getElementById('lsEndDate').value; 
    const pic = document.getElementById('filterPicLaporanStok').value; 
    if(!sd || !ed) return;
    
    if (!await muatRentang([['stock_mutations', sd, ed]])) return false;
    if (document.getElementById('lsStartDate').value !== sd || document.getElementById('lsEndDate').value !== ed) return;
    
    const start = new Date(sd).getTime(); 
    const end = new Date(ed).getTime() + 86400000; 
    let aggregated = {};
    
    mutasiDB.forEach(m => { 
        const tTime = new Date(m.tanggal).getTime(); 
        if(tTime >= start && tTime < end) { 
            if(pic === 'ALL' || m.role === pic) { 
                if(!aggregated[m.idStok]) { aggregated[m.idStok] = { nama: m.namaBarang, role: m.role, masuk: 0, potongKasir: 0, manual: 0, rusak: 0, selisih: 0 }; } 
                aggregated[m.idStok].masuk += (m.masuk || 0); 
                aggregated[m.idStok].potongKasir += (m.potongKasir || 0); 
                aggregated[m.idStok].manual += (m.manual || 0); 
                aggregated[m.idStok].rusak += (m.rusak || 0); 
                aggregated[m.idStok].selisih += (m.selisih || 0); 
            } 
        } 
    });
    
    const tbl = document.getElementById('tblLaporanStok'); tbl.innerHTML = ''; 
    const resultKeys = Object.keys(aggregated); 
    if(resultKeys.length === 0) { 
        tbl.innerHTML = `<tr><td colspan="6" class="p-8 text-center text-slate-500 font-bold border-b border-dashed border-slate-200"><i class="fas fa-box-open text-3xl mb-3 opacity-30 block"></i>Tidak ada data mutasi.</td></tr>`; return; 
    }
    
    const results = resultKeys.map(k => aggregated[k]).sort((a, b) => a.nama.localeCompare(b.nama));
    results.forEach(m => { tbl.innerHTML += `<tr class="hover:bg-slate-50 transition border-b border-slate-50"><td class="p-4 pl-5 font-black text-slate-800">${esc(m.nama)} <br><span class="text-xs text-slate-500 font-bold mt-1 block">${namaDivisi(m.role)}</span></td><td class="p-4 text-center font-black text-emerald-600 bg-emerald-50/20">${formatDec(m.masuk)}</td><td class="p-4 text-center font-black text-amber-600">${formatDec(m.potongKasir)}</td><td class="p-4 text-center font-black text-rose-500">${formatDec(m.manual)}</td><td class="p-4 text-center font-black text-rose-600 bg-rose-50/20">${formatDec(m.rusak)}</td><td class="p-4 text-center font-black ${m.selisih < 0 ?'text-rose-600' : (m.selisih > 0 ? 'text-emerald-600' : 'text-slate-500')}">${formatDec(m.selisih)}</td></tr>`; });
};

// DASHBOARD MANAGER

window.refreshApp = async () => {
    if (!navigator.onLine) return showToast("Internet putus. Yang tampil adalah data terakhir di perangkat ini.", "error");
    Object.values(tanggalTermuat).forEach(tanggal => tanggal.clear());
    if (await GAMBAR_TAB[tabAktif]?.() !== false) showToast("Data sudah diperbarui.");
};

window.renderManagerDashboard = async () => {
    if(!currentUser || currentUser.role !== 'admin') return;
    
    let sd = document.getElementById('dashStartDate').value; 
    let ed = document.getElementById('dashEndDate').value; 
    if(!sd || !ed) { 
        ed = getTodayYMD(); 
        sd = getYMDLalu(6); 
        document.getElementById('dashStartDate').value = sd; 
        document.getElementById('dashEndDate').value = ed; 
    }
    
    const dates = []; let currDate = new Date(sd); const endDate = new Date(ed); 
    let diffDays = (endDate - currDate) / (1000 * 60 * 60 * 24); 
    if(diffDays > 31) { showToast("Pilih paling lama 31 hari.", "error"); return false; } 
    
    if (!await muatRentang([['transactions', sd, ed], ['expenses', sd, ed]])) return false;
    if (document.getElementById('dashStartDate').value !== sd || document.getElementById('dashEndDate').value !== ed) return; // Tanggalnya sudah diganti lagi

    while(currDate <= endDate) { dates.push(currDate.toISOString().split('T')[0]); currDate.setDate(currDate.getDate() + 1); }
    
    const labels = []; const incomeData = []; const expenseData = [];
    
    // Variabel untuk analisis baru
    let totalAllNota = 0;
    let countCash = 0, countTf = 0, countMix = 0;

    dates.forEach(dStr => {
        const parts = dStr.split('-'); labels.push(parts[2] + '/' + parts[1]); 
        let dayIncome = 0; let dayExpense = 0;
        
        const trxHariIni = transactionsDB.filter(t => t.tanggal === dStr && t.status === 'Aktif');
        totalAllNota += trxHariIni.length;

        trxHariIni.forEach(t => { 
            dayIncome += t.total; 
            if(t.pembayaran === 'CASH') countCash++;
            else if(t.pembayaran === 'TRANSFER') countTf++;
            else if(t.pembayaran === 'MIX') countMix++;
        });
        expensesDB.filter(e => e.tanggal === dStr).forEach(e => dayExpense += e.nominal); 
        incomeData.push(dayIncome); expenseData.push(dayExpense);
    });
    
    let totalRev = incomeData.reduce((a, b) => a + b, 0); 
    let avgRev = dates.length > 0 ? totalRev / dates.length : 0; 
    angkaNaik('avgDailyRevenue', avgRev, formatRataIDR);
    angkaNaik('dashOmzet', totalRev);
    angkaNaik('dashPengeluaran', expenseData.reduce((a, b) => a + b, 0));

    const ctx = document.getElementById('financeChart').getContext('2d'); 
    const gradasiGrafik = (c, rgb) => { const g = c.createLinearGradient(0, 0, 0, c.canvas.parentElement.clientHeight); g.addColorStop(0, `rgba(${rgb}, 0.28)`); g.addColorStop(1, `rgba(${rgb}, 0)`); return g; };
    if (window.myChart) {
        window.myChart.data.labels = labels;
        window.myChart.data.datasets[0].data = incomeData;
        window.myChart.data.datasets[1].data = expenseData;
        window.myChart.update();
    } else window.myChart = new Chart(ctx, { 
        type: 'line', 
        data: { 
            labels: labels, 
            datasets: [ 
                { label: 'Omzet', data: incomeData, borderColor: '#10b981', backgroundColor: gradasiGrafik(ctx, '16, 185, 129'), borderWidth: 3, cubicInterpolationMode: 'monotone', fill: true }, 
                { label: 'Pengeluaran', data: expenseData, borderColor: '#f43f5e', backgroundColor: 'transparent', borderWidth: 2, borderDash: [5, 5], cubicInterpolationMode: 'monotone', fill: true } 
            ] 
        }, 
        options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: 'top', labels: { font: { family: 'Plus Jakarta Sans', weight: '600' } } } }, scales: { y: { beginAtZero: true, grid: { color: '#f1f5f9' }, border: { display: false }, ticks: { callback: function(val) { if(val >= 1000000) return 'Rp ' + (val/1000000).toFixed(1).replace('.0','') + ' Jt'; if(val >= 1000) return 'Rp ' + (val/1000) + ' Rb'; return 'Rp ' + val; } } }, x: { grid: { display: false } } } } 
    });

    // Render Analisis Performa
    let pctCash = 0, pctTf = 0, pctMix = 0, avgTicket = 0;
    if(totalAllNota > 0) {
        pctCash = Math.round((countCash / totalAllNota) * 100);
        pctTf = Math.round((countTf / totalAllNota) * 100);
        pctMix = Math.round((countMix / totalAllNota) * 100);
        avgTicket = totalRev / totalAllNota;
    }

    angkaNaik('dashAvgTicket', avgTicket, formatRataIDR);
    let elDashTotalNota = document.getElementById('dashTotalNota');
    if(elDashTotalNota) elDashTotalNota.innerText = `${totalAllNota} nota`;

    const animateBar = (idBar, idText, percent) => {
        let bar = document.getElementById(idBar);
        let txt = document.getElementById(idText);
        if(bar && txt) {
            bar.style.width = percent + '%';
            txt.innerText = percent + '%';
        }
    };
    
    setTimeout(() => {
        animateBar('barCash', 'pctCash', pctCash);
        animateBar('barTf', 'pctTf', pctTf);
        animateBar('barMix', 'pctMix', pctMix);
    }, 100);

    const approvalsCont = document.getElementById('notif-approval');
    const stockCont = document.getElementById('notif-stock');
    const taskCont = document.getElementById('notif-task');
    if(approvalsCont) approvalsCont.innerHTML = ''; 
    if(stockCont) stockCont.innerHTML = '';
    if(taskCont) taskCont.innerHTML = '';
    
    // 1. Notifikasi Persetujuan (Tab Revisi)
    const pendingReqs = requestsDB.filter(r => r.type === 'unlock_mutasi');
    if(pendingReqs.length === 0 && approvalsCont) {
        approvalsCont.innerHTML = `<div class="text-xs text-slate-500 font-bold text-center py-6 bg-slate-50 rounded-xl border border-dashed border-slate-200">Tidak ada pengajuan.</div>`;
    } else if(approvalsCont) {
        pendingReqs.forEach(r => { 
            const roleValid = Object.prototype.hasOwnProperty.call(NAMA_DIVISI, r.role) ? r.role : '';
            const tglValid = /^\d{4}-\d{2}-\d{2}$/.test(String(r.tanggal || '')) ? r.tanggal : '';
            approvalsCont.innerHTML += `<div class="p-3 bg-blue-50 rounded-xl border border-blue-100 flex flex-col space-y-3 shadow-sm mb-3">
                <div class="flex items-start space-x-2"><i class="fas fa-key text-blue-500 mt-0.5"></i><div><h5 class="text-xs font-black text-blue-700">Revisi Mutasi Harian</h5><p class="text-xs font-bold text-blue-600">${namaDivisi(roleValid || r.role)}, ${tglValid ? formatTgl(tglValid) : '-'}</p></div></div>
                <div class="flex space-x-2 pt-2 border-t border-blue-100">
                    ${roleValid && tglValid ? `<button data-id="${esc(r.id)}" data-role="${esc(roleValid)}" data-tgl="${esc(tglValid)}" onclick="approveRequest(this.dataset.id, this.dataset.role, this.dataset.tgl)" class="flex-1 min-h-[44px] bg-blue-600 hover:bg-blue-700 text-white font-bold text-sm rounded-lg transition">Setujui</button>` : ''}
                    <button data-id="${esc(r.id)}" onclick="rejectRequest(this.dataset.id)" class="flex-1 min-h-[44px] bg-slate-200 hover:bg-slate-300 text-slate-700 font-bold text-sm rounded-lg transition">Tolak</button>
                </div>
            </div>`; 
        });
    }
    
    // 2. Peringatan Stok Kritis (Tab Stok)
    let stockAlertCount = 0;
    stocksDB.filter(s => (parseFloat(s.stokSaatIni)||0) <= (parseFloat(s.stokMinimal)||0)).forEach(s => { 
        stockAlertCount++;
        if(stockCont) stockCont.innerHTML += `<div class="p-3 bg-rose-50 rounded-xl border border-rose-100 flex items-start space-x-3 mb-2"><i class="fas fa-exclamation-circle text-rose-500 mt-0.5"></i><div><h5 class="text-xs font-black text-rose-700">${esc(s.nama)}</h5><p class="text-xs font-medium text-rose-700">Sisa ${formatDec(s.stokSaatIni)} ${esc(s.satuan)}, minimal ${formatDec(s.stokMinimal)}</p></div></div>`; 
    });
    if(stockAlertCount === 0 && stockCont) stockCont.innerHTML = `<div class="text-xs text-slate-500 font-bold text-center py-6 bg-slate-50 rounded-xl border border-dashed border-slate-200">Tidak ada stok yang menipis.</div>`;

    // 3. Peringatan Tugas (Tab Tugas) -> Perbaikan BUG UNDEFINED ada disini
    let taskAlertCount = 0;
    const todayYMD = getTodayYMD(); 
    // Filter mengabaikan admin, teks kosong, nilai null, dan teks 'undefined'
    const requiredRoles = [...new Set(stocksDB.map(s => s.role))].filter(r => r && r !== 'admin' && r !== 'undefined'); 
    const submittedRoles = [...new Set(mutasiDB.filter(m => m.tanggal === todayYMD).map(m => m.role))]; 
    
    requiredRoles.forEach(r => { 
        if(!submittedRoles.includes(r)) { 
            taskAlertCount++;
            if(taskCont) taskCont.innerHTML += `<div class="p-3 bg-amber-50 rounded-xl border border-amber-100 flex items-start space-x-3 mb-2"><i class="fas fa-clock text-amber-500 mt-0.5"></i><div><h5 class="text-xs font-black text-amber-700">${namaDivisi(r)}</h5><p class="text-xs font-medium text-amber-800">Belum mengirim mutasi hari ini.</p></div></div>`; 
        } 
    });
    Object.entries({ approval: pendingReqs.length, stock: stockAlertCount, task: taskAlertCount }).forEach(([tab, jumlah]) => {
        document.getElementById(`jml-${tab}`).innerText = jumlah ? `(${jumlah})` : '';
    });
    if(taskAlertCount === 0 && taskCont) taskCont.innerHTML = `<div class="text-xs text-slate-500 font-bold text-center py-6 bg-slate-50 rounded-xl border border-dashed border-slate-200">Semua divisi sudah mengirim mutasi.</div>`;
};

// Fungsi Aksi Setujui & Tolak
window.approveRequest = async (reqId, role, tgl) => {
    if (!await muatRentang([['stock_mutations', tgl, tgl]])) return; // Mutasinya mungkin dari tanggal lama
    if (await bukaKunciMutasi(tgl, role)) renderManagerDashboard();
};

window.rejectRequest = async (reqId) => {
    if (await kirim("Menolak...", "Pengajuan ditolak.", batch => batch.delete(getDocRef('requests', reqId)))) renderManagerDashboard();
};

window.renderRekapMenuTab = async () => {
    const sd = document.getElementById('rmStartDate').value; 
    const ed = document.getElementById('rmEndDate').value; 
    const filterDropdown = document.getElementById('rmKategoriFilter');
    const filterKategori = filterDropdown ? filterDropdown.value : 'ALL';

    if(!sd || !ed) { 
        document.getElementById('rmStartDate').value = getYMDLalu(6); 
        document.getElementById('rmEndDate').value = getTodayYMD(); 
        setTimeout(window.renderRekapMenuTab, 50); return; 
    }
    
    if (!await muatRentang([['transactions', sd, ed]])) return false;
    if (document.getElementById('rmStartDate').value !== sd || document.getElementById('rmEndDate').value !== ed) return;
    
    let itemSales = {}; let itemRevenue = {}; 
    const start = new Date(sd).getTime(); const end = new Date(ed).getTime() + 86400000;
    
    transactionsDB.filter(t => t.status === 'Aktif').forEach(t => { 
        const tTime = new Date(t.tanggal).getTime(); 
        if(tTime >= start && tTime < end) { 
            t.cart.forEach(c => { 
                const nama = namaMenuAsli(c.nama);
                itemSales[nama] = (itemSales[nama] || 0) + c.qty; 
                const harga = t.tipeOrder === 'DineIn' ? c.hargaDineIn : c.hargaGojek; 
                itemRevenue[nama] = (itemRevenue[nama] || 0) + (harga * c.qty); 
            }); 
        } 
    });
    
    let allItems = []; 
    let kategories = ['ALL', 'MAKANAN', 'MINUMAN', 'TAMBAHAN'];
    
    menusDB.forEach(m => { const k = katAtas(m); if(!kategories.includes(k)) kategories.push(k); });
    // Menu yang sudah dihapus atau berganti nama tetap dihitung, supaya jumlahnya cocok dengan nota
    Object.keys(itemSales).forEach(nama => {
        const menu = menusDB.find(m => m.nama.trim().toLowerCase() === nama.toLowerCase());
        const kategori = menu ? katAtas(menu) : 'SUDAH TIDAK DI MENU';
        if (!kategories.includes(kategori)) kategories.push(kategori);
        allItems.push({ nama, kategori, qty: itemSales[nama], rev: itemRevenue[nama] });
    });

    const selectEl = document.getElementById('rmKategoriFilter');
    if (selectEl) {
        selectEl.innerHTML = kategories.map(k => `<option value="${esc(k)}">${k === 'ALL' ? 'Semua kategori' : esc(namaKategori(k))}</option>`).join('');
        selectEl.value = kategories.includes(filterKategori) ? filterKategori : 'ALL';
    }
    const kategoriAktif = selectEl ? selectEl.value : 'ALL';

    let filteredItems = allItems;
    if(kategoriAktif !== 'ALL') {
        filteredItems = allItems.filter(m => m.kategori.toUpperCase() === kategoriAktif);
    }

    const top5Cont = document.getElementById('top5MenuCards'); top5Cont.innerHTML = ''; 
    const top5 = [...filteredItems].sort((a,b) => b.qty - a.qty).slice(0, 5);
    
    if(top5.length === 0) { top5Cont.innerHTML = `<div class="col-span-full p-4 text-center text-slate-500 font-bold text-xs bg-slate-50 rounded-2xl border border-dashed border-slate-200">Belum ada penjualan.</div>`; } 
    else top5Cont.innerHTML = top5.map((m, i) => `<li class="py-3 grid grid-cols-[24px_1fr_auto] gap-x-3 items-baseline"><span class="text-sm font-semibold text-slate-600">${i + 1}</span><span class="text-sm font-semibold text-slate-900 break-words min-w-0">${esc(m.nama)}</span><span class="text-sm font-bold text-slate-900">${m.qty} porsi</span><span class="col-start-2 self-center"><span class="batang" style="width:${Math.max(4, m.qty / top5[0].qty * 100)}%"></span></span><span class="text-xs text-slate-600 text-right">${formatIDR(m.rev)}</span></li>`).join('');

    const tbl = document.getElementById('tblRekapMenuTab'); tbl.innerHTML = '';
    if(filteredItems.length === 0) { tbl.innerHTML = `<tr><td colspan="3" class="p-8 text-center text-slate-500 font-bold border-b border-dashed border-slate-200">Tidak ada data untuk pilihan ini.</td></tr>`; } 
    else { let kategoriesAll = [...new Set([...['MAKANAN', 'MINUMAN', 'TAMBAHAN'], ...filteredItems.map(m => m.kategori.toUpperCase())])]; kategoriesAll.forEach(cat => { let itemsInCat = filteredItems.filter(m => m.kategori.toUpperCase() === cat).sort((a,b) => b.qty - a.qty); if(itemsInCat.length > 0) { tbl.innerHTML += `<tr><td colspan="3" class="p-3 pl-5 bg-slate-50 font-black text-slate-600 text-sm border-y border-slate-100">${esc(namaKategori(cat))}</td></tr>`; itemsInCat.forEach(m => { tbl.innerHTML += `<tr class="hover:bg-slate-50 border-b border-slate-50 transition"><td class="p-4 pl-5 font-bold text-slate-700">${esc(m.nama)}</td><td class="p-4 text-center font-black text-emerald-600">${m.qty} porsi</td><td class="p-4 text-right pr-6 font-black text-slate-800">${formatIDR(m.rev)}</td></tr>`; }); } }); }
};

// --- FITUR TONG SAMPAH KASIR ---
const SAMPAH_LAMA = { nama: 'Catatan lama', warna: 'bg-slate-200 text-slate-700' };
const JENIS_SAMPAH = {
    transactions: { nama: 'Nota dibatalkan', warna: 'bg-rose-100 text-rose-700' },
    saved_bills: { nama: 'Nota tersimpan dihapus', warna: 'bg-amber-100 text-amber-800' },
    expenses: { nama: 'Pengeluaran dihapus', warna: 'bg-slate-200 text-slate-700' }
};
const judulSampah = (tb) => tb.originalSource === 'expenses' ? tb.deskripsi : tb.originalSource === 'saved_bills' ? tb.namaTunda : `Nota #${tb.noNota}`;
const nilaiSampah = (tb) => tb.originalSource === 'expenses' ? tb.nominal : tb.originalSource === 'saved_bills' ? sisaNotaTunda(tb) : tb.total;

window.renderTrashUI = () => {
    const container = document.getElementById('trashContainer');
    container.innerHTML = '';
    
    // Batas tampil (48 Jam = 48 * 60 * 60 * 1000 milidetik)
    const now = Date.now();
    const fortyEightHours = 48 * 60 * 60 * 1000;
    
    let validTrash = [];
    trashedBillsDB.forEach(tb => {
        // Lebih dari 48 jam: disembunyikan saja, datanya tetap ada untuk pemeriksaan
        if(now - tb.deleteTimestamp <= fortyEightHours) validTrash.push(tb);
    });

    if(validTrash.length === 0) {
        container.innerHTML = `<div class="col-span-full p-8 text-center text-slate-500 font-bold bg-white border border-slate-200 border-dashed rounded-3xl"><i class="fas fa-trash-alt text-4xl mb-3 opacity-50 block"></i>Tong sampah kosong.</div>`;
        return;
    }

    validTrash.sort((a,b) => b.deleteTimestamp - a.deleteTimestamp).forEach(tb => {
        const { nama: badgeText, warna: badgeColor } = JENIS_SAMPAH[tb.originalSource] || SAMPAH_LAMA;
        const pengeluaran = tb.originalSource === 'expenses';
        
        let timeLeftMs = fortyEightHours - (now - tb.deleteTimestamp);
        let hoursLeft = Math.floor(timeLeftMs / (1000 * 60 * 60));
        if(hoursLeft < 1) hoursLeft = "< 1";
        
        container.innerHTML += `<div class="bg-white p-5 rounded-3xl shadow-sm border border-slate-200 flex flex-col justify-between group hover:border-rose-400 transition">
            <div>
                <div class="flex justify-between items-start mb-2">
                    <span class="px-2.5 py-1 ${badgeColor} text-xs font-black rounded-lg">${badgeText}</span>
                    <span class="text-xs font-bold text-rose-500 bg-rose-50 px-2 py-1 rounded-md border border-rose-100"><i class="fas fa-clock mr-1"></i>Sisa ${hoursLeft} jam</span>
                </div>
                <h4 class="text-sm font-black text-slate-800 mb-1">${esc(judulSampah(tb))}</h4>
                <p class="text-xs text-slate-500 font-medium">${pengeluaran ? 'Dicatat' : `${esc(tb.customer)}, kasir`} ${esc(tb.kasir)}${tb.dibatalkanOleh ? `, ${pengeluaran ? 'dihapus' : 'dibatalkan'} ${esc(tb.dibatalkanOleh)}` : ''}</p>
                <p class="text-xs text-slate-500 font-medium mt-1"><span class="text-base font-bold text-slate-900">${formatIDR(nilaiSampah(tb))}</span></p>
            </div>
            <div class="flex space-x-2 mt-4 pt-4 border-t border-slate-100">
                ${JENIS_SAMPAH[tb.originalSource] ? `<button data-id="${esc(tb.id)}" onclick="restoreTrash(this.dataset.id)" class="flex-1 py-2.5 bg-emerald-50 hover:bg-emerald-500 text-emerald-600 hover:text-white font-black text-xs rounded-xl transition shadow-sm border border-emerald-200"><i class="fas fa-trash-restore mr-2"></i>Pulihkan</button>` : ''}
            </div>
        </div>`;
    });
};

window.restoreTrash = async (id) => {
    const data = trashedBillsDB.find(t => t.id === id);
    if(!data) return;
    const { id: _id, originalSource, deleteTimestamp, dibatalkanOleh, dibatalkanUid, ...nota } = data;
    const dariTransaksi = originalSource === 'transactions';
    if (originalSource !== 'saved_bills' && tolakBukuTerkunci(nota.tanggal)) return;

    const berhasil = await kirim("Memulihkan...", originalSource === 'expenses' ? "Pengeluaran dipulihkan." : "Nota dikembalikan.", batch => {
        if (dariTransaksi) {
            sesuaikanStok(batch, [], nota.cart);
            batch.set(getDocRef('transactions', id), { ...nota, status: 'Aktif', dikembalikanOleh: currentUser.nama });
        } else {
            batch.set(getDocRef(originalSource, id), nota);
        }
        batch.delete(getDocRef('trashed_bills', id));
    });
    if (berhasil && nota.tanggal) lupakanArsip(originalSource, nota.tanggal);
};

// --- BATAL & EDIT (MANAGER) ---
// Diambil saat dibuka, tidak dipantau langsung, karena jarang dilihat
let riwayatSampah = [], riwayatDiedit = [];

// Tanpa batas akhir: nota menyimpan waktu edit terakhir saja, jadi nota yang diedit atau dibatalkan lagi
// sesudah tanggal akhir tetap harus ikut. gambarRiwayat yang menyaring tanggalnya.
const ambilSejak = async (col, bidang, waktu) => {
    const snap = await getDocs(query(getColRef(col), where(bidang, '>=', waktu)));
    if (snap.metadata?.fromCache) throw new Error('OFFLINE');
    return snap.docs.map(docItem => ({...docItem.data(), id: docItem.id}));
};

window.renderRiwayatUI = async () => {
    const sd = document.getElementById('riwayatStartDate').value, ed = document.getElementById('riwayatEndDate').value;
    const daftar = document.getElementById('riwayatList');
    if (!sd || !ed) return;
    if (sd > ed) { showToast("Tanggal awal harus sebelum tanggal akhir.", "error"); return false; }
    const mulai = new Date(sd + 'T00:00:00').getTime();
    const termuat = await tungguData(Promise.all([ambilSejak('trashed_bills', 'deleteTimestamp', mulai), ambilSejak('transactions', 'dieditTimestamp', mulai)])
        .then(([sampah, diedit]) => {
            if (document.getElementById('riwayatStartDate').value !== sd || document.getElementById('riwayatEndDate').value !== ed) return;
            riwayatSampah = sampah; riwayatDiedit = diedit;
        }));
    if (document.getElementById('riwayatStartDate').value !== sd || document.getElementById('riwayatEndDate').value !== ed) return;
    if (!termuat) {
        ['riwayatJmlNota', 'riwayatJmlEdit', 'riwayatJmlTersimpan', 'riwayatJmlKeluar'].forEach(id => { document.getElementById(id).innerText = '-'; });
        daftar.innerHTML = '<li class="p-8 text-center text-sm text-slate-600 font-medium">Riwayat belum bisa dimuat. Cek internet, lalu tekan tombol segarkan di atas.</li>';
        return false;
    }
    gambarRiwayat();
};

window.gambarRiwayat = () => {
    const mulai = new Date(document.getElementById('riwayatStartDate').value + 'T00:00:00').getTime();
    const akhir = new Date(geserTanggal(document.getElementById('riwayatEndDate').value, 1) + 'T00:00:00').getTime();
    const jenis = document.getElementById('riwayatJenis').value;

    // Nota yang diedit lalu dibatalkan punya dua catatan
    const edit = [...riwayatDiedit, ...riwayatSampah].flatMap(nota => (nota.riwayatEdit || []).map(e => ({ jenis: 'edit', waktu: e.timestamp, nota, e })));
    const semua = [...edit, ...riwayatSampah.map(tb => ({ jenis: tb.originalSource, waktu: tb.deleteTimestamp, nota: tb }))]
        .filter(r => r.waktu >= mulai && r.waktu < akhir).sort((a, b) => b.waktu - a.waktu);

    const ringkas = (idHtml, jenisnya) => {
        const isi = semua.filter(r => r.jenis === jenisnya);
        document.getElementById(idHtml).innerText = jenisnya === 'edit' ? `${isi.length} kali` : `${isi.length}, ${formatIDR(isi.reduce((sum, r) => sum + nilaiSampah(r.nota), 0))}`;
    };
    ringkas('riwayatJmlNota', 'transactions');
    ringkas('riwayatJmlEdit', 'edit');
    ringkas('riwayatJmlTersimpan', 'saved_bills');
    ringkas('riwayatJmlKeluar', 'expenses');

    const CARA_BAYAR = { CASH: 'Cash', TRANSFER: 'Transfer', MIX: 'Campur' };
    const caraBayar = (p) => CARA_BAYAR[p] || p;
    document.getElementById('riwayatList').innerHTML = semua.filter(r => jenis === 'ALL' || r.jenis === jenis).map(({ jenis, waktu, nota, e }) => {
        const jam = new Date(waktu).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
        const { nama, warna } = jenis === 'edit' ? { nama: 'Nota diedit', warna: 'bg-blue-100 text-blue-700' } : (JENIS_SAMPAH[jenis] || SAMPAH_LAMA);
        const tamu = jenis === 'expenses' ? '' : `, ${nota.customer}${nota.meja && nota.meja !== '-' ? ` meja ${nota.meja}` : ''}`;
        const rinci = [];
        if (jenis === 'edit') {
            if (e.dari.isi !== e.jadi.isi) rinci.push(`Semula: ${e.dari.isi}`, `Menjadi: ${e.jadi.isi}`);
            if (e.dari.pembayaran !== e.jadi.pembayaran) rinci.push(`Cara bayar: ${caraBayar(e.dari.pembayaran)} menjadi ${caraBayar(e.jadi.pembayaran)}`);
            if (!rinci.length && e.dari.total === e.jadi.total) rinci.push('Isi, total, dan cara bayar tetap sama');
        } else if (nota.cart) rinci.push(isiNota(nota.cart));
        if (jenis === 'transactions') rinci.push(`Dibayar ${caraBayar(nota.pembayaran)}, ${nota.waktu}`);
        const nilai = jenis === 'edit' && e.dari.total !== e.jadi.total
            ? `<span class="block text-sm font-medium text-slate-600 line-through">${formatIDR(e.dari.total)}</span>${formatIDR(e.jadi.total)}`
            : formatIDR(jenis === 'edit' ? e.jadi.total : nilaiSampah(nota));
        const hapus = jenis === 'edit' ? '<span class="w-11 shrink-0"></span>' : `<button data-id="${esc(nota.id)}" onclick="hapusPermanenTrash(this.dataset.id)" title="Hapus permanen" aria-label="Hapus permanen ${esc(judulSampah(nota))}" class="w-11 h-11 text-slate-500 hover:text-rose-700 hover:bg-rose-50 rounded-xl transition"><i class="fas fa-trash-alt text-sm"></i></button>`;
        return `<li class="px-5 py-4 flex gap-3 items-start"><div class="flex-1 min-w-0"><span class="inline-block px-2 py-1 rounded-md text-xs font-bold ${warna}">${nama}</span><p class="mt-2 text-base font-bold text-slate-900 break-words">${esc((jenis === 'edit' ? `Nota #${nota.noNota}` : judulSampah(nota)) + tamu)}</p><p class="text-sm text-slate-600">${formatTgl(ymdLokal(waktu))} ${jam}, oleh ${esc((jenis === 'edit' ? e.oleh : nota.dibatalkanOleh) || 'tidak tercatat')}</p>${rinci.map(t => `<p class="mt-1 text-sm text-slate-700 break-words">${esc(t)}</p>`).join('')}</div><p class="text-right text-base font-bold text-slate-900 whitespace-nowrap">${nilai}</p>${hapus}</li>`;
    }).join('') || '<li class="p-8 text-center text-sm text-slate-600 font-medium">Tidak ada catatan untuk pilihan ini.</li>';
};

window.hapusPermanenTrash = (id) => {
    const data = riwayatSampah.find(t => t.id === id);
    if (!data) return;
    window.showModal("Hapus permanen", `"${judulSampah(data)}" sebesar ${formatIDR(nilaiSampah(data))} dihapus selamanya, termasuk catatannya di sini.`, async () => {
        if (await kirim("Menghapus permanen...", "Dihapus permanen.", batch => batch.delete(getDocRef('trashed_bills', id)))) window.renderRiwayatUI();
    });
};
// ------------------------------

window.prosesExportExcelTb = async () => {
    const startDate = document.getElementById('excelTbStart').value;
    const endDate = document.getElementById('excelTbEnd').value;
    
    if(!startDate || !endDate) return showToast("Pilih rentang tanggal!", "error");
    if(startDate > endDate) return showToast("Rentang tidak valid!", "error");

    const diffDays = (new Date(endDate) - new Date(startDate)) / (1000 * 60 * 60 * 24);
    if(diffDays > 60) return showToast("Maksimal rentang 60 hari!", "error");

    document.getElementById('modalExcelTb').classList.add('hidden');
    showLoading("Mengambil data...");

    try {
        const q = query(getColRef('close_registers'), where('tanggal', '>=', startDate), where('tanggal', '<=', endDate));
        const snap = await getDocs(q);
        if (snap.metadata?.fromCache) {
            hideLoading();
            return showToast("Tidak bisa mengunduh saat offline atau data belum lengkap. Cek internet, lalu coba lagi.", "error");
        }
        let data = snap.docs.map(docItem => ({...docItem.data(), id: docItem.id})).filter(c => c.penjualanCash !== undefined);
        
        data.sort((a,b) => a.tanggal.localeCompare(b.tanggal));

        if(data.length === 0) {
            hideLoading();
            return showToast("Tidak ada data di rentang ini.", "error");
        }

        if (typeof ExcelJS === 'undefined') {
            hideLoading();
            return showToast("Alat pembuat Excel belum siap.", "error");
        }

        showLoading("Membuat file Excel...");
        const wb = new ExcelJS.Workbook();
        const ws = wb.addWorksheet('Laporan Tutup Buku');
        
        ws.columns = [
            { header: '', key: 'tgl', width: 15 }, { header: '', key: 'kasir', width: 18 },
            { header: '', key: 'awal', width: 18 }, { header: '', key: 'out', width: 18 },
            { header: '', key: 'cash', width: 18 }, { header: '', key: 'tf', width: 18 },
            { header: '', key: 'ditinggal', width: 18 }, { header: '', key: 'fisik', width: 20 },
            { header: '', key: 'selisih', width: 22 }
        ];

        ws.mergeCells('A1:I1');
        const titleRow = ws.getCell('A1');
        titleRow.value = 'LAPORAN TUTUP BUKU - PAWON NUSANTARA';
        titleRow.font = { size: 16, bold: true };
        titleRow.alignment = { horizontal: 'center', vertical: 'middle' };
        titleRow.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFD700' } }; 

        ws.mergeCells('A2:I2');
        ws.getCell('A2').value = `Periode: ${startDate.split('-').reverse().join('/')} s/d ${endDate.split('-').reverse().join('/')}`;
        ws.getCell('A2').font = { bold: true };
        ws.getCell('A2').alignment = { horizontal: 'center' };

        ws.mergeCells('A3:I3');
        const d = new Date();
        ws.getCell('A3').value = `Dicetak pada: ${d.getDate()}/${d.getMonth()+1}/${d.getFullYear()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
        ws.getCell('A3').font = { italic: true };
        ws.getCell('A3').alignment = { horizontal: 'center' };

        const headers = ['Tanggal', 'Nama Kasir', 'Angsulan Awal', 'Pengeluaran', 'Total Cash', 'Total TF', 'Angsulan Ditinggal', 'Setoran Real (Cash + TF)', 'Status Selisih'];
        ws.addRow(headers);
        const headerRow = ws.getRow(5);
        headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' } };
        headerRow.alignment = { horizontal: 'center', vertical: 'middle' };
        
        for(let i = 1; i <= 9; i++) {
            ws.getCell(5, i).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF333333' } };
        }

        let sumAwal = 0, sumOut = 0, sumCash = 0, sumTf = 0, sumDitinggal = 0, sumFisik = 0, sumSelisih = 0;

        data.forEach(item => {
            sumAwal += item.angsulanAwal || 0; sumOut += item.pengeluaran || 0;
            sumCash += item.penjualanCash || 0; sumTf += item.penjualanTf || 0;
            sumDitinggal += item.angsulanDitinggal || 0; sumFisik += item.setoranCashReal || 0;
            sumSelisih += item.selisihSetoran || 0;

            let selisihTeks = item.selisihSetoran == null ? 'Tidak dicatat' : item.selisihSetoran === 0 ? 'KLOP (Rp 0)' : (item.selisihSetoran > 0 ? `+ Rp ${item.selisihSetoran.toLocaleString('id-ID')}` : `- Rp ${Math.abs(item.selisihSetoran).toLocaleString('id-ID')}`);
            
            const row = ws.addRow([
                item.tanggal.split('-').reverse().join('/'), item.kasir, item.angsulanAwal,
                item.pengeluaran, item.penjualanCash, item.penjualanTf,
                item.angsulanDitinggal, item.setoranCashReal, selisihTeks
            ]);

            for(let i = 3; i <= 8; i++) { row.getCell(i).numFmt = '"Rp" #,##0'; }
            
            const sel = row.getCell(9);
            sel.font = { bold: true };
            if (item.selisihSetoran < 0) sel.font.color = { argb: 'FFFF0000' };
            else if (item.selisihSetoran > 0) sel.font.color = { argb: 'FF0000FF' };
            else sel.font.color = { argb: 'FF008000' };
        });

        const totalRow = ws.addRow([ 'TOTAL AKUMULASI', '', sumAwal, sumOut, sumCash, sumTf, sumDitinggal, sumFisik, sumSelisih < 0 ? `- Rp ${Math.abs(sumSelisih).toLocaleString('id-ID')}` : `+ Rp ${sumSelisih.toLocaleString('id-ID')}` ]);
        totalRow.font = { bold: true };
        totalRow.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFFFE0' } };
        for(let i = 3; i <= 8; i++) { totalRow.getCell(i).numFmt = '"Rp" #,##0'; }

        ws.views = [{ state: 'frozen', ySplit: 5 }];

        const buffer = await wb.xlsx.writeBuffer();
        const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `Tutup_Buku_${startDate}_sd_${endDate}.xlsx`;
        a.click();
        window.URL.revokeObjectURL(url);
        
        hideLoading();
        showToast("Excel berhasil diunduh!", "success");
    } catch (e) {
        console.error(e);
        hideLoading();
        showToast("Gagal membuat Excel", "error");
    }
};

window.switchNotifTab = (tabName) => {
    ['approval', 'stock', 'task'].forEach(t => {
        document.getElementById(`notif-${t}`).classList.add('hidden');
        const btn = document.getElementById(`btnNotif-${t}`);
        btn.classList.remove('bg-white', 'text-slate-900', 'shadow-sm', 'border', 'border-slate-200');
        btn.classList.add('text-slate-500');
    });
    document.getElementById(`notif-${tabName}`).classList.remove('hidden');
    const activeBtn = document.getElementById(`btnNotif-${tabName}`);
    activeBtn.classList.remove('text-slate-500');
    activeBtn.classList.add('bg-white', 'text-slate-900', 'shadow-sm', 'border', 'border-slate-200');
};

window.toggleAllDivisions = (el) => {
    const checkboxes = document.querySelectorAll('.chk-divisi');
    checkboxes.forEach(chk => {
        if(chk.value !== 'ALL') chk.checked = el.checked;
    });
};

window.prosesExportExcelLaporanStok = async () => {
    if (typeof ExcelJS === 'undefined') return showToast("Alat pembuat Excel belum siap.", "error");

    const sd = document.getElementById('excelLsStart').value;
    const ed = document.getElementById('excelLsEnd').value;
    
    if(!sd || !ed) return showToast("Pilih rentang tanggal!", "error");
    if(sd > ed) return showToast("Rentang tanggal tidak valid!", "error");

    const diffDays = (new Date(ed) - new Date(sd)) / (1000 * 60 * 60 * 24);
    if(diffDays > 40) return showToast("Maksimal rentang 40 hari!", "error");

    let selectedDivs = [];
    document.querySelectorAll('.chk-divisi:checked').forEach(chk => {
        if(chk.value !== 'ALL') selectedDivs.push(chk.value);
    });

    if(selectedDivs.length === 0) return showToast("Pilih minimal 1 divisi!", "error");

    document.getElementById('modalExcelLaporanStok').classList.add('hidden');
    
    try {
        if (!await muatRentang([['stock_mutations', sd, ed]])) return;
        showLoading("Membuat rekap Excel...");

        const start = new Date(sd).getTime(); 
        const end = new Date(ed).getTime() + 86400000; 
        let aggregated = {};

        mutasiDB.forEach(m => { 
            const tTime = new Date(m.tanggal).getTime(); 
            if(tTime >= start && tTime < end) { 
                if(selectedDivs.includes(m.role)) {
                    if(!aggregated[m.idStok]) { 
                        aggregated[m.idStok] = { nama: m.namaBarang, role: m.role, masuk: 0, potongKasir: 0, manual: 0, rusak: 0, selisih: 0 }; 
                    } 
                    aggregated[m.idStok].masuk += (m.masuk || 0); 
                    aggregated[m.idStok].potongKasir += (m.potongKasir || 0); 
                    aggregated[m.idStok].manual += (m.manual || 0); 
                    aggregated[m.idStok].rusak += (m.rusak || 0); 
                    aggregated[m.idStok].selisih += (m.selisih || 0); 
                }
            } 
        });

        const resultKeys = Object.keys(aggregated); 
        if(resultKeys.length === 0) { 
            hideLoading();
            return showToast("Tidak ada data rekap stok.", "error"); 
        }

        const rawData = resultKeys.map(k => aggregated[k]);

        const wb = new ExcelJS.Workbook();
        const ws = wb.addWorksheet('Laporan Pemakaian Stok');
        
        ws.columns = [
            { key: 'no', width: 5 }, { key: 'barang', width: 25 }, 
            { key: 'masuk', width: 17 }, { key: 'kasir', width: 17 },
            { key: 'manual', width: 17 }, { key: 'rusak', width: 17 }, 
            { key: 'selisih', width: 17 }
        ];

        ws.mergeCells('A1:G1');
        const titleRow = ws.getCell('A1');
        titleRow.value = 'REKAP LAPORAN PEMAKAIAN STOK - PAWON NUSANTARA';
        titleRow.font = { size: 14, bold: true };
        titleRow.alignment = { horizontal: 'center', vertical: 'middle' };
        titleRow.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFD700' } };

        ws.mergeCells('A2:G2');
        ws.getCell('A2').value = `Periode Rekap: ${sd.split('-').reverse().join('/')} s/d ${ed.split('-').reverse().join('/')}`;
        ws.getCell('A2').font = { bold: true };
        ws.getCell('A2').alignment = { horizontal: 'center' };

        let currentRow = 4;
        
        selectedDivs.sort().forEach(div => {
            let divData = rawData.filter(m => m.role === div);
            divData.sort((a, b) => a.nama.localeCompare(b.nama));

            if(divData.length > 0) {
                ws.mergeCells(`A${currentRow}:G${currentRow}`);
                const divTitle = ws.getCell(`A${currentRow}`);
                divTitle.value = `DIVISI: ${div.toUpperCase()}`;
                divTitle.font = { bold: true, color: { argb: 'FFFFFFFF' } };
                divTitle.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E293B' } };
                currentRow++;

                const headers = ['No', 'Nama Barang', 'Total Masuk (Beli)', 'Total Terjual (Kasir)', 'Total Keluar Manual', 'Total Rusak/Basi', 'Total Selisih'];
                ws.addRow(headers);
                const headerRow = ws.getRow(currentRow);
                headerRow.font = { bold: true };
                headerRow.alignment = { horizontal: 'center', vertical: 'middle' };
                for(let i=1; i<=7; i++) ws.getCell(currentRow, i).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2E8F0' } };
                currentRow++;

                divData.forEach((item, index) => {
                    const row = ws.addRow([
                        index + 1, item.nama, item.masuk, item.potongKasir, 
                        item.manual, item.rusak, item.selisih
                    ]);
                    
                    row.alignment = { horizontal: 'center' };
                    row.getCell(2).alignment = { horizontal: 'left' }; 
                    
                    const sel = row.getCell(7);
                    sel.font = { bold: true };
                    if (item.selisih < 0) sel.font.color = { argb: 'FFFF0000' };
                    else if (item.selisih > 0) sel.font.color = { argb: 'FF0000FF' };
                    else sel.font.color = { argb: 'FF008000' };
                    currentRow++;
                });
                currentRow++; 
            }
        });

        const buffer = await wb.xlsx.writeBuffer();
        const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `Rekap_Stok_${sd}_sd_${ed}.xlsx`;
        a.click();
        window.URL.revokeObjectURL(url);
        
        hideLoading();
        showToast("Excel Rekap Stok diunduh!", "success");
    } catch (e) {
        console.error(e);
        hideLoading();
        showToast("Gagal membuat Excel", "error");
    }
};

// INDIKATOR OFFLINE / ONLINE KASIR
window.addEventListener('offline', () => {
    const status = document.getElementById('koneksiStatus');
    status.className = "flex items-center space-x-1 px-2 py-1 sm:py-1.5 bg-rose-500/10 text-rose-500 rounded-lg text-xs font-black border border-rose-500/20 transition-all duration-300";
    document.getElementById('koneksiDot').className = "w-1.5 h-1.5 bg-rose-500 rounded-full";
    document.getElementById('koneksiTeks').innerText = "OFFLINE";
    showToast("Internet putus. Transaksi tetap bisa dicatat, tapi jangan muat ulang halaman ini.", "error");
});

window.addEventListener('online', () => {
    const status = document.getElementById('koneksiStatus');
    status.className = "flex items-center space-x-1 px-2 py-1 sm:py-1.5 bg-emerald-500/10 text-emerald-400 rounded-lg text-xs font-black border border-emerald-500/20 transition-all duration-300";
    document.getElementById('koneksiDot').className = "w-1.5 h-1.5 bg-emerald-400 rounded-full animate-pulse";
    document.getElementById('koneksiTeks').innerText = "CLOUD AKTIF";
    showToast("Internet kembali. Data yang tertunda sedang dikirim.", "success");
});

// Cegah halaman tertutup saat masih ada pesanan
window.addEventListener('beforeunload', (event) => { if (cart.length > 0) event.preventDefault(); });

// INITIALIZE APP
initApp();