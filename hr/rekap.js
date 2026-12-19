// Rekap absen: pilih orang dan tanggalnya, lalu lihat, unduh Excel, atau cetak. Dipakai di menu Kehadiran.
// Data orang dan usahanya dari hr.js, jadi manager hanya bisa memilih karyawan usaha yang dipegangnya.
import { jamDari, masaKerja, tambahHari } from './gaji.js?v=506e3616';
import { $, LABEL_STATUS, TINGKATAN, dialog, durasi, geserBulan, html, ikon, isian, kosong, namaStatusKerja, pilihan, teksMasaKerja, tglSedang } from './ui.js?v=506e3616';

const MAKS_HARI = 366;
const jamTeks = (n) => String(n).replace('.', ',');
const ANGKA = [['hadir', 'Masuk'], ['telat', 'Telat', 'jingga'], ['menitTelat', 'Lama telat', '', durasi], ['jamLembur', 'Lembur (jam)', 'biru'], ['lemburKurang', 'Lembur tidak selesai', 'merah'], ['alpa', 'Tanpa kabar', 'merah'], ['sakit', 'Sakit'], ['izin', 'Izin'], ['cuti', 'Cuti'], ['pulangCepat', 'Pulang awal', 'jingga'], ['lupaPulang', 'Lupa pulang', 'jingga']];

// daftar: [{ k, rekap, hari }]. ket(k) menulis keterangan kecil di bawah nama, total menambah baris jumlah.
export const tabelRekap = (daftar, { ket, total } = {}) => html`<div class="gulir"><table>
    <thead><tr><th>Nama</th>${ANGKA.map(([, nama]) => html`<th>${nama}</th>`)}</tr></thead>
    <tbody>${daftar.map(({ k, rekap }) => html`<tr data-aksi="rekap" data-id="${k.id}"><th scope="row"><button class="tautan">${k.nama}</button>${ket && html`<br><small>${ket(k)}</small>`}</th>${ANGKA.map(([kunci, , warna, tulis = jamTeks]) => html`<td class="${!rekap[kunci] && 'nol'}">${rekap[kunci] && warna ? html`<span class="status ${warna}">${tulis(rekap[kunci])}</span>` : tulis(rekap[kunci]) || 0}</td>`)}</tr>`)}</tbody>
    ${total && html`<tfoot><tr><td>Total ${daftar.length} orang</td>${ANGKA.map(([kunci, , , tulis = jamTeks]) => html`<td>${tulis(daftar.reduce((t, d) => t + d.rekap[kunci], 0)) || 0}</td>`)}</tr></tfoot>`}
</table></div>`;

