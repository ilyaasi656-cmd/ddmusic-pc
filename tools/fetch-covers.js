// ينزّل أغلفة الأغاني الرسمية (Deezer / Spotify catalog artwork) إلى مجلد بيانات التطبيق.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

const OUT_DIR = path.join(process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming'), 'DDMusic PC', 'covers');
const cand = JSON.parse(fs.readFileSync(path.join(__dirname, 'cover-candidates.json'), 'utf8'));

// id -> [نص البحث, رقم النتيجة] أو [نص بحث مخصص, 0]
const PICK = {
  '921ba3793435': ['Evanescence Bring Me to Life', 0],
  '93fce84b090f': ['3 Strikes', 0],
  '145a578c93ff': ['Juice WRLD All Girls Are the Same', 0],
  '533460fc10d6': ['Alximo Paparazzi', 2],
  '2b3849319615': ['vegas song', 0],
  '122a22ac6079': ['NEFFEX Better Days', 0],
  'c33360c760db': ['Doechii What It Is Block Boy Kodak Black', 0],
  '12582f3d3953': ['Lady Gaga Poker Face', 0],
  '8c269959b7e9': ['Rihanna Diamonds', 0],
  'a76f5b159884': ['Trippie Redd Wish', 0],
  '3dfd8848cb90': ['Halsey Without Me', 0],
  '78061dfc68b1': ['Ayoub Africano Bravo', 0],
  'dc11ac37704c': ['Drake One Dance', 0],
  'ac373deb8778': ['Justin Bieber Baby Ludacris', 0],
  '5e28a6b35739': ['sped now Birds for Some Reason', 1],
  'fb51532acd54': ['بتمنى أنساك', 2],
  '70c809c71796': ["The Chainsmokers Don't Let Me Down", 0],
  'a72710a01ca3': ['Katy Perry E.T.', 0],
  '2efc396c0ab3': ['Ed Sheeran Shape of You', 1],
  '9473f9efa8b6': ['ElGrandeToto Comforter Ayra Starr', 0],
  '064e4e0c736f': ['Eminem Mockingbird', 1],
  '688c2cff6989': ['Alan Walker Faded', 2],
  '8823ee60b0c7': ['Intro Infected', 0],
  '54038eb512b1': ['Jaymes Young Infinity', 0],
  'ccd6bd162b69': ['KAROL G Judeline rusowsky', 0],
  'd6fac2a91b5c': ['Kendrick Lamar Not Like Us', 0],
  'e2bcad2b8f88': ['Lady Gaga Judas', 1],
  'e9a931cdd48c': ['Lil Tecca Ransom', 0],
  '29ad89c97d45': ['Lost Sky Fearless pt II', 0],
  'cf5ff67e9f8d': ['Mghayer', 0],
  'c42c4fb8bc36': ['Michael Jackson Billie Jean', 1],
  '5ede285b513e': ['my hand is my only lover', 1],
  '78e63f418403': ['NEFFEX Cold', 0],
  '88322ae1b10f': ['NEFFEX Grateful', 0],
  '33ef8c42bebf': ['Roddy Ricch The Box', 0],
  '91364d9db72f': ['shine slowed', 0],
  'f5a592da4da8': ['The Weeknd Starboy', 0],
  '8653bae699b5': ['sweat sweater', 1],
  '7903d8f8ff3b': ['The Weeknd One Of The Girls The Idol', 0],
  '786432abdc32': ['انا نجم', 0]
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function search(q) {
  const url = 'https://api.deezer.com/search?q=' + encodeURIComponent(q) + '&limit=5';
  const r = await fetch(url, { signal: AbortSignal.timeout(15000) });
  const j = await r.json();
  return (j.data || []).map((x) => ({
    title: x.title,
    artist: x.artist && x.artist.name,
    album: x.album && x.album.title,
    cover: x.album && x.album.cover_big,
    coverXl: x.album && x.album.cover_xl
  }));
}

(async () => {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const index = {};
  let ok = 0;
  for (const [id, [q, idx]] of Object.entries(PICK)) {
    let list = (cand[id] && cand[id].q === q && cand[id].results) || null;
    if (!list) {
      try { list = await search(q); } catch (e) { list = null; }
      await sleep(260);
    }
    const pick = list && list[idx];
    if (!pick || !pick.cover) { console.log(`MISS ${id} ${q}`); continue; }
    try {
      const res = await fetch(pick.cover, { signal: AbortSignal.timeout(20000) });
      if (!res.ok) { console.log(`FAIL ${id} ${q} http ${res.status}`); continue; }
      const buf = Buffer.from(await res.arrayBuffer());
      fs.writeFileSync(path.join(OUT_DIR, id + '.jpg'), buf);
      index[id] = { title: pick.title, artist: pick.artist, album: pick.album, bytes: buf.length };
      ok++;
      console.log(`OK ${id} | ${pick.artist} - ${pick.title} (${pick.album}) ${(buf.length / 1024).toFixed(0)}KB`);
    } catch (e) {
      console.log(`ERR ${id} ${q} ${e.message}`);
    }
    await sleep(120);
  }
  fs.writeFileSync(path.join(OUT_DIR, '_index.json'), JSON.stringify(index, null, 1));
  console.log(`DONE ${ok}/${Object.keys(PICK).length} -> ${OUT_DIR}`);
})();
