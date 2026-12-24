/**
 * Youfuku Order API
 * Backend untuk upload desain ke Google Drive, menyimpan pesanan ke Google Sheets,
 * dan menyediakan endpoint pelacakan status pesanan.
 *
 * Jalankan setupYoufukuSystem() sekali dari editor Apps Script sebelum deploy.
 */

const CONFIG = {
  SHEET_NAME: 'Pesanan',
  FOLDER_NAME: 'Youfuku - File Desain Pesanan',
  MAX_FILE_BYTES: 10 * 1024 * 1024,
  ALLOWED_EXTENSIONS: ['pdf', 'ai', 'cdr', 'png', 'jpg', 'jpeg'],
  STATUSES: ['Menunggu Diproses', 'Sedang Diproses', 'Dikirim', 'Selesai']
};

function setupYoufukuSystem() {
  const props = PropertiesService.getScriptProperties();
  let spreadsheetId = props.getProperty('SPREADSHEET_ID');
  let folderId = props.getProperty('DRIVE_FOLDER_ID');

  let spreadsheet;
  if (spreadsheetId) {
    try { spreadsheet = SpreadsheetApp.openById(spreadsheetId); } catch (err) {}
  }
  if (!spreadsheet) {
    spreadsheet = SpreadsheetApp.create('Database Pesanan Youfuku');
    spreadsheetId = spreadsheet.getId();
    props.setProperty('SPREADSHEET_ID', spreadsheetId);
  }

  let sheet = spreadsheet.getSheetByName(CONFIG.SHEET_NAME);
  if (!sheet) sheet = spreadsheet.insertSheet(CONFIG.SHEET_NAME);
  if (sheet.getLastRow() === 0) {
    sheet.appendRow([
      'Nomor Pesanan', 'Waktu Pesanan', 'Layanan', 'Detail Pesanan',
      'Express', 'Estimasi Harga', 'Nama File', 'Link File',
      'Status', 'Terakhir Diperbarui'
    ]);
    sheet.setFrozenRows(1);
    sheet.getRange(1, 1, 1, 10).setFontWeight('bold');
    sheet.getRange('B:B').setNumberFormat('dd/mm/yyyy hh:mm:ss');
    sheet.getRange('F:F').setNumberFormat('"Rp" #,##0');
    sheet.autoResizeColumns(1, 10);
  }
  const statusRule = SpreadsheetApp.newDataValidation()
    .requireValueInList(CONFIG.STATUSES, true)
    .setAllowInvalid(false)
    .build();
  sheet.getRange(2, 9, Math.max(sheet.getMaxRows() - 1, 1), 1).setDataValidation(statusRule);
  }

  let folder;
  if (folderId) {
    try { folder = DriveApp.getFolderById(folderId); } catch (err) {}
  }
  if (!folder) {
    folder = DriveApp.createFolder(CONFIG.FOLDER_NAME);
    folderId = folder.getId();
    props.setProperty('DRIVE_FOLDER_ID', folderId);
  }

  Logger.log('Setup selesai.');
  Logger.log('Spreadsheet: ' + spreadsheet.getUrl());
  Logger.log('Folder file: ' + folder.getUrl());
  return { spreadsheetUrl: spreadsheet.getUrl(), folderUrl: folder.getUrl() };
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  try {
    const payload = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    if (!payload || payload.service !== 'Pesanan Youfuku') {
      return jsonOutput_({ ok: false, error: 'Payload pesanan tidak valid.' });
    }

    const props = PropertiesService.getScriptProperties();
    const spreadsheetId = props.getProperty('SPREADSHEET_ID');
    const folderId = props.getProperty('DRIVE_FOLDER_ID');
    if (!spreadsheetId || !folderId) {
      return jsonOutput_({ ok: false, error: 'Backend belum disiapkan. Jalankan setupYoufukuSystem().' });
    }

    const ss = SpreadsheetApp.openById(spreadsheetId);
    const sheet = ss.getSheetByName(CONFIG.SHEET_NAME);
    if (!sheet) throw new Error('Sheet Pesanan tidak ditemukan.');

    const now = new Date();
    const orderId = createOrderId_(now);
    let fileUrl = '';
    let savedFileName = '';

    if (payload.fileData) {
      const originalName = String(payload.fileName || 'desain');
      const extensionMatch = originalName.match(/\.([a-z0-9]+)$/i);
      const extension = extensionMatch ? extensionMatch[1].toLowerCase() : '';
      if (CONFIG.ALLOWED_EXTENSIONS.indexOf(extension) === -1) {
        throw new Error('Format file tidak didukung.');
      }

      const bytes = Utilities.base64Decode(String(payload.fileData));
      if (bytes.length > CONFIG.MAX_FILE_BYTES) throw new Error('Ukuran file melebihi 10 MB.');
      const safeName = originalName.replace(/[\\/:*?"<>|#%{}~&]/g, '_').slice(-140);
      const mimeType = safeMime_(extension, payload.mimeType);
      const blob = Utilities.newBlob(bytes, mimeType, orderId + '_' + safeName);
      const folder = DriveApp.getFolderById(folderId);
      const file = folder.createFile(blob);
      file.setDescription('File desain untuk pesanan ' + orderId + ' - Youfuku');
      fileUrl = file.getUrl();
      savedFileName = file.getName();
    }

    lock.waitLock(15000);
    try {
      sheet.appendRow([
        orderId,
        now,
        String(payload.service || 'Pesanan Youfuku'),
        String(payload.specs || '').slice(0, 4000),
        payload.express ? 'Ya' : 'Tidak',
        Number(payload.estimatedPrice) || 0,
        savedFileName,
        fileUrl,
        'Menunggu Diproses',
        now
      ]);
    } finally {
      lock.releaseLock();
    }

    return jsonOutput_({
      ok: true,
      orderId: orderId,
      fileUrl: fileUrl,
      status: 'Menunggu Diproses',
      updatedAt: formatDate_(now)
    });
  } catch (err) {
    return jsonOutput_({ ok: false, error: String(err && err.message ? err.message : err) });
  }
}

function doGet(e) {
  const params = (e && e.parameter) || {};
  const orderId = String(params.orderId || '').trim().toUpperCase();
  if (!orderId) {
    return jsonOutput_({
      ok: true,
      service: 'Youfuku Order API',
      message: 'API aktif. Gunakan parameter orderId untuk melacak pesanan.'
    });
  }

  try {
    const props = PropertiesService.getScriptProperties();
    const spreadsheetId = props.getProperty('SPREADSHEET_ID');
    if (!spreadsheetId) return responseOutput_(params, { found: false, error: 'Backend belum disiapkan.' });

    const sheet = SpreadsheetApp.openById(spreadsheetId).getSheetByName(CONFIG.SHEET_NAME);
    if (!sheet || sheet.getLastRow() < 2) return responseOutput_(params, { found: false });

    const rows = sheet.getDataRange().getValues();
    for (let i = rows.length - 1; i >= 1; i--) {
      if (String(rows[i][0]).trim().toUpperCase() === orderId) {
        return responseOutput_(params, {
          found: true,
          order: {
            orderId: String(rows[i][0]),
            timestamp: formatDate_(rows[i][1]),
            service: String(rows[i][2] || ''),
            specs: String(rows[i][3] || ''),
            express: String(rows[i][4]).toLowerCase() === 'ya',
            estimatedPrice: Number(rows[i][5]) || 0,
            fileName: String(rows[i][6] || ''),
            fileUrl: String(rows[i][7] || ''),
            status: String(rows[i][8] || 'Menunggu Diproses'),
            updatedAt: formatDate_(rows[i][9] || rows[i][1])
          }
        });
      }
    }
    return responseOutput_(params, { found: false, status: 'not_found' });
  } catch (err) {
    return responseOutput_(params, { found: false, error: String(err.message || err) });
  }
}

// Otomatis memperbarui waktu saat admin mengubah kolom Status (I) di Google Sheets.
function onEdit(e) {
  if (!e || !e.range) return;
  const range = e.range;
  const sheet = range.getSheet();
  if (sheet.getName() !== CONFIG.SHEET_NAME || range.getColumn() !== 9 || range.getRow() < 2) return;
  const value = String(range.getValue() || '');
  if (CONFIG.STATUSES.indexOf(value) !== -1) {
    sheet.getRange(range.getRow(), 10).setValue(new Date());
  }
}

function updateOrderStatus(orderId, newStatus) {
  if (CONFIG.STATUSES.indexOf(newStatus) === -1) {
    throw new Error('Status tidak valid. Pilih: ' + CONFIG.STATUSES.join(', '));
  }
  const spreadsheetId = PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID');
  if (!spreadsheetId) throw new Error('Jalankan setupYoufukuSystem() terlebih dahulu.');
  const sheet = SpreadsheetApp.openById(spreadsheetId).getSheetByName(CONFIG.SHEET_NAME);
  const rows = sheet.getDataRange().getValues();
  const key = String(orderId || '').trim().toUpperCase();
  for (let i = rows.length - 1; i >= 1; i--) {
    if (String(rows[i][0]).trim().toUpperCase() === key) {
      sheet.getRange(i + 1, 9).setValue(newStatus);
      sheet.getRange(i + 1, 10).setValue(new Date());
      return 'Status ' + key + ' berhasil diubah menjadi ' + newStatus;
    }
  }
  throw new Error('Nomor pesanan tidak ditemukan: ' + key);
}

function createOrderId_(date) {
  const tz = Session.getScriptTimeZone() || 'Asia/Jakarta';
  const datePart = Utilities.formatDate(date, tz, 'yyyyMMdd');
  const randomPart = Math.floor(1000 + Math.random() * 9000);
  return 'YFK-' + datePart + '-' + randomPart;
}

function safeMime_(extension, supplied) {
  const map = {
    pdf: 'application/pdf',
    png: 'image/png',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    ai: 'application/postscript',
    cdr: 'application/octet-stream'
  };
  return map[extension] || supplied || 'application/octet-stream';
}

function formatDate_(value) {
  const date = value instanceof Date ? value : new Date(value);
  if (isNaN(date.getTime())) return String(value || '-');
  return Utilities.formatDate(date, Session.getScriptTimeZone() || 'Asia/Jakarta', 'dd/MM/yyyy HH:mm');
}

function jsonOutput_(data) {
  return ContentService.createTextOutput(JSON.stringify(data))
    .setMimeType(ContentService.MimeType.JSON);
}

function responseOutput_(params, data) {
  const callback = String(params.callback || '');
  if (callback && /^[A-Za-z_$][0-9A-Za-z_$\.]{0,80}$/.test(callback)) {
    return ContentService.createTextOutput(callback + '(' + JSON.stringify(data) + ');')
      .setMimeType(ContentService.MimeType.JAVASCRIPT);
  }
  return jsonOutput_(data);
}
