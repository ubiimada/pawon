import { auth, db, onAuthStateChanged, signInWithEmailAndPassword, sendPasswordResetEmail, signOut, onSnapshot, pakaiUsaha, getPosCol, getPosDoc, deleteDoc, getDoc, setDoc } from './firebase-db.js?v=1a179f9c';
import { bacaQty, tulisQty, bacaNota } from './baca-nota.js?v=1a179f9c';
// Tambahan library Firestore untuk fitur Filter (Query) dan Tarik Data Manual (getDocs)
import { query, where, orderBy, limit, getDocs, doc, writeBatch } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";

let isAuthReady = false;

let categories = [], mutations = [], trashMutations = [];
let pendingDeposits = [];
let windowAllCloseRegisters = [];
let brankasData = [], archivesData = [];
let tagihanData = [], hutangData = [];
// Data sebelum tanggal ini tidak pernah dibaca: isinya percobaan, dan membacanya memakan jatah harian Firebase
const MULAI_PALING_AWAL = '2027-01-01';
let mulaiCatat = MULAI_PALING_AWAL, mulaiDiatur = false; // Tanggal mulai pencatatan, diatur manager di Pengaturan
let mutasiSiap = false, pengaturanSiap = false, hutangSiap = false;
let namaManager = '';

// pos: memakai Aurum, jadi omsetnya datang dari setoran kasir. Tanpa pos, omset dicatat finance sendiri.
const USAHA = {
    pawon: { nama: 'Pawon Nusantara', singkat: 'Pawon', pos: true },
    kpk: { nama: 'Kuliner Pinggir Kolam', singkat: 'KPK', pos: false, kategoriAwal: [
        ['awal_belanja', 'Belanja Dapur', '#f97316', 'ph-shopping-cart'],
        ['awal_gaji', 'Gaji Karyawan', '#8b5cf6', 'ph-users'],
        ['awal_listrik', 'Listrik & Air', '#06b6d4', 'ph-lightning'],
        ['awal_kolam', 'Perawatan Kolam', '#3b82f6', 'ph-wrench']
    ] }
};
const KUNCI_USAHA = 'arca-usaha'; // Di sessionStorage: muat ulang tetap di usaha yang sama, membuka lagi memilih dulu
let usaha = null;

// Kategori yang dibuat aplikasi sendiri: [nama, jenis, warna, ikon, asal]. Namanya kunci data, jadi yang bisa diganti hanya nama tampilnya (namaKategori).
const OMSET_MANUAL = 'Omset Harian';
const KATEGORI_OMSET = { true: ['Setoran', 'income', '#10b981', 'ph-download-simple', 'Otomatis dari setoran kasir'], false: [OMSET_MANUAL, 'income', '#10b981', 'ph-storefront', 'Dari tombol Catat omset'] };
const KATEGORI_BAWAAN = [
    ['Saldo Awal', 'income', '#64748b', 'ph-flag', 'Diisi dari Mulai pencatatan'],
    ['Pindah ke Brankas', 'expense', '#f59e0b', 'ph-vault', 'Otomatis dari menu Brankas'],
    ['Cairkan dari Brankas', 'income', '#3b82f6', 'ph-upload-simple', 'Otomatis dari menu Brankas'],
    ['Pinjaman Masuk', 'income', '#0891b2', 'ph-handshake', 'Otomatis dari menu Hutang & Piutang'],
    ['Bayar Pinjaman', 'expense', '#0891b2', 'ph-handshake', 'Otomatis dari menu Hutang & Piutang'],
    ['Bayar Belanja Tempo', 'expense', '#0891b2', 'ph-receipt', 'Otomatis dari menu Hutang & Piutang'],
    ['Pelunasan Pelanggan', 'income', '#7c3aed', 'ph-receipt', 'Otomatis dari menu Hutang & Piutang'],
    ['Kasbon Keluar', 'expense', '#7c3aed', 'ph-user-minus', 'Otomatis dari menu Hutang & Piutang'],
    ['Kasbon Kembali', 'income', '#7c3aed', 'ph-user-plus', 'Otomatis dari menu Hutang & Piutang']
];
const daftarBawaan = () => [KATEGORI_OMSET[usaha.pos], ...KATEGORI_BAWAAN];
const kategoriBawaan = (nama) => daftarBawaan().some(k => k[0] === nama);
let pengaturanUmum = null; // Dokumen finance_settings/umum
const namaKategori = (nama) => (kategoriBawaan(nama) && pengaturanUmum?.namaKategori?.[nama]) || nama;
const kategoriPilihan = (type) => categories.filter(c => c.type === type && (!c.isSystem || c.name === OMSET_MANUAL)).sort((a, b) => (b.name === OMSET_MANUAL) - (a.name === OMSET_MANUAL));
const HARI_SAMPAH = 30;

let expenseMode = 'single';
let currentTheme = 'terang';

window.tempTbNotes = [];

// Helper Format Titik Ribuan
const formatRp = (num) => { const n = parseFloat(num) || 0; return (n < 0 ? "−" : "") + "Rp " + Math.abs(n).toLocaleString('id-ID'); };

// Angka bergerak dari nilai lama ke nilai baru, supaya perubahannya terlihat
const angkaNaik = (id, nilai) => {
    const el = document.getElementById(id);
    if(el._nilai === nilai) return;
    const dari = el._nilai ?? 0; el._nilai = nilai;
    clearTimeout(el._selesai);
    if(dari === nilai || document.hidden || matchMedia('(prefers-reduced-motion: reduce)').matches) { el.innerText = formatRp(nilai); return; }
    const mulai = performance.now();
    const langkah = (t) => {
        const p = Math.min(1, Math.max(0, (t - mulai) / 600));
        if(el._nilai !== nilai || p === 1) return;
        el.innerText = formatRp(Math.round(dari + (nilai - dari) * (1 - (1 - p) ** 3)));
        requestAnimationFrame(langkah);
    };
    requestAnimationFrame(langkah);
    el._selesai = setTimeout(() => { el.innerText = formatRp(nilai); }, 620); // Tetap tepat walau animasinya terhenti
};

// Nama dan keterangan diketik bebas, jadi harus diamankan sebelum masuk ke HTML
const esc = (teks) => String(teks ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const formatTgl = (ymd) => /^\d{4}-\d{2}-\d{2}$/.test(String(ymd || '')) ? ymd.split('-').reverse().join('/') : (esc(ymd) || '-');
const formatJam = (iso) => { if(!iso) return ''; const d = new Date(iso); return `${d.getHours().toString().padStart(2,'0')}:${d.getMinutes().toString().padStart(2,'0')}`; };
const kategoriDari = (nama) => categories.find(c => c.name === nama);
const warnaKategori = (nama) => kategoriDari(nama)?.color || '#64748b';

// Kategori yang sudah dihapus tetap bisa dipilih saat data lama diedit
const pilihOpsi = (select, nilai) => {
    if(nilai && ![...select.options].some(o => o.value === nilai)) select.add(new Option(namaKategori(nilai), nilai));
    select.value = nilai;
};

// Catatan brankas lama memakai jenis 'in_ext', jadi selain pencairan dihitung uang masuk
const hitungSaldoBrankas = (data = brankasData) => data.reduce((tot, b) => tot + (b.type === 'out_to_kas' ? -1 : 1) * (parseFloat(b.amount) || 0), 0);

// Setiap perubahan tersimpan bersama catatannya di Riwayat
const catatRiwayat = (batch, aksi, rincian = '') => batch.set(doc(getPosCol('finance_log')), { waktu: new Date().toISOString(), siapa: namaManager, aksi, rincian });
const ringkas = (m) => `${namaKategori(m.category)} ${formatRp(m.amount)}, ${formatTgl(m.date)}${m.description ? `, ${m.description}` : ''}`;
const simpan = async (aksi, rincian, isi) => {
    const batch = writeBatch(db);
    isi(batch); catatRiwayat(batch, aksi, rincian);
    await batch.commit();
};

const tombolIkon = (aksi, ikon, label) => `<button type="button" onclick="${aksi}" class="w-11 h-11 rounded-xl flex items-center justify-center text-theme-muted hover:bg-theme-bg hover:text-theme-text transition-colors" title="${label}" aria-label="${label}"><i class="ph ${ikon} text-lg"></i></button>`;

const kosong = (ikon, pesan) => `<div class="py-12 px-4 text-center text-theme-muted"><i class="ph ${ikon} text-4xl"></i><p class="mt-2 text-sm">${pesan}</p></div>`;

// Satu bentuk baris untuk mutasi, brankas, sampah, dan isi arsip
const barisData = ({ ikon, warna, judul, label, waktu, nominal, masuk, aksi = '', bawah = '' }) => `
    <div class="px-4 py-3">
        <div class="flex items-start gap-3">
            <span class="ikon-kategori" style="--warna: ${esc(warna)}"><i class="ph ${esc(ikon)}"></i></span>
            <div class="flex-1 min-w-0">
                <p class="text-sm font-semibold text-theme-text break-words">${esc(judul) || '-'}</p>
                <p class="mt-0.5 text-xs text-theme-muted">${esc(label)}, ${esc(waktu)}</p>
            </div>
            <div class="shrink-0 text-right">
                <p class="text-sm font-bold whitespace-nowrap ${masuk ? 'text-emerald-500' : 'text-rose-500'}">${masuk ? '+' : '−'} ${formatRp(nominal)}</p>
                ${aksi ? `<div class="flex justify-end -mr-2 mt-0.5">${aksi}</div>` : ''}
            </div>
        </div>
        ${bawah}
    </div>`;

const parseCurrencyStr = (str) => {
    if(!str) return 0;
    return parseFloat(str.toString().replace(/\./g, '')) || 0;
};

window.formatCurrencyInput = (el) => {
    let val = el.value.replace(/[^0-9]/g, '');
    if(val) el.value = parseInt(val).toLocaleString('id-ID');
    else el.value = '';
};

const getTodayYMD = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().split('T')[0]; };

const formatEditTime = (isoString) => {
    if(!isoString) return '';
    const d = new Date(isoString);
    return `${d.getDate().toString().padStart(2,'0')}/${(d.getMonth()+1).toString().padStart(2,'0')}/${d.getFullYear()} ${d.getHours().toString().padStart(2,'0')}:${d.getMinutes().toString().padStart(2,'0')}`;
};

let timerToast;
const showToast = (msg, type = 'info') => {
    const t = document.getElementById('toast');
    clearTimeout(timerToast); // Pesan baru tidak boleh ikut tertutup timer pesan lama
    document.getElementById('toast-msg').innerText = msg;
    const gagal = type === 'error';
    t.className = `fixed top-4 left-4 right-4 sm:left-auto sm:max-w-sm z-[110] px-4 py-3 rounded-xl shadow-lg text-sm font-semibold flex items-center gap-3 transition-opacity duration-200 text-white ${gagal ? 'bg-rose-500' : 'bg-emerald-500'}`;
    document.getElementById('toast-icon').className = `ph ${gagal ? 'ph-warning-circle' : 'ph-check-circle'} text-xl shrink-0`;
    t.style.animation = 'none'; void t.offsetWidth; t.style.animation = '';
    timerToast = setTimeout(() => { t.classList.add('opacity-0', 'pointer-events-none'); timerToast = setTimeout(() => t.classList.add('hidden'), 200); }, gagal ? 5000 : 3500);
};

const sembunyikanHalus = (el, hapusFlex = false) => {
    if (!el || el.classList.contains('hidden')) return;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
        el.classList.add('hidden');
        if (hapusFlex) el.classList.remove('flex');
        return;
    }
    el.classList.add('modal-tutup'); el.inert = true; // tombolnya tidak bisa ditekan lagi selama animasi tutup
    setTimeout(() => {
        if (!el.classList.contains('modal-tutup')) return; // sudah dibuka lagi
        el.classList.remove('modal-tutup'); el.inert = false;
        el.classList.add('hidden');
        if (hapusFlex) el.classList.remove('flex');
    }, 155);
};
const tampilkan = (el) => { el.classList.remove('hidden', 'modal-tutup'); el.inert = false; };
window.openModal = (id) => {
    const modal = document.getElementById(id);
    tampilkan(modal); delete modal.dataset.terisi;
    modal.classList.add('flex', 'justify-center', 'items-center');
};
window.closeModal = (id) => sembunyikanHalus(document.getElementById(id), true);
window.toggleMobileMenu = () => {
    const menu = document.getElementById('mobile-menu');
    if (menu.classList.contains('hidden') || menu.classList.contains('modal-tutup')) tampilkan(menu);
    else sembunyikanHalus(menu);
};
// Form yang sudah diketik hanya ditutup lewat tombolnya, supaya isinya tidak hilang karena salah tekan
document.addEventListener('input', (e) => { const modal = e.target.closest?.('[id$="-modal"]'); if (modal) modal.dataset.terisi = '1'; });
document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    const menu = document.getElementById('mobile-menu');
    if (menu && !menu.classList.contains('hidden')) { e.preventDefault(); return window.toggleMobileMenu(); }
    const lapis = (el) => Number(getComputedStyle(el).zIndex) || 0;
    const teratas = [...document.querySelectorAll('[id$="-modal"]:not(.hidden, .modal-tutup)')].sort((a, b) => lapis(a) - lapis(b)).at(-1);
    if (!teratas) return;
    e.preventDefault(); if (!teratas.querySelector('form') || !teratas.dataset.terisi) window.closeModal(teratas.id);
});
// Klik di luar kotak menutup modal yang bukan form. Tekanannya juga harus dimulai di luar kotak.
let ditekanDi = null;
document.addEventListener('pointerdown', (e) => { ditekanDi = e.target; });
document.addEventListener('click', (e) => {
    const el = e.target;
    if (el === ditekanDi && el.matches?.('[id$="-modal"]:not(#library-detail-modal)') && !el.querySelector('form')) window.closeModal(el.id);
});

// Melipat (Collapse) Sidebar
window.isSidebarCollapsed = false;
window.toggleSidebar = () => {
    const sidebar = document.getElementById('sidebar');
    const icon = document.getElementById('sidebar-icon');
    const brand = document.getElementById('sidebar-brand');
    const brandWrap = brand.parentElement;
    const menus = document.querySelectorAll('#sidebar .menu-samping');
    const texts = document.querySelectorAll('.sidebar-text');

    window.isSidebarCollapsed = !window.isSidebarCollapsed;

    if(window.isSidebarCollapsed) {
        // Mode Ramping (Icon saja)
        sidebar.classList.remove('lg:w-64');
        sidebar.classList.add('lg:w-20');
        icon.classList.remove('ph-caret-left');
        icon.classList.add('ph-caret-right');
        brand.classList.remove('lg:block');
        brandWrap.classList.remove('lg:justify-start');
        menus.forEach(m => m.classList.remove('lg:justify-start'));
        texts.forEach(t => t.classList.remove('lg:block'));
    } else {
        // Mode Lebar (Teks lengkap)
        sidebar.classList.remove('lg:w-20');
        sidebar.classList.add('lg:w-64');
        icon.classList.remove('ph-caret-right');
        icon.classList.add('ph-caret-left');
        brand.classList.add('lg:block');
        brandWrap.classList.add('lg:justify-start');
        menus.forEach(m => m.classList.add('lg:justify-start'));
        texts.forEach(t => t.classList.add('lg:block'));
    }
};

// Tema tersimpan di perangkat ini
const TEMA = { terang: 'Terang', gelap: 'Gelap', pink: 'Pink' };
const perbaruiThemeColor = () => {
    const meta = document.querySelector('meta[name="theme-color"]');
    if (!meta) return;
    const nav = getComputedStyle(document.documentElement).getPropertyValue('--nav').trim();
    if (nav) meta.setAttribute('content', `rgb(${nav})`);
};
const pasangTema = (tema) => {
    currentTheme = TEMA[tema] ? tema : 'terang';
    document.documentElement.classList.remove('tema-gelap', 'tema-pink');
    if(currentTheme !== 'terang') document.documentElement.classList.add('tema-' + currentTheme);
    document.querySelectorAll('.nama-tema').forEach(el => el.innerText = `Tema: ${TEMA[currentTheme]}`);
    perbaruiThemeColor();
};
pasangTema(localStorage.getItem('temaFinance'));

window.toggleTheme = () => {
    const daftar = Object.keys(TEMA);
    pasangTema(daftar[(daftar.indexOf(currentTheme) + 1) % daftar.length]);
    localStorage.setItem('temaFinance', currentTheme);
    window.applyDashboardFilter(); renderLaba();
    segarkanTutup();
};

const perbaruiStatusInternet = () => {
    document.getElementById('cloud-indicator').classList.toggle('text-rose-500', !navigator.onLine);
    document.getElementById('cloud-teks').innerText = navigator.onLine ? 'Online' : 'Tidak ada internet';
    document.getElementById('cloud-titik').className = `w-2 h-2 rounded-full ${navigator.onLine ? 'bg-emerald-500' : 'bg-rose-500'}`;
};
addEventListener('online', perbaruiStatusInternet); addEventListener('offline', perbaruiStatusInternet);
perbaruiStatusInternet();

const warnaGrafik = () => {
    const gaya = getComputedStyle(document.documentElement);
    return {
        teks: `rgb(${gaya.getPropertyValue('--muted')})`,
        garis: `rgb(${gaya.getPropertyValue('--border')})`,
        hijau: `rgb(${gaya.getPropertyValue('--hijau')})`,
        merah: `rgb(${gaya.getPropertyValue('--merah')})`,
    };
};
const rangkaDaftar = (n = 3) => Array.from({ length: n }, () => '<div class="py-3 space-y-2"><span class="rangka w-2/5"></span><span class="rangka w-full h-2.5"></span></div>').join('');
window.kunciBrankas = () => {
    window.isBrankasUnlocked = false;
    window.switchTab('dashboard');
    showToast('Brankas dikunci.', 'info');
};

// Variabel status gembok (Awalnya selalu terkunci)
window.isBrankasUnlocked = false;

window.verifyBrankasPin = async (e) => {
    e.preventDefault();
    const pinInput = document.getElementById('brankas-pin-input').value;

    // Ubah teks tombol jadi loading saat menunggu jawaban server
    const btn = e.target.querySelector('button[type="submit"]');
    const originalText = btn.innerHTML;
    btn.innerHTML = "Memeriksa...";
    btn.disabled = true;

    try {
        // Ambil data PIN dari Firestore (Koleksi: finance_settings, Dokumen: security)
        const docRef = getPosDoc("finance_settings", "security");
        const docSnap = await getDoc(docRef);

        let validPin = "123456"; // PIN Default awal

        if (docSnap.exists()) {
            validPin = String(docSnap.data().brankas_pin ?? validPin);
        } else {
            // Jika Anda belum pernah membuat PIN di Firebase, sistem akan membuatkannya otomatis
            await setDoc(docRef, { brankas_pin: "123456" });
        }

        if(pinInput === validPin) {
            window.isBrankasUnlocked = true;
            document.getElementById('pin-bawaan').classList.toggle('hidden', validPin !== '123456');
            window.closeModal('pin-modal');
            window.switchTab('brankas');
            showToast('Brankas berhasil dibuka', 'success');
        } else {
            showToast('PIN salah. Coba lagi.', 'error');
        }
    } catch (err) {
        showToast('PIN tidak bisa diperiksa. Cek internet, lalu coba lagi.', 'error');
        console.error(err);
    } finally {
        document.getElementById('brankas-pin-input').value = '';
        btn.innerHTML = originalText;
        btn.disabled = false;
    }
};

window.gantiPin = async (e) => {
    e.preventDefault(); if(!isAuthReady) return;
    const lama = document.getElementById('pin-lama').value; const baru = document.getElementById('pin-baru').value;
    if(!/^\d{6}$/.test(baru)) return showToast('PIN baru harus 6 angka.', 'error');
    if(baru === '123456') return showToast('Pilih PIN selain 123456.', 'error');
    if(baru !== document.getElementById('pin-ulang').value) return showToast('Ulangan PIN baru tidak sama.', 'error');
    const btn = document.getElementById('btn-ganti-pin'); btn.disabled = true;
    try {
        const ref = getPosDoc("finance_settings", "security");
        const snap = await getDoc(ref);
        if(lama !== String(snap.exists() ? snap.data().brankas_pin ?? '123456' : '123456')) return showToast('PIN lama salah.', 'error');
        await simpan('Ganti PIN brankas', '', batch => batch.set(ref, { brankas_pin: baru }, { merge: true }));
        document.getElementById('form-pin').reset();
        document.getElementById('pin-bawaan').classList.add('hidden');
        showToast('PIN brankas diganti.', 'success');
    } catch(err) { console.error(err); showToast('PIN gagal diganti. Cek internet, lalu coba lagi.', 'error'); }
    finally { btn.disabled = false; }
};

const JUDUL_HALAMAN = { dashboard: 'Dashboard', laba: 'Laporan Laba', mutasi: 'Mutasi Kas', brankas: 'Brankas', tagihan: 'Tagihan Rutin', hutang: 'Hutang & Piutang', arsip: 'Tutup Buku', library: 'Library', kategori: 'Pengaturan', sampah: 'Sampah', riwayat: 'Riwayat Perubahan' };
window.switchTab = (tabName) => {
    // Pengecekan Keamanan Gembok Brankas
    if(tabName === 'brankas' && !window.isBrankasUnlocked) {
        document.getElementById('pin-modal').classList.remove('hidden');
        document.getElementById('pin-modal').classList.add('flex');
        setTimeout(() => document.getElementById('brankas-pin-input').focus(), 100);
        return; // Hentikan fungsi agar tab tidak berubah
    }

    document.querySelectorAll('.tab-content').forEach(t => t.classList.add('hidden'));
    document.getElementById(`tab-${tabName}`).classList.remove('hidden');
    document.querySelectorAll('.judul-halaman').forEach(el => el.innerText = JUDUL_HALAMAN[tabName]);
    document.querySelector('main').scrollTop = 0;

    document.querySelectorAll('[data-tab]').forEach(b => {
        if(b.dataset.tab === tabName) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    });

    if(tabName === 'dashboard') window.applyDashboardFilter();
    if(tabName === 'library') renderArchives();
    if(tabName === 'laba') renderLaba();
    if(tabName === 'riwayat') window.muatRiwayat();
};

window.toggleBulkAccordion = (id) => {
    const content = document.getElementById(`bulk-acc-${id}`);
    const icon = document.getElementById(`bulk-icon-${id}`);
    if(content.classList.contains('hidden')) {
        content.classList.remove('hidden');
        icon.style.transform = 'rotate(180deg)';
    } else {
        content.classList.add('hidden');
        icon.style.transform = 'rotate(0deg)';
    }
};

function tampilkanLogin(pesan = '') {
    document.getElementById('login-pesan').innerText = pesan;
    document.getElementById('login-pesan').classList.toggle('hidden', !pesan);
    document.getElementById('login-screen').classList.remove('hidden');
    document.getElementById('loading-screen').classList.add('opacity-0', 'pointer-events-none');
}

// Perangkat diingat 30 hari sejak login, setelah itu diminta masuk lagi
const KUNCI_MASUK = 'arca-masuk', UMUR_LOGIN = 30 * 864e5;
const loginKedaluwarsa = () => {
    const sejak = Number(localStorage.getItem(KUNCI_MASUK));
    // Login dari versi sebelum batas ini mulai dihitung sekarang
    if(!sejak) localStorage.setItem(KUNCI_MASUK, String(Date.now()));
    return sejak > 0 && Date.now() - sejak > UMUR_LOGIN;
};
// Arca yang dibiarkan terbuka diperiksa saat dilihat lagi
document.addEventListener('visibilitychange', () => { if(!document.hidden && isAuthReady && loginKedaluwarsa()) location.reload(); });

window.loginManager = async (event) => {
    event.preventDefault();
    const tombol = document.getElementById('login-submit');
    tombol.disabled = true;
    try {
        // Dicatat sebelum login, karena umur login diperiksa begitu akun masuk
        localStorage.setItem(KUNCI_MASUK, String(Date.now()));
        await signInWithEmailAndPassword(auth, document.getElementById('login-email').value.trim(), document.getElementById('login-password').value);
        document.getElementById('login-password').value = '';
    } catch (err) {
        console.error(err.code);
        const pesan = {
            'auth/network-request-failed': 'Tidak ada internet. Coba lagi setelah tersambung.',
            'auth/too-many-requests': 'Terlalu banyak percobaan. Tunggu beberapa menit.',
            'auth/user-disabled': 'Akun ini dinonaktifkan.'
        };
        tampilkanLogin(pesan[err.code] || 'Email atau password salah.');
    } finally {
        tombol.disabled = false;
    }
};

window.lupaPassword = async () => {
    const email = document.getElementById('login-email').value.trim();
    if (!email) return tampilkanLogin('Isi email dulu, lalu tekan Lupa password.');
    try {
        await sendPasswordResetEmail(auth, email);
        tampilkanLogin('Kalau email ini terdaftar, tautan ganti password sudah dikirim.');
    } catch (err) {
        console.error(err.code);
        tampilkanLogin('Tautan gagal dikirim. Periksa email dan internet.');
    }
};

window.logout = async () => {
    try {
        localStorage.removeItem(KUNCI_MASUK);
        await signOut(auth);
    } catch (err) {
        console.error(err);
        showToast('Gagal keluar. Coba lagi.', 'error');
    }
};

