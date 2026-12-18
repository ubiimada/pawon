// Layar Akun HR: akun saya, semua akun beserta perannya, dan akun manager usaha.
// Akun HR baru tetap dibuat lewat Firebase Console; aturan database menolaknya dari aplikasi.
import { cari, emailSaya, rapikanEmail, simpan } from './data.js?v=d9196c9e';
import { tanggalDari } from './gaji.js?v=d9196c9e';
import { $, bersyarat, dialog, html, ikon, inisial, isian, kerjakan, kosong, kotak, pilihan, toast } from './ui.js?v=d9196c9e';

let hr; // data dan fungsi dari hr.js
let akun = []; // semua dokumen akun
const masihKerja = (k) => !k.berhenti || k.berhenti >= tanggalDari(Date.now());
const urutNama = (a, b) => a.nama.localeCompare(b.nama, 'id');
const namaUsaha = (ids) => ids.map((id) => hr.usaha.find((u) => u.id === id)?.nama).filter(Boolean).join(', ');

const PERAN = [
    ['shield-check', 'emas', 'HR', 'Mengatur semua usaha: karyawan, jadwal, pengajuan, gaji, dan akun. Akun HR baru dibuat lewat Firebase Console.'],
    ['user-gear', 'biru', 'Manager', 'Melihat karyawan, absen, pengajuan, gaji, dan hutang usaha yang dipegangnya, tanpa bisa mengubah apa pun. Tidak absen.'],
    ['user', '', 'Karyawan', 'Absen, mengajukan cuti dan izin, dan melihat slip gajinya sendiri dari HP.'],
    ['users-three', 'hijau', 'Atasan', 'Karyawan yang dipilih sebagai atasan di data bawahannya. Menjawab pengajuan timnya dari HP.'],
];

// Karyawan yang masih bekerja di usaha terpilih, dibagi yang sudah dan belum punya akun
const pembagian = () => {
    const tersambung = new Set(akun.filter((a) => a.aktif && a.karyawanId).map((a) => a.karyawanId));
    const kerja = hr.karyawan.filter((k) => masihKerja(k) && (!hr.usahaDipilih || k.perusahaanId === hr.usahaDipilih)).sort(urutNama);
    return { berakun: kerja.filter((k) => tersambung.has(k.id)), tanpa: kerja.filter((k) => !tersambung.has(k.id)) };
};

