// The scrollytelling that leads up to the atlas. It is independent of atlas.js; the
// two only share the data file.
//
// How it fits together:
//   index.html  each <div class="step" data-scene="name"> is one beat of the story
//   SCENES      scene name -> a function that says where every dot goes
//   makeStory   watches the steps and glides the dots from scene to scene
// Numbers in the text are <b data-stat="name">; they are filled in from STATS below.
import * as d3 from "https://cdn.jsdelivr.net/npm/d3@7.9.0/+esm";
import { FAMILY_NAMES } from "./names.js";

// ---------- constants ----------
const STATUS = {
  LC: { name: "Least concern", color: "#2fa283" },
  NT: { name: "Near threatened", color: "#e3dcbc" },
  VU: { name: "Vulnerable", color: "#f19d4c" },
  EN: { name: "Endangered", color: "#d9533f" },
  CR: { name: "Critically endangered", color: "#9b1b1b" },
};
const LIVING = Object.keys(STATUS);
const THREATENED = ["VU", "EN", "CR"];
const RANK = [...LIVING, "EW", "EX"];
const NEUTRAL = "#bdbab2";  // dots before their status is revealed
const FADED = 0.28;         // opacity of non-threatened dots when the share threatened is the point
const MIN_FAMILY = 5;       // the family grid leaves out families with fewer species
// Two-color mode (a scene's `mono`): threatened species red, the rest gray.
const MONO = { threatened: "#d9533f", other: "#d3d0c8" };
const MOVE_MS = 1000;       // how long one dot travels
const STAGGER_MS = 450;     // how spread out the departures are
const MIN_GROUP = 3;        // within-family tests need this many species on each side
const SPECIALIST = 1.69;    // specialization index (max 2) at or above this = specialist (top quarter)
// The bird readers follow through the story. To change it, also update its photo
// and the text about it in index.html.
const FEATURED = "Balaeniceps rex";
const FEATURED_PHOTO = "assets/shoebill.jpg?v=3"; // any shape; it’s cropped to a square. Bump ?v= when you replace the file, so browsers don’t show the old one.
const PHOTO_FOCUS = 0; // which part of a tall photo to keep: 0 = top, 0.5 = middle, 1 = bottom

const pct = d3.format(".0%");
const num = d3.format(",");
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const fmtMass = (g) => (g >= 1000 ? `${d3.format(".1~f")(g / 1000)} kg` : `${d3.format(g < 10 ? ".1~f" : ".0f")(g)} g`);
const calm = window.matchMedia("(prefers-reduced-motion: reduce)");
const small = window.matchMedia("(max-width: 860px)"); // keep in step with story.css
const touch = window.matchMedia("(hover: none)");

// ---------- data ----------
const everyBird = await d3.csv("data/birds_atlas.csv", (d) => ({
  sci: d.sci,
  name: d.name,
  order: d.order,
  family: d.family,
  status: d.status,
  threatened: THREATENED.includes(d.status),
  mass: +d.mass,
  habitat: d.habitat,
  island: d.island === "1",
  oneEgg: d.clutch_max !== "" && +d.clutch_max <= 1, // unknown clutch size counts as "no"
  specialist: +d.esi >= SPECIALIST,
}));

// The story follows living species only. Drawing order: safest first, so threatened
// dots sit on top, and the featured bird is drawn last of all.
const birds = everyBird.filter((b) => LIVING.includes(b.status))
  .sort((a, b) => (a.sci === FEATURED) - (b.sci === FEATURED)
    || LIVING.indexOf(a.status) - LIVING.indexOf(b.status));
const N = birds.length;
birds.forEach((b, i) => { b.i = i; });
const featured = birds[N - 1];
// A fixed random order (seeded, so it is the same on every visit).
// The featured bird comes first (-1); everyone else is numbered 0 to N - 2.
d3.shuffler(d3.randomLcg(7))(d3.range(N - 1)).forEach((i, k) => { birds[i].shuffle = k; });
featured.shuffle = -1;

// ---------- statistics ----------
const tally = (list) => {
  const threat = d3.sum(list, (b) => b.threatened);
  return { n: list.length, threat, rate: list.length ? threat / list.length : 0 };
};
const where = (test) => tally(birds.filter(test));
const base = tally(birds);
const byFamily = d3.group(birds, (b) => b.family);
const familyName = (f) => FAMILY_NAMES[f] ?? f;
// Families with enough species to show a share, most threatened first.
const bigFamilies = Array.from(byFamily, ([family, list]) => ({ family, list, ...tally(list) }))
  .filter((f) => f.n >= MIN_FAMILY)
  .sort((a, b) => b.rate - a.rate || b.n - a.n);

const bigMass = d3.quantile(birds, 0.75, (b) => b.mass); // the heaviest quarter of species
const WATER = new Set(["Sea", "Coastal", "Wetland"]);
birds.forEach((b) => {
  b.risks = b.island + b.oneEgg + (b.mass >= bigMass) + WATER.has(b.habitat) + b.specialist;
});

