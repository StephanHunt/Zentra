import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import {
  composeActiveCss,
  validateManifestDirectory,
} from '../src/main/services/extensionUtils.ts';
import { DatabaseManager } from '../src/main/database/Database.ts';

describe('extensionUtils', () => {
  it('composes active CSS bundle from enabled built-in modules and custom CSS', () => {
    const empty = composeActiveCss(
      {
        'force-dark': false,
        'reader-view': false,
        'reduce-motion': false,
        'custom-css': false,
      },
      'body { color: red; }',
    );
    assert.equal(empty, '');

    const combined = composeActiveCss(
      {
        'force-dark': true,
        'reader-view': true,
        'reduce-motion': false,
        'custom-css': true,
      },
      'body { letter-spacing: 0.01em; }',
    );
    assert.ok(combined.includes('invert('));
    assert.ok(combined.includes('max-width: 780px'));
    assert.ok(combined.includes('letter-spacing: 0.01em'));
  });

  it('validates unpacked Chromium extension manifest.json directories', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zentra-ext-test-'));
    try {
      // Missing manifest.json
      assert.equal(validateManifestDirectory(tmpDir).ok, false);

      // Invalid manifest version
      fs.writeFileSync(
        path.join(tmpDir, 'manifest.json'),
        JSON.stringify({ name: 'Bad Ext', manifest_version: 1 }),
        'utf8',
      );
      assert.equal(validateManifestDirectory(tmpDir).ok, false);

      // Valid manifest v3
      fs.writeFileSync(
        path.join(tmpDir, 'manifest.json'),
        JSON.stringify({
          name: 'My Helper',
          version: '1.2.0',
          description: 'Useful helper',
          manifest_version: 3,
        }),
        'utf8',
      );
      const valid = validateManifestDirectory(tmpDir);
      assert.equal(valid.ok, true);
      if (valid.ok) {
        assert.equal(valid.data.name, 'My Helper');
        assert.equal(valid.data.version, '1.2.0');
        assert.equal(valid.data.description, 'Useful helper');
      }
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

describe('DatabaseManager.backupTo', () => {
  it('creates a standalone SQLite backup via VACUUM INTO', () => {
    const tmpDir = fs.mkdtempSync(
      path.join(os.tmpdir(), 'zentra-backup-test-'),
    );
    const livePath = path.join(tmpDir, 'zentra.db');
    const backupPath = path.join(tmpDir, 'zentra-backup.db');
    try {
      const db = new DatabaseManager(livePath);
      db.connection
        .prepare(
          'INSERT INTO bookmarks (title, url, folder, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
        )
        .run('Saved', 'https://example.com/', 'General', 1000, 1000);
      db.backupTo(backupPath);
      db.close();

      assert.equal(fs.existsSync(backupPath), true);
      const restored = new DatabaseManager(backupPath);
      assert.equal(restored.getSchemaVersion(), 3);
      const rows = restored.connection
        .prepare('SELECT title, url FROM bookmarks')
        .all() as Array<{ title: string; url: string }>;
      assert.equal(rows.length, 1);
      assert.equal(rows[0].title, 'Saved');
      restored.close();
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
