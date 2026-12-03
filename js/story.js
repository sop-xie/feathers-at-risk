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
// Colors and a few drawing choices come from CSS custom properties (style.css, and
// theme.css when it's loaded), so a theme restyles the canvas too.
const token = (name, fallback) => getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
const STATUS = {
  LC: { name: "Least concern", color: token("--lc", "#2fa283") },
  NT: { name: "Near threatened", color: token("--nt", "#e3dcbc") },
  VU: { name: "Vulnerable", color: token("--vu", "#f19d4c") },
  EN: { name: "Endangered", color: token("--en", "#d9533f") },
  CR: { name: "Critically endangered", color: token("--cr", "#9b1b1b") },
};
const SQUARE_DOTS = token("--dot-shape", "circle") === "square";
const HERO_PIXELS = +token("--hero-pixels", "0"); // > 0: the photo becomes pixel art this many pixels across
const LIVING = Object.keys(STATUS);
const THREATENED = ["VU", "EN", "CR"];
const RANK = [...LIVING, "EW", "EX"];
const NEUTRAL = token("--dot-neutral", "#bdbab2"); // dots before their status is revealed
const FADED = +token("--faded", "0.28"); // opacity of non-threatened dots when the share threatened is the point
const MIN_FAMILY = 5;       // the family grid leaves out families with fewer species
// Two-color mode (a scene's `mono`): threatened species red, the rest gray.
const MONO = { threatened: token("--mono-threat", "#d9533f"), other: token("--mono-other", "#d3d0c8") };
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
  featuredRisk: pct(stack[Math.min(featured.risks, 4)].rate),
  massYes: massTest.filter((f) => f.diff > 0).length,
  massNo: massTest.filter((f) => f.diff <= 0).length,
  massAll: massTest.length,
  island: pct(where((b) => b.island).rate),
  mainland: pct(where((b) => !b.island).rate),
  islandYes: islandTest.filter((f) => f.diff > 0).length,
  islandAll: islandTest.length,
  stack0: pct(stack[0].rate),
  stack3: pct(stack[3].rate),
  stack4: pct(stack[4].rate),
  stackTimes: d3.format(".0f")(stack[4].rate / stack[0].rate),
  bigMass: fmtMass(bigMass),
};
// A row of ten blocks, filled to a share: <span data-blocks="statName">.
document.querySelectorAll("[data-blocks]").forEach((el) => {
  const filled = Math.round(parseFloat(STATS[el.dataset.blocks]) / 10);
  el.innerHTML = d3.range(10).map((k) => `<i${k < filled ? ' class="f"' : ""}></i>`).join("");
});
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
// Every chart but the opening photo keeps this much paper around it, so labels stay clear
// of the stage's edges. (The color key sits above each step's text box, not on the chart.)
// Charts narrower than this (phones) use the compact layout: smaller type, shorter labels.
const TIGHT = 450;
const margin = (W) => (W < 600 ? { l: 14, r: 14, t: 16, b: 12 } : { l: 36, r: 36, t: 30, b: 28 });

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
  g.append("line").attr("x1", x + (dx / len) * gap).attr("y1", y + (dy / len) * gap)
    .attr("x2", x + dx).attr("y2", y + dy);
  // Centered over its line, nudged only as far as needed to stay on the stage.
  const half = textWidth(featured.name, "b") / 2;
  const cx = Math.max(half, Math.min(W - half, x + dx));
  text(g, cx, y + dy + (dy < 0 ? -5 : 15), [{ strong: featured.name }]);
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
  // Big and centered by default; a theme can make it smaller and move it right, to leave
  // room for the bird's name and stat box (--hero-scale, --hero-align).
  const side = !small.matches && token("--hero-align", "center") === "right";
  const R = Math.min(W * 0.49, H * (side ? +token("--hero-scale", "0.42") : 0.42), H / 2 - 42);
  const x = side ? W - R - 24 : W / 2;
  put(s, featured, x, H / 2, R);
  s.color = 0;
  s.notes = (g) => text(g, x, H / 2 + R + 24, [touch.matches ? "Tap the photo for details" : "Hover over the photo for details"], { cls: "small" });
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
  const textPx = fontPx("");
  const smallPx = fontPx("small");
  const top = textPx + 14; // room for the tallest column's count
  const bottom = H - (14 + 2.2 * smallPx); // room for two-line status names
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
      text(g, x, bottom + 8 + smallPx, STATUS[k].name.split(" "), { cls: "small" });
    });
    const x0 = left(2);
    const x1 = left(4) + across * cell;
    const y = bottom - height(2) - 60 - textPx;
    g.append("path").attr("class", "bracket").attr("d", `M${x0},${y + 8}V${y}H${x1}V${y + 8}`);
    const lineY = y - 12 - 1.2 * textPx; // the two lines' first baseline
    const bigCls = W < TIGHT ? "big tight" : "big";
    const cx = Math.min((x0 + x1) / 2, W - textWidth("About 1 in 8", bigCls) / 2); // kept on the stage
    text(g, cx, lineY - textPx - 12, [{ strong: "About 1 in 8" }], { cls: bigCls });
    text(g, (x0 + x1) / 2, lineY, [`${num(base.threat)} threatened`, `species (${pct(base.rate)})`]);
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
  const tight = W < TIGHT;
  // Room for two lines of labels and their leader lines, kept even when there are none
  // so nothing moves.
  const labelCls = tight ? "small" : "";
  const labelPx = fontPx(labelCls);
  const labelY = labelPx; // first line's baseline
  const lineTop = labelY + 1.2 * labelPx + labelPx * 0.45;
  const top = lineTop + (tight ? 18 : 26);
  const height = H - top;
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
    const r = Math.min(R * 0.2, Math.max(0.5, ((R * 0.86) / Math.sqrt(t.n)) * 0.78));
    // Pull the dots in so the outermost one (a square's corner reaches 0.9·√2·r) stays inside the circle.
    const inner = Math.min(R * 0.86, R - (SQUARE_DOTS ? 1.28 : 1) * r - 1.5);
    const spots = sunflower(t.n, inner).sort((a, b) => b[1] - a[1]); // lowest first
    [...t.list].sort((a, b) => b.threatened - a.threatened || a.shuffle - b.shuffle)
      .forEach((b, j) => put(s, b, t.cx + spots[j][0], t.cy + spots[j][1], r));
  });
  s.back = (ctx) => {
    ctx.lineWidth = 1;
    ctx.fillStyle = token("--well", "#f5f4f0");
    ctx.strokeStyle = token("--well-line", "#e3e0d8");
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
    const spacing = Math.min(tight ? 96 : 180, (W - 2 * Math.max(left, 0)) / Math.max(1, marked.length));
    marked.forEach((t, j) => {
      const x = Math.max(left, 0) + spacing * (j + 0.5);
      g.append("circle").attr("class", "spot").attr("cx", t.cx).attr("cy", t.cy).attr("r", R + 1.5);
      g.append("line").attr("x1", x).attr("y1", lineTop).attr("x2", t.cx).attr("y2", t.cy - R - 2);
      text(g, x, labelY, [{ strong: familyName(t.family) }, tight ? pct(t.rate) : `${pct(t.rate)} threatened`],
        { cls: labelCls });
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
  const tight = W < TIGHT;
  // Label space measured from the fonts: "All birds 12%" on the left, the big rate on top,
  // the column names (up to three lines with the count) and the axis title below.
  const smallPx = fontPx("small");
  const axisCls = tight ? "small" : "";
  const axisPx = fontPx(axisCls);
  const left = Math.max(textWidth("birds", "small"), textWidth(pct(base.rate), "small b")) + 12;
  const top = fontPx(`rate main${tight ? " tight" : ""}`) + 16;
  const labelLines = d3.max(groups, (g) => g.label.length) + 1;
  const labelsBottom = 8 + smallPx + (labelLines - 1) * 1.2 * smallPx; // last label line's baseline
  const axisY = labelsBottom + 14 + axisPx;
  const bottom = H - (axis ? axisY + 1.3 * smallPx : labelsBottom) - smallPx * 0.3;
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
    // The black line sits on top of the highest row that holds a threatened species, so it
    // never cuts through a row (it can read up to one row above the exact share).
    const lineY = bottom - Math.ceil(list.filter((b) => b.threatened).length / across) * dy;
    return { ...group, ...tally(list), x, lineY };
  });
  const yAt = (share) => bottom - share * height;
  const colOf = cols.find((c) => c.test(featured));
  s.r[featured.i] = Math.max(s.r[featured.i], 3);
  s.notes = (g) => {
    g.append("line").attr("class", "axis").attr("x1", left).attr("x2", W).attr("y1", bottom + 1).attr("y2", bottom + 1);
    cols.forEach((c) => {
      const mid = c.x + width / 2;
      g.append("line").attr("class", "share").attr("x1", c.x - 2).attr("x2", c.x + width + 2)
        .attr("y1", c.lineY).attr("y2", c.lineY);
      text(g, mid, top - 14, [{ strong: pct(c.rate) }], { cls: `rate${c.main ? " main" : ""}${tight ? " tight" : ""}` });
      text(g, mid, bottom + 8 + smallPx, [...c.label.map((l) => (c.main ? { strong: l } : l)), num(c.n)], { cls: "small" })
        .select("tspan:last-child").attr("class", "muted");
    });
    if (axis) {
      text(g, left + (W - left) / 2, bottom + axisY, [{ strong: axis[0] }], { cls: axisCls });
      text(g, left + (W - left) / 2, bottom + axisY + 1.3 * smallPx, [axis[1]], { cls: "small muted" });
    }
    g.append("line").attr("class", "average").attr("x1", left).attr("x2", W).attr("y1", yAt(base.rate)).attr("y2", yAt(base.rate));
    // Three lines 1.2em apart, centered on the dashed line (the middle line's letters straddle it).
    text(g, left - 6, yAt(base.rate) - 0.85 * smallPx, ["All", "birds", { strong: pct(base.rate) }], { anchor: "end", cls: "small" });
    if (colOf) tagFeatured(g, s, 0, -Math.max(30, s.y[featured.i] - colOf.lineY + 26), W);
  };
  s.tip = (b) => {
    const c = cols.find((col) => col.test(b));
    return `${c.name ?? c.label.join(" ")}: ${num(c.threat)} of ${num(c.n)} threatened`;
  };
  return s;
}