// Finance hanya untuk manager. Harus sejalan dengan firestore.rules.
function initAuth() {
    let pesanLogin = '';
    onAuthStateChanged(auth, async (user) => {
        // Sesi berakhir saat data sudah tampil: muat ulang supaya data keuangan tidak tertinggal
        if (!user && isAuthReady) { sessionStorage.removeItem(KUNCI_USAHA); return location.reload(); }
        if (!user) { tampilkanLogin(pesanLogin); pesanLogin = ''; return; }
        // Sisa sesi anonim dari versi lama
        if (user.isAnonymous) return signOut(auth);
        if (loginKedaluwarsa()) {
            pesanLogin = 'Sudah 30 hari sejak login terakhir. Masuk lagi untuk melanjutkan.';
            sessionStorage.removeItem(KUNCI_USAHA);
            return signOut(auth);
        }

        try {
            const snap = await getDoc(getPosDoc('staff', user.uid));
            const staf = snap.exists() ? snap.data() : null;
            if (!staf || staf.aktif !== true || staf.role !== 'admin') {
                pesanLogin = 'Akun ini tidak punya akses ke Finance.';
                return signOut(auth);
            }
            namaManager = staf.nama || user.email || '';
        } catch (err) {
            console.error(err);
            return tampilkanLogin('Akun tidak bisa diperiksa. Cek internet, lalu muat ulang halaman.');
        }
        isAuthReady = true;
        document.getElementById('login-screen').classList.add('hidden');
        const terakhir = sessionStorage.getItem(KUNCI_USAHA);
        if (USAHA[terakhir]) bukaUsaha(terakhir); else window.bukaPilihUsaha();
    });
}

// ---------- Pilih usaha ----------
window.bukaPilihUsaha = () => {
    document.getElementById('usaha-kembali').classList.toggle('hidden', !usaha);
    tampilkan(document.getElementById('usaha-screen'));
    hideLoading();
    document.querySelectorAll('[data-usaha]').forEach(b => { if(USAHA[b.dataset.usaha] === usaha) b.setAttribute('aria-current', 'true'); });
    document.querySelector('[data-usaha]').focus({ preventScroll: true });
};
window.tutupPilihUsaha = () => sembunyikanHalus(document.getElementById('usaha-screen'));
window.pilihUsaha = (kode) => {
    if(USAHA[kode] === usaha) return window.tutupPilihUsaha();
    if(!usaha) { sessionStorage.setItem(KUNCI_USAHA, kode); return bukaUsaha(kode); }
    if(!navigator.onLine) return showToast('Tidak ada internet. Ganti usaha setelah tersambung.', 'error');
    // Dimuat ulang supaya tidak ada data usaha sebelumnya yang tertinggal di layar
    sessionStorage.setItem(KUNCI_USAHA, kode);
    location.reload();
};
const bukaUsaha = (kode) => {
    usaha = USAHA[kode]; pakaiUsaha(kode);
    document.documentElement.classList.add(`usaha-${kode}`);
    perbaruiThemeColor();
    document.title = `Arca, ${usaha.nama}`;
    document.querySelectorAll('.nama-usaha').forEach(el => el.innerText = usaha.nama);
    document.querySelectorAll('.singkat-usaha').forEach(el => el.innerText = usaha.singkat);
    document.querySelectorAll(usaha.pos ? '[data-tanpa-pos]' : '[data-pos]').forEach(el => el.classList.add('hidden'));
    window.tutupPilihUsaha();
    showLoading('Memuat data...');
    muatData();
};
// Pengganti setoran kasir untuk usaha yang omsetnya dicatat sendiri
const omsetTanggal = (tanggal) => mutations.filter(m => m.category === OMSET_MANUAL && m.date === tanggal);
// Omset malam baru dicatat besoknya, jadi yang ditunggu adalah hari sesudah omset terakhir, paling jauh hari ini
const tanggalOmset = () => {
    const hari = getTodayYMD();
    const terakhir = mutations.reduce((t, m) => m.category === OMSET_MANUAL && m.date <= hari && m.date > t ? m.date : t, '');
    const berikut = terakhir ? geserHari(terakhir, 1) : mulaiCatat;
    return berikut < hari ? berikut : hari;
};
const renderOmset = () => {
    const tanggal = tanggalOmset(); const isi = omsetTanggal(tanggal);
    document.getElementById('omset-judul').innerText = tanggal === getTodayYMD() ? 'Omset hari ini' : `Omset ${formatTgl(tanggal)}`;
    document.getElementById('omset-nilai').innerText = isi.length ? formatRp(isi.reduce((tot, m) => tot + (parseFloat(m.amount) || 0), 0)) : 'Belum dicatat';
};
let tanggalDiganti = false; // Tanggal yang dipilih finance sendiri tidak ditimpa
const aturTanggalPemasukan = () => {
    const info = document.getElementById('inc-info'); const el = document.getElementById('inc-date'); info.innerText = '';
    if(document.getElementById('inc-id').value) return;
    const omset = document.getElementById('inc-category').value === OMSET_MANUAL;
    if(!tanggalDiganti) el.value = omset ? tanggalOmset() : getTodayYMD();
    if(!omset || !el.value) return;
    const ada = omsetTanggal(el.value);
    if(ada.length) info.innerText = `Omset ${formatTgl(el.value)} sudah dicatat ${formatRp(ada.reduce((tot, m) => tot + (parseFloat(m.amount) || 0), 0))}. Kalau disimpan lagi, jumlahnya bertambah.`;
    else if(!tanggalDiganti && el.value < getTodayYMD()) info.innerText = `Omset ${formatTgl(el.value)} belum dicatat. Ganti tanggalnya kalau hari itu tutup.`;
};
document.getElementById('inc-date').addEventListener('change', () => { tanggalDiganti = true; aturTanggalPemasukan(); });
document.getElementById('inc-category').addEventListener('change', aturTanggalPemasukan);
window.catatOmset = () => { window.openIncomeModal(); pilihOpsi(document.getElementById('inc-category'), OMSET_MANUAL); aturTanggalPemasukan(); document.getElementById('inc-desc').value = 'Omset harian'; };

// Sisa hutang dan bulan tagihan dihitung dari catatan kas, jadi menunggu sampai termuat
const kasBelumSiap = () => { if(!mutasiSiap) showToast('Data kas belum selesai dimuat. Coba lagi sebentar.', 'error'); return !mutasiSiap; };
const menungguKas = () => kosong('ph-hourglass', 'Menunggu data kas. Kalau lama, cek internet lalu muat ulang halaman.');
const gagalMuat = (err) => { console.error(err); showToast('Sebagian data gagal dimuat. Cek internet, lalu muat ulang halaman.', 'error'); };

