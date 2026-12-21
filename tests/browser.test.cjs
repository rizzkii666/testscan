const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { pathToFileURL } = require('node:url');
const { spawnSync } = require('node:child_process');

const browser = process.env.CHROME_PATH || [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/google-chrome', '/usr/bin/chromium'
].find(file => fs.existsSync(file));

test('Chrome mengirim Origin saat menekan Masuk dari halaman admin', { skip: !browser && 'Set CHROME_PATH' }, async t => {
  const http = require('node:http');
  const admin = require('../api/admin');
  const jalankan = require('node:util').promisify(require('node:child_process').execFile);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pustaka-login-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));
  process.env.ADMIN_PASSWORD = 'sandi-hanya-untuk-uji';
  process.env.SESSION_SECRET = 'hanya-untuk-uji-jangan-digunakan-di-server';
  let origin;
  const server = http.createServer((req, res) => {
    if (req.url !== '/') { res.writeHead(204).end(); return; }
    if (req.method === 'POST') {
      origin = req.headers.origin;
      req.resume();
      res.end('Selesai');
      return;
    }
    // Gunakan header dan formulir asli. Biarkan Chrome membuat header POST.
    const kirim = res.end.bind(res);
    res.status = code => { res.statusCode = code; return res; };
    res.end = html => kirim(html.replace('</body>',
      '<script>document.querySelector("#sandi").value="uji"; document.querySelector("form button").click()</script></body>'));
    admin(req, res);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => { server.close(); server.closeAllConnections(); });
  const url = 'http://127.0.0.1:' + server.address().port;
  await jalankan(browser, ['--headless', '--disable-background-networking', '--user-data-dir=' + dir,
    '--virtual-time-budget=2000', '--dump-dom', url], {timeout:30000, windowsHide:true});
  assert.equal(origin, url);
});

