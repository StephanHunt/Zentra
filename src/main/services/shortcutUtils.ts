import path from 'node:path';

export interface ShortcutPathsResult {
  supported: boolean;
  desktopPath: string;
  startMenuPath: string;
}

export function resolveShortcutPaths(params: {
  platform: string;
  desktopDir: string;
  appDataDir: string;
  homeDir: string;
}): ShortcutPathsResult {
  if (params.platform === 'win32') {
    return {
      supported: true,
      desktopPath: path.join(params.desktopDir, 'Zentra.lnk'),
      startMenuPath: path.join(
        params.appDataDir,
        'Microsoft',
        'Windows',
        'Start Menu',
        'Programs',
        'Zentra.lnk',
      ),
    };
  }

  if (params.platform === 'linux') {
    return {
      supported: true,
      desktopPath: path.join(params.desktopDir, 'zentra.desktop'),
      startMenuPath: path.join(
        params.homeDir,
        '.local',
        'share',
        'applications',
        'zentra.desktop',
      ),
    };
  }

  return {
    supported: false,
    desktopPath: '',
    startMenuPath: '',
  };
}

function escapeDesktopExecArg(value: string): string {
  const escaped = value
    .replaceAll('\\', '\\\\')
    .replaceAll('"', '\\"')
    .replaceAll('$', '\\$')
    .replaceAll('`', '\\`');
  return `"${escaped}"`;
}

export function buildLinuxDesktopEntry(params: {
  name: string;
  execPath: string;
  args?: string;
  iconPath?: string;
}): string {
  const execParts = [escapeDesktopExecArg(params.execPath)];
  if (params.args && params.args.trim()) {
    execParts.push(escapeDesktopExecArg(params.args.trim()));
  }

  const lines = [
    '[Desktop Entry]',
    'Type=Application',
    'Version=1.0',
    `Name=${params.name}`,
    'GenericName=Web Browser',
    'Comment=Private, local-first desktop web browser',
    `Exec=${execParts.join(' ')}`,
    ...(params.iconPath ? [`Icon=${params.iconPath}`] : []),
    'Terminal=false',
    'Categories=Network;WebBrowser;',
    'StartupWMClass=Zentra',
    '',
  ];

  return lines.join('\n');
}
