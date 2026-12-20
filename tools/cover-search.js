// يبحث في Deezer عن أغلفة مرشحة لكل ملف صوتي.
const fs = require('node:fs');
const path = require('node:path');

const tracks = JSON.parse(fs.readFileSync(path.join(__dirname, 'tracks.json'), 'utf8'));

// استعلامات مخصصة حسب معرف الأغنية (id)
const Q = {
  '921ba3793435': 'Evanescence Bring Me to Life',
  '7677676d18d3': '2Pac Pop Smoke Write This Down',
  '93fce84b090f': '3 Strikes',
  '145a578c93ff': 'Juice WRLD All Girls Are the Same',
  '533460fc10d6': 'Alximo Paparazzi',
  'f555f4ea91cf': '',
  '2b3849319615': 'vegas song',
  '122a22ac6079': 'NEFFEX Better Days',
  'c33360c760db': 'Doechii What It Is Block Boy Kodak Black',
  '12582f3d3953': 'Lady Gaga Poker Face',
  '8c269959b7e9': 'Rihanna Diamonds',
  'a76f5b159884': 'Trippie Redd Wish',
  '3dfd8848cb90': 'Halsey Without Me',
  '09697ac92a25': 'كفاحي',
  '78061dfc68b1': 'Ayoub Africano Bravo',
  'dc11ac37704c': 'baby I like your style',
  'ac373deb8778': 'Justin Bieber Baby Ludacris',
  '5e28a6b35739': 'birds for some reason',
  'fb51532acd54': 'بتمنى أنساك',
  '70c809c71796': "The Chainsmokers Don't Let Me Down",
  '951d1369817e': 'Draganov',
  'a72710a01ca3': 'Katy Perry E.T.',
  '2efc396c0ab3': 'Ed Sheeran Shape of You',
  '9473f9efa8b6': 'ElGrandeToto Comforter Ayra Starr',
  '064e4e0c736f': 'Eminem Mockingbird',
  '688c2cff6989': 'Alan Walker Faded',
  '30dd3403e2ce': 'Fairytale',
  '8823ee60b0c7': 'Intro Infected',
  '54038eb512b1': 'Jaymes Young Infinity',
  'ccd6bd162b69': 'KAROL G Judeline rusowsky',
  'd6fac2a91b5c': 'Kendrick Lamar Not Like Us',
  'e2bcad2b8f88': 'Lady Gaga Judas',
  'e9a931cdd48c': 'Lil Tecca Ransom',
  '29ad89c97d45': 'Lost Sky Fearless pt II',
  'cf5ff67e9f8d': 'Mghayer',
  'c42c4fb8bc36': 'Michael Jackson Billie Jean',
  '5ede285b513e': 'my hand is my only lover',
  '78e63f418403': 'NEFFEX Cold',
  '88322ae1b10f': 'NEFFEX Grateful',
  '5a6c8d46cdc6': 'OUTSIDE',
  '33ef8c42bebf': 'Roddy Ricch The Box',
  '91364d9db72f': 'shine slowed',
  'f5a592da4da8': 'The Weeknd Starboy',
  '8653bae699b5': 'sweat sweater',
  'f0ba5069a702': 'Thank you',
  '7903d8f8ff3b': 'The Weeknd JENNIE One Of The Girls',
  'f81c4dd0b4a2': 'Wecand',
  '786432abdc32': 'انا نجم',
  '5274c7fa0e8e': '',
  'd97d254d3f38': 'مين ايصدق',
  '4001abe0b4ea': 'يخسرا'
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function deezer(q) {
  const url = 'https://api.deezer.com/search?q=' + encodeURIComponent(q) + '&limit=5';
  const r = await fetch(url, { signal: AbortSignal.timeout(15000) });
  const j = await r.json();
  return (j.data || []).map((x) => ({
    title: x.title,
    artist: x.artist && x.artist.name,
    album: x.album && x.album.title,
    dur: x.duration,
    cover: x.album && x.album.cover_xl,
    coverBig: x.album && x.album.cover_big
  }));
}

(async () => {
  const out = {};
  for (const t of tracks) {
    const q = Q[t.id] != null ? Q[t.id] : '';
    if (!q) {
      console.log(`-- ${t.id} [${t.file}] : SKIP (no query)`);
      continue;
    }
    try {
      const res = await deezer(q);
      out[t.id] = { file: t.file, q, results: res };
      console.log(`-- ${t.id} [${t.file}] q="${q}"`);
      res.slice(0, 3).forEach((r, i) => console.log(`   ${i}: ${r.artist} - ${r.title} (${r.album}) ${r.dur}s`));
    } catch (e) {
      console.log(`-- ${t.id} [${t.file}] ERROR ${e.message}`);
    }
    await sleep(260);
  }
  fs.writeFileSync(path.join(__dirname, 'cover-candidates.json'), JSON.stringify(out, null, 1));
})();
