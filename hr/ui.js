// Alat kecil untuk menggambar layar.
import { pesanGagal } from './data.js?v=dedff8eb';

class Aman { constructor(teks) { this.teks = teks; } toString() { return this.teks; } }
const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const rapikan = (v) => {
    if (v === null || v === undefined || v === false) return '';
    if (v instanceof Aman) return v.teks;
    if (Array.isArray(v)) return v.map(rapikan).join('');
    return String(v).replace(/[&<>"']/g, (c) => ESC[c]);
};
// Semua nilai di dalam html`...` otomatis aman dari kode yang diketik pengguna.
export const html = (bagian, ...nilai) => new Aman(bagian.reduce((t, b, i) => t + rapikan(nilai[i - 1]) + b));
export const gambar = (el, isi) => { el.innerHTML = rapikan(isi); };

export const $ = (pilih, dari = document) => dari.querySelector(pilih);
export const rp = (n) => `${n < 0 ? '-' : ''}Rp ${Math.abs(n).toLocaleString('id-ID')}`;
export const angka = (teks) => Number(String(teks ?? '').replace(/\D/g, ''));
const tgl = (opsi) => (tanggal) => new Date(`${tanggal}T00:00Z`).toLocaleDateString('id-ID', { timeZone: 'UTC', ...opsi });
export const tglPanjang = tgl({ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
export const tglSedang = tgl({ day: 'numeric', month: 'short', year: 'numeric' });
export const tglHari = tgl({ weekday: 'short', day: 'numeric', month: 'short' });
export const namaBulan = (bulan) => tgl({ month: 'long', year: 'numeric' })(`${bulan}-01`);
export const rentang = (a, b) => (a === b ? tglHari(a) : `${tglHari(a)} – ${tglHari(b)}`);
export const geserBulan = (bulan, n) => {
    const [t, b] = bulan.split('-').map(Number);
    return new Date(Date.UTC(t, b - 1 + n, 1)).toISOString().slice(0, 7);
};
export const ikon = (nama) => html`<i class="ph ph-${nama}" aria-hidden="true"></i>`;
// Ikon di kotak berwarna muda: '', emas, hijau, biru, jingga, atau merah
export const kotak = (nama, warna = '') => html`<span class="kotak ${warna}">${ikon(nama)}</span>`;
export const inisial = (nama) => html`<span class="inisial" aria-hidden="true">${nama.trim().split(/\s+/).slice(0, 2).map((k) => k[0]).join('').toUpperCase()}</span>`;
export const ubin = (nama, warna, angkanya, label) => html`<div class="ubin">${kotak(nama, warna)}<p><strong>${angkanya}</strong>${label}</p></div>`;
export const cincin = (bagian, total) => {
    const persen = total ? Math.round(bagian / total * 100) : 0;
    return html`<div class="cincin"><svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="43"/>${persen > 0 && html`<circle class="terisi" cx="50" cy="50" r="43" pathLength="100" stroke-dasharray="${persen} 100"/>`}</svg><strong>${persen}%</strong></div>`;
};
export const batang = (bagian, total) => html`<div class="batang" aria-hidden="true"><span style="width:${total ? Math.min(100, Math.max(0, bagian / total * 100)) : 0}%"></span></div>`;
export const salam = (jam) => `Selamat ${jam < 4 ? 'malam' : jam < 11 ? 'pagi' : jam < 15 ? 'siang' : jam < 18 ? 'sore' : 'malam'}`;
export const kosong = (judul, isi) => html`<div class="kosong"><p><strong>${judul}</strong></p>${isi && html`<p>${isi}</p>`}</div>`;
export const pilihBulan = (bulan) => html`<div class="pilih-bulan">
    <button type="button" class="tombol-ikon" data-bulan="-1" aria-label="Bulan sebelumnya">${ikon('caret-left')}</button>
    <strong>${namaBulan(bulan)}</strong>
    <button type="button" class="tombol-ikon" data-bulan="1" aria-label="Bulan berikutnya">${ikon('caret-right')}</button>
</div>`;

export const isian = (nama, label, { nilai = '', jenis = 'text', ket, atribut = '' } = {}) => html`<div class="kolom">
    <label for="f-${nama}">${label}</label>
    <input id="f-${nama}" name="${nama}" type="${jenis}" value="${nilai}" ${new Aman(atribut)}>
    ${ket && html`<p class="ket">${ket}</p>`}
</div>`;
export const isianRp = (nama, label, nilai, ket, petunjuk = '0') => html`<div class="kolom">
    <label for="f-${nama}">${label}</label>
    <div class="isian-rp"><span>Rp</span><input id="f-${nama}" name="${nama}" data-rupiah inputmode="numeric" autocomplete="off" value="${nilai || (nilai === 0 && petunjuk !== '0') ? nilai.toLocaleString('id-ID') : ''}" placeholder="${petunjuk}"></div>
    ${ket && html`<p class="ket">${ket}</p>`}
</div>`;
export const pilihan = (nama, label, opsi, nilai, ket) => html`<div class="kolom">
    <label for="f-${nama}">${label}</label>
    <select id="f-${nama}" name="${nama}">${opsi.map(([v, teks]) => html`<option value="${v}" ${v === nilai && 'selected'}>${teks}</option>`)}</select>
    ${ket && html`<p class="ket">${ket}</p>`}
</div>`;

document.addEventListener('input', ({ target }) => {
    if (target.dataset?.rupiah === undefined) return;
    target.value = /\d/.test(target.value) ? angka(target.value).toLocaleString('id-ID') : '';
});

// Isian di dalam data-kalau="nama=nilai|nilai" hanya tampil dan ikut dikirim kalau pilihan itu yang dipakai.
export const bersyarat = (d) => {
    const perbarui = () => d.querySelectorAll('[data-kalau]').forEach((el) => {
        const [nama, nilai] = el.dataset.kalau.split('=');
        el.hidden = !nilai.split('|').includes($(`[name=${nama}]`, d).value);
        el.querySelectorAll('input, select, textarea').forEach((i) => { i.disabled = el.hidden; });
    });
    d.addEventListener('change', perbarui);
    perbarui();
};

let jedaToast;
export const toast = (pesan) => {
    const el = $('#toast');
    // Dialog menutupi halaman, jadi toast dipindah ke dialog teratas
    ([...document.querySelectorAll('dialog[open]')].at(-1) ?? document.body).append(el);
    el.textContent = pesan;
    el.hidden = false;
    clearTimeout(jedaToast);
    jedaToast = setTimeout(() => { el.hidden = true; document.body.append(el); }, 4000);
};

// Menjalankan kerja sambil mengunci tombol, supaya tidak terkirim dua kali.
export const kerjakan = async (tombol, kerja) => {
    if (tombol.getAttribute('aria-busy')) return;
    tombol.setAttribute('aria-busy', 'true');
    tombol.disabled = true;
    try { return await kerja(); } catch (error) { toast(pesanGagal(error)); } finally {
        tombol.removeAttribute('aria-busy');
        tombol.disabled = false;
    }
};

// Pesan bawaan browser mengikuti bahasa HP, jadi batas angka ditulis sendiri
const pesanBatas = (i) => {
    if (i.validity.rangeUnderflow) return `paling sedikit ${i.min}.`;
    if (i.validity.rangeOverflow) return `paling banyak ${i.max}.`;
    return 'isinya belum benar.';
};

// simpan(data, form) boleh melempar Error berisi pesan untuk pengguna. Dialog tertutup kalau berhasil.
export const dialog = ({ judul, isi, tombol = 'Simpan', bahaya, simpan, pasang, tutup, lebar }) => {
    const el = document.createElement('dialog');
    if (lebar) el.className = 'lebar';
    gambar(el, html`<form novalidate>
        <header><h2>${judul}</h2><button type="button" class="tombol-ikon" data-tutup aria-label="Tutup">${ikon('x')}</button></header>
        <div class="isi-dialog">${isi}</div>
        <p class="pesan-salah" role="alert" hidden></p>
        ${simpan && html`<footer><button type="button" class="tombol" data-tutup>Batal</button><button type="submit" class="tombol ${bahaya ? 'bahaya' : 'utama'}">${tombol}</button></footer>`}
    </form>`);
    document.body.append(el);
    const form = $('form', el), pesan = $('.pesan-salah', el);
    el.addEventListener('click', (e) => { if (e.target.closest('[data-tutup]')) el.close(); });
    el.addEventListener('close', () => { if ($('#toast', el)) document.body.append($('#toast')); el.remove(); tutup?.(); });
    form.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (!simpan) return;
        pesan.hidden = true;
        const salah = [...form.elements].find((i) => i.willValidate && !i.checkValidity());
        if (salah) {
            pesan.textContent = `${salah.labels?.[0]?.textContent ?? 'Isian'}: ${salah.dataset.salah ?? (salah.validity.valueMissing ? 'wajib diisi.' : pesanBatas(salah))}`;
            pesan.hidden = false;
            salah.focus();
            return;
        }
        const kirim = $('[type=submit]', form);
        if (kirim.disabled || kirim.getAttribute('aria-busy')) return;
        kirim.disabled = true;
        kirim.setAttribute('aria-busy', 'true');
        try {
            await simpan(Object.fromEntries(new FormData(form)), form);
            el.close();
        } catch (error) {
            pesan.textContent = pesanGagal(error);
            pesan.hidden = false;
        } finally {
            kirim.disabled = false;
            kirim.removeAttribute('aria-busy');
        }
    });
    el.showModal();
    pasang?.(el);
    return el;
};

export const durasi = (menit) => [Math.floor(menit / 60) && `${Math.floor(menit / 60)} jam`, menit % 60 && `${menit % 60} menit`].filter(Boolean).join(' ');
export const LABEL_STATUS = { hadir: 'Masuk', sakit: 'Sakit', izin: 'Izin', cuti: 'Cuti', alpa: 'Tanpa kabar', libur: 'Libur', belum: 'Belum absen', lewati: 'Tidak dicatat', luar: '–' };
const WARNA = { sakit: 'biru', izin: 'biru', cuti: 'biru', alpa: 'merah', hadir: 'hijau' };
export const status = (s) => {
    if (s.menitTelat) return html`<span class="status jingga">Telat ${durasi(s.menitTelat)}</span>`;
    return html`<span class="status ${WARNA[s.kode]}">${s.keterangan ?? LABEL_STATUS[s.kode]}</span>`;
};
export const STATUS_PENGAJUAN = { menunggu: ['jingga', 'Menunggu'], disetujui: ['hijau', 'Disetujui'], ditolak: ['merah', 'Ditolak'] };
export const JENIS_PENGAJUAN = { sakit: 'Sakit', izin: 'Izin', cuti: 'Cuti', lembur: 'Lembur' };
export const IKON_PENGAJUAN = { sakit: ['first-aid-kit', 'merah'], izin: ['file-text', 'biru'], cuti: ['airplane-tilt', 'hijau'], lembur: ['clock-clockwise', 'jingga'] };
export const ringkasPengajuan = (p) => `${rentang(p.mulai, p.selesai)}${p.jenis === 'lembur' ? `, ${String(p.jam).replace('.', ',')} jam` : ''}`;

export const isianPengajuan = (hariIni, jenis) => html`${pilihan('jenis', 'Jenis', Object.entries(JENIS_PENGAJUAN), jenis)}
    <div class="berdampingan">${isian('mulai', 'Tanggal', { jenis: 'date', nilai: hariIni, atribut: 'required' })}<div data-kalau="jenis=sakit|izin|cuti">${isian('selesai', 'Sampai', { jenis: 'date', nilai: hariIni, atribut: 'required' })}</div>
    <div data-kalau="jenis=lembur">${isian('jam', 'Lama lembur (jam)', { jenis: 'number', nilai: 1, atribut: 'min="0.5" max="12" step="0.5" required inputmode="decimal"' })}</div></div>
    <div class="kolom"><label for="f-alasan">Alasan</label><textarea id="f-alasan" name="alasan" rows="3" maxlength="300" required data-salah="tulis alasannya dulu."></textarea></div>`;

export const isiSlip = (s) => {
    const baris = (daftar) => daftar.map((b) => html`<tr><td>${b.nama}${b.ket && html`<small>${b.ket}</small>`}</td><td>${rp(b.jumlah)}</td></tr>`);
    return html`<div class="slip">
        <p class="slip-kop"><strong>${s.perusahaan}</strong><br>Slip gaji ${namaBulan(s.bulan)}</p>
        <p>${s.nama}<br><span class="redup">${s.jabatan}</span><br><span class="redup">${tglSedang(s.awal)} – ${tglSedang(s.akhir)}</span></p>
        <table><tbody>
            <tr class="slip-judul"><th scope="rowgroup" colspan="2">Pendapatan</th></tr>${baris(s.pendapatan)}
            ${s.potongan.length > 0 && html`<tr class="slip-judul"><th scope="rowgroup" colspan="2">Potongan</th></tr>${baris(s.potongan)}`}
        </tbody><tfoot><tr><th scope="row">Gaji diterima</th><td>${rp(s.bersih)}</td></tr></tfoot></table>
    </div>`;
};