// Text measured in a hidden SVG text with the given class, so layouts match whatever font
// the CSS (or theme) gives that class.
let probe = null;
function textProbe(cls) {
  probe ??= d3.select(".story-stage svg").append("text").attr("visibility", "hidden").attr("aria-hidden", "true");
  return probe.attr("class", cls);
}
const textWidth = (text, cls, em = false) => textProbe(cls).attr("font-style", em ? "italic" : null).text(text).node().getComputedTextLength();
const fontPx = (cls) => parseFloat(getComputedStyle(textProbe(cls).text("x").node()).fontSize);
// A few families, one bar each, filled column by column with the family's species.
// Without `split`: in order of weight, lightest on the left, heaviest on the right (in
// order, not to scale), so if size mattered the threatened colors would bunch up on the
// right. With `split` ({ test, names }): two boxes side by side, the species that fail the
// test on the left and those that pass it on the right, most endangered first in each.
// Each family: [family, verdict], the verdict a string or a function of the two parts.
function lineup({ W, H }, families, split = null) {
  const s = blank();
  const tight = W < TIGHT;
  const labelCls = tight ? "small" : "";
  const labelPx = fontPx(labelCls);
  const byRank = (a, b) => RANK.indexOf(b.status) - RANK.indexOf(a.status) || a.i - b.i;
  const groups = families.map(([family, verdict]) => {
    const all = byFamily.get(family);
    const parts = split
      ? [all.filter((b) => !split.test(b)), all.filter(split.test)]
        .map((list, k) => ({ name: split.names[k], list: list.sort(byRank), ...tally(list) }))
      : [{ list: all.filter((b) => b.mass > 0).sort((a, b) => a.mass - b.mass || a.i - b.i) }];
    const list = parts.flatMap((p) => p.list);
    return { family, parts, list, ...tally(list), verdict: typeof verdict === "function" ? verdict(parts) : verdict };
  });
  const verdictPx = tight ? 0 : fontPx("verdict");
  const headH = Math.max(labelPx, verdictPx) * 1.25 + 14; // the family's name and verdict above its bar
  const footCls = tight ? "" : "weight";
  const footPx = fontPx(footCls);
  const footH = footPx * 1.3 + 12; // the labels below each bar
  const fixed = groups.length * (headH + footH);
  const room = Math.max(14, Math.min(tight ? 64 : 96, (H - fixed - groups.length * 16) / groups.length));
  const GAP = 1; // empty columns between the two parts
  // Rows of squarish cells; a small family gets one row and a shorter bar.
  groups.forEach((g) => {
    g.down = Math.max(1, Math.round(room / Math.sqrt((W * room) / g.list.length)));
    const cols = g.parts.map((p) => Math.ceil(p.list.length / g.down));
    g.dx = W / (d3.sum(cols) + GAP * (g.parts.length - 1));
    g.dy = Math.min(room / g.down, g.dx);
    g.h = g.dy * g.down;
    let c = 0;
    g.parts.forEach((p, k) => { p.c0 = c; p.c1 = c + cols[k]; c = p.c1 + GAP; });
  });
  // Spread the bars out, but not too far; the leftover space goes above and below.
  const gap = Math.min((H - fixed - d3.sum(groups, (g) => g.h)) / groups.length, labelPx * 2.5);
  const used = fixed + d3.sum(groups, (g) => g.h) + gap * groups.length;
  let y = Math.max(0, (H - used) / 2);
  groups.forEach((g) => {
    y += gap;
    g.y = y + Math.max(labelPx, verdictPx); // the family name's baseline
    y += headH;
    g.top = y;
    const r = Math.min(13, Math.max(0.6, Math.min(g.dx, g.dy) * 0.43));
    g.parts.forEach((p) => p.list.forEach((b, j) => put(s, b, (p.c0 + Math.floor(j / g.down) + 0.5) * g.dx,
      y + ((j % g.down) + 0.5) * g.dy, r, b.threatened ? 1 : FADED)));
    y += g.h + footH;
  });
  s.notes = (g) => {
    groups.forEach((grp) => {
      const t = text(g, 0, grp.y, [{ strong: familyName(grp.family) }], { anchor: "start", cls: labelCls });
      t.append("tspan").attr("class", "muted").text(`  ${grp.threat} of ${grp.n} threatened`);
      if (grp.verdict && !tight) {
        // The verdicts glow twice together once the squares have landed
        text(g, W, grp.y, [grp.verdict], { anchor: "end", cls: "verdict glow" });
      }
      grp.parts.forEach((p) => g.append("rect").attr("class", "track")
        .attr("x", p.c0 * grp.dx - 3).attr("y", grp.top - 3)
        .attr("width", (p.c1 - p.c0) * grp.dx + 6).attr("height", grp.h + 6));
      const below = grp.top + grp.h + 10 + footPx;
      const end = (x, anchor, word, value) => {
        const t = g.append("text").attr("x", x).attr("y", below).attr("text-anchor", anchor).attr("class", footCls);
        t.append("tspan").attr("class", "muted").text(`${word} `);
        t.append("tspan").attr("class", "b").text(value);
        return t.node().getComputedTextLength();
      };
      if (split) {
        // "Elsewhere 12%" under the left box, "Islands only 51%" under the right one
        grp.parts.forEach((p, k) => end(k ? W : 0, k ? "end" : "start", p.name, pct(p.rate)));
        return;
      }
      // "Lightest 99 g ————→ Heaviest 4.2 kg", with a long arrow from one to the other
      const x1 = end(0, "start", "Lightest", fmtMass(grp.list[0].mass)) + 18;
      const x2 = W - end(W, "end", "Heaviest", fmtMass(grp.list.at(-1).mass)) - 22;
      const ay = below - footPx * 0.32;
      g.append("line").attr("class", "arrow").attr("x1", x1).attr("x2", x2 - 2).attr("y1", ay).attr("y2", ay);
      g.append("path").attr("class", "arrow").attr("d", `M${x2 - 12},${ay - 7}L${x2},${ay}L${x2 - 12},${ay + 7}`);
    });
  };
  s.tip = (b) => {
    const grp = groups.find((x) => x.family === b.family);
    if (!split) return `${familyName(b.family)}: #${grp.list.indexOf(b) + 1} of ${grp.n} by weight, lightest first`;
    const p = grp.parts.find((x) => x.list.includes(b));
    return `${familyName(b.family)}, ${p.name.toLowerCase()}: ${p.threat} of ${p.n} threatened`;
  };
  return s;
}

