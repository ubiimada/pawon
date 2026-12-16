import { auth, db, onAuthStateChanged, signInWithEmailAndPassword, sendPasswordResetEmail, signOut, onSnapshot, getPosCol, getPosDoc, updateDoc, addDoc, deleteDoc, getDoc, setDoc } from './firebase-db.js?v=28abbad1';
// Tambahan library Firestore untuk fitur Filter (Query) dan Tarik Data Manual (getDocs)
import { query, where, getDocs, doc, writeBatch } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";

let isAuthReady = false;

let tbChartInc = null, tbChartExp = null;
let dashChartInc = null;
let libChartInc = null, libChartExp = null;

let categories = [], mutations = [], trashMutations = [];
let pendingDeposits = [];
let windowAllCloseRegisters = [];
let brankasData = [], archivesData = [];

let expenseMode = 'single';
let bulkItems = [{ name: '', price: '' }];
let currentTheme = 'terang';

window.tempTbNotes = [];

// Helper Format Titik Ribuan
const formatRp = (num) => { const n = parseFloat(num) || 0; return (n < 0 ? "−" : "") + "Rp " + Math.abs(n).toLocaleString('id-ID'); };

// Nama dan keterangan diketik bebas, jadi harus diamankan sebelum masuk ke HTML
const esc = (teks) => String(teks ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const formatTgl = (ymd) => ymd ? ymd.split('-').reverse().join('/') : '-';
const formatJam = (iso) => { if(!iso) return ''; const d = new Date(iso); return `${d.getHours().toString().padStart(2,'0')}:${d.getMinutes().toString().padStart(2,'0')}`; };
const kategoriDari = (nama) => categories.find(c => c.name === nama);
const warnaKategori = (nama) => kategoriDari(nama)?.color || '#64748b';

// Kategori yang sudah dihapus tetap bisa dipilih saat data lama diedit
const pilihOpsi = (select, nilai) => {
    if(nilai && ![...select.options].some(o => o.value === nilai)) select.add(new Option(nilai, nilai));
    select.value = nilai;
};

// Catatan brankas lama memakai jenis 'in_ext', jadi selain pencairan dihitung uang masuk
const hitungSaldoBrankas = () => brankasData.reduce((tot, b) => tot + (b.type === 'out_to_kas' ? -1 : 1) * (parseFloat(b.amount) || 0), 0);

const tombolIkon = (aksi, ikon, label) => `<button type="button" onclick="${aksi}" class="w-11 h-11 rounded-xl flex items-center justify-center text-theme-muted hover:bg-theme-bg hover:text-theme-text transition-colors" title="${label}" aria-label="${label}"><i class="ph ${ikon} text-lg"></i></button>`;

const kosong = (ikon, pesan) => `<div class="py-12 px-4 text-center text-theme-muted"><i class="ph ${ikon} text-4xl"></i><p class="mt-2 text-sm">${pesan}</p></div>`;

// Satu bentuk baris untuk mutasi, brankas, sampah, dan isi arsip
const barisData = ({ ikon, warna, judul, label, waktu, nominal, masuk, aksi = '', bawah = '' }) => `
    <div class="px-4 py-3">
        <div class="flex items-start gap-3">
            <span class="w-9 h-9 rounded-xl flex items-center justify-center text-white shrink-0" style="background-color: ${warna}"><i class="ph ${ikon} text-lg"></i></span>
            <div class="flex-1 min-w-0">
                <p class="text-sm font-semibold text-theme-text break-words">${esc(judul) || '-'}</p>
                <p class="mt-0.5 text-xs text-theme-muted">${esc(label)} · ${waktu}</p>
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
    timerToast = setTimeout(() => { t.classList.add('opacity-0', 'pointer-events-none'); timerToast = setTimeout(() => t.classList.add('hidden'), 200); }, gagal ? 5000 : 3500);
};

window.openModal = (id) => {
    const modal = document.getElementById(id);
    modal.classList.remove('hidden');

    // Pastikan tiga class flexbox penengah (centering) ini selalu aktif
    modal.classList.add('flex', 'justify-center', 'items-center');
};
window.closeModal = (id) => {
    document.getElementById(id).classList.add('hidden');
    document.getElementById(id).classList.remove('flex');
};
window.toggleMobileMenu = () => document.getElementById('mobile-menu').classList.toggle('hidden');

// Melipat (Collapse) Sidebar
window.isSidebarCollapsed = false;
window.toggleSidebar = () => {
    const sidebar = document.getElementById('sidebar');
    const icon = document.getElementById('sidebar-icon');
    const brand = document.getElementById('sidebar-brand');
    const texts = document.querySelectorAll('.sidebar-text');

    window.isSidebarCollapsed = !window.isSidebarCollapsed;

    if(window.isSidebarCollapsed) {
        // Mode Ramping (Icon saja)
        sidebar.classList.remove('lg:w-64');
        sidebar.classList.add('lg:w-20');
        icon.classList.remove('ph-caret-left');
        icon.classList.add('ph-caret-right');
        brand.classList.remove('lg:block');
        texts.forEach(t => t.classList.remove('lg:block'));
    } else {
        // Mode Lebar (Teks lengkap)
        sidebar.classList.remove('lg:w-20');
        sidebar.classList.add('lg:w-64');
        icon.classList.remove('ph-caret-right');
        icon.classList.add('ph-caret-left');
        brand.classList.add('lg:block');
        texts.forEach(t => t.classList.add('lg:block'));
    }
};

// Tema tersimpan di perangkat ini
const TEMA = { terang: 'Terang', gelap: 'Gelap', pink: 'Pink' };
const pasangTema = (tema) => {
    currentTheme = TEMA[tema] ? tema : 'terang';
    document.documentElement.classList.remove('tema-gelap', 'tema-pink');
    if(currentTheme !== 'terang') document.documentElement.classList.add('tema-' + currentTheme);
    document.querySelectorAll('.nama-tema').forEach(el => el.innerText = `Tema: ${TEMA[currentTheme]}`);
};
pasangTema(localStorage.getItem('temaFinance'));

window.toggleTheme = () => {
    const daftar = Object.keys(TEMA);
    pasangTema(daftar[(daftar.indexOf(currentTheme) + 1) % daftar.length]);
    localStorage.setItem('temaFinance', currentTheme);
    window.applyDashboardFilter();
    if(!document.getElementById('tb-result-container').classList.contains('hidden')) window.generateTutupBuku();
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
    return { teks: `rgb(${gaya.getPropertyValue('--muted')})`, garis: `rgb(${gaya.getPropertyValue('--border')})` };
};
const legendaGrafik = () => ({ position: innerWidth < 640 ? 'bottom' : 'right', labels: { color: warnaGrafik().teks, boxWidth: 12, boxHeight: 12, font: { size: 12, family: 'Plus Jakarta Sans' } } });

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
        await setDoc(ref, { brankas_pin: baru }, { merge: true });
        document.getElementById('form-pin').reset();
        document.getElementById('pin-bawaan').classList.add('hidden');
        showToast('PIN brankas diganti.', 'success');
    } catch(err) { console.error(err); showToast('PIN gagal diganti. Cek internet, lalu coba lagi.', 'error'); }
    finally { btn.disabled = false; }
};

const JUDUL_HALAMAN = { dashboard: 'Dashboard', mutasi: 'Mutasi Kas', brankas: 'Brankas', arsip: 'Tutup Buku', library: 'Library', kategori: 'Pengaturan', sampah: 'Sampah' };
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

window.loginManager = async (event) => {
    event.preventDefault();
    const tombol = document.getElementById('login-submit');
    tombol.disabled = true;
    try {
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
        if (!user && isAuthReady) return location.reload();
        if (!user) { tampilkanLogin(pesanLogin); pesanLogin = ''; return; }
        // Sisa sesi anonim dari versi lama
        if (user.isAnonymous) return signOut(auth);

        try {
            const snap = await getDoc(getPosDoc('staff', user.uid));
            const staf = snap.exists() ? snap.data() : null;
            if (!staf || staf.aktif !== true || staf.role !== 'admin') {
                pesanLogin = 'Akun ini tidak punya akses ke Finance.';
                return signOut(auth);
            }
        } catch (err) {
            console.error(err);
            return tampilkanLogin('Akun tidak bisa diperiksa. Cek internet, lalu muat ulang halaman.');
        }
        isAuthReady = true;
        document.getElementById('login-screen').classList.add('hidden');
        muatData();
    });
}

const gagalMuat = (err) => { console.error(err); showToast('Sebagian data gagal dimuat. Cek internet, lalu muat ulang halaman.', 'error'); };

function muatData() {
    try {

        onSnapshot(getPosCol('finance_categories'), (snap) => {
            categories = [];
            let sysNames = ['Setoran', 'Pindah ke Brankas', 'Cairkan dari Brankas'];
            const sysColors = { 'Setoran': '#10b981', 'Pindah ke Brankas': '#f59e0b', 'Cairkan dari Brankas': '#3b82f6' };
            const sysIcons = { 'Setoran': 'ph-download-simple', 'Pindah ke Brankas': 'ph-vault', 'Cairkan dari Brankas': 'ph-upload-simple' };

            snap.forEach(d => { const data = d.data(); if(!sysNames.includes(data.name)) categories.push({ id: d.id, ...data }); });
            sysNames.forEach(name => categories.push({
                id: 'sys_'+name, name: name,
                type: name==='Setoran'||name==='Cairkan dari Brankas'?'income':'expense',
                color: sysColors[name] || '#64748b',
                icon: sysIcons[name] || 'ph-tag', // Setel ikon sistem otomatis
                isSystem: true
            }));
            renderCategories(); updateCategoryDropdowns();
        }, gagalMuat);

        // Menarik data mutasi (Filter dilonggarkan agar data lama yang belum punya label arsip tetap muncul)
        onSnapshot(getPosCol('finance_mutations'), (snap) => {
            mutations = []; trashMutations = []; const nowTime = new Date().getTime();
            snap.forEach(d => {
                const data = d.data();
                if(data.isDeleted) {
                    const delTime = new Date(data.deletedAt).getTime(); const diffDays = (nowTime - delTime) / (1000 * 3600 * 24);
                    if(diffDays > 2) deleteDoc(getPosDoc("finance_mutations", d.id));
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
                return new Date(b.createdAt) - new Date(a.createdAt);
            });
            trashMutations.sort((a, b) => new Date(b.deletedAt) - new Date(a.deletedAt));

            calculateTotalKas(); window.applyDashboardFilter(); window.filterMutasiTables(); renderTrashTable();
            if(!document.getElementById('tab-library').classList.contains('hidden')) renderArchives();
            if(!document.getElementById('tb-result-container').classList.contains('hidden')) window.generateTutupBuku(); // Angka tutup buku ikut transaksi terbaru
            processPendingDeposits();
            window.checkPosRevisions();
            if(document.getElementById('loading-screen')) document.getElementById('loading-screen').classList.add('opacity-0', 'pointer-events-none');
        }, gagalMuat);

        onSnapshot(getPosCol('finance_brankas'), (snap) => {
            brankasData = [];
            snap.forEach(d => { brankasData.push({ id: d.id, ...d.data() }); });
            brankasData.sort((a, b) => new Date(b.date) - new Date(a.date) || new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
            renderBrankas();
        }, gagalMuat);

        onSnapshot(getPosCol('finance_archives'), (snap) => {
            archivesData = [];
            snap.forEach(d => { archivesData.push({ id: d.id, ...d.data() }); });
            archivesData.sort((a, b) => b.timestamp - a.timestamp);
            renderArchives();
            calculateTotalKas();
        }, gagalMuat);

        onSnapshot(getPosCol('close_registers'), (snap) => {
            pendingDeposits = pendingDeposits.filter(p => p.source === 'raw_transactions'); windowAllCloseRegisters = [];
            snap.forEach(d => {
                const data = d.data();
                windowAllCloseRegisters.push({ id: d.id, ...data });
                // Catatan yang hanya berisi angsulan dari manager bukan setoran
                if(data.finance_status !== 'confirmed' && data.setoranCashReal !== undefined) {
                    pendingDeposits.push({
                        id: d.id, date: data.tanggal || '', time: data.waktu ? data.waktu.split(' ')[1] : '',
                        cashierName: data.kasir || 'Kasir', amount: data.setoranCashReal || 0, source: 'close_registers', cash: data.penjualanCash, transfer: data.penjualanTf
                    });
                }
            });
            processPendingDeposits();
            window.checkPosRevisions();
        }, gagalMuat);

        setTimeout(() => {
            if(document.getElementById('loading-screen')) {
                document.getElementById('loading-screen').classList.add('opacity-0');
                setTimeout(() => { if(document.getElementById('loading-screen')) document.getElementById('loading-screen').classList.add('pointer-events-none'); }, 500);
            }
        }, 3000);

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

    document.getElementById('total-kas-display').innerText = formatRp(total);
    document.getElementById('dash-real-kas').innerText = formatRp(total);
};

const setoranDipilih = new Set();

const processPendingDeposits = () => {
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
                <input type="checkbox" class="w-5 h-5 shrink-0 accent-[#047857]" ${setoranDipilih.has(d.id) ? 'checked' : ''} onchange="window.pilihSetoran('${d.id}', this.checked)">
                <span class="min-w-0">
                    <span class="block text-sm font-semibold text-theme-text">${formatTgl(d.date)}</span>
                    <span class="block text-xs text-theme-muted break-words">${esc(d.cashierName)}${d.time ? ' · ' + esc(d.time) : ''}</span>
                    ${kembar(d) ? `<span class="block mt-0.5 text-xs font-semibold text-amber-500"><i class="ph ph-warning"></i> Ada setoran lain di tanggal ini</span>` : ''}
                </span>
            </label>
            <span class="text-sm font-bold text-theme-text whitespace-nowrap">${formatRp(d.amount)}</span>
            <button type="button" onclick="window.openConfirmDeposit('${d.id}')" class="h-11 px-4 rounded-xl text-sm font-bold bg-emerald-500 text-white">Terima</button>
        </div>`).join('') : kosong('ph-check-circle', 'Tutup buku dari kasir akan muncul di sini.');
    perbaruiSetoranDipilih();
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
        amount: diterima, posNominal: d.amount, sourceId: d.id,
        description: keterangan, createdAt: sekarang, isDeleted: false, isArchived: false
    });
};
const setoranSelesai = (daftar) => {
    const raw = daftar.filter(d => d.source === 'raw_transactions').map(d => d.id);
    pendingDeposits = pendingDeposits.filter(p => !raw.includes(p.id)); processPendingDeposits();
};

