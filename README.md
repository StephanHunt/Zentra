# Zentra — Personal Local-First Desktop Browser

Zentra is a private, local-first desktop web browser built with **Electron**, **Chromium (`WebContentsView`)**, **React**, **TypeScript**, and **SQLite (`node:sqlite`)** for personal use on **Windows** and **Linux**.

- No cloud sync, user accounts, or central backend server.
- All browsing data stays local in the OS user data directory by default.
- External AI API calls are strictly opt-in and require explicit confirmation before sending page or selected text.

---

## Features

1. **Multi-Tab Browsing & Navigation** — `WebContentsView`-based tabs, address bar with URL normalization and DuckDuckGo / Google / Brave Search / Startpage support, Back/Forward/Reload/Stop/Home, favicons, loading progress bar, safe popup handling, and clean `webContents` teardown.
2. **Bookmarks & History (SQLite)** — Full local CRUD, folders, search (SQL `LIKE` escaped), time-range history clearing (`hour`, `day`, `week`, `month`, `all`), and live bookmark star toggle in the address bar.
3. **Ad & Tracker Blocking (Privacy Shield)** — Offline baseline filter list (`resources/filters/default-filters.txt`, 153 domain rules), optional user-triggered update from Peter Lowe's Ad & Tracking Server List (`pgl.yoyo.org`), global on/off toggle, per-site allowlist, and real blocked-request counters.
   - _Limitation:_ Request-level filtering does not provide full parity with extensions like uBlock Origin (e.g., cosmetic element hiding).
4. **Private Browsing (`Tor Travel`)** — Isolated in-memory Electron Session (`private-<windowId>`) separate from normal cookies, cache, storage, history, and downloads. Closing a Private Window clears its session data.
   - _Privacy note:_ Private Browsing keeps data out of Zentra's normal profile, but does **not** hide traffic from websites, your ISP, local networks, or DNS providers, and does not guarantee anonymity.
5. **Download Manager** — Tracks downloads from both normal and private sessions, filename sanitization, duplicate collision handling (`file (1).ext`), Pause/Resume/Cancel, configurable save directory, optional Save As prompt, `Show in folder` (never auto-opens downloaded files), and strict isolation of private download history.
6. **Themes & Customization** — Dark Orbital (default) & Light themes, 6 accent color presets, UI density (`Compact` / `Default` / `Spacious`), default search engine selector, customizable `Astro Research` Home Speed Dial card, and SQLite database backup (`VACUUM INTO`).
7. **Orbital Lab (`zentra://orbital-lab`)** — Built-in Web Modules library (Orbital Dark Mode, Focus Reader Mode, Motion Calm, Custom User CSS, and Privacy Shield link) plus a local unpacked Chromium extension loader (`manifest.json` v2/v3, normal session only).
8. **Deep Archive (`zentra://deep-archive`)** — Visual favorites grid synced directly with SQLite Bookmarks (no empty placeholder slots) with search, folder filter, inline edit/delete, and a dedicated **+ Add Favorite** tile.
9. **Browser UX** — Find in page (`Ctrl+F`), page zoom (`Ctrl+=` / `Ctrl+-` / `Ctrl+0` with reset pill), and native right-click context menu (open link in new tab / Private Window, Copy, Ask Zentra AI about selection with manual confirmation).
10. **Optional AI Assistant** — Supports **OpenAI-Compatible** and **Google Gemini** APIs via Main Process only. API keys are encrypted with Electron's async `safeStorage` (`isAsyncEncryptionAvailable` / `encryptStringAsync` / `decryptStringAsync`) when OS encryption is available, or held in session memory only when unavailable. Always shows an explicit **Confirm Data To Send** preview before transmitting page or selection text.

---

## Keyboard Shortcuts

| Shortcut                       | Action                             |
| ------------------------------ | ---------------------------------- |
| `Ctrl+T`                       | New tab                            |
| `Ctrl+W`                       | Close active tab                   |
| `Ctrl+Tab` / `Ctrl+Shift+Tab`  | Switch tabs                        |
| `Ctrl+L`                       | Focus address bar                  |
| `Ctrl+F`                       | Find in page                       |
| `Ctrl+=` / `Ctrl+-` / `Ctrl+0` | Zoom in / out / reset to 100%      |
| `Ctrl+R` / `F5`                | Reload current page                |
| `Alt+Left` / `Alt+Right`       | Go back / forward                  |
| `Ctrl+Shift+N`                 | Open Private Window (`Tor Travel`) |

