/**
 * PustakaSMP - Google Apps Script Web App
 * Menerima data buku dari frontend dan menyimpannya ke Sheet "Koleksi"
 *
 * Kolom sheet (A-I):
 * A: ISBN | B: Judul | C: Penulis | D: Penerbit | E: Tahun
 * F: Mapel | G: Kelas | H: Nomor Induk | I: Tanggal Input
 */

const SHEET_NAME = 'Koleksi';
const SPREADSHEET_ID = 'GANTI_DENGAN_ID_SPREADSHEET_ANDA';

// ============ HELPER ============

function getSheet() {
  // Jika SPREADSHEET_ID sudah diganti, gunakan ID tersebut
  if (SPREADSHEET_ID && !SPREADSHEET_ID.includes('GANTI')) {
    const ss = SpreadsheetApp.openById(SPREADSHEET_ID);
    return ss.getSheetByName(SHEET_NAME);
  }
  // Fallback: gunakan spreadsheet aktif (saat testing di script editor)
  return SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_NAME);
}

function initSheet() {
  let sheet = getSheet();
  if (!sheet) {
    const ss = SPREADSHEET_ID && !SPREADSHEET_ID.includes('GANTI')
      ? SpreadsheetApp.openById(SPREADSHEET_ID)
      : SpreadsheetApp.getActiveSpreadsheet();
    sheet = ss.insertSheet(SHEET_NAME);
  }
  if (!sheet.getLastRow()) {
    // Header
    sheet.appendRow(['ISBN', 'Judul', 'Penulis', 'Penerbit', 'Tahun', 'Mapel', 'Kelas', 'Nomor Induk', 'Tanggal Input']);
    // Format header bold
    sheet.getRange(1, 1, 1, 9).setFontWeight('bold');
    // Freeze header row
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function generateJsonResponse(data) {
  return ContentService.createTextOutput(JSON.stringify(data))
    .setMimeType(ContentService.MimeType.JSON);
}

function checkDuplicate(sheet, isbn, nomorInduk) {
  const data = sheet.getDataRange().getValues();
  // Mulai dari baris ke-2 (indeks 1) karena baris 1 adalah header
  for (let i = 1; i < data.length; i++) {
    const rowISBN = String(data[i][0] || '').trim();
    const rowNomorInduk = String(data[i][7] || '').trim();
    const isbnMatch = rowISBN === isbn.trim();
    const indukMatch = rowNomorInduk === nomorInduk.trim();
    if (isbnMatch && indukMatch) {
      return true;
    }
  }
  return false;
}

// ============ PERPUSNAS ISBN LOOKUP ============

function cariPerpusnas(isbn) {
  const baseUrl = 'https://isbn.perpusnas.go.id/Account/GetBuku';
  const formats = [...new Set([isbn, isbn.replace(/-/g, ''), isbn.replace(/[^0-9Xx]/g, '')])];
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

// ============ WEB APP ENDPOINTS ============

/**
 * doGet - Untuk cek status / testing Web App
 * Contoh: GET https://script.google.com/.../exec?action=status
 */
function doGet(e) {
  const action = e.parameter.action || 'status';

  if (action === 'status') {
    try {
      const sheet = getSheet();
      const rowCount = sheet ? sheet.getLastRow() - 1 : 0;
      return generateJsonResponse({
        status: 'ok',
        message: 'PustakaSMP Web App aktif',
        sheetName: SHEET_NAME,
        totalRecords: Math.max(0, rowCount)
      });
    } catch (err) {
      return generateJsonResponse({
        status: 'error',
        message: 'Gagal mengakses sheet: ' + err.message
      }, 500);
    }
  }

  if (action === 'list') {
    try {
      const sheet = getSheet();
      if (!sheet) {
        return generateJsonResponse({ status: 'error', message: 'Sheet tidak ditemukan' }, 404);
      }
      const data = sheet.getDataRange().getValues();
      const rows = [];
      for (let i = 1; i < data.length; i++) {
        rows.push({
          isbn: data[i][0],
          judul: data[i][1],
          penulis: data[i][2],
          penerbit: data[i][3],
          tahun: data[i][4],
          mapel: data[i][5],
          kelas: data[i][6],
          nomorInduk: data[i][7],
          tanggalInput: data[i][8]
        });
      }
      return generateJsonResponse({ status: 'ok', data: rows });
    } catch (err) {
      return generateJsonResponse({ status: 'error', message: err.message }, 500);
    }
  }

  if (action === 'perpusnas') {
    const isbn = e.parameter.isbn;
    if (!isbn) {
      return generateJsonResponse({ status: 'error', message: 'Parameter isbn wajib diisi' }, 400);
    }
    const data = cariPerpusnas(isbn);
    if (data) {
      return generateJsonResponse({ status: 'ok', source: 'perpusnas', data: data });
    } else {
      return generateJsonResponse({ status: 'not_found', message: 'Tidak ditemukan di Perpusnas' });
    }
  }

  if (action === 'gb_proxy') {
    const isbn = e.parameter.isbn;
    if (!isbn) {
      return generateJsonResponse({ status: 'error', message: 'Parameter isbn wajib diisi' }, 400);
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
        return generateJsonResponse({ status: 'error', message: 'Google Books API error: ' + statusCode }, 502);
      }
      const data = JSON.parse(response.getContentText());
      if (data.totalItems > 0 && data.items && data.items.length > 0) {
        const vol = data.items[0].volumeInfo;
        return generateJsonResponse({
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
      return generateJsonResponse({ status: 'not_found', message: 'Tidak ditemukan di Google Books' });
    } catch (err) {
      return generateJsonResponse({ status: 'error', message: err.toString() }, 500);
    }
  }

  return generateJsonResponse({ status: 'error', message: 'Aksi tidak dikenal' }, 400);
}

/**
 * doPost - Menerima data buku baru
 * Body JSON: { isbn, judul, penulis, penerbit, tahun, mapel, kelas, nomorInduk }
 */
function doPost(e) {
  try {
    const body = JSON.parse(e.postData.contents);
    const { isbn, judul, penulis, penerbit, tahun, mapel, kelas, nomorInduk } = body;

    // Validasi wajib
    if (!isbn || !judul || !nomorInduk) {
      return generateJsonResponse({
        status: 'error',
        message: 'Field wajib: isbn, judul, nomorInduk'
      }, 400);
    }

    const sheet = initSheet();

    // Cek duplikat berdasarkan ISBN + Nomor Induk
    const isDuplicate = checkDuplicate(sheet, isbn, nomorInduk);
    if (isDuplicate) {
      return generateJsonResponse({
        status: 'duplicate',
        message: 'Buku dengan ISBN ' + isbn + ' dan Nomor Induk ' + nomorInduk + ' sudah ada.'
      }, 409);
    }

    // Tambahkan baris baru
    const tanggalInput = new Date().toISOString();
    sheet.appendRow([isbn, judul, penulis || '', penerbit || '', tahun || '', mapel || '', kelas || '', nomorInduk, tanggalInput]);

    return generateJsonResponse({
      status: 'ok',
      message: 'Data berhasil disimpan',
      data: { isbn, judul, nomorInduk, tanggalInput }
    });

  } catch (err) {
    return generateJsonResponse({
      status: 'error',
      message: 'Terjadi kesalahan: ' + err.message
    }, 500);

  }
}