window.terimaSetoranDipilih = () => {
    const daftar = pendingDeposits.filter(d => setoranDipilih.has(d.id));
    if(!daftar.length) return;
    window.showConfirmModal(`Terima ${daftar.length} setoran?`, `Total ${formatRp(daftar.reduce((tot, d) => tot + d.amount, 0))} masuk ke saldo kas sesuai angka tutup buku. Kalau ada uang yang selisih, terima setoran itu satu per satu.`, async () => {
        const batch = writeBatch(db);
        daftar.forEach(d => catatSetoran(batch, d, d.amount));
        await batch.commit();
        setoranSelesai(daftar);
        showToast(`${daftar.length} setoran diterima.`, 'success');
    }, 'Terima semua');
};

window.openConfirmDeposit = (id) => {
    const d = pendingDeposits.find(p => p.id === id); if(!d) return;
    document.getElementById('dep-modal-id').value = id;
    document.getElementById('dep-modal-actual').value = d.amount.toLocaleString('id-ID');
    document.getElementById('dep-modal-notes').value = '';
    const rincian = [['Tanggal', formatTgl(d.date)], ['Pengisi', d.cashierName]];
    if(d.cash !== undefined) rincian.push(['Penjualan cash', formatRp(d.cash)], ['Penjualan transfer', formatRp(d.transfer)]);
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
        const batch = writeBatch(db);
        catatSetoran(batch, d, parseCurrencyStr(document.getElementById('dep-modal-actual').value), document.getElementById('dep-modal-notes').value.trim());
        await batch.commit();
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
            if(linkedMut && linkedMut.posNominal !== undefined && linkedMut.posNominal !== cr.setoranCashReal) {
                revHtml += `<div class="bg-theme-card border border-rose-500/40 p-4 rounded-2xl flex flex-col md:flex-row justify-between md:items-center gap-3">
                    <div>
                        <p class="text-sm font-bold text-rose-500"><i class="ph ph-warning-circle"></i> Tutup buku ${formatTgl(cr.tanggal)} diubah di POS</p>
                        <p class="text-sm text-theme-muted mt-1">Setoran ${esc(cr.kasir)} berubah dari ${formatRp(linkedMut.posNominal)} menjadi <b class="text-theme-text">${formatRp(cr.setoranCashReal)}</b>. Kalau uang yang diterima ikut berubah, edit juga setorannya di daftar Pemasukan.</p>
                    </div>
                    <button type="button" onclick="window.syncPosRevision('${linkedMut.id}', ${Number(cr.setoranCashReal) || 0}, ${Number(linkedMut.posNominal) || 0})" class="h-11 px-4 shrink-0 bg-theme-bg border border-theme-border text-theme-text rounded-xl text-sm font-bold">Tandai sudah sesuai</button>
                </div>`;
            }
        }
    });
    revContainer.innerHTML = revHtml;
};

