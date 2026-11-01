const SPREADSHEET_ID = '1r2p-Afi1JPBk9CO6JVvY3duxDG33S8XDetB-iTTaAW8';
const SHEET_NAME_BUKU = 'Sheet1';
const SHEET_NAME_PINJAM = 'Peminjaman';

function doGet(e) {
  try {
    const p = e.parameter;
    const action = p.action || 'buku';

    if (action === 'peminjaman') {
      return handlePeminjaman(p);
    } else if (action === 'kembali') {
      return handleKembali(p);
    } else if (action === 'buku') {
      return handleBuku(p);
    }

    return jsonpResponse(p.callback, {status: 'error', message: 'Unknown action: ' + action});

  } catch (err) {
    return jsonpResponse(e.parameter.callback, {status: 'error', message: err.toString()});
  }
}

function handleBuku(p) {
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

  const sheet = SpreadsheetApp.openById(SPREADSHEET_ID).getSheetByName(SHEET_NAME_BUKU);
  
  const lastRow = sheet.getLastRow();
  if (lastRow > 1) {
    const values = sheet.getRange(2, 1, lastRow - 1, 8).getValues();
    const dup = values.find(r => r[0] === data.isbn && r[7] === data.nomorInduk);
    if (dup) {
      return jsonpResponse(p.callback, {status: 'duplicate', message: 'Data sudah ada'});
    }
  }

  sheet.appendRow([
    data.isbn,
    data.judul,
    data.penulis,
    data.penerbit,
    data.tahun,
    data.mapel,
    data.kelas,
    data.nomorInduk,
    new Date()
  ]);

  return jsonpResponse(p.callback, {status: 'ok', message: 'Tersimpan'});
}

function handlePeminjaman(p) {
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
    sheet.appendRow(['ID', 'Nama Siswa', 'Kelas', 'Nomor Induk Buku', 'ISBN', 'Judul', 'Tanggal Pinjam', 'Lama Pinjam (hari)', 'Tanggal Kembali', 'Status']);
  }

  const lastRow = sheet.getLastRow();
  if (lastRow > 1) {
    const values = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
    const dup = values.find(r => r[0] === data.id);
    if (dup) {
      return jsonpResponse(p.callback, {status: 'duplicate', message: 'Peminjaman sudah tercatat'});
    }
  }

  sheet.appendRow([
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
  ]);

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
  sheet.getRange(rowIndex, 9).setValue(new Date());
  sheet.getRange(rowIndex, 10).setValue('kembali');

  return jsonpResponse(p.callback, {status: 'ok', message: 'Buku dikembalikan'});
}

function jsonpResponse(callbackName, obj) {
  const cb = callbackName || 'callback';
  const output = ContentService.createTextOutput(cb + '(' + JSON.stringify(obj) + ');');
  output.setMimeType(ContentService.MimeType.JAVASCRIPT);
  return output;
}
