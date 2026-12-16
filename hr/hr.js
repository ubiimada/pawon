// Layar HR: semua usaha, karyawan, kehadiran, pengajuan, gaji, dan hutang.
import { ambil, buatLogin, cari, gantiSandi, idBaru, keluar, pesanGagal, rapikanHp, simpan, waktu, waktuServer } from './data.js?v=6a7095cd';
import { hitungGaji, jamDari, periodeGaji, rekapKehadiran, shiftPada, sisaHutang, statusHari, tambahHari, tanggalDari, waktuDari } from './gaji.js?v=6a7095cd';
import { $, JENIS_PENGAJUAN, STATUS_PENGAJUAN, angka, dialog, gambar, geserBulan, html, ikon, isiSlip, isian, isianRp, kerjakan, kosong, namaBulan, pilihBulan, pilihan, ringkasPengajuan, rp, status, tglHari, tglPanjang, tglSedang, toast } from './ui.js?v=6a7095cd';

const MENU = [
    ['hari-ini', 'Hari ini', 'sun-horizon'], ['pengajuan', 'Pengajuan', 'paper-plane-tilt'], ['kehadiran', 'Kehadiran', 'calendar-check'],
    ['gaji', 'Gaji', 'wallet'], ['hutang', 'Hutang', 'handshake'], ['karyawan', 'Karyawan', 'users'], ['usaha', 'Usaha', 'storefront'],
];
// Senin dulu; angkanya mengikuti getDay
const HARI = [[1, 'Senin'], [2, 'Selasa'], [3, 'Rabu'], [4, 'Kamis'], [5, 'Jumat'], [6, 'Sabtu'], [0, 'Minggu']];

let app, uid, tab, bulan, usahaDipilih, cariNama, tampilNonaktif, nomorGambar = 0;
let usaha = [], karyawan = [], menunggu = [];
let layar = {}; // data yang sedang tampil, dipakai saat tombol ditekan

const hariIni = () => tanggalDari(Date.now());
const usahaDari = (id) => usaha.find((u) => u.id === id);
const orang = (id) => karyawan.find((k) => k.id === id);
const dalamPilihan = (k) => k && (!usahaDipilih || k.perusahaanId === usahaDipilih);
const bekerjaDi = (k, awal, akhir) => (k.mulaiKerja ?? '') <= akhir && (!k.berhenti || k.berhenti >= awal);
const urutNama = (a, b) => a.nama.localeCompare(b.nama, 'id');
const kelompokkan = (daftar) => Map.groupBy ? Map.groupBy(daftar, (d) => d.karyawanId) : daftar.reduce((m, d) => m.set(d.karyawanId, [...(m.get(d.karyawanId) ?? []), d]), new Map());

const muatInduk = async () => {
    [usaha, karyawan, menunggu] = await Promise.all([cari('perusahaan'), cari('karyawan'), cari('pengajuan', ['status', '==', 'menunggu'])]);
    usaha.sort(urutNama);
    karyawan.sort(urutNama);
};
// Absen dan pengajuan yang menyentuh rentang tanggal, dikelompokkan per karyawan
const muatRentang = async (awal, akhir) => {
    const [absensi, pengajuan] = await Promise.all([
        cari('absensi', ['tanggal', '>=', awal], ['tanggal', '<=', akhir]),
        cari('pengajuan', ['selesai', '>=', awal]),
    ]);
    return { absensi: kelompokkan(absensi), pengajuan: kelompokkan(pengajuan.filter((p) => p.mulai <= akhir)) };
};

export const bukaHr = async (el, idPengguna) => {
    app = el;
    uid = idPengguna;
    await muatInduk();
    tab = usaha.length ? 'hari-ini' : 'usaha';
    bulan = hariIni().slice(0, 7);
    usahaDipilih = usaha.length === 1 ? usaha[0].id : '';
    cariNama = '';
    tampilNonaktif = false;
    gambar(app, html`<div class="hr">
        <nav aria-label="Menu"><p><img src="ikon.svg" alt="">Murni HR</p>
            ${MENU.map(([id, nama, i]) => html`<button type="button" data-tab="${id}">${ikon(i)}${nama}${id === 'pengajuan' && html`<span class="jumlah" hidden></span>`}</button>`)}
            <button type="button" class="dorong" data-sandi>${ikon('key')}Ganti password</button>
            <button type="button" data-keluar>${ikon('sign-out')}Keluar</button>
        </nav>
        <div class="hr-isi"><header class="hr-atas"><button type="button" class="tombol-ikon buka-menu" aria-label="Buka menu">${ikon('list')}</button><h1></h1><select id="pilih-usaha" aria-label="Usaha"></select></header><main></main></div>
    </div>`);
    const wadah = $('.hr', app);
    $('.buka-menu', app).addEventListener('click', (e) => { e.stopPropagation(); wadah.classList.add('menu-terbuka'); });
    wadah.addEventListener('click', (e) => {
        const menu = e.target.closest('[data-tab]');
        if (menu) { tab = menu.dataset.tab; scrollTo(0, 0); tampil(); }
        if (menu || !e.target.closest('nav')) wadah.classList.remove('menu-terbuka');
    });
    $('[data-keluar]', app).addEventListener('click', (e) => kerjakan(e.currentTarget, keluar));
    $('[data-sandi]', app).addEventListener('click', dialogSandi);
    $('#pilih-usaha').addEventListener('change', (e) => { usahaDipilih = e.target.value; tampil(); });
    $('main', app).addEventListener('click', tekan);
    $('main', app).addEventListener('input', (e) => {
        if (e.target.id === 'cari') { cariNama = e.target.value; gambar($('#hasil-cari'), daftarKaryawan()); }
        if (e.target.id === 'nonaktif') { tampilNonaktif = e.target.checked; gambar($('#hasil-cari'), daftarKaryawan()); }
    });
    await tampil();
};

const tampil = async () => {
    const nomor = ++nomorGambar;
    app.querySelectorAll('[data-tab]').forEach((t) => (t.dataset.tab === tab ? t.setAttribute('aria-current', 'page') : t.removeAttribute('aria-current')));
    $('h1', app).textContent = MENU.find(([id]) => id === tab)[1];
    const main = $('main', app), pilih = $('#pilih-usaha');
    pilih.hidden = tab === 'usaha' || usaha.length < 2;
    gambar(pilih, html`<option value="">Semua usaha</option>${usaha.map((u) => html`<option value="${u.id}" ${u.id === usahaDipilih && 'selected'}>${u.nama}</option>`)}`);
    const badge = $('.jumlah', app);
    badge.hidden = !menunggu.length;
    badge.textContent = menunggu.length;
    gambar(main, html`<p class="memuat">Memuat...</p>`);
    try {
        const isi = await { 'hari-ini': layarHariIni, pengajuan: layarPengajuan, kehadiran: layarKehadiran, gaji: layarGaji, hutang: layarHutang, karyawan: layarKaryawan, usaha: layarUsaha }[tab]();
        if (nomor === nomorGambar) gambar(main, isi);
    } catch (error) {
        if (nomor === nomorGambar) gambar(main, html`${kosong('Data belum bisa dimuat', pesanGagal(error))}<p style="text-align:center;margin-top:16px"><button class="tombol" data-aksi="ulang">Coba lagi</button></p>`);
    }
};
const segarkan = async () => { await muatInduk(); await tampil(); };

