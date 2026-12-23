// Ben music — العملية الرئيسية: فحص المجلدات، قراءة بيانات الأغاني، حفظ الحالة.

const { app, BrowserWindow, ipcMain, dialog, shell, Menu, Tray, nativeImage, protocol, screen } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const crypto = require('node:crypto');
const http = require('node:http');
const { execFile } = require('node:child_process');
const { Readable } = require('node:stream');
const { pathToFileURL } = require('node:url');

// التحديث التلقائي (electron-updater) — يتحقق من GitHub Releases.
let autoUpdater = null;
try {
  autoUpdater = require('electron-updater').autoUpdater;
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
} catch (e) {
  autoUpdater = null;
}

function sendUpdate(channel, data) {
  try {
    if (mainWin && !mainWin.isDestroyed()) mainWin.webContents.send(channel, data || {});
  } catch (e) {}
}

if (autoUpdater) {
  autoUpdater.on('checking-for-update', () => {
    sendUpdate('update:checking');
  });
  autoUpdater.on('update-available', (info) => {
    sendUpdate('update:available', info);
  });
  autoUpdater.on('update-not-available', (info) => {
    sendUpdate('update:none', info);
  });
  autoUpdater.on('download-progress', (p) => {
    sendUpdate('update:progress', p);
  });
  autoUpdater.on('update-downloaded', (info) => {
    sendUpdate('update:downloaded', info);
    try {
      const { dialog } = require('electron');
      if (mainWin && !mainWin.isDestroyed()) {
        dialog.showMessageBox(mainWin, {
          type: 'info',
          title: uiLang() === 'en' ? 'Update ready' : 'تحديث جاهز',
          message: uiLang() === 'en' ? 'A new version has been downloaded. Restart now to install it?' : 'تم تنزيل إصدار جديد. هل تريد إعادة التشغيل الآن لتثبيته؟',
          buttons: uiLang() === 'en' ? ['Restart', 'Later'] : ['إعادة تشغيل', 'لاحقًا'],
          defaultId: 0
        }).then((r) => {
          if (r.response === 0) { try { autoUpdater.quitAndInstall(); } catch (e) {} }
        });
      }
    } catch (e) {}
  });
  autoUpdater.on('error', (err) => {
    sendUpdate('update:error', { message: String((err && err.message) || err) });
  });
}

// لا تحفظ أغاني الإنترنت في كاش الجهاز إلا عند الضغط على زر التنزيل.
app.commandLine.appendSwitch('disable-http-cache');
// تخفيف استهلاك الذاكرة (بدون تغيير تجربة الاستخدام).
app.commandLine.appendSwitch('disable-features', 'TranslateUI,Spellcheck');
app.commandLine.appendSwitch('js-flags', '--max-old-space-size=256');

// بروتوكول محلي آمن لبث أغاني يوتيوب بدون كاش.
protocol.registerSchemesAsPrivileged([{
  scheme: 'benmedia',
  privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, corsEnabled: true }
}]);

const AUDIO_EXT = new Set([
  '.mp3', '.m4a', '.aac', '.flac', '.wav', '.ogg', '.oga', '.opus',
  '.wma', '.aiff', '.aif', '.ape', '.wv', '.m4b', '.mp4'
]);

let mainWin = null;
let miniWin = null;
let state = null;
let cache = {};
let tracks = [];
let problems = [];
let scanning = false;
let progress = { done: 0, total: 0 };
let mm = null;
let tray = null;
let isQuitting = false;

const userFile = (name) => path.join(app.getPath('userData'), name);

// أغلفة محفوظة في مجلد بيانات التطبيق (covers/<trackId>.jpg) تُقرأ كـ data URL.
const coverMem = new Map();
function getCover(id) {
  if (coverMem.has(id)) return coverMem.get(id);
  let out = '';
  try {
    const f = path.join(app.getPath('userData'), 'covers', id + '.jpg');
    if (fs.existsSync(f)) {
      const buf = fs.readFileSync(f);
      if (buf.length > 0 && buf.length < 1500000) out = 'data:image/jpeg;base64,' + buf.toString('base64');
    }
  } catch {}
  coverMem.set(id, out);
  return out;
}
function uiLang() {
  return state && state.settings && state.settings.lang === 'en' ? 'en' : 'ar';
}
const statePath = () => userFile('ddmusic-state.json');
const cachePath = () => userFile('ddmusic-cache.json');

function defaultState() {
  return {
    v: 1,
    folders: [],
    playlists: [],
    favorites: {},
    plays: {},
    added: {},
    settings: { shuffle: false, repeat: 'off', volume: 0.8 },
    last: null
  };
}

function loadJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return fallback;
  }
}

function loadState() {
  const saved = loadJson(statePath(), null);
  const base = defaultState();
  if (saved && typeof saved === 'object') {
    state = Object.assign(base, saved);
    state.settings = Object.assign(defaultState().settings, saved.settings || {});
    if (!Array.isArray(state.folders)) state.folders = [];
    if (!Array.isArray(state.playlists)) state.playlists = [];
  } else {
    state = base;
    state._init = true;
  }
}

let saveT = null;
function writeState() {
  try {
    fs.writeFileSync(statePath(), JSON.stringify(state));
  } catch (e) {
    console.error('state save failed', e);
  }
}
function queueSave() {
  clearTimeout(saveT);
  saveT = setTimeout(writeState, 300);
}

function loadCache() {
  const c = loadJson(cachePath(), {});
  cache = c && typeof c === 'object' ? c : {};
}
function writeCache() {
  try {
    fs.writeFileSync(cachePath(), JSON.stringify(cache));
  } catch (e) {
    console.error('cache save failed', e);
  }
}

function trackId(file) {
  return crypto.createHash('sha1').update(file.toLowerCase()).digest('hex').slice(0, 12);
}

// تنظيف اسم الأغنية: إزالة الأرقام/النصوص الغريبة (AudioCutter_, طوابع زمنية، [Official]، (Lyrics) ...)
function cleanTitle(s) {
  if (!s) return s;
  let t = String(s);
  t = t.replace(/^AudioCutter[_\s-]*/i, '');
  // remove trailing timestamp like _1768400596957
  t = t.replace(/[_\s-]+\d{8,}$/g, '');
  // remove bracketed/parenthesized junk containing digits or keywords
  const junkRe = /\s*[\(\[][^(\[]*(official|lyrics|audio|video|mp3|pm|slowed|sped|music video|visualizer|clip|hd|4k)[^(\[]*[\)\]]/gi;
  t = t.replace(junkRe, '');
  // remove parenthetical groups that are purely timestamps/numbers
  t = t.replace(/\s*[\(\[][^)\]]*\d{6,}[^)\]]*[\)\]]/g, '');
  // remove trailing dangling numbers/timestamps after separators
  t = t.replace(/[_\s-]+\d{6,}$/g, '');
  // collapse whitespace/underscores
  t = t.replace(/[_]+/g, ' ');
  t = t.replace(/\s{2,}/g, ' ').trim();
  // remove trailing dots/spaces
  t = t.replace(/[\s._-]+$/g, '').trim();
  return t || s;
}

function cleanArtist(s) {
  if (!s) return s;
  let t = String(s);
  t = t.replace(/^AudioCutter[_\s-]*/i, '');
  t = t.replace(/[_\s-]+\d{8,}$/g, '');
  t = t.replace(/\s{2,}/g, ' ').trim();
  return t || s;
}

const coverTried = new Set();
async function searchCoverDeezer(q) {
  try {
    const url = 'https://api.deezer.com/search?q=' + encodeURIComponent(q) + '&limit=5';
    const r = await fetch(url, { signal: AbortSignal.timeout(15000) });
    const j = await r.json();
    const data = (j && j.data) || [];
    for (const x of data) {
      const cover = (x.album && (x.album.cover_xl || x.album.cover_big || x.album.cover_medium)) || '';
      if (cover) return { cover, title: x.title, artist: x.artist && x.artist.name };
    }
    return null;
  } catch {
    return null;
  }
}

async function fetchCoverForTrack(t) {
  if (!t || !t.id || coverTried.has(t.id)) return false;
  coverTried.add(t.id);
  if (t.cover) return false; // already has cover
  const q = [cleanTitle(t.title), t.artist].filter(Boolean).join(' ').trim();
  if (!q) return false;
  const res = await searchCoverDeezer(q);
  if (!res || !res.cover) return false;
  try {
    const r = await fetch(res.cover, { signal: AbortSignal.timeout(20000) });
    if (!r.ok) return false;
    const buf = Buffer.from(await r.arrayBuffer());
    if (buf.length < 1000) return false;
    const dir = path.join(app.getPath('userData'), 'covers');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, t.id + '.jpg'), buf);
    coverMem.set(t.id, 'data:image/jpeg;base64,' + buf.toString('base64'));
    t.cover = coverMem.get(t.id);
    return true;
  } catch {
    return false;
  }
}

async function enrichCovers() {
  const list = (tracks || []).slice();
  let changed = false;
  for (const t of list) {
    if (!t || t.cover) continue;
    try {
      const ok = await fetchCoverForTrack(t);
      if (ok) changed = true;
    } catch {}
    await new Promise((r) => setTimeout(r, 350));
  }
  if (changed) {
    try { send('library:updated', { tracks, problems }); } catch {}
  }
}

async function getMM() {
  if (!mm) mm = await import('music-metadata');
  return mm;
}