// Compare close relatives: one verdict per family big enough on both sides of the split.
function familyTest(split, verdict) {
  return Array.from(byFamily, ([family, list]) => {
    const yes = list.filter(split);
    const no = list.filter((b) => !split(b));
    if (yes.length < MIN_GROUP || no.length < MIN_GROUP) return null;
    return { family, list, yes, no, diff: verdict(yes, no) };
  }).filter(Boolean).sort((a, b) => b.list.length - a.list.length);
}
// Are the family's threatened species heavier (median) than its other species?
const massTest = familyTest((b) => b.threatened,
  (yes, no) => d3.median(yes, (b) => b.mass) - d3.median(no, (b) => b.mass));
// Are the family's island-only breeders threatened more often than its other species?
const islandTest = familyTest((b) => b.island, (yes, no) => tally(yes).rate - tally(no).rate);

const familyRate = (f) => tally(byFamily.get(f));
const inFamily = (f, island) => where((b) => b.family === f && b.island === island);
const stack = d3.range(5).map((k) => where((b) => Math.min(b.risks, 4) === k));
const seabirds = where((b) => b.habitat === "Sea");

const STATS = {
  living: num(base.n),
  others: num(base.n - 1),
  threatened: num(base.threat),
  baseRate: pct(base.rate),
  albatross: pct(familyRate("Diomedeidae").rate),
  penguin: pct(familyRate("Spheniscidae").rate),
  families: bigFamilies.length,
  safeFamilies: bigFamilies.filter((f) => !f.threat).length,
  sea: pct(seabirds.rate),
  seaTimes: d3.format(".1f")(seabirds.rate / base.rate),
  seaN: num(seabirds.n),
  seaTwo: where((b) => b.habitat === "Sea" && ["Diomedeidae", "Procellariidae"].includes(b.family)).n,
  tiny: pct(where((b) => b.mass < 10).rate),
  giant: pct(where((b) => b.mass >= 5000).rate),
  giantN: where((b) => b.mass >= 5000).n,
  featuredMass: fmtMass(featured.mass),
  massYes: massTest.filter((f) => f.diff > 0).length,
  massNo: massTest.filter((f) => f.diff <= 0).length,
  massAll: massTest.length,
  island: pct(where((b) => b.island).rate),
  mainland: pct(where((b) => !b.island).rate),
  islandYes: islandTest.filter((f) => f.diff > 0).length,
  islandLess: islandTest.filter((f) => f.diff < 0).length,
  islandTie: islandTest.filter((f) => f.diff === 0).length,
  islandAll: islandTest.length,
  railIsland: pct(inFamily("Rallidae", true).rate),
  railOther: pct(inFamily("Rallidae", false).rate),
  stack0: pct(stack[0].rate),
  stack3: pct(stack[3].rate),
  stack4: pct(stack[4].rate),
  stackTimes: d3.format(".0f")(stack[4].rate / stack[0].rate),
  bigMass: fmtMass(bigMass),
};
document.querySelectorAll("[data-stat]").forEach((el) => {
  if (el.dataset.stat in STATS) el.textContent = STATS[el.dataset.stat];
  else console.warn(`story.js: no statistic called "${el.dataset.stat}"`);
});

// ---------- layout helpers ----------
// A scene returns, for every bird, a position (x, y), radius (r) and opacity (a), plus:
//   color    1 = colored by status, 0 = all neutral
//   mono     1 = only two colors: threatened (red) or not (gray)
//   back     draws shapes under the dots, on the canvas
//   notes    draws labels over the dots, as SVG
//   tip      an extra line for a dot's tooltip
// Dots a scene never places keep their spot and fade out (NaN = "stay put").
function blank() {
  return {
    x: new Float32Array(N).fill(NaN),
    y: new Float32Array(N).fill(NaN),
    r: new Float32Array(N).fill(NaN),
    a: new Float32Array(N),
    color: 1,
    mono: 0,
  };
}
function put(s, b, x, y, r, a = 1) {
  s.x[b.i] = x;
  s.y[b.i] = y;
  s.r[b.i] = r;
  s.a[b.i] = a;
}
const GOLDEN = Math.PI * (3 - Math.sqrt(5));
// n evenly spread points filling a disc of radius R (a sunflower head).
const sunflower = (n, R) => d3.range(n).map((i) => {
  const d = R * Math.sqrt((i + 0.5) / n);
  return [d * Math.cos(i * GOLDEN), d * Math.sin(i * GOLDEN)];
});
const legendHeight = (W) => (W < 600 ? 50 : 44);

function text(g, x, y, lines, { anchor = "middle", cls = "" } = {}) {
  const t = g.append("text").attr("x", x).attr("y", y).attr("text-anchor", anchor).attr("class", cls);
  lines.forEach((line, i) => t.append("tspan").attr("x", x).attr("dy", i ? "1.2em" : 0)
    .attr("class", line.strong ? "b" : null).text(line.strong ?? line));
  return t;
}
// A short leader line and the featured bird's name, so readers can follow one bird throughout.
function tagFeatured(g, s, dx, dy, W) {
  const x = s.x[featured.i];
  const y = s.y[featured.i];
  const len = Math.hypot(dx, dy);
  const gap = s.r[featured.i] + 4;
  const anchor = x + dx > W - 34 ? "end" : x + dx < 34 ? "start" : "middle";
  g.append("line").attr("x1", x + (dx / len) * gap).attr("y1", y + (dy / len) * gap)
    .attr("x2", x + dx).attr("y2", y + dy);
  text(g, x + dx + (anchor === "end" ? 6 : anchor === "start" ? -6 : 0), y + dy + (dy < 0 ? -5 : 15), [{ strong: featured.name }], { anchor });
}