// ---------- Hari ini ----------
const layarHariIni = async () => {
    const tanggal = hariIni(), sekarang = Date.now();
    const { absensi, pengajuan } = await muatRentang(tanggal, tanggal);
    const daftar = karyawan.filter((k) => dalamPilihan(k) && bekerjaDi(k, tanggal, tanggal)).map((k) => {
        const perusahaan = usahaDari(k.perusahaanId), absen = absensi.get(k.id)?.[0];
        return { k, absen, ...statusHari({ karyawan: k, perusahaan, tanggal, absen, pengajuan: pengajuan.get(k.id), sekarang }) };
    });
    if (!daftar.length) return kosong('Belum ada karyawan', 'Tambahkan lewat menu Karyawan.');
    const lewatJadwal = (d) => d.kode === 'belum' && sekarang > waktuDari(tanggal, d.shift.masuk);
    const kelompok = [
        ['Seharusnya sudah masuk', daftar.filter(lewatJadwal)],
        ['Sudah masuk', daftar.filter((d) => d.absen).sort((a, b) => a.absen.masuk - b.absen.masuk)],
        ['Belum waktunya masuk', daftar.filter((d) => d.kode === 'belum' && !lewatJadwal(d))],
        ['Izin, sakit, atau cuti', daftar.filter((d) => ['izin', 'sakit', 'cuti'].includes(d.kode))],
        ['Libur', daftar.filter((d) => d.kode === 'libur')],
    ].filter(([, isi]) => isi.length);
    layar = { hari: daftar.map((d) => ({ ...d, tanggal })) };
    return html`<p>${tglPanjang(tanggal)}</p>${kelompok.map(([judul, isi]) => html`<section class="bagian"><h2>${judul} (${isi.length})</h2><ul class="daftar">${isi.map((d) => html`<li><button class="baris" data-aksi="hari" data-id="${d.k.id}" data-tanggal="${tanggal}">
        <span><strong>${d.k.nama}</strong><small>${d.k.jabatan}${!usahaDipilih && `, ${usahaDari(d.k.perusahaanId).nama}`}</small></span>
        <span class="kanan">${d.absen ? html`${jamDari(d.absen.masuk)} – ${d.absen.pulang ? jamDari(d.absen.pulang) : '...'}<br>${status(d)}` : d.shift ? html`<small>${d.shift.nama}</small>${d.shift.masuk}` : ''}</span>
    </button></li>`)}</ul></section>`)}`;
};

// ---------- Satu hari satu karyawan: foto, lokasi, koreksi ----------
const dialogHari = (h) => {
    const { k, tanggal, absen } = h;
    const el = dialog({
        judul: k.nama,
        isi: html`<p>${tglPanjang(tanggal)}<br>${status(h)}${h.shift && html` <span class="redup">Jadwal ${h.shift.masuk} – ${h.shift.pulang}</span>`}</p>
            ${absen && html`<div class="foto-absen" style="margin-top:16px">${['masuk', 'pulang'].map((jenis) => {
                const lokasi = absen[jenis === 'masuk' ? 'lokasiMasuk' : 'lokasiPulang'];
                return html`<div><div data-foto="${jenis}"></div><strong>${jenis === 'masuk' ? 'Masuk' : 'Pulang'} ${absen[jenis] ? jamDari(absen[jenis]) : '–'}</strong>${lokasi && html`<br><small>${lokasi.jarak} meter dari titik absen</small>`}</div>`;
            })}</div>`}
            ${absen?.koreksi && html`<p class="info">Dikoreksi ${tglSedang(tanggalDari(absen.koreksi.waktu))}: ${absen.koreksi.alasan}</p>`}
            <button type="button" class="tombol" id="koreksi">${ikon('pencil-simple')}${absen ? 'Koreksi jam' : 'Catat absen manual'}</button>`,
        pasang: (d) => $('#koreksi', d).addEventListener('click', () => { d.close(); dialogKoreksi(h); }),
    });
    if (absen) ['masuk', 'pulang'].filter((j) => absen[j]).forEach(async (jenis) => {
        const tempat = $(`[data-foto=${jenis}]`, el);
        try {
            const foto = await ambil('foto', `${k.id}_${tanggal}_${jenis}`);
            gambar(tempat, foto ? html`<img src="${foto.gambar}" alt="Foto absen ${jenis} ${k.nama}">` : html`<small>Tanpa foto</small>`);
        } catch (error) { tempat.textContent = pesanGagal(error); }
    });
};
const dialogKoreksi = ({ k, tanggal, absen, shift }) => dialog({
    judul: `${absen ? 'Koreksi' : 'Catat'} absen ${k.nama}`,
    isi: html`<p class="ringkas">${tglPanjang(tanggal)}</p><div class="berdampingan">
        ${isian('masuk', 'Jam masuk', { jenis: 'time', nilai: absen ? jamDari(absen.masuk) : shift?.masuk, atribut: 'required' })}
        ${isian('pulang', 'Jam pulang', { jenis: 'time', nilai: absen?.pulang ? jamDari(absen.pulang) : '', ket: 'Kosongkan kalau belum pulang' })}</div>
        ${isian('alasan', 'Alasan', { atribut: 'required maxlength="200" placeholder="Misalnya: HP mati, dicek lewat CCTV" data-salah="tulis alasannya dulu."', ket: 'Karyawan bisa melihat alasan ini' })}`,
    simpan: async ({ masuk, pulang, alasan }) => {
        const pulangPada = pulang && waktuDari(pulang <= masuk ? tambahHari(tanggal, 1) : tanggal, pulang);
        await simpan(['absensi', `${k.id}_${tanggal}`, {
            ...(absen && Object.fromEntries(Object.entries(absen).filter(([f]) => ['lokasiMasuk', 'lokasiPulang'].includes(f)))),
            karyawanId: k.id, tanggal, bulan: tanggal.slice(0, 7), masuk: waktu(waktuDari(tanggal, masuk)),
            ...(pulangPada && { pulang: waktu(pulangPada) }),
            koreksi: { oleh: uid, waktu: waktuServer(), alasan: alasan.trim(), ...(absen && { semula: `${jamDari(absen.masuk)} – ${absen.pulang ? jamDari(absen.pulang) : ''}` }) },
        }, 'ganti']);
        toast('Absen diperbarui');
        tampil();
    },
});

