// يسرد الملفات الصوتية مع وسومها المحفوظة.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

(async () => {
  const dir = process.argv[2] || 'C:/Users/DIABLO/Documents/music';
  const mm = await import('music-metadata');
  const files = fs.readdirSync(dir).filter((f) => /\.(mp3|m4a|wav|flac|ogg|opus|aac)$/i.test(f));
  const out = [];
  for (const f of files) {
    const full = path.join(dir, f);
    const id = crypto.createHash('sha1').update(full.toLowerCase()).digest('hex').slice(0, 12);
    let title = '', artist = '', album = '', dur = 0, pic = false;
    try {
      const p = await mm.parseFile(full, { duration: true, skipCovers: false });
      const c = p.common || {};
      title = c.title || '';
      artist = c.artist || '';
      album = c.album || '';
      dur = Math.round((p.format && p.format.duration) || 0);
      pic = !!(c.picture && c.picture.length);
    } catch (e) {}
    out.push({ id, file: f, title, artist, album, dur, pic });
    console.log(`${id} | ${dur}s | pic:${pic ? 'Y' : 'N'} | t:${title} | a:${artist} | al:${album} | f:${f}`);
  }
  fs.writeFileSync(path.join(__dirname, 'tracks.json'), JSON.stringify(out, null, 1));
})();
