# HTML Editor

Edit a `.html` file the way you would edit a Word document: open it, click into the page, type, format, save.

## Desktop app

Built with Electron. One-time setup:

```bash
npm install
```

Run from source (optionally with a file to open):

```bash
npm start
```

Build the Windows installer:

```bash
npm run dist
```

This writes `dist/HTML-Editor-Setup-<version>.exe` (the installer) and `dist/win-unpacked/` (the same app as a
plain folder that runs without installing).

The installer needs no admin rights: it installs for the current user, adds Start menu and desktop shortcuts,
and registers HTML Editor as an app that can open `.html` / `.htm` files. Windows keeps your browser as the
default; use right-click → Open with → HTML Editor, or pick "Always" there to change the default. Uninstall
from Settings → Apps. The installer is not code-signed, so SmartScreen may warn on first run.

If the build fails with "Cannot create symbolic link … winCodeSign", Windows is refusing to create two
Mac-only links in a helper archive. Fix once per machine: extract the downloaded `.7z` in
`%LOCALAPPDATA%\electron-builder\Cache\winCodeSign` into a folder named `winCodeSign-2.6.0`, skipping the
`darwin` folder (`7za x <file>.7z -owinCodeSign-2.6.0 -xr!darwin`), or turn on Windows Developer Mode.

The app icon is `build/icon.ico` (Windows) and `build/icon.png` (macOS, Linux).

### macOS and Linux

The app code supports both (Cmd shortcuts and the standard app menu on macOS, files opened from Finder or a
file manager). The packages have to be built **on** those systems — a build made on Windows loses the Unix
"executable" permission and cannot create the symlinks a Mac app or AppImage needs.

| Platform | Command (run on that OS) | Output in `dist/` |
| --- | --- | --- |
| macOS | `npm run dist:mac` | `.dmg` and `.zip`, for Intel (x64) and Apple Silicon (arm64) |
| Linux | `npm run dist:linux` | `.AppImage`, `.deb`, `.tar.gz` (x64) |

Without a Mac or Linux machine, use the included GitHub Actions workflow (`.github/workflows/build.yml`): push
this folder to a GitHub repository, open the Actions tab, run "Build desktop app", and download the packages
from the run page. It builds Windows, macOS and Linux in one go.

To publish a release: set `"version"` in `package.json`, commit, and push a matching tag:

```
git tag v0.2.0
git push origin v0.2.0
```

The workflow checks that the tag matches the version, builds all three platforms, and creates a **draft**
GitHub Release with the installers, a `SHA256SUMS.txt`, and install notes. Review it on the Releases page
and press "Publish release" to make it public.

The macOS build is not signed or notarized. macOS may refuse to open a downloaded copy ("damaged" or
"unidentified developer"); right-click → Open, or run `xattr -cr "/Applications/HTML Editor.app"` once.

Compared with the browser version, the desktop app adds native File/Edit/View menus and dialogs, a
Save / Don't Save / Cancel prompt on close, one window per document, opening a file passed on the command
line, and relative images and stylesheets that display while editing. Preview opens in your default browser.

- `main.js` — windows, menus, file dialogs, reading and writing files
- `preload.js` — the small API the editor page is allowed to call

## Run in a browser

No install or build. Open `index.html` in Edge or Chrome, or serve the folder:

```bash
python -m http.server 5173 --bind 127.0.0.1
```

then go to <http://localhost:5173>.

## What it does

- **Open / Save / Save As** — in Edge and Chrome, Save writes back to the same file (File System Access API). Other browsers fall back to downloading a copy.
- **Formatting** — paragraph styles (headings, quote, code block), font family and size (px), bold/italic/underline/strikethrough, inline code, text and highlight color, lists, indent, alignment, clear formatting.
- **Insert** — links, images (embedded in the file as data URIs so it stays self-contained), horizontal lines, tables.
- **Tables** — add/delete rows and columns; `Tab` moves between cells and adds a row at the end.
- **Undo / redo**, word count, element breadcrumb, editable document title.
- **Source** — switch to the raw HTML and back.
- **Preview** — opens the document in a new tab with its scripts running.
- Shortcuts: `Ctrl+S`, `Ctrl+Shift+S`, `Ctrl+O`, `Ctrl+Z`, `Ctrl+Y`, `Ctrl+B/I/U`, `Ctrl+K`; `Ctrl+click` follows a link.

## How the file is kept intact

The file is loaded into an iframe and its real DOM is edited, so the document's own stylesheet, classes and
layout are untouched. While editing, a Content-Security-Policy tag stops the document's scripts from running
(otherwise whatever they add to the page would be saved into the file); it is removed on save and the
`<script>` tags are written back unchanged.

Saving re-serializes the DOM, so the first save can normalize markup the way a browser parses it
(for example an implicit `<tbody>` is written out). Content and styling are not changed.

## Known limits

- Browser version only: images and stylesheets referenced by *relative* paths do not display while editing,
  because the browser does not tell the page which folder the file came from. They are saved back unchanged.
  The desktop app does not have this limit.
- Files are read and written as UTF-8.

## Files

- `index.html` — editor UI
- `editor.css` — editor styles
- `editor.js` — all logic
- `examples/` — sample documents