// ---------- Pengajuan ----------
const layarPengajuan = async () => {
    menunggu = await cari('pengajuan', ['status', '==', 'menunggu']);
    const riwayat = (await cari('pengajuan', ['selesai', '>=', tambahHari(hariIni(), -60)])).filter((p) => p.status !== 'menunggu').sort((a, b) => (a.mulai < b.mulai ? 1 : -1));
    const baris = (p) => html`<li class="baris"><div><strong>${orang(p.karyawanId).nama}</strong><small>${JENIS_PENGAJUAN[p.jenis]}, ${ringkasPengajuan(p)}${!usahaDipilih && `, ${usahaDari(orang(p.karyawanId).perusahaanId).nama}`}</small><small>${p.alasan}</small></div>
        <div class="kanan">${p.status === 'menunggu'
            ? html`<div class="aksi"><button class="tombol" data-aksi="tolak" data-id="${p.id}">Tolak</button><button class="tombol utama" data-aksi="setujui" data-id="${p.id}">Setujui</button></div>`
            : html`<span class="status ${STATUS_PENGAJUAN[p.status][0]}">${STATUS_PENGAJUAN[p.status][1]}</span><br><button class="tautan" data-aksi="batal-jawab" data-id="${p.id}">Ubah jawaban</button>`}</div></li>`;
    const saring = (daftar) => daftar.filter((p) => dalamPilihan(orang(p.karyawanId)));
    const perlu = saring(menunggu).sort((a, b) => (a.mulai < b.mulai ? -1 : 1)), sudah = saring(riwayat);
    return html`<h2 style="margin-bottom:12px">Perlu dijawab</h2>${perlu.length ? html`<ul class="daftar">${perlu.map(baris)}</ul>` : kosong('Semua sudah dijawab')}
        ${sudah.length > 0 && html`<section class="bagian"><h2>Sudah dijawab, 60 hari terakhir</h2><ul class="daftar">${sudah.map(baris)}</ul></section>`}`;
};
const jawab = async (id, jawaban, balasan = '') => {
    await simpan(['pengajuan', id, { status: jawaban, balasan, dijawabOleh: uid }]);
    menunggu = menunggu.filter((p) => p.id !== id);
    toast({ disetujui: 'Pengajuan disetujui', ditolak: 'Pengajuan ditolak', menunggu: 'Pengajuan kembali menunggu jawaban' }[jawaban]);
    await tampil();
};

// ---------- Kehadiran ----------
const layarKehadiran = async () => {
    const sekarang = Date.now(), awal = `${bulan}-01`;
    const akhirBulan = tambahHari(`${geserBulan(bulan, 1)}-01`, -1), akhir = akhirBulan < hariIni() ? akhirBulan : hariIni();
    const { absensi, pengajuan } = await muatRentang(awal, akhir);
    const daftar = karyawan.filter((k) => dalamPilihan(k) && bekerjaDi(k, awal, akhir)).map((k) => ({
        k, ...rekapKehadiran({ karyawan: k, perusahaan: usahaDari(k.perusahaanId), absensi: absensi.get(k.id) ?? [], pengajuan: pengajuan.get(k.id), awal, akhir, sekarang }),
    }));
    layar = { hari: daftar.flatMap((d) => d.hari.map((h) => ({ ...h, k: d.k }))) };
    const n = (v, warna) => html`<td class="${!v && 'nol'}">${v && warna ? html`<span class="status ${warna}">${v}</span>` : v}</td>`;
    return html`<div class="alat">${pilihBulan(bulan)}</div>${daftar.length ? html`<div class="gulir"><table>
        <thead><tr><th>Nama</th><th>Masuk</th><th>Telat</th><th>Tanpa kabar</th><th>Sakit</th><th>Izin</th><th>Cuti</th><th>Lupa pulang</th></tr></thead>
        <tbody>${daftar.map(({ k, rekap: r }) => html`<tr data-aksi="rekap" data-id="${k.id}"><th scope="row"><button class="tautan">${k.nama}</button></th>${n(r.hadir)}${n(r.telat, 'jingga')}${n(r.alpa, 'merah')}${n(r.sakit)}${n(r.izin)}${n(r.cuti)}${n(r.lupaPulang, 'jingga')}</tr>`)}</tbody>
    </table></div>` : kosong('Belum ada karyawan di bulan ini')}`;
};
const dialogRekap = (id) => {
    const hari = layar.hari.filter((h) => h.k.id === id && h.kode !== 'luar').reverse();
    dialog({
        judul: `${orang(id).nama}, ${namaBulan(bulan)}`, lebar: true,
        isi: html`<ul class="daftar">${hari.map((h) => html`<li><button type="button" class="baris" data-tanggal="${h.tanggal}"><span><strong>${tglHari(h.tanggal)}</strong>${status(h)}${h.lupaPulang && html`<small>Lupa absen pulang</small>`}</span><span class="kanan">${h.absen ? `${jamDari(h.absen.masuk)} – ${h.absen.pulang ? jamDari(h.absen.pulang) : '...'}` : ''}</span></button></li>`)}</ul>`,
        pasang: (d) => d.addEventListener('click', (e) => {
            const t = e.target.closest('[data-tanggal]');
            if (t) { d.close(); dialogHari(hari.find((h) => h.tanggal === t.dataset.tanggal)); }
        }),
    });
};