window.syncPosRevision = async (mutId, newPosAmount, oldPosAmount) => {
    try {
        const mut = mutations.find(m => m.id === mutId);
        const desc = `[Update POS dr ${formatRp(oldPosAmount)}] ` + (mut.description || '');
        await updateDoc(getPosDoc("finance_mutations", mutId), { posNominal: newPosAmount, description: desc, updatedAt: new Date().toISOString() });
        showToast("Ditandai sudah sesuai.", "success");
    } catch(e) { showToast(e.message, "error"); }
};

// Transaksi dibaca hanya saat tombolnya ditekan, supaya jatah baca harian Firebase tidak habis
let sedangTarikTransaksi = false;
window.fetchRawTransactionsForSetoran = async () => {
    if(sedangTarikTransaksi) return;
    sedangTarikTransaksi = true;
    showToast("Membaca transaksi...");
    let transaksi;
    try {
        const ambil = (metode) => getDocs(query(getPosCol('transactions'), where('status', '==', 'Aktif'), where('pembayaran', '==', metode)));
        const [cash, campur] = await Promise.all([ambil('CASH'), ambil('MIX')]);
        transaksi = [...cash.docs.map(d => d.data()), ...campur.docs.map(d => ({ ...d.data(), total: d.data().mixCash }))];
    } catch(e) {
        console.error(e);
        return showToast("Transaksi gagal dibaca. Cek internet, lalu coba lagi.", "error");
    } finally {
        sedangTarikTransaksi = false;
    }
    let aggregated = {};
    transaksi.forEach(t => {
        const dt = t.tanggal;
        if(!aggregated[dt]) aggregated[dt] = { total: 0 };
        aggregated[dt].total += Number(t.total) || 0;
    });

    let foundNew = 0;
    for(let date in aggregated) {
        const isAlreadyConfirmed = mutations.some(m => m.date === date && m.category === 'Setoran');
        const isPendingCR = windowAllCloseRegisters.some(cr => cr.tanggal === date);
        const isPendingRaw = pendingDeposits.some(p => p.date === date && p.source === 'raw_transactions');

        if(!isAlreadyConfirmed && !isPendingCR && !isPendingRaw && aggregated[date].total > 0) {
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

window.filterMutasiTables = () => {
    ['income', 'expense'].forEach(type => {
        const kategori = document.getElementById(`filter-${type}-cat`).value || 'ALL';
        const cari = document.getElementById(`filter-${type}-search`).value.trim().toLowerCase();
        const data = mutations.filter(m => m.type === type && !m.isArchived && lolosFilterTanggal(m)
            && (kategori === 'ALL' || m.category === kategori)
            && (!cari || [m.description, m.category, ...(m.bulkData || []).map(b => b.name)].some(t => (t || '').toLowerCase().includes(cari))));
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

const renderMutasiTable = (containerId, data, type) => {
    const container = document.getElementById(containerId);
    if(data.length === 0) {
        container.innerHTML = kosong('ph-receipt', mutations.some(m => m.type === type && !m.isArchived) ? 'Tidak ada data yang cocok dengan filter.' : `Belum ada ${type === 'income' ? 'pemasukan' : 'pengeluaran'}. Tekan Catat untuk menambah.`);
        return;
    }
    container.innerHTML = data.map(m => {
        const isSystem = ['Setoran', 'Pindah ke Brankas', 'Cairkan dari Brankas'].includes(m.category);
        const nota = m.bulkData && m.bulkData.length > 0 ? `
            <div class="mt-1 pl-12">
                <button type="button" onclick="window.toggleBulkAccordion('${m.id}')" class="min-h-[44px] flex items-center gap-1.5 text-sm font-semibold text-theme-accent">Rincian nota (${m.bulkData.length}) <i id="bulk-icon-${m.id}" class="ph ph-caret-down transition-transform"></i></button>
                <div id="bulk-acc-${m.id}" class="hidden pb-1 text-sm space-y-1.5">${m.bulkData.map(b => `<div class="flex justify-between gap-3"><span class="text-theme-muted break-words min-w-0">${esc(b.name)}</span><span class="font-semibold text-theme-text shrink-0">${formatRp(b.price)}</span></div>`).join('')}</div>
            </div>` : '';
        let aksi = '';
        if(!isSystem) aksi = tombolIkon(`window.editMutation('${m.id}')`, 'ph-pencil-simple', 'Edit') + tombolIkon(`window.deleteMutation('${m.id}')`, 'ph-trash', 'Hapus');
        else if(m.category === 'Setoran') aksi = tombolIkon(`window.editMutation('${m.id}', true)`, 'ph-pencil-simple', 'Edit setoran');

        return barisData({
            ikon: kategoriDari(m.category)?.icon || 'ph-tag', warna: warnaKategori(m.category),
            judul: m.description, label: m.category, nominal: m.amount, masuk: type === 'income', aksi, bawah: nota,
            waktu: `${formatTgl(m.date)} ${formatJam(m.createdAt)}${m.updatedAt ? ` · diedit ${formatEditTime(m.updatedAt)}` : ''}`
        });
    }).join('');
};

window.openRekapKategori = (type) => {
    document.getElementById('rekap-modal-title').innerText = type === 'income' ? 'Rekap pemasukan' : 'Rekap pengeluaran';
    let catTotals = {}; let grandTotal = 0;
    mutations.filter(m => m.type === type && !m.isArchived && lolosFilterTanggal(m)).forEach(m => {
        const amount = parseFloat(m.amount) || 0;
        catTotals[m.category] = (catTotals[m.category] || 0) + amount;
        grandTotal += amount;
    });
    const dari = document.getElementById('filter-dari').value; const sampai = document.getElementById('filter-sampai').value;
    document.getElementById('rekap-periode').innerText = dari || sampai ? `${dari ? formatTgl(dari) : 'Awal'} sampai ${sampai ? formatTgl(sampai) : 'sekarang'}` : 'Semua yang belum ditutup buku';
    document.getElementById('rekap-list-container').innerHTML = daftarKategori(catTotals, grandTotal) || kosong('ph-receipt', 'Belum ada transaksi.');
    document.getElementById('rekap-total-amount').innerText = formatRp(grandTotal);
    window.openModal('rekap-modal');
};

// Kategori dari yang terbesar, dengan batang sesuai porsinya
const daftarKategori = (catTotals, total) => Object.keys(catTotals).sort((a, b) => catTotals[b] - catTotals[a]).map(nama => {
    const persen = total > 0 ? catTotals[nama] / total * 100 : 0;
    return `
        <div>
            <div class="flex justify-between gap-3 text-sm">
                <span class="font-semibold text-theme-text break-words min-w-0">${esc(nama)}</span>
                <span class="font-bold text-theme-text whitespace-nowrap">${formatRp(catTotals[nama])}</span>
            </div>
            <div class="mt-1.5 flex items-center gap-3">
                <div class="flex-1 h-2 rounded-full bg-theme-bg overflow-hidden"><div class="h-full rounded-full" style="width: ${persen}%; background-color: ${warnaKategori(nama)}"></div></div>
                <span class="w-10 text-right text-xs text-theme-muted">${persen > 0 && persen < 1 ? '<1' : Math.round(persen)}%</span>
            </div>
        </div>`;
}).join('');

window.deleteMutation = (id) => {
    window.showConfirmModal('Pindah ke Sampah', 'Data masih bisa dipulihkan dari Sampah selama 2 hari.', async () => {
        await updateDoc(getPosDoc("finance_mutations", id), { isDeleted: true, deletedAt: new Date().toISOString() }); showToast("Dipindah ke Sampah.");
    }, 'Pindahkan');
};

window.openExpenseModal = () => {
    document.getElementById('exp-id').value = ''; document.getElementById('expense-modal-title').innerText = 'Catat pengeluaran';
    document.getElementById('exp-date').value = getTodayYMD(); document.getElementById('exp-desc').value = ''; document.getElementById('exp-amount').value = '';
    document.getElementById('exp-bulk-title').value = '';

    // RESET array bulkItems menjadi bersih (hanya 1 baris kosong)
    bulkItems = [{name: '', price: ''}];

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
        if(bulkItems.length === 0 || bulkItems[0].name === undefined) bulkItems = [{name: '', price: ''}];
        renderBulkRows();
    }
};

window.addBulkRow = () => {
    saveBulkInputValues();
    bulkItems.push({name: '', price: ''});
    renderBulkRows();
};

window.removeBulkRow = (idx) => {
    saveBulkInputValues();
    bulkItems.splice(idx, 1);
    if(bulkItems.length===0) bulkItems=[{name:'', price:''}];
    renderBulkRows();
};

const saveBulkInputValues = () => {
    const tbody = document.getElementById('exp-bulk-tbody');
    const rows = tbody.querySelectorAll('tr');
    rows.forEach((row, idx) => {
        const nameInput = row.querySelector('.bulk-name-input');
        const priceInput = row.querySelector('.bulk-price-input');
        if(bulkItems[idx]) {
            if (nameInput) bulkItems[idx].name = nameInput.value;
            if (priceInput) bulkItems[idx].price = priceInput.value.replace(/\./g, '');
        }
    });
};

const renderBulkRows = () => {
    const tbody = document.getElementById('exp-bulk-tbody'); tbody.innerHTML = '';
    bulkItems.forEach((b, idx) => {
        const priceFormatted = b.price ? parseInt(b.price.toString().replace(/\./g, '')).toLocaleString('id-ID') : '';
        const tr = document.createElement('tr');
        tr.innerHTML = `
            <td class="p-1"><input type="text" placeholder="Nama barang" aria-label="Nama barang" value="${esc(b.name)}" class="bulk-name-input isian"></td>
            <td class="p-1 w-[36%]"><input type="text" inputmode="numeric" placeholder="0" aria-label="Harga" value="${priceFormatted}" class="bulk-price-input isian text-right"></td>
            <td class="w-11">${tombolIkon(`window.removeBulkRow(${idx})`, 'ph-trash', 'Hapus baris')}</td>
        `;
        const nameInput = tr.querySelector('.bulk-name-input');
        nameInput.addEventListener('input', (e) => { bulkItems[idx].name = e.target.value; });

        const priceInput = tr.querySelector('.bulk-price-input');
        priceInput.addEventListener('input', (e) => {
            window.formatCurrencyInput(e.target);
            bulkItems[idx].price = e.target.value.replace(/\./g, '');
            calculateBulkTotal();
        });
        tbody.appendChild(tr);
    });
    calculateBulkTotal();
};

const calculateBulkTotal = () => {
    let tot = 0;
    bulkItems.forEach(b => {
        let p = b.price ? b.price.toString().replace(/\./g, '') : 0;
        tot += (parseFloat(p) || 0);
    });
    document.getElementById('exp-bulk-total').innerText = formatRp(tot);
    return tot;
};

const cekIsian = (data) => {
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
            payload.description = document.getElementById('exp-desc').value;
            payload.bulkData = [];
        } else {
            saveBulkInputValues();
            payload.amount = calculateBulkTotal();
            payload.bulkData = bulkItems.filter(b => b.name.trim() !== '' && (parseFloat(b.price)>0));
            payload.description = document.getElementById('exp-bulk-title').value || "Nota Bulk";
            if(bulkItems.some(b => b.name.trim() === '' && parseFloat(b.price) > 0)) throw new Error("Ada baris yang belum diberi nama barang.");
            if(payload.bulkData.length === 0) throw new Error("Isi minimal satu barang beserta harganya.");
        }
        cekIsian(payload);

        if(id) {
            payload.updatedAt = new Date().toISOString();
            await updateDoc(getPosDoc("finance_mutations", id), payload);
        } else {
            payload.createdAt = new Date().toISOString();
            await addDoc(getPosCol("finance_mutations"), payload);
        }
        showToast("Pengeluaran tersimpan!", "success"); window.closeModal('expense-modal');
    } catch (err) { showToast(err.message, 'error'); } finally { btn.innerHTML = origText; btn.disabled = false; }
});

window.openIncomeModal = () => {
    document.getElementById('inc-id').value = ''; document.getElementById('income-modal-title').innerText = 'Catat pemasukan';
    updateCategoryDropdowns(); document.getElementById('inc-category').disabled = false; // Setelah edit setoran, kategorinya sempat terkunci
    document.getElementById('inc-date').value = getTodayYMD(); document.getElementById('inc-desc').value = ''; document.getElementById('inc-amount').value = '';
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
            description: document.getElementById('inc-desc').value,
            isDeleted: false,
            isArchived: false
        };
        cekIsian(payload);
        if(id) {
            payload.updatedAt = new Date().toISOString();
            await updateDoc(getPosDoc("finance_mutations", id), payload);
        } else {
            payload.createdAt = new Date().toISOString();
            await addDoc(getPosCol("finance_mutations"), payload);
        }
        showToast("Pemasukan tersimpan!", "success"); window.closeModal('income-modal');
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
            bulkItems = JSON.parse(JSON.stringify(m.bulkData));
            renderBulkRows();
        }
        else {
            window.setExpenseMode('single');
            document.getElementById('exp-amount').value = m.amount.toLocaleString('id-ID');
            document.getElementById('exp-desc').value = m.description;
        }
        window.openModal('expense-modal');
    } else if (m.type === 'income') {
        document.getElementById('inc-id').value = m.id; document.getElementById('income-modal-title').innerText = isSetoran ? 'Edit setoran' : 'Edit pemasukan';
        document.getElementById('inc-date').value = m.date;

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
const renderBrankas = () => {
    const total = hitungSaldoBrankas();
    document.getElementById('brankas-list').innerHTML = brankasData.map(b => {
        const [nama, ikon, warna] = JENIS_BRANKAS[b.type] || ['Dana luar', 'ph-plus-circle', '#b45309'];
        return barisData({
            ikon, warna, judul: b.description || nama, label: nama, nominal: b.amount, masuk: b.type !== 'out_to_kas',
            waktu: `${formatTgl(b.date)}${b.updatedAt ? ` · diedit ${formatEditTime(b.updatedAt)}` : ''}`,
            aksi: tombolIkon(`window.editBrankas('${b.id}')`, 'ph-pencil-simple', 'Edit') + tombolIkon(`window.deleteBrankas('${b.id}')`, 'ph-trash', 'Hapus')
        });
    }).join('') || kosong('ph-vault', 'Belum ada transaksi brankas.');
    document.getElementById('total-brankas-display').innerText = formatRp(total);
    document.getElementById('dash-brankas').innerText = formatRp(total);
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
    document.getElementById('brankas-modal').classList.remove('hidden');
};

window.editBrankas = (id) => {
    const b = brankasData.find(x => x.id === id); if(!b) return;
    try { mutasiBrankas(id); window.openBrankasModal(b.type || 'in_external', b); } catch(e) { showToast(e.message, 'error'); }
};

window.deleteBrankas = (id) => {
    try { mutasiBrankas(id); } catch(e) { return showToast(e.message, 'error'); }
    const adaKas = mutations.some(m => m.sourceId === 'brankas_' + id);
    window.showConfirmModal('Hapus transaksi brankas?', adaKas ? 'Saldo brankas dan saldo kas kembali seperti sebelum transaksi ini. Bisa dipulihkan dari Sampah selama 2 hari.' : 'Saldo brankas akan berubah. Transaksi dana luar yang dihapus tidak bisa dipulihkan.', async () => {
        try {
            const mLink = mutasiBrankas(id);
            const batch = writeBatch(db);
            if(mLink) { batch.update(getPosDoc("finance_mutations", mLink.id), { isDeleted: true, deletedAt: new Date().toISOString() }); }
            batch.delete(getPosDoc("finance_brankas", id));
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
        const desc = document.getElementById('brankas-desc').value;
        if(!(amount > 0)) throw new Error("Nominal harus lebih dari 0.");
        const lama = brankasData.find(b => b.id === id);
        const sisa = hitungSaldoBrankas() + (lama ? parseFloat(lama.amount) || 0 : 0);
        if(type === 'out_to_kas' && amount > sisa) throw new Error(`Saldo brankas hanya ${formatRp(sisa)}.`);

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
        await batch.commit();
        showToast("Transaksi brankas tersimpan.", "success"); window.closeModal('brankas-modal');
    } catch(e) { showToast(e.message, 'error'); } finally { btn.innerHTML = origText; btn.disabled = false; }
});

const renderCategories = () => {
    ['income', 'expense'].forEach(type => {
        document.getElementById(`cat-${type}-list`).innerHTML = categories.filter(c => c.type === type).map(c => `
            <div class="flex items-center gap-3 py-1.5 min-h-[56px]">
                <span class="w-9 h-9 rounded-xl flex items-center justify-center text-white shrink-0" style="background-color: ${c.color}"><i class="ph ${c.icon || 'ph-tag'} text-lg"></i></span>
                <span class="flex-1 min-w-0 text-sm font-semibold text-theme-text break-words">${esc(c.name)}</span>
                ${c.isSystem ? '<span class="pr-3 text-xs text-theme-muted">Bawaan</span>' : `<span class="flex">${tombolIkon(`window.editCategory('${c.id}')`, 'ph-pencil-simple', 'Edit kategori')}${tombolIkon(`window.deleteCategory('${c.id}')`, 'ph-trash', 'Hapus kategori')}</span>`}
            </div>`).join('');
    });
};

const updateCategoryDropdowns = () => {
    const isi = (id, daftar, awal = '') => {
        const sel = document.getElementById(id); const dipilih = sel.value;
        sel.innerHTML = awal + daftar.map(c => `<option value="${esc(c.name)}">${esc(c.name)}</option>`).join('');
        if([...sel.options].some(o => o.value === dipilih)) sel.value = dipilih;
    };
    const semua = '<option value="ALL">Semua kategori</option>';
    isi('inc-category', categories.filter(c => c.type === 'income' && !c.isSystem));
    isi('exp-category', categories.filter(c => c.type === 'expense' && !c.isSystem));
    isi('filter-income-cat', categories.filter(c => c.type === 'income'), semua);
    isi('filter-expense-cat', categories.filter(c => c.type === 'expense'), semua);
};

window.openCategoryModal = (type) => {
    document.getElementById('cat-id').value = '';
    document.getElementById('cat-type').value = type;
    document.getElementById('cat-modal-title').innerText = type === 'income' ? 'Tambah kategori pemasukan' : 'Tambah kategori pengeluaran';

    const nameInput = document.getElementById('cat-name');
    nameInput.value = '';
    nameInput.dataset.oldName = ''; // Reset memori nama lama

    window.selectCatColor('#3b82f6');
    window.selectCatIcon('ph-shopping-cart');
    document.getElementById('category-modal').classList.remove('hidden');
};

// Buka Modal dalam Mode Edit
window.editCategory = (id) => {
    const cat = categories.find(c => c.id === id);
    if(!cat || cat.isSystem) return;

    document.getElementById('cat-id').value = cat.id;
    document.getElementById('cat-type').value = cat.type;
    document.getElementById('cat-modal-title').innerText = cat.type === 'income' ? 'Edit kategori pemasukan' : 'Edit kategori pengeluaran';

    const nameInput = document.getElementById('cat-name');
    nameInput.value = cat.name;
    nameInput.dataset.oldName = cat.name; // Simpan nama lama untuk auto-update

    window.selectCatColor(cat.color || '#3b82f6');
    window.selectCatIcon(cat.icon || 'ph-tag');

    document.getElementById('category-modal').classList.remove('hidden');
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
            el.style.boxShadow = `0 0 0 2px var(--bg-color), 0 0 0 4px ${color}`;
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

        if(!id || (id && name.toLowerCase() !== (oldName || '').toLowerCase())) {
            if(categories.some(c => c.name.toLowerCase() === name.toLowerCase())) throw new Error("Nama kategori sudah digunakan!");
        }

        if (id) {
            const batch = writeBatch(db);
            batch.update(getPosDoc("finance_categories", id), { name, type, color, icon });
            if(name !== oldName && oldName) {
                const mutsToUpdate = mutations.filter(m => m.category === oldName);
                for(let m of mutsToUpdate) {
                    batch.update(getPosDoc("finance_mutations", m.id), { category: name });
                }
            }
            await batch.commit();
            showToast("Kategori berhasil diperbarui", "success");
        } else {
            await addDoc(getPosCol("finance_categories"), { name, type, color, icon });
            showToast("Kategori baru ditambahkan", "success");
        }

        window.closeModal('category-modal');
    } catch(e) { showToast(e.message, 'error'); } finally { btn.innerHTML = origText; btn.disabled = false; }
});

