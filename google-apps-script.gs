const SPREADSHEET_ID = '1r2p-Afi1JPBk9CO6JVvY3duxDG33S8XDetB-iTTaAW8';
const SHEET_NAME_BUKU = 'Sheet1';
const SHEET_NAME_PINJAM = 'Peminjaman';

// Jika token sudah disetel, hanya server admin yang boleh menulis.
function doPost(e) {
  const token = PropertiesService.getScriptProperties().getProperty('SHEETS_TOKEN');
  let data;
  try {
    data = JSON.parse(e.postData.contents);
  } catch {
    return jsonpResponse(null, {status: 'error'});
  }
  if (!token || !data || data.token !== token || !['buku', 'peminjaman', 'kembali', 'status'].includes(data.action)) {
    return jsonpResponse(null, {status: 'error', code: 'akses', message: 'Akses ditolak'});
  }
  delete data.token;
  delete data.callback;
  return prosesPermintaan(data, true);
}

function doGet(e) {
  return prosesPermintaan(e.parameter || {}, false);
}

function prosesPermintaan(p, dariAdmin) {
  const action = p.action || 'status';
  if (p.callback && !/^[a-zA-Z_$][\w$]*$/.test(p.callback)) {
    return jsonpResponse(null, {status: 'error', message: 'Callback tidak valid'});
  }
  try {
    if (action === 'status') {
      const sheet = SpreadsheetApp.openById(SPREADSHEET_ID).getSheetByName(SHEET_NAME_BUKU);
      return jsonpResponse(p.callback, {
        status: 'ok', sheetName: SHEET_NAME_BUKU,
        totalRecords: sheet ? Math.max(sheet.getLastRow() - 1, 0) : 0
      });
    }
    if (['buku', 'peminjaman', 'kembali'].includes(action)) {
      if (!dariAdmin && PropertiesService.getScriptProperties().getProperty('SHEETS_TOKEN')) {
        return jsonpResponse(p.callback, {status: 'error', code: 'akses', message: 'Gunakan aplikasi admin'});
      }
      const lock = LockService.getScriptLock();
      lock.waitLock(10000);
      try {
        if (action === 'peminjaman') return handlePeminjaman(p);
        if (action === 'kembali') return handleKembali(p);
        return handleBuku(p);
      } finally {
        try { SpreadsheetApp.flush(); } finally { lock.releaseLock(); }
      }
    } else if (action === 'isbn_lookup') {
      return handleIsbnLookup(p);
    } else if (action === 'perpusnas') {
      return handlePerpusnas(p);
    } else if (action === 'gb_proxy') {
      return handleGbProxy(p);
    }

    return jsonpResponse(p.callback, {status: 'error', message: 'Unknown action: ' + action});

  } catch (err) {
    return jsonpResponse(p.callback, {status: 'error', code: 'sheet', message: 'Permintaan gagal. Periksa konfigurasi dan log Apps Script.'});
  }
}

function tulisBaris(sheet, baris, kolomTeks) {
  const nomor = sheet.getLastRow() + 1;
  if (nomor > sheet.getMaxRows()) sheet.insertRowsAfter(nomor - 1, 1);
  for (const kolom of kolomTeks) sheet.getRange(nomor, kolom).setNumberFormat('@');
  const nilai = baris.map(v => typeof v === 'string' && v.trimStart().startsWith('=') ? "'" + v : v);
  sheet.getRange(nomor, 1, 1, nilai.length).setValues([nilai]);
}