// ---------- Gaji ----------
const layarGaji = async () => {
    if (!usahaDipilih) return html`${kosong('Pilih usaha dulu', 'Gaji dihitung per usaha, karena aturan dan tanggal tutupnya bisa berbeda.')}<div class="alat" style="margin-top:16px;justify-content:center">${usaha.map((u) => html`<button class="tombol" data-aksi="pilih-usaha" data-id="${u.id}">${u.nama}</button>`)}</div>`;
    const perusahaan = usahaDari(usahaDipilih), { awal, akhir } = periodeGaji(bulan, perusahaan.aturan?.tutupTanggal);
    const [semuaSlip, rentang, upah, hutang, tambahan] = await Promise.all([
        cari('slip', ['bulan', '==', bulan]), muatRentang(awal, akhir), cari('upah'), cari('hutang'), cari('tambahan', ['bulan', '==', bulan]),
    ]);
    const slip = semuaSlip.filter((s) => s.perusahaanId === usahaDipilih).sort(urutNama);
    const terkunci = slip.length > 0;
    const pekerja = karyawan.filter((k) => dalamPilihan(k) && bekerjaDi(k, awal, akhir));
    const daftar = terkunci ? slip : pekerja.map((k) => ({
        karyawanId: k.id, perusahaanId: k.perusahaanId, bulan, nama: k.nama, jabatan: k.jabatan, perusahaan: perusahaan.nama,
        tambahan: tambahan.find((t) => t.id === `${k.id}_${bulan}`)?.daftar ?? [],
        ...hitungGaji({
            karyawan: k, perusahaan, bulan, sekarang: Date.now(),
            upah: upah.find((u) => u.id === k.id) ?? {},
            absensi: rentang.absensi.get(k.id) ?? [], pengajuan: rentang.pengajuan.get(k.id) ?? [],
            hutang: hutang.filter((h) => h.karyawanId === k.id),
            tambahan: tambahan.find((t) => t.id === `${k.id}_${bulan}`)?.daftar,
        }),
    }));
    const jumlah = (f) => daftar.reduce((t, s) => t + s[f], 0);
    const minus = daftar.filter((s) => s.bersih < 0), tanpaUpah = terkunci ? [] : daftar.filter((s) => !s.pendapatan.some((b) => b.kunci === 'pokok'));
    const belumDijawab = [...rentang.pengajuan.values()].flat().filter((p) => p.status === 'menunggu' && dalamPilihan(orang(p.karyawanId)));
    const peringatan = terkunci ? [] : [
        akhir >= hariIni() && `Periode ini baru selesai ${tglSedang(akhir)}. Angkanya masih berubah.`,
        belumDijawab.length && `${belumDijawab.length} pengajuan di periode ini belum dijawab.`,
        tanpaUpah.length && `Gaji pokok belum diisi atau nol: ${tanpaUpah.map((s) => s.nama).join(', ')}.`,
        minus.length && `Potongan lebih besar dari pendapatan: ${minus.map((s) => s.nama).join(', ')}.`,
    ].filter(Boolean);
    layar = { daftar, terkunci, awal, akhir, perusahaan, hutang, minus, peringatan };
    return html`<div class="alat">${pilihBulan(bulan)}<span class="redup">${tglSedang(awal)} – ${tglSedang(akhir)}</span>
        ${daftar.length > 0 && html`<span class="ujung"><button class="tombol" data-aksi="excel">${ikon('file-xls')}Excel</button> ${terkunci
            ? html`<button class="tombol" data-aksi="buka-gaji">${ikon('lock-open')}Buka lagi</button>`
            : html`<button class="tombol utama" data-aksi="kunci-gaji">${ikon('lock')}Selesaikan gaji</button>`}</span>`}</div>
        ${terkunci && html`<p class="info">Gaji bulan ini sudah selesai. Karyawan bisa melihat slipnya.</p>`}
        ${peringatan.length > 0 && html`<div class="info awas">${peringatan.map((p) => html`<p>${p}</p>`)}</div>`}
        ${daftar.length ? html`<div class="gulir tabel-gaji"><table><thead><tr><th>Nama</th><th>Masuk</th><th>Telat</th><th>Tanpa kabar</th><th>Pendapatan</th><th>Potongan</th><th>Diterima</th></tr></thead>
            <tbody>${daftar.map((s) => html`<tr data-aksi="slip" data-id="${s.karyawanId}"><th scope="row"><button class="tautan">${s.nama}</button><br><small>${s.jabatan}</small></th><td>${s.rekap.hadir}</td><td class="${!s.rekap.telat && 'nol'}">${s.rekap.telat}</td><td class="${!s.rekap.alpa && 'nol'}">${s.rekap.alpa}</td><td>${rp(s.kotor)}</td><td class="${!s.totalPotongan && 'nol'}">${rp(s.totalPotongan)}</td><td><strong>${rp(s.bersih)}</strong></td></tr>`)}</tbody>
            <tfoot><tr><td>Total ${daftar.length} orang</td><td></td><td></td><td></td><td>${rp(jumlah('kotor'))}</td><td>${rp(jumlah('totalPotongan'))}</td><td>${rp(jumlah('bersih'))}</td></tr></tfoot></table></div>` : kosong('Belum ada karyawan di periode ini')}`;
};
const dialogSlip = (id) => {
    const s = layar.daftar.find((d) => d.karyawanId === id), { terkunci } = layar;
    dialog({
        judul: 'Slip gaji',
        isi: html`${isiSlip(s)}<div class="aksi-dialog">${terkunci
            ? html`<button type="button" class="tombol" onclick="print()">${ikon('printer')}Cetak atau simpan PDF</button>`
            : html`<button type="button" class="tombol" data-tambah="bonus">${ikon('plus')}Bonus</button><button type="button" class="tombol" data-tambah="potongan">${ikon('minus')}Potongan</button>`}</div>
            ${!terkunci && s.tambahan.length > 0 && html`<div class="tidak-dicetak" style="margin-top:16px"><ul class="daftar">${s.tambahan.map((t, i) => html`<li class="baris"><div>${t.nama}<small>${t.jenis === 'bonus' ? 'Bonus' : 'Potongan'} ${rp(t.jumlah)}</small></div><button type="button" class="tombol-ikon" data-hapus="${i}" aria-label="Hapus ${t.nama}">${ikon('trash')}</button></li>`)}</ul></div>`}`,
        pasang: (d) => d.addEventListener('click', (e) => {
            const tambah = e.target.closest('[data-tambah]'), hapus = e.target.closest('[data-hapus]');
            const ubah = async (daftar) => {
                await simpan(['tambahan', `${id}_${s.bulan}`, { karyawanId: id, bulan: s.bulan, daftar }]);
                await tampil();
                dialogSlip(id);
            };
            if (hapus) kerjakan(hapus, async () => { await ubah(s.tambahan.filter((_, i) => i !== Number(hapus.dataset.hapus))); d.close(); });
            if (tambah) {
                const jenis = tambah.dataset.tambah;
                d.close();
                dialog({
                    judul: `${jenis === 'bonus' ? 'Bonus' : 'Potongan'} untuk ${s.nama}`,
                    isi: html`${isian('nama', 'Nama', { nilai: jenis === 'bonus' ? 'Bonus' : '', atribut: 'required maxlength="60"', ket: 'Muncul di slip gaji' })}${isianRp('jumlah', 'Jumlah')}`,
                    simpan: async ({ nama, jumlah }) => {
                        if (!angka(jumlah)) throw new Error('Isi jumlahnya dulu.');
                        await ubah([...s.tambahan, { jenis, nama: nama.trim(), jumlah: angka(jumlah) }]);
                    },
                });
            }
        }),
    });
};
const kunciGaji = () => {
    const { daftar, minus, peringatan, hutang } = layar;
    if (minus.length) return toast('Ada gaji yang minus. Perbaiki dulu potongannya.');
    dialog({
        judul: `Selesaikan gaji ${namaBulan(bulan)}?`, tombol: 'Selesaikan gaji',
        isi: html`<p>${daftar.length} slip, total ${rp(daftar.reduce((t, s) => t + s.bersih, 0))}. Angkanya dikunci, slip tampil di HP karyawan, dan cicilan hutang tercatat.</p>${peringatan.length > 0 && html`<div class="info awas" style="margin-top:16px">${peringatan.map((p) => html`<p>${p}</p>`)}</div>`}`,
        simpan: async () => {
            const langkah = daftar.flatMap(({ tambahan, ...s }) => [
                ['slip', `${s.karyawanId}_${bulan}`, { ...s, dikunci: waktuServer(), dikunciOleh: uid }, 'ganti'],
                ...Object.entries(s.bayarHutang).map(([id, n]) => ['hutang', id, { bayar: { ...hutang.find((h) => h.id === id).bayar, [bulan]: n } }]),
            ]);
            await simpan(...langkah);
            toast('Gaji selesai. Slip sudah bisa dilihat karyawan.');
            tampil();
        },
    });
};
const bukaGaji = () => {
    const { daftar, hutang } = layar;
    dialog({
        judul: `Buka lagi gaji ${namaBulan(bulan)}?`, tombol: 'Buka lagi',
        isi: html`<p>Slip ditarik dari HP karyawan, cicilan hutang bulan ini dibatalkan, dan gaji dihitung ulang dari data terbaru.</p>`,
        simpan: async () => {
            await simpan(...daftar.flatMap((s) => [
                ['slip', s.id, null],
                ...Object.keys(s.bayarHutang).map((id) => {
                    const { bayar, id: _, ...h } = hutang.find((x) => x.id === id);
                    const { [bulan]: __, ...sisa } = bayar;
                    return ['hutang', id, { ...h, bayar: sisa }, 'ganti'];
                }),
            ]));
            toast('Gaji dibuka lagi');
            tampil();
        },
    });
};
const unduhExcel = async () => {
    if (!window.ExcelJS) await new Promise((ok, gagal) => {
        const s = document.createElement('script');
        s.src = 'https://cdnjs.cloudflare.com/ajax/libs/exceljs/4.3.0/exceljs.min.js';
        s.onload = ok;
        s.onerror = () => { s.remove(); gagal(new Error('Alat Excel gagal dimuat. Cek internet, lalu coba lagi.')); };
        document.head.append(s);
    });
    const { daftar, perusahaan, terkunci } = layar;
    const KOLOM = [['pokok', 'Gaji pokok'], ['tunjangan', 'Tunjangan'], ['makan', 'Uang makan'], ['lembur', 'Lembur'], ['bonus', 'Bonus'], ['telat', 'Pot. telat'], ['alpa', 'Pot. tanpa kabar'], ['izin', 'Pot. izin'], ['bpjs', 'BPJS'], ['hutang', 'Hutang'], ['lain', 'Pot. lain']];
    const buku = new window.ExcelJS.Workbook(), lembar = buku.addWorksheet(namaBulan(bulan));
    lembar.addRow([`Gaji ${perusahaan.nama}, ${namaBulan(bulan)}${terkunci ? '' : ' (belum selesai)'}`]).font = { bold: true, size: 14 };
    lembar.addRow([]);
    lembar.addRow(['Nama', 'Jabatan', 'Hari masuk', ...KOLOM.map(([, nama]) => nama), 'Diterima']).font = { bold: true };
    for (const s of daftar) {
        const nilai = (kunci) => [...s.pendapatan, ...s.potongan].filter((b) => b.kunci === kunci).reduce((t, b) => t + b.jumlah, 0);
        lembar.addRow([s.nama, s.jabatan, s.rekap.hadir, ...KOLOM.map(([kunci]) => nilai(kunci)), s.bersih]);
    }
    const akhir = daftar.length + 3;
    lembar.addRow(['Total', '', '', ...[...KOLOM, 0].map((_, i) => {
        const huruf = lembar.getColumn(i + 4).letter;
        return { formula: `SUM(${huruf}4:${huruf}${akhir})`, result: daftar.reduce((t, _s, b) => t + lembar.getRow(b + 4).getCell(i + 4).value, 0) };
    })]).font = { bold: true };
    lembar.columns.forEach((k, i) => { k.width = i < 2 ? 22 : 15; if (i > 2) k.numFmt = '#,##0'; });
    const tautan = document.createElement('a');
    tautan.href = URL.createObjectURL(new Blob([await buku.xlsx.writeBuffer()]));
    tautan.download = `Gaji ${perusahaan.nama} ${bulan}.xlsx`;
    tautan.click();
    setTimeout(() => URL.revokeObjectURL(tautan.href), 10000);
};

