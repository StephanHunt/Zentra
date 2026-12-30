import fs from 'node:fs';
import path from 'node:path';

// Windows forbids these characters and reserved device names in filenames.
// eslint-disable-next-line no-control-regex
const CONTROL_CHARS_RE = /[\u0000-\u001f\u007f]/g;
const INVALID_FILENAME_CHARS_RE = /[<>:"/\\|?*]/g;
const RESERVED_WINDOWS_NAME_RE =
  /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i;

const MAX_FILENAME_LENGTH = 180;

export function sanitizeFilename(rawName: string): string {
  const normalizedSeparators = rawName.replaceAll('\\', '/');
  const base = path.posix.basename(normalizedSeparators);
  let cleaned = base
    .replace(CONTROL_CHARS_RE, '')
    .replace(INVALID_FILENAME_CHARS_RE, '_')
    .trim()
    .replace(/^[.\s]+/, '')
    .replace(/[.\s]+$/, '');

  if (!cleaned) {
    cleaned = 'download';
  }

  if (RESERVED_WINDOWS_NAME_RE.test(cleaned)) {
    cleaned = `_${cleaned}`;
  }

  if (cleaned.length > MAX_FILENAME_LENGTH) {
    const ext = path.extname(cleaned);
    const maxStem = Math.max(1, MAX_FILENAME_LENGTH - ext.length);
    cleaned = `${cleaned.slice(0, maxStem)}${ext}`;
  }

  return cleaned;
}

export function resolveUniqueFilePath(
  dir: string,
  filename: string,
  existsFn: (candidate: string) => boolean = fs.existsSync,
): string {
  const safeName = sanitizeFilename(filename);
  const candidate = path.join(dir, safeName);
  if (!existsFn(candidate)) {
    return candidate;
  }

  const ext = path.extname(safeName);
  const stem = ext ? safeName.slice(0, -ext.length) : safeName;

  for (let index = 1; index <= 9999; index += 1) {
    const nextName = `${stem} (${index})${ext}`;
    const nextPath = path.join(dir, nextName);
    if (!existsFn(nextPath)) {
      return nextPath;
    }
  }

  return path.join(dir, `${stem}-${Date.now()}${ext}`);
}
