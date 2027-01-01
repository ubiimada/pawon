// Layar Akun HR: akun saya, akun owner, dan akun manager usaha.
// Akun karyawan dibuat di menu Karyawan bersama datanya, supaya orang hanya ditambah di satu tempat.
// Akun HR baru tetap dibuat lewat Firebase Console; aturan database menolaknya dari aplikasi.
import { ambil, cari, emailSaya, rapikanEmail, simpan } from './data.js?v=8519ba17';
import { tanggalDari } from './gaji.js?v=8519ba17';
import { $, cincin, dialog, html, ikon, inisial, isian, kelengkapan, kerjakan, kosong, kotak, toast } from './ui.js?v=8519ba17';

let hr; // data dan fungsi dari hr.js
let akun = []; // semua dokumen akun
const masihKerja = (k) => !k.berhenti || k.berhenti >= tanggalDari(Date.now());
const namaUsaha = (ids) => ids.map((id) => hr.usaha.find((u) => u.id === id)?.nama).filter(Boolean).join(', ');

const PERAN = [
    ['shield-check', 'emas', 'HR', 'Mengatur semua usaha: karyawan, jadwal, pengajuan, gaji, dan akun. Dibuat lewat Firebase Console, bukan dari aplikasi.'],
    ['user-gear', 'biru', 'Manager', 'Melihat karyawan, absen, pengajuan, gaji, dan hutang usaha yang dipegangnya, dan mengirim catatan ke karyawannya. Tidak bisa mengubah data. Tidak absen. Ditambah di menu ini.'],
    ['crown-simple', 'emas', 'Owner', 'Melihat hal yang sama dengan manager untuk semua usaha, termasuk usaha yang baru ditambahkan, dan mengirim catatan. Tidak bisa mengubah data. Tidak absen. Ditambah di menu ini.'],
    ['user', '', 'Karyawan', 'Absen, mengajukan cuti dan izin, dan melihat slip gajinya sendiri dari HP. Ditambah di menu Karyawan.'],
    ['users-three', 'hijau', 'Atasan', 'Karyawan yang dipilih sebagai atasan di data bawahannya. Menjawab pengajuan timnya dari HP.'],
];

