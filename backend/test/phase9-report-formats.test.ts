import { describe, expect, it } from 'vitest';
import { strFromU8, unzipSync } from 'fflate';
import { renderPdfChunks, renderXlsx, renderXlsxChunks } from '../src/reports/export-formats.js';
import { requiresAsyncReportExport } from '../src/reports/routes.js';
import { localReportExportStorage } from '../src/reports/storage.js';
import { mkdtemp, readdir, rmdir } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

describe('Phase 9 report file encoding', () => {
  it('keeps formula-looking user values as literal text cells', () => {
    const bytes = renderXlsx([{ key: 'name', label: 'Name' }, { key: 'count', label: 'Count' }], [{ name: '=HYPERLINK("https://invalid.example", "open")', count: 10 }, { name: '+SUM(1,2)', count: null }]);
    const sheet = strFromU8(unzipSync(new Uint8Array(bytes))['xl/worksheets/sheet1.xml']!);
    expect(sheet).toContain('t="inlineStr"');
    expect(sheet).toContain('=HYPERLINK(&quot;https://invalid.example&quot;, &quot;open&quot;)');
    expect(sheet).toContain('+SUM(1,2)');
    expect(sheet).toContain('<v>10</v>');
    expect(sheet).not.toMatch(/<f(?:\s|>)/);
  });
  it('queues only above the 25,000 matching-row threshold', () => {
    expect(requiresAsyncReportExport(25000)).toBe(false);
    expect(requiresAsyncReportExport(25001)).toBe(true);
  });
  it('streams complete XLSX and PDF files across report pages', async () => {
    const columns = [{ key: 'name', label: 'Name' }];
    const pages = async function* () { yield [{ name: '=SUM(1,2)' }]; yield [{ name: 'second page' }]; };
    const xlsxParts: Buffer[] = [];
    for await (const part of renderXlsxChunks(columns, pages(), 2)) xlsxParts.push(part);
    const sheet = strFromU8(unzipSync(new Uint8Array(Buffer.concat(xlsxParts)))['xl/worksheets/sheet1.xml']!);
    expect(sheet).toContain('=SUM(1,2)');
    expect(sheet).toContain('second page');
    expect(sheet).not.toMatch(/<f(?:\s|>)/);
    const pdfParts: Buffer[] = [];
    for await (const part of renderPdfChunks('Astrak report', columns, pages(), 2)) pdfParts.push(part);
    expect(Buffer.concat(pdfParts).subarray(0, 5).toString()).toBe('%PDF-');
  });
  it('aborts oversized private exports and removes partial bytes', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'astrak-export-budget-'));
    try {
      const storage = localReportExportStorage(directory);
      const chunks = async function* () { yield Buffer.alloc(4); yield Buffer.alloc(4); };
      await expect(storage.putChunks(chunks(), { maxBytes: 6 })).rejects.toThrow('EXPORT_BYTE_LIMIT');
      expect(await readdir(directory)).toEqual([]);
      expect(() => storage.get('../escape')).toThrow();
    } finally { await rmdir(directory); }
  });
});