// ---------- Hutang ----------
const layarHutang = async () => {
    const semua = (await cari('hutang')).filter((h) => dalamPilihan(orang(h.karyawanId)));
    layar = { hutang: semua };
    const aktif = semua.filter((h) => sisaHutang(h) > 0), lunas = semua.filter((h) => sisaHutang(h) <= 0);
    const baris = (h) => html`<li><button class="baris" data-aksi="hutang" data-id="${h.id}"><span><strong>${orang(h.karyawanId).nama}</strong><small>${h.keterangan}, ${tglSedang(h.tanggal)}</small></span><span class="kanan">${sisaHutang(h) > 0 ? html`${rp(sisaHutang(h))}<small>dari ${rp(h.jumlah)}</small>` : html`<span class="status hijau">Lunas</span><small>${rp(h.jumlah)}</small>`}</span></button></li>`;
    return html`<div class="alat"><p>Sisa hutang karyawan <strong>${rp(aktif.reduce((t, h) => t + sisaHutang(h), 0))}</strong></p><button class="tombol utama ujung" data-aksi="tambah-hutang">${ikon('plus')}Catat hutang</button></div>
        ${aktif.length ? html`<ul class="daftar">${aktif.map(baris)}</ul>` : kosong('Tidak ada hutang berjalan', 'Hutang yang dicatat di sini dipotong otomatis dari gaji sampai lunas.')}
        ${lunas.length > 0 && html`<section class="bagian"><h2>Lunas</h2><ul class="daftar">${lunas.map(baris)}</ul></section>`}`;
};
const pilihKaryawan = () => karyawan.filter((k) => dalamPilihan(k) && !k.berhenti).map((k) => [k.id, k.nama]);
const tambahHutang = () => {
    if (!pilihKaryawan().length) return toast('Tambahkan karyawan dulu.');
    dialog({
        judul: 'Catat hutang',
        isi: html`${pilihan('karyawanId', 'Karyawan', pilihKaryawan())}${isian('keterangan', 'Keterangan', { nilai: 'Kasbon', atribut: 'required maxlength="80"' })}${isian('tanggal', 'Tanggal', { jenis: 'date', nilai: hariIni(), atribut: 'required' })}<div class="berdampingan">${isianRp('jumlah', 'Jumlah hutang')}${isianRp('cicilan', 'Potong per bulan')}</div>`,
        simpan: async ({ karyawanId, keterangan, tanggal, jumlah, cicilan }) => {
            const total = angka(jumlah), cicil = angka(cicilan);
            if (!total || !cicil) throw new Error('Isi jumlah hutang dan potongan per bulan.');
            if (cicil > total) throw new Error('Potongan per bulan lebih besar dari hutangnya.');
            await simpan(['hutang', idBaru('hutang'), { karyawanId, keterangan: keterangan.trim(), tanggal, jumlah: total, cicilan: cicil, bayar: {} }]);
            toast('Hutang dicatat');
            tampil();
        },
    });
};
const dialogHutang = (h) => {
    const bayar = Object.entries(h.bayar ?? {}).sort(([a], [b]) => (a < b ? -1 : 1));
    dialog({
        judul: `Hutang ${orang(h.karyawanId).nama}`,
        isi: html`<p class="ringkas">${h.keterangan}, ${tglSedang(h.tanggal)}<br>Hutang ${rp(h.jumlah)}, sisa <strong>${rp(sisaHutang(h))}</strong></p>
            ${isianRp('cicilan', 'Potong per bulan', h.cicilan)}${sisaHutang(h) > 0 && isianRp('tunai', 'Bayar tunai hari ini', 0, 'Kosongkan kalau tidak ada. Gaji tidak dipotong untuk jumlah ini.')}
            ${bayar.length > 0 && html`<h3 style="margin-bottom:8px">Sudah dibayar</h3><ul class="daftar">${bayar.map(([kunci, n]) => html`<li class="baris"><div>${kunci.startsWith('tunai') ? `Tunai, ${tglSedang(tanggalDari(Number(kunci.split('_')[1])))}` : `Gaji ${namaBulan(kunci)}`}</div><div class="kanan">${rp(n)}</div></li>`)}</ul>`}`,
        simpan: async ({ cicilan, tunai }) => {
            const n = angka(tunai);
            if (!angka(cicilan)) throw new Error('Isi potongan per bulan.');
            if (n > sisaHutang(h)) throw new Error(`Sisa hutangnya ${rp(sisaHutang(h))}.`);
            await simpan(['hutang', h.id, { cicilan: angka(cicilan), ...(n && { bayar: { [`tunai_${Date.now()}`]: n } }) }]);
            toast('Hutang diperbarui');
            tampil();
        },
    });
};

