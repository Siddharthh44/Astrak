import { createHash, randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import { del, get, put } from '@vercel/blob';
import { ApiError } from '../http/errors.js';
import { ATTACHMENT_MAX_BYTES, type QuarantineStorage } from './storage.js';
import type { ReportExportStorage } from '../reports/storage.js';

function privateObjects(prefix: 'attachments' | 'reports', token: string) {
  function path(key: string) {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(key)) throw new Error('Invalid private object identifier.');
    return `${prefix}/${key}`;
  }
  return {
    async put(key: string, content: Buffer | Readable) {
      await put(path(key), content, { token, access: 'private', addRandomSuffix: false, contentType: 'application/octet-stream', multipart: !Buffer.isBuffer(content) || content.length > 4 * 1024 * 1024 });
    },
    async get(key: string, abortSignal?: AbortSignal) {
      const result = await get(path(key), { token, access: 'private', useCache: false, abortSignal });
      if (!result || result.statusCode !== 200) throw new Error('Private object is unavailable.');
      if (prefix === 'attachments') {
        const reader = result.stream.getReader();
        const chunks: Uint8Array[] = [];
        let bytes = 0;
        try {
          while (true) {
            abortSignal?.throwIfAborted();
            const { done, value } = await reader.read();
            if (done) return Buffer.concat(chunks, bytes);
            bytes += value.length;
            if (bytes > ATTACHMENT_MAX_BYTES) throw new Error('Private attachment exceeds its byte limit.');
            chunks.push(value);
          }
        } finally {
          await reader.cancel().catch(() => {});
          reader.releaseLock();
        }
      }
      return Buffer.from(await new Response(result.stream).arrayBuffer());
    },
    async remove(key: string) { await del(path(key), { token }); },
  };
}

export function privateAttachmentStorage(token: string): QuarantineStorage & { get(key: string, signal?: AbortSignal): Promise<Buffer> } {
  const objects = privateObjects('attachments', token);
  return {
    async put(content) {
      const key = randomUUID();
      await objects.put(key, content).catch(() => { throw new ApiError(503, 'ATTACHMENT_STORAGE_UNAVAILABLE', 'Private quarantine storage is unavailable.'); });
      return { key, sha256: createHash('sha256').update(content).digest('hex') };
    },
    get: objects.get,
    remove: objects.remove,
  };
}

export function privateReportStorage(token: string): ReportExportStorage {
  const objects = privateObjects('reports', token);
  return {
    async put(data) { const key = randomUUID(); await objects.put(key, data); return key; },
    async putChunks(chunks, options) {
      const key = options?.key ?? randomUUID();
      let sizeBytes = 0;
      const bounded = async function* () {
        for await (const chunk of chunks) {
          sizeBytes += chunk.length;
          if (options?.maxBytes !== undefined && sizeBytes > options.maxBytes) throw new Error('EXPORT_BYTE_LIMIT');
          yield chunk;
        }
      };
      await objects.put(key, Readable.from(bounded(), { objectMode: false }));
      return { key, sizeBytes };
    },
    get: objects.get,
    remove: objects.remove,
  };
}
