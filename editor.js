/* HTML Editor — edits an .html file in place, like a word processor.
 *
 * How it keeps the file intact:
 *  - The file is loaded into an iframe and its real DOM is edited (contenteditable),
 *    so the document's own CSS, classes and structure are never translated or rebuilt.
 *  - A Content-Security-Policy meta tag is injected while editing so the document's
 *    scripts do not run and cannot rewrite the DOM that gets saved. It is stripped on save,
 *    along with everything else carrying the MARK attribute.
 */
(() => {
'use strict';

const MARK = 'data-htmled';
const EDITOR_CSS = 'body:focus{outline:none}img{cursor:default}';
const HTML_TYPES = [{ description: 'HTML document', accept: { 'text/html': ['.html', '.htm'] } }];
const NEW_DOC = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Untitled document</title>
<style>
body{max-width:800px;margin:48px auto;padding:0 24px;color:#1f2933;font:16px/1.65 "Segoe UI",system-ui,-apple-system,Roboto,Helvetica,Arial,sans-serif}
h1{font-size:30px;line-height:1.25}h2{font-size:22px;margin-top:1.8em}h3{font-size:18px}
a{color:#2457d6}img{max-width:100%;height:auto}
table{border-collapse:collapse;width:100%}th,td{border:1px solid #d0d5dd;padding:6px 10px;text-align:left;vertical-align:top}th{background:#f2f4f7}
blockquote{margin:1em 0;padding:.2em 1em;border-left:3px solid #d0d5dd;color:#475467}
code{font-family:Consolas,Menlo,monospace;font-size:.9em;background:#f2f4f7;padding:.1em .35em;border-radius:4px}
pre{background:#f2f4f7;padding:12px 14px;border-radius:8px;overflow-x:auto}pre code{background:none;padding:0}
</style>
</head>
<body>
<h1>Untitled document</h1>
<p>Start typing here.</p>
</body>
</html>
`;

const ICONS = {
  undo: 'M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3',
  redo: 'm15 14 5-5-5-5M20 9H10a6 6 0 0 0 0 12h3',
  code: 'm8 8-4 4 4 4M16 8l4 4-4 4',
  clear: 'M5 6h11M10.5 6v12M15 14l5 5M20 14l-5 5',
  ul: 'M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01',
  ol: 'M10 6h10M10 12h10M10 18h10M4 4.5h1v4M4 8.5h2M4 14.5a1 1 0 0 1 2 0c0 1-2 2-2 3h2',
  indent: 'M3 5h18M11 10h10M11 14h10M3 19h18M3 9.5 6.5 12 3 14.5',
  outdent: 'M3 5h18M11 10h10M11 14h10M3 19h18M6.5 9.5 3 12l3.5 2.5',
  alignL: 'M3 6h18M3 12h12M3 18h15',
  alignC: 'M3 6h18M6 12h12M4.5 18h15',
  alignR: 'M3 6h18M9 12h12M6 18h15',
  link: 'M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7',
  image: 'M4 5h16v14H4zM4 16l4.5-4.5 4 4L16 12l4 4M9 9.5h.01',
  hr: 'M4 12h16',
  table: 'M4 5h16v14H4zM4 10h16M4 14.5h16M10 5v14',
};

const $ = (s) => document.querySelector(s);
const desk = window.desktop || null;   // present when running as the desktop app (see preload.js)
const ui = {
  title: $('#title'), fileName: $('#fileName'), dirty: $('#dirty'), host: $('#frameHost'),
  source: $('#source'), sourceBtn: $('#sourceBtn'), block: $('#block'), path: $('#path'),
  fontName: $('#fontName'), fontSize: $('#fontSize'), msg: $('#msg'), words: $('#words'), imgGroup: $('#imgGroup'), tableMenu: $('#tableMenu'),
  filePick: $('#filePick'), imgPick: $('#imgPick'), linkDlg: $('#linkDlg'), tableDlg: $('#tableDlg'),
};

const S = {
  doc: null, win: null,        // the edited document and its window
  handle: null, name: '',      // file handle (when the browser supports saving in place) and file name
  path: '', base: '',          // desktop app only: full path, and the folder URL relative links resolve against
  doctype: '', addedCE: false,
  savedBody: '', savedTitle: '', forceDirty: false, dirty: false,
  sourceMode: false, sourceBase: '',
  hist: [], hi: -1, timer: 0,
};

/* ---------- loading and serializing ---------- */

function mount(text) {
  const m = text.match(/^\s*(<!doctype[^>]*>)/i);
  S.doctype = m ? m[1] : '';
  const parsed = new DOMParser().parseFromString(text, 'text/html');
  const csp = parsed.createElement('meta');
  csp.setAttribute('http-equiv', 'Content-Security-Policy');
  csp.setAttribute('content', "script-src 'none'");
  csp.setAttribute(MARK, '');
  parsed.head.prepend(csp);
  if (S.base && !parsed.querySelector('base')) {   // make relative images and stylesheets load
    const base = parsed.createElement('base');
    base.setAttribute('href', S.base);
    base.setAttribute(MARK, '');
    csp.after(base);
  }
  const style = parsed.createElement('style');
  style.setAttribute(MARK, '');
  style.textContent = EDITOR_CSS;
  parsed.head.append(style);

  const frame = document.createElement('iframe');
  frame.title = 'Document';
  ui.host.replaceChildren(frame);
  const doc = frame.contentDocument;
  doc.open();
  doc.write(S.doctype + parsed.documentElement.outerHTML);
  doc.close();

  S.doc = doc;
  S.win = frame.contentWindow;
  S.addedCE = !doc.body.hasAttribute('contenteditable');
  doc.body.contentEditable = 'true';
  try { doc.execCommand('defaultParagraphSeparator', false, 'p'); } catch {}
  S.hist = [{ html: doc.body.innerHTML, sel: null }];
  S.hi = 0;
  wireDocument(doc);
  document.body.classList.remove('no-doc');
  ui.title.disabled = false;
  ui.title.value = doc.title;
}

function openDocument(text, name, handle = null, loc = null) {
  if (S.sourceMode) setSourceMode(false, true);
  S.path = loc ? loc.path : '';
  S.base = loc ? loc.base : '';
  mount(text);
  S.handle = handle;
  S.name = name;
  markSaved();
  updateToolbar();
  updateWords();
  S.win.focus();
}

function serialize() {
  const root = S.doc.documentElement.cloneNode(true);
  root.querySelectorAll('[' + MARK + ']').forEach((n) => n.remove());
  const body = root.querySelector('body');
  if (S.addedCE) body.removeAttribute('contenteditable');
  if (!root.querySelector('meta[charset], meta[http-equiv="content-type" i]')) {
    const meta = S.doc.createElement('meta');
    meta.setAttribute('charset', 'utf-8');
    root.querySelector('head').prepend(meta);
  }
  return (S.doctype ? S.doctype + '\n' : '') + root.outerHTML + '\n';
}

function markSaved() {
  S.savedBody = S.doc.body.innerHTML;
  S.savedTitle = S.doc.title;
  S.forceDirty = false;
  updateDirty();
}

function updateDirty() {
  S.dirty = !!S.doc && (S.forceDirty || S.doc.title !== S.savedTitle || S.doc.body.innerHTML !== S.savedBody);
  ui.dirty.hidden = !S.dirty;
  ui.fileName.textContent = S.doc ? (S.name || 'Not saved yet') : 'No file open';
  ui.fileName.title = S.path;
  if (desk) {
    document.title = (S.dirty ? '• ' : '') + (S.doc ? (S.name || 'Untitled') + ' — ' : '') + 'HTML Editor';
    desk.setState({ dirty: S.dirty, name: S.name });
  } else document.title = (S.dirty ? '• ' : '') + (S.name || 'HTML Editor');
}

function setLocation(loc) {
  S.path = loc.path;
  S.name = loc.name;
  S.base = loc.base;
  const base = S.doc.querySelector('base[' + MARK + ']');
  if (base) base.setAttribute('href', loc.base);
}

function openLoaded(f) {
  if (!f) return;
  if (f.error) return say('Could not open the file: ' + f.error);
  openDocument(f.text, f.name, null, f);
}

/* ---------- files ---------- */

const okToDiscard = () => !S.dirty || confirm('This document has unsaved changes. Discard them?');

async function openFile() {
  if (!okToDiscard()) return;
  if (desk) return openLoaded(await desk.open());
  if (window.showOpenFilePicker) {
    try {
      const [handle] = await showOpenFilePicker({ types: HTML_TYPES });
      const file = await handle.getFile();
      openDocument(await file.text(), file.name, handle);
    } catch (e) { if (e.name !== 'AbortError') say('Could not open the file: ' + e.message); }
  } else {
    ui.filePick.value = '';
    ui.filePick.click();
  }
}

async function openDropped(file, handlePromise) {
  if (!okToDiscard()) return;
  if (desk) return openLoaded(await desk.read(desk.pathFor(file)));
  let handle = null;
  try { handle = await handlePromise; } catch {}
  if (handle && handle.kind !== 'file') handle = null;
  openDocument(await file.text(), file.name, handle);
}

async function save(forcePick) {
  if (!S.doc) return;
  if (S.sourceMode) setSourceMode(false);
  flush();
  const text = serialize();
  const stamp = () => say('Saved ' + new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
  if (desk) {
    if (forcePick || !S.path) {
      const loc = await desk.saveAs(S.path || S.name || 'document.html');
      if (!loc) return;
      setLocation(loc);
    }
    const err = await desk.write(S.path, text);
    if (err) return say('Save failed: ' + err);
    markSaved();
    return stamp();
  }
  try {
    if (forcePick || !S.handle) {
      if (!window.showSaveFilePicker) return download(text);
      S.handle = await showSaveFilePicker({ suggestedName: S.name || 'document.html', types: HTML_TYPES });
      S.name = S.handle.name;
    }
    const w = await S.handle.createWritable();
    await w.write(text);
    await w.close();
    markSaved();
    stamp();
  } catch (e) {
    if (e.name !== 'AbortError') say('Save failed: ' + e.message);
  }
}

function download(text) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'text/html' }));
  a.download = S.name || 'document.html';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  markSaved();
  say('Downloaded a copy (this browser cannot save in place)');
}

function preview() {
  if (!S.doc) return;
  if (S.sourceMode) setSourceMode(false);
  if (desk) {   // a temp copy in the default browser; <base> keeps relative links pointing at the original folder
    flush();
    let html = serialize();
    if (S.base && !S.doc.querySelector('base:not([' + MARK + '])')) {
      html = html.replace(/<head[^>]*>/i, (m) => m + '<base href="' + esc(S.base) + '">');
    }
    return desk.preview(html);
  }
  const url = URL.createObjectURL(new Blob([serialize()], { type: 'text/html' }));
  window.open(url, '_blank');
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

/* ---------- source view ---------- */

function setSourceMode(on, discard = false) {
  if (!S.doc || on === S.sourceMode) return;
  if (on) {
    flush();
    ui.source.value = S.sourceBase = serialize();
    ui.source.hidden = false;
  } else {
    ui.source.hidden = true;
    if (!discard && ui.source.value !== S.sourceBase) {
      mount(ui.source.value);
      S.forceDirty = true;
      updateDirty();
      updateWords();
    }
  }
  S.sourceMode = on;
  document.body.classList.toggle('source-mode', on);
  ui.sourceBtn.setAttribute('aria-pressed', on);
  if (on) ui.source.focus(); else { updateToolbar(); S.win.focus(); }
}

/* ---------- undo history (snapshots, so DOM edits like table changes undo too) ---------- */

function pathOf(node) {
  const path = [];
  for (let n = node; n && n !== S.doc.body; n = n.parentNode) {
    path.unshift(Array.prototype.indexOf.call(n.parentNode.childNodes, n));
  }
  return path;
}
const nodeAt = (path) => path.reduce((n, i) => n && n.childNodes[i], S.doc.body);

function saveSel() {
  const sel = S.doc.getSelection();
  if (!sel.rangeCount || !S.doc.body.contains(sel.anchorNode) || !S.doc.body.contains(sel.focusNode)) return null;
  return [pathOf(sel.anchorNode), sel.anchorOffset, pathOf(sel.focusNode), sel.focusOffset];
}

function restoreSel(s) {
  if (!s) return;
  try {
    const a = nodeAt(s[0]), f = nodeAt(s[2]);
    if (a && f) S.doc.getSelection().setBaseAndExtent(a, s[1], f, s[3]);
  } catch {}
}

function record() {
  clearTimeout(S.timer);
  S.timer = 0;
  const html = S.doc.body.innerHTML;
  const cur = S.hist[S.hi];
  if (html === cur.html) {
    cur.sel = saveSel();
  } else {
    S.hist.length = S.hi + 1;
    S.hist.push({ html, sel: saveSel() });
    if (S.hist.length > 300) S.hist.shift();
    S.hi = S.hist.length - 1;
  }
  updateDirty();
  updateWords();
}
const flush = () => { if (S.doc && !S.sourceMode) record(); };

function travel(step) {
  flush();
  const next = S.hi + step;
  if (next < 0 || next >= S.hist.length) return;
  S.hi = next;
  S.doc.body.innerHTML = S.hist[next].html;
  restoreSel(S.hist[next].sel);
  S.win.focus();
  updateDirty();
  updateWords();
  updateToolbar();
}

/* ---------- editing commands ---------- */

const el = (node) => (node && node.nodeType === 1 ? node : node && node.parentElement);
const anchorEl = () => { const s = S.doc.getSelection(); return s.rangeCount ? el(s.anchorNode) : null; };
const esc = (t) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function exec(cmd, value = null, css = false) {
  S.win.focus();
  S.doc.execCommand('styleWithCSS', false, css);
  S.doc.execCommand(cmd, false, value);
  record();
  updateToolbar();
}

function caretIn(node, all = false) {
  const r = S.doc.createRange();
  r.selectNodeContents(node);
  if (!all) r.collapse(true);
  const sel = S.doc.getSelection();
  sel.removeAllRanges();
  sel.addRange(r);
  S.win.focus();
}

function toggleCode() {
  const sel = S.doc.getSelection();
  if (!sel.rangeCount) return;
  const r = sel.getRangeAt(0);
  const code = el(r.commonAncestorContainer).closest('code');
  if (code && !code.closest('pre')) {
    const first = code.firstChild, last = code.lastChild;
    code.replaceWith(...code.childNodes);
    if (first) { r.setStartBefore(first); r.setEndAfter(last); sel.removeAllRanges(); sel.addRange(r); }
  } else if (!r.collapsed && !code) {
    const c = S.doc.createElement('code');
    c.append(r.extractContents());
    r.insertNode(c);
    sel.selectAllChildren(c);
  }
  S.win.focus();
  record();
}

// execCommand('fontSize') only knows sizes 1–7, so apply size 7 as a marker and turn the
// resulting <font> elements into spans with the real pixel size.
function setFontSize(px) {
  const sel = S.doc.getSelection();
  if (!sel.rangeCount || sel.isCollapsed) { S.win.focus(); return say('Select some text to change its size'); }
  S.win.focus();
  S.doc.execCommand('styleWithCSS', false, false);
  S.doc.execCommand('fontSize', false, '7');
  const done = [];
  for (const f of S.doc.body.querySelectorAll('font[size="7"]')) {
    let target = f;
    if (f.attributes.length === 1) {
      target = S.doc.createElement('span');
      target.append(...f.childNodes);
      f.replaceWith(target);
    } else f.removeAttribute('size');
    target.style.fontSize = px + 'px';
    for (const inner of target.querySelectorAll('[style], font[size]')) {   // inner sizes would win otherwise
      inner.style.fontSize = '';
      inner.removeAttribute('size');
      if (!inner.getAttribute('style')) inner.removeAttribute('style');
    }
    done.push(target);
  }
  if (done.length) {
    const r = S.doc.createRange();
    const last = done[done.length - 1];
    r.setStart(done[0], 0);              // inside the spans, so the toolbar reads the new size
    r.setEnd(last, last.childNodes.length);
    sel.removeAllRanges();
    sel.addRange(r);
  }
  record();
  updateToolbar();
}

function selectedImage() {
  const sel = S.doc.getSelection();
  if (!sel.rangeCount) return null;
  const r = sel.getRangeAt(0);
  if (r.startContainer !== r.endContainer || r.endOffset - r.startOffset !== 1) return null;
  const n = r.startContainer.childNodes[r.startOffset];
  return n && n.nodeName === 'IMG' ? n : null;
}

function insertImage(file) {
  const reader = new FileReader();
  reader.onload = () => {
    exec('insertHTML', `<img src="${reader.result}" alt="${esc(file.name.replace(/\.[^.]+$/, ''))}" style="max-width:100%;height:auto">`);
    if (file.size > 1.5e6) say('Large image embedded — the file grew by about ' + Math.round(file.size * 1.37 / 1e6) + ' MB');
  };
  reader.readAsDataURL(file);
}

function dialog(dlg) {
  // A modal dialog makes the iframe inert, which can drop its selection — put it back on close.
  const sel = saveSel();
  return new Promise((resolve) => {
    dlg.finish = (value) => {
      if (!dlg.finish) return;
      dlg.finish = null;
      if (dlg.open) dlg.close();
      S.win.focus();
      restoreSel(sel);
      resolve(value);
    };
    dlg.showModal();
  });
}

async function editLink() {
  const sel = S.doc.getSelection();
  if (!sel.rangeCount) return;
  const a = el(sel.getRangeAt(0).commonAncestorContainer).closest('a');
  const input = $('#linkUrl');
  input.value = a ? a.getAttribute('href') || '' : '';
  $('#linkRemove').hidden = !a;
  const result = await dialog(ui.linkDlg);
  const url = input.value.trim();
  if (result === 'remove' && a) {
    a.replaceWith(...a.childNodes);
    record();
  } else if (result === 'ok' && url) {
    if (a) { a.setAttribute('href', url); record(); }
    else if (sel.isCollapsed) exec('insertHTML', `<a href="${esc(url)}">${esc(url)}</a>`);
    else exec('createLink', url);
  }
  S.win.focus();
}

async function insertTable() {
  if ((await dialog(ui.tableDlg)) !== 'ok') return S.win.focus();
  const rows = Math.min(50, Math.max(1, +$('#tblRows').value || 3));
  const cols = Math.min(20, Math.max(1, +$('#tblCols').value || 3));
  const head = $('#tblHead').checked;
  const line = (tag) => '<tr>' + `<${tag}><br></${tag}>`.repeat(cols) + '</tr>';
  let html = `<table ${MARK}-new="">`;
  if (head) html += '<thead>' + line('th') + '</thead>';
  html += '<tbody>' + line('td').repeat(head ? Math.max(1, rows - 1) : rows) + '</tbody></table>';
  S.win.focus();
  S.doc.execCommand('insertHTML', false, html);
  const table = S.doc.querySelector(`table[${MARK}-new]`);
  if (table) {
    table.removeAttribute(MARK + '-new');
    // If the document's stylesheet gives tables no borders, add plain ones so the grid is visible.
    const cs = S.win.getComputedStyle(table.rows[0].cells[0]);
    if (cs.borderTopStyle === 'none' && cs.borderBottomStyle === 'none') {
      table.setAttribute('border', '1');
      table.setAttribute('cellpadding', '6');
      table.style.borderCollapse = 'collapse';
      table.style.width = '100%';
    }
    if (!table.nextElementSibling && table.parentElement === S.doc.body) {
      table.after(Object.assign(S.doc.createElement('p'), { innerHTML: '<br>' }));
    }
    caretIn(table.rows[0].cells[0]);
  }
  record();
}

function tableOp(op) {
  const here = anchorEl();
  const cell = here && here.closest('td,th');
  if (!cell) return;
  const row = cell.parentElement, table = cell.closest('table'), idx = cell.cellIndex;
  const blank = (tag) => Object.assign(S.doc.createElement(tag), { innerHTML: '<br>' });
  let focus = cell;
  if (op === 'rowAbove' || op === 'rowBelow') {
    const inHead = row.parentElement.tagName === 'THEAD';
    const nr = S.doc.createElement('tr');
    for (const c of row.cells) {
      const nc = blank(inHead ? 'td' : c.tagName.toLowerCase());
      if (c.colSpan > 1) nc.colSpan = c.colSpan;
      if (!inHead && c.className) nc.className = c.className;
      nr.append(nc);
    }
    if (inHead) (table.tBodies[0] || table.appendChild(S.doc.createElement('tbody'))).prepend(nr);
    else if (op === 'rowAbove') row.before(nr);
    else row.after(nr);
    focus = nr.cells[Math.min(idx, nr.cells.length - 1)];
  } else if (op === 'colLeft' || op === 'colRight') {
    for (const r of table.rows) {
      const ref = r.cells[Math.min(idx, r.cells.length - 1)];
      if (!ref) continue;
      const nc = blank(ref.tagName.toLowerCase());
      if (op === 'colLeft') ref.before(nc); else ref.after(nc);
      if (r === row) focus = nc;
    }
  } else if (op === 'delRow') {
    const near = row.nextElementSibling || row.previousElementSibling;
    row.remove();
    if (!table.rows.length) { table.remove(); focus = null; }
    else { const r = near || table.rows[0]; focus = r.cells[Math.min(idx, r.cells.length - 1)]; }
  } else if (op === 'delCol') {
    for (const r of [...table.rows]) {
      if (r.cells[idx]) r.cells[idx].remove();
      if (!r.cells.length) r.remove();
    }
    if (!table.rows.length) { table.remove(); focus = null; }
    else focus = row.cells[Math.min(idx, row.cells.length - 1)] || table.rows[0].cells[0];
  } else if (op === 'delTable') {
    table.remove();
    focus = null;
  }
  if (focus) caretIn(focus);
  record();
  updateToolbar();
}

function onTab(e) {
  const n = anchorEl();
  if (!n) return;
  e.preventDefault();
  const cell = n.closest('td,th'), li = n.closest('li');
  if (li && (!cell || cell.contains(li))) return exec(e.shiftKey ? 'outdent' : 'indent');
  if (cell) {
    const cells = [...cell.closest('table').querySelectorAll('td,th')];
    const i = cells.indexOf(cell) + (e.shiftKey ? -1 : 1);
    if (i >= cells.length) return tableOp('rowBelow');
    if (i >= 0) caretIn(cells[i], true);
    return;
  }
  if (n.closest('pre')) exec('insertText', '\t');
}

/* ---------- toolbar and status ---------- */

function updateToolbar() {
  if (!S.doc || S.sourceMode) return;
  for (const b of document.querySelectorAll('[data-state]')) {
    let on = false;
    try { on = S.doc.queryCommandState(b.dataset.state); } catch {}
    b.setAttribute('aria-pressed', on);
  }
  const n = anchorEl();
  const block = n && n.closest('p,h1,h2,h3,h4,blockquote,pre');
  ui.block.value = block ? (block.tagName === 'P' && block.closest('blockquote') ? 'blockquote' : block.tagName.toLowerCase()) : '';
  if (n) {   // show the font and size actually in effect at the caret
    const cs = S.win.getComputedStyle(n);
    const family = cs.fontFamily.split(',')[0].trim().replace(/^["']|["']$/g, '');
    const opt = [...ui.fontName.options].find((o) => o.text.toLowerCase() === family.toLowerCase());
    ui.fontName.options[0].text = /^(-apple-system|system-ui|BlinkMacSystemFont)$/i.test(family) ? 'System font' : family;
    ui.fontName.value = opt ? opt.value : '';
    const size = String(Math.round(parseFloat(cs.fontSize) * 10) / 10);
    ui.fontSize.options[0].text = size;
    ui.fontSize.value = [...ui.fontSize.options].some((o) => o.value === size) ? size : '';
  }
  const inTable = !!(n && n.closest('td,th'));
  for (const b of document.querySelectorAll('.in-table')) b.disabled = !inTable;
  ui.imgGroup.hidden = !selectedImage();
  const crumbs = [];
  for (let x = n; x && x !== S.doc.documentElement; x = x.parentElement) {
    crumbs.unshift(x.tagName.toLowerCase() + (x.classList.length ? '.' + x.classList[0] : ''));
  }
  ui.path.textContent = crumbs.slice(-7).join(' › ');
}

function updateWords() {
  const words = (S.doc.body.innerText.match(/\S+/g) || []).length;
  ui.words.textContent = words.toLocaleString() + (words === 1 ? ' word' : ' words');
}

let msgTimer = 0;
function say(text) {
  ui.msg.textContent = text;
  clearTimeout(msgTimer);
  msgTimer = setTimeout(() => { ui.msg.textContent = ''; }, 6000);
}

/* ---------- events inside the edited document ---------- */

function shortcut(e) {
  if (!(e.ctrlKey || e.metaKey) || e.altKey) return false;
  const k = e.key.toLowerCase();
  if (k === 's') save(e.shiftKey);
  else if (k === 'o') openFile();
  else if (k === 'n' && desk && !e.shiftKey) ACTIONS.new();
  else if (!S.doc || S.sourceMode) return false;
  else if (k === 'z') travel(e.shiftKey ? 1 : -1);
  else if (k === 'y') travel(1);
  else if (k === 'k') editLink();
  else return false;
  e.preventDefault();
  return true;
}

function wireDocument(doc) {
  doc.addEventListener('input', () => {
    clearTimeout(S.timer);
    S.timer = setTimeout(record, 350);
    if (!S.dirty) { ui.dirty.hidden = false; }
  });
  doc.addEventListener('beforeinput', (e) => {
    if (e.inputType === 'historyUndo' || e.inputType === 'historyRedo') {
      e.preventDefault();
      travel(e.inputType === 'historyUndo' ? -1 : 1);
    }
  });
  doc.addEventListener('selectionchange', updateToolbar);
  doc.addEventListener('keydown', (e) => {
    if (shortcut(e)) return;
    if (e.key === 'Tab' && !e.ctrlKey && !e.altKey && !e.metaKey) onTab(e);
  });
  doc.addEventListener('click', (e) => {
    ui.tableMenu.open = false;
    const t = el(e.target);
    if (t.tagName === 'IMG') {
      const r = doc.createRange();
      r.selectNode(t);
      const sel = doc.getSelection();
      sel.removeAllRanges();
      sel.addRange(r);
      return;
    }
    const a = t.closest('a[href]');
    if (a && (e.ctrlKey || e.metaKey)) {       // Ctrl+click follows a link, as in Word
      e.preventDefault();
      const href = a.getAttribute('href');
      if (href.startsWith('#')) {
        const target = doc.getElementById(decodeURIComponent(href.slice(1)));
        if (target) target.scrollIntoView({ block: 'start' });
      } else if (/^https?:/i.test(a.href)) window.open(a.href, '_blank', 'noopener');
    }
  });
  doc.addEventListener('submit', (e) => e.preventDefault());
  doc.addEventListener('paste', (e) => {
    const cd = e.clipboardData;
    const img = cd && [...cd.files].find((f) => f.type.startsWith('image/'));
    if (img && !cd.types.includes('text/html')) { e.preventDefault(); insertImage(img); }
  });
  doc.addEventListener('dragover', (e) => { if (e.dataTransfer.types.includes('Files')) e.preventDefault(); });
  doc.addEventListener('drop', (e) => {
    const file = e.dataTransfer.files[0];
    if (!file) return;
    e.preventDefault();
    if (file.type.startsWith('image/')) {
      const r = doc.caretRangeFromPoint && doc.caretRangeFromPoint(e.clientX, e.clientY);
      if (r) { const sel = doc.getSelection(); sel.removeAllRanges(); sel.addRange(r); }
      insertImage(file);
    } else if (/\.html?$/i.test(file.name)) {
      const item = e.dataTransfer.items[0];
      openDropped(file, item.getAsFileSystemHandle ? item.getAsFileSystemHandle() : null);
    }
  });
}

/* ---------- events in the editor chrome ---------- */

const ACTIONS = {
  new: () => { if (okToDiscard()) openDocument(NEW_DOC, '', null); },
  open: openFile,
  save: () => save(false),
  saveAs: () => save(true),
  preview,
  source: () => setSourceMode(!S.sourceMode),
  undo: () => travel(-1),
  redo: () => travel(1),
  code: toggleCode,
  clear: () => exec('removeFormat'),
  link: editLink,
  image: () => { ui.imgPick.value = ''; ui.imgPick.click(); },
  tableInsert: insertTable,
  imgAlt: () => {
    const img = selectedImage();
    if (!img) return;
    const alt = prompt('Describe this image for people who cannot see it:', img.alt);
    if (alt !== null) { img.alt = alt; record(); }
  },
};

for (const node of document.querySelectorAll('[data-icon]')) {
  node.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[node.dataset.icon]}"/></svg>`;
  if (node.title) node.setAttribute('aria-label', node.title);
}

// Keep the caret in the document when a toolbar button is pressed.
$('#toolbar').addEventListener('mousedown', (e) => { if (e.target.closest('button')) e.preventDefault(); });

document.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!e.target.closest('#tableMenu summary')) ui.tableMenu.open = ui.tableMenu.open && !b && !!e.target.closest('#tableMenu');
  if (!b || b.closest('dialog')) return;
  const d = b.dataset;
  if (d.act) return ACTIONS[d.act]();
  if (!S.doc || S.sourceMode) return;
  if (d.cmd) exec(d.cmd);
  else if (d.table) tableOp(d.table);
  else if ('img' in d) {
    const img = selectedImage();
    if (!img) return;
    img.style.width = d.img;
    img.style.height = d.img ? 'auto' : '';
    img.removeAttribute('width');
    img.removeAttribute('height');
    if (!img.getAttribute('style')) img.removeAttribute('style');
    record();
  }
});

ui.block.addEventListener('change', () => { if (ui.block.value) exec('formatBlock', ui.block.value); });

ui.fontName.addEventListener('change', () => { if (ui.fontName.value) exec('fontName', ui.fontName.value, true); });
ui.fontSize.addEventListener('change', () => { if (ui.fontSize.value) setFontSize(ui.fontSize.value); });

for (const [id, cmd] of [['foreColor', 'foreColor'], ['hiliteColor', 'hiliteColor']]) {
  const input = $('#' + id);
  const paint = () => input.previousElementSibling.style.setProperty('--c', input.value);
  paint();
  input.addEventListener('input', paint);
  input.addEventListener('change', () => exec(cmd, input.value, true));
}

ui.title.addEventListener('input', () => { S.doc.title = ui.title.value; updateDirty(); });

ui.filePick.addEventListener('change', async () => {
  const file = ui.filePick.files[0];
  if (file) openDocument(await file.text(), file.name, null);
});
ui.imgPick.addEventListener('change', () => { if (ui.imgPick.files[0]) insertImage(ui.imgPick.files[0]); });

for (const dlg of [ui.linkDlg, ui.tableDlg]) {
  dlg.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (b) { e.preventDefault(); dlg.finish && dlg.finish(b.value); }
  });
  dlg.querySelector('form').addEventListener('submit', (e) => { e.preventDefault(); dlg.finish && dlg.finish('ok'); });
  dlg.addEventListener('close', () => dlg.finish && dlg.finish('cancel'));   // Esc
}

document.addEventListener('keydown', shortcut);

window.addEventListener('dragover', (e) => {
  if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); document.body.classList.add('dragging'); }
});
window.addEventListener('dragleave', () => document.body.classList.remove('dragging'));
window.addEventListener('drop', (e) => {
  document.body.classList.remove('dragging');
  const file = e.dataTransfer.files[0];
  if (!file) return;
  e.preventDefault();
  if (/\.html?$/i.test(file.name)) {
    const item = e.dataTransfer.items[0];
    openDropped(file, item.getAsFileSystemHandle ? item.getAsFileSystemHandle() : null);
  } else say('Drop an .html file to open it');
});

window.addEventListener('beforeunload', (e) => {
  if (desk) return;   // the desktop shell asks Save / Don't Save / Cancel itself
  if (S.sourceMode && ui.source.value !== S.sourceBase) S.dirty = true;
  if (S.dirty) { e.preventDefault(); e.returnValue = ''; }
});

if (desk) {
  document.body.classList.add('desktop');
  desk.onAction(async (name) => {
    if (name === 'saveAndClose') {
      await save(false);
      if (!S.dirty) desk.close();
    } else if ((name === 'undo' || name === 'redo') && document.activeElement.matches('textarea, input')) {
      document.execCommand(name);   // source view and title box keep their own undo
    } else if (ACTIONS[name]) ACTIONS[name]();
  });
  desk.ready().then(openLoaded);
}

// Small surface for tests and debugging.
window.htmlEditor = { open: openDocument, serialize, state: S };
})();