const HABITATS = ["Sea", "Wetland", "Coastal", "Forest", "Grassland"];
const MASSES = [
  [0, 10, "Under", "10 g"], [10, 30, "10–", "30 g"], [30, 100, "30–", "100 g"], [100, 300, "100–", "300 g"],
  [300, 1000, "300 g–", "1 kg"], [1000, 5000, "1–", "5 kg"], [5000, Infinity, "5 kg", "and up"],
];

// Which color key each step shows above its text: the five statuses, or the two colors
// (threatened or not). Steps without one have no colors to explain.
const KEY_OF = {
  // (the status chart labels its own columns, so it needs no key)
  families: "two", habitat: "status", mass: "status", massFamilies: "status",
  island: "status", islandFamilies: "status", stack: "status",
};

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
  massFamilies: (box) => lineup(box, [
    ["Procellariidae", "Threatened at every size"],
    ["Anatidae", "Size doesn’t matter"],
    ["Bucerotidae", "Here, size matters"],
  ]),
  island: (box) => columns(box, [
    { label: ["Breeds only", "on islands"], main: true, test: (b) => b.island },
    { label: ["All other", "birds"], test: (b) => !b.island },
  ]),
  islandFamilies: (box) => lineup(box, ["Procellariidae", "Anatidae", "Bucerotidae"]
    .map((f) => [f, ([other, island]) => `${d3.format(".1~f")(island.rate / other.rate)}× the risk on islands`]),
    { test: (b) => b.island, names: ["Elsewhere", "Islands only"] }),
  stack: (box) => columns(box, d3.range(5).map((k) => ({
    label: [k === 4 ? "4 or 5" : String(k)],
    name: `${k === 4 ? "4 or 5" : k} high-risk trait${k === 1 ? "" : "s"}`,
    main: k === 4,
    test: (b) => Math.min(b.risks, 4) === k,
  })), ["Number of high-risk traits", "Each one comes with an above-average threat rate"]),
};