// ---------- Karyawan ----------
const daftarKaryawan = () => {
    const kata = cariNama.trim().toLowerCase();
    const cocok = karyawan.filter((k) => dalamPilihan(k) && (tampilNonaktif || !k.berhenti || k.berhenti >= hariIni()) && `${k.nama} ${k.jabatan} ${k.hp}`.toLowerCase().includes(kata));
    if (!cocok.length) return kata ? kosong('Tidak ditemukan', `Tidak ada karyawan yang cocok dengan "${cariNama}".`) : kosong('Belum ada karyawan', 'Setiap karyawan yang ditambahkan mendapat PIN untuk masuk di HP-nya.');
    return html`<ul class="daftar">${cocok.map((k) => html`<li><button class="baris" data-aksi="ubah-karyawan" data-id="${k.id}"><span><strong>${k.nama}</strong><small>${k.jabatan}${!usahaDipilih && `, ${usahaDari(k.perusahaanId).nama}`}</small></span><span class="kanan"><small>${k.berhenti ? `Berhenti ${tglSedang(k.berhenti)}` : k.hp}</small></span>${ikon('caret-right')}</button></li>`)}</ul>`;
};
const layarKaryawan = async () => (usaha.length ? html`<div class="alat"><input type="search" id="cari" class="cari" placeholder="Cari nama, jabatan, atau nomor" aria-label="Cari karyawan" value="${cariNama}"><button class="tombol utama ujung" data-aksi="tambah-karyawan">${ikon('plus')}Tambah karyawan</button></div>
    <div id="hasil-cari">${daftarKaryawan()}</div>
    <label class="centang"><input type="checkbox" id="nonaktif" ${tampilNonaktif && 'checked'}>Tampilkan yang sudah berhenti</label>` : kosong('Tambahkan usaha dulu', 'Karyawan selalu terdaftar di salah satu usaha.'));

const pinAcak = () => String(crypto.getRandomValues(new Uint32Array(1))[0] % 1e6).padStart(6, '0');
const tampilkanPin = (nama, hp, pin) => dialog({
    judul: `PIN untuk ${nama}`,
    isi: html`<p class="pin">Nomor HP: <strong>${hp}</strong><br>PIN: <strong>${pin}</strong></p><p style="margin-top:16px">Catat dan berikan ke ${nama} sekarang. PIN ini tidak bisa dilihat lagi setelah ditutup.</p>`,
});
const langkahLogin = async (id, hp, pin, lama = []) => {
    const { uid: uidBaru, ke } = await buatLogin(hp, pin);
    return [['akun', uidBaru, { peran: 'karyawan', karyawanId: id, aktif: true }], ['nomor_hp', hp, { ke }], ...lama.map((a) => ['akun', a.id, { aktif: false }])];
};
const periksaHp = (teks, id) => {
    const hp = rapikanHp(teks);
    if (!/^0\d{8,13}$/.test(hp)) throw new Error('Nomor HP: tulis lengkap, misalnya 081234567890.');
    const pemakai = karyawan.find((k) => k.hp === hp && k.id !== id);
    if (pemakai) throw new Error(`Nomor HP sudah dipakai ${pemakai.nama}.`);
    return hp;
};

const dialogKaryawan = async (k) => {
    const upah = k ? await ambil('upah', k.id) ?? {} : {};
    const jadwal = [...(k?.jadwal ?? [])].sort((a, b) => (a.mulai < b.mulai ? -1 : 1)).filter((j) => j.mulai <= hariIni()).at(-1) ?? k?.jadwal?.[0];
    const nanti = k?.jadwal?.filter((j) => j.mulai > hariIni()) ?? [];
    const pilihShift = (perusahaanId) => HARI.map(([n, nama]) => html`<label for="hari-${n}">${nama}</label><select id="hari-${n}" name="hari-${n}"><option value="">Libur</option>${(usahaDari(perusahaanId).shift ?? []).map((s) => html`<option value="${s.id}" ${jadwal?.hari[n] === s.id && 'selected'}>${s.nama}, ${s.masuk} – ${s.pulang}</option>`)}</select>`);
    const usahaAwal = k?.perusahaanId ?? (usahaDipilih || usaha[0].id);
    dialog({
        judul: k ? k.nama : 'Tambah karyawan', lebar: true,
        isi: html`${isian('nama', 'Nama lengkap', { nilai: k?.nama, atribut: 'required maxlength="80"' })}
            <div class="berdampingan">${pilihan('perusahaanId', 'Usaha', usaha.map((u) => [u.id, u.nama]), usahaAwal)}${isian('jabatan', 'Jabatan', { nilai: k?.jabatan, atribut: 'required maxlength="60"' })}
            ${!k && isian('hp', 'Nomor HP', { jenis: 'tel', atribut: 'required inputmode="tel"', ket: 'Dipakai untuk masuk' })}
            ${isian('mulaiKerja', 'Mulai kerja', { jenis: 'date', nilai: k?.mulaiKerja ?? hariIni(), atribut: 'required' })}
            ${isian('jatahCuti', 'Jatah cuti per tahun (hari)', { jenis: 'number', nilai: k?.jatahCuti ?? 12, atribut: 'min="0" max="60" required' })}</div>
            <fieldset><legend>Gaji</legend><div class="berdampingan">${isianRp('pokok', 'Gaji pokok per bulan', upah.pokok)}${isianRp('tunjangan', 'Tunjangan per bulan', upah.tunjangan)}${isianRp('makan', 'Uang makan per hari masuk', upah.makan)}${isianRp('bpjs', 'Potongan BPJS per bulan', upah.bpjs)}</div></fieldset>
            <fieldset><legend>Jadwal</legend><div class="jadwal" id="jadwal">${pilihShift(usahaAwal)}</div>
            ${k && isian('jadwalMulai', 'Kalau jadwal diubah, berlaku mulai', { jenis: 'date', nilai: hariIni(), atribut: 'required', ket: nanti.length ? `Sudah ada jadwal baru mulai ${nanti.map((j) => tglSedang(j.mulai)).join(', ')}.` : 'Hari sebelum tanggal ini tetap memakai jadwal lama' })}</fieldset>
            ${k && html`<fieldset><legend>Akun</legend><p class="ringkas">Nomor HP ${k.hp}</p><div class="aksi-dialog" style="margin-top:0"><button type="button" class="tombol" id="pin-baru">Buat PIN baru</button>${k.berhenti ? html`<button type="button" class="tombol" id="aktifkan">Aktifkan lagi</button>` : html`<button type="button" class="tombol" id="berhentikan">Karyawan berhenti</button>`}</div></fieldset>`}`,
        pasang: (d) => {
            $('#f-perusahaanId', d).addEventListener('change', (e) => gambar($('#jadwal', d), pilihShift(e.target.value)));
            $('#pin-baru', d)?.addEventListener('click', () => { d.close(); dialogPin(k); });
            $('#aktifkan', d)?.addEventListener('click', () => { d.close(); dialogPin(k); });
            $('#berhentikan', d)?.addEventListener('click', () => { d.close(); dialogBerhenti(k); });
        },
        simpan: async (f) => {
            const hari = Array.from({ length: 7 }, (_, n) => f[`hari-${n}`]);
            if (hari.every((h) => !h)) throw new Error('Jadwal: pilih shift paling tidak untuk satu hari.');
            const id = k?.id ?? idBaru('karyawan');
            const hp = k?.hp ?? periksaHp(f.hp);
            const berubah = !k || JSON.stringify(hari) !== JSON.stringify(jadwal?.hari);
            const mulai = k ? f.jadwalMulai : f.mulaiKerja;
            const profil = {
                nama: f.nama.trim(), perusahaanId: f.perusahaanId, jabatan: f.jabatan.trim(), hp, mulaiKerja: f.mulaiKerja, jatahCuti: Number(f.jatahCuti),
                jadwal: berubah ? [...(k?.jadwal ?? []).filter((j) => j.mulai !== mulai), { mulai, hari }] : k.jadwal,
            };
            const langkah = [['karyawan', id, profil], ['upah', id, Object.fromEntries(['pokok', 'tunjangan', 'makan', 'bpjs'].map((u) => [u, angka(f[u])]))]];
            const pin = pinAcak();
            if (!k) langkah.push(...await langkahLogin(id, hp, pin));
            await simpan(...langkah);
            await segarkan();
            if (k) toast('Data karyawan disimpan'); else tampilkanPin(profil.nama, hp, pin);
        },
    });
};
const dialogPin = (k) => dialog({
    judul: `${k.berhenti ? 'Aktifkan lagi' : 'PIN baru untuk'} ${k.nama}`, tombol: 'Buat PIN baru',
    isi: html`${isian('hp', 'Nomor HP', { jenis: 'tel', nilai: k.hp, atribut: 'required inputmode="tel"' })}<p>PIN lama langsung tidak berlaku.</p>`,
    simpan: async ({ hp: teks }) => {
        const hp = periksaHp(teks, k.id), pin = pinAcak();
        const langkah = await langkahLogin(k.id, hp, pin, await cari('akun', ['karyawanId', '==', k.id]));
        await simpan(...langkah, ['karyawan', k.id, { hp, berhenti: '' }]);
        await segarkan();
        tampilkanPin(k.nama, hp, pin);
    },
});
const dialogBerhenti = (k) => dialog({
    judul: `${k.nama} berhenti?`, tombol: 'Simpan', bahaya: true,
    isi: html`${isian('berhenti', 'Hari kerja terakhir', { jenis: 'date', nilai: hariIni(), atribut: 'required' })}<p>Akunnya langsung ditutup, jadi slip terakhir perlu diberikan oleh HR. Catatan absen dan gajinya tetap tersimpan.</p>`,
    simpan: async ({ berhenti }) => {
        const akun = await cari('akun', ['karyawanId', '==', k.id]);
        await simpan(['karyawan', k.id, { berhenti }], ...akun.map((a) => ['akun', a.id, { aktif: false }]));
        toast(`${k.nama} ditandai berhenti`);
        segarkan();
    },
});

