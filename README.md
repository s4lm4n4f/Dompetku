# Dompetku — Catatan Keuangan Pribadi

Dompetku adalah aplikasi pencatatan keuangan **offline-first** berbasis web progresif (PWA). Antarmuka dirancang untuk layar ponsel Android. Data transaksi tersimpan di `localStorage` browser pada perangkat yang digunakan; tidak ada akun, server, atau sinkronisasi otomatis.

## Fitur

- Dua sumber uang awal: **Kebutuhan Harian** dan **Uang Dingin**. Nama, saldo awal, serta sumber tambahan bisa dikelola.
- Pencatatan pemasukan dan pengeluaran, kategori, tanggal, dan catatan.
- Input nominal mendukung format seperti `25000`, `25k`, `25.000`, `25,000`, `1.500.000`, `25 rb`, dan `1,5jt`.
- Ringkasan saldo, pemasukan/pengeluaran bulan ini, serta filter per sumber uang.
- Grafik arus kas untuk 7 hari, 30 hari, 90 hari, dan 12 bulan.
- Perbandingan pengeluaran hari ini terhadap kemarin atau rata-rata 7 hari sebelumnya.
- Riwayat transaksi, edit/hapus, dan pencadangan/pemulihan JSON.
- Shell PWA dan service worker untuk aset offline setelah aplikasi pertama kali dimuat.

## Cara mencoba di komputer

Buka folder ini melalui server web lokal (jangan hanya membuka `index.html` bila ingin menguji service worker). Contoh jika Python tersedia:

```bash
python -m http.server 8000
```

Lalu buka `http://localhost:8000`.

## Cara memasang di Android

PWA memerlukan alamat HTTPS yang aman (atau localhost untuk pengujian). Unggah seluruh isi folder ini ke hosting statis HTTPS, misalnya GitHub Pages, Cloudflare Pages, atau Netlify. Buka alamatnya melalui Chrome Android, pilih menu **⋮ → Tambahkan ke layar utama** atau **Install app**. Setelah halaman pertama dimuat, aset aplikasi dapat dibuka offline.

## Data dan privasi

- Data disimpan lokal pada profil browser/perangkat tersebut.
- Menghapus data situs/browser dapat menghapus transaksi. Gunakan **Pengaturan → Unduh cadangan JSON** secara berkala.
- Pemulihan JSON mengganti data lokal yang sedang ada.
- Menghapus transaksi tidak menghapus saldo awal sumber uang.
- Perubahan saldo setelah transaksi dihitung dari saldo awal + pemasukan − pengeluaran.

## Catatan interpretasi

Status “Lebih hemat” berarti pengeluaran hari ini lebih rendah dibanding periode pembanding yang dipilih. Ini bukan penilaian menyeluruh atas kesehatan keuangan karena belum memperhitungkan anggaran, kewajiban, atau tujuan tabungan.
