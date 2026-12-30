import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import {
  ShortcutService,
  type WinShortcutDetails,
} from '../src/main/services/ShortcutService.ts';
import {
  buildLinuxDesktopEntry,
  resolveShortcutPaths,
} from '../src/main/services/shortcutUtils.ts';

describe('shortcutUtils', () => {
  it('resolves platform-specific shortcut paths for Windows and Linux', () => {
    const win = resolveShortcutPaths({
      platform: 'win32',
      desktopDir: 'C:\\Users\\Demo\\Desktop',
      appDataDir: 'C:\\Users\\Demo\\AppData\\Roaming',
      homeDir: 'C:\\Users\\Demo',
    });
    assert.equal(win.supported, true);
    assert.ok(win.desktopPath.endsWith('Zentra.lnk'));
    assert.ok(win.startMenuPath.includes('Start Menu'));

    const linux = resolveShortcutPaths({
      platform: 'linux',
      desktopDir: '/home/demo/Desktop',
      appDataDir: '/home/demo/.config',
      homeDir: '/home/demo',
    });
    assert.equal(linux.supported, true);
    assert.ok(linux.desktopPath.endsWith('zentra.desktop'));
    assert.ok(linux.startMenuPath.includes('.local'));

    const mac = resolveShortcutPaths({
      platform: 'darwin',
      desktopDir: '/Users/demo/Desktop',
      appDataDir: '/Users/demo/Library/Application Support',
      homeDir: '/Users/demo',
    });
    assert.equal(mac.supported, false);
  });

  it('builds a valid quoted Freedesktop .desktop entry', () => {
    const content = buildLinuxDesktopEntry({
      name: 'Zentra',
      execPath: '/opt/My Apps/zentra',
      iconPath: '/opt/My Apps/resources/icons/zentra.png',
    });
    assert.ok(content.includes('[Desktop Entry]'));
    assert.ok(content.includes('Exec="/opt/My Apps/zentra"'));
    assert.ok(content.includes('Icon=/opt/My Apps/resources/icons/zentra.png'));
    assert.ok(content.includes('Categories=Network;WebBrowser;'));
  });
});

describe('ShortcutService', () => {
  it('creates and removes Linux .desktop shortcuts cleanly', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zentra-sc-linux-'));
    try {
      const service = new ShortcutService({
        platform: 'linux',
        isPackaged: true,
        execPath: '/opt/zentra/zentra',
        appPath: '/opt/zentra/resources/app.asar',
        iconPath: '/opt/zentra/resources/icons/zentra.png',
        desktopDir: path.join(tmpDir, 'Desktop'),
        appDataDir: path.join(tmpDir, 'config'),
        homeDir: tmpDir,
      });

      assert.equal(service.getStatus().desktopExists, false);
      assert.equal(service.getStatus().startMenuExists, false);

      const createdDesktop = service.create('desktop');
      assert.equal(createdDesktop.ok, true);
      assert.equal(service.getStatus().desktopExists, true);

      const desktopText = fs.readFileSync(
        service.getStatus().desktopPath,
        'utf8',
      );
      assert.ok(desktopText.includes('Name=Zentra'));

      const removedDesktop = service.remove('desktop');
      assert.equal(removedDesktop.ok, true);
      assert.equal(service.getStatus().desktopExists, false);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('calls native Windows shortcut writer with icon and handles removal', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zentra-sc-win-'));
    const operations: string[] = [];
    try {
      let capturedDetails: WinShortcutDetails | null = null;
      const service = new ShortcutService({
        platform: 'win32',
        isPackaged: true,
        execPath: 'C:\\Zentra\\Zentra.exe',
        appPath: 'C:\\Zentra\\resources\\app.asar',
        iconPath: 'C:\\Zentra\\resources\\icons\\zentra.ico',
        desktopDir: path.join(tmpDir, 'Desktop'),
        appDataDir: path.join(tmpDir, 'AppData'),
        homeDir: tmpDir,
        writeWinShortcut: (shortcutPath, op, details) => {
          operations.push(op);
          capturedDetails = details;
          fs.writeFileSync(shortcutPath, 'stub-lnk', 'utf8');
          return true;
        },
      });

      const res = service.create('desktop');
      assert.equal(res.ok, true);
      assert.equal(service.getStatus().desktopExists, true);
      assert.equal(capturedDetails?.target, 'C:\\Zentra\\Zentra.exe');
      assert.equal(
        capturedDetails?.icon,
        'C:\\Zentra\\resources\\icons\\zentra.ico',
      );

      // Second call on existing .lnk uses 'replace'
      const updated = service.create('desktop');
      assert.equal(updated.ok, true);
      assert.deepEqual(operations, ['create', 'replace']);

      const removed = service.remove('desktop');
      assert.equal(removed.ok, true);
      assert.equal(service.getStatus().desktopExists, false);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
