import { strToU8, zipSync, Zip, ZipDeflate } from 'fflate';
import PDFDocument from 'pdfkit';
import { setImmediate as yieldEventLoop } from 'node:timers/promises';

export type ExportColumn = { key: string; label: string };

export function renderCsv(columns: ExportColumn[], rows: Record<string, unknown>[], includeHeader = true): string {
  const cell = (value: unknown) => {
    let text = display(value);
    if (/^[\s]*[=+\-@\t\r]/.test(text)) text = `'${text}`;
    return `"${text.replaceAll('"', '""')}"`;
  };
  return [...(includeHeader ? [columns.map(c => cell(c.label)).join(',')] : []), ...rows.map(row => columns.map(c => cell(row[c.key])).join(','))].join('\r\n');
}

function display(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}
function xml(value: string): string {
  return value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '')
    .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&apos;');
}
function excelColumn(index: number): string {
  let label = '';
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) label = String.fromCharCode(65 + ((n - 1) % 26)) + label;
  return label;
}

/** Write-only OOXML workbook. Every non-numeric value is an inline string, never a formula. */
export function renderXlsx(columns: ExportColumn[], rows: Record<string, unknown>[]): Buffer {
  const cell = (value: unknown, row: number, col: number): string => {
    const ref = `${excelColumn(col)}${row}`;
    if (typeof value === 'number' && Number.isFinite(value)) return `<c r="${ref}" t="n"><v>${value}</v></c>`;
    return `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${xml(display(value))}</t></is></c>`;
  };
  const lines = [`<row r="1">${columns.map((c, i) => cell(c.label, 1, i)).join('')}</row>`];
  for (let i = 0; i < rows.length; i++) lines.push(`<row r="${i + 2}">${columns.map((c, j) => cell(rows[i]![c.key], i + 2, j)).join('')}</row>`);
  const worksheet = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><dimension ref="A1:${excelColumn(Math.max(columns.length - 1, 0))}${rows.length + 1}"/><sheetData>${lines.join('')}</sheetData></worksheet>`;
  const workbook = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Report" sheetId="1" r:id="rId1"/></sheets></workbook>';
  const contentTypes = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>';
  const rootRels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>';
  const workbookRels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>';
  return Buffer.from(zipSync({ '[Content_Types].xml': strToU8(contentTypes), '_rels/.rels': strToU8(rootRels), 'xl/workbook.xml': strToU8(workbook), 'xl/_rels/workbook.xml.rels': strToU8(workbookRels), 'xl/worksheets/sheet1.xml': strToU8(worksheet) }, { level: 6 }));
}

/** Produces a valid OOXML ZIP without collecting every worksheet row in memory. */
export async function* renderXlsxChunks(columns: ExportColumn[], pages: AsyncIterable<Record<string, unknown>[]>, expectedRows: number): AsyncIterable<Buffer> {
  const pending: Buffer[] = [];
  let zipError: Error | null = null;
  const zip = new Zip((error, chunk) => { if (error) zipError = error; else if (chunk.length) pending.push(Buffer.from(chunk)); });
  const add = (name: string, content: string) => {
    const file = new ZipDeflate(name, { level: 6 });
    zip.add(file);
    file.push(strToU8(content), true);
  };
  add('[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>');
  add('_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>');
  add('xl/workbook.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Report" sheetId="1" r:id="rId1"/></sheets></workbook>');
  add('xl/_rels/workbook.xml.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>');
  const sheet = new ZipDeflate('xl/worksheets/sheet1.xml', { level: 6 });
  zip.add(sheet);
  sheet.push(strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><dimension ref="A1:${excelColumn(Math.max(columns.length - 1, 0))}${expectedRows + 1}"/><sheetData>`));
  const cell = (value: unknown, row: number, col: number) => {
    const ref = `${excelColumn(col)}${row}`;
    return typeof value === 'number' && Number.isFinite(value)
      ? `<c r="${ref}" t="n"><v>${value}</v></c>`
      : `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${xml(display(value))}</t></is></c>`;
  };
  sheet.push(strToU8(`<row r="1">${columns.map((c, i) => cell(c.label, 1, i)).join('')}</row>`));
  while (pending.length) yield pending.shift()!;
  let written = 0;
  for await (const rows of pages) {
    const lines: string[] = [];
    for (const row of rows) {
      written++;
      lines.push(`<row r="${written + 1}">${columns.map((c, i) => cell(row[c.key], written + 1, i)).join('')}</row>`);
    }
    if (lines.length) sheet.push(strToU8(lines.join('')));
    if (zipError) throw zipError;
    while (pending.length) yield pending.shift()!;
  }
  if (written !== expectedRows) throw new Error('REPORT_CHANGED');
  sheet.push(strToU8('</sheetData></worksheet>'), true);
  zip.end();
  if (zipError) throw zipError;
  while (pending.length) yield pending.shift()!;
}

