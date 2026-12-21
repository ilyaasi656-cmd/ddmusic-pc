(() => {
  'use strict';
  const api = window.api;
  const $ = (s) => document.querySelector(s);
  const playIcon = '<svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg>';
  const pauseIcon = '<svg viewBox="0 0 24 24"><path d="M6 5h4v14H6zM14 5h4v14h-4z"/></svg>';
  let playing = false;

  function artHtml(t) {
    if (t && t.cover) return `<img src="${t.cover}" alt="" />`;
    return `<span style="display:grid;place-items:center;width:100%;height:100%;color:#9a9aa4;">♪</span>`;
  }

  function update(p) {
    if (!p) return;
    playing = !!p.playing;
    $('#title').textContent = p.title || 'Ben music Mini';
    $('#sub').textContent = p.artist ? (p.artist + (p.album ? ' · ' + p.album : '')) : '—';
    $('#art').innerHTML = p.cover ? `<img src="${p.cover}" alt="" />` : artHtml();
    $('#playBtn').innerHTML = playing ? pauseIcon : playIcon;
  }

  $('#playBtn').addEventListener('click', () => api.miniAction('togglePlay'));
  $('#prevBtn').addEventListener('click', () => api.miniAction('prevTrack'));
  $('#nextBtn').addEventListener('click', () => api.miniAction('nextTrack'));
  $('#closeBtn').addEventListener('click', () => api.closeMini());

  const bar = document.querySelector('.bar');
  let dragging = false;
  if (bar) {
    bar.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return;
      if (e.target.closest('button')) return;
      dragging = true;
      api.miniDragStart(e.screenX, e.screenY);
      e.preventDefault();
    });
    document.addEventListener('mousemove', (e) => {
      if (!dragging) return;
      api.miniDragMove(e.screenX, e.screenY);
    });
    document.addEventListener('mouseup', () => {
      if (dragging) { dragging = false; api.miniDragEnd(); }
    });
  }

  api.onPlayerState((p) => update(p));
  // request initial
})();