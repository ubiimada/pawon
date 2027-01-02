// Menu Catatan dan SP. Catatan dikirim HR, owner, atau manager ke satu usaha atau satu orang; SP hanya diberikan HR.
// Penerimanya membaca lewat lonceng di beranda (notifikasi.js).
import { ambil, cari, idBaru, simpan, waktuServer } from './data.js?v=c0a7f268';
import { SP_TERTINGGI, buatSp, jamDari, spAktif, spTerakhir, tanggalDari } from './gaji.js?v=c0a7f268';
import { $, bersyarat, dialog, geserBulan, html, ikon, inisial, kerjakan, kosong, kotak, pilihan, tglSedang, toast } from './ui.js?v=c0a7f268';

let hr; // data dan fungsi dari hr.js
let kiriman = []; // catatan yang tampil; satu kiriman ke beberapa usaha digabung
const PENGIRIM = { hr: 'HR', owner: 'Owner', manager: 'Manager' };
const hariIni = () => tanggalDari(Date.now());
const masihKerja = (k) => !k.berhenti || k.berhenti >= hariIni();
const orang = (id) => hr.karyawan.find((k) => k.id === id);
const namaUsaha = (id) => hr.usaha.find((u) => u.id === id)?.nama ?? '';
const isianTeks = (nama, label, ket, maks) => html`<div class="kolom"><label for="f-${nama}">${label}</label><textarea id="f-${nama}" name="${nama}" rows="4" maxlength="${maks}" required data-salah="tulis dulu isinya."></textarea><p class="ket">${ket}</p></div>`;

export const layarCatatan = async (ktx) => {
    hr = ktx;
    const bulan = hariIni().slice(0, 7), milikSaya = hr.akunSaya.peran === 'manager' ? [['oleh', '==', hr.uid]] : [];
    const semua = (await Promise.all([bulan, geserBulan(bulan, -1)].map((b) => cari('catatan', ...milikSaya, ['bulan', '==', b])))).flat();
    const gabungan = new Map();
    for (const c of semua) {
        const kunci = `${c.oleh} ${c.dibuat} ${c.karyawanId}`, ada = gabungan.get(kunci);
        gabungan.set(kunci, { ...c, ids: [...(ada?.ids ?? []), c.id], usaha: [...(ada?.usaha ?? []), c.perusahaanId] });
    }
    kiriman = [...gabungan.values()].filter((c) => !hr.usahaDipilih || c.usaha.includes(hr.usahaDipilih)).sort((a, b) => b.dibuat - a.dibuat);
    const berSp = hr.karyawan.filter((k) => masihKerja(k) && spAktif(k, hariIni()) && (!hr.usahaDipilih || k.perusahaanId === hr.usahaDipilih)).sort((a, b) => b.sp.tingkat - a.sp.tingkat);
    const barisSp = (k) => html`${inisial(k.nama, k.foto)}<span><strong>${k.nama}</strong><small>${k.jabatan}, ${namaUsaha(k.perusahaanId)}</small></span><span class="kanan"><span class="status merah">SP ${k.sp.tingkat}</span><small>sampai ${tglSedang(k.sp.sampai)}</small></span>`;
    return html`<div class="kepala"><h2>Catatan terkirim</h2><button class="tombol utama" data-aksi="kirim-catatan">${ikon('paper-plane-tilt')}Kirim catatan</button></div>
        ${kiriman.length ? html`<ul class="daftar">${kiriman.map((c) => html`<li class="baris">${kotak('note', 'emas')}<div><strong>${c.karyawanId ? (orang(c.karyawanId)?.nama ?? 'Karyawan yang sudah dihapus') : `Semua karyawan ${c.usaha.map(namaUsaha).filter(Boolean).join(', ')}`}</strong><p class="isi-catatan">${c.isi}</p><small>${PENGIRIM[c.peran]}${c.nama && `, ${c.nama}`}. ${tglSedang(tanggalDari(c.dibuat))}, ${jamDari(c.dibuat)}</small></div>
            ${(c.oleh === hr.uid || !hr.lihatSaja) && html`<button class="tombol-ikon" data-aksi="hapus-catatan" data-id="${c.id}" aria-label="Hapus catatan">${ikon('trash')}</button>`}</li>`)}</ul>`
            : kosong('Belum ada catatan', 'Catatan yang dikirim bulan ini dan bulan lalu tampil di sini.')}
        <section class="bagian"><div class="kepala"><h2>SP aktif</h2>${!hr.lihatSaja && html`<button class="tombol" data-aksi="beri-sp">${ikon('warning')}Beri SP</button>`}</div>
            ${berSp.length ? html`<ul class="daftar">${berSp.map((k) => (hr.lihatSaja ? html`<li class="baris">${barisSp(k)}</li>` : html`<li><button class="baris" data-aksi="sp" data-id="${k.id}">${barisSp(k)}${ikon('caret-right')}</button></li>`))}</ul>`
                : kosong('Tidak ada SP aktif')}</section>`;
};

