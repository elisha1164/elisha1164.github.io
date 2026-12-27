/* v2.0.0 - 零依賴 RFC-4180 CSV 解析器（取代 PapaParse CDN，支援雙引號多行與跳脫字元） */

function splitCsvRows(text) {
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

export function parseCsv(rawText, transformHeader = (h) => h) {
  const text = String(rawText || '').replace(/^\uFEFF/, '');
  const rows = splitCsvRows(text).filter((r) => r.some((cell) => cell.trim() !== ''));
  if (rows.length === 0) return [];

  const headers = rows[0].map((h) => transformHeader(h));
  const records = [];
  for (let i = 1; i < rows.length; i++) {
    const cells = rows[i];
    const obj = {};
    for (let j = 0; j < headers.length; j++) {
      obj[headers[j]] = cells[j] !== undefined ? cells[j] : '';
    }
    records.push(obj);
  }
  return records;
}