async function runInBrowser() {
  const el = id => document.getElementById(id);
  const check = (ok, name) => { if (!ok) throw new Error(name); };
  const koleksi = () => ambilData(KEY_KOLEKSI);
  const pinjam = () => ambilData(KEY_PINJAM);
  const input = (id, value) => {
    el(id).value = value;
    el(id).dispatchEvent(new Event('input', { bubbles: true }));
  };
  const fit = () => {
    for (const node of document.querySelectorAll('.halaman.aktif button, .halaman.aktif input, .halaman.aktif select')) {
      check(node.getBoundingClientRect().right <= innerWidth + 1, 'lebar ' + node.outerHTML);
    }
  };
  const request = [];
  document.head.appendChild = script => {
    const params = new URL(script.src).searchParams;
    request.push(params);
    queueMicrotask(() => window[params.get('callback')]({ status: 'ok' }));
  };
  window.fetch = () => { throw Error('Tidak boleh mengakses jaringan'); };
  tanya = async () => true;
  check(normalisasiIsbn('0-13-110362-8').isbn13 === '9780131103627', 'konversi');
  check(normalisasiIsbn('0-8044-2957-x').valid, 'ISBN X');
  for (const salah of ['0-13-110362-9', '4006381333931', '9780131103620', 'abc9780131103627']) {
    check(!normalisasiIsbn(salah).valid, 'ISBN salah ' + salah);
  }
  check(tanggalLokal(hitungJatuhTempo('2024-02-28', 2)) === '2024-03-01', 'tanggal');
  await bukaScanner();
  check(el('pesan').offsetWidth && !el('area-scan').offsetWidth, 'pemindai tidak tersedia');
  window.Html5QrcodeSupportedFormats = {EAN_13: 9};
  let camera, scan, allow;
  window.Html5Qrcode = class {
    constructor(reader, options) {
      check(reader === 'reader' && options.formatsToSupport.join() === '9', 'format kamera');
    }
    async start(source, config, callback) {
      scan = callback;
      await new Promise(resolve => { allow = resolve; });
      camera = true;
    }
    async stop() { camera = false; }
    clear() {}
  };
  const opening = bukaScanner();
  await tutupScanner();
  allow();
  await opening;
  check(camera === false && !el('area-scan').offsetWidth, 'tutup sebelum izin');
  tampilFormManual();
  fit();
  input('isbn', '0-13-110362-8');
  input('judul', 'Buku, "Uji"');
  input('mapel', 'IPA');
  input('kelas', '7');
  input('nomor-induk-awal', 'BK-009');
  input('jumlah', '-1');
  await simpanBuku();
  check(!koleksi().length && !request.length, 'jumlah negatif');
  input('jumlah', '3');
  const set = Storage.prototype.setItem;
  Storage.prototype.setItem = function (key, value) {
    if (key === KEY_KOLEKSI) throw Error('penuh');
    set.call(this, key, value);
  };
  await simpanBuku();
  Storage.prototype.setItem = set;
  check(!koleksi().length && !ambilData(KEY_TABEL_INDUK).length && !request.length, 'rollback');
  await simpanBuku();
  check(koleksi().map(k => k.nomorInduk).join() === 'BK-009,BK-010,BK-011', 'nomor');
  check(request.length === 3 && new Set(request.map(p => p.get('callback'))).size === 3, 'JSONP paralel');
  check(el('stat-didata').textContent === '3' && el('pesan').offsetWidth, 'beranda');
  tampilFormManual();
  const openingAgain = bukaScanner();
  allow();
  await openingAgain;
  await scan('4006381333931');
  check(camera === true, 'abaikan kode produk');
  await scan('9780131103627');
  check(camera === false, 'kamera tutup setelah ISBN');
  check(el('mapel').value === 'IPA' && el('kelas').value === '7' && el('judul').value, 'master');
  input('jumlah', '2');
  input('nomor-induk-awal', 'BK-008');
  await simpanBuku();
  check(koleksi().length === 3 && request.length === 3, 'duplikat');
  input('isbn', '9780201633610');
  check(!el('judul').value, 'data lama');
  const lookup = cariBuku;
  let finish;
  cariBuku = () => new Promise(resolve => { finish = resolve; });
  const pending = cariManual();
  input('judul', 'Judul manual');
  finish({status:'google', data:{judul:'Terlambat'}});
  await pending;
  cariBuku = lookup;
  check(el('judul').value === 'Judul manual', 'pencarian usang');

  gantiHalaman('koleksi');
  document.querySelectorAll('.chip')[3].click();
  input('cari-koleksi', 'BK-010');
  const aksi = selector => document.querySelector('.kartu-buku-aksi ' + selector);
  fit();
  check(aksi('select').value === koleksi()[1].id, 'pilihan nomor induk');
  aksi('button').click();
  input('edit-nomor-induk', 'BK-009');
  simpanEditBuku();
  check(koleksi()[1].nomorInduk === 'BK-010', 'duplikat saat edit');
  input('edit-nomor-induk', 'BK-020');
  simpanEditBuku();
  check(koleksi()[1].nomorInduk === 'BK-020', 'edit eksemplar');
  gantiHalaman('pinjam');
  el('daftar-pilih-buku').children[1].click();
  await simpanPinjam();
  check(!pinjam().length && el('pilih-siswa').disabled, 'hanya siswa terdaftar');

  const siswa = () => ambilData(KEY_SISWA);
  el('form-peminjam').querySelector('button').click();
  input('nama-siswa', '  Siswa   Uji  ');
  input('kelas-siswa', '7a');
  input('nis-siswa', '0012');
  el('form-siswa').requestSubmit();
  check(siswa().length === 1 && siswa()[0].nama === 'Siswa Uji' && siswa()[0].kelas === '7A', 'daftar saat pinjam');
  check(el('pilih-siswa').value === siswa()[0].id && bukuDipilihPinjam.nomorInduk === 'BK-020', 'buku dan siswa terpilih');
  gantiHalaman('siswa');
  fit();
  bukaFormSiswa();
  input('nama-siswa','Siswa Lain');
  input('kelas-siswa','7B');
  input('nis-siswa','0012');
  simpanSiswa();
  check(siswa().length === 1 && dialogSiswa.open, 'NIS unik');
  input('nama-siswa','siswa uji');
  input('kelas-siswa','7A');
  input('nis-siswa','');
  simpanSiswa();
  check(siswa().length === 1 && dialogSiswa.open, 'duplikat nama dan kelas');
  input('nis-siswa','0013');
  simpanSiswa();
  check(siswa().length === 2, 'dua siswa dengan nama sama');
  input('cari-siswa', '0012');
  check(el('daftar-siswa').children.length === 1, 'cari siswa');
  gantiHalaman('pinjam');
  input('cari-peminjam','0012');
  check(el('pilih-siswa').options.length === 2 && el('pilih-siswa').value === '', 'cari peminjam');
  input('pilih-siswa', siswa()[0].id);
  input('lama-pinjam', '31');
  await simpanPinjam();
  check(!pinjam().length, 'lama pinjam');
  input('lama-pinjam', '7');
  await simpanPinjam();
  fit();
  check(pinjam().length === 1 && el('daftar-pilih-buku').children.length === 2, 'pinjam');
  check(pinjam()[0].siswaId === siswa()[0].id && pinjam()[0].nisSiswa === '0012', 'transaksi siswa');
  check(!el('pilih-siswa').value, 'pilihan dibersihkan');
  const params = request.find(p => p.get('action') === 'peminjaman');
  check(params.get('namaSiswa') === siswa()[0].id && params.get('kelasSiswa') === '-' && !params.has('nisSiswa'), 'identitas tidak masuk URL');
  await ubahArsipSiswa(siswa()[0]);
  check(!siswa()[0].arsip, 'cegah arsip dengan pinjaman aktif');
  input('cari-pengembalian', '0013');
  check(!el('list-pinjam-aktif').querySelector('button'), 'pencarian pengembalian');
  input('cari-pengembalian', '0012');
  check(el('list-pinjam-aktif').querySelector('button'), 'temukan pengembalian');
  pilihBukuPinjam(koleksi()[1], 'Uji');
  input('pilih-siswa', siswa()[1].id);
  await simpanPinjam();
  check(pinjam().length === 1, 'pinjam ganda');
  const create = URL.createObjectURL;
  const click = HTMLAnchorElement.prototype.click;
  let csvBlob;
  URL.createObjectURL = blob => { csvBlob = blob; return 'blob:test'; };
  HTMLAnchorElement.prototype.click = () => {};
  eksporCSV();
  const rows = (await csvBlob.text()).split('\n').map(parseCSVLine);
  check(rows[2][8] === 'dipinjam' && rows[1][8] === 'tersedia' && rows[1][2] === 'Buku, "Uji"', 'status CSV');
  unduhTemplateCSV();
  const examples = (await csvBlob.text()).split('\n').slice(1, 4);
  check(examples.every(line => normalisasiIsbn(parseCSVLine(line)[0]).valid), 'template CSV');
  URL.createObjectURL = create;
  HTMLAnchorElement.prototype.click = click;
  await hapusBuku(koleksi()[1].id);
  check(koleksi().length === 3, 'hapus saat dipinjam');
  await kembalikanBuku(pinjam()[0].id);
  check(el('daftar-pilih-buku').children.length === 3 && !nomorDipinjam().size, 'kembali');
  gantiHalaman('siswa');
  check(el('daftar-siswa').querySelector('summary').textContent.includes('(1)'), 'riwayat siswa');
  bukaFormSiswa(siswa()[0]);
  input('kelas-siswa', '8B');
  simpanSiswa();
  check(siswa()[0].kelas === '8B' && pinjam()[0].kelasSiswa === '7A', 'kelas lama di riwayat');
  await ubahArsipSiswa(siswa()[0]);
  gantiHalaman('pinjam');
  check(siswa()[0].arsip && el('pilih-siswa').options.length === 2, 'hilangkan arsip dari pilihan peminjam');
  await ubahArsipSiswa(siswa()[0]);
  check(!siswa()[0].arsip, 'aktifkan lagi');
  await hapusBuku(koleksi()[1].id);
  check(koleksi().length === 2 && !koleksi().some(k => k.nomorInduk === 'BK-020'), 'hapus');
  check(request.map(p => p.get('action')).join() === 'buku,buku,buku,peminjaman,kembali', 'urutan Sheets');
  const csv = 'ISBN,Judul,Mapel,Kelas\n9780201633610,"A, B",IPA,9\n9780201633610,Duplikat\n123,Salah';
  importCSV({files:[new File([csv], 'uji.csv')]});
  await new Promise(resolve => setTimeout(resolve, 100));
  check(ambilData(KEY_TABEL_INDUK).length === 2 && (await cariBuku('9780201633610')).data.judul === 'A, B', 'CSV');
}

