# HTML Editor

Edit a `.html` file the way you would edit a Word document: open it, click into the page, type, format, save.

![HTML Editor with an AI-generated course feedback report open. The page keeps its own styling, stat cards and bar chart, and one sentence has been highlighted by a reviewer.](docs/screenshot.png)

## Why

A web page (`.html`) is a good format for AI output. One file can hold headings, tables, styling, images and
charts, and anyone can open it in a browser.

The trouble starts when a person needs to revise that output. Fixing a sentence or a table cell means either
editing raw HTML by hand or asking the AI to regenerate the whole file. HTML Editor is a WYSIWYG editor for
exactly this step:

1. An AI tool produces `report.html`.
2. You open it in HTML Editor and make your changes directly on the rendered page: wording, structure,
   tables, links, images.
3. You save. The file keeps its own stylesheet, layout and scripts, so it still looks and works the way the
   AI made it.
4. Share the edited file, or give it back to the AI as the reviewed version.

## Installation

| Approach | Best for | Needs |
| --- | --- | --- |
| [Download the desktop app](#download-the-desktop-app) (recommended) | Most people | Windows, macOS or Linux |
| [Use it in a browser](#use-it-in-a-browser) | Trying it out; computers where you cannot install apps | Edge or Chrome |
| [Run from source](#run-from-source) | Changing the editor itself | Node.js and Git |

The desktop app is the full version. Compared with the browser version it adds native File/Edit/View menus
and dialogs, a Save / Don't Save / Cancel prompt on close, one window per document, opening files from
Explorer, Finder or the command line, and images and stylesheets referenced by relative paths that display
while editing.

### Download the desktop app

Get the installer for your system from the
[latest release](https://github.com/phillip1029/html-editor/releases/latest).

| System | Download |
| --- | --- |
| Windows (64-bit) | `HTML-Editor-Setup-<version>.exe` |
| macOS, Apple Silicon (M1 or later) | `HTML-Editor-<version>-mac-arm64.dmg` |
| macOS, Intel | `HTML-Editor-<version>-mac-x64.dmg` |
| Linux, any distribution | `HTML-Editor-<version>-linux-x86_64.AppImage` |
| Linux, Debian or Ubuntu | `HTML-Editor-<version>-linux-amd64.deb` |

The installers are not code-signed yet, so your system will warn the first time you open the app.

**Windows.** Run the installer. It needs no admin rights: it installs for your user account and adds Start
menu and desktop shortcuts. If SmartScreen says "Windows protected your PC", click **More info**, then
**Run anyway**. To open a file, right-click it and choose **Open with → HTML Editor**, or pick **Always**
there to make it the default for `.html` files; otherwise your browser stays the default. Uninstall from
Settings → Apps.

**macOS.** Open the `.dmg` and drag HTML Editor into Applications. If macOS says the app is "damaged" or from
an unidentified developer, run this once in Terminal, then open the app again:

```bash
xattr -cr "/Applications/HTML Editor.app"
```

To open a file, right-click it in Finder and choose **Open With → HTML Editor**.

**Linux.** For the AppImage, make it executable and run it:

```bash
chmod +x HTML-Editor-*-linux-x86_64.AppImage
./HTML-Editor-*-linux-x86_64.AppImage
```

On Debian or Ubuntu, install the `.deb` instead to get a menu entry and the "Open with" option:

```bash
sudo apt install ./HTML-Editor-*-linux-amd64.deb
```

A `.tar.gz` is also provided; extract it and run the `html-editor` program inside.

**Checking the download (optional).** Each release includes `SHA256SUMS.txt`. From the folder with your
download:

```bash
shasum -a 256 -c SHA256SUMS.txt --ignore-missing     # macOS; on Linux use sha256sum
```

On Windows, run `Get-FileHash .\HTML-Editor-Setup-<version>.exe` in PowerShell and compare the result with
the line in `SHA256SUMS.txt`.

### Use it in a browser

No installation. Download this repository (**Code → Download ZIP** on GitHub, then unzip) and open
`index.html` in Edge or Chrome.

In Edge and Chrome, **Save** writes back to the file you opened. Other browsers save a downloaded copy
instead. Images and stylesheets referenced by relative paths do not display while editing in the browser
(see [Known limits](#known-limits)).

Or serve the folder locally and go to <http://localhost:5173>:

```bash
python -m http.server 5173 --bind 127.0.0.1
```

### Run from source

Needs [Git](https://git-scm.com/) and [Node.js](https://nodejs.org/) (the release builds use version 22).

```bash
git clone https://github.com/phillip1029/html-editor.git
cd html-editor
npm install
npm start                 # or: npm start -- path/to/file.html
```

To build installers yourself, see [Development](#development).

## Features

- **Open / Save / Save As**, plus New Window in the desktop app.
- **Formatting**: paragraph styles (headings, quote, code block), font family and size (px),
  bold/italic/underline/strikethrough, inline code, text and highlight color, lists, indent, alignment,
  clear formatting.
- **Insert**: links, images (embedded in the file as data URIs, so it stays a single self-contained file),
  horizontal lines, tables.
- **Tables**: add and delete rows and columns. `Tab` moves between cells and adds a row at the end.
- **Undo / redo**, word count, element breadcrumb, editable document title.
- **Source**: switch to the raw HTML and back.
- **Preview**: opens the document with its scripts running (in the desktop app, in your default browser).
- **Shortcuts** (`Cmd` on macOS): `Ctrl+S` save, `Ctrl+Shift+S` save as, `Ctrl+O` open, `Ctrl+Z` undo,
  `Ctrl+Y` or `Ctrl+Shift+Z` redo, `Ctrl+B/I/U`, `Ctrl+K` link. `Ctrl+click` follows a link.

## How the file is kept intact

The file is loaded into an iframe and its real DOM is edited, so the document's own stylesheet, classes and
layout are untouched. While editing, a Content-Security-Policy tag stops the document's scripts from running
(otherwise whatever they add to the page, such as a rendered chart, would be saved into the file). The tag
is removed on save and the `<script>` tags are written back unchanged, so charts and other scripted content
still work in the saved file.

Saving re-serializes the DOM, so the first save can normalize markup the way a browser parses it (for
example, an implicit `<tbody>` is written out). Content and styling are not changed.

## Known limits

- Browser version only: images and stylesheets referenced by *relative* paths do not display while editing,
  because the browser does not tell the page which folder the file came from. They are saved back unchanged.
  The desktop app does not have this limit.
- Files are read and written as UTF-8.

## Development

| File | Purpose |
| --- | --- |
| `index.html` | Editor UI |
| `editor.css` | Editor styles |
| `editor.js` | All editing logic, shared by the browser and desktop versions |
| `main.js` | Desktop app: windows, menus, file dialogs, reading and writing files |
| `preload.js` | Desktop app: the small API the editor page is allowed to call |
| `build/` | App icons: `icon.ico` (Windows) and `icon.png` (macOS, Linux) |

The desktop app is built with Electron and packaged with electron-builder.

### Building installers

Each package has to be built **on** its own system: a build made on Windows loses the Unix "executable"
permission and cannot create the symlinks a Mac app or AppImage needs.

| Platform | Command (run on that system) | Output in `dist/` |
| --- | --- | --- |
| Windows | `npm run dist` | `.exe` installer, and `win-unpacked/` (the app as a folder that runs without installing) |
| macOS | `npm run dist:mac` | `.dmg` and `.zip`, for Intel (x64) and Apple Silicon (arm64) |
| Linux | `npm run dist:linux` | `.AppImage`, `.deb`, `.tar.gz` (x64) |

Without a Mac or Linux machine, use the GitHub Actions workflow (`.github/workflows/build.yml`): open the
Actions tab, run **Build desktop app**, and download the packages from the run's page. It builds all three
platforms.

If the Windows build fails with "Cannot create symbolic link … winCodeSign", Windows is refusing to create
two Mac-only links in a helper archive. Fix once per machine: extract the downloaded `.7z` in
`%LOCALAPPDATA%\electron-builder\Cache\winCodeSign` into a folder named `winCodeSign-2.6.0`, skipping the
`darwin` folder (`7za x <file>.7z -owinCodeSign-2.6.0 -xr!darwin`), or turn on Windows Developer Mode.

### Publishing a release

Set `"version"` in `package.json`, commit, and push a matching tag:

```bash
git tag v0.2.0
git push origin v0.2.0
```

The workflow checks that the tag matches the version, builds all three platforms, and creates a **draft**
GitHub Release with the installers, a `SHA256SUMS.txt` and install notes. Review it on the Releases page and
press **Publish release** to make it public.

If GitHub's macOS runner is unavailable, the macOS job is cancelled and no draft is created. Re-run the
failed job from the run's page, or build the Mac packages locally with `npm run dist:mac` and attach them to
a release by hand.

## License

[MIT](LICENSE). Free to use, change and share, including commercially.