window.deleteCategory = (id) => {
    const nama = categories.find(c => c.id === id)?.name;
    const dipakai = mutations.filter(m => m.category === nama).length;
    window.showConfirmModal(`Hapus kategori ${nama}?`, dipakai ? `${dipakai} transaksi memakai kategori ini. Transaksinya tetap ada dengan nama yang sama, tapi warna dan ikonnya hilang.` : 'Kategori ini belum dipakai transaksi mana pun.', async () => {
        await deleteDoc(getPosDoc("finance_categories", id)); showToast("Kategori dihapus.");
    }, 'Hapus');
};

const renderTrashTable = () => {
    document.getElementById('trash-list').innerHTML = trashMutations.map(m => barisData({
        ikon: kategoriDari(m.category)?.icon || 'ph-tag', warna: warnaKategori(m.category), judul: m.description, label: m.category,
        waktu: `dihapus ${formatEditTime(m.deletedAt)}`, nominal: m.amount, masuk: m.type === 'income',
        aksi: `<button type="button" onclick="window.restoreMutation('${m.id}')" class="h-11 px-2 text-sm font-bold text-theme-accent">Pulihkan</button>`
    })).join('') || kosong('ph-trash', 'Sampah kosong.');
};

window.restoreMutation = async (id) => {
    const m = trashMutations.find(x => x.id === id); if(!m) return;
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
        await batch.commit();
        showToast("Data dipulihkan.", "success");
    } catch(e) { console.error(e); showToast("Data gagal dipulihkan. Cek internet, lalu coba lagi.", "error"); }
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