async function runLoanScan() {
  const el = id => document.getElementById(id);
  const check = (ok, msg) => { if (!ok) throw Error(msg); };
  const buku = [
    {isbn:'0-13-110362-8', judul:'Buku satu'},
    {isbn:'9780201633610', judul:'Buku dua'}
  ];
  const eksemplar = [
    {id:'a', nomorInduk:'BK-001', isbn:buku[0].isbn},
    ...Array.from({length:18}, (_, i) => ({id:'b'+i, nomorInduk:'B-'+(10+i), isbn:buku[1].isbn}))
  ];
  simpanData(KEY_TABEL_INDUK, buku);
  simpanData(KEY_KOLEKSI, eksemplar);
  simpanData(KEY_SISWA, [{id:'satu', nama:'Uji', kelas:'7A', nis:'', arsip:false}]);
  const pinjam = n => ({nomorInduk:n, status:'dipinjam', tanggalPinjam:'2026-12-01', lamaPinjam:7});
  simpanData(KEY_PINJAM, [pinjam('B-10')]);
  const aktivitas = [];
  window.fetch = () => { aktivitas.push('fetch'); throw Error('Akses jaringan'); };
  document.head.appendChild = () => aktivitas.push('jsonp');
  window.Html5QrcodeSupportedFormats = {EAN_13:9, CODE_128:5, CODE_39:3};
  let pindai;
  window.Html5Qrcode = class {
    constructor(reader, config) {
      check(reader === 'reader' && config.formatsToSupport.join() === '9,5,3', 'format peminjaman');
    }
    async start(camera, options, done) { pindai = done; }
    async stop() {}
    clear() {}
  };
  const scan = async kode => {
    el('scan-pinjam').click();
    await Promise.resolve();
    check(el('area-scan').classList.contains('aktif'), 'kamera terbuka');
    await pindai(kode);
    check(!el('area-scan').classList.contains('aktif') && el('hal-pinjam').classList.contains('aktif'), 'tetap di Pinjam');
  };
  el('nav-pinjam').click();
  el('pilih-siswa').value = 'satu';
  el('lama-pinjam').value = '14';
  await scan('9780131103627');
  check(bukuDipilihPinjam?.id === 'a' && el('buku-terpilih').textContent.includes('BK-001'), 'ISBN-10 dan ISBN-13 cocok');
  el('scan-pinjam').click();
  await Promise.resolve();
  await tutupScanner();
  check(bukuDipilihPinjam?.id === 'a', 'batal scan mempertahankan pilihan');
  await scan('9780201633610');
  const daftar = el('daftar-pilih-buku');
  check(!bukuDipilihPinjam && !daftar.hidden && daftar.children.length === 17 && !daftar.textContent.includes('B-10'), 'semua nomor tersedia');
  daftar.lastElementChild.click();
  check(bukuDipilihPinjam.nomorInduk === 'B-27', 'pilih nomor di luar 15 pertama');
  await scan('B-10');
  check(!bukuDipilihPinjam && el('info-buku-pinjam').textContent.includes('sedang dipinjam'), 'cegah buku tidak tersedia');
  await scan('B-11');
  check(bukuDipilihPinjam?.nomorInduk === 'B-11', 'label nomor induk');
  await scan('B-1');
  check(!bukuDipilihPinjam && el('info-buku-pinjam').textContent.includes('tidak ditemukan'), 'tolak kecocokan sebagian');
  simpanData(KEY_PINJAM, eksemplar.slice(1,-1).map(b => pinjam(b.nomorInduk)));
  await scan('9780201633610');
  check(!bukuDipilihPinjam && daftar.children.length === 1, 'tetap cocokkan nomor bila hanya satu tersisa');
  simpanData(KEY_PINJAM, eksemplar.slice(1).map(b => pinjam(b.nomorInduk)));
  await scan('9780201633610');
  check(!bukuDipilihPinjam && el('info-buku-pinjam').textContent.includes('Semua eksemplar'), 'semua dipinjam');
  await scan('BK-001');
  check(el('pilih-siswa').value === 'satu' && el('lama-pinjam').value === '14', 'data peminjam tetap utuh');
  check(aktivitas.length === 0 && ambilData(KEY_PINJAM).length === 18, 'scan tidak menulis transaksi');
  el('cari-buku-pinjam').value = 'buku satu';
  el('cari-buku-pinjam').dispatchEvent(new Event('input'));
  check(!bukuDipilihPinjam && !daftar.hidden && daftar.children.length === 1, 'beralih ke pencarian manual');
  await scan('9780131103627');
  document.head.appendChild = script => {
    const params = new URL(script.src).searchParams;
    aktivitas.push(params.get('action'));
    queueMicrotask(() => window[params.get('callback')]({status:'ok'}));
  };
  await simpanPinjam();
  check(ambilData(KEY_PINJAM).at(-1).nomorInduk === 'BK-001' && aktivitas.join() === 'peminjaman', 'simpan hasil scan satu kali');
  check(!bukuDipilihPinjam && !kodeScanPinjam && !el('cari-buku-pinjam').value, 'reset setelah simpan');
}