function handleBuku(p) {
  if (!p.isbn || !p.judul || !p.nomorInduk) {
    return jsonpResponse(p.callback, {status: 'error', message: 'ISBN, judul dan nomor induk wajib diisi'});
  }
  const data = {
    isbn: p.isbn || '',
    judul: p.judul || '',
    penulis: p.penulis || '',
    penerbit: p.penerbit || '',
    tahun: p.tahun || '',
    mapel: p.mapel || '',
    kelas: p.kelas || '',
    nomorInduk: p.nomorInduk || ''
  };

  let sheet = SpreadsheetApp.openById(SPREADSHEET_ID).getSheetByName(SHEET_NAME_BUKU);
  if (!sheet) {
    sheet = SpreadsheetApp.openById(SPREADSHEET_ID).insertSheet(SHEET_NAME_BUKU);
  }
  if (!sheet.getLastRow()) {
    sheet.appendRow(['ISBN', 'Judul', 'Penulis', 'Penerbit', 'Tahun', 'Mapel', 'Kelas', 'Nomor Induk', 'Tanggal Input']);
  }

  const lastRow = sheet.getLastRow();
  if (lastRow > 1) {
    const values = sheet.getRange(2, 8, lastRow - 1, 1).getDisplayValues();
    const idx = values.findIndex(r => r[0].trim() === data.nomorInduk.trim());
    if (idx !== -1) {
      // Respons pertama bisa hilang setelah baris tersimpan.
      const lama = sheet.getRange(idx + 2, 1, 1, 7).getDisplayValues()[0];
      const isbn = teks => String(teks).replace(/[\s-]/g, '').toUpperCase();
      if (isbn(lama[0]) !== isbn(data.isbn)) {
        return jsonpResponse(p.callback, {status: 'duplicate', code: 'konflik'});
      }
      const rincian = [data.judul, data.penulis, data.penerbit, data.tahun, data.mapel, data.kelas];
      const sama = rincian.every((v, i) => String(v).trim() === lama[i + 1].trim());
      return jsonpResponse(p.callback, sama
        ? {status: 'ok', existing: true}
        : {status: 'duplicate', code: 'berbeda'});
    }
  }

  tulisBaris(sheet, [
    data.isbn,
    data.judul,
    data.penulis,
    data.penerbit,
    data.tahun,
    data.mapel,
    data.kelas,
    data.nomorInduk,
    new Date()
  ], [1, 8]);

  return jsonpResponse(p.callback, {status: 'ok', message: 'Tersimpan'});
}

function handlePeminjaman(p) {
  const lama = Number(p.lamaPinjam || 7);
  if (!p.id || !p.namaSiswa || !p.kelasSiswa || !p.nomorInduk || !p.tanggalPinjam ||
      !Number.isInteger(lama) || lama < 1 || lama > 30) {
    return jsonpResponse(p.callback, {status: 'error', message: 'Data peminjaman tidak valid'});
  }
  const data = {
    id: p.id || '',
    namaSiswa: p.namaSiswa || '',
    kelasSiswa: p.kelasSiswa || '',
    nomorInduk: p.nomorInduk || '',
    isbn: p.isbn || '',
    judul: p.judul || '',
    tanggalPinjam: p.tanggalPinjam || '',
    lamaPinjam: p.lamaPinjam || '7',
    tanggalKembali: '',
    status: 'dipinjam'
  };

  const ss = SpreadsheetApp.openById(SPREADSHEET_ID);
  let sheet = ss.getSheetByName(SHEET_NAME_PINJAM);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_NAME_PINJAM);
  }
  if (!sheet.getLastRow()) {
    sheet.appendRow(['ID', 'ID Siswa', 'Kelas', 'Nomor Induk Buku', 'ISBN', 'Judul', 'Tanggal Pinjam', 'Lama Pinjam (hari)', 'Tanggal Kembali', 'Status']);
  }

  const lastRow = sheet.getLastRow();
  if (lastRow > 1) {
    const values = sheet.getRange(2, 1, lastRow - 1, 10).getDisplayValues();
    const dup = values.some(r => r[0] === data.id ||
      (r[3] === data.nomorInduk && r[9] === 'dipinjam'));
    if (dup) {
      return jsonpResponse(p.callback, {status: 'duplicate', message: 'Peminjaman sudah tercatat'});
    }
  }

  tulisBaris(sheet, [
    data.id,
    data.namaSiswa,
    data.kelasSiswa,
    data.nomorInduk,
    data.isbn,
    data.judul,
    data.tanggalPinjam,
    data.lamaPinjam,
    data.tanggalKembali,
    data.status
  ], [4, 5]);

  return jsonpResponse(p.callback, {status: 'ok', message: 'Peminjaman tersimpan'});
}

