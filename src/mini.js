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

  let lastAct = 0;
  function act(a) {
    const now = Date.now();
    if (now - lastAct < 300) return;
    lastAct = now;
    try { api.miniAction(a); } catch (e) {}
  }
  function bindBtn(id, a) {
    const el = $(id);
    if (!el) return;
    el.addEventListener('mousedown', (e) => { e.stopPropagation(); });
    el.addEventListener('click', (e) => { e.stopPropagation(); e.preventDefault(); act(a); });
  }
  bindBtn('#playBtn', 'togglePlay');
  bindBtn('#prevBtn', 'prevTrack');
  bindBtn('#nextBtn', 'nextTrack');
  bindBtn('#shuffleBtn', 'toggleShuffle');
  bindBtn('#repeatBtn', 'toggleRepeat');
  const cb = $('#closeBtn');
  if (cb) { cb.addEventListener('mousedown', (e) => e.stopPropagation()); cb.addEventListener('click', (e) => { e.stopPropagation(); e.preventDefault(); try { api.closeMini(); } catch (x) {} }); }

  const bar = document.querySelector('.bar');
  const dockIcon = document.getElementById('tabIcon');
  let dragging = false;
  let moved = false;
  let dragStarted = false;
  let justDragged = false;
  function startDrag(e) {
    if (e.button !== 0) return;
    if (e.target.closest('button') && e.target !== dockIcon) return;
    dragging = true;
    moved = false;
    dragStarted = false;
    // when collapsed, don't start main drag until actually moving (allow click to expand)
    if (!collapsed) {
      dragStarted = true;
      api.miniDragStart(e.screenX, e.screenY);
    }
    e.preventDefault();
  }
  function onMove(e) {
    if (!dragging) return;
    moved = true;
    if (!dragStarted) {
      dragStarted = true;
      api.miniDragStart(e.screenX, e.screenY);
    }
    api.miniDragMove(e.screenX, e.screenY);
  }
  function onUp() {
    if (!dragging) return;
    dragging = false;
    if (dragStarted) {
      api.miniDragEnd();
      justDragged = true;
      setTimeout(() => { justDragged = false; }, 150);
    }
    dragStarted = false;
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
  let lastToggle = 0;
  function setCollapsed(v, edge) {
    collapsed = !!v;
    lastToggle = Date.now();
    document.body.classList.toggle('collapsed', collapsed);
    ['edge-left','edge-right','edge-top','edge-bottom'].forEach((c) => document.body.classList.remove(c));
    if (edge) document.body.classList.add('edge-' + edge);
  }
  try { api.onMiniCollapsed((d) => setCollapsed(d && d.collapsed, d && d.edge)); } catch (e) {}
  // click collapsed tab -> expand (animated in main); guarded against drag/animation
  document.addEventListener('click', (e) => {
    if (!collapsed || justDragged) return;
    if (Date.now() - lastToggle < 480) return;
    try { api.miniExpand(); } catch (err) {}
  }, true);

  api.onPlayerState((p) => update(p));
  // request initial state
  try { api.miniAction('requestState'); } catch (e) {}
})();