// ---------- scenes: the hook ----------
// One bird fills the screen; everyone else waits off-stage.
function hero({ W, H }) {
  const s = blank();
  const far = Math.hypot(W, H) * 0.7;
  birds.forEach((b) => {
    const angle = b.shuffle * GOLDEN;
    put(s, b, W / 2 + far * Math.cos(angle), H / 2 + far * Math.sin(angle), 2, 0);
  });
  const R = Math.min(W * 0.49, H * 0.42, H / 2 - 42);
  put(s, featured, W / 2, H / 2, R);
  s.color = 0;
  s.notes = (g) => text(g, W / 2, H / 2 + R + 24, [touch.matches ? "Tap the photo for details" : "Hover over the photo for details"], { cls: "small" });
  return s;
}

// Everyone joins, with the featured bird in the middle of the crowd.
function crowd({ W, H }) {
  const s = blank();
  const R = Math.min(W / 2 - 8, H / 2 - 40);
  const spots = sunflower(N, R);
  birds.forEach((b) => {
    const [x, y] = spots[b.shuffle + 1];
    put(s, b, W / 2 + x, H / 2 + y, (R / Math.sqrt(N)) * 0.74);
  });
  put(s, featured, W / 2, H / 2, Math.max(4, R / 60));
  // Clear a little space so the featured bird can be found.
  const gap = s.r[featured.i] + 7;
  birds.forEach((b) => {
    if (b !== featured && Math.hypot(s.x[b.i] - W / 2, s.y[b.i] - H / 2) < gap) s.a[b.i] = 0;
  });
  s.color = 0;
  s.notes = (g) => tagFeatured(g, s, 0, -46, W);
  return s;
}

// Sorted by Red List status: equal-width columns, so height counts species.
function status({ W, H }) {
  const s = blank();
  const top = 34;
  const bottom = H - legendHeight(W) - 46;
  const slot = W / LIVING.length;
  const width = slot * 0.82;
  const groups = LIVING.map((k) => birds.filter((b) => b.status === k));
  const most = d3.max(groups, (g) => g.length);
  const across = Math.max(4, Math.floor(width / Math.sqrt((width * (bottom - top)) / most)));
  const cell = Math.min(width / across, (bottom - top) / Math.ceil(most / across));
  const left = (k) => slot * (k + 0.5) - (across * cell) / 2;
  const height = (k) => Math.ceil(groups[k].length / across) * cell;
  groups.forEach((list, k) => list.forEach((b, j) => {
    put(s, b, left(k) + ((j % across) + 0.5) * cell, bottom - (Math.floor(j / across) + 0.5) * cell, cell * 0.43);
  }));
  put(s, featured, s.x[featured.i], s.y[featured.i], Math.max(3, cell * 0.6));
  s.notes = (g) => {
    g.append("line").attr("class", "axis").attr("x1", 0).attr("x2", W).attr("y1", bottom + 1).attr("y2", bottom + 1);
    LIVING.forEach((k, j) => {
      const x = slot * (j + 0.5);
      // Keep this column's count clear of the featured bird's leader line.
      const lineX = s.x[featured.i];
      const clash = k === featured.status && Math.abs(lineX - x) < 24;
      const countX = clash ? lineX + (lineX > x ? -24 : 24) : x;
      text(g, countX, bottom - height(j) - 8, [{ strong: num(groups[j].length) }]);
      text(g, x, bottom + 18, STATUS[k].name.split(" "), { cls: "small" });
    });
    const x0 = left(2);
    const x1 = left(4) + across * cell;
    const y = bottom - height(2) - 92;
    g.append("path").attr("class", "bracket").attr("d", `M${x0},${y + 8}V${y}H${x1}V${y + 8}`);
    text(g, (x0 + x1) / 2, y - 50, [{ strong: "About 1 in 8" }], { cls: "big" });
    text(g, (x0 + x1) / 2, y - 28, [`${num(base.threat)} threatened`, `species (${pct(base.rate)})`]);
    tagFeatured(g, s, 0, -34, W);
  };
  return s;
}