/** PDFKit is a readable stream; generate one database page at a time and let storage consume chunks. */
export async function* renderPdfChunks(title: string, columns: ExportColumn[], pages: AsyncIterable<Record<string, unknown>[]>, expectedRows: number): AsyncIterable<Buffer> {
  const document = new PDFDocument({ autoFirstPage: true, size: 'A4', margin: 40, info: { Title: title, Author: 'Astrak' } });
  let cancelled = false;
  const producer = (async () => {
    try {
      document.fontSize(16).text(title).moveDown(0.3);
      document.fontSize(9).text(`Rows: ${expectedRows} | Timezone: Asia/Kolkata`).moveDown(0.8);
      let written = 0;
      for await (const rows of pages) {
        if (cancelled) return;
        for (const row of rows) {
          if (cancelled) return;
          written++;
          if (document.y > 730) document.addPage();
          document.fontSize(10).text(`Record ${written}`, { underline: true });
          for (const item of columns) {
            const content = display(row[item.key]).replace(/[\u0000-\u001f]/g, ' ').slice(0, 2000);
            document.fontSize(8).text(`${item.label}: ${content}`, { width: 510 });
          }
          document.moveDown(0.5);
        }
        while (!cancelled && (document as unknown as { readableLength: number }).readableLength > 1_048_576) await yieldEventLoop();
      }
      if (cancelled) return;
      if (written !== expectedRows) throw new Error('REPORT_CHANGED');
      document.end();
    } catch (error) { (document as unknown as { destroy(error: Error): void }).destroy(error as Error); }
  })();
  try {
    for await (const chunk of document as unknown as AsyncIterable<Buffer>) yield Buffer.from(chunk);
    await producer;
  } finally {
    cancelled = true;
    const stream = document as unknown as { readableEnded: boolean; destroy(error?: Error): void };
    if (!stream.readableEnded) stream.destroy();
  }
}

export async function renderPdf(title: string, columns: ExportColumn[], rows: Record<string, unknown>[]): Promise<Buffer> {
  const document = new PDFDocument({ autoFirstPage: true, size: 'A4', margin: 40, info: { Title: title, Author: 'Astrak' } });
  const chunks: Buffer[] = [];
  const completed = new Promise<Buffer>((resolve, reject) => {
    document.on('data', (chunk: Buffer) => chunks.push(chunk));
    document.on('end', () => resolve(Buffer.concat(chunks)));
    document.on('error', reject);
  });
  document.fontSize(16).text(title).moveDown(0.3);
  document.fontSize(9).text(`Rows: ${rows.length} | Timezone: Asia/Kolkata`).moveDown(0.8);
  for (let i = 0; i < rows.length; i++) {
    if (document.y > 730) document.addPage();
    document.fontSize(10).text(`Record ${i + 1}`, { underline: true });
    for (const item of columns) {
      const content = display(rows[i]![item.key]).replace(/[\u0000-\u001f]/g, ' ').slice(0, 2000);
      document.fontSize(8).text(`${item.label}: ${content}`, { width: 510 });
    }
    document.moveDown(0.5);
  }
  document.end();
  return completed;
}
