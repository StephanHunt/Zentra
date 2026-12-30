import { type BrowserWindow, type Session, session } from 'electron';
import type { AdBlockService } from '../services/AdBlockService';
import type { DownloadService } from '../services/DownloadService';

const NORMAL_PARTITION = 'persist:zentra-normal';

function applyDefaultPermissions(targetSession: Session): void {
  targetSession.setPermissionRequestHandler(
    (_webContents, _permission, callback) => {
      callback(false);
    },
  );
  targetSession.setPermissionCheckHandler(() => false);
}

export class SessionManager {
  private readonly adBlockService: AdBlockService;
  private readonly downloadService: DownloadService;
  private readonly onBlockedForWebContents: (webContentsId: number) => void;
  private normalSession: Session | null = null;

  constructor(options: {
    adBlockService: AdBlockService;
    downloadService: DownloadService;
    onBlockedForWebContents: (webContentsId: number) => void;
  }) {
    this.adBlockService = options.adBlockService;
    this.downloadService = options.downloadService;
    this.onBlockedForWebContents = options.onBlockedForWebContents;
  }

  getNormalSession(): Session {
    if (this.normalSession) {
      return this.normalSession;
    }
    const normal = session.fromPartition(NORMAL_PARTITION);
    applyDefaultPermissions(normal);
    this.adBlockService.attachToSession(normal, this.onBlockedForWebContents);
    this.downloadService.attachToSession(normal, {
      isPrivate: false,
      windowId: null,
    });
    this.normalSession = normal;
    return normal;
  }

  createPrivateSession(
    windowId: string,
    parentWindow?: BrowserWindow,
  ): Session {
    // Omitting "persist:" guarantees an isolated, in-memory Electron session.
    const privateSession = session.fromPartition(`private-${windowId}`);
    applyDefaultPermissions(privateSession);
    this.adBlockService.attachToSession(
      privateSession,
      this.onBlockedForWebContents,
    );
    this.downloadService.attachToSession(privateSession, {
      isPrivate: true,
      windowId,
      parentWindow,
    });
    return privateSession;
  }

  async destroyPrivateSession(privateSession: Session): Promise<void> {
    await Promise.allSettled([
      privateSession.clearStorageData(),
      privateSession.clearCache(),
      privateSession.clearAuthCache(),
    ]);
  }
}