// Hanya membaca data sejak tanggal mulai. Dipasang ulang kalau tanggalnya diganti.
let langganan = [];
const sejakMulai = (koleksi, bidang) => query(getPosCol(koleksi), where(bidang, '>=', mulaiCatat));
const pasangLangganan = () => {
    langganan.forEach(berhenti => berhenti()); langganan = []; mutasiSiap = false;

    langganan.push(onSnapshot(sejakMulai('finance_mutations', 'date'), (snap) => {
        mutations = []; trashMutations = []; const nowTime = new Date().getTime();
        snap.forEach(d => {
            const data = d.data();
            if(data.isDeleted) {
                const delTime = new Date(data.deletedAt).getTime(); const diffDays = (nowTime - delTime) / (1000 * 3600 * 24);
                if(diffDays > HARI_SAMPAH) deleteDoc(getPosDoc("finance_mutations", d.id)).catch(e => console.error(e));
                else trashMutations.push({ id: d.id, ...data });
            } else { mutations.push({ id: d.id, ...data }); }
        });
        // Mengurutkan berdasarkan tanggal (descending).
        // Jika tanggal sama, urutkan berdasarkan waktu pembuatan (createdAt).
        mutations.sort((a, b) => {
            const dateA = new Date(a.date);
            const dateB = new Date(b.date);
            if (dateA.getTime() !== dateB.getTime()) {
                return dateB - dateA;
            }
            // Jika tanggal sama, gunakan createdAt (jam input asli)
            return (new Date(b.createdAt).getTime() || 0) - (new Date(a.createdAt).getTime() || 0);
        });
        trashMutations.sort((a, b) => new Date(b.deletedAt) - new Date(a.deletedAt));

        calculateTotalKas(); window.applyDashboardFilter(); window.filterMutasiTables(); renderTrashTable();
        if(!document.getElementById('tab-library').classList.contains('hidden')) renderArchives();
        mutasiSiap = true;
        processPendingDeposits(); renderTagihan(); renderHutang(); renderOmset(); isiFormMulai(); segarkanTutup();
        window.checkPosRevisions();
        if(document.getElementById('loading-screen')) document.getElementById('loading-screen').classList.add('opacity-0', 'pointer-events-none');
    }, (err) => { mutasiSiap = false; gagalMuat(err); }));

    langganan.push(onSnapshot(sejakMulai('finance_brankas', 'date'), (snap) => {
        brankasData = [];
        snap.forEach(d => { brankasData.push({ id: d.id, ...d.data() }); });
        brankasData.sort((a, b) => new Date(b.date) - new Date(a.date) || new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
        renderBrankas(); isiFormMulai(); segarkanTutup();
    }, gagalMuat));

    langganan.push(onSnapshot(sejakMulai('finance_archives', 'endDate'), (snap) => {
        archivesData = [];
        snap.forEach(d => { archivesData.push({ id: d.id, ...d.data() }); });
        archivesData.sort((a, b) => b.timestamp - a.timestamp);
        renderArchives();
        calculateTotalKas();
    }, gagalMuat));

    if(usaha.pos) langganan.push(onSnapshot(sejakMulai('close_registers', 'tanggal'), (snap) => {
        windowAllCloseRegisters = [];
        snap.forEach(d => windowAllCloseRegisters.push({ id: d.id, ...d.data() }));
        processPendingDeposits(); segarkanTutup();
        window.checkPosRevisions();
    }, gagalMuat));
};

// Nama tampil kategori bawaan dipakai di banyak layar
const gambarUlangNama = () => { renderCategories(); updateCategoryDropdowns(); window.filterMutasiTables(); window.applyDashboardFilter(); renderTrashTable(); renderLaba(); segarkanTutup(); };

// Usaha baru belum punya kategori pengeluaran, padahal form pengeluaran membutuhkannya. Dibuat sekali saja, jadi yang dihapus tidak muncul lagi.
let kategoriSiap = false, kategoriAwalDibuat = false;
const siapkanKategoriAwal = () => {
    if(!usaha.kategoriAwal || !kategoriSiap || !pengaturanUmum || pengaturanUmum.kategoriAwal || kategoriAwalDibuat) return;
    if(categories.some(c => c.type === 'expense' && !c.isSystem)) return;
    kategoriAwalDibuat = true;
    const baru = usaha.kategoriAwal.filter(([, nama]) => !namaKategoriDipakai(nama));
    simpan('Siapkan kategori pengeluaran', baru.map(k => k[1]).join(', '), batch => {
        baru.forEach(([id, name, color, icon]) => batch.set(getPosDoc('finance_categories', id), { name, type: 'expense', color, icon, laba: 'hitung' }));
        batch.set(getPosDoc('finance_settings', 'umum'), { kategoriAwal: true }, { merge: true });
    }).catch(err => { console.error(err); showToast('Kategori pengeluaran awal gagal dibuat. Tambah sendiri di Pengaturan.', 'error'); });
};

function muatData() {
    try {

        onSnapshot(getPosCol('finance_categories'), (snap) => {
            categories = [];
            snap.forEach(d => { const data = d.data(); if(!kategoriBawaan(data.name)) categories.push({ id: d.id, ...data }); });
            daftarBawaan().forEach(([name, type, color, icon, asal]) => categories.push({ id: 'sys_' + name, name, type, color, icon, asal, isSystem: true }));
            renderCategories(); updateCategoryDropdowns(); renderLaba(); segarkanTutup();
            kategoriSiap = !snap.metadata?.fromCache; siapkanKategoriAwal();
        }, gagalMuat);

        onSnapshot(getPosCol('finance_settings'), (snap) => {
            const namaLama = JSON.stringify(pengaturanUmum?.namaKategori || {});
            pengaturanUmum = snap.docs.find(d => d.id === 'umum')?.data() || {};
            const tercatat = pengaturanUmum.mulai || '';
            mulaiDiatur = tercatat >= MULAI_PALING_AWAL;
            const mulai = mulaiDiatur ? tercatat : MULAI_PALING_AWAL; const pasang = !pengaturanSiap || mulai !== mulaiCatat;
            mulaiCatat = mulai; pengaturanSiap = true;
            if(pasang) pasangLangganan();
            isiFormMulai(); processPendingDeposits();
            if(JSON.stringify(pengaturanUmum.namaKategori || {}) !== namaLama) gambarUlangNama();
            if(!snap.metadata?.fromCache) siapkanKategoriAwal();
        }, gagalMuat);

        onSnapshot(getPosCol('finance_tagihan'), (snap) => {
            tagihanData = snap.docs.map(d => ({ id: d.id, ...d.data() })); renderTagihan(); segarkanTutup();
        }, gagalMuat);

        onSnapshot(getPosCol('finance_hutang'), (snap) => {
            hutangData = snap.docs.map(d => ({ id: d.id, ...d.data() })); hutangSiap = !snap.metadata?.fromCache;
            renderHutang(); window.filterMutasiTables(); window.applyDashboardFilter(); renderLaba(); segarkanTutup();
        }, gagalMuat);

        const tutupLoading = () => {
            const ls = document.getElementById('loading-screen');
            if (!ls) return;
            ls.classList.add('opacity-0');
            setTimeout(() => ls.classList.add('pointer-events-none'), 500);
        };
        const cekSiap = (coba = 0) => {
            if (mutasiSiap || coba >= 20) return tutupLoading();
            setTimeout(() => cekSiap(coba + 1), 500);
        };
        setTimeout(() => cekSiap(0), 2500);

    } catch(e) { console.error("Gagal memuat data:", e); showToast("Koneksi Error", "error"); }
}

const calculateTotalKas = () => {
    let total = 0;
    // Data sejarah ditarik dari arsip (sangat ringan)
    archivesData.forEach(a => { total += parseFloat(a.netProfit) || 0; });
    // Data hari ini ditarik dari mutasi aktif
    mutations.filter(m => !m.isArchived).forEach(m => {
        if (m.type === 'income') total += parseFloat(m.amount) || 0;
        else if (m.type === 'expense') total -= parseFloat(m.amount) || 0;
    });

    angkaNaik('total-kas-display', total);
    angkaNaik('dash-real-kas', total);
};

const setoranDipilih = new Set();

// Setoran dianggap diterima kalau ada catatannya di kas, jadi daftarnya benar lagi setelah data Finance dikosongkan
const hitungSetoranTunggu = () => {
    const raw = pendingDeposits.filter(p => p.source === 'raw_transactions' && p.date >= mulaiCatat);
    if(!pengaturanSiap || !mutasiSiap) return raw;
    const dicatat = new Set(mutations.map(m => m.sourceId));
    const diterima = (cr) => dicatat.has(cr.id) || (cr.finance_status === 'confirmed' && mutations.some(m => m.category === 'Setoran' && !m.sourceId && m.date === cr.tanggal));
    // Catatan yang hanya berisi angsulan dari manager bukan setoran
    return [...raw, ...windowAllCloseRegisters.filter(cr => cr.setoranCashReal !== undefined && !diterima(cr)).map(cr => ({
        id: cr.id, date: cr.tanggal || '', time: cr.waktu ? cr.waktu.split(' ')[1] : '', cashierName: cr.kasir || 'Kasir', amount: cr.setoranCashReal || 0,
        source: 'close_registers', cash: cr.penjualanCash, transfer: cr.penjualanTf, pengeluaran: Number(cr.pengeluaran) || 0
    }))];
};

const processPendingDeposits = () => {
    pendingDeposits = hitungSetoranTunggu();
    pendingDeposits.sort((a, b) => new Date(a.date) - new Date(b.date));
    const jumlah = pendingDeposits.length; const total = pendingDeposits.reduce((tot, d) => tot + d.amount, 0);
    [...setoranDipilih].forEach(id => { if(!pendingDeposits.some(d => d.id === id)) setoranDipilih.delete(id); });

    document.getElementById('pending-badge').innerText = jumlah;
    document.getElementById('pending-badge').classList.toggle('hidden', jumlah === 0);
    document.getElementById('pending-title').innerText = jumlah ? 'Setoran menunggu' : 'Setoran kasir';
    document.getElementById('pending-subtitle').innerText = jumlah ? `${formatRp(total)} belum masuk saldo kas` : 'Semua setoran sudah diterima';
    document.getElementById('pending-total').innerText = jumlah ? `${jumlah} setoran, total ${formatRp(total)}` : 'Tidak ada setoran yang menunggu';

    const kembar = (d) => pendingDeposits.some(p => p.id !== d.id && p.date === d.date) || mutations.some(m => m.category === 'Setoran' && m.date === d.date);
    document.getElementById('pending-list').innerHTML = jumlah ? pendingDeposits.map(d => `
        <div class="flex flex-wrap sm:flex-nowrap items-center gap-x-3 gap-y-1 px-4 py-3">
            <label class="flex items-center gap-3 flex-1 min-w-0 min-h-[44px] cursor-pointer">
                <input type="checkbox" class="w-5 h-5 shrink-0" data-id="${esc(d.id)}" ${setoranDipilih.has(d.id) ? 'checked' : ''} onchange="window.pilihSetoran(this.dataset.id, this.checked)">
                <span class="min-w-0">
                    <span class="block text-sm font-semibold text-theme-text">${formatTgl(d.date)}</span>
                    <span class="block text-xs text-theme-muted break-words">${esc(d.cashierName)}${d.time ? ', ' + esc(d.time) : ''}</span>
                    ${kembar(d) ? `<span class="block mt-0.5 text-xs font-semibold text-amber-500"><i class="ph ph-warning"></i> Ada setoran lain di tanggal ini</span>` : ''}
                </span>
            </label>
            <span class="text-sm font-bold text-theme-text whitespace-nowrap">${formatRp(d.amount)}</span>
            <button type="button" data-id="${esc(d.id)}" onclick="window.openConfirmDeposit(this.dataset.id)" class="h-11 px-4 rounded-xl text-sm font-bold bg-emerald-500 text-white">Terima</button>
        </div>`).join('') : kosong('ph-check-circle', 'Tutup buku dari kasir akan muncul di sini.');
    perbaruiSetoranDipilih();
    renderLaba(); renderPerluDitangani();
};

const perbaruiSetoranDipilih = () => {
    const dipilih = pendingDeposits.filter(d => setoranDipilih.has(d.id));
    document.getElementById('pending-pilih-bar').classList.toggle('hidden', pendingDeposits.length < 2);
    document.getElementById('pending-pilih-semua').checked = dipilih.length > 0 && dipilih.length === pendingDeposits.length;
    const btn = document.getElementById('btn-terima-pilihan');
    btn.disabled = dipilih.length === 0;
    btn.innerText = dipilih.length ? `Terima ${dipilih.length} (${formatRp(dipilih.reduce((tot, d) => tot + d.amount, 0))})` : 'Terima yang dipilih';
};
window.pilihSetoran = (id, dipilih) => { if(dipilih) setoranDipilih.add(id); else setoranDipilih.delete(id); perbaruiSetoranDipilih(); };
window.pilihSemuaSetoran = (dipilih) => { setoranDipilih.clear(); if(dipilih) pendingDeposits.forEach(d => setoranDipilih.add(d.id)); processPendingDeposits(); };

// Pengeluaran kasir sudah dipotong dari setoran di POS, jadi hanya disimpan sebagai rincian dan tidak mengurangi kas lagi
const ambilRincianKasir = async (tanggal, total) => {
    if(!total) return [];
    try {
        const snap = await getDocs(query(getPosCol('expenses'), where('tanggal', '==', tanggal)));
        const rincian = snap.docs.map(d => ({ name: d.data().deskripsi || 'Tanpa keterangan', price: Number(d.data().nominal) || 0 }));
        return rincian.reduce((tot, r) => tot + r.price, 0) === total ? rincian : [];
    } catch(e) { console.error(e); return []; } // Totalnya tetap tercatat
};
const siapkanRincian = (daftar) => Promise.all(daftar.map(async d => { d.rincian = await ambilRincianKasir(d.date, d.pengeluaran); }));

// Status setoran dan catatan uangnya harus tersimpan bersama
const catatSetoran = (batch, d, diterima, catatan = '') => {
    if(mutations.some(m => m.sourceId === d.id)) throw new Error(`Setoran ${formatTgl(d.date)} sudah pernah diterima.`);
    let keterangan = d.source === 'close_registers' ? 'Setoran Kasir (POS)' : 'Setoran Kasir (Tarik Raw POS)';
    if(diterima !== d.amount) {
        const selisih = diterima - d.amount;
        keterangan += ` [Fisik ${selisih > 0 ? 'Lebih' : 'Kurang'} ${formatRp(Math.abs(selisih))} dr Sistem]`;
    }
    if(catatan) keterangan += ` - Catatan: ${catatan}`;
    const sekarang = new Date().toISOString();
    if(d.source === 'close_registers') batch.update(getPosDoc("close_registers", d.id), { finance_status: 'confirmed', finance_confirmedAt: sekarang });
    batch.set(doc(getPosCol("finance_mutations")), {
        type: 'income', date: d.date, category: 'Setoran',
        amount: diterima, posNominal: d.amount, posPengeluaran: d.pengeluaran || 0, posRincian: d.rincian || [], sourceId: d.id,
        description: keterangan, createdAt: sekarang, isDeleted: false, isArchived: false
    });
};
const setoranSelesai = (daftar) => {
    const raw = daftar.filter(d => d.source === 'raw_transactions').map(d => d.id);
    pendingDeposits = pendingDeposits.filter(p => !raw.includes(p.id)); processPendingDeposits();
};

let sedangTerimaSetoran = false;
window.terimaSetoranDipilih = () => {
    if (sedangTerimaSetoran) return;
    const daftar = pendingDeposits.filter(d => setoranDipilih.has(d.id));
    if(!daftar.length) return;
    window.showConfirmModal(`Terima ${daftar.length} setoran?`, `Total ${formatRp(daftar.reduce((tot, d) => tot + d.amount, 0))} masuk ke saldo kas sesuai angka tutup buku. Kalau ada uang yang selisih, terima setoran itu satu per satu.`, async () => {
        if (sedangTerimaSetoran) return;
        sedangTerimaSetoran = true;
        try {
            await siapkanRincian(daftar);
            await simpan('Terima setoran', `${daftar.length} setoran, total ${formatRp(daftar.reduce((tot, d) => tot + d.amount, 0))}`, batch => daftar.forEach(d => catatSetoran(batch, d, d.amount)));
            setoranSelesai(daftar);
            showToast(`${daftar.length} setoran diterima.`, 'success');
        } finally { sedangTerimaSetoran = false; }
    }, 'Terima semua');
};

window.openConfirmDeposit = (id) => {
    const d = pendingDeposits.find(p => p.id === id); if(!d) return;
    document.getElementById('dep-modal-id').value = id;
    document.getElementById('dep-modal-actual').value = d.amount.toLocaleString('id-ID');
    document.getElementById('dep-modal-notes').value = '';
    const rincian = [['Tanggal', formatTgl(d.date)], ['Pengisi', d.cashierName]];
    if(d.cash !== undefined) rincian.push(['Penjualan cash', formatRp(d.cash)], ['Penjualan transfer', formatRp(d.transfer)]);
    if(d.pengeluaran) rincian.push(['Sudah dipakai kasir', formatRp(d.pengeluaran)]);
    rincian.push([d.source === 'raw_transactions' ? 'Penjualan cash di nota' : 'Setoran di tutup buku', formatRp(d.amount)]);
    document.getElementById('dep-modal-info').innerHTML = rincian.map(([nama, nilai]) => `<div class="flex justify-between gap-4"><dt class="text-theme-muted">${nama}</dt><dd class="font-semibold text-right">${esc(nilai)}</dd></div>`).join('');
    window.openModal('deposit-modal');
};

document.getElementById('deposit-form').addEventListener('submit', async (e) => {
    e.preventDefault(); if(!isAuthReady) return;
    const btn = document.getElementById('btn-submit-deposit'); const origText = btn.innerHTML; btn.innerText = "Memproses..."; btn.disabled = true;
    try {
        const d = pendingDeposits.find(p => p.id === document.getElementById('dep-modal-id').value);
        if(!d) throw new Error("Setoran ini sudah tidak ada di daftar.");
        const diterima = parseCurrencyStr(document.getElementById('dep-modal-actual').value);
        await siapkanRincian([d]);
        await simpan('Terima setoran', `${formatTgl(d.date)}, ${d.cashierName}, ${formatRp(diterima)}`, batch => catatSetoran(batch, d, diterima, document.getElementById('dep-modal-notes').value.trim()));
        setoranSelesai([d]);
        showToast("Setoran diterima dan masuk saldo kas.", "success");
        window.closeModal('deposit-modal');
    } catch(err) { showToast(err.message, 'error'); } finally { btn.innerHTML = origText; btn.disabled = false; }
});

window.checkPosRevisions = () => {
    const revContainer = document.getElementById('pos-revisions-container');
    if(!revContainer) return;
    let revHtml = '';
    windowAllCloseRegisters.forEach(cr => {
        if(cr.finance_status === 'confirmed') {
            const linkedMut = mutations.find(m => m.sourceId === cr.id && !m.isDeleted && !m.isArchived);
            const keluarBeda = linkedMut?.posPengeluaran !== undefined && linkedMut.posPengeluaran !== (Number(cr.pengeluaran) || 0);
            const setoranBeda = linkedMut?.posNominal !== undefined && linkedMut.posNominal !== cr.setoranCashReal;
            if(setoranBeda || keluarBeda) {
                const beda = [setoranBeda && `Setoran ${esc(cr.kasir)} berubah dari ${formatRp(linkedMut.posNominal)} menjadi <b class="text-theme-text">${formatRp(cr.setoranCashReal)}</b>.`, keluarBeda && `Pengeluaran kasir berubah dari ${formatRp(linkedMut.posPengeluaran)} menjadi <b class="text-theme-text">${formatRp(cr.pengeluaran)}</b>.`].filter(Boolean).join(' ');
                revHtml += `<div class="bg-theme-card border border-rose-500/40 p-4 rounded-2xl flex flex-col md:flex-row justify-between md:items-center gap-3">
                    <div>
                        <p class="text-sm font-bold text-rose-500"><i class="ph ph-warning-circle"></i> Tutup buku ${formatTgl(cr.tanggal)} diubah di POS</p>
                        <p class="text-sm text-theme-muted mt-1">${beda} Kalau uang yang diterima ikut berubah, edit juga setorannya di daftar Pemasukan.</p>
                    </div>
                    <button type="button" data-id="${esc(linkedMut.id)}" onclick="window.syncPosRevision(this.dataset.id)" class="h-11 px-4 shrink-0 bg-theme-bg border border-theme-border text-theme-text rounded-xl text-sm font-bold">Tandai sudah sesuai</button>
                </div>`;
            }
        }
    });
    revContainer.innerHTML = revHtml;
};

let sedangSyncRevisi = false;
window.syncPosRevision = async (mutId) => {
    if (sedangSyncRevisi) return;
    sedangSyncRevisi = true;
    try {
        const mut = mutations.find(m => m.id === mutId); const cr = windowAllCloseRegisters.find(c => c.id === mut?.sourceId); if(!cr) return;
        const keluar = Number(cr.pengeluaran) || 0; const rincian = await ambilRincianKasir(cr.tanggal, keluar);
        const desc = mut.posNominal === cr.setoranCashReal ? mut.description || '' : `[Update POS dr ${formatRp(mut.posNominal)}] ` + (mut.description || '');
        await simpan('Sesuaikan setoran dengan POS', `${formatTgl(cr.tanggal)}, setoran di POS ${formatRp(cr.setoranCashReal)}`, batch => batch.update(getPosDoc("finance_mutations", mutId), { posNominal: cr.setoranCashReal, posPengeluaran: keluar, posRincian: rincian, description: desc, updatedAt: new Date().toISOString() }));
        showToast("Ditandai sudah sesuai.", "success");
    } catch(e) { showToast(e.message, "error"); } finally { sedangSyncRevisi = false; }
};

window.batalSetoran = (id) => {
    const m = mutations.find(x => x.id === id); if(!m || m.isArchived) return;
    window.showConfirmModal('Batalkan penerimaan setoran?', `${formatRp(m.amount)} tanggal ${formatTgl(m.date)} dikeluarkan dari saldo kas. ${(m.sourceId || '').startsWith('raw_') ? 'Setorannya bisa ditarik lagi dari nota.' : 'Setorannya kembali ke daftar menunggu.'}`, async () => {
        await simpan('Batalkan setoran', ringkas(m), batch => {
            batch.delete(getPosDoc('finance_mutations', id));
            if(windowAllCloseRegisters.some(cr => cr.id === m.sourceId)) batch.update(getPosDoc('close_registers', m.sourceId), { finance_status: 'pending' });
        });
        showToast('Setoran dibatalkan.', 'success');
    }, 'Batalkan setoran');
};

// Transaksi dibaca hanya saat tombolnya ditekan, dan hanya untuk tanggal yang belum punya setoran maupun tutup buku
let sedangTarikTransaksi = false;
const tanggalTanpaSetoran = () => {
    // Catatan yang hanya berisi angsulan dari manager bukan tutup buku
    const ada = new Set([...mutations.filter(m => m.category === 'Setoran').map(m => m.date), ...windowAllCloseRegisters.filter(cr => cr.setoranCashReal !== undefined).map(cr => cr.tanggal), ...pendingDeposits.map(p => p.date)]);
    const hasil = []; const hariIni = getTodayYMD();
    for(let d = new Date(mulaiCatat); d.toISOString().split('T')[0] <= hariIni; d.setUTCDate(d.getUTCDate() + 1)) { const ymd = d.toISOString().split('T')[0]; if(!ada.has(ymd)) hasil.push(ymd); }
    return hasil;
};
window.fetchRawTransactionsForSetoran = async () => {
    if(sedangTarikTransaksi || !mutasiSiap) return;
    sedangTarikTransaksi = true;
    const btnCari = document.getElementById('btn-cari-raw-setoran');
    const teksAsal = btnCari?.innerText;
    if (btnCari) { btnCari.disabled = true; btnCari.innerText = 'Mencari...'; }
    showToast("Membaca transaksi...");
    let transaksi;
    try {
        const tanggal = tanggalTanpaSetoran(); const bagian = [];
        while(tanggal.length) bagian.push(tanggal.splice(0, 30)); // Batas Firestore untuk satu pencarian
        const hasil = await Promise.all(bagian.map(b => getDocs(query(getPosCol('transactions'), where('tanggal', 'in', b)))));
        transaksi = hasil.flatMap(snap => snap.docs.map(d => d.data())).filter(t => t.status === 'Aktif' && ['CASH', 'MIX'].includes(t.pembayaran)).map(t => t.pembayaran === 'MIX' ? { ...t, total: t.mixCash } : t);
    } catch(e) {
        console.error(e);
        return showToast("Transaksi gagal dibaca. Cek internet, lalu coba lagi.", "error");
    } finally {
        sedangTarikTransaksi = false;
        if (btnCari) { btnCari.disabled = false; btnCari.innerText = teksAsal; }
    }
    let aggregated = {};
    transaksi.forEach(t => {
        const dt = t.tanggal;
        if(!aggregated[dt]) aggregated[dt] = { total: 0 };
        aggregated[dt].total += Number(t.total) || 0;
    });

    let foundNew = 0;
    for(let date in aggregated) {
        if(aggregated[date].total > 0) {
            pendingDeposits.push({ id: 'raw_'+date, date: date, cashierName: 'Dari nota, tanpa tutup buku', amount: aggregated[date].total, source: 'raw_transactions' });
            foundNew++;
        }
    }
    if(foundNew > 0) { showToast(`${foundNew} hari tanpa tutup buku ditambahkan ke daftar.`, 'success'); processPendingDeposits(); }
    else { showToast("Semua hari yang ada notanya sudah punya tutup buku."); }
};

const lolosFilterTanggal = (m) => {
    const dari = document.getElementById('filter-dari').value; const sampai = document.getElementById('filter-sampai').value;
    return (!dari || m.date >= dari) && (!sampai || m.date <= sampai);
};

// usaha: omset dan biaya. luar: hutang, piutang, brankas, dan saldo awal, yang hanya memindahkan uang
let jenisMutasi = 'usaha';
const mutasiTampil = (type) => mutations.filter(m => m.type === type && !m.isArchived && bukanUsaha(m) === (jenisMutasi === 'luar'));
window.pilihJenisMutasi = (jenis) => {
    jenisMutasi = jenis; const luar = jenis === 'luar';
    ['usaha', 'luar'].forEach(j => document.getElementById(`btn-jenis-${j}`).setAttribute('aria-pressed', j === jenis));
    document.querySelectorAll('.judul-masuk').forEach(el => el.innerText = luar ? 'Uang masuk' : 'Pemasukan');
    document.querySelectorAll('.judul-keluar').forEach(el => el.innerText = luar ? 'Uang keluar' : 'Pengeluaran');
    document.querySelectorAll('.tombol-catat').forEach(el => el.classList.toggle('hidden', luar));
    document.getElementById('luar-info').classList.toggle('hidden', !luar);
    updateCategoryDropdowns(); window.filterMutasiTables();
};
window.bukaBukanOmset = () => {
    document.getElementById('filter-dari').value = document.getElementById('dash-start').value; document.getElementById('filter-sampai').value = document.getElementById('dash-end').value;
    window.pilihJenisMutasi('luar'); window.switchTab('mutasi');
};

window.filterMutasiTables = () => {
    ['income', 'expense'].forEach(type => {
        const kategori = document.getElementById(`filter-${type}-cat`).value || 'ALL';
        const cari = document.getElementById(`filter-${type}-search`).value.trim().toLowerCase();
        const data = mutasiTampil(type).filter(m => lolosFilterTanggal(m)
            && (kategori === 'ALL' || kategoriTampil(m) === kategori)
            && (!cari || [m.description, namaKategori(kategoriTampil(m)), ...(m.bulkData || []).map(b => b.name)].some(t => (t || '').toLowerCase().includes(cari))));
        document.getElementById(`${type}-total`).innerText = formatRp(data.reduce((tot, m) => tot + (parseFloat(m.amount) || 0), 0));
        document.getElementById(`${type}-jumlah`).innerText = `${data.length} data`;
        renderMutasiTable(`${type}-list`, data, type);
    });
    document.getElementById('filter-reset').classList.toggle('hidden', !document.getElementById('filter-dari').value && !document.getElementById('filter-sampai').value);
};

window.resetFilterTanggal = () => {
    document.getElementById('filter-dari').value = ''; document.getElementById('filter-sampai').value = '';
    window.filterMutasiTables();
};

// Di HP hanya satu daftar yang tampil
window.pilihPanelMutasi = (type) => {
    ['income', 'expense'].forEach(t => {
        document.getElementById(`panel-${t}`).classList.toggle('hidden', t !== type);
        document.getElementById(`btn-panel-${t}`).setAttribute('aria-pressed', t === type);
    });
};

const rincianMutasi = (m) => {
    const barang = m.bulkData?.length ? m.bulkData : m.posPengeluaran ? (m.posRincian?.length ? m.posRincian : [{ name: 'Rinciannya ada di POS', price: m.posPengeluaran }]) : [];
    return barang.length ? `
        <div class="mt-1 pl-12">
            <button type="button" onclick="window.toggleBulkAccordion('${m.id}')" class="min-h-[44px] flex items-center gap-1.5 text-sm font-semibold text-theme-accent">${m.posPengeluaran ? `Dipakai kasir ${formatRp(m.posPengeluaran)}` : `Rincian nota (${barang.length})`} <i id="bulk-icon-${m.id}" class="ph ph-caret-down transition-transform"></i></button>
            <div id="bulk-acc-${m.id}" class="hidden pb-1 text-sm space-y-2">${tampilNota(barang)}</div>
        </div>` : '';
};
const renderMutasiTable = (containerId, data, type) => {
    const container = document.getElementById(containerId);
    if(data.length === 0) {
        container.innerHTML = kosong('ph-receipt', mutasiTampil(type).length ? 'Tidak ada data yang cocok dengan filter.' : jenisMutasi === 'luar' ? 'Belum ada.' : `Belum ada ${type === 'income' ? 'pemasukan' : 'pengeluaran'}. Tekan Catat untuk menambah.`);
        return;
    }
    container.innerHTML = data.map(m => {
        let aksi = '';
        const tanpaInduk = m.hutangId && hutangSiap && !hutangData.some(h => h.id === m.hutangId);
        // Catatan awalnya dihapus dari halaman Hutang & Piutang, supaya sisanya tetap cocok
        if(tanpaInduk) aksi = tombolIkon(`window.deleteMutation('${m.id}')`, 'ph-trash', 'Hapus');
        else if(m.hutangId) aksi = tombolIkon(`window.lihatHutang('${m.hutangId}')`, 'ph-handshake', 'Lihat di Hutang & Piutang') + (m.hutangPeran === 'bayar' ? tombolIkon(`window.deleteMutation('${m.id}')`, 'ph-trash', 'Hapus pembayaran') : '');
        else if(m.category === OMSET_MANUAL || !kategoriBawaan(m.category)) aksi = tombolIkon(`window.editMutation('${m.id}')`, 'ph-pencil-simple', 'Edit') + tombolIkon(`window.deleteMutation('${m.id}')`, 'ph-trash', 'Hapus');
        else if(m.category === 'Setoran') aksi = tombolIkon(`window.editMutation('${m.id}', true)`, 'ph-pencil-simple', 'Edit setoran') + tombolIkon(`window.batalSetoran('${m.id}')`, 'ph-arrow-u-up-left', 'Batalkan setoran');

        return barisData({
            ikon: kategoriDari(kategoriTampil(m))?.icon || 'ph-tag', warna: warnaKategori(kategoriTampil(m)),
            judul: m.description, label: namaKategori(kategoriTampil(m)), nominal: m.amount, masuk: type === 'income', aksi, bawah: rincianMutasi(m),
            waktu: `${formatTgl(m.date)} ${formatJam(m.createdAt)}${m.updatedAt ? `, diedit ${formatEditTime(m.updatedAt)}` : ''}${tanpaInduk ? '. Catatan hutang atau piutangnya sudah dihapus' : ''}`
        });
    }).join('');
};

window.openRekapKategori = (type) => {
    document.getElementById('rekap-modal-title').innerText = jenisMutasi === 'luar' ? `Rekap uang ${type === 'income' ? 'masuk' : 'keluar'}, bukan omset` : type === 'income' ? 'Rekap pemasukan' : 'Rekap pengeluaran';
    let catTotals = {}; let grandTotal = 0;
    mutasiTampil(type).filter(lolosFilterTanggal).forEach(m => {
        const amount = parseFloat(m.amount) || 0; const nama = kategoriTampil(m);
        catTotals[nama] = (catTotals[nama] || 0) + amount;
        grandTotal += amount;
    });
    const dari = document.getElementById('filter-dari').value; const sampai = document.getElementById('filter-sampai').value;
    document.getElementById('rekap-periode').innerText = dari || sampai ? `${dari ? formatTgl(dari) : 'Awal'} sampai ${sampai ? formatTgl(sampai) : 'sekarang'}` : 'Semua yang belum ditutup buku';
    document.getElementById('rekap-list-container').innerHTML = daftarKategori(catTotals, grandTotal) || kosong('ph-receipt', 'Belum ada transaksi.');
    document.getElementById('rekap-total-amount').innerText = formatRp(grandTotal);
    window.openModal('rekap-modal');
};

// Kategori dari yang terbesar, dengan batang sesuai porsinya
const daftarKategori = (catTotals, total, lalu) => Object.keys(catTotals).sort((a, b) => catTotals[b] - catTotals[a]).map(nama => {
    const persen = total > 0 ? Math.max(0, catTotals[nama] / total * 100) : 0;
    return `
        <div>
            <div class="flex justify-between gap-3 text-sm">
                <span class="font-semibold text-theme-text break-words min-w-0">${esc(namaKategori(nama))}</span>
                <span class="font-bold text-theme-text whitespace-nowrap">${formatRp(catTotals[nama])}</span>
            </div>
            <div class="mt-1.5 flex items-center gap-3">
                <div class="flex-1 h-2 rounded-full bg-theme-bg overflow-hidden"><div class="batang h-full rounded-full" style="width: ${persen}%; background-color: ${warnaKategori(nama)}"></div></div>
                <span class="w-10 text-right text-xs text-theme-muted">${persen > 0 && persen < 1 ? '<1' : Math.round(persen)}%</span>
            </div>${lalu ? `
            <p class="mt-1 text-xs text-theme-muted">${lalu[nama] ? `${teksNaik(catTotals[nama], lalu[nama])} periode lalu` : 'Tidak ada di periode lalu'}</p>` : ''}
        </div>`;
}).join('');

window.deleteMutation = (id) => {
    window.showConfirmModal('Pindah ke Sampah', 'Data masih bisa dipulihkan dari Sampah selama 30 hari.', async () => {
        const target = mutations.find(m => m.id === id);
        if (!target || target.isArchived) throw new Error('Data ini sudah dihapus atau masuk tutup buku.');
        await simpan('Hapus ke Sampah', ringkas(target), batch => batch.update(getPosDoc("finance_mutations", id), { isDeleted: true, deletedAt: new Date().toISOString() })); showToast("Dipindah ke Sampah.");
    }, 'Pindahkan');
};

window.openExpenseModal = () => {
    document.getElementById('exp-id').value = ''; document.getElementById('expense-modal-title').innerText = 'Catat pengeluaran';
    document.getElementById('exp-date').value = getTodayYMD(); document.getElementById('exp-desc').value = ''; document.getElementById('exp-amount').value = '';
    document.getElementById('exp-bulk-title').value = '';

    notaPengeluaran.isi();
    window.setExpenseMode('single');
    window.openModal('expense-modal');
};

window.setExpenseMode = (mode) => {
    expenseMode = mode;
    ['single', 'bulk'].forEach(m => document.getElementById(`btn-mode-${m}`).setAttribute('aria-pressed', m === mode));
    if(mode === 'single') {
        document.getElementById('exp-single-container').classList.remove('hidden'); document.getElementById('exp-bulk-container').classList.add('hidden');
        document.getElementById('exp-amount').required = true; document.getElementById('exp-desc').required = true;
        document.getElementById('exp-bulk-title').required = false;
    } else {
        document.getElementById('exp-bulk-container').classList.remove('hidden'); document.getElementById('exp-single-container').classList.add('hidden');
        document.getElementById('exp-amount').required = false; document.getElementById('exp-desc').required = false;
        document.getElementById('exp-bulk-title').required = true;
    }
    document.getElementById('expense-kotak').classList.toggle('max-w-lg', mode === 'single');
    document.getElementById('expense-kotak').classList.toggle('max-w-3xl', mode === 'bulk');
};

// ---------- Nota rinci ----------
// Barang di nota: { name, price (total barisnya), qty, satuan }. Nota lama hanya punya name dan price.
// Harga satuan tidak disimpan, karena selalu price dibagi qty.
const SATUAN = ['kg', 'gram', 'liter', 'ml', 'pcs', 'butir', 'ekor', 'ikat', 'pak', 'dus', 'karung', 'botol', 'tabung'];
const tulisAngka = (n, desimal = 3) => Number(n).toLocaleString('id-ID', { maximumFractionDigits: desimal });
const tampilNota = (barang) => barang.map(b => `<div class="flex justify-between gap-3"><span class="min-w-0 break-words text-theme-text">${esc(b.name)}${b.qty ? `<span class="block text-xs text-theme-muted">${tulisAngka(b.qty)} ${esc(b.satuan || '')} × Rp\u00a0${tulisAngka(b.price / b.qty, 2)}</span>` : ''}</span><span class="font-semibold text-theme-text shrink-0">${formatRp(b.price)}</span></div>`).join('');

// Semua nota, termasuk belanja tempo yang belum dibayar
const semuaNota = (daftar = mutations) => [
    ...daftar.filter(m => m.bulkData?.length).map(m => ({ tanggal: m.date, judul: m.description, kategori: m.category, barang: m.bulkData })),
    ...hutangData.filter(h => h.bulkData?.length).map(h => ({ tanggal: h.tanggal, judul: h.nama, kategori: h.kategori, barang: h.bulkData }))
].sort((a, b) => a.tanggal.localeCompare(b.tanggal));

let barangDikenal = new Map();
const siapkanSaranBarang = () => {
    barangDikenal = new Map();
    semuaNota().forEach(n => n.barang.forEach(b => barangDikenal.set(b.name.trim().toLowerCase(), b)));
    document.getElementById('saran-barang').innerHTML = [...barangDikenal.values()].map(b => `<option value="${esc(b.name)}"></option>`).join('');
    document.getElementById('saran-satuan').innerHTML = [...new Set([...SATUAN, ...[...barangDikenal.values()].map(b => b.satuan).filter(Boolean)])].map(s => `<option value="${esc(s)}"></option>`).join('');
};

const buatNota = (idWadah) => {
    const wadah = document.getElementById(idWadah); let baris = [], keterangan = [], terbaca = 0, bersisa = false;
    wadah.innerHTML = `
        <button type="button" data-buka class="tombol-biasa mt-2 w-full sm:w-auto"><i class="ph ph-clipboard-text"></i> Tempel tulisan nota</button>
        <div class="nota-tempel hidden mt-2 p-4 rounded-xl bg-theme-bg space-y-3">
            <label class="label">Tulisan nota<textarea rows="3" class="isian mt-1.5" placeholder="Lombok 5kg 450rb, beras 1 sak 435rb, tahu tempe 40rb"></textarea></label>
            <div class="grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-3 items-end">
                <label class="label">Total di nota kertas (boleh kosong)
                    <span class="relative block mt-1.5"><span class="absolute left-4 top-1/2 -translate-y-1/2 text-base font-semibold text-theme-muted pointer-events-none">Rp</span><input type="text" inputmode="numeric" data-total-kertas placeholder="0" class="isian isian-rp"></span>
                </label>
                <button type="button" data-baca class="tombol-biasa">Baca nota</button>
            </div>
            <div class="nota-kabar text-sm space-y-2 empty:hidden" aria-live="polite"></div>
        </div>
        <div class="nota-baris"></div>`;
    const wadahBaris = wadah.querySelector('.nota-baris'), tulisan = wadah.querySelector('textarea'), kertas = wadah.querySelector('[data-total-kertas]');
    const bukaTempel = (buka) => { wadah.querySelector('.nota-tempel').classList.toggle('hidden', !buka); wadah.querySelector('[data-buka]').classList.toggle('hidden', buka); };
    const baru = () => ({ name: '', qty: '', satuan: '', harga: 0, total: 0, terakhir: '' });
    const kolom = (b, i, nama, judul, atribut, kelas = '') => `<label class="min-w-0 text-xs text-theme-muted ${kelas}"><span class="${i ? 'sm:sr-only' : ''}">${judul}</span><input type="text" data-kolom="${nama}" autocomplete="off" ${i ? atribut.replace(/ ?placeholder="[^"]*"/, '') : atribut} value="${esc(['harga', 'total'].includes(nama) ? (b[nama] ? tulisAngka(b[nama], 0) : '') : b[nama])}" class="isian mt-1"></label>`;
    const kabarkan = (total) => {
        const beda = parseCurrencyStr(kertas.value) - total; const kabar = (warna, ikon, isi) => `<p class="flex gap-2 ${warna}"><i class="ph ${ikon} text-lg leading-5"></i><span class="min-w-0 break-words">${isi}</span></p>`;
        wadah.querySelector('.nota-kabar').innerHTML = [
            terbaca && kabar('text-theme-text', 'ph-list-checks', `${terbaca} barang masuk ke daftar di bawah. Periksa dulu sebelum disimpan.`),
            bersisa && kabar('font-semibold text-rose-500', 'ph-warning-circle', 'Tulisan yang tersisa di atas belum ada harga atau nama barangnya. Lengkapi, misalnya "tahu 40rb", lalu tekan Baca nota lagi.'),
            keterangan.length && kabar('text-theme-muted', 'ph-info', `Tulisan dalam kurung tidak dijadikan barang: ${esc(keterangan.join(', '))}.`),
            total > 0 && kertas.value && (beda ? kabar('font-semibold text-rose-500', 'ph-warning-circle', `${beda > 0 ? 'Kurang' : 'Lebih'} ${formatRp(Math.abs(beda))} dari nota kertas.`) : kabar('font-semibold text-emerald-500', 'ph-check-circle', 'Cocok dengan total di nota kertas.'))
        ].filter(Boolean).join('');
    };
    const jumlahkan = () => { const total = baris.reduce((tot, b) => tot + b.total, 0); wadah.querySelector('.nota-total').innerText = formatRp(total); kabarkan(total); };
    // Yang terakhir diketik, harga satuan atau total, menjadi patokan. Yang satunya dihitung.
    const hitung = (b, el) => {
        const qty = b.qty.trim() ? bacaQty(b.qty) : 0;
        if(b.terakhir === 'total') b.harga = qty > 0 ? Math.round(b.total / qty) : 0;
        if(b.terakhir === 'harga') b.total = Math.round(b.harga * (b.qty.trim() ? (qty > 0 ? qty : 0) : 1));
        const lain = { total: 'harga', harga: 'total' }[b.terakhir];
        if(lain) el.querySelector(`[data-kolom="${lain}"]`).value = b[lain] ? tulisAngka(b[lain], 0) : '';
        jumlahkan();
    };
    const gambar = () => {
        wadahBaris.innerHTML = `<div class="divide-y divide-theme-border sm:divide-y-0">${baris.map((b, i) => `
            <div data-baris="${i}" class="py-3 sm:py-1 grid grid-cols-[1fr_1fr_44px] sm:grid-cols-[minmax(0,2fr)_72px_88px_minmax(0,1fr)_minmax(0,1.1fr)_44px] gap-2 items-end">
                ${kolom(b, i, 'name', 'Nama barang', 'list="saran-barang" placeholder="Ayam"', 'col-span-2 sm:col-span-1')}
                <span class="sm:order-last">${tombolIkon('', 'ph-trash', 'Hapus barang').replace('onclick=""', 'data-hapus')}</span>
                ${kolom(b, i, 'qty', 'Jumlah', 'inputmode="decimal" placeholder="30"')}
                ${kolom(b, i, 'satuan', 'Satuan', 'list="saran-satuan" placeholder="kg"', 'col-span-2 sm:col-span-1')}
                ${kolom(b, i, 'harga', 'Harga satuan', 'inputmode="numeric" placeholder="0"')}
                ${kolom(b, i, 'total', 'Total', 'inputmode="numeric" placeholder="0"', 'col-span-2 sm:col-span-1')}
            </div>`).join('')}</div>
            <p class="mt-2 text-sm text-theme-muted">Isi harga satuan atau total, yang satunya dihitung otomatis.</p>
            <div class="mt-2 flex items-center justify-between gap-3">
                <button type="button" data-tambah class="tombol-biasa"><i class="ph ph-plus"></i> Tambah barang</button>
                <p class="text-sm text-theme-muted text-right">Total nota <span class="nota-total block text-lg font-bold text-theme-text whitespace-nowrap">Rp 0</span></p>
            </div>`;
        jumlahkan();
    };
    const dariBarang = (b) => { const total = parseFloat(b.price) || 0; const harga = b.qty ? Math.round(total / b.qty) : 0;
        return { name: b.name, qty: b.qty ? tulisQty(b.qty) : '', satuan: b.satuan || '', harga, total, terakhir: b.qty && Math.round(harga * b.qty) === total ? 'harga' : 'total' }; };
    // Yang belum terbaca ditinggal di kotak tulisan, jadi bisa dilengkapi lalu dibaca lagi tanpa barang dobel
    const baca = () => {
        if(!tulisan.value.trim()) return tulisan.focus();
        const hasil = bacaNota(tulisan.value);
        hasil.barang.forEach(b => { if(b.qty && !b.satuan) b.satuan = barangDikenal.get(b.name.toLowerCase())?.satuan || ''; });
        baris = [...baris.filter(b => b.name.trim() || b.qty.trim() || b.harga || b.total), ...hasil.barang.map(dariBarang)]; if(!baris.length) baris = [baru()];
        terbaca = hasil.barang.length; keterangan = hasil.sisa.filter(s => s.sebab === 'keterangan').map(s => s.teks);
        tulisan.value = hasil.sisa.filter(s => s.sebab !== 'keterangan').map(s => s.teks).join('\n'); bersisa = Boolean(tulisan.value);
        if(hasil.total) kertas.value = tulisAngka(hasil.total, 0);
        gambar(); (bersisa ? tulisan.parentElement : wadah.querySelector('.nota-kabar')).scrollIntoView({ block: 'start' });
    };
    const tambah = () => { baris.push(baru()); gambar(); wadah.querySelector(`[data-baris="${baris.length - 1}"] input`).focus(); };
    wadah.addEventListener('input', (e) => {
        if(e.target === kertas) { window.formatCurrencyInput(kertas); return jumlahkan(); }
        const el = e.target.closest('[data-baris]'); const b = baris[el?.dataset.baris]; const nama = e.target.dataset.kolom; if(!b || !nama) return;
        if(nama === 'harga' || nama === 'total') { window.formatCurrencyInput(e.target); b[nama] = parseCurrencyStr(e.target.value); b.terakhir = nama; }
        else b[nama] = e.target.value;
        // Barang yang pernah dibeli: satuannya ikut terisi
        const satuan = nama === 'name' && !b.satuan && barangDikenal.get(b.name.trim().toLowerCase())?.satuan;
        if(satuan) { b.satuan = satuan; el.querySelector('[data-kolom="satuan"]').value = satuan; }
        if(nama !== 'name' && nama !== 'satuan') hitung(b, el);
    });
    wadah.addEventListener('click', (e) => {
        if(e.target.closest('[data-buka]')) { bukaTempel(true); return tulisan.focus(); }
        if(e.target.closest('[data-baca]')) return baca();
        if(e.target.closest('[data-tambah]')) return tambah();
        if(!e.target.closest('[data-hapus]')) return;
        baris.splice(e.target.closest('[data-baris]').dataset.baris, 1); if(!baris.length) baris = [baru()]; gambar();
    });
    // Enter pindah ke kolom berikutnya, supaya nota yang belum selesai tidak tersimpan
    wadah.addEventListener('keydown', (e) => {
        if(e.key !== 'Enter' || e.target.tagName !== 'INPUT') return;
        e.preventDefault(); if(e.target === kertas) return baca();
        const semua = [...wadahBaris.querySelectorAll('input')]; const lanjut = semua[semua.indexOf(e.target) + 1];
        if(lanjut) lanjut.focus(); else tambah();
    });
    return {
        isi: (barang = []) => {
            siapkanSaranBarang(); bukaTempel(false); tulisan.value = ''; kertas.value = ''; keterangan = []; terbaca = 0; bersisa = false;
            baris = barang.map(dariBarang);
            if(!baris.length) baris = [baru()];
            gambar();
        },
        ambil: () => {
            if(tulisan.value.trim()) throw new Error('Masih ada tulisan nota yang belum masuk daftar. Tekan Baca nota, atau kosongkan kotaknya.');
            const terisi = baris.filter(b => b.name.trim() || b.qty.trim() || b.harga || b.total);
            if(!terisi.length) throw new Error('Isi minimal satu barang beserta harganya.');
            return terisi.map((b, i) => {
                const name = b.name.trim(); if(!name) throw new Error(`Barang ke-${i + 1} belum diberi nama.`);
                if(!b.qty.trim() && b.satuan.trim()) throw new Error(`Isi jumlah ${name}, atau kosongkan satuannya.`);
                const qty = b.qty.trim() ? bacaQty(b.qty) : b.terakhir === 'harga' ? 1 : 0;
                if(b.qty.trim() && !(qty > 0)) throw new Error(`Jumlah ${name} belum benar. Contoh: 2 atau 2,5.`);
                if(!(b.total > 0)) throw new Error(`Isi harga satuan atau total ${name}.`);
                return { name, price: b.total, ...(qty && { qty }), ...(b.satuan.trim() && { satuan: b.satuan.trim() }) };
            });
        }
    };
};
const totalNota = (barang) => barang.reduce((tot, b) => tot + b.price, 0);
const notaPengeluaran = buatNota('exp-nota'), notaHutang = buatNota('ht-nota');

// Catatan sebelum tanggal mulai tidak ikut dibaca, jadi tidak boleh tersimpan lalu hilang dari saldo
const cekTanggal = (tanggal) => { if(!(tanggal >= mulaiCatat)) throw new Error(`Pencatatan dimulai ${formatTgl(mulaiCatat)}. Pilih tanggal itu atau sesudahnya.`); };
const cekIsian = (data) => {
    cekTanggal(data.date);
    if(!data.category) throw new Error("Pilih kategori dulu. Kategori dibuat di Pengaturan.");
    if(!(data.amount > 0)) throw new Error("Nominal harus lebih dari 0.");
};

document.getElementById('expense-form').addEventListener('submit', async (e) => {
    e.preventDefault(); if(!isAuthReady) return;
    const btn = document.getElementById('btn-submit-expense'); const origText = btn.innerHTML; btn.innerText = "Simpan..."; btn.disabled = true;
    try {
        const id = document.getElementById('exp-id').value;
        const payload = {
            type: 'expense', date: document.getElementById('exp-date').value,
            category: document.getElementById('exp-category').value,
            isDeleted: false,
            isArchived: false
        };
        if(expenseMode === 'single') {
            payload.amount = parseCurrencyStr(document.getElementById('exp-amount').value);
            payload.description = document.getElementById('exp-desc').value.trim();
            payload.bulkData = [];
        } else {
            payload.bulkData = notaPengeluaran.ambil();
            payload.amount = totalNota(payload.bulkData);
            payload.description = document.getElementById('exp-bulk-title').value.trim();
            if(!payload.description) throw new Error('Nama nota belum diisi.');
        }
        cekIsian(payload);

        if(id) {
            payload.updatedAt = new Date().toISOString();
            const lama = mutations.find(m => m.id === id);
            if(!lama || lama.isArchived) throw new Error('Data ini sudah dihapus atau masuk tutup buku.');
            await simpan('Edit pengeluaran', `${ringkas(lama)} menjadi ${ringkas(payload)}`, batch => batch.update(getPosDoc("finance_mutations", id), payload));
        } else {
            payload.createdAt = new Date().toISOString();
            await simpan('Catat pengeluaran', ringkas(payload), batch => batch.set(doc(getPosCol("finance_mutations")), payload));
        }
        showToast("Pengeluaran tersimpan!", "success"); window.closeModal('expense-modal'); window.pilihJenisMutasi(bukanUsaha(payload) ? 'luar' : 'usaha');
    } catch (err) { showToast(err.message, 'error'); } finally { btn.innerHTML = origText; btn.disabled = false; }
});

window.openIncomeModal = () => {
    document.getElementById('inc-id').value = ''; document.getElementById('income-modal-title').innerText = 'Catat pemasukan';
    updateCategoryDropdowns(); document.getElementById('inc-category').disabled = false; // Setelah edit setoran, kategorinya sempat terkunci
    document.getElementById('inc-desc').value = ''; document.getElementById('inc-amount').value = '';
    tanggalDiganti = false; aturTanggalPemasukan();
    window.openModal('income-modal');
};

document.getElementById('income-form').addEventListener('submit', async (e) => {
    e.preventDefault(); if(!isAuthReady) return;
    const btn = document.getElementById('btn-submit-income'); const origText = btn.innerHTML; btn.innerText = "Simpan..."; btn.disabled = true;
    try {
        const id = document.getElementById('inc-id').value;
        const payload = {
            type: 'income', date: document.getElementById('inc-date').value,
            category: document.getElementById('inc-category').value,
            amount: parseCurrencyStr(document.getElementById('inc-amount').value),
            description: document.getElementById('inc-desc').value.trim(),
            isDeleted: false,
            isArchived: false
        };
        cekIsian(payload);
        if(id) {
            payload.updatedAt = new Date().toISOString();
            const lama = mutations.find(m => m.id === id);
            if(!lama || lama.isArchived) throw new Error('Data ini sudah dihapus atau masuk tutup buku.');
            await simpan('Edit pemasukan', `${ringkas(lama)} menjadi ${ringkas(payload)}`, batch => batch.update(getPosDoc("finance_mutations", id), payload));
        } else {
            payload.createdAt = new Date().toISOString();
            await simpan('Catat pemasukan', ringkas(payload), batch => batch.set(doc(getPosCol("finance_mutations")), payload));
        }
        showToast("Pemasukan tersimpan!", "success"); window.closeModal('income-modal'); window.pilihJenisMutasi(bukanUsaha(payload) ? 'luar' : 'usaha');
    } catch(err) { showToast(err.message, 'error'); } finally { btn.innerHTML = origText; btn.disabled = false; }
});

window.editMutation = (id, isSetoran = false) => {
    const m = mutations.find(x => x.id === id); if(!m) return;
    if(m.type === 'expense') {
        document.getElementById('exp-id').value = m.id; document.getElementById('expense-modal-title').innerText = 'Edit pengeluaran';
        document.getElementById('exp-date').value = m.date; pilihOpsi(document.getElementById('exp-category'), m.category);
        if(m.bulkData && m.bulkData.length > 0) {
            window.setExpenseMode('bulk');
            document.getElementById('exp-bulk-title').value = m.description;
            notaPengeluaran.isi(m.bulkData);
        }
        else {
            window.setExpenseMode('single'); notaPengeluaran.isi();
            document.getElementById('exp-amount').value = m.amount.toLocaleString('id-ID');
            document.getElementById('exp-desc').value = m.description;
        }
        window.openModal('expense-modal');
    } else if (m.type === 'income') {
        document.getElementById('inc-id').value = m.id; document.getElementById('income-modal-title').innerText = isSetoran ? 'Edit setoran' : 'Edit pemasukan';
        document.getElementById('inc-date').value = m.date; aturTanggalPemasukan();

        if(isSetoran) {
            const sel = document.getElementById('inc-category');
            pilihOpsi(sel, 'Setoran'); sel.disabled = true;
        } else {
            pilihOpsi(document.getElementById('inc-category'), m.category); document.getElementById('inc-category').disabled = false;
        }

        document.getElementById('inc-amount').value = m.amount.toLocaleString('id-ID'); document.getElementById('inc-desc').value = m.description;
        window.openModal('income-modal');
    }
};

const JENIS_BRANKAS = { in_from_kas: ['Dari kas', 'ph-download-simple', '#047857'], out_to_kas: ['Cair ke kas', 'ph-upload-simple', '#2563eb'] };
const ringkasBrankas = (b) => `${(JENIS_BRANKAS[b.type] || ['Dana luar'])[0]} ${formatRp(b.amount)}, ${formatTgl(b.date)}${b.description ? `, ${b.description}` : ''}`;
const renderBrankas = () => {
    const total = hitungSaldoBrankas();
    document.getElementById('brankas-list').innerHTML = brankasData.map(b => {
        const [nama, ikon, warna] = JENIS_BRANKAS[b.type] || ['Dana luar', 'ph-plus-circle', '#b45309'];
        return barisData({
            ikon, warna, judul: b.description || nama, label: nama, nominal: b.amount, masuk: b.type !== 'out_to_kas',
            waktu: `${formatTgl(b.date)}${b.updatedAt ? `, diedit ${formatEditTime(b.updatedAt)}` : ''}`,
            aksi: b.id === 'saldo_awal' ? '' : tombolIkon(`window.editBrankas('${b.id}')`, 'ph-pencil-simple', 'Edit') + tombolIkon(`window.deleteBrankas('${b.id}')`, 'ph-trash', 'Hapus')
        });
    }).join('') || kosong('ph-vault', 'Belum ada transaksi brankas.');
    angkaNaik('total-brankas-display', total);
    angkaNaik('dash-brankas', total);
};

// Mutasi kas yang sudah ditutup buku tidak boleh berubah, jadi pasangannya di brankas ikut terkunci
const mutasiBrankas = (id) => {
    const m = mutations.find(x => x.sourceId === 'brankas_' + id);
    if(m?.isArchived) throw new Error('Transaksi ini sudah masuk tutup buku. Kembalikan arsipnya dari Library dulu.');
    return m;
};

window.openBrankasModal = (type, editData = null) => {
    const t = document.getElementById('brankas-modal-title'); const info = document.getElementById('brankas-info');
    document.getElementById('brankas-type').value = type;
    document.getElementById('brankas-id').value = editData ? editData.id : '';

    document.getElementById('brankas-date').value = editData ? editData.date : getTodayYMD();
    document.getElementById('brankas-amount').value = editData ? parseFloat(editData.amount).toLocaleString('id-ID') : '';
    document.getElementById('brankas-desc').value = editData ? editData.description : '';

    const teks = {
        in_from_kas: ['Pindah kas ke brankas', 'Saldo kas berkurang, saldo brankas bertambah.'],
        out_to_kas: ['Cairkan ke kas', 'Saldo brankas berkurang, saldo kas bertambah.'],
        in_external: ['Tambah dana luar', 'Hanya saldo brankas yang bertambah. Saldo kas tetap.']
    };
    const jenis = teks[type] ? type : 'in_external';
    document.getElementById('brankas-type').value = jenis;
    t.innerText = (editData ? 'Edit: ' : '') + teks[jenis][0]; info.innerText = teks[jenis][1];
    window.openModal('brankas-modal');
};

window.editBrankas = (id) => {
    const b = brankasData.find(x => x.id === id); if(!b) return;
    try { mutasiBrankas(id); window.openBrankasModal(b.type || 'in_external', b); } catch(e) { showToast(e.message, 'error'); }
};

window.deleteBrankas = (id) => {
    try { mutasiBrankas(id); } catch(e) { return showToast(e.message, 'error'); }
    const adaKas = mutations.some(m => m.sourceId === 'brankas_' + id);
    window.showConfirmModal('Hapus transaksi brankas?', adaKas ? 'Saldo brankas dan saldo kas kembali seperti sebelum transaksi ini. Bisa dipulihkan dari Sampah selama 30 hari.' : 'Saldo brankas akan berubah. Transaksi dana luar yang dihapus tidak bisa dipulihkan.', async () => {
        try {
            const mLink = mutasiBrankas(id);
            const targetBrankas = brankasData.find(b => b.id === id);
            if(!targetBrankas) throw new Error('Transaksi brankas ini sudah dihapus.');
            if(hitungSaldoBrankas(brankasData.filter(b => b.id !== id)) < 0) throw new Error('Uangnya sudah dicairkan, jadi saldo brankas akan minus. Hapus dulu pencairannya.');
            const batch = writeBatch(db);
            if(mLink) { batch.update(getPosDoc("finance_mutations", mLink.id), { isDeleted: true, deletedAt: new Date().toISOString() }); }
            batch.delete(getPosDoc("finance_brankas", id));
            catatRiwayat(batch, 'Hapus transaksi brankas', ringkasBrankas(targetBrankas));
            await batch.commit();
            showToast("Transaksi brankas dihapus.", "success");
        } catch(e) { showToast(e.message, 'error'); }
    }, 'Hapus');
};

document.getElementById('brankas-form').addEventListener('submit', async (e) => {
    e.preventDefault(); if(!isAuthReady) return;
    const btn = document.getElementById('btn-submit-brankas'); const origText = btn.innerHTML; btn.innerText = "Proses..."; btn.disabled = true;
    try {
        const id = document.getElementById('brankas-id').value;
        const type = document.getElementById('brankas-type').value;
        const amount = parseCurrencyStr(document.getElementById('brankas-amount').value);
        const date = document.getElementById('brankas-date').value;
        const desc = document.getElementById('brankas-desc').value.trim();
        if(!(amount > 0)) throw new Error("Nominal harus lebih dari 0.");
        cekTanggal(date);
        const lama = brankasData.find(b => b.id === id);
        const sisa = hitungSaldoBrankas(brankasData.filter(b => b.id !== id)); // Tanpa transaksi yang sedang diedit
        if(type === 'out_to_kas' && amount > sisa) throw new Error(`Saldo brankas hanya ${formatRp(sisa)}.`);
        if(type !== 'out_to_kas' && sisa + amount < 0) throw new Error(`Uangnya sudah dicairkan, jadi jumlahnya paling sedikit ${formatRp(-sisa)}.`);

        let title = type === 'in_from_kas' ? 'Pindah ke Brankas' : (type === 'out_to_kas' ? 'Cairkan dari Brankas' : 'Suntikan Dana Luar');
        const bPayload = { type: type, date: date, amount: amount, description: desc };
        const dtNow = new Date().toISOString();
        const batch = writeBatch(db); // Saldo brankas dan mutasi kas harus berubah bersama

        if (id) {
            bPayload.updatedAt = dtNow;
            batch.update(getPosDoc("finance_brankas", id), bPayload);
            const mLink = mutasiBrankas(id);
            if(mLink) { batch.update(getPosDoc("finance_mutations", mLink.id), { date: date, amount: amount, description: title + (desc ? ' - ' + desc : ''), updatedAt: dtNow }); }
        } else {
            bPayload.createdAt = dtNow;
            const docRef = doc(getPosCol("finance_brankas"));
            batch.set(docRef, bPayload);
            if (type === 'in_from_kas') {
                batch.set(doc(getPosCol("finance_mutations")), { type: 'expense', date: date, category: 'Pindah ke Brankas', amount: amount, description: title + (desc ? ' - ' + desc : ''), sourceId: 'brankas_'+docRef.id, isDeleted: false, isArchived: false, createdAt: dtNow });
            } else if (type === 'out_to_kas') {
                batch.set(doc(getPosCol("finance_mutations")), { type: 'income', date: date, category: 'Cairkan dari Brankas', amount: amount, description: title + (desc ? ' - ' + desc : ''), sourceId: 'brankas_'+docRef.id, isDeleted: false, isArchived: false, createdAt: dtNow });
            }
        }
        catatRiwayat(batch, id ? 'Edit transaksi brankas' : 'Catat transaksi brankas', (lama ? ringkasBrankas(lama) + ' menjadi ' : '') + ringkasBrankas(bPayload));
        await batch.commit();
        showToast("Transaksi brankas tersimpan.", "success"); window.closeModal('brankas-modal');
    } catch(e) { showToast(e.message, 'error'); } finally { btn.innerHTML = origText; btn.disabled = false; }
});

const renderCategories = () => {
    ['income', 'expense'].forEach(type => {
        document.getElementById(`cat-${type}-list`).innerHTML = categories.filter(c => c.type === type).map(c => `
            <div class="flex items-center gap-3 py-1.5 min-h-[56px]">
                <span class="ikon-kategori" style="--warna: ${c.color}"><i class="ph ${c.icon || 'ph-tag'}"></i></span>
                <span class="flex-1 min-w-0 text-sm font-semibold text-theme-text break-words">${esc(namaKategori(c.name))}<span class="block text-xs font-normal text-theme-muted">${PILIHAN_LABA[c.type][aturanLaba(c.name, c.type)]}${c.asal ? `. ${c.asal}.` : ''}</span></span>
                <span class="flex">${tombolIkon(`window.editCategory('${c.id}')`, 'ph-pencil-simple', c.isSystem ? 'Ganti nama' : 'Edit kategori')}${c.isSystem ? '' : tombolIkon(`window.deleteCategory('${c.id}')`, 'ph-trash', 'Hapus kategori')}</span>
            </div>`).join('');
    });
};

const updateCategoryDropdowns = () => {
    const isi = (id, daftar, awal = '') => {
        const sel = document.getElementById(id); const dipilih = sel.value;
        sel.innerHTML = awal + daftar.map(c => `<option value="${esc(c.name)}">${esc(namaKategori(c.name))}</option>`).join('');
        if([...sel.options].some(o => o.value === dipilih)) sel.value = dipilih;
    };
    const semua = '<option value="ALL">Semua kategori</option>';
    isi('inc-category', kategoriPilihan('income'));
    isi('exp-category', kategoriPilihan('expense'));
    ['income', 'expense'].forEach(type => isi(`filter-${type}-cat`, categories.filter(c => c.type === type && (aturanLaba(c.name, type) === 'luar') === (jenisMutasi === 'luar')), semua));
};

const namaKategoriDipakai = (nama, kecuali) => categories.some(c => c.id !== kecuali && [c.name, namaKategori(c.name)].some(n => n.toLowerCase() === nama.toLowerCase()));
// Kategori bawaan hanya bisa diganti namanya
const aturFormKategori = (cat) => {
    document.querySelectorAll('[data-kategori-sendiri]').forEach(el => el.classList.toggle('hidden', Boolean(cat?.isSystem)));
    document.getElementById('cat-info').innerText = cat?.isSystem ? `Nama aslinya ${cat.name}. ${cat.asal}. Catatan lama ikut memakai nama baru, hitungannya tetap sama.` : '';
};
const isiPilihanLaba = (type, nilai) => {
    const sel = document.getElementById('cat-laba');
    sel.innerHTML = Object.entries(PILIHAN_LABA[type]).map(([kunci, teks]) => `<option value="${kunci}">${teks}</option>`).join('');
    sel.value = nilai;
};

window.openCategoryModal = (type) => {
    document.getElementById('cat-id').value = '';
    document.getElementById('cat-type').value = type;
    document.getElementById('cat-modal-title').innerText = type === 'income' ? 'Tambah kategori pemasukan' : 'Tambah kategori pengeluaran';

    const nameInput = document.getElementById('cat-name');
    nameInput.value = '';
    nameInput.dataset.oldName = ''; // Reset memori nama lama
    aturFormKategori();
    isiPilihanLaba(type, 'hitung');

    window.selectCatColor('#3b82f6');
    window.selectCatIcon('ph-shopping-cart');
    window.openModal('category-modal');
};

// Buka Modal dalam Mode Edit
window.editCategory = (id) => {
    const cat = categories.find(c => c.id === id);
    if(!cat) return;

    document.getElementById('cat-id').value = cat.id;
    document.getElementById('cat-type').value = cat.type;
    document.getElementById('cat-modal-title').innerText = cat.isSystem ? 'Ganti nama kategori' : cat.type === 'income' ? 'Edit kategori pemasukan' : 'Edit kategori pengeluaran';
    aturFormKategori(cat);

    const nameInput = document.getElementById('cat-name');
    nameInput.value = namaKategori(cat.name);
    nameInput.dataset.oldName = cat.name; // Simpan nama lama untuk auto-update
    isiPilihanLaba(cat.type, aturanLaba(cat.name, cat.type));

    window.selectCatColor(cat.color || '#3b82f6');
    window.selectCatIcon(cat.icon || 'ph-tag');

    window.openModal('category-modal');
};

window.selectCatIcon = (iconClass) => {
    document.getElementById('cat-icon').value = iconClass;
    document.querySelectorAll('.icon-option').forEach(el => {
        el.classList.remove('border-theme-accent', 'text-theme-accent', 'bg-theme-accent/10');
        el.classList.add('border-theme-border', 'text-theme-muted');
        if(el.dataset.icon === iconClass) {
            el.classList.remove('border-theme-border', 'text-theme-muted');
            el.classList.add('border-theme-accent', 'text-theme-accent', 'bg-theme-accent/10');
        }
    });
};

window.selectCatColor = (color) => {
    document.getElementById('cat-color').value = color;
    document.querySelectorAll('.color-option').forEach(el => {
        el.innerHTML = ''; el.style.boxShadow = ''; el.classList.remove('scale-110');
        if(el.dataset.color === color) {
            el.classList.add('scale-110');
            el.style.boxShadow = `0 0 0 2px rgb(var(--card)), 0 0 0 4px ${color}`;
            el.innerHTML = '<i class="ph-bold ph-check text-white"></i>';
        }
    });
};

document.getElementById('category-form').addEventListener('submit', async (e) => {
    e.preventDefault(); if(!isAuthReady) return;
    const btn = document.getElementById('btn-submit-cat'); const origText = btn.innerHTML; btn.innerText = "Menyimpan..."; btn.disabled = true;

    try {
        const id = document.getElementById('cat-id').value;
        const name = document.getElementById('cat-name').value.trim();
        if(!name) throw new Error("Nama kategori belum diisi.");
        const oldName = document.getElementById('cat-name').dataset.oldName;
        const type = document.getElementById('cat-type').value;
        const color = document.getElementById('cat-color').value;
        const icon = document.getElementById('cat-icon').value || 'ph-tag';
        const laba = document.getElementById('cat-laba').value;

        if(namaKategoriDipakai(name, id)) throw new Error("Nama kategori sudah digunakan!");

        if (categories.find(c => c.id === id)?.isSystem) {
            const sebelumnya = namaKategori(oldName);
            if(name !== sebelumnya) await simpan('Ganti nama kategori', `${sebelumnya} menjadi ${name}`, batch => batch.set(getPosDoc('finance_settings', 'umum'), { namaKategori: { ...pengaturanUmum?.namaKategori, [oldName]: name } }, { merge: true }));
            showToast("Nama kategori diganti", "success");
        } else if (id) {
            const batch = writeBatch(db);
            batch.update(getPosDoc("finance_categories", id), { name, type, color, icon, laba });
            if(name !== oldName && oldName) {
                const mutsToUpdate = [...mutations, ...trashMutations].filter(m => m.category === oldName);
                for(let m of mutsToUpdate) {
                    batch.update(getPosDoc("finance_mutations", m.id), { category: name });
                }
                tagihanData.filter(t => t.kategori === oldName).forEach(t => batch.update(getPosDoc('finance_tagihan', t.id), { kategori: name }));
                hutangData.filter(x => x.kategori === oldName).forEach(x => batch.update(getPosDoc('finance_hutang', x.id), { kategori: name }));
            }
            catatRiwayat(batch, 'Edit kategori', name !== oldName ? `${oldName} menjadi ${name}` : name);
            await batch.commit();
            showToast("Kategori berhasil diperbarui", "success");
        } else {
            await simpan('Tambah kategori', name, batch => batch.set(doc(getPosCol("finance_categories")), { name, type, color, icon, laba }));
            showToast("Kategori baru ditambahkan", "success");
        }

        window.closeModal('category-modal');
    } catch(e) { showToast(e.message, 'error'); } finally { btn.innerHTML = origText; btn.disabled = false; }
});

window.deleteCategory = (id) => {
    const nama = categories.find(c => c.id === id)?.name;
    const dipakai = mutations.filter(m => m.category === nama).length;
    const terikat = [...tagihanData, ...hutangData.filter(x => sisaHutang(x) > 0)].find(x => x.kategori === nama);
    if(terikat) return showToast(`Kategori ini masih dipakai ${terikat.nama} di ${terikat.jenis ? 'Hutang & Piutang' : 'Tagihan'}.`, 'error');
    window.showConfirmModal(`Hapus kategori ${nama}?`, dipakai ? `${dipakai} transaksi memakai kategori ini. Transaksinya tetap ada dengan nama yang sama, tapi warna dan ikonnya hilang.` : 'Kategori ini belum dipakai transaksi mana pun.', async () => {
        await simpan('Hapus kategori', nama, batch => batch.delete(getPosDoc("finance_categories", id))); showToast("Kategori dihapus.");
    }, 'Hapus');
};

const renderTrashTable = () => {
    document.getElementById('trash-list').innerHTML = trashMutations.map(m => {
        const kat = kategoriTampil(m);
        return barisData({
            ikon: kategoriDari(kat)?.icon || 'ph-tag', warna: warnaKategori(kat), judul: m.description, label: namaKategori(kat),
            waktu: `dihapus ${formatEditTime(m.deletedAt)}`, nominal: m.amount, masuk: m.type === 'income',
            aksi: `<button type="button" data-id="${esc(m.id)}" onclick="window.restoreMutation(this.dataset.id)" class="h-11 px-2 text-sm font-bold text-theme-accent">Pulihkan</button>`
        });
    }).join('') || kosong('ph-trash', 'Sampah kosong.');
};

let sedangRestore = false;
window.restoreMutation = async (id) => {
    if (sedangRestore) return;
    const m = trashMutations.find(x => x.id === id); if(!m) return;
    if(kasBelumSiap()) return;
    const h = hutangData.find(x => x.id === m.hutangId);
    if(m.hutangId && !h) return showToast('Catatan hutang atau piutangnya sudah dihapus, jadi catatan kas ini tidak bisa dipulihkan.', 'error');
    if(h && m.amount > sisaHutang(h)) return showToast(`Sisa ${h.nama} tinggal ${formatRp(sisaHutang(h))}, jadi pembayaran ${formatRp(m.amount)} ini tidak bisa dipulihkan.`, 'error');
    if(m.tagihanId && mutations.some(x => x.tagihanId === m.tagihanId && x.tagihanBulan === m.tagihanBulan)) return showToast(`Tagihan ${namaBulan(m.tagihanBulan)} ini sudah dibayar lagi, jadi pembayaran lamanya tidak bisa dipulihkan.`, 'error');
    if(m.category === 'Cairkan dari Brankas' && m.amount > hitungSaldoBrankas()) return showToast(`Saldo brankas hanya ${formatRp(hitungSaldoBrankas())}, jadi pencairan ini tidak bisa dipulihkan.`, 'error');
    sedangRestore = true;
    try {
        const batch = writeBatch(db);
        batch.update(getPosDoc("finance_mutations", id), { isDeleted: false });
        // Pasangannya di brankas ikut terhapus, jadi harus ikut kembali supaya kedua saldo cocok
        const idBrankas = (m.sourceId || '').startsWith('brankas_') ? m.sourceId.slice(8) : '';
        if(idBrankas && !brankasData.some(b => b.id === idBrankas)) {
            batch.set(getPosDoc("finance_brankas", idBrankas), {
                type: m.type === 'expense' ? 'in_from_kas' : 'out_to_kas', date: m.date, amount: m.amount,
                description: (m.description || '').split(' - ').slice(1).join(' - '), createdAt: m.createdAt || new Date().toISOString()
            });
        }
        catatRiwayat(batch, 'Pulihkan dari Sampah', ringkas(m));
        await batch.commit();
        showToast("Data dipulihkan.", "success");
    } catch(e) { console.error(e); showToast("Data gagal dipulihkan. Cek internet, lalu coba lagi.", "error"); } finally { sedangRestore = false; }
};

window.showConfirmModal = (title, msg, onConfirm, tombol = 'Ya') => {
    document.getElementById('confirm-title').innerText = title; document.getElementById('confirm-msg').innerText = msg;
    const btn = document.getElementById('btn-confirm-action');
    btn.innerText = tombol;
    btn.onclick = async () => {
        window.closeModal('confirm-modal');
        try { await onConfirm(); } catch(e) { console.error(e); showToast(e.message, 'error'); }
    };
    window.openModal('confirm-modal');
};

window.renderTbNotes = () => {
    const list = document.getElementById('tb-notes-list');
    list.innerHTML = '';
    window.tempTbNotes.forEach((note, idx) => {
        list.innerHTML += `
        <li class="flex items-center justify-between gap-3 text-sm text-theme-text">
            <span class="min-w-0 break-words">${esc(note)}</span>
            ${tombolIkon(`window.removeTbNote(${idx})`, 'ph-trash', 'Hapus catatan')}
        </li>`;
    });
};

window.addTbNote = () => {
    const inp = document.getElementById('tb-new-note');
    if(inp.value.trim()) { window.tempTbNotes.push(inp.value.trim()); inp.value = ''; window.renderTbNotes(); }
};
window.removeTbNote = (idx) => { window.tempTbNotes.splice(idx, 1); window.renderTbNotes(); };

// ---------- Tutup buku ----------
// Satu bentuk laporan untuk layar Tutup Buku, Library, dan Excel. Saat disimpan, angkanya ikut dikunci di arsip.
// Firestore menolak daftar di dalam daftar dan nilai undefined, jadi isinya hanya objek, angka, dan teks.
const geserHari = (ymd, n) => { const d = new Date(ymd); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const akhirBulan = (bulan) => geserHari(`${geserBulan(bulan, 1)}-01`, -1);
const namaPeriode = (sd, ed) => sd.endsWith('-01') && ed === akhirBulan(sd.slice(0, 7)) ? namaBulan(sd.slice(0, 7)) : sd === ed ? formatTgl(sd) : `${formatTgl(sd)} sampai ${formatTgl(ed)}`;
// Periode yang mulai tanggal 1 dibandingkan dengan tanggal yang sama di bulan sebelumnya. Selain itu, dengan hari sebanyak itu sebelumnya.
const periodeLalu = (sd, ed) => {
    if(!sd.endsWith('-01')) { const hari = Math.round((new Date(ed) - new Date(sd)) / 864e5) + 1; return [geserHari(sd, -hari), geserHari(sd, -1)]; }
    const [awal, akhir] = [sd, ed].map(t => t.slice(0, 7)); const [y1, m1] = awal.split('-').map(Number); const [y2, m2] = akhir.split('-').map(Number);
    const mundur = (y1 - y2) * 12 + m1 - m2 - 1; const batas = akhirBulan(geserBulan(akhir, mundur));
    return [`${geserBulan(awal, mundur)}-01`, ed === akhirBulan(akhir) || ed.slice(8) > batas.slice(8) ? batas : `${batas.slice(0, 8)}${ed.slice(8)}`];
};

// Belanja terbesar dan harga yang naik, dari nota rinci. Barang dikenali dari nama dan satuannya.
const hitungBarang = (sd, ed) => {
    const semua = new Map();
    semuaNota().filter(n => n.tanggal <= ed && aturanLaba(n.kategori, 'expense') !== 'luar').forEach(n => n.barang.forEach(b => {
        const nama = b.name.trim(); const satuan = (b.satuan || '').trim(); const kunci = `${nama.toLowerCase().replace(/\s+/g, ' ')}|${satuan.toLowerCase()}`;
        if(!semua.has(kunci)) semua.set(kunci, { nama, satuan, beli: [] });
        semua.get(kunci).beli.push({ tanggal: n.tanggal, qty: Number(b.qty) || 0, total: parseFloat(b.price) || 0 });
    }));
    const barang = [], harga = []; let dibanding = 0;
    semua.forEach(({ nama, satuan, beli }) => {
        const kini = beli.filter(b => b.tanggal >= sd); if(!kini.length) return;
        barang.push({ nama, satuan, total: kini.reduce((t, b) => t + b.total, 0), qty: kini.every(b => b.qty) ? Math.round(kini.reduce((t, b) => t + b.qty, 0) * 1000) / 1000 : 0 });
        // Patokannya harga terakhir sebelum periode ini, atau pembelian pertama di periode ini
        const berjumlah = kini.filter(b => b.qty); const awal = beli.filter(b => b.qty && b.tanggal < sd).at(-1) || berjumlah[0]; const akhir = berjumlah.at(-1);
        if(!akhir || awal === akhir) return;
        dibanding++; const dari = awal.total / awal.qty, jadi = akhir.total / akhir.qty;
        if(dari > 0 && jadi >= dari * 1.01) harga.push({ nama, satuan, dari: Math.round(dari), tglDari: awal.tanggal, jadi: Math.round(jadi), tglJadi: akhir.tanggal, persen: Math.round((jadi / dari - 1) * 100), tambahan: Math.round(berjumlah.reduce((t, b) => t + b.total - dari * b.qty, 0)) });
    });
    return { totalRinci: barang.reduce((t, b) => t + b.total, 0), dibanding, barang: barang.sort((a, b) => b.total - a.total).slice(0, 10), harga: harga.sort((a, b) => b.tambahan - a.tambahan).slice(0, 10) };
};

// Hutang dan piutang yang belum lunas di akhir tanggal ed
const sisaPada = (sisi, ed) => {
    const daftar = hutangData.filter(h => JENIS_HUTANG[h.jenis]?.sisi === sisi && h.tanggal <= ed).map(h => ({
        nama: h.nama, jenis: JENIS_HUTANG[h.jenis].label, tempo: h.tempo || '', sisa: h.jumlah - bayaranHutang(h).filter(m => m.date <= ed).reduce((t, m) => t + (parseFloat(m.amount) || 0), 0)
    })).filter(h => h.sisa > 0).sort((a, b) => b.sisa - a.sisa);
    return { total: daftar.reduce((t, h) => t + h.sisa, 0), jumlah: daftar.length, daftar: daftar.slice(0, 10) };
};

const susunLaporan = (sd, ed) => {
    const { masuk, biaya, luar: semuaLuar, totalMasuk, totalBiaya, laba, belanjaTempo, piutangUsaha, jumlah } = hitungUsaha(sd, ed);
    const { 'Saldo Awal': _, ...luar } = semuaLuar; // Saldo awal dihitung sebagai kas awal, bukan uang masuk periode ini
    const awalnya = (x) => x.date < sd || (x.date <= ed && (x.id === 'saldo_awal' || x.category === 'Saldo Awal'));
    const kas = (daftar) => daftar.reduce((t, m) => t + (m.type === 'income' ? 1 : -1) * (parseFloat(m.amount) || 0), 0);
    const hari = []; for(let t = sd; t <= ed; t = geserHari(t, 1)) { const h = hitungUsaha(t, t); hari.push({ t, masuk: h.totalMasuk, biaya: h.totalBiaya }); }
    const adaOmset = hari.filter(h => h.masuk > 0); const puncak = adaOmset.reduce((a, b) => b.masuk > a.masuk ? b : a, { t: '', masuk: 0 });
    // Periode panjang digambar per bulan
    const grafik = hari.length <= 62 ? hari : Object.values(hari.reduce((hasil, h) => { const b = h.t.slice(0, 7); hasil[b] ??= { t: b, masuk: 0, biaya: 0 }; hasil[b].masuk += h.masuk; hasil[b].biaya += h.biaya; return hasil; }, {}));
    const [sdLalu, edLalu] = periodeLalu(sd, ed); const u = sdLalu >= mulaiCatat ? hitungUsaha(sdLalu, edLalu) : null;
    return {
        sd, ed, masuk, biaya, luar, totalMasuk, totalBiaya, laba, belanjaTempo, piutangUsaha, jumlah,
        kasAwal: kas(mutations.filter(awalnya)), kasAkhir: kas(mutations.filter(m => m.date <= ed)), kasFisik: null,
        brankasAwal: hitungSaldoBrankas(brankasData.filter(awalnya)), brankasAkhir: hitungSaldoBrankas(brankasData.filter(b => b.date <= ed)),
        hutang: sisaPada('hutang', ed), piutang: sisaPada('piutang', ed), ...hitungBarang(sd, ed), grafik,
        hariBeromset: adaOmset.length, hariPuncak: puncak.t, omsetPuncak: puncak.masuk,
        lalu: u?.jumlah ? { sd: sdLalu, ed: edLalu, masuk: u.masuk, biaya: u.biaya, totalMasuk: u.totalMasuk, totalBiaya: u.totalBiaya, laba: u.laba } : null
    };
};

const teksNaik = (kini, lalu) => kini === lalu ? 'Sama dengan' : `${kini > lalu ? 'Naik' : 'Turun'} ${formatRp(Math.abs(kini - lalu))} dari`;
const persenDari = (nilai, total) => total > 0 ? Math.round(nilai / total * 100) : 0;
const sorotanLaporan = (l) => {
    const hasil = []; const omset = l.totalMasuk; const lalu = l.lalu;
    if(omset > 0) hasil.push(l.laba >= 0 ? `Dari setiap Rp 100.000 omset, tersisa ${formatRp(Math.round(l.laba / omset * 1000) * 100)} sebagai laba.` : `Biaya lebih besar ${formatRp(-l.laba)} daripada omset.`);
    if(lalu && l.laba !== lalu.laba) {
        // Penyebab terbesar: kategori yang paling banyak mendorong laba ke arah perubahannya
        const arah = Math.sign(l.laba - lalu.laba);
        const sebab = ['masuk', 'biaya'].flatMap(grup => [...new Set([...Object.keys(l[grup]), ...Object.keys(lalu[grup])])].map(nama => { const beda = (l[grup][nama] || 0) - (lalu[grup][nama] || 0); return { nama, beda, dorongan: beda * arah * (grup === 'masuk' ? 1 : -1) }; }))
            .sort((a, b) => b.dorongan - a.dorongan)[0];
        hasil.push(`Laba ${arah > 0 ? 'naik' : 'turun'} ${formatRp(Math.abs(l.laba - lalu.laba))} dibanding ${namaPeriode(lalu.sd, lalu.ed)}. Penyebab terbesar: ${namaKategori(sebab.nama)} ${sebab.beda > 0 ? 'naik' : 'turun'} ${formatRp(Math.abs(sebab.beda))}.`);
    }
    const [terbesar] = Object.entries(l.biaya).sort((a, b) => b[1] - a[1]);
    if(terbesar?.[1] > 0) hasil.push(`Biaya terbesar ${namaKategori(terbesar[0])}, ${formatRp(terbesar[1])}${omset > 0 ? ` atau ${persenDari(terbesar[1], omset)}% dari omset` : ''}.`);
    if(lalu?.totalMasuk > 0 && omset > 0) {
        const [boros] = Object.keys(l.biaya).map(nama => ({ nama, dari: persenDari(lalu.biaya[nama] || 0, lalu.totalMasuk), jadi: persenDari(l.biaya[nama], omset) })).filter(x => x.dari > 0 && x.jadi - x.dari >= 3).sort((a, b) => (b.jadi - b.dari) - (a.jadi - a.dari));
        if(boros) hasil.push(`${namaKategori(boros.nama)} naik lebih cepat daripada omset: dari ${boros.dari}% menjadi ${boros.jadi}% omset.`);
    }
    if(l.hariBeromset > 1) hasil.push(`Rata-rata omset ${formatRp(Math.round(omset / l.hariBeromset))} per hari yang ada omsetnya. Tertinggi ${formatRp(l.omsetPuncak)}, ${new Date(l.hariPuncak).toLocaleDateString('id-ID', { weekday: 'long', timeZone: 'UTC' })} ${formatTgl(l.hariPuncak)}.`);
    return hasil;
};

// Dari laba ke uang kas. Jumlah semua baris sebelum 'Kas akhir' selalu sama dengan kas akhir.
const barisKas = (l) => [
    ['Kas awal', l.kasAwal], [l.laba < 0 ? 'Rugi' : 'Laba', l.laba],
    ...(l.belanjaTempo ? [['Belanja tempo, uangnya belum keluar', l.belanjaTempo]] : []), ...(l.piutangUsaha ? [['Pelanggan belum bayar, uangnya belum masuk', -l.piutangUsaha]] : []),
    ...Object.entries(l.luar).filter(([, n]) => n).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).map(([nama, n]) => [namaKategori(nama), n])
];
const teksSelisih = (l) => { const beda = l.kasFisik - l.kasAkhir; return beda ? `${beda < 0 ? 'Kurang' : 'Lebih'} ${formatRp(Math.abs(beda))}` : 'Cocok'; };
const jumlahBarang = (b) => b.qty ? `${tulisAngka(b.qty)}${b.satuan ? ` ${b.satuan}` : ''}` : '';

const gambarLaporan = (l, idGrafik) => {
    const kartu = (judul, nilai, warna, lalu) => `<div class="kotak p-5"><p class="text-sm text-theme-muted">${judul}</p><p class="mt-1 text-2xl font-bold ${warna} break-words">${formatRp(nilai)}</p>${l.lalu ? `<p class="mt-1 text-sm text-theme-muted">${teksNaik(nilai, lalu)} ${namaPeriode(l.lalu.sd, l.lalu.ed)}</p>` : ''}</div>`;
    const baris = (kiri, kanan, bawah = '', tebal = false) => `<div class="py-2.5 flex justify-between gap-3 text-sm"><span class="min-w-0 break-words text-theme-text ${tebal ? 'font-bold' : ''}">${kiri}${bawah ? `<span class="block mt-0.5 text-xs font-normal text-theme-muted">${bawah}</span>` : ''}</span><span class="shrink-0 whitespace-nowrap text-right text-theme-text ${tebal ? 'font-bold' : 'font-semibold'}">${kanan}</span></div>`;
    const bagian = (judul, isi, info = '') => `<section class="kotak p-5"><h3 class="text-base font-bold text-theme-text">${judul}</h3>${info ? `<p class="mt-0.5 text-sm text-theme-muted">${info}</p>` : ''}${isi}</section>`;
    const garis = (isi) => `<div class="mt-2 divide-y divide-theme-border">${isi}</div>`; const hampa = (teks) => `<p class="mt-3 text-sm text-theme-muted">${teks}</p>`;
    const kategori = (grup, total) => Object.keys(l[grup]).length ? `<div class="mt-4 space-y-4">${daftarKategori(l[grup], total, l.lalu?.[grup])}</div>` : hampa('Belum ada.');
    const belumLunas = (judul, s) => `<div class="mt-4"><div class="flex justify-between gap-3 text-sm font-bold text-theme-text"><span>${judul}</span><span>${formatRp(s.total)}</span></div>${s.jumlah ? garis(s.daftar.map(h => baris(esc(h.nama), formatRp(h.sisa), `${h.jenis}${h.tempo ? `, jatuh tempo ${formatTgl(h.tempo)}` : ''}`)).join('')) : hampa('Semua lunas.')}${s.jumlah > s.daftar.length ? hampa(`Dan ${s.jumlah - s.daftar.length} lainnya.`) : ''}</div>`;
    const sorotan = sorotanLaporan(l); const luar = (n) => (n > 0 ? '+' : '') + formatRp(n);
    return `
        <div class="grid grid-cols-1 sm:grid-cols-3 gap-4">
            ${kartu('Omset', l.totalMasuk, 'text-emerald-500', l.lalu?.totalMasuk)}${kartu('Biaya', l.totalBiaya, 'text-rose-500', l.lalu?.totalBiaya)}${kartu(l.laba < 0 ? 'Rugi' : 'Laba', l.laba, 'text-theme-text', l.lalu?.laba)}
        </div>
        ${sorotan.length ? bagian('Yang perlu diperhatikan', `<ul class="mt-3 pl-5 list-disc space-y-2 text-sm text-theme-text">${sorotan.map(s => `<li>${esc(s)}</li>`).join('')}</ul>`, l.lalu ? '' : 'Belum ada periode sebelumnya untuk dibandingkan.') : ''}
        ${bagian(`Omset dan biaya per ${l.grafik[0]?.t.length === 7 ? 'bulan' : 'hari'}`, `<div class="mt-3 h-64 relative"><canvas id="${idGrafik}"></canvas></div>`)}
        <div class="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
            ${bagian('Omset per kategori', kategori('masuk', l.totalMasuk))}
            ${bagian('Biaya per kategori', kategori('biaya', l.totalBiaya), infoTempo(l))}
            ${bagian('Dari laba ke uang kas', garis(barisKas(l).map(([nama, n], i) => baris(esc(nama), i ? luar(n) : formatRp(n))).join('') + baris('Kas akhir menurut catatan', formatRp(l.kasAkhir), '', true)
                + (l.kasFisik === null ? '' : baris('Uang kas yang dihitung', formatRp(l.kasFisik)) + baris('Selisih', teksSelisih(l), '', true)) + baris('Saldo brankas', formatRp(l.brankasAkhir), `Awal periode ${formatRp(l.brankasAwal)}`)), 'Laba tidak selalu sama dengan uang yang ada, karena hutang, piutang, dan brankas.')}
            ${bagian('Belum lunas di akhir periode', belumLunas('Hutang', l.hutang) + belumLunas('Piutang', l.piutang))}
            ${bagian('Belanja barang terbesar', l.barang.length ? garis(l.barang.map(b => baris(esc(b.nama), formatRp(b.total), b.qty ? `${esc(jumlahBarang(b))}, rata-rata Rp\u00a0${tulisAngka(b.total / b.qty, 0)}` : '')).join('')) : hampa('Belum ada nota rinci di periode ini. Pilih "Nota rinci" saat mencatat pengeluaran supaya barangnya muncul di sini.'), l.barang.length ? `Dari nota rinci senilai ${formatRp(l.totalRinci)}` : '')}
            ${bagian('Harga yang naik', l.harga.length ? garis(l.harga.map(h => baris(`${esc(h.nama)}${h.satuan ? ` per ${esc(h.satuan)}` : ''}`, `<i class="ph ph-trend-up"></i> ${h.persen}%`, `${formatRp(h.dari)} (${formatTgl(h.tglDari)}) menjadi ${formatRp(h.jadi)} (${formatTgl(h.tglJadi)})${h.tambahan > 0 ? `. Menambah biaya ${formatRp(h.tambahan)}` : ''}`)).join('')) : hampa(l.dibanding ? 'Tidak ada harga yang naik.' : 'Belum ada barang yang bisa dibandingkan. Isi jumlah dan satuan di nota rinci supaya kenaikan harganya terlihat.'))}
        </div>`;
};
const gambarGrafikLaporan = (l, idGrafik) => grafikUsaha(idGrafik, l.grafik.map(g => g.t.length === 7 ? namaBulan(g.t, 'short') : g.t.slice(5).split('-').reverse().join('/')), l.grafik.map(g => g.masuk), l.grafik.map(g => g.biaya), 'Omset');

// Hal yang biasanya membuat laporan belum lengkap
const periksaTutup = (sd, ed) => {
    const hasil = []; const hari = getTodayYMD();
    if(ed >= hari) hasil.push({ teks: 'Periode ini belum berakhir, jadi masih bisa ada transaksi baru.' });
    const setoran = pendingDeposits.filter(d => d.date >= sd && d.date <= ed);
    if(setoran.length) hasil.push({ teks: `${setoran.length} setoran (${formatRp(setoran.reduce((t, d) => t + d.amount, 0))}) belum diterima.`, tombol: 'Lihat setoran', aksi: "window.openModal('pending-deposits-modal')" });
    const kosongnya = []; for(let t = sd; t <= ed && t < hari; t = geserHari(t, 1)) if(t >= mulaiCatat && !setoran.some(d => d.date === t) && !(hitungUsaha(t, t).totalMasuk > 0)) kosongnya.push(t);
    if(kosongnya.length) hasil.push({ teks: `${kosongnya.length} hari tanpa omset: ${kosongnya.slice(0, 5).map(formatTgl).join(', ')}${kosongnya.length > 5 ? `, dan ${kosongnya.length - 5} lainnya` : ''}. Abaikan kalau memang tutup.` });
    const tagihan = tagihanData.flatMap(t => bulanTagihan(t).tunggu.map(b => ({ t, tempo: tempoTagihan(t, b) }))).filter(x => x.tempo >= sd && x.tempo <= ed);
    if(tagihan.length) hasil.push({ teks: `Tagihan belum dicatat dibayar: ${[...new Set(tagihan.map(x => x.t.nama))].join(', ')}.`, tombol: 'Lihat tagihan', aksi: "window.switchTab('tagihan')" });
    const sama = archivesData.filter(a => a.startDate <= ed && a.endDate >= sd);
    if(sama.length) hasil.push({ teks: `Periode ini beririsan dengan tutup buku ${sama.map(a => a.name).join(', ')}. Transaksinya tetap ikut dihitung di laporan ini.` });
    return hasil;
};

const gambarTutup = (sd, ed) => {
    const laporan = susunLaporan(sd, ed); const baru = mutations.filter(m => !m.isArchived && m.date >= sd && m.date <= ed);
    const uang = (type) => baru.filter(m => m.type === type).reduce((t, m) => t + (parseFloat(m.amount) || 0), 0); const totalIncome = uang('income'), totalExpense = uang('expense');
    // totalIncome, totalExpense, dan netProfit hanya dari transaksi yang akan dikunci, karena saldo kas dihitung dari netProfit arsip
    window.tempArsipData = { startDate: sd, endDate: ed, totalIncome, totalExpense, netProfit: totalIncome - totalExpense, notes: window.tempTbNotes, laporan };
    const ada = laporan.jumlah > 0; const periksa = ada ? periksaTutup(sd, ed) : [];
    document.getElementById('tb-info').innerText = ada ? `${namaPeriode(sd, ed)}, ${laporan.jumlah} catatan.` : `Belum ada catatan di ${namaPeriode(sd, ed)}.`;
    document.getElementById('tb-periksa').innerHTML = periksa.length ? `<section class="kotak p-5"><h3 class="text-base font-bold text-theme-text">Periksa sebelum menyimpan</h3><div class="mt-2 divide-y divide-theme-border">${periksa.map(p => `<div class="py-2.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-2"><p class="text-sm text-theme-text flex-1 min-w-[200px]"><i class="ph ph-warning text-amber-500"></i> ${esc(p.teks)}</p>${p.tombol ? `<button type="button" onclick="${p.aksi}" class="tombol-biasa">${p.tombol}</button>` : ''}</div>`).join('')}</div></section>` : '';
    document.getElementById('tb-laporan').innerHTML = ada ? gambarLaporan(laporan, 'tb-grafik') : '';
    document.getElementById('tb-lanjut').classList.toggle('hidden', !ada);
    document.getElementById('tb-result-container').classList.remove('hidden');
    if(ada) gambarGrafikLaporan(laporan, 'tb-grafik');
    window.cocokkanKas(); window.renderTbNotes();
};
// Angka di layar ikut data terbaru
const segarkanTutup = () => { if(mutasiSiap && window.tempArsipData && !document.getElementById('tb-result-container').classList.contains('hidden')) gambarTutup(window.tempArsipData.startDate, window.tempArsipData.endDate); };

window.generateTutupBuku = () => {
    const sd = document.getElementById('tb-start').value; const ed = document.getElementById('tb-end').value;
    if(!sd || !ed) return showToast('Pilih tanggal mulai dan sampai dulu.', 'error');
    if(sd > ed) return showToast('Tanggal mulai harus sebelum tanggal sampai.', 'error');
    if(ed < mulaiCatat) return showToast(`Pencatatan dimulai ${formatTgl(mulaiCatat)}.`, 'error');
    if(window.tempArsipData?.startDate !== sd || window.tempArsipData?.endDate !== ed) document.getElementById('tb-fisik').value = '';
    gambarTutup(sd < mulaiCatat ? mulaiCatat : sd, ed);
};
window.setPeriodeTutup = (periode) => {
    const [sd, ed] = rentangDash(periode); document.getElementById('tb-start').value = sd; document.getElementById('tb-end').value = ed;
    window.generateTutupBuku();
};

// Uang yang dihitung di laci dicocokkan dengan kas menurut catatan
window.cocokkanKas = () => {
    const laporan = window.tempArsipData?.laporan; if(!laporan) return;
    const isi = document.getElementById('tb-fisik').value; laporan.kasFisik = isi ? parseCurrencyStr(isi) : null;
    const kini = mutations.reduce((t, m) => t + (m.type === 'income' ? 1 : -1) * (parseFloat(m.amount) || 0), 0);
    document.getElementById('tb-fisik-info').innerText = `Menurut catatan, di akhir ${formatTgl(laporan.ed)} ada ${formatRp(laporan.kasAkhir)}.${kini !== laporan.kasAkhir ? ` Saldo sekarang ${formatRp(kini)}, karena ada transaksi setelah itu.` : ''}`;
    const el = document.getElementById('tb-fisik-hasil'); const beda = laporan.kasFisik === null ? null : laporan.kasFisik - laporan.kasAkhir;
    el.innerText = beda === null ? '' : beda ? `${teksSelisih(laporan)}. Cari catatan yang terlewat atau dobel sebelum menyimpan.` : 'Cocok dengan catatan.';
    el.className = `mt-2 text-sm font-semibold empty:hidden ${beda ? 'text-rose-500' : 'text-emerald-500'}`;
};

const tanpaFisik = (laporan) => JSON.stringify({ ...laporan, kasFisik: null });
let laporanDilihat = '';
const isiModalArsip = () => {
    const { laporan } = window.tempArsipData; laporanDilihat = tanpaFisik(laporan);
    document.getElementById('arsip-periode-text').innerText = namaPeriode(laporan.sd, laporan.ed);
    document.getElementById('arsip-laba-text').innerText = formatRp(laporan.laba);
    document.getElementById('arsip-kas-text').innerText = formatRp(laporan.kasAkhir);
    document.getElementById('arsip-fisik-text').innerText = laporan.kasFisik === null ? 'Belum dihitung' : teksSelisih(laporan);
};
window.openArsipModal = () => {
    if(!window.tempArsipData) return;
    const { startDate: sd, endDate: ed } = window.tempArsipData;
    if(!mutations.some(m => !m.isArchived && m.date >= sd && m.date <= ed)) return showToast('Semua transaksi di periode ini sudah ada di Library.', 'error');
    document.getElementById('arsip-name').value = `Laporan ${namaPeriode(sd, ed)}`;
    isiModalArsip();
    window.openModal('arsip-modal');
};

document.getElementById('arsip-form').addEventListener('submit', async (e) => {
    e.preventDefault(); if(!isAuthReady) return;
    const btn = document.getElementById('btn-submit-arsip'); const origText = btn.innerHTML; btn.innerText = "Mengunci..."; btn.disabled = true;
    try {
        const name = document.getElementById('arsip-name').value.trim();
        if(!name) throw new Error('Nama arsip belum diisi.');
        // Yang disimpan harus sama dengan yang tadi diperiksa
        gambarTutup(window.tempArsipData.startDate, window.tempArsipData.endDate);
        if(tanpaFisik(window.tempArsipData.laporan) !== laporanDilihat) { isiModalArsip(); throw new Error("Ada catatan yang baru berubah. Periksa angkanya, lalu simpan lagi."); }
        const { startDate: sd, endDate: ed, laporan, netProfit } = window.tempArsipData; const mutToArchive = mutations.filter(m => !m.isArchived && m.date >= sd && m.date <= ed);
        if(!mutToArchive.length) throw new Error('Semua transaksi di periode ini sudah ada di Library.');
        // Satu batch: arsip dan semua transaksinya tersimpan bersama atau tidak sama sekali. Firestore tidak lagi membatasi 500 per batch.
        const batch = writeBatch(db);
        const archiveRef = doc(getPosCol("finance_archives"));
        batch.set(archiveRef, { name: name, timestamp: Date.now(), ...window.tempArsipData, notes: [...window.tempTbNotes] });
        const archiveId = archiveRef.id;

        showLoading("Menyimpan tutup buku...");
        for(let m of mutToArchive) { batch.update(getPosDoc("finance_mutations", m.id), { isArchived: true, archiveId: archiveId }); }
        catatRiwayat(batch, 'Simpan tutup buku', `${name}, ${mutToArchive.length} transaksi, laba ${formatRp(laporan.laba)}, selisih kas ${formatRp(netProfit)}`);
        await batch.commit();
        hideLoading();

        showToast("Tutup buku tersimpan di Library.", "success"); window.closeModal('arsip-modal');
        document.getElementById('tb-result-container').classList.add('hidden'); window.tempArsipData = null;
        ['tb-start', 'tb-end', 'tb-fisik'].forEach(x => { document.getElementById(x).value = ''; });
        window.tempTbNotes = [];
    } catch(e) { showToast(e.message, 'error'); hideLoading(); } finally { btn.innerHTML = origText; btn.disabled = false; }
});

// Arsip lama belum menyimpan laporannya, jadi dihitung dari transaksinya
const laporanArsip = (a) => a.laporan || susunLaporan(a.startDate, a.endDate);
const renderArchives = () => {
    document.getElementById('library-list-container').innerHTML = archivesData.map(a => `
        <button type="button" onclick="window.openArchiveDetail('${a.id}')" class="text-left bg-theme-card p-5 rounded-2xl border border-theme-border hover:border-theme-accent transition-colors">
            <span class="block text-base font-bold text-theme-text break-words">${esc(a.name)}</span>
            <span class="block mt-1 text-sm text-theme-muted">${formatTgl(a.startDate)} sampai ${formatTgl(a.endDate)}</span>
            <span class="block mt-4 text-xs text-theme-muted">${a.laporan ? a.laporan.laba < 0 ? 'Rugi' : 'Laba' : 'Selisih kas'}</span>
            <span class="block text-xl font-bold ${(a.laporan?.laba ?? a.netProfit) < 0 ? 'text-rose-500' : 'text-emerald-500'}">${formatRp(a.laporan?.laba ?? a.netProfit)}</span>
            ${a.laporan ? `<span class="block mt-1 text-sm text-theme-muted">Omset ${formatRp(a.laporan.totalMasuk)}</span><span class="block text-sm text-theme-muted">Uang kas: ${a.laporan.kasFisik === null ? 'belum dihitung' : teksSelisih(a.laporan).toLowerCase().replace('rp', 'Rp')}</span>` : ''}
            ${a.notes?.length ? `<span class="block mt-3 text-sm text-theme-muted truncate">${a.notes.length > 1 ? `${a.notes.length} catatan` : esc(a.notes[0])}</span>` : ''}
        </button>`).join('') || `<div class="col-span-full">${kosong('ph-archive', 'Belum ada tutup buku yang disimpan. Buat dari menu Tutup Buku.')}</div>`;
};

window.openArchiveDetail = (archiveId) => {
    const a = archivesData.find(x => x.id === archiveId); if(!a || !mutasiSiap) return;

    document.getElementById('current-library-id').value = a.id;
    document.getElementById('lib-title').innerText = a.name;
    const laporan = laporanArsip(a); const susulan = mutations.filter(m => !m.isArchived && m.date >= a.startDate && m.date <= a.endDate).length;
    document.getElementById('lib-date').innerText = namaPeriode(a.startDate, a.endDate);
    document.getElementById('lib-susulan').innerText = susulan ? `${susulan} transaksi di periode ini dicatat setelah tutup buku, jadi belum ada di laporan. Batalkan arsip, lalu tutup buku lagi supaya ikut dihitung.` : '';
    document.getElementById('lib-laporan').innerHTML = gambarLaporan(laporan, 'lib-grafik');

    const notesContainer = document.getElementById('lib-notes-list'); notesContainer.innerHTML = '';
    if(a.notes && a.notes.length > 0) {
        a.notes.forEach(n => { notesContainer.innerHTML += `<li class="break-words">${esc(n)}</li>`; });
    } else { notesContainer.innerHTML = `<li class="text-theme-muted">Tidak ada catatan.</li>`; }

    // Transaksinya sudah ada di memori, jadi tidak perlu dibaca lagi dari database
    const linkedMuts = mutations.filter(m => m.archiveId === archiveId);

    linkedMuts.sort((x, y) => new Date(x.date) - new Date(y.date));

    document.getElementById('lib-list').innerHTML = linkedMuts.map(m => {
        const kat = kategoriTampil(m);
        return barisData({
            ikon: kategoriDari(kat)?.icon || 'ph-tag', warna: warnaKategori(kat),
            judul: m.description, label: namaKategori(kat), waktu: formatTgl(m.date), nominal: m.amount, masuk: m.type === 'income', bawah: rincianMutasi(m)
        });
    }).join('') || kosong('ph-receipt', 'Transaksi arsip ini tidak ditemukan.');

    // Simpan data ke memori global untuk kebutuhan fungsi unduh Excel
    window.currentLibraryArchive = a;
    window.currentLibraryMuts = linkedMuts;

    tampilkan(document.getElementById('library-detail-modal'));
    document.getElementById('library-detail-modal').classList.add('flex');
    document.getElementById('library-detail-modal').scrollTop = 0;
    gambarGrafikLaporan(laporan, 'lib-grafik');
};

// Memastikan hapus arsip mengembalikan data ke server
window.confirmDeleteArchive = () => {
    window.showConfirmModal('Batalkan tutup buku ini?', 'Arsipnya dihapus dan semua transaksi di dalamnya kembali ke Mutasi Kas.', async () => {
        const archiveId = document.getElementById('current-library-id').value;
        if(!archiveId) return;

        showLoading("Mengembalikan data mutasi...");
        try {
            const qArchive = query(getPosCol('finance_mutations'), where('archiveId', '==', archiveId));
            const snap = await getDocs(qArchive);

            const batch = writeBatch(db);
            for(let d of snap.docs) {
                batch.update(getPosDoc("finance_mutations", d.id), { isArchived: false, archiveId: null });
            }

            batch.delete(getPosDoc("finance_archives", archiveId));
            catatRiwayat(batch, 'Batalkan tutup buku', archivesData.find(x => x.id === archiveId)?.name || '');
            await batch.commit();

            hideLoading();
            showToast("Transaksi kembali ke Mutasi Kas.", "success");
            window.closeModal('library-detail-modal');
        } catch(e) { hideLoading(); showToast(e.message, 'error'); }
    }, 'Kembalikan');
};

// ---------- Laporan laba per bulan ----------
const PILIHAN_LABA = {
    income: { hitung: 'Uang masuk usaha', potong: 'Pengurang biaya', luar: 'Di luar laba' },
    expense: { hitung: 'Biaya usaha', luar: 'Di luar laba' }
};
// Kategori lama belum punya pilihan ini, jadi ditentukan dari namanya sampai manager mengubahnya
const aturanLaba = (nama, type) => {
    if(nama === KATEGORI_OMSET[usaha.pos][0]) return 'hitung';
    if(kategoriBawaan(nama)) return 'luar';
    const pilihan = kategoriDari(nama)?.laba;
    if(PILIHAN_LABA[type][pilihan]) return pilihan;
    if(/hutang|angsulan/i.test(nama)) return 'luar';
    if(type === 'income' && /kembalian/i.test(nama)) return 'potong';
    return 'hitung';
};

const KELUAR_KASIR = 'Pengeluaran Kasir';
let bulanLaba = getTodayYMD().slice(0, 7);
let grafikLaba = null;
const geserBulan = (bulan, n) => { const [y, m] = bulan.split('-').map(Number); return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7); };
const namaBulan = (bulan, gaya = 'long') => new Date(bulan + '-01T00:00:00Z').toLocaleDateString('id-ID', { month: gaya, year: 'numeric', timeZone: 'UTC' });