// Lays a scene out in the stage minus its margin, then shifts everything it draws over.
function withMargin(make, { W, H }) {
  const m = margin(W);
  const s = make({ W: W - m.l - m.r, H: H - m.t - m.b });
  const local = { x: Float32Array.from(s.x), y: Float32Array.from(s.y) };
  for (let i = 0; i < N; i++) {
    s.x[i] += m.l; // NaN ("stay put") stays NaN
    s.y[i] += m.t;
  }
  const { back, notes, area } = s;
  if (back) s.back = (ctx) => { ctx.save(); ctx.translate(m.l, m.t); back(ctx); ctx.restore(); };
  // Labels are drawn in a shifted group, and some point at a dot (the shoebill), so while
  // they're drawn the scene shows its unshifted positions.
  if (notes) s.notes = (g) => {
    const shifted = { x: s.x, y: s.y };
    Object.assign(s, local);
    try { notes(g.append("g").attr("transform", `translate(${m.l},${m.t})`)); } finally { Object.assign(s, shifted); }
  };
  if (area) s.area = (mx, my) => area(mx - m.l, my - m.t);
  return s;
}

// ---------- the engine ----------
const frameWidth = (r) => Math.min(7, r / 12); // the dot's color, left showing around the photo
const photo = new Image();
photo.src = FEATURED_PHOTO;

