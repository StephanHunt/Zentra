import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import { DatabaseManager } from '../src/main/database/Database.ts';
import { SettingsService } from '../src/main/services/SettingsService.ts';
import { getSearchBaseUrl } from '../src/shared/urlUtils.ts';

describe('SettingsService', () => {
  it('provides defaults, validates URLs, and persists settings across restarts', () => {
    const tmpDir = fs.mkdtempSync(
      path.join(os.tmpdir(), 'zentra-settings-test-'),
    );
    const dbPath = path.join(tmpDir, 'zentra.db');

    try {
      const db1 = new DatabaseManager(dbPath);
      const s1 = new SettingsService({
        db: db1.connection,
        defaultDownloadDir: 'C:\\Users\\Test\\Downloads',
      });

      const defaults = s1.get();
      assert.equal(defaults.theme, 'dark');
      assert.equal(defaults.accent, 'orbital-blue');
      assert.equal(defaults.density, 'comfortable');
      assert.equal(defaults.searchEngine, 'duckduckgo');
      assert.equal(defaults.quickLinks.length, 3);

      // Unsafe Speed Dial URL rejected
      const bad = s1.update({
        quickLinks: [
          { id: 'orbital-lab', title: 'Evil', url: 'javascript:alert(1)' },
        ],
      });
      assert.equal(bad.ok, false);

      // Valid update persists
      const updated = s1.update({
        theme: 'light',
        accent: 'emerald',
        density: 'compact',
        searchEngine: 'brave',
        askBeforeDownload: true,
        quickLinks: [
          { id: 'orbital-lab', title: 'Docs', url: 'example.com/docs' },
        ],
      });
      assert.equal(updated.ok, true);
      db1.close();

      // Reopen DB and confirm persistence
      const db2 = new DatabaseManager(dbPath);
      const s2 = new SettingsService({
        db: db2.connection,
        defaultDownloadDir: 'C:\\Fallback',
      });
      const loaded = s2.get();
      assert.equal(loaded.theme, 'light');
      assert.equal(loaded.accent, 'emerald');
      assert.equal(loaded.density, 'compact');
      assert.equal(loaded.searchEngine, 'brave');
      assert.equal(loaded.askBeforeDownload, true);
      assert.equal(loaded.quickLinks[0].title, 'Docs');
      assert.equal(loaded.quickLinks[0].url, 'https://example.com/docs');
      assert.equal(
        getSearchBaseUrl(loaded.searchEngine),
        'https://search.brave.com/search?q=',
      );
      db2.close();
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
