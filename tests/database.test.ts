import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import { DatabaseManager } from '../src/main/database/Database.ts';
import { BookmarkService } from '../src/main/services/BookmarkService.ts';
import { HistoryService } from '../src/main/services/HistoryService.ts';

describe('DatabaseManager', () => {
  it('applies migrations idempotently and persists data across restarts', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zentra-db-test-'));
    const dbPath = path.join(tmpDir, 'zentra.db');

    try {
      const db1 = new DatabaseManager(dbPath);
      assert.equal(db1.getSchemaVersion(), 3);
      const bookmarks1 = new BookmarkService(db1.connection);
      const history1 = new HistoryService(db1.connection);

      const added = bookmarks1.add({
        title: 'Example',
        url: 'https://example.com',
        folder: 'Work',
      });
      assert.equal(added.ok, true);
      history1.recordVisit({
        url: 'https://example.com',
        title: 'Example Domain',
        visitedAt: 1_700_000_000_000,
      });
      db1.close();

      // Re-open database and confirm persistence + idempotent migration check.
      const db2 = new DatabaseManager(dbPath);
      assert.equal(db2.getSchemaVersion(), 3);
      const bookmarks2 = new BookmarkService(db2.connection);
      const history2 = new HistoryService(db2.connection);

      const savedBookmarks = bookmarks2.list();
      assert.equal(savedBookmarks.length, 1);
      assert.equal(savedBookmarks[0].title, 'Example');
      assert.equal(savedBookmarks[0].url, 'https://example.com/');
      assert.equal(savedBookmarks[0].folder, 'Work');

      const savedHistory = history2.list();
      assert.equal(savedHistory.length, 1);
      assert.equal(savedHistory[0].title, 'Example Domain');
      db2.close();
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

describe('BookmarkService', () => {
  it('supports CRUD, folders, duplicate rejection, and safe URL filtering', () => {
    const db = new DatabaseManager(':memory:');
    try {
      const service = new BookmarkService(db.connection);

      assert.equal(
        service.add({ title: 'Bad JS', url: 'javascript:alert(1)' }).ok,
        false,
      );
      assert.equal(
        service.add({ title: 'Bad File', url: 'file:///C:/Windows/win.ini' })
          .ok,
        false,
      );
      assert.equal(
        service.add({ title: 'Home', url: 'zentra://home' }).ok,
        false,
      );
      assert.equal(
        service.add({ title: 'Not URL', url: 'just some search words' }).ok,
        false,
      );

      const first = service.add({
        title: 'MDN Docs',
        url: 'developer.mozilla.org/en-US/',
        folder: 'Dev',
        favicon: 'https://developer.mozilla.org/favicon.ico',
      });
      assert.equal(first.ok, true);
      if (!first.ok) {
        return;
      }
      assert.equal(first.data.url, 'https://developer.mozilla.org/en-US/');

      // Duplicate rejection
      const dup = service.add({
        title: 'MDN Duplicate',
        url: 'https://developer.mozilla.org/en-US/',
      });
      assert.equal(dup.ok, false);

      // Search with SQL LIKE metacharacters safely escaped
      const percentItem = service.add({
        title: '100% Privacy Guide',
        url: 'https://example.org/100',
        folder: 'General',
      });
      assert.equal(percentItem.ok, true);
      assert.equal(service.list('100%').length, 1);
      assert.equal(service.list('MDN', 'Dev').length, 1);
      assert.equal(service.list('MDN', 'General').length, 0);
      assert.deepEqual(service.listFolders(), ['General', 'Dev']);

      // Update bookmark
      const updated = service.update(first.data.id, {
        title: 'MDN Web Docs',
        folder: 'Reference',
      });
      assert.equal(updated.ok, true);
      if (updated.ok) {
        assert.equal(updated.data.title, 'MDN Web Docs');
        assert.equal(updated.data.folder, 'Reference');
      }

      // Find by URL
      assert.equal(
        service.findByUrl('https://developer.mozilla.org/en-US/')?.id,
        first.data.id,
      );

      // Delete
      service.remove(first.data.id);
      assert.equal(
        service.findByUrl('https://developer.mozilla.org/en-US/'),
        null,
      );
    } finally {
      db.close();
    }
  });
});

describe('HistoryService', () => {
  it('never records private visits or non-http URLs', () => {
    const db = new DatabaseManager(':memory:');
    try {
      const service = new HistoryService(db.connection);
      assert.equal(
        service.recordVisit({
          url: 'https://private.example.com',
          title: 'Secret',
          isPrivate: true,
        }),
        null,
      );
      assert.equal(
        service.recordVisit({
          url: 'zentra://home',
          title: 'Zentra Home',
        }),
        null,
      );
      assert.equal(service.list().length, 0);
    } finally {
      db.close();
    }
  });

  it('records visits, updates latest metadata, searches, deletes, and clears by range', () => {
    const db = new DatabaseManager(':memory:');
    try {
      const service = new HistoryService(db.connection);
      const now = 1_700_000_000_000;

      const oldEntry = service.recordVisit({
        url: 'https://archive.example.com',
        title: 'Archive',
        visitedAt: now - 10 * 86_400_000,
      });
      const dayEntry = service.recordVisit({
        url: 'https://news.example.com',
        title: 'News',
        visitedAt: now - 6 * 3_600_000,
      });
      const recentEntry = service.recordVisit({
        url: 'https://example.com',
        title: 'example.com',
        visitedAt: now - 60_000,
      });

      assert.ok(oldEntry && dayEntry && recentEntry);

      service.updateLatestMetadata({
        url: 'https://example.com',
        title: 'Example Domain',
        favicon: 'https://example.com/favicon.ico',
        nowMs: now,
      });

      // Private metadata update must be ignored
      service.updateLatestMetadata({
        url: 'https://example.com',
        title: 'Should Not Overwrite',
        isPrivate: true,
        nowMs: now,
      });

      const found = service.list('Example Domain');
      assert.equal(found.length, 1);
      assert.equal(found[0].title, 'Example Domain');
      assert.equal(found[0].favicon, 'https://example.com/favicon.ico');

      // Clear last hour -> removes only recentEntry
      assert.equal(service.clear('hour', now), 1);
      assert.equal(service.list().length, 2);

      // Clear last day -> removes dayEntry
      assert.equal(service.clear('day', now), 1);
      assert.equal(service.list().length, 1);

      // Remove remaining via delete or clear('all')
      service.remove(oldEntry.id);
      assert.equal(service.list().length, 0);
    } finally {
      db.close();
    }
  });
});
