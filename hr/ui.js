// Alat kecil untuk menggambar layar.
import { pesanGagal } from './data.js?v=0e778b0a';
import { jamDari } from './gaji.js?v=0e778b0a';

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
// Foto profil, atau inisial nama kalau belum ada fotonya
export const inisial = (nama, foto) => html`<span class="inisial" aria-hidden="true">${foto ? html`<img src="${foto}" alt="">` : nama.trim().split(/\s+/).slice(0, 2).map((k) => k[0]).join('').toUpperCase()}</span>`;
export const ubin = (nama, warna, angkanya, label) => html`<div class="ubin">${kotak(nama, warna)}<p><strong>${angkanya}</strong>${label}</p></div>`;
export const cincin = (bagian, total) => {
    const persen = total ? Math.round(bagian / total * 100) : 0;
    return html`<div class="cincin ${persen >= 100 && 'lengkap'}"><svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="43"/>${persen > 0 && html`<circle class="terisi" cx="50" cy="50" r="43" pathLength="100" stroke-dasharray="${persen} 100"/>`}</svg><strong>${persen}%</strong></div>`;
};
export const batang = (bagian, total) => html`<div class="batang" aria-hidden="true"><span style="width:${total ? Math.min(100, Math.max(0, bagian / total * 100)) : 0}%"></span></div>`;
export const salam = (jam) => `Selamat ${jam < 4 ? 'malam' : jam < 11 ? 'pagi' : jam < 15 ? 'siang' : jam < 18 ? 'sore' : 'malam'}`;
export const kosong = (judul, isi) => html`<div class="kosong"><p><strong>${judul}</strong></p>${isi && html`<p>${isi}</p>`}</div>`;
export const pilihBulan = (bulan, batas = '') => html`<div class="pilih-bulan">
    <button type="button" class="tombol-ikon" data-bulan="-1" aria-label="Bulan sebelumnya">${ikon('caret-left')}</button>
    <strong>${namaBulan(bulan)}</strong>
    <button type="button" class="tombol-ikon" data-bulan="1" aria-label="Bulan berikutnya" ${batas && bulan >= batas && 'disabled'}>${ikon('caret-right')}</button>
</div>`;

export const isian = (nama, label, { nilai = '', jenis = 'text', ket, atribut = '', id = `f-${nama}` } = {}) => html`<div class="kolom">
    <label for="${id}">${label}</label>
    ${jenis === 'password'
        ? html`<div class="isian-sandi"><input id="${id}" name="${nama}" type="password" value="${nilai}" ${new Aman(atribut)}><button type="button" data-lihat-sandi aria-label="Tampilkan password" aria-pressed="false">${ikon('eye')}</button></div>`
        : html`<input id="${id}" name="${nama}" type="${jenis}" value="${nilai}" ${new Aman(atribut)}>`}
    ${ket && html`<p class="ket">${ket}</p>`}
</div>`;
document.addEventListener('click', (e) => {
    const tombol = e.target.closest?.('[data-lihat-sandi]');
    if (!tombol) return;
    const input = tombol.previousElementSibling;
    const tampil = input.type === 'password';
    input.type = tampil ? 'text' : 'password';
    tombol.setAttribute('aria-pressed', String(tampil));
    tombol.setAttribute('aria-label', tampil ? 'Sembunyikan password' : 'Tampilkan password');
    gambar(tombol, ikon(tampil ? 'eye-slash' : 'eye'));
});
// Bagian form yang jarang diubah. Ringkasannya tetap terbaca saat tertutup.
export const lipatForm = (judul, ket, isi) => html`<details class="lipat lipat-form"><summary><span><strong>${judul}</strong><small>${ket}</small></span>${ikon('caret-down')}</summary><div>${isi}</div></details>`;
export const isianRp = (nama, label, nilai, ket, petunjuk = '0') => html`<div class="kolom">
    <label for="f-${nama}">${label}</label>
    <div class="isian-rp"><span>Rp</span><input id="f-${nama}" name="${nama}" data-rupiah inputmode="numeric" autocomplete="off" value="${nilai || (nilai === 0 && petunjuk !== '0') ? nilai.toLocaleString('id-ID') : ''}" placeholder="${petunjuk}"></div>
    ${ket && html`<p class="ket">${ket}</p>`}
</div>`;
export const pilihan = (nama, label, opsi, nilai, ket, atribut = '') => html`<div class="kolom">
    <label for="f-${nama}">${label}</label>
    <select id="f-${nama}" name="${nama}" ${new Aman(atribut)}>${opsi.map(([v, teks]) => html`<option value="${v}" ${v === nilai && 'selected'}>${teks}</option>`)}</select>
    ${ket && html`<p class="ket">${ket}</p>`}
</div>`;