async function runTwoAdmins() {
  const check = (ok, name) => { if (!ok) throw new Error(name); };
  const tunggu = () => new Promise(resolve => setTimeout(resolve, 30));
  const el = id => document.getElementById(id);
  const profil = {id:'S-123', nama:'Siswa Lokal', kelas:'VII', nis:'01234567890123', arsip:false};
  const buku = {nomorInduk:'001', isbn:'9780131103627', judul:'Buku Admin A', tanggalInput:'2026-12-21'};
  const lain = {id:'P77', siswaId:'S-567', ...buku, tanggalPinjam:'2026-12-21', lamaPinjam:7, status:'dipinjam'};
  const sheet = {status:'ok', koleksi:[buku], peminjaman:[], dilewati:1};
  const pinjam = () => ambilData(KEY_PINJAM);
  let gagal = false;
  let konflik = true;
  let permintaan = [];
  tanya = async () => true;
  await tunggu();
  check(el('hal-pinjam').querySelector('.info-sinkron').textContent.includes('Apps Script'), 'pemberitahuan deployment lama');
  simpanData(KEY_SISWA, [profil], KEY_KOLEKSI, [{id:'x', nomorInduk:'002', isbn:'9780306406157', sheets:'jaringan'}]);
  window.fetch = async (url, config) => {
    const data = JSON.parse(config.body);
    permintaan.push(data);
    if (gagal) throw Error('putus');
    if (data.action === 'status') return Response.json({status:'ok', sheetName:'Sheet1', sinkron:true});
    if (data.action === 'sinkron') return Response.json(sheet);
    if (data.action === 'peminjaman') {
      if (konflik) {
        sheet.peminjaman.push(lain);
        return Response.json({status:'duplicate', code:'dipinjam'});
      }
      sheet.peminjaman.push({...lain, id:data.id, siswaId:data.namaSiswa, status:'dipinjam'});
    }
    if (data.action === 'kembali') sheet.peminjaman.find(p => p.id === data.id).status = 'kembali';
    return Response.json({status:'ok'});
  };
  gantiHalaman('pinjam');
  el('hal-pinjam').querySelector('.panel-sinkron button').click();
  await tunggu();
  check(ambilData(KEY_KOLEKSI).length === 2 && el('daftar-pilih-buku').children.length === 1, 'buku Sheets tanpa scan, antrean tetap ada');
  check(el('hal-pinjam').querySelector('.info-sinkron').textContent.includes('1 baris'), 'peringatan baris kosong');
  cariBukuDariScan(buku.isbn);
  check(bukuDipilihPinjam?.nomorInduk === '001', 'ISBN dan nol awal');
  pilihSiswa.value = profil.id;
  await simpanPinjam();
  await tunggu();
  check(pinjam().length === 1 && pinjam()[0].id === lain.id && !bukuDipilihPinjam, 'tolak peminjaman ganda');
  check(pilihSiswa.value === profil.id && el('list-pinjam-aktif').textContent.includes(lain.siswaId), 'pilihan siswa tetap ada');
  gagal = true;
  await kembalikanBuku(lain.id);
  await tunggu();
  check(pinjam()[0].status === 'dipinjam', 'gagal sinkron dan gagal kembali mempertahankan data');
  gagal = false;
  await kembalikanBuku(lain.id);
  check(sheet.peminjaman[0].status === 'kembali', 'admin B mengembalikan buku admin A');
  konflik = false;
  cariBukuDariScan('001');
  await Promise.all([simpanPinjam(), simpanPinjam()]);
  check(pinjam().length === 2 && sheet.peminjaman.length === 2, 'satu peminjaman baru');
  check(!JSON.stringify(permintaan).includes(profil.nama) && !JSON.stringify(permintaan).includes(profil.nis), 'identitas hanya lokal');
  sheet.peminjaman[1].status = 'kembali';
  await sinkronkan(true);
  check(pinjam()[1].namaSiswa === profil.nama && pinjam()[1].status === 'kembali', 'nama lokal dan status terbaru');
  check(ambilData(KEY_KOLEKSI).length === 2 && el('daftar-pilih-buku').children.length === 1, 'tidak menggandakan data');
  cariBukuDariScan('001');
  sheet.peminjaman[1].status = 'dipinjam';
  await sinkronkan(true);
  check(!bukuDipilihPinjam && !el('daftar-pilih-buku').children.length, 'pilihan kedaluwarsa dibatalkan');
  const draf = {isbn:'9780306406157', judul:'Draf perangkat'};
  simpanData(KEY_TABEL_INDUK, [...ambilData(KEY_TABEL_INDUK), draf]);
  sheet.koleksi.push({...draf, nomorInduk:'002', judul:'Judul di Sheets'});
  await sinkronkan(true);
  await sinkronkan(true);
  const lokal = ambilData(KEY_KOLEKSI).filter(k => k.nomorInduk === '002');
  check(lokal.length === 2 && lokal[0].sheets === 'berbeda' && lokal[0].rincianLokal.judul === draf.judul, 'pertahankan draf berbeda');
  cariBukuDariScan('002');
  check(bukuDipilihPinjam?.judul === 'Judul di Sheets', 'hanya versi Sheets bisa dipinjam');
}