// Membayar hutang dan menerima piutang hanya memindahkan uang. Biaya dan omsetnya dihitung di tanggal belanja atau penjualannya.
const bukanUsaha = (m) => Boolean(m.hutangId) || aturanLaba(m.category, m.type) === 'luar';
// Pembayaran belanja tempo dari versi lama memakai kategori belanjanya
const kategoriTampil = (m) => m.hutangPeran === 'bayar' && !kategoriBawaan(m.category) ? 'Bayar Belanja Tempo' : m.category;

// Uang usaha dari tanggal sd sampai ed, termasuk transaksi yang sudah ditutup buku. Dipakai Dashboard dan Laporan Laba.
const hitungUsaha = (sd, ed) => {
    const hasil = { masuk: {}, biaya: {}, luar: {}, totalMasuk: 0, totalBiaya: 0, luarMasuk: 0, luarKeluar: 0, belanjaTempo: 0, piutangUsaha: 0, jumlah: 0 };
    const tambah = (grup, nilai, nama) => { const k = nama || 'Lainnya'; hasil[grup][k] = (hasil[grup][k] || 0) + nilai; };
    const catat = (nama, type, amount) => {
        const k = nama || 'Lainnya';
        const aturan = aturanLaba(k, type);
        if(type === 'income' && aturan === 'hitung') { tambah('masuk', amount, k); hasil.totalMasuk += amount; return; }
        const biaya = type === 'income' ? -amount : amount;
        tambah('biaya', biaya, k); hasil.totalBiaya += biaya;
    };
    const dalam = (tanggal) => tanggal >= sd && tanggal <= ed;
    hutangData.filter(h => JENIS_HUTANG[h.jenis]?.usaha && h.tanggal >= mulaiCatat && dalam(h.tanggal)).forEach(h => {
        const type = JENIS_HUTANG[h.jenis].usaha; if(aturanLaba(h.kategori, type) === 'luar') return;
        hasil.jumlah++; catat(h.kategori, type, h.jumlah);
        hasil[type === 'expense' ? 'belanjaTempo' : 'piutangUsaha'] += h.jumlah;
    });
    mutations.filter(m => dalam(m.date)).forEach(m => {
        const amount = parseFloat(m.amount) || 0; const masuk = m.type === 'income';
        // Penjualan yang langsung dipakai kasir tidak pernah masuk kas, tapi tetap uang masuk dan biaya
        if(m.posPengeluaran) { tambah('masuk', m.posPengeluaran, m.category); tambah('biaya', m.posPengeluaran, KELUAR_KASIR); hasil.totalMasuk += m.posPengeluaran; hasil.totalBiaya += m.posPengeluaran; }
        hasil.jumlah++;
        if(bukanUsaha(m)) { tambah('luar', masuk ? amount : -amount, kategoriTampil(m)); hasil[masuk ? 'luarMasuk' : 'luarKeluar'] += amount; return; }
        catat(m.category, m.type, amount);
    });
    hasil.laba = hasil.totalMasuk - hasil.totalBiaya;
    return hasil;
};
const hitungLaba = (bulan) => hitungUsaha(`${bulan}-01`, `${bulan}-31`);
const infoTempo = (hasil) => hasil.belanjaTempo ? `Termasuk ${formatRp(hasil.belanjaTempo)} belanja tempo.` : '';