// Families as equal-size circles, most threatened first, so every family counts the
// same however many species it has. Threatened species fill each circle from the
// bottom, so the height of the red is the family's share threatened.
function familyGrid({ W, H }, labeled) {
  const s = blank();
  s.mono = 1;
  const tight = W < 600;
  const top = tight ? 52 : 80; // room for labels, kept even when there are none so nothing moves
  const height = H - legendHeight(W) - top - 8;
  let best = { size: 0 };
  for (let cols = 4; cols <= 40; cols++) {
    const size = Math.min(W / cols, height / Math.ceil(bigFamilies.length / cols));
    if (size > best.size) best = { size, cols };
  }
  const { size, cols } = best;
  const left = (W - size * cols) / 2;
  const R = size / 2 - Math.min(2, size * 0.06);
  const tokens = bigFamilies.map((f, j) => ({
    ...f, cx: left + ((j % cols) + 0.5) * size, cy: top + (Math.floor(j / cols) + 0.5) * size,
  }));
  tokens.forEach((t) => {
    const inner = R * 0.86;
    const r = Math.min(R * 0.2, Math.max(0.5, (inner / Math.sqrt(t.n)) * 0.78));
    const spots = sunflower(t.n, inner).sort((a, b) => b[1] - a[1]); // lowest first
    [...t.list].sort((a, b) => b.threatened - a.threatened || a.shuffle - b.shuffle)
      .forEach((b, j) => put(s, b, t.cx + spots[j][0], t.cy + spots[j][1], r));
  });
  s.back = (ctx) => {
    ctx.lineWidth = 1;
    ctx.fillStyle = "#f5f4f0";
    ctx.strokeStyle = "#e3e0d8";
    tokens.forEach((t) => {
      ctx.beginPath();
      ctx.arc(t.cx, t.cy, R, 0, 2 * Math.PI);
      ctx.fill();
      ctx.stroke();
    });
  };
  // Labels in a row above the grid, each with a line down to its family.
  const marked = tokens.filter((t) => labeled.includes(t.family));
  s.notes = (g) => {
    const spacing = Math.min(tight ? 96 : 130, (W - 2 * Math.max(left, 0)) / Math.max(1, marked.length));
    marked.forEach((t, j) => {
      const x = Math.max(left, 0) + spacing * (j + 0.5);
      g.append("circle").attr("class", "spot").attr("cx", t.cx).attr("cy", t.cy).attr("r", R + 1.5);
      g.append("line").attr("x1", x).attr("y1", tight ? 34 : 56).attr("x2", t.cx).attr("y2", t.cy - R - 2);
      text(g, x, tight ? 13 : 30, [{ strong: familyName(t.family) }, tight ? pct(t.rate) : `${pct(t.rate)} threatened`],
        { cls: tight ? "small" : "" });
    });
  };
  const byName = new Map(tokens.map((t) => [t.family, t]));
  s.tip = (b) => {
    const t = byName.get(b.family);
    return t ? `${familyName(b.family)}: ${t.threat} of ${t.n} threatened` : "";
  };
  return s;
}

// ---------- scenes: the numbers ----------
// Groups as columns of the same size, threatened species at the bottom. Dots stretch
// to fill their column, so the height of the bright part is the share threatened.
// `axis` (optional) is a title under the column labels: [bold line, gray line].
// A group's `name` (optional) is used in its tooltip instead of its label.
function columns({ W, H }, groups, axis = null) {
  const s = blank();
  const tight = W < 600;
  const left = tight ? 34 : 58;
  const top = 44;
  const bottom = H - legendHeight(W) - (tight ? 62 : 66) - (axis ? (tight ? 34 : 40) : 0);
  const slot = (W - left) / groups.length;
  const width = Math.min(slot * 0.86, 150);
  const height = bottom - top;
  const cols = groups.map((group, k) => {
    // Most endangered first; those fill the column from the bottom up. The featured
    // bird comes last within its status.
    const list = birds.filter(group.test)
      .sort((a, b) => RANK.indexOf(b.status) - RANK.indexOf(a.status) || a.i - b.i);
    const x = left + slot * (k + 0.5) - width / 2;
    const across = Math.max(1, Math.round(width / Math.sqrt((width * height) / list.length)));
    const dx = width / across;
    const dy = height / Math.ceil(list.length / across);
    const r = Math.min(9, Math.max(0.6, Math.min(dx, dy) * 0.43));
    list.forEach((b, j) => {
      put(s, b, x + ((j % across) + 0.5) * dx, bottom - (Math.floor(j / across) + 0.5) * dy, r, b.threatened ? 1 : FADED);
    });
    return { ...group, ...tally(list), x };
  });
  const yAt = (share) => bottom - share * height;
  const colOf = cols.find((c) => c.test(featured));
  s.r[featured.i] = Math.max(s.r[featured.i], 3);
  s.notes = (g) => {
    g.append("line").attr("class", "axis").attr("x1", left).attr("x2", W).attr("y1", bottom + 1).attr("y2", bottom + 1);
    cols.forEach((c) => {
      const mid = c.x + width / 2;
      g.append("line").attr("class", "share").attr("x1", c.x - 2).attr("x2", c.x + width + 2)
        .attr("y1", yAt(c.rate)).attr("y2", yAt(c.rate));
      text(g, mid, top - 14, [{ strong: pct(c.rate) }], { cls: `rate${c.main ? " main" : ""}${tight ? " tight" : ""}` });
      text(g, mid, bottom + 18, [...c.label.map((l) => (c.main ? { strong: l } : l)), num(c.n)], { cls: "small" })
        .select("tspan:last-child").attr("class", "muted");
    });
    if (axis) {
      text(g, left + (W - left) / 2, bottom + (tight ? 54 : 58), [{ strong: axis[0] }], { cls: tight ? "small" : "" });
      text(g, left + (W - left) / 2, bottom + (tight ? 68 : 75), [axis[1]], { cls: "small muted" });
    }
    g.append("line").attr("class", "average").attr("x1", left).attr("x2", W).attr("y1", yAt(base.rate)).attr("y2", yAt(base.rate));
    text(g, left - 6, yAt(base.rate) - 9, ["All", "birds", { strong: pct(base.rate) }], { anchor: "end", cls: "small" });
    if (colOf) tagFeatured(g, s, 0, -Math.max(30, s.y[featured.i] - yAt(colOf.rate) + 26), W);
  };
  s.tip = (b) => {
    const c = cols.find((col) => col.test(b));
    return `${c.name ?? c.label.join(" ")}: ${num(c.threat)} of ${num(c.n)} threatened`;
  };
  return s;
}

