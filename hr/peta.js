// Memilih titik absen langsung di peta. Peta dan pencarian tempat memakai OpenStreetMap, tanpa akun dan kunci.
import { bacaTitik } from './gaji.js?v=83674888';
import { $, gambar, html, kerjakan, toast } from './ui.js?v=83674888';

const LEAFLET = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet';
const CARI = 'https://nominatim.openstreetmap.org/search';
const INDONESIA = { lat: -1.5, lng: 117.5 };

let muatan;
const pasangElemen = (nama, sifat) => new Promise((ok, gagal) => {
    const el = Object.assign(document.createElement(nama), { ...sifat, crossOrigin: 'anonymous', onload: ok });
    el.onerror = () => { el.remove(); gagal(new Error('Peta belum bisa dimuat.')); };
    document.head.append(el);
});
const muatLeaflet = () => (muatan ??= Promise.all([
    pasangElemen('link', { rel: 'stylesheet', href: `${LEAFLET}.css`, integrity: 'sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY=' }),
    pasangElemen('script', { src: `${LEAFLET}.js`, integrity: 'sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo=' }),
]).catch((error) => { muatan = undefined; throw error; }));

const cariTempat = async (teks, batas) => {
    const alamat = new URLSearchParams({ format: 'jsonv2', limit: 5, countrycodes: 'id', 'accept-language': 'id', q: teks, ...(batas && { viewbox: batas }) });
    const jawaban = await fetch(`${CARI}?${alamat}`).catch(() => null);
    if (!jawaban?.ok) throw new Error('Pencarian tempat sedang tidak bisa dipakai. Geser petanya, atau isi koordinat.');
    return (await jawaban.json()).map((t) => ({ nama: t.name || t.display_name.split(',')[0], alamat: t.display_name, lat: Number(t.lat), lng: Number(t.lon) }));
};

// d: dialog berisi kolom titik dan radius. pusat: titik awal peta kalau kolom titiknya masih kosong.
export const pasangPeta = async (d, pusat) => {
    const titik = $('[name=titik]', d), radius = $('[name=radius]', d), kotakCari = $('[data-cari-peta]', d), hasil = $('[data-hasil-peta]', d);
    let peta, pin, lingkar;

    const gambarPin = (t, dekat) => {
        if (!peta) return;
        if (!pin) {
            pin = L.marker(t, { draggable: true, autoPan: true, title: 'Titik absen', icon: L.divIcon({ className: 'pin-peta', html: '<svg viewBox="0 0 44 44"><path d="M22 42C14 32 8 25.5 8 17.5a14 14 0 0 1 28 0C36 25.5 30 32 22 42Z"/><circle cx="22" cy="17.5" r="5.5"/></svg>', iconSize: [44, 44], iconAnchor: [22, 42] }) }).addTo(peta);
            lingkar = L.circle(t, { radius: Number(radius.value) || 50, color: '#13244a', weight: 2, fillColor: '#e0ab45', fillOpacity: 0.25, interactive: false }).addTo(peta);
            pin.on('drag', () => lingkar.setLatLng(pin.getLatLng()));
            pin.on('dragend', () => isi(pin.getLatLng()));
        }
        pin.setLatLng(t);
        lingkar.setLatLng(t);
        if (dekat) peta.setView(t, Math.max(peta.getZoom(), 17));
    };
    const isi = (t, dekat) => {
        titik.value = `${t.lat.toFixed(6)}, ${t.lng.toFixed(6)}`;
        gambarPin(t, dekat);
    };

    const cari = () => kerjakan($('[data-tombol-cari]', d), async () => {
        const teks = kotakCari.value.trim();
        if (!teks) return kotakCari.focus();
        const langsung = bacaTitik(teks);
        if (langsung) { gambar(hasil, ''); return isi(langsung, true); }
        const daftar = await cariTempat(teks, peta && peta.getZoom() > 8 && peta.getBounds().pad(2).toBBoxString());
        gambar(hasil, daftar.length
            ? html`<ul class="daftar">${daftar.map((t) => html`<li><button type="button" class="baris" data-lat="${t.lat}" data-lng="${t.lng}"><span><strong>${t.nama}</strong><small>${t.alamat}</small></span></button></li>`)}</ul>`
            : html`<p class="ket">Tempat tidak ditemukan. Coba nama jalan atau kelurahannya, lalu geser pinnya.</p>`);
    });
    $('[data-tombol-cari]', d).addEventListener('click', cari);
    kotakCari.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); cari(); } });
    hasil.addEventListener('click', (e) => {
        const pilih = e.target.closest('[data-lat]');
        if (!pilih) return;
        isi({ lat: Number(pilih.dataset.lat), lng: Number(pilih.dataset.lng) }, true);
        gambar(hasil, '');
        toast('Geser pinnya kalau belum tepat di tempat usahanya.');
    });
    titik.addEventListener('change', () => { const t = bacaTitik(titik.value); if (t) isi(t, true); });
    radius.addEventListener('input', () => lingkar?.setRadius(Number(radius.value) || 0));
    $('[data-di-sini]', d).addEventListener('click', (e) => kerjakan(e.currentTarget, async () => {
        const { coords } = await new Promise((ok, gagal) => navigator.geolocation.getCurrentPosition(ok, () => gagal(new Error('Lokasi tidak ditemukan. Izinkan lokasi di browser, atau pilih di peta.')), { enableHighAccuracy: true, timeout: 20000 }));
        isi({ lat: coords.latitude, lng: coords.longitude }, true);
        toast(`Lokasi diisi, ketepatan sekitar ${Math.round(coords.accuracy)} meter`);
    }));
    $('[data-google]', d).addEventListener('click', () => {
        const t = bacaTitik(titik.value) ?? peta?.getCenter();
        window.open(t ? `https://www.google.com/maps?q=${t.lat},${t.lng}` : 'https://www.google.com/maps', '_blank', 'noopener');
    });

    const wadah = $('.peta', d);
    try { await muatLeaflet(); } catch (error) {
        wadah.textContent = `${error.message} Isi koordinatnya di bawah, atau tutup lalu buka lagi.`;
        return;
    }
    if (!d.isConnected) return; // dialog sudah ditutup selagi peta dimuat
    wadah.textContent = '';
    const awal = bacaTitik(titik.value);
    peta = L.map(wadah).setView(awal ?? pusat ?? INDONESIA, awal ? 17 : pusat ? 14 : 4);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>' }).addTo(peta);
    peta.attributionControl.setPrefix(false);
    peta.on('click', (e) => isi(e.latlng));
    if (awal) gambarPin(awal);
    d.addEventListener('close', () => peta.remove());
};
