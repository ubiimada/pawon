// Layar Jadwal HR: jadwal satu minggu, ganti shift satu tanggal, dan jadwal untuk banyak orang. Template jadwalnya tampil di Pengaturan, tab Waktu.
import { ambil, idBaru, pesanGagal, simpan, simpanBertahap } from './data.js?v=0e778b0a';
import { JENIS_LIBUR, bebasAbsen, daftarTanggal, jadwalBerlaku, lemburBiasa, liburUsaha, mingguKe, semuaMinggu, seninDari, shiftBiasa, shiftPada, statusHari, tambahHari, tanggalDari } from './gaji.js?v=0e778b0a';
import { $, JENIS_PENGAJUAN, bersyarat, dialog, html, ikon, isian, kerjakan, kosong, kotak, pilihan, tglHari, tglSedang, toast } from './ui.js?v=0e778b0a';

// Senin dulu; angkanya mengikuti getDay
const HARI = [[1, 'Senin'], [2, 'Selasa'], [3, 'Rabu'], [4, 'Kamis'], [5, 'Jumat'], [6, 'Sabtu'], [0, 'Minggu']];

let hr, senin;
const hariIni = () => tanggalDari(Date.now());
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
            ${tombolLembur(k, u, t)}<small>${[tidakMasuk && JENIS_PENGAJUAN[tidakMasuk.jenis], diubah && (shiftPada(k, u, t)?.lemburLibur ? 'Lembur di hari libur' : 'Diubah')].filter(Boolean).join(', ')}</small></td>`;
    };
    // Nama template, dan minggu ke berapa untuk jadwal yang bergantian
    const ketJadwal = (k, u) => {
        const j = jadwalBerlaku(k, senin);
        return [templatDari(u, j?.templat)?.nama, j?.lanjutan && `minggu ${mingguKe(j, senin) + 1}`].filter(Boolean).join(', ');
    };
    const tabel = (u) => {
        const orang = hr.karyawan.filter((k) => k.perusahaanId === u.id && minggu.some((t) => bekerja(k, t)));
        const kode = (k, t) => statusHari({ karyawan: k, perusahaan: u, tanggal: t, pengajuan: izin.filter((p) => p.karyawanId === k.id), sekarang: Date.now() }).kode;
        const masuk = (t) => orang.filter((k) => !['luar', 'libur', 'sakit', 'izin', 'cuti'].includes(kode(k, t))).length;
        return html`<section class="bagian"><div class="kepala"><h2>${u.nama}</h2>${orang.length > 0 && !hr.lihatSaja && html`<button class="tombol" data-aksi="jadwal-massal" data-id="${u.id}">${ikon('calendar-plus')}Atur jadwal karyawan</button>`}</div>
            ${orang.length ? html`<div class="gulir tabel-jadwal"><table><thead><tr><th>Nama</th>${minggu.map((t) => html`<th class="${t === hariIni() && 'hari-ini'}">${tglHari(t)}<small>${[t === hariIni() && 'Hari ini', (u.libur ?? []).find((l) => l.tanggal === t)?.nama].filter(Boolean).join(', ')}</small></th>`)}</tr></thead>
                <tbody>${orang.map((k) => html`<tr><th scope="row">${k.nama}<br><small>${k.jabatan}</small>${ketJadwal(k, u) && html`<small>${ketJadwal(k, u)}</small>`}</th>${minggu.map((t) => sel(k, u, t))}</tr>`)}</tbody>
                <tfoot><tr><td>Dijadwalkan</td>${minggu.map((t) => html`<td>${masuk(t)} orang</td>`)}</tr></tfoot></table></div>` : kosong('Belum ada karyawan', 'Tambahkan lewat menu Karyawan.')}</section>`;
    };
    if (bebasAbsen({ perusahaanId: hr.usahaDipilih })) return kosong('Murni Grup tidak memakai jadwal', 'HR dan owner bebas absen kapan saja dan dari mana saja.');
    const tampak = hr.usaha.filter((u) => !bebasAbsen({ perusahaanId: u.id }) && (hr.usahaDipilih ? u.id === hr.usahaDipilih : !u.tutup));
    return html`<div class="alat"><div class="pilih-bulan"><button type="button" class="tombol-ikon" data-aksi="minggu" data-id="-7" aria-label="Minggu sebelumnya">${ikon('caret-left')}</button><strong>${tglSedang(senin)} – ${tglSedang(akhir)}</strong><button type="button" class="tombol-ikon" data-aksi="minggu" data-id="7" aria-label="Minggu berikutnya">${ikon('caret-right')}</button></div>
            ${senin !== seninDari(hariIni()) && html`<button class="tombol" data-aksi="minggu" data-id="0">Minggu ini</button>`}${!hr.lihatSaja && html`<button class="tombol ujung" data-tab="pengaturan" data-bagian="waktu">${ikon('clock')}Shift dan template</button>`}</div>
        ${!hr.lihatSaja && html`<p class="ket">Ganti pilihan di tabel untuk mengubah satu tanggal saja, misalnya tukar shift. Tekan Lembur untuk lembur wajib di tanggal itu. Langsung tersimpan dan terlihat di HP karyawan.</p>`}
        ${tampak.length ? tampak.map(tabel) : kosong('Belum ada usaha', 'Tambahkan lewat menu Pengaturan.')}`;
};

// Atasan bisa menyetujui ganti shift selagi layar ini terbuka, jadi datanya dibaca ulang sebelum ditimpa
const segar = async (k) => Object.assign(k, await ambil('karyawan', k.id));

// Dipanggil saat pilihan di tabel diganti. Bergiliran, supaya dua perubahan cepat tidak saling menimpa.
let giliran = Promise.resolve();
export const gantiSatuTanggal = (el) => (giliran = giliran.then(() => simpanSatuTanggal(el)));
const simpanSatuTanggal = async (el) => {
    const { jadwal: id, tanggal } = el.dataset, k = hr.karyawan.find((x) => x.id === id), u = hr.usaha.find((x) => x.id === k.perusahaanId);
    try { await segar(k); } catch (error) { toast(pesanGagal(error)); return hr.tampil(true); }
    const lama = k.khusus ?? {}, { [tanggal]: _, ...khusus } = lama;
    // Kembali ke jadwal biasa berarti tidak perlu dicatat sebagai perubahan
    if (el.value !== isiBiasa(k, u, tanggal)) khusus[tanggal] = el.value;
    if (el.value && !isiBiasa(k, u, tanggal) && !lama[tanggal]) return masukHariLibur(k, tanggal, el.value, el.selectedOptions[0].textContent);
    const { [tanggal]: tanda, ...tanpaTanda } = k.lemburLibur ?? {}, lemburLibur = tanda && khusus[tanggal] ? k.lemburLibur : tanpaTanda;
    k.khusus = khusus;
    try {
        await simpan(['karyawan', id, { khusus, lemburLibur }, 'bidang']);
        k.lemburLibur = lemburLibur;
        toast(`${k.nama}, ${tglHari(tanggal)}: ${el.selectedOptions[0].textContent}`);
    } catch (error) {
        k.khusus = lama;
        toast(pesanGagal(error));
    }
    await hr.tampil(true);
    $(`[data-jadwal="${id}"][data-tanggal="${tanggal}"]`)?.focus();
};

// Shift dipasang di hari libur: lembur, atau tukar hari kerja
const masukHariLibur = (k, tanggal, shiftId, namaShift) => {
    let tersimpan = false;
    dialog({
        judul: `${k.nama} masuk di hari libur`, tombol: 'Simpan jadwal',
        isi: html`<p class="ringkas">${tglHari(tanggal)}, shift ${namaShift}</p>${pilihan('cara', 'Dihitung sebagai', [['lembur', 'Lembur, jam kerjanya dibayar lembur'], ['tukar', 'Tukar libur, dihitung hari kerja biasa']], 'lembur', 'Uang makan tetap dihitung di keduanya. Untuk tukar libur, ubah juga hari penggantinya menjadi Libur.')}`,
        simpan: async ({ cara }) => {
            await segar(k);
            const khusus = { ...k.khusus, [tanggal]: shiftId }, { [tanggal]: _, ...lemburLibur } = k.lemburLibur ?? {};
            if (cara === 'lembur') lemburLibur[tanggal] = true;
            await simpan(['karyawan', k.id, { khusus, lemburLibur }, 'bidang']);
            Object.assign(k, { khusus, lemburLibur });
            tersimpan = true;
            toast(`${k.nama}, ${tglHari(tanggal)}: ${namaShift}`);
            await hr.tampil(true);
        },
        tutup: () => { if (!tersimpan) hr.tampil(true); }, // pilihan di tabel kembali ke Libur
    });
};

// Lembur wajib satu tanggal; yang berulang diatur di jadwal karyawannya
const aturLembur = (id, tanggal) => {
    const k = hr.karyawan.find((x) => x.id === id), shift = shiftPada(k, hr.usaha.find((u) => u.id === k.perusahaanId), tanggal);
    dialog({
        judul: `Lembur wajib ${k.nama}`,
        isi: html`<p class="ringkas">${tglHari(tanggal)}, ${shift.nama} ${shift.masuk} – ${shift.pulang}</p>${isian('jam', 'Jam lembur setelah shift selesai', { jenis: 'number', nilai: shift.lembur ?? 0, atribut: `min="0" max="${MAKS_LEMBUR}" step="0.5" required inputmode="decimal"`, ket: 'Isi 0 kalau tidak ada lembur. Hanya berlaku di tanggal ini.' })}`,
        simpan: async ({ jam }) => {
            await segar(k);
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
// ---------- Isian jadwal: dari template atau diatur sendiri, dipakai data karyawan dan menu ini ----------
const NOL = Array(7).fill(0);
const namaMinggu = (u, m) => [...new Set(HARI.map(([n]) => (u.shift ?? []).find((s) => s.id === m.hari[n])?.nama).filter(Boolean))].join(' dan ') || 'Libur';
// "Pagi Sen–Jum, Malam Sab, libur Min"
const ringkasMinggu = (u, m) => {
    const rentang = (cocok) => {
        const potong = [];
        HARI.forEach(([n, nama], i) => { if (cocok(n)) (potong.at(-1)?.at(-1)?.i === i - 1 ? potong.at(-1) : (potong.push([]), potong.at(-1))).push({ i, nama: nama.slice(0, 3) }); });
        return potong.map((p) => (p.length > 2 ? `${p[0].nama}–${p.at(-1).nama}` : p.map((x) => x.nama).join(', '))).join(', ');
    };
    const libur = rentang((n) => !m.hari[n]), lembur = rentang((n) => m.lembur?.[n]);
    return [...(u.shift ?? []).filter((s) => m.hari.includes(s.id)).map((s) => `${s.nama} ${rentang((n) => m.hari[n] === s.id)}`), libur && `libur ${libur}`, lembur && `lembur wajib ${lembur}`].filter(Boolean).join('; ');
};
const ringkasJadwal = (u, j) => semuaMinggu(j).map((m, i, semua) => (semua.length > 1 ? `Minggu ${i + 1}: ` : '') + ringkasMinggu(u, m));
const templatDari = (u, id) => (id ? (u.templat ?? []).find((t) => t.id === id) : undefined);

const pilihHari = (u, ke, m) => html`<div class="isi-cepat"><div class="kolom"><label for="isi-semua-${ke}">Isi semua hari dengan</label><select id="isi-semua-${ke}" data-isi-semua="${ke}"><option value="">Pilih shift</option>${(u.shift ?? []).map((s) => html`<option value="${s.id}">${s.nama}, ${s.masuk} – ${s.pulang}</option>`)}</select></div>
        <div class="kolom"><label for="isi-lembur-${ke}">Lembur wajib (jam)</label><input type="number" id="isi-lembur-${ke}" data-isi-lembur="${ke}" placeholder="0" min="0" max="${MAKS_LEMBUR}" step="0.5" inputmode="decimal" data-salah="lembur wajib diisi 0 sampai ${MAKS_LEMBUR} jam, kelipatan setengah jam."></div></div>
    <p class="ket" style="margin-bottom:12px">Mengisi ketujuh hari sekaligus. Setelah itu ubah hari liburnya menjadi Libur.</p>
    <div class="jadwal"><small></small><small>Shift</small><small>Lembur wajib (jam)</small>${HARI.map(([n, nama]) => html`<label for="hari-${ke}-${n}">${nama}</label><select id="hari-${ke}-${n}" name="hari-${ke}-${n}"><option value="">Libur</option>${(u.shift ?? []).map((s) => html`<option value="${s.id}" ${m?.hari[n] === s.id && 'selected'}>${s.nama}, ${s.masuk} – ${s.pulang}</option>`)}</select><input type="number" name="lembur-${ke}-${n}" value="${m?.lembur?.[n] || ''}" placeholder="0" min="0" max="${MAKS_LEMBUR}" step="0.5" inputmode="decimal" aria-label="Jam lembur wajib ${nama}" data-salah="lembur wajib diisi 0 sampai ${MAKS_LEMBUR} jam, kelipatan setengah jam.">`)}</div>`;
const isianSiklus = (u, j) => html`${pilihan('siklus', 'Pola jadwal', [[1, 'Sama setiap minggu'], [2, 'Bergantian setiap 2 minggu']], semuaMinggu(j).length > 1 ? 2 : 1, 'Bergantian: misalnya minggu ini pagi terus, minggu depan malam terus, lalu berulang.')}
    <h3 class="judul-minggu" data-kalau="siklus=2">Minggu 1</h3>${pilihHari(u, 0, j)}
    <div data-kalau="siklus=2"><h3 class="judul-minggu">Minggu 2</h3>${pilihHari(u, 1, j?.lanjutan?.[0])}</div>
    <p class="ket" style="margin-bottom:16px">Dengan lembur wajib, jam pulangnya mundur. Lemburnya dihitung otomatis kalau diselesaikan.</p>`;
const bacaSiklus = (f) => {
    const minggu = Array.from({ length: Number(f.siklus) }, (_, ke) => {
        const hari = Array.from({ length: 7 }, (_, n) => f[`hari-${ke}-${n}`]), lembur = Array.from({ length: 7 }, (_, n) => Number(f[`lembur-${ke}-${n}`]) || 0);
        const salah = HARI.find(([n]) => lembur[n] && !hari[n]);
        if (salah) throw new Error(`${salah[1]}${Number(f.siklus) > 1 ? ` di minggu ${ke + 1}` : ''} masih libur. Pilih shiftnya dulu, atau kosongkan lembur wajibnya.`);
        return { hari, lembur };
    });
    return { ...minggu[0], ...(minggu.length > 1 && { lanjutan: minggu.slice(1) }) };
};
const tanpaShift = (j) => semuaMinggu(j).every((m) => m.hari.every((h) => !h));

const pilihGiliran = (nama, pilihannya, j) => {
    const senin = seninDari(hariIni());
    return pilihan(nama, `Minggu ini (${tglSedang(senin)} – ${tglSedang(tambahHari(senin, 6))}) giliran`, pilihannya, j?.lanjutan ? mingguKe(j, hariIni()) : 0, 'Minggu berikutnya bergantian sendiri, mulai hari Senin.');
};
const SENDIRI = 'sendiri';
export const isianJadwal = (u, j) => {
    const templat = u.templat ?? [], dipakai = templatDari(u, j?.templat), giliran = templat.filter((t) => t.lanjutan);
    return html`${templat.length ? pilihan('templat', 'Template jadwal', [...(j ? [] : [['', 'Pilih jadwal']]), ...templat.map((t) => [t.id, t.nama]), [SENDIRI, 'Atur sendiri per hari']], dipakai?.id ?? (j ? SENDIRI : '')) : html`<input type="hidden" name="templat" value="${SENDIRI}">`}
        ${templat.map((t) => html`<div class="info" data-kalau="templat=${t.id}">${ringkasJadwal(u, t).map((r) => html`<p>${r}</p>`)}</div>`)}
        ${giliran.map((t) => html`<div data-kalau="templat=${t.id}">${pilihGiliran(`giliran-${t.id}`, semuaMinggu(t).map((m, i) => [i, `Minggu ${i + 1}, ${namaMinggu(u, m)}`]), dipakai === t && j)}</div>`)}
        <div data-kalau="templat=${SENDIRI}">${isianSiklus(u, j)}<div data-kalau="siklus=2">${pilihGiliran('giliran', [[0, 'Minggu 1'], [1, 'Minggu 2']], j)}</div></div>`;
};
// Isi jadwal tanpa tanggal mulai. Jadwal dari template menyimpan salinan isinya, jadi hitungan gaji tidak perlu membaca template.
const dariTemplat = ({ hari, lembur, lanjutan, id }, acuan) => ({ hari, lembur, ...(lanjutan && { lanjutan, acuan }), templat: id });
export const bacaJadwal = (f, u, bolehKosong) => {
    const templat = templatDari(u, f.templat), acuan = (ke) => tambahHari(seninDari(hariIni()), -7 * Number(ke ?? 0));
    if (templat) return dariTemplat(templat, acuan(f[`giliran-${templat.id}`]));
    const isi = f.templat ? bacaSiklus(f) : { hari: Array(7).fill(''), lembur: NOL };
    if (!bolehKosong && tanpaShift(isi)) throw new Error(f.templat ? 'Jadwal: pilih shift paling tidak untuk satu hari.' : 'Jadwal: pilih jadwalnya dulu.');
    return { ...isi, ...(isi.lanjutan && { acuan: acuan(f.giliran) }) };
};
// Template dan giliran yang sama berarti tidak diubah, walau isi barunya baru berlaku minggu depan
export const jadwalSama = (a, b) => {
    if (a.templat && a.templat === b?.templat) return mingguKe(a, hariIni()) === mingguKe(b, hariIni());
    const inti = (j) => j && JSON.stringify([semuaMinggu(j).map((m) => [m.hari, m.lembur ?? NOL]), mingguKe(j, hariIni()), j.templat ?? '']);
    return inti(a) === inti(b);
};
// Dipasang di dialog yang memuat isianJadwal atau isianSiklus
export const pasangJadwal = (d) => d.addEventListener('change', ({ target }) => {
    const ke = target.dataset.isiSemua ?? target.dataset.isiLembur, hari = target.name?.match(/^hari-(\d-\d)$/);
    if (hari && !target.value) $(`[name="lembur-${hari[1]}"]`, d).value = ''; // hari libur tidak punya lembur wajib
    if (ke === undefined) return;
    const shift = $(`[data-isi-semua="${ke}"]`, d).value, lembur = $(`[data-isi-lembur="${ke}"]`, d).value;
    d.querySelectorAll(`select[name^="hari-${ke}-"]`).forEach((s) => {
        if (target.dataset.isiSemua !== undefined && shift) s.value = shift;
        if (s.value && lembur !== '') $(`[name="${s.name.replace('hari', 'lembur')}"]`, d).value = Number(lembur) || '';
    });
});

// untuk: id karyawan yang langsung tercentang, dipisah koma
const jadwalMassal = (id, _tanggal, templatId, untuk = '') => {
    const u = hr.usaha.find((x) => x.id === id), orang = hr.karyawan.filter((k) => k.perusahaanId === id && masihKerja(k)), awal = untuk.split(',');
    const jabatan = [...new Set(orang.map((k) => k.jabatan).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'id'));
    const contoh = jadwalKini(orang.find((k) => k.id === awal[0]) ?? {});
    const kini = (k) => { const j = jadwalKini(k); return templatDari(u, j?.templat)?.nama ?? (!j || tanpaShift(j) ? 'belum ada jadwal' : 'diatur sendiri'); };
    dialog({
        judul: 'Atur jadwal karyawan', lebar: true,
        isi: html`<h3 style="margin-bottom:8px">Untuk siapa</h3>${orang.length > 1 && html`<div class="pilih-cepat"><button type="button" data-pilih="" aria-pressed="false">Semua</button>${jabatan.length > 1 && jabatan.map((j) => html`<button type="button" data-pilih="${j}" aria-pressed="false">${j}</button>`)}</div>`}<div class="pilih-orang">${orang.map((k) => html`<label class="centang"><input type="checkbox" name="orang" value="${k.id}" data-jabatan="${k.jabatan}" ${awal.includes(k.id) && 'checked'}><span>${k.nama}<small>${k.jabatan}, ${kini(k)}</small></span></label>`)}</div>
            <fieldset style="margin-top:8px"><legend>Jadwalnya</legend>${isianJadwal(u, templatId ? { ...templatDari(u, templatId), templat: templatId, ...(contoh?.acuan && { acuan: contoh.acuan }) } : undefined)}
            ${isian('mulai', 'Berlaku mulai', { jenis: 'date', nilai: hariIni(), atribut: 'required', ket: 'Berlaku seterusnya. Hari sebelumnya dan tanggal yang sudah diubah satu per satu tidak ikut berubah.' })}</fieldset>`,
        pasang: (d) => {
            bersyarat(d);
            pasangJadwal(d);
            const semua = [...d.querySelectorAll('[name=orang]')], cocok = (b) => semua.filter((i) => !b.dataset.pilih || i.dataset.jabatan === b.dataset.pilih);
            const perbarui = () => d.querySelectorAll('[data-pilih]').forEach((b) => b.setAttribute('aria-pressed', cocok(b).every((i) => i.checked)));
            d.addEventListener('click', (e) => {
                const b = e.target.closest('[data-pilih]');
                if (!b) return;
                const lepas = b.getAttribute('aria-pressed') === 'true';
                cocok(b).forEach((i) => { i.checked = !lepas; });
                perbarui();
            });
            d.addEventListener('change', perbarui);
            perbarui();
        },
        simpan: async (f, form) => {
            const dipilih = [...form.querySelectorAll('[name=orang]:checked')].map((i) => orang.find((k) => k.id === i.value));
            if (!dipilih.length) throw new Error('Pilih karyawannya dulu.');
            const isi = bacaJadwal(f, u);
            await simpanBertahap(...dipilih.map((k) => ['karyawan', k.id, { jadwal: [...(k.jadwal ?? []).filter((j) => j.mulai < f.mulai), { mulai: f.mulai, ...isi }] }, 'bidang']));
            toast(`Jadwal ${dipilih.length} karyawan disimpan`);
            await hr.segarkan();
        },
    });
};

// ---------- Template jadwal, disimpan di dokumen usahanya karena memakai shift usaha itu ----------
const masihKerja = (k) => !k.berhenti || k.berhenti >= hariIni();
const jadwalKini = (k) => jadwalBerlaku(k, hariIni());
// Orang yang jadwalnya sekarang atau nanti mengikuti template itu, atau template mana pun kalau tanpa id
const pemakaiTemplat = (u, id) => hr.karyawan.filter((k) => k.perusahaanId === u.id && masihKerja(k)
    && [jadwalBerlaku(k, hariIni()), ...(k.jadwal ?? []).filter((j) => j.mulai > hariIni())].some((j) => (id ? j?.templat === id : templatDari(u, j?.templat))));
// Template yang diubah diterapkan sejak tanggal itu; hari sebelumnya tetap memakai isi lama
const terapkan = (k, t, mulai) => {
    const baru = (j) => ({ mulai: j.mulai < mulai ? mulai : j.mulai, ...dariTemplat(t, j.acuan ?? seninDari(mulai)) });
    const kini = jadwalBerlaku(k, mulai), ikut = (j) => j.templat === t.id;
    return [...(k.jadwal ?? []).map((j) => (j.mulai >= mulai && ikut(j) ? baru(j) : j)), ...(kini && kini.mulai < mulai && ikut(kini) ? [baru(kini)] : [])];
};
const sebut = (orang) => `${orang.length} karyawan: ${orang.slice(0, 6).map((k) => k.nama).join(', ')}${orang.length > 6 ? `, dan ${orang.length - 6} lagi` : ''}`;
export const bagianTemplat = (ktx, u) => {
    hr = ktx;
    const orang = hr.karyawan.filter((k) => k.perusahaanId === u.id && masihKerja(k));
    const lepas = orang.filter((k) => !templatDari(u, jadwalKini(k)?.templat) && !pemakaiTemplat(u).includes(k));
    const tanpa = lepas.filter((k) => !jadwalKini(k) || tanpaShift(jadwalKini(k)));
    // Yang jadwalnya persis sama dijadikan satu baris, supaya bisa dijadikan satu template
    const sendiri = [];
    lepas.filter((k) => !tanpa.includes(k)).forEach((k) => {
        const sama = sendiri.find((s) => jadwalSama({ ...s.j, templat: '' }, { ...jadwalKini(k), templat: '' }));
        if (sama) sama.orang.push(k); else sendiri.push({ j: jadwalKini(k), orang: [k] });
    });
    const id = (daftar) => daftar.map((k) => k.id).join();
    return html`<section class="bagian"><div class="kepala"><h2>Template jadwal</h2><button class="tombol" data-aksi="templat" data-id="${u.id}">${ikon('plus')}Tambah template</button></div>
            <p class="ket ringkas">Susun sekali dari shift di atas, termasuk hari libur dan lembur wajibnya, lalu pasang ke banyak karyawan sekaligus.</p>
            ${u.templat?.length ? html`<ul class="daftar">${u.templat.map((t) => { const pemakai = pemakaiTemplat(u, t.id); return html`<li class="baris baris-templat">${kotak('calendar-dots', 'biru')}<div><strong>${t.nama}</strong>${ringkasJadwal(u, t).map((r) => html`<small>${r}</small>`)}<small>${pemakai.length ? `Dipakai ${sebut(pemakai)}` : 'Belum dipakai'}</small></div>
                <div class="aksi"><button class="tombol" data-aksi="templat" data-id="${u.id}" data-templat="${t.id}" aria-label="Ubah template ${t.nama}">Ubah</button><button class="tombol" data-aksi="jadwal-massal" data-id="${u.id}" data-templat="${t.id}" aria-label="Pasang template ${t.nama} ke karyawan">Pasang ke karyawan</button></div></li>`; })}</ul>`
                : kosong('Belum ada template', 'Misalnya "Pagi libur Senin" atau "Bergantian pagi malam".')}</section>
        ${lepas.length > 0 && html`<section class="bagian"><div class="kepala"><h2>Karyawan tanpa template</h2></div><ul class="daftar">
            ${sendiri.map((s) => html`<li class="baris baris-templat">${kotak('user')}<div><strong>${ringkasJadwal(u, s.j).join('. ')}</strong><small>${sebut(s.orang)}</small></div>
                <div class="aksi"><button class="tombol" data-aksi="templat" data-id="${u.id}" data-untuk="${id(s.orang)}" aria-label="Jadikan template, jadwal ${s.orang[0].nama}">Jadikan template</button></div></li>`)}
            ${tanpa.length > 0 && html`<li class="baris baris-templat">${kotak('calendar-x', 'jingga')}<div><strong>Belum ada jadwal</strong><small>${sebut(tanpa)}</small></div>
                <div class="aksi"><button class="tombol" data-aksi="jadwal-massal" data-id="${u.id}" data-untuk="${id(tanpa)}">Pasang jadwal</button></div></li>`}</ul></section>`}`;
};
// untuk: karyawan yang jadwalnya dijadikan template
const aturTemplat = (id, _tanggal, templatId, untuk) => {
    const u = hr.usaha.find((x) => x.id === id), semua = u.templat ?? [], t = templatDari(u, templatId), pemakai = t ? pemakaiTemplat(u, t.id) : [];
    const contoh = t ?? (untuk && jadwalKini(hr.karyawan.find((k) => k.id === untuk.split(',')[0])));
    dialog({
        judul: t ? `Template ${t.nama}` : 'Tambah template jadwal', lebar: true, tombol: t ? 'Simpan' : 'Simpan dan pilih karyawan',
        isi: html`${isian('nama', 'Nama template', { nilai: t?.nama, atribut: 'required maxlength="40" placeholder="Misalnya Pagi libur Senin"' })}${isianSiklus(u, contoh)}
            ${pemakai.length > 0 && isian('mulai', 'Perubahan berlaku mulai', { jenis: 'date', nilai: hariIni(), atribut: 'required', ket: `Jadwal ${pemakai.length} karyawan ikut berubah: ${pemakai.map((k) => k.nama).join(', ')}. Hari sebelumnya tetap.` })}
            ${t && html`<div class="aksi-dialog"><button type="button" class="tombol" data-hapus>${ikon('trash')}Hapus template</button></div>${pemakai.length > 0 && html`<p class="ket">Kalau dihapus, jadwal karyawannya tetap sama, hanya tidak lagi mengikuti template.</p>`}`}`,
        pasang: (d) => {
            bersyarat(d);
            pasangJadwal(d);
            $('[data-hapus]', d)?.addEventListener('click', (e) => kerjakan(e.currentTarget, async () => {
                const lepas = hr.karyawan.filter((k) => k.perusahaanId === u.id && (k.jadwal ?? []).some((j) => j.templat === t.id));
                await simpanBertahap(['perusahaan', u.id, { templat: semua.filter((x) => x !== t) }, 'bidang'],
                    ...lepas.map((k) => ['karyawan', k.id, { jadwal: k.jadwal.map(({ templat, ...j }) => (templat && templat !== t.id ? { ...j, templat } : j)) }, 'bidang']));
                d.close();
                toast('Template dihapus');
                await hr.segarkan();
            }));
        },
        simpan: async (f) => {
            const nama = f.nama.trim();
            if (semua.some((x) => x !== t && x.nama.toLowerCase() === nama.toLowerCase())) throw new Error(`Sudah ada template bernama ${nama}.`);
            const isi = bacaSiklus(f), baru = { id: t?.id ?? idBaru('perusahaan').slice(0, 8), nama, ...isi };
            if (tanpaShift(isi)) throw new Error('Pilih shift paling tidak untuk satu hari.');
            const berubah = t && !jadwalSama({ ...t, templat: '' }, { ...isi, templat: '' });
            await simpanBertahap(['perusahaan', u.id, { templat: t ? semua.map((x) => (x === t ? baru : x)) : [...semua, baru] }, 'bidang'],
                ...(berubah ? pemakai.map((k) => ['karyawan', k.id, { jadwal: terapkan(k, baru, f.mulai) }, 'bidang']) : []));
            toast(berubah && pemakai.length ? `Template dan jadwal ${pemakai.length} karyawan disimpan` : 'Template disimpan');
            await hr.segarkan();
            if (!t) jadwalMassal(id, '', baru.id, untuk);
        },
    });
};

export const aksiJadwal = {
    minggu: (id) => { senin = Number(id) ? tambahHari(senin, Number(id)) : seninDari(hariIni()); hr.tampil(); },
    'jadwal-massal': jadwalMassal,
    templat: aturTemplat,
    'lembur-wajib': aturLembur,
};
