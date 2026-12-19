// Layar Jadwal HR: jadwal satu minggu, ganti shift satu tanggal, dan jadwal mingguan untuk banyak orang.
import { pesanGagal, simpan } from './data.js?v=4110dbe9';
import { JENIS_LIBUR, daftarTanggal, hariKe, lemburBiasa, liburUsaha, shiftBiasa, shiftPada, statusHari, tambahHari, tanggalDari } from './gaji.js?v=4110dbe9';
import { $, JENIS_PENGAJUAN, dialog, html, ikon, isian, kosong, tglHari, tglSedang, toast } from './ui.js?v=4110dbe9';

// Senin dulu; angkanya mengikuti getDay
const HARI = [[1, 'Senin'], [2, 'Selasa'], [3, 'Rabu'], [4, 'Kamis'], [5, 'Jumat'], [6, 'Sabtu'], [0, 'Minggu']];

let hr, senin;
const hariIni = () => tanggalDari(Date.now());
const seninDari = (tanggal) => tambahHari(tanggal, -((hariKe(tanggal) + 6) % 7));
const bekerja = (k, t) => (k.mulaiKerja ?? '') <= t && (!k.berhenti || k.berhenti >= t);

// Isi satu tanggal sebelum diubah siapa pun. Di hari libur usaha semua orang libur.
const isiBiasa = (k, u, t) => (liburUsaha({}, u, t) ? '' : shiftBiasa(k, u, t)?.id ?? '');

export const layarJadwal = async (ktx) => {
    hr = ktx;
    senin ??= seninDari(hariIni());
    const minggu = daftarTanggal(senin, tambahHari(senin, 6)), akhir = minggu[6];
    const izin = (await hr.pengajuanSejak(senin)).filter((p) => p.status === 'disetujui' && JENIS_LIBUR.includes(p.jenis) && p.mulai <= akhir);
    const izinPada = (k, t) => izin.find((p) => p.karyawanId === k.id && p.mulai <= t && p.selesai >= t);

    const tombolLembur = (k, u, t) => {
        const jam = shiftPada(k, u, t)?.lembur, teks = jam ? `Lembur ${String(jam).replace('.', ',')} jam` : '+ Lembur';
        if (!shiftPada(k, u, t) || (!jam && hr.lihatSaja)) return '';
        return hr.lihatSaja ? html`<span class="status biru">${teks}</span>` : html`<button type="button" class="tautan lembur-wajib ${jam && 'ada'}" data-aksi="lembur-wajib" data-id="${k.id}" data-tanggal="${t}" aria-label="${teks}, ${k.nama}, ${tglHari(t)}">${teks}</button>`;
    };
    const sel = (k, u, t) => {
        if (!bekerja(k, t)) return html`<td class="nol">–</td>`;
        const diubah = k.khusus?.[t] !== undefined, dipilih = diubah ? shiftPada(k, u, t)?.id : isiBiasa(k, u, t), tidakMasuk = izinPada(k, t);
        return html`<td class="${diubah && 'diubah'}"><select data-jadwal="${k.id}" data-tanggal="${t}" aria-label="${k.nama}, ${tglHari(t)}" ${hr.lihatSaja && 'disabled'}><option value="">Libur</option>${(u.shift ?? []).map((s) => html`<option value="${s.id}" ${s.id === dipilih && 'selected'}>${s.nama}</option>`)}</select>
            ${tombolLembur(k, u, t)}<small>${[tidakMasuk && JENIS_PENGAJUAN[tidakMasuk.jenis], diubah && 'Diubah'].filter(Boolean).join(', ')}</small></td>`;
    };
    const tabel = (u) => {
        const orang = hr.karyawan.filter((k) => k.perusahaanId === u.id && minggu.some((t) => bekerja(k, t)));
        const kode = (k, t) => statusHari({ karyawan: k, perusahaan: u, tanggal: t, pengajuan: izin.filter((p) => p.karyawanId === k.id), sekarang: Date.now() }).kode;
        const masuk = (t) => orang.filter((k) => !['luar', 'libur', 'sakit', 'izin', 'cuti'].includes(kode(k, t))).length;
        return html`<section class="bagian"><div class="kepala"><h2>${u.nama}</h2>${orang.length > 0 && !hr.lihatSaja && html`<button class="tombol" data-aksi="jadwal-massal" data-id="${u.id}">${ikon('calendar-plus')}Atur jadwal mingguan</button>`}</div>
            ${orang.length ? html`<div class="gulir tabel-jadwal"><table><thead><tr><th>Nama</th>${minggu.map((t) => html`<th class="${t === hariIni() && 'hari-ini'}">${tglHari(t)}<small>${[t === hariIni() && 'Hari ini', (u.libur ?? []).find((l) => l.tanggal === t)?.nama].filter(Boolean).join(', ')}</small></th>`)}</tr></thead>
                <tbody>${orang.map((k) => html`<tr><th scope="row">${k.nama}<br><small>${k.jabatan}</small></th>${minggu.map((t) => sel(k, u, t))}</tr>`)}</tbody>
                <tfoot><tr><td>Dijadwalkan</td>${minggu.map((t) => html`<td>${masuk(t)} orang</td>`)}</tr></tfoot></table></div>` : kosong('Belum ada karyawan', 'Tambahkan lewat menu Karyawan.')}</section>`;
    };
    const tampak = hr.usaha.filter((u) => (hr.usahaDipilih ? u.id === hr.usahaDipilih : !u.tutup));
    return html`<div class="alat"><div class="pilih-bulan"><button type="button" class="tombol-ikon" data-aksi="minggu" data-id="-7" aria-label="Minggu sebelumnya">${ikon('caret-left')}</button><strong>${tglSedang(senin)} – ${tglSedang(akhir)}</strong><button type="button" class="tombol-ikon" data-aksi="minggu" data-id="7" aria-label="Minggu berikutnya">${ikon('caret-right')}</button></div>
            ${senin !== seninDari(hariIni()) && html`<button class="tombol" data-aksi="minggu" data-id="0">Minggu ini</button>`}</div>
        ${!hr.lihatSaja && html`<p class="ket">Ganti pilihan di tabel untuk mengubah satu tanggal saja, misalnya tukar shift. Tekan Lembur untuk lembur wajib di tanggal itu. Langsung tersimpan dan terlihat di HP karyawan.</p>`}
        ${tampak.length ? tampak.map(tabel) : kosong('Belum ada usaha', 'Tambahkan lewat menu Pengaturan.')}`;
};