async function walk(dir, out, depth) {
  if (depth > 12) return;
  let entries;
  try {
    entries = await fsp.readdir(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const e of entries) {
    const name = e.name;
    if (name.startsWith('.') || name.startsWith('$') || name === 'System Volume Information' || name === 'node_modules') continue;
    const full = path.join(dir, name);
    if (e.isDirectory()) {
      await walk(full, out, depth + 1);
    } else if (e.isFile() && AUDIO_EXT.has(path.extname(name).toLowerCase())) {
      out.push(full);
    }
  }
}

async function readMeta(file) {
  let st;
  try {
    st = await fsp.stat(file);
  } catch {
    return null;
  }
  const cached = cache[file];
  if (cached && cached.mtimeMs === st.mtimeMs && cached.size === st.size && cached.meta && cached.v === 2) {
    return cached;
  }

  const meta = {
    title: path.basename(file).replace(/\.[^.]+$/, ''),
    artist: '',
    album: '',
    albumArtist: '',
    genre: '',
    year: 0,
    trackNo: 0,
    duration: 0,
    cover: '',
    lyrics: ''
  };
  let broken = '';

  try {
    const m = await getMM();
    const parsed = await m.parseFile(file, { duration: true, skipCovers: false });
    const c = parsed.common || {};
    if (c.title && String(c.title).trim()) meta.title = String(c.title).trim();
    if (c.artist && String(c.artist).trim()) meta.artist = String(c.artist).trim();
    if (c.album && String(c.album).trim()) meta.album = String(c.album).trim();
    if (c.albumartist) meta.albumArtist = String(c.albumartist).trim();
    if (Array.isArray(c.genre) && c.genre.length) meta.genre = String(c.genre[0]);
    if (c.year) meta.year = Number(c.year) || 0;
    if (c.track && c.track.no) meta.trackNo = Number(c.track.no) || 0;
    try {
      const lyr = c.lyrics;
      let text = '';
      if (Array.isArray(lyr)) {
        text = lyr.map((l) => (typeof l === 'string' ? l : (l && l.text) || '')).join('\n').trim();
      } else if (typeof lyr === 'string') {
        text = lyr.trim();
      }
      if (text) meta.lyrics = text.slice(0, 8000);
    } catch {}
    if (parsed.format && parsed.format.duration) meta.duration = Math.round(parsed.format.duration * 1000) / 1000;
    let pic = null;
    try {
      pic = m.selectCover ? m.selectCover(c.picture) : (c.picture && c.picture[0]);
    } catch {
      pic = c.picture && c.picture[0];
    }
    if (pic && pic.data) {
      const buf = Buffer.from(pic.data);
      if (buf.length > 0 && buf.length < 1200000) {
        meta.cover = 'data:' + (pic.format || 'image/jpeg') + ';base64,' + buf.toString('base64');
      }
    }
  } catch (e) {
    broken = String((e && e.message) || e || 'parse error');
  }

  meta.title = cleanTitle(meta.title);
  meta.artist = cleanArtist(meta.artist);
  const entry = { mtimeMs: st.mtimeMs, size: st.size, meta, broken, v: 2 };
  cache[file] = entry;
  return entry;
}

function send(channel, data) {
  if (mainWin && !mainWin.isDestroyed()) mainWin.webContents.send(channel, data);
}

async function scanAll() {
  if (scanning) return;
  scanning = true;
  try {
    const files = [];
    const seen = new Set();
    const roots = state.folders.map((f) => path.resolve(f));
    for (const root of roots) {
      const list = [];
      await walk(root, list, 0);
      for (const f of list) {
        const key = f.toLowerCase();
        if (!seen.has(key)) {
          seen.add(key);
          files.push(f);
        }
      }
    }

    const total = files.length;
    progress = { done: 0, total };
    send('scan:progress', progress);

    const out = new Array(total);
    const bad = [];
    let i = 0;
    let done = 0;

    async function worker() {
      while (i < total) {
        const idx = i++;
        const f = files[idx];
        const entry = await readMeta(f);
        if (entry) {
          const meta = Object.assign({}, entry.meta);
          const id = trackId(f);
          const cover = getCover(id);
          if (cover) meta.cover = cover;
          const t = Object.assign({ id, path: f, url: pathToFileURL(f).href }, meta);
          if (t.title) t.title = cleanTitle(t.title);
          if (t.artist) t.artist = cleanArtist(t.artist);
          out[idx] = t;
          if (entry.broken && !meta.duration) bad.push({ path: f, reason: entry.broken });
        }
        done++;
        progress = { done, total };
        if (done % 8 === 0 || done === total) send('scan:progress', progress);
      }
    }

    await Promise.all(Array.from({ length: Math.min(6, Math.max(1, total)) }, worker));

    tracks = out.filter(Boolean);
    // ممنوع أي نسخة مطابقة للمحتوى: احذف المكرر فورًا.
    try {
      const removedDup = removeIdenticalDuplicates();
      if (removedDup.length) {
        const rs = new Set(removedDup.map((p) => p.toLowerCase()));
        tracks = tracks.filter((t) => !rs.has(String(t.path).toLowerCase()));
      }
    } catch (e) {}
    problems = bad;
    writeCache();

    // احذف من الذاكرة المؤقتة الملفات التي لم تعد موجودة
    const keep = new Set(files);
    let pruned = false;
    for (const k of Object.keys(cache)) {
      if (!keep.has(k)) {
        delete cache[k];
        pruned = true;
      }
    }
    if (pruned) writeCache();
  } finally {
    scanning = false;
  }
  send('library:updated', { tracks, problems });
  // بحث تلقائي عن أغلفة للمسارات التي لا تملك صورة
  enrichCovers().catch(() => {});
}

function createWindow() {
  mainWin = new BrowserWindow({
    width: 1380,
    height: 880,
    minWidth: 1000,
    minHeight: 640,
    backgroundColor: '#0d0d0f',
    roundedCorners: false,
    title: 'Ben music',
    show: false,
    autoHideMenuBar: true,
    icon: path.join(__dirname, 'assets', 'icon.ico'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      backgroundThrottling: false,
      autoplayPolicy: 'no-user-gesture-required'
    }
  });
  Menu.setApplicationMenu(null);
  mainWin.loadFile(path.join(__dirname, 'src', 'index.html'));
  mainWin.once('ready-to-show', () => mainWin.show());
  mainWin.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  mainWin.on('close', (e) => {
    if (isQuitting) return;
    e.preventDefault();
    if (mainWin && !mainWin.isDestroyed()) mainWin.hide();
  });
  mainWin.on('closed', () => {
    mainWin = null;
  });
}

ipcMain.handle('lyrics:fetch', async (_e, payload) => {
  const p = payload || {};
  const cleanTitleStr = (s) => {
    let t = String(s || '');
    t = t.replace(/^AudioCutter[_\s-]*/i, '');
    t = t.replace(/[_\s-]+\d{6,}$/g, '');
    t = t.replace(/\s*[\(\[][^(\[]*(official|lyrics|audio|video|mp3|pm|slowed|sped|music video|visualizer|clip|hd|4k)[^(\[]*[\)\]]/gi, '');
    t = t.replace(/\s*[\(\[][^)\]]*\d{6,}[^)\]]*[\)\]]/g, '');
    t = t.replace(/[_]+/g, ' ');
    t = t.replace(/\s{2,}/g, ' ').trim();
    t = t.replace(/[\s._-]+$/g, '').trim();
    return t;
  };
  const clean = (s) => cleanTitleStr(s).replace(/\s*feat\.?[^,]*/gi, '').trim();
  let rawTitle = clean(p.title);
  let artist = String(p.artist || '').trim();
  // Parse 'Artist - Title' from title if artist missing
  if (!artist && rawTitle.includes(' - ')) {
    const parts = rawTitle.split(' - ');
    if (parts.length >= 2) {
      artist = parts[0].trim();
      rawTitle = parts.slice(1).join(' - ').trim();
    }
  }
  const goodArtist = /unknown|غير معروف|various|artist/i.test(artist) ? '' : artist;
  // Candidate titles
  const titles = Array.from(new Set([
    rawTitle,
    rawTitle.replace(/\s*-\s*.*/, '').trim(),
    rawTitle.replace(/\s*\(.*/, '').trim(),
    clean(p.title)
  ].filter(Boolean)));
  const ctrl = new AbortController();
  const to = setTimeout(() => ctrl.abort(), 12000);
  // Try LRCLIB for each candidate
  for (const tt of titles) {
    try {
      const params = new URLSearchParams();
      if (goodArtist) params.set('artist_name', goodArtist);
      params.set('track_name', tt);
      if (p.album) params.set('album_name', p.album);
      if (p.duration) params.set('duration', String(p.duration));
      let res = await fetch('https://lrclib.net/api/get?' + params.toString(), { signal: ctrl.signal });
      if (res.ok) {
        const data = await res.json();
        if (data && (data.syncedLyrics || data.plainLyrics)) {
          // قبول النتيجة المطابقة فقط إذا كانت مدتها قريبة من مدة الأغنية
          const dur = Number(p.duration) || 0;
          const dd = Number(data.duration) || 0;
          if (!dur || !dd || Math.abs(dd - dur) <= 3) {
            clearTimeout(to);
            return { synced: data.syncedLyrics || '', plain: data.plainLyrics || '' };
          }
        }
      }
      // search
      const sp = new URLSearchParams();
      if (goodArtist) sp.set('artist_name', goodArtist);
      sp.set('track_name', tt);
      res = await fetch('https://lrclib.net/api/search?' + sp.toString(), { signal: ctrl.signal });
      if (res.ok) {
        const arr = await res.json();
        if (Array.isArray(arr) && arr.length) {
          // pick first with lyrics
          for (const item of arr) {
            if (item.syncedLyrics || item.plainLyrics) {
              clearTimeout(to);
              return { synced: item.syncedLyrics || '', plain: item.plainLyrics || '' };
            }
          }
        }
      }
    } catch (e) {}
  }
  // Title-only / free-text search (handles wrong uploader names on online tracks)
  const pickBest = (arr) => {
    const withL = (arr || []).filter((it) => it && (it.syncedLyrics || it.plainLyrics));
    if (!withL.length) return null;
    const dur = Number(p.duration) || 0;
    // الأقرب مدة أولاً، مع تفضيل الكلمات المتزامنة
    const score = (it) => (dur ? Math.abs((Number(it.duration) || 0) - dur) : 0) + (it.syncedLyrics ? 0 : 1.5);
    withL.sort((a, b) => score(a) - score(b));
    const it = withL[0];
    return { synced: it.syncedLyrics || '', plain: it.plainLyrics || '' };
  };
  for (const tt of titles) {
    try {
      const sp = new URLSearchParams();
      sp.set('track_name', tt);
      const res = await fetch('https://lrclib.net/api/search?' + sp.toString(), { signal: ctrl.signal });
      if (res.ok) {
        const arr = await res.json();
        const best = pickBest(arr);
        if (best) { clearTimeout(to); return best; }
      }
      const sq = new URLSearchParams();
      sq.set('q', (tt + ' ' + (goodArtist || '')).trim());
      const res2 = await fetch('https://lrclib.net/api/search?' + sq.toString(), { signal: ctrl.signal });
      if (res2.ok) {
        const arr2 = await res2.json();
        const best2 = pickBest(arr2);
        if (best2) { clearTimeout(to); return best2; }
      }
    } catch (e) {}
  }
  // Fallback: lyrics.ovh
  for (const tt of titles) {
    try {
      if (goodArtist) {
        const url = 'https://api.lyrics.ovh/v1/' + encodeURIComponent(goodArtist) + '/' + encodeURIComponent(tt);
        const r = await fetch(url, { signal: ctrl.signal });
        if (r.ok) {
          const d = await r.json();
          if (d && d.lyrics) {
            clearTimeout(to);
            return { synced: '', plain: d.lyrics };
          }
        }
      }
    } catch (e) {}
  }
  clearTimeout(to);
  return null;
});

ipcMain.handle('online:search', async (_e, q) => {
  try {
    const url = 'https://api.deezer.com/search?q=' + encodeURIComponent(q || '') + '&limit=20';
    const r = await fetch(url, { signal: AbortSignal.timeout(12000) });
    const j = await r.json();
    return (j && j.data ? j.data : []).map((x) => ({
      id: 'dz_' + x.id,
      title: x.title,
      artist: x.artist && x.artist.name,
      album: x.album && x.album.title,
      cover: x.album && (x.album.cover_medium || x.album.cover_small),
      preview: x.preview,
      duration: x.duration
    }));
  } catch (e) {
    return [];
  }
});

/* ================= YouTube Music (yt-dlp) ================= */
let ytProxyPort = 0;
const ytUrlCache = new Map();

function ytdlpBin() {
  const local = path.join(app.getPath('home'), 'bin', process.platform === 'win32' ? 'yt-dlp.exe' : 'yt-dlp');
  return fs.existsSync(local) ? local : 'yt-dlp';
}
function execYt(args, timeout = 45000) {
  return new Promise((resolve, reject) => {
    execFile(ytdlpBin(), args, { maxBuffer: 64 * 1024 * 1024, timeout, windowsHide: true }, (err, stdout, stderr) => {
      if (err) return reject(new Error(String((stderr || err.message || err)).slice(0, 400)));
      resolve(String(stdout || ''));
    });
  });
}
async function ytResolve(id, force) {
  if (force) ytUrlCache.delete(id);
  const hit = ytUrlCache.get(id);
  if (hit && hit.exp > Date.now()) return hit;
  const out = await execYt(['--no-warnings', '-J', '-f', 'bestaudio[ext=m4a]/bestaudio', 'https://www.youtube.com/watch?v=' + id], 45000);
  const j = JSON.parse(out);
  let url = j.url;
  let headers = j.http_headers || {};
  if (!url) {
    const f = (j.formats || []).find((x) => x.format_id === j.format_id);
    if (f) { url = f.url; headers = f.http_headers || headers; }
  }
  if (!url) throw new Error('no stream url');
  const entry = { url, headers, exp: Date.now() + 30 * 60 * 1000 };
  ytUrlCache.set(id, entry);
  return entry;
}
async function ytFetch(id, extra) {
  let up = await ytResolve(id);
  let r = await fetch(up.url, { headers: Object.assign({}, up.headers, extra), redirect: 'follow' });
  if (r.status >= 400) {
    try { if (r.body) r.body.cancel(); } catch (e) {}
    up = await ytResolve(id, true);
    r = await fetch(up.url, { headers: Object.assign({}, up.headers, extra), redirect: 'follow' });
  }
  return r;
}

function startYtProxy() {
  return new Promise((resolve) => {
    const srv = http.createServer(async (req, res) => {
      const cors = {
        'access-control-allow-origin': '*',
        'access-control-allow-headers': '*',
        'access-control-allow-methods': 'GET, HEAD, OPTIONS',
        'access-control-expose-headers': 'Content-Range, Content-Length, Accept-Ranges',
        'cache-control': 'no-store'
      };
      if (req.method === 'OPTIONS') { res.writeHead(204, cors); res.end(); return; }
      const m = String(req.url || '').match(/^\/yt\/([A-Za-z0-9_-]{6,20})/);
      if (!m) { res.writeHead(404, cors); res.end(); return; }
      try {
        const extra = {};
        if (req.headers.range) extra.range = req.headers.range;
        const r = await ytFetch(m[1], extra);
        const out = Object.assign({}, cors, {
          'content-type': r.headers.get('content-type') || 'audio/mp4',
          'accept-ranges': 'bytes'
        });
        const cl = r.headers.get('content-length'); if (cl) out['content-length'] = cl;
        const cr = r.headers.get('content-range'); if (cr) out['content-range'] = cr;
        res.writeHead(r.status, out);
        if (req.method === 'HEAD' || !r.body) { res.end(); return; }
        Readable.fromWeb(r.body).pipe(res);
        req.on('close', () => { try { r.body.cancel(); } catch (e) {} });
      } catch (e) {
        res.writeHead(502, Object.assign({ 'content-type': 'text/plain' }, cors));
        res.end('stream error');
      }
    });
    srv.on('error', () => resolve());
    srv.listen(0, '127.0.0.1', () => {
      try { ytProxyPort = srv.address().port; } catch (e) {}
      resolve();
    });
  });
}

ipcMain.handle('ytm:search', async (_e, q) => {
  try {
    const query = String(q || '').trim();
    if (!query) return [];
    const out = await execYt(['--no-warnings', '--flat-playlist', '-J', 'ytsearch20:' + query], 45000);
    const j = JSON.parse(out);
    const qn = query.toLowerCase();
    const terms = qn.split(/\s+/).filter(Boolean);
    const rows = [];
    for (const e of (j.entries || [])) {
      if (!e || !e.id) continue;
      let title = String(e.title || '');
      let artist = String(e.channel || e.uploader || '');
      const dash = title.indexOf(' - ');
      if (dash > 0) {
        artist = title.slice(0, dash).trim();
        title = title.slice(dash + 3).trim();
      }
      const tl = title.toLowerCase();
      const al = artist.toLowerCase();
      const hay = tl + ' ' + al + ' ' + String(e.channel || '').toLowerCase();
      let score = 0;
      if (terms.length && terms.every((t) => hay.includes(t))) score += 40;
      if (terms.length && terms.every((t) => tl.includes(t))) score += 30;
      if (/official\s*(audio|video)/i.test(String(e.title || ''))) score += 15;
      if (/\baudio\b/i.test(String(e.title || ''))) score += 8;
      const remixRe = /\b(remix|rmx|mashup|bootleg|cover|rework|flip|slowed|sped\s*up|nightcore|8d|instrumental|karaoke|live|reaction|remake|tiktok)\b/i;
      const original = !(remixRe.test(String(e.title || '')) && !remixRe.test(qn));
      if (!original) score -= 50;
      const pop = Number(e.view_count) || 0;
      rows.push({ e, title, artist, score, pop, original });
    }
    rows.sort((a, b) => (Number(b.original) - Number(a.original)) || (b.score - a.score) || (b.pop - a.pop));
    let good = rows.filter((r) => r.score > -40);
    if (!good.length) good = rows;
    const thumbs = (e) => {
      const list = (e.thumbnails || []).filter((t) => t && t.url);
      const u = list.length ? list[list.length - 1].url : ('https://i.ytimg.com/vi/' + e.id + '/mqdefault.jpg');
       return String(u).replace('hqdefault', 'mqdefault');
    };
    return good.slice(0, 15).map((r) => ({
      id: 'yt_' + r.e.id,
      videoId: r.e.id,
      title: r.title,
      artist: r.artist,
      album: '',
      cover: thumbs(r.e),
      duration: Number(r.e.duration) || 0,
      stream: 'benmedia://yt/' + r.e.id,
      plays: r.pop,
      original: !!r.original
    }));
  } catch (e) {
    return [];
  }
});

/* ================= قسم الاستكشاف (ترند / Spotify / مقترحات) ================= */

const discoverCacheFile = () => path.join(app.getPath('userData'), 'discover-cache.json');
let discoverBusy = false;
let discoverPool = null;
const DISCOVER_BATCH = 10;
const DISCOVER_POOL = 60;

function decodeEnt(s) {
  return String(s || '')
    .replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#(\d+);/g, (_m, n) => String.fromCharCode(Number(n)));
}

async function mapLimit(items, limit, fn) {
  const out = new Array(items.length);
  let idx = 0;
  const worker = async () => {
    while (idx < items.length) {
      const i = idx++;
      try { out[i] = await fn(items[i], i); } catch (e) { out[i] = null; }
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

async function ytVideoIdFor(q) {
  const ua = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36';
  const query = String(q || '').trim();
  if (!query) return '';
  const body = JSON.stringify({ context: { client: { clientName: 'WEB', clientVersion: '2.20240726.00.00', hl: 'en', gl: 'US' } }, query });
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const r = await fetch('https://www.youtube.com/youtubei/v1/search?key=AIzaSyAO_FJ2SlqU8Q4STEHLGCilw_Y9_11qcW8&prettyPrint=false', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'user-agent': ua },
        body,
        signal: AbortSignal.timeout(8000)
      });
      if (r.ok) {
        const h = await r.text();
        const m = h.match(/"videoId":"([A-Za-z0-9_-]{11})"/);
        if (m) return m[1];
      }
    } catch (e) {}
    if (attempt === 0) {
      // بديل: صفحة نتائج يوتيوب العادية
      try {
        const r = await fetch('https://www.youtube.com/results?search_query=' + encodeURIComponent(query), {
          headers: { 'user-agent': ua, 'accept-language': 'en-US,en;q=0.9' },
          signal: AbortSignal.timeout(7000)
        });
        if (r.ok) {
          const h = await r.text();
          const m = h.match(/"videoId":"([A-Za-z0-9_-]{11})"/);
          if (m) return m[1];
        }
      } catch (e) {}
    }
  }
  return '';
}

const resolveMem = new Map();
async function resolveDiscoverItems(list) {
  const resolved = await mapLimit(list || [], 8, async (x) => {
    const cacheKey = ((x.artist || '') + '|' + (x.title || '')).toLowerCase();
    let vid = x.videoId || (resolveMem.get(cacheKey) || '');
    if (!vid) {
      const q = ((x.artist ? x.artist + ' ' : '') + x.title).trim();
      vid = (await ytVideoIdFor(q)) || (x.title ? await ytVideoIdFor(String(x.title)) : '');
      if (vid) {
        if (resolveMem.size > 600) resolveMem.delete(resolveMem.keys().next().value);
        resolveMem.set(cacheKey, vid);
      }
    }
    if (!vid) {
      if (x && x.preview) {
        const pid = x.id ? ('dz_' + x.id) : ('dz_' + (x.title || '').replace(/\s+/g, '_'));
        return {
          id: pid,
          videoId: '',
          title: x.title,
          artist: x.artist || '',
          album: x.album || '',
          cover: x.cover || '',
          duration: Number(x.duration) || 0,
          stream: x.preview,
          plays: 0,
          original: true,
          rank: Number(x.rank) || 0
        };
      }
      return null;
    }
    return {
      id: 'yt_' + vid,
      videoId: vid,
      title: x.title,
      artist: x.artist || '',
      album: x.album || '',
      cover: 'https://i.ytimg.com/vi/' + vid + '/mqdefault.jpg',
      duration: Number(x.duration) || 0,
      stream: 'benmedia://yt/' + vid,
      plays: 0,
      original: true,
      rank: Number(x.rank) || 0
    };
  });
  return resolved.filter(Boolean);
}

async function deezerChart(limit) {
  const r = await fetch('https://api.deezer.com/chart/0/tracks?limit=' + limit, { signal: AbortSignal.timeout(12000) });
  if (!r.ok) throw new Error('deezer http ' + r.status);
  const j = await r.json();
  return (j.data || []).slice(0, limit).map((x, i) => ({
    rank: i + 1,
    title: String(x.title || ''),
    artist: (x.artist && x.artist.name) || '',
    duration: Number(x.duration) || 0,
    preview: String(x.preview || '')
  }));
}

async function spotifyChart(limit) {
  const r = await fetch('https://kworb.net/spotify/country/global_daily.html', {
    headers: { 'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36' },
    signal: AbortSignal.timeout(15000)
  });
  if (!r.ok) throw new Error('kworb http ' + r.status);
  const h = await r.text();
  const out = [];
  const re = /<td class="text mp"><div><a[^>]*>([^<]+)<\/a> - <a[^>]*>([^<]+)<\/a><\/div><\/td>/g;
  let m;
  while ((m = re.exec(h)) && out.length < limit) {
    out.push({ rank: out.length + 1, artist: decodeEnt(m[1]), title: decodeEnt(m[2]) });
  }
  return out;
}

function topArtistNames(limit) {
  const scores = new Map();
  const fav = state.favorites || {};
  const plays = state.plays || {};
  const lastId = state.last && state.last.id;
  for (const t of (tracks || [])) {
    const name = String(t.artist || '').trim();
    if (!name) continue;
    const key = name.toLowerCase();
    const cur = scores.get(key) || { name, score: 0 };
    const p = plays[t.id];
    cur.score += (p && Number(p.count)) || 0;
    if (fav[t.id]) cur.score += 3;
    if (t.id === lastId) cur.score += 2;
    scores.set(key, cur);
  }
  return [...scores.values()].filter((x) => x.score > 0).sort((a, b) => b.score - a.score).slice(0, limit).map((x) => x.name);
}

async function dzJson(url) {
  const r = await fetch(url, { signal: AbortSignal.timeout(10000) });
  if (!r.ok) throw new Error('deezer http ' + r.status);
  return r.json();
}

function normSongKey(title, artist) {
  return (String(title || '') + '|' + String(artist || '')).toLowerCase().replace(/[^a-z0-9\u0600-\u06ff|]+/g, ' ').replace(/\s+/g, ' ').trim();
}

async function suggestionsRaw(limit) {
  const known = new Set((tracks || []).map((t) => normSongKey(t.title, t.artist)));
  const top = topArtistNames(3);
  const seen = new Set();
  const cands = [];
  const push = (title, artist, duration) => {
    const k = normSongKey(title, artist);
    if (!title || !artist || seen.has(k) || known.has(k)) return;
    seen.add(k);
    cands.push({ title: String(title), artist: String(artist), duration: Number(duration) || 0 });
  };
  const sources = top.length ? top : [];
  for (const name of sources) {
    try {
      const s = await dzJson('https://api.deezer.com/search/artist?q=' + encodeURIComponent(name) + '&limit=1');
      const aid = s.data && s.data[0] && s.data[0].id;
      if (!aid) continue;
      const rel = await dzJson('https://api.deezer.com/artist/' + aid + '/related?limit=5');
      const related = (rel.data || []).slice(0, 3);
      for (const ra of related) {
        try {
          const tp = await dzJson('https://api.deezer.com/artist/' + ra.id + '/top?limit=3');
          for (const tr of (tp.data || [])) push(tr.title, (tr.artist && tr.artist.name) || ra.name, tr.duration);
        } catch (e) {}
      }
    } catch (e) {}
  }
  if (cands.length < limit) {
    try {
      const chart = await deezerChart(limit * 2);
      for (const c of chart) push(c.title, c.artist, c.duration);
    } catch (e) {}
  }
  // خلط خفيف حتى لا تكون كل الاقتراحات من فنان واحد
  const out = [];
  const buckets = new Map();
  for (const c of cands) {
    const k = c.artist.toLowerCase();
    if (!buckets.has(k)) buckets.set(k, []);
    buckets.get(k).push(c);
  }
  const lists = [...buckets.values()];
  let added = true;
  while (out.length < limit && added) {
    added = false;
    for (const l of lists) {
      if (l.length && out.length < limit) { out.push(l.shift()); added = true; }
    }
  }
  return out.slice(0, limit).map((c, i) => ({ rank: i + 1, title: c.title, artist: c.artist, duration: c.duration }));
}

async function ensureDiscoverPool(force) {
  if (discoverPool && !force) return discoverPool;
  if (!force) {
    // استخدم المخزون المحفوظ مع كاش الاستكشاف حتى يظهر "المزيد" بسرعة.
    try {
      const disk = JSON.parse(fs.readFileSync(discoverCacheFile(), 'utf8'));
      const raw = disk && disk.raw;
      if (raw && Array.isArray(raw.trending) && raw.trending.length) {
        discoverPool = {
          trending: raw.trending || [],
          spotify: raw.spotify || [],
          forYou: raw.forYou || []
        };
        return discoverPool;
      }
    } catch (e) {}
  }
  const [tr, sp, fy] = await Promise.allSettled([deezerChart(DISCOVER_POOL), spotifyChart(DISCOVER_POOL), suggestionsRaw(30)]);
  discoverPool = {
    trending: tr.status === 'fulfilled' ? tr.value : [],
    spotify: sp.status === 'fulfilled' ? sp.value : [],
    forYou: fy.status === 'fulfilled' ? fy.value : []
  };
  // احفظ المخزون الخام مع الكاش حتى يكون "المزيد" أسرع في التشغيل القادم.
  try {
    const disk = JSON.parse(fs.readFileSync(discoverCacheFile(), 'utf8'));
    if (disk && typeof disk === 'object') {
      disk.raw = discoverPool;
      fs.writeFileSync(discoverCacheFile(), JSON.stringify(disk));
    }
  } catch (e) {}
  return discoverPool;
}

async function getDiscover(force) {
  let disk = null;
  try { disk = JSON.parse(fs.readFileSync(discoverCacheFile(), 'utf8')); } catch (e) {}
  const basis = topArtistNames(3).join('|');
  const fresh = disk && disk.ts && (Date.now() - disk.ts) < 3 * 60 * 60 * 1000 && disk.basis === basis;
  if (!force && fresh && disk.trending && disk.trending.length) return disk;
  if (discoverBusy && disk) return disk;
  discoverBusy = true;
  try {
    if (force) discoverPool = null;
    const pool = await ensureDiscoverPool();
    const [trending, spotify, forYou] = await Promise.all([
      resolveDiscoverItems((pool.trending || []).slice(0, DISCOVER_BATCH)),
      resolveDiscoverItems((pool.spotify || []).slice(0, DISCOVER_BATCH)),
      resolveDiscoverItems((pool.forYou || []).slice(0, DISCOVER_BATCH))
    ]);
    const offsets = {
      trending: Math.min(DISCOVER_BATCH, (pool.trending || []).length),
      spotify: Math.min(DISCOVER_BATCH, (pool.spotify || []).length),
      forYou: Math.min(DISCOVER_BATCH, (pool.forYou || []).length)
    };
    const out = { ts: Date.now(), basis, topArtists: topArtistNames(3), trending, spotify, forYou, raw: pool, offsets };
    if (trending.length || spotify.length || forYou.length) {
      try { fs.writeFileSync(discoverCacheFile(), JSON.stringify(out)); } catch (e) {}
    } else if (disk) {
      return disk;
    }
    diagLog('discover trending=' + trending.length + ' spotify=' + spotify.length + ' forYou=' + forYou.length);
    return out;
  } finally {
    discoverBusy = false;
  }
}

ipcMain.handle('discover:get', async (_e, force) => {
  try { return await getDiscover(!!force); } catch (e) { return { trending: [], spotify: [], forYou: [], topArtists: [] }; }
});

ipcMain.handle('discover:more', async (_e, sec, offset) => {
  const from = Math.max(0, Number(offset) || 0);
  try {
    const key = sec === 'spotify' ? 'spotify' : sec === 'forYou' ? 'forYou' : 'trending';
    const pool = await ensureDiscoverPool();
    const raw = pool[key] || [];
    const slice = raw.slice(from, from + 8);
    if (!slice.length) return { items: [], done: true, nextOffset: raw.length };
    const items = await resolveDiscoverItems(slice);
    return { items, done: from + slice.length >= raw.length, nextOffset: from + slice.length };
  } catch (e) {
    return { items: [], done: false, nextOffset: from, error: true };
  }
});

/* ================= أشهر المغنين والرابرز ================= */

ipcMain.handle('media:artists', async () => {
  try {
    const j = await dzJson('https://api.deezer.com/chart/0/artists?limit=20');
    const list = ((j && j.data) || []).map((a) => ({
      id: String(a.id || ''),
      name: String(a.name || ''),
      picture: String(a.picture_xl || a.picture_big || a.picture_medium || ''),
      fans: Number(a.nb_fan || 0)
    }));
    return { artists: list.filter((a) => a.id && a.name).slice(0, 20) };
  } catch (e) {
    return { artists: [] };
  }
});

ipcMain.handle('media:artist', async (_e, id) => {
  try {
    const aid = String(id || '').replace(/[^0-9]/g, '');
    if (!aid) return { ok: false, tracks: [], albums: [] };
    const [top, alb] = await Promise.all([
      dzJson('https://api.deezer.com/artist/' + aid + '/top?limit=10'),
      dzJson('https://api.deezer.com/artist/' + aid + '/albums?limit=8')
    ]);
    const data = (top && top.data) || [];
    const name = String((data[0] && data[0].artist && data[0].artist.name) || '');
    const coverByTitle = new Map();
    for (const t of data) {
      const c = t.album && (t.album.cover_medium || t.album.cover_big || t.album.cover_small);
      if (c) coverByTitle.set(String(t.title || '').toLowerCase(), String(c));
    }
    const raw = data.slice(0, 10).map((t, i) => ({
      id: String(t.id || ''),
      rank: i + 1,
      title: String(t.title || ''),
      artist: name,
      duration: Number(t.duration) || 0,
      preview: String(t.preview || '')
    }));
    const tracks = await resolveDiscoverItems(raw);
    for (const t of tracks) {
      const c = coverByTitle.get(String(t.title || '').toLowerCase());
      if (c) t.cover = c;
    }
    const albums = ((alb && alb.data) || []).map(dzAlbumObj).slice(0, 8);
    return { ok: true, id: aid, name, tracks, albums };
  } catch (e) {
    return { ok: false, tracks: [], albums: [] };
  }
});

/* ================= بحث الألبومات والفنانين ================= */

const DZ_UA = { 'user-agent': 'Mozilla/5.0' };
const DZ_PLACEHOLDER = 'https://e-cdns-images.dzcdn.net/images/cover/120x120-000000-80-0-0.jpg';
function dzAlbumObj(x) {
  const cov = String(x.cover_big || x.cover_medium || x.cover_xl || x.cover || '');
  return {
    id: String(x.id || ''),
    title: String(x.title || ''),
    artist: String((x.artist && x.artist.name) || ''),
    cover: cov && cov !== DZ_PLACEHOLDER ? cov : '',
    tracks: Number(x.nb_tracks || 0)
  };
}
async function dzJson(url) {
  try {
    const r = await fetch(url, { headers: DZ_UA, signal: AbortSignal.timeout(12000) });
    if (!r.ok) return null;
    return await r.json();
  } catch (e) { return null; }
}
ipcMain.handle('media:search', async (_e, q) => {
  const term = String(q || '').trim();
  let albums = [];
  try {
    if (!term) {
      const j = await dzJson('https://api.deezer.com/chart/0/albums?limit=12');
      albums = ((j && j.data) || []).map(dzAlbumObj);
    } else {
      const j = await dzJson('https://api.deezer.com/search/album?q=' + encodeURIComponent(term) + '&limit=12');
      albums = ((j && j.data) || []).map(dzAlbumObj);
      if (!albums.length) {
        // ابحث عن الفنان ثم أعرض ألبوماته
        const a = await dzJson('https://api.deezer.com/search/artist?q=' + encodeURIComponent(term) + '&limit=1');
        const ar = a && a.data && a.data[0];
        if (ar) {
          const jj = await dzJson('https://api.deezer.com/artist/' + ar.id + '/albums?limit=12');
          albums = ((jj && jj.data) || []).map(dzAlbumObj);
        }
      }
    }
  } catch (e) {}
  return { albums: albums.filter((a) => a.id).slice(0, 12) };
});
ipcMain.handle('media:album', async (_e, id) => {
  try {
    const aid = String(id || '').replace(/[^0-9]/g, '');
    if (!aid) return { ok: false, tracks: [] };
    const j = await dzJson('https://api.deezer.com/album/' + aid);
    if (!j) return { ok: false, tracks: [] };
    const artist = String((j.artist && j.artist.name) || '');
    const cover = String(j.cover_big || j.cover_xl || j.cover_medium || '');
    if (cover && cover !== DZ_PLACEHOLDER) { try { /* الغلاف متاح */ } catch (e) {} }
    const raw = ((j.tracks && j.tracks.data) || []).slice(0, 15).map((t, i) => ({
      id: String(t.id || ''),
      rank: i + 1,
      title: String(t.title || ''),
      artist,
      duration: Number(t.duration) || 0,
      preview: String(t.preview || '')
    }));
    const tracks = await resolveDiscoverItems(raw);
    for (const t of tracks) if (cover && cover !== DZ_PLACEHOLDER) t.cover = cover;
    return { ok: true, id: aid, title: String(j.title || ''), artist, cover: cover === DZ_PLACEHOLDER ? '' : cover, tracks };
  } catch (e) {
    return { ok: false, tracks: [] };
  }
});

ipcMain.handle('audius:search', async (_e, q) => {
  try {
    const url = 'https://api.audius.co/v1/tracks/search?query=' + encodeURIComponent(q || '') + '&app_name=benmusic&limit=20';
    const r = await fetch(url, { signal: AbortSignal.timeout(12000) });
    const j = await r.json();
    const qn = String(q || '').toLowerCase().trim();
    const terms = qn.split(/\s+/).filter(Boolean);
    const seen = new Set();
    const rows = [];
    for (const x of (j && j.data ? j.data : [])) {
      const title = String(x.title || '');
      const artist = String((x.user && x.user.name) || '');
      const hay = (title + ' ' + artist).toLowerCase();
      const key = (title + '|' + artist).toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      const tl = title.toLowerCase();
      let score = 0;
      if (tl === qn) score += 100;
      else if (tl.startsWith(qn)) score += 60;
      else if (tl.includes(qn)) score += 30;
      else if (terms.length && terms.every((t) => hay.includes(t))) score += 15;
      if (terms.length && terms.every((t) => hay.includes(t))) score += 20;
      const remixRe = /\b(remix|rmx|mix|mashup|bootleg|cover|rework|edit|flip|dj|club|sped\s*up|slowed|reverb|nightcore|instrumental|karaoke|version|live|remake|tiktok)\b/i;
      const original = !(remixRe.test(tl) && !remixRe.test(qn));
      if (!original) score -= 50;
      rows.push({ x, title, artist, score, pop: Number(x.play_count) || 0, original });
    }
    rows.sort((a, b) => (Number(b.original) - Number(a.original)) || (b.score - a.score) || (b.pop - a.pop));
    let filtered = rows.filter((r) => r.score > -40);
    if (!filtered.length) filtered = rows;
    const out = [];
    for (const r of filtered) {
      const x = r.x;
      const stream = 'https://api.audius.co/v1/tracks/' + x.track_id + '/stream?app_name=benmusic';
      out.push({ id: 'au_' + x.track_id, title: r.title, artist: r.artist, album: '', cover: x.artwork && (x.artwork['480x480'] || x.artwork['150x150']), stream, duration: x.duration, plays: r.pop, original: !!r.original });
      if (out.length >= 15) break;
    }
    return out;
  } catch (e) {
    return [];
  }
});

ipcMain.handle('diag:log', async (_e, msg) => {
  try {
    const fs = require('fs');
    const path = require('path');
    const dir = app.getPath('userData');
    fs.appendFileSync(path.join(dir, 'diag.log'), new Date().toISOString() + ' ' + String(msg) + '\n');
  } catch (e) {}
  return true;
});

ipcMain.handle('app:init', async () => {
  return { state, tracks, scanning, progress };
});

ipcMain.handle('folders:add', async () => {
  const res = await dialog.showOpenDialog(mainWin, {
    title: uiLang() === 'en' ? 'Select the music folder' : 'اختر مجلد الموسيقى',
    properties: ['openDirectory', 'multiSelections']
  });
  if (res.canceled || !res.filePaths.length) return { ok: false, added: 0 };
  let added = 0;
  for (const p of res.filePaths) {
    const norm = path.resolve(p);
    if (!state.folders.some((f) => path.resolve(f).toLowerCase() === norm.toLowerCase())) {
      state.folders.push(norm);
      added++;
    }
  }
  if (added) {
    writeState();
    scanAll();
  }
  return { ok: true, added };
});

ipcMain.handle('folders:remove', async (_e, folder) => {
  state.folders = state.folders.filter((f) => path.resolve(f).toLowerCase() !== path.resolve(String(folder)).toLowerCase());
  writeState();
  scanAll();
  return { ok: true };
});

ipcMain.handle('library:scan', async () => {
  if (scanning) return { ok: true, scanning: true };
  scanAll();
  return { ok: true, scanning: false };
});

ipcMain.handle('state:save', async (_e, next) => {
  if (next && typeof next === 'object') {
    next.v = 1;
    // المجلدات تُدار من العملية الرئيسية فقط (إضافة/إزالة/تنزيل)؛
    // لا تدع حالة الواجهة القديمة تمحها.
    if (state && Array.isArray(state.folders)) next.folders = state.folders;
    if (state && Array.isArray(state.cloudDeleted)) next.cloudDeleted = state.cloudDeleted;
    state = next;
    queueSave();
  }
  return true;
});

ipcMain.handle('track:reveal', async (_e, file) => {
  if (file) shell.showItemInFolder(String(file));
  return true;
});

/* ================= نظام التنزيل ومنع التكرار ================= */

function diagLog(msg) {
  try { fs.appendFileSync(path.join(app.getPath('userData'), 'diag.log'), new Date().toISOString() + ' ' + msg + '\n'); } catch (e) {}
}

function fileSha1(file) {
  return crypto.createHash('sha1').update(fs.readFileSync(file)).digest('hex');
}

function safeUnlink(file) {
  for (let i = 0; i < 4; i++) {
    try { fs.unlinkSync(file); return true; }
    catch (e) { if (e && e.code === 'ENOENT') return true; }
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 120); } catch (e) {}
  }
  return false;
}