// Greedy word wrap for SVG text. `words` is a string, with _underscores_ around italic
// words; returns lines of { text, em }. Measured in the stage's sans (bold by default).
const measurer = document.createElement("canvas").getContext("2d");
function wrapWords(words, width, px, weight = 700) {
  const lines = [[]];
  let used = 0;
  for (const raw of words.split(" ")) {
    const w = { text: raw.replace(/_/g, ""), em: raw.startsWith("_") };
    measurer.font = `${w.em ? "italic " : ""}${weight} ${px}px "Libre Franklin", "Helvetica Neue", Arial, sans-serif`;
    const size = measurer.measureText(w.text).width;
    const space = measurer.measureText(" ").width;
    if (lines.at(-1).length && used + space + size > width) {
      lines.push([]);
      used = size;
    } else {
      used += (lines.at(-1).length ? space : 0) + size;
    }
    lines.at(-1).push(w);
  }
  return lines;
}

// Families as equal-size circles, split into two camps, so each camp's size counts
// families. Inside a circle, `key` orders the species from left to right.
function camps({ W, H }, tests, { yes, no, key, axis, tip }) {
  const s = blank();
  const tight = W < 600;
  const gap = tight ? 18 : 40;
  const width = (W - gap) / 2;
  // Each camp's heading wraps to fit its half; the families start below the longer one.
  const px = tight ? 18 : 24; // .big and .big.tight in story.css
  const lineHeight = px * 1.2;
  let titleY = small.matches ? 30 : 64; // phones: the chart is short, so less room on top
  const sides = [
    { ...yes, x: 0, list: tests.filter((t) => t.diff > 0) },
    { ...no, x: width + gap, list: tests.filter((t) => t.diff <= 0) },
  ].map((side) => ({ ...side, lines: wrapWords(side.title, width, px) }));
  let countY = titleY + (d3.max(sides, (c) => c.lines.length) - 1) * lineHeight + (tight ? 20 : 26);
  let top = countY + (tight ? 16 : 26);
  const height = H - legendHeight(W) - top - 12;
  // The footnote sits in the space under the right-hand camp, which has fewer families:
  // "Each circle is one family", then how to read a circle.
  const notePx = tight ? 14 : 17;
  const axisPx = small.matches ? 11 : 12.5; // .small in story.css
  const noteLines = wrapWords("*Each circle is one family.", width, notePx, 400);
  const axisLines = wrapWords(axis, width, axisPx, 400);
  const noteGap = tight ? 18 : 30;
  const noteHeight = noteLines.length * notePx * 1.2 + 6 + axisLines.length * axisPx * 1.3;
  const rows = (n, size) => Math.ceil(n / Math.floor(width / size));
  const fits = (size) => d3.max(sides, (c) => rows(c.list.length, size)) * size <= height
    && rows(sides[1].list.length, size) * size + noteGap + noteHeight <= height;
  let size = 76;
  while (size > 8 && !fits(size)) size -= 0.5;
  const across = Math.floor(width / size);
  // Center everything, headings included, in the space left over above the key.
  const used = Math.max(d3.max(sides, (c) => rows(c.list.length, size)) * size,
    rows(sides[1].list.length, size) * size + noteGap + noteHeight);
  const shift = Math.max(0, (height - used) / 2);
  titleY += shift;
  countY += shift;
  top += shift;
  const noteY = top + rows(sides[1].list.length, size) * size + noteGap + notePx * 0.8;
  const R = size / 2 - 1.5;
  const tokens = sides.flatMap((side) => side.list.map((t, j) => ({
    ...t,
    cx: side.x + ((j % across) + 0.5) * size,
    cy: top + (Math.floor(j / across) + 0.5) * size,
  })));
  tokens.forEach((t) => {
    const inner = R * 0.88;
    const spots = sunflower(t.list.length, inner).sort((a, b) => a[0] - b[0]);
    const r = Math.min(4, Math.max(0.5, (inner / Math.sqrt(t.list.length)) * 0.72));
    [...t.list].sort((a, b) => key(a) - key(b) || a.shuffle - b.shuffle).forEach((b, j) => {
      put(s, b, t.cx + spots[j][0], t.cy + spots[j][1], r, b.threatened ? 1 : FADED);
    });
  });
  s.back = (ctx) => {
    ctx.lineWidth = 1;
    ctx.strokeStyle = "#cfcdc6";
    ctx.fillStyle = "#faf9f6";
    tokens.forEach((t) => {
      ctx.beginPath();
      ctx.arc(t.cx, t.cy, R, 0, 2 * Math.PI);
      ctx.fill();
      ctx.stroke();
    });
  };
  s.notes = (g) => {
    sides.forEach((side) => {
      const t = g.append("text").attr("x", side.x).attr("y", titleY).attr("class", `big b${tight ? " tight" : ""}`);
      side.lines.forEach((line, i) => {
        const row = t.append("tspan").attr("x", side.x).attr("dy", i ? lineHeight : 0);
        line.forEach((w, j) => row.append("tspan").attr("font-style", w.em ? "italic" : null).text((j ? " " : "") + w.text));
      });
      text(g, side.x, countY, [`${side.list.length} of ${tests.length} families`], { anchor: "start", cls: tight ? "small" : "" });
    });
    const x = sides[1].x;
    const lines = (y, list, cls, step) => list.forEach((line, i) => text(g, x, y + i * step, [line.map((w) => w.text).join(" ")], { anchor: "start", cls }));
    lines(noteY, noteLines, `note${tight ? " tight" : ""}`, notePx * 1.2);
    lines(noteY + (noteLines.length - 1) * notePx * 1.2 + 6 + axisPx * 1.3, axisLines, "small muted", axisPx * 1.3);
  };
  const byName = new Map(tokens.map((t) => [t.family, t]));
  s.tip = (b) => (byName.has(b.family) ? `${familyName(b.family)}: ${tip(byName.get(b.family))}` : "");
  return s;
}