async function runMobileSync() {
  const el = id => document.getElementById(id);
  const check = (ok, name) => { if (!ok) throw new Error(name); };
  const koleksi = () => ambilData(KEY_KOLEKSI);
  const tunggu = () => new Promise(resolve => setTimeout(resolve, 25));
  const panggilan = [];
  const sheet = new Map();
  let respons = 'putus';
  tanya = async () => true;
  document.body.dataset.sesi = String(Date.now() + 600000);
  document.body.dataset.sheets = 'server';
  Object.defineProperty(navigator, 'onLine', { configurable: true, value: false });
  window.fetch = async (url, config) => {
    check(url === '/api/admin' && config.method === 'POST', 'HP harus lewat server admin');
    const data = JSON.parse(config.body);
    panggilan.push(data);
    if (data.action === 'status') return Response.json({status:'ok', sheetName:'Koleksi Uji'});
    if (respons === 'konflik') return Response.json({status:'duplicate', code:'konflik'});
    if (respons === 'akses') return Response.json({status:'error', code:'akses'});
    sheet.set(data.nomorInduk, data.isbn);
    if (respons === 'putus') throw Error('koneksi putus saat menerima respons');
    return Response.json({status:'ok'});
  };
  function buku(nomor) {
    tampilFormManual();
    for (const [id, nilai] of Object.entries({isbn:'9780131103627', judul:'Buku HP',
      mapel:'IPA', kelas:'7', 'nomor-induk-awal':nomor})) el(id).value = nilai;
    return simpanBuku();
  }
  window.dispatchEvent(new Event('offline'));
  await buku('HP-001');
  check(!panggilan.length && koleksi()[0].sheets === 'antre', 'simpan saat offline');
  check(el('ringkasan-sheets').textContent.includes('online'), 'status offline');
  Object.defineProperty(navigator, 'onLine', {configurable:true, value:true});
  window.dispatchEvent(new Event('online'));
  await tunggu();
  check(sheet.size === 1 && koleksi()[0].sheets === 'jaringan', 'konfirmasi hilang');
  check(el('ulang-sheets').offsetWidth && !el('ulang-sheets').disabled, 'tombol kirim ulang');
  respons = 'ok';
  el('ulang-sheets').click();
  await tunggu();
  check(panggilan.length === 2 && sheet.size === 1 && koleksi()[0].sheets === 'terkirim', 'ulangi tanpa duplikat');
  check(!el('ulang-sheets').offsetWidth && el('ringkasan-sheets').textContent.includes('dikonfirmasi'), 'sukses');
  await cekSheets();
  check(el('hasil-cek-sheets').textContent.includes('Koleksi Uji') && sheet.size === 1, 'cek tanpa menulis');
  respons = 'konflik';
  await buku('HP-002');
  check(koleksi()[1].sheets === 'konflik', 'nomor bentrok');
  const lama = koleksi();
  delete lama[0].sheets;
  simpanData(KEY_KOLEKSI, lama);
  await kirimBukuTertunda(false, true);
  check(panggilan.length === 4, 'jangan kirim otomatis data lama atau konflik');
  gantiHalaman('koleksi');
  const select = document.querySelector('.kartu-buku-aksi select');
  select.selectedIndex = 1;
  select.onchange();
  check(document.querySelector('.status-kiriman span').textContent.includes('ISBN lain'), 'info bentrok');
  select.selectedIndex = 0;
  select.onchange();
  respons = 'akses';
  document.querySelector('.status-kiriman button').click();
  await tunggu();
  check(koleksi()[0].sheets === 'akses', 'kirim manual eksemplar lama');
  const fetchAsli = window.fetch;
  const lookup = [];
  window.fetch = async url => {
    lookup.push(url);
    if (url === '/api/admin') return Response.json({status:'error', code:'versi'}, {status:502});
    return Response.json({totalItems:0});
  };
  document.head.appendChild = () => { throw Error('GET ke skrip lama'); };
  pemeriksaanProxy = null;
  check(await cariPerpusnas('9780131103627') === null, 'lewati skrip lama');
  await cariGoogleBooks('9780131103627');
  check(lookup.length === 2 && lookup[1].startsWith('https://www.googleapis.com/books/'), 'pencarian langsung saat doPost tidak ada');
  window.fetch = fetchAsli;
  document.body.dataset.sheets = 'lokal';
  await buku('HP-003');
  check(koleksi()[2].sheets === 'lokal' && panggilan.length === 5, 'mode lokal');
}