// احذف أي ملف محتواه مطابق لملف آخر (نفس الحجم + نفس SHA1). يُبقي الأحدث.
function removeIdenticalDuplicates() {
  const removed = [];
  const groups = new Map();
  for (const t of tracks || []) {
    if (!t || !t.path) continue;
    let st;
    try { st = fs.statSync(t.path); } catch (e) { continue; }
    if (!st.isFile() || !st.size) continue;
    if (!groups.has(st.size)) groups.set(st.size, []);
    groups.get(st.size).push({ path: t.path, mtime: st.mtimeMs });
  }
  for (const arr of groups.values()) {
    if (arr.length < 2) continue;
    const byHash = new Map();
    for (const f of arr) {
      let h;
      try { h = fileSha1(f.path); } catch (e) { continue; }
      if (!byHash.has(h)) byHash.set(h, []);
      byHash.get(h).push(f);
    }
    for (const list of byHash.values()) {
      if (list.length < 2) continue;
      list.sort((a, b) => b.mtime - a.mtime);
      const keep = list[0].path;
      for (let i = 1; i < list.length; i++) {
        if (safeUnlink(list[i].path)) {
          delete cache[list[i].path];
          removed.push(list[i].path);
          diagLog('dedupe removed ' + list[i].path + ' (keep ' + keep + ')');
          try { markCloudDeleted(list[i].path); } catch (e) {}
        }
      }
    }
  }
  return removed;
}