export const layarAkun = async (ktx) => {
    hr = ktx;
    akun = await cari('akun');
    const saya = hr.akunSaya, dataSaya = saya.karyawanId && hr.karyawan.find((k) => k.id === saya.karyawanId);
    const namaSaya = saya.nama || dataSaya?.nama || 'Belum diberi nama';
    const { berakun, tanpa } = pembagian();
    const tim = (id) => hr.karyawan.filter((k) => k.atasanId === id && masihKerja(k));
    const akunHr = akun.filter((a) => a.peran === 'hr' && a.aktif);
    const manager = akun.filter((a) => a.peran === 'manager' && (!hr.usahaDipilih || a.usaha?.includes(hr.usahaDipilih))).sort((a, b) => (a.nama ?? '').localeCompare(b.nama ?? '', 'id'));
    const bagian = (judul, isi, ket) => html`<section class="bagian"><h2>${judul}</h2>${ket && html`<p class="ket ringkas">${ket}</p>`}${isi}</section>`;
    return html`<section class="kartu akun-saya" aria-labelledby="judul-akun-saya">
            <div class="akun-saya-kepala">${inisial(saya.nama || dataSaya?.nama || 'HR')}<p><small id="judul-akun-saya">Akun saya</small><strong class="${!(saya.nama || dataSaya) && 'redup'}">${namaSaya}</strong><span>${emailSaya()}</span></p><span class="status emas">HR</span></div>
            <div class="aksi-dialog">
                <button type="button" class="tombol" data-aksi="nama-saya">${ikon('pencil-simple')}${saya.nama ? 'Ubah nama' : 'Isi nama'}</button>
                <button type="button" class="tombol" data-aksi="sandi-saya">${ikon('key')}Ganti password</button>
                ${dataSaya ? html`<button type="button" class="tombol" data-aksi="ubah-karyawan" data-id="${dataSaya.id}">${ikon('identification-card')}Data karyawan saya</button>`
                    : html`<button type="button" class="tombol" data-aksi="sambung-saya">${ikon('fingerprint')}Sambungkan data karyawan</button>`}
            </div>
            <p class="ket">${dataSaya ? `Tersambung ke data karyawan ${dataSaya.nama}${dataSaya.nomor ? ` (${dataSaya.nomor})` : ''}. Kamu ikut absen, mengajukan, dan menerima slip.` : 'Belum tersambung ke data karyawan. Sambungkan kalau kamu juga ikut absen dan menerima slip gaji.'}</p>
        </section>
        <div class="alat jarak-atas"><p>${akun.filter((a) => a.aktif).length} akun aktif</p><button class="tombol utama ujung" data-aksi="tambah-akun">${ikon('plus')}Tambah akun</button></div>
        ${bagian('HR', html`<ul class="daftar">${akunHr.map((a) => html`<li class="baris">${kotak('shield-check', 'emas')}<div><strong>${a.id === hr.uid ? namaSaya : a.nama || a.email || 'Akun HR'}</strong><small>${a.id === hr.uid ? `${emailSaya()}, akun kamu` : a.email || 'Dibuat lewat Firebase Console'}</small></div></li>`)}</ul>`, 'Akun HR baru dibuat lewat Firebase Console, bukan dari aplikasi, karena HR bisa mengubah semua data dan gaji.')}
        ${bagian('Manager usaha', manager.length ? html`<ul class="daftar">${manager.map((m) => html`<li><button class="baris" data-aksi="manager" data-id="${m.id}">${kotak('user-gear', 'biru')}<span><strong>${m.nama ?? m.email}</strong><small>${m.email}</small><small>${namaUsaha(m.usaha ?? []) || 'Belum ada usaha'}</small></span>${!m.aktif && html`<span class="status merah">Akses ditutup</span>`}${ikon('caret-right')}</button></li>`)}</ul>`
            : kosong('Belum ada manager', 'Tambah manager lewat tombol Tambah akun.'))}
        ${bagian('Karyawan', berakun.length ? html`<ul class="daftar">${berakun.map((k) => {
            // HR dan manager yang tercatat sebagai karyawan masuk dengan akun perannya, bukan akun karyawan
            const bawahan = tim(k.id), peran = akun.find((a) => a.aktif && a.karyawanId === k.id && a.peran !== 'karyawan')?.peran;
            return html`<li><button class="baris" data-aksi="ubah-karyawan" data-id="${k.id}">${inisial(k.nama)}<span><strong>${k.nama}</strong><small>${peran ? `Masuk dengan akun ${peran === 'hr' ? 'HR' : 'manager'}` : k.email}</small>${bawahan.length > 0 && html`<small>Atasan untuk ${bawahan.map((x) => x.nama).join(', ')}</small>`}</span>
                <span class="kanan">${peran === 'hr' && html`<span class="status emas">HR</span> `}${peran === 'manager' && html`<span class="status biru">Manager</span> `}${bawahan.length > 0 && html`<span class="status hijau">Atasan</span>`}</span>${ikon('caret-right')}</button></li>`;
        })}</ul>` : kosong('Belum ada karyawan yang punya akun'), 'Atasan dipilih di data karyawan bawahannya. Ketuk nama untuk mengganti email atau menutup akun.')}
        ${tanpa.length > 0 && bagian('Belum punya akun', html`<ul class="daftar">${tanpa.map((k) => html`<li><button class="baris" data-aksi="buat-akun" data-id="${k.id}">${inisial(k.nama)}<span><strong>${k.nama}</strong><small>${[k.jabatan, hr.usaha.find((u) => u.id === k.perusahaanId)?.nama].filter(Boolean).join(', ')}</small></span><span class="kanan">Buat akun</span>${ikon('caret-right')}</button></li>`)}</ul>`, 'Belum bisa masuk ke aplikasi. Akunnya dibuat dengan email; email buat password dikirim ke sana.')}
        ${bagian('Peran dan wewenang', html`<ul class="daftar">${PERAN.map(([i, warna, nama, isi]) => html`<li class="baris">${kotak(i, warna)}<div><strong>${nama}</strong><small>${isi}</small></div></li>`)}</ul>`)}`;
};

const ubahNamaSaya = () => dialog({
    judul: 'Nama akun saya',
    isi: html`${isian('nama', 'Nama', { nilai: hr.akunSaya.nama, atribut: 'required maxlength="80" autocomplete="name"', ket: 'Tampil di daftar akun HR.' })}`,
    simpan: async ({ nama }) => {
        const data = { nama: nama.trim() };
        await simpan(['akun', hr.uid, data]);
        hr.ubahAkunSaya(data);
        toast('Nama disimpan');
        await hr.tampil(true);
    },
});