// Dipanggil saat pilihan di tabel diganti
export const gantiSatuTanggal = async (el) => {
    const { jadwal: id, tanggal } = el.dataset, k = hr.karyawan.find((x) => x.id === id), u = hr.usaha.find((x) => x.id === k.perusahaanId);
    const lama = k.khusus ?? {}, { [tanggal]: _, ...khusus } = lama;
    // Kembali ke jadwal biasa berarti tidak perlu dicatat sebagai perubahan
    if (el.value !== isiBiasa(k, u, tanggal)) khusus[tanggal] = el.value;
    k.khusus = khusus;
    try {
        await simpan(['karyawan', id, { khusus }, 'bidang']);
        toast(`${k.nama}, ${tglHari(tanggal)}: ${el.selectedOptions[0].textContent}`);
    } catch (error) {
        k.khusus = lama;
        toast(pesanGagal(error));
    }
    await hr.tampil(true);
    $(`[data-jadwal="${id}"][data-tanggal="${tanggal}"]`)?.focus();
};

// Lembur wajib satu tanggal; yang berulang setiap minggu diatur di jadwal mingguan
const aturLembur = (id, tanggal) => {
    const k = hr.karyawan.find((x) => x.id === id), shift = shiftPada(k, hr.usaha.find((u) => u.id === k.perusahaanId), tanggal);
    dialog({
        judul: `Lembur wajib ${k.nama}`,
        isi: html`<p class="ringkas">${tglHari(tanggal)}, ${shift.nama} ${shift.masuk} – ${shift.pulang}</p>${isian('jam', 'Jam lembur setelah shift selesai', { jenis: 'number', nilai: shift.lembur ?? 0, atribut: `min="0" max="${MAKS_LEMBUR}" step="0.5" required inputmode="decimal"`, ket: 'Isi 0 kalau tidak ada lembur. Hanya berlaku di tanggal ini.' })}`,
        simpan: async ({ jam }) => {
            const { [tanggal]: _, ...lemburTanggal } = k.lemburTanggal ?? {};
            if (Number(jam) !== lemburBiasa(k, tanggal)) lemburTanggal[tanggal] = Number(jam);
            await simpan(['karyawan', id, { lemburTanggal }, 'bidang']);
            k.lemburTanggal = lemburTanggal;
            toast('Lembur wajib disimpan');
            await hr.tampil(true);
        },
    });
};

