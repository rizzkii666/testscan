const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { createHmac, timingSafeEqual } = require('node:crypto');

const app = readFileSync(join(process.cwd(), 'index.html'), 'utf8');
const masaSesi = 8 * 60 * 60;

function cocok(a, b) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

function halamanMasuk(pesan = '') {
  return '<!doctype html><html lang="id"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<link rel="stylesheet" href="/style.css"><title>Masuk Admin | PustakaSMP</title></head>' +
    '<body><main class="halaman aktif masuk-admin"><form method="post" action="/" class="kartu">' +
    '<p class="label-admin">PustakaSMP</p><h1>Masuk Admin Perpustakaan</h1>' +
    '<input type="hidden" name="aksi" value="masuk">' +
    '<label for="sandi">Kata sandi admin</label><input id="sandi" type="password" required ' +
    'autocomplete="current-password" name="sandi" maxlength="256">' +
    '<p class="pesan-error-kolom aktif" role="alert">' + pesan + '</p>' +
    '<button class="btn btn-primer">Masuk</button></form></main></body></html>';
}

module.exports = async function admin(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  // Formulir POST perlu mengirim Origin ke situs ini untuk pemeriksaan di bawah.
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  const { ADMIN_PASSWORD: sandi, SESSION_SECRET: kunci, SHEETS_TOKEN, SHEETS_WEB_APP_URL } = process.env;
  if (!sandi || sandi.length < 12 || sandi.length > 256 || !kunci || kunci.length < 32) {
    return res.status(503).end('Akses admin belum dikonfigurasi. Periksa ADMIN_PASSWORD dan SESSION_SECRET di Vercel.');
  }
  const tanda = waktu => createHmac('sha256', kunci).update(JSON.stringify([sandi, waktu])).digest('hex');
  const cookie = (req.headers.cookie || '').match(/(?:^|;\s*)__Host-pustaka=(\d+)\.([a-f0-9]{64})(?:;|$)/);
  const aktif = cookie && +cookie[1] > Date.now() && cocok(cookie[2], tanda(+cookie[1]));
  const sesi = waktu => {
    const nilai = waktu ? waktu + '.' + tanda(waktu) : '';
    res.setHeader('Set-Cookie', '__Host-pustaka=' + nilai +
      '; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=' + (waktu ? masaSesi : 0));
    res.setHeader('Location', '/');
    return res.status(303).end();
  };

  if (req.method === 'POST') {
    if (req.headers.origin !== 'https://' + req.headers.host) {
      return res.status(403).end(halamanMasuk('Asal permintaan tidak dapat diverifikasi. Buka situs ini langsung di browser, lalu masuk kembali.'));
    }
    const data = req.body || {};
    if (data.aksi === 'keluar') return sesi(0);
    if (data.aksi === 'masuk') {
      if (typeof data.sandi !== 'string' || !cocok(data.sandi, sandi)) {
        return res.status(401).end(halamanMasuk('Kata sandi salah.'));
      }
      return sesi(Date.now() + masaSesi * 1000);
    }
    if (!aktif) return res.status(401).end();
    if (!['buku', 'peminjaman', 'kembali', 'status', 'sinkron'].includes(data.action)) return res.status(400).end();
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    if (!SHEETS_TOKEN || !SHEETS_WEB_APP_URL) return res.status(503).json({ status: 'error', code: 'lokal' });
    try {
      const response = await fetch(SHEETS_WEB_APP_URL, {
        method: 'POST',
        body: JSON.stringify({ ...data, callback: '', token: SHEETS_TOKEN }),
        signal: AbortSignal.timeout(15000)
      });
      if (response.ok === false) {
        const code = [401, 403].includes(response.status) ? 'akses' : 'server';
        return res.status(502).json({ status: 'error', code });
      }
      const hasil = await response.json();
      if (!['ok', 'error', 'duplicate'].includes(hasil?.status)) {
        return res.status(502).json({ status: 'error', code: 'versi' });
      }
      const reply = { status: hasil.status };
      if (['akses', 'sheet', 'konflik', 'berbeda', 'dipinjam', 'koleksi', 'tab', 'nomorGanda', 'barisPinjam'].includes(hasil.code)) reply.code = hasil.code;
      if (data.action === 'status' && hasil.status === 'ok') {
        if (!hasil.sheetName) return res.status(502).json({ status: 'error', code: 'versi' });
        reply.sheetName = hasil.sheetName;
        if (hasil.sinkron === true) reply.sinkron = true;
      }
      if (data.action === 'sinkron' && hasil.status === 'ok') {
        if (!Array.isArray(hasil.koleksi) || !Array.isArray(hasil.peminjaman)) {
          return res.status(502).json({status: 'error', code: 'versi'});
        }
        reply.koleksi = hasil.koleksi.map(({isbn, judul, penulis, penerbit, tahun, mapel, kelas, nomorInduk, tanggalInput}) =>
          ({isbn, judul, penulis, penerbit, tahun, mapel, kelas, nomorInduk, tanggalInput}));
        reply.peminjaman = hasil.peminjaman.map(({id, siswaId, nomorInduk, isbn, judul, tanggalPinjam, lamaPinjam, tanggalKembali, status}) =>
          ({id, siswaId, nomorInduk, isbn, judul, tanggalPinjam, lamaPinjam, tanggalKembali, status}));
        reply.dilewati = Number(hasil.dilewati) || 0;
      }
      return res.status(200).json(reply);
    } catch (err) {
      const code = err.name === 'TimeoutError' ? 'timeout' : err.name === 'SyntaxError' ? 'versi' : 'server';
      return res.status(502).json({ status: 'error', code });
    }
  }

  if (req.method !== 'GET' && req.method !== 'HEAD') return res.status(405).end();
  if (!aktif) return res.status(200).end(halamanMasuk());
  const mode = SHEETS_TOKEN && SHEETS_WEB_APP_URL ? 'server' : 'lokal';
  const halaman = app.replace('<body>', '<body data-sesi="' + cookie[1] + '" data-sheets="' + mode + '">')
    .replace(/const WEB_APP_URL = '.*?';/, () => 'const WEB_APP_URL = ' +
      JSON.stringify(SHEETS_WEB_APP_URL || '').replace(/</g, '\\u003c') + ';');
  return res.status(200).end(halaman);
};