window.geserBulanLaba = (n) => { 
    const tujuan = geserBulan(bulanLaba, n);
    if(tujuan > getTodayYMD().slice(0, 7)) return;
    bulanLaba = tujuan; renderLaba();
};

const renderLaba = () => {
    if(document.getElementById('tab-laba').classList.contains('hidden')) return;
    if(!mutasiSiap) {
        document.getElementById('laba-masuk-list').innerHTML = rangkaDaftar(3);
        document.getElementById('laba-biaya-list').innerHTML = rangkaDaftar(3);
        return;
    }
    const bulanIni = getTodayYMD().slice(0, 7); const bulanLalu = geserBulan(bulanLaba, -1);
    const kini = hitungLaba(bulanLaba); const lalu = hitungLaba(bulanLalu);
    const isi = (id, teks) => { document.getElementById(id).innerText = teks; };

    isi('laba-bulan', namaBulan(bulanLaba));
    document.getElementById('laba-maju').disabled = bulanLaba >= bulanIni;
    isi('laba-judul', `${kini.laba < 0 ? 'Rugi' : 'Laba'} ${namaBulan(bulanLaba)}${bulanLaba === bulanIni ? ', masih berjalan' : ''}`);
    angkaNaik('laba-total', Math.abs(kini.laba));
    isi('laba-masuk', formatRp(kini.totalMasuk)); isi('laba-biaya', formatRp(kini.totalBiaya));
    isi('laba-info-tempo', infoTempo(kini));
    document.getElementById('laba-info-kasir').classList.toggle('hidden', !kini.biaya[KELUAR_KASIR]);
    const beda = kini.laba - lalu.laba;
    isi('laba-banding', !kini.jumlah ? 'Belum ada transaksi yang tercatat di bulan ini.' : !lalu.jumlah ? `Belum ada data ${namaBulan(bulanLalu)} untuk dibandingkan.`
        : `${namaBulan(bulanLalu)} ${lalu.laba < 0 ? 'rugi' : 'laba'} ${formatRp(Math.abs(lalu.laba))}. ${beda === 0 ? 'Hasilnya sama.' : `${beda > 0 ? 'Naik' : 'Turun'} ${formatRp(Math.abs(beda))}.`}`);

    document.getElementById('laba-peringatan').innerHTML = [bulanLaba, bulanLalu].map(bulan => {
        const tunggu = pendingDeposits.filter(d => d.date.startsWith(bulan));
        return tunggu.length ? `<div class="kotak p-4 flex flex-wrap items-center justify-between gap-3">
            <p class="text-sm text-theme-text"><i class="ph ph-warning text-amber-500"></i> ${tunggu.length} setoran ${namaBulan(bulan)} (${formatRp(tunggu.reduce((tot, d) => tot + d.amount, 0))}) belum diterima, jadi labanya belum lengkap.</p>
            <button type="button" onclick="window.openModal('pending-deposits-modal')" class="tombol-biasa">Lihat setoran</button>
        </div>` : '';
    }).join('');

    const daftar = (id, grup, pesan) => {
        const nama = [...new Set([...Object.keys(kini[grup]), ...Object.keys(lalu[grup])])].sort((a, b) => Math.abs(kini[grup][b] || 0) - Math.abs(kini[grup][a] || 0));
        const nilai = (angka) => (grup === 'luar' && angka > 0 ? '+' : '') + formatRp(angka);
        document.getElementById(id).innerHTML = nama.map(n => `
            <div class="flex justify-between gap-3 py-2.5 text-sm">
                <span class="flex items-center gap-2.5 min-w-0 font-semibold text-theme-text"><span class="w-2.5 h-2.5 rounded-full shrink-0" style="background-color: ${warnaKategori(n)}"></span><span class="min-w-0 break-words">${esc(namaKategori(n))}</span></span>
                <span class="text-right shrink-0"><span class="block font-bold text-theme-text">${nilai(kini[grup][n] || 0)}</span><span class="block text-xs text-theme-muted">${namaBulan(bulanLalu, 'short')}: ${nilai(lalu[grup][n] || 0)}</span></span>
            </div>`).join('') || `<p class="py-4 text-sm text-theme-muted">${pesan}</p>`;
    };
    daftar('laba-masuk-list', 'masuk', 'Belum ada uang masuk.');
    daftar('laba-biaya-list', 'biaya', 'Belum ada biaya.');
    daftar('laba-luar-list', 'luar', 'Tidak ada.');

    const bulan6 = [-5, -4, -3, -2, -1, 0].map(n => geserBulan(bulanLaba, n)); const data6 = bulan6.map(b => hitungLaba(b).laba);
    const { teks, garis, hijau, merah } = warnaGrafik(); const huruf = { size: 12, family: 'Plus Jakarta Sans' };
    if(grafikLaba) grafikLaba.destroy();
    grafikLaba = new Chart(document.getElementById('laba-grafik').getContext('2d'), {
        type: 'bar',
        data: { labels: bulan6.map(b => namaBulan(b, 'short').split(' ')[0]), datasets: [{ data: data6, backgroundColor: data6.map(n => n < 0 ? merah : hijau), borderRadius: 6, maxBarThickness: 48 }] },
        options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false }, tooltip: { callbacks: { label: (c) => formatRp(c.raw) } } },
            scales: { x: { grid: { display: false }, ticks: { color: teks, font: huruf } }, y: { grid: { color: garis }, ticks: { color: teks, font: huruf, callback: (n) => n === 0 ? '0' : `${(n / 1000000).toLocaleString('id-ID')} jt` } } } }
    });
};