const MAKS_LEMBUR = 10;
export const pilihHari = (u, { hari, lembur } = {}) => html`<small></small><small>Shift</small><small>Lembur wajib (jam)</small>${HARI.map(([n, nama]) => html`<label for="hari-${n}">${nama}</label><select id="hari-${n}" name="hari-${n}"><option value="">Libur</option>${(u.shift ?? []).map((s) => html`<option value="${s.id}" ${hari?.[n] === s.id && 'selected'}>${s.nama}, ${s.masuk} – ${s.pulang}</option>`)}</select><input type="number" name="lembur-${n}" value="${lembur?.[n] || ''}" placeholder="0" min="0" max="${MAKS_LEMBUR}" step="0.5" inputmode="decimal" aria-label="Jam lembur wajib ${nama}" data-salah="lembur wajib diisi 0 sampai ${MAKS_LEMBUR} jam, kelipatan setengah jam.">`)}`;
export const bacaHari = (f, bolehKosong) => {
    const hari = Array.from({ length: 7 }, (_, n) => f[`hari-${n}`]);
    if (!bolehKosong && hari.every((h) => !h)) throw new Error('Jadwal: pilih shift paling tidak untuk satu hari.');
    return hari;
};
export const bacaLembur = (f) => {
    const lembur = Array.from({ length: 7 }, (_, n) => Number(f[`lembur-${n}`]) || 0);
    const salah = HARI.find(([n]) => lembur[n] && !f[`hari-${n}`]);
    if (salah) throw new Error(`${salah[1]} masih libur. Pilih shiftnya dulu, atau kosongkan lembur wajibnya.`);
    return lembur;
};

const jadwalMassal = (id) => {
    const u = hr.usaha.find((x) => x.id === id), orang = hr.karyawan.filter((k) => k.perusahaanId === id && (!k.berhenti || k.berhenti >= hariIni()));
    dialog({
        judul: 'Atur jadwal mingguan', lebar: true,
        isi: html`<h3 style="margin-bottom:8px">Untuk siapa</h3><div class="pilih-orang">${orang.map((k) => html`<label class="centang"><input type="checkbox" name="orang" value="${k.id}"><span>${k.nama}<small>${k.jabatan}</small></span></label>`)}</div>
            <fieldset style="margin-top:8px"><legend>Jadwal setiap minggu</legend><div class="jadwal">${pilihHari(u)}</div><p class="ket" style="margin-bottom:16px">Dengan lembur wajib, jam pulangnya mundur. Lemburnya dihitung otomatis kalau diselesaikan.</p>
            ${isian('mulai', 'Berlaku mulai', { jenis: 'date', nilai: hariIni(), atribut: 'required', ket: 'Berlaku seterusnya. Hari sebelumnya dan tanggal yang sudah diubah satu per satu tidak ikut berubah.' })}</fieldset>`,
        simpan: async (f, form) => {
            const dipilih = [...form.querySelectorAll('[name=orang]:checked')].map((i) => orang.find((k) => k.id === i.value));
            if (!dipilih.length) throw new Error('Pilih karyawannya dulu.');
            const hari = bacaHari(f), lembur = bacaLembur(f);
            await simpan(...dipilih.map((k) => ['karyawan', k.id, { jadwal: [...(k.jadwal ?? []).filter((j) => j.mulai < f.mulai), { mulai: f.mulai, hari, lembur }] }, 'bidang']));
            toast(`Jadwal ${dipilih.length} karyawan disimpan`);
            await hr.segarkan();
        },
    });
};

export const aksiJadwal = {
    minggu: (id) => { senin = Number(id) ? tambahHari(senin, Number(id)) : seninDari(hariIni()); hr.tampil(); },
    'jadwal-massal': jadwalMassal,
    'lembur-wajib': aturLembur,
};