---

## Local Data Locations

All persistent normal-profile data is stored under Electron's `app.getPath('userData')`:

- **Windows:** `%APPDATA%\Zentra\`
- **Linux:** `~/.config/Zentra/`

Contents:

- `zentra.db` — SQLite database (schema v3: `bookmarks`, `history`, `app_state`, `adblock_allowlist`, `downloads`)
- `filters/pgl-yoyo.txt` — Optional cached filter list (created only when user updates it)
- Encrypted AI API keys (stored in `app_state` as OS-encrypted ciphertext only)

---

## Security Baseline

- `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, `webSecurity: true`, `allowRunningInsecureContent: false`
- No `preload` script attached to arbitrary `WebContentsView` web pages
- Minimal `contextBridge` API (`window.zentraAPI`) with strict sender authorization (`WindowRegistry.assertSender`) and runtime IPC validation
- Only `http:` and `https:` allowed for general navigation (blocks `javascript:`, `file:`, `data:`, `vbscript:`, etc.)
- Strict production Content Security Policy (`script-src 'self'`)
- Electron Fuses enabled via `@electron-forge/plugin-fuses` (`RunAsNode: false`, `EnableCookieEncryption: true`, `OnlyLoadAppFromAsar: true`)
- Downloaded files are never executed or opened automatically
- API keys are never embedded in source code, sent in URL query strings, or exposed to renderer code

---

## Development & Build Commands

### Prerequisites

- Node.js 22+ / 24+ / 26+ (project verified on Node `v26.13.1`, npm `11.20.0`)
- No C++ native addon compiler required (uses Electron's built-in `node:sqlite`)

### Common Commands

```powershell
# Install dependencies (using lockfile)
npm install

# Run in development mode
npm start

# Run unit & SQLite persistence tests
npm test

# Type-check with TypeScript (strict)
npm run typecheck

# Lint source and tests
npx oxlint src tests

# Package app binary without installer
npm run package

# Build installers/archives for the current OS
npm run make
```

### Packaging Outputs

- **Windows (run on Windows):** `out/make/squirrel.windows/x64/` (Setup `.exe`) and `out/make/zip/win32/x64/` (portable `.zip`)
- **Linux (run on a Linux machine):** `out/make/deb/x64/` (`.deb`, requires `dpkg` / `fakeroot`), `out/make/rpm/x64/` (`.rpm`, requires `rpmbuild`), and `out/make/zip/linux/x64/` (`.zip`)

### Automated Smoke Test

Run against a packaged binary using an isolated temporary user data folder (does not touch your real profile):

```powershell
$env:ZENTRA_SMOKE_TEST="1"
.\out\Zentra-win32-x64\Zentra.exe
```

---

## Dependency Licenses

### Runtime Dependencies

| Package                     | Version  | License    |
| --------------------------- | -------- | ---------- |
| `react`                     | `19.3.1` | MIT        |
| `react-dom`                 | `19.3.1` | MIT        |
| `lucide-react`              | `1.96.0` | ISC        |
| `electron-squirrel-startup` | `1.0.1`  | Apache-2.0 |

### Key Development / Runtime Packaging Dependencies

| Package                | Version              | License    |
| ---------------------- | -------------------- | ---------- |
| `electron`             | `45.8.2`             | MIT        |
| `@electron-forge/*`    | `8.1.2`              | MIT        |
| `@electron/fuses`      | `2.1.3`              | MIT        |
| `vite`                 | `8.4.6`              | MIT        |
| `@vitejs/plugin-react` | `6.4.0`              | MIT        |
| `typescript`           | `6.0.3`              | Apache-2.0 |
| `oxlint` / `oxfmt`     | `1.100.0` / `0.71.0` | MIT        |

### Filter Lists

- `resources/filters/default-filters.txt` — Offline baseline (CC0-1.0)
- Optional remote update: Peter Lowe's Ad and Tracking Server List (`https://pgl.yoyo.org/adservers/`, free to use with attribution)

---

## Platform QA Status

- [x] **Windows 10 x64** — Unit tests, typecheck, lint, `npm run package`, `npm run make`, and packaged smoke test verified.
- [ ] **Linux** — `MakerDeb`, `MakerRpm`, and `MakerZIP` configured with `resources/icons/zentra.png`; build and runtime testing still need to be run on a Linux host (WSL is not installed on the current Windows development machine).