// ---------- Mulai pencatatan ----------
const isiFormMulai = () => {
    if(!pengaturanSiap || !mutasiSiap || document.getElementById('form-mulai').contains(document.activeElement)) return;
    const nilai = (n) => n ? Number(n).toLocaleString('id-ID') : '';
    document.getElementById('mulai-tanggal').value = mulaiCatat;
    document.getElementById('mulai-kas').value = nilai(mutations.find(m => m.id === 'saldo_awal')?.amount);
    document.getElementById('mulai-brankas').value = nilai(brankasData.find(b => b.id === 'saldo_awal')?.amount);
};

window.simpanMulai = async (e) => {
    e.preventDefault(); if(!isAuthReady || !mutasiSiap) return;
    const btn = document.getElementById('btn-mulai'); btn.disabled = true;
    try {
        const mulai = document.getElementById('mulai-tanggal').value;
        const kas = parseCurrencyStr(document.getElementById('mulai-kas').value); const brankas = parseCurrencyStr(document.getElementById('mulai-brankas').value);
        if(mulai < MULAI_PALING_AWAL) throw new Error(`Tanggal mulai paling awal ${formatTgl(MULAI_PALING_AWAL)}.`);
        if(mulai > getTodayYMD() && mulai !== MULAI_PALING_AWAL) throw new Error('Tanggal mulai tidak boleh setelah hari ini.');
        if(mulai !== mulaiCatat && archivesData.length) throw new Error('Sudah ada tutup buku. Kembalikan arsipnya dari Library dulu sebelum mengganti tanggal mulai.');
        const lama = mutations.find(m => m.id === 'saldo_awal');
        if(lama?.isArchived && (lama.amount !== kas || lama.date !== mulai)) throw new Error('Saldo awal sudah masuk tutup buku. Kembalikan arsipnya dari Library dulu.');
        const sisaBrankas = hitungSaldoBrankas(brankasData.filter(b => b.id !== 'saldo_awal' && b.date >= mulai)) + brankas;
        if(sisaBrankas < 0) throw new Error('Saldo brankas awal terlalu kecil, karena sudah ada uang yang dicairkan.');
        const dibuat = lama?.createdAt || new Date().toISOString();
        const simpanAwal = () => simpan('Atur awal pencatatan', `Mulai ${formatTgl(mulai)}, kas ${formatRp(kas)}, brankas ${formatRp(brankas)}`, batch => {
            batch.set(getPosDoc('finance_settings', 'umum'), { mulai }, { merge: true });
            const refKas = getPosDoc('finance_mutations', 'saldo_awal'); const refBrankas = getPosDoc('finance_brankas', 'saldo_awal');
            if(!lama?.isArchived) {
                if(kas) batch.set(refKas, { type: 'income', date: mulai, category: 'Saldo Awal', amount: kas, description: 'Saldo awal kas', createdAt: dibuat, isDeleted: false, isArchived: false });
                else batch.delete(refKas);
            }
            if(brankas) batch.set(refBrankas, { type: 'in_external', date: mulai, amount: brankas, description: 'Saldo awal brankas', createdAt: dibuat });
            else batch.delete(refBrankas);
        }).then(() => showToast('Awal pencatatan tersimpan.', 'success'));
        const ditinggal = [...mutations, ...brankasData].filter(x => x.id !== 'saldo_awal' && x.date < mulai).length;
        if(ditinggal) return window.showConfirmModal(`Mulai dari ${formatTgl(mulai)}?`, `${ditinggal} catatan sebelum tanggal itu tidak ditampilkan dan tidak dihitung lagi, termasuk pembayaran tagihan dan hutang. Datanya tidak dihapus.`, simpanAwal, 'Ganti tanggal mulai');
        await simpanAwal();
    } catch(err) { console.error(err); showToast(err.message, 'error'); } finally { btn.disabled = false; document.activeElement?.blur(); }
};

