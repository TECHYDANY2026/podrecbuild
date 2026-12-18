# PodRec — Screenshot & Screen Recorder (no Electron)

Built with **Tauri 2** (Rust + the system webview): small installers, real native apps.

## What you get from GitHub
| Platform | Files | Installs as |
|---|---|---|
| Windows | `PodRec_..._x64-setup.exe` (installer) and `.msi` | Start Menu + Apps & features entry |
| Linux | `.deb` (Debian/Ubuntu) and `.AppImage` (any distro) | App launcher entry (.deb) / portable app (.AppImage) |
| Android | `.apk` | Normal app on the home screen / app drawer |

## Build it
1. Create a GitHub repo and upload everything here (keep the hidden `.github` folder).
2. **Actions → Build PodRec → Run workflow** — download the files from the run's **Artifacts**.
3. To publish downloads on the Releases page, push a tag like `v1.0.0`; the workflow attaches all files automatically.

## Using it
Press **Shift+Ctrl+X** anywhere: the small quick-capture window appears at the top of the screen.

| Control | What it does |
|---|---|
| 🎤 / 📷 / 🖱 / 🔊 switches | Microphone, webcam bubble, show clicks in the recording, record system audio |
| Select window | Next capture is one window (pick it in the system picker) |
| Select region | Drag a box on screen; only that part is captured |
| Circle / square / rounded | Shape of the webcam bubble |
| Screenshot (+ eye) | Take a PNG; the eye re-opens the last capture |
| Capture screen | Record (label changes to window / region); Pause, Resume, Stop below it |
| ✕ / ⚙ / stopwatch | Hide, Settings (format, preview, countdown), countdown before capture (off / 3 / 5 / 10 s) |

- **No system screen-picker pop-up.** PodRec captures the screen natively (screen = the one the bar is on; Select window shows PodRec's own window chooser with previews).
- With nothing selected, capture = whole screen. The shortcut again (or Stop) ends a recording.
- When done, PodRec's normal window opens with playback, Download (MP4/WebM or PNG) and Copy image.
- The bar and window never appear in your recordings or screenshots.
- Closing the main window sends PodRec to the background so the shortcut keeps working; Quit exits fully.
- **Android has no shortcut or bar** (desktop only) - open it from the home screen.

## Run locally
    npm install
    npx tauri icon app-icon.png
    npm run dev
Needs Rust (https://rustup.rs). Linux also needs libwebkit2gtk-4.1-dev libxdo-dev libssl-dev
libayatana-appindicator3-dev librsvg2-dev build-essential.

## Limits
- MP4 needs a webview that supports it (Windows WebView2 does); otherwise it falls back to WebM.
- Android records camera + mic only (screen capture needs a native MediaProjection plugin).
- Linux screen capture depends on WebKitGTK/PipeWire; on Wayland the shortcut may be restricted and the
  area-selector window may not be transparent or positioned correctly.
- System audio is the one exception: while it's switched on, PodRec falls back to the system picker (native audio capture isn't built yet).
- If native capture fails on a machine (e.g. some Wayland setups), PodRec falls back to the system picker automatically.
- On Linux the bar can't be hidden from captures, so PodRec hides itself for screenshots; during recordings it stays visible.
- Recording runs at roughly 15-30 fps (more CPU than the picker method).
- Show clicks only works when recording a whole screen (not a window) and needs X11 on Linux.
- Screen/Area capture shows your system's screen picker once per capture - choose the same screen you selected the area on.
- Windows Store (MSIX) packages aren't produced by Tauri; the .exe/.msi install like any Windows app.