// ---------- Catatan ----------
const kirimCatatan = () => {
    const usaha = hr.usaha.filter((u) => !u.tutup), penerima = hr.karyawan.filter(masihKerja);
    if (!penerima.length) return toast('Belum ada karyawan.');
    dialog({
        judul: 'Kirim catatan', tombol: 'Kirim',
        isi: html`${pilihan('untuk', 'Untuk', [['usaha', 'Semua karyawan satu usaha'], ['orang', 'Satu karyawan']], 'usaha')}
            <div data-kalau="untuk=usaha">${pilihan('perusahaanId', 'Usaha', [...usaha.map((u) => [u.id, u.nama]), ...(usaha.length > 1 ? [['semua', 'Semua usaha']] : [])], hr.usahaDipilih || usaha[0]?.id)}</div>
            <div data-kalau="untuk=orang">${pilihan('karyawanId', 'Karyawan', penerima.map((k) => [k.id, `${k.nama}, ${namaUsaha(k.perusahaanId)}`]), penerima[0].id)}</div>
            ${isianTeks('isi', 'Isi catatan', 'Muncul di lonceng notifikasi penerimanya saat aplikasi dibuka', 500)}`,
        pasang: bersyarat,
        simpan: async (f) => {
            if (!f.isi.trim()) throw new Error('Tulis dulu isi catatannya.');
            const dasar = { isi: f.isi.trim(), bulan: hariIni().slice(0, 7), oleh: hr.uid, peran: hr.akunSaya.peran, nama: orang(hr.akunSaya.karyawanId)?.nama ?? hr.akunSaya.nama ?? '', dibuat: waktuServer() };
            const tujuan = f.untuk === 'orang' ? [[orang(f.karyawanId).perusahaanId, f.karyawanId]] : (f.perusahaanId === 'semua' ? usaha.map((u) => u.id) : [f.perusahaanId]).map((id) => [id, '']);
            await simpan(...tujuan.map(([perusahaanId, karyawanId]) => ['catatan', idBaru('catatan'), { ...dasar, perusahaanId, karyawanId }]));
            toast('Catatan terkirim');
            await hr.tampil(true);
        },
    });
};
const hapusCatatan = (id) => {
    const c = kiriman.find((x) => x.id === id);
    dialog({
        judul: 'Hapus catatan?', tombol: 'Hapus catatan', bahaya: true,
        isi: html`<p class="isi-catatan">${c.isi}</p><p class="ket">Catatan ini hilang juga dari notifikasi penerimanya.</p>`,
        simpan: async () => {
            await simpan(...c.ids.map((x) => ['catatan', x, null]));
            toast('Catatan dihapus');
            await hr.tampil(true);
        },
    });
};