const hitungPeriode = (sd, ed) => {
    const data = mutations.filter(m => !m.isArchived && m.date >= sd && m.date <= ed);
    let totIn = 0, totOut = 0; let catIn = {}, catOut = {};
    data.forEach(m => {
        const amount = parseFloat(m.amount) || 0;
        if(m.type === 'income') { totIn += amount; catIn[m.category] = (catIn[m.category] || 0) + amount; }
        else { totOut += amount; catOut[m.category] = (catOut[m.category] || 0) + amount; }
    });
    return { data, totIn, totOut, catIn, catOut };
};

window.generateTutupBuku = () => {
    const sd = document.getElementById('tb-start').value; const ed = document.getElementById('tb-end').value;
    if(!sd || !ed) return showToast('Pilih tanggal mulai dan sampai dulu.', 'error');
    if(sd > ed) return showToast('Tanggal mulai harus sebelum tanggal sampai.', 'error');

    const { data, totIn, totOut, catIn, catOut } = hitungPeriode(sd, ed);
    document.getElementById('tb-res-in').innerText = formatRp(totIn);
    document.getElementById('tb-res-out').innerText = formatRp(totOut);
    document.getElementById('tb-res-net').innerText = formatRp(totIn - totOut);
    const menunggu = pendingDeposits.filter(d => d.date >= sd && d.date <= ed).length;
    document.getElementById('tb-info').innerText = `${data.length} transaksi, ${formatTgl(sd)} sampai ${formatTgl(ed)}.${menunggu ? ` Masih ada ${menunggu} setoran di periode ini yang belum diterima.` : ''}`;
    document.getElementById('tb-result-container').classList.remove('hidden');

    renderTbCharts(catIn, catOut, 'tb-chart-in', 'tb-chart-out');

    window.tempArsipData = { startDate: sd, endDate: ed, totalIncome: totIn, totalExpense: totOut, netProfit: (totIn - totOut), notes: window.tempTbNotes };
    window.renderTbNotes();
};

