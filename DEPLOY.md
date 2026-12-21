# PustakaSMP dan Google Sheets

## Alur admin perpustakaan

Hanya petugas yang mengoperasikan aplikasi. Siswa tidak memiliki akun atau kata sandi.

1. Di menu **Siswa**, pilih **Daftarkan Siswa**. Masukkan nama dan kelas. NIS opsional, tetapi diperlukan bagi kedua siswa bila nama dan kelasnya sama. NIS harus unik, termasuk pada data arsip.
2. Buka **Pinjam** dan tekan **Scan Barcode Buku**. Pindai ISBN (EAN-13) atau label nomor induk (Code 128 atau Code 39). Pada Vercel dengan sinkronisasi aktif, pencarian memakai koleksi bersama dari Google Sheets. Satu kecocokan yang tersedia langsung terpilih. Bila beberapa eksemplar berbagi ISBN, pilih nomor induk pada buku fisik meskipun hanya satu eksemplar tersisa. Pencarian manual juga tersedia. Cari siswa berdasarkan nama, kelas atau NIS, lalu pilih peminjam dari daftar. Jika belum ada, gunakan **+ Daftar**. Setelah tanggal dan lama pinjam diperiksa, pilih **Simpan Peminjaman**.
3. Untuk pengembalian, cari transaksi di **Peminjaman Aktif** lalu pilih **Kembalikan**. Di **Siswa**, petugas dapat melihat riwayat, memperbarui kelas dan mengarsipkan siswa setelah semua buku dikembalikan. Riwayat tetap memakai identitas saat transaksi dicatat.
4. Transaksi lama tanpa ID siswa tetap muncul di peminjaman aktif dan pengingat sampai dikembalikan. Aplikasi tidak mengaitkannya ke profil baru berdasarkan kemiripan nama.

## Login admin di Vercel