// ---------- Usaha ----------
const layarUsaha = async () => html`<div class="alat"><button class="tombol utama ujung" data-aksi="tambah-usaha">${ikon('plus')}Tambah usaha</button></div>
    ${usaha.length ? html`<ul class="daftar">${usaha.map((u) => html`<li><button class="baris" data-aksi="ubah-usaha" data-id="${u.id}"><span><strong>${u.nama}</strong><small>${karyawan.filter((k) => k.perusahaanId === u.id && !k.berhenti).length} karyawan, absen dalam ${u.radius} meter</small></span>${ikon('caret-right')}</button></li>`)}</ul>` : kosong('Belum ada usaha', 'Mulai dari sini: tambahkan usaha beserta lokasi absen, jam shift, dan aturan gajinya.')}`;

const dialogUsaha = (u) => {
    const a = u?.aturan ?? {};
    const barisShift = (s = {}) => html`<div class="baris-ubah" data-shift="${s.id}"><input name="shiftNama" aria-label="Nama shift" placeholder="Nama shift" value="${s.nama}" required data-salah="isi nama shift."><input type="time" name="shiftMasuk" aria-label="Jam masuk" value="${s.masuk}" required data-salah="isi jam masuk shift."><input type="time" name="shiftPulang" aria-label="Jam pulang" value="${s.pulang}" required data-salah="isi jam pulang shift."><button type="button" class="tombol-ikon" data-buang aria-label="Hapus shift">${ikon('trash')}</button></div>`;
    const barisLibur = (l = {}) => html`<div class="baris-ubah dua"><input type="date" name="liburTanggal" aria-label="Tanggal libur" value="${l.tanggal}" required data-salah="isi tanggal libur."><input name="liburNama" aria-label="Nama libur" placeholder="Misalnya Idulfitri" value="${l.nama}" required data-salah="isi nama libur."><button type="button" class="tombol-ikon" data-buang aria-label="Hapus libur">${ikon('trash')}</button></div>`;
    dialog({
        judul: u ? u.nama : 'Tambah usaha', lebar: true,
        isi: html`${isian('nama', 'Nama usaha', { nilai: u?.nama, atribut: 'required maxlength="80"' })}
            <fieldset><legend>Lokasi absen</legend><div class="berdampingan">
                ${isian('titik', 'Titik lokasi', { nilai: u && `${u.lat}, ${u.lng}`, atribut: 'required placeholder="2.1637, 117.4997"', ket: 'Salin dari Google Maps, atau pakai lokasi sekarang' })}
                ${isian('radius', 'Jarak absen (meter)', { jenis: 'number', nilai: u?.radius ?? 50, atribut: 'min="20" max="1000" required', ket: 'Ada kelonggaran sampai 50 meter kalau GPS kurang tepat' })}</div>
                <button type="button" class="tombol" id="lokasi-ini">${ikon('map-pin')}Pakai lokasi sekarang</button></fieldset>
            <fieldset><legend>Shift</legend><div id="shift">${(u?.shift ?? [{}]).map(barisShift)}</div><button type="button" class="tombol" id="tambah-shift">${ikon('plus')}Tambah shift</button></fieldset>
            <fieldset><legend>Aturan gaji</legend><div class="berdampingan">
                ${pilihan('tutupTanggal', 'Gaji ditutup', [[0, 'Akhir bulan'], ...Array.from({ length: 28 }, (_, i) => [i + 1, `Tanggal ${i + 1}`])], a.tutupTanggal ?? 0)}
                ${isianRp('lemburPerJam', 'Lembur per jam', a.lemburPerJam)}
                ${isian('toleransiMenit', 'Toleransi telat (menit)', { jenis: 'number', nilai: a.toleransiMenit ?? 10, atribut: 'min="0" max="120" required' })}
                ${pilihan('telatCara', 'Potongan telat dihitung', [['kejadian', 'Setiap kali telat'], ['menit', 'Per menit telat']], a.telatCara)}
                ${isianRp('telatNominal', 'Potongan telat', a.telatNominal)}
                ${pilihan('alpaCara', 'Tidak masuk tanpa izin', [['sehari', 'Potong gaji sehari'], ['nominal', 'Potong nominal tetap']], a.alpaCara)}
                ${isianRp('alpaNominal', 'Nominal per hari tanpa izin', a.alpaNominal, 'Hanya dipakai untuk nominal tetap')}</div>
                <label class="centang"><input type="checkbox" name="izinDipotong" ${a.izinDipotong && 'checked'}>Izin keperluan pribadi dipotong gaji sehari</label>
                ${isian('mulaiAbsen', 'Absen mulai dihitung', { jenis: 'date', nilai: u?.mulaiAbsen ?? hariIni(), atribut: 'required', ket: 'Hari sebelum tanggal ini tidak dianggap bolos' })}</fieldset>
            <fieldset><legend>Hari libur usaha</legend><div id="libur">${(u?.libur ?? []).map(barisLibur)}</div><button type="button" class="tombol" id="tambah-libur">${ikon('plus')}Tambah hari libur</button></fieldset>`,
        pasang: (d) => {
            const tambah = (tempat, isi) => { const el = document.createElement('div'); gambar(el, isi); $(tempat, d).append(el.firstChild); };
            $('#tambah-shift', d).addEventListener('click', () => tambah('#shift', barisShift()));
            $('#tambah-libur', d).addEventListener('click', () => tambah('#libur', barisLibur()));
            $('#lokasi-ini', d).addEventListener('click', (e) => kerjakan(e.currentTarget, async () => {
                const { coords } = await new Promise((ok, gagal) => navigator.geolocation.getCurrentPosition(ok, () => gagal(new Error('Lokasi tidak ditemukan. Izinkan lokasi di browser, atau salin dari Google Maps.')), { enableHighAccuracy: true, timeout: 20000 }));
                $('#f-titik', d).value = `${coords.latitude.toFixed(6)}, ${coords.longitude.toFixed(6)}`;
                toast(`Lokasi diisi, ketepatan sekitar ${Math.round(coords.accuracy)} meter`);
            }));
            d.addEventListener('click', (e) => e.target.closest('[data-buang]')?.parentElement.remove());
        },
        simpan: async (f, form) => {
            const [lat, lng] = f.titik.split(',').map((t) => Number(t.trim()));
            if (!f.titik.includes(',') || !(Math.abs(lat) <= 90) || !(Math.abs(lng) <= 180)) throw new Error('Titik lokasi: tulis seperti 2.1637, 117.4997.');
            const nilai = (el, nama) => $(`[name=${nama}]`, el).value.trim();
            const shift = [...form.querySelectorAll('[data-shift]')].map((el) => ({ id: el.dataset.shift || idBaru('perusahaan').slice(0, 8), nama: nilai(el, 'shiftNama'), masuk: nilai(el, 'shiftMasuk'), pulang: nilai(el, 'shiftPulang') }));
            if (!shift.length) throw new Error('Tambahkan paling tidak satu shift.');
            for (const s of u?.shift ?? []) {
                const pemakai = karyawan.find((k) => k.perusahaanId === u.id && k.jadwal.some((j) => j.hari.includes(s.id)));
                if (pemakai && !shift.some((x) => x.id === s.id)) throw new Error(`Shift ${s.nama} masih ada di jadwal ${pemakai.nama}, jadi belum bisa dihapus.`);
            }
            const id = u?.id ?? idBaru('perusahaan');
            await simpan(['perusahaan', id, {
                nama: f.nama.trim(), lat, lng, radius: Number(f.radius), shift, mulaiAbsen: f.mulaiAbsen,
                libur: [...form.querySelectorAll('#libur .baris-ubah')].map((el) => ({ tanggal: nilai(el, 'liburTanggal'), nama: nilai(el, 'liburNama') })).sort((x, y) => (x.tanggal < y.tanggal ? -1 : 1)),
                aturan: {
                    tutupTanggal: Number(f.tutupTanggal), toleransiMenit: Number(f.toleransiMenit), telatCara: f.telatCara, telatNominal: angka(f.telatNominal),
                    alpaCara: f.alpaCara, alpaNominal: angka(f.alpaNominal), lemburPerJam: angka(f.lemburPerJam), izinDipotong: f.izinDipotong === 'on',
                },
            }]);
            toast('Usaha disimpan');
            await segarkan();
        },
    });
};