const HABITATS = ["Sea", "Wetland", "Coastal", "Forest", "Grassland"];
const MASSES = [
  [0, 10, "Under", "10 g"], [10, 30, "10–", "30 g"], [30, 100, "30–", "100 g"], [100, 300, "100–", "300 g"],
  [300, 1000, "300 g–", "1 kg"], [1000, 5000, "1–", "5 kg"], [5000, Infinity, "5 kg", "and up"],
];

const SCENES = {
  hero,
  crowd,
  status,
  families: (box) => familyGrid(box, ["Apterygidae", "Diomedeidae", "Gruidae", "Spheniscidae"]),
  question: (box) => familyGrid(box, []),
  habitat: (box) => columns(box, [
    ...HABITATS.map((h) => ({ label: [h], main: h === "Sea", test: (b) => b.habitat === h })),
    { label: ["All", "others"], test: (b) => !HABITATS.includes(b.habitat) },
  ]),
  mass: (box) => columns(box, MASSES.map(([lo, hi, ...label]) => ({
    label, main: hi === Infinity, test: (b) => b.mass >= lo && b.mass < hi,
  }))),
  massFamilies: (box) => camps(box, massTest, {
    yes: { title: "Families where threatened birds are heavier" },
    no: { title: "Families where threatened birds are _not_ heavier" },
    key: (b) => b.mass,
    axis: "Inside it, lighter species are on the left and heavier ones on the right.",
    tip: (t) => `median ${fmtMass(d3.median(t.yes, (b) => b.mass))} for threatened species, ${fmtMass(d3.median(t.no, (b) => b.mass))} for the rest`,
  }),
  island: (box) => columns(box, [
    { label: ["Breeds only", "on islands"], main: true, test: (b) => b.island },
    { label: ["All other", "birds"], test: (b) => !b.island },
  ]),
  islandFamilies: (box) => camps(box, islandTest, {
    yes: { title: "Families where island breeders are at more risk" },
    no: { title: "Families where island breeders are _not_ at more risk" },
    key: (b) => +b.island,
    axis: "Inside it, island-only breeders are on the right.",
    tip: (t) => `${pct(tally(t.yes).rate)} of island-only breeders threatened, ${pct(tally(t.no).rate)} of the rest`,
  }),
  stack: (box) => columns(box, d3.range(5).map((k) => ({
    label: [k === 4 ? "4 or 5" : String(k)],
    name: `${k === 4 ? "4 or 5" : k} high-risk trait${k === 1 ? "" : "s"}`,
    main: k === 4,
    test: (b) => Math.min(b.risks, 4) === k,
  })), ["Number of high-risk traits", "Each one comes with an above-average threat rate"]),
};

// ---------- the engine ----------
const frameWidth = (r) => Math.min(7, r / 12); // the dot's color, left showing around the photo
const photo = new Image();
photo.src = FEATURED_PHOTO;

