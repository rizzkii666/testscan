const { test } = require('node:test');
const assert = require('node:assert/strict');
const admin = require('../api/admin');

async function request(body, cookie, origin = 'https://pustaka.test') {
  const req = {
    method: body ? 'POST' : 'GET',
    body,
    headers: {host:'pustaka.test', origin, cookie}
  };
  const res = {
    headers: {},
    setHeader(name, value) { this.headers[name] = value; },
    status(code) { this.code = code; return this; },
    end(html) { this.html = html; },
    json(data) { this.data = data; }
  };
  await admin(req, res);
  return res;
}

test('Halaman dan transaksi admin memerlukan sesi yang valid', async t => {
  delete process.env.ADMIN_PASSWORD;
  assert.equal((await request()).code, 503);
  process.env.ADMIN_PASSWORD = 'sandi-hanya-untuk-uji';
  process.env.SESSION_SECRET = 'hanya-untuk-uji-jangan-digunakan-di-server';
  delete process.env.SHEETS_TOKEN;
  delete process.env.SHEETS_WEB_APP_URL;
  const masuk = {aksi:'masuk', sandi:process.env.ADMIN_PASSWORD};
  const transaksi = {action:'kembali', id:'P1'};
  const awal = await request();
  assert.match(awal.html, /Masuk Admin/);
  assert.doesNotMatch(awal.html, /hal-siswa/);
  assert.equal((await request(transaksi)).code, 401);
  assert.equal((await request({action:'sinkron'})).code, 401);
  assert.equal((await request({...masuk, sandi:'salah'})).code, 401);
  assert.equal((await request(masuk, '', 'https://lain.test')).code, 403);
  const asalKosong = await request(masuk, '', 'null');
  assert.equal(asalKosong.code, 403);
  assert.match(asalKosong.html, /masuk kembali/);
  assert.equal(asalKosong.headers['Set-Cookie'], undefined);
  const login = await request(masuk);
  assert.equal(login.code, 303);
  assert.match(login.headers['Set-Cookie'], /HttpOnly; Secure; SameSite=Strict/);
  const cookie = login.headers['Set-Cookie'].split(';')[0];
  const halaman = await request(null, cookie);
  assert.match(halaman.html, /hal-siswa/);
  assert.match(halaman.html, /data-sheets="lokal"/);
  assert.ok(!halaman.html.includes(process.env.ADMIN_PASSWORD));
  assert.equal((await request(transaksi, cookie)).code, 503);
  process.env.SHEETS_WEB_APP_URL = 'https://example.invalid/exec';
  process.env.SHEETS_TOKEN = 'khusus-server';
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url, process.env.SHEETS_WEB_APP_URL);
    assert.equal(JSON.parse(options.body).token, process.env.SHEETS_TOKEN);
    const payload = JSON.parse(options.body);
    if (payload.action === 'status') return Response.json({status:'ok', sheetName:'Sheet1', token:payload.token});
    if (payload.action === 'sinkron') return Response.json({status:'ok', koleksi:[{nomorInduk:'001'}],
      peminjaman:[{id:'P1',siswaId:'S-1',namaSiswa:'Privat',nisSiswa:'123'}],token:payload.token});
    if (payload.action === 'buku') return new Response('<html>Perlu login</html>');
    return Response.json({status:'ok'});
  });
  assert.equal((await request(transaksi, cookie)).data.status, 'ok');
  assert.ok(!(await request(null, cookie)).html.includes(process.env.SHEETS_TOKEN));
  assert.deepEqual((await request({action:'status'}, cookie)).data, {status:'ok', sheetName:'Sheet1'});
  assert.equal((await request({action:'buku'}, cookie)).data.code, 'versi');
  const salinan = (await request({action:'sinkron'},cookie)).data;
  assert.equal(salinan.koleksi[0].nomorInduk,'001');
  assert.equal(salinan.peminjaman[0].siswaId,'S-1');
  assert.ok(!('namaSiswa' in salinan.peminjaman[0]) && !('token' in salinan));
  const keluar = await request({aksi:'keluar'}, cookie);
  assert.match(keluar.headers['Set-Cookie'], /Max-Age=0/);
  const nanti = Date.now() + 9 * 60 * 60 * 1000;
  t.mock.method(Date, 'now', () => nanti);
  assert.equal((await request(transaksi, cookie)).code, 401);
  assert.doesNotMatch((await request(null, cookie)).html, /hal-siswa/);
});
