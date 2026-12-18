import { auth, db, onAuthStateChanged, signInWithEmailAndPassword, sendPasswordResetEmail, signOut, onSnapshot, getPosCol, getPosDoc, deleteDoc, getDoc, setDoc } from './firebase-db.js?v=e3456b0c';
// Tambahan library Firestore untuk fitur Filter (Query) dan Tarik Data Manual (getDocs)
import { query, where, orderBy, limit, getDocs, doc, writeBatch } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";

let isAuthReady = false;

let tbChartInc = null, tbChartExp = null;
let dashChartInc = null;
let libChartInc = null, libChartExp = null;

let categories = [], mutations = [], trashMutations = [];
let pendingDeposits = [];
let windowAllCloseRegisters = [];
let brankasData = [], archivesData = [];
let tagihanData = [], hutangData = [];
let mulaiCatat = ''; // Tanggal mulai pencatatan. Tutup buku POS sebelum tanggal ini diabaikan.
let mutasiSiap = false, pengaturanSiap = false;
let namaManager = '';

// Kategori yang dibuat aplikasi sendiri: [nama, jenis, warna, ikon]
const KATEGORI_BAWAAN = [
    ['Setoran', 'income', '#10b981', 'ph-download-simple'],
    ['Saldo Awal', 'income', '#64748b', 'ph-flag'],
    ['Pindah ke Brankas', 'expense', '#f59e0b', 'ph-vault'],
    ['Cairkan dari Brankas', 'income', '#3b82f6', 'ph-upload-simple'],
    ['Pinjaman Masuk', 'income', '#0891b2', 'ph-handshake'],
    ['Bayar Pinjaman', 'expense', '#0891b2', 'ph-handshake'],
    ['Kasbon Keluar', 'expense', '#7c3aed', 'ph-user-minus'],
    ['Kasbon Kembali', 'income', '#7c3aed', 'ph-user-plus']
];
const kategoriBawaan = (nama) => KATEGORI_BAWAAN.some(k => k[0] === nama);
const HARI_SAMPAH = 30;

let expenseMode = 'single';
let bulkItems = [{ name: '', price: '' }];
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

// Setiap perubahan tersimpan bersama catatannya di Riwayat
const catatRiwayat = (batch, aksi, rincian = '') => batch.set(doc(getPosCol('finance_log')), { waktu: new Date().toISOString(), siapa: namaManager, aksi, rincian });
const ringkas = (m) => `${m.category} ${formatRp(m.amount)}, ${formatTgl(m.date)}${m.description ? `, ${m.description}` : ''}`;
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
            <span class="w-9 h-9 rounded-xl flex items-center justify-center text-white shrink-0" style="background-color: ${warna}"><i class="ph ${ikon} text-lg"></i></span>
            <div class="flex-1 min-w-0">
                <p class="text-sm font-semibold text-theme-text break-words">${esc(judul) || '-'}</p>
                <p class="mt-0.5 text-xs text-theme-muted">${esc(label)}, ${waktu}</p>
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
    window.applyDashboardFilter(); renderLaba();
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
        await simpan('Ganti PIN brankas', '', batch => batch.set(ref, { brankas_pin: baru }, { merge: true }));
        document.getElementById('form-pin').reset();
        document.getElementById('pin-bawaan').classList.add('hidden');
        showToast('PIN brankas diganti.', 'success');
    } catch(err) { console.error(err); showToast('PIN gagal diganti. Cek internet, lalu coba lagi.', 'error'); }
    finally { btn.disabled = false; }
};