// ---------- Surat peringatan ----------
// Ringkasannya disalin ke karyawan.sp supaya aturan database bisa menahan absen SP 3. Alasannya hanya ada di koleksi sp.
const bacaSp = async (id) => (await cari('sp', ['karyawanId', '==', id])).sort((a, b) => b.dibuat - a.dibuat);
const ringkasSp = (sp) => (sp ? { tingkat: sp.tingkat, tanggal: sp.tanggal, sampai: sp.sampai } : null);
export const dialogSp = async (ktx, k) => {
    hr = ktx;
    const daftar = await bacaSp(k.id), aktif = spAktif({ sp: spTerakhir(daftar) }, hariIni()), berikut = buatSp(aktif, hariIni());
    const penuh = aktif?.tingkat === SP_TERTINGGI;
    dialog({
        judul: `Surat peringatan ${k.nama}`, tombol: `Beri SP ${berikut.tingkat}`, bahaya: true,
        isi: html`${aktif ? html`<div class="info awas"><p><strong>SP ${aktif.tingkat} aktif sampai ${tglSedang(aktif.sampai)}</strong></p>${penuh && html`<p>${k.nama} tidak bisa absen masuk dan mengirim pengajuan. Cabut SP-nya kalau sudah boleh bekerja lagi.</p>`}</div>` : html`<p class="ringkas">Tidak ada SP aktif.</p>`}
            ${!penuh && html`${isianTeks('alasan', `Alasan SP ${berikut.tingkat}`, `Dibaca ${k.nama}. Berlaku sampai ${tglSedang(berikut.sampai)}.`, 500)}
                ${berikut.tingkat === SP_TERTINGGI && html`<p class="info awas">Dengan SP 3, ${k.nama} langsung tidak bisa absen masuk dan mengirim pengajuan. Hari kerja yang terlewat dihitung tanpa kabar di gaji.</p>`}`}
            ${daftar.length > 0 && html`<h3>Riwayat SP</h3><ul class="daftar">${daftar.map((s) => html`<li class="baris"><div><strong>SP ${s.tingkat}</strong><small>${tglSedang(s.tanggal)} sampai ${tglSedang(s.sampai)}</small><small class="isi-catatan">${s.alasan}</small></div>${s.dicabut ? html`<span class="status">Dicabut</span>` : s.sampai < hariIni() ? html`<span class="status">Selesai</span>` : s.id === aktif?.id && html`<button type="button" class="tombol" data-cabut>Cabut</button>`}</li>`)}</ul>`}`,
        pasang: (d) => $('[data-cabut]', d)?.addEventListener('click', (e) => kerjakan(e.currentTarget, async () => {
            const sisa = (await bacaSp(k.id)).filter((s) => s.id !== aktif.id);
            await simpan(['sp', aktif.id, { dicabut: waktuServer() }], ['karyawan', k.id, { sp: ringkasSp(spTerakhir(sisa)) }, 'bidang']);
            d.close();
            toast(`SP ${aktif.tingkat} ${k.nama} dicabut`);
            await hr.segarkan();
        })),
        simpan: penuh ? undefined : async ({ alasan }) => {
            if (!alasan.trim()) throw new Error('Tulis dulu alasannya.');
            // Dibaca ulang: HR lain bisa memberi SP selagi dialog ini terbuka
            if (((await ambil('karyawan', k.id)).sp?.tanggal ?? '') !== (spTerakhir(daftar)?.tanggal ?? '') || (await bacaSp(k.id)).length !== daftar.length) throw new Error('SP orang ini baru saja diubah. Tutup, lalu buka lagi.');
            await simpan(['sp', idBaru('sp'), { ...berikut, karyawanId: k.id, alasan: alasan.trim(), oleh: hr.uid, dibuat: waktuServer() }], ['karyawan', k.id, { sp: ringkasSp(berikut) }, 'bidang']);
            toast(`SP ${berikut.tingkat} diberikan ke ${k.nama}`);
            await hr.segarkan();
        },
    });
};
const pilihOrangSp = () => {
    const daftar = hr.karyawan.filter((k) => masihKerja(k) && (!hr.usahaDipilih || k.perusahaanId === hr.usahaDipilih));
    if (!daftar.length) return toast('Belum ada karyawan.');
    dialog({
        judul: 'Beri surat peringatan', tombol: 'Lanjut',
        isi: pilihan('karyawanId', 'Karyawan', daftar.map((k) => [k.id, `${k.nama}${spAktif(k, hariIni()) ? `, SP ${k.sp.tingkat} aktif` : ''}`]), daftar[0].id, 'SP berlaku 3 bulan. Kalau dapat lagi sebelum habis, naik ke SP berikutnya.'),
        simpan: ({ karyawanId }) => dialogSp(hr, orang(karyawanId)),
    });
};

export const aksiCatatan = { 'kirim-catatan': kirimCatatan, 'hapus-catatan': hapusCatatan, 'beri-sp': pilihOrangSp, sp: (id) => dialogSp(hr, orang(id)).catch((error) => toast(error.message)) };
