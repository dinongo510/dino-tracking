// DINO-037b — Đồ họa Pixel Arcade (Logo DINOMET & minh họa SVG <rect> crispEdges đa màu)
// Mọi hình vẽ từ ma trận lưới để giữ đúng 16 màu arcade, không dính sắc đỏ Neon.

const SVG_CACHE = new Map();

function gridToSvg(rows, pal, { w = 16, h = 16, pad = 0 } = {}) {
  const vw = w + pad * 2;
  const vh = h + pad * 2;
  const rects = [];
  for (let y = 0; y < rows.length; y++) {
    const row = rows[y];
    let x = 0;
    while (x < row.length) {
      const ch = row[x];
      const fill = pal[ch];
      if (!fill) { x++; continue; }
      let len = 1;
      while (x + len < row.length && row[x + len] === ch) len++;
      rects.push(`<rect x="${x + pad}" y="${y + pad}" width="${len}" height="1" fill="${fill}"/>`);
      x += len;
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${vw} ${vh}" shape-rendering="crispEdges">${rects.join('')}</svg>`;
}

function spriteUri(key, rows, pal, opts = {}) {
  const k = `${key}|${opts.pad || 0}`;
  if (!SVG_CACHE.has(k)) {
    const svg = gridToSvg(rows, pal, { w: rows[0]?.length || 16, h: rows.length || 16, ...opts });
    SVG_CACHE.set(k, 'data:image/svg+xml;utf8,' + encodeURIComponent(svg));
  }
  return SVG_CACHE.get(k);
}

// Bảng màu 16 màu Arcade chuẩn DINO-037b
export const PX_PALETTE = {
  N: '#1D2B53', // xanh than đậm (viền)
  D: '#0F1530', // xanh đêm
  W: '#FFF1E8', // trắng kem
  Y: '#FFEC27', // vàng rực
  O: '#FFA300', // cam
  R: '#FF004D', // đỏ arcade
  P: '#FF77A8', // hồng
  V: '#A86CFF', // tím sáng
  U: '#7E2553', // tím đậm
  B: '#29ADFF', // xanh dương
  G: '#00E436', // xanh lá
  T: '#00D5C9', // xanh ngọc
  C: '#FFCCAA', // đào / da
  S: '#C2C3C7', // bạc xám
  K: '#5F574F', // nâu đồng
  E: '#008751', // xanh rừng đậm
};

// Logo D–M pixel 24x24
export const DINO_ICON_ROWS = [
  '........................',
  '.RRRRRRRRRRRRRR.........',
  '..RRRRRRRRRRRRRRRR......',
  '..RRUUUUUUUUUUUURRR.....',
  '...RR............URR....',
  '...RRR.............RR...',
  '....RRU.............RR..',
  '.....RU.R...........RRU.',
  '......URRU....RR.....RR.',
  '.......RRR....RRR....RRU',
  '......RRRRU..RRRRU...RRU',
  '......RRURR..RRURR...RRU',
  '.....RRUURRURRUURRU..RRU',
  '.....RRU..RRRRU..RR..RRU',
  '....RRUU..RRRUU..RUU.RRU',
  '....RRU....RUU....U.RRUU',
  '...RRUU....RU.......RRU.',
  '..RRRU..RR..U......RRUU.',
  '..RRUU..RRU.......RRUU..',
  '.RRUU..RRUU.....RRRUU...',
  '.RRU...RRRRRRRRRRRUU....',
  'RRUU..RRRRRRRRRUUUU.....',
  '.UU....UUUUUUUUU........',
  '........................',
];

// DINO-052: logo pixel lớn cho màn intro/tap-gate, quét từ logo vector (32x30) + bóng 1px
export const DINO_INTRO_ROWS = [
  '..................................',
  '..................................',
  '..RRRRRRRRRRRRRRRRRRR.............',
  '..RRRRRRRRRRRRRRRRRRRRRR..........',
  '...RRRRRRRRRRRRRRRRRRRRRRR........',
  '...RRRRRRRRRRRRRRRRRRRRRRRR.......',
  '....RRRRUUUUUUUUUUUUUUURRRRR......',
  '....RRRRU...............RRRRR.....',
  '.....RRRR................URRRR....',
  '......RRRU.................RRRR...',
  '......RRRR...........R.....RRRRU..',
  '.......RRUURR.......RRU.....RRRR..',
  '........UURRRR......RRR.....RRRRU.',
  '..........RRRRU....RRRRU.....RRRU.',
  '.........RRRRRR....RRRRR.....RRRU.',
  '.........RRRRRRU..RRRRRRR....RRRU.',
  '........RRRRRRRR..RRRRRRRU...RRRR.',
  '........RRRUURRRURRRRURRRR...RRRUU',
  '.......RRRRU.RRRRRRRUURRRRU..RRRU.',
  '.......RRRUU..RRRRRRU..RRRR..RRRU.',
  '......RRRRU...RRRRRUU...RUUU.RRRU.',
  '.....RRRRUU....RRRRU.....U..RRRRU.',
  '.....RRRRU.....RRRUU........RRRUU.',
  '....RRRRUU......RUU........RRRRU..',
  '....RRRRU...RR...U........RRRRUU..',
  '...RRRRUU..RRRR..........RRRRRU...',
  '...RRRUU...RRRUU.......RRRRRRUU...',
  '..RRRRU...RRRRU......RRRRRRRUU....',
  '..RRRUU..RRRRRRRRRRRRRRRRRUUU.....',
  '.RRRRU...RRRRRRRRRRRRRRRRUU.......',
  '.RRRUU..RRRRRRRRRRRRRRUUUU........',
  '..UUU....UUUUUUUUUUUUUU...........',
];

export function dinoMarkSvg({ size = 28 } = {}) {
  return gridToSvg(DINO_ICON_ROWS, PX_PALETTE, { w: 24, h: 24 })
    .replace('<svg ', `<svg width="${size}" height="${size}" class="px-logo-mark" aria-hidden="true" `);
}

export function dinoMarkUri() {
  return spriteUri('dino_mark', DINO_ICON_ROWS, PX_PALETTE, { w: 24, h: 24 });
}

// Phông chữ pixel 5x7 cho DINOMET trong SVG logo ngang
const LETTERS_5X7 = {
  D: ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
  I: ['11111', '00100', '00100', '00100', '00100', '00100', '11111'],
  N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
  O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
};

/** Tạo SVG logo ngang đầy đủ (icon D–M 24x24 + chữ DINOMET vàng viền xanh than bóng đỏ). */
export function buildFullPixelLogoSvg() {
  const markRects = [];
  for (let y = 0; y < 24; y++) {
    for (let x = 0; x < 24; x++) {
      const f = PX_PALETTE[DINO_ICON_ROWS[y][x]];
      if (f) markRects.push(`<rect x="${x}" y="${y}" width="1" height="1" fill="${f}"/>`);
    }
  }
  const word = 'DINOMET';
  const scale = 2;
  const startX = 28;
  const startY = 5;
  const shadowRects = [];
  const outlineRects = [];
  const fillRects = [];
  word.split('').forEach((ch, idx) => {
    const g = LETTERS_5X7[ch];
    const ox = startX + idx * 7 * scale;
    for (let y = 0; y < 7; y++) {
      for (let x = 0; x < 5; x++) {
        if (g[y][x] !== '1') continue;
        const px = ox + x * scale;
        const py = startY + y * scale;
        shadowRects.push(`<rect x="${px + 2}" y="${py + 3}" width="${scale}" height="${scale}" fill="#FF004D"/>`);
        outlineRects.push(`<rect x="${px - 1}" y="${py}" width="${scale + 2}" height="${scale}" fill="#1D2B53"/><rect x="${px}" y="${py - 1}" width="${scale}" height="${scale + 2}" fill="#1D2B53"/>`);
        fillRects.push(`<rect x="${px}" y="${py}" width="${scale}" height="${scale}" fill="${y < 2 ? '#FFF1E8' : '#FFEC27'}"/>`);
      }
    }
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 126 24" shape-rendering="crispEdges">${markRects.join('')}${shadowRects.join('')}${outlineRects.join('')}${fillRects.join('')}</svg>`;
}

// Tập icon 16x16 pixel đa màu theo từng mục tiêu / khu vực
const SPRITES = {
  // Type buổi tập (Vàng + Cam)
  'type/suc-manh': [
    '................',
    '.NN..........NN.',
    '.NO..NNNNNN..ON.',
    'NYO..YYYYYY..OYN',
    'NYO..NNNNNN..OYN',
    '.NO..........ON.',
    '.NN..........NN.',
    '..N..OOOOOO..N..',
    '..N..YYYYYY..N..',
    '................',
    '...NNN....NNN...',
    '..NYYYN..NYYYN..',
    '..NOOON..NOOON..',
    '...NNN....NNN...',
    '................',
    '................',
  ],
  'type/chay-bo': [
    '......NNN.......',
    '.....NCCCN......',
    '.....NCCBN......',
    '....NBBBBNN.....',
    '...NBBBBBBBBNN..',
    '..NBB.NBBB.NN...',
    '......NBBBN.....',
    '.....NBB.NBN....',
    '....NBB...NBN...',
    '...NYYN....NYYN.',
    '..NYYYN.....NNN.',
    '.......TTT......',
    '....TTTTTTT.....',
    '..TTTTTTTTT.....',
    '................',
    '................',
  ],
  'type/tap-bu': [
    '.......NNNNN....',
    '......NYYYYN....',
    '.....NYYYYN.....',
    '....NYYYYN......',
    '...NYYYYNNNN....',
    '..NYYYYYYYYN....',
    '..NNNNYYYYN.....',
    '.....NYYON......',
    '....NYYON.......',
    '...NYOON........',
    '..NOOON.........',
    '..NNN...........',
    '................',
    '................',
    '................',
    '................',
  ],
  'type/wod': [
    '.....NNNNNN.....',
    '....NYYYYYYN....',
    '..NNNNNNNNNNNN..',
    '..NOOOOOOOOOON..',
    '.NYYOOOOOOOOYYN.',
    '.NYYOOORRROOYYN.',
    '.NYYOORWWROOYYN.',
    '.NYYOORWWROOYYN.',
    '.NYYOOORRROOYYN.',
    '.NYYOOOOOOOOYYN.',
    '..NOOOOOOOOOON..',
    '..NYYOOOOOOYYN..',
    '...NNNNNNNNNN...',
    '.....NYYYYN.....',
    '......NNNN......',
    '................',
  ],
  'type/phuc-hoi': [
    '................',
    '..NNN......NNN..',
    '.NTTTN....NTTTN.',
    'NTWTTTN..NTTTTTN',
    'NTTTTTTNNTTTTTTN',
    'NTTTTTTGTTTTTTTN',
    '.NTTTTGGGTTTTTN.',
    '..NTTTGGGTTTTN..',
    '...NTTTTTTTTN...',
    '....NTTTTTTN....',
    '.....NTTTTN.....',
    '......NTTN......',
    '.......NN.......',
    '................',
    '................',
    '................',
  ],
  'type/khoa-goi': [
    '....NNNNNNNN....',
    '...NSSSSSSSSN...',
    '...NSN....NSN...',
    '...NSN....NSN...',
    '..NNNNNNNNNNNN..',
    '.NRRRRRRRRRRRRN.',
    '.NRROYYYYYYORRN.',
    '.NRROYYNNYYORRN.',
    '.NRROYYNNYYORRN.',
    '.NRROYYNNYYORRN.',
    '.NRRRRRRRRRRRRN.',
    '..NNNNNNNNNNNN..',
    '................',
    '................',
    '................',
    '................',
  ],
  // State (AI Coach, Check-in, Nghỉ, Empty)
  'state/ai-coach': [
    '......YYYY......',
    '.......BB.......',
    '..NNNNNNNNNNNN..',
    '.NBBBBBBBBBBBBN.',
    '.NBNNNNNNNNNNBN.',
    '.NBNWWBBBBWWBBN.',
    '.NBNTBBBBBBTBBN.',
    '.NBNBBBBBBBBBBN.',
    '.NBNNTTTTTTNNBN.',
    '..NNNNNNNNNNNN..',
    '...NBBBBBBBBN...',
    '..NBBYYGGYYBBN..',
    '..NBBBBBBBBBBN..',
    '...NNNNNNNNNN...',
    '..NYYN....NYYN..',
    '..NNNN....NNNN..',
  ],
  'state/ngay-nghi': [
    '........YYYY....',
    '......NYYYYN....',
    '.....NYYYYN.....',
    '....NYYYYN....W.',
    '....NYYYN.......',
    '....NYYYN...B...',
    '.....NYYYN......',
    '......NYYYYN....',
    '........YYYY....',
    '..TTT...........',
    '..TTTTTT........',
    '....TTTTTTT.....',
    '.......TTT......',
    '................',
    '................',
    '................',
  ],
  'state/chua-co-lich': [
    '..NNN......NNN..',
    '.NYYYN....NYYYN.',
    '.NNNNNNNNNNNNNN.',
    '.NRRRRRRRRRRRRN.',
    '.NRRRRRRRRRRRRN.',
    '.NNNNNNNNNNNNNN.',
    '.NWWWWWWWWWWWWN.',
    '.NWBBWBBWBBWBWN.',
    '.NWWWWWWWWWWWWN.',
    '.NWBBWYYWBBWBWN.',
    '.NWWWWWWWWWWWWN.',
    '.NWBBWBBWBBWBWN.',
    '.NWWWWWWWWWWWWN.',
    '..NNNNNNNNNNNN..',
    '................',
    '................',
  ],
  'state/chua-co-tin-nhan': [
    '................',
    '.NNNNNNNNNNNNN..',
    'NTTTTTTTTTTTTTN.',
    'NTWWWWWWWWWWWTN.',
    'NTWTTTWTTTWTTTN.',
    'NTWWWWWWWWWWWTN.',
    'NTWWWWWWWWWWWTN.',
    'NTTTTTTTTTTTTTN.',
    '.NNNNTTTTNNNN...',
    '.....NTTN.......',
    '.....NTN........',
    '.....NN.........',
    '................',
    '................',
    '................',
    '................',
  ],
  'state/mat-mang': [
    '.....YY.........',
    '....YY..........',
    '...RRRRR....BBB.',
    '..RRRRRRR..BBBB.',
    '..RRWWWRR..BWWB.',
    '..RRRRRRR..BBBB.',
    '...RRRRR....BBB.',
    '.......NN.......',
    '......NYYN......',
    '.....NYYN.......',
    '......NNN.......',
    '.......R........',
    '......RRR.......',
    '................',
    '................',
    '................',
  ],
  'state/chao-mung': [
    '....NNNNNNNN....',
    '.NNNYYYYYYYYNNN.',
    'NYNNYYYYYYYYNNYN',
    'NYN.YYYYYYYY.NYN',
    '.NN.NYYYYYYN.NN.',
    '.....NYYYYN.....',
    '......NYYN......',
    '......NYYN......',
    '.....NYYYYN.....',
    '....NOOOOOON....',
    '....NNNNNNNN....',
    '..B...W....Y....',
    '................',
    '................',
    '................',
    '................',
  ],
  // Tools (Hồng / Tím / Xanh)
  'tool/tinh-ta': [
    '...NNNNNNNNNN...',
    '..NPPPPPPPPPPN..',
    '.NPPPPPPPPPPPPN.',
    '.NPPNNNNNNNNPPN.',
    '.NPPNYYYYYYNPPN.',
    '.NPPNYNNNNYNPPN.',
    '.NPPNYNWWNYNPPN.',
    '.NPPNYNWWNYNPPN.',
    '.NPPNYNNNNYNPPN.',
    '.NPPNYYYYYYNPPN.',
    '.NPPNNNNNNNNPPN.',
    '.NPPPPPPPPPPPPN.',
    '..NPPPPPPPPPPN..',
    '...NNNNNNNNNN...',
    '................',
    '................',
  ],
  'tool/pace': [
    '......NNNN......',
    '.....NBBBBNN....',
    '...NNBBBBBBBN...',
    '..NBBWWWWWWBBN..',
    '..NBWBBBBBBWBN..',
    '.NBBWBBWWBBWBBN.',
    '.NBBWBBWBBBWBBN.',
    '.NBBWBBWYYBWBBN.',
    '.NBBWBBBBBBWBBN.',
    '..NBBWWWWWWBBN..',
    '...NBBBBBBBBN...',
    '....NNNNNNNN....',
    '................',
    '................',
    '................',
    '................',
  ],
  'tool/wod-ngau-nhien': [
    '..NNNNNNNNNNNN..',
    '.NWWWWWWWWWWWWN.',
    '.NWWNNWWWWNNWWN.',
    '.NWWNNWWWWNNWWN.',
    '.NWWWWWWWWWWWWN.',
    '.NWWWWWNNWWWWWN.',
    '.NWWWWWNNWWWWWN.',
    '.NWWWWWWWWWWWWN.',
    '.NWWNNWWWWNNWWN.',
    '.NWWNNWWWWNNWWN.',
    '.NWWWWWWWWWWWWN.',
    '..NNNNNNNNNNNN..',
    '...V..P..Y..B...',
    '................',
    '................',
    '................',
  ],
  'tool/tim-mach': [
    '..NNN......NNN..',
    '.NRRRN....NRRRN.',
    'NRWPPPN..NPPPPPN',
    'NRRRRRRNNRRRRRRN',
    'NRRRRRRRRRRRRRRN',
    '.NRRYYYYYYYYRRN.',
    '..NRYYYYYYYYRN..',
    '...NRRRRRRRRN...',
    '....NRRRRRRN....',
    '.....NRRRRN.....',
    '......NRRN......',
    '.......NN.......',
    '................',
    '................',
    '................',
    '................',
  ],
  'tool/dinh-duong': [
    '.......GGG......',
    '......GGGG......',
    '.......KK.......',
    '...NNNNNNNNNN...',
    '..NGGGGGGGGGGN..',
    '.NGWWGGGGGGGGGN.',
    '.NGWGGGGGGGGGGN.',
    '.NGGGGGGGGGGGGN.',
    '.NGGGGGGGGGGGGN.',
    '..NGGGGGGGGGGN..',
    '...NGGGGGGGGN...',
    '....NNNNNNNN....',
    '................',
    '................',
    '................',
    '................',
  ],
  'tool/khoi-dong': [
    '.......R........',
    '......ORR.......',
    '.....OYOOR......',
    '....OYYOORR.....',
    '...OYYYYOORR....',
    '...OYYYYOORRR...',
    '..OYYWWYYOORR...',
    '..OYYWWYYOORR...',
    '...OYYYYOORR....',
    '...NOOOOOOON....',
    '....NNNNNNN.....',
    '................',
    '................',
    '................',
    '................',
    '................',
  ],
  // Food (Eat tab — Xanh lá)
  'food/com': [
    '......W..W......',
    '.....W..W.......',
    '....NNNNNNNN....',
    '...NWWWWWWWWN...',
    '..NWWWWWWWWWWN..',
    '..NNNNNNNNNNNN..',
    '..GGGGGGGGGGGG..',
    '...GGGGGGGGGG...',
    '...EEEEEEEEEE...',
    '....NNNNNNNN....',
    '................',
    '................',
    '................',
    '................',
    '................',
    '................',
  ],
  // Equivalents (Wrapped / Celebration — Vàng + Tím + Bạc)
  'eq/huy-chuong': [
    '...BBBB..RRRR...',
    '...BBBB..RRRR...',
    '....BBB..RRR....',
    '.....YYYYYY.....',
    '....NYYYYYYN....',
    '...NYWWYYYYYN...',
    '..NYYWYYYYYYYN..',
    '..NYYYYOOYYYYN..',
    '..NYYYYOOYYYYN..',
    '..NYYYYYYYYYYN..',
    '...NYYYYYYYYN...',
    '....NYYYYYYN....',
    '.....NNNNNN.....',
    '................',
    '................',
    '................',
  ],
  'eq/xe-buyt': [
    '..NNNNNNNNNNNN..',
    '.NYYYYYYYYYYYYN.',
    '.NYBBBBBBBBBBYN.',
    '.NYBWWBWWBWWBYN.',
    '.NYYYYYYYYYYYYN.',
    '.NOOOOOOOOOOOON.',
    '.NOOWWOOOOOWWON.',
    '.NNNNNNNNNNNNNN.',
    '..NKKN....NKKN..',
    '..NNNN....NNNN..',
    '................',
    '................',
    '................',
    '................',
    '................',
    '................',
  ],
  // Tiers 1..6 (Văn hóa Việt Nam pixel)
  'tier/1-ca-phe': [
    '......NNN.......',
    '.....NKKKN......',
    '....NNNNNNN.....',
    '....NWWWWWN.....',
    '....NKKKKKN.....',
    '....NKKKKKN.....',
    '....NCCCCCN.....',
    '....NCCCCCN.....',
    '.....NNNNN......',
    '...NNNNNNNNN....',
    '..NTTTTTTTTTN...',
    '...NNNNNNNNN....',
    '................',
    '................',
    '................',
    '................',
  ],
  'tier/2-banh-mi': [
    '................',
    '....NNNNNNNN....',
    '..NNOOOOOOOONN..',
    '.NOOYOYYOYYOOON.',
    'NOGGGGGGGGGGGGON',
    'NORRRGGGGPPPRRON',
    '.NOOOOOOOOOOOON.',
    '..NNNNNNNNNNNN..',
    '................',
    '................',
    '................',
    '................',
    '................',
    '................',
    '................',
    '................',
  ],
  'tier/3-xe-may': [
    '.........NNN....',
    '........NBBBN...',
    '...NNN...NBN....',
    '..NRRRNNNBBBN...',
    '.NRRRRRRRRRBBN..',
    '..NNNNNRRRNNN...',
    '..NSSN.....NSSN.',
    '.NSKKSN...NSKKSN',
    '..NSSN.....NSSN.',
    '...NN.......NN..',
    '................',
    '................',
    '................',
    '................',
    '................',
    '................',
  ],
  'tier/4-den-long': [
    '......YYYY......',
    '.....NNNNNN.....',
    '...NNRRRRRRNN...',
    '..NRROYYYYORRN..',
    '.NRROYYWWYYORRN.',
    '.NRROYYWWYYORRN.',
    '.NRROYYYYYYORRN.',
    '..NRROOOOOORRN..',
    '...NNRRRRRRNN...',
    '.....NNNNNN.....',
    '......YYYY......',
    '......Y..Y......',
    '.......YY.......',
    '................',
    '................',
    '................',
  ],
  'tier/5-fansipan': [
    '.......NN.......',
    '......NWWN......',
    '.....NWWWWNN....',
    '....NWWBBBBWN...',
    '...NBBBBBBBBBN..',
    '..NBBEEEEEEEEBN.',
    '.NEEEEEEEEEEEEEN',
    'NEEEEEEEEEEEEEEN',
    '.NNNNNNNNNNNNNN.',
    '....TTTTTTTT....',
    '................',
    '................',
    '................',
    '................',
    '................',
    '................',
  ],
  'tier/6-trong-dong': [
    '....NNNNNNNN....',
    '..NNYYYYYYYYNN..',
    '.NYOYYYYYYYYOYN.',
    '.NYOYYWWWWYYOYN.',
    '.NYOYWYYYYWYOYN.',
    '.NYOYYWWWWYYOYN.',
    '.NYOYYYYYYYYOYN.',
    '..NNYYYYYYYYNN..',
    '..NOOOOOOOOOON..',
    '..NKKKKKKKKKKN..',
    '...NNNNNNNNNN...',
    '................',
    '................',
    '................',
    '................',
    '................',
  ],
};

// Ánh xạ nhóm fallback cho bất kỳ tệp art neon nào chưa liệt kê từng biến thể lẻ
const CAT_FALLBACK = {
  type: 'type/suc-manh',
  state: 'state/chao-mung',
  tool: 'tool/tinh-ta',
  food: 'food/com',
  eq: 'eq/huy-chuong',
  tier: 'tier/1-ca-phe',
  ach: 'eq/huy-chuong',
};

const ART_URL_RE = /^(?:https?:\/\/[^/]+)?\/coach\/img\/art\/([^/]+)\/([^/?#.]+)(?:\.light)?\.webp(?:\?.*)?$/;
const LOGO_URL_RE = /^(?:https?:\/\/[^/]+)?\/coach\/icons\/(logo-(?:mark|wordmark|full)(?:-dark)?)\.png(?:\?.*)?$/;

/** Trả về URL SVG pixel tương ứng cho ảnh minh hoạ / logo neon (null nếu không thuộc art/logo). */
export function resolvePixelArtSrc(src) {
  if (!src || typeof src !== 'string') return null;
  if (src.startsWith('data:image/svg+xml') || src.includes('/coach/img/logo-pixel.svg')) return src;

  const lm = LOGO_URL_RE.exec(src);
  if (lm) {
    if (lm[1].startsWith('logo-full')) return '/coach/img/logo-pixel.svg';
    return dinoMarkUri();
  }

  const am = ART_URL_RE.exec(src);
  if (!am) return null;
  const key = `${am[1]}/${am[2]}`;
  if (SPRITES[key]) return spriteUri(key, SPRITES[key], PX_PALETTE);
  const fb = CAT_FALLBACK[am[1]] || 'eq/huy-chuong';
  return spriteUri(fb, SPRITES[fb], PX_PALETTE);
}

export const PIXEL_SPRITE_KEYS = Object.keys(SPRITES);