// تنزيل إلى الذاكرة ثم كتابة ذرية إلى مجلد التنزيلات.
async function fetchDownloadBuffer(videoId, url) {
  if (videoId) {
    const base = path.join(app.getPath('temp'), 'benmusic-' + videoId + '-' + Date.now());
    const tmpl = base + '.%(ext)s';
    let produced = '';
    const tmp = [];
    try {
      const out = await execYt(['--no-warnings', '--no-playlist', '--retries', '3', '--fragment-retries', '3', '-f', 'bestaudio[ext=m4a]/bestaudio/best', '-o', tmpl, '--print', 'after_move:filepath', 'https://www.youtube.com/watch?v=' + videoId], 180000);
      produced = String(out || '').trim().split(/\r?\n/).filter(Boolean).pop() || '';
      if (!produced || !fs.existsSync(produced)) {
        const dir = path.dirname(base);
        const prefix = path.basename(base);
        const cand = fs.readdirSync(dir).filter((f) => f.startsWith(prefix));
        if (cand.length) produced = path.join(dir, cand[0]);
      }
      if (!produced || !fs.existsSync(produced)) throw new Error('yt-dlp produced no file');
      const buf = await fsp.readFile(produced);
      return { buf, ext: path.extname(produced) || '.m4a' };
    } finally {
      for (const p of [produced, ...tmp]) if (p) { try { fs.unlinkSync(p); } catch (e) {} }
      try {
        const dir = path.dirname(base);
        const prefix = path.basename(base);
        for (const f of fs.readdirSync(dir)) if (f.startsWith(prefix)) try { fs.unlinkSync(path.join(dir, f)); } catch (e) {}
      } catch (e) {}
    }
  }
  let r;
  let lastErr;
  for (let i = 0; i < 3; i++) {
    try { r = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(180000) }); if (r.ok) break; }
    catch (e) { lastErr = e; }
    if (r && r.ok) break;
    r = null;
  }
  if (!r) throw new Error(String((lastErr && lastErr.message) || lastErr || 'network'));
  if (!r.ok) throw new Error('http ' + r.status);
  const buf = Buffer.from(await r.arrayBuffer());
  return { buf, ext: '.mp3' };
}

