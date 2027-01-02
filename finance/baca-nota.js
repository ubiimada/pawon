// Membaca tulisan nota seperti "Lombok 5kg 450rb, beras 1 sak 435rb" menjadi daftar barang.
// Hasilnya { barang: [{ name, qty, satuan, price }], sisa: [{ teks, sebab }], total }. Bentuk barang sama dengan bulkData, qty 0 berarti tidak ditulis.
// Diuji dengan node .claude/tools/test-nota.mjs

// Satuan kemasan lebih dipilih daripada ukuran isi: "beras 25kg 1 sak" berarti 1 sak, dan 25kg tetap di nama
const KEMASAN = { pcs: 'pcs', pc: 'pcs', biji: 'biji', buah: 'buah', butir: 'butir', ekor: 'ekor', ikat: 'ikat', pak: 'pak', pack: 'pak', dus: 'dus', dos: 'dus', karton: 'dus', sak: 'sak', karung: 'karung', bks: 'bks', bungkus: 'bks', botol: 'botol', btl: 'botol', tabung: 'tabung', ball: 'ball', bal: 'ball', renteng: 'renteng', kotak: 'kotak', sachet: 'sachet', rak: 'rak', lusin: 'lusin' };
const UKURAN = { kg: 'kg', kilo: 'kg', gram: 'gram', gr: 'gram', g: 'gram', liter: 'liter', ltr: 'liter', lt: 'liter', l: 'liter', ml: 'ml' };

const ANGKA = '\\d+(?:[.,]\\d+)*';
const HARGA = new RegExp(`(?<![\\d.,])(?:rp\\.?\\s*(?:(${ANGKA})\\s*(rb|ribu|k|jt|juta)(?![a-z])|(\\d{1,3}(?:\\.\\d{3})+|\\d{4,})(?![\\d.,]*\\d|\\s*(?:${Object.keys({ ...KEMASAN, ...UKURAN }).join('|')})(?![a-z])))|(?:(${ANGKA})\\s*(rb|ribu|k|jt|juta)(?![a-z])|(\\d{1,3}(?:\\.\\d{3})+|\\d{5,})(?![\\d.,]*\\d|\\s*(?:${Object.keys({ ...KEMASAN, ...UKURAN }).join('|')})(?![a-z]))))`, 'gi');
const JUMLAH = new RegExp(`(?<![\\d.,])(${ANGKA})\\s*(${Object.keys({ ...KEMASAN, ...UKURAN }).sort((a, b) => b.length - a.length).join('|')})(?![a-z])`, 'gi');

// "2,5" dan "2.5" berarti dua setengah, "1.500" berarti seribu lima ratus. Format rusak (koma ganda/titik tak beraturan) menjadi NaN.
export const bacaAngka = (teks) => {
    const t = String(teks ?? '').trim();
    if(!t) return NaN;
    if(t.includes(',')) {
        if((t.match(/,/g) || []).length > 1) return NaN;
        if(!/^\d{1,3}(?:\.\d{3})*,\d+$|^\d+,\d+$/.test(t)) return NaN;
        return Number(t.replace(/\./g, '').replace(',', '.'));
    }
    if(/^\d+\.\d+$/.test(t)) return /^[1-9]\d{0,2}\.\d{3}$/.test(t) ? Number(t.replace(/\./g, '')) : Number(t);
    if(/^[1-9]\d{0,2}(\.\d{3})+$/.test(t)) return Number(t.replace(/\./g, ''));
    if(/^\d+$/.test(t)) return Number(t);
    return NaN;
};
// Untuk kolom jumlah timbangan/satuan: "1.250" atau "1,250" berarti 1,25 (bukan seribu dua ratus lima puluh)
export const bacaQty = (teks) => {
    const t = String(teks ?? '').trim();
    if(!t) return NaN;
    if((t.match(/[.,]/g) || []).length > 1) return NaN;
    return Number(t.replace(',', '.'));
};
// Jumlah untuk kolom isian, tanpa titik ribuan, karena bacaQty membaca "1.500" sebagai 1,5
export const tulisQty = (n) => Number(n).toLocaleString('id-ID', { maximumFractionDigits: 3, useGrouping: false });
const keRupiah = (cocok) => {
    const val = cocok[1] || cocok[4];
    const sat = cocok[2] || cocok[5];
    const polos = cocok[3] || cocok[6];
    return Math.round(val ? bacaAngka(val) * (/^j/i.test(sat) ? 1e6 : 1e3) : Number(polos.replace(/\./g, '')));
};
const rapikan = (t) => t.replace(/\s+/g, ' ').replace(/^[\s,;:.+=\-*•]+|[\s,;:+=\-]+$/g, '');

