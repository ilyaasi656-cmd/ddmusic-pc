// Ben music — الواجهة: المكتبة، قوائم التشغيل، والمشغل.
(() => {
  'use strict';

  const $ = (s, r = document) => r.querySelector(s);
  const api = window.api;
  const audio = $('#audio');
  const L = (s) => window.I18N.t(s);
  const LF = (s, vars) => window.I18N.tf(s, vars);

  /* ================= الخلفية بألوان الغلاف ================= */

  const AMB = { key: null, canvas: null };
  const AMB_DEFAULT = ['255 122 46', '232 54 54', '130 66 190'];

  function applyAmbient(cols) {
    const root = document.documentElement.style;
    root.setProperty('--amb1', cols[0]);
    root.setProperty('--amb2', cols[1]);
    root.setProperty('--amb3', cols[2]);
  }

  function setAmbient(cover) {
    cover = cover || '';
    if (AMB.key === cover) return;
    AMB.key = cover;
    if (!cover) {
      applyAmbient(AMB_DEFAULT);
      return;
    }
    const img = new Image();
    img.onload = () => {
      try {
        if (AMB.key !== cover) return;
        if (!AMB.canvas) AMB.canvas = document.createElement('canvas');
        const n = 32;
        AMB.canvas.width = n;
        AMB.canvas.height = n;
        const cx = AMB.canvas.getContext('2d', { willReadFrequently: true });
        cx.drawImage(img, 0, 0, n, n);
        const d = cx.getImageData(0, 0, n, n).data;
        const buckets = new Map();
        for (let i = 0; i < d.length; i += 4) {
          const r = d[i], g = d[i + 1], b = d[i + 2];
          const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
          if (mx < 26) continue;
          const sat = mx ? (mx - mn) / mx : 0;
          const lum = (mx + mn) / 510;
          let h = 0;
          if (mx !== mn) {
            if (mx === r) h = ((g - b) / (mx - mn)) % 6;
            else if (mx === g) h = (b - r) / (mx - mn) + 2;
            else h = (r - g) / (mx - mn) + 4;
            h = (h * 60 + 360) % 360;
          }
          const w = (0.3 + sat * 1.8) * (0.35 + lum);
          const bin = Math.floor(h / 22) % 16;
          let bb = buckets.get(bin);
          if (!bb) { bb = { w: 0, r: 0, g: 0, b: 0 }; buckets.set(bin, bb); }
          bb.w += w; bb.r += r * w; bb.g += g * w; bb.b += b * w;
        }
        const cols = Array.from(buckets.values())
          .map((bb) => ({ w: bb.w, c: [Math.round(bb.r / bb.w), Math.round(bb.g / bb.w), Math.round(bb.b / bb.w)] }))
          .sort((a, b) => b.w - a.w);
        const pick = [];
        const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
        for (const x of cols) {
          if (pick.every((p) => dist(p, x.c) > 70)) pick.push(x.c);
          if (pick.length >= 3) break;
        }
        while (pick.length < 3) pick.push(pick.length ? pick[0] : [255, 122, 46]);
        const boost = (c, f) => c.map((v) => Math.min(255, Math.round(v * f))).join(' ');
        const out = [boost(pick[0], 1.3), boost(pick[1], 1.2), boost(pick[2], 1.25)];
        if (AMB.key === cover) applyAmbient(out);
      } catch (e) {
        if (AMB.key === cover) applyAmbient(AMB_DEFAULT);
      }
    };
    img.onerror = () => {
      if (AMB.key === cover) applyAmbient(AMB_DEFAULT);
    };
    img.src = cover;
  }

  /* ================= الأيقونات ================= */

  const P = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
  const ICON = {
    play: P('M8 5v14l11-7z'),
    download: P('M5 20h14v-2H5v2zM19 9h-4V3H9v6H5l7 7 7-7z'),
    pause: P('M6 5h4v14H6zM14 5h4v14h-4z'),
    next: P('M6 5l8.5 7L6 19zM16 5h2.5v14H16z'),
    prev: P('M18 5l-8.5 7L18 19zM5.5 5H8v14H5.5z'),
    shuffle: P('M10.59 9.17L5.41 4 4 5.41l5.17 5.17 1.42-1.41zM14.5 4l2.04 2.04L4 18.59 5.41 20 17.96 7.46 20 9.5V4h-5.5zm.33 9.41l-1.41 1.41 3.13 3.13L14.5 20H20v-5.5l-2.04 2.04-3.13-3.13z'),
    repeat: P('M7 7h10v3l4-4-4-4v3H5v6h2V7zm10 10H7v-3l-4 4 4 4v-3h12v-6h-2v4z'),
    repeat1: P('M7 7h10v3l4-4-4-4v3H5v6h2V7zm10 10H7v-3l-4 4 4 4v-3h12v-6h-2v4zm-4-2V9h-1l-2 1v1h1.5v4H13z'),
    search: P('M15.5 14h-.79l-.28-.27A6.47 6.47 0 0016 9.5 6.5 6.5 0 109.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14z'),
    gear: P('M19.14 12.94c.04-.3.06-.61.06-.94s-.02-.64-.07-.94l2.03-1.58a.49.49 0 00.12-.61l-1.92-3.32a.49.49 0 00-.59-.22l-2.39.96a7.03 7.03 0 00-1.62-.94l-.36-2.54a.48.48 0 00-.48-.41h-3.84a.48.48 0 00-.47.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96a.49.49 0 00-.59.22L2.74 8.87a.48.48 0 00.12.61l2.03 1.58c-.05.3-.09.63-.09.94s.02.64.07.94l-2.03 1.58a.49.49 0 00-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32c.12-.22.07-.47-.12-.61l-2.01-1.58zM12 15.6A3.6 3.6 0 1112 8.4a3.6 3.6 0 010 7.2z'),
    folder: P('M10 4H4a2 2 0 00-2 2v12a2 2 0 002 2h16a2 2 0 002-2V8a2 2 0 00-2-2h-8l-2-2z'),
    more: P('M6 10a2 2 0 100 4 2 2 0 000-4zm6 0a2 2 0 100 4 2 2 0 000-4zm6 0a2 2 0 100 4 2 2 0 000-4z'),
    plus: P('M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z'),
    scan: P('M17.65 6.35A7.95 7.95 0 0012 4a8 8 0 108 8h-2a6 6 0 11-1.76-4.24L13 11h7V4l-2.35 2.35z'),
    warn: P('M1 21h22L12 2 1 21zm12-3h-2v-2h2v2zm0-4h-2v-4h2v4z'),
    note: P('M12 3v10.55A4 4 0 1014 17V7h4V3h-6z'),
    heart: P('M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z'),
    queue: P('M15 6H3v2h12V6zm0 4H3v2h12v-2zM3 16h8v-2H3v2zM17 6v8.18c-.31-.11-.65-.18-1-.18a3 3 0 100 6 3 3 0 003-3V8h3V6h-5z'),
    clock: P('M11.99 2C6.47 2 2 6.48 2 12s4.47 10 9.99 10C17.52 22 22 17.52 22 12S17.52 2 11.99 2zM12 20c-4.42 0-8-3.58-8-8s3.58-8 8-8 8 3.58 8 8-3.58 8-8 8zm.5-13H11v6l5.25 3.15.75-1.23-4.5-2.67z'),
    chev: P('M15.41 7.41L14 6l-6 6 6 6 1.41-1.41L10.83 12z'),
    close: P('M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z'),
    trash: P('M6 19a2 2 0 002 2h8a2 2 0 002-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z'),
    vol: P('M3 9v6h4l5 5V4L7 9H3zm13.5 3A4.5 4.5 0 0014 7.97v8.05c1.48-.73 2.5-2.25 2.5-4.02zM14 3.23v2.06c2.89.86 5 3.54 5 6.71s-2.11 5.85-5 6.71v2.06c4.01-.91 7-4.49 7-8.77s-2.99-7.86-7-8.77z'),
    volOff: P('M16.5 12A4.5 4.5 0 0014 7.97v2.21l2.45 2.45c.03-.2.05-.41.05-.63zm2.5 0c0 .94-.2 1.82-.54 2.64l1.51 1.51A8.8 8.8 0 0021 12c0-4.28-2.99-7.86-7-8.77v2.06c2.89.86 5 3.54 5 6.71zM4.27 3L3 4.27 7.73 9H3v6h4l5 5v-6.73l4.25 4.25c-.67.52-1.42.93-2.25 1.18v2.06a8.99 8.99 0 003.69-1.81L19.73 21 21 19.73l-9-9L4.27 3zM12 4L9.91 6.09 12 8.18V4z'),
    sort: P('M3 18h6v-2H3v2zM3 6v2h18V6H3zm0 7h12v-2H3v2z'),
    person: P('M12 12a4 4 0 100-8 4 4 0 000 8zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z'),
    cloud: P('M19.35 10.04A7.49 7.49 0 0012 4C9.11 4 6.6 5.64 5.35 8.04A5.994 5.994 0 000 14c0 3.31 2.69 6 6 6h13c2.76 0 5-2.24 5-5 0-2.64-2.05-4.78-4.65-4.96z'),
    album: P('M12 14a2 2 0 100-4 2 2 0 000 4zm0-12a10 10 0 100 20 10 10 0 000-20zm0 18a8 8 0 110-16 8 8 0 010 16z'),
    replay10: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5V1L7 6l5 5V7c3.31 0 6 2.69 6 6s-2.69 6-6 6-6-2.69-6-6H4c0 4.42 3.58 8 8 8s8-3.58 8-8-3.58-8-8-8z"/><text x="11.4" y="15.6" text-anchor="middle" font-size="6.2" font-weight="700" fill="currentColor" font-family="Segoe UI, Arial, sans-serif">10</text></svg>',
    fwd10: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5V1l5 5-5 5V7c-3.31 0-6 2.69-6 6s2.69 6 6 6 6-2.69 6-6h2c0 4.42-3.58 8-8 8s-8-3.58-8-8 3.58-8 8-8z"/><text x="12.6" y="15.6" text-anchor="middle" font-size="6.2" font-weight="700" fill="currentColor" font-family="Segoe UI, Arial, sans-serif">10</text></svg>',
    timer: P('M15 1H9v2h6V1zm-4 13h2V8h-2v6zm8.03-6.61l1.42-1.42a10.05 10.05 0 00-1.41-1.41l-1.42 1.42A7.96 7.96 0 0012 4a8 8 0 108 8c0-1.85-.63-3.55-1.69-4.91zM12 18a6 6 0 110-12 6 6 0 010 12z'),
    tune: P('M3 17v2h6v-2H3zM3 5v2h10V5H3zm10 16v-2h8v-2h-8v-2h-2v6h2zM7 9v2H3v2h4v2h2V9H7zm14 4v-2H11v2h10zm-6-4h2V7h4V5h-4V3h-2v6z'),
    hanger: P('M21.6 18.2L13 11.75v-.91a3.49 3.49 0 001.83-3.04c0-1.93-1.57-3.5-3.5-3.5h-.67C8.73 4.3 7.16 5.87 7.16 7.8c0 1.28.69 2.39 1.7 3v.95L.4 18.2c-.53.4-.65 1.2-.27 1.74.4.53 1.2.65 1.74.27l7.83-5.73v6.02c0 .55.45 1 1 1h2.5c.55 0 1-.45 1-1v-6l7.8 5.73c.53.4 1.33.27 1.73-.27.38-.54.26-1.34-.13-1.76z'),
    lyrics: P('M20 2H4a2 2 0 00-2 2v18l4-4h14a2 2 0 002-2V4a2 2 0 00-2-2zM6 7h12v2H6V7zm8 4H6v2h8v-2zm4 4H6v2h12v-2z'),
    queueAdd: P('M15 6H3v2h12V6zm0 4H3v2h12v-2zM3 16h8v-2H3v2zm18-4h-3V9h-2v3h-3v2h3v3h2v-3h3v-2z'),
    tag: P('M21.41 11.58l-9-9C12.05 2.22 11.55 2 11 2H4c-1.1 0-2 .9-2 2v7c0 .55.22 1.05.59 1.42l9 9c.36.36.86.58 1.41.58s1.05-.22 1.41-.59l7-7c.37-.36.59-.86.59-1.41s-.23-1.06-.59-1.42zM5.5 7A1.5 1.5 0 117 5.5 1.5 1.5 0 015.5 7z'),
    image: P('M21 19V5a2 2 0 00-2-2H5a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2zM8.5 13.5l2.5 3.01L14.5 12l4.5 6H5l3.5-4.5z'),
    speed: P('M20.38 8.57l-1.23 1.85a8 8 0 01-.22 7.58H5.07A8 8 0 0115.58 6.85l1.85-1.23A10 10 0 003.35 19a2 2 0 001.72 1h13.85a2 2 0 001.74-1 10 10 0 00-.27-10.44zm-9.79 6.84a2 2 0 002.83 0l5.66-8.49-8.49 5.66a2 2 0 000 2.83z'),
    info: P('M11 7h2v2h-2V7zm0 4h2v6h-2v-6zm1-9a10 10 0 100 20 10 10 0 000-20zm0 18a8 8 0 110-16 8 8 0 010 16z'),
    check: P('M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z'),
    lightbulb: P('M9 21c0 .55.45 1 1 1h4c.55 0 1-.45 1-1v-1H9v1zm3-19C8.14 2 5 5.14 5 9c0 2.38 1.19 4.47 3 5.74V17c0 .55.45 1 1 1h6c.55 0 1-.45 1-1v-2.26c1.81-1.27 3-3.36 3-5.74 0-3.86-3.14-7-7-7z'),
    back: P('M20 11H7.83l5.59-5.59L12 4l-8 8 8 8 1.41-1.41L7.83 13H20v-2z'),
    globe: P('M11.99 2C6.47 2 2 6.48 2 12s4.47 10 9.99 10C17.52 22 22 17.52 22 12S17.52 2 11.99 2zm6.93 6h-2.95a15.65 15.65 0 00-1.38-3.56A8.03 8.03 0 0118.92 8zM12 4.04c.83 1.2 1.48 2.53 1.91 3.96h-3.82c.43-1.43 1.08-2.76 1.91-3.96zM4.26 14C4.1 13.36 4 12.69 4 12s.1-1.36.26-2h3.38c-.08.66-.14 1.32-.14 2s.06 1.34.14 2H4.26zm.82 2h2.95c.32 1.25.78 2.45 1.38 3.56A7.99 7.99 0 015.08 16zm2.95-8H5.08a7.99 7.99 0 014.33-3.56A15.65 15.65 0 008.03 8zM12 19.96c-.83-1.2-1.48-2.53-1.91-3.96h3.82c-.43 1.43-1.08 2.76-1.91 3.96zM14.34 14H9.66c-.09-.66-.16-1.32-.16-2s.07-1.35.16-2h4.68c.09.65.16 1.32.16 2s-.07 1.34-.16 2zm.25 5.56c.6-1.11 1.06-2.31 1.38-3.56h2.95a8.03 8.03 0 01-4.33 3.56zM16.36 14c.08-.66.14-1.32.14-2s-.06-1.34-.14-2h3.38c.16.64.26 1.31.26 2s-.1 1.36-.26 2h-3.38z'),
    save: P('M17 3H5a2 2 0 00-2 2v14a2 2 0 002 2h14c1.1 0 2-.9 2-2V7l-4-4zm-5 16c-1.66 0-3-1.34-3-3s1.34-3 3-3 3 1.34 3 3-1.34 3-3 3zm3-10H5V5h10v4z'),
    scissors: P('M9.64 7.64c.23-.5.36-1.05.36-1.64 0-2.21-1.79-4-4-4S2 3.79 2 6s1.79 4 4 4c.59 0 1.14-.13 1.64-.36L10 12l-2.36 2.36C7.14 14.13 6.59 14 6 14c-2.21 0-4 1.79-4 4s1.79 4 4 4 4-1.79 4-4c0-.59-.13-1.14-.36-1.64L12 14l7 7h3v-1L9.64 7.64zM6 8a2 2 0 110-4 2 2 0 010 4zm0 12a2 2 0 110-4 2 2 0 010 4zm6-7.5a1.5 1.5 0 110-3 1.5 1.5 0 010 3zM19 3l-6 6 2 2 7-7V3h-3z'),
    fadeIn: P('M16 6l2.29 2.29-4.88 4.88-4-4L2 16.59 3.41 18l6-6 4 4 6.3-6.29L22 12V6z'),
    fadeOut: P('M16 18l2.29-2.29-4.88-4.88-4 4L2 7.41 3.41 6l6 6 4-4 6.3 6.29L22 12v6z'),
    wand: P('M7.5 5.6L10 7 8.6 4.5 10 2 7.5 3.4 5 2l1.4 2.5L5 7zm12 9.8L17 14l1.4 2.5L17 19l2.5-1.4L22 19l-1.4-2.5L22 14zM22 2l-2.5 1.4L17 2l1.4 2.5L17 7l2.5-1.4L22 7l-1.4-2.5zm-7.63 5.29a1 1 0 00-1.41 0L1.29 18.96a1 1 0 000 1.41l2.34 2.34a1 1 0 001.41 0L16.7 11.05a1 1 0 000-1.41l-2.33-2.35zm-1.03 5.49l-2.12-2.12 2.44-2.44 2.12 2.12-2.44 2.44z'),
    merge: P('M17 20.41L18.41 19 15 15.59 13.59 17 17 20.41zM7.5 8H11v5.59L5.59 19 7 20.41l6-6V8h3.5L12 3.5 7.5 8z'),
    undo: P('M12.5 8c-2.65 0-5.05.99-6.9 2.6L2 7v9h9l-3.62-3.62c1.39-1.16 3.16-1.88 5.12-1.88 3.54 0 6.55 2.31 7.6 5.5l2.37-.78C21.08 11.03 17.15 8 12.5 8z'),
    redo: P('M18.4 10.6C16.55 8.99 14.15 8 11.5 8c-4.65 0-8.58 3.03-9.96 7.22L3.9 16c1.05-3.19 4.05-5.5 7.6-5.5 1.95 0 3.73.72 5.12 1.88L13 16h9V7l-3.6 3.6z')
  };

  /* ================= المعادل والمواضيع والأصوات ================= */

  const EQG = { ctx: null, src: null, filters: [], bass: null, dry: null, conv: null, wet: null, master: null, analyser: null, convType: null };
  const EQ_FREQ10 = [31, 62, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];
  const EQ_FREQ5 = [60, 230, 910, 3600, 14000];
  const EQ_LABEL10 = ['31Hz', '62Hz', '125Hz', '250Hz', '500Hz', '1kHz', '2kHz', '4kHz', '8kHz', '16kHz'];
  const EQ_LABEL5 = ['60Hz', '230Hz', '910Hz', '3.6kHz', '14kHz'];
  const EQ_PRESETS = {
    normal: { name: 'عادي', g10: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0], g5: [0, 0, 0, 0, 0] },
    rock: { name: 'روك', g10: [5, 4, 3, 1, -1, -1, 1, 3, 4, 5], g5: [4, 2, -1, 1, 5] },
    dance: { name: 'رقص', g10: [6, 5, 3, 0, -1, -1, -2, -2, -1, 0], g5: [5, 0, -1, -2, 0] },
    pop: { name: 'بوب', g10: [-1, 2, 4, 4, 2, 0, -1, -1, 2, 2], g5: [2, 4, 1, -1, 2] },
    bass: { name: 'تعزيز الجهير', g10: [9, 8, 6, 4, 1, 0, 0, 0, 0, 0], g5: [8, 4, 0, 0, 0] },
    electronic: { name: 'كهربائية', g10: [5, 4, 1, 0, -2, 2, 1, 2, 5, 5], g5: [4, 0, 0, 2, 5] },
    classic: { name: 'كلاسيك', g10: [4, 3, 2, 0, -1, -1, 0, 2, 3, 4], g5: [3, 0, -1, 2, 4] }
  };
  const EQ_ORDER = ['custom', 'normal', 'rock', 'dance', 'pop', 'bass', 'electronic', 'classic'];
  const REVERBS = {
    none: { name: 'لا شيء', wet: 0, sec: 0, decay: 0 },
    room: { name: 'غرفة صغيرة', wet: 0.16, sec: 1.1, decay: 3 },
    hall: { name: 'قاعة', wet: 0.26, sec: 2.4, decay: 2.2 },
    theater: { name: 'مسرح', wet: 0.34, sec: 3.4, decay: 1.8 }
  };
  const THEMES = [
    { id: 'auto', name: 'تلقائي', cls: 'th-auto' },
    { id: 'sunset', name: 'غروب', cls: 'th-sunset' },
    { id: 'ocean', name: 'محيط', cls: 'th-ocean' },
    { id: 'purple', name: 'بنفسجي', cls: 'th-purple' },
    { id: 'forest', name: 'غابة', cls: 'th-forest' },
    { id: 'night', name: 'ليلي', cls: 'th-night' }
  ];
  const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];

  /* ================= حالة الواجهة ================= */

  const TABS = [
    { id: 'home', label: 'لأجلك' },
    { id: 'discover', label: 'استكشاف' },
    { id: 'songs', label: 'الأغاني' },
    { id: 'playlists', label: 'قائمة التشغيل' },
    { id: 'albums', label: 'الألبومات' },
    { id: 'folders', label: 'مجلدات' },
    { id: 'editor', label: 'تحرير' }
  ];
  const SORTERS = {
    title: (a, b) => a.title.localeCompare(b.title, 'ar'),
    artist: (a, b) => (a.artist || '').localeCompare(b.artist || '', 'ar') || a.title.localeCompare(b.title, 'ar'),
    album: (a, b) => (a.album || '').localeCompare(b.album || '', 'ar'),
    recent: (a, b) => (ST.added[b.id] || 0) - (ST.added[a.id] || 0),
    plays: (a, b) => playCount(b.id) - playCount(a.id),
    duration: (a, b) => (b.duration || 0) - (a.duration || 0)
  };

  let ST = null;
  const T = [];
  const byId = new Map();
  let problems = [];
  let featuredSeed = 0;
  const CLOUD = { configured: false, url: '', user: null, accounts: [], syncing: false, progress: {}, lastSync: 0, message: '' };

  let overlayOpen = false;
  let ovDrag = null;
  let vizRaf = null;
  let footVizRaf = null;
  let edBuffer = null;
  let edBufferPath = '';
  let edZoom = 1;
  let edDrag = null;
  let edRange = { a: 0, b: 0 };
  let edRangePath = '';
  let edHist = [];
  let edFuture = [];
  let edPending = null;
  let edStopAt = null;
  let edFadeKind = 'in';
  let edCuts = [];
  let menuEl = null;
  let toastT = null;
  let sleepTimer = null;
  let sheetType = null;

  const S = {
    view: { name: 'home' },
    backTo: null,
    queue: [],
    qIndex: -1,
    current: null,
    playing: false,
    scan: null,
    songsQuery: '',
    sort: 'title',
    songsList: [],
    lyricsLines: [],
    lyricsIsSynced: false,
    lyricsPlain: '',
    lyricsRaf: 0,
    lyricsActiveIdx: -1
  };

  /* ================= أدوات مساعدة ================= */

  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const fmt = (s) => {
    s = Math.max(0, Math.floor(Number(s) || 0));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const sec = String(s % 60).padStart(2, '0');
    return h ? h + ':' + String(m).padStart(2, '0') + ':' + sec : m + ':' + sec;
  };

  const hashStr = (s) => {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  };

  function shuffleArr(a) {
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function pathName(p) {
    const parts = String(p).replace(/[\\/]+$/, '').split(/[\\/]/);
    return parts[parts.length - 1] || p;
  }

  function art(t) {
    if (t && t.cover) return `<img class="art" src="${t.cover}" alt="" />`;
    return `<span class="art ph">${ICON.note}</span>`;
  }

  let saveT = null;
  function save() {
    clearTimeout(saveT);
    saveT = setTimeout(() => {
      try {
        api.saveState(ST);
      } catch (e) {}
    }, 250);
  }

  async function refreshFolders() {
    try {
      const r = await api.init();
      if (r && r.state && Array.isArray(r.state.folders)) ST.folders = r.state.folders;
    } catch (e) {}
  }

  function toast(msg) {
    const el = $('#toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastT);
    toastT = setTimeout(() => el.classList.remove('show'), 2200);
  }

  function normalizeState() {
    const s = ST.settings || (ST.settings = {});
    if (typeof s.volume !== 'number') s.volume = 0.8;
    if (typeof s.speed !== 'number' || !(s.speed >= 0.25 && s.speed <= 3)) s.speed = 1;
    if (typeof s.lyricsOffset !== 'number' || !isFinite(s.lyricsOffset)) s.lyricsOffset = 0;
    if (!ST.lyricsOffsets || typeof ST.lyricsOffsets !== 'object') ST.lyricsOffsets = {};
    if (!s.theme) s.theme = 'auto';
    if (typeof s.shuffle !== 'boolean') s.shuffle = false;
    if (!s.repeat) s.repeat = 'off';
    const eq = s.eq || (s.eq = {});
    if (typeof eq.on !== 'boolean') eq.on = false;
    if (!eq.preset) eq.preset = 'normal';
    if (eq.mode !== 5 && eq.mode !== 10) eq.mode = 5;
    if (!Array.isArray(eq.gains10) || eq.gains10.length !== 10) eq.gains10 = EQ_PRESETS.normal.g10.slice();
    if (!Array.isArray(eq.gains5) || eq.gains5.length !== 5) eq.gains5 = EQ_PRESETS.normal.g5.slice();
    if (typeof eq.bass !== 'number') eq.bass = 0;
    if (!eq.reverb) eq.reverb = 'none';
    if (s.lang !== 'en') s.lang = 'ar';
    if (!ST.overrides || typeof ST.overrides !== 'object') ST.overrides = {};
  }

  function applyOverride(t) {
    const o = ST.overrides && ST.overrides[t.id];
    if (!o) return;
    if (o.title) t.title = o.title;
    if (o.artist) t.artist = o.artist;
    if (o.album) t.album = o.album;
    if (o.cover) t.cover = o.cover;
    if (o.lyrics) t.lyrics = o.lyrics;
  }

  /* ================= قوائم المكتبة ================= */

  const playCount = (id) => (ST.plays[id] && ST.plays[id].count) || 0;
  const lastPlayed = (id) => (ST.plays[id] && ST.plays[id].last) || 0;
  const live = (ids) => ids.filter((id) => byId.has(id)).map((id) => byId.get(id));

  function favorites() {
    const ids = Object.keys(ST.favorites).filter((id) => byId.has(id));
    ids.sort((a, b) => ST.favorites[b] - ST.favorites[a]);
    return live(ids);
  }
  function addedList() {
    return T.slice().sort((a, b) => (ST.added[b.id] || 0) - (ST.added[a.id] || 0));
  }
  function mostPlayed() {
    return T.filter((t) => playCount(t.id) > 0).sort((a, b) => playCount(b.id) - playCount(a.id) || lastPlayed(b.id) - lastPlayed(a.id));
  }
  function recentPlayed() {
    return T.filter((t) => lastPlayed(t.id) > 0).sort((a, b) => lastPlayed(b.id) - lastPlayed(a.id));
  }
  function featured() {
    const arr = T.filter((t) => !ST.favorites[t.id]);
    const pool = arr.length ? arr : T.slice();
    return pool
      .map((t) => ({ t, k: hashStr(t.id + ':' + featuredSeed) }))
      .sort((a, b) => a.k - b.k)
      .slice(0, 8)
      .map((x) => x.t);
  }
  function albums() {
    const m = new Map();
    for (const t of T) {
      const name = t.album || '';
      let a = m.get(name);
      if (!a) {
        a = { name, artist: t.albumArtist || t.artist || '', tracks: [], cover: '' };
        m.set(name, a);
      }
      a.tracks.push(t);
      if (!a.cover && t.cover) a.cover = t.cover;
    }
    return Array.from(m.values()).sort((a, b) => a.name.localeCompare(b.name, 'ar'));
  }
  function artists() {
    const m = new Map();
    for (const t of T) {
      const name = t.artist || '';
      let a = m.get(name);
      if (!a) {
        a = { name, tracks: [], cover: '' };
        m.set(name, a);
      }
      a.tracks.push(t);
      if (!a.cover && t.cover) a.cover = t.cover;
    }
    return Array.from(m.values()).sort((a, b) => b.tracks.length - a.tracks.length || a.name.localeCompare(b.name, 'ar'));
  }
  function folderCount(p) {
    const base = String(p).replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
    return T.filter((t) => {
      const tp = t.path.replace(/\\/g, '/').toLowerCase();
      return tp === base || tp.startsWith(base + '/');
    }).length;
  }

  function collectionData(v) {
    if (!v) return null;
    if (v.kind === 'favorites') {
      const tr = favorites();
      return { title: L('المفضل لدي'), sub: L('مفضل'), tracks: tr, cover: (tr.find((t) => t.cover) || {}).cover || '', cls: 'g-pink' };
    }
    if (v.kind === 'added') {
      const tr = addedList();
      return { title: L('أضيف حديثاً'), sub: L('مكتبة'), tracks: tr, cover: (tr.find((t) => t.cover) || {}).cover || '', cls: 'g-teal' };
    }
    if (v.kind === 'most') {
      const tr = mostPlayed();
      return { title: L('الأكثر تشغيلاً'), sub: L('مكتبة'), tracks: tr, cover: (tr.find((t) => t.cover) || {}).cover || '', cls: 'g-orange' };
    }
    if (v.kind === 'recent') {
      const tr = recentPlayed();
      return { title: L('تم تشغيله حديثاً'), sub: L('مكتبة'), tracks: tr, cover: (tr.find((t) => t.cover) || {}).cover || '', cls: 'g-indigo' };
    }
    if (v.kind === 'album') {
      const a = albums().find((x) => x.name === v.key);
      return a ? { title: a.name || L('ألبوم غير معروف'), sub: a.artist || L('فنان غير معروف'), tracks: a.tracks, cover: a.cover, cls: 'g-blue' } : null;
    }
    if (v.kind === 'playlist') {
      const p = ST.playlists.find((x) => x.id === v.key);
      if (!p) return null;
      const tr = live(p.trackIds);
      return { title: p.name, sub: L('قائمة تشغيل'), tracks: tr, cover: (tr.find((t) => t.cover) || {}).cover || '', cls: 'g-teal', playlist: p };
    }
    return null;
  }

  function listFor(name) {
    if (name === 'added') return addedList().map((t) => t.id);
    if (name === 'favorites') return favorites().map((t) => t.id);
    if (name === 'most') return mostPlayed().map((t) => t.id);
    if (name === 'recent') return recentPlayed().map((t) => t.id);
    if (name === 'featured') return featured().map((t) => t.id);
    if (name === 'songs') return S.songsList.map((t) => t.id);
    if (name === 'coll') {
      const c = collectionData(S.view);
      return c ? c.tracks.map((t) => t.id) : [];
    }
    return T.map((t) => t.id);
  }

  /* ================= المشغل ================= */

  const currentTrack = () => (S.current ? byId.get(S.current) || null : null);

  function markPlayed(t) {
    if (!t || t.online) return;
    const p = ST.plays[t.id] || { count: 0, last: 0 };
    p.count++;
    p.last = Date.now();
    ST.plays[t.id] = p;
    save();
  }

  function savePos() {
    if (!S.current) return;
    ST.last = { id: S.current, pos: audio.currentTime || 0 };
    save();
  }

  function updateMediaSession(t) {
    if (!('mediaSession' in navigator)) return;
    try {
      navigator.mediaSession.metadata = new window.MediaMetadata({
        title: t.title,
        artist: t.artist || L('فنان غير معروف'),
        album: t.album || '',
        artwork: t.cover ? [{ src: t.cover, sizes: '512x512', type: 'image/jpeg' }] : []
      });
    } catch (e) {}
  }

  function load(id, autoplay) {
    const t = byId.get(id);
    if (!t) return;
    S.current = id;
    if (t.url && /^(https?|benmedia):/i.test(t.url)) audio.crossOrigin = 'anonymous'; else audio.crossOrigin = null;
    audio.src = t.url;
    audio.volume = ST.settings.volume;
    audio.playbackRate = ST.settings.speed || 1;
    audio.muted = false;
    try {
      audio.load();
    } catch (e) {}
    updateMediaSession(t);
    setAmbient(t.cover);
    const _err = () => { const c = audio.error ? audio.error.code : '?'; const m = audio.error ? audio.error.message : ''; if (api.diagLog) api.diagLog('audio err code=' + c + ' msg=' + m + ' src=' + (audio.currentSrc||'').slice(0,80)); };
    const _can = () => { if (api.diagLog) api.diagLog('canplay dur=' + (audio.duration||0).toFixed(1) + ' src=' + (audio.currentSrc||'').slice(0,80)); };
    audio.addEventListener('error', _err, { once: true });
    audio.addEventListener('canplay', _can, { once: true });
    if (autoplay) {
      audio.play().then(() => markPlayed(t)).catch((e) => {
        const msg = (audio.error && audio.error.message) ? audio.error.message : (e && e.message ? e.message : '');
        toast(LF('تعذر تشغيل: {title} {msg}', { title: t.title, msg: msg }));
      });
    }
    paintPlayer();
    if (overlayOpen) {
      const ov = $('#overlay');
      if (ov) {
        ov.classList.add('ov-switching');
        clearTimeout(ov._swT);
        ov._swT = setTimeout(() => ov.classList.remove('ov-switching'), 420);
      }
    }
    if (S.view.name === 'songs') paintSongsList();
    else if (S.view.name === 'collection' || S.view.name === 'home') renderView(false, false);
    else if (S.view.name === 'editor') renderView(false, false);
    const lback2 = $('#lyricsBack'); if (lback2 && !lback2.hidden) openLyrics();
  }

  function playFrom(list, index) {
    if (!list || !list.length) return;
    index = Math.min(Math.max(index || 0, 0), list.length - 1);
    S.queue = list.slice();
    S.qIndex = index;
    if (ST.settings.shuffle) {
      const first = S.queue.splice(index, 1)[0];
      shuffleArr(S.queue);
      S.queue.unshift(first);
      S.qIndex = 0;
    }
    load(S.queue[S.qIndex], true);
  }

  function togglePlay() {
    if (!S.current) {
      const list = listFor('all');
      if (list.length) playFrom(list, 0);
      else toast(L('لا توجد أغاني. أضف مجلدًا أولًا.'));
      return;
    }
    if (audio.paused) audio.play().catch(() => toast(L('تعذر تشغيل الملف')));
    else audio.pause();
  }

  function ensureQueue() {
    if (S.queue && S.queue.length > 1) return;
    if (!S.current) return;
    const all = T.map((x) => x.id);
    if (!all.length) return;
    const qi = all.indexOf(S.current);
    S.queue = all;
    S.qIndex = qi >= 0 ? qi : 0;
  }
  function nextTrack() {
    ensureQueue();
    if (!S.queue.length) return;
    if (S.qIndex < S.queue.length - 1) {
      S.qIndex++;
      load(S.queue[S.qIndex], true);
    } else if (ST.settings.repeat === 'all') {
      S.qIndex = 0;
      load(S.queue[0], true);
    } else {
      audio.pause();
      try {
        audio.currentTime = 0;
      } catch (e) {}
    }
  }

  function prevTrack() {
    ensureQueue();
    if (!S.queue.length) {
      togglePlay();
      return;
    }
    if (audio.currentTime > 3) {
      audio.currentTime = 0;
      return;
    }
    if (S.qIndex > 0) {
      S.qIndex--;
      load(S.queue[S.qIndex], true);
    } else if (ST.settings.repeat === 'all') {
      S.qIndex = S.queue.length - 1;
      load(S.queue[S.qIndex], true);
    } else {
      audio.currentTime = 0;
    }
  }

  function onEnded() {
    const rep = ST.settings.repeat || 'off';
    if (rep === 'one') {
      audio.currentTime = 0;
      audio.play().catch(() => {});
      return;
    }
    if (S.qIndex < S.queue.length - 1) {
      S.qIndex++;
      load(S.queue[S.qIndex], true);
    } else if (rep === 'all' && S.queue.length) {
      S.qIndex = 0;
      load(S.queue[0], true);
    } else {
      S.playing = false;
      startFootViz();
      paintPlayer();
      syncPlayingClasses();
    }
  }

  function toggleShuffle() {
    ST.settings.shuffle = !ST.settings.shuffle;
    if (ST.settings.shuffle && S.queue.length > 1) {
      const rest = S.queue.slice(S.qIndex + 1);
      shuffleArr(rest);
      S.queue = S.queue.slice(0, S.qIndex + 1).concat(rest);
    }
    save();
    paintPlayer();
    toast(ST.settings.shuffle ? L('التشغيل العشوائي مفعّل') : L('التشغيل العشوائي متوقف'));
  }

  function toggleRepeat() {
    const cur = ST.settings.repeat || 'off';
    ST.settings.repeat = cur === 'off' ? 'all' : cur === 'all' ? 'one' : 'off';
    save();
    paintPlayer();
    toast(ST.settings.repeat === 'all' ? L('تكرار كل الأغاني') : ST.settings.repeat === 'one' ? L('تكرار الأغنية الحالية') : L('التكرار متوقف'));
  }

  function seekAt(el, clientX) {
    if (!isFinite(audio.duration) || audio.duration <= 0) return;
    const r = el.getBoundingClientRect();
    if (!r.width) return;
    const ratio = Math.min(Math.max((clientX - r.left) / r.width, 0), 1);
    audio.currentTime = ratio * audio.duration;
  }
  function seekOverlay(el, clientX, clientY) {
    if (!isFinite(audio.duration) || audio.duration <= 0) return;
    const r = el.getBoundingClientRect();
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    let a = Math.atan2(clientX - cx, cy - clientY);
    if (a < 0) a += Math.PI * 2;
    let p = 1 - a / (Math.PI * 2);
    if (p >= 0.999) p = 0;
    audio.currentTime = p * audio.duration;
  }

  function paintProgress() {
    const d = audio.duration;
    const ok = isFinite(d) && d > 0;
    const cur = audio.currentTime || 0;
    const pct = ok ? Math.min(cur / d, 1) * 100 : 0;
    const fill = $('#seekFill');
    if (fill) fill.style.width = pct + '%';
    const ct = $('#curTime');
    if (ct) ct.textContent = fmt(cur);
    const dt = $('#durTime');
    if (dt) dt.textContent = ok ? fmt(d) : '0:00';
    const oc = $('#ovCur');
    if (oc) oc.textContent = fmt(cur);
    const od = $('#ovDur');
    if (od) od.textContent = ok ? fmt(d) : '0:00';
    const arc = $('#ovArc');
    const CIRC = 2 * Math.PI * 47;
    if (arc) {
      arc.setAttribute('stroke-dasharray', CIRC.toFixed(2));
      arc.setAttribute('stroke-dashoffset', (CIRC * (1 - pct / 100)).toFixed(2));
    }
    const th = $('#ovThumb');
    if (th) {
      const a = -Math.PI / 2 + (pct / 100) * Math.PI * 2;
      th.setAttribute('cx', (50 + 47 * Math.cos(a)).toFixed(2));
      th.setAttribute('cy', (50 + 47 * Math.sin(a)).toFixed(2));
    }
  }

  function paintOverlay() {
    if (!overlayOpen) return;
    const ov = $('#overlay');
    const t = currentTrack();
    const rep = ST.settings.repeat || 'off';
    const shuf = !!ST.settings.shuffle;
    const fav = !!(t && ST.favorites[t.id]);
    const sp = ST.settings.speed || 1;
    ov.className = 'overlay theme-' + (ST.settings.theme || 'auto') + (S.playing ? ' is-playing' : '');
    ov.innerHTML =
      (t && t.cover ? `<div class="ov-bg" style="background-image:url('${t.cover}')"></div>` : '') +
      `<div class="ov-draghandle" data-act="ov-draghandle" title="${L('اسحب للأسفل للإغلاق')}"></div>` +
      `<div class="ov-topbtns">
        <button class="pbtn small${shuf ? ' is-on' : ''}" data-act="ov-shuffle" title="${L('تبديل عشوائي')}">${ICON.shuffle}</button>
        <button class="pbtn small${rep !== 'off' ? ' is-on' : ' off'}" data-act="ov-repeat" title="${L('تكرار')}">${rep === 'one' ? ICON.repeat1 : ICON.repeat}</button>
      </div>` +
      `<div class="ov-head"><div class="ov-title">${t ? esc(t.title) : L('اختر أغنية')}</div><div class="ov-sub">${t ? esc(t.artist || L('فنان غير معروف')) + (t.album ? ' · ' + esc(t.album) : '') : ''}</div></div>` +
      `<div class="ov-time" dir="ltr"><span id="ovCur">0:00</span><span>/</span><span id="ovDur">0:00</span>${Math.abs(sp - 1) > 0.01 ? `<span class="ov-speed">${sp}×</span>` : ''}</div>` +
      `<div class="ov-ring-wrap" data-act="ov-seek" title="${L('اضغط على الحلقة للانتقال')}">
        <div class="ov-ring">
          <svg viewBox="0 0 100 100" class="ring-svg"><circle cx="50" cy="50" r="47" class="ring-bg"/><circle cx="50" cy="50" r="47" class="ring-fg" id="ovArc"/><circle cx="50" cy="50" r="2.4" class="ring-thumb" id="ovThumb"/></svg>
          <div class="ov-cover">${t ? art(t) : `<span class="art ph">${ICON.note}</span>`}</div>
        </div>
      </div>` +
      `<div class="ov-tools">
        <button data-act="ov-options" title="${L('خيارات')}">${ICON.more}</button>
        <button data-act="ov-theme" title="${L('موضوع اللاعب')}">${ICON.hanger}</button>
        <button data-act="ov-sleep" class="${sleepTimer ? 'is-on' : ''}" title="${L('إيقاف الموسيقى بعد')}">${ICON.timer}</button>
        <button data-act="ov-eq" class="${ST.settings.eq && ST.settings.eq.on ? 'is-on' : ''}" title="${L('ضبط الصوت')}">${ICON.tune}</button>
        <button data-act="ov-addpl" title="${L('إضافة إلى قائمة تشغيل')}">${ICON.queueAdd}</button>
      </div>` +
      `<div class="ov-controls">
        <button class="pbtn skip" data-act="ov-back10" title="${L('رجوع 10 ثوانٍ')}">${ICON.replay10}</button>
        <button class="pbtn" data-act="ov-prev" title="${L('السابق')}">${ICON.prev}</button>
        <button class="pbtn main" data-act="ov-play" title="${S.playing ? L('إيقاف مؤقت') : L('تشغيل')}">${S.playing ? ICON.pause : ICON.play}</button>
        <button class="pbtn" data-act="ov-next" title="${L('التالي')}">${ICON.next}</button>
        <button class="pbtn skip" data-act="ov-fwd10" title="${L('تقدم 10 ثوانٍ')}">${ICON.fwd10}</button>
      </div>` +
      `<div class="ov-bottom">
        <button class="${fav ? 'is-fav' : ''}" data-act="ov-fav" title="${L('المفضلة')}">${ICON.heart}</button>
        <button data-act="ov-lyrics" title="${L('كلمات الأغاني')}">${ICON.lyrics}<span>${L('كلمات الأغاني')}</span></button>
        <button data-act="ov-queue" title="${L('قائمة الانتظار')}">${ICON.queue}</button>
      </div>` +
      `<canvas id="ovViz" class="ov-viz" width="600" height="60"></canvas>` +
      `<div class="ov-tapzone left" data-act="ov-tap-prev" aria-hidden="true"></div>` +
      `<div class="ov-tapzone right" data-act="ov-tap-next" aria-hidden="true"></div>`;
    paintProgress();
  }

  function openOverlay() {
    if (!S.current) {
      toast(L('لا توجد أغنية قيد التشغيل'));
      return;
    }
    overlayOpen = true;
    $('#overlay').hidden = false;
    paintOverlay();
    try { ensureEqGraph(); } catch (e) {}
    if (EQG.ctx && EQG.ctx.state === 'suspended') EQG.ctx.resume();
    attachOvDrag();
    startViz();
  }

  function closeOverlay() {
    overlayOpen = false;
    $('#overlay').hidden = true;
    closeSheet();
    stopViz();
  }

  function attachOvDrag() {
    const ov = $('#overlay');
    if (!ov || ov._dragBound) return;
    ov._dragBound = true;
    ov.addEventListener('mousedown', (e) => {
      if (!overlayOpen) return;
      if (e.target.closest('button, input, select, canvas, .ov-ring-wrap')) return;
      if (e.clientY > 160) return;
      ovDrag = { startY: e.clientY, dragging: true };
    });
    ov.addEventListener('click', (e) => {
      if (!overlayOpen) return;
      if (e.target.closest('button, input, select, canvas, .ov-ring-wrap, .ov-draghandle')) return;
      const r = ov.getBoundingClientRect();
      const x = e.clientX - r.left;
      if (x < r.width * 0.34) { prevTrack(); }
      else if (x > r.width * 0.66) { nextTrack(); }
    });
    window.addEventListener('mousemove', (e) => {
      if (!ovDrag || !ovDrag.dragging) return;
      const dy = e.clientY - ovDrag.startY;
      if (dy > 0) {
        ov.classList.add('is-dragging');
        ov.style.transform = 'translateY(' + dy + 'px)';
        const op = Math.max(0.4, 1 - dy / 420);
        ov.style.opacity = op;
        const r = Math.min(34, 12 + dy / 8);
        ov.style.borderRadius = r + 'px';
      }
    });
    window.addEventListener('mouseup', (e) => {
      if (!ovDrag || !ovDrag.dragging) return;
      const dy = e.clientY - ovDrag.startY;
      ov.classList.remove('is-dragging');
      ov.style.transform = '';
      ov.style.opacity = '';
      ov.style.borderRadius = '';
      ovDrag.dragging = false;
      if (dy > 90) closeOverlay();
      ovDrag = null;
    });
  }

  function startViz() {
    stopViz();
    const draw = () => {
      if (!overlayOpen) { vizRaf = null; return; }
      const c = $('#ovViz');
      if (!c) { vizRaf = requestAnimationFrame(draw); return; }
      // size canvas to container
      const rect = c.getBoundingClientRect();
      if (rect.width > 0 && (c.width !== Math.round(rect.width) || c.height !== Math.round(rect.height))) {
        c.width = Math.round(rect.width);
        c.height = Math.round(rect.height);
      }
      const ctx = c.getContext('2d');
      const w = c.width, h = c.height;
      ctx.clearRect(0, 0, w, h);
      let an = EQG.analyser;
      if (!an) { try { ensureEqGraph(); an = EQG.analyser; } catch (e) {} }
      // baseline
      ctx.fillStyle = 'rgba(255,255,255,0.06)';
      ctx.fillRect(0, h - 1, w, 1);
      const col = (getComputedStyle(document.documentElement).getPropertyValue('--amb1').trim() || '255 122 46').replace(/\s+/g, ', ');
      const bars = 64;
      const bw = w / bars;
      if (an && S.playing) {
        const data = new Uint8Array(an.frequencyBinCount);
        an.getByteFrequencyData(data);
        const step = Math.max(1, Math.floor(data.length / bars));
        for (let i = 0; i < bars; i++) {
          let v = 0;
          for (let j = 0; j < step; j++) v += data[i * step + j] || 0;
          v = v / step / 255;
          const bh = Math.max(2, v * h * 0.88);
          const x = i * bw;
          const grad = ctx.createLinearGradient(0, h - bh, 0, h);
          grad.addColorStop(0, 'rgba(' + col + ',0.95)');
          grad.addColorStop(1, 'rgba(' + col + ',0.25)');
          ctx.fillStyle = grad;
          const r = Math.min(4, bw * 0.35);
          ctx.beginPath();
          ctx.moveTo(x + r, h - bh);
          ctx.lineTo(x + bw - r, h - bh);
          ctx.quadraticCurveTo(x + bw, h - bh, x + bw, h - bh + r);
          ctx.lineTo(x + bw, h);
          ctx.lineTo(x, h);
          ctx.lineTo(x, h - bh + r);
          ctx.quadraticCurveTo(x, h - bh, x + r, h - bh);
          ctx.closePath();
          ctx.fill();
        }
      } else {
        const t = performance.now() / 1000;
        for (let i = 0; i < bars; i++) {
          const v = (Math.sin(t * 2.2 + i * 0.32) * 0.5 + 0.5) * 0.28 + 0.08;
          const bh = Math.max(2, v * h);
          const x = i * bw;
          ctx.fillStyle = 'rgba(' + col + ',0.45)';
          const r = Math.min(4, bw * 0.35);
          ctx.beginPath();
          ctx.moveTo(x + r, h - bh);
          ctx.lineTo(x + bw - r, h - bh);
          ctx.quadraticCurveTo(x + bw, h - bh, x + bw, h - bh + r);
          ctx.lineTo(x + bw, h);
          ctx.lineTo(x, h);
          ctx.lineTo(x, h - bh + r);
          ctx.quadraticCurveTo(x, h - bh, x + r, h - bh);
          ctx.closePath();
          ctx.fill();
        }
      }
      vizRaf = requestAnimationFrame(draw);
    };
    vizRaf = requestAnimationFrame(draw);
  }

  function stopViz() {
    if (vizRaf) { cancelAnimationFrame(vizRaf); vizRaf = null; }
  }

  function startFootViz() {
    stopFootViz();
    let idleAt = 0;
    const draw = () => {
      if (document.hidden) { footVizRaf = requestAnimationFrame(draw); return; }
      const c = $('#footViz');
      if (!c) { footVizRaf = requestAnimationFrame(draw); return; }
      const rect = c.getBoundingClientRect();
      if (rect.width > 0 && (c.width !== Math.round(rect.width) || c.height !== Math.round(rect.height))) {
        c.width = Math.round(rect.width);
        c.height = Math.round(rect.height);
      }
      const ctx = c.getContext('2d');
      const w = c.width, h = c.height;
      let an = EQG.analyser;
      if (!an) { try { ensureEqGraph(); an = EQG.analyser; } catch (e) {} }
      const col = (getComputedStyle(document.documentElement).getPropertyValue('--amb1').trim() || '255 122 46').replace(/\s+/g, ', ');
      if (!an || !S.playing) {
        const nowMs = performance.now();
        if (nowMs - idleAt < 110) { footVizRaf = requestAnimationFrame(draw); return; }
        idleAt = nowMs;
        ctx.clearRect(0, 0, w, h);
        const t = nowMs / 1000;
        const bars = Math.max(24, Math.floor(w / 6));
        const bw = w / bars;
        for (let i = 0; i < bars; i++) {
          const v = (Math.sin(t * 2 + i * 0.35) * 0.5 + 0.5) * 0.22 + 0.06;
          const bh = Math.max(2, v * h);
          const x = i * bw;
          ctx.fillStyle = 'rgba(' + col + ',0.4)';
          const r = Math.min(3, bw * 0.4);
          ctx.beginPath();
          ctx.moveTo(x + r, h - bh);
          ctx.lineTo(x + bw - r, h - bh);
          ctx.quadraticCurveTo(x + bw, h - bh, x + bw, h - bh + r);
          ctx.lineTo(x + bw, h);
          ctx.lineTo(x, h);
          ctx.lineTo(x, h - bh + r);
          ctx.quadraticCurveTo(x, h - bh, x + r, h - bh);
          ctx.closePath();
          ctx.fill();
        }
        footVizRaf = requestAnimationFrame(draw);
        return;
      }
      ctx.clearRect(0, 0, w, h);
      const data = new Uint8Array(an.frequencyBinCount);
      an.getByteFrequencyData(data);
      const bars = Math.max(24, Math.floor(w / 6));
      const bw = w / bars;
      const barW = Math.max(2, bw - 1.4);
      const half = Math.max(1, bars / 2);
      for (let i = 0; i < bars; i++) {
        // وزّع الترددات على كامل عرض الشريط بشكل متماثل
        const pos = (i < half ? i : bars - 1 - i) / half;
        const bin = Math.min(data.length - 1, Math.floor(pos * data.length));
        const v = (data[bin] || 0) / 255;
        const bh = Math.max(2, v * h * 0.92);
        const x = i * bw + (bw - barW) / 2;
        const grad = ctx.createLinearGradient(0, h - bh, 0, h);
        grad.addColorStop(0, 'rgba(' + col + ',0.85)');
        grad.addColorStop(1, 'rgba(' + col + ',0.15)');
        ctx.fillStyle = grad;
        const r = Math.min(3, barW * 0.4);
        ctx.beginPath();
        ctx.moveTo(x + r, h - bh);
        ctx.lineTo(x + barW - r, h - bh);
        ctx.quadraticCurveTo(x + barW, h - bh, x + barW, h - bh + r);
        ctx.lineTo(x + barW, h);
        ctx.lineTo(x, h);
        ctx.lineTo(x, h - bh + r);
        ctx.quadraticCurveTo(x, h - bh, x + r, h - bh);
        ctx.closePath();
        ctx.fill();
      }
      footVizRaf = requestAnimationFrame(draw);
    };
    footVizRaf = requestAnimationFrame(draw);
  }

  function stopFootViz() {
    if (footVizRaf) { cancelAnimationFrame(footVizRaf); footVizRaf = null; }
    const c = $('#footViz');
    if (c) {
      const ctx = c.getContext('2d');
      ctx.clearRect(0, 0, c.width, c.height);
    }
  }

  function syncPlayingClasses() {
    const id = S.current;
    document.querySelectorAll('.trow').forEach((el) => {
      const on = el.dataset.id === id;
      el.classList.toggle('is-on', on);
      el.classList.toggle('is-playing', on && S.playing);
    });
    document.querySelectorAll('.prow').forEach((el) => {
      const btn = el.querySelector('.prow-play');
      if (btn && el.dataset.id === id) btn.innerHTML = S.playing ? ICON.pause : ICON.play;
    });
  }

  function paintPlayer() {
    const t = currentTrack();
    const playBtn = $('#playBtn');
    if (playBtn) playBtn.innerHTML = S.playing ? ICON.pause : ICON.play;
    const plArt = $('#plArt');
    if (plArt) plArt.innerHTML = t ? art(t) : `<span class="art ph">${ICON.note}</span>`;
    const plTitle = $('#plTitle');
    if (plTitle) plTitle.textContent = t ? t.title : L('اختر أغنية');
    const plSub = $('#plSub');
    if (plSub) plSub.textContent = t ? (t.artist || L('فنان غير معروف')) + (t.album ? ' · ' + t.album : '') : 'Ben music';
    const sb = $('#shuffleBtn');
    if (sb) sb.classList.toggle('is-on', !!ST.settings.shuffle);
    const rep = ST.settings.repeat || 'off';
    const rb = $('#repeatBtn');
    if (rb) {
      rb.innerHTML = rep === 'one' ? ICON.repeat1 : ICON.repeat;
      rb.classList.toggle('is-on', rep !== 'off');
    }
    const vb = $('#volBtn');
    if (vb) {
      vb.innerHTML = audio.muted || ST.settings.volume <= 0 ? ICON.volOff : ICON.vol;
      vb.classList.toggle('is-muted', audio.muted);
    }
    const vr = $('#volRange');
    if (vr && document.activeElement !== vr) vr.value = ST.settings.volume;
    paintProgress();
    paintOverlay();
    try {
      const t = currentTrack();
      api.sendMiniState({
        title: t ? t.title : '',
        artist: t ? (t.artist || '') : '',
        album: t ? (t.album || '') : '',
        cover: t ? (t.cover || '') : '',
        playing: !!S.playing,
        shuffle: !!ST.settings.shuffle,
        repeat: ST.settings.repeat || 'off'
      });
    } catch (e) {}
  }

  /* ================= الرسم: الأقسام ================= */

  function activeTab() {
    const v = S.view;
    if (v.name === 'settings') return '';
    if (v.name !== 'collection') return v.name;
    if (v.kind === 'album') return 'albums';
    return 'playlists';
  }

  function renderTabs() {
    const host = $('#tabs');
    if (!host) return;
    const on = activeTab();
    host.innerHTML = TABS.map((t) => `<button class="tab${t.id === on ? ' is-on' : ''}" data-act="tab" data-tab="${t.id}">${L(t.label)}</button>`).join('');
  }

  function paintScan() {
    const bar = $('#scanbar');
    if (!bar) return;
    const sc = S.scan;
    if (!sc) {
      bar.hidden = true;
      return;
    }
    bar.hidden = false;
    const total = sc.total || 0;
    $('#scanfill').style.width = total ? Math.round((sc.done / total) * 100) + '%' : '100%';
    $('#scantext').textContent = total
      ? LF('جاري فحص الموسيقى… {done} / {total}', { done: Math.min(sc.done, total), total })
      : L('جاري فحص الموسيقى…');
  }

  function setView(v, keepScroll) {
    if (S.view && S.view.name === 'editor' && v.name !== 'editor') {
      try { audio.playbackRate = ST.settings.speed || 1; } catch (e) {}
      try { audio.volume = ST.settings.volume; } catch (e) {}
    }
    S.view = v;
    renderTabs();
    renderView(!keepScroll);
  }

  function openCollection(kind, key, from) {
    S.backTo = from || (S.view.name === 'collection' ? S.backTo : S.view.name) || 'home';
    S.view = { name: 'collection', kind, key: key || null };
    renderTabs();
    renderView(true);
  }

  function renderView(resetScroll, animate) {
    const el = $('#view');
    if (!el) return;
    closeMenu();
    const sc = el.scrollTop;
    let h = '';
    const v = S.view;
    if (v.name === 'home') h = viewHome();
    else if (v.name === 'songs') h = viewSongs();
    else if (v.name === 'playlists') h = viewPlaylists();
    else if (v.name === 'folders') h = viewFolders();
    else if (v.name === 'albums') h = viewAlbums();
    else if (v.name === 'discover') h = viewDiscover();
    else if (v.name === 'collection') h = viewCollection();
    else if (v.name === 'settings') h = viewSettings();
    else if (v.name === 'editor') h = viewEditor();
    el.innerHTML = h;
    el.scrollTop = resetScroll ? 0 : sc;
    if (animate !== false) {
      el.classList.remove('anim');
      void el.offsetWidth;
      el.classList.add('anim');
    }
    bindViewInputs();
    if (S.view.name === 'editor') initEditor();
    if (S.view.name === 'discover') {
      wireDiscoverScroll();
      if (S.albumOpen || S.artistOpen) stopDiscObserver();
      else { observeDiscMore(); ensureDiscMedia(); }
    }
  }

  function bindViewInputs() {
    const s = $('#songsSearch');
    if (s) s.addEventListener('input', () => {
      S.songsQuery = s.value;
      paintSongsList();
    });
    const so = $('#songsSort');
    if (so) so.addEventListener('change', () => {
      S.sort = so.value;
      paintSongsList();
    });
    if ($('#songsList')) paintSongsList();
    const os = $('#onlineSearch');
    if (os) {
      let timer = null;
      os.addEventListener('input', () => {
        clearTimeout(timer);
        timer = setTimeout(() => searchOnline(os.value), 450);
      });
    }
    const dm = $('#discMediaSearch');
    if (dm) {
      let dt = null;
      dm.addEventListener('input', () => {
        clearTimeout(dt);
        dt = setTimeout(() => { loadDiscAlbums(dm.value); }, 420);
      });
    }
    ['edStart', 'edEnd', 'edFadeIn', 'edFadeOut', 'edVol'].forEach((id) => {
      const el = $('#' + id);
      if (el) el.addEventListener('input', () => { if (id === 'edStart' || id === 'edEnd') drawEditorWave(); else syncEditorInputs(); });
    });
  }

  /* ================= الرسم: القطع ================= */

  function emptyState() {
    return `<div class="empty">
      <div class="empty-ic">${ICON.note}</div>
      <h2>${L('مكتبتك فارغة')}</h2>
      <p>${L('أضف مجلدًا فيه ملفات موسيقى من جهازك، وسنقرأ الأغاني والألبومات والصور تلقائيًا.')}</p>
      <button class="btn primary" data-act="add-folder">${ICON.plus} ${L('إضافة مجلد')}</button>
    </div>`;
  }

  function trow(t, i, listName, opts = {}) {
    const on = S.current === t.id;
    const icon = on && S.playing ? ICON.pause : ICON.play;
    return `<div class="trow${on ? ' is-on' : ''}${on && S.playing ? ' is-playing' : ''}" data-act="play-track" data-id="${t.id}" data-list="${listName}">
      ${on ? `<span class="eq"><i></i><i></i><i></i></span>` : `<span class="tnum">${i + 1}</span>`}
      <button class="tplay" data-act="play-track" data-id="${t.id}" data-list="${listName}" title="${L('تشغيل')}">${icon}</button>
      <span class="tart">${art(t)}</span>
      <span class="tmain"><b>${esc(t.title)}</b><small>${esc(t.artist || L('فنان غير معروف'))}</small></span>
      ${opts.album ? `<span class="talb">${esc(t.album || '')}</span>` : ''}
      <span class="tdur">${t.duration ? fmt(t.duration) : '--:--'}</span>
      <button class="tmore" data-act="track-menu" data-id="${t.id}" data-pl="${opts.playlistId || ''}" title="${L('خيارات')}">${ICON.more}</button>
    </div>`;
  }

  function prow(t, listName) {
    const on = S.current === t.id && S.playing;
    return `<div class="prow" data-act="play-track" data-id="${t.id}" data-list="${listName}">
      <button class="prow-play" data-act="play-track" data-id="${t.id}" data-list="${listName}">${on ? ICON.pause : ICON.play}</button>
      <span class="prow-txt"><b>${esc(t.title)}</b><span>${esc(t.artist || L('فنان غير معروف'))}</span></span>
      <span class="tart">${art(t)}</span>
    </div>`;
  }

  /* ================= الرسم: الصفحات ================= */

  function viewHome() {
    const add = addedList();
    const fav = favorites();
    const most = mostPlayed();
    const feat = featured();
    let h = T.length ? `<button class="home-shuffle-fab" data-act="shuffle-list" data-list="all" title="${L('تشغيل عشوائي')}">${ICON.shuffle}<span>${L('تشغيل عشوائي')}</span></button>` : '';

    if (!T.length) {
      h += S.scan ? `<div class="empty small"><p>${L('جاري فحص الموسيقى في جهازك…')}</p></div>` : emptyState();
      return h;
    }

    if (add.length) {
      h += `<div class="sec-head"><h2>${L('أضيف حديثاً')}</h2><button class="sec-more" data-act="open" data-kind="added" title="${L('عرض الكل')}">${ICON.chev}</button></div>
      <div class="hscroll">${add.slice(0, 12).map((t) => `<div class="sq-card" data-act="play-track" data-id="${t.id}" data-list="added"><div class="sq-art">${art(t)}<span class="ov">${ICON.play}</span></div><div class="sq-title">${esc(t.title)}</div><div class="sq-sub">${esc(t.artist || L('فنان غير معروف'))}</div></div>`).join('')}</div>`;
    }
    if (fav.length) {
      h += `<div class="sec-head"><h2>${L('المفضل لدي')}</h2><button class="sec-more" data-act="open" data-kind="favorites" title="${L('عرض الكل')}">${ICON.chev}</button></div>
      <div class="rowlist two">${fav.slice(0, 6).map((t) => prow(t, 'favorites')).join('')}</div>`;
    }
    if (most.length) {
      h += `<div class="sec-head"><h2>${L('الأكثر تشغيلاً')}</h2><button class="sec-more" data-act="open" data-kind="most" title="${L('عرض الكل')}">${ICON.chev}</button></div>
      <div class="hscroll">${most.slice(0, 10).map((t) => `<div class="circ-card" data-act="play-track" data-id="${t.id}" data-list="most"><div class="circ-art">${art(t)}<span class="ov">${ICON.play}</span></div><div class="circ-title">${esc(t.title)}</div><div class="circ-meta">${ICON.queue}<span>${playCount(t.id)}</span></div></div>`).join('')}</div>`;
    }
    if (feat.length) {
      h += `<div class="sec-head"><h2>${L('مميزة')}</h2><button class="home-shuffle-fab" data-act="shuffle-list" data-list="featured">${ICON.shuffle}<span>${L('تبديل عشوائي')}</span></button></div>
      <div class="rowlist two">${feat.slice(0, 6).map((t) => prow(t, 'featured')).join('')}</div>`;
    }
    return h;
  }

  async function loadDiscover(force) {
    if (!api.discoverGet) return;
    if (S.discover && S.discover.loading) return;
    if (!force && S.discover && S.discover.data) return;
    S.discover = Object.assign({}, S.discover || {}, { loading: true });
    if (!S.discover.data) renderView(false, false);
    else paintDiscoverLoading(true);
    let res = null;
    try { res = await api.discoverGet(!!force); } catch (e) { res = null; }
    S.discover = { data: res, loading: false };
    S.discDone = {};
    S.discBusy = false;
    S.discOffset = {};
    ['trending', 'spotify', 'forYou'].forEach((k) => {
      const o = res && res.offsets && typeof res.offsets[k] === 'number' ? res.offsets[k] : Math.min(10, ((res && res[k]) || []).length);
      S.discOffset[k] = o;
    });
    if (S.view.name === 'discover') renderView(false, false);
  }

  function discCard(o) {
    addOnlineTrack(o);
    return `<div class="dcard" data-act="play-online" data-id="${esc(o.id)}">
      <div class="dcard-art">
        ${o.cover ? `<img class="art" src="${esc(o.cover)}" alt="" loading="lazy" />` : `<span class="art ph">${ICON.note}</span>`}
        ${o.rank ? `<span class="dcard-rank">${o.rank}</span>` : ''}
        <button class="dcard-dl" data-act="download-online" data-id="${esc(o.id)}" title="${L('تنزيل')}">${ICON.download}</button>
        <span class="dcard-play">${ICON.play}</span>
      </div>
      <b class="dcard-title">${esc(o.title)}</b>
      <small class="dcard-sub">${esc(o.artist || L('فنان غير معروف'))}</small>
    </div>`;
  }

  let discObserver = null;
  function stopDiscObserver() {
    if (discObserver) { try { discObserver.disconnect(); } catch (e) {} discObserver = null; }
  }
  function observeDiscMore() {
    stopDiscObserver();
    const root = $('#view');
    const more = $('#discMore');
    if (!root || !more || typeof IntersectionObserver === 'undefined') return;
    discObserver = new IntersectionObserver((entries) => {
      for (const en of entries) {
        if (en.isIntersecting) { loadMoreDiscover(); break; }
      }
    }, { root, rootMargin: '0px 0px 320px 0px', threshold: 0.01 });
    discObserver.observe(more);
  }

  function paintDiscoverMore(on) {
    const el = $('#discMore');
    if (!el) return;
    el.classList.toggle('is-loading', !!on);
    el.textContent = on ? L('جاري تحميل المزيد…') : L('اسحب للأسفل أو اضغط لتحميل المزيد');
  }

  function wireDiscoverScroll() {
    const el = $('#view');
    if (!el) return;
    if (el._discScroll) el.removeEventListener('scroll', el._discScroll);
    el._discScroll = () => {
      if (S.view.name !== 'discover' || S.albumOpen || S.discBusy) return;
      if (el.scrollTop + el.clientHeight >= el.scrollHeight - 360) loadMoreDiscover();
    };
    el.addEventListener('scroll', el._discScroll, { passive: true });
  }

  async function loadMoreDiscover() {
    if (S.albumOpen || S.artistOpen) return;
    const d = S.discover && S.discover.data;
    if (!d || !api.discoverMore || S.discBusy) return;
    const secs = ['trending', 'spotify', 'forYou'];
    const offs = S.discOffset || (S.discOffset = {});
    const has = (k) => !!document.querySelector(`.disc-sec[data-sec="${k}"]`);
    const todo = secs.filter((k) => has(k) && !(S.discDone && S.discDone[k]) && (d[k] || []).length < 60);
    const more = $('#discMore');
    if (!todo.length) {
      if (more) { more.textContent = L('لا المزيد'); more.classList.add('is-done'); }
      stopDiscObserver();
      return;
    }
    S.discBusy = true;
    paintDiscoverMore(true);
    const results = await Promise.all(todo.map(async (k) => {
      const off = typeof offs[k] === 'number' ? offs[k] : (d[k] || []).length;
      let res = null;
      try { res = await api.discoverMore(k, off); } catch (e) { res = null; }
      return { k, res, off };
    }));
    let addedAny = false;
    let failed = false;
    for (const { k, res, off } of results) {
      if (S.view.name !== 'discover' || S.albumOpen || S.artistOpen) break;
      if (!res || res.error) { failed = true; continue; }
      offs[k] = typeof res.nextOffset === 'number' ? res.nextOffset : off + 8;
      const items = res.items || [];
      if (items.length) {
        addedAny = true;
        items.forEach((o) => addOnlineTrack(o));
        const grid = document.querySelector(`.disc-sec[data-sec="${k}"] .disc-grid`);
        if (grid) grid.insertAdjacentHTML('beforeend', items.map(discCard).join(''));
        d[k] = (d[k] || []).concat(items);
      }
      if (res.done) {
        S.discDone = S.discDone || {};
        S.discDone[k] = true;
      } else if (!items.length) {
        failed = true;
      }
    }
    S.discBusy = false;
    const doneAll = secs.every((k) => !has(k) || (S.discDone && S.discDone[k]) || (d[k] || []).length >= 60);
    const m2 = $('#discMore');
    if (doneAll) {
      if (m2) { m2.textContent = L('لا المزيد'); m2.classList.add('is-done'); }
      stopDiscObserver();
    } else if (failed && !addedAny) {
      if (m2) { m2.classList.remove('is-loading'); m2.textContent = L('تعذر تحميل المزيد. اضغط لإعادة المحاولة'); }
      stopDiscObserver();
    } else {
      paintDiscoverMore(false);
      if (S.view.name === 'discover' && !S.albumOpen && !S.artistOpen) observeDiscMore();
    }
  }

  /* ----- ألبومات وفنانون (بحث واستماع) ----- */

  function discAlbumCard(a) {
    return `<button class="dalbum" data-act="disc-album" data-id="${esc(a.id)}" title="${esc(a.title)}">
      <span class="dalbum-art">${a.cover ? `<img class="art" src="${esc(a.cover)}" alt="" loading="lazy" />` : `<span class="art ph">${ICON.note}</span>`}<span class="dalbum-play">${ICON.play}</span></span>
      <b>${esc(a.title)}</b>
      <small>${esc(a.artist || L('فنان غير معروف'))}${a.tracks ? ' · ' + LF('الأغاني {n}', { n: a.tracks }) : ''}</small>
    </button>`;
  }

  function discAlbumsHTML() {
    if (S.mediaAlbums === undefined || S.mediaAlbums === null) return `<div class="disc-wait">${L('جاري جلب الألبومات…')}</div>`;
    if (!S.mediaAlbums.length) return `<div class="disc-wait">${L('لا ألبومات. جرّب اسم فنان أو ألبوم آخر.')}</div>`;
    return S.mediaAlbums.map(discAlbumCard).join('');
  }

  function paintDiscAlbums() {
    const host = $('#discAlbums');
    if (host) host.innerHTML = discAlbumsHTML();
  }

  async function loadDiscAlbums(q) {
    if (!api.mediaSearch) return;
    S.mediaQuery = q == null ? (S.mediaQuery || '') : String(q);
    const qt = S.mediaQuery.trim();
    if (!qt) {
      S.mediaAlbums = [];
      paintDiscAlbums();
      return;
    }
    S.mediaAlbums = null;
    paintDiscAlbums();
    let res = null;
    try { res = await api.mediaSearch(qt); } catch (e) { res = null; }
    if (S.mediaQuery.trim() !== qt) return;
    S.mediaAlbums = (res && res.albums) || [];
    paintDiscAlbums();
  }

  function ensureDiscMedia() {
    if (api.mediaSearch) {
      if (S.mediaAlbums === undefined) loadDiscAlbums(S.mediaQuery || '');
      else paintDiscAlbums();
    }
    if (api.mediaArtists) {
      if (S.mediaArtists === undefined) loadDiscArtists();
      else paintDiscArtists();
    }
  }

  async function openDiscAlbum(id) {
    const info = (S.mediaAlbums || []).find((a) => String(a.id) === String(id))
      || (((S.artistOpen && S.artistOpen.albums) || []).find((a) => String(a.id) === String(id)))
      || { id: String(id), title: '', artist: '', cover: '' };
    S.albumOpen = { id: String(id), title: info.title, artist: info.artist, cover: info.cover, tracks: [], loading: true };
    renderView(true, false);
    let res = null;
    try { res = api.mediaAlbum ? await api.mediaAlbum(id) : null; } catch (e) { res = null; }
    if (!S.albumOpen || S.albumOpen.id !== String(id)) return;
    const tracks = (res && res.tracks) || [];
    tracks.forEach((o) => addOnlineTrack(o));
    S.albumOpen = {
      id: String(id),
      title: (res && res.title) || info.title,
      artist: (res && res.artist) || info.artist,
      cover: (res && res.cover) || info.cover,
      tracks,
      loading: false
    };
    renderView(false, false);
  }

  function viewDiscAlbum() {
    const a = S.albumOpen;
    if (!a) return '';
    const rows = a.loading
      ? `<div class="disc-wait">${L('جاري جلب أغاني الألبوم…')}</div>`
      : (a.tracks.length
        ? `<div class="tlist">${a.tracks.map((o) => `<div class="trow online-row" data-act="play-online" data-id="${esc(o.id)}">
            <span class="tart" data-act="play-online" data-id="${esc(o.id)}">${o.cover ? `<img class="art" src="${esc(o.cover)}" alt="" loading="lazy" />` : `<span class="art ph">${ICON.note}</span>`}</span>
            <span class="tmain"><b>${esc(o.title)}</b><small>${esc(o.artist || '')}${o.duration ? ' · ' + fmt(o.duration) : ''}</small></span>
            <button class="tplay" data-act="download-online" data-id="${esc(o.id)}" title="${L('تنزيل')}">${ICON.download}</button>
            <button class="tplay" data-act="play-online" data-id="${esc(o.id)}" title="${L('تشغيل')}">${ICON.play}</button>
          </div>`).join('')}</div>`
        : `<div class="empty small"><p>${L('لا نتائج.')}</p></div>`);
    return `<div class="disc-page disc-album-view">
      <button class="back-btn" data-act="disc-album-back" style="align-self:flex-start;margin:0">${ICON.chev} ${L('رجوع إلى الألبومات')}</button>
      <div class="dalbum-page">
        <div class="dalbum-hero">
          <div class="dalbum-hero-art">${a.cover ? `<img class="art" src="${esc(a.cover)}" alt="" />` : `<span class="art ph">${ICON.note}</span>`}</div>
          <div class="dalbum-hero-txt">
            <small>${L('ألبوم')}</small>
            <h1>${esc(a.title || L('ألبوم غير معروف'))}</h1>
            <p>${esc(a.artist || L('فنان غير معروف'))}${a.tracks.length ? ' · ' + LF('الأغاني {n}', { n: a.tracks.length }) : ''}</p>
          </div>
        </div>
        <div class="dalbum-tracks">${rows}</div>
      </div>
    </div>`;
  }

  /* ----- أشهر المغنين والرابرز ----- */

  function discArtistCard(a, i) {
    return `<button class="dartist" data-act="disc-artist" data-id="${esc(a.id)}" title="${esc(a.name)}">
      <span class="dartist-art">${a.picture ? `<img class="art" src="${esc(a.picture)}" alt="" loading="lazy" />` : `<span class="art ph">${ICON.note}</span>`}<span class="dartist-play">${ICON.play}</span></span>
      <b>${esc(a.name)}</b>
      ${i != null ? `<small>#${i + 1}</small>` : ''}
    </button>`;
  }

  function discArtistsHTML() {
    if (S.mediaArtists === undefined || S.mediaArtists === null) return `<div class="disc-wait">${L('جاري جلب المغنين…')}</div>`;
    if (!S.mediaArtists.length) return `<div class="disc-wait">${L('لا مغنين.')}</div>`;
    return S.mediaArtists.map((a, i) => discArtistCard(a, i)).join('');
  }

  function paintDiscArtists() {
    const host = $('#discArtists');
    if (host) host.innerHTML = discArtistsHTML();
  }

  async function loadDiscArtists() {
    if (!api.mediaArtists) return;
    S.mediaArtists = null;
    paintDiscArtists();
    let res = null;
    try { res = await api.mediaArtists(); } catch (e) { res = null; }
    S.mediaArtists = (res && res.artists) || [];
    paintDiscArtists();
  }

  async function openDiscArtist(id) {
    const info = (S.mediaArtists || []).find((a) => String(a.id) === String(id)) || { id: String(id), name: '', picture: '', fans: 0 };
    S.albumOpen = null;
    S.artistOpen = { id: String(id), name: info.name, picture: info.picture, fans: info.fans || 0, tracks: [], albums: [], loading: true };
    renderView(true, false);
    let res = null;
    try { res = api.mediaArtist ? await api.mediaArtist(id) : null; } catch (e) { res = null; }
    if (!S.artistOpen || S.artistOpen.id !== String(id)) return;
    const tracks = (res && res.tracks) || [];
    tracks.forEach((o) => addOnlineTrack(o));
    S.artistOpen = {
      id: String(id),
      name: (res && res.name) || info.name,
      picture: info.picture,
      fans: info.fans || 0,
      tracks,
      albums: (res && res.albums) || [],
      loading: false
    };
    renderView(false, false);
  }

  function viewDiscArtist() {
    const a = S.artistOpen;
    if (!a) return '';
    const rows = a.loading
      ? `<div class="disc-wait">${L('جاري جلب أغاني الفنان…')}</div>`
      : (a.tracks.length
        ? `<div class="tlist">${a.tracks.map((o) => `<div class="trow online-row" data-act="play-online" data-id="${esc(o.id)}">
            <span class="tart" data-act="play-online" data-id="${esc(o.id)}">${o.cover ? `<img class="art" src="${esc(o.cover)}" alt="" loading="lazy" />` : `<span class="art ph">${ICON.note}</span>`}</span>
            <span class="tmain"><b>${esc(o.title)}</b><small>${esc(o.artist || '')}${o.duration ? ' · ' + fmt(o.duration) : ''}</small></span>
            <button class="tplay" data-act="download-online" data-id="${esc(o.id)}" title="${L('تنزيل')}">${ICON.download}</button>
            <button class="tplay" data-act="play-online" data-id="${esc(o.id)}" title="${L('تشغيل')}">${ICON.play}</button>
          </div>`).join('')}</div>`
        : `<div class="empty small"><p>${L('لا نتائج.')}</p></div>`);
    const albs = (!a.loading && a.albums && a.albums.length)
      ? `<div class="sec-head"><h2>${L('ألبومات الفنان')}</h2></div><div class="disc-albums">${a.albums.map(discAlbumCard).join('')}</div>`
      : '';
    return `<div class="disc-page disc-artist-view">
      <button class="back-btn" data-act="disc-artist-back" style="align-self:flex-start;margin:0">${ICON.chev} ${L('رجوع إلى المغنين')}</button>
      <div class="dalbum-hero">
        <div class="dalbum-hero-art dartist-hero-art">${a.picture ? `<img class="art" src="${esc(a.picture)}" alt="" />` : `<span class="art ph">${ICON.note}</span>`}</div>
        <div class="dalbum-hero-txt">
          <small>${L('فنان')}</small>
          <h1>${esc(a.name || L('فنان غير معروف'))}</h1>
          <p>${L('أشهر أغانيه')}${a.tracks.length ? ' · ' + LF('الأغاني {n}', { n: a.tracks.length }) : ''}</p>
        </div>
      </div>
      ${albs}
      ${rows}
    </div>`;
  }

  function paintDiscoverLoading(on) {
    const btn = $('#discRefresh');
    if (btn) {
      btn.disabled = !!on;
      btn.classList.toggle('is-loading', !!on);
    }
  }

  function viewDiscover() {
    if (S.albumOpen) return viewDiscAlbum();
    if (S.artistOpen) return viewDiscArtist();
    const d = (S.discover && S.discover.data) || null;
    const loading = !d || (S.discover && S.discover.loading);
    let h = `<div class="disc-page">
      <div class="disc-head">
        <div class="disc-head-txt">
          <h1>${L('استكشاف')}</h1>
          <p>${L('ترند العالم، الأكثر استماعًا على Spotify، ومقترحات حسب ذوقك.')}</p>
        </div>
        <button class="disc-refresh${loading && d ? ' is-loading' : ''}" id="discRefresh" data-act="discover-refresh" title="${L('تحديث')}">${ICON.scan}<span>${L('تحديث')}</span></button>
      </div>`;
    h += `<div class="disc-media">
      <div class="search disc-search"><span>${ICON.search}</span><input id="discMediaSearch" placeholder="${L('ابحث عن ألبوم أو فنان…')}" value="${esc(S.mediaQuery || '')}" /></div>
      <div class="disc-albums" id="discAlbums">${discAlbumsHTML()}</div>
    </div>`;
    h += `<div class="disc-artists">
      <div class="disc-sec-head"><h2>${L('أشهر المغنين والرابرز')}</h2><span>${L('الأكثر شهرة عالميًا الآن')}</span></div>
      <div class="disc-artists-grid" id="discArtists">${discArtistsHTML()}</div>
    </div>`;
    if (!d) {
      h += `<div class="disc-skel">${'<div class="disc-skel-card"><i></i><b></b><span></span></div>'.repeat(5)}</div>
        <p class="disc-wait">${L('جاري جلب الترند والمقترحات من الإنترنت…')}</p>`;
      return h + '</div>';
    }
    const section = (key, title, sub, items, badge) => {
      if (!items || !items.length) return '';
      return `<section class="disc-sec" data-sec="${key}">
        <div class="disc-sec-head"><h2>${badge ? `<span class="disc-sec-badge">${badge}</span>` : ''}${title}</h2><span>${sub}</span></div>
        <div class="disc-grid">${items.map(discCard).join('')}</div>
      </section>`;
    };
    const tr = d.trending || [];
    const basis = (d.topArtists && d.topArtists.length) ? d.topArtists.join('، ') : '';
    h += section('trending', L('ترند العالم الآن'), L('الأكثر استماعًا حول العالم'), tr, '🔥');
    h += section('spotify', L('مشهور على Spotify'), L('أعلى 10 عالميًا اليوم'), d.spotify, 'Spotify');
    h += section('forYou', L('مقترحات لك'), basis ? LF('حسب ما تستمع له: {names}', { names: basis }) : L('اختيارات قد تعجبك'), d.forYou, '♫');
    if (!top && !(d.spotify && d.spotify.length) && !(d.forYou && d.forYou.length)) h += `<div class="empty small"><p>${L('تعذر جلب البيانات. تحقق من الاتصال وأعد المحاولة.')}</p></div>`;
    else h += `<div class="disc-more" id="discMore" data-act="disc-more" role="button">${L('اسحب للأسفل أو اضغط لتحميل المزيد')}</div>`;
    return h + '</div>';
  }

  function viewSongs() {
    const opts = [['title', 'الاسم'], ['artist', 'الفنان'], ['album', 'الألبوم'], ['recent', 'أضيف حديثاً'], ['plays', 'الأكثر تشغيلاً'], ['duration', 'المدة']];
    return `<div class="page-head">
      <h1>${L('الأغاني')} <span class="count" id="songsCount">${T.length}</span></h1>
      <div class="tools">
        <div class="search"><span>${ICON.search}</span><input id="songsSearch" placeholder="${L('بحث عن أغنية أو فنان…')}" value="${esc(S.songsQuery)}" /></div>
        <button class="home-shuffle-fab" data-act="shuffle-list" data-list="songs">${ICON.shuffle}<span>${L('تشغيل عشوائي')}</span></button>
        <select id="songsSort">${opts.map(([v, l]) => `<option value="${v}"${S.sort === v ? ' selected' : ''}>${L(l)}</option>`).join('')}</select>
      </div>
    </div>
    <div class="online-search">
      <h2>${L('بحث في الإنترنت')}</h2>
      <div class="search"><span>${ICON.search}</span><input id="onlineSearch" placeholder="${L('ابحث عن أي أغنية…')}" /></div>
      <div id="onlineResults"></div>
    </div>
    <div class="tlist" id="songsList"></div>`;
  }

  function paintSongsList() {
    const host = $('#songsList');
    if (!host) return;
    const q = S.songsQuery.trim().toLowerCase();
    const list = T.filter((t) => !q || (t.title + ' ' + (t.artist || '') + ' ' + (t.album || '')).toLowerCase().includes(q));
    list.sort(SORTERS[S.sort] || SORTERS.title);
    S.songsList = list;
    host.innerHTML = list.length
      ? list.map((t, i) => trow(t, i, 'songs', { album: true })).join('')
      : `<div class="empty small"><p>${L('لا نتائج.')}</p></div>`;
    const c = $('#songsCount');
    if (c) c.textContent = list.length === T.length ? String(T.length) : `${list.length} / ${T.length}`;
  }

  function addOnlineTrack(o) {
    if (byId.has(o.id)) return byId.get(o.id);
    const t = { id: o.id, title: o.title, artist: o.artist || '', album: o.album || '', duration: o.duration || 0, cover: o.cover || '', url: o.stream || o.preview, online: true, videoId: o.videoId || '' };
    // لا تضيف أغاني الإنترنت إلى المكتبة/القوائم — تبقى متاحة للبث فقط.
    byId.set(t.id, t);
    return t;
  }

  async function searchOnline(q) {
    const host = $('#onlineResults');
    if (!host) return;
    if (!q || !q.trim()) { host.innerHTML = ''; return; }
    host.innerHTML = `<div class="empty small"><p>${L('جاري البحث…')}</p></div>`;
    let au = api.ytmSearch ? await api.ytmSearch(q.trim()) : [];
    if ((!au || !au.length) && api.audiusSearch) au = await api.audiusSearch(q.trim());
    if (api.diagLog) api.diagLog('search q=' + q + ' results=' + (au ? au.length : 0));
    toast('YouTube: ' + (au ? au.length : 0));
    let html = '';
    if (au && au.length) {
      html += au.map((o) => { addOnlineTrack(o); return `<div class="trow online-row" data-act="play-online" data-id="${esc(o.id)}" style="cursor:pointer">
        <span class="tart" data-act="play-online" data-id="${esc(o.id)}">${o.cover ? `<img class="art" src="${esc(o.cover)}" alt="" />` : `<span class="art ph">${ICON.note}</span>`}</span>
        <span class="tmain"><b>${esc(o.title)}</b><small>${esc(o.artist || '')} · ${L('كاملة')}${o.original === false ? ' · ' + L('نسخة') : ''}</small></span>
        <button class="tplay" data-act="download-online" data-id="${esc(o.id)}" title="${L('تنزيل')}">${ICON.download}</button>
        <button class="tplay" data-act="play-online" data-id="${esc(o.id)}" title="${L('تشغيل')}">${ICON.play}</button>
      </div>`; }).join('');
    }
    if (!html) html = `<div class="empty small"><p>${L('لا نتائج.')}</p></div>`;
    host.innerHTML = html;
  }

  function viewPlaylists() {
    const cards = [
      { kind: 'favorites', title: L('المفضل لدي'), n: favorites().length, cls: 'g-pink', cover: (favorites().find((t) => t.cover) || {}).cover || '' },
      { kind: 'added', title: L('أضيف حديثاً'), n: addedList().length, cls: 'g-teal', cover: (addedList().find((t) => t.cover) || {}).cover || '' },
      { kind: 'recent', title: L('تم تشغيله حديثاً'), n: recentPlayed().length, cls: 'g-indigo', cover: (recentPlayed().find((t) => t.cover) || {}).cover || '' },
      { kind: 'most', title: L('الأكثر تشغيلاً'), n: mostPlayed().length, cls: 'g-orange', cover: (mostPlayed().find((t) => t.cover) || {}).cover || '' }
    ];
    const pls = ST.playlists;
    return `<div class="page-head">
      <h1>${L('قائمة التشغيل')} <span class="count">${pls.length + 4}</span></h1>
      <div class="tools"><button class="btn primary" data-act="new-playlist">${ICON.plus} ${L('قائمة جديدة')}</button></div>
    </div>
    <div class="pl-grid">${cards.map((c) => `<div class="pl-card ${c.cls}" data-act="open" data-kind="${c.kind}">
      <button class="pl-dots" data-act="auto-playlist-menu" data-kind="${c.kind}" title="${L('خيارات')}">${ICON.more}</button>
      <div><h3>${c.title}</h3><div class="pl-n">${LF('الأغاني {n}', { n: c.n })}</div></div>
      <span class="pl-deco ${c.cover ? '' : 'plain'}">${c.cover ? `<img class="art" src="${c.cover}" alt="" />` : ICON.note}</span>
    </div>`).join('')}</div>
    ${pls.length ? `<div class="pl-result" style="align-items:flex-start"><span>${LF('قوائم تشغيلي ({n})', { n: pls.length })}</span></div>
      <div class="tlist">${pls.map((p) => {
        const tr = live(p.trackIds);
        const cover = (tr.find((t) => t.cover) || {}).cover || '';
        return `<div class="pl-row" data-act="open" data-kind="playlist" data-key="${p.id}">
          ${cover ? `<span class="tart"><img class="art" src="${cover}" alt="" /></span>` : `<span class="fnote">${ICON.note}</span>`}
          <span class="tmain"><b>${esc(p.name)}</b><small>${LF('الأغاني {n}', { n: tr.length })}</small></span>
          <button class="tmore" data-act="playlist-menu" data-id="${p.id}" title="${L('خيارات')}">${ICON.more}</button>
        </div>`;
      }).join('')}</div>` : ''}`;
  }

  function viewFolders() {
    const list = ST.folders;
    return `<div class="page-head">
      <h1>${L('مجلدات')} <span class="count">${list.length}</span></h1>
      <div class="tools">
        <button class="btn primary" data-act="add-folder">${ICON.plus} ${L('إضافة مجلد')}</button>
        <button class="btn" data-act="scan">${ICON.scan} ${L('إعادة الفحص')}</button>
      </div>
    </div>
    ${list.length ? `<div class="tlist">${list.map((p) => `<div class="frow">
      <span class="fic">${ICON.folder}</span>
      <span class="tmain"><b>${esc(pathName(p))}</b><small dir="ltr">${esc(p)}</small></span>
      <span class="fcount">${LF('الأغاني {n}', { n: folderCount(p) })}</span>
      <button class="tmore" data-act="folder-menu" data-path="${esc(p)}" title="${L('خيارات')}">${ICON.more}</button>
    </div>`).join('')}</div>` : `<div class="empty small"><p>${L('لا مجلدات بعد. اضغط "إضافة مجلد" واختر مجلد الموسيقى في جهازك.')}</p></div>`}`;
  }

  function viewAlbums() {
    const list = albums();
    if (!list.length) return `<div class="empty small"><p>${L('لا ألبومات بعد.')}</p></div>`;
    return `<div class="page-head"><h1>${L('الألبومات')} <span class="count">${list.length}</span></h1></div>
    <div class="grid">${list.map((a) => `<div class="album-card" data-act="open" data-kind="album" data-key="${esc(a.name)}">
      <div class="al-art">${a.cover ? `<img class="art" src="${a.cover}" alt="" />` : `<span class="art ph">${ICON.note}</span>`}<span class="ov">${ICON.play}</span></div>
      <h3>${esc(a.name || L('ألبوم غير معروف'))}</h3>
      <p>${esc(a.artist || L('فنان غير معروف'))} · ${LF('الأغاني {n}', { n: a.tracks.length })}</p>
    </div>`).join('')}</div>`;
  }

  function viewCollection() {
    const c = collectionData(S.view);
    if (!c) return `<div class="empty small"><p>${L('هذه القائمة غير موجودة.')}</p></div>`;
    const plId = c.playlist ? c.playlist.id : '';
    return `<button class="back-btn" data-act="back">${ICON.chev} ${L('رجوع')}</button>
    <div class="coll-hero ${c.cls}">
      ${c.cover ? `<div class="hero-bg" style="background-image:url('${c.cover}')"></div>` : ''}
      <div class="coll-art">${c.cover ? `<img class="art" src="${c.cover}" alt="" />` : `<span class="art ph">${ICON.note}</span>`}</div>
      <h1>${esc(c.title)}</h1>
      <div class="coll-sub">${c.sub ? esc(c.sub) + ' · ' : ''}${LF('الأغاني {n}', { n: c.tracks.length })}</div>
      <div class="coll-actions">
        <button class="btn primary" data-act="play-list" data-list="coll">${ICON.play} ${L('تشغيل')}</button>
        <button class="home-shuffle-fab" data-act="shuffle-list" data-list="coll">${ICON.shuffle}<span>${L('تبديل عشوائي')}</span></button>
      </div>
    </div>
    <div class="tlist">${c.tracks.length
      ? c.tracks.map((t, i) => trow(t, i, 'coll', { playlistId: plId })).join('')
      : `<div class="empty small"><p>${L('لا أغاني في هذه القائمة بعد.')}</p></div>`}</div>`;
  }

  /* ================= القوائم المنبثقة والنوافذ ================= */

  function closeMenu() {
    if (menuEl) {
      menuEl.remove();
      menuEl = null;
    }
  }

  function openMenu(x, y, items) {
    closeMenu();
    const m = document.createElement('div');
    m.className = 'menu';
    m.innerHTML = items.map((it, i) => (it.sep ? '<div class="msep"></div>' : `<button class="mitem${it.danger ? ' danger' : ''}" data-mi="${i}">${it.icon ? `<span class="mico">${it.icon}</span>` : ''}<span>${esc(it.label)}</span></button>`)).join('');
    document.body.appendChild(m);
    const r = m.getBoundingClientRect();
    const left = Math.max(8, Math.min(x, window.innerWidth - r.width - 8));
    const top = Math.max(8, Math.min(y, window.innerHeight - r.height - 8));
    m.style.left = left + 'px';
    m.style.top = top + 'px';
    m.addEventListener('click', (e) => {
      const b = e.target.closest('[data-mi]');
      if (!b) return;
      const it = items[Number(b.dataset.mi)];
      closeMenu();
      if (it && it.onClick) it.onClick();
    });
    m.addEventListener('contextmenu', (e) => e.preventDefault());
    menuEl = m;
  }

  function menuNear(el, items) {
    const r = el.getBoundingClientRect();
    openMenu(r.left - 210, r.bottom + 6, items);
  }

  function modal(html) {
    return new Promise((resolve) => {
      const back = document.createElement('div');
      back.className = 'modal-back';
      back.innerHTML = `<div class="modal"><button class="modal-x" data-modal="cancel" title="${L('إغلاق')}" aria-label="${L('إغلاق')}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>${html}</div>`;
      document.body.appendChild(back);
      back.addEventListener('click', (e) => {
        if (e.target === back) {
          back.remove();
          resolve(null);
          return;
        }
        const b = e.target.closest('[data-modal]');
        if (!b) return;
        const act = b.dataset.modal;
        const input = back.querySelector('input');
        const val = act === 'ok' ? (input ? input.value.trim() : true) : null;
        if (act === 'ok' && input && !val) {
          input.focus();
          return;
        }
        back.remove();
        resolve(val);
      });
      const inp = back.querySelector('input');
      if (inp) {
        inp.focus();
        inp.select();
        inp.addEventListener('keydown', (e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            const ok = back.querySelector('[data-modal="ok"]');
            if (ok) ok.click();
          }
        });
      }
    });
  }

  function askText(title, placeholder, value) {
    return modal(`<h3>${esc(title)}</h3>
      <input class="minput" placeholder="${esc(placeholder || '')}" value="${esc(value || '')}" maxlength="60" />
      <div class="mrow"><button class="btn primary" data-modal="ok">${L('حفظ')}</button><button class="btn" data-modal="cancel">${L('إلغاء')}</button></div>`);
  }

  function askConfirm(title, text, okLabel) {
    return modal(`<h3>${esc(title)}</h3><p class="mtext">${esc(text)}</p>
      <div class="mrow"><button class="btn danger" data-modal="ok">${esc(okLabel || L('حذف'))}</button><button class="btn" data-modal="cancel">${L('إلغاء')}</button></div>`);
  }

  async function showProblems() {
    const list = problems;
    const body = list.length
      ? `<div class="plist">${list.map((p) => `<div class="pitem"><span>${esc(pathName(p.path))}</span><small dir="ltr">${esc(p.path)}</small></div>`).join('')}</div>`
      : `<p class="mtext">${L('لا توجد مشاكل. كل ملفات الموسيقى تعمل.')}</p>`;
    await modal(`<h3>${L('المشاكل')} <span class="count">${list.length}</span></h3>${body}`);
  }

  async function showAbout() {
    let info = {};
    try {
      info = await api.info();
    } catch (e) {}
    await modal(`<h3>${L('حول Ben music')}</h3>
      <p class="mtext">${L('نسخة الكمبيوتر من مشغل الموسيقى. تقرأ ملفات الصوت في مجلداتك وتُظهر الأغاني والألبومات والفنانين والصور.')}</p>
      <div class="plist">
        <div class="pitem"><span>${L('الأغاني في المكتبة')}</span><small>${T.length}</small></div>
        <div class="pitem"><span>${L('المجلدات')}</span><small>${ST.folders.length}</small></div>
        <div class="pitem"><span>${L('مكان حفظ البيانات')}</span><small dir="ltr">${esc(info.dataDir || '')}</small></div>
        <div class="pitem"><span>${L('الإصدار')}</span><small>${esc(info.version || '1.0.0')}</small></div>
      </div>`);
  }

  /* ================= الإجراءات ================= */

  function ctxIds() {
    if (S.view.name === 'collection') {
      const c = collectionData(S.view);
      return c ? c.tracks.map((t) => t.id) : [];
    }
    if (S.view.name === 'songs') return S.songsList.map((t) => t.id);
    return T.map((t) => t.id);
  }

  function onPlayTrack(el) {
    const id = el.dataset.id;
    if (!id || !byId.has(id)) return;
    if (S.current === id) {
      togglePlay();
      return;
    }
    const name = el.dataset.list || 'all';
    const list = listFor(name);
    const idx = list.indexOf(id);
    if (idx < 0) playFrom([id], 0);
    else playFrom(list, idx);
  }

  function playNow(id) {
    if (S.current === id) {
      togglePlay();
      return;
    }
    const list = ctxIds();
    const idx = list.indexOf(id);
    if (idx < 0) playFrom([id], 0);
    else playFrom(list, idx);
  }

  function toggleFavorite(id) {
    if (ST.favorites[id]) {
      delete ST.favorites[id];
      toast(L('أُزيلت من المفضلة'));
    } else {
      ST.favorites[id] = Date.now();
      toast(L('أُضيفت إلى المفضلة'));
    }
    save();
    renderView();
    renderSheet();
    paintOverlay();
  }

  function addAllFavorites() {
    if (!T.length) return toast(L('لا توجد أغاني.'));
    let n = 0;
    for (const t of T) {
      if (!ST.favorites[t.id]) { ST.favorites[t.id] = Date.now(); n++; }
    }
    save();
    renderView();
    toast(LF('أُضيفت {n} أغنية إلى المفضلة', { n }));
  }

  function addToPlaylist(pid, id) {
    const p = ST.playlists.find((x) => x.id === pid);
    if (!p) return;
    if (p.trackIds.includes(id)) {
      toast(LF('موجودة بالفعل في "{name}"', { name: p.name }));
      return;
    }
    p.trackIds.push(id);
    save();
    renderView();
    renderSheet();
    toast(LF('أُضيفت إلى "{name}"', { name: p.name }));
  }

  function removeFromPlaylist(pid, id) {
    const p = ST.playlists.find((x) => x.id === pid);
    if (!p) return;
    p.trackIds = p.trackIds.filter((x) => x !== id);
    save();
    renderView();
    toast(L('أُزيلت من القائمة'));
  }

  function playNext(id) {
    if (!S.queue.length || S.qIndex < 0) {
      S.queue = [id];
      S.qIndex = -1;
      toast(L('ستُشغَّل بعد الأغنية الحالية'));
      return;
    }
    S.queue.splice(S.qIndex + 1, 0, id);
    toast(L('ستُشغَّل بعد الأغنية الحالية'));
  }

  function playlistPicker(id, x, y) {
    const items = ST.playlists.map((p) => ({ label: p.name, icon: ICON.queue, onClick: () => addToPlaylist(p.id, id) }));
    if (items.length) items.push({ sep: true });
    items.push({
      label: L('قائمة تشغيل جديدة…'),
      icon: ICON.plus,
      onClick: async () => {
        const name = await askText(L('قائمة تشغيل جديدة'), L('اسم القائمة'));
        if (!name) return;
        const p = { id: 'pl' + Date.now().toString(36), name, trackIds: [id] };
        ST.playlists.push(p);
        save();
        renderView();
        toast(LF('أُنشئت قائمة "{name}" وأُضيفت الأغنية', { name }));
      }
    });
    openMenu(x, y, items);
  }

  function trackMenu(id, x, y, opts) {
    const t = byId.get(id);
    if (!t) return;
    const fav = !!ST.favorites[id];
    const items = [
      { label: L('تشغيل'), icon: ICON.play, onClick: () => playNow(id) },
      { label: L('تشغيل التالي'), icon: ICON.queue, onClick: () => playNext(id) },
      { label: L('إضافة إلى قائمة تشغيل'), icon: ICON.plus, onClick: () => playlistPicker(id, x, y) },
      { label: fav ? L('إزالة من المفضلة') : L('إضافة إلى المفضلة'), icon: ICON.heart, onClick: () => toggleFavorite(id) },
      { sep: true },
      { label: L('عرض في المجلد'), icon: ICON.folder, onClick: () => api.reveal(t.path) },
      { label: L('حذف من الجهاز'), icon: ICON.trash, danger: true, onClick: () => trashTrack(id) }
    ];
    if (opts && opts.playlistId) {
      items.push({ label: L('إزالة من قائمة التشغيل'), icon: ICON.trash, danger: true, onClick: () => removeFromPlaylist(opts.playlistId, id) });
    }
    openMenu(x, y, items);
  }

  async function doScan() {
    if (S.scan) return;
    S.scan = { done: 0, total: 0 };
    paintScan();
    renderView();
    await api.rescan();
  }

  async function doAddFolder() {
    let res = null;
    try {
      res = await api.addFolders();
    } catch (e) {}
    if (res && res.ok && res.added) {
      S.scan = { done: 0, total: 0 };
      paintScan();
      await refreshFolders();
      toast(L('أُضيف المجلد. جاري الفحص…'));
    } else if (res && res.ok) {
      toast(L('المجلد موجود في المكتبة'));
    }
  }

  async function doNewPlaylist() {
    const name = await askText(L('قائمة تشغيل جديدة'), L('اسم القائمة'));
    if (!name) return;
    const p = { id: 'pl' + Date.now().toString(36), name, trackIds: [] };
    ST.playlists.push(p);
    save();
    openCollection('playlist', p.id, 'playlists');
  }

  async function playlistMenu(id, x, y) {
    const p = ST.playlists.find((x) => x.id === id);
    if (!p) return;
    openMenu(x, y, [
      {
        label: L('تشغيل'),
        icon: ICON.play,
        onClick: () => {
          const tr = live(p.trackIds);
          if (tr.length) playFrom(tr.map((t) => t.id), 0);
          else toast(L('القائمة فارغة'));
        }
      },
      {
        label: L('إعادة تسمية'),
        icon: ICON.sort,
        onClick: async () => {
          const name = await askText(L('إعادة تسمية القائمة'), L('الاسم الجديد'), p.name);
          if (name) {
            p.name = name;
            save();
            renderView();
          }
        }
      },
      { sep: true },
      {
        label: L('حذف القائمة'),
        icon: ICON.trash,
        danger: true,
        onClick: async () => {
          const ok = await askConfirm(L('حذف القائمة'), LF('هل تريد حذف "{name}"؟ لن تُحذف ملفات الموسيقى من جهازك.', { name: p.name }), L('حذف'));
          if (!ok) return;
          ST.playlists = ST.playlists.filter((x) => x.id !== id);
          save();
          if (S.view.name === 'collection' && S.view.key === id) setView({ name: 'playlists' });
          else renderView();
          toast(L('حُذفت القائمة'));
        }
      }
    ]);
  }

  function autoPlaylistMenu(kind, x, y) {
    openMenu(x, y, [
      { label: L('تشغيل الكل'), icon: ICON.play, onClick: () => {
        const list = listFor(kind);
        if (list.length) playFrom(list, 0);
        else toast(L('لا أغاني هنا بعد'));
      } },
      { label: L('تبديل عشوائي'), icon: ICON.shuffle, onClick: () => {
        const list = listFor(kind);
        if (!list.length) return toast(L('لا أغاني هنا بعد'));
        ST.settings.shuffle = true;
        save();
        playFrom(list, 0);
      } },
      { label: L('عرض الكل'), icon: ICON.chev, onClick: () => openCollection(kind, null, 'playlists') }
    ]);
  }

  function folderMenu(path, x, y) {
    openMenu(x, y, [
      { label: L('إعادة فحص المكتبة'), icon: ICON.scan, onClick: doScan },
      { sep: true },
      {
        label: L('إزالة المجلد من المكتبة'),
        icon: ICON.trash,
        danger: true,
        onClick: async () => {
          const ok = await askConfirm(L('إزالة المجلد'), LF('هل تريد إزالة "{name}" من المكتبة؟ لن تُحذف الملفات من جهازك.', { name: pathName(path) }), L('إزالة'));
          if (!ok) return;
          S.scan = { done: 0, total: 0 };
          paintScan();
          await api.removeFolder(path);
          await refreshFolders();
          toast(L('أُزيل المجلد'));
        }
      }
    ]);
  }

  function openSettings() {
    if (S.view.name !== 'settings') {
      S.backTo = S.view.name === 'collection' ? S.backTo : S.view.name;
      S.view = { name: 'settings' };
    }
    renderTabs();
    renderView(true);
  }

  async function onClick(e) {
    const el = e.target.closest('[data-act]');
    if (!el) return;
    const act = el.dataset.act;


    if (act === 'cloud-signin') {
      const had = (CLOUD.accounts || []).length > 0;
      CLOUD.message = '';
      toast(L('جاري فتح المتصفح…'));
      const r = await api.cloudSignin();
      if (r && r.status) Object.assign(CLOUD, r.status);
      if (r && r.ok) {
        CLOUD.message = '';
        paintCloudCard();
        toast(had ? L('تمت إضافة الحساب') : L('تم تسجيل الدخول'));
        if (sheetType === 'account') renderSheet();
      } else {
        CLOUD.message = (r && r.error) || L('فشل تسجيل الدخول');
        paintCloudCard();
        toast(CLOUD.message);
      }
      return;
    }
    if (act === 'cloud-switch') {
      const id = el.dataset.id || '';
      if (!id || id === (CLOUD.user && CLOUD.user.id)) return;
      const r = await api.cloudSwitch(id);
      if (r && r.status) Object.assign(CLOUD, r.status);
      paintCloudCard();
      if (r && r.ok) toast(L('تم التبديل إلى هذا الحساب'));
      return;
    }
    if (act === 'cloud-signout') {
      const r = await api.cloudSignout();
      if (r && r.status) Object.assign(CLOUD, r.status);
      if (sheetType === 'account') renderSheet(); else paintCloudCard();
      toast(L('تم تسجيل الخروج'));
      return;
    }

    if (act === 'go-home') return setView({ name: 'home' });
    if (act === 'tab') {
      const name = el.dataset.tab;
      setView({ name });
      if (name === 'discover') { S.albumOpen = null; S.artistOpen = null; loadDiscover(false); }
      return;
    }
    if (act === 'discover-refresh') {
      S.albumOpen = null;
      S.artistOpen = null;
      S.mediaArtists = undefined;
      loadDiscAlbums(S.mediaQuery || '');
      return loadDiscover(true);
    }
    if (act === 'disc-album') { return openDiscAlbum(el.dataset.id); }
    if (act === 'disc-album-back') { S.albumOpen = null; renderView(false, false); return; }
    if (act === 'disc-artist') { return openDiscArtist(el.dataset.id); }
    if (act === 'disc-artist-back') { S.artistOpen = null; renderView(false, false); return; }
    if (act === 'disc-more') { return loadMoreDiscover(); }
    if (act === 'back') {
      const to = S.backTo || 'home';
      S.backTo = null;
      return setView({ name: to });
    }
    if (act === 'open') return openCollection(el.dataset.kind, el.dataset.key || null, null);
    if (act === 'play-track') return onPlayTrack(el);
    if (act === 'play-list') {
      const list = listFor(el.dataset.list || 'all');
      if (!list.length) return toast(L('لا توجد أغاني'));
      return playFrom(list, 0);
    }
    if (act === 'shuffle-list') {
      const name = el.dataset.list || 'all';
      if (name === 'featured') {
        featuredSeed++;
        renderView();
      }
      const list = listFor(name);
      if (!list.length) return toast(L('لا توجد أغاني'));
      ST.settings.shuffle = true;
      save();
      paintPlayer();
      return playFrom(list, Math.floor(Math.random() * list.length));
    }
    if (act === 'scan') return doScan();
    if (act === 'lyrics-offset-up') {
      const s = ST.settings;
      s.lyricsOffset = Math.min(90, Math.round((s.lyricsOffset || 0) + 1));
      save();
      const v = $('#lyricsOffsetVal'); if (v) v.textContent = s.lyricsOffset.toFixed(1);
      return;
    }
    if (act === 'lyrics-track-offset-up') {
      if (!S.current) return;
      if (!ST.lyricsOffsets) ST.lyricsOffsets = {};
      const cur = (typeof ST.lyricsOffsets[S.current] === 'number') ? ST.lyricsOffsets[S.current] : (ST.settings.lyricsOffset || 0);
      const nv = Math.min(90, Math.round(cur + 1));
      ST.lyricsOffsets[S.current] = nv;
      save();
      const v = $('#lyricsTrackOffsetVal'); if (v) v.textContent = nv.toFixed(1);
      try { syncLyrics(); } catch (e) {}
      return;
    }
    if (act === 'lyrics-track-offset-down') {
      if (!S.current) return;
      if (!ST.lyricsOffsets) ST.lyricsOffsets = {};
      const cur = (typeof ST.lyricsOffsets[S.current] === 'number') ? ST.lyricsOffsets[S.current] : (ST.settings.lyricsOffset || 0);
      const nv = Math.max(-90, Math.round(cur - 1));
      ST.lyricsOffsets[S.current] = nv;
      save();
      const v = $('#lyricsTrackOffsetVal'); if (v) v.textContent = nv.toFixed(1);
      try { syncLyrics(); } catch (e) {}
      return;
    }
    if (act === 'lyrics-offset-down') {
      const s = ST.settings;
      s.lyricsOffset = Math.max(-90, Math.round((s.lyricsOffset || 0) - 1));
      save();
      const v = $('#lyricsOffsetVal'); if (v) v.textContent = s.lyricsOffset.toFixed(1);
      return;
    }
    if (act === 'problems') return showProblems();
    if (act === 'add-folder') return doAddFolder();
    if (act === 'new-playlist') return doNewPlaylist();
    if (act === 'track-menu') {
      const r = el.getBoundingClientRect();
      return trackMenu(el.dataset.id, r.left - 215, r.bottom + 6, { playlistId: el.dataset.pl || null });
    }
    if (act === 'folder-menu') {
      const r = el.getBoundingClientRect();
      return folderMenu(el.dataset.path, r.left - 230, r.bottom + 6);
    }
    if (act === 'playlist-menu') {
      const r = el.getBoundingClientRect();
      return playlistMenu(el.dataset.id, r.left - 210, r.bottom + 6);
    }
    if (act === 'auto-playlist-menu') {
      const r = el.getBoundingClientRect();
      return autoPlaylistMenu(el.dataset.kind, r.left - 200, r.bottom + 6);
    }
    if (act === 'open-sheet') return openSheet(el.dataset.sheet);
    if (act === 'open-eq') return openEq();
    if (act === 'toggle-shuffle') {
      toggleShuffle();
      return renderView();
    }
    if (act === 'cycle-repeat') {
      toggleRepeat();
      return renderView();
    }
    if (act === 'about') return showAbout();
    if (act === 'sheet-close') return closeSheet();
    if (act === 'ov-options') return openSheet('options');
    if (act === 'ov-theme') return openSheet('theme');
    if (act === 'ov-sleep') return openSheet('sleep');
    if (act === 'ov-addpl') return openSheet('addpl');
    if (act === 'ov-queue') return openSheet('queue');
    if (act === 'ov-lyrics' || act === 'lyrics') return openLyrics();
    if (act === 'play-online') {
      const id = el.dataset.id;
      if (id && byId.has(id)) load(id, true);
      return;
    }
    if (act === 'download-online') {
      const id = el.dataset.id;
      const t = id ? byId.get(id) : null;
      if (!t || !api.downloadTrack) return;
      const prevHtml = el.innerHTML;
      el.disabled = true;
      el.innerHTML = '<span class="dl-spin" style="display:inline-block;width:14px;height:14px;border:2px solid currentColor;border-top-color:transparent;border-radius:50%;animation:spin .7s linear infinite"></span>';
      toast(L('جاري التنزيل…'));
      api.downloadTrack({ url: t.url, videoId: t.videoId || '', title: t.title, artist: t.artist }).then((r) => {
        el.disabled = false;
        el.innerHTML = prevHtml;
        if (r && r.ok) {
          toast(L('تم تنزيل: ') + (r.path ? r.path.split(/[\\/]/).pop() : L('الأغنية')));
          refreshFolders();
          // انقل الكلمات وضبط المزامنة من نسخة البث إلى الملف المنزّل.
          const norm = (p) => String(p || '').replace(/\\/g, '/').toLowerCase();
          const want = norm(r.path);
          setTimeout(() => {
            try {
              const local = T.find((x) => x.path && norm(x.path) === want);
              if (!local) return;
              if (t.lyrics && !local.lyrics) local.lyrics = t.lyrics;
              if (t.cover && !local.cover) {
                local.cover = t.cover;
                if (!ST.overrides) ST.overrides = {};
                ST.overrides[local.id] = Object.assign({}, ST.overrides[local.id], { cover: t.cover });
              }
              if (!ST.lyricsOffsets) ST.lyricsOffsets = {};
              const srcOff = typeof ST.lyricsOffsets[t.id] === 'number' ? ST.lyricsOffsets[t.id] : 0;
              ST.lyricsOffsets[local.id] = srcOff;
              save();
            } catch (e) {}
          }, 700);
        }
        else toast(L('فشل التنزيل') + (r && r.error ? ': ' + r.error : ''));
      }).catch((e) => {
        el.disabled = false;
        el.innerHTML = prevHtml;
        toast(L('فشل التنزيل') + ': ' + (e && e.message ? e.message : e));
      });
      return;
    }
    if (act === 'ov-eq') return openEq();
    if (act === 'ov-fav') return toggleFavorite(S.current);
    if (act === 'ov-back10') {
      audio.currentTime = Math.max(0, (audio.currentTime || 0) - 10);
      return;
    }
    if (act === 'ov-fwd10') {
      audio.currentTime = Math.min(isFinite(audio.duration) ? audio.duration : 0, (audio.currentTime || 0) + 10);
      return;
    }
    if (act === 'options-tags' || act === 'options-edit') return openSheet('tags');
    if (act === 'options-cover') return pickCover();
    if (act === 'options-speed') return openSheet('speed');
    if (act === 'options-sleep') return openSheet('sleep');
    if (act === 'options-theme') return openSheet('theme');
    if (act === 'options-addpl') return openSheet('addpl');
    if (act === 'options-eq') {
      closeSheet();
      return openEq();
    }
    if (act === 'options-album') {
      const t = currentTrack();
      closeSheet();
      if (!t) return;
      if (!t.album) return toast(L('هذه الأغنية بلا ألبوم'));
      return openCollection('album', t.album, S.view.name === 'collection' ? S.backTo : (S.view.name === 'settings' ? 'home' : S.view.name));
    }
    if (act === 'options-trash') return trashCurrent();
    if (act === 'clear-library') return clearLibrary();
    if (act === 'fav-all') return addAllFavorites();
    if (act === 'editor-export') return exportEdited();
    if (act === 'editor-reset') {
      const t = currentTrack();
      if (!t) return;
      const end = $('#edEnd'); if (end) end.value = (t.duration || 0).toFixed(1);
      const st = $('#edStart'); if (st) st.value = '0';
      const fi = $('#edFadeIn'); if (fi) fi.value = '0';
      const fo = $('#edFadeOut'); if (fo) fo.value = '2';
      const v = $('#edVol'); if (v) v.value = '1';
      drawEditorWave();
      return;
    }
    if (act === 'ed-play') {
      const t = currentTrack();
      if (!t) return;
      if (!audio.paused) { audio.pause(); return; }
      const s = Number(($('#edStart') || {}).value) || 0;
      const e = Number(($('#edEnd') || {}).value) || (t.duration || 0);
      const cur = Number(audio.currentTime) || 0;
      if (cur < s || cur >= e - 0.05) { try { audio.currentTime = s; } catch (err) {} }
      audio.playbackRate = Math.min(2, Math.max(0.5, Number(($('#edSpeed') || {}).value) || 1));
      if (edStopAt) { audio.removeEventListener('timeupdate', edStopAt); edStopAt = null; }
      edStopAt = () => { if (audio.currentTime >= e - 0.02) { audio.pause(); audio.removeEventListener('timeupdate', edStopAt); edStopAt = null; } };
      audio.addEventListener('timeupdate', edStopAt);
      audio.play().catch(() => toast(L('تعذر تشغيل الملف')));
      return;
    }
    if (act === 'ed-prev') { prevTrack(); return; }
    if (act === 'ed-next') { nextTrack(); return; }
    if (act === 'ed-crop') {
      const t = currentTrack();
      if (!t) return;
      const dur = t.duration || 0;
      const s = Math.max(0, Number(($('#edStart') || {}).value) || 0);
      const e = Math.min(dur, Number(($('#edEnd') || {}).value) || dur);
      if (e - s < 0.2) return toast(L('التحديد قصير جدًا'));
      if (s <= 0.05 && e >= dur - 0.05) return toast(L('حدد الجزء الذي تريد قصه من منتصف الأغنية'));
      edPushUndo();
      edAddCut(s, e);
      const stEl = $('#edStart'); if (stEl) stEl.value = '0';
      const enEl = $('#edEnd'); if (enEl) enEl.value = dur ? dur.toFixed(1) : '0';
      edDrag = null;
      syncEditorInputs();
      drawEditorWave();
      toast(L('قُص المقطع'));
      return;
    }
    if (act === 'ed-fade-in' || act === 'ed-fade-out') {
      edFadeKind = act === 'ed-fade-in' ? 'in' : 'out';
      return openSheet('edfade');
    }
    if (act === 'ed-fade-apply') {
      const el2 = $('#' + (edFadeKind === 'in' ? 'edFadeIn' : 'edFadeOut'));
      if (!el2) return;
      let sec = Number(($('#edFadeSec') || {}).value) || 0;
      if (sec < 0) sec = 0;
      if (sec > 30) sec = 30;
      edPushUndo();
      el2.value = sec ? String(sec) : '0';
      closeSheet();
      syncEditorInputs();
      drawEditorWave();
      if (S.view.name === 'editor') edTick();
      return;
    }
    if (act === 'ed-undo') {
      if (!edHist.length) return;
      edFuture.push(edSnap());
      edApply(edHist.pop());
      return;
    }
    if (act === 'ed-redo') {
      if (!edFuture.length) return;
      edHist.push(edSnap());
      edApply(edFuture.pop());
      return;
    }
    if (act === 'ed-delete') { if (S.current) trashCurrent(); return; }
    if (act === 'ed-effects') return openEq();
    if (act === 'ed-play-sel') {
      const s = Number(($('#edStart') || {}).value) || 0;
      const e = Number(($('#edEnd') || {}).value) || 0;
      audio.currentTime = s;
      if (audio.paused) audio.play().catch(() => {});
      const stopAt = () => { if (audio.currentTime >= e) { audio.pause(); audio.removeEventListener('timeupdate', stopAt); } };
      audio.addEventListener('timeupdate', stopAt);
      return;
    }
    if (act === 'ed-zoom-in') { edZoom = Math.min(8, edZoom * 2); drawEditorWave(); return; }
    if (act === 'ed-zoom-out') { edZoom = Math.max(1, edZoom / 2); drawEditorWave(); return; }
    if (act === 'ed-zoom-fit') { edZoom = 1; drawEditorWave(); return; }
    if (act === 'ed-set-start' || act === 'ed-set-end') {
      const t = currentTrack();
      if (!t) return;
      const dur = t.duration || 0;
      const cur = Math.max(0, Math.min(Number(audio.currentTime) || 0, dur));
      const stEl = $('#edStart');
      const enEl = $('#edEnd');
      const st = Number((stEl || {}).value) || 0;
      const en = Number((enEl || {}).value) || dur;
      if (act === 'ed-set-start') {
        if (stEl) stEl.value = Math.max(0, Math.min(cur, en - 0.1)).toFixed(1);
      } else {
        if (enEl) enEl.value = Math.min(dur || cur, Math.max(cur, st + 0.1)).toFixed(1);
      }
      drawEditorWave();
      return;
    }
    if (act === 'lang-pick') return setLang(el.dataset.lang);
    if (act === 'sleep-quick') return startSleep(Number(el.dataset.min) * 60);
    if (act === 'sleep-start') {
      const hh = Number(($('#slH') || {}).value) || 0;
      const mm = Number(($('#slM') || {}).value) || 0;
      const ss = Number(($('#slS') || {}).value) || 0;
      const total = Math.max(0, Math.floor(hh * 3600 + mm * 60 + ss));
      if (total < 1) return toast(L('حدد وقتًا أكبر من صفر'));
      return startSleep(total);
    }
    if (act === 'sleep-cancel') {
      cancelSleep();
      paintOverlay();
      renderSheet();
      return toast(L('أُلغي مؤقت النوم'));
    }
    if (act === 'theme-pick') {
      ST.settings.theme = el.dataset.theme;
      save();
      paintOverlay();
      renderSheet();
      return;
    }
    if (act === 'speed-pick') return setSpeed(Number(el.dataset.speed) || 1);
    if (act === 'addpl-new') return newPlaylistWithCurrent();
    if (act === 'addpl-fav') {
      toggleFavorite(S.current);
      return renderSheet();
    }
    if (act === 'addpl-pick') {
      addToPlaylist(el.dataset.id, S.current);
      return renderSheet();
    }
    if (act === 'queue-jump') {
      const i = Number(el.dataset.i);
      if (i >= 0 && i < S.queue.length) {
        S.qIndex = i;
        closeSheet();
        load(S.queue[i], true);
      }
      return;
    }
    if (act === 'tags-save') return saveTags();
    if (act === 'eq-close') return closeEq();
    if (act === 'eq-preset') {
      const k = el.dataset.preset;
      const s = ST.settings.eq;
      if (k !== 'custom' && EQ_PRESETS[k]) {
        s.preset = k;
        s.gains10 = EQ_PRESETS[k].g10.slice();
        s.gains5 = EQ_PRESETS[k].g5.slice();
        s.on = true;
      }
      ensureEqGraph();
      applyEqAudio();
      save();
      renderEq();
      paintOverlay();
      return;
    }
    if (act === 'eq-mode') {
      ST.settings.eq.mode = el.dataset.mode === '10' ? 10 : 5;
      save();
      return renderEq();
    }
    if (act === 'open-player') return openOverlay();
    if (act === 'ov-close') return closeOverlay();
    if (act === 'ov-play') return togglePlay();
    if (act === 'ov-next') return nextTrack();
    if (act === 'ov-prev') return prevTrack();
    if (act === 'ov-shuffle') return toggleShuffle();
    if (act === 'ov-repeat') return toggleRepeat();
    if (act === 'ov-seek') {
      seekOverlay(el, e.clientX, e.clientY);
      return;
    }
    if (act === 'ov-tap-prev') { prevTrack(); return; }
    if (act === 'ov-tap-next') { nextTrack(); return; }
    if (act === 'ov-draghandle') return;
  }

  /* ================= ربط المشغل ================= */

  function parseLyrics(text) {
    const lines = String(text || '').split(/\r?\n/);
    const out = [];
    let hasTime = false;
    // offset tag in LRC: [offset:+500] or [offset:-500] (ms)
    let offsetSec = 0;
    for (const raw of lines) {
      const om = raw.match(/^\[offset:([+-]?\d+)\]/i);
      if (om) { offsetSec = (parseInt(om[1], 10) || 0) / 1000; continue; }
    }
    const tsRe = /\[(\d{1,2}):(\d{2})(?:\.(\d{2,3}))?\]/g;
    const stripRe = /^\[(\d{1,2}):(\d{2})(?:\.(\d{2,3}))?\]\s*/;
    for (const raw of lines) {
      const matches = [...raw.matchAll(tsRe)];
      // only treat as timestamp line if timestamps at very start
      const leading = raw.match(/^((?:\[\d{1,2}:\d{2}(?:\.\d{2,3})?\])+)(.*)$/);
      if (leading) {
        hasTime = true;
        // remove enhanced-LRC word timestamps like <00:12.34>
        const text = leading[2].replace(/^\s+/, '').replace(/<\d{1,2}:\d{2}(?:\.\d{1,3})?>/g, '').replace(/\s{2,}/g, ' ').trim();
        for (const m of leading[1].matchAll(tsRe)) {
          const min = parseInt(m[1], 10);
          const sec = parseInt(m[2], 10);
          const frac = m[3] ? parseInt(m[3].padEnd(3, '0'), 10) / 1000 : 0;
          out.push({ time: Math.max(0, min * 60 + sec + frac + offsetSec), text });
        }
      } else if (raw.trim() !== '') {
        out.push({ time: null, text: raw });
      }
    }
    if (hasTime) {
      // sort by time to be safe
      out.sort((a, b) => (a.time === null ? 1 : b.time === null ? -1 : a.time - b.time));
      return { synced: true, lines: out };
    }
    return { synced: false, lines: out };
  }

  function extractDominantColor(imgSrc) {
    return new Promise((resolve) => {
      if (!imgSrc) { resolve('#1a1a2e'); return; }
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        try {
          const c = document.createElement('canvas');
          const ctx = c.getContext('2d');
          c.width = 24; c.height = 24;
          ctx.drawImage(img, 0, 0, 24, 24);
          const data = ctx.getImageData(0, 0, 24, 24).data;
          let r = 0, g = 0, b = 0, n = 0;
          for (let i = 0; i < data.length; i += 4) { r += data[i]; g += data[i + 1]; b += data[i + 2]; n++; }
          r = Math.round(r / n * 0.45);
          g = Math.round(g / n * 0.45);
          b = Math.round(b / n * 0.45);
          resolve(`rgb(${r},${g},${b})`);
        } catch (e) { resolve('#1a1a2e'); }
      };
      img.onerror = () => resolve('#1a1a2e');
      img.src = imgSrc;
    });
  }

  async function detectFirstOnset(url) {
    try {
      const res = await fetch(url);
      if (!res.ok) return null;
      const buf = await res.arrayBuffer();
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return null;
      const ctx = new Ctx();
      const audioBuf = await ctx.decodeAudioData(buf);
      const data = audioBuf.getChannelData(0);
      const sr = audioBuf.sampleRate;
      const win = Math.floor(sr * 0.05);
      let maxRms = 0;
      for (let i = 0; i + win < data.length; i += win) {
        let sum = 0;
        for (let j = 0; j < win; j++) { const v = data[i+j]; sum += v*v; }
        const rms = Math.sqrt(sum / win);
        if (rms > maxRms) maxRms = rms;
      }
      const thr = Math.max(0.01, maxRms * 0.15);
      for (let i = 0; i + win < data.length; i += win) {
        let sum = 0;
        for (let j = 0; j < win; j++) { const v = data[i+j]; sum += v*v; }
        const rms = Math.sqrt(sum / win);
        if (rms > thr) {
          try { ctx.close(); } catch (e) {}
          return i / sr;
        }
      }
      try { ctx.close(); } catch (e) {}
      return null;
    } catch (e) { return null; }
  }
  async function autoAlignLyrics(t, parsed) {
    try {
      if (!t || !parsed || !parsed.synced) return;
      const lines = parsed.lines.filter((l) => l.time !== null);
      if (!lines.length) return;
      const firstLyric = lines[0].time;
      const onset = await detectFirstOnset(t.url);
      if (onset == null) {
        if (!ST.lyricsOffsets) ST.lyricsOffsets = {};
        ST.lyricsOffsets[t.id] = 0;
        save();
        return;
      }
            let offset = onset - firstLyric;
      if (!isFinite(offset)) return;
      // لا تقم بمحاذاة كبيرة: الأغاني ذات مقدمة (intro) would break sync
      if (Math.abs(offset) > 10) {
        if (!ST.lyricsOffsets) ST.lyricsOffsets = {};
        ST.lyricsOffsets[t.id] = 0;
        save();
        return;
      }
      offset = Math.max(-90, Math.min(90, Math.round(offset)));
      if (!ST.lyricsOffsets) ST.lyricsOffsets = {};
      ST.lyricsOffsets[t.id] = offset;
      save();
      try { syncLyrics(); } catch (e) {}
      toast(LF('تم محاذاة الكلمات تلقائياً: {v} ث', { v: offset }));
    } catch (e) {}
  }

  async function openLyrics() {
    const back = $('#lyricsBack');
    if (!back) return;
    back.hidden = false;
    // bind drag-to-close early (works even without lyrics)
    if (!back._lyricsDragBound) {
      back._lyricsDragBound = true;
      let drag = null;
      back.addEventListener('mousedown', (e) => {
        if (back.hidden) return;
        if (e.target.closest('button, input, .lyrics-body, .bar, .lyrics-controls, #lyricsOffsetFloat')) return;
        drag = { startY: e.clientY, dragging: true };
      });
      window.addEventListener('mousemove', (e) => {
        if (!drag || !drag.dragging) return;
        const dy = e.clientY - drag.startY;
        if (dy > 0) {
          back.style.transform = 'translateY(' + dy + 'px)';
          back.style.opacity = Math.max(0.4, 1 - dy / 420);
        }
      });
      window.addEventListener('mouseup', (e) => {
        if (!drag || !drag.dragging) return;
        const dy = e.clientY - drag.startY;
        back.style.transform = '';
        back.style.opacity = '';
        drag.dragging = false;
        if (dy > 90) closeLyrics();
        drag = null;
      });
    }
    // render controls early (works even without lyrics)
    const earlyControls = $('#lyricsControls');
    if (earlyControls) {
      earlyControls.innerHTML =
        `<div class="lyrics-progress" dir="ltr">
          <span id="lyricsCur">0:00</span>
          <div class="bar" id="lyricsSeek"><i id="lyricsSeekFill"></i></div>
          <span id="lyricsDur">0:00</span>
        </div>
        <div class="lyrics-btns">
          <button class="pbtn small" data-act="ov-prev">${ICON.prev}</button>
          <button class="pbtn main" data-act="ov-play" id="lyricsPlayBtn">${S.playing ? ICON.pause : ICON.play}</button>
          <button class="pbtn small" data-act="ov-next">${ICON.next}</button>
        </div>
`;
      const sb = $('#lyricsSeek');
      if (sb) {
        let dragging = false;
        const start = (e) => { if (e.button !== 0) return; dragging = true; seekAt(sb, e.clientX); };
        const move = (e) => { if (dragging) seekAt(sb, e.clientX); };
        const end = () => { dragging = false; };
        sb.addEventListener('mousedown', start);
        document.addEventListener('mousemove', move);
        document.addEventListener('mouseup', end);
      }
    }
    const t = currentTrack();
    const body = $('#lyricsBody');
    if (body) body.innerHTML = 'جاري التحميل…';
    // background color from album art
    const color = await extractDominantColor(t && t.cover ? t.cover : '');
    back.style.background = 'linear-gradient(135deg, ' + color + ' 0%, #050508 100%)';
    const art = $('#lyricsArt'); if (art) art.src = t && t.cover ? t.cover : '';
    const titleEl = $('#lyricsTitle'); if (titleEl) titleEl.textContent = t ? t.title : 'كلمات الأغنية';
    const artistEl = $('#lyricsArtist'); if (artistEl) artistEl.textContent = t ? (t.artist || '') : '';
    // floating per-track lyrics offset control (bottom-right, semi-transparent, themed)
    let floatCtrl = $('#lyricsOffsetFloat');
    if (!floatCtrl) {
      floatCtrl = document.createElement('div');
      floatCtrl.id = 'lyricsOffsetFloat';
      floatCtrl.style.cssText = 'position:absolute;bottom:12px;right:12px;z-index:5;display:flex;align-items:center;gap:6px;padding:6px 10px;border-radius:12px;backdrop-filter:blur(8px);font-size:12px;';
      back.appendChild(floatCtrl);
    }
    floatCtrl.style.background = (color || 'rgba(0,0,0,0.4)').replace('rgb', 'rgba').replace(')', ',0.35)');
    if (!/^rgba\(/.test(floatCtrl.style.background)) floatCtrl.style.background = 'rgba(0,0,0,0.35)';
    floatCtrl.innerHTML = `
      <button class="pbtn small" data-act="lyrics-track-offset-down" style="width:28px;height:28px" title="تأخير الكلمات">−</button>
      <span id="lyricsTrackOffsetVal" class="sval" style="min-width:32px;text-align:center">${(ST.lyricsOffsets && t && typeof ST.lyricsOffsets[t.id] === 'number' ? ST.lyricsOffsets[t.id] : (ST.settings.lyricsOffset || 0)).toFixed(1)}</span>
      <button class="pbtn small" data-act="lyrics-track-offset-up" style="width:28px;height:28px" title="تقديم الكلمات">+</button>
    `;
    let text = '';
    if (t && t.lyrics) text = t.lyrics;
    if (!text && t) {
      try {
        const r = await api.lyricsFetch({ artist: t.artist, title: t.title, album: t.album, duration: t.duration });
        if (r) {
          if (r.synced) { text = r.synced; t.lyrics = text; save(); }
          else if (r.plain) { text = r.plain; t.lyrics = text; save(); }
        }
      } catch (e) {}
    }
    if (!text) {
      if (body) body.innerHTML = 'لا توجد كلمات.';
      S.lyricsLines = [];
      S.lyricsIsSynced = false;
      return;
    }
    const parsed = parseLyrics(text);
    // Trust the LRC timestamps as they are. Only compress when the lyrics clearly
    // run past the end of the audio (lyrics for a longer version of the song).
    if (parsed.synced && t) {
      const dur = (audio.duration && isFinite(audio.duration) && audio.duration > 0) ? audio.duration : (t.duration || 0);
      const times = parsed.lines.filter((l) => l.time !== null).map((l) => l.time);
      const last = times.length ? Math.max.apply(null, times) : 0;
      // Only compress when the LRC is a slightly longer version (same pacing,
      // trimmed ending). If the LRC is much longer than the audio, it is a
      // different version: keep original timing to avoid too-fast scrolling.
      if (dur > 0 && last > dur + 0.25 && last <= dur * 1.25) {
        const ratio = dur / last;
        parsed.lines = parsed.lines.map((l) => (l.time === null ? l : Object.assign({}, l, { time: l.time * ratio })));
      }
    }
    if (!body) return;
    if (parsed.synced) {
      S.lyricsIsSynced = true;
      S.lyricsLines = parsed.lines;
      body.innerHTML = parsed.lines.map((l, i) => `<div class="lrc-line" data-i="${i}">${esc(l.text) || '&nbsp;'}</div>`).join('');
    } else {
      S.lyricsIsSynced = false;
      S.lyricsLines = [];
      const plain = parsed.lines.map((l) => l.text).join('\n');
      body.innerHTML = `<div class="plain">${esc(plain)}</div>`;
    }
    S.lyricsActiveIdx = -1;
    syncLyrics();
    // لا محاذاة تلقائية: أوقات LRC الأصلية هي المعتمدة.
    // drag-to-close from top
    if (back && !back._lyricsDragBound) {
      back._lyricsDragBound = true;
      let drag = null;
      back.addEventListener('mousedown', (e) => {
        if (back.hidden) return;
        if (e.target.closest('button, input, .lyrics-body, .bar, .lyrics-controls, #lyricsOffsetFloat')) return;
        if (e.clientY > 140) return;
        toast('drag start');
        drag = { startY: e.clientY, dragging: true };
      });
      window.addEventListener('mousemove', (e) => {
        if (!drag || !drag.dragging) return;
        const dy = e.clientY - drag.startY;
        if (dy > 0) {
          back.style.transform = 'translateY(' + dy + 'px)';
          back.style.opacity = Math.max(0.4, 1 - dy / 420);
        }
      });
      window.addEventListener('mouseup', (e) => {
        if (!drag || !drag.dragging) return;
        const dy = e.clientY - drag.startY;
        back.style.transform = '';
        back.style.opacity = '';
        drag.dragging = false;
        if (dy > 90) closeLyrics();
        drag = null;
      });
    }
    if (S.lyricsRaf) cancelAnimationFrame(S.lyricsRaf);
    const loop = () => { syncLyrics(); updateLyricsProgress(); S.lyricsRaf = requestAnimationFrame(loop); };
    S.lyricsRaf = requestAnimationFrame(loop);
    updateLyricsProgress();
  }

  function closeLyrics() {
    const back = $('#lyricsBack');
    if (back) { back.hidden = true; back.style.transform = ''; back.style.opacity = ''; }
    if (S.lyricsRaf) { cancelAnimationFrame(S.lyricsRaf); S.lyricsRaf = 0; }
  }

  function updateLyricsProgress() {
    const fill = $('#lyricsSeekFill');
    if (fill) {
      const d = (audio.duration && isFinite(audio.duration)) ? audio.duration : 0;
      const c = audio.currentTime || 0;
      fill.style.width = (d > 0 ? (c / d * 100) : 0) + '%';
    }
    const cur = $('#lyricsCur'); if (cur) cur.textContent = fmt(audio.currentTime || 0);
    const dur = $('#lyricsDur'); if (dur) dur.textContent = fmt((audio.duration && isFinite(audio.duration)) ? audio.duration : 0);
    const pb = $('#lyricsPlayBtn'); if (pb) pb.innerHTML = S.playing ? ICON.pause : ICON.play;
  }
  function syncLyrics() {
    if (!S.lyricsIsSynced) return;
    const back = $('#lyricsBack');
    if (!back || back.hidden) return;
    const body = $('#lyricsBody');
    if (!body) return;
    const t = audio.currentTime || 0;
    let idx = -1;
    for (let i = 0; i < S.lyricsLines.length; i++) {
      const l = S.lyricsLines[i];
      let off = (ST.settings && typeof ST.settings.lyricsOffset === 'number') ? ST.settings.lyricsOffset : 0;
      if (ST.lyricsOffsets && S.current && typeof ST.lyricsOffsets[S.current] === 'number') off = ST.lyricsOffsets[S.current];
      if (l.time !== null && l.time <= t + 0.06 + off) idx = i;
    }
    if (idx === S.lyricsActiveIdx) {
      // still update highlight quickly but no scroll spam
      return;
    }
    S.lyricsActiveIdx = idx;
    body.querySelectorAll('.lrc-line').forEach((el) => el.classList.remove('active'));
    if (idx >= 0) {
      const el = body.querySelector(`.lrc-line[data-i="${idx}"]`);
      if (el) {
        el.classList.add('active');
        try {
          const br = body.getBoundingClientRect();
          const er = el.getBoundingClientRect();
          const delta = (er.top - br.top) - (br.height - er.height) / 2;
          body.scrollTo({ top: Math.max(0, body.scrollTop + delta), behavior: 'smooth' });
        } catch (e) {}
      }
    }
  }

  function wirePlayer() {
    $('#playBtn').innerHTML = ICON.play;
    $('#prevBtn').innerHTML = ICON.prev;
    $('#nextBtn').innerHTML = ICON.next;
    $('#shuffleBtn').innerHTML = ICON.shuffle;
    $('#repeatBtn').innerHTML = ICON.repeat;
    $('#volBtn').innerHTML = ICON.vol;
    $('#searchBtn').innerHTML = ICON.search;
    $('#nowBtn').innerHTML = ICON.queue;
    $('#settingsBtn').innerHTML = ICON.gear;
    const accBtn = $('#accountBtn');
    if (accBtn) accBtn.innerHTML = ICON.person;
    $('#miniBtn').innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 7h14v10H5zM8 10h8v4H8z" fill="currentColor"/></svg>';
    $('#plArt').innerHTML = `<span class="art ph">${ICON.note}</span>`;

    $('#playBtn').addEventListener('click', togglePlay);
    $('#nextBtn').addEventListener('click', nextTrack);
    $('#prevBtn').addEventListener('click', prevTrack);
    $('#shuffleBtn').addEventListener('click', toggleShuffle);
    $('#repeatBtn').addEventListener('click', toggleRepeat);
    $('#volBtn').addEventListener('click', () => {
      audio.muted = !audio.muted;
      paintPlayer();
    });
    $('#volRange').addEventListener('input', (e) => {
      const v = Number(e.target.value);
      ST.settings.volume = v;
      audio.volume = v;
      audio.muted = false;
      save();
      const sv = $('#shVol');
      if (sv) sv.value = v;
      paintPlayer();
    });
    const sb = $('#seekBar');
    if (sb) {
      let dragging = false;
      const start = (e) => { if (e.button !== 0) return; dragging = true; seekAt(sb, e.clientX); };
      const move = (e) => { if (dragging) seekAt(sb, e.clientX); };
      const end = () => { dragging = false; };
      sb.addEventListener('mousedown', start);
      document.addEventListener('mousemove', move);
      document.addEventListener('mouseup', end);
    }

    $('#searchBtn').addEventListener('click', () => {
      setView({ name: 'songs' });
      const inp = $('#songsSearch');
      if (inp) inp.focus();
    });
    $('#nowBtn').addEventListener('click', openOverlay);
    $('#miniBtn').addEventListener('click', () => {
      try { api.openMini(); } catch (e) {}
      setTimeout(() => { try { paintPlayer(); } catch (e) {} }, 400);
    });

    if (api.onMiniAction) {
      api.onMiniAction((action) => {
        if (action === 'togglePlay') togglePlay();
        else if (action === 'nextTrack') nextTrack();
        else if (action === 'prevTrack') prevTrack();
        else if (action === 'toggleShuffle') toggleShuffle();
        else if (action === 'toggleRepeat') toggleRepeat();
        else if (action === 'requestState') paintPlayer();
      });
    }
    $('#settingsBtn').addEventListener('click', () => openSettings());
    const accBtn2 = $('#accountBtn');
    if (accBtn2) accBtn2.addEventListener('click', () => { if (sheetType === 'account') closeSheet(); else openSheet('account'); });
    const lb = $('#lyricsBtn'); if (lb) lb.addEventListener('click', () => openLyrics());
    const lcb = $('#lyricsCloseBtn'); if (lcb) lcb.addEventListener('click', () => closeLyrics());
    const lback = $('#lyricsBack'); if (lback) lback.addEventListener('click', (e) => { if (e.target === lback) closeLyrics(); });

    audio.addEventListener('play', () => {
      S.playing = true;
      if (ST.settings.eq && ST.settings.eq.on) ensureEqGraph();
      if (EQG.ctx && EQG.ctx.state === 'suspended') EQG.ctx.resume();
      try { ensureEqGraph(); } catch (e) {}
      startFootViz();
      paintPlayer();
      syncPlayingClasses();
    });
    audio.addEventListener('pause', () => {
      S.playing = false;
      savePos();
      startFootViz();
      paintPlayer();
      syncPlayingClasses();
    });
    audio.addEventListener('ended', onEnded);
    audio.addEventListener('timeupdate', paintProgress);
    audio.addEventListener('timeupdate', () => { try { syncLyrics(); } catch (e) {} });
    audio.addEventListener('loadedmetadata', () => {
      const t = currentTrack();
      if (t && isFinite(audio.duration) && audio.duration > 0) {
        if (!t.duration || Math.abs(t.duration - audio.duration) > 1) t.duration = audio.duration;
      }
      paintProgress();
    });
    audio.addEventListener('error', () => {
      const t = currentTrack();
      if (t && audio.error) toast(LF('تعذر تشغيل: {title}', { title: t.title }));
    });

    setInterval(savePos, 15000);

    if ('mediaSession' in navigator) {
      const ms = navigator.mediaSession;
      const set = (name, fn) => {
        try {
          ms.setActionHandler(name, fn);
        } catch (e) {}
      };
      set('play', () => audio.play().catch(() => {}));
      set('pause', () => audio.pause());
      set('previoustrack', prevTrack);
      set('nexttrack', nextTrack);
      set('seekto', (d) => {
        if (d && typeof d.seekTime === 'number') audio.currentTime = d.seekTime;
      });
    }

    document.addEventListener('keydown', (e) => {
      if (e.target && e.target.closest && e.target.closest('input, textarea, select')) return;
      if (e.code === 'Space') {
        if (e.target && e.target.closest && e.target.closest('button')) return;
        e.preventDefault();
        togglePlay();
      } else if (e.code === 'MediaPlayPause') {
        e.preventDefault();
        togglePlay();
      } else if (e.code === 'MediaTrackNext') {
        e.preventDefault();
        nextTrack();
      } else if (e.code === 'MediaTrackPrevious') {
        e.preventDefault();
        prevTrack();
      } else if (e.code === 'Escape') {
        closeMenu();
        if (overlayOpen) closeOverlay();
      } else if (e.code === 'ArrowRight') {
        e.preventDefault();
        if (audio && isFinite(audio.duration)) {
          audio.currentTime = Math.min(audio.duration, (audio.currentTime || 0) + 5);
          try { syncLyrics(); } catch (e) {}
          paintProgress();
        }
      } else if (e.code === 'ArrowLeft') {
        e.preventDefault();
        if (audio) {
          audio.currentTime = Math.max(0, (audio.currentTime || 0) - 5);
          try { syncLyrics(); } catch (e) {}
          paintProgress();
        }
      } else if (e.code === 'ArrowUp') {
        e.preventDefault();
        const s = ST.settings;
        s.volume = Math.min(1, Math.round(((s.volume || 0) + 0.05) * 100) / 100);
        audio.volume = s.volume; audio.muted = false;
        save();
        const vr = $('#volRange'); if (vr) vr.value = s.volume;
        const sv = $('#shVol'); if (sv) sv.value = s.volume;
        try { paintPlayer(); } catch (e) {}
      } else if (e.code === 'ArrowDown') {
        e.preventDefault();
        const s = ST.settings;
        s.volume = Math.max(0, Math.round(((s.volume || 0) - 0.05) * 100) / 100);
        audio.volume = s.volume; audio.muted = false;
        save();
        const vr = $('#volRange'); if (vr) vr.value = s.volume;
        const sv = $('#shVol'); if (sv) sv.value = s.volume;
        try { paintPlayer(); } catch (e) {}
      }
    });

    document.addEventListener('mousedown', (e) => {
      if (menuEl && !e.target.closest('.menu')) closeMenu();
      if (e.target && e.target.id === 'sheetBack') closeSheet();
    });
    window.addEventListener('resize', closeMenu);
  }

  /* ================= الأوراق السفلية ================= */

  function openSheet(type, data) {
    sheetType = type;
    const back = $('#sheetBack');
    if (!back) return;
    back.hidden = false;
    back.classList.toggle('as-side', type === 'account');
    renderSheet();
  }

  function closeSheet() {
    sheetType = null;
    const back = $('#sheetBack');
    if (back) { back.hidden = true; back.classList.remove('as-side'); }
  }

  function sheetHead(title, extra) {
    return `<div class="sheet-grab"></div><h3><span>${title}</span>${extra || `<button class="sheet-x" data-act="sheet-close" title="${L('إغلاق')}" aria-label="${L('إغلاق')}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>`}</h3>`;
  }

  function renderSheet() {
    const host = $('#sheet');
    if (!host || !sheetType) return;
    const t = currentTrack();
    let h = '';

    if (sheetType === 'options') {
      if (!t) return;
      h = sheetHead(L('خيارات الأغنية')) +
        `<div class="sh-track"><span class="tart">${art(t)}</span><span class="tmain"><b>${esc(t.title)}</b><small>${esc(t.artist || L('فنان غير معروف'))}</small></span><button class="tmore" data-act="options-edit" title="${L('تعديل الوسوم')}">${ICON.info}</button></div>` +
        `<div class="sh-grid">
          <button class="sh-tile" data-act="options-tags"><span class="ic">${ICON.tag}</span>${L('تعديل الوسوم')}</button>
          <button class="sh-tile" data-act="options-cover"><span class="ic">${ICON.image}</span>${L('تغيير الغلاف')}</button>
          <button class="sh-tile" data-act="options-sleep"><span class="ic">${ICON.timer}</span>${L('وقت النوم')}</button>
        </div>` +
        `<div class="sh-list">
          <button class="sh-row" data-act="options-album"><span class="ric">${ICON.album}</span><span class="rtxt"><b>${L('الذهاب إلى الألبوم')}</b><small>${esc(t.album || L('ألبوم غير معروف'))}</small></span></button>
          <button class="sh-row" data-act="options-speed"><span class="ric">${ICON.speed}</span><span class="rtxt"><b>${L('سرعة التشغيل')}</b></span><span class="sval">${speedLabel()}</span></button>
          <button class="sh-row" data-act="options-eq"><span class="ric">${ICON.tune}</span><span class="rtxt"><b>${L('ضبط الصوت')}</b><small>${ST.settings.eq.on ? L('المعادل مفعّل') : L('المعادل متوقف')}</small></span></button>
          <button class="sh-row" data-act="options-theme"><span class="ric">${ICON.hanger}</span><span class="rtxt"><b>${L('موضوع اللاعب')}</b><small>${themeName(ST.settings.theme)}</small></span></button>
          <button class="sh-row" data-act="options-addpl"><span class="ric">${ICON.queueAdd}</span><span class="rtxt"><b>${L('إضافة إلى قائمة تشغيل')}</b></span></button>
          <div class="sh-sep"></div>
          <button class="sh-row danger" data-act="options-trash"><span class="ric">${ICON.trash}</span><span class="rtxt"><b>${L('حذف من الجهاز')}</b><small>${L('يُنقل الملف إلى سلة المحذوفات')}</small></span></button>
        </div>` +
        `<div class="sh-vol">${ICON.vol}<input type="range" id="shVol" min="0" max="1" step="0.01" value="${ST.settings.volume}" /></div>`;
    } else if (sheetType === 'sleep') {
      const cur = sleepTimer ? Math.max(0, Math.ceil((sleepTimer.endAt - Date.now()) / 1000)) : 0;
      const hh = Math.floor(cur / 3600);
      const mm = Math.floor((cur % 3600) / 60);
      const ss = cur % 60;
      h = sheetHead(L('إيقاف الموسيقى بعد')) +
        (sleepTimer ? `<div class="sleep-left">${LF('سيتوقف التشغيل بعد {t}', { t: fmt(cur) })}</div>` : '') +
        `<div class="sleep-clock">
          <div class="tcell"><input id="slH" type="number" min="0" max="23" value="${String(hh).padStart(2, '0')}" /><label>${L('ساعة')}</label></div>
          <span class="colon">:</span>
          <div class="tcell"><input id="slM" type="number" min="0" max="59" value="${String(mm).padStart(2, '0')}" /><label>${L('دقيقة')}</label></div>
          <span class="colon">:</span>
          <div class="tcell"><input id="slS" type="number" min="0" max="59" value="${String(ss).padStart(2, '0')}" /><label>${L('ثانية')}</label></div>
        </div>` +
        `<div class="sleep-quick">${[15, 30, 45, 60].map((n) => `<button data-act="sleep-quick" data-min="${n}">${LF('{n} د', { n })}</button>`).join('')}</div>` +
        `<div class="sleep-actions">
          <button class="btn primary" data-act="sleep-start">${L('البداية')}</button>
          <button class="btn" data-act="${sleepTimer ? 'sleep-cancel' : 'sheet-close'}">${sleepTimer ? L('إلغاء المؤقت') : L('إلغاء')}</button>
        </div>`;
    } else if (sheetType === 'theme') {
      h = sheetHead(L('موضوع اللاعب')) +
        `<div class="theme-row">${THEMES.map((th) => `<div class="theme-card ${th.cls}${ST.settings.theme === th.id ? ' is-on' : ''}" data-act="theme-pick" data-theme="${th.id}">
          <span class="th-ring"><i></i></span>
          <span class="th-name">${L(th.name)}</span>
          <span class="th-state">${ST.settings.theme === th.id ? L('الحالي ✓') : L('اختر')}</span>
        </div>`).join('')}</div>`;
    } else if (sheetType === 'speed') {
      h = sheetHead(L('سرعة التشغيل')) +
        `<div class="sh-list">${SPEEDS.map((v) => `<button class="sh-row" data-act="speed-pick" data-speed="${v}">
          <span class="ric">${ICON.speed}</span><span class="rtxt"><b>${v === 1 ? L('عادي (1×)') : v + '×'}</b></span>
          ${Math.abs(ST.settings.speed - v) < 0.01 ? `<span class="rcheck">${ICON.check}</span>` : ''}
        </button>`).join('')}</div>`;
    } else if (sheetType === 'language') {
      const cur = ST.settings.lang === 'en' ? 'en' : 'ar';
      const langs = [
        { id: 'ar', flag: 'ع', name: 'العربية', sub: '' },
        { id: 'en', flag: 'EN', name: L('الإنجليزية'), sub: '' }
      ];
      h = sheetHead(L('لغة التطبيق')) +
        `<div class="sh-list">${langs.map((x) => `<button class="sh-row lang-row${cur === x.id ? ' is-on' : ''}" data-act="lang-pick" data-lang="${x.id}">
          <span class="rthumb flag">${x.flag}</span>
          <span class="rtxt"><b>${esc(x.name)}</b></span>
          ${cur === x.id ? `<span class="rcheck">${ICON.check}</span>` : ''}
        </button>`).join('')}</div>`;
    } else if (sheetType === 'addpl') {
      if (!t) return;
      const fav = !!ST.favorites[t.id];
      h = sheetHead(L('إضافة إلى القائمة')) +
        `<div class="sh-list">
          <button class="sh-row" data-act="addpl-new"><span class="ric">${ICON.plus}</span><span class="rtxt"><b>${L('إنشاء قائمة تشغيل جديدة')}</b></span></button>
          <button class="sh-row is-fav" data-act="addpl-fav"><span class="rthumb">${ICON.heart}</span><span class="rtxt"><b>${L('المفضل لدي')}</b><small>${fav ? L('موجودة بالفعل') : L('إضافة')}</small></span></button>
          ${ST.playlists.map((p) => {
            const tr = live(p.trackIds);
            const has = p.trackIds.includes(t.id);
            const cover = (tr.find((x) => x.cover) || {}).cover || '';
            return `<button class="sh-row" data-act="addpl-pick" data-id="${p.id}"><span class="rthumb">${cover ? `<img class="art" src="${cover}" alt="" />` : ICON.note}</span><span class="rtxt"><b>${esc(p.name)}</b><small>${has ? L('موجودة بالفعل') : LF('الأغاني {n}', { n: tr.length })}</small></span></button>`;
          }).join('')}
        </div>`;
    } else if (sheetType === 'queue') {
      h = sheetHead(LF('قائمة الانتظار <span class="count">{n}</span>', { n: S.queue.length })) +
        (S.queue.length
          ? `<div class="sh-list">${S.queue.map((id, i) => {
              const x = byId.get(id);
              if (!x) return '';
              const on = i === S.qIndex;
              return `<button class="sh-row" data-act="queue-jump" data-i="${i}"><span class="rthumb">${art(x)}</span><span class="rtxt"><b${on ? ' style="color:var(--accent2)"' : ''}>${esc(x.title)}</b><small>${esc(x.artist || L('فنان غير معروف'))} · ${fmt(x.duration)}</small></span>${on ? `<span class="rcheck">${ICON.play}</span>` : ''}</button>`;
            }).join('')}</div>`
          : `<p class="mtext">${L('قائمة الانتظار فارغة.')}</p>`);
    } else if (sheetType === 'lyrics') {
      h = sheetHead(L('كلمات الأغاني')) +
        (t ? `<div class="sh-track"><span class="tart">${art(t)}</span><span class="tmain"><b>${esc(t.title)}</b><small>${esc(t.artist || '')}</small></span></div>` : '') +
        `<div class="lyrics-box">${t && t.lyrics ? esc(t.lyrics) : L('لا توجد كلمات محفوظة داخل ملف هذه الأغنية.')}</div>`;
    } else if (sheetType === 'account') {
      h = `<div id="cloudCard">${cloudSheetHTML()}</div>`;
    } else if (sheetType === 'edfade') {
      const isIn = edFadeKind === 'in';
      const cur = Number(($('#' + (isIn ? 'edFadeIn' : 'edFadeOut')) || {}).value) || 0;
      h = sheetHead(L(isIn ? 'تلاشي البداية' : 'تلاشي النهاية')) +
        `<div class="ed-fade-sheet">
          <div class="ed-fade-val"><b id="edFadeVal">${cur.toFixed(1)}</b><span>${L('ثانية')}</span></div>
          <input type="range" id="edFadeSec" class="ed-range" min="0" max="30" step="0.5" value="${cur}" />
          <div class="ed-fade-ticks"><span>0</span><span>15</span><span>30</span></div>
          <div class="mrow"><button class="btn primary" data-act="ed-fade-apply">${L('تطبيق')}</button><button class="btn" data-act="sheet-close">${L('إلغاء')}</button></div>
        </div>`;
    } else if (sheetType === 'tags') {
      if (!t) return;
      h = sheetHead(L('تعديل الوسوم')) +
        `<div class="sh-form">
          <div class="sh-field"><label>${L('الاسم')}</label><input id="tagTitle" value="${esc(t.title)}" maxlength="120" /></div>
          <div class="sh-field"><label>${L('الفنان')}</label><input id="tagArtist" value="${esc(t.artist || '')}" maxlength="120" /></div>
          <div class="sh-field"><label>${L('الألبوم')}</label><input id="tagAlbum" value="${esc(t.album || '')}" maxlength="120" /></div>
          <p class="sh-note">${L('تُحفظ التعديلات داخل التطبيق لهذه الأغنية.')}</p>
          <div class="mrow"><button class="btn primary" data-act="tags-save">${L('حفظ')}</button><button class="btn" data-act="sheet-close">${L('إلغاء')}</button></div>
        </div>`;
    }

    host.innerHTML = h;

    const sv = host.querySelector('#shVol');
    if (sv) {
      sv.addEventListener('input', () => {
        const v = +sv.value;
        ST.settings.volume = v;
        audio.volume = v;
        audio.muted = false;
        save();
        paintPlayer();
      });
    }
    host.querySelectorAll('#tagTitle, #tagArtist, #tagAlbum').forEach((inp) => {
      inp.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          saveTags();
        }
      });
    });
    const fadeInp = host.querySelector('#edFadeSec');
    if (fadeInp) {
      fadeInp.addEventListener('input', () => {
        const v = host.querySelector('#edFadeVal');
        if (v) v.textContent = (Number(fadeInp.value) || 0).toFixed(1);
      });
      fadeInp.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          const ap = host.querySelector('[data-act="ed-fade-apply"]');
          if (ap) ap.click();
        }
      });
      setTimeout(() => { try { fadeInp.focus(); } catch (err) {} }, 60);
    }
  }

  /* ================= سرعة، موضوع، نوم ================= */

  function speedLabel() {
    const v = ST.settings.speed || 1;
    return v === 1 ? L('عادي') : v + '×';
  }

  function setSpeed(v) {
    ST.settings.speed = v;
    audio.playbackRate = v;
    save();
    paintOverlay();
    renderSheet();
    toast(v === 1 ? L('السرعة عادية') : LF('سرعة التشغيل {v}×', { v }));
  }

  function themeName(id) {
    const th = THEMES.find((x) => x.id === id);
    return th ? L(th.name) : L('تلقائي');
  }

  function startSleep(sec) {
    cancelSleep();
    sleepTimer = { endAt: Date.now() + sec * 1000, iv: setInterval(sleepTick, 500) };
    closeSheet();
    paintOverlay();
    toast(LF('سيتوقف التشغيل بعد {t}', { t: fmt(sec) }));
  }

  function cancelSleep() {
    if (sleepTimer) {
      clearInterval(sleepTimer.iv);
      sleepTimer = null;
    }
  }

  function sleepTick() {
    if (!sleepTimer) return;
    if (Date.now() >= sleepTimer.endAt) {
      cancelSleep();
      audio.pause();
      toast(L('توقف التشغيل. انتهى مؤقت النوم.'));
      if (sheetType === 'sleep') renderSheet();
      paintOverlay();
      return;
    }
    if (sheetType === 'sleep') {
      const el = document.querySelector('#sheet .sleep-left');
      const left = fmt(Math.max(0, Math.ceil((sleepTimer.endAt - Date.now()) / 1000)));
      if (el) el.textContent = LF('سيتوقف التشغيل بعد {t}', { t: left });
      else if (!document.activeElement || !document.activeElement.closest || !document.activeElement.closest('.sleep-clock')) renderSheet();
    }
  }

  /* ================= وسوم وغلاف وحذف ================= */

  function saveTags() {
    const t = currentTrack();
    if (!t) return;
    const title = (($('#tagTitle') || {}).value || '').trim();
    const artist = (($('#tagArtist') || {}).value || '').trim();
    const album = (($('#tagAlbum') || {}).value || '').trim();
    if (!title) {
      toast(L('الاسم لا يمكن أن يكون فارغًا'));
      return;
    }
    t.title = title;
    t.artist = artist;
    t.album = album;
    ST.overrides[t.id] = Object.assign({}, ST.overrides[t.id], { title, artist, album });
    save();
    updateMediaSession(t);
    closeSheet();
    renderView();
    paintPlayer();
    if (overlayOpen) paintOverlay();
    toast(L('حُفظت الوسوم'));
  }

  async function pickCover() {
    const t = currentTrack();
    if (!t) return;
    let res = null;
    try {
      res = await api.pickCover();
    } catch (e) {}
    if (!res) return;
    if (res.error === 'big') {
      toast(L('الصورة كبيرة. اختر صورة أصغر من 1 ميغابايت.'));
      return;
    }
    if (!res.dataUrl) return;
    t.cover = res.dataUrl;
    ST.overrides[t.id] = Object.assign({}, ST.overrides[t.id], { cover: res.dataUrl });
    save();
    updateMediaSession(t);
    setAmbient(t.cover);
    renderView();
    paintPlayer();
    if (overlayOpen) paintOverlay();
    toast(L('تغيّر الغلاف'));
  }

  async function trashCurrent() {
    closeSheet();
    return trashTrack(S.current);
  }

  async function trashTrack(id) {
    const t = byId.get(id);
    if (!t) return;
    const ok = await askConfirm(L('حذف من الجهاز'), LF('سيُحذف ملف "{title}" نهائيًا. هل تريد المتابعة؟', { title: t.title }), L('حذف'));
    if (!ok) return;
    closeSheet();
    const wasCurrent = S.current === id;
    if (wasCurrent) {
      // أفلت الملف قبل الحذف حتى لا يبقى مقفولاً على Windows.
      try { audio.pause(); } catch (e) {}
      try { audio.removeAttribute('src'); audio.load(); } catch (e) {}
    }
    S.scan = { done: 0, total: 0 };
    paintScan();
    let res = null;
    try {
      res = await api.trash(t.path);
    } catch (e) {}
    if (!res || !res.ok) {
      S.scan = null;
      paintScan();
      toast(L('تعذر حذف الملف'));
      return;
    }
    if (wasCurrent) {
      S.current = null;
      S.queue = [];
      S.qIndex = -1;
      audio.removeAttribute('src');
      try {
        audio.load();
      } catch (e) {}
      if (overlayOpen) closeOverlay();
      paintPlayer();
    }
    if (S.view.name === 'editor') renderView();
    toast(L('نُقل الملف إلى سلة المحذوفات'));
  }

  async function clearLibrary() {
    const ok = await askConfirm(L('حذف كل الموسيقى من المكتبة'), L('ستُزال كل الأغاني والمجلدات وقوائم التشغيل من التطبيق. لن تُحذف أي ملفات من جهازك. هل تريد المتابعة؟'), L('حذف الكل'));
    if (!ok) return;
    audio.pause();
    S.current = null;
    S.queue = [];
    S.qIndex = -1;
    try {
      audio.removeAttribute('src');
      audio.load();
    } catch (e) {}
    closeOverlay();
    closeSheet();
    ST.folders = [];
    ST.playlists = [];
    ST.favorites = {};
    ST.plays = {};
    ST.added = {};
    ST.overrides = {};
    ST.last = null;
    save();
    let res = null;
    try {
      res = await api.clearLibrary();
    } catch (e) {}
    setAmbient('');
    if (res && res.ok) {
      onLibrary({ tracks: [], problems: [] });
      setView({ name: 'home' });
      toast(L('حُذفت كل الموسيقى من المكتبة'));
    }
  }

  async function decodeAudioFile(pathIn) {
    let b64 = '';
    try { b64 = await api.readFile(pathIn); } catch (e) { b64 = ''; }
    if (!b64) return null;
    const binary = atob(b64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    const AC = window.AudioContext || window.webkitAudioContext;
    let decoded = null;
    try {
      const ctx = new AC();
      decoded = await ctx.decodeAudioData(bytes.buffer.slice(0));
      try { ctx.close(); } catch (e) {}
    } catch (e) {
      decoded = null;
    }
    return decoded;
  }

  async function exportEdited() {
    const t = currentTrack();
    if (!t) return toast(L('لا توجد أغنية'));
    if (!t.path) return toast(L('الحفظ متاح للأغاني المحلية فقط'));
    const start = Math.max(0, Number(($('#edStart') || {}).value) || 0);
    const endIn = Number(($('#edEnd') || {}).value) || 0;
    const fadeIn = Math.max(0, Number(($('#edFadeIn') || {}).value) || 0);
    const fadeOut = Math.max(0, Number(($('#edFadeOut') || {}).value) || 0);
    const vol = Math.min(1, Math.max(0, Number(($('#edVol') || {}).value) || 1));
    const speed = Math.min(2, Math.max(0.5, Number(($('#edSpeed') || {}).value) || 1));
    const dur = t.duration || 0;
    const end = endIn > 0 ? Math.min(endIn, dur || endIn) : (dur || endIn);
    if (end <= start) return toast(L('نهاية القص يجب أن تكون بعد البداية'));
    const segs = edSegments(start, end);
    const segTotal = segs.reduce((x, sg) => x + (sg[1] - sg[0]), 0);
    if (!segs.length || segTotal < 0.05) return toast(L('المقطع فارغ بعد القص'));
    toast(L('جاري حفظ النسخة…'));
    const decoded = await decodeAudioFile(t.path);
    if (!decoded) return toast(L('تعذر فك تشفير الصوت'));
    const Offline = window.OfflineAudioContext;
    if (!Offline) return toast(L('الحفظ غير مدعوم في هذا الإصدار'));
    const sr = decoded.sampleRate;
    const ch = decoded.numberOfChannels;
    const outDur = segTotal / speed;
    const outLen = Math.max(1, Math.ceil(outDur * sr));
    const off = new Offline(ch, outLen, sr);
    const gain = off.createGain();
    const d1 = outLen / sr;
    const fi = Math.min(fadeIn, d1);
    const fo = Math.min(fadeOut, d1);
    if (fi > 0) {
      gain.gain.setValueAtTime(0, 0);
      gain.gain.linearRampToValueAtTime(vol, fi);
    } else {
      gain.gain.setValueAtTime(vol, 0);
    }
    if (fo > 0) {
      gain.gain.setValueAtTime(vol, Math.max(fi, d1 - fo));
      gain.gain.linearRampToValueAtTime(0, d1);
    }
    gain.connect(off.destination);
    let when = 0;
    for (const sg of segs) {
      const src = off.createBufferSource();
      src.buffer = decoded;
      src.playbackRate.value = speed;
      src.connect(gain);
      const len = sg[1] - sg[0];
      src.start(when, sg[0], len);
      when += len / speed;
    }
    let rendered = null;
    try { rendered = await off.startRendering(); } catch (e) { return toast(L('تعذر حفظ الصوت')); }
    const wav = encodeWav(rendered);
    const u8 = new Uint8Array(wav);
    let raw = '';
    for (let i = 0; i < u8.length; i += 0x8000) {
      raw += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
    }
    const outB64 = btoa(raw);
    const origTitle = t.title || 'track';
    const origArtist = t.artist || '';
    const origAlbum = t.album || '';
    const origCover = t.cover || '';
    const fname = origTitle + ' - معدلة.wav';
    let res = null;
    try { res = await api.saveEdited(outB64, fname, { coverFrom: t.id }); } catch (e) { res = null; }
    if (!res || !res.ok) { toast(L('تعذر حفظ النسخة')); return; }
    toast(L('حُفظت النسخة المعدّلة في المكتبة'));
    // الأغنية الأصلية تبقى كما هي، والنسخة المعدلة تُضاف إلى المكتبة.
    const norm = (p) => String(p || '').replace(/\\/g, '/').toLowerCase();
    const want = norm(res.path);
    let nt = null;
    for (let i = 0; i < 40 && !nt; i++) {
      nt = T.find((x) => x.path && norm(x.path) === want) || null;
      if (!nt) await new Promise((r) => setTimeout(r, 150));
    }
    if (!nt && res.id) nt = byId.get(res.id) || null;
    if (!nt) return;
    if (!ST.overrides) ST.overrides = {};
    const ov = { title: origTitle + ' - معدلة' };
    if (origArtist) ov.artist = origArtist;
    if (origAlbum) ov.album = origAlbum;
    if (origCover) ov.cover = origCover;
    ST.overrides[nt.id] = Object.assign({}, ST.overrides[nt.id], ov);
    applyOverride(nt);
    save();
    load(nt.id, false);
    if (S.view.name !== 'editor') setView({ name: 'editor' });
    toast(L('النسخة المعدّلة جاهزة في المكتبة'));
  }

  function encodeWav(buffer) {
    const ch = buffer.numberOfChannels;
    const sr = buffer.sampleRate;
    const length = buffer.length;
    const bytesPerSample = 2;
    const blockAlign = ch * bytesPerSample;
    const dataSize = length * blockAlign;
    const buf = new ArrayBuffer(44 + dataSize);
    const view = new DataView(buf);
    const writeStr = (off, s) => { for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i)); };
    writeStr(0, 'RIFF'); view.setUint32(4, 36 + dataSize, true);
    writeStr(8, 'WAVE'); writeStr(12, 'fmt '); view.setUint32(16, 16, true);
    view.setUint16(20, 1, true); view.setUint16(22, ch, true);
    view.setUint32(24, sr, true); view.setUint32(28, sr * blockAlign, true);
    view.setUint16(32, blockAlign, true); view.setUint16(34, 16, true);
    writeStr(36, 'data'); view.setUint32(40, dataSize, true);
    let off = 44;
    for (let i = 0; i < length; i++) {
      for (let c = 0; c < ch; c++) {
        const sample = Math.max(-1, Math.min(1, buffer.getChannelData(c)[i]));
        view.setInt16(off, sample < 0 ? sample * 0x8000 : sample * 0x7FFF, true);
        off += 2;
      }
    }
    return buf;
  }

  async function newPlaylistWithCurrent() {
    const id = S.current;
    const name = await askText(L('قائمة تشغيل جديدة'), L('اسم القائمة'));
    if (!name) return;
    const p = { id: 'pl' + Date.now().toString(36), name, trackIds: id ? [id] : [] };
    ST.playlists.push(p);
    save();
    renderSheet();
    renderView();
    toast(LF('أُنشئت قائمة "{name}"', { name }));
  }

  /* ================= المعادل (Web Audio) ================= */

  const clampGain = (v) => Math.max(-15, Math.min(15, Number(v) || 0));

  function makeImpulse(seconds, decay) {
    const ctx = EQG.ctx;
    const rate = ctx.sampleRate;
    const len = Math.max(1, Math.floor(rate * seconds));
    const buf = ctx.createBuffer(2, len, rate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
    }
    return buf;
  }

  function ensureEqGraph() {
    if (EQG.ctx) return true;
    if (EQG.analyser && EQG.analyser.context) { EQG.ctx = EQG.analyser.context; return true; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    try {
      const ctx = new AC();
      const src = ctx.createMediaElementSource(audio);
      const filters = EQ_FREQ10.map(() => {
        const f = ctx.createBiquadFilter();
        f.type = 'peaking';
        f.Q.value = 1.1;
        f.gain.value = 0;
        f.frequency.value = 1000;
        return f;
      });
      const bass = ctx.createBiquadFilter();
      bass.type = 'lowshelf';
      bass.frequency.value = 120;
      bass.gain.value = 0;
      const dry = ctx.createGain();
      dry.gain.value = 1;
      const conv = ctx.createConvolver();
      const wet = ctx.createGain();
      wet.gain.value = 0;
      const master = ctx.createGain();
      master.gain.value = 1;
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 128;
      let node = src;
      for (const f of filters) {
        node.connect(f);
        node = f;
      }
      node.connect(bass);
      bass.connect(dry);
      dry.connect(master);
      bass.connect(conv);
      conv.connect(wet);
      wet.connect(master);
      master.connect(analyser);
      analyser.connect(ctx.destination);
      EQG.ctx = ctx;
      EQG.src = src;
      EQG.filters = filters;
      EQG.bass = bass;
      EQG.dry = dry;
      EQG.conv = conv;
      EQG.wet = wet;
      EQG.master = master;
      EQG.analyser = analyser;
      applyEqAudio();
      return true;
    } catch (e) {
      EQG.ctx = null;
      return false;
    }
  }

  function applyEqAudio() {
    if (!EQG.ctx) return;
    const s = ST.settings.eq;
    const on = !!s.on;
    const mode = s.mode === 10 ? 10 : 5;
    EQG.filters.forEach((f, i) => {
      f.gain.value = 0;
      if (!on) return;
      if (mode === 10) {
        f.frequency.value = EQ_FREQ10[i];
        f.Q.value = 1.1;
        f.gain.value = clampGain(s.gains10[i]);
      } else if (i < 5) {
        f.frequency.value = EQ_FREQ5[i];
        f.Q.value = 0.9;
        f.gain.value = clampGain(s.gains5[i]);
      }
    });
    if (!on) {
      EQG.bass.gain.value = 0;
      EQG.wet.gain.value = 0;
      return;
    }
    EQG.bass.gain.value = clampGain(s.bass || 0);
    const rv = REVERBS[s.reverb] || REVERBS.none;
    if (rv.sec > 0) {
      if (EQG.convType !== s.reverb) {
        EQG.conv.buffer = makeImpulse(rv.sec, rv.decay);
        EQG.convType = s.reverb;
      }
      EQG.wet.gain.value = rv.wet;
    } else {
      EQG.wet.gain.value = 0;
    }
  }

  function openEq() {
    const scr = $('#eqScreen');
    if (!scr) return;
    scr.hidden = false;
    ensureEqGraph();
    if (EQG.ctx && EQG.ctx.state === 'suspended') EQG.ctx.resume();
    renderEq();
  }

  function closeEq() {
    const scr = $('#eqScreen');
    if (scr) scr.hidden = true;
    save();
    renderView();
    paintOverlay();
  }

  function renderEq() {
    const scr = $('#eqScreen');
    if (!scr || scr.hidden) return;
    const s = ST.settings.eq;
    const mode = s.mode === 10 ? 10 : 5;
    const gains = mode === 10 ? s.gains10 : s.gains5;
    const freqs = mode === 10 ? EQ_LABEL10 : EQ_LABEL5;
    scr.innerHTML = `<div class="eq-inner">
      <div class="eq-top">
        <h2>${L('ضبط الصوت')}</h2>
        <div style="display:flex;align-items:center;gap:14px">
          <label class="eq-switch" title="${L('تشغيل المعادل')}"><input type="checkbox" id="eqOn" ${s.on ? 'checked' : ''} /><span></span></label>
          <button class="eq-back" data-act="eq-close">${ICON.back} ${L('رجوع')}</button>
        </div>
      </div>
      <div class="eq-hint">${ICON.lightbulb}<span>${L('اضبط النطاقات كما تريد. تُطبَّق التغييرات مباشرة على الصوت وتُحفظ تلقائيًا.')}</span></div>
      <div class="eq-presets">${EQ_ORDER.map((k) => `<button class="${s.preset === k ? 'is-on' : ''}" data-act="eq-preset" data-preset="${k}">${k === 'custom' ? L('تخصيص') : L(EQ_PRESETS[k].name)}</button>`).join('')}</div>
      <div class="eq-panel">
        <div class="eq-bands" id="eqBands">${gains.map((g, i) => `<div class="eq-band"><span class="val">${Number(g).toFixed(1)}</span><input type="range" min="-15" max="15" step="1" value="${g}" data-band="${i}" /><span class="freq">${freqs[i]}</span></div>`).join('')}</div>
        <div class="eq-mode"><button class="${mode === 10 ? 'is-on' : ''}" data-act="eq-mode" data-mode="10">${L('10 نطاقات')}</button><button class="${mode === 5 ? 'is-on' : ''}" data-act="eq-mode" data-mode="5">${L('5 نطاقات')}</button></div>
      </div>
      <div class="eq-more">
        <div class="eq-row"><span class="eq-lbl">${L('تعزيز الجهير')}</span><span class="eq-ctl"><input type="range" id="eqBass" min="0" max="15" step="1" value="${s.bass || 0}" /><span class="eq-v" id="eqBassV">${Number(s.bass || 0).toFixed(1)}</span></span></div>
        <div class="eq-row"><span class="eq-lbl">${L('صدى')}</span><span class="eq-ctl"><select id="eqReverb">${Object.keys(REVERBS).map((k) => `<option value="${k}"${s.reverb === k ? ' selected' : ''}>${L(REVERBS[k].name)}</option>`).join('')}</select></span></div>
      </div>
    </div>`;

    const chk = scr.querySelector('#eqOn');
    chk.addEventListener('change', () => {
      s.on = chk.checked;
      if (s.on) ensureEqGraph();
      applyEqAudio();
      save();
      paintOverlay();
    });

    const markCustom = () => {
      s.preset = 'custom';
      s.on = true;
      if (chk && !chk.checked) chk.checked = true;
      scr.querySelectorAll('.eq-presets button').forEach((b) => b.classList.toggle('is-on', b.dataset.preset === 'custom'));
    };

    scr.querySelectorAll('#eqBands input').forEach((inp) => {
      inp.addEventListener('input', () => {
        const i = +inp.dataset.band;
        const arr = mode === 10 ? s.gains10 : s.gains5;
        arr[i] = +inp.value;
        if (inp.previousElementSibling) inp.previousElementSibling.textContent = Number(inp.value).toFixed(1);
        markCustom();
        ensureEqGraph();
        applyEqAudio();
        save();
      });
    });

    const bass = scr.querySelector('#eqBass');
    bass.addEventListener('input', () => {
      s.bass = +bass.value;
      const bv = scr.querySelector('#eqBassV');
      if (bv) bv.textContent = Number(bass.value).toFixed(1);
      markCustom();
      ensureEqGraph();
      applyEqAudio();
      save();
    });

    const rv = scr.querySelector('#eqReverb');
    rv.addEventListener('change', () => {
      s.reverb = rv.value;
      s.on = true;
      if (chk && !chk.checked) chk.checked = true;
      ensureEqGraph();
      applyEqAudio();
      save();
    });
  }

  /* ================= محرر الصوت ================= */

  function viewEditor() {
    const t = currentTrack();
    if (!t) {
      return `<div class="empty small"><p>${L('اختر أغنية أولًا لتحريرها.')}</p>
        <button class="btn primary" data-act="tab" data-tab="songs">${L('الذهاب إلى الأغاني')}</button></div>`;
    }
    const dur = t.duration || 0;
    return `<div class="ed-page">
      <div class="ed-top">
        <button class="ed-back" data-act="back" title="${L('رجوع')}">${ICON.back}</button>
        <h1>${L('محرر الموسيقى')}</h1>
        <button class="ed-save" data-act="editor-export" title="${L('حفظ')}">${ICON.save}<span>${L('حفظ')}</span></button>
      </div>
      <div class="ed-cap">${L('تحديد المقطع')}</div>
      <div class="ed-stage"><canvas id="edWave"></canvas></div>
      <div class="ed-times">
        <span class="ed-t0" id="edTime0">0:00</span>
        <span class="ed-ta" id="edTimeA">0:00</span>
        <span class="ed-tb" id="edTimeB">0:00</span>
        <span class="ed-t1" id="edTime1">0:00</span>
      </div>
      <div class="ed-tools">
        <button class="ed-tool" data-act="ed-crop" title="${L('قص')}"><i>${ICON.scissors}</i><span>${L('قص')}</span></button>
        <button class="ed-tool" id="edFadeInBtn" data-act="ed-fade-in" title="${L('تلاشي البداية')}"><i>${ICON.fadeIn}</i><span>${L('تلاشي البداية')}</span></button>
        <button class="ed-tool" id="edFadeOutBtn" data-act="ed-fade-out" title="${L('تلاشي النهاية')}"><i>${ICON.fadeOut}</i><span>${L('تلاشي النهاية')}</span></button>
        <span class="ed-gap"></span>
        <button class="ed-tool" data-act="ed-prev" title="${L('السابق')}"><i>${ICON.prev}</i><span>${L('السابق')}</span></button>
        <button class="ed-tool play" data-act="ed-play" title="${L('تشغيل')}"><i id="edPlayIcon">${ICON.play}</i><span id="edPlayLbl">${L('تشغيل')}</span></button>
        <button class="ed-tool" data-act="ed-next" title="${L('التالي')}"><i>${ICON.next}</i><span>${L('التالي')}</span></button>
        <span class="ed-gap"></span>
        <button class="ed-tool" data-act="ed-delete" title="${L('حذف')}"><i>${ICON.trash}</i><span>${L('حذف')}</span></button>
        <button class="ed-tool" data-act="ed-effects" title="${L('تأثيرات')}"><i>${ICON.wand}</i><span>${L('تأثيرات')}</span></button>
      </div>
      <div class="ed-sliders">
        <label class="ed-slider">
          <span class="ed-sl-ic">${ICON.vol}</span>
          <span class="ed-sl-label">${L('مستوى الصوت')}</span>
          <input type="range" id="edVolRange" class="ed-range" min="0" max="100" step="1" value="100" />
          <b id="edVolVal">100%</b>
        </label>
        <label class="ed-slider">
          <span class="ed-sl-ic">${ICON.speed}</span>
          <span class="ed-sl-label">${L('السرعة')}</span>
          <input type="range" id="edSpdRange" class="ed-range" min="0.5" max="2" step="0.05" value="1" />
          <b id="edSpdVal">1x</b>
        </label>
      </div>
      <div class="ed-foot">
        <div class="ed-track">
          <span class="ed-art">${art(t)}</span>
          <div class="ed-track-txt">
            <b>${esc(t.title)}</b>
            <small>${esc(t.artist || L('فنان غير معروف'))}${dur ? ' · ' + fmt(dur) : ''}</small>
          </div>
        </div>
        <div class="ed-history">
          <button class="ed-hist" id="edUndoBtn" data-act="ed-undo" title="${L('تراجع')}">${ICON.undo}<span>${L('تراجع')}</span></button>
          <button class="ed-hist" id="edRedoBtn" data-act="ed-redo" title="${L('إعادة')}">${ICON.redo}<span>${L('إعادة')}</span></button>
        </div>
      </div>
      <input type="hidden" id="edStart" value="0" />
      <input type="hidden" id="edEnd" value="${dur ? dur.toFixed(1) : 0}" />
      <input type="hidden" id="edFadeIn" value="0" />
      <input type="hidden" id="edFadeOut" value="0" />
      <input type="hidden" id="edVol" value="1" />
      <input type="hidden" id="edSpeed" value="1" />
    </div>`;
  }

  /* ================= محرر الصوت: waveform ================= */

  function edSnap() {
    const t = currentTrack();
    const dur = (t && t.duration) || 0;
    return {
      a: Number(($('#edStart') || {}).value) || 0,
      b: Number(($('#edEnd') || {}).value) || dur,
      fi: Number(($('#edFadeIn') || {}).value) || 0,
      fo: Number(($('#edFadeOut') || {}).value) || 0,
      vol: Number(($('#edVol') || {}).value) || 1,
      spd: Number(($('#edSpeed') || {}).value) || 1,
      ra: edRange.a,
      rb: edRange.b,
      cuts: edCuts.map((c) => [c[0], c[1]])
    };
  }

  function edApply(s) {
    if (!s) return;
    const set = (id, v) => { const el = $('#' + id); if (el) el.value = v; };
    set('edStart', (+s.a || 0).toFixed(1));
    set('edEnd', (+s.b || 0).toFixed(1));
    set('edFadeIn', +s.fi || 0);
    set('edFadeOut', +s.fo || 0);
    set('edVol', +s.vol || 1);
    set('edSpeed', +s.spd || 1);
    edRange = { a: +s.ra || 0, b: +s.rb || 0 };
    edCuts = Array.isArray(s.cuts) ? s.cuts.map((c) => [Number(c[0]) || 0, Number(c[1]) || 0]) : [];
    const vr = $('#edVolRange'); if (vr) vr.value = Math.round((+s.vol || 1) * 100);
    const sr = $('#edSpdRange'); if (sr) sr.value = +s.spd || 1;
    applyEditorSliders();
    syncEditorInputs();
    drawEditorWave();
  }

  function edAddCut(a, b) {
    if (!(b > a)) return;
    const list = edCuts.concat([[a, b]]).sort((x, y) => x[0] - y[0]);
    const out = [];
    for (const c of list) {
      const last = out[out.length - 1];
      if (last && c[0] <= last[1] + 0.01) last[1] = Math.max(last[1], c[1]);
      else out.push([c[0], c[1]]);
    }
    edCuts = out;
  }

  function edSegments(start, end) {
    const segs = [];
    let cur = start;
    for (const c of edCuts) {
      const ca = Math.max(start, c[0]);
      const cb = Math.min(end, c[1]);
      if (cb <= ca) continue;
      if (ca > cur + 0.001) segs.push([cur, ca]);
      cur = Math.max(cur, cb);
    }
    if (end > cur + 0.001) segs.push([cur, end]);
    return segs;
  }

  function edTick() {
    const t = currentTrack();
    const dur = (t && t.duration) || 0;
    const cur = Number(audio.currentTime) || 0;
    for (const c of edCuts) {
      if (cur >= c[0] && cur < c[1] - 0.02) {
        if (!audio.paused) { try { audio.currentTime = Math.min(dur, c[1]); } catch (err) {} }
        break;
      }
    }
    const vol = Math.max(0, Math.min(1, Number(($('#edVol') || {}).value) || 1));
    let g = vol;
    const fi = Number(($('#edFadeIn') || {}).value) || 0;
    const fo = Number(($('#edFadeOut') || {}).value) || 0;
    const s = Number(($('#edStart') || {}).value) || 0;
    const e = Number(($('#edEnd') || {}).value) || dur;
    if (fi > 0 && cur < s + fi) g *= Math.max(0, Math.min(1, (cur - s) / fi));
    if (fo > 0 && cur > e - fo) g *= Math.max(0, Math.min(1, (e - cur) / fo));
    try { audio.volume = Math.max(0, Math.min(1, g)); } catch (err) {}
  }

  function edPushUndo() {
    edHist.push(edSnap());
    if (edHist.length > 80) edHist.shift();
    edFuture.length = 0;
    paintEditorHistory();
  }

  function paintEditorHistory() {
    const u = $('#edUndoBtn');
    const r = $('#edRedoBtn');
    if (u) u.disabled = !edHist.length;
    if (r) r.disabled = !edFuture.length;
  }

  function paintEditorPlay() {
    const ic = $('#edPlayIcon');
    const lb = $('#edPlayLbl');
    const paused = audio.paused;
    if (ic) ic.innerHTML = paused ? ICON.play : ICON.pause;
    if (lb) lb.textContent = paused ? L('تشغيل') : L('إيقاف مؤقت');
  }

  function applyEditorSliders() {
    const vr = $('#edVolRange');
    const sr = $('#edSpdRange');
    const vEl = $('#edVol');
    const sEl = $('#edSpeed');
    if (vr && vEl) vEl.value = String(Math.max(0, Math.min(1, (Number(vr.value) || 0) / 100)));
    if (sr && sEl) sEl.value = String(Math.min(2, Math.max(0.5, Number(sr.value) || 1)));
    const vv = $('#edVolVal');
    if (vv && vr) vv.textContent = Math.round(Number(vr.value) || 0) + '%';
    const sv = $('#edSpdVal');
    if (sv && sr) sv.textContent = (Number(sr.value) || 1).toFixed(2).replace(/\.?0+$/, '') + 'x';
  }

  function edXToTime(x, w, dur) {
    const span = Math.max(0.001, Math.min(edRange.b || dur, dur) - edRange.a);
    const t = edRange.a + (x / Math.max(1, w)) * span;
    return Math.max(0, Math.min(dur, t));
  }

  async function initEditor() {
    fitEditorCanvas();
    if (!initEditor.wired) {
      initEditor.wired = true;
      window.addEventListener('resize', () => { fitEditorCanvas(); drawEditorWave(); });
      window.addEventListener('mousemove', (e) => {
        if (!edDrag) return;
        const c2 = $('#edWave');
        if (!c2) return;
        const t = currentTrack();
        const dur = (t && t.duration) || 0;
        if (!dur) return;
        const r = c2.getBoundingClientRect();
        const time = edXToTime(e.clientX - r.left, r.width, dur);
        const s = Number(($('#edStart') || {}).value) || 0;
        const en = Number(($('#edEnd') || {}).value) || dur;
        const ra = Math.max(0, Math.min(edRange.a || 0, dur));
        const rb = Math.max(ra, Math.min(edRange.b || dur, dur));
        const st = $('#edStart');
        const eEl = $('#edEnd');
        if (edDrag.which === 'start') {
          if (st) st.value = Math.max(ra, Math.min(time, en - 0.1)).toFixed(1);
        } else if (edDrag.which === 'end') {
          if (eEl) eEl.value = Math.min(rb, Math.max(s + 0.1, time)).toFixed(1);
        } else if (edDrag.which === 'range') {
          const a = Math.max(ra, Math.min(edDrag.anchor, rb));
          const b = Math.max(ra, Math.min(time, rb));
          const lo = Math.min(a, b);
          const hi = Math.max(a, b);
          if (hi - lo >= 0.1) {
            edDrag.moved = true;
            edDrag.lastTime = time;
            if (st) st.value = lo.toFixed(1);
            if (eEl) eEl.value = hi.toFixed(1);
          }
        } else if (edDrag.which === 'play') {
          try { audio.currentTime = Math.max(0, Math.min(dur, time)); } catch (err) {}
        }
        syncEditorInputs();
        drawEditorWave();
      });
      window.addEventListener('mouseup', () => {
        if (edDrag && edDrag.which === 'range') {
          if (edDrag.moved) {
            if (edDrag.before) {
              edHist.push(edDrag.before);
              if (edHist.length > 80) edHist.shift();
              edFuture.length = 0;
              paintEditorHistory();
            }
            toast(L('حُدد المقطع'));
          } else {
            // نقرة واحدة = نقل وقت التشغيل فقط
            const t2 = currentTrack();
            const d2 = (t2 && t2.duration) || 0;
            if (d2) { try { audio.currentTime = Math.max(0, Math.min(d2, edDrag.anchor)); } catch (err) {} }
            drawEditorWave();
          }
        }
        edDrag = null;
      });
      audio.addEventListener('timeupdate', () => { if (S.view.name === 'editor') { edTick(); drawEditorWave(); } });
      audio.addEventListener('play', () => { if (S.view.name === 'editor') paintEditorPlay(); });
      audio.addEventListener('pause', () => { if (S.view.name === 'editor') paintEditorPlay(); });
    }
    const t = currentTrack();
    if (!t) return;
    const dur = t.duration || 0;
    if (edRangePath !== t.path) {
      edRangePath = t.path;
      edRange = { a: 0, b: dur || 0 };
      edCuts = [];
      edHist = [];
      edFuture = [];
      const set = (id, v) => { const el = $('#' + id); if (el) el.value = v; };
      set('edStart', '0');
      set('edEnd', dur ? dur.toFixed(1) : '0');
      set('edFadeIn', '0');
      set('edFadeOut', '0');
      set('edVol', '1');
      set('edSpeed', '1');
      const vr = $('#edVolRange'); if (vr) vr.value = 100;
      const sr = $('#edSpdRange'); if (sr) sr.value = 1;
    } else if (!edRange.b) {
      edRange.b = dur || 0;
    }
    applyEditorSliders();
    const c = $('#edWave');
    if (c && !c._bound) {
      c._bound = true;
      c.addEventListener('mousedown', (e) => {
        if (e.button !== 0) return;
        const t2 = currentTrack();
        const d2 = (t2 && t2.duration) || 0;
        if (!d2) return;
        const r = c.getBoundingClientRect();
        const mouseX = e.clientX - r.left;
        const time = edXToTime(mouseX, r.width, d2);
        const stEl = $('#edStart');
        const enEl = $('#edEnd');
        const start = Number((stEl || {}).value) || 0;
        const end = Number((enEl || {}).value) || d2;
        const span = Math.max(0.01, (edRange.b || d2) - (edRange.a || 0));
        const tol = (14 / Math.max(1, r.width)) * span;
        const ra = Math.max(0, Math.min(edRange.a || 0, d2));
        const rb = Math.max(ra, Math.min(edRange.b || d2, d2));
        const cur = Number(audio.currentTime) || 0;
        const playX = ((cur - ra) / span) * Math.max(1, r.width);
        const nearPlay = cur >= ra && cur <= rb && Math.abs(mouseX - playX) < 8;
        if (Math.abs(time - start) < tol) {
          edPushUndo();
          edDrag = { which: 'start' };
        } else if (Math.abs(time - end) < tol) {
          edPushUndo();
          edDrag = { which: 'end' };
        } else if (nearPlay) {
          edDrag = { which: 'play' };
        } else {
          // اسحب فوق الموجة لتحديد مقطع من - إلى
          edDrag = { which: 'range', anchor: time, moved: false, before: edSnap() };
          toast(L('اسحب لتحديد المقطع من - إلى'));
        }
        e.preventDefault();
        drawEditorWave();
      });
    }
    const page = document.querySelector('.ed-page');
    if (page && !page._slWired) {
      page._slWired = true;
      ['#edVolRange', '#edSpdRange'].forEach((sel) => {
        const inp = page.querySelector(sel);
        if (!inp) return;
        inp.addEventListener('pointerdown', () => { edPending = edSnap(); });
        inp.addEventListener('keydown', () => { if (!edPending) edPending = edSnap(); });
        inp.addEventListener('input', () => {
          applyEditorSliders();
          if (S.view.name === 'editor') {
            edTick();
            if (inp.id === 'edSpdRange' && !audio.paused) {
              audio.playbackRate = Math.min(2, Math.max(0.5, Number(inp.value) || 1));
            }
          }
        });
        inp.addEventListener('change', () => {
          if (edPending) {
            edHist.push(edPending);
            edPending = null;
            if (edHist.length > 80) edHist.shift();
            edFuture.length = 0;
          }
          paintEditorHistory();
        });
      });
    }
    if (edBufferPath !== t.path) await decodeEditorAudio();
    syncEditorInputs();
    drawEditorWave();
  }

  function fitEditorCanvas() {
    const c = $('#edWave');
    if (!c) return;
    const r = c.getBoundingClientRect();
    if (r.width > 0) {
      c.width = Math.round(r.width);
      c.height = Math.round(r.height) || 260;
    }
  }

  async function decodeEditorAudio() {
    const t = currentTrack();
    if (!t) return;
    edBufferPath = t.path;
    edBuffer = null;
    edBuffer = await decodeAudioFile(t.path);
  }

  function syncEditorInputs() {
    const t = currentTrack();
    const dur = t ? (t.duration || 0) : 0;
    const s = Number(($('#edStart') || {}).value) || 0;
    const e = (Number(($('#edEnd') || {}).value) || dur);
    const ra = Math.max(0, Math.min(edRange.a || 0, dur));
    const rb = Math.max(ra + 0.01, Math.min(edRange.b || dur, dur));
    const span = Math.max(0.001, rb - ra);
    const txt = (id, v) => { const el = $('#' + id); if (el) el.textContent = fmt(v); };
    txt('edTime0', ra);
    txt('edTime1', rb);
    txt('edTimeA', s);
    txt('edTimeB', e);
    const ta = $('#edTimeA');
    const tb = $('#edTimeB');
    if (ta) ta.style.left = Math.max(0, Math.min(100, ((s - ra) / span) * 100)) + '%';
    if (tb) tb.style.left = Math.max(0, Math.min(100, ((e - ra) / span) * 100)) + '%';
    const fi = Number(($('#edFadeIn') || {}).value) || 0;
    const fo = Number(($('#edFadeOut') || {}).value) || 0;
    const fiB = $('#edFadeInBtn');
    const foB = $('#edFadeOutBtn');
    if (fiB) fiB.classList.toggle('is-on', fi > 0);
    if (foB) foB.classList.toggle('is-on', fo > 0);
    paintEditorHistory();
    paintEditorPlay();
  }

  function edAccentRgb() {
    const v = (getComputedStyle(document.documentElement).getPropertyValue('--accent') || '').trim();
    const m = /^#([0-9a-f]{6})$/i.exec(v);
    if (!m) return '255,65,54';
    const n = parseInt(m[1], 16);
    return ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255);
  }

  function edAccent2Rgb() {
    const v = (getComputedStyle(document.documentElement).getPropertyValue('--accent2') || '').trim();
    const m = /^#([0-9a-f]{6})$/i.exec(v);
    if (!m) return '255,138,42';
    const n = parseInt(m[1], 16);
    return ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255);
  }

  function drawEditorWave() {
    const c = $('#edWave');
    if (!c) return;
    const ctx = c.getContext('2d');
    const w = c.width;
    const h = c.height;
    ctx.clearRect(0, 0, w, h);
    const t = currentTrack();
    const dur = t ? (t.duration || 0) : 0;
    if (!edBuffer || !dur || edRangePath !== t.path) {
      ctx.fillStyle = 'rgba(255,255,255,0.4)';
      ctx.font = '13px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(L('جاري تحميل الموجة...'), w / 2, h / 2);
      syncEditorInputs();
      return;
    }
    const ra = Math.max(0, Math.min(edRange.a || 0, dur));
    const rb = Math.max(ra + 0.05, Math.min(edRange.b || dur, dur));
    const span = rb - ra;
    const data = edBuffer.getChannelData(0);
    const samples = data.length;
    const startRaw = Number(($('#edStart') || {}).value) || 0;
    const endRaw = Number(($('#edEnd') || {}).value) || dur;
    const start = Math.max(ra, Math.min(startRaw, rb));
    const end = Math.max(start, Math.min(endRaw, rb));
    const sx = ((start - ra) / span) * w;
    const ex = ((end - ra) / span) * w;
    const acc = edAccentRgb();
    const acc2 = edAccent2Rgb();
    const mid = h / 2;
    const ampMax = h * 0.42;
    const step = 3;
    const n = Math.max(1, Math.floor(w / step));
    const per = span / n;
    const amps = new Array(n);
    for (let i = 0; i < n; i++) {
      const t0 = ra + i * per;
      const t1 = t0 + per;
      const i0 = Math.max(0, Math.floor((t0 / dur) * samples));
      const i1 = Math.min(samples, Math.max(i0 + 1, Math.floor((t1 / dur) * samples)));
      const st = Math.max(1, Math.floor((i1 - i0) / 300));
      let mx = 0;
      for (let j = i0; j < i1; j += st) {
        const v = Math.abs(data[j] || 0);
        if (v > mx) mx = v;
      }
      amps[i] = mx;
    }
    const bars = (style, from, to) => {
      ctx.fillStyle = style;
      for (let i = from; i < to; i++) {
        const a = Math.max(0.04, amps[i]);
        const bh = Math.max(2, a * ampMax * 2);
        const x = i * step + 0.5;
        const y = mid - bh / 2;
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(x, y, 2, bh, 1);
        else ctx.rect(x, y, 2, bh);
        ctx.fill();
      }
    };
    bars('rgba(255,255,255,0.22)', 0, n);
    ctx.fillStyle = 'rgba(' + acc + ',0.07)';
    ctx.fillRect(sx, 0, Math.max(0, ex - sx), h);
    const grad = ctx.createLinearGradient(0, 0, w, 0);
    grad.addColorStop(0, 'rgb(' + acc + ')');
    grad.addColorStop(1, 'rgb(' + acc2 + ')');
    ctx.save();
    ctx.beginPath();
    ctx.rect(sx, 0, Math.max(0, ex - sx), h);
    ctx.clip();
    bars(grad, 0, n);
    ctx.restore();
    // تعتيم ما خارج التحديد حتى يظهر المقطع المحدد بوضوح
    if (sx > 0) { ctx.fillStyle = 'rgba(6,6,10,0.36)'; ctx.fillRect(0, 0, sx, h); }
    if (ex < w) { ctx.fillStyle = 'rgba(6,6,10,0.36)'; ctx.fillRect(ex, 0, w - ex, h); }
    // removed (cut) parts
    for (const cut of edCuts) {
      const ca = Math.max(ra, Math.min(cut[0], rb));
      const cb = Math.max(ra, Math.min(cut[1], rb));
      if (cb <= ca) continue;
      const x0 = ((ca - ra) / span) * w;
      const x1 = ((cb - ra) / span) * w;
      const cw = Math.max(1, x1 - x0);
      ctx.save();
      ctx.fillStyle = 'rgba(10,10,14,0.72)';
      ctx.fillRect(x0, 0, cw, h);
      ctx.beginPath();
      ctx.rect(x0, 0, cw, h);
      ctx.clip();
      ctx.strokeStyle = 'rgba(255,255,255,0.12)';
      ctx.lineWidth = 1;
      for (let d = -h; d < cw + h; d += 12) {
        ctx.beginPath();
        ctx.moveTo(x0 + d, h);
        ctx.lineTo(x0 + d + h, 0);
        ctx.stroke();
      }
      ctx.restore();
      ctx.strokeStyle = 'rgba(255,65,54,0.8)';
      ctx.setLineDash([5, 5]);
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(x0, 0); ctx.lineTo(x0, h);
      ctx.moveTo(x1, 0); ctx.lineTo(x1, h);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    // brackets
    const rad = 10;
    const top = 6;
    const bot = h - 6;
    ctx.strokeStyle = 'rgb(' + acc + ')';
    ctx.lineWidth = 2.5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const leftX = Math.max(1, sx);
    const rightX = Math.min(w - 1, ex);
    ctx.beginPath();
    ctx.moveTo(leftX + rad, top); ctx.lineTo(leftX, top); ctx.lineTo(leftX, bot); ctx.lineTo(leftX + rad, bot);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(rightX - rad, top); ctx.lineTo(rightX, top); ctx.lineTo(rightX, bot); ctx.lineTo(rightX - rad, bot);
    ctx.stroke();
    for (const gx of [leftX, rightX]) {
      const x0 = Math.max(1, Math.min(w - 13, gx - 6));
      ctx.fillStyle = 'rgb(' + acc + ')';
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(x0, mid - 22, 12, 44, 6);
      else ctx.rect(x0, mid - 22, 12, 44);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.92)';
      ctx.fillRect(x0 + 5, mid - 14, 2, 28);
    }
    // playhead
    const cur = Number(audio.currentTime) || 0;
    if (S.current === t.id && cur >= ra && cur <= rb) {
      const px = ((cur - ra) / span) * w;
      ctx.fillStyle = 'rgba(255,255,255,0.96)';
      ctx.fillRect(px - 1.25, top, 2.5, bot - top);
      ctx.beginPath();
      ctx.arc(px, top, 5.5, 0, Math.PI * 2);
      ctx.fill();
    }
    syncEditorInputs();
  }

  /* ================= صفحة الإعدادات ================= */

  /* ================= صفحة الإعدادات ================= */

  const GOOGLE_G = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="#4285F4" d="M21.35 11.1H12v3.2h5.35c-.5 2.3-2.44 3.6-5.35 3.6a5.9 5.9 0 010-11.8c1.48 0 2.82.52 3.87 1.52l2.4-2.4A9.5 9.5 0 0012 2.5a9.5 9.5 0 100 19c5.5 0 9.1-3.87 9.1-9.3 0-.38-.04-.75-.1-1.1z"/></svg>';
  function cloudSheetHTML() {
    const c = CLOUD;
    const accounts = c.accounts || [];
    const rows = accounts.map((a) => {
      const init = (a.name || a.email || 'G').trim().charAt(0).toUpperCase();
      return `<button class="acc-row${a.active ? ' on' : ''}" data-act="cloud-switch" data-id="${esc(a.id)}" title="${esc(L('التبديل إلى هذا الحساب'))}">
        <span class="cloud-avatar">${esc(init)}</span>
        <span class="cloud-who"><b>${esc(a.name || a.email)}</b><small>${esc(a.email)}</small></span>
        ${a.active ? `<span class="cloud-dot${c.syncing ? ' busy' : ''}"></span>` : ''}
      </button>`;
    }).join('');
    if (!c.user) {
      return `<div class="acc-side">
        <button class="acc-btn primary" data-act="cloud-signin">${GOOGLE_G}<span>${L('تسجيل الدخول بـ Google')}</span></button>
        ${c.message ? `<div class="cloud-msg">${esc(c.message)}</div>` : ''}
      </div>`;
    }
    const p = c.progress || {};
    const pct = p.total ? Math.min(100, Math.round((p.done / p.total) * 100)) : 0;
    const status = c.syncing ? (p.phase || L('جاري المزامنة…')) + (p.total ? ` (${p.done || 0}/${p.total})` : '') : (c.lastSync ? LF('آخر مزامنة: {t}', { t: new Date(c.lastSync).toLocaleString() }) : L('جاهز للمزامنة'));
    return `<div class="acc-side">
      <div class="acc-list">${rows}</div>
      ${c.syncing ? `<div class="cloud-progress"><i style="width:${pct}%"></i></div>` : ''}
      <small class="acc-status">${esc(status)}</small>
      ${c.message ? `<div class="cloud-msg">${esc(c.message)}</div>` : ''}
      <button class="acc-btn" data-act="cloud-signin">${GOOGLE_G}<span>${L('إضافة حساب آخر')}</span></button>
      <button class="acc-btn ghost" data-act="cloud-signout" ${c.syncing ? 'disabled' : ''}>${L('تسجيل الخروج')}</button>
    </div>`;
  }
  function paintCloudCard() {
    const host = $('#cloudCard');
    if (host && sheetType === 'account') host.innerHTML = cloudSheetHTML();
    const btn = $('#accountBtn');
    if (btn) btn.classList.toggle('on', !!CLOUD.user);
  }
  async function refreshCloud() {
    try {
      const s = await api.cloudStatus();
      if (s) Object.assign(CLOUD, s);
    } catch (e) {}
    paintCloudCard();
  }

  function viewSettings() {
    const s = ST.settings;
    const row = (act, icon, title, sub, extra, attrs) => `<button class="set-row" data-act="${act}" ${attrs || ''}><span class="sic">${icon}</span><span class="stxt"><b>${title}</b>${sub ? `<small>${sub}</small>` : ''}</span>${extra || ''}</button>`;
    const langLabel = s.lang === 'en' ? 'English' : 'العربية';
    return `<div class="set-page-head"><button class="back-btn" data-act="back" style="margin:0">${ICON.chev} ${L('رجوع')}</button><h1>${L('الإعدادات')}</h1></div>
      <div class="set-group"><h3>${L('عام')}</h3>
        ${row('open-sheet', ICON.globe, L('لغة التطبيق'), L('اختر لغة واجهة التطبيق'), `<span class="sval">${langLabel}</span>`, 'data-sheet="language"')}
        ${row('open-sheet', ICON.hanger, L('سمات المظهر'), L('تخصيص مظهر مشغل الموسيقى'), `<span class="sval">${themeName(s.theme)}</span>`, 'data-sheet="theme"')}
      </div>
      <div class="set-group"><h3>${L('الموسيقى')}</h3>
        ${row('scan', ICON.scan, L('فحص الموسيقى'), L('ابحث عن الأغاني الجديدة في المجلدات المضافة'))}
        ${row('open-sheet', ICON.timer, L('وقت النوم'), sleepTimer ? LF('مؤقت نشط: متبقٍ {t}', { t: fmt(Math.max(0, Math.ceil((sleepTimer.endAt - Date.now()) / 1000))) }) : L('إيقاف الموسيقى تلقائيًا بعد مدة'), '', 'data-sheet="sleep"')}
        ${row('open-eq', ICON.tune, L('ضبط الصوت'), L('المعادل، تعزيز الجهير، والصدى'), `<span class="sval${s.eq.on ? ' on' : ''}">${s.eq.on ? L('مفعّل') : L('متوقف')}</span>`)}
        ${row('open-sheet', ICON.speed, L('سرعة التشغيل'), L('سرعة تشغيل الأغاني'), `<span class="sval">${speedLabel()}</span>`, 'data-sheet="speed"')}
      </div>
      <div class="set-group"><h3>${L('كلمات الأغاني')}</h3>
        <div class="set-row" style="display:flex;align-items:center;gap:10px;justify-content:space-between">
          <span class="stxt"><b>${L('مزامنة الكلمات')}</b><small>${L('ضبط تقدم/تأخير الكلمات (ثوانٍ)')}</small></span>
          <span style="display:flex;align-items:center;gap:8px">
            <button class="btn" data-act="lyrics-offset-down">−</button>
            <span id="lyricsOffsetVal" class="sval">${(ST.settings.lyricsOffset || 0).toFixed(1)}</span>
            <button class="btn" data-act="lyrics-offset-up">+</button>
          </span>
        </div>
      </div>
      <div class="set-group"><h3>${L('المظهر والتشغيل')}</h3>
        ${row('open-sheet', ICON.hanger, L('موضوع اللاعب'), L('ألوان شاشة التشغيل الكاملة'), `<span class="sval">${themeName(s.theme)}</span>`, 'data-sheet="theme"')}
        ${row('toggle-shuffle', ICON.shuffle, L('التشغيل العشوائي'), L('خلط الأغاني عند التشغيل'), `<span class="sval${s.shuffle ? ' on' : ''}">${s.shuffle ? L('مفعّل') : L('متوقف')}</span>`)}
        ${row('cycle-repeat', ICON.repeat, L('تكرار'), L('تكرار كل الأغاني أو الأغنية الحالية'), `<span class="sval${s.repeat !== 'off' ? ' on' : ''}">${s.repeat === 'all' ? L('كل الأغاني') : s.repeat === 'one' ? L('أغنية واحدة') : L('متوقف')}</span>`)}
      </div>
      <div class="set-group"><h3>${L('المكتبة')}</h3>
        ${row('tab', ICON.folder, L('المجلدات'), LF('{n} مجلدًا في المكتبة', { n: ST.folders.length }), '', 'data-tab="folders"')}
        ${row('add-folder', ICON.plus, L('إضافة مجلد'), L('اختر مجلدًا فيه ملفات موسيقى'))}
        <button class="set-row danger" data-act="clear-library"><span class="sic">${ICON.trash}</span><span class="stxt"><b>${L('حذف كل الموسيقى من المكتبة')}</b><small>${L('يزيل الأغاني والمجلدات من التطبيق فقط، دون حذف الملفات من الجهاز')}</small></span></button>
      </div>
      <div class="set-group"><h3>${L('المساعدة')}</h3>
        ${row('problems', ICON.warn, L('المشاكل'), LF('ملفات تعذرت قراءتها: {n}', { n: problems.length }))}
        ${row('about', ICON.info, L('حول Ben music'), L('معلومات التطبيق'))}
      </div>`;
  }

  /* ================= تحديث المكتبة ================= */

  function onLibrary(data) {
    T.length = 0;
    byId.clear();
    for (const t of data.tracks || []) {
      T.push(t);
      byId.set(t.id, t);
      applyOverride(t);
    }
    problems = data.problems || [];
    let dirty = false;
    for (const t of T) {
      if (!ST.added[t.id]) {
        ST.added[t.id] = Date.now();
        dirty = true;
      }
    }
    if (dirty) save();

    S.scan = null;
    paintScan();

    // لا تحمّل آخر أغنية تلقائياً — يبقى المشغل فارغاً حتى يختار المستخدم أغنية.

    renderTabs();
    renderView();
    paintPlayer();
  }

  /* ================= اللغة ================= */

  function localizeStatic() {
    document.querySelectorAll('[data-i18n-title]').forEach((el) => {
      const s = L(el.dataset.i18nTitle);
      el.title = s;
      if (el.hasAttribute('aria-label')) el.setAttribute('aria-label', s);
    });
    document.querySelectorAll('[data-i18n-aria]').forEach((el) => el.setAttribute('aria-label', L(el.dataset.i18nAria)));
    const pt = $('#plTitle');
    if (pt && !S.current) pt.textContent = L('اختر أغنية');
  }

  function setLang(lang) {
    ST.settings.lang = lang === 'en' ? 'en' : 'ar';
    window.I18N.set(ST.settings.lang);
    save();
    localizeStatic();
    closeSheet();
    renderTabs();
    renderView(true);
    paintPlayer();
    const eqScr = $('#eqScreen');
    if (eqScr && !eqScr.hidden) renderEq();
    toast(L('تم تغيير اللغة'));
  }

  /* ================= البدء ================= */

  async function init() {
    wirePlayer();
    try { startFootViz(); } catch (e) {}
    document.addEventListener('click', onClick);
    document.addEventListener('mousedown', (e) => {
      const el = e.target.closest('[data-act="ov-seek"]');
      if (!el || e.button !== 0) return;
      let dragging = true;
      seekOverlay(el, e.clientX, e.clientY);
      const move = (ev) => { if (dragging) seekOverlay(el, ev.clientX, ev.clientY); };
      const up = () => { dragging = false; document.removeEventListener('mousemove', move); document.removeEventListener('mouseup', up); };
      document.addEventListener('mousemove', move);
      document.addEventListener('mouseup', up);
    });

    api.onProgress((p) => {
      S.scan = { done: p.done || 0, total: p.total || 0 };
      paintScan();
    });
    api.onLibrary((data) => { if (ST) onLibrary(data); });
    if (api.onUpdateAvailable) {
      api.onUpdateAvailable((info) => {
        const v = (info && info.version) || '';
        toast(L('تحديث متوفر') + (v ? ' (v' + v + ')' : ''));
      });
    }
    if (api.onUpdateDownloaded) {
      api.onUpdateDownloaded((info) => {
        const v = (info && info.version) || '';
        toast(L('تم تنزيل التحديث، أعد تشغيل التطبيق') + (v ? ' (v' + v + ')' : ''));
      });
    }
    if (api.onUpdateError) {
      api.onUpdateError((e) => { if (e && e.message) console.warn('update err', e.message); });
    }
    if (api.onCloudState) {
      api.onCloudState((s) => {
        if (!s) return;
        const wasSyncing = CLOUD.syncing;
        Object.assign(CLOUD, s);
        paintCloudCard();
        if (wasSyncing && !s.syncing && s.lastSync) toast(L('تمت المزامنة'));
        if (sheetType === 'account') paintCloudCard();
      });
    }

    let res = null;
    try {
      res = await api.init();
    } catch (e) {
      toast(L('تعذر بدء التطبيق'));
      return;
    }
    ST = res.state;
    normalizeState();
    window.I18N.set(ST.settings.lang);
    localizeStatic();
    audio.volume = ST.settings.volume;
    audio.playbackRate = ST.settings.speed;
    $('#volRange').value = ST.settings.volume;
    if (res.scanning) S.scan = res.progress || { done: 0, total: 0 };

    renderTabs();
    renderView();
    paintPlayer();
    paintScan();

    if (res.tracks && res.tracks.length) onLibrary({ tracks: res.tracks, problems: [] });
    refreshCloud();
  }

  init();
})();
