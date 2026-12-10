import { createHash, randomUUID } from 'node:crypto';
import { mkdir, open, readFile, unlink } from 'node:fs/promises';
import { join, resolve, sep } from 'node:path';
import { ApiError } from '../http/errors.js';

const MAX_BYTES = 25 * 1024 * 1024;
export const ATTACHMENT_MAX_BYTES = MAX_BYTES;
export const MEDIA_BY_EXTENSION = {
  '.pdf': 'application/pdf', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.png': 'image/png', '.csv': 'text/csv',
} as const;
export type AllowedMediaType = typeof MEDIA_BY_EXTENSION[keyof typeof MEDIA_BY_EXTENSION];

export interface QuarantineStorage {
  put(content: Buffer): Promise<{ key: string; sha256: string }>;
  get(key: string): Promise<Buffer>;
  remove(key: string): Promise<void>;
}

export function safeAttachmentName(raw: string): string {
  const name = raw.normalize('NFKC').trim();
  if (!name || name.length > 255 || /[\\/:\u0000-\u001f\u007f]/u.test(name) || name.includes('..') || name === '.' || name.startsWith('-')) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'Attachment filename is invalid.');
  }
  return name;
}

export function validatedMedia(name: string, declared: string, content: Buffer): AllowedMediaType {
  const extension = name.slice(name.lastIndexOf('.')).toLowerCase() as keyof typeof MEDIA_BY_EXTENSION;
  const expected = MEDIA_BY_EXTENSION[extension];
  if (!expected || declared.toLowerCase() !== expected) throw new ApiError(415, 'UNSUPPORTED_MEDIA_TYPE', 'Attachment media type is not supported.');
  if (content.length < 1 || content.length > MAX_BYTES) throw new ApiError(413, 'FILE_TOO_LARGE', 'Attachment exceeds the allowed size.');
  if (expected === 'application/pdf' && !(content.subarray(0, 5).toString('ascii') === '%PDF-' && content.subarray(Math.max(0, content.length - 1024)).includes(Buffer.from('%%EOF')))) {
    throw new ApiError(415, 'UNSUPPORTED_MEDIA_TYPE', 'PDF content signature is invalid.');
  }
  if (expected === 'image/jpeg' && !(content.length >= 4 && content[0] === 0xff && content[1] === 0xd8 && content[2] === 0xff && content[content.length - 2] === 0xff && content[content.length - 1] === 0xd9)) {
    throw new ApiError(415, 'UNSUPPORTED_MEDIA_TYPE', 'JPEG content signature is invalid.');
  }
  if (expected === 'image/png' && !(content.length >= 20 && content.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) && content.subarray(content.length - 8, content.length - 4).toString('ascii') === 'IEND')) {
    throw new ApiError(415, 'UNSUPPORTED_MEDIA_TYPE', 'PNG content signature is invalid.');
  }
  if (expected === 'text/csv') {
    try {
      const decoded = new TextDecoder('utf-8', { fatal: true }).decode(content);
      if (decoded.includes('\u0000') || /[\u0001-\u0008\u000b\u000e-\u001f]/u.test(decoded)) throw new Error('Invalid CSV content.');
    } catch { throw new ApiError(415, 'UNSUPPORTED_MEDIA_TYPE', 'CSV content is not valid UTF-8 text.'); }
  }
  return expected;
}

/** The local implementation stores only quarantined bytes; it cannot release files. */
export function localQuarantineStorage(directory?: string): QuarantineStorage {
  if (process.env.VERCEL) throw new ApiError(503, 'ATTACHMENT_STORAGE_UNAVAILABLE', 'Private quarantine storage is not configured.');
  const configured = directory ?? process.env.ASTRAK_ATTACHMENT_QUARANTINE_DIR;
  const local = process.env.LOCALAPPDATA;
  const root = configured || (process.env.NODE_ENV !== 'production' && local ? join(local, 'Astrak', 'attachment-quarantine') : null);
  if (!root) throw new ApiError(503, 'ATTACHMENT_STORAGE_UNAVAILABLE', 'Private quarantine storage is not configured.');
  const absolute = resolve(root);
  const pathFor = (key: string) => {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(key)) throw new Error('Invalid attachment storage key.');
    const path = resolve(absolute, key);
    if (!path.startsWith(`${absolute}${sep}`)) throw new Error('Attachment storage path escaped the quarantine directory.');
    return path;
  };
  return {
    async put(content) {
      await mkdir(absolute, { recursive: true, mode: 0o700 });
      const key = randomUUID();
      const handle = await open(pathFor(key), 'wx', 0o600);
      try { await handle.writeFile(content); }
      catch (error) { await handle.close(); await unlink(pathFor(key)).catch(() => undefined); throw error; }
      await handle.close();
      return { key, sha256: createHash('sha256').update(content).digest('hex') };
    },
    async get(key) { return readFile(pathFor(key)); },
    async remove(key) { await unlink(pathFor(key)); },
  };
}
