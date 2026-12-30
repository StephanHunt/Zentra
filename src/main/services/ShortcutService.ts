import fs from 'node:fs';
import path from 'node:path';
import type {
  ServiceResult,
  ShortcutStatus,
  ShortcutTarget,
} from '../../shared/types.ts';
import {
  buildLinuxDesktopEntry,
  resolveShortcutPaths,
} from './shortcutUtils.ts';

export interface WinShortcutDetails {
  target: string;
  args?: string;
  cwd?: string;
  description?: string;
  icon?: string;
  iconIndex?: number;
  appUserModelId?: string;
}

export interface ShortcutServiceOptions {
  platform: string;
  isPackaged: boolean;
  execPath: string;
  appPath: string;
  iconPath?: string;
  desktopDir: string;
  appDataDir: string;
  homeDir: string;
  writeWinShortcut?: (
    shortcutPath: string,
    operation: 'create' | 'replace',
    details: WinShortcutDetails,
  ) => boolean;
}

export class ShortcutService {
  private readonly options: ShortcutServiceOptions;
  private readonly paths: ReturnType<typeof resolveShortcutPaths>;

  constructor(options: ShortcutServiceOptions) {
    this.options = options;
    this.paths = resolveShortcutPaths({
      platform: options.platform,
      desktopDir: options.desktopDir,
      appDataDir: options.appDataDir,
      homeDir: options.homeDir,
    });
  }

  getStatus(): ShortcutStatus {
    return {
      supported: this.paths.supported,
      platform: this.options.platform,
      isPackaged: this.options.isPackaged,
      desktopExists:
        this.paths.supported && fs.existsSync(this.paths.desktopPath),
      startMenuExists:
        this.paths.supported && fs.existsSync(this.paths.startMenuPath),
      desktopPath: this.paths.desktopPath,
      startMenuPath: this.paths.startMenuPath,
    };
  }

  create(target: ShortcutTarget): ServiceResult<ShortcutStatus> {
    if (!this.paths.supported) {
      return {
        ok: false,
        error: `Shortcut creation is not supported on platform "${this.options.platform}".`,
      };
    }

    const targetPath =
      target === 'desktop' ? this.paths.desktopPath : this.paths.startMenuPath;

    try {
      fs.mkdirSync(path.dirname(targetPath), { recursive: true });

      if (this.options.platform === 'win32') {
        if (!this.options.writeWinShortcut) {
          return {
            ok: false,
            error: 'Windows shortcut writer is unavailable.',
          };
        }
        const operation: 'create' | 'replace' = fs.existsSync(targetPath)
          ? 'replace'
          : 'create';
        const ok = this.options.writeWinShortcut(targetPath, operation, {
          target: this.options.execPath,
          args: this.options.isPackaged
            ? ''
            : JSON.stringify(this.options.appPath),
          cwd: path.dirname(this.options.execPath),
          description: 'Zentra Private Browser',
          ...(this.options.iconPath
            ? { icon: this.options.iconPath, iconIndex: 0 }
            : {}),
          appUserModelId: 'com.zentra.browser',
        });
        if (!ok) {
          return {
            ok: false,
            error: 'Windows failed to create the shortcut file.',
          };
        }
      } else if (this.options.platform === 'linux') {
        const entry = buildLinuxDesktopEntry({
          name: 'Zentra',
          execPath: this.options.execPath,
          args: this.options.isPackaged ? undefined : this.options.appPath,
          iconPath: this.options.iconPath,
        });
        fs.writeFileSync(targetPath, entry, 'utf8');
        fs.chmodSync(targetPath, 0o755);
      }

      return { ok: true, data: this.getStatus() };
    } catch (error) {
      return {
        ok: false,
        error:
          error instanceof Error
            ? `Failed to create shortcut: ${error.message}`
            : 'Failed to create shortcut.',
      };
    }
  }

  remove(target: ShortcutTarget): ServiceResult<ShortcutStatus> {
    if (!this.paths.supported) {
      return {
        ok: false,
        error: `Shortcut management is not supported on platform "${this.options.platform}".`,
      };
    }

    const targetPath =
      target === 'desktop' ? this.paths.desktopPath : this.paths.startMenuPath;

    try {
      if (fs.existsSync(targetPath)) {
        fs.unlinkSync(targetPath);
      }
      return { ok: true, data: this.getStatus() };
    } catch (error) {
      return {
        ok: false,
        error:
          error instanceof Error
            ? `Failed to remove shortcut: ${error.message}`
            : 'Failed to remove shortcut.',
      };
    }
  }
}