const dialogSandi = () => dialog({
    judul: 'Ganti password',
    isi: html`${isian('lama', 'Password sekarang', { jenis: 'password', atribut: 'required autocomplete="current-password"' })}${isian('baru', 'Password baru', { jenis: 'password', atribut: 'required minlength="8" autocomplete="new-password" data-salah="minimal 8 karakter."', ket: 'Minimal 8 karakter' })}`,
    simpan: async ({ lama, baru }) => {
        await gantiSandi(lama, baru).catch((error) => { throw error.code === 'auth/invalid-credential' ? new Error('Password sekarang salah.') : error; });
        toast('Password sudah diganti');
    },
});

const tekan = (e) => {
    const geser = e.target.closest('[data-bulan]');
    if (geser) {
        const baru = geserBulan(bulan, Number(geser.dataset.bulan));
        // Periode gaji yang tutup di tengah bulan sudah berjalan di bulan sebelumnya
        if (baru <= geserBulan(hariIni().slice(0, 7), tab === 'gaji' ? 1 : 0)) { bulan = baru; tampil(); }
        return;
    }
    const tombol = e.target.closest('[data-aksi]');
    if (!tombol) return;
    const { aksi, id, tanggal } = tombol.dataset;
    ({
        ulang: tampil,
        hari: () => dialogHari(layar.hari.find((h) => h.k.id === id && h.tanggal === tanggal)),
        rekap: () => dialogRekap(id),
        setujui: () => kerjakan(tombol, () => jawab(id, 'disetujui')),
        tolak: () => dialog({ judul: 'Tolak pengajuan?', tombol: 'Tolak pengajuan', bahaya: true, isi: isian('balasan', 'Alasan', { atribut: 'required maxlength="200" data-salah="tulis alasannya dulu."', ket: 'Karyawan akan membacanya' }), simpan: ({ balasan }) => jawab(id, 'ditolak', balasan.trim()) }),
        'batal-jawab': () => kerjakan(tombol, () => jawab(id, 'menunggu')),
        'pilih-usaha': () => { usahaDipilih = id; tampil(); },
        slip: () => dialogSlip(id),
        'kunci-gaji': kunciGaji,
        'buka-gaji': bukaGaji,
        excel: () => kerjakan(tombol, unduhExcel),
        'tambah-hutang': tambahHutang,
        hutang: () => dialogHutang(layar.hutang.find((h) => h.id === id)),
        'tambah-karyawan': () => kerjakan(tombol, () => dialogKaryawan()),
        'ubah-karyawan': () => kerjakan(tombol, () => dialogKaryawan(orang(id))),
        'tambah-usaha': () => dialogUsaha(),
        'ubah-usaha': () => dialogUsaha(usahaDari(id)),
    })[aksi]();
};