// ---------- Tagihan rutin ----------
const hariMenuju = (ymd) => Math.round((new Date(ymd) - new Date(getTodayYMD())) / 864e5);
const teksTempo = (ymd) => { const n = hariMenuju(ymd); return n < 0 ? `terlambat ${-n} hari` : n === 0 ? 'jatuh tempo hari ini' : `jatuh tempo ${formatTgl(ymd)}`; };
const tempoTagihan = (t, bulan) => { const [y, m] = bulan.split('-').map(Number); return `${bulan}-${String(Math.min(t.hari, new Date(Date.UTC(y, m, 0)).getUTCDate())).padStart(2, '0')}`; };
const bulanTagihan = (t) => {
    const lunas = new Set(mutations.filter(m => m.tagihanId === t.id).map(m => m.tagihanBulan)); const bulanIni = getTodayYMD().slice(0, 7);
    const tunggu = []; let bulan = t.mulai;
    for(; bulan <= bulanIni; bulan = geserBulan(bulan, 1)) if(!lunas.has(bulan)) tunggu.push(bulan);
    while(lunas.has(bulan)) bulan = geserBulan(bulan, 1);
    return { tunggu, berikut: bulan }; // berikut = bulan terdekat yang bisa dibayar di muka
};

const renderTagihan = () => {
    if(!mutasiSiap) { document.getElementById('tagihan-list').innerHTML = menungguKas(); return; }
    const urut = tagihanData.map(t => { const b = bulanTagihan(t); return { t, ...b, tempo: tempoTagihan(t, b.tunggu[0] || b.berikut) }; }).sort((a, b) => a.tempo.localeCompare(b.tempo));
    const total = tagihanData.reduce((tot, t) => tot + t.jumlah, 0);
    document.getElementById('tagihan-info').innerText = total ? `Sekitar ${formatRp(total)} per bulan` : 'Dibayar setiap bulan';
    document.getElementById('tagihan-list').innerHTML = urut.map(({ t, tunggu, berikut, tempo }) => {
        const telat = tunggu.length > 0 && hariMenuju(tempo) < 0;
        const status = tunggu.length ? `${namaBulan(tunggu[0])}, ${teksTempo(tempo)}${tunggu.length > 1 ? `. ${tunggu.length} bulan belum dibayar` : ''}` : `${t.mulai === berikut ? 'Belum mulai ditagih' : 'Sudah dibayar'}. Berikutnya ${formatTgl(tempo)}`;
        return `<div class="px-4 py-3">
            <div class="flex items-start justify-between gap-3">
                <div class="min-w-0"><p class="text-sm font-semibold text-theme-text break-words">${esc(t.nama)}</p><p class="mt-0.5 text-xs text-theme-muted">${esc(namaKategori(t.kategori))}</p></div>
                <p class="text-sm font-bold text-theme-text whitespace-nowrap">${formatRp(t.jumlah)}</p>
            </div>
            <p class="mt-1 text-sm ${telat ? 'font-semibold text-rose-500' : 'text-theme-muted'}"><i class="ph ${telat ? 'ph-warning-circle' : tunggu.length ? 'ph-calendar' : 'ph-check-circle'}"></i> ${status}</p>
            <div class="mt-2 flex items-center gap-1">
                <button type="button" onclick="window.bukaBayarTagihan('${t.id}')" class="tombol-biasa">${tunggu.length ? 'Bayar' : 'Bayar di muka'}</button>
                <span class="flex ml-auto">${tombolIkon(`window.bukaTagihan('${t.id}')`, 'ph-pencil-simple', 'Edit tagihan')}${tombolIkon(`window.hapusTagihan('${t.id}')`, 'ph-trash', 'Hapus tagihan')}</span>
            </div>
        </div>`;
    }).join('') || kosong('ph-calendar-check', 'Tambahkan listrik, sewa, internet, atau cicilan supaya diingatkan sebelum jatuh tempo.');
    renderPerluDitangani();
};

const isiKategori = (id, nilai = '', type = 'expense') => {
    const sel = document.getElementById(id);
    sel.innerHTML = '<option value="">Pilih kategori</option>' + kategoriPilihan(type).map(c => `<option value="${esc(c.name)}">${esc(namaKategori(c.name))}</option>`).join('');
    pilihOpsi(sel, nilai);
};

let idDiedit = '';
window.bukaTagihan = (id = '') => {
    const t = tagihanData.find(x => x.id === id); idDiedit = id;
    document.getElementById('tagihan-form').reset();
    document.getElementById('tagihan-modal-judul').innerText = t ? 'Edit tagihan' : 'Tambah tagihan rutin';
    const bulanIni = getTodayYMD().slice(0, 7);
    document.getElementById('tg-mulai').innerHTML = [...new Set([t?.mulai, bulanIni, geserBulan(bulanIni, 1)].filter(Boolean))].map(b => `<option value="${b}">${namaBulan(b)}</option>`).join('');
    isiKategori('tg-kategori', t?.kategori);
    if(t) {
        document.getElementById('tg-nama').value = t.nama; document.getElementById('tg-hari').value = t.hari;
        document.getElementById('tg-jumlah').value = t.jumlah.toLocaleString('id-ID');
    }
    window.openModal('tagihan-modal');
};

// Tombol simpan terkunci selama proses, dan isian tidak hilang kalau gagal
const pasangForm = (nama, kirim) => document.getElementById(`${nama}-form`).addEventListener('submit', async (e) => {
    e.preventDefault(); if(!isAuthReady) return;
    const btn = document.getElementById(`btn-${nama}`); const teks = btn.innerText; btn.innerText = 'Menyimpan...'; btn.disabled = true;
    try { showToast(await kirim(), 'success'); window.closeModal(`${nama}-modal`); }
    catch(err) { console.error(err); showToast(err.message, 'error'); } finally { btn.innerText = teks; btn.disabled = false; }
});

pasangForm('tagihan', async () => {
    const data = {
        nama: document.getElementById('tg-nama').value.trim(), jumlah: parseCurrencyStr(document.getElementById('tg-jumlah').value),
        hari: Number(document.getElementById('tg-hari').value), kategori: document.getElementById('tg-kategori').value, mulai: document.getElementById('tg-mulai').value
    };
    if(!data.nama) throw new Error('Nama tagihan belum diisi.');
    if(!(data.jumlah > 0)) throw new Error('Jumlah harus lebih dari 0.');
    const ref = idDiedit ? getPosDoc('finance_tagihan', idDiedit) : doc(getPosCol('finance_tagihan'));
    await simpan(idDiedit ? 'Edit tagihan' : 'Tambah tagihan', `${data.nama} ${formatRp(data.jumlah)}, tanggal ${data.hari}`, batch => batch.set(ref, data));
    return 'Tagihan tersimpan.';
});

window.hapusTagihan = (id) => {
    const t = tagihanData.find(x => x.id === id); if(!t) return;
    window.showConfirmModal(`Hapus tagihan ${t.nama}?`, 'Tagihan ini tidak diingatkan lagi. Pembayaran yang sudah dicatat tetap ada.', async () => {
        await simpan('Hapus tagihan', `${t.nama} ${formatRp(t.jumlah)}`, batch => batch.delete(getPosDoc('finance_tagihan', id)));
        showToast('Tagihan dihapus.', 'success');
    }, 'Hapus');
};

// ---------- Hutang dan piutang ----------
// awal = catatan kas saat uang pertama kali berpindah, bayar = catatan setiap pembayaran
// usaha = dihitung sebagai biaya atau omset di tanggalnya, walau uangnya belum berpindah
const JENIS_HUTANG = {
    belanja: { sisi: 'hutang', label: 'Belanja tempo', pilihan: 'Belanja yang belum dibayar', usaha: 'expense', bayar: ['expense', 'Bayar Belanja Tempo'], tombol: 'Bayar' },
    pinjam: { sisi: 'hutang', label: 'Pinjaman', pilihan: 'Kita pinjam uang', awal: ['income', 'Pinjaman Masuk'], bayar: ['expense', 'Bayar Pinjaman'], tombol: 'Bayar', kas: 'Uangnya masuk ke kas' },
    kasbon: { sisi: 'piutang', label: 'Kasbon', pilihan: 'Kasbon atau uang yang dipinjam orang', awal: ['expense', 'Kasbon Keluar'], bayar: ['income', 'Kasbon Kembali'], tombol: 'Terima', kas: 'Uangnya diambil dari kas' },
    tagih: { sisi: 'piutang', label: 'Pelanggan belum bayar', pilihan: 'Pelanggan belum bayar', usaha: 'income', bayar: ['income', 'Pelunasan Pelanggan'], tombol: 'Terima' }
};
const SISI_HUTANG = {
    hutang: { kosong: 'Belanja tempo dan pinjaman dicatat di sini sampai lunas.', info: 'Tidak ada yang harus dibayar' },
    piutang: { kosong: 'Kasbon dan pelanggan yang belum bayar dicatat di sini sampai lunas.', info: 'Tidak ada yang harus ditagih' }
};
const bayaranHutang = (h) => mutations.filter(m => m.hutangId === h.id && m.hutangPeran === 'bayar');
const sisaHutang = (h) => Math.max(0, h.jumlah - bayaranHutang(h).reduce((tot, m) => tot + (parseFloat(m.amount) || 0), 0));

const barisHutang = (h) => {
    const jenis = JENIS_HUTANG[h.jenis]; const bayaran = bayaranHutang(h); const sisa = sisaHutang(h); const telat = sisa > 0 && h.tempo && hariMenuju(h.tempo) < 0;
    const tempo = h.tempo ? teksTempo(h.tempo) : '';
    return `<div id="hutang-${h.id}" class="px-4 py-3">
        <div class="flex items-start justify-between gap-3">
            <div class="min-w-0"><p class="text-sm font-semibold text-theme-text break-words">${esc(h.nama)}</p><p class="mt-0.5 text-xs text-theme-muted break-words">${jenis.label}, ${formatTgl(h.tanggal)}${h.keterangan ? `, ${esc(h.keterangan)}` : ''}</p></div>
            <div class="text-right shrink-0"><p class="text-sm font-bold text-theme-text whitespace-nowrap">${sisa ? formatRp(sisa) : 'Lunas'}</p>${sisa !== h.jumlah ? `<p class="text-xs text-theme-muted whitespace-nowrap">dari ${formatRp(h.jumlah)}</p>` : ''}</div>
        </div>
        ${sisa && bayaran.length ? `<div class="mt-2 h-2 rounded-full bg-theme-bg overflow-hidden" role="img" aria-label="Sudah dibayar ${Math.round((h.jumlah - sisa) / h.jumlah * 100)}%"><div class="batang h-full rounded-full bg-emerald-500" style="width: ${(h.jumlah - sisa) / h.jumlah * 100}%"></div></div>` : ''}
        ${sisa && tempo ? `<p class="mt-1 text-sm ${telat ? 'font-semibold text-rose-500' : 'text-theme-muted'}"><i class="ph ${telat ? 'ph-warning-circle' : 'ph-calendar'}"></i> ${tempo[0].toUpperCase() + tempo.slice(1)}</p>` : ''}
        ${h.bulkData?.length ? `<details class="text-sm"><summary class="min-h-[44px] flex items-center gap-1.5 font-semibold text-theme-accent cursor-pointer">Rincian nota (${h.bulkData.length}) <i class="ph ph-caret-down"></i></summary><div class="pb-2 space-y-2">${tampilNota(h.bulkData)}</div></details>` : ''}
        ${bayaran.length ? `<details class="text-sm"><summary class="min-h-[44px] flex items-center gap-1.5 font-semibold text-theme-accent cursor-pointer">Riwayat pembayaran (${bayaran.length}) <i class="ph ph-caret-down"></i></summary><div class="pb-2">${bayaran.map(m => `<div class="flex items-center gap-1 min-h-[44px]"><span class="flex-1 text-theme-muted">${formatTgl(m.date)}</span><span class="font-semibold text-theme-text">${formatRp(m.amount)}</span>${m.isArchived ? '' : tombolIkon(`window.deleteMutation('${m.id}')`, 'ph-trash', 'Hapus pembayaran')}</div>`).join('')}</div></details>` : ''}
        <div class="mt-2 flex items-center gap-1">
            ${sisa ? `<button type="button" onclick="window.bukaBayarHutang('${h.id}')" class="tombol-biasa">${jenis.tombol}</button>` : ''}
            <span class="flex ml-auto">${tombolIkon(`window.bukaHutang('${h.id}')`, 'ph-pencil-simple', 'Edit')}${tombolIkon(`window.hapusHutang('${h.id}')`, 'ph-trash', 'Hapus')}</span>
        </div>
    </div>`;
};

const renderHutang = () => {
    if(!mutasiSiap) { Object.keys(SISI_HUTANG).forEach(sisi => { document.getElementById(`${sisi}-list`).innerHTML = menungguKas(); }); return; }
    const urut = [...hutangData].sort((a, b) => (a.tempo || '9999').localeCompare(b.tempo || '9999') || a.tanggal.localeCompare(b.tanggal));
    Object.entries(SISI_HUTANG).forEach(([sisi, teks]) => {
        const milik = urut.filter(h => JENIS_HUTANG[h.jenis]?.sisi === sisi);
        const aktif = milik.filter(h => sisaHutang(h) > 0); const lunas = milik.filter(h => !sisaHutang(h)); const telat = aktif.filter(h => h.tempo && hariMenuju(h.tempo) < 0).length;
        document.getElementById(`${sisi}-total`).innerText = formatRp(aktif.reduce((tot, h) => tot + sisaHutang(h), 0));
        document.getElementById(`${sisi}-info`).innerText = aktif.length ? `${aktif.length} belum lunas${telat ? `, ${telat} lewat jatuh tempo` : ''}` : teks.info;
        document.getElementById(`${sisi}-list`).innerHTML = (aktif.map(barisHutang).join('') || kosong('ph-handshake', teks.kosong))
            + (lunas.length ? `<details><summary class="px-4 min-h-[48px] flex items-center gap-1.5 text-sm font-semibold text-theme-muted cursor-pointer">Sudah lunas (${lunas.length}) <i class="ph ph-caret-down"></i></summary><div class="divide-y divide-theme-border">${lunas.map(barisHutang).join('')}</div></details>` : '');
    });
    renderPerluDitangani();
};
// Dari Mutasi Kas ke catatan hutang atau piutangnya
window.lihatHutang = (id) => {
    const el = document.getElementById(`hutang-${id}`);
    if(!el) return showToast('Catatan hutang atau piutangnya sudah dihapus.', 'error');
    window.switchTab('hutang');
    const lunas = el.parentElement.closest('details'); if(lunas) lunas.open = true;
    el.scrollIntoView({ block: 'center' });
    el.classList.remove('sorot'); void el.offsetWidth; el.classList.add('sorot');
};

let hutangPakaiNota = false;
window.pilihIsianHutang = (nota) => {
    hutangPakaiNota = nota;
    document.getElementById('btn-ht-nominal').setAttribute('aria-pressed', !nota); document.getElementById('btn-ht-nota').setAttribute('aria-pressed', nota);
    document.getElementById('ht-nota').classList.toggle('hidden', !nota); document.getElementById('ht-jumlah-baris').classList.toggle('hidden', nota);
    document.getElementById('ht-jumlah').required = !nota;
    document.getElementById('hutang-kotak').classList.toggle('max-w-md', !nota); document.getElementById('hutang-kotak').classList.toggle('max-w-3xl', nota);
};
window.pilihJenisHutang = () => {
    const belanja = document.getElementById('ht-jenis').value === 'belanja';
    document.getElementById('ht-isian').classList.toggle('hidden', !belanja);
    window.pilihIsianHutang(belanja && hutangPakaiNota);
    const jenis = document.getElementById('ht-jenis').value; const { usaha: arah } = JENIS_HUTANG[jenis]; const sebutan = arah === 'income' ? 'pemasukan' : 'biaya';
    document.getElementById('ht-kategori-baris').classList.toggle('hidden', !arah);
    document.getElementById('ht-kategori').required = Boolean(arah);
    if(arah) {
        isiKategori('ht-kategori', document.getElementById('ht-kategori').value, arah);
        document.getElementById('ht-kategori-judul').innerText = `Kategori ${sebutan}`;
        document.getElementById('ht-kategori-info').innerText = document.getElementById('ht-tanggal').value < mulaiCatat ? `Tanggalnya sebelum ${formatTgl(mulaiCatat)}, jadi tidak dihitung sebagai ${sebutan}.`
            : `Dihitung sebagai ${sebutan} di tanggal itu. Saat dilunasi, hanya saldo kas yang berubah.${arah === 'income' && usaha.pos ? ' Penjualan yang sudah masuk Aurum jangan dicatat lagi di sini.' : ''}`;
    }
    document.getElementById('ht-kas-baris').classList.toggle('hidden', !JENIS_HUTANG[jenis].awal || Boolean(idDiedit));
    document.getElementById('ht-kas-teks').innerText = JENIS_HUTANG[jenis].kas || '';
};

window.bukaHutang = (id = '', sisi = 'hutang') => {
    if(kasBelumSiap()) return;
    const h = hutangData.find(x => x.id === id); idDiedit = id; if(h) sisi = JENIS_HUTANG[h.jenis].sisi;
    document.getElementById('hutang-form').reset();
    document.getElementById('hutang-modal-judul').innerText = `${h ? 'Edit' : 'Catat'} ${sisi}`;
    document.getElementById('ht-jenis').innerHTML = Object.entries(JENIS_HUTANG).filter(([, j]) => j.sisi === sisi).map(([kode, j]) => `<option value="${kode}">${j.pilihan}</option>`).join('');
    isiKategori('ht-kategori', h?.kategori, JENIS_HUTANG[h?.jenis]?.usaha);
    document.getElementById('ht-tanggal').value = h?.tanggal || getTodayYMD(); document.getElementById('ht-kas').checked = true;
    if(h) {
        document.getElementById('ht-jenis').value = h.jenis; document.getElementById('ht-nama').value = h.nama; document.getElementById('ht-ket').value = h.keterangan || '';
        document.getElementById('ht-jumlah').value = h.jumlah.toLocaleString('id-ID'); document.getElementById('ht-tempo').value = h.tempo || '';
    }
    notaHutang.isi(h?.bulkData); hutangPakaiNota = Boolean(h?.bulkData?.length);
    // Jumlah dan tanggal pinjaman atau kasbon terikat dengan catatan kas, jadi hanya bisa diubah dengan menghapus lalu mencatat ulang
    document.getElementById('ht-jenis').disabled = Boolean(h);
    const kunciJumlah = Boolean(h && JENIS_HUTANG[h.jenis].awal);
    ['ht-jumlah', 'ht-tanggal'].forEach(x => { document.getElementById(x).disabled = kunciJumlah; });
    document.getElementById('ht-kunci-info').classList.toggle('hidden', !kunciJumlah);
    window.pilihJenisHutang();
    window.openModal('hutang-modal');
};

const keteranganAwal = (h) => h.nama + (h.keterangan ? ` - ${h.keterangan}` : '');
pasangForm('hutang', async () => {
    const isi = (x) => document.getElementById(x).value;
    const jenis = isi('ht-jenis'); const aturan = JENIS_HUTANG[jenis];
    const data = { nama: isi('ht-nama').trim(), tempo: isi('ht-tempo'), keterangan: isi('ht-ket').trim(), kategori: aturan.usaha ? isi('ht-kategori') : '' };
    if(!data.nama) throw new Error('Nama belum diisi.');
    if(data.tempo && data.tempo < isi('ht-tanggal')) throw new Error('Jatuh tempo tidak boleh sebelum tanggalnya.');
    const pakaiNota = jenis === 'belanja' && hutangPakaiNota;
    if(!aturan.awal || !idDiedit) {
        if(jenis === 'belanja') data.bulkData = pakaiNota ? notaHutang.ambil() : [];
        Object.assign(data, { jumlah: pakaiNota ? totalNota(data.bulkData) : parseCurrencyStr(isi('ht-jumlah')), tanggal: isi('ht-tanggal') });
        if(!(data.jumlah > 0)) throw new Error('Jumlah harus lebih dari 0.');
    }
    if(idDiedit) {
        const lama = hutangData.find(x => x.id === idDiedit); if(!lama) throw new Error('Catatan ini sudah dihapus.');
        const dibayar = lama.jumlah - sisaHutang(lama);
        if(data.jumlah < dibayar) throw new Error(`Sudah dibayar ${formatRp(dibayar)}, jadi jumlahnya tidak boleh lebih kecil.`);
        await simpan(`Edit ${aturan.sisi}`, `${data.nama}${data.jumlah && data.jumlah !== lama.jumlah ? `, ${formatRp(lama.jumlah)} menjadi ${formatRp(data.jumlah)}` : ''}${data.tempo ? `, jatuh tempo ${formatTgl(data.tempo)}` : ''}`, batch => {
            batch.update(getPosDoc('finance_hutang', idDiedit), data);
            // Nama di catatan kasnya ikut berubah, kecuali yang sudah masuk tutup buku
            mutations.filter(m => m.hutangId === idDiedit && !m.isArchived).forEach(m => {
                const teks = m.hutangPeran === 'awal' ? keteranganAwal(data) : m.description.startsWith(lama.nama) ? data.nama + m.description.slice(lama.nama.length) : m.description;
                if(teks !== m.description) batch.update(getPosDoc('finance_mutations', m.id), { description: teks });
            });
        });
        return 'Perubahan tersimpan.';
    }
    data.jenis = jenis;
    const catatKas = aturan.awal && document.getElementById('ht-kas').checked;
    if(catatKas && data.tanggal < mulaiCatat) throw new Error(`Pencatatan kas dimulai ${formatTgl(mulaiCatat)}. Untuk catatan lama, hapus centang "${aturan.kas}".`);
    const ref = doc(getPosCol('finance_hutang'));
    await simpan(`Catat ${aturan.sisi}`, `${aturan.label}, ${data.nama}, ${formatRp(data.jumlah)}`, batch => {
        batch.set(ref, data);
        if(catatKas) batch.set(doc(getPosCol('finance_mutations')), {
            type: aturan.awal[0], category: aturan.awal[1], date: data.tanggal, amount: data.jumlah, description: keteranganAwal(data),
            hutangId: ref.id, hutangPeran: 'awal', createdAt: new Date().toISOString(), isDeleted: false, isArchived: false
        });
    });
    return 'Tersimpan.';
});

