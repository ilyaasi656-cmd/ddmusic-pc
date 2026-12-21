// Ben music — الجسر الآمن بين الواجهة والنظام.

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  init: () => ipcRenderer.invoke('app:init'),
  info: () => ipcRenderer.invoke('app:info'),
  addFolders: () => ipcRenderer.invoke('folders:add'),
  removeFolder: (folder) => ipcRenderer.invoke('folders:remove', folder),
  rescan: () => ipcRenderer.invoke('library:scan'),
  saveState: (next) => ipcRenderer.invoke('state:save', next),
  reveal: (file) => ipcRenderer.invoke('track:reveal', file),
  trash: (file) => ipcRenderer.invoke('track:trash', file),
  clearLibrary: () => ipcRenderer.invoke('library:clear'),
  pickCover: () => ipcRenderer.invoke('track:pickCover'),
  readFile: (file) => ipcRenderer.invoke('file:read', file),
  saveEdited: (data, name) => ipcRenderer.invoke('audio:save', { data, name }),
  onProgress: (cb) => ipcRenderer.on('scan:progress', (_e, d) => cb(d)),
  onLibrary: (cb) => ipcRenderer.on('library:updated', (_e, d) => cb(d)),
  lyricsFetch: (payload) => ipcRenderer.invoke('lyrics:fetch', payload),
  onlineSearch: (q) => ipcRenderer.invoke('online:search', q),
  ytmSearch: (q) => ipcRenderer.invoke('ytm:search', q),
  audiusSearch: (q) => ipcRenderer.invoke('audius:search', q),
  downloadTrack: (payload) => ipcRenderer.invoke('track:download', payload),
  diagLog: (msg) => ipcRenderer.invoke('diag:log', msg),
  openMini: () => ipcRenderer.invoke('mini:open'),
  closeMini: () => ipcRenderer.invoke('mini:close'),
  miniAction: (action) => ipcRenderer.invoke('mini:action', action),
  miniDragStart: (x, y) => ipcRenderer.send('mini:dragStart', x, y),
  miniDragMove: (x, y) => ipcRenderer.send('mini:dragMove', x, y),
  miniDragEnd: () => ipcRenderer.send('mini:dragEnd'),
  sendMiniState: (payload) => ipcRenderer.invoke('mini:state', payload),
  onMiniAction: (cb) => ipcRenderer.on('mini:action', (_e, d) => cb(d)),
  onPlayerState: (cb) => ipcRenderer.on('player:state', (_e, d) => cb(d))
});