// hr: data dan fungsi dari hr.js. lama: pilihan sebelumnya. pakai({ awal, akhir, ids }) menampilkan hasilnya.
export const pilihRekap = (hr, { bulan, hariIni, lama, bekerjaDi, pakai }) => {
    const namaUsaha = (id) => hr.usaha.find((u) => u.id === id)?.nama ?? '', jabatanDari = (k) => (k.jabatan ?? '').trim();
    const akhirBulan = tambahHari(`${geserBulan(bulan, 1)}-01`, -1);
    const awal = lama?.awal ?? `${bulan}-01`, akhir = lama?.akhir ?? (akhirBulan < hariIni ? akhirBulan : hariIni);
    const jabatan = [...new Map(hr.karyawan.map(jabatanDari).filter(Boolean).map((j) => [j.toLowerCase(), j]))].sort((a, b) => a[1].localeCompare(b[1], 'id'));
    const tingkatan = TINGKATAN.filter(([id]) => hr.karyawan.some((k) => hr.tingkat(k) === id));
    dialog({
        judul: 'Rekap absen', lebar: true, tombol: 'Tampilkan rekap',
        isi: html`<div class="berdampingan rapat">${isian('awal', 'Dari tanggal', { jenis: 'date', nilai: awal, atribut: `required max="${hariIni}" data-salah="pilih tanggal sampai hari ini."` })}${isian('akhir', 'Sampai tanggal', { jenis: 'date', nilai: akhir, atribut: `required max="${hariIni}" data-salah="pilih tanggal sampai hari ini."` })}</div>
            <fieldset class="saring"><legend>Karyawan</legend><div class="berdampingan rapat">
                ${hr.usaha.length > 1 && pilihan('usaha', 'Usaha', [['', 'Semua usaha'], ...hr.usaha.map((u) => [u.id, u.nama])], lama ? '' : hr.usahaDipilih)}
                ${pilihan('jabatan', 'Jabatan', [['', 'Semua jabatan'], ...jabatan], '')}
                ${pilihan('tingkat', 'Tingkatan', [['', 'Semua tingkatan'], ...tingkatan], '')}
                ${isian('kata', 'Cari nama atau ID', { jenis: 'search', atribut: 'autocomplete="off"' })}</div>
            <div class="alat"><strong data-jumlah role="status"></strong><span class="ujung"><button type="button" class="tombol" data-semua></button> <button type="button" class="tombol" data-kosong>Kosongkan</button></span></div>
            <div class="pilih-orang">${hr.karyawan.map((k) => html`<label class="centang"><input type="checkbox" name="orang" value="${k.id}" ${lama?.ids.includes(k.id) && 'checked'}><span>${k.nama}<small>${[jabatanDari(k), hr.usaha.length > 1 && namaUsaha(k.perusahaanId), k.berhenti && `berhenti ${tglSedang(k.berhenti)}`].filter(Boolean).join(', ')}</small></span></label>`)}</div>
            <p class="ket" data-tidak-ada hidden>Tidak ada karyawan yang cocok dengan pilihan ini.</p></fieldset>`,
        pasang: (d) => {
            const kotak = [...d.querySelectorAll('[name=orang]')], nilai = (nama) => $(`[name=${nama}]`, d)?.value ?? '';
            // Yang sudah dicentang tetap terpilih walau tersembunyi, supaya bisa menggabungkan beberapa jabatan atau usaha
            const hitung = () => {
                const dipilih = kotak.filter((i) => i.checked && !i.disabled).length, tampak = kotak.filter((i) => !i.closest('label').hidden);
                $('[data-jumlah]', d).textContent = dipilih ? `${dipilih} orang dipilih` : 'Belum ada yang dipilih';
                $('[data-semua]', d).textContent = `Pilih semua (${tampak.length})`;
                $('[data-semua]', d).disabled = !tampak.length;
                $('[data-kosong]', d).disabled = !dipilih;
                $('[data-tidak-ada]', d).hidden = tampak.length > 0;
            };
            const saring = () => {
                const kata = nilai('kata').trim().toLowerCase();
                for (const i of kotak) {
                    const k = hr.karyawan.find((x) => x.id === i.value);
                    i.disabled = !bekerjaDi(k, nilai('awal'), nilai('akhir')); // belum masuk atau sudah berhenti di tanggal itu
                    i.closest('label').hidden = i.disabled || (nilai('usaha') && k.perusahaanId !== nilai('usaha')) || (nilai('jabatan') && jabatanDari(k).toLowerCase() !== nilai('jabatan'))
                        || (nilai('tingkat') && hr.tingkat(k) !== nilai('tingkat')) || !`${k.nama} ${k.nomor ?? ''}`.toLowerCase().includes(kata);
                }
                hitung();
            };
            d.addEventListener('change', saring);
            $('[name=kata]', d).addEventListener('input', saring);
            $('[name=kata]', d).addEventListener('keydown', (e) => { if (e.key === 'Enter') e.preventDefault(); });
            $('[data-semua]', d).addEventListener('click', () => { kotak.forEach((i) => { if (!i.closest('label').hidden) i.checked = true; }); hitung(); });
            $('[data-kosong]', d).addEventListener('click', () => { kotak.forEach((i) => { i.checked = false; }); hitung(); });
            saring();
        },
        simpan: async (f, form) => {
            const ids = [...form.querySelectorAll('[name=orang]:checked:not(:disabled)')].map((i) => i.value);
            if (f.akhir < f.awal) throw new Error('Tanggal akhir tidak boleh sebelum tanggal awal.');
            if (tambahHari(f.awal, MAKS_HARI) <= f.akhir) throw new Error('Paling panjang satu tahun sekali rekap.');
            if (!ids.length) throw new Error('Pilih karyawannya dulu.');
            await pakai({ awal: f.awal, akhir: f.akhir, ids });
        },
    });
};

const judulRentang = ({ awal, akhir }) => (awal === akhir ? tglSedang(awal) : `${tglSedang(awal)} – ${tglSedang(akhir)}`);
export const hasilRekap = (hr, rekapan, daftar) => html`<section class="rekapan">
    <div class="kepala"><div><h2>Rekap absen</h2><p class="ket">${judulRentang(rekapan)}, ${daftar.length} orang</p></div><button class="tombol-ikon tidak-dicetak" data-aksi="tutup-rekap" aria-label="Tutup rekap">${ikon('x')}</button></div>
    <div class="aksi-dialog"><button class="tombol utama" data-aksi="excel-rekap">${ikon('file-xls')}Unduh Excel</button><button class="tombol" data-aksi="cetak-rekap">${ikon('printer')}Cetak atau simpan PDF</button><button class="tombol" data-aksi="buat-rekap">${ikon('funnel')}Ubah pilihan</button></div>
    ${daftar.length ? tabelRekap(daftar, { total: true, ket: (k) => [k.jabatan, hr.usaha.length > 1 && hr.usaha.find((u) => u.id === k.perusahaanId)?.nama].filter(Boolean).join(', ') })
        : kosong('Tidak ada karyawan di rekap ini', 'Tekan Ubah pilihan, lalu pilih orangnya lagi.')}
</section>`;

