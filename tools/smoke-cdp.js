// فحص آلي للتطبيق عبر CDP (التحقق من الأغلفة، الخلفية الملونة، اللغة، الخط، والحركات).
const PORT = Number(process.argv[2] || 9223);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function getTarget() {
  for (let i = 0; i < 60; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${PORT}/json`);
      const list = await r.json();
      const p = list.find((x) => x.type === 'page' && /index\.html/.test(x.url));
      if (p) return p;
    } catch (e) {}
    await sleep(500);
  }
  throw new Error('no page target');
}

(async () => {
  const target = await getTarget();
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0;
  const pending = new Map();
  const errors = [];
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) {
      const { res, rej } = pending.get(m.id);
      pending.delete(m.id);
      if (m.error) rej(new Error(m.error.message)); else res(m.result);
    } else if (m.method === 'Runtime.exceptionThrown') {
      errors.push('EXC: ' + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text));
    } else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') {
      errors.push('CONSOLE: ' + m.params.args.map((a) => a.value || a.description || '').join(' '));
    }
  };
  const send = (method, params = {}) => new Promise((res, rej) => { const i = ++id; pending.set(i, { res, rej }); ws.send(JSON.stringify({ id: i, method, params })); });
  const evalJS = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  };
  await send('Runtime.enable');

  const results = [];
  const check = (name, ok, info) => { results.push({ name, ok, info }); console.log((ok ? 'PASS ' : 'FAIL ') + name + ' :: ' + JSON.stringify(info)); };

  // انتظر تحميل المكتبة
  let loaded = null;
  for (let i = 0; i < 80; i++) {
    loaded = await evalJS(`(() => { const l = document.querySelector('#plTitle'); const tabs = document.querySelectorAll('.tab').length; return { tabs, pl: l ? l.textContent : '', scan: !document.querySelector('#scanbar').hidden }; })()`);
    if (loaded.tabs >= 6 && !loaded.scan) break;
    await sleep(500);
  }
  const base = await evalJS(`(() => ({ dir: document.documentElement.dir, lang: document.documentElement.lang, font: getComputedStyle(document.body).fontFamily, rubik: document.fonts.check('16px Rubik'), amb: getComputedStyle(document.documentElement).getPropertyValue('--amb1').trim(), tabs: [...document.querySelectorAll('.tab')].map(x => x.textContent) }))()`);
  check('init/font/rtl', /Rubik/.test(base.font) && base.rubik && base.dir === 'rtl', base);

  // الأغاني
  await evalJS(`document.querySelector('[data-tab="songs"]').click()`);
  await sleep(800);
  const songs = await evalJS(`(() => ({ rows: document.querySelectorAll('.trow').length, covers: document.querySelectorAll('.trow img.art').length, h1: document.querySelector('.page-head h1').textContent.trim(), anim: getComputedStyle(document.querySelector('#view')).animationName }))()`);
  check('library loaded with covers', songs.rows === 53 && songs.covers >= 35, songs);
  check('view animation', songs.anim === 'viewIn', songs.anim);

  // تشغيل أول أغنية
  await evalJS(`document.querySelector('#audio').pause()`);
  await sleep(200);
  await evalJS(`document.querySelectorAll('.trow')[10].click()`);
  await sleep(5000);
  const play = await evalJS(`(() => { const a = document.querySelector('#audio'); const s = getComputedStyle(document.documentElement); return { paused: a.paused, ct: Math.round(a.currentTime * 10) / 10, amb1: s.getPropertyValue('--amb1').trim(), amb2: s.getPropertyValue('--amb2').trim(), amb3: s.getPropertyValue('--amb3').trim(), title: document.querySelector('#plTitle').textContent, sub: document.querySelector('#plSub').textContent, cover: (document.querySelector('#plArt img') || {}).src ? document.querySelector('#plArt img').src.slice(0, 26) : '', rowTitle: document.querySelectorAll('.trow .tmain b')[10].textContent }; })()`);
  check('audio playing', play.paused === false && play.ct > 0.2, { paused: play.paused, ct: play.ct, title: play.title, rowTitle: play.rowTitle, cover: play.cover });
  check('ambient colors from cover', !!play.amb1 && play.amb1 !== base.amb && play.amb1 !== '255 122 46', { before: base.amb, after: [play.amb1, play.amb2, play.amb3] });

  // المشغل الكامل
  await evalJS(`document.querySelector('#nowBtn').click()`);
  await sleep(700);
  const ov = await evalJS(`(() => ({ open: !document.querySelector('#overlay').hidden, cls: document.querySelector('#overlay').className, cover: !!document.querySelector('.ov-cover img'), title: document.querySelector('.ov-title').textContent, anim: getComputedStyle(document.querySelector('#overlay')).animationName, ring: getComputedStyle(document.querySelector('.ring-fg')).stroke }))()`);
  check('overlay + ambient ring', ov.open && ov.cls.includes('is-playing') && ov.cover && ov.anim === 'ovIn', ov);
  await evalJS(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))`);
  await sleep(300);

  // اللغة الإنجليزية
  await evalJS(`document.querySelector('#settingsBtn').click()`);
  await sleep(600);
  const setAr = await evalJS(`(() => ({ h1: document.querySelector('.set-page-head h1').textContent, langRow: document.querySelector('[data-sheet="language"]').textContent.replace(/\\s+/g, ' ').trim() }))()`);
  await evalJS(`document.querySelector('[data-sheet="language"]').click()`);
  await sleep(500);
  const langSheet = await evalJS(`(() => ({ rows: [...document.querySelectorAll('.lang-row')].map(x => x.textContent.replace(/\\s+/g, ' ').trim()), head: document.querySelector('#sheet h3').textContent.trim() }))()`);
  await evalJS(`document.querySelector('[data-lang="en"]').click()`);
  await sleep(900);
  const en = await evalJS(`(() => ({ dir: document.documentElement.dir, lang: document.documentElement.lang, tabs: [...document.querySelectorAll('.tab')].map(x => x.textContent), h1: document.querySelector('.set-page-head h1').textContent, back: document.querySelector('.set-page-head .back-btn').textContent.trim(), plSub: document.querySelector('#plSub').textContent, rows: [...document.querySelectorAll('.set-row')].slice(0, 6).map(x => x.textContent.replace(/\\s+/g, ' ').trim()), searchTip: document.querySelector('#searchBtn').title }))()`);
  check('language switch to English', en.dir === 'ltr' && en.lang === 'en' && en.tabs[0] === 'For You' && en.h1 === 'Settings', en);
  check('settings language row (ar)', /العربية/.test(setAr.langRow) && langSheet.rows.length === 2, { setAr, langSheet });

  // رجوع للعربية
  await evalJS(`document.querySelector('[data-sheet="language"]').click()`);
  await sleep(500);
  await evalJS(`document.querySelector('[data-lang="ar"]').click()`);
  await sleep(900);
  const back = await evalJS(`(() => { document.querySelector('#audio').pause(); document.querySelector('[data-act="go-home"]').click(); return { dir: document.documentElement.dir, lang: document.documentElement.lang, tabs: [...document.querySelectorAll('.tab')].map(x => x.textContent), toast: document.querySelector('#toast').textContent }; })()`);
  check('language back to Arabic', back.dir === 'rtl' && back.lang === 'ar' && back.tabs[0] === 'لأجلك', back);

  check('no console/runtime errors', errors.length === 0, errors.slice(0, 5));

  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
  ws.close();
  process.exit(failed.length ? 1 : 0);
})().catch((e) => { console.error('SMOKE ERROR', e); process.exit(2); });
