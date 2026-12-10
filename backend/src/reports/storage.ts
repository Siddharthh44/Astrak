import { randomUUID } from 'node:crypto';
import { mkdir, open, readFile, unlink } from 'node:fs/promises';
import { join, resolve, sep } from 'node:path';
import { ApiError } from '../http/errors.js';

export interface ReportExportStorage {
  put(data: Buffer): Promise<string>;
  putChunks(chunks: AsyncIterable<Buffer>, options?: { key?: string; maxBytes?: number }): Promise<{ key: string; sizeBytes: number }>;
  get(key: string): Promise<Buffer>;
  remove(key: string): Promise<void>;
}

export function localReportExportStorage(directory?: string): ReportExportStorage {
  if (process.env.VERCEL) throw new ApiError(503, 'EXPORT_STORAGE_UNAVAILABLE', 'Private report export storage is not configured.');
  const root = directory ?? process.env.ASTRAK_REPORT_EXPORT_DIR ?? (process.env.NODE_ENV !== 'production' && process.env.LOCALAPPDATA ? join(process.env.LOCALAPPDATA, 'Astrak', 'report-exports') : undefined);
  if (!root) throw new ApiError(503, 'EXPORT_STORAGE_UNAVAILABLE', 'Private report export storage is not configured.');
  const absolute = resolve(root);
  const pathFor = (key: string) => {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(key)) throw new Error('Invalid report storage key.');
    const path = resolve(absolute, key);
    if (!path.startsWith(`${absolute}${sep}`)) throw new Error('Report storage path escaped its private directory.');
    return path;
  };
  return {
    async put(data) {
      await mkdir(absolute, { recursive: true, mode: 0o700 });
      const key = randomUUID();
      const handle = await open(pathFor(key), 'wx', 0o600);
      try { await handle.writeFile(data); }
      catch (error) { await handle.close(); await unlink(pathFor(key)).catch(() => undefined); throw error; }
      await handle.close();
      return key;
    },
    async putChunks(chunks, options) {
      await mkdir(absolute, { recursive: true, mode: 0o700 });
      const key = options?.key ?? randomUUID();
      const handle = await open(pathFor(key), 'wx', 0o600);
      let sizeBytes = 0;
      try {
        for await (const chunk of chunks) {
          sizeBytes += chunk.length;
          if (options?.maxBytes !== undefined && sizeBytes > options.maxBytes) throw new Error('EXPORT_BYTE_LIMIT');
          await handle.writeFile(chunk);
        }
      } catch (error) {
        await handle.close();
        await unlink(pathFor(key)).catch(() => undefined);
        throw error;
      }
      await handle.close();
      return { key, sizeBytes };
    },
    get(key) { return readFile(pathFor(key)); },
    async remove(key) { await unlink(pathFor(key)).catch((error: NodeJS.ErrnoException) => { if (error.code !== 'ENOENT') throw error; }); },
  };
}
