<div align="center">

<img src=".github/assets/zentra-banner.jpg" alt="Zentra" width="100%" />

<br /><br />

![Platform](https://img.shields.io/badge/Platform-Windows%20%C2%B7%20Linux-1A8CFF?style=flat-square&labelColor=16181D)
![Engine](https://img.shields.io/badge/Engine-Electron%2045%20%C2%B7%20Chromium-2A2D34?style=flat-square&labelColor=16181D)
![UI](https://img.shields.io/badge/UI-React%2019%20%C2%B7%20TypeScript-1A8CFF?style=flat-square&labelColor=16181D)
![Version](https://img.shields.io/badge/Version-v1.0-2A2D34?style=flat-square&labelColor=16181D)
![License](https://img.shields.io/badge/License-MIT-1A8CFF?style=flat-square&labelColor=16181D)

<p>
  <strong>A private, local-first desktop web browser built for speed, calm focus, and full local control.</strong><br />
  <sub>Zero cloud sync, zero user accounts, built-in tracker blocking, isolated private windows, and optional confirm-before-send AI.</sub>
</p>

<p>
  <a href="#core-capabilities">Capabilities</a> &nbsp;•&nbsp;
  <a href="#release-binaries">Binaries</a> &nbsp;•&nbsp;
  <a href="#architecture">Architecture</a> &nbsp;•&nbsp;
  <a href="#keyboard-shortcuts">Shortcuts</a> &nbsp;•&nbsp;
  <a href="#security--privacy">Security &amp; Privacy</a> &nbsp;•&nbsp;
  <a href="#build-from-source">Build</a> &nbsp;•&nbsp;
  <a href="#installation">Install</a> &nbsp;•&nbsp;
  <a href="#license">License</a>
</p>

<br />

<img src=".github/assets/ui-preview.jpg" alt="Zentra v1.0 — Desktop Browser UI Preview" width="100%" />

</div>

<p align="center"><img src=".github/assets/divider.svg" alt="" width="100%" /></p>

## Core Capabilities

<table>
  <tr>
    <td width="50%" valign="top">
      <strong>Multi-Tab <code>WebContentsView</code> Engine</strong><br />
      <sub>Isolated Chromium tabs with smart URL normalization (DuckDuckGo, Google, Brave Search, Startpage), Back/Forward/Reload/Home, favicons, Find in Page (<code>Ctrl+F</code>), Page Zoom, safe popup handling, and native right-click context menus.</sub>
    </td>
    <td width="50%" valign="top">
      <strong>Privacy Shield (Ad &amp; Tracker Blocker)</strong><br />
      <sub>Offline baseline filter list (153 domain rules), optional user-triggered updates from Peter Lowe's List (<code>pgl.yoyo.org</code>), global toggle, per-site allowlist, and live blocked-request counters.</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <strong>Tor Travel (Private Windows)</strong><br />
      <sub>Isolated in-memory Electron sessions (<code>private-&lt;windowId&gt;</code>) separated from normal cookies, cache, storage, history, and downloads. Closing a Private Window wipes its session data automatically.</sub>
    </td>
    <td width="50%" valign="top">
      <strong>Orbital Lab &amp; Deep Archive</strong><br />
      <sub>Built-in web modules (<code>Orbital Dark Mode</code>, <code>Focus Reader Mode</code>, <code>Motion Calm</code>, Custom User CSS) and unpacked Chromium extension loader in <code>zentra://orbital-lab</code>, plus a SQLite-backed visual Favorites grid in <code>zentra://deep-archive</code>.</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <strong>Local-First SQLite Storage</strong><br />
      <sub>Bookmarks, history, downloads, allowlists, and settings stay local via built-in <code>node:sqlite</code> (schema v3), with <code>VACUUM INTO</code> database backups, themes, UI density presets, and Desktop/Start Menu shortcut management.</sub>
    </td>
    <td width="50%" valign="top">
      <strong>Optional Confirm-Before-Send AI</strong><br />
      <sub>Opt-in OpenAI-Compatible &amp; Google Gemini sidebar running exclusively in the Main Process. API keys use OS-level async <code>safeStorage</code> encryption, and every request requires explicit confirmation before sending page or selected text.</sub>
    </td>
  </tr>
</table>

<p align="center"><img src=".github/assets/divider.svg" alt="" width="100%" /></p>

## Release Binaries

Download the latest release from [GitHub Releases (`v1.0`)](https://github.com/StephanHunt/Zentra/releases/tag/v1.0):

| File                                                                                                                    | Size      | SHA-256                                                            | Role                                  |
| :---------------------------------------------------------------------------------------------------------------------- | :-------- | :----------------------------------------------------------------- | :------------------------------------ |
| [`Zentra-1.0.0-Setup.exe`](https://github.com/StephanHunt/Zentra/releases/download/v1.0/Zentra-1.0.0-Setup.exe)         | 136.13 MB | `cdc11a0dab17cecd7d9b4cba2ac11314e264a6aab51a8fbc47e86f4416735ec4` | Windows x64 Setup Wizard (Inno Setup) |
| [`Zentra-win32-x64-1.0.0.zip`](https://github.com/StephanHunt/Zentra/releases/download/v1.0/Zentra-win32-x64-1.0.0.zip) | 151.46 MB | `121613d1d5b2a2994a83fae7b8c4d545aea766ec52c6b5992260fa4a30a01811` | Portable Windows x64 archive          |
| [`SHA256SUMS.txt`](https://github.com/StephanHunt/Zentra/releases/download/v1.0/SHA256SUMS.txt)                         | 182 B     | `96d9ef93a18a07d10388c0c70032a119ca023b4d9d060ce9fae386c6258a6ebe` | Official SHA-256 checksum manifest    |

<p align="center"><img src=".github/assets/divider.svg" alt="" width="100%" /></p>

## Architecture

Clean separation between the Electron Main Process, minimal `contextBridge` preload, pure domain/service modules, and React renderer UI:

```text
Zentra/
├── forge.config.mts               # Electron Forge packaging, makers & fuses
├── installer/
│   ├── zentra.iss                 # Inno Setup 6 Windows Setup Wizard script
│   └── assets/                    # Dark Orbital wizard sidebar & header BMPs
├── scripts/
│   └── build-installer.ps1        # Builds out/make/inno/Zentra-<ver>-Setup.exe
├── resources/
│   ├── filters/
│   │   └── default-filters.txt    # Offline baseline ad/tracker filter list (CC0-1.0)
│   └── icons/                     # Multi-size Windows .ico & Linux .png app icons
├── tests/                         # Unit & SQLite persistence tests (node --test)
│   ├── adblock.test.ts
│   ├── ai.test.ts
│   ├── database.test.ts
│   ├── downloads.test.ts
│   ├── extensions.test.ts
│   ├── settings.test.ts
│   ├── shortcuts.test.ts
│   ├── urlUtils.test.ts
│   └── validators.test.ts
└── src/
    ├── main.ts                    # Composition root & automated smoke test runner
    ├── preload.ts                 # Minimal contextBridge API (window.zentraAPI)
    ├── main/
    │   ├── browser/               # BrowserManager, SessionManager, TabManager
    │   ├── database/              # node:sqlite wrapper & schema v1–v3 migrations
    │   ├── ipc/                   # Sender-verified IPC handlers & runtime validators
    │   └── services/              # AdBlock, AI, Bookmarks, Downloads, Extensions, History, Settings, Shortcuts
    ├── renderer/
    │   ├── App.tsx                # Root browser shell & panel orchestration
    │   ├── components/            # TabBar, AddressBar, LeftRail, HomePage, OrbitalLab, DeepArchive, SideDrawer, etc.
    │   └── styles/                # Design tokens & Dark Orbital / Light themes
    └── shared/                    # Shared IPC channel constants, types & URL utils
```

<p align="center"><img src=".github/assets/divider.svg" alt="" width="100%" /></p>

## Keyboard Shortcuts

| Shortcut                       | Action                             |
| :----------------------------- | :--------------------------------- |
| `Ctrl+T`                       | New tab                            |
| `Ctrl+W`                       | Close active tab                   |
| `Ctrl+Tab` / `Ctrl+Shift+Tab`  | Switch tabs                        |
| `Ctrl+L`                       | Focus address bar                  |
| `Ctrl+F`                       | Find in page                       |
| `Ctrl+=` / `Ctrl+-` / `Ctrl+0` | Zoom in / out / reset to 100%      |
| `Ctrl+R` / `F5`                | Reload current page                |
| `Alt+Left` / `Alt+Right`       | Go back / forward                  |
| `Ctrl+Shift+N`                 | Open Private Window (`Tor Travel`) |

<p align="center"><img src=".github/assets/divider.svg" alt="" width="100%" /></p>

## Security & Privacy

- **Hardened renderer sandbox:** `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, `webSecurity: true`, `allowRunningInsecureContent: false`, and strict CSP (`script-src 'self'`).
- **Untrusted web isolation:** No `preload` script is attached to arbitrary `WebContentsView` pages. Only `http:` and `https:` schemes are permitted for general navigation (blocks `javascript:`, `file:`, `data:`, `vbscript:`, etc.).
- **Authenticated IPC:** Minimal `contextBridge` API (`window.zentraAPI`) with strict sender verification and runtime validation.
- **Electron Fuses:** `RunAsNode: false`, `EnableCookieEncryption: true`, and `OnlyLoadAppFromAsar: true` via `@electron-forge/plugin-fuses`.
- **Safe downloads & secrets:** Downloaded files are never executed or opened automatically. AI API keys are never embedded in code, passed in URL query strings, or exposed to the renderer.

> [!NOTE]
> **Honest Scope:** Privacy Shield performs request-level domain filtering and does not provide full parity with extensions like uBlock Origin (e.g., cosmetic element hiding). Private Browsing (`Tor Travel`) keeps session data out of Zentra's normal profile, but it does **not** route traffic over the Tor network or hide activity from websites, your ISP, local networks, or DNS providers.

### Local Data Locations

All persistent normal-profile data is stored under Electron's `app.getPath('userData')`:

- **Windows:** `%APPDATA%\Zentra\`
- **Linux:** `~/.config/Zentra/`

Stored files include `zentra.db` (SQLite schema v3: `bookmarks`, `history`, `app_state`, `adblock_allowlist`, `downloads`), optional cached filter lists (`filters/pgl-yoyo.txt`), and OS-encrypted AI API keys (when `safeStorage` is available).

<p align="center"><img src=".github/assets/divider.svg" alt="" width="100%" /></p>

## Build from Source

### Prerequisites

- **Node.js:** 22+ / 24+ / 26+ (verified on Node `v26.13.1`, npm `11.20.0`)
- No C++ native addon compiler required (uses Electron's built-in `node:sqlite`)

### Commands

```powershell
# Install dependencies (using lockfile)
npm install

# Run in development mode
npm start

# Lint, format check, typecheck, and run unit tests
npm run lint
npm run typecheck
npm test

# Package app binary without installer
npm run package

# Build installers/archives for the current OS
npm run make

# Build Windows Setup Wizard (requires Inno Setup 6)
npm run make:installer
```

### Automated Smoke Test

Run against a packaged binary using an isolated temporary profile (never touches your real user data):

```powershell
$env:ZENTRA_SMOKE_TEST="1"
.\out\Zentra-win32-x64\Zentra.exe
```

<p align="center"><img src=".github/assets/divider.svg" alt="" width="100%" /></p>

## Installation

### Windows

Download the `v1.0` Setup Wizard or portable archive from [GitHub Releases](https://github.com/StephanHunt/Zentra/releases/tag/v1.0):

- **Setup Wizard (recommended):** `Zentra-1.0.0-Setup.exe` (local build: `out/make/inno/Zentra-1.0.0-Setup.exe`)
  - Choose **All Users** (`C:\Program Files\Zentra`) or **Current User** (`%LOCALAPPDATA%\Programs\Zentra`).
  - Registers Zentra in **Control Panel → Programs and Features** and **Settings → Apps → Installed apps** with native uninstaller (prompts whether to remove `%APPDATA%\Zentra` profile data on uninstall).
  - Registers `Zentra` in **App Paths** (`Win+R`) and optionally registers Zentra in **Windows Default Apps** for `http`/`https` links.
- **Portable archive:** `Zentra-win32-x64-1.0.0.zip` (local build: `out/make/zip/win32/x64/Zentra-win32-x64-1.0.0.zip`)

Verify your download:

```powershell
Get-FileHash .\Zentra-1.0.0-Setup.exe -Algorithm SHA256
Get-FileHash .\Zentra-win32-x64-1.0.0.zip -Algorithm SHA256
```

### Linux

Run `npm run make` on a Linux host to generate:

- **Debian/Ubuntu:** `out/make/deb/x64/` (requires `dpkg` / `fakeroot`)
- **Fedora/RHEL:** `out/make/rpm/x64/` (requires `rpmbuild`)
- **Portable archive:** `out/make/zip/linux/x64/`

### Platform QA Status

- [x] **Windows 10 x64** — Unit tests, typecheck, lint, `npm run package`, `npm run make`, `npm run make:installer` (Inno Setup 6), and packaged smoke test verified.
- [ ] **Linux** — `MakerDeb`, `MakerRpm`, and `MakerZIP` configured with `resources/icons/zentra.png`; build and runtime testing still need to be executed on a Linux host.

<p align="center"><img src=".github/assets/divider.svg" alt="" width="100%" /></p>

## Dependency Licenses

| Package                         | Version              | License    | Role                       |
| :------------------------------ | :------------------- | :--------- | :------------------------- |
| `react` / `react-dom`           | `19.3.1`             | MIT        | Runtime UI                 |
| `lucide-react`                  | `1.96.0`             | ISC        | Icons                      |
| `electron-squirrel-startup`     | `1.0.1`              | Apache-2.0 | Windows Squirrel lifecycle |
| `electron`                      | `45.8.2`             | MIT        | Desktop & Chromium runtime |
| `@electron-forge/*`             | `8.1.2`              | MIT        | Packaging & makers         |
| `@electron/fuses`               | `2.1.3`              | MIT        | Binary security fuses      |
| `vite` / `@vitejs/plugin-react` | `8.4.6` / `6.4.0`    | MIT        | Bundler                    |
| `typescript`                    | `6.0.3`              | Apache-2.0 | Type checking              |
| `oxlint` / `oxfmt`              | `1.100.0` / `0.71.0` | MIT        | Linting & formatting       |

- **Filter lists:** `resources/filters/default-filters.txt` (offline baseline, CC0-1.0) and optional remote update from Peter Lowe's Ad and Tracking Server List (`https://pgl.yoyo.org/adservers/`, free to use with attribution).

<p align="center"><img src=".github/assets/divider.svg" alt="" width="100%" /></p>

## License

Licensed under the **MIT License** — Copyright © 2026 [StephanHunt](https://github.com/StephanHunt). See [LICENSE](LICENSE) for full text.