for (const [name, run] of [
  ['Alur PustakaSMP di Chrome tanpa akses ke Google Sheets', runInBrowser],
  ['Scan saat pinjam memilih buku tersedia dan mempertahankan data siswa', runLoanScan],
  ['Dua admin berbagi koleksi, menolak pinjaman ganda dan memproses pengembalian', runTwoAdmins],
  ['Pengiriman dari HP saat offline, koneksi putus, data lama dan nomor bentrok', runMobileSync]
]) test(name, { skip: !browser && 'Set CHROME_PATH' }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pustaka-test-'));
  try {
    const html = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8')
      .replace(/<script[^>]*src=[^>]*><\/script>/g, '')
      .replace(/const WEB_APP_URL = .*?;/, "const WEB_APP_URL = 'https://example.invalid/exec';")
      .replace('<script>', run === runTwoAdmins ? `<script>
        document.body.dataset.sheets = 'server';
        document.body.dataset.sesi = String(Date.now() + 600000);
        window.fetch = async () => Response.json({status:'ok', sheetName:'Sheet1'});
      ` : '<script>')
      .replace('</body>', () => '<script>('+run.toString()+')().then(()=>document.body.textContent="LULUS",e=>document.body.textContent="GAGAL "+e.stack)</script></body>');
    const file = path.join(dir, 'index.html');
    fs.writeFileSync(file, html);
    fs.copyFileSync(path.join(__dirname, '../style.css'), path.join(dir, 'style.css'));
    const result = spawnSync(browser, ['--headless', '--disable-background-networking',
      '--user-data-dir=' + path.join(dir, 'profile'), '--window-size=375,800',
      '--virtual-time-budget=3000', '--dump-dom', pathToFileURL(file).href],
      { encoding: 'utf8', timeout: 30000, windowsHide: true });
    assert.equal(result.status, 0, String(result.error || result.stderr));
    assert.ok(/<body\b[^>]*>LULUS\s*<\/body>/.test(result.stdout), result.stdout.slice(-850) + result.stderr.slice(-400));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
  }
});