Gunakan konfigurasi [routes di Vercel](https://vercel.com/docs/project-configuration/vercel-json) dalam `vercel.json` dan fungsi `api/admin.js` yang disertakan. Atur variabel lingkungan di pengaturan proyek Vercel sebelum deployment. Jangan menaruh rahasia di HTML, repositori atau nama variabel publik.

| Variabel | Pengaturan |
| --- | --- |
| `ADMIN_PASSWORD` | Kata sandi admin, 12 sampai 256 karakter. |
| `SESSION_SECRET` | Nilai acak rahasia terpisah dengan panjang minimal 32 karakter untuk menandatangani sesi. |
| `SHEETS_WEB_APP_URL` | URL Web App Google Apps Script berakhiran `/exec`. Opsional untuk mode lokal. |
| `SHEETS_TOKEN` | Rahasia acak terpisah untuk membaca dan menulis data bersama. Samakan dengan properti skrip `SHEETS_TOKEN`. |

Tanpa dua variabel pertama, halaman Vercel menolak akses. Sesi berlaku delapan jam. Tekan **Keluar** di beranda setelah selesai. Jika salah satu dari dua variabel Sheets belum diisi, aplikasi menyimpan transaksi secara lokal saja. Setelah mengubah variabel, deploy ulang Vercel lalu uji dari jendela privat. Pastikan alamat utama dan `/index.html` sama-sama menampilkan formulir masuk.

Membuka `index.html` langsung atau memakai hosting statis biasa tidak menjalankan login server. Gunakan cara itu hanya pada perangkat dan profil browser khusus petugas. Sesi Vercel membatasi akses ke halaman dan penerusan transaksi. Data di penyimpanan browser tetap bisa dibaca oleh orang yang memiliki akses ke profil perangkat tersebut.

## Integrasi Google Sheets

Gunakan **`google-apps-script.gs`** untuk aplikasi ini. Berkas `apps-script.gs` adalah versi lama untuk klien HTTP yang memakai JSON dan POST. Jangan memasang kedua berkas dalam satu proyek Apps Script karena nama fungsi dan konstanta bertabrakan.

Pada instalasi Vercel, isi **Project Settings > Script Properties > SHEETS_TOKEN** di Apps Script. Setelah kode terbaru diterapkan, hanya server dengan token yang cocok dapat menulis. Tanpa properti ini, endpoint masih menerima penulisan JSONP lama. Menyetel token menonaktifkan penulisan langsung dari `index.html` lokal. Pencarian ISBN masih memakai JSONP. Periksa juga deployment lama yang masih aktif sebelum menggunakan data nyata.

## Dua admin di PC dan HP

1. Buka alamat Vercel yang sama di kedua perangkat dan masuk sebagai admin. Jika ada pesan untuk memperbarui Apps Script, ikuti langkah pembaruan di bawah. Muat ulang aplikasi di kedua perangkat.
2. Pada **Beranda**, **Koleksi** atau **Pinjam**, tekan **Sinkronkan**. Periksa jumlah eksemplar dan waktu sinkronisasi. Aplikasi juga membaca data saat masuk, saat kembali online, ketika membuka menu sirkulasi dan setiap menit selama tab terlihat.
3. Buku yang sudah ada di `Sheet1` bisa dicari lewat judul, ISBN, atau nomor induk tanpa perlu didaftarkan ulang. Baris pertama untuk judul kolom. Isi ISBN di A, judul di B dan nomor induk unik di H. Format kolom A dan H sebagai teks biasa untuk menjaga nol awal. Baris yang kurang lengkap dilewati. Nomor induk ganda menghentikan sinkronisasi sampai diperbaiki.
4. Tunggu konfirmasi sebelum menyerahkan buku. Transaksi bersama memerlukan internet. Apps Script memeriksa ketersediaan saat menyimpan. Jika dua admin memilih eksemplar yang sama, hanya satu peminjaman aktif diterima. Admin lain dapat mencari nomor induk pada **Peminjaman Aktif** dan memproses pengembalian.
5. Jika koneksi putus saat menyimpan, tekan **Sinkronkan** setelah kembali online lalu periksa status sebelum mengulangi transaksi. Bila sinkronisasi gagal, data terakhir di browser tetap tersedia.

## Penyimpanan data

- **Google Sheets** menyimpan koleksi dan transaksi bersama. Aplikasi menyimpan salinan di `localStorage`. Saat koneksi kembali atau aplikasi dibuka ulang, aplikasi mencoba lagi pengiriman buku yang tertunda dari browser asal. Ekspor koleksi sebelum menghapus data situs atau pindah alamat.
- **Edit dan hapus** untuk buku bersama dilakukan di tab koleksi Google Sheets. Sinkronkan kembali setelah perubahan. Jangan mengubah nomor induk atau menghapus buku yang masih dipinjam. Perubahan data lokal saja tidak dikirim otomatis. Pinjaman lokal lama yang belum pernah dikirim perlu diselesaikan di perangkat asal.
- **Import CSV Master** menambah judul untuk pencarian ISBN. Untuk memasukkannya ke koleksi, cari ISBN lalu isi jumlah dan nomor induk. Impor tidak memulihkan transaksi peminjaman atau nomor induk. Gunakan CSV dengan pemisah koma dan kolom ISBN serta Judul. Baris kosong, duplikat dan ISBN tidak valid dilewati.

**Privasi siswa.** Daftar siswa, nama, kelas, dan NIS tersimpan di browser petugas. Untuk transaksi baru, kolom B pada tab peminjaman berisi ID internal siswa dan kolom C berisi tanda hubung. Nama, kelas dan NIS tidak dikirim. Admin di perangkat lain melihat ID internal siswa dan dapat mencari transaksi melalui nomor induk buku. Baris lama tidak diubah. Google Sheets dan ekspor CSV koleksi tidak dapat digunakan untuk memulihkan daftar siswa atau seluruh riwayat lokal. Gunakan data fiktif selama pengujian.

## Memperbarui instalasi yang sudah ada

1. Simpan salinan kode dan periksa nama tab yang berisi data. Pertahankan `SPREADSHEET_ID`, `SHEET_NAME_BUKU` dan `SHEET_NAME_PINJAM` sesuai instalasi Anda.
2. Buka **Extensions → Apps Script** dari spreadsheet. Perbarui kode menggunakan `google-apps-script.gs`, sesuaikan ketiga konstanta, lalu simpan.
3. Buka **Deploy → Manage deployments → Edit**, pilih **New version**, lalu **Deploy**. Jika memakai URL lama, pertahankan nilai `WEB_APP_URL` di `index.html`.
4. Sajikan `index.html` dan `style.css` dari folder yang sama. Gunakan HTTPS atau localhost untuk menguji kamera.

## Menyiapkan instalasi baru

1. Buat spreadsheet uji. Salin ID di antara `/d/` dan `/edit` pada URL spreadsheet.
2. Buka **Extensions → Apps Script**. Ganti kode contoh dengan isi `google-apps-script.gs`. Ganti `SPREADSHEET_ID` dengan ID uji Anda.
3. Nilai awal nama tab adalah `Sheet1` dan `Peminjaman`. Untuk memakai tab `Koleksi`, ubah `SHEET_NAME_BUKU` menjadi `Koleksi`. Saat data pertama disimpan, skrip membuat tab jika belum ada dan menambahkan judul kolom pada tab kosong. Pada tab lama, periksa urutan kolom berikut.

   | Tab | Kolom berurutan dari A |
   | --- | --- |
   | Buku | ISBN, Judul, Penulis, Penerbit, Tahun, Mapel, Kelas, Nomor Induk, Tanggal Input |
   | Peminjaman | ID, ID Siswa, Kelas, Nomor Induk Buku, ISBN, Judul, Tanggal Pinjam, Lama Pinjam (hari), Tanggal Kembali, Status |

4. Pilih **Deploy → New deployment → Web app**. Periksa akun eksekusi dan izin yang diminta. Batasi akses sesuai kebutuhan. Jika memilih akses **Anyone** untuk demo anonim, siapa pun yang mengetahui URL dapat mengirim data. Gunakan spreadsheet uji terpisah tanpa data pribadi.
5. Untuk Vercel, salin URL ke `SHEETS_WEB_APP_URL` dan konfigurasikan token sesuai petunjuk di atas. Untuk demo lokal dengan spreadsheet uji, `WEB_APP_URL` di `index.html` mengatur tujuan JSONP. Kosongkan nilainya jika ingin memakai penyimpanan lokal saja.

## Memeriksa pengiriman buku dari HP

1. Pastikan PC dan HP membuka URL produksi Vercel yang sama. Hindari berganti profil browser, memakai mode privat untuk pencatatan, atau menghapus data situs saat masih ada kiriman tertunda. Daftar siswa dan antrean kiriman di PC dan HP tetap terpisah.
2. Di beranda, periksa panel **Google Sheets**. Pada Vercel yang sudah dikonfigurasi, tekan **Cek koneksi**. Pemeriksaan ini memakai POST melalui server admin untuk memeriksa token dan membaca nama tab. Ini tidak menulis data. Hindari membuka URL Apps Script lama secara langsung karena versi awal dapat menambah baris kosong pada setiap GET.
3. Jika muncul **Hanya di perangkat**, periksa `SHEETS_WEB_APP_URL` dan `SHEETS_TOKEN` pada environment Production dan deploy ulang. Jika akses ditolak, periksa izin Web App dan kecocokan token. Jika respons tidak sesuai, periksa akhiran URL `/exec`, akses dari server tanpa sesi Google di browser, serta versi deployment Apps Script.
4. Setelah menyimpan, tunggu konfirmasi Google Sheets. Jika ada yang tertunda, tekan **Kirim ulang**. Untuk buku lama yang tersimpan di HP, buka **Koleksi**, pilih nomor induk dan tekan **Kirim ke Sheets**. Data lama tanpa status, data yang dibuat dalam mode lokal, dan data yang sudah diedit tidak dikirim massal secara otomatis.
5. Skrip terbaru memeriksa nomor induk. Bila seluruh rincian cocok, permintaan ulang dikonfirmasi tanpa menambah baris. Bila ISBN atau rincian berbeda, aplikasi memberi tahu petugas untuk memeriksa baris yang sudah ada dan membiarkannya tetap utuh.

## Uji dengan data fiktif

- Buka instalasi uji dari dua browser. Simpan dua eksemplar bernomor awal `BK-009`. Pastikan `BK-009` dan `BK-010` muncul di sheet. Pinjam satu buku di browser pertama memakai data fiktif, lalu sinkronkan dan kembalikan dari browser kedua. Periksa tanggal kembali pada kolom I dan status pada kolom J di tab peminjaman.
- Jika koneksi gagal, cocokkan URL, versi deployment, izin akses dan nama tab. Periksa **Executions** di Apps Script. Pastikan URL tersebut merujuk pada versi terbaru dari `google-apps-script.gs`.
- Saat menguji klien JSON lama, perhatikan bahwa [TextOutput Apps Script](https://developers.google.com/apps-script/reference/content/text-output) tidak menyediakan metode `setHeaders`. Klien lama tidak menggantikan endpoint JSONP di atas.

## Pencarian ISBN

Aplikasi memeriksa digit pemeriksa ISBN-10 atau ISBN-13, lalu menggunakan ISBN-13 untuk pencarian. Setelah memeriksa master lokal, aplikasi mencoba Perpusnas melalui Apps Script, Google Books melalui Apps Script, Google Books langsung, lalu Open Library. Layanan luar bisa gagal atau tidak memiliki data buku yang dicari. Hasil kosong tetap bisa dilengkapi manual. Saat offline, pencarian hanya memakai data lokal.

Untuk menggunakan kunci Google Books, aktifkan **Books API** pada proyek Google Cloud Anda. Buat kunci yang dibatasi untuk Books API. Di Apps Script, buka **Project Settings → Script Properties** dan simpan kunci sebagai `GOOGLE_BOOKS_API_KEY`. Simpan kunci di properti skrip dan hindari memasukkannya ke HTML. Batas permintaan tetap mengikuti kuota layanan.

## Pengujian lokal

Jalankan `node --test tests/admin.test.cjs tests/backend.test.cjs tests/browser.test.cjs` dengan Node.js 22. Uji backend memakai spreadsheet simulasi. Uji antarmuka memakai profil Chrome atau Edge sementara, pemindai simulasi dan respons JSONP lokal. Atur `CHROME_PATH` jika peramban terpasang di lokasi lain. Uji browser dilewati jika peramban tidak ditemukan.