const renderTbCharts = (catIn, catOut, incCanvasId, expCanvasId, isLib = false) => {

    if(!isLib) { if(tbChartInc) tbChartInc.destroy(); if(tbChartExp) tbChartExp.destroy(); }
    else { if(libChartInc) libChartInc.destroy(); if(libChartExp) libChartExp.destroy(); }

    const inLabels = Object.keys(catIn); const inData = Object.values(catIn); const inColors = inLabels.map(l => warnaKategori(l));
    const outLabels = Object.keys(catOut); const outData = Object.values(catOut); const outColors = outLabels.map(l => warnaKategori(l));

    const opts = { responsive: true, maintainAspectRatio: false, plugins: { legend: legendaGrafik() } };

    const chInc = new Chart(document.getElementById(incCanvasId).getContext('2d'), { type: 'doughnut', data: { labels: inLabels, datasets: [{ data: inData, backgroundColor: inColors, borderWidth: 0 }] }, options: opts });
    const chExp = new Chart(document.getElementById(expCanvasId).getContext('2d'), { type: 'doughnut', data: { labels: outLabels, datasets: [{ data: outData, backgroundColor: outColors, borderWidth: 0 }] }, options: opts });

    if(!isLib) { tbChartInc = chInc; tbChartExp = chExp; } else { libChartInc = chInc; libChartExp = chExp; }
};

window.openArsipModal = () => {
    if(!window.tempArsipData) return;
    if(!hitungPeriode(window.tempArsipData.startDate, window.tempArsipData.endDate).data.length) return showToast('Tidak ada transaksi di periode ini.', 'error');
    window.tempArsipData.notes = [...window.tempTbNotes]; // Diubah agar data array di-clone (dicopy) secara utuh

    const startStr = window.tempArsipData.startDate.split('-').reverse().join('/'); const endStr = window.tempArsipData.endDate.split('-').reverse().join('/');
    document.getElementById('arsip-name').value = '';
    document.getElementById('arsip-periode-text').innerText = `${startStr} - ${endStr}`;
    document.getElementById('arsip-laba-text').innerText = formatRp(window.tempArsipData.netProfit);
    document.getElementById('arsip-modal').classList.remove('hidden');
};

document.getElementById('arsip-form').addEventListener('submit', async (e) => {
    e.preventDefault(); if(!isAuthReady) return;
    const btn = document.getElementById('btn-submit-arsip'); const origText = btn.innerHTML; btn.innerText = "Mengunci..."; btn.disabled = true;
    try {
        const name = document.getElementById('arsip-name').value;
        // Total arsip harus sama dengan transaksi yang dikunci, karena saldo kas dihitung dari total itu
        const { data: mutToArchive, totIn, totOut } = hitungPeriode(window.tempArsipData.startDate, window.tempArsipData.endDate);
        if(formatRp(totIn - totOut) !== document.getElementById('arsip-laba-text').innerText) {
            document.getElementById('arsip-laba-text').innerText = formatRp(totIn - totOut);
            throw new Error("Ada transaksi yang baru berubah. Periksa total terbaru, lalu simpan lagi.");
        }
        Object.assign(window.tempArsipData, { totalIncome: totIn, totalExpense: totOut, netProfit: totIn - totOut });
        const batch = writeBatch(db);
        const archiveRef = doc(getPosCol("finance_archives"));
        batch.set(archiveRef, { name: name, timestamp: Date.now(), ...window.tempArsipData });
        const archiveId = archiveRef.id;

        showLoading("Menyimpan tutup buku...");
        for(let m of mutToArchive) { batch.update(getPosDoc("finance_mutations", m.id), { isArchived: true, archiveId: archiveId }); }
        await batch.commit();
        hideLoading();

        showToast("Tutup buku tersimpan di Library.", "success"); window.closeModal('arsip-modal');
        document.getElementById('tb-result-container').classList.add('hidden'); window.tempArsipData = null;
        document.getElementById('tb-start').value = ''; document.getElementById('tb-end').value = '';
        window.tempTbNotes = [];
    } catch(e) { showToast(e.message, 'error'); hideLoading(); } finally { btn.innerHTML = origText; btn.disabled = false; }
});

const renderArchives = () => {
    document.getElementById('library-list-container').innerHTML = archivesData.map(a => `
        <button type="button" onclick="window.openArchiveDetail('${a.id}')" class="text-left bg-theme-card p-5 rounded-2xl border border-theme-border hover:border-theme-accent transition-colors">
            <span class="block text-base font-bold text-theme-text break-words">${esc(a.name)}</span>
            <span class="block mt-1 text-sm text-theme-muted">${formatTgl(a.startDate)} sampai ${formatTgl(a.endDate)}</span>
            <span class="block mt-4 text-xs text-theme-muted">Selisih kas</span>
            <span class="block text-xl font-bold ${a.netProfit < 0 ? 'text-rose-500' : 'text-emerald-500'}">${formatRp(a.netProfit)}</span>
            ${a.notes?.length ? `<span class="block mt-3 text-sm text-theme-muted truncate">${a.notes.length > 1 ? `${a.notes.length} catatan` : esc(a.notes[0])}</span>` : ''}
        </button>`).join('') || `<div class="col-span-full">${kosong('ph-archive', 'Belum ada tutup buku yang disimpan. Buat dari menu Tutup Buku.')}</div>`;
};

