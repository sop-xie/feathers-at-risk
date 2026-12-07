// Proves that every ledge, every lungfish and the nest in game.html's two platform levels can be reached.
// It lifts the level layouts and the bird's own physics() straight out of game.html, then tries every way of running,
// jumping, flapping and riding warm air from every spot the bird can stand on.
//   node tools/check-reach.js                 the real jump
//   node tools/check-reach.js game.html 2.35  a weaker jump: whatever still passes isn't pixel-perfect
const fs = require('fs'), vm = require('vm'), path = require('path');
const src = fs.readFileSync(process.argv[2] || path.join(__dirname, '..', 'game.html'), 'utf8');
const between = (a, b) => { const i = src.indexOf(a), j = src.indexOf(b, i); if (i < 0 || j < 0) throw new Error('cannot find ' + a); return src.slice(i, j); };
const fn = name => {
  const i = src.indexOf('function ' + name + '(');
  if (i < 0) throw new Error('no function ' + name);
  for (let k = src.indexOf('{', i), d = 0; k < src.length; k++) { if (src[k] === '{') d++; else if (src[k] === '}' && !--d) return src.slice(i, k + 1); }
};
const line = re => { const m = src.match(re); if (!m) throw new Error('missing ' + re); return m[0]; };
const ctx = {};
vm.createContext(ctx);
vm.runInContext([
  `const T = 8, W = 160; let t = 0, JUMP = ${+process.argv[3] || 2.5}; function squelch() {}`,
  between('// ---------- levels:', '// ---------- level 3, Neon City'),
  line(/const tile = [^\n]*/), line(/const solid = [^\n]*/),
  'const p = { w: 10, h: 14 };',
  fn('moveX'), fn('moveY'), fn('thermalAt'), fn('physics'),
  `this.G = { LEVELS, map, fish, pools, thermals, tile, solid, physics, p, COLS, ROWS, GROUND, HOME,
    load(n) { map.forEach(r => r.fill(0)); for (const a of [fires, nets, fish, checks, eggs, hunters, pools, thermals]) a.length = 0; checks.push(0); LEVELS[n].build(); } };`,
].join('\n'), ctx);
const { G } = ctx, { p } = G;