function handleKembali(p) {
  const id = p.id || '';
  if (!id) {
    return jsonpResponse(p.callback, {status: 'error', message: 'ID peminjaman wajib diisi'});
  }

  const ss = SpreadsheetApp.openById(SPREADSHEET_ID);
  const sheet = ss.getSheetByName(SHEET_NAME_PINJAM);
  if (!sheet) {
    return jsonpResponse(p.callback, {status: 'error', message: 'Sheet Peminjaman tidak ditemukan'});
  }

  const lastRow = sheet.getLastRow();
  if (lastRow <= 1) {
    return jsonpResponse(p.callback, {status: 'error', message: 'Data kosong'});
  }

  const ids = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
  let rowIndex = -1;
  for (let i = 0; i < ids.length; i++) {
    if (ids[i][0] === id) {
      rowIndex = i + 2; break; }
  }

  if (rowIndex === -1) {
    return jsonpResponse(p.callback, {status: 'error', message: 'ID tidak ditemukan'});
  }

  // Update kolom Tanggal Kembali (I) dan Status (J)
  sheet.getRange(rowIndex, 9, 1, 2).setValues([[new Date(), 'kembali']]);

  return jsonpResponse(p.callback, {status: 'ok', message: 'Buku dikembalikan'});
}


/**
 * Proxy pencarian ISBN ke Google Books API
 * Menggunakan API Key dari Script Properties (aman, tidak terlihat di kode)
 * Parameter: isbn (wajib), callback (opsional untuk JSONP)
 */
function handleIsbnLookup(p) {
  const isbn = p.isbn || '';
  if (!isbn) {
    return jsonpResponse(p.callback, { status: 'error', message: 'Parameter isbn wajib diisi' });
  }

  // Ambil API Key dari Script Properties
  // Cara set: File > Project properties > Script properties > Tambah GOOGLE_BOOKS_API_KEY
  const props = PropertiesService.getScriptProperties();
  const apiKey = props.getProperty('GOOGLE_BOOKS_API_KEY');

  let url = 'https://www.googleapis.com/books/v1/volumes?q=isbn:' + encodeURIComponent(isbn);
  if (apiKey) {
    url += '&key=' + encodeURIComponent(apiKey);
  }

  try {
    const response = UrlFetchApp.fetch(url, { muteHttpExceptions: true });
    const statusCode = response.getResponseCode();
    const body = response.getContentText();

    if (statusCode !== 200) {
      return jsonpResponse(p.callback, { status: 'error', message: 'Google Books API error: ' + statusCode });
    }

    const data = JSON.parse(body);
    return jsonpResponse(p.callback, { status: 'ok', source: 'google_books_proxy', data: data });

  } catch (err) {
    return jsonpResponse(p.callback, { status: 'error', message: 'Gagal memanggil Google Books' });
  }
}

function handlePerpusnas(p) {
  const isbn = p.isbn || '';
  if (!isbn) {
    return jsonpResponse(p.callback, { status: 'error', message: 'Parameter isbn wajib diisi' });
  }
  const data = cariPerpusnas(isbn);
  if (data) {
    return jsonpResponse(p.callback, { status: 'ok', source: 'perpusnas', data: data });
  } else {
    return jsonpResponse(p.callback, { status: 'not_found', message: 'Tidak ditemukan di Perpusnas' });
  }
}