// Pixel themes (--hero-pixels > 0): the photo shrunk to a few dozen pixels, each snapped
// to the theme's palette with ordered dithering, on a square plate in the bird's status
// color (the rim). Built once, then scaled up without smoothing.
let pixelCache = null;
function pixelArt() {
  if (!HERO_PIXELS || !photo.complete || !photo.naturalWidth) return null;
  if (pixelCache) return pixelCache;
  const n = HERO_PIXELS;
  const rim = Math.max(1, Math.round(n / 48));
  const size = n + 2 * rim;
  const canvasOf = () => Object.assign(document.createElement("canvas"), { width: size, height: size });
  const hex = (h) => [1, 3, 5].map((k) => parseInt(h.slice(k, k + 2), 16));
  const palette = [...["--ink", "--ink-2", "--mid", "--paper", "--hi"].map((v) => token(v, "")).filter(Boolean),
    "#8d8a80", "#b3b0a6", "#6b7a86", "#a3b1ba", "#d6d3c8"].map(hex); // the grays keep the bird blue-gray
  const BAYER = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]];
  // --hero-levels > 0: keep the photo's own colors, each channel cut to that many levels
  // (a limited retro palette that still shows what the bird looks like). Otherwise snap
  // every pixel to the theme's few shades.
  const levels = +token("--hero-levels", "0");
  const step = 255 / Math.max(1, levels - 1);
  const art = canvasOf();
  const actx = art.getContext("2d", { willReadFrequently: true });
  const side = Math.min(photo.naturalWidth, photo.naturalHeight);
  actx.drawImage(photo, (photo.naturalWidth - side) / 2, (photo.naturalHeight - side) * PHOTO_FOCUS, side, side, rim, rim, n, n);
  const img = actx.getImageData(0, 0, size, size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const k = (y * size + x) * 4;
    if (x < rim || y < rim || x >= size - rim || y >= size - rim) { img.data[k + 3] = 0; continue; }
    const t = ((BAYER[y % 4][x % 4] + 0.5) / 16 - 0.5) * (levels ? step : 40);
    const px = [img.data[k] + t, img.data[k + 1] + t, img.data[k + 2] + t];
    img.data.set(levels
      ? px.map((v) => Math.round(Math.min(255, Math.max(0, v)) / step) * step)
      : d3.least(palette, (p) => (p[0] - px[0]) ** 2 + (p[1] - px[1]) ** 2 + (p[2] - px[2]) ** 2), k);
    img.data[k + 3] = 255;
  }
  actx.putImageData(img, 0, 0);
  const plate = canvasOf();
  const pctx = plate.getContext("2d");
  pctx.fillStyle = STATUS[featured.status].color;
  pctx.fillRect(0, 0, size, size);
  pixelCache = { photo: art, plate, rimShare: rim / size };
  return pixelCache;
}
// How far in from the picture's edge the photo starts (the colored rim), in pixels.
const heroInset = (r) => (HERO_PIXELS ? 2 * r * (Math.max(1, Math.round(HERO_PIXELS / 48)) / (HERO_PIXELS + 2 * Math.max(1, Math.round(HERO_PIXELS / 48)))) : frameWidth(r));

