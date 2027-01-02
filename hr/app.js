// Login dan pemilihan layar: karyawan atau HR.
import { ambil, buatSandiSendiri, emailTerakhir, keluar, kirimLinkSandi, loginKedaluwarsa, masuk, pantauLogin, pesanGagal, simpan, sudahSandiSendiri, tersambung, waktuServer } from './data.js?v=0e778b0a';
import { bukaHr, ikutAbsen } from './hr.js?v=0e778b0a';
import { bukaKaryawan } from './karyawan.js?v=0e778b0a';
import { $, dialog, gambar, html, isian, logoMain, pasangRiak, toast, memuat } from './ui.js?v=0e778b0a';

const app = $('#app');
pasangRiak();
let pesanLogin = '';

const layarLogin = () => {
    gambar(app, html`<main class="login">
        <header>${logoMain()}<h1>Asta Socia</h1><p>Sistem HR terpadu Murni Grup</p></header>
        <form>
            <div class="kolom"><label for="nama">Email</label><input id="nama" type="email" autocomplete="username" value="${emailTerakhir()}" required></div>
            <div class="kolom"><label for="sandi">Password</label><input id="sandi" type="password" autocomplete="current-password" required></div>
            <p class="pesan-salah" role="alert" ${!pesanLogin && 'hidden'}>${pesanLogin}</p>
            <button class="tombol utama">Masuk</button>
        </form>
        <p class="ket">Karyawan baru: pakai password sementara dari HR, atau tautan di email undangan. Cek juga folder Spam. <button type="button" class="tautan" data-lupa>Lupa password?</button></p>
    </main>`);
    pesanLogin = '';
    if ($('#nama').value) $('#sandi').focus();
    $('[data-lupa]', app).addEventListener('click', () => dialog({
        judul: 'Buat password baru', tombol: 'Kirim email',
        isi: html`${isian('email', 'Email', { jenis: 'email', nilai: $('#nama').value, atribut: 'required autocomplete="username"' })}<p>Kami kirim tautan untuk membuat password baru. Cek juga folder Spam.</p>`,
        simpan: async ({ email }) => {
            await kirimLinkSandi(email).catch((error) => { if (error.code !== 'auth/user-not-found') throw error; });
            toast('Kalau email itu terdaftar, tautannya sudah dikirim');
        },
    }));
    $('form', app).addEventListener('submit', async (e) => {
        e.preventDefault();
        const tombol = $('button.utama', app), pesan = $('.pesan-salah', app);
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

// Akun dengan password sementara dari HR baru bisa dipakai setelah orangnya membuat password sendiri
const layarSandiBaru = (user) => {
    const atribut = 'required minlength="8" autocomplete="new-password"';
    gambar(app, html`<main class="login">
        <header>${logoMain()}<h1>Buat password sendiri</h1><p>Password dari HR hanya untuk masuk pertama kali</p></header>
        <form>
            <input type="email" autocomplete="username" value="${user.email}" hidden>
            ${isian('baru', 'Password baru', { jenis: 'password', atribut, ket: 'Minimal 8 karakter' })}${isian('ulang', 'Ulangi password baru', { jenis: 'password', atribut })}
            <p class="pesan-salah" role="alert" hidden></p>
            <button class="tombol utama">Simpan dan lanjut</button>
        </form>
        <p class="ket">Masuk sebagai ${user.email}. <button type="button" class="tautan" data-keluar>Keluar</button></p>
    </main>`);
    $('#f-baru').focus();
    $('[data-keluar]', app).addEventListener('click', keluar);
    $('form', app).addEventListener('submit', async (e) => {
        e.preventDefault();
        const tombol = $('button.utama', app), pesan = $('.pesan-salah', app);
        pesan.hidden = true;
        tombol.disabled = true;
        tombol.setAttribute('aria-busy', 'true');
        try {
            if ($('#f-baru').value !== $('#f-ulang').value) throw new Error('Password baru dan ulangannya berbeda.');
            await buatSandiSendiri($('#f-baru').value);
            toast('Password disimpan');
            await bukaAkun(user);
        } catch (error) {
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
    if (loginKedaluwarsa()) {
        pesanLogin = 'Sudah 7 hari sejak terakhir masuk. Masuk lagi, ya.';
        return keluar();
    }
    gambar(app, memuat(true));
    try {
        const akun = await ambil('akun', user.uid);
        if (!akun?.aktif) {
            pesanLogin = 'Akun ini tidak aktif. Hubungi HR.';
            return await keluar();
        }
        if (akun.sandiSementara && !akun.aktivasi && !sudahSandiSendiri()) return layarSandiBaru(user);
        // Tanda bahwa passwordnya sudah dibuat; HR melihatnya sebagai akun aktif. Tidak menahan layar kalau gagal.
        if (akun.peran !== 'hr' && !akun.aktivasi) simpan(['akun', user.uid, { aktivasi: waktuServer() }]).catch((error) => console.warn('Status aktif belum tercatat, dicoba lagi saat aplikasi dibuka', error));
        // HR dan karyawan mulai dari beranda absen; manager dan owner langsung ke layar lihat saja
        await (ikutAbsen(akun) ? bukaKaryawan(app, akun.karyawanId, user.uid, akun) : bukaHr(app, user.uid, akun));
    } catch (error) {
        gambar(app, html`<main class="login"><h1>Data belum bisa dimuat</h1><p>${pesanGagal(error)}</p><button class="tombol utama">Coba lagi</button></main>`);
        $('button', app).addEventListener('click', () => bukaAkun(user));
    }
};

if (tersambung) pantauLogin(bukaAkun);
else gambar(app, html`<main class="login"><img src="ikon.svg" alt=""><h1>Belum tersambung</h1><p>Database aplikasi belum dibuat. Untuk mencoba aplikasinya, jalankan server demo: node .claude/tools/demo-hr.mjs</p></main>`);