function check(n) {
  G.load(n);
  for (const h of G.thermals) h.period = 0; // a steam vent can always be waited for
  const { tile, solid, fish, ROWS, COLS, GROUND, HOME } = G;
  const segs = [], segAt = new Map(), key = (r, c) => r * 1000 + c;
  const stand = (c, r) => { const k = tile(c, r); return (solid(k) || k === 2) && !solid(tile(c, r - 1)) && !solid(tile(c, r - 2)); };
  for (let r = 2; r < ROWS; r++) for (let c = 0; c < COLS; c++) if (stand(c, r)) {
    const prev = segAt.get(key(r, c - 1));
    if (prev !== undefined) { segs[prev].c1 = c; segAt.set(key(r, c), prev); } else { segAt.set(key(r, c), segs.length); segs.push({ r, c0: c, c1: c }); }
  }
  const segOf = (r, l, rr) => { for (let c = l; c <= rr; c++) { const s = segAt.get(key(r, c)); if (s !== undefined) return s; } return -1; };
  const fishCol = new Map(), fishSeen = new Set();
  fish.forEach((f, i) => { if (!f.pool) { const c = Math.floor(f.x / 8); fishCol.set(c, [...(fishCol.get(c) || []), i]); } });
  function sim(x0, r, press, plan) { // plan: [[from frame, direction, jump held], ...]
    Object.assign(p, { x: x0, y: r * 8 - 14, vx: 0, vy: 0, onGround: true, air: 0, crouch: 0, flap: 0, face: 1, soaring: false, flapping: false });
    let air = false, k = 0, dir = 0, held = false;
    for (let fr = 0; fr < 700; fr++) {
      while (k < plan.length && plan[k][0] <= fr) [, dir, held] = plan[k++];
      G.physics(dir, fr === press, held);
      const c0 = Math.floor(p.x / 8);
      for (let c = c0 - 1; c <= c0 + 2; c++) for (const i of fishCol.get(c) || []) { const f = fish[i]; if (p.x < f.x + 8 && p.x + 10 > f.x && p.y < f.y + 4 && p.y + 14 > f.y) fishSeen.add(i); }
      if (!p.onGround) air = true;
      else if (air) return segOf(Math.round((p.y + p.h) / 8), Math.floor(p.x / 8), Math.floor((p.x + p.w - 1) / 8));
      if (p.y > 124 || (!air && fr > 300)) return -1;
    }
    return -1;
  }
  const near = x => G.thermals.some(h => x > h.x0 - 72 && x < h.x1 + 72);
  const start = segOf(GROUND, 1, 2), seen = new Set([start]), queue = [start], edges = segs.map(() => new Set());
  const go = (from, to) => { if (to >= 0 && to !== from) { edges[from].add(to); if (!seen.has(to)) { seen.add(to); queue.push(to); } } };
  while (queue.length) {
    const si = queue.shift(), s = segs[si];
    for (let x0 = Math.max(0, s.c0 * 8 - 9); x0 <= s.c1 * 8 + 7; x0 += 3) {
      let clear = true; // not starting inside a wall
      for (let cy = Math.floor((s.r * 8 - 14) / 8); cy < s.r; cy++) for (let cx = Math.floor(x0 / 8); cx <= Math.floor((x0 + 9) / 8); cx++) if (solid(tile(cx, cy))) clear = false;
      if (!clear) continue;
      for (const press of [0, 6, 14, 30, 999]) for (const held of [true, false]) for (const d1 of [-1, 0, 1]) {
        go(si, sim(x0, s.r, press, [[0, d1, held]]));
        for (const d2 of [-1, 0, 1]) if (d2 !== d1) for (const sw of [0, 12, 25, 40]) go(si, sim(x0, s.r, press, [[0, d1, held], [Math.min(press, 300) + 7 + sw, d2, held]]));
      }
      if (near(x0) && x0 % 6 < 3) for (const press of [0, 10, 25, 999]) for (const d1 of [-1, 0, 1]) for (const s1 of [0, 12, 30]) for (const s2 of [45, 90, 150])
        for (const d3 of [-1, 1]) for (const held3 of [true, false]) { // ride the column up, then drift off it
          const at = Math.min(press, 60) + 7 + s1;
          go(si, sim(x0, s.r, press, [[0, d1, true], [at, 0, true], [at + s2, d3, held3]]));
        }
    }
  }
  const home = segOf(GROUND, HOME, HOME + 1), back = new Set([home]);
  for (let grew = true; grew;) { grew = false; segs.forEach((s, i) => { if (!back.has(i) && [...edges[i]].some(j => back.has(j))) { back.add(i); grew = true; } }); }
  const name = s => `row ${s.r}, columns ${s.c0}-${s.c1}`;
  return {
    level: G.LEVELS[n].name,
    unreached: segs.filter((s, i) => !seen.has(i) && s.c1 - s.c0 >= 1).map(name), // a one-tile hole between two reeds isn't somewhere to stand
    deadEnds: [...seen].filter(i => !back.has(i)).map(i => name(segs[i])),
    missedFish: fish.filter((f, i) => !f.pool && !fishSeen.has(i)).map(f => `lungfish at column ${f.x / 8}, row ${(f.y - 2) / 8}`),
    missedPools: G.pools.filter(o => ![...seen].some(i => segs[i].r === GROUND && segs[i].c0 <= o.b && segs[i].c1 >= o.a)).map(o => `pool ${o.a}-${o.b}`),
    home: seen.has(home),
  };
}

let ok = true;
for (const n of [0, 1]) {
  const r = check(n), bad = r.unreached.length + r.deadEnds.length + r.missedFish.length + r.missedPools.length + !r.home;
  ok &&= !bad;
  console.log(`${r.level}: ${bad ? 'PROBLEMS' : 'every ledge, lungfish and pool reachable, nest reachable, no dead ends'}`);
  for (const k of ['unreached', 'deadEnds', 'missedFish', 'missedPools']) if (r[k].length) console.log(`  ${k}: ${r[k].join('; ')}`);
  if (!r.home) console.log('  the nest cannot be reached');
}
process.exit(ok ? 0 : 1);