// Peran dipilih dulu, lalu dilanjutkan ke form akun karyawan atau manager yang sudah ada
const tambahAkun = () => {
    const { tanpa } = pembagian();
    dialog({
        judul: 'Tambah akun', tombol: 'Lanjut',
        isi: html`${pilihan('peran', 'Peran', [['karyawan', 'Karyawan'], ['manager', 'Manager usaha']])}
            <div data-kalau="peran=karyawan">${tanpa.length
                ? pilihan('karyawanId', 'Karyawan', [['', 'Pilih nama'], ...tanpa.map((k) => [k.id, `${k.nama}, ${k.jabatan}`])], '', 'Hanya karyawan yang belum punya akun. Belum ada namanya? Tambahkan dulu di menu Karyawan.', 'required')
                : html`<p class="info">Semua karyawan sudah punya akun. Karyawan baru ditambahkan di menu Karyawan, lengkap dengan emailnya.</p>`}
                <p class="ket">Karyawan absen, mengajukan izin, dan melihat slipnya dari HP. Kalau dipilih sebagai atasan di data bawahannya, ia juga menjawab pengajuan timnya.</p></div>
            <div data-kalau="peran=manager"><p class="ket">Manager melihat data usaha yang dipegangnya tanpa bisa mengubah apa pun, dan tidak absen.</p></div>
            <p class="ket">Akun HR baru dibuat lewat Firebase Console.</p>`,
        pasang: bersyarat,
        simpan: async ({ peran, karyawanId }) => {
            if (peran === 'manager') return aturManager('');
            if (!tanpa.length) throw new Error('Tidak ada karyawan yang belum punya akun.');
            if (!karyawanId) throw new Error('Pilih karyawannya dulu.');
            hr.buatAkun(karyawanId);
        },
    });
};

// ---------- Manager usaha ----------
// Dipindah dari Pengaturan supaya semua akun ada di satu menu
const aturManager = (id) => {
    const m = akun.find((x) => x.peran === 'manager' && x.id === id);
    const pilihUsaha = hr.usaha.filter((u) => !u.tutup || m?.usaha?.includes(u.id));
    dialog({
        judul: m ? (m.nama ?? m.email) : 'Tambah manager usaha', tombol: m ? 'Simpan' : 'Tambah dan kirim email',
        isi: html`${isian('nama', 'Nama', { nilai: m?.nama, atribut: 'required maxlength="80"' })}
            ${m ? html`<p class="ringkas">Masuk dengan <strong>${m.email}</strong></p>` : isian('email', 'Email', { jenis: 'email', atribut: 'required autocomplete="off"', ket: 'Email buat password dikirim ke sini' })}
            <fieldset><legend>Usaha yang dipegang</legend><div class="pilih-orang">${pilihUsaha.map((u) => html`<label class="centang"><input type="checkbox" name="usaha" value="${u.id}" ${m?.usaha?.includes(u.id) && 'checked'}><span>${u.nama}</span></label>`)}</div></fieldset>
            <p class="ket">Manager bisa melihat karyawan, jadwal, absen, pengajuan, gaji, dan hutang usaha ini, tanpa bisa mengubah apa pun.</p>
            <p class="ket">Manager tidak absen di aplikasi. Kalau gajinya dihitung di sini, kosongkan jadwalnya di menu Karyawan supaya tidak tercatat tanpa kabar.</p>
            ${m && html`<div class="aksi-dialog">${m.aktif && html`<button type="button" class="tombol" id="kirim-ulang">${ikon('envelope-simple')}Kirim ulang email buat password</button>`}<button type="button" class="tombol" id="ubah-aktif">${m.aktif ? 'Tutup akses' : 'Buka lagi aksesnya'}</button></div>`}`,
        pasang: (d) => {
            $('#kirim-ulang', d)?.addEventListener('click', (e) => kerjakan(e.currentTarget, async () => { await hr.kirimLinkSandi(m.email); toast(`Email dikirim ke ${m.email}`); }));
            $('#ubah-aktif', d)?.addEventListener('click', (e) => kerjakan(e.currentTarget, async () => {
                await simpan(['akun', m.id, { aktif: !m.aktif }]);
                d.close();
                toast(m.aktif ? 'Akses manager ditutup' : 'Akses manager dibuka lagi');
                await hr.tampil(true);
            }));
        },
        simpan: async (f, form) => {
            const dipilih = [...form.querySelectorAll('[name=usaha]:checked')].map((i) => i.value);
            if (!dipilih.length) throw new Error('Pilih paling tidak satu usaha.');
            const data = { peran: 'manager', nama: f.nama.trim(), usaha: dipilih, karyawanId: '' };
            if (m) {
                await simpan(['akun', m.id, data, 'bidang']);
                toast('Manager disimpan');
            } else {
                const email = rapikanEmail(f.email);
                if (akun.some((x) => x.email === email) || hr.karyawan.some((k) => k.email === email)) throw new Error('Email ini sudah dipakai akun lain di Murni HR.');
                const uid = await hr.buatLogin(email).catch((error) => { throw error.code === 'auth/email-already-in-use' ? new Error('Email ini sudah terdaftar. Pakai email lain.') : error; });
                await simpan(['akun', uid, { ...data, email, aktif: true }]);
                toast(`Manager ditambahkan. Email buat password dikirim ke ${email}`);
            }
            await hr.tampil(true);
        },
    });
};

export const aksiAkun = { 'tambah-akun': tambahAkun, 'nama-saya': ubahNamaSaya, 'sandi-saya': () => hr.gantiPassword(), 'buat-akun': (id) => hr.buatAkun(id), manager: aturManager };