ipcMain.handle('track:download', async (_e, payload) => {
  let tmpFile = '';
  try {
    const videoId = String((payload && payload.videoId) || '');
    const url = String((payload && payload.url) || '');
    if (!videoId && !/^https?:/i.test(url)) return { ok: false, error: 'bad url' };
    const { buf, ext: gotExt } = await fetchDownloadBuffer(videoId, url);
    if (!buf || !buf.length) return { ok: false, error: 'empty' };

    const safe = (s) => String(s || '').replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 90) || 'track';
    const title = safe(payload.title);
    const artist = safe(payload.artist);
    const ext = (videoId ? gotExt : '.mp3') || '.m4a';
    const dir = path.join(app.getPath('music'), 'Ben music');
    await fsp.mkdir(dir, { recursive: true });
    const baseName = artist ? artist + ' - ' + title : title;
    const file = path.join(dir, baseName + ext);

    const bufHash = crypto.createHash('sha1').update(buf).digest('hex');
    const fileNorm = path.resolve(file).toLowerCase();

    // احذف فورًا أي نسخة مطابقة (نفس المحتوى) موجودة في المكتبة — حتى لو باسم مختلف.
    for (const t of (tracks || []).slice()) {
      if (!t || !t.path) continue;
      if (path.resolve(t.path).toLowerCase() === fileNorm) continue;
      try {
        const st = fs.statSync(t.path);
        if (!st.isFile() || st.size !== buf.length) continue;
        if (fileSha1(t.path) === bufHash) {
          if (safeUnlink(t.path)) { delete cache[t.path]; diagLog('download removed duplicate ' + t.path); markCloudDeleted(t.path); }
        }
      } catch (e) {}
    }

    // ملف جديد بنفس الاسم: أزل علامة الحذف القديمة إن وجدت.
    {
      const keyName = path.basename(file).toLowerCase();
      if (Array.isArray(state.cloudDeleted) && state.cloudDeleted.includes(keyName)) {
        state.cloudDeleted = state.cloudDeleted.filter((s) => String(s).toLowerCase() !== keyName);
        writeState();
      }
    }
    // كتابة ذرية: ملف مؤقت ثم استبدال الهدف.
    tmpFile = file + '.part-' + Date.now();
    await fsp.writeFile(tmpFile, buf);
    try { await fsp.rename(tmpFile, file); }
    catch (e) { await fsp.unlink(tmpFile).catch(() => {}); await fsp.writeFile(file, buf); }
    tmpFile = '';

    const norm = path.resolve(dir);
    if (!state.folders.some((f) => path.resolve(f).toLowerCase() === norm.toLowerCase())) {
      state.folders.push(norm);
      writeState();
    }
    await scanAll();
    if (cloud.session) setTimeout(() => { cloudSync(); }, 1500);
    diagLog('download ok ' + file + ' size=' + buf.length);
    return { ok: true, path: file };
  } catch (e) {
    if (tmpFile) { try { fs.unlinkSync(tmpFile); } catch (err) {} }
    diagLog('download fail ' + String((e && e.message) || e));
    return { ok: false, error: String((e && e.message) || e) };
  }
});

ipcMain.handle('track:trash', async (_e, file) => {
  if (!file) return { ok: false };
  const diag = (m) => { try { fs.appendFileSync(path.join(app.getPath('userData'), 'diag.log'), new Date().toISOString() + ' trash ' + m + '\n'); } catch (e) {} };
  try {
    diag('start ' + file);
    let lastErr = null;
    // حذف دائم مباشر (بدون سلة المحذوفات).
    for (let i = 0; i < 6; i++) {
      try { fs.unlinkSync(String(file)); lastErr = null; diag('unlink ok attempt=' + (i + 1)); break; }
      catch (e) {
        if (e && e.code === 'ENOENT') { lastErr = null; diag('already gone'); break; }
        lastErr = e; diag('unlink err attempt=' + (i + 1) + ' ' + String((e && e.message) || e));
        await new Promise((r) => setTimeout(r, 250));
      }
    }
    if (lastErr) return { ok: false, error: String((lastErr && lastErr.message) || lastErr) };
  } catch (e) {
    return { ok: false, error: String((e && e.message) || e) };
  }
  // احذف نسخة Google Drive أيضًا حتى لا تعود الأغنية عند المزامنة.
  {
    const key = path.basename(String(file)).toLowerCase();
    if (!Array.isArray(state.cloudDeleted)) state.cloudDeleted = [];
    if (!state.cloudDeleted.includes(key)) { state.cloudDeleted.push(key); writeState(); }
    try {
      if (cloud.session) {
        const n = await driveDeleteByName(key);
        diag('drive delete n=' + n + ' ' + key);
      }
    } catch (e) { diag('drive delete err ' + String((e && e.message) || e)); }
  }
  // احذف بياناته من الذاكرة المؤقتة وأعد الفحص
  delete cache[String(file)];
  await scanAll();
  return { ok: true };
});

ipcMain.handle('library:clear', async () => {
  state.folders = [];
  state.playlists = [];
  state.favorites = {};
  state.plays = {};
  state.added = {};
  state.overrides = {};
  state.last = null;
  cache = {};
  tracks = [];
  problems = [];
  progress = { done: 0, total: 0 };
  writeState();
  writeCache();
  send('library:updated', { tracks: [], problems: [] });
  return { ok: true };
});

ipcMain.handle('track:pickCover', async () => {
  const en = uiLang() === 'en';
  const res = await dialog.showOpenDialog(mainWin, {
    title: en ? 'Choose the cover image' : 'اختر صورة الغلاف',
    properties: ['openFile'],
    filters: [{ name: en ? 'Images' : 'صور', extensions: ['jpg', 'jpeg', 'png', 'webp', 'gif', 'bmp'] }]
  });
  if (res.canceled || !res.filePaths.length) return null;
  try {
    const file = res.filePaths[0];
    const buf = await fsp.readFile(file);
    if (buf.length > 1200000) return { error: 'big' };
    const ext = path.extname(file).slice(1).toLowerCase();
    const mime = ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : ext === 'gif' ? 'image/gif' : ext === 'bmp' ? 'image/bmp' : 'image/jpeg';
    return { dataUrl: 'data:' + mime + ';base64,' + buf.toString('base64') };
  } catch (e) {
    return null;
  }
});

