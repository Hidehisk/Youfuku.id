# Backend Pesanan Youfuku

Backend ini menghubungkan website Youfuku dengan Google Drive dan Google Sheets.

## Fitur
- Upload file desain ke Google Drive (PDF, AI, CDR, PNG, JPG/JPEG; maksimal 10 MB).
- Membuat nomor pesanan otomatis dengan format YFK-YYYYMMDD-XXXX.
- Menyimpan detail pesanan, estimasi, file, status, dan waktu ke Google Sheets.
- Pelacakan status pesanan dari website.
- Admin memperbarui status langsung dari Google Sheets atau melalui fungsi updateOrderStatus() di Apps Script.

## Instalasi

1. Buka https://script.google.com/ dan buat project baru.
2. Buka file Code.gs, hapus kode contoh, lalu salin seluruh isi file Code.gs dari folder ini.
3. Pilih fungsi setupYoufukuSystem lalu klik Run. Berikan izin akses Google Drive dan Google Sheets.
4. Buka Execution log. Simpan URL spreadsheet dan folder Drive yang dibuat.
5. Pilih Deploy > New deployment > Web app.
6. Execute as: Me.
7. Who has access: Anyone. Ini diperlukan agar pengunjung website bisa mengirim pesanan dan mengecek status.
8. Klik Deploy dan salin URL yang berakhiran /exec.
9. Kirim URL /exec tersebut untuk dipasang ke website pada konstanta DRIVE_UPLOAD_URL.

## Mengelola pesanan

- Buka spreadsheet "Database Pesanan Youfuku".
- Kolom Status adalah kolom I. Ubah menjadi salah satu:
  - Menunggu Diproses
  - Sedang Diproses
  - Dikirim
  - Selesai
- Kolom Terakhir Diperbarui (J) diisi otomatis hanya jika status diubah melalui fungsi updateOrderStatus. Jika mengedit langsung di sheet, ubah kolom J juga secara manual.
- Untuk update dari editor Apps Script, jalankan:
  updateOrderStatus('YFK-20261225-1234', 'Sedang Diproses');

## Catatan keamanan dan operasional

- Link Web App bersifat publik. Jangan menyimpan data rahasia pelanggan di kolom detail pesanan.
- File di Drive mengikuti hak akses akun pemilik. Backend tidak membagikan file desain secara publik; link file hanya dicantumkan di data pesanan/WhatsApp untuk admin. Jika pelanggan perlu membuka file, atur sharing secara terpisah.
- Batasi akses ke spreadsheet dan folder Drive hanya untuk admin yang dipercaya.
- Setiap perubahan kode Apps Script setelah deploy harus dipublikasikan sebagai versi deployment baru.