export const layarAkun = async (ktx) => {
    hr = ktx;
    const saya = hr.akunSaya, dataSaya = saya.karyawanId && hr.karyawan.find((k) => k.id === saya.karyawanId);
    const [semua, pribadi] = await Promise.all([cari('akun'), dataSaya && ambil('pribadi', dataSaya.id)]);
    akun = semua;
    const { isi, dari } = kelengkapan(pribadi), namaSaya = dataSaya?.nama || saya.nama;
    const dipilih = (id) => !hr.usahaDipilih || id === hr.usahaDipilih;
    const hrLain = akun.filter((a) => a.peran === 'hr' && a.aktif && a.id !== hr.uid);
    const urutNama = (a, b) => (a.nama ?? '').localeCompare(b.nama ?? '', 'id');
    const owner = akun.filter((a) => a.peran === 'owner').sort(urutNama);
    const manager = akun.filter((a) => a.peran === 'manager' && (!hr.usahaDipilih || a.usaha?.includes(hr.usahaDipilih))).sort(urutNama);
    const barisPelihat = (m, jenis, gambarnya, ket) => html`<li><button class="baris" data-aksi="${jenis}" data-id="${m.id}">${gambarnya}<span><strong>${m.nama ?? m.email}</strong><small>${m.email}</small><small>${ket}</small></span>${!m.aktif ? html`<span class="status merah">Akses ditutup</span>` : !m.aktivasi && html`<span class="status jingga">Belum aktif</span>`}${ikon('caret-right')}</button></li>`;
    const akunOrang = new Map(akun.filter((a) => a.aktif && a.karyawanId).map((a) => [a.karyawanId, a]));
    const kerja = hr.karyawan.filter((k) => masihKerja(k) && dipilih(k.perusahaanId)), belum = kerja.filter((k) => !akunOrang.has(k.id)).length, belumAktif = kerja.filter((k) => akunOrang.has(k.id) && akunOrang.get(k.id).peran !== 'hr' && !akunOrang.get(k.id).aktivasi).length;
    return html`<section class="kartu akun-saya" aria-labelledby="judul-akun-saya">
            <div class="akun-saya-kepala">${inisial(namaSaya || 'HR', dataSaya?.foto)}<p><small id="judul-akun-saya">Akun saya</small><strong>${namaSaya || 'Belum diberi nama'}</strong><span>${dataSaya ? [dataSaya.jabatan, namaUsaha([dataSaya.perusahaanId])].filter(Boolean).join(', ') : 'HR Manager, Murni Grup'}</span><span>${emailSaya()}</span></p><span class="status emas">HR</span></div>
            ${dataSaya ? html`<div class="kartu-cincin">${cincin(isi, dari)}<div><strong>${isi < dari ? `${isi} dari ${dari} data penting terisi` : 'Data penting sudah lengkap'}</strong><small>NIK, alamat, kontak darurat, dan rekening</small></div></div>`
                : html`<p class="ket">Datamu sebagai karyawan belum ada. Lengkapi supaya kamu juga bisa absen, mengajukan cuti, dan menerima slip gaji.</p>`}
            <div class="aksi-dialog">
                <button type="button" class="tombol ${isi < dari && 'utama'}" data-aksi="lengkapi-saya">${ikon('identification-card')}${dataSaya && isi === dari ? 'Ubah data pribadi' : 'Lengkapi data saya'}</button>
                ${dataSaya ? html`<button type="button" class="tombol" data-aksi="ubah-karyawan" data-id="${dataSaya.id}">${ikon('briefcase')}Jabatan, gaji, dan jadwal</button><button type="button" class="tombol" data-aksi="ganti-data-saya">${ikon('arrows-left-right')}Ganti data karyawan</button>`
                    : html`<button type="button" class="tombol" data-aksi="nama-saya">${ikon('pencil-simple')}${saya.nama ? 'Ubah nama' : 'Isi nama'}</button>`}
                <button type="button" class="tombol" data-aksi="sandi-saya">${ikon('key')}Ganti password</button>
            </div>
        </section>
        ${hr.ajakanGrup()}
        ${hrLain.length > 0 && html`<section class="bagian"><h2>HR lain</h2><ul class="daftar">${hrLain.map((a) => html`<li class="baris">${kotak('shield-check', 'emas')}<div><strong>${hr.karyawan.find((k) => k.id === a.karyawanId)?.nama ?? a.nama ?? 'Akun HR'}</strong><small>HR, Murni Grup</small>${a.email && html`<small>${a.email}</small>`}</div></li>`)}</ul></section>`}
        <section class="bagian"><h2>Akun karyawan</h2><ul class="daftar"><li><button class="baris" data-tab="karyawan">${kotak('users')}<span><strong>${belum ? `${belum} dari ${kerja.length} karyawan belum punya akun` : kerja.length ? `${kerja.length} karyawan sudah punya akun` : 'Belum ada karyawan'}</strong><small>${belumAktif ? `${belumAktif} belum aktif karena belum membuat password. Kirim undangannya di menu Karyawan` : 'Tambah orang dan buat akunnya di menu Karyawan'}</small></span>${ikon('caret-right')}</button></li></ul></section>
        <section class="bagian"><div class="kepala"><h2>Owner</h2><button class="tombol" data-aksi="owner" data-id="">${ikon('plus')}Tambah owner</button></div>${owner.length ? html`<ul class="daftar">${owner.map((o) => barisPelihat(o, 'owner', kotak('crown-simple', 'emas'), 'Owner, Murni Grup'))}</ul>`
            : kosong('Belum ada owner', 'Owner bisa melihat data semua usaha dan mengirim catatan, tanpa bisa mengubah data.')}</section>
        <section class="bagian"><div class="kepala"><h2>Manager usaha</h2><button class="tombol" data-aksi="manager" data-id="">${ikon('plus')}Tambah manager</button></div>${manager.length ? html`<ul class="daftar">${manager.map((m) => barisPelihat(m, 'manager', kotak('user-gear', 'biru'), namaUsaha(m.usaha ?? []) || 'Belum ada usaha'))}</ul>`
            : kosong('Belum ada manager', 'Manager bisa melihat data usaha yang dipegangnya dan mengirim catatan, tanpa bisa mengubah data.')}</section>
        <section class="bagian"><h2>Peran dan wewenang</h2><ul class="daftar">${PERAN.map(([i, warna, nama, isi]) => html`<li class="baris">${kotak(i, warna)}<div><strong>${nama}</strong><small>${isi}</small></div></li>`)}</ul></section>`;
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

// ---------- Owner dan manager usaha: hanya melihat ----------
// Dipindah dari Pengaturan supaya semua akun ada di satu menu
const aturPelihat = (peran) => (id) => {
    const owner = peran === 'owner', sebutan = owner ? 'Owner' : 'Manager';
    const m = akun.find((x) => x.peran === peran && x.id === id);
    const pilihUsaha = hr.usaha.filter((u) => !u.tutup || m?.usaha?.includes(u.id));
    dialog({
        judul: m ? (m.nama ?? m.email) : owner ? 'Tambah owner' : 'Tambah manager usaha', tombol: m ? 'Simpan' : 'Tambah dan kirim email',
        isi: html`${isian('nama', 'Nama', { nilai: m?.nama, atribut: 'required maxlength="80"' })}
            ${m ? html`<p class="ringkas">Masuk dengan <strong>${m.email}</strong></p>` : isian('email', 'Email', { jenis: 'email', atribut: 'required autocomplete="off"', ket: 'Email buat password dikirim ke sini' })}
            ${!owner && html`<fieldset><legend>Usaha yang dipegang</legend><div class="pilih-orang">${pilihUsaha.map((u) => html`<label class="centang"><input type="checkbox" name="usaha" value="${u.id}" ${m?.usaha?.includes(u.id) && 'checked'}><span>${u.nama}</span></label>`)}</div></fieldset>`}
            <p class="ket">${sebutan} bisa melihat karyawan, jadwal, absen, pengajuan, gaji, dan hutang ${owner ? 'semua usaha' : 'usaha ini'}, serta mengirim catatan, tanpa bisa mengubah data. NIK, rekening, dan data pribadi lain tidak terlihat.</p>
            <p class="ket">${sebutan} tidak absen di aplikasi. Kalau gajinya dihitung di sini, pilih tingkatan ${sebutan} di data karyawannya, lalu kosongkan jadwalnya supaya tidak tercatat tanpa kabar.</p>
            ${m && html`<div class="aksi-dialog">${m.aktif && html`<button type="button" class="tombol" id="kirim-ulang">${ikon('envelope-simple')}${m.aktivasi ? 'Kirim email ganti password' : 'Kirim undangan baru'}</button>`}<button type="button" class="tombol" id="ubah-aktif">${m.aktif ? 'Tutup akses' : 'Buka lagi aksesnya'}</button></div>`}`,
        pasang: (d) => {
            $('#kirim-ulang', d)?.addEventListener('click', (e) => kerjakan(e.currentTarget, async () => { await hr.kirimUndangan(m); toast(`Email dikirim ke ${m.email}`); }));
            $('#ubah-aktif', d)?.addEventListener('click', (e) => kerjakan(e.currentTarget, async () => {
                await simpan(['akun', m.id, { aktif: !m.aktif }]);
                d.close();
                toast(m.aktif ? `Akses ${peran} ditutup` : `Akses ${peran} dibuka lagi`);
                await hr.tampil(true);
            }));
        },
        simpan: async (f, form) => {
            const dipilih = [...form.querySelectorAll('[name=usaha]:checked')].map((i) => i.value);
            if (!owner && !dipilih.length) throw new Error('Pilih paling tidak satu usaha.');
            const data = { peran, nama: f.nama.trim(), ...(!owner && { usaha: dipilih }), karyawanId: '' };
            if (m) {
                await simpan(['akun', m.id, data, 'bidang']);
                toast(`${sebutan} disimpan`);
            } else {
                const email = rapikanEmail(f.email);
                if (akun.some((x) => x.email === email) || hr.karyawan.some((k) => k.email === email)) throw new Error('Email ini sudah dipakai akun lain.');
                const uid = await hr.buatLogin(email).catch((error) => { throw error.code === 'auth/email-already-in-use' ? new Error('Email ini sudah terdaftar. Pakai email lain.') : error; });
                await simpan(['akun', uid, { ...data, email, aktif: true }]);
                toast(`${sebutan} ditambahkan. Email buat password dikirim ke ${email}`);
            }
            await hr.tampil(true);
        },
    });
};

export const aksiAkun = { 'nama-saya': ubahNamaSaya, 'sandi-saya': () => hr.gantiPassword(), owner: aturPelihat('owner'), manager: aturPelihat('manager') };