// Tarik data arsip spesifik secara on-demand saat diklik
window.openArchiveDetail = async (archiveId) => {
    const a = archivesData.find(x => x.id === archiveId); if(!a) return;

    showLoading("Membuka Arsip...");

    document.getElementById('current-library-id').value = a.id;
    document.getElementById('lib-title').innerText = a.name;
    document.getElementById('lib-date').innerText = `Periode: ${a.startDate.split('-').reverse().join('/')} - ${a.endDate.split('-').reverse().join('/')}`;

    document.getElementById('lib-res-in').innerText = formatRp(a.totalIncome);
    document.getElementById('lib-res-out').innerText = formatRp(a.totalExpense);
    document.getElementById('lib-res-net').innerText = formatRp(a.netProfit);

    const notesContainer = document.getElementById('lib-notes-list'); notesContainer.innerHTML = '';
    if(a.notes && a.notes.length > 0) {
        a.notes.forEach(n => { notesContainer.innerHTML += `<li class="break-words">${esc(n)}</li>`; });
    } else { notesContainer.innerHTML = `<li class="text-theme-muted">Tidak ada catatan.</li>`; }

    // Proses download data historis secara otomatis
    const qArchive = query(getPosCol('finance_mutations'), where('archiveId', '==', archiveId));
    let snap;
    try { snap = await getDocs(qArchive); }
    catch(e) { console.error(e); hideLoading(); return showToast("Arsip gagal dibuka. Cek internet, lalu coba lagi.", "error"); }
    const linkedMuts = [];
    snap.forEach(d => linkedMuts.push({id: d.id, ...d.data()}));

    linkedMuts.sort((x, y) => new Date(x.date) - new Date(y.date));

    let catIn = {}, catOut = {};

    linkedMuts.forEach(m => {
        const amount = parseFloat(m.amount) || 0;
        if(m.type === 'income') { catIn[m.category] = (catIn[m.category] || 0) + amount; }
        else { catOut[m.category] = (catOut[m.category] || 0) + amount; }
    });
    document.getElementById('lib-list').innerHTML = linkedMuts.map(m => barisData({
        ikon: kategoriDari(m.category)?.icon || 'ph-tag', warna: warnaKategori(m.category),
        judul: m.description, label: m.category, waktu: formatTgl(m.date), nominal: m.amount, masuk: m.type === 'income'
    })).join('') || kosong('ph-receipt', 'Transaksi arsip ini tidak ditemukan.');

    renderTbCharts(catIn, catOut, 'lib-chart-in', 'lib-chart-out', true);

    // Simpan data ke memori global untuk kebutuhan fungsi unduh Excel
    window.currentLibraryArchive = a;
    window.currentLibraryMuts = linkedMuts;

    hideLoading();
    document.getElementById('library-detail-modal').classList.remove('hidden');
    document.getElementById('library-detail-modal').classList.add('flex');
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
            await batch.commit();

            hideLoading();
            showToast("Transaksi kembali ke Mutasi Kas.", "success");
            window.closeModal('library-detail-modal');
        } catch(e) { hideLoading(); showToast(e.message, 'error'); }
    }, 'Kembalikan');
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

    const dates = []; let currDate = new Date(sd); const endDate = new Date(ed);
    while(currDate <= endDate) { dates.push(currDate.toISOString().split('T')[0]); currDate.setDate(currDate.getDate() + 1); }

    const labels = []; const incomeData = []; const expenseData = [];
    let totIn = 0, totOut = 0; let catOut = {}; let keBrankas = 0, dariBrankas = 0;

    dates.forEach(dStr => {
        const parts = dStr.split('-'); labels.push(parts[2] + '/' + parts[1]);
        let dayIn = 0, dayOut = 0;
        mutations.filter(m => m.date === dStr && !m.isDeleted).forEach(m => {
            const amount = parseFloat(m.amount) || 0;
            if(m.category === 'Pindah ke Brankas') keBrankas += amount;
            if(m.category === 'Cairkan dari Brankas') dariBrankas += amount;
            if(m.type === 'income') { dayIn += amount; totIn += amount; }
            else {
                dayOut += amount; totOut += amount;
                catOut[m.category] = (catOut[m.category] || 0) + amount;
            }
        });
        incomeData.push(dayIn); expenseData.push(dayOut);
    });

    document.getElementById('dash-tot-in').innerText = formatRp(totIn);
    document.getElementById('dash-tot-out').innerText = formatRp(totOut);
    document.getElementById('dash-net').innerText = formatRp(totIn - totOut);
    // Uang yang dipindah ke atau dari brankas bukan belanja dan bukan penjualan
    document.getElementById('dash-in-info').innerText = dariBrankas ? `Termasuk ${formatRp(dariBrankas)} dari brankas` : '';
    document.getElementById('dash-out-info').innerText = keBrankas ? `Termasuk ${formatRp(keBrankas)} pindah ke brankas` : '';

    const { teks: textColor, garis: gridColor } = warnaGrafik();
    document.getElementById('dash-category-details').innerHTML = daftarKategori(catOut, totOut) || kosong('ph-receipt', 'Belum ada pengeluaran di periode ini.');

    if(dashChartInc) dashChartInc.destroy();
    dashChartInc = new Chart(document.getElementById('chart-income').getContext('2d'), {
        type: 'line',
        data: { labels: labels, datasets: [ { label: 'Pemasukan', data: incomeData, borderColor: '#10b981', backgroundColor: '#10b981', borderWidth: 2, tension: 0.2, pointRadius: 2 }, { label: 'Pengeluaran', data: expenseData, borderColor: '#f43f5e', backgroundColor: '#f43f5e', borderWidth: 2, borderDash: [5, 5], tension: 0.2, pointRadius: 2 } ] },
        options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: 'top', labels: { color: textColor, font: { size: 12, family: 'Plus Jakarta Sans' } } } }, scales: { y: { beginAtZero: true, grid: { color: gridColor }, ticks: { color: textColor, callback: function(val) { if(val >= 1000000) return (val/1000000).toFixed(1).replace('.0','') + 'Jt'; if(val >= 1000) return (val/1000) + 'Rb'; return val; } } }, x: { grid: { display: false }, ticks: { color: textColor } } } }
    });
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

