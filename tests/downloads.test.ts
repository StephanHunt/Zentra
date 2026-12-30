import assert from 'node:assert/strict';
import path from 'node:path';
import { describe, it } from 'node:test';
import { DatabaseManager } from '../src/main/database/Database.ts';
import {
  resolveUniqueFilePath,
  sanitizeFilename,
} from '../src/main/services/downloadUtils.ts';
import { DownloadStore } from '../src/main/services/DownloadStore.ts';

describe('downloadUtils', () => {
  it('sanitizes traversal, invalid characters, and Windows reserved names', () => {
    assert.equal(sanitizeFilename('../../evil/report.pdf'), 'report.pdf');
    assert.equal(sanitizeFilename('bad:name*?<>|.txt'), 'bad_name_____.txt');
    assert.equal(sanitizeFilename('CON.txt'), '_CON.txt');
    assert.equal(sanitizeFilename('...   '), 'download');
  });

  it('resolves unique filenames without overwriting existing files', () => {
    const existing = new Set<string>([
      path.join('/downloads', 'report.pdf'),
      path.join('/downloads', 'report (1).pdf'),
    ]);
    const next = resolveUniqueFilePath(
      '/downloads',
      'report.pdf',
      (candidate) => existing.has(candidate),
    );
    assert.equal(next, path.join('/downloads', 'report (2).pdf'));
  });
});

describe('DownloadStore', () => {
  it('persists normal downloads, recovers stale states, and isolates private downloads', () => {
    const db = new DatabaseManager(':memory:');
    try {
      const store = new DownloadStore(db.connection);

      store.saveRecord(
        {
          id: 'norm-active',
          filename: 'archive.zip',
          url: 'https://example.com/archive.zip',
          savePath: '/downloads/archive.zip',
          mimeType: 'application/zip',
          totalBytes: 1000,
          receivedBytes: 500,
          state: 'progressing',
          canResume: true,
          isPrivate: false,
          startedAt: 1_700_000_000_000,
          completedAt: null,
        },
        null,
      );

      store.saveRecord(
        {
          id: 'priv-1',
          filename: 'private.pdf',
          url: 'https://example.com/private.pdf',
          savePath: '/downloads/private.pdf',
          mimeType: 'application/pdf',
          totalBytes: 200,
          receivedBytes: 200,
          state: 'completed',
          canResume: false,
          isPrivate: true,
          startedAt: 1_700_000_001_000,
          completedAt: 1_700_000_002_000,
        },
        'private-win-A',
      );

      // Normal window sees only normal download
      const normalList = store.list({ isPrivate: false, windowId: 'normal' });
      assert.equal(normalList.length, 1);
      assert.equal(normalList[0].id, 'norm-active');

      // Private window A sees only its own download; Private window B sees none
      assert.equal(
        store.list({ isPrivate: true, windowId: 'private-win-A' }).length,
        1,
      );
      assert.equal(
        store.list({ isPrivate: true, windowId: 'private-win-B' }).length,
        0,
      );

      // Purge private window A
      store.purgePrivateWindow('private-win-A');
      assert.equal(
        store.list({ isPrivate: true, windowId: 'private-win-A' }).length,
        0,
      );

      // Re-instantiating store recovers stale progressing rows as interrupted
      const recoveredStore = new DownloadStore(db.connection);
      const recovered = recoveredStore.list({
        isPrivate: false,
        windowId: 'normal',
      });
      assert.equal(recovered.length, 1);
      assert.equal(recovered[0].state, 'interrupted');

      recoveredStore.clearCompleted({ isPrivate: false, windowId: 'normal' });
      assert.equal(
        recoveredStore.list({ isPrivate: false, windowId: 'normal' }).length,
        0,
      );
    } finally {
      db.close();
    }
  });
});