// Foto profil: diatur dan dipotong persegi di HP sebelum dikirim, jadi ukurannya hanya belasan KB
const SISI_FOTO = 200;
export const isianFoto = (nama, foto = '') => html`<div class="kolom pilih-foto" data-nama="${nama}"><span class="label-foto">Foto profil</span><div>
    <span class="contoh-foto">${inisial(nama, foto)}</span>
    <label class="tombol" for="f-pilih-foto">${ikon('camera')}Pilih foto</label><input type="file" id="f-pilih-foto" accept="image/*" class="sembunyi">
    <button type="button" class="tombol" data-atur-foto hidden>${ikon('crop')}Atur lagi</button>
    <button type="button" class="tombol" data-hapus-foto ${!foto && 'hidden'}>Hapus foto</button><input type="hidden" name="foto" value="${foto}"></div></div>`;
// Salinan di kanvas, paling besar 1600 px, supaya foto kamera yang besar tetap ringan digeser
const bacaFoto = async (berkas) => {
    const alamat = URL.createObjectURL(berkas), img = new Image();
    img.src = alamat;
    try { await img.decode(); } catch { throw new Error('Foto tidak bisa dibaca. Pilih foto JPG atau PNG.'); } finally { URL.revokeObjectURL(alamat); }
    const skala = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight)), kanvas = document.createElement('canvas');
    kanvas.width = Math.max(1, Math.round(img.naturalWidth * skala));
    kanvas.height = Math.max(1, Math.round(img.naturalHeight * skala));
    const c = kanvas.getContext('2d');
    c.fillStyle = '#fff';
    c.fillRect(0, 0, kanvas.width, kanvas.height);
    c.drawImage(img, 0, 0, kanvas.width, kanvas.height);
    return kanvas;
};
const putarKanan = (asal) => {
    const kanvas = document.createElement('canvas'), c = kanvas.getContext('2d');
    [kanvas.width, kanvas.height] = [asal.height, asal.width];
    c.translate(kanvas.width, 0);
    c.rotate(Math.PI / 2);
    c.drawImage(asal, 0, 0);
    return kanvas;
};
// Potongan foto: { gambar, x, y, perbesar }. x dan y titik tengahnya, perbesar 1 berarti sisi pendek foto terlihat penuh.
const MAKS_PERBESAR = 4;
const sisiPotong = (p) => Math.min(p.gambar.width, p.gambar.height) / p.perbesar;
const rapikanPotong = (p) => {
    const batas = (n, kecil, besar) => Math.min(besar, Math.max(kecil, n));
    const perbesar = batas(p.perbesar, 1, MAKS_PERBESAR), tepi = sisiPotong({ ...p, perbesar }) / 2;
    return { ...p, perbesar, x: batas(p.x, tepi, p.gambar.width - tepi), y: batas(p.y, tepi, p.gambar.height - tepi) };
};
const gambarPotong = (kanvas, p) => {
    const sisi = sisiPotong(p);
    kanvas.getContext('2d').drawImage(p.gambar, p.x - sisi / 2, p.y - sisi / 2, sisi, sisi, 0, 0, kanvas.width, kanvas.height);
};
const aturFoto = (awal, pakai) => {
    let p = awal;
    dialog({
        judul: 'Atur foto', tombol: 'Pakai foto',
        isi: html`<div class="atur-foto"><canvas width="640" height="640" tabindex="0" role="img" aria-label="Foto yang diatur. Geser dengan tombol panah."></canvas></div>
            <p class="ket">Geser fotonya sampai wajah pas di dalam lingkaran.</p>
            <div class="perbesar-foto"><label for="f-perbesar">Perbesar</label><input type="range" id="f-perbesar" min="1" max="${MAKS_PERBESAR}" step="0.01"><button type="button" class="tombol" data-putar>${ikon('arrow-clockwise')}Putar</button></div>`,
        pasang: (d) => {
            const kanvas = $('canvas', d), geseran = $('[type=range]', d), jari = new Map();
            const ubah = (baru) => {
                p = rapikanPotong({ ...p, ...baru });
                gambarPotong(kanvas, p);
                geseran.value = p.perbesar;
            };
            const perPiksel = () => sisiPotong(p) / kanvas.clientWidth;
            const jarak = () => { const [a, b] = [...jari.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
            kanvas.addEventListener('pointerdown', (e) => { kanvas.setPointerCapture(e.pointerId); jari.set(e.pointerId, { x: e.clientX, y: e.clientY }); });
            kanvas.addEventListener('pointermove', (e) => {
                const lama = jari.get(e.pointerId);
                if (!lama) return;
                const jarakLama = jari.size === 2 && jarak(), skala = perPiksel() / jari.size;
                jari.set(e.pointerId, { x: e.clientX, y: e.clientY });
                ubah({ x: p.x - (e.clientX - lama.x) * skala, y: p.y - (e.clientY - lama.y) * skala, ...(jarakLama && { perbesar: p.perbesar * jarak() / jarakLama }) });
            });
            for (const selesai of ['pointerup', 'pointercancel']) kanvas.addEventListener(selesai, (e) => jari.delete(e.pointerId));
            kanvas.addEventListener('wheel', (e) => { e.preventDefault(); ubah({ perbesar: p.perbesar * Math.exp(-e.deltaY / 500) }); }, { passive: false });
            kanvas.addEventListener('keydown', (e) => {
                const arah = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
                if (!arah) return;
                e.preventDefault();
                ubah({ x: p.x - arah[0] * 10 * perPiksel(), y: p.y - arah[1] * 10 * perPiksel() });
            });
            geseran.addEventListener('input', () => ubah({ perbesar: Number(geseran.value) }));
            $('[data-putar]', d).addEventListener('click', () => ubah({ gambar: putarKanan(p.gambar), x: p.gambar.height - p.y, y: p.x }));
            ubah({});
        },
        simpan: () => {
            const kanvas = document.createElement('canvas');
            kanvas.width = kanvas.height = SISI_FOTO;
            kanvas.getContext('2d').imageSmoothingQuality = 'high';
            gambarPotong(kanvas, p);
            pakai(kanvas.toDataURL('image/jpeg', 0.75), p);
        },
    });
};
export const pasangFoto = (d) => {
    const el = $('.pilih-foto', d), berkas = $('[type=file]', el), hapus = $('[data-hapus-foto]', el), atur = $('[data-atur-foto]', el);
    let potongan; // foto asli hanya ada selama form ini terbuka; yang tersimpan sudah kecil
    const pakai = (foto, p) => {
        potongan = p;
        $('[name=foto]', el).value = foto;
        gambar($('.contoh-foto', el), inisial(el.dataset.nama, foto));
        hapus.hidden = !foto;
        atur.hidden = !p;
    };
    berkas.addEventListener('change', async () => {
        if (!berkas.files[0]) return;
        try {
            const asli = await bacaFoto(berkas.files[0]);
            aturFoto({ gambar: asli, x: asli.width / 2, y: asli.height / 2, perbesar: 1 }, pakai);
        } catch (error) { toast(pesanGagal(error)); }
        berkas.value = '';
    });
    atur.addEventListener('click', () => aturFoto(potongan, pakai));
    hapus.addEventListener('click', () => pakai(''));
};

document.addEventListener('input', ({ target }) => {
    if (target.dataset?.rupiah === undefined) return;
    target.value = /\d/.test(target.value) ? angka(target.value).toLocaleString('id-ID') : '';
});

// Isian di dalam data-kalau="nama=nilai|nilai" hanya tampil dan ikut dikirim kalau pilihan itu yang dipakai.
// Boleh bersarang: isian di dalam bagian yang tersembunyi ikut tersembunyi.
export const bersyarat = (d) => {
    const perbarui = () => d.querySelectorAll('[data-kalau]').forEach((el) => {
        const [nama, nilai] = el.dataset.kalau.split('=');
        el.hidden = !nilai.split('|').includes($(`[name=${nama}]`, d).value) || Boolean(el.parentElement.closest('[data-kalau]')?.hidden);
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
    let sedangSimpan = false;
    const tutupHalus = () => {
        if (sedangSimpan || el.classList.contains('keluar')) return;
        if (!gerakBoleh()) return el.close();
        el.classList.add('keluar');
        setTimeout(() => { if (el.open) el.close(); }, 165);
    };
    el.addEventListener('cancel', (e) => { e.preventDefault(); tutupHalus(); });
    el.addEventListener('click', (e) => { if (e.target.closest('[data-tutup]')) tutupHalus(); });
    el.addEventListener('close', () => { if ($('#toast', el)) document.body.append($('#toast')); el.remove(); tutup?.(); });
    form.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (!simpan) return;
        pesan.hidden = true;
        const salah = [...form.elements].find((i) => i.willValidate && !i.checkValidity());
        if (salah) {
            pesan.textContent = `${salah.labels?.[0]?.textContent ?? 'Isian'}: ${salah.dataset.salah ?? (salah.validity.valueMissing ? 'wajib diisi.' : pesanBatas(salah))}`;
            pesan.hidden = false;
            salah.closest('details')?.setAttribute('open', '');
            salah.focus();
            return;
        }
        const kirim = $('[type=submit]', form);
        if (kirim.disabled || kirim.getAttribute('aria-busy')) return;
        sedangSimpan = true;
        kirim.disabled = true;
        kirim.setAttribute('aria-busy', 'true');
        try {
            await simpan(Object.fromEntries(new FormData(form)), form);
            sedangSimpan = false;
            el.close();
        } catch (error) {
            pesan.textContent = pesanGagal(error);
            pesan.hidden = false;
        } finally {
            sedangSimpan = false;
            kirim.disabled = false;
            kirim.removeAttribute('aria-busy');
        }
    });
    el.showModal();
    pasang?.(el);
    return el;
};

export const durasi = (menit) => [Math.floor(menit / 60) && `${Math.floor(menit / 60)} jam`, menit % 60 && `${menit % 60} menit`].filter(Boolean).join(' ');
export const LABEL_STATUS = { hadir: 'Masuk', sakit: 'Sakit', izin: 'Izin', cuti: 'Cuti', alpa: 'Tanpa kabar', libur: 'Libur', bebas: 'Tidak absen', belum: 'Belum absen', lewati: 'Tidak dicatat', luar: '–' };
const WARNA = { sakit: 'biru', izin: 'biru', cuti: 'biru', alpa: 'merah', hadir: 'hijau' };
// singkat: tanpa lamanya, untuk daftar yang rinciannya dibuka dengan ditekan
export const status = (s, singkat) => {
    if (s.menitTelat) return html`<span class="status jingga">Telat${!singkat && ` ${durasi(s.menitTelat)}`}</span>`;
    return html`<span class="status ${WARNA[s.kode]}">${s.keterangan ?? LABEL_STATUS[s.kode]}</span>`;
};
export const STATUS_PENGAJUAN = { menunggu: ['jingga', 'Menunggu'], disetujui: ['hijau', 'Disetujui'], ditolak: ['merah', 'Ditolak'] };
export const JENIS_PENGAJUAN = { cuti: 'Cuti', izin: 'Izin', sakit: 'Sakit', lembur: 'Lembur', absen: 'Perbaikan absen', shift: 'Ganti shift', profil: 'Ganti profil' };
export const IKON_PENGAJUAN = {
    sakit: ['first-aid-kit', 'merah'], izin: ['file-text', 'biru'], cuti: ['airplane-tilt', 'hijau'], lembur: ['clock-clockwise', 'biru'],
    absen: ['fingerprint', 'jingga'], shift: ['arrows-left-right', 'biru'], profil: ['user-circle', ''],
};
// Yang disetujui langsung mengubah absen, jadwal, atau profil, jadi jawabannya tidak bisa ditarik
export const MENGUBAH_DATA = ['absen', 'shift', 'profil'];
const jamTeks = (jam) => `${String(jam).replace('.', ',')} jam`;
export const ringkasPengajuan = (p) => ({
    lembur: () => `${tglHari(p.mulai)}, ${jamTeks(p.jam)}`,
    absen: () => `${tglHari(p.mulai)}, masuk ${p.jamMasuk}${p.jamPulang ? `, pulang ${p.jamPulang}` : ''}`,
    shift: () => `${p.sifat === 'permanen' ? `Seterusnya mulai ${tglHari(p.mulai)}` : rentang(p.mulai, p.selesai)}, ke shift ${p.shiftNama}`,
    profil: () => [`Nama ${p.nama}`, p.hp && `HP ${p.hp}`].filter(Boolean).join(', '),
}[p.jenis]?.() ?? rentang(p.mulai, p.selesai));

// jenisnya: jenis yang boleh dipilih. usaha dipakai untuk shift.
// 'profil' jenis lama; sekarang data diri diubah lewat koleksi perubahan yang hanya dijawab HR.
export const isianPengajuan = (hariIni, jenis, { jenisnya = Object.keys(JENIS_PENGAJUAN).filter((j) => j !== 'profil'), usaha } = {}) => {
    const tanggal = (nama, label, id) => isian(nama, label, { jenis: 'date', nilai: hariIni, atribut: 'required', id });
    return html`${pilihan('jenis', 'Jenis', jenisnya.map((j) => [j, JENIS_PENGAJUAN[j]]), jenis)}
    <div class="berdampingan"><div data-kalau="jenis=sakit|izin|cuti|lembur|absen|shift">${tanggal('mulai', 'Tanggal')}</div>
        <div data-kalau="jenis=sakit|izin|cuti">${tanggal('selesai', 'Sampai')}</div>
        <div data-kalau="jenis=lembur">${isian('jam', 'Lama lembur (jam)', { jenis: 'number', nilai: 1, atribut: 'min="0.5" max="12" step="0.5" required inputmode="decimal"' })}</div></div>
    <div data-kalau="jenis=absen"><p class="ket" style="margin-bottom:8px">Tulis jam yang benar. Kosongkan jam pulang kalau yang salah hanya jam masuk.</p><div class="berdampingan">
        ${isian('jamMasuk', 'Jam masuk', { jenis: 'time', atribut: 'required' })}${isian('jamPulang', 'Jam pulang', { jenis: 'time' })}</div></div>
    ${jenisnya.includes('shift') && html`<div data-kalau="jenis=shift"><div class="berdampingan">
        ${pilihan('shiftId', 'Shift yang diinginkan', (usaha?.shift ?? []).map((s) => [s.id, `${s.nama}, ${s.masuk} – ${s.pulang}`]))}
        ${pilihan('sifat', 'Berlaku', [['sementara', 'Sementara, sampai tanggal tertentu'], ['permanen', 'Permanen, seterusnya']], 'sementara')}
        <div data-kalau="sifat=sementara">${tanggal('selesai', 'Sampai', 'f-selesai-shift')}</div></div>
        <p class="ket" style="margin-bottom:16px">Hari liburmu tetap libur.</p></div>`}
    <div class="kolom"><label for="f-alasan">Alasan</label><textarea id="f-alasan" name="alasan" rows="3" maxlength="300" required data-salah="tulis alasannya dulu."></textarea></div>`;
};

// Jam masuk hijau kalau tepat waktu dan merah kalau telat; jam pulang biru kalau ada lembur, merah kalau lembur wajibnya belum selesai
export const warnaPulang = (s) => (s.lemburKurang ? 'jam-telat' : s.jamLembur > 0 && 'jam-lembur');
export const jamAbsen = (absen, s) => html`<span class="jam-absen"><span class="${s.menitTelat ? 'jam-telat' : 'jam-tepat'}">${jamDari(absen.masuk)}</span> – ${absen.pulang
    ? html`<span class="${warnaPulang(s)}">${jamDari(absen.pulang)}</span>` : '...'}</span>`;
export const ketLembur = (s, singkat) => html`${s.jamLembur > 0 && html`<span class="status biru">Lembur${!singkat && ` ${jamTeks(s.jamLembur)}`}</span>`} ${s.lemburKurang > 0 && html`<span class="status merah">Lembur kurang${!singkat && ` ${durasi(s.lemburKurang)}`}</span>`}`;
export const jamShift = (s) => `${s.masuk} – ${s.pulang}${s.lembur ? `, lembur wajib sampai ${s.selesai}` : ''}`;
// Yang tidak muat di ubin rekap, ditulis sebagai satu kalimat
export const ketRekap = (r) => [r.menitTelat > 0 && `telat ${durasi(r.menitTelat)}`, r.jamLembur > 0 && `lembur ${jamTeks(r.jamLembur)}`, r.lemburKurang > 0 && `lembur wajib tidak selesai ${r.lemburKurang} kali`,
    r.pulangCepat > 0 && `pulang awal ${r.pulangCepat} kali`, r.lupaPulang > 0 && `lupa absen pulang ${r.lupaPulang} kali`].filter(Boolean).join(', ');
export const teksMasaKerja = (m) => (m ? [m.tahun && `${m.tahun} tahun`, m.bulan && `${m.bulan} bulan`].filter(Boolean).join(' ') || 'Belum 1 bulan' : '');

export const isiSlip = (s) => {
    const baris = (daftar) => daftar.map((b) => html`<tr><td>${b.nama}${b.ket && html`<small>${b.ket}</small>`}</td><td>${rp(b.jumlah)}</td></tr>`);
    return html`<div class="slip">
        <p class="slip-kop"><strong>${s.perusahaan}</strong><br>Slip gaji ${namaBulan(s.bulan)}</p>
        <p>${s.nama}${s.nomor && html` <span class="redup">${s.nomor}</span>`}<br><span class="redup">${s.jabatan}</span><br><span class="redup">${tglSedang(s.awal)} – ${tglSedang(s.akhir)}</span></p>
        <table><tbody>
            <tr class="slip-judul"><th scope="rowgroup" colspan="2">Pendapatan</th></tr>${baris(s.pendapatan)}
            ${s.potongan.length > 0 && html`<tr class="slip-judul"><th scope="rowgroup" colspan="2">Potongan</th></tr>${baris(s.potongan)}`}
        </tbody><tfoot><tr><th scope="row">Gaji diterima</th><td>${rp(s.bersih)}</td></tr></tfoot></table>
    </div>`;
};

// ---------- Gerak ----------
const gerakBoleh = () => !matchMedia('(prefers-reduced-motion: reduce)').matches;

// Riak dari titik sentuh. Tombol ikon di aksi cepat dan menu bawah beriak di kotak ikonnya.
export const pasangRiak = () => document.addEventListener('pointerdown', (e) => {
    const tombol = e.target.closest('.tombol, button.baris, .aksi-cepat button, .menu-bawah button:not(.menu-tengah)');
    if (!tombol || tombol.disabled || !gerakBoleh()) return;
    const wadah = (tombol.matches('.aksi-cepat button, .menu-bawah button') && tombol.querySelector('.kotak, i')) || tombol;
    const r = wadah.getBoundingClientRect(), ukuran = Math.max(r.width, r.height) * 2;
    const riak = document.createElement('span');
    riak.className = 'riak';
    riak.style.cssText = `width:${ukuran}px;height:${ukuran}px;left:${e.clientX - r.left - ukuran / 2}px;top:${e.clientY - r.top - ukuran / 2}px`;
    wadah.append(riak);
    riak.addEventListener('animationend', () => riak.remove());
});

// Angka di ubin dan persen di lingkar naik dari nol saat layar muncul. Angka besar (misalnya gaji "Rp 4.250.000") naik sedikit lebih lama.
export const naikkanAngka = (akar) => {
    if (!gerakBoleh()) return;
    akar.querySelectorAll('.ubin strong, .angka-besar, .cincin strong').forEach((el) => {
        const [, depan, angka, belakang] = el.textContent.match(/^(\D*?)(\d{1,3}(?:\.\d{3})+|\d+)(\D*)$/) ?? [];
        const tujuan = Number(angka?.replaceAll('.', ''));
        if (!(tujuan >= 2)) return;
        const lama = el.matches('.angka-besar') ? 1000 : 700, mulai = performance.now();
        el.textContent = `${depan}0${belakang}`; // supaya angka akhir tidak sempat tampil sebelum bingkai pertama
        const langkah = (t) => {
            // Waktu bingkai pertama bisa sedikit sebelum mulai
            const p = Math.min(1, Math.max(0, (t - mulai) / lama));
            el.textContent = `${depan}${Math.round(tujuan * (1 - (1 - p) ** 3)).toLocaleString('id-ID')}${belakang}`;
            if (p < 1) requestAnimationFrame(langkah);
        };
        requestAnimationFrame(langkah);
    });
};

// Jam berganti menit: angka barunya naik dari bawah
export const gantiJam = (el, teks) => {
    if (el.textContent === teks) return;
    el.textContent = teks;
    if (gerakBoleh()) el.animate([{ opacity: 0.3, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: 260, easing: 'ease-out' });
};
// Logo di halaman masuk: batangnya berputar lalu menyatu lagi, sekali saat dibuka dan setiap kali disentuh
export const logoMain = () => html`<span class="logo-main" data-logo>${LOGO_GERAK}</span>`;
document.addEventListener('pointerdown', ({ target }) => target.closest?.('[data-logo]')?.getAnimations({ subtree: true }).forEach((a) => { a.cancel(); a.play(); }));

// Tanda centang besar sesudah absen berhasil. meriah: batang-batang logo menyebar, untuk yang datang tepat waktu.
export const rayakan = (pesan, jam, meriah) => {
    const el = document.createElement('div');
    el.className = 'sukses';
    el.setAttribute('role', 'status');
    el.innerHTML = `<div><svg viewBox="0 0 52 52" aria-hidden="true"><circle cx="26" cy="26" r="24"/><path d="M15 27l7 7 15-16"/></svg><p></p><strong></strong></div>${meriah ? '<div class="serpih" aria-hidden="true">' + '<i></i>'.repeat(12) + '</div>' : ''}`;
    el.querySelector('p').textContent = pesan;
    el.querySelector('strong').textContent = jam;
    document.body.append(el);
    // Jam baru muncul setelah centang selesai tergambar (0,8 detik), lalu dibiarkan terbaca sebentar
    setTimeout(() => { el.classList.add('pergi'); setTimeout(() => el.remove(), 300); }, 2400);
    el.addEventListener('click', () => el.remove());
};

// ---------- Data pribadi ----------
// Disimpan di pribadi/{karyawanId}, terpisah dari karyawan/ supaya atasan dan manager tidak membacanya.
// Hanya HR yang mengisi; karyawan membaca miliknya sendiri. "penting" dihitung untuk kelengkapan.
// Tingkatan hanya label di data karyawan; akses aplikasi mengikuti peran di akun/
export const TINGKATAN = [['staff', 'Staff'], ['supervisor', 'Supervisor'], ['manager', 'Manager'], ['hr', 'HR'], ['owner', 'Owner']];
export const STATUS_KERJA = [['tetap', 'Tetap'], ['kontrak', 'Kontrak'], ['percobaan', 'Masa percobaan'], ['harian', 'Harian lepas'], ['magang', 'Magang']];
export const namaStatusKerja = (k) => k.statusKerja && `${STATUS_KERJA.find(([v]) => v === k.statusKerja)?.[1]}${k.akhirKontrak ? `, sampai ${tglSedang(k.akhirKontrak)}` : ''}`;
export const DATA_PRIBADI = [
    ['Identitas', [
        ['nik', 'NIK (nomor KTP)', { penting: true, atribut: 'inputmode="numeric" pattern="[0-9]{16}" maxlength="16" data-salah="harus 16 angka."' }],
        ['tempatLahir', 'Tempat lahir', { penting: true }],
        ['tanggalLahir', 'Tanggal lahir', { penting: true, jenis: 'date' }],
        ['kelamin', 'Jenis kelamin', { penting: true, opsi: ['Laki-laki', 'Perempuan'] }],
        ['agama', 'Agama', { penting: true, opsi: ['Islam', 'Kristen', 'Katolik', 'Hindu', 'Buddha', 'Konghucu'] }],
        ['statusNikah', 'Status pernikahan', { penting: true, opsi: ['Belum menikah', 'Menikah', 'Cerai hidup', 'Cerai mati'] }],
        ['tanggungan', 'Jumlah tanggungan', { jenis: 'number', atribut: 'min="0" max="10"', ket: 'Anak atau keluarga yang dibiayai. Dipakai nanti untuk PPh 21.' }],
        ['pendidikan', 'Pendidikan terakhir', { penting: true, opsi: ['SD', 'SMP', 'SMA atau SMK', 'D1 sampai D3', 'S1 atau D4', 'S2 atau S3'] }],
        ['alamat', 'Alamat tinggal sekarang', { penting: true, panjang: true }],
    ]],
    ['Kontak darurat', [
        ['daruratNama', 'Nama', { penting: true }],
        ['daruratHubungan', 'Hubungan', { penting: true, atribut: 'placeholder="Misalnya ibu atau suami"' }],
        ['daruratHp', 'Nomor HP', { penting: true, jenis: 'tel', atribut: 'inputmode="tel"' }],
    ]],
    ['Rekening gaji', [
        ['bank', 'Bank', { penting: true, atribut: 'placeholder="Misalnya BRI"' }],
        ['rekening', 'Nomor rekening', { penting: true, atribut: 'inputmode="numeric"' }],
        ['atasNama', 'Atas nama', { penting: true }],
    ]],
    ['BPJS dan pajak', [
        ['bpjsKesehatan', 'Nomor BPJS Kesehatan', { atribut: 'inputmode="numeric"' }],
        ['bpjsTk', 'Nomor BPJS Ketenagakerjaan', { atribut: 'inputmode="numeric"' }],
        ['npwp', 'NPWP', { atribut: 'inputmode="numeric"' }],
    ]],
];
const PENTING = DATA_PRIBADI.flatMap(([, d]) => d).filter(([, , o]) => o.penting).map(([n]) => n);
export const kelengkapan = (p) => ({ isi: PENTING.filter((n) => `${p?.[n] ?? ''}`.trim()).length, dari: PENTING.length });

// ---------- Memuat ----------
// Empat batang logo Saling Topang menjadi empat titik yang berputar, lalu kembali menjadi logo. penuh: layar pembuka sebelum aplikasi siap.
const LOGO_GERAK = new Aman('<span class="logo-gerak" aria-hidden="true"><span class="b1"></span><span class="b2"></span><span class="b3"></span><span class="b4"></span></span>');
export const memuat = (penuh) => (penuh
    ? html`<div class="memuat penuh" role="status"><span class="ubin-logo">${LOGO_GERAK}</span><strong>Asta Socia</strong><span class="sembunyi">Memuat</span></div>`
    : html`<div class="memuat" role="status"><span class="ubin-logo">${LOGO_GERAK}</span>Memuat...</div>`);
