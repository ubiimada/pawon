// Login dan pemilihan layar: karyawan atau HR.
import { ambil, keluar, masuk, pantauLogin, pesanGagal, tersambung } from './data.js?v=d36a23fc';
import { bukaHr } from './hr.js?v=d36a23fc';
import { bukaKaryawan } from './karyawan.js?v=d36a23fc';
import { $, gambar, html } from './ui.js?v=d36a23fc';

const app = $('#app');
let pesanLogin = '';

const layarLogin = () => {
    gambar(app, html`<main class="login">
        <img src="ikon.svg" alt="">
        <h1>Murni HR</h1>
        <p>Absen, izin, dan slip gaji karyawan Murni Grup</p>
        <form>
            <div class="kolom"><label for="nama">Nomor HP atau email</label><input id="nama" autocomplete="username" required inputmode="email"><p class="ket">Karyawan memakai nomor HP, HR memakai email.</p></div>
            <div class="kolom"><label for="sandi">PIN atau password</label><input id="sandi" type="password" autocomplete="current-password" required></div>
            <p class="pesan-salah" role="alert" ${!pesanLogin && 'hidden'}>${pesanLogin}</p>
            <button class="tombol utama">Masuk</button>
        </form>
        <p class="ket" style="margin-top:20px">Karyawan yang lupa PIN bisa minta PIN baru ke HR.</p>
    </main>`);
    pesanLogin = '';
    $('form', app).addEventListener('submit', async (e) => {
        e.preventDefault();
        const tombol = $('button', app), pesan = $('.pesan-salah', app);
        pesan.hidden = true;
        tombol.disabled = true;
        tombol.setAttribute('aria-busy', 'true');
        try { await masuk($('#nama').value, $('#sandi').value); } catch (error) {
            pesan.textContent = pesanGagal(error);
            pesan.hidden = false;
            tombol.disabled = false;
            tombol.removeAttribute('aria-busy');
        }
    });
};

const bukaAkun = async (user) => {
    document.querySelectorAll('dialog').forEach((d) => d.close());
    if (!user) return layarLogin();
    gambar(app, html`<p class="memuat">Memuat...</p>`);
    try {
        const akun = await ambil('akun', user.uid);
        if (!akun?.aktif) {
            pesanLogin = 'Akun ini tidak aktif. Hubungi HR.';
            return await keluar();
        }
        await (akun.peran === 'hr' ? bukaHr(app, user.uid) : bukaKaryawan(app, akun.karyawanId));
    } catch (error) {
        gambar(app, html`<main class="login"><h1>Data belum bisa dimuat</h1><p>${pesanGagal(error)}</p><button class="tombol utama">Coba lagi</button></main>`);
        $('button', app).addEventListener('click', () => bukaAkun(user));
    }
};

if (tersambung) pantauLogin(bukaAkun);
else gambar(app, html`<main class="login"><img src="ikon.svg" alt=""><h1>Belum tersambung</h1><p>Database Murni HR belum dibuat. Untuk mencoba aplikasinya, jalankan server demo: node .claude/tools/demo-hr.mjs</p></main>`);
