// يضيف مجلد الموسيقى إلى حالة التطبيق (يُشغَّل والتطبيق مغلق).
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

const f = path.join(process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming'), 'DDMusic PC', 'ddmusic-state.json');
const s = JSON.parse(fs.readFileSync(f, 'utf8'));
const dir = process.argv[2] || path.join(os.homedir(), 'Documents', 'music');
s.folders = [path.resolve(dir)];
s.settings = s.settings || {};
s.settings.lang = s.settings.lang === 'en' ? 'en' : 'ar';
fs.writeFileSync(f, JSON.stringify(s));
console.log('folders:', s.folders, '| added:', Object.keys(s.added || {}).length, '| lang:', s.settings.lang);