ipcMain.handle('file:read', async (_e, file) => {
  try {
    const buf = await fsp.readFile(String(file));
    return buf.toString('base64');
  } catch (e) {
    return '';
  }
});

ipcMain.handle('audio:save', async (_e, payload) => {
  const data = payload && payload.data ? String(payload.data) : '';
  let name = payload && payload.name ? String(payload.name) : 'edited.wav';
  if (!data) return { ok: false };
  try {
    const buf = Buffer.from(data, 'base64');
    const dir = path.join(app.getPath('music'), 'Ben music');
    await fsp.mkdir(dir, { recursive: true });
    name = path.basename(name).replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim() || 'edited.wav';
    if (!/\.wav$/i.test(name)) name += '.wav';
    const stem = name.replace(/\.wav$/i, '');
    let file = path.join(dir, name);
    let n = 2;
    while (fs.existsSync(file)) { file = path.join(dir, stem + ' (' + n + ').wav'); n++; }
    const tmpFile = file + '.part-' + Date.now();
    await fsp.writeFile(tmpFile, buf);
    try { await fsp.rename(tmpFile, file); }
    catch (e) { await fsp.unlink(tmpFile).catch(() => {}); await fsp.writeFile(file, buf); }
    const norm = path.resolve(dir);
    if (!state.folders.some((f) => path.resolve(f).toLowerCase() === norm.toLowerCase())) {
      state.folders.push(norm);
      writeState();
    }
    // انسخ غلاف الأغنية الأصلية للنسخة المعدلة إن وُجد
    try {
      const srcId = String((payload && payload.coverFrom) || '');
      const newId = trackId(file);
      if (srcId) {
        const srcF = path.join(app.getPath('userData'), 'covers', srcId + '.jpg');
        const dstF = path.join(app.getPath('userData'), 'covers', newId + '.jpg');
        if (fs.existsSync(srcF)) {
          await fsp.mkdir(path.dirname(dstF), { recursive: true });
          await fsp.copyFile(srcF, dstF);
          coverMem.delete(newId);
        }
      }
    } catch (e) {}
    await scanAll();
    if (cloud.session) setTimeout(() => { cloudSync(); }, 1500);
    const id = trackId(file);
    diagLog('edited saved ' + file + ' size=' + buf.length);
    return { ok: true, path: file, id };
  } catch (e) {
    diagLog('edited save fail ' + String((e && e.message) || e));
    return { ok: false, error: String((e && e.message) || e) };
  }
});

ipcMain.handle('app:info', async () => {
  return {
    version: app.getVersion(),
    dataDir: app.getPath('userData'),
    electron: process.versions.electron
  };
});

let miniTopTimer = null;
function pinMiniTop() {
  if (!miniWin || miniWin.isDestroyed()) return;
  try { miniWin.setAlwaysOnTop(true, 'screen-saver', 1); } catch (e) {}
}
function createMiniWindow() {
  if (miniWin && !miniWin.isDestroyed()) {
    pinMiniTop();
    try { miniWin.show(); miniWin.moveTop(); } catch (e) {}
    miniWin.focus();
    return;
  }
  miniCollapsed = null;
  miniWin = new BrowserWindow({
    width: 380,
    height: 96,
    minWidth: 320,
    minHeight: 80,
    frame: false,
    transparent: true,
    hasShadow: false,
    alwaysOnTop: true,
    fullscreenable: false,
    resizable: false,
    skipTaskbar: true,
    backgroundColor: '#00000000',
    title: 'Ben music Mini',
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      backgroundThrottling: false,
      autoplayPolicy: 'no-user-gesture-required'
    }
  });
  miniWin.loadFile(path.join(__dirname, 'src', 'mini.html'));
  miniWin.once('ready-to-show', () => {
    pinMiniTop();
    try { miniWin.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true }); } catch (e) {}
    miniWin.show();
    try { miniWin.moveTop(); } catch (e) {}
  });
  miniWin.on('show', () => pinMiniTop());
  miniWin.on('restore', () => pinMiniTop());
  miniWin.on('focus', () => pinMiniTop());
  if (miniTopTimer) clearInterval(miniTopTimer);
  miniTopTimer = setInterval(() => {
    if (miniWin && !miniWin.isDestroyed()) pinMiniTop();
    else if (miniTopTimer) { clearInterval(miniTopTimer); miniTopTimer = null; }
  }, 2000);
  miniWin.on('closed', () => {
    miniWin = null;
    miniCollapsed = null;
    if (miniTopTimer) { clearInterval(miniTopTimer); miniTopTimer = null; }
  });
}

const MINI_W = 380, MINI_H = 96;
let miniDrag = null;
let miniCollapsed = null; // null | 'left'|'right'|'top'|'bottom'
let miniAnimating = false;
let miniAnimTimer = null;
function miniGuard() { return !miniWin || miniWin.isDestroyed() || miniAnimating; }
function clampMini(v, lo, hi) { return Math.max(lo, Math.min(v, hi)); }
ipcMain.on('mini:dragStart', (_e, x, y) => {
  if (miniGuard()) return;
  const [wx, wy] = miniWin.getPosition();
  const [ww, wh] = miniWin.getSize();
  miniDrag = { x, y, wx, wy, ww, wh, lastMove: 0 };
});
ipcMain.on('mini:dragMove', (_e, x, y) => {
  if (!miniWin || miniWin.isDestroyed() || !miniDrag || miniAnimating) return;
  const now = Date.now();
  if (miniDrag.lastMove && now - miniDrag.lastMove < 16) return;
  miniDrag.lastMove = now;
  const nx = miniDrag.wx + (x - miniDrag.x);
  const ny = miniDrag.wy + (y - miniDrag.y);
  const [cx, cy] = miniWin.getPosition();
  if (nx === cx && ny === cy) return;
  miniWin.setBounds({ x: nx, y: ny, width: miniDrag.ww, height: miniDrag.wh }, false);
});
function expandedBoundsForEdge(edge) {
  const wa = screen.getPrimaryDisplay().workArea;
  const [wx, wy] = miniWin.getPosition();
  const [ww, wh] = miniWin.getSize();
  const cx = wx + ww / 2, cy = wy + wh / 2;
  if (edge === 'left') return { x: wa.x, y: clampMini(Math.round(cy - MINI_H / 2), wa.y, wa.y + wa.height - MINI_H), width: MINI_W, height: MINI_H };
  if (edge === 'right') return { x: wa.x + wa.width - MINI_W, y: clampMini(Math.round(cy - MINI_H / 2), wa.y, wa.y + wa.height - MINI_H), width: MINI_W, height: MINI_H };
  if (edge === 'top') return { x: clampMini(Math.round(cx - MINI_W / 2), wa.x, wa.x + wa.width - MINI_W), y: wa.y, width: MINI_W, height: MINI_H };
  return { x: clampMini(Math.round(cx - MINI_W / 2), wa.x, wa.x + wa.width - MINI_W), y: wa.y + wa.height - MINI_H, width: MINI_W, height: MINI_H };
}
function collapsedBoundsForEdge(edge, exp) {
  const wa = screen.getPrimaryDisplay().workArea;
  if (edge === 'left' || edge === 'right') {
    const w = 40, h = 72;
    const y = clampMini(exp.y + Math.round((MINI_H - h) / 2), wa.y, wa.y + wa.height - h);
    // half-visible: shift window 20px off-screen
    const x = edge === 'left' ? wa.x - 20 : wa.x + wa.width - w + 20;
    return { x, y, width: w, height: h };
  }
  const w = 72, h = 40;
  const x = clampMini(exp.x + Math.round((MINI_W - w) / 2), wa.x, wa.x + wa.width - w);
  const y = edge === 'top' ? wa.y - 20 : wa.y + wa.height - h + 20;
  return { x, y, width: w, height: h };
}
function collapseMini(edge) {
  if (miniGuard()) return;
  miniAnimating = true;
  miniDrag = null;
  miniCollapsed = edge;
  const exp = expandedBoundsForEdge(edge);
  const col = collapsedBoundsForEdge(edge, exp);
  // snap to collapsed (half-outside) position first, then CSS animates bar->tab
  try { miniWin.setBounds(col, false); } catch (e) {}
  try { miniWin.webContents.send('mini:collapsed', { collapsed: true, edge }); } catch (e) {}
  clearTimeout(miniAnimTimer);
  miniAnimTimer = setTimeout(() => { miniAnimating = false; }, 460);
}
function expandMini() {
  if (!miniWin || miniWin.isDestroyed() || miniAnimating) return;
  miniAnimating = true;
  const edge = miniCollapsed || 'right';
  const exp = expandedBoundsForEdge(edge);
  miniCollapsed = null;
  // snap to expanded position first, then CSS animates tab->bar
  try { miniWin.setBounds(exp, false); } catch (e) {}
  try { miniWin.webContents.send('mini:collapsed', { collapsed: false, edge }); } catch (e) {}
  clearTimeout(miniAnimTimer);
  miniAnimTimer = setTimeout(() => { miniAnimating = false; }, 460);
}
ipcMain.on('mini:dragEnd', () => {
  if (!miniWin || miniWin.isDestroyed()) { miniDrag = null; return; }
  const [wx, wy] = miniWin.getPosition();
  const [ww, wh] = miniWin.getSize();
  const d = screen.getPrimaryDisplay();
  const wa = d.workArea;
  const threshold = 24;
  const nearLeft = wx - wa.x < threshold;
  const nearRight = (wa.x + wa.width) - (wx + ww) < threshold;
  const nearTop = wy - wa.y < threshold;
  const nearBottom = (wa.y + wa.height) - (wy + wh) < threshold;
  miniDrag = null;
  if (miniAnimating) return;
  if (nearLeft || nearRight || nearTop || nearBottom) {
    const cx = wx + ww / 2, cy = wy + wh / 2;
    const edges = [];
    if (nearLeft) edges.push({ e: 'left', dist: cx - wa.x });
    if (nearRight) edges.push({ e: 'right', dist: (wa.x + wa.width) - cx });
    if (nearTop) edges.push({ e: 'top', dist: cy - wa.y });
    if (nearBottom) edges.push({ e: 'bottom', dist: (wa.y + wa.height) - cy });
    edges.sort((a, b) => a.dist - b.dist);
    collapseMini(edges[0].e);
  } else if (miniCollapsed) {
    expandMini();
  }
});
ipcMain.handle('mini:expand', async () => { if (!miniAnimating) expandMini(); return { ok: true }; });

ipcMain.handle('mini:open', async () => {
  createMiniWindow();
  return { ok: true };
});
ipcMain.handle('mini:close', async () => {
  if (miniWin && !miniWin.isDestroyed()) miniWin.close();
  miniWin = null;
  return { ok: true };
});
ipcMain.on('mini:action', (_e, action) => {
  if (mainWin && !mainWin.isDestroyed()) mainWin.webContents.send('mini:action', action);
});
ipcMain.on('mini:state', (_e, payload) => {
  if (miniWin && !miniWin.isDestroyed()) miniWin.webContents.send('player:state', payload);
});

function showMainWindow() {
  if (!mainWin || mainWin.isDestroyed()) createWindow();
  if (mainWin.isMinimized()) mainWin.restore();
  mainWin.show();
  mainWin.moveTop();
  mainWin.focus();
}

function createTray() {
  if (tray) return;
  try {
    const icon = nativeImage.createFromPath(path.join(__dirname, 'assets', 'icon-64.png'));
    if (icon.isEmpty()) throw new Error('empty');
    tray = new Tray(icon);
  } catch (e) {
    try { tray = new Tray(path.join(__dirname, 'assets', 'icon.ico')); } catch (e2) { tray = null; return; }
  }
  tray.setToolTip('Ben music');
  const menu = Menu.buildFromTemplate([
    { label: 'فتح Ben music', click: () => showMainWindow() },
    { type: 'separator' },
    { label: 'إغلاق', click: () => { isQuitting = true; app.quit(); } }
  ]);
  tray.setContextMenu(menu);
  tray.on('click', () => showMainWindow());
  tray.on('double-click', () => showMainWindow());
}