const JUDUL_HALAMAN = { dashboard: 'Dashboard', laba: 'Laporan Laba', mutasi: 'Mutasi Kas', brankas: 'Brankas', tagihan: 'Tagihan dan Hutang', arsip: 'Tutup Buku', library: 'Library', kategori: 'Pengaturan', sampah: 'Sampah', riwayat: 'Riwayat Perubahan' };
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
            namaManager = staf.nama || user.email || '';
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
            snap.forEach(d => { const data = d.data(); if(!kategoriBawaan(data.name)) categories.push({ id: d.id, ...data }); });
            KATEGORI_BAWAAN.forEach(([name, type, color, icon]) => categories.push({ id: 'sys_' + name, name, type, color, icon, isSystem: true }));
            renderCategories(); updateCategoryDropdowns(); renderLaba();
        }, gagalMuat);

        // Menarik data mutasi (Filter dilonggarkan agar data lama yang belum punya label arsip tetap muncul)
        onSnapshot(getPosCol('finance_mutations'), (snap) => {
            mutations = []; trashMutations = []; const nowTime = new Date().getTime();
            snap.forEach(d => {
                const data = d.data();
                if(data.isDeleted) {
                    const delTime = new Date(data.deletedAt).getTime(); const diffDays = (nowTime - delTime) / (1000 * 3600 * 24);
                    if(diffDays > HARI_SAMPAH) deleteDoc(getPosDoc("finance_mutations", d.id));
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
            mutasiSiap = true;
            processPendingDeposits(); renderTagihan(); renderHutang(); isiFormMulai();
            window.checkPosRevisions();
            if(document.getElementById('loading-screen')) document.getElementById('loading-screen').classList.add('opacity-0', 'pointer-events-none');
        }, gagalMuat);

        onSnapshot(getPosCol('finance_brankas'), (snap) => {
            brankasData = [];
            snap.forEach(d => { brankasData.push({ id: d.id, ...d.data() }); });
            brankasData.sort((a, b) => new Date(b.date) - new Date(a.date) || new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
            renderBrankas(); isiFormMulai();
        }, gagalMuat);

        onSnapshot(getPosCol('finance_archives'), (snap) => {
            archivesData = [];
            snap.forEach(d => { archivesData.push({ id: d.id, ...d.data() }); });
            archivesData.sort((a, b) => b.timestamp - a.timestamp);
            renderArchives();
            calculateTotalKas();
        }, gagalMuat);

        onSnapshot(getPosCol('finance_settings'), (snap) => {
            const umum = snap.docs.find(d => d.id === 'umum')?.data() || {};
            mulaiCatat = umum.mulai || ''; pengaturanSiap = true;
            isiFormMulai(); processPendingDeposits();
        }, gagalMuat);

        onSnapshot(getPosCol('finance_tagihan'), (snap) => {
            tagihanData = snap.docs.map(d => ({ id: d.id, ...d.data() })); renderTagihan();
        }, gagalMuat);

        onSnapshot(getPosCol('finance_hutang'), (snap) => {
            hutangData = snap.docs.map(d => ({ id: d.id, ...d.data() })); renderHutang();
        }, gagalMuat);

        onSnapshot(getPosCol('close_registers'), (snap) => {
            windowAllCloseRegisters = [];
            snap.forEach(d => windowAllCloseRegisters.push({ id: d.id, ...d.data() }));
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

    angkaNaik('total-kas-display', total);
    angkaNaik('dash-real-kas', total);
};

const setoranDipilih = new Set();

// Setoran dianggap diterima kalau ada catatannya di kas, jadi daftarnya benar lagi setelah data Finance dikosongkan
const hitungSetoranTunggu = () => {
    const raw = pendingDeposits.filter(p => p.source === 'raw_transactions' && p.date >= mulaiCatat);
    if(!pengaturanSiap || (mulaiCatat && !mutasiSiap)) return raw;
    const dicatat = new Set(mutations.map(m => m.sourceId));
    const diterima = (cr) => {
        if(!mulaiCatat) return cr.finance_status === 'confirmed';
        return dicatat.has(cr.id) || (cr.finance_status === 'confirmed' && mutations.some(m => m.category === 'Setoran' && !m.sourceId && m.date === cr.tanggal));
    };
    // Catatan yang hanya berisi angsulan dari manager bukan setoran
    return [...raw, ...windowAllCloseRegisters.filter(cr => cr.setoranCashReal !== undefined && (cr.tanggal || '') >= mulaiCatat && !diterima(cr)).map(cr => ({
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
                <input type="checkbox" class="w-5 h-5 shrink-0 accent-[#047857]" ${setoranDipilih.has(d.id) ? 'checked' : ''} onchange="window.pilihSetoran('${d.id}', this.checked)">
                <span class="min-w-0">
                    <span class="block text-sm font-semibold text-theme-text">${formatTgl(d.date)}</span>
                    <span class="block text-xs text-theme-muted break-words">${esc(d.cashierName)}${d.time ? ', ' + esc(d.time) : ''}</span>
                    ${kembar(d) ? `<span class="block mt-0.5 text-xs font-semibold text-amber-500"><i class="ph ph-warning"></i> Ada setoran lain di tanggal ini</span>` : ''}
                </span>
            </label>
            <span class="text-sm font-bold text-theme-text whitespace-nowrap">${formatRp(d.amount)}</span>
            <button type="button" onclick="window.openConfirmDeposit('${d.id}')" class="h-11 px-4 rounded-xl text-sm font-bold bg-emerald-500 text-white">Terima</button>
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

window.terimaSetoranDipilih = () => {
    const daftar = pendingDeposits.filter(d => setoranDipilih.has(d.id));
    if(!daftar.length) return;
    window.showConfirmModal(`Terima ${daftar.length} setoran?`, `Total ${formatRp(daftar.reduce((tot, d) => tot + d.amount, 0))} masuk ke saldo kas sesuai angka tutup buku. Kalau ada uang yang selisih, terima setoran itu satu per satu.`, async () => {
        await siapkanRincian(daftar);
        await simpan('Terima setoran', `${daftar.length} setoran, total ${formatRp(daftar.reduce((tot, d) => tot + d.amount, 0))}`, batch => daftar.forEach(d => catatSetoran(batch, d, d.amount)));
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
                    <button type="button" onclick="window.syncPosRevision('${linkedMut.id}')" class="h-11 px-4 shrink-0 bg-theme-bg border border-theme-border text-theme-text rounded-xl text-sm font-bold">Tandai sudah sesuai</button>
                </div>`;
            }
        }
    });
    revContainer.innerHTML = revHtml;
};

window.syncPosRevision = async (mutId) => {
    try {
        const mut = mutations.find(m => m.id === mutId); const cr = windowAllCloseRegisters.find(c => c.id === mut?.sourceId); if(!cr) return;
        const keluar = Number(cr.pengeluaran) || 0; const rincian = await ambilRincianKasir(cr.tanggal, keluar);
        const desc = mut.posNominal === cr.setoranCashReal ? mut.description || '' : `[Update POS dr ${formatRp(mut.posNominal)}] ` + (mut.description || '');
        await simpan('Sesuaikan setoran dengan POS', `${formatTgl(cr.tanggal)}, setoran di POS ${formatRp(cr.setoranCashReal)}`, batch => batch.update(getPosDoc("finance_mutations", mutId), { posNominal: cr.setoranCashReal, posPengeluaran: keluar, posRincian: rincian, description: desc, updatedAt: new Date().toISOString() }));
        showToast("Ditandai sudah sesuai.", "success");
    } catch(e) { showToast(e.message, "error"); }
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

// Transaksi dibaca hanya saat tombolnya ditekan, supaya jatah baca harian Firebase tidak habis
let sedangTarikTransaksi = false;
window.fetchRawTransactionsForSetoran = async () => {
    if(sedangTarikTransaksi) return;
    sedangTarikTransaksi = true;
    showToast("Membaca transaksi...");
    let transaksi;
    try {
        if(mulaiCatat) {
            const snap = await getDocs(query(getPosCol('transactions'), where('tanggal', '>=', mulaiCatat)));
            transaksi = snap.docs.map(d => d.data()).filter(t => t.status === 'Aktif' && ['CASH', 'MIX'].includes(t.pembayaran)).map(t => t.pembayaran === 'MIX' ? { ...t, total: t.mixCash } : t);
        } else {
            const ambil = (metode) => getDocs(query(getPosCol('transactions'), where('status', '==', 'Aktif'), where('pembayaran', '==', metode)));
            const [cash, campur] = await Promise.all([ambil('CASH'), ambil('MIX')]);
            transaksi = [...cash.docs.map(d => d.data()), ...campur.docs.map(d => ({ ...d.data(), total: d.data().mixCash }))];
        }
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
        const rincian = m.bulkData?.length ? m.bulkData : m.posPengeluaran ? (m.posRincian?.length ? m.posRincian : [{ name: 'Rinciannya ada di POS', price: m.posPengeluaran }]) : [];
        const nota = rincian.length ? `
            <div class="mt-1 pl-12">
                <button type="button" onclick="window.toggleBulkAccordion('${m.id}')" class="min-h-[44px] flex items-center gap-1.5 text-sm font-semibold text-theme-accent">${m.posPengeluaran ? `Dipakai kasir ${formatRp(m.posPengeluaran)}` : `Rincian nota (${rincian.length})`} <i id="bulk-icon-${m.id}" class="ph ph-caret-down transition-transform"></i></button>
                <div id="bulk-acc-${m.id}" class="hidden pb-1 text-sm space-y-1.5">${rincian.map(b => `<div class="flex justify-between gap-3"><span class="text-theme-muted break-words min-w-0">${esc(b.name)}</span><span class="font-semibold text-theme-text shrink-0">${formatRp(b.price)}</span></div>`).join('')}</div>
            </div>` : '';
        let aksi = '';
        // Catatan awal hutang dan kasbon dihapus dari halaman Tagihan, supaya sisanya tetap cocok
        if(m.hutangId) aksi = m.hutangPeran === 'bayar' ? tombolIkon(`window.deleteMutation('${m.id}')`, 'ph-trash', 'Hapus pembayaran') : '';
        else if(!kategoriBawaan(m.category)) aksi = tombolIkon(`window.editMutation('${m.id}')`, 'ph-pencil-simple', 'Edit') + tombolIkon(`window.deleteMutation('${m.id}')`, 'ph-trash', 'Hapus');
        else if(m.category === 'Setoran') aksi = tombolIkon(`window.editMutation('${m.id}', true)`, 'ph-pencil-simple', 'Edit setoran') + tombolIkon(`window.batalSetoran('${m.id}')`, 'ph-arrow-u-up-left', 'Batalkan setoran');

        return barisData({
            ikon: kategoriDari(m.category)?.icon || 'ph-tag', warna: warnaKategori(m.category),
            judul: m.description, label: m.category, nominal: m.amount, masuk: type === 'income', aksi, bawah: nota,
            waktu: `${formatTgl(m.date)} ${formatJam(m.createdAt)}${m.updatedAt ? `, diedit ${formatEditTime(m.updatedAt)}` : ''}`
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
                <div class="flex-1 h-2 rounded-full bg-theme-bg overflow-hidden"><div class="batang h-full rounded-full" style="width: ${persen}%; background-color: ${warnaKategori(nama)}"></div></div>
                <span class="w-10 text-right text-xs text-theme-muted">${persen > 0 && persen < 1 ? '<1' : Math.round(persen)}%</span>
            </div>
        </div>`;
}).join('');

window.deleteMutation = (id) => {
    window.showConfirmModal('Pindah ke Sampah', 'Data masih bisa dipulihkan dari Sampah selama 30 hari.', async () => {
        await simpan('Hapus ke Sampah', ringkas(mutations.find(m => m.id === id)), batch => batch.update(getPosDoc("finance_mutations", id), { isDeleted: true, deletedAt: new Date().toISOString() })); showToast("Dipindah ke Sampah.");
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
            const lama = mutations.find(m => m.id === id);
            if(!lama || lama.isArchived) throw new Error('Data ini sudah dihapus atau masuk tutup buku.');
            await simpan('Edit pengeluaran', `${ringkas(lama)} menjadi ${ringkas(payload)}`, batch => batch.update(getPosDoc("finance_mutations", id), payload));
        } else {
            payload.createdAt = new Date().toISOString();
            await simpan('Catat pengeluaran', ringkas(payload), batch => batch.set(doc(getPosCol("finance_mutations")), payload));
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
            const lama = mutations.find(m => m.id === id);
            if(!lama || lama.isArchived) throw new Error('Data ini sudah dihapus atau masuk tutup buku.');
            await simpan('Edit pemasukan', `${ringkas(lama)} menjadi ${ringkas(payload)}`, batch => batch.update(getPosDoc("finance_mutations", id), payload));
        } else {
            payload.createdAt = new Date().toISOString();
            await simpan('Catat pemasukan', ringkas(payload), batch => batch.set(doc(getPosCol("finance_mutations")), payload));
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
    document.getElementById('brankas-modal').classList.remove('hidden');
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
            const batch = writeBatch(db);
            if(mLink) { batch.update(getPosDoc("finance_mutations", mLink.id), { isDeleted: true, deletedAt: new Date().toISOString() }); }
            batch.delete(getPosDoc("finance_brankas", id));
            catatRiwayat(batch, 'Hapus transaksi brankas', ringkasBrankas(brankasData.find(b => b.id === id)));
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
        catatRiwayat(batch, id ? 'Edit transaksi brankas' : 'Catat transaksi brankas', (lama ? ringkasBrankas(lama) + ' menjadi ' : '') + ringkasBrankas(bPayload));
        await batch.commit();
        showToast("Transaksi brankas tersimpan.", "success"); window.closeModal('brankas-modal');
    } catch(e) { showToast(e.message, 'error'); } finally { btn.innerHTML = origText; btn.disabled = false; }
});

const renderCategories = () => {
    ['income', 'expense'].forEach(type => {
        document.getElementById(`cat-${type}-list`).innerHTML = categories.filter(c => c.type === type).map(c => `
            <div class="flex items-center gap-3 py-1.5 min-h-[56px]">
                <span class="w-9 h-9 rounded-xl flex items-center justify-center text-white shrink-0" style="background-color: ${c.color}"><i class="ph ${c.icon || 'ph-tag'} text-lg"></i></span>
                <span class="flex-1 min-w-0 text-sm font-semibold text-theme-text break-words">${esc(c.name)}<span class="block text-xs font-normal text-theme-muted">${PILIHAN_LABA[c.type][aturanLaba(c.name, c.type)]}</span></span>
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
    isiPilihanLaba(type, 'hitung');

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
    isiPilihanLaba(cat.type, aturanLaba(cat.name, cat.type));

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
        const laba = document.getElementById('cat-laba').value;

        if(!id || (id && name.toLowerCase() !== (oldName || '').toLowerCase())) {
            if(categories.some(c => c.name.toLowerCase() === name.toLowerCase())) throw new Error("Nama kategori sudah digunakan!");
        }

        if (id) {
            const batch = writeBatch(db);
            batch.update(getPosDoc("finance_categories", id), { name, type, color, icon, laba });
            if(name !== oldName && oldName) {
                const mutsToUpdate = mutations.filter(m => m.category === oldName);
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
    if(terikat) return showToast(`Kategori ini masih dipakai ${terikat.nama} di halaman Tagihan.`, 'error');
    window.showConfirmModal(`Hapus kategori ${nama}?`, dipakai ? `${dipakai} transaksi memakai kategori ini. Transaksinya tetap ada dengan nama yang sama, tapi warna dan ikonnya hilang.` : 'Kategori ini belum dipakai transaksi mana pun.', async () => {
        await simpan('Hapus kategori', nama, batch => batch.delete(getPosDoc("finance_categories", id))); showToast("Kategori dihapus.");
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
        catatRiwayat(batch, 'Pulihkan dari Sampah', ringkas(m));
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
        catatRiwayat(batch, 'Simpan tutup buku', `${name}, ${mutToArchive.length} transaksi, selisih kas ${formatRp(totIn - totOut)}`);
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
    if(nama === 'Setoran') return 'hitung';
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

// Termasuk transaksi yang sudah ditutup buku
const hitungLaba = (bulan) => {
    const hasil = { masuk: {}, biaya: {}, luar: {}, totalMasuk: 0, totalBiaya: 0, jumlah: 0 };
    mutations.filter(m => (m.date || '').startsWith(bulan)).forEach(m => {
        const amount = parseFloat(m.amount) || 0; const masuk = m.type === 'income'; const aturan = aturanLaba(m.category, m.type);
        const tambah = (grup, nilai, nama = m.category) => { hasil[grup][nama] = (hasil[grup][nama] || 0) + nilai; };
        // Penjualan yang langsung dipakai kasir tidak pernah masuk kas, tapi tetap uang masuk dan biaya
        if(m.posPengeluaran) { tambah('masuk', m.posPengeluaran); tambah('biaya', m.posPengeluaran, KELUAR_KASIR); hasil.totalMasuk += m.posPengeluaran; hasil.totalBiaya += m.posPengeluaran; }
        hasil.jumlah++;
        if(aturan === 'luar') return tambah('luar', masuk ? amount : -amount);
        if(masuk && aturan === 'hitung') { tambah('masuk', amount); hasil.totalMasuk += amount; return; }
        const biaya = masuk ? -amount : amount;
        tambah('biaya', biaya); hasil.totalBiaya += biaya;
    });
    hasil.laba = hasil.totalMasuk - hasil.totalBiaya;
    return hasil;
};

window.geserBulanLaba = (n) => { 
    const tujuan = geserBulan(bulanLaba, n);
    if(tujuan > getTodayYMD().slice(0, 7)) return;
    bulanLaba = tujuan; renderLaba();
};

const renderLaba = () => {
    if(document.getElementById('tab-laba').classList.contains('hidden')) return;
    const bulanIni = getTodayYMD().slice(0, 7); const bulanLalu = geserBulan(bulanLaba, -1);
    const kini = hitungLaba(bulanLaba); const lalu = hitungLaba(bulanLalu);
    const isi = (id, teks) => { document.getElementById(id).innerText = teks; };

    isi('laba-bulan', namaBulan(bulanLaba));
    document.getElementById('laba-maju').disabled = bulanLaba >= bulanIni;
    isi('laba-judul', `${kini.laba < 0 ? 'Rugi' : 'Laba'} ${namaBulan(bulanLaba)}${bulanLaba === bulanIni ? ', masih berjalan' : ''}`);
    angkaNaik('laba-total', Math.abs(kini.laba));
    isi('laba-masuk', formatRp(kini.totalMasuk)); isi('laba-biaya', formatRp(kini.totalBiaya));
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
                <span class="flex items-center gap-2.5 min-w-0 font-semibold text-theme-text"><span class="w-2.5 h-2.5 rounded-full shrink-0" style="background-color: ${warnaKategori(n)}"></span><span class="min-w-0 break-words">${esc(n)}</span></span>
                <span class="text-right shrink-0"><span class="block font-bold text-theme-text">${nilai(kini[grup][n] || 0)}</span><span class="block text-xs text-theme-muted">${namaBulan(bulanLalu, 'short')}: ${nilai(lalu[grup][n] || 0)}</span></span>
            </div>`).join('') || `<p class="py-4 text-sm text-theme-muted">${pesan}</p>`;
    };
    daftar('laba-masuk-list', 'masuk', 'Belum ada uang masuk.');
    daftar('laba-biaya-list', 'biaya', 'Belum ada biaya.');
    daftar('laba-luar-list', 'luar', 'Tidak ada.');

    const bulan6 = [-5, -4, -3, -2, -1, 0].map(n => geserBulan(bulanLaba, n)); const data6 = bulan6.map(b => hitungLaba(b).laba);
    const { teks, garis } = warnaGrafik(); const huruf = { size: 12, family: 'Plus Jakarta Sans' };
    if(grafikLaba) grafikLaba.destroy();
    grafikLaba = new Chart(document.getElementById('laba-grafik').getContext('2d'), {
        type: 'bar',
        data: { labels: bulan6.map(b => namaBulan(b, 'short').split(' ')[0]), datasets: [{ data: data6, backgroundColor: data6.map(n => n < 0 ? '#f43f5e' : '#10b981'), borderRadius: 6, maxBarThickness: 48 }] },
        options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false }, tooltip: { callbacks: { label: (c) => formatRp(c.raw) } } },
            scales: { x: { grid: { display: false }, ticks: { color: teks, font: huruf } }, y: { grid: { color: garis }, ticks: { color: teks, font: huruf, callback: (n) => n === 0 ? '0' : `${(n / 1000000).toLocaleString('id-ID')} jt` } } } }
    });
};

// ---------- Mulai pencatatan ----------
const isiFormMulai = () => {
    if(!pengaturanSiap || !mutasiSiap || document.getElementById('form-mulai').contains(document.activeElement)) return;
    const nilai = (n) => n ? Number(n).toLocaleString('id-ID') : '';
    document.getElementById('mulai-tanggal').value = mulaiCatat || getTodayYMD();
    document.getElementById('mulai-kas').value = nilai(mutations.find(m => m.id === 'saldo_awal')?.amount);
    document.getElementById('mulai-brankas').value = nilai(brankasData.find(b => b.id === 'saldo_awal')?.amount);
    const lama = mutations.filter(m => m.id !== 'saldo_awal' && (!mulaiCatat || m.date < mulaiCatat)).length;
    const info = document.getElementById('mulai-peringatan');
    info.classList.toggle('hidden', !lama);
    info.innerText = mulaiCatat ? `Ada ${lama} transaksi bertanggal sebelum tanggal mulai. Transaksi itu tetap dihitung di saldo.` : `Masih ada ${lama} transaksi lama. Kosongkan dulu data percobaan supaya saldonya tidak bercampur.`;
};

window.simpanMulai = async (e) => {
    e.preventDefault(); if(!isAuthReady || !mutasiSiap) return;
    const btn = document.getElementById('btn-mulai'); btn.disabled = true;
    try {
        const mulai = document.getElementById('mulai-tanggal').value;
        const kas = parseCurrencyStr(document.getElementById('mulai-kas').value); const brankas = parseCurrencyStr(document.getElementById('mulai-brankas').value);
        if(mulai > getTodayYMD()) throw new Error('Tanggal mulai tidak boleh setelah hari ini.');
        const lama = mutations.find(m => m.id === 'saldo_awal');
        if(lama?.isArchived && (lama.amount !== kas || lama.date !== mulai)) throw new Error('Saldo awal sudah masuk tutup buku. Kembalikan arsipnya dari Library dulu.');
        const sisaBrankas = hitungSaldoBrankas() - (brankasData.find(b => b.id === 'saldo_awal')?.amount || 0) + brankas;
        if(sisaBrankas < 0) throw new Error('Saldo brankas awal terlalu kecil, karena sudah ada uang yang dicairkan.');
        const dibuat = lama?.createdAt || new Date().toISOString();
        await simpan('Atur awal pencatatan', `Mulai ${formatTgl(mulai)}, kas ${formatRp(kas)}, brankas ${formatRp(brankas)}`, batch => {
            batch.set(getPosDoc('finance_settings', 'umum'), { mulai }, { merge: true });
            const refKas = getPosDoc('finance_mutations', 'saldo_awal'); const refBrankas = getPosDoc('finance_brankas', 'saldo_awal');
            if(!lama?.isArchived) {
                if(kas) batch.set(refKas, { type: 'income', date: mulai, category: 'Saldo Awal', amount: kas, description: 'Saldo awal kas', createdAt: dibuat, isDeleted: false, isArchived: false });
                else batch.delete(refKas);
            }
            if(brankas) batch.set(refBrankas, { type: 'in_external', date: mulai, amount: brankas, description: 'Saldo awal brankas', createdAt: dibuat });
            else batch.delete(refBrankas);
        });
        showToast('Awal pencatatan tersimpan.', 'success');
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
    const urut = tagihanData.map(t => { const b = bulanTagihan(t); return { t, ...b, tempo: tempoTagihan(t, b.tunggu[0] || b.berikut) }; }).sort((a, b) => a.tempo.localeCompare(b.tempo));
    const total = tagihanData.reduce((tot, t) => tot + t.jumlah, 0);
    document.getElementById('tagihan-info').innerText = total ? `Sekitar ${formatRp(total)} per bulan` : 'Dibayar setiap bulan';
    document.getElementById('tagihan-list').innerHTML = urut.map(({ t, tunggu, berikut, tempo }) => {
        const telat = tunggu.length > 0 && hariMenuju(tempo) < 0;
        const status = tunggu.length ? `${namaBulan(tunggu[0])}, ${teksTempo(tempo)}${tunggu.length > 1 ? `. ${tunggu.length} bulan belum dibayar` : ''}` : `${t.mulai === berikut ? 'Belum mulai ditagih' : 'Sudah dibayar'}. Berikutnya ${formatTgl(tempo)}`;
        return `<div class="px-4 py-3">
            <div class="flex items-start justify-between gap-3">
                <div class="min-w-0"><p class="text-sm font-semibold text-theme-text break-words">${esc(t.nama)}</p><p class="mt-0.5 text-xs text-theme-muted">${esc(t.kategori)}</p></div>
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

const isiKategoriKeluar = (id, nilai = '') => {
    const sel = document.getElementById(id);
    sel.innerHTML = '<option value="">Pilih kategori</option>' + categories.filter(c => c.type === 'expense' && !c.isSystem).map(c => `<option value="${esc(c.name)}">${esc(c.name)}</option>`).join('');
    pilihOpsi(sel, nilai);
};

let idDiedit = '';
window.bukaTagihan = (id = '') => {
    const t = tagihanData.find(x => x.id === id); idDiedit = id;
    document.getElementById('tagihan-form').reset();
    document.getElementById('tagihan-modal-judul').innerText = t ? 'Edit tagihan' : 'Tambah tagihan rutin';
    const bulanIni = getTodayYMD().slice(0, 7);
    document.getElementById('tg-mulai').innerHTML = [...new Set([t?.mulai, bulanIni, geserBulan(bulanIni, 1)].filter(Boolean))].map(b => `<option value="${b}">${namaBulan(b)}</option>`).join('');
    isiKategoriKeluar('tg-kategori', t?.kategori);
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

// ---------- Hutang dan kasbon ----------
// awal = catatan kas saat uang pertama kali berpindah, bayar = catatan setiap pembayaran
const JENIS_HUTANG = {
    belanja: { label: 'Belanja belum dibayar', bayar: ['expense', null], tombol: 'Bayar' },
    pinjam: { label: 'Kita pinjam uang', awal: ['income', 'Pinjaman Masuk'], bayar: ['expense', 'Bayar Pinjaman'], tombol: 'Bayar', kas: 'Uangnya masuk ke kas' },
    kasbon: { label: 'Kasbon', awal: ['expense', 'Kasbon Keluar'], bayar: ['income', 'Kasbon Kembali'], tombol: 'Terima', kas: 'Uangnya diambil dari kas' }
};
const bayaranHutang = (h) => mutations.filter(m => m.hutangId === h.id && m.hutangPeran === 'bayar');
const sisaHutang = (h) => Math.max(0, h.jumlah - bayaranHutang(h).reduce((tot, m) => tot + (parseFloat(m.amount) || 0), 0));

const barisHutang = (h) => {
    const jenis = JENIS_HUTANG[h.jenis]; const bayaran = bayaranHutang(h); const sisa = sisaHutang(h); const telat = sisa > 0 && h.tempo && hariMenuju(h.tempo) < 0;
    const tempo = h.tempo ? teksTempo(h.tempo) : '';
    return `<div class="px-4 py-3">
        <div class="flex items-start justify-between gap-3">
            <div class="min-w-0"><p class="text-sm font-semibold text-theme-text break-words">${esc(h.nama)}</p><p class="mt-0.5 text-xs text-theme-muted break-words">${jenis.label}, ${formatTgl(h.tanggal)}${h.keterangan ? `, ${esc(h.keterangan)}` : ''}</p></div>
            <div class="text-right shrink-0"><p class="text-sm font-bold text-theme-text whitespace-nowrap">${sisa ? formatRp(sisa) : 'Lunas'}</p>${sisa !== h.jumlah ? `<p class="text-xs text-theme-muted whitespace-nowrap">dari ${formatRp(h.jumlah)}</p>` : ''}</div>
        </div>
        ${sisa && bayaran.length ? `<div class="mt-2 h-2 rounded-full bg-theme-bg overflow-hidden" role="img" aria-label="Sudah dibayar ${Math.round((h.jumlah - sisa) / h.jumlah * 100)}%"><div class="batang h-full rounded-full bg-emerald-500" style="width: ${(h.jumlah - sisa) / h.jumlah * 100}%"></div></div>` : ''}
        ${sisa && tempo ? `<p class="mt-1 text-sm ${telat ? 'font-semibold text-rose-500' : 'text-theme-muted'}"><i class="ph ${telat ? 'ph-warning-circle' : 'ph-calendar'}"></i> ${tempo[0].toUpperCase() + tempo.slice(1)}</p>` : ''}
        ${bayaran.length ? `<details class="text-sm"><summary class="min-h-[44px] flex items-center gap-1.5 font-semibold text-theme-accent cursor-pointer">Riwayat pembayaran (${bayaran.length}) <i class="ph ph-caret-down"></i></summary><div class="pb-2 space-y-1.5">${bayaran.map(m => `<div class="flex justify-between gap-3"><span class="text-theme-muted">${formatTgl(m.date)}</span><span class="font-semibold text-theme-text">${formatRp(m.amount)}</span></div>`).join('')}</div></details>` : ''}
        <div class="mt-2 flex items-center gap-1">
            ${sisa ? `<button type="button" onclick="window.bukaBayarHutang('${h.id}')" class="tombol-biasa">${jenis.tombol}</button>` : ''}
            <span class="flex ml-auto">${tombolIkon(`window.bukaHutang('${h.id}')`, 'ph-pencil-simple', 'Edit')}${tombolIkon(`window.hapusHutang('${h.id}')`, 'ph-trash', 'Hapus')}</span>
        </div>
    </div>`;
};

const renderHutang = () => {
    const urut = [...hutangData].sort((a, b) => (a.tempo || '9999').localeCompare(b.tempo || '9999') || a.tanggal.localeCompare(b.tanggal));
    const aktif = urut.filter(h => sisaHutang(h) > 0); const lunas = urut.filter(h => !sisaHutang(h));
    const jumlah = (kasbon) => aktif.filter(h => (h.jenis === 'kasbon') === kasbon).reduce((tot, h) => tot + sisaHutang(h), 0);
    document.getElementById('hutang-info').innerText = [jumlah(false) && `Hutang kita ${formatRp(jumlah(false))}`, jumlah(true) && `Kasbon di orang ${formatRp(jumlah(true))}`].filter(Boolean).join('. ').replaceAll('Rp ', 'Rp\u00a0') || 'Tidak ada yang belum lunas';
    document.getElementById('hutang-list').innerHTML = (aktif.map(barisHutang).join('') || kosong('ph-handshake', 'Belanja tempo, pinjaman, dan kasbon karyawan dicatat di sini sampai lunas.'))
        + (lunas.length ? `<details><summary class="px-4 min-h-[48px] flex items-center gap-1.5 text-sm font-semibold text-theme-muted cursor-pointer">Sudah lunas (${lunas.length}) <i class="ph ph-caret-down"></i></summary><div class="divide-y divide-theme-border">${lunas.map(barisHutang).join('')}</div></details>` : '');
    renderPerluDitangani();
};

window.pilihJenisHutang = () => {
    const jenis = document.getElementById('ht-jenis').value;
    document.getElementById('ht-kategori-baris').classList.toggle('hidden', jenis !== 'belanja');
    document.getElementById('ht-kategori').required = jenis === 'belanja';
    document.getElementById('ht-kas-baris').classList.toggle('hidden', !JENIS_HUTANG[jenis].awal || Boolean(idDiedit));
    document.getElementById('ht-kas-teks').innerText = JENIS_HUTANG[jenis].kas || '';
};

window.bukaHutang = (id = '') => {
    const h = hutangData.find(x => x.id === id); idDiedit = id;
    document.getElementById('hutang-form').reset();
    document.getElementById('hutang-modal-judul').innerText = h ? 'Edit hutang atau kasbon' : 'Tambah hutang atau kasbon';
    isiKategoriKeluar('ht-kategori', h?.kategori);
    document.getElementById('ht-tanggal').value = h?.tanggal || getTodayYMD(); document.getElementById('ht-kas').checked = true;
    if(h) {
        document.getElementById('ht-jenis').value = h.jenis; document.getElementById('ht-nama').value = h.nama; document.getElementById('ht-ket').value = h.keterangan || '';
        document.getElementById('ht-jumlah').value = h.jumlah.toLocaleString('id-ID'); document.getElementById('ht-tempo').value = h.tempo || '';
    }
    // Jumlah dan tanggal terikat dengan catatan kas, jadi hanya bisa diubah dengan menghapus lalu mencatat ulang
    ['ht-jenis', 'ht-jumlah', 'ht-tanggal'].forEach(x => { document.getElementById(x).disabled = Boolean(h); });
    window.pilihJenisHutang();
    window.openModal('hutang-modal');
};

pasangForm('hutang', async () => {
    const isi = (x) => document.getElementById(x).value;
    const jenis = isi('ht-jenis'); const aturan = JENIS_HUTANG[jenis];
    const data = { nama: isi('ht-nama').trim(), tempo: isi('ht-tempo'), keterangan: isi('ht-ket').trim(), kategori: jenis === 'belanja' ? isi('ht-kategori') : '' };
    if(!data.nama) throw new Error('Nama belum diisi.');
    if(data.tempo && data.tempo < isi('ht-tanggal')) throw new Error('Jatuh tempo tidak boleh sebelum tanggalnya.');
    if(idDiedit) {
        await simpan('Edit hutang atau kasbon', `${data.nama}${data.tempo ? `, jatuh tempo ${formatTgl(data.tempo)}` : ''}`, batch => batch.update(getPosDoc('finance_hutang', idDiedit), data));
        return 'Perubahan tersimpan.';
    }
    Object.assign(data, { jenis, jumlah: parseCurrencyStr(isi('ht-jumlah')), tanggal: isi('ht-tanggal') });
    if(!(data.jumlah > 0)) throw new Error('Jumlah harus lebih dari 0.');
    const ref = doc(getPosCol('finance_hutang'));
    await simpan('Catat hutang atau kasbon', `${aturan.label}, ${data.nama}, ${formatRp(data.jumlah)}`, batch => {
        batch.set(ref, data);
        if(aturan.awal && document.getElementById('ht-kas').checked) batch.set(doc(getPosCol('finance_mutations')), {
            type: aturan.awal[0], category: aturan.awal[1], date: data.tanggal, amount: data.jumlah, description: data.nama + (data.keterangan ? ` - ${data.keterangan}` : ''),
            hutangId: ref.id, hutangPeran: 'awal', createdAt: new Date().toISOString(), isDeleted: false, isArchived: false
        });
    });
    return 'Tersimpan.';
});

window.hapusHutang = (id) => {
    const h = hutangData.find(x => x.id === id); if(!h) return;
    if(bayaranHutang(h).length) return showToast(sisaHutang(h) ? 'Sudah ada pembayarannya. Hapus pembayaran itu di Mutasi Kas dulu.' : 'Yang sudah lunas disimpan sebagai catatan.', 'error');
    const awal = mutations.find(m => m.hutangId === id && m.hutangPeran === 'awal');
    if(awal?.isArchived) return showToast('Catatan kasnya sudah masuk tutup buku. Kembalikan arsipnya dari Library dulu.', 'error');
    window.showConfirmModal(`Hapus catatan ${h.nama}?`, `${JENIS_HUTANG[h.jenis].label} ${formatRp(h.jumlah)} dihapus permanen.${awal ? ' Saldo kas kembali seperti sebelum dicatat.' : ''}`, async () => {
        await simpan('Hapus hutang atau kasbon', `${JENIS_HUTANG[h.jenis].label}, ${h.nama}, ${formatRp(h.jumlah)}`, batch => {
            batch.delete(getPosDoc('finance_hutang', id));
            if(awal) batch.delete(getPosDoc('finance_mutations', awal.id));
        });
        showToast('Catatan dihapus.', 'success');
    }, 'Hapus');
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
    const t = tagihanData.find(x => x.id === id); if(!t) return;
    const { tunggu, berikut } = bulanTagihan(t);
    bukaBayar({ tagihanId: id }, `Bayar ${t.nama}`, `Mengurangi saldo kas dan masuk kategori ${t.kategori}.`, t.jumlah, tunggu.length ? tunggu : [berikut]);
};
window.bukaBayarHutang = (id) => {
    const h = hutangData.find(x => x.id === id); if(!h) return;
    const masuk = h.jenis === 'kasbon';
    bukaBayar({ hutangId: id }, `${masuk ? 'Terima dari' : 'Bayar'} ${h.nama}`, `Sisa ${formatRp(sisaHutang(h))}. Boleh dicicil, ubah saja jumlahnya. Saldo kas ${masuk ? 'bertambah' : 'berkurang'}.`, sisaHutang(h));
};

pasangForm('bayar', async () => {
    const amount = parseCurrencyStr(document.getElementById('by-jumlah').value); const ket = document.getElementById('by-ket').value.trim();
    const data = { date: document.getElementById('by-tanggal').value, amount, createdAt: new Date().toISOString(), isDeleted: false, isArchived: false };
    if(!(amount > 0)) throw new Error('Jumlah harus lebih dari 0.');
    if(dibayar.tagihanId) {
        const t = tagihanData.find(x => x.id === dibayar.tagihanId); if(!t) throw new Error('Tagihan ini sudah dihapus.');
        const bulan = document.getElementById('by-bulan').value;
        if(mutations.some(m => m.tagihanId === t.id && m.tagihanBulan === bulan)) throw new Error(`${t.nama} ${namaBulan(bulan)} sudah dibayar.`);
        Object.assign(data, { type: 'expense', category: t.kategori, description: `${t.nama} ${namaBulan(bulan)}${ket ? ` - ${ket}` : ''}`, tagihanId: t.id, tagihanBulan: bulan });
    } else {
        const h = hutangData.find(x => x.id === dibayar.hutangId); if(!h) throw new Error('Catatan ini sudah dihapus.');
        if(amount > sisaHutang(h)) throw new Error(`Sisanya hanya ${formatRp(sisaHutang(h))}.`);
        const [type, kategori] = JENIS_HUTANG[h.jenis].bayar;
        Object.assign(data, { type, category: kategori || h.kategori, description: h.nama + (ket ? ` - ${ket}` : ''), hutangId: h.id, hutangPeran: 'bayar' });
    }
    await simpan(dibayar.tagihanId ? 'Bayar tagihan' : data.type === 'income' ? 'Terima kasbon' : 'Bayar hutang', ringkas(data), batch => batch.set(doc(getPosCol('finance_mutations')), data));
    return 'Pembayaran tercatat di kas.';
});

// ---------- Yang perlu ditangani, di Dashboard ----------
const renderPerluDitangani = () => {
    if(!mutasiSiap || !pengaturanSiap) return;
    const daftar = []; const tambah = (ikon, judul, info, tombol, aksi, tempo = '') => daftar.push({ ikon, judul, info: info.replaceAll('Rp ', 'Rp\u00a0'), tombol, aksi, tempo, telat: tempo !== '' && hariMenuju(tempo) < 0 });
    if(!mulaiCatat) tambah('ph-flag', 'Atur awal pencatatan', 'Isi tanggal mulai, saldo kas, dan saldo brankas.', 'Atur', "window.switchTab('kategori')");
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
    let totIn = 0, totOut = 0; let catOut = {}; let keBrankas = 0, dariBrankas = 0, saldoAwal = 0;

    dates.forEach(dStr => {
        const parts = dStr.split('-'); labels.push(parts[2] + '/' + parts[1]);
        let dayIn = 0, dayOut = 0;
        mutations.filter(m => m.date === dStr && !m.isDeleted).forEach(m => {
            const amount = parseFloat(m.amount) || 0;
            if(m.category === 'Pindah ke Brankas') keBrankas += amount;
            if(m.category === 'Cairkan dari Brankas') dariBrankas += amount;
            if(m.category === 'Saldo Awal') saldoAwal += amount;
            if(m.type === 'income') { dayIn += amount; totIn += amount; }
            else {
                dayOut += amount; totOut += amount;
                catOut[m.category] = (catOut[m.category] || 0) + amount;
            }
        });
        incomeData.push(dayIn); expenseData.push(dayOut);
    });

    angkaNaik('dash-tot-in', totIn);
    angkaNaik('dash-tot-out', totOut);
    angkaNaik('dash-net', totIn - totOut);
    // Uang yang dipindah ke atau dari brankas bukan belanja dan bukan penjualan
    document.getElementById('dash-in-info').innerText = [saldoAwal && `${formatRp(saldoAwal)} saldo awal`, dariBrankas && `${formatRp(dariBrankas)} dari brankas`].filter(Boolean).map((t, i) => i ? ` dan ${t}` : `Termasuk ${t}`).join('');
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