function makeStory(section) {
  const stage = section.querySelector(".story-stage");
  const canvas = stage.querySelector("canvas");
  const ctx = canvas.getContext("2d");
  const notes = d3.select(stage).select("svg");
  const tooltip = stage.querySelector(".tooltip");
  const bubble = stage.querySelector(".bubble");
  const steps = [...section.querySelectorAll(".step")];
  const first = steps[0].dataset.scene;
  // Each ordinary step's text goes in one box (theme.css draws it as a dialogue box).
  // Charts colored by status get the color key just above the text: the five statuses
  // stacked safest first, the same order the colors stack in the columns (top to bottom).
  const keyItem = (color, label) => `<span class="item"><span class="dot" style="background:${color}"></span>${label}</span>`;
  const KEYS = {
    status: LIVING.map((k) => keyItem(STATUS[k].color, STATUS[k].name)).join(""),
    two: keyItem(MONO.threatened, "Threatened") + keyItem(MONO.other, "Not threatened"),
  };
  steps.filter((el) => !el.matches(".hero-step, .chapter, .big-question")).forEach((el) => {
    const note = Object.assign(document.createElement("div"), { className: "note" });
    const asides = [...el.querySelectorAll(":scope > .aside")]; // these stay below the box
    note.append(...[...el.childNodes].filter((n) => !asides.includes(n)));
    const key = KEY_OF[el.dataset.scene];
    if (key) {
      const box = Object.assign(document.createElement("div"), { className: `key ${key}`, innerHTML: KEYS[key] });
      box.setAttribute("aria-label", "Color key");
      el.append(box);
    }
    el.append(note, ...asides);
  });

  const now = blank();    // what is on screen
  const start = blank();  // where this move began
  let scene = null;       // where this move is going
  let sceneName = first;
  section.dataset.scene = first; // lets the CSS style the stage per scene
  let oldBack = null;     // the previous scene's shapes, while they fade out
  let progress = 1;
  let box = { W: 0, H: 0 };
  let timer = null;
  let finder = null;      // finds the dot under the pointer
  let flying = false;     // the title page's shoebill is on its way to the chart (see below)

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
    section.dataset.scene = name;
    if (!box.W) return;
    if (timer) timer.stop();
    const previous = scene;
    oldBack = previous?.back ? { draw: previous.back, alpha: progress } : null;
    scene = name === "hero" ? SCENES.hero(box) : withMargin(SCENES[name], box);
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
    const r = scene.r[featured.i] - heroInset(scene.r[featured.i]);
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
          if (r < 0.8 || SQUARE_DOTS) {
            const h = SQUARE_DOTS ? r * 0.9 : r; // a square about as heavy as the circle
            ctx.rect(now.x[i] - h, now.y[i] - h, 2 * h, 2 * h);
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
    if (now.a[i] < 0.02 || (flying && sceneName === "hero")) return; // the flying picture stands in
    ctx.globalAlpha = now.a[i];
    const art = r > 14 ? pixelArt() : null;
    if (art) {
      // A square plate in the status color, with the pixel-art photo fading in over it.
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(art.plate, x - r, y - r, 2 * r, 2 * r);
      ctx.globalAlpha = now.a[i] * Math.min(1, (r - 14) / 40);
      ctx.drawImage(art.photo, x - r, y - r, 2 * r, 2 * r);
      ctx.imageSmoothingEnabled = true;
      return;
    }
    const h = r * 0.9;
    ctx.beginPath();
    if (SQUARE_DOTS) ctx.rect(x - h, y - h, 2 * h, 2 * h);
    else ctx.arc(x, y, r, 0, 2 * Math.PI);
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
      if (SQUARE_DOTS) ctx.rect(x - h - 2.5, y - h - 2.5, 2 * h + 5, 2 * h + 5);
      else ctx.arc(x, y, r + 2.5, 0, 2 * Math.PI);
      ctx.strokeStyle = token("--ink", "#121212");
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
    // Scenes made of groups (scene.area) describe the group under the pointer instead.
    const group = scene.area?.(mx, my);
    const b = scene.area ? null : finder.find(mx, my, 12);
    if (!group && !b) return hideTip();
    if (group) tooltip.innerHTML = group;
    else showBird(b);
    tooltip.hidden = false;
    const w = tooltip.offsetWidth;
    const h = tooltip.offsetHeight;
    const x = mx + 16 + w > area.width ? mx - w - 16 : mx + 16;
    const y = my + 16 + h > area.height ? my - h - 16 : my + 16;
    tooltip.style.left = `${Math.max(0, Math.min(area.width - w, x))}px`;
    tooltip.style.top = `${Math.max(0, y)}px`;
  }
  function showBird(b) {
    const extra = scene.tip?.(b);
    tooltip.innerHTML = `<div class="t-name">${esc(b.name)}</div>
      <div class="t-latin">${esc(b.sci)}</div>
      ${scene.color ? `<span class="status"><span class="dot ${b.status.toLowerCase()}" style="background:${STATUS[b.status].color}"></span>${STATUS[b.status].name}</span>` : ""}
      <div class="t-line">${fmtMass(b.mass)} · ${esc(b.habitat)}${b.island ? " · breeds only on islands" : ""}</div>
      ${extra ? `<div class="t-line">${esc(extra)}</div>` : ""}`;
  }
  canvas.addEventListener("pointermove", showTip);
  canvas.addEventListener("pointerdown", showTip);
  canvas.addEventListener("pointerleave", hideTip);

  // ---------- the title page's shoebill ----------
  // The title page shows the shoebill too. Scrolling from there to the bird's page flies
  // that picture to the bird's spot in the chart. The move follows the scroll position,
  // so scrolling back up flies it home; the chart's own copy stays hidden until it lands.
  const titleArt = document.querySelector(".title-art canvas");
  function paintTitleArt() {
    if (!titleArt || !photo.complete || !photo.naturalWidth) return;
    const c = titleArt.getContext("2d");
    const art = pixelArt();
    if (art) {
      titleArt.width = titleArt.height = art.plate.width;
      c.drawImage(art.plate, 0, 0);
      c.drawImage(art.photo, 0, 0);
    } else {
      const side = Math.min(photo.naturalWidth, photo.naturalHeight);
      titleArt.width = titleArt.height = 800;
      c.drawImage(photo, (photo.naturalWidth - side) / 2, (photo.naturalHeight - side) * PHOTO_FOCUS, side, side, 0, 0, 800, 800);
      titleArt.style.imageRendering = "auto";
    }
    fly();
  }
  function fly() {
    if (!titleArt || !scene) return;
    const end = section.offsetTop; // the scroll position of the bird's page
    // Within 2px counts as landed: with display scaling, scrolling can stop a fraction short.
    const p = end > 0 && end - window.scrollY > 2 ? Math.min(1, Math.max(0, window.scrollY / end)) : 1;
    const was = flying;
    flying = sceneName === "hero" && p > 0 && p < 1;
    if (!flying) {
      titleArt.style.transform = "";
      titleArt.style.borderRadius = "";
      titleArt.style.visibility = p >= 1 && sceneName === "hero" ? "hidden" : "";
    } else {
      const slot = titleArt.parentElement.getBoundingClientRect();
      const here = { x: slot.left + titleArt.offsetLeft, y: slot.top + titleArt.offsetTop }; // now, unmoved
      const home = { x: here.x, y: here.y + window.scrollY, w: titleArt.offsetWidth };      // with the page at the top
      const area = stage.getBoundingClientRect();
      const r = scene.r[featured.i];
      const spot = { x: area.left + scene.x[featured.i] - r, y: scene.y[featured.i] - r, w: 2 * r }; // once the bird's page is up
      const mix = (a, b) => a + (b - a) * p;
      titleArt.style.visibility = "";
      titleArt.style.transform = `translate(${mix(home.x, spot.x) - here.x}px, ${mix(home.y, spot.y) - here.y}px) scale(${mix(home.w, spot.w) / home.w})`;
      if (!HERO_PIXELS) titleArt.style.borderRadius = `${p * 50}%`; // the plain look ends in a circle
    }
    section.classList.toggle("flying", flying);
    titleArt.parentElement.classList.toggle("empty", flying || (p >= 1 && sceneName === "hero")); // its box fades while it's away
    if (flying !== was) draw();
  }
  photo.addEventListener("load", paintTitleArt);
  let flyQueued = false;
  window.addEventListener("scroll", () => {
    if (flyQueued) return;
    flyQueued = true;
    requestAnimationFrame(() => { flyQueued = false; fly(); });
  }, { passive: true });
  // "Start the story" slides down to the bird's page, so the picture flies there.
  document.getElementById("start-story")?.addEventListener("click", (event) => {
    event.preventDefault();
    window.scrollTo({ top: section.offsetTop, behavior: calm.matches ? "instant" : "smooth" });
  });

  // ---------- scrolling & resizing ----------
  // A step takes over when it crosses a line: just past the middle of the screen, or,
  // on small screens, in the middle of the text area under the pinned chart.
  let watcher = null;
  function watch() {
    watcher?.disconnect();
    watcher = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        if (document.documentElement.classList.contains("gliding")) continue; // flying past on the way to the atlas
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
    paintTitleArt();
  }).observe(stage);
  photo.addEventListener("load", () => scene && draw());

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
