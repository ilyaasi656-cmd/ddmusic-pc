(() => {
  'use strict';
  const api = window.api;
  const $ = (s) => document.querySelector(s);
  const playIcon = '<svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg>';
  const pauseIcon = '<svg viewBox="0 0 24 24"><path d="M6 5h4v14H6zM14 5h4v14h-4z"/></svg>';
  const repeat1Icon = '<svg viewBox="0 0 24 24"><path d="M7 7h10v3l4-4-4-4v3H5v6h2V7zm10 10H7v-3l-4 4 4 4v-3h12v-6h-2v4zm-4-2V9h-1l-2 1v1h1.5v4H13z"/></svg>';
  let playing = false;
  let shuffle = false;
  let repeat = 'off';

  function artHtml() {
    return `<span style="display:grid;place-items:center;width:100%;height:100%;color:#9a9aa4;">♪</span>`;
  }

  function update(p) {
    if (!p) return;
    playing = !!p.playing;
    shuffle = !!p.shuffle;
    repeat = p.repeat || 'off';
    $('#title').textContent = p.title || 'Ben music Mini';
    $('#sub').textContent = p.artist ? (p.artist + (p.album ? ' · ' + p.album : '')) : '—';
    $('#art').innerHTML = p.cover ? `<img src="${p.cover}" alt="" />` : artHtml();
    $('#playBtn').innerHTML = playing ? pauseIcon : playIcon;
    const sb = $('#shuffleBtn');
    if (sb) sb.classList.toggle('is-on', shuffle);
    const rb = $('#repeatBtn');
    if (rb) {
      rb.innerHTML = repeat === 'one' ? repeat1Icon : '<svg viewBox="0 0 24 24"><path d="M7 7h10v3l4-4-4-4v3H5v6h2V7zm10 10H7v-3l-4 4 4 4v-3h12v-6h-2v4z"/></svg>';
      rb.classList.toggle('is-on', repeat !== 'off');
    }
  }

  $('#playBtn').addEventListener('click', () => api.miniAction('togglePlay'));
  $('#prevBtn').addEventListener('click', () => api.miniAction('prevTrack'));
  $('#nextBtn').addEventListener('click', () => api.miniAction('nextTrack'));
  $('#shuffleBtn').addEventListener('click', () => api.miniAction('toggleShuffle'));
  $('#repeatBtn').addEventListener('click', () => api.miniAction('toggleRepeat'));
  $('#closeBtn').addEventListener('click', () => api.closeMini());

  const bar = document.querySelector('.bar');
  const dockIcon = document.getElementById('tabIcon');
  let dragging = false;
  let moved = false;
  let justDragged = false;
  function startDrag(e) {
    if (e.button !== 0) return;
    if (e.target.closest('button') && e.target !== dockIcon) return;
    dragging = true;
    moved = false;
    api.miniDragStart(e.screenX, e.screenY);
    e.preventDefault();
  }
  function onMove(e) {
    if (!dragging) return;
    moved = true;
    api.miniDragMove(e.screenX, e.screenY);
  }
  function onUp() {
    if (!dragging) return;
    dragging = false;
    api.miniDragEnd();
    if (moved) {
      justDragged = true;
      setTimeout(() => { justDragged = false; }, 150);
    }
  }
  if (bar) {
    bar.addEventListener('mousedown', startDrag);
  }
  if (dockIcon) {
    dockIcon.addEventListener('mousedown', startDrag);
  }
  document.addEventListener('mousemove', onMove);
  document.addEventListener('mouseup', onUp);

  let collapsed = false;
  function setCollapsed(v, edge) {
    collapsed = !!v;
    document.body.classList.toggle('collapsed', collapsed);
    ['edge-left','edge-right','edge-top','edge-bottom'].forEach((c) => document.body.classList.remove(c));
    if (collapsed && edge) document.body.classList.add('edge-' + edge);
  }
  try { api.onMiniCollapsed((d) => setCollapsed(d && d.collapsed, d && d.edge)); } catch (e) {}
  // click collapsed tab -> expand (animated in main)
  document.addEventListener('click', (e) => {
    if (!collapsed || justDragged) return;
    try { api.miniExpand(); } catch (err) {}
  }, true);

  api.onPlayerState((p) => update(p));
  // request initial state
  try { api.miniAction('requestState'); } catch (e) {}
})();