/* ================= الحساب السحابي (Google Drive) ================= */

const CLOUD_SCOPE = 'https://www.googleapis.com/auth/drive.file openid email profile';
const cloudPath = () => userFile('ben-cloud.json');
let cloud = {};
let cloudBusy = false;
let cloudProgress = {};

function cloudApplyActive() {
  const list = cloud.accounts || (cloud.accounts = []);
  let a = list.find((x) => x && x.user && (x.user.id || '') === cloud.activeId);
  if (!a) a = list[0] || null;
  cloud.activeId = a && a.user ? (a.user.id || '') : '';
  cloud.session = a;
}
function loadCloud() {
  const c = loadJson(cloudPath(), {});
  cloud = c && typeof c === 'object' ? c : {};
  if (!Array.isArray(cloud.accounts)) cloud.accounts = [];
  if (cloud.session && cloud.session.user) {
    // ترحيل جلسة واحدة قديمة إلى قائمة الحسابات
    const id = cloud.session.user.id || '';
    const i = cloud.accounts.findIndex((a) => a && a.user && (a.user.id || '') === id);
    if (i >= 0) cloud.accounts[i] = cloud.session; else cloud.accounts.push(cloud.session);
    cloud.activeId = id || cloud.activeId || '';
  }
  cloud.session = null;
  cloudApplyActive();
}
function saveCloud() {
  try {
    fs.writeFileSync(cloudPath(), JSON.stringify(cloud), { mode: 0o600 });
  } catch (e) {}
}
// معرّف تطبيق Google مدمج داخل التطبيق (يُضبط مرة واحدة عند البناء) حتى لا يراه المستخدم.
const BUILTIN_GOOGLE_CLIENT_ID = '613775420275-74g46kbn78om1d4ohcnurj9e7rm64nir.apps.googleusercontent.com';
const BUILTIN_GOOGLE_CLIENT_SECRET = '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';
function cloudClientId() {
  const saved = String(cloud.clientId || '').trim();
  const env = String(process.env.BEN_GOOGLE_CLIENT_ID || '').trim();
  return saved || env || String(BUILTIN_GOOGLE_CLIENT_ID || '').trim();
}
function cloudClientSecret() {
  const env = String(process.env.BEN_GOOGLE_CLIENT_SECRET || '').trim();
  return env || String(BUILTIN_GOOGLE_CLIENT_SECRET || '').trim();
}
function cloudStatus() {
  const s = cloud.session;
  const accounts = (cloud.accounts || [])
    .filter((a) => a && a.user && a.user.email)
    .map((a) => ({ id: a.user.id || '', email: a.user.email || '', name: a.user.name || '', active: !!s && a === s }));
  return {
    configured: !!cloudClientId(),
    user: s && s.user ? { id: s.user.id || s.user.sub || '', email: s.user.email || '', name: s.user.name || '' } : null,
    accounts,
    syncing: cloudBusy,
    progress: cloudProgress,
    lastSync: cloud.lastSync || 0,
    message: cloud.message || ''
  };
}
function sendCloud() {
  try { send('cloud:state', cloudStatus()); } catch (e) {}
}

