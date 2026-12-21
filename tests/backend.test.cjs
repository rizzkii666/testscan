const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

function backend(file) {
  const sheets = {};
  const ss = {
    getSheetByName: name => sheets[name],
    insertSheet(name) {
      const rows = [];
      return sheets[name] = {
        rows,
        getLastRow: () => rows.length,
        getMaxRows: () => 1000,
        appendRow: row => rows.push(row),
        getDataRange: () => ({getValues: () => rows}),
        getRange(row, col, height = 1, width = 1) {
          const getValues = () => rows.slice(row - 1, row - 1 + height)
            .map(r => r.slice(col - 1, col - 1 + width));
          return {
            setNumberFormat() {}, setFontWeight() {}, getValues,
            getDisplayValues: () => getValues().map(r => r.map(String)),
            setValues(values) {
              assert.equal(values.length, height);
              values.forEach((r, i) => {
                assert.equal(r.length, width);
                const target = rows[row - 1 + i] ||= [];
                r.forEach((value, j) => { target[col - 1 + j] = value; });
              });
            }
          };
        },
        setFrozenRows() {}
      };
    }
  };
  const context = vm.createContext({
    PropertiesService: {getScriptProperties: () => ({ getProperty: () => null })},
    SpreadsheetApp: { openById: () => ss, getActiveSpreadsheet: () => ss, flush() {} },
    LockService: {getScriptLock: () => ({ waitLock() {}, releaseLock() {} })},
    ContentService: {
      MimeType: { JSON: 'json', JAVASCRIPT: 'js' },
      createTextOutput: text => ({ text, setMimeType(type) { this.type = type; return this; } })
    }
  });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', file), 'utf8'), context);
  return { context, ss, sheets };
}

test('Status, penambahan, nomor unik, peminjaman dan pengembalian', () => {
  const { context, ss, sheets } = backend('google-apps-script.gs');
  const get = parameter => JSON.parse(context.doGet({parameter}).text);
  const buku = {action:'buku', isbn:'9780131103627', judul:'Uji', nomorInduk:'001'};
  ss.insertSheet('Sheet1');
  assert.equal(get({}).status, 'ok');
  assert.equal(get({action:'buku'}).status, 'error');
  assert.equal(get({...buku, callback:'invalid name'}).status, 'error');
  assert.equal(sheets.Sheet1.rows.length, 0);
  const response = context.doGet({parameter:{...buku, callback:'gas_cb_123_1'}});
  assert.equal(response.type, 'js');
  assert.match(response.text, /^gas_cb_123_1\(\{"status":"ok"/);
  assert.equal(sheets.Sheet1.rows[0][0], 'ISBN');
  assert.equal(sheets.Sheet1.rows[1][7], '001');
  assert.equal(get({...buku, isbn:'9780201633610'}).status, 'duplicate');
  assert.equal(get({action:'status'}).totalRecords, 1);
  const data = {...buku, action:'peminjaman', namaSiswa:'Uji', kelasSiswa:'7A', tanggalPinjam:'2026-12-20', id:'P1'};
  assert.equal(get(data).status, 'ok');
  assert.equal(get({...data, id:'P2'}).status, 'duplicate');
  assert.equal(get({action:'kembali', id:'P1'}).status, 'ok');
  assert.equal(sheets.Peminjaman.rows[1][9], 'kembali');
  assert.equal(get({...data, id:'P2'}).status, 'ok');
});

test('Token Apps Script menutup akses tulis langsung dan menerima server admin', () => {
  const { context, sheets } = backend('google-apps-script.gs');
  context.PropertiesService.getScriptProperties = () => ({getProperty: () => 'rahasia-uji'});
  const data = {action:'buku', isbn:'9780131103627', judul:'Buku uji', nomorInduk:'001'};
  const post = token => JSON.parse(context.doPost({postData:{contents: JSON.stringify({...data, token})}}).text);
  assert.equal(JSON.parse(context.doGet({parameter:data}).text).status, 'error');
  assert.equal(post('salah').status, 'error');
  assert.equal(sheets.Sheet1, undefined);
  assert.equal(post('rahasia-uji').status, 'ok');
  assert.equal(post('rahasia-uji').status, 'ok');
  data.judul = 'Perubahan';
  assert.equal(post('rahasia-uji').code, 'berbeda');
  data.isbn = '9780201633610';
  assert.equal(post('rahasia-uji').code, 'konflik');
  data.action = 'status';
  assert.equal(post('rahasia-uji').totalRecords, 1);
  assert.equal(sheets.Sheet1.rows.length, 2);
});

test('Backend JSON lama bisa merespons dan menyimpan ke sheet kosong', () => {
  const { context, ss, sheets } = backend('apps-script.gs');
  ss.insertSheet('Koleksi');
  assert.equal(JSON.parse(context.doGet({parameter:{}}).text).status, 'ok');
  const contents = JSON.stringify({isbn:'9780131103627', judul:'Uji', nomorInduk:'002'});
  assert.equal(JSON.parse(context.doPost({postData:{contents}}).text).status, 'ok');
  assert.equal(sheets.Koleksi.rows.length, 2);
});