// Dibaca langsung dari database. Yang ada di layar bisa belum lengkap: belum selesai dimuat, atau tanggalnya sebelum tanggal mulai.
const catatanAwalHutang = async (h) => {
    const snap = await getDocs(query(getPosCol('finance_mutations'), where('hutangId', '==', h.id)));
    if(snap.metadata?.fromCache) throw new Error('Catatan kasnya tidak bisa diperiksa. Cek internet, lalu coba lagi.');
    const catatan = snap.docs.map(d => ({ id: d.id, ...d.data() })).filter(m => !m.isDeleted);
    const bayaran = catatan.filter(m => m.hutangPeran === 'bayar'); const lama = bayaran.find(m => m.date < mulaiCatat);
    if(lama) throw new Error(`Ada pembayaran ${formatTgl(lama.date)}, sebelum tanggal mulai pencatatan, jadi tidak tampil di sini. Catatan ini tidak bisa dihapus.`);
    if(bayaran.length) throw new Error(bayaran.reduce((tot, m) => tot + (parseFloat(m.amount) || 0), 0) < h.jumlah ? 'Sudah ada pembayarannya. Hapus dulu dari riwayat pembayarannya.' : 'Yang sudah lunas disimpan sebagai catatan.');
    if(catatan.some(m => m.isArchived)) throw new Error('Catatan kasnya sudah masuk tutup buku. Kembalikan arsipnya dari Library dulu.');
    return catatan;
};
let sedangHapusHutang = false;
window.hapusHutang = async (id) => {
    if (sedangHapusHutang) return;
    const h = hutangData.find(x => x.id === id); if(!h || kasBelumSiap()) return;
    const jenis = JENIS_HUTANG[h.jenis];
    sedangHapusHutang = true;
    try {
        const adaKas = (await catatanAwalHutang(h)).some(m => m.date >= mulaiCatat);
        window.showConfirmModal(`Hapus catatan ${h.nama}?`, `${jenis.label} ${formatRp(h.jumlah)} dihapus permanen.${adaKas ? ' Catatan kasnya ikut dihapus, jadi saldo kas kembali seperti sebelum dicatat.' : ''}`, async () => {
            const awal = await catatanAwalHutang(h);
            await simpan(`Hapus ${jenis.sisi}`, `${jenis.label}, ${h.nama}, ${formatRp(h.jumlah)}`, batch => {
                batch.delete(getPosDoc('finance_hutang', id));
                awal.forEach(m => batch.delete(getPosDoc('finance_mutations', m.id)));
            });
            showToast('Catatan dihapus.', 'success');
        }, 'Hapus');
    } catch(e) { console.error(e); showToast(e.message, 'error'); } finally { sedangHapusHutang = false; }
};

// ---------- Pembayaran tagihan dan hutang ----------
let dibayar = null;
const bukaBayar = (tujuan, judul, info, jumlah, bulan = []) => {
    dibayar = tujuan;
    document.getElementById('bayar-form').reset();
    document.getElementById('bayar-modal-judul').innerText = judul; document.getElementById('by-info').innerText = info;
    document.getElementById('by-bulan-baris').classList.toggle('hidden', !bulan.length);
    document.getElementById('by-bulan').innerHTML = bulan.map(b => `<option value="${b}">${namaBulan(b)}</option>`).join('');
    document.getElementById('by-jumlah').value = jumlah.toLocaleString('id-ID'); document.getElementById('by-tanggal').value = getTodayYMD();
    window.openModal('bayar-modal');
};
window.bukaBayarTagihan = (id) => {
    const t = tagihanData.find(x => x.id === id); if(!t || kasBelumSiap()) return;
    const { tunggu, berikut } = bulanTagihan(t);
    bukaBayar({ tagihanId: id }, `Bayar ${t.nama}`, `Mengurangi saldo kas dan masuk kategori ${namaKategori(t.kategori)}.`, t.jumlah, tunggu.length ? tunggu : [berikut]);
};
window.bukaBayarHutang = (id) => {
    const h = hutangData.find(x => x.id === id); if(!h || kasBelumSiap()) return;
    const masuk = JENIS_HUTANG[h.jenis].sisi === 'piutang';
    bukaBayar({ hutangId: id }, `${masuk ? 'Terima dari' : 'Bayar'} ${h.nama}`, `Sisa ${formatRp(sisaHutang(h))}. Boleh dicicil, ubah saja jumlahnya. Saldo kas ${masuk ? 'bertambah' : 'berkurang'}.`, sisaHutang(h));
};

pasangForm('bayar', async () => {
    const amount = parseCurrencyStr(document.getElementById('by-jumlah').value); const ket = document.getElementById('by-ket').value.trim();
    const data = { date: document.getElementById('by-tanggal').value, amount, createdAt: new Date().toISOString(), isDeleted: false, isArchived: false };
    if(!(amount > 0)) throw new Error('Jumlah harus lebih dari 0.');
    cekTanggal(data.date);
    if(!mutasiSiap) throw new Error('Data kas belum selesai dimuat. Coba lagi sebentar.');
    if(dibayar.tagihanId) {
        const t = tagihanData.find(x => x.id === dibayar.tagihanId); if(!t) throw new Error('Tagihan ini sudah dihapus.');
        const bulan = document.getElementById('by-bulan').value;
        if(mutations.some(m => m.tagihanId === t.id && m.tagihanBulan === bulan)) throw new Error(`${t.nama} ${namaBulan(bulan)} sudah dibayar.`);
        Object.assign(data, { type: 'expense', category: t.kategori, description: `${t.nama} ${namaBulan(bulan)}${ket ? ` - ${ket}` : ''}`, tagihanId: t.id, tagihanBulan: bulan });
    } else {
        const h = hutangData.find(x => x.id === dibayar.hutangId); if(!h) throw new Error('Catatan ini sudah dihapus.');
        if(amount > sisaHutang(h)) throw new Error(`Sisanya hanya ${formatRp(sisaHutang(h))}.`);
        const [type, category] = JENIS_HUTANG[h.jenis].bayar;
        Object.assign(data, { type, category, description: h.nama + (ket ? ` - ${ket}` : ''), hutangId: h.id, hutangPeran: 'bayar' });
    }
    await simpan(dibayar.tagihanId ? 'Bayar tagihan' : data.type === 'income' ? 'Terima piutang' : 'Bayar hutang', ringkas(data), batch => batch.set(doc(getPosCol('finance_mutations')), data));
    return 'Pembayaran tercatat di kas.';
});

// ---------- Yang perlu ditangani, di Dashboard ----------
const renderPerluDitangani = () => {
    if(!mutasiSiap || !pengaturanSiap) return;
    const daftar = []; const tambah = (ikon, judul, info, tombol, aksi, tempo = '') => daftar.push({ ikon, judul, info: info.replaceAll('Rp ', 'Rp\u00a0'), tombol, aksi, tempo, telat: tempo !== '' && hariMenuju(tempo) < 0 });
    if(!mulaiDiatur) tambah('ph-flag', 'Atur awal pencatatan', 'Isi tanggal mulai, saldo kas, dan saldo brankas.', 'Atur', "window.switchTab('kategori')");
    if(pendingDeposits.length) tambah('ph-download-simple', `${pendingDeposits.length} setoran belum diterima`, formatRp(pendingDeposits.reduce((tot, d) => tot + d.amount, 0)), 'Lihat', "window.openModal('pending-deposits-modal')");
    tagihanData.forEach(t => {
        const bulan = bulanTagihan(t).tunggu[0]; if(!bulan) return;
        const tempo = tempoTagihan(t, bulan); if(hariMenuju(tempo) > 7) return;
        tambah('ph-calendar', `${t.nama}, ${teksTempo(tempo)}`, formatRp(t.jumlah), 'Bayar', `window.bukaBayarTagihan('${t.id}')`, tempo);
    });
    hutangData.filter(h => h.tempo && sisaHutang(h) > 0 && hariMenuju(h.tempo) <= 7).forEach(h =>
        tambah('ph-handshake', `${h.nama}, ${teksTempo(h.tempo)}`, `${JENIS_HUTANG[h.jenis].label}, sisa ${formatRp(sisaHutang(h))}`, JENIS_HUTANG[h.jenis].tombol, `window.bukaBayarHutang('${h.id}')`, h.tempo));
    daftar.sort((a, b) => a.tempo.localeCompare(b.tempo));
    document.getElementById('perlu-ditangani').classList.toggle('hidden', !daftar.length);
    document.getElementById('perlu-list').innerHTML = daftar.map(d => `
        <div class="flex items-center gap-3 px-4 py-2.5">
            <i class="ph ${d.ikon} text-xl shrink-0 ${d.telat ? 'text-rose-500' : 'text-theme-muted'}"></i>
            <div class="flex-1 min-w-0"><p class="text-sm font-semibold break-words ${d.telat ? 'text-rose-500' : 'text-theme-text'}">${esc(d.judul)}</p><p class="text-xs text-theme-muted">${esc(d.info)}</p></div>
            <button type="button" onclick="${d.aksi}" class="tombol-biasa shrink-0">${d.tombol}</button>
        </div>`).join('');
};

// ---------- Riwayat perubahan ----------
// Dibaca hanya saat halamannya dibuka, supaya hemat jatah baca harian
window.muatRiwayat = async () => {
    const wadah = document.getElementById('riwayat-list');
    wadah.innerHTML = kosong('ph-clock-counter-clockwise', 'Memuat riwayat...');
    try {
        const snap = await getDocs(query(getPosCol('finance_log'), orderBy('waktu', 'desc'), limit(100)));
        wadah.innerHTML = snap.docs.map(d => d.data()).map(r => `
            <div class="px-4 py-3">
                <p class="text-sm font-semibold text-theme-text">${esc(r.aksi)}</p>
                ${r.rincian ? `<p class="mt-0.5 text-sm text-theme-text break-words">${esc(r.rincian)}</p>` : ''}
                <p class="mt-0.5 text-xs text-theme-muted">${new Date(r.waktu).toLocaleString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}, oleh ${esc(r.siapa)}</p>
            </div>`).join('') || kosong('ph-clock-counter-clockwise', 'Perubahan data akan tercatat di sini.');
    } catch(e) { console.error(e); wadah.innerHTML = kosong('ph-wifi-slash', 'Riwayat gagal dimuat. Cek internet, lalu tekan Muat ulang.'); }
};

// Omset dan biaya per hari atau per bulan, dipakai Dashboard dan laporan tutup buku
const grafikUsaha = (idKanvas, labels, masuk, biaya, namaMasuk = 'Uang masuk usaha') => {
    const kanvas = document.getElementById(idKanvas); const { teks: textColor, garis: gridColor, hijau, merah } = warnaGrafik();
    Chart.getChart(kanvas)?.destroy();
    new Chart(kanvas.getContext('2d'), {
        type: 'line',
        data: { labels, datasets: [ { label: namaMasuk, data: masuk, borderColor: hijau, backgroundColor: hijau, borderWidth: 2, tension: 0.2, pointRadius: 2 }, { label: 'Biaya', data: biaya, borderColor: merah, backgroundColor: merah, borderWidth: 2, borderDash: [5, 5], tension: 0.2, pointRadius: 2 } ] },
        options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: 'top', labels: { color: textColor, font: { size: 12, family: 'Plus Jakarta Sans' } } } }, scales: { y: { beginAtZero: true, grid: { color: gridColor }, ticks: { color: textColor, callback: function(val) { if(val >= 1000000) return (val/1000000).toFixed(1).replace('.0','') + 'Jt'; if(val >= 1000) return (val/1000) + 'Rb'; return val; } } }, x: { grid: { display: false }, ticks: { color: textColor } } } }
    });
};

const rentangDash = (periode) => {
    const hari = getTodayYMD(); const [y, m, d] = hari.split('-').map(Number);
    const ymd = (...t) => new Date(Date.UTC(...t)).toISOString().split('T')[0];
    if(periode === '7') return [ymd(y, m - 1, d - 6), hari];
    if(periode === 'bulan') return [ymd(y, m - 1, 1), hari];
    return [ymd(y, m - 2, 1), ymd(y, m - 1, 0)]; // Bulan lalu
};
window.setPeriodeDash = (periode) => {
    const [sd, ed] = rentangDash(periode);
    document.getElementById('dash-start').value = sd; document.getElementById('dash-end').value = ed;
    window.applyDashboardFilter();
};

window.applyDashboardFilter = () => {
    let sd = document.getElementById('dash-start').value; let ed = document.getElementById('dash-end').value;
    if(!sd || !ed) { [sd, ed] = rentangDash('7'); document.getElementById('dash-start').value = sd; document.getElementById('dash-end').value = ed; }
    if(sd > ed) { [sd, ed] = [ed, sd]; document.getElementById('dash-start').value = sd; document.getElementById('dash-end').value = ed; }
    document.querySelectorAll('[data-periode]').forEach(b => b.setAttribute('aria-pressed', rentangDash(b.dataset.periode).join() === [sd, ed].join()));

    const dates = [];
    for (let t = sd; t <= ed; t = geserHari(t, 1)) dates.push(t);

    const labels = []; const incomeData = []; const expenseData = []; const hasil = hitungUsaha(sd, ed);

    dates.forEach(dStr => {
        const parts = dStr.split('-'); labels.push(parts[2] + '/' + parts[1]);
        const hari = hitungUsaha(dStr, dStr);
        incomeData.push(hari.totalMasuk); expenseData.push(hari.totalBiaya);
    });

    angkaNaik('dash-tot-in', hasil.totalMasuk);
    angkaNaik('dash-tot-out', hasil.totalBiaya);
    angkaNaik('dash-net', hasil.laba);
    document.getElementById('dash-out-info').innerText = infoTempo(hasil);
    document.getElementById('dash-luar').classList.toggle('hidden', !hasil.luarMasuk && !hasil.luarKeluar);
    document.getElementById('dash-luar-info').innerText = `Masuk ${formatRp(hasil.luarMasuk)}, keluar ${formatRp(hasil.luarKeluar)}`.replaceAll('Rp ', 'Rp\u00a0');

    document.getElementById('dash-category-details').innerHTML = !mutasiSiap ? rangkaDaftar(4) : (daftarKategori(hasil.biaya, hasil.totalBiaya) || kosong('ph-receipt', 'Belum ada biaya di periode ini.'));

    grafikUsaha('chart-income', labels, incomeData, expenseData);
};

const showLoading = (msg) => {
    const ls = document.getElementById('loading-screen');
    ls.querySelector('p').innerText = msg;
    ls.classList.remove('opacity-0', 'pointer-events-none');
};
const hideLoading = () => {
    const ls = document.getElementById('loading-screen');
    ls.classList.add('opacity-0'); setTimeout(() => ls.classList.add('pointer-events-none'), 500);
};

// Satu baris per barang, supaya bisa disaring dan dijumlah di Excel
const lembarNota = (workbook, nota) => {
    if(!nota.length) return;
    const sheet = workbook.addWorksheet('Rincian Nota', { views: [{ state: 'frozen', ySplit: 1 }] });
    sheet.columns = [['Tanggal', 13], ['Nota', 32], ['Kategori', 22], ['Barang', 28], ['Jumlah', 10], ['Satuan', 10], ['Harga satuan', 16], ['Total', 18]].map(([header, width]) => ({ header, width }));
    sheet.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
    sheet.getRow(1).eachCell(cell => { cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF059669' } }; });
    nota.forEach(n => n.barang.forEach(b => {
        const total = parseFloat(b.price) || 0;
        sheet.addRow([formatTgl(n.tanggal), n.judul || '-', namaKategori(n.kategori), b.name, b.qty || null, b.satuan || '', b.qty ? total / b.qty : null, total]);
    }));
    sheet.getColumn(5).numFmt = '#,##0.###'; [7, 8].forEach(k => { sheet.getColumn(k).numFmt = '"Rp "#,##0'; });
    sheet.autoFilter = 'A1:H1';
};
// daftar = transaksi yang ada di laporannya, supaya kedua lembar cocok
const notaPeriode = (sd, ed, daftar) => semuaNota(daftar).filter(n => n.tanggal >= sd && n.tanggal <= ed);

// Satu berkas Excel untuk tutup buku yang belum dan sudah disimpan
const unduhLaporan = async ({ laporan: l, daftar, judul, catatan, berkas }) => {
    showLoading("Membuat file Excel...");
    try {
        const workbook = new ExcelJS.Workbook(); const rupiah = '"Rp "#,##0;[Red]-"Rp "#,##0'; const warna = (argb) => ({ type: 'pattern', pattern: 'solid', fgColor: { argb } });
        const kepala = (row) => { row.font = { bold: true, color: { argb: 'FFFFFFFF' } }; row.eachCell(cell => { cell.fill = warna('FF059669'); }); };

        const sheet = workbook.addWorksheet('Ringkasan'); sheet.columns = [{ width: 46 }, { width: 20 }, { width: 16 }, { width: 20 }];
        sheet.addRow([`${judul.toUpperCase()} - ${usaha.nama.toUpperCase()}`]).font = { size: 14, bold: true };
        sheet.addRow([`Periode: ${namaPeriode(l.sd, l.ed)}`]).font = { italic: true };
        if(l.lalu) sheet.addRow([`Dibandingkan dengan: ${namaPeriode(l.lalu.sd, l.lalu.ed)}`]).font = { italic: true };
        const bagian = (...kolom) => { sheet.addRow([]); kepala(sheet.addRow(kolom)); };
        const baris = (nama, nilai, persen = null, lalu = null, tebal = false) => { const r = sheet.addRow([nama, nilai, persen, lalu]); [2, 4].forEach(k => { r.getCell(k).numFmt = rupiah; }); r.getCell(3).numFmt = '0%'; if(tebal) r.font = { bold: true }; };
        const bagi = (n) => l.totalMasuk > 0 ? n / l.totalMasuk : null;
        const grup = (isi, lalu) => [...new Set([...Object.keys(isi), ...Object.keys(lalu || {})])].sort((a, b) => (isi[b] || 0) - (isi[a] || 0)).forEach(n => baris(namaKategori(n), isi[n] || 0, bagi(isi[n] || 0), lalu ? lalu[n] || 0 : null));

        bagian('OMSET', 'Nilai', 'Dari omset', l.lalu ? 'Periode lalu' : ''); grup(l.masuk, l.lalu?.masuk); baris('Total omset', l.totalMasuk, bagi(l.totalMasuk), l.lalu?.totalMasuk ?? null, true);
        bagian('BIAYA', 'Nilai', 'Dari omset', l.lalu ? 'Periode lalu' : ''); grup(l.biaya, l.lalu?.biaya); baris('Total biaya', l.totalBiaya, bagi(l.totalBiaya), l.lalu?.totalBiaya ?? null, true);
        sheet.addRow([]); baris(l.laba < 0 ? 'RUGI' : 'LABA', l.laba, bagi(l.laba), l.lalu?.laba ?? null, true);
        bagian('DARI LABA KE UANG KAS', 'Nilai'); barisKas(l).forEach(([n, x]) => baris(n, x)); baris('Kas akhir menurut catatan', l.kasAkhir, null, null, true);
        if(l.kasFisik !== null) { baris('Uang kas yang dihitung', l.kasFisik); baris('Selisih', l.kasFisik - l.kasAkhir, null, null, true); }
        baris('Saldo brankas awal periode', l.brankasAwal); baris('Saldo brankas akhir periode', l.brankasAkhir);
        [['HUTANG BELUM LUNAS', l.hutang], ['PIUTANG BELUM LUNAS', l.piutang]].forEach(([nama, s]) => {
            bagian(nama, 'Sisa', 'Jatuh tempo'); s.daftar.forEach(h => { baris(`${h.nama} (${h.jenis})`, h.sisa); sheet.lastRow.getCell(3).value = h.tempo ? formatTgl(h.tempo) : '-'; });
            if(s.jumlah > s.daftar.length) baris(`${s.jumlah - s.daftar.length} lainnya`, s.total - s.daftar.reduce((t, h) => t + h.sisa, 0)); baris('Total', s.total, null, null, true);
        });
        const tulis = (nama, isi) => { if(!isi?.length) return; bagian(nama); isi.forEach(t => { const r = sheet.addRow([t]); sheet.mergeCells(`A${r.number}:D${r.number}`); r.getCell(1).alignment = { wrapText: true, vertical: 'top' }; r.height = 15 * Math.ceil(t.length / 95); }); };
        tulis('YANG PERLU DIPERHATIKAN', sorotanLaporan(l)); tulis('CATATAN', catatan);

        const urut = [...daftar].sort((a, b) => a.date.localeCompare(b.date)); const kas = workbook.addWorksheet('Transaksi Kas', { views: [{ state: 'frozen', ySplit: 1 }] });
        kas.columns = [['Tanggal', 13], ['Jenis', 16], ['Kategori', 24], ['Keterangan', 44], ['Masuk', 18], ['Keluar', 18]].map(([header, width]) => ({ header, width })); kepala(kas.getRow(1));
        urut.forEach(m => { const masuk = m.type === 'income'; const n = parseFloat(m.amount) || 0;
            kas.addRow([formatTgl(m.date), bukanUsaha(m) ? 'Bukan omset' : !masuk ? 'Biaya' : aturanLaba(m.category, 'income') === 'potong' ? 'Pengurang biaya' : 'Omset', namaKategori(kategoriTampil(m)), m.description || '-', masuk ? n : null, masuk ? null : n]); });
        [5, 6].forEach(k => { kas.getColumn(k).numFmt = rupiah; }); kas.autoFilter = 'A1:F1';

        if(l.barang.length) {
            const barang = workbook.addWorksheet('Barang'); barang.columns = [{ width: 30 }, ...Array(6).fill({ width: 18 })];
            kepala(barang.addRow(['Belanja terbesar', 'Jumlah', 'Satuan', 'Harga rata-rata', 'Total']));
            l.barang.forEach(b => { const r = barang.addRow([b.nama, b.qty || null, b.satuan, b.qty ? b.total / b.qty : null, b.total]); r.getCell(2).numFmt = '#,##0.###'; [4, 5].forEach(k => { r.getCell(k).numFmt = rupiah; }); });
            if(l.harga.length) {
                barang.addRow([]); kepala(barang.addRow(['Harga yang naik', 'Satuan', 'Harga awal', 'Harga terakhir', 'Naik', 'Tambahan biaya']));
                l.harga.forEach(h => { const r = barang.addRow([h.nama, h.satuan, h.dari, h.jadi, h.persen / 100, h.tambahan]); [3, 4, 6].forEach(k => { r.getCell(k).numFmt = rupiah; }); r.getCell(5).numFmt = '0%'; });
            }
        }
        lembarNota(workbook, notaPeriode(l.sd, l.ed, urut));

        const url = window.URL.createObjectURL(new Blob([await workbook.xlsx.writeBuffer()], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
        const anchor = document.createElement('a'); anchor.href = url; anchor.download = `${berkas}_${l.sd}_sd_${l.ed}.xlsx`.replace(/[^\w.-]+/g, '_');
        document.body.appendChild(anchor); anchor.click(); document.body.removeChild(anchor); window.URL.revokeObjectURL(url);
        hideLoading(); showToast("Laporan Excel berhasil diunduh!", "success");
    } catch (err) { hideLoading(); console.error(err); showToast("Gagal membuat file Excel.", "error"); }
};
window.downloadLaporanExcel = () => {
    if(!window.tempArsipData) return showToast("Tekan Hitung dulu.", "error");
    const { laporan } = window.tempArsipData;
    return unduhLaporan({ laporan, daftar: mutations.filter(m => m.date >= laporan.sd && m.date <= laporan.ed), judul: 'Laporan tutup buku', catatan: window.tempTbNotes, berkas: `Laporan_${usaha.nama}` });
};
window.downloadLibraryExcel = () => {
    const a = window.currentLibraryArchive; if(!a) return showToast("Data arsip belum termuat!", "error");
    return unduhLaporan({ laporan: laporanArsip(a), daftar: window.currentLibraryMuts, judul: a.name, catatan: a.notes, berkas: `${usaha.nama}_${a.name}` });
};

window.onload = () => { initAuth(); window.switchTab('dashboard'); };