async function googleToken(params) {
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(params).toString()
  });
  const j = await r.json().catch(() => null);
  if (!r.ok) throw new Error((j && (j.error_description || j.error)) || ('http ' + r.status));
  return j || {};
}
function decodeJwt(t) {
  try {
    const p = String(t || '').split('.')[1] || '';
    return JSON.parse(Buffer.from(p.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'));
  } catch (e) {
    return {};
  }
}
function cloudSetSession(j, makeActive) {
  if (!j || !j.access_token) return false;
  const prof = j.id_token ? decodeJwt(j.id_token) : {};
  const cur = cloud.session && cloud.session.user ? cloud.session : null;
  const id = prof.sub || (cur && cur.user.id) || cloud.activeId || '';
  if (!id) return false;
  const list = cloud.accounts || (cloud.accounts = []);
  let acc = list.find((a) => a && a.user && (a.user.id || '') === id);
  const prev = acc || cur || {};
  const next = {
    access_token: j.access_token,
    refresh_token: j.refresh_token || prev.refresh_token || '',
    expires_at: Date.now() + (Number(j.expires_in) || 3600) * 1000,
    user: {
      id,
      email: prof.email || (prev.user && prev.user.email) || '',
      name: prof.name || (prev.user && prev.user.name) || ''
    }
  };
  if (acc) Object.assign(acc, next);
  else { acc = next; list.push(acc); }
  if (makeActive !== false) cloud.activeId = id;
  cloudApplyActive();
  saveCloud();
  return true;
}
async function cloudRefresh() {
  const cid = cloudClientId();
  const rt = cloud.session && cloud.session.refresh_token;
  if (!cid || !rt) throw new Error('انتهت الجلسة، سجّل الدخول مرة أخرى');
  const j = await googleToken({ client_id: cid, client_secret: cloudClientSecret(), refresh_token: rt, grant_type: 'refresh_token' });
  if (!cloudSetSession(j)) throw new Error('تعذر تجديد الجلسة');
}
async function cloudEnsure() {
  if (!cloud.session) throw new Error('not signed in');
  if (Date.now() > (cloud.session.expires_at || 0) - 60000) await cloudRefresh();
}
async function cloudApi(pathname, opts, retry) {
  await cloudEnsure();
  const url = /^https?:/i.test(pathname) ? pathname : ('https://www.googleapis.com' + pathname);
  const r = await fetch(url, Object.assign({}, opts || {}, {
    headers: Object.assign({}, (opts && opts.headers) || {}, {
      Authorization: 'Bearer ' + cloud.session.access_token
    })
  }));
  if (r.status === 401 && retry !== false && cloud.session.refresh_token) {
    try { if (r.body) r.body.cancel(); } catch (e) {}
    await cloudRefresh();
    return cloudApi(pathname, opts, false);
  }
  return r;
}
async function driveErr(r) {
  try {
    const t = await r.text();
    try {
      const j = JSON.parse(t);
      return (j.error && (j.error.message || j.error.status)) || ('http ' + r.status);
    } catch (e) {
      return ('http ' + r.status + ' ' + t.slice(0, 120));
    }
  } catch (e) {
    return 'http ' + r.status;
  }
}
async function driveFindFolder() {
  const q = "name = 'Ben music' and mimeType = 'application/vnd.google-apps.folder' and trashed = false";
  const r = await cloudApi('/drive/v3/files?' + new URLSearchParams({ q, fields: 'files(id,name)', pageSize: '10' }));
  if (!r.ok) throw new Error(await driveErr(r));
  const j = await r.json().catch(() => ({}));
  const f = (j.files || [])[0];
  if (f && f.id) return f.id;
  const c = await cloudApi('/drive/v3/files?fields=id', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Ben music', mimeType: 'application/vnd.google-apps.folder' })
  });
  if (!c.ok) throw new Error(await driveErr(c));
  const cj = await c.json();
  return cj.id;
}
async function driveList(folderId) {
  const out = [];
  let pageToken = '';
  do {
    const params = {
      q: "'" + folderId + "' in parents and trashed = false",
      fields: 'nextPageToken,files(id,name,size,mimeType)',
      pageSize: '1000'
    };
    if (pageToken) params.pageToken = pageToken;
    const r = await cloudApi('/drive/v3/files?' + new URLSearchParams(params));
    if (!r.ok) throw new Error(await driveErr(r));
    const j = await r.json().catch(() => ({}));
    for (const f of (j.files || [])) out.push(f);
    pageToken = j.nextPageToken || '';
  } while (pageToken);
  return out;
}
async function driveUpload(name, buf, mime, folderId, existingId) {
  if (existingId) {
    const r = await cloudApi('/upload/drive/v3/files/' + encodeURIComponent(existingId) + '?uploadType=media', {
      method: 'PATCH',
      headers: { 'Content-Type': mime },
      body: buf
    });
    if (!r.ok) throw new Error(await driveErr(r));
    return (await r.json().catch(() => ({}))).id || existingId;
  }
  const boundary = 'benmusic' + crypto.randomBytes(8).toString('hex');
  const meta = JSON.stringify({ name, parents: [folderId] });
  const body = Buffer.concat([
    Buffer.from('--' + boundary + '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n' + meta + '\r\n--' + boundary + '\r\nContent-Type: ' + mime + '\r\n\r\n'),
    buf,
    Buffer.from('\r\n--' + boundary + '--\r\n')
  ]);
  const r = await cloudApi('/upload/drive/v3/files?uploadType=multipart&fields=id', {
    method: 'POST',
    headers: { 'Content-Type': 'multipart/related; boundary=' + boundary },
    body
  });
  if (!r.ok) throw new Error(await driveErr(r));
  return (await r.json().catch(() => ({}))).id;
}
async function driveDownload(id) {
  const r = await cloudApi('/drive/v3/files/' + encodeURIComponent(id) + '?alt=media');
  if (!r.ok) throw new Error(await driveErr(r));
  return Buffer.from(await r.arrayBuffer());
}
async function driveDeleteByName(name) {
  if (!cloud.session) return 0;
  const key = path.basename(String(name || '')).toLowerCase();
  if (!key) return 0;
  const folderId = await driveFindFolder();
  const files = await driveList(folderId);
  let n = 0;
  for (const f of files) {
    if (String(f.name || '').toLowerCase() !== key) continue;
    const r = await cloudApi('/drive/v3/files/' + encodeURIComponent(f.id), { method: 'DELETE' });
    if (r.ok || r.status === 404) n++;
  }
  return n;
}
// عند حذف أغنية محليًا: سجّلها كمحذوفة واحذف نسخة Google Drive حتى لا تعود.
function markCloudDeleted(file) {
  const key = path.basename(String(file || '')).toLowerCase();
  if (!key) return;
  if (!Array.isArray(state.cloudDeleted)) state.cloudDeleted = [];
  if (!state.cloudDeleted.includes(key)) {
    state.cloudDeleted.push(key);
    writeState();
  }
  if (cloud.session) {
    driveDeleteByName(key).then((n) => diagLog('drive deleted ' + key + ' n=' + n)).catch((e) => diagLog('drive delete err ' + key + ' ' + String((e && e.message) || e)));
  }
}

async function cloudSync() {
  if (cloudBusy) return { ok: false, error: 'busy' };
  if (!cloud.session) return { ok: false, error: 'not signed in' };
  cloudBusy = true;
  cloud.message = '';
  cloudProgress = { phase: 'بدء المزامنة', done: 0, total: 0 };
  sendCloud();
  let uploaded = 0, downloaded = 0;
  try {
    await cloudEnsure();
    const folderId = await driveFindFolder();
    const remoteFiles = await driveList(folderId);
    const byName = new Map();
    for (const f of remoteFiles) {
      if (f && f.name && f.mimeType !== 'application/vnd.google-apps.folder') {
        byName.set(String(f.name).toLowerCase(), { id: f.id, size: Number(f.size) || 0 });
      }
    }
    const local = (tracks || []).filter((t) => t && t.path && fs.existsSync(t.path));
    const localNames = new Set(local.map((t) => path.basename(t.path).toLowerCase()));
    const deletedNames = new Set((Array.isArray(state.cloudDeleted) ? state.cloudDeleted : []).map((s) => String(s).toLowerCase()));

    for (let i = 0; i < local.length; i++) {
      const t = local[i];
      const name = path.basename(t.path);
      const key = name.toLowerCase();
      if (deletedNames.has(key)) {
        // عاد الملف محليًا (تنزيل جديد بنفس الاسم): أزل علامة الحذف واسمح برفعه.
        state.cloudDeleted = (state.cloudDeleted || []).filter((s) => String(s).toLowerCase() !== key);
        deletedNames.delete(key);
        writeState();
      }
      let size = 0;
      try { size = fs.statSync(t.path).size; } catch (e) {}
      const prev = byName.get(key);
      if (prev && Number(prev.size) === size) continue;
      cloudProgress = { phase: 'رفع الأغاني', done: i, total: local.length, file: name };
      sendCloud();
      try {
        const buf = await fsp.readFile(t.path);
        const ext = path.extname(name).toLowerCase();
        const ct = ext === '.mp3' ? 'audio/mpeg' : (ext === '.m4a' || ext === '.mp4') ? 'audio/mp4' : ext === '.wav' ? 'audio/wav' : ext === '.flac' ? 'audio/flac' : (ext === '.ogg' || ext === '.oga' || ext === '.opus') ? 'audio/ogg' : 'application/octet-stream';
        const id = await driveUpload(name, buf, ct, folderId, prev ? prev.id : null);
        byName.set(key, { id, size });
        uploaded++;
      } catch (e) {
        cloud.message = 'تعذر رفع ' + name;
      }
    }

    const dir = path.join(app.getPath('music'), 'Ben music');
    const remoteAudio = remoteFiles.filter((f) => f && f.name && f.mimeType !== 'application/vnd.google-apps.folder');
    if (remoteAudio.some((f) => !localNames.has(String(f.name).toLowerCase()))) {
      try { await fsp.mkdir(dir, { recursive: true }); } catch (e) {}
    }
    for (let i = 0; i < remoteAudio.length; i++) {
      const f = remoteAudio[i];
      const name = path.basename(String(f.name));
      if (!name) continue;
      const key = name.toLowerCase();
      if (localNames.has(key)) continue;
      // محذوفة بأمر المستخدم: لا تُنزَّل مرة أخرى (حتى لو حُذفت أثناء المزامنة).
      if (deletedNames.has(key)) continue;
      if ((state.cloudDeleted || []).some((s) => String(s).toLowerCase() === key)) continue;
      const dest = path.join(dir, name);
      let localSize = -1;
      try { localSize = fs.statSync(dest).size; } catch (e) {}
      const remoteSize = Number(f.size) || 0;
      if (localSize === remoteSize && localSize >= 0) { localNames.add(key); continue; }
      cloudProgress = { phase: 'تنزيل الأغاني', done: i, total: remoteAudio.length, file: name };
      sendCloud();
      try {
        const buf = await driveDownload(f.id);
        await fsp.writeFile(dest, buf);
        localNames.add(key);
        downloaded++;
      } catch (e) {
        cloud.message = 'تعذر تنزيل ' + name;
      }
    }

    if (downloaded > 0) {
      const norm = path.resolve(dir);
      if (!state.folders.some((f) => path.resolve(f).toLowerCase() === norm.toLowerCase())) {
        state.folders.push(norm);
        writeState();
      }
      try { await scanAll(); } catch (e) {}
    }
    cloud.lastSync = Date.now();
    cloudProgress = {};
    cloudBusy = false;
    saveCloud();
    sendCloud();
    return { ok: true, uploaded, downloaded, message: cloud.message };
  } catch (e) {
    cloudBusy = false;
    cloudProgress = {};
    cloud.message = String((e && e.message) || e);
    saveCloud();
    sendCloud();
    return { ok: false, error: cloud.message };
  }
}

ipcMain.handle('cloud:status', async () => cloudStatus());
ipcMain.handle('cloud:signin', async () => {
  const cid = cloudClientId();
  if (cid && !/\.apps\.googleusercontent\.com$/i.test(cid)) return { ok: false, error: 'معرّف العميل غير صحيح' };
  if (!cid) return { ok: false, error: 'تسجيل الدخول بحساب Google غير مهيأ في هذا الإصدار' };
  const verifier = crypto.randomBytes(48).toString('base64url');
  const challenge = crypto.createHash('sha256').update(verifier).digest('base64url');
  const state = crypto.randomBytes(16).toString('hex');
  return await new Promise((resolve) => {
    let done = false;
    let redirectUri = '';
    const srv = http.createServer(async (req, res) => {
      try {
        const u = new URL(req.url || '/', 'http://127.0.0.1');
        if (u.pathname !== '/callback') { res.writeHead(404); res.end(); return; }
        const err = u.searchParams.get('error');
        const code = u.searchParams.get('code');
        const st = u.searchParams.get('state');
        const page = (msg) => {
          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end('<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><title>Ben music</title></head><body style="font-family:Segoe UI,Arial;background:#0d0d0f;color:#fff;display:grid;place-items:center;height:100vh;margin:0"><div style="text-align:center;max-width:420px;padding:24px"><div style="width:64px;height:64px;margin:0 auto 18px;border-radius:18px;background:linear-gradient(135deg,#ff7a2e,#e83636);display:grid;place-items:center;font-size:30px">♪</div><h2 style="margin:0 0 8px">' + msg + '</h2><p style="color:#aaa;margin:0">Ben music</p></div></body></html>');
        };
        if (err) { page('تم إلغاء تسجيل الدخول'); finish({ ok: false, error: 'تم إلغاء تسجيل الدخول' }); return; }
        if (!code || st !== state) { page('طلب غير صالح'); finish({ ok: false, error: 'طلب غير صالح' }); return; }
        page('تم تسجيل الدخول بنجاح');
        try {
          const j = await googleToken({ code, client_id: cid, client_secret: cloudClientSecret(), code_verifier: verifier, redirect_uri: redirectUri, grant_type: 'authorization_code' });
          cloudSetSession(j, true);
          finish({ ok: true, status: cloudStatus() });
        } catch (e) {
          finish({ ok: false, error: String((e && e.message) || e) });
        }
      } catch (e) {
        try { res.writeHead(500); res.end(); } catch (_) {}
        finish({ ok: false, error: String((e && e.message) || e) });
      }
    });
    const finish = (result) => {
      if (done) return;
      done = true;
      try { srv.close(); } catch (e) {}
      if (result && result.ok) cloudSync();
      resolve(result);
    };
    srv.on('error', (e) => finish({ ok: false, error: String((e && e.message) || e) }));
    srv.listen(0, '127.0.0.1', () => {
      const port = srv.address().port;
      redirectUri = 'http://127.0.0.1:' + port + '/callback';
      const params = new URLSearchParams({
        client_id: cid,
        redirect_uri: redirectUri,
        response_type: 'code',
        scope: CLOUD_SCOPE,
        access_type: 'offline',
        prompt: 'consent',
        state,
        code_challenge: challenge,
        code_challenge_method: 'S256'
      });
      const authUrl = 'https://accounts.google.com/o/oauth2/v2/auth?' + params.toString();
      try { shell.openExternal(authUrl); } catch (e) { finish({ ok: false, error: 'تعذر فتح المتصفح' }); }
      setTimeout(() => finish({ ok: false, error: 'انتهت مهلة تسجيل الدخول' }), 180000);
    });
  });
});
ipcMain.handle('cloud:signout', async () => {
  const cur = cloud.session;
  try {
    if (cur) {
      const tok = cur.refresh_token || cur.access_token;
      if (tok) fetch('https://oauth2.googleapis.com/revoke?token=' + encodeURIComponent(tok), { method: 'POST' }).catch(() => {});
    }
  } catch (e) {}
  if (cur) cloud.accounts = (cloud.accounts || []).filter((a) => a !== cur);
  cloud.activeId = '';
  cloud.message = '';
  cloudApplyActive();
  saveCloud();
  sendCloud();
  return { ok: true, status: cloudStatus() };
});
ipcMain.handle('cloud:switch', async (_e, payload) => {
  const id = String((payload && payload.accountId) || '').trim();
  const acc = (cloud.accounts || []).find((a) => a && a.user && (a.user.id || '') === id);
  if (!acc) return { ok: false, error: 'الحساب غير موجود' };
  cloud.activeId = id;
  cloud.message = '';
  cloud.lastSync = 0;
  cloudApplyActive();
  saveCloud();
  sendCloud();
  cloudSync();
  return { ok: true, status: cloudStatus() };
});
ipcMain.handle('cloud:sync', async () => cloudSync());

// تحديثات التطبيق (auto-update)
ipcMain.handle('update:check', async () => {
  if (!autoUpdater) return { ok: false, reason: 'no-updater' };
  try {
    const r = await autoUpdater.checkForUpdates();
    return { ok: true, updateInfo: r && r.updateInfo };
  } catch (e) {
    return { ok: false, reason: String((e && e.message) || e) };
  }
});
ipcMain.handle('update:install', async () => {
  if (!autoUpdater) return { ok: false, reason: 'no-updater' };
  try { autoUpdater.quitAndInstall(); return { ok: true }; }
  catch (e) { return { ok: false, reason: String((e && e.message) || e) }; }
});
ipcMain.handle('app:info', async () => ({ version: app.getVersion(), name: app.getName() }));

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    showMainWindow();
  });

  app.whenReady().then(async () => {
    try { app.setAppUserModelId('com.ben.music'); } catch (e) {}
    // ترحيل بيانات الإصدار السابق (DDMusic PC -> Ben music) للحفاظ على الإعدادات والأغلفة
    try {
      const oldData = path.join(app.getPath('appData'), 'DDMusic PC');
      const newData = app.getPath('userData');
      if (oldData !== newData && fs.existsSync(oldData) && !fs.existsSync(newData)) {
        fs.renameSync(oldData, newData);
      }
    } catch (e) {}
    loadState();
    loadCache();
    loadCloud();

    // أول تشغيل: أضف مجلد الموسيقى في النظام إن وجد
    if (state._init) {
      delete state._init;
      const music = app.getPath('music');
      try {
        if (music && fs.existsSync(music)) state.folders.push(music);
      } catch {}
      writeState();
    }
    // مجلد التنزيلات يبقى دائمًا ضمن مجلدات المكتبة.
    try {
      const dl = path.join(app.getPath('music'), 'Ben music');
      if (fs.existsSync(dl) && !state.folders.some((f) => path.resolve(f).toLowerCase() === path.resolve(dl).toLowerCase())) {
        state.folders.push(dl);
        writeState();
      }
    } catch {}

    await startYtProxy();
    try {
      protocol.handle('benmedia', async (request) => {
        const cors = {
          'access-control-allow-origin': '*',
          'access-control-expose-headers': 'Content-Range, Content-Length, Accept-Ranges',
          'cache-control': 'no-store'
        };
        try {
          const u = new URL(request.url);
          const parts = u.pathname.split('/').filter(Boolean);
          const id = (u.hostname === 'yt' ? parts[0] : parts[1]) || parts[0] || '';
          if (!/^[A-Za-z0-9_-]{6,20}$/.test(id)) return new Response('bad id', { status: 400, headers: cors });
          const extra = {};
          const range = request.headers.get('range');
          if (range) extra.range = range;
          const r = await ytFetch(id, extra);
          const out = Object.assign({}, cors, {
            'content-type': r.headers.get('content-type') || 'audio/mp4',
            'accept-ranges': 'bytes'
          });
          const cl = r.headers.get('content-length'); if (cl) out['content-length'] = cl;
          const cr = r.headers.get('content-range'); if (cr) out['content-range'] = cr;
          return new Response(r.body, { status: r.status, headers: out });
        } catch (e) {
          return new Response('stream error', { status: 502, headers: cors });
        }
      });
    } catch (e) {}
    createWindow();
    scanAll();
    createTray();
    // تحقق من التحديثات بعد تشغيل التطبيق (تأخير بسيط)
    setTimeout(() => {
      if (autoUpdater) {
        try { autoUpdater.checkForUpdates().catch(() => {}); } catch (e) {}
      }
    }, 8000);
    setTimeout(() => { if (cloud.session) cloudSync(); }, 5000);
    setInterval(() => { if (cloud.session && !cloudBusy) cloudSync(); }, 10 * 60 * 1000);
  });

  app.on('before-quit', () => {
    isQuitting = true;
    try { writeState(); } catch (e) {}
  });

  app.on('activate', () => {
    if (!mainWin || mainWin.isDestroyed()) createWindow();
    else showMainWindow();
  });

  app.on('window-all-closed', () => {
    // Keep app running in background (tray).
    writeState();
  });
}