function makeStory(section) {
  const stage = section.querySelector(".story-stage");
  const canvas = stage.querySelector("canvas");
  const ctx = canvas.getContext("2d");
  const notes = d3.select(stage).select("svg");
  const tooltip = stage.querySelector(".tooltip");
  const legend = stage.querySelector(".story-legend");
  const bubble = stage.querySelector(".bubble");
  const steps = [...section.querySelectorAll(".step")];
  const first = steps[0].dataset.scene;

  const now = blank();    // what is on screen
  const start = blank();  // where this move began
  let scene = null;       // where this move is going
  let sceneName = first;
  let oldBack = null;     // the previous scene's shapes, while they fade out
  let progress = 1;
  let box = { W: 0, H: 0 };
  let timer = null;
  let finder = null;      // finds the dot under the pointer

  // On the big question, the chart moves to the middle of the screen, grows and fades
  // (CSS: .story.backdrop). Offsets are from the layout, so they ignore the transform.
  function placeBackdrop(on) {
    const left = stage.offsetParent === section ? stage.offsetLeft : stage.offsetLeft - section.offsetLeft;
    stage.style.setProperty("--dx", `${section.clientWidth / 2 - (left + stage.offsetWidth / 2)}px`);
    stage.style.setProperty("--dy", `${window.innerHeight / 2 - stage.offsetHeight / 2}px`);
    // big enough that the grid (about 80% of the stage) fills the screen
    stage.style.setProperty("--k", Math.max(1.3, window.innerHeight / (stage.offsetHeight * 0.8)));
    section.classList.toggle("backdrop", on);
  }

  function go(name, animate = true) {
    sceneName = name;
    if (!box.W) return;
    if (timer) timer.stop();
    const previous = scene;
    oldBack = previous?.back ? { draw: previous.back, alpha: progress } : null;
    scene = SCENES[name](box);
    finder = null;
    hideTip();
    bubble.classList.remove("on", "open");
    for (const k of ["x", "y", "r", "a"]) start[k].set(now[k]);
    start.color = now.color;
    start.mono = now.mono;
    for (const k of ["x", "y", "r"]) {
      for (let i = 0; i < N; i++) {
        if (Number.isNaN(scene[k][i])) scene[k][i] = Number.isNaN(start[k][i]) ? 0 : start[k][i];
        if (Number.isNaN(start[k][i])) start[k][i] = scene[k][i];
      }
    }
    legend.classList.toggle("on", scene.color === 1);
    legend.classList.toggle("mono", scene.mono === 1);
    placeBackdrop(name === "question");

    const move = animate && previous && !calm.matches;
    notes.selectAll("g").interrupt().remove();
    const layer = notes.append("g");
    scene.notes?.(layer);
    const total = MOVE_MS + STAGGER_MS;
    if (!move) {
      oldBack = null;
      frame(total);
      finish();
      return;
    }
    layer.attr("opacity", 0).transition().delay(total * 0.8).duration(350).attr("opacity", 1);
    progress = 0;
    timer = d3.timer((elapsed) => {
      frame(Math.min(elapsed, total));
      if (elapsed >= total) finish();
    });
  }

  function finish() {
    timer?.stop();
    timer = null;
    oldBack = null;
    finder = d3.quadtree(birds.filter((b) => scene.a[b.i] > 0.05), (b) => scene.x[b.i], (b) => scene.y[b.i]);
    if (sceneName === "hero") showBubble();
  }

  // Lay the facts bubble exactly over the opening photo. CSS shows the facts on hover
  // or keyboard focus; touch screens have no hover, so a tap opens and closes them.
  function showBubble() {
    const r = scene.r[featured.i] - frameWidth(scene.r[featured.i]);
    bubble.style.left = `${scene.x[featured.i] - r}px`;
    bubble.style.top = `${scene.y[featured.i] - r}px`;
    bubble.style.width = bubble.style.height = `${2 * r}px`;
    bubble.classList.add("on");
  }
  bubble.addEventListener("click", (event) => {
    if (touch.matches && !event.target.closest("a")) bubble.classList.toggle("open");
  });

  // Move every dot to where it should be `elapsed` ms into the move, then draw.
  function frame(elapsed) {
    progress = elapsed / (MOVE_MS + STAGGER_MS);
    now.color = start.color + (scene.color - start.color) * progress;
    now.mono = start.mono + (scene.mono - start.mono) * progress;
    for (let i = 0; i < N; i++) {
      const wait = (Math.max(0, birds[i].shuffle) / N) * STAGGER_MS;
      const t = d3.easeCubicInOut(Math.max(0, Math.min(1, (elapsed - wait) / MOVE_MS)));
      now.x[i] = start.x[i] + (scene.x[i] - start.x[i]) * t;
      now.y[i] = start.y[i] + (scene.y[i] - start.y[i]) * t;
      now.r[i] = start.r[i] + (scene.r[i] - start.r[i]) * t;
      now.a[i] = start.a[i] + (scene.a[i] - start.a[i]) * t;
    }
    draw();
  }

  const LEVELS = 10; // opacity steps; dots sharing a color and opacity are drawn together
  function draw() {
    const { W, H } = box;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalAlpha = 1;
    ctx.clearRect(0, 0, W, H);
    if (oldBack) {
      ctx.globalAlpha = oldBack.alpha * (1 - progress);
      oldBack.draw(ctx);
    }
    if (scene.back) {
      ctx.globalAlpha = progress;
      scene.back(ctx);
    }

    const batches = new Map();
    for (let i = 0; i < N - 1; i++) {
      const level = Math.round(now.a[i] * LEVELS);
      if (!level) continue;
      const key = LIVING.indexOf(birds[i].status) * 100 + level;
      if (!batches.has(key)) batches.set(key, []);
      batches.get(key).push(i);
    }
    for (const [key, list] of batches) {
      const code = LIVING[Math.floor(key / 100)];
      ctx.globalAlpha = (key % 100) / LEVELS;
      const two = THREATENED.includes(code) ? MONO.threatened : MONO.other;
      ctx.fillStyle = d3.interpolateRgb(NEUTRAL, d3.interpolateRgb(STATUS[code].color, two)(now.mono))(now.color);
      ctx.strokeStyle = `rgba(0, 0, 0, ${0.22 * now.color * (1 - now.mono)})`; // pale dots need an edge
      ctx.lineWidth = 0.6;
      const edge = code === "NT";
      // Short paths draw much faster than one path with thousands of circles.
      for (let j = 0; j < list.length; j += 250) {
        ctx.beginPath();
        for (const i of list.slice(j, j + 250)) {
          const r = now.r[i];
          if (r < 0.8) {
            ctx.rect(now.x[i] - r, now.y[i] - r, 2 * r, 2 * r);
          } else {
            ctx.moveTo(now.x[i] + r, now.y[i]);
            ctx.arc(now.x[i], now.y[i], r, 0, 2 * Math.PI);
          }
        }
        ctx.fill();
        if (edge) ctx.stroke();
      }
    }
    drawFeatured();
  }

  // The featured bird is a photo when large, and a ringed dot when small.
  function drawFeatured() {
    const i = featured.i;
    const [x, y, r] = [now.x[i], now.y[i], now.r[i]];
    if (now.a[i] < 0.02) return;
    ctx.globalAlpha = now.a[i];
    ctx.beginPath();
    ctx.arc(x, y, r, 0, 2 * Math.PI);
    ctx.fillStyle = STATUS[featured.status].color;
    ctx.fill();
    if (r > 14 && photo.complete && photo.naturalWidth) {
      ctx.save();
      ctx.globalAlpha = now.a[i] * Math.min(1, (r - 14) / 40);
      ctx.beginPath();
      ctx.arc(x, y, r - frameWidth(r), 0, 2 * Math.PI);
      ctx.clip();
      const side = Math.min(photo.naturalWidth, photo.naturalHeight);
      const cropX = (photo.naturalWidth - side) / 2;
      const cropY = (photo.naturalHeight - side) * PHOTO_FOCUS;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(photo, cropX, cropY, side, side, x - r, y - r, 2 * r, 2 * r);
      ctx.restore();
    } else if (r <= 14) {
      ctx.beginPath();
      ctx.arc(x, y, r + 2.5, 0, 2 * Math.PI);
      ctx.strokeStyle = "#121212";
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  }

  // ---------- tooltip ----------
  function hideTip() { tooltip.hidden = true; }
  function showTip(event) {
    if (!finder || sceneName === "hero") return hideTip();
    const area = canvas.getBoundingClientRect();
    const mx = event.clientX - area.left;
    const my = event.clientY - area.top;
    const b = finder.find(mx, my, 12);
    if (!b) return hideTip();
    const extra = scene.tip?.(b);
    tooltip.innerHTML = `<div class="t-name">${esc(b.name)}</div>
      <div class="t-latin">${esc(b.sci)}</div>
      ${scene.color ? `<span class="status"><span class="dot ${b.status.toLowerCase()}" style="background:${STATUS[b.status].color}"></span>${STATUS[b.status].name}</span>` : ""}
      <div class="t-line">${fmtMass(b.mass)} · ${esc(b.habitat)}${b.island ? " · breeds only on islands" : ""}</div>
      ${extra ? `<div class="t-line">${esc(extra)}</div>` : ""}`;
    tooltip.hidden = false;
    const w = tooltip.offsetWidth;
    const h = tooltip.offsetHeight;
    const x = mx + 16 + w > area.width ? mx - w - 16 : mx + 16;
    const y = my + 16 + h > area.height ? my - h - 16 : my + 16;
    tooltip.style.left = `${Math.max(0, Math.min(area.width - w, x))}px`;
    tooltip.style.top = `${Math.max(0, y)}px`;
  }
  canvas.addEventListener("pointermove", showTip);
  canvas.addEventListener("pointerdown", showTip);
  canvas.addEventListener("pointerleave", hideTip);

  // ---------- scrolling & resizing ----------
  // A step takes over when it crosses a line: just past the middle of the screen, or,
  // on small screens, in the middle of the text area under the pinned chart.
  let watcher = null;
  function watch() {
    watcher?.disconnect();
    watcher = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        steps.forEach((step) => step.classList.toggle("active", step === entry.target));
        if (entry.target.dataset.scene !== sceneName) go(entry.target.dataset.scene);
      }
    }, { rootMargin: small.matches ? "-80% 0px -19% 0px" : "-60% 0px -39% 0px" });
    steps.forEach((step) => watcher.observe(step));
  }
  small.addEventListener("change", watch);

  new ResizeObserver(() => {
    const W = stage.clientWidth;
    const H = stage.clientHeight;
    if (!W || !H || (W === box.W && H === box.H)) return;
    box = { W, H };
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    notes.attr("viewBox", [0, 0, W, H]);
    go(sceneName, false);
  }).observe(stage);
  photo.addEventListener("load", () => scene && draw());

  legend.innerHTML = LIVING.map((k) =>
    `<span class="item"><span class="dot ${k.toLowerCase()}" style="background:${STATUS[k].color}"></span>${STATUS[k].name}</span>`).join("")
    + `<span class="item two"><span class="dot" style="background:${MONO.threatened}"></span>Threatened (vulnerable, endangered or critically endangered)</span>`
    + `<span class="item two"><span class="dot" style="background:${MONO.other}"></span>Not threatened</span>`;
  steps[0].classList.add("active");
  section.classList.add("ready");
  watch();
}

document.querySelectorAll(".story").forEach(makeStory);

// The takeaway's highlights sweep in once their paragraph is on screen (CSS: .takeaway.in-view).
document.querySelectorAll(".takeaway").forEach((el) => {
  const para = el.querySelector("mark")?.closest("p");
  if (!para) return;
  el.classList.add("ready");
  new IntersectionObserver(([entry]) => el.classList.toggle("in-view", entry.isIntersecting), { threshold: 0.9 }).observe(para);
});

// A link to one species (#sp=...) opens its profile over the atlas, so start there.
if (location.hash.startsWith("#sp=")) document.querySelector(".atlas")?.scrollIntoView();