function cariPerpusnas(isbn) {
  const baseUrl = 'https://isbn.perpusnas.go.id/Account/GetBuku';
  const formats = [...new Set([isbn, isbn.replace(/-/g, ''), isbn.replace(/[^0-9Xx]/g, '')])];
  // Jika ISBN-13, coba juga ISBN-10
  const clean = isbn.replace(/[^0-9Xx]/g, '');
  if (clean.length === 13 && clean.startsWith('978')) {
    const isbn10 = convertISBN13to10(clean);
    if (isbn10) formats.push(isbn10);
  }

  for (let i = 0; i < formats.length; i++) {
    const tryIsbn = formats[i];
    const query = 'offset=0&limits=10&kd1=ISBN&kd2=' + encodeURIComponent(tryIsbn);
    const url = baseUrl + '?' + query;
    try {
      const response = UrlFetchApp.fetch(url, {
        method: 'GET',
        headers: {
          'Accept': 'application/json, text/javascript, */*; q=0.01',
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
          'Referer': 'https://isbn.perpusnas.go.id/',
          'X-Requested-With': 'XMLHttpRequest'
        },
        muteHttpExceptions: true
      });
      const code = response.getResponseCode();
      if (code !== 200) {
        Logger.log('Perpusnas HTTP ' + code + ' untuk ISBN ' + tryIsbn);
        continue;
      }
      const json = JSON.parse(response.getContentText());
      Logger.log('Perpusnas raw for ' + tryIsbn + ': ' + JSON.stringify(json).substring(0, 300));
      if (json.rows && json.rows.length > 0) {
        const row = json.rows[0];
        return {
          isbn: isbn,
          judul: row.Judul || '',
          penulis: row.Pengarang || '',
          penerbit: row.Penerbit || '',
          tahun: row.Tahun || ''
        };
      }
    } catch (e) {
      Logger.log('Perpusnas error for ' + tryIsbn + ': ' + e.message);
    }
  }
  return null;
}

function convertISBN13to10(isbn13) {
  if (!isbn13 || isbn13.length !== 13 || !isbn13.startsWith('978')) return null;
  const core = isbn13.substring(3, 12);
  let sum = 0;
  for (let i = 0; i < 9; i++) {
    sum += parseInt(core[i]) * (10 - i);
  }
  const check = (11 - (sum % 11)) % 11;
  const checkDigit = check === 10 ? 'X' : String(check);
  return core + checkDigit;
}

function handleGbProxy(p) {
  const isbn = p.isbn || '';
  if (!isbn) {
    return jsonpResponse(p.callback, { status: 'error', message: 'Parameter isbn wajib diisi' });
  }
  const props = PropertiesService.getScriptProperties();
  const apiKey = props.getProperty('GOOGLE_BOOKS_API_KEY');
  let url = 'https://www.googleapis.com/books/v1/volumes?q=isbn:' + encodeURIComponent(isbn);
  if (apiKey) {
    url += '&key=' + encodeURIComponent(apiKey);
  }
  try {
    const response = UrlFetchApp.fetch(url, { muteHttpExceptions: true });
    const statusCode = response.getResponseCode();
    if (statusCode !== 200) {
      return jsonpResponse(p.callback, { status: 'error', message: 'Google Books API error: ' + statusCode });
    }
    const data = JSON.parse(response.getContentText());
    if (data.totalItems > 0 && data.items && data.items.length > 0) {
      const vol = data.items[0].volumeInfo;
      return jsonpResponse(p.callback, {
        status: 'ok',
        source: 'google_books_proxy',
        data: {
          isbn: isbn,
          judul: vol.title || '',
          penulis: (vol.authors || []).join(', '),
          penerbit: vol.publisher || '',
          tahun: (vol.publishedDate || '').substring(0, 4)
        }
      });
    }
    return jsonpResponse(p.callback, { status: 'not_found', message: 'Tidak ditemukan di Google Books' });
  } catch (err) {
    return jsonpResponse(p.callback, { status: 'error', message: 'Google Books tidak dapat dihubungi' });
  }
}

function jsonpResponse(callbackName, obj) {
  if (!callbackName) {
    return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
  }
  const output = ContentService.createTextOutput(callbackName + '(' + JSON.stringify(obj) + ');');
  output.setMimeType(ContentService.MimeType.JAVASCRIPT);
  return output;
}