export const cetakRekap = () => {
    document.body.classList.add('cetak-layar');
    addEventListener('afterprint', () => document.body.classList.remove('cetak-layar'), { once: true });
    window.print();
};

// ---------- Excel, dipakai juga oleh menu Gaji ----------
export const bukuExcel = async () => {
    if (!window.ExcelJS) await new Promise((ok, gagal) => {
        const s = document.createElement('script');
        s.src = 'https://cdnjs.cloudflare.com/ajax/libs/exceljs/4.3.0/exceljs.min.js';
        s.onload = ok;
        s.onerror = () => { s.remove(); gagal(new Error('Alat Excel gagal dimuat. Cek internet, lalu coba lagi.')); };
        document.head.append(s);
    });
    return new window.ExcelJS.Workbook();
};
export const unduhBuku = async (buku, nama) => {
    const tautan = document.createElement('a');
    tautan.href = URL.createObjectURL(new Blob([await buku.xlsx.writeBuffer()]));
    tautan.download = `${nama}.xlsx`;
    tautan.click();
    setTimeout(() => URL.revokeObjectURL(tautan.href), 10000);
};

// Lembar pertama jumlah per orang, lembar kedua rincian setiap hari
export const excelRekap = async (hr, rekapan, daftar) => {
    const buku = await bukuExcel(), diri = ({ k }) => [k.nomor ?? '', k.nama, hr.usaha.find((u) => u.id === k.perusahaanId)?.nama ?? '', k.jabatan ?? ''];
    const isiLembar = (nama, judul, kolom, baris, lebar) => {
        const lembar = buku.addWorksheet(nama, { views: [{ state: 'frozen', ySplit: 3 }], pageSetup: { orientation: 'landscape', fitToPage: true, fitToHeight: 0 } });
        lembar.addRow([judul]).font = { bold: true, size: 14 };
        lembar.addRow([]);
        lembar.addRow(kolom).font = { bold: true };
        lembar.addRows(baris);
        lembar.columns.forEach((k, i) => { k.width = lebar[i] ?? 13; });
        lembar.autoFilter = { from: { row: 3, column: 1 }, to: { row: 3 + baris.length, column: kolom.length } };
    };
    const rentang = judulRentang(rekapan);
    // Angka murni supaya bisa langsung dipakai menghitung gaji
    const KOLOM = ANGKA.flatMap(([kunci, nama]) => (kunci === 'menitTelat'
        ? [['Lama telat (menit)', (r) => r.menitTelat], ['Lama telat (jam)', (r) => Math.round(r.menitTelat / 60 * 100) / 100], ['Telat dibulatkan (jam)', (r) => r.jamTelat]]
        : [[kunci === 'telat' ? 'Telat (kali)' : nama, (r) => r[kunci]]]));
    isiLembar('Rekap', `Rekap absen ${rentang}`, ['ID', 'Nama', 'Usaha', 'Jabatan', 'Tingkatan', ...KOLOM.map(([nama]) => nama), 'Mulai kerja', 'Lama bekerja', 'Status kerja'],
        daftar.map((d) => [...diri(d), TINGKATAN.find(([id]) => id === hr.tingkat(d.k))?.[1] ?? '', ...KOLOM.map(([, isi]) => isi(d.rekap)), d.k.mulaiKerja ?? '', teksMasaKerja(masaKerja(d.k, rekapan.akhir)), namaStatusKerja(d.k) ?? '']), [12, 26, 22, 18]);
    isiLembar('Rincian harian', `Rincian absen ${rentang}`, ['ID', 'Nama', 'Usaha', 'Jabatan', 'Tanggal', 'Shift', 'Status', 'Masuk', 'Pulang', 'Telat (menit)', 'Lembur wajib (jam)', 'Lembur (jam)', 'Catatan'],
        daftar.flatMap((d) => d.hari.filter((h) => h.kode !== 'luar').map((h) => [...diri(d), h.tanggal, h.shift ? `${h.shift.nama} ${h.shift.masuk}-${h.shift.pulang}` : '', h.menitTelat ? 'Telat' : LABEL_STATUS[h.kode],
            h.absen ? jamDari(h.absen.masuk) : '', h.absen?.pulang ? jamDari(h.absen.pulang) : '', h.menitTelat || 0, h.shift?.lembur ?? 0, h.jamLembur || 0, [h.keterangan, h.lemburKurang && `Lembur wajib kurang ${durasi(h.lemburKurang)}`, h.lupaPulang && 'Lupa absen pulang', h.absen?.koreksi && 'Dikoreksi HR'].filter(Boolean).join(', ')])),
        [12, 26, 22, 18, 13, 20]);
    await unduhBuku(buku, `Rekap absen ${rekapan.awal} sampai ${rekapan.akhir}`);
};