const bacaBarang = (teks, nilai) => {
    const perSatuan = /(?:(?<=[\d\s])[x×]|@)\s*$/i.exec(teks); // "9 bks x 5rb": harganya per satuan
    let nama = perSatuan ? teks.slice(0, perSatuan.index) : teks;
    nama = rapikan(nama).replace(/^(?:\p{L}+ )?(?:beli|bayar) /iu, '');

    const jumlah = [...nama.matchAll(JUMLAH)]; let pilih = jumlah.filter(j => KEMASAN[j[2].toLowerCase()]).at(-1);
    const polos = /^(\d+(?:[.,]\d+)?)\s+(?=\p{L})/u.exec(nama) || /\s(\d+(?:[.,]\d+)?)$/.exec(nama); // "4 kemangi" atau "ayam 11,5 x 47rb"
    if(!pilih && !(polos && !jumlah.some(j => j.index === polos.index))) pilih = jumlah.filter(j => UKURAN[j[2].toLowerCase()] !== 'ml').at(-1);
    const dipakai = pilih || (jumlah.some(j => j.index === polos?.index) ? null : polos);

    let qty = 0, satuan = '';
    if(dipakai) {
        qty = bacaAngka(dipakai[1]);
        if(pilih) satuan = KEMASAN[pilih[2].toLowerCase()] || UKURAN[pilih[2].toLowerCase()];
        nama = rapikan(`${nama.slice(0, dipakai.index)} ${nama.slice(dipakai.index + dipakai[0].length)}`);
    }
    return { name: nama && nama[0].toUpperCase() + nama.slice(1), qty, satuan, price: perSatuan && qty ? Math.round(nilai * qty) : nilai };
};

export const bacaNota = (teks) => {
    const barang = [], sisa = []; let total = 0;
    const sisihkan = (t, sebab) => { const bersih = rapikan(t); if(bersih) sisa.push({ teks: bersih, sebab }); };
    const isi = teks.replace(/\r/g, '').replace(/\(([^)]*)\)/g, (_, k) => { sisihkan(k, 'keterangan'); return ' '; })
        .replace(/(\d),\s+(?=\d+\s*x\s)/gi, '$1,'); // "11, 3 x 48rb" ditulis dengan spasi yang tidak sengaja

    const potong = (t) => t.split(/\n|[,;](?!\d)/).map(rapikan).filter(Boolean);
    let mulai = 0;
    for(const cocok of isi.matchAll(HARGA)) {
        const bagian = potong(isi.slice(mulai, cocok.index).replace(/^[\s,;.]+/, '')); mulai = cocok.index + cocok[0].length;
        const terakhir = bagian.pop() || ''; bagian.forEach(b => sisihkan(b, 'harga'));
        const nilai = keRupiah(cocok);
        if(!Number.isFinite(nilai) || nilai <= 0) { sisihkan(`${terakhir} ${cocok[0]}`, 'harga'); continue; }
        if(/^(?:(?:sub|grand) ?)?(?:total|jumlah|jml)(?: nota)?$/i.test(terakhir)) { total = nilai; continue; }
        const b = bacaBarang(terakhir, nilai);
        if(b.name) barang.push(b); else sisihkan(`${terakhir} ${cocok[0]}`, 'nama');
    }
    potong(isi.slice(mulai)).forEach(b => sisihkan(b, 'harga'));
    return { barang, sisa, total };
};