window.downloadLaporanExcel = async () => {
    if (!window.tempArsipData) return showToast("Tekan Hitung dulu.", "error");

    showLoading("Menyiapkan File Excel...");
    try {
        const workbook = new ExcelJS.Workbook();
        const sheet = workbook.addWorksheet('Laporan Kas');

        const sd = window.tempArsipData.startDate;
        const ed = window.tempArsipData.endDate;
        const startStr = sd.split('-').reverse().join('/');
        const endStr = ed.split('-').reverse().join('/');

        const totalBrankas = hitungSaldoBrankas();

        sheet.mergeCells('A1:E1');
        const titleCell = sheet.getCell('A1');
        titleCell.value = 'LAPORAN ARUS KAS - PAWON NUSANTARA';
        titleCell.font = { name: 'Arial', size: 14, bold: true, color: { argb: 'FFFFFFFF' } };
        titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F2937' } };
        titleCell.alignment = { vertical: 'middle', horizontal: 'center' };

        sheet.mergeCells('A2:E2');
        const periodCell = sheet.getCell('A2');
        periodCell.value = `Periode: ${startStr} s/d ${endStr}`;
        periodCell.font = { name: 'Arial', size: 11, italic: true };
        periodCell.alignment = { vertical: 'middle', horizontal: 'center' };

        sheet.addRow([]);
        sheet.addRow(['REKAPITULASI KAS', '', '', '', '']).font = { bold: true };
        sheet.mergeCells(`A4:E4`);

        const rekapData = [
            ['Total Pemasukan (Kas Masuk)', window.tempArsipData.totalIncome],
            ['Total Pengeluaran (Kas Keluar)', window.tempArsipData.totalExpense],
            ['Selisih Kas (Masuk - Keluar)', window.tempArsipData.netProfit],
            ['Total Saldo Brankas', totalBrankas]
        ];

        rekapData.forEach((row, idx) => {
            const r = sheet.addRow([row[0], row[1]]);
            r.getCell(1).font = { bold: true };
            r.getCell(2).numFmt = '"Rp "#,##0';

            let color = 'FFFFFFFF';
            if (idx === 0) color = 'FFD1FAE5';
            else if (idx === 1) color = 'FFFEE2E2';
            else if (idx === 2) color = 'FFFEF3C7';
            else if (idx === 3) color = 'FFE0F2FE';

            r.getCell(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: color } };
            r.getCell(2).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: color } };
            r.getCell(2).font = { bold: true };
        });

        sheet.addRow([]);
        sheet.addRow([]);

        const headerRow = sheet.addRow(['Tanggal', 'Kategori', 'Keterangan', 'Tipe Transaksi', 'Nominal']);
        headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' } };
        headerRow.alignment = { horizontal: 'center' };
        headerRow.eachCell(cell => {
            cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF059669' } };
            cell.border = { top: {style:'thin'}, left: {style:'thin'}, bottom: {style:'thin'}, right: {style:'thin'} };
        });

        const sortedMuts = hitungPeriode(sd, ed).data.sort((a, b) => new Date(a.date) - new Date(b.date));

        sortedMuts.forEach(m => {
            const typeLabel = m.type === 'income' ? 'Pemasukan' : 'Pengeluaran';
            const row = sheet.addRow([
                m.date.split('-').reverse().join('/'),
                m.category,
                m.description || '-',
                typeLabel,
                parseFloat(m.amount) || 0
            ]);

            row.getCell(5).numFmt = '"Rp "#,##0';

            if(m.type === 'income') row.getCell(4).font = { color: { argb: 'FF059669' }, bold: true };
            else row.getCell(4).font = { color: { argb: 'FFE11D48' }, bold: true };

            row.eachCell(cell => { cell.border = { top: {style:'thin'}, left: {style:'thin'}, bottom: {style:'thin'}, right: {style:'thin'} }; });
        });

        sheet.columns = [
            { width: 15 },
            { width: 25 },
            { width: 45 },
            { width: 20 },
            { width: 25 }
        ];

        const buffer = await workbook.xlsx.writeBuffer();
        const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });

        const url = window.URL.createObjectURL(blob);
        const anchor = document.createElement('a');
        anchor.href = url;
        anchor.download = `Laporan_Pawon_Nusantara_${startStr.replace(/\//g,'-')}_sd_${endStr.replace(/\//g,'-')}.xlsx`;
        document.body.appendChild(anchor);
        anchor.click();
        document.body.removeChild(anchor);
        window.URL.revokeObjectURL(url);

        hideLoading();
        showToast("Laporan Excel berhasil diunduh!", "success");
    } catch (err) {
        hideLoading();
        console.error(err);
        showToast("Gagal membuat file Excel.", "error");
    }
};

window.downloadLibraryExcel = async () => {
    if (!window.currentLibraryArchive || !window.currentLibraryMuts) return showToast("Data arsip belum termuat!", "error");

    showLoading("Menyiapkan File Excel...");
    try {
        const workbook = new ExcelJS.Workbook();
        const sheet = workbook.addWorksheet('Laporan Arsip Kas');

        const archive = window.currentLibraryArchive;
        const startStr = archive.startDate.split('-').reverse().join('/');
        const endStr = archive.endDate.split('-').reverse().join('/');

        // Menghitung Saldo Brankas Global (opsional, karena riwayat brankas terpisah dari mutasi kas)
        const totalBrankas = hitungSaldoBrankas();

        sheet.mergeCells('A1:E1');
        const titleCell = sheet.getCell('A1');
        titleCell.value = 'LAPORAN ARUS KAS (ARSIP) - PAWON NUSANTARA';
        titleCell.font = { name: 'Arial', size: 14, bold: true, color: { argb: 'FFFFFFFF' } };
        titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F2937' } };
        titleCell.alignment = { vertical: 'middle', horizontal: 'center' };

        sheet.mergeCells('A2:E2');
        const periodCell = sheet.getCell('A2');
        periodCell.value = `Periode: ${startStr} s/d ${endStr}`;
        periodCell.font = { name: 'Arial', size: 11, italic: true };
        periodCell.alignment = { vertical: 'middle', horizontal: 'center' };

        sheet.addRow([]);
        sheet.addRow(['REKAPITULASI KAS', '', '', '', '']).font = { bold: true };
        sheet.mergeCells('A4:E4');

        const rekapData = [
            ['Judul Arsip', archive.name],
            ['Total Pemasukan (Kas Masuk)', archive.totalIncome],
            ['Total Pengeluaran (Kas Keluar)', archive.totalExpense],
            ['Selisih Kas (Masuk - Keluar)', archive.netProfit],
            ['Total Saldo Brankas (Terkini)', totalBrankas]
        ];

        rekapData.forEach((row, idx) => {
            const r = sheet.addRow([row[0], row[1]]);
            r.getCell(1).font = { bold: true };
            if(idx > 0) r.getCell(2).numFmt = '"Rp "#,##0';

            let color = 'FFFFFFFF';
            if (idx === 1) color = 'FFD1FAE5';
            else if (idx === 2) color = 'FFFEE2E2';
            else if (idx === 3) color = 'FFFEF3C7';
            else if (idx === 4) color = 'FFE0F2FE';

            r.getCell(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: color } };
            r.getCell(2).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: color } };
            r.getCell(2).font = { bold: true };
        });

        // Tambahkan Catatan Jika Ada
        if(archive.notes && archive.notes.length > 0) {
            sheet.addRow([]);
            sheet.addRow(['CATATAN LAPORAN:', '', '', '', '']).font = { bold: true };
            archive.notes.forEach(note => {
                const r = sheet.addRow([`- ${note}`, '', '', '', '']);
                r.getCell(1).font = { italic: true };
                sheet.mergeCells(`A${r.number}:E${r.number}`);
            });
        }

        sheet.addRow([]);

        const headerRow = sheet.addRow(['Tanggal', 'Kategori', 'Keterangan', 'Tipe Transaksi', 'Nominal']);
        headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' } };
        headerRow.alignment = { horizontal: 'center' };
        headerRow.eachCell(cell => {
            cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF059669' } };
            cell.border = { top: {style:'thin'}, left: {style:'thin'}, bottom: {style:'thin'}, right: {style:'thin'} };
        });

        let sortedMuts = window.currentLibraryMuts.sort((a, b) => new Date(a.date) - new Date(b.date));

        sortedMuts.forEach(m => {
            const typeLabel = m.type === 'income' ? 'Pemasukan' : 'Pengeluaran';
            const row = sheet.addRow([
                m.date.split('-').reverse().join('/'),
                m.category,
                m.description || '-',
                typeLabel,
                parseFloat(m.amount) || 0
            ]);

            row.getCell(5).numFmt = '"Rp "#,##0';

            if(m.type === 'income') row.getCell(4).font = { color: { argb: 'FF059669' }, bold: true };
            else row.getCell(4).font = { color: { argb: 'FFE11D48' }, bold: true };

            row.eachCell(cell => { cell.border = { top: {style:'thin'}, left: {style:'thin'}, bottom: {style:'thin'}, right: {style:'thin'} }; });
        });

        sheet.columns = [ { width: 15 }, { width: 25 }, { width: 45 }, { width: 20 }, { width: 25 } ];

        const buffer = await workbook.xlsx.writeBuffer();
        const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });

        const url = window.URL.createObjectURL(blob);
        const anchor = document.createElement('a');
        anchor.href = url;
        anchor.download = `Laporan_Arsip_${archive.name.replace(/ /g, '_')}_${startStr.replace(/\//g,'-')}_sd_${endStr.replace(/\//g,'-')}.xlsx`;
        document.body.appendChild(anchor);
        anchor.click();
        document.body.removeChild(anchor);
        window.URL.revokeObjectURL(url);

        hideLoading();
        showToast("Arsip Excel berhasil diunduh!", "success");
    } catch (err) {
        hideLoading();
        console.error(err);
        showToast("Gagal membuat file Excel.", "error");
    }
};

window.onload = () => { initAuth(); window.switchTab('dashboard'); };