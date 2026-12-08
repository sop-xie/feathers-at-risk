import * as d3 from "https://cdn.jsdelivr.net/npm/d3@7.9.0/+esm";
import { birdRows } from "./data.js";
import { ORDER_NAMES, FAMILY_NAMES } from "./names.js";
import { openProfile, closeProfile, profileOpen } from "./profile.js";
import { makeCard, fillCard, paintCard, photoOf, photoAsked, fitType, statusVar } from "./bird-card.js";
import { openPhoto, closePhoto } from "./photo-viewer.js";
import { openCard, closeCard, cardOpen } from "./card-viewer.js";

// ---------- constants ----------
const SIZE = 800;   // the pack is laid out in an 800 x 800 square
const MARGIN = 200; // extra width on each side for annotations
const calm = window.matchMedia("(prefers-reduced-motion: reduce)");
const dur = (ms) => (calm.matches ? 0 : ms);
// Colors come from CSS custom properties (style.css, and theme.css when it's loaded).
const token = (name, fallback) => getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
const STATUS = {
  LC: { name: "Least concern", color: token("--lc", "#2fa283") },
  NT: { name: "Near threatened", color: token("--nt", "#e3dcbc") },
  VU: { name: "Vulnerable", color: token("--vu", "#f19d4c") },
  EN: { name: "Endangered", color: token("--en", "#d9533f") },
  CR: { name: "Critically endangered", color: token("--cr", "#9b1b1b") },
  EW: { name: "Extinct in the wild", color: token("--ex", "#5c5c5c") },
  EX: { name: "Extinct", color: token("--ex", "#5c5c5c") },
};
const RANK = ["LC", "NT", "VU", "EN", "CR", "EW", "EX"];
const LIVING = ["LC", "NT", "VU", "EN", "CR"];
const THREATENED = new Set(["VU", "EN", "CR"]);
const GONE = new Set(["EW", "EX"]);

// Weight slider stops, in grams (a log-ish scale, since bird weights span 2 g to 100 kg).
const MASS_STOPS = [10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000];
let minMass = 1000;

const FILTERS = {
  all: { label: null, test: () => true },
  sea: { label: "seabirds", test: (b) => b.habitat === "Sea" },
  island: { label: "island-only breeders", test: (b) => b.island === 1 },
  // The weight slider sets minMass; the label follows it.
  heavy: { get label() { return `birds over ${fmtMass(minMass)}`; }, test: (b) => b.mass >= minMass },
  flightless: { label: "flightless birds", test: (b) => b.flightless === 1 },
};

// Callouts on the root view, keyed by active filter: [order, lines(stats, share of all species)].
// Each sits just outside the outer circle, on the ray from the center through its group.
const CALLOUTS_BY_FILTER = {
  all: [
    ["Passeriformes", (s, share) => [
      ["Perching birds", true], [`are ${pct(share)} of all species,`], [`but only ${pct(s.rate)}`], ["are threatened"]]],
    ["Psittaciformes", (s) => [["Parrots", true], [`about 1 in 4 threatened (${pct(s.rate)})`]]],
    ["Procellariiformes", (s) => [["Albatrosses & petrels", true], [`${pct(s.rate)} threatened`]]],
  ],
  sea: [
    ["Procellariiformes", (s) => [["Albatrosses & petrels", true], [`${pct(s.rate)} of seabirds threatened`]]],
    ["Sphenisciformes", (s) => [["Penguins", true], [`${pct(s.rate)} threatened`]]],
    ["Charadriiformes", (s) => [["Shorebirds & gulls", true], [`${pct(s.rate)} of seabirds threatened`]]],
  ],
  island: [
    ["Columbiformes", (s) => [["Pigeons & doves", true], [`${pct(s.rate)} of island breeders`], ["are threatened"]]],
    ["Psittaciformes", (s) => [["Parrots", true], [`${pct(s.rate)} of island breeders`], ["are threatened"]]],
    ["Procellariiformes", (s) => [["Albatrosses & petrels", true], [`${pct(s.rate)} of island breeders`], ["are threatened"]]],
  ],
  heavy: [
    ["Accipitriformes", (s) => [["Hawks & eagles", true], [`${pct(s.rate)} over ${fmtMass(minMass)}`], ["are threatened"]]],
    ["Anseriformes", (s) => [["Ducks, geese & swans", true], [`${pct(s.rate)} over ${fmtMass(minMass)}`], ["are threatened"]]],
    ["Galliformes", (s) => [["Gamebirds", true], [`${pct(s.rate)} over ${fmtMass(minMass)}`], ["are threatened"]]],
  ],
  flightless: [
    ["Sphenisciformes", (s) => [["Penguins", true], [`${pct(s.rate)} threatened`]]],
    ["Gruiformes", (s) => [["Rails & cranes", true], [`${pct(s.rate)} of flightless`], ["species threatened"]]],
    ["Struthioniformes", (s) => [["Ratites & tinamous", true], [`${pct(s.rate)} of flightless`], ["species threatened"]]],
  ],
};

const pct = d3.format(".0%");
const num = d3.format(",");
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

function fmtMass(g) {
  if (g >= 1000) return `${d3.format(g >= 10000 ? ".0f" : ".1~f")(g / 1000)} kg`;
  return `${d3.format(g < 10 ? ".1~f" : ".0f")(g)} g`;
}

// ---------- data ----------
const birds = (await birdRows).map((d) => ({
  sci: d.sci,
  name: d.name,
  order: d.order,
  family: d.family,
  status: d.status,
  possiblyExtinct: d.possibly_extinct === "1",
  flightless: +d.flightless,
  mass: +d.mass,
  hwi: +d.hwi,
  habitat: d.habitat,
  diet: d.diet,
  island: +d.island,
  clutchMin: d.clutch_min === "" ? null : +d.clutch_min,
  clutchMax: d.clutch_max === "" ? null : +d.clutch_max,
  lat: d.lat === "" ? NaN : +d.lat,
  lon: d.lon === "" ? NaN : +d.lon,
  latMin: d.lat_min === "" ? NaN : +d.lat_min,
  latMax: d.lat_max === "" ? NaN : +d.lat_max,
  range: d.range_km2 === "" ? NaN : +d.range_km2,
  beak: d.beak === "" ? NaN : +d.beak,
}));

const tree = {
  name: "All birds",
  level: "root",
  children: Array.from(d3.group(birds, (b) => b.order, (b) => b.family), ([order, families]) => ({
    name: order,
    level: "order",
    children: Array.from(families, ([family, species]) => ({
      name: family,
      level: "family",
      children: species.map((b) => ({ name: b.name, level: "species", bird: b })),
    })),
  })),
};

const root = d3.hierarchy(tree)
  .sum((d) => (d.bird ? 1 : 0))
  // Inside a family: most endangered packed first (center), least concern last (rim).
  .sort((a, b) => (a.data.bird && b.data.bird
    ? RANK.indexOf(b.data.bird.status) - RANK.indexOf(a.data.bird.status)
    : b.value - a.value));
const pack = d3.pack().size([SIZE, SIZE]).padding((n) => (n.depth === 0 ? 8 : n.depth === 1 ? 3 : 0.25));
pack(root);
// Remember where each circle is drawn, so a re-pack can animate from there.
root.each((n) => { n.drawn = [n.x, n.y, n.r]; });

const commonName = (n) =>
  n.data.level === "order" ? ORDER_NAMES[n.data.name] ?? n.data.name
    : n.data.level === "family" ? FAMILY_NAMES[n.data.name] ?? n.data.name
      : n.data.name;

// ---------- filters & stats ----------
let filterKey = "all";
const matches = (b) => FILTERS[filterKey].test(b);

const stats = (node, useFilter = true) =>
  count(node.leaves().map((l) => l.data.bird).filter((b) => !useFilter || matches(b)));
// The species in a group that do NOT match the current trait filter.
const statsRest = (node) => count(node.leaves().map((l) => l.data.bird).filter((b) => !matches(b)));
function count(list) {
  const counts = Object.fromEntries(RANK.map((s) => [s, 0]));
  list.forEach((b) => counts[b.status]++);
  const living = d3.sum(LIVING, (s) => counts[s]);
  const threat = counts.VU + counts.EN + counts.CR;
  return { counts, living, threat, gone: counts.EW + counts.EX, rate: living ? threat / living : 0 };
}
const base = stats(root, false);
const share = (n) => n.value / root.value;

// Orders and families are shaded by their share threatened, diverging around the
// all-birds average: greener = safer than average, redder = more threatened.
const SHADE_MAX = 0.6;
const SHADE_STOPS = [[0, token("--shade-low", "#1d7a60")], [base.rate, STATUS.NT.color], [0.3, STATUS.VU.color], [0.45, STATUS.EN.color], [SHADE_MAX, STATUS.CR.color]];
const shade = d3.scaleLinear(SHADE_STOPS.map((x) => x[0]), SHADE_STOPS.map((x) => x[1])).interpolate(d3.interpolateLab).clamp(true);
const shadeOf = (node) => { const s = stats(node); return s.living ? shade(s.rate) : token("--shade-empty", "#c9c7c0"); };

// ---------- chart ----------
const svg = d3.select("#chart").attr("viewBox", [-MARGIN, 0, SIZE + 2 * MARGIN, SIZE]);
svg.append("rect").attr("class", "bg")
  .attr("x", -MARGIN).attr("width", SIZE + 2 * MARGIN).attr("height", SIZE)
  .on("click", () => zoomOut());

// The circles are drawn through a filter that snaps them to a grid of chunky pixels (and
// tones their colors down a little), to match the story's handheld-screen look. The block
// size is fixed in screen pixels, so it stays the same at every zoom (see sizePixels).
// Labels, notes and the hover rings are drawn above it, unfiltered, so they stay sharp.
const PIXEL_PX = 2;        // one block, in CSS pixels (2 is the smallest that renders reliably)
const PIXEL_SATURATE = 0.9; // keep in step with .explore .dot in css/atlas.css
const pixelFilter = svg.append("defs").append("filter").attr("id", "atlas-pixels")
  .attr("filterUnits", "userSpaceOnUse").attr("primitiveUnits", "userSpaceOnUse")
  .attr("x", -MARGIN).attr("y", 0).attr("width", SIZE + 2 * MARGIN).attr("height", SIZE)
  .attr("color-interpolation-filters", "sRGB");
// One sample point per block (a tiny flood, tiled), the picture kept only at those points,
// then each point spread over its block.
const pxFlood = pixelFilter.append("feFlood").attr("flood-color", "#000").attr("flood-opacity", 1);
const pxCell = pixelFilter.append("feComposite").attr("result", "cell");
pixelFilter.append("feTile").attr("in", "cell").attr("result", "grid");
pixelFilter.append("feComposite").attr("in", "SourceGraphic").attr("in2", "grid").attr("operator", "in").attr("result", "samples");
const pxSpread = pixelFilter.append("feMorphology").attr("in", "samples").attr("operator", "dilate");
pixelFilter.append("feColorMatrix").attr("type", "saturate").attr("values", PIXEL_SATURATE);
function sizePixels() {
  const unitsWide = SIZE + 2 * MARGIN;
  const pxPerUnit = svg.node().getBoundingClientRect().width / unitsWide || 1;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  // Whole device pixels only: Chrome rounds the filter to the pixel grid, and below 2 device
  // pixels a block can lose its sample point and the circles vanish.
  const blockPx = Math.max(2, Math.round(PIXEL_PX * dpr)) / dpr;
  const block = blockPx / pxPerUnit; // one block, in chart units
  const dot = 1 / (pxPerUnit * dpr); // one device pixel
  pxFlood.attr("x", -MARGIN + block / 2).attr("y", block / 2).attr("width", dot).attr("height", dot);
  pxCell.attr("x", -MARGIN).attr("y", 0).attr("width", block).attr("height", block);
  pxSpread.attr("radius", block / 2);
}
sizePixels();
new ResizeObserver(sizePixels).observe(svg.node());
const pixelLayer = svg.append("g").attr("filter", "url(#atlas-pixels)");
const world = pixelLayer.append("g");
const groups = root.descendants().filter((n) => n.depth > 0 && n.children);
const leaves = root.leaves();

const groupCircles = world.append("g").selectAll("circle").data(groups).join("circle")
  .attr("class", (d) => `group ${d.data.level}`)
  .attr("cx", (d) => d.x).attr("cy", (d) => d.y).attr("r", (d) => d.r);

// Two-pile wells used in "Mainland vs. Island" family sort mode.
const sortWells = world.append("g").attr("class", "sort-wells").style("display", "none");
const mainlandWell = sortWells.append("circle").attr("class", "sort-well mainland")
  .on("click", (e) => { e.stopPropagation(); zoomOut(); });
const islandWell = sortWells.append("circle").attr("class", "sort-well island")
  .on("click", (e) => { e.stopPropagation(); zoomOut(); });

// Extinct species are hollow gray rings (outer edge = the dot's radius).
const leafCircles = world.append("g").selectAll("circle").data(leaves).join("circle")
  .attr("class", (d) => `leaf ${d.data.bird.status.toLowerCase()}${GONE.has(d.data.bird.status) ? " gone" : ""}`)
  .attr("cx", (d) => d.x).attr("cy", (d) => d.y)
  .attr("r", (d) => (GONE.has(d.data.bird.status) ? d.r * 0.72 : d.r))
  .attr("stroke-width", (d) => (GONE.has(d.data.bird.status) ? d.r * 0.56 : null))
  .attr("fill", (d) => (GONE.has(d.data.bird.status) ? "none" : STATUS[d.data.bird.status].color))
  .style("pointer-events", "all");

// Same transform as world (see zoomTo), drawn above it and pixelated the same way, so the
// hover and selection rings and the magnifier have the same stepped edges as the circles.
// (The filter goes on an outer group: on the zoomed group itself, its blocks would zoom too.)
const worldTop = svg.append("g").attr("pointer-events", "none").attr("filter", "url(#atlas-pixels)").append("g");
const hoverRing = worldTop.append("circle").attr("class", "ring").style("display", "none");
// Hovering a species grows it into a bigger copy of its dot. The copy ignores the
// pointer, so the dots under it can still be hovered.
const mag = worldTop.append("circle").attr("class", "mag").attr("pointer-events", "none").style("display", "none");
const selectedRing = worldTop.append("circle").attr("class", "ring selected").style("display", "none");
const labelLayer = svg.append("g").attr("class", "labels").attr("pointer-events", "none");
const sortOverlay = svg.append("g").attr("class", "sort-overlay").attr("pointer-events", "none");
const notesLayer = svg.append("g").attr("class", "notes").attr("pointer-events", "none");

let focus = root;
let view = [root.x, root.y, root.r * 2];
let familySort = "pack"; // "pack" | "mass" | "island"
let sortLayout = null;

const toScreen = (x, y) => {
  const k = SIZE / view[2];
  return [(x - view[0]) * k + SIZE / 2, (y - view[1]) * k + SIZE / 2];
};

function targetPos(d) {
  if (d.data.bird && sortLayout?.positions.has(d)) return sortLayout.positions.get(d);
  return [d.x, d.y, d.r];
}

function computeSortLayout() {
  sortLayout = null;
  if (familySort === "pack" || focus.data.level !== "family") return;
  const kids = (focus.children ?? []).filter((d) => d.value > 0);
  if (kids.length < 2) return;
  const R = focus.r;
  const positions = new Map();

  if (familySort === "mass") {
    const sorted = [...kids].sort((a, b) => a.data.bird.mass - b.data.bird.mass || RANK.indexOf(b.data.bird.status) - RANK.indexOf(a.data.bird.status));
    const n = sorted.length;
    const cols = n <= 12 ? n : Math.min(34, Math.max(8, Math.round(Math.sqrt(n * 2.5))));
    const rows = Math.ceil(n / cols);
    const W = 2.4 * R;
    const H = 1.24 * R;
    const stepX = cols > 1 ? W / (cols - 1) : 0;
    const dMax = Math.min(cols > 1 ? stepX * 0.86 : 0.28 * R, (H / rows) * 0.86, 0.26 * R);
    const dotR = dMax / 2;
    const stepY = dMax * 1.12;
    const yBase = focus.y + 0.54 * R;
    const xStart = cols > 1 ? focus.x - W / 2 : focus.x;

    // Sequential mass columns; within each column, threatened sit at the bottom axis
    // so any rise in threat toward heavier birds forms a visible red wave on the right.
    let idx = 0;
    const baseSize = Math.floor(n / cols);
    const extra = n % cols;
    for (let c = 0; c < cols; c++) {
      const sz = baseSize + (c < extra ? 1 : 0);
      const col = sorted.slice(idx, idx + sz).sort((a, b) => RANK.indexOf(b.data.bird.status) - RANK.indexOf(a.data.bird.status));
      idx += sz;
      const cx = xStart + c * stepX;
      col.forEach((node, row) => {
        positions.set(node, [cx, yBase - dotR - row * stepY, dotR]);
      });
    }
    sortLayout = {
      mode: "mass",
      family: focus,
      positions,
      x0: xStart - dotR,
      x1: xStart + (cols - 1) * stepX + dotR,
      yAxis: yBase + 0.08 * R,
      minMass: sorted[0].data.bird.mass,
      maxMass: sorted.at(-1).data.bird.mass,
    };
    return;
  }

  if (familySort === "island") {
    const byStatus = (a, b) => RANK.indexOf(b.data.bird.status) - RANK.indexOf(a.data.bird.status);
    const mainList = kids.filter((d) => d.data.bird.island !== 1).sort(byStatus);
    const islList = kids.filter((d) => d.data.bird.island === 1).sort(byStatus);
    const packGroup = (arr) => {
      if (!arr.length) return null;
      const items = arr.map((node) => ({ node, r: 1 }));
      d3.packSiblings(items);
      const enc = d3.packEnclose(items);
      return { items, cx: enc.x, cy: enc.y, r: enc.r };
    };
    const mPack = packGroup(mainList);
    const iPack = packGroup(islList);
    const rMraw = mPack?.r ?? 0;
    const rIraw = iPack?.r ?? 0;
    const maxRawH = 2 * Math.max(rMraw, rIraw, 1);
    const sumRawW = 2 * (rMraw + rIraw || 1);
    const s = Math.min((2.32 * R) / sumRawW, (1.38 * R) / maxRawH);
    const dotR = s * 0.92;
    const wellPad = Math.max(dotR * 0.45, 0.035 * R);
    const rM = mPack ? rMraw * s + wellPad : 0.24 * R;
    const rI = iPack ? rIraw * s + wellPad : 0.24 * R;
    const gap = Math.max(0.24 * R, 0.14 * (rM + rI));
    const span = 2 * rM + gap + 2 * rI;
    const cxL = focus.x - span / 2 + rM;
    const cxR = focus.x + span / 2 - rI;
    const cy = focus.y + 0.1 * R;

    if (mPack) {
      for (const it of mPack.items) positions.set(it.node, [cxL + (it.x - mPack.cx) * s, cy + (it.y - mPack.cy) * s, dotR]);
    }
    if (iPack) {
      for (const it of iPack.items) positions.set(it.node, [cxR + (it.x - iPack.cx) * s, cy + (it.y - iPack.cy) * s, dotR]);
    }
    sortLayout = {
      mode: "island",
      family: focus,
      positions,
      mainland: { x: cxL, y: cy, r: rM, empty: !mPack, stats: count(mainList.map((d) => d.data.bird)) },
      island: { x: cxR, y: cy, r: rI, empty: !iPack, stats: count(islList.map((d) => d.data.bird)) },
    };
  }
}

function drawSortOverlay() {
  sortOverlay.selectAll("*").remove();
  if (!sortLayout || sortLayout.family !== focus) {
    sortWells.style("display", "none");
    return;
  }
  const k = SIZE / view[2];
  if (sortLayout.mode === "mass") {
    sortWells.style("display", "none");
    const [sx0, sy] = toScreen(sortLayout.x0, sortLayout.yAxis);
    const [sx1] = toScreen(sortLayout.x1, sortLayout.yAxis);
    sortOverlay.append("line").attr("class", "sort-axis").attr("x1", sx0).attr("y1", sy).attr("x2", sx1 - 6).attr("y2", sy);
    sortOverlay.append("polygon").attr("class", "sort-axis-arrow")
      .attr("points", `${sx1},${sy} ${sx1 - 11},${sy - 5} ${sx1 - 11},${sy + 5}`);
    sortOverlay.append("text").attr("class", "sort-end").attr("x", sx0).attr("y", sy + 22).attr("text-anchor", "start").text("Lightest");
    sortOverlay.append("text").attr("class", "sort-weight").attr("x", sx0).attr("y", sy + 42).attr("text-anchor", "start").text(fmtMass(sortLayout.minMass));
    sortOverlay.append("text").attr("class", "sort-end").attr("x", sx1).attr("y", sy + 22).attr("text-anchor", "end").text("Heaviest");
    sortOverlay.append("text").attr("class", "sort-weight").attr("x", sx1).attr("y", sy + 42).attr("text-anchor", "end").text(fmtMass(sortLayout.maxMass));
    return;
  }
  if (sortLayout.mode === "island") {
    const { mainland, island } = sortLayout;
    sortWells.style("display", null);
    mainlandWell.style("display", mainland.empty ? "none" : null).attr("cx", mainland.x).attr("cy", mainland.y).attr("r", mainland.r);
    islandWell.style("display", island.empty ? "none" : null).attr("cx", island.x).attr("cy", island.y).attr("r", island.r);

    const [sxL, syL] = toScreen(mainland.x, mainland.y);
    const [sxR, syR] = toScreen(island.x, island.y);
    const topY = Math.max(48, Math.min(syL - mainland.r * k, syR - island.r * k) - 18);
    const addPile = (x, title, side) => {
      sortOverlay.append("text").attr("class", "sort-pile-title").attr("x", x).attr("y", topY - 18).text(title);
      const sub = side.empty ? "0 species" : `${pct(side.stats.rate)} threatened (${side.stats.threat}/${side.stats.living})`;
      sortOverlay.append("text").attr("class", "sort-pile-stat").attr("x", x).attr("y", topY + 2).text(sub);
    };
    addPile(sxL, "Mainland", mainland);
    addPile(sxR, "Islands only", island);
  }
}

function zoomTo(v) {
  view = v;
  const k = SIZE / v[2];
  const t = `translate(${SIZE / 2},${SIZE / 2}) scale(${k}) translate(${-v[0]},${-v[1]})`;
  world.attr("transform", t);
  worldTop.attr("transform", t);
  drawLabels();
  drawSortOverlay();
}

// Only the level in view gets detail: groups on the zoom path are open containers,
// their children are solid circles shaded by share threatened, and species dots
// appear only inside the family you've zoomed into.
const live = (d) => d.drawn[2] > 0 || d.r > 0; // not dropped by the trait filter
function showLevel() {
  const path = new Set(focus.ancestors());
  const sorted = Boolean(sortLayout && sortLayout.family === focus);
  groupCircles
    .style("display", (d) => {
      if (sorted && d === focus) return "none";
      return live(d) && path.has(d.parent) ? null : "none";
    })
    .classed("solid", (d) => !path.has(d))
    .style("fill", (d) => (path.has(d) || !path.has(d.parent) ? null : shadeOf(d)));
  leafCircles
    .style("display", (d) => (live(d) && d.parent === focus ? null : "none"))
    .classed("faded", (d) => !sorted && !matches(d.data.bird));
}

const isDarkFill = (d) => {
  const fill = d.data.bird
    ? (GONE.has(d.data.bird.status) ? token("--paper", "#ffffff") : STATUS[d.data.bird.status].color)
    : shadeOf(d);
  const lab = d3.lab(fill);
  return Number.isFinite(lab.l) && lab.l < 52;
};

// ---------- labels ----------
// Sizes in chart units (the chart is drawn 1200 wide); keep in step with css/atlas.css.
const LABEL_NAME = 22, LABEL_STAT = 18, LABEL_GLYPH = 0.52; // a VT323 letter is about half its size wide
const textW = (str, size) => str.length * size * LABEL_GLYPH;
// The ways to split a name over n lines at spaces, most even first (longest line shortest).
function splits(name, n) {
  const words = name.split(" ");
  if (n === 1) return [[name]];
  if (words.length < n) return [];
  const out = [];
  const go = (start, left, acc) => {
    if (left === 1) { out.push([...acc, words.slice(start).join(" ")]); return; }
    for (let i = start + 1; i <= words.length - left + 1; i++) go(i, left - 1, [...acc, words.slice(start, i).join(" ")]);
  };
  go(0, n, []);
  return out.sort((a, b) => Math.max(...a.map((l) => l.length)) - Math.max(...b.map((l) => l.length)));
}
// Does a block of lines ([text, "name" | "stat"]) at scale s fit in a circle of radius r?
// A box fits if its corners are inside the circle (with a margin).
const blockFits = (lines, s, r) => {
  const w = Math.max(...lines.map(([t, kind]) => textW(t, (kind === "name" ? LABEL_NAME : LABEL_STAT) * s)));
  const h = lines.reduce((sum, [, kind]) => sum + (kind === "name" ? LABEL_NAME : LABEL_STAT) * s * 1.15, 0);
  return (w / 2) ** 2 + (h / 2) ** 2 <= (r * 0.9) ** 2;
};
// What goes inside a circle of radius r (chart units), as { lines, s }: the richest content
// that fits (a callout's whole note, else name and stat, else the name alone), with the name
// on one to three lines, at the biggest size that fits. Bigger circles may have bigger type
// (up to 1.8x); to fit, type may shrink to 0.75x. null: nothing fits (a callout then goes
// outside, with a line to its circle).
const LABEL_SCALES = [1.8, 1.6, 1.4, 1.2, 1, 0.85, 0.75];
function labelFor(d, r, callout) {
  if (r < 20) return null;
  const name = commonName(d);
  const stat = d.data.bird ? STATUS[d.data.bird.status].name : (() => { const st = stats(d); return st.living ? `${pct(st.rate)} threatened` : "No living matches"; })();
  const named = (text) => [1, 2, 3].flatMap((n) => splits(text, n)).map((ls) => ls.map((t) => [t, "name"]));
  const tiers = [];
  if (callout) {
    const [head, ...rest] = callout(stats(d), share(d));
    tiers.push(named(head[0]).map((ls) => [...ls, ...rest.map(([t]) => [t, "stat"])]));
  }
  tiers.push(named(name).map((ls) => [...ls, [stat, "stat"]]));
  tiers.push(named(name));
  const most = Math.min(1.8, Math.max(1, r / 100));
  for (const tier of tiers) {
    for (const sc of LABEL_SCALES.filter((x) => x <= most)) {
      const lines = tier.find((ls) => blockFits(ls, sc, r)); // fewest lines first
      if (lines) return { lines, s: sc };
    }
  }
  return null;
}
// Callouts that fit inside their circle at the view the camera is heading to.
function calloutsInside() {
  const out = new Map();
  if (focus !== root) return out;
  const k = SIZE / (focus.r * 2.05);
  for (const [orderName, lines] of CALLOUTS_BY_FILTER[filterKey] ?? []) {
    const node = groups.find((n) => n.data.name === orderName);
    if (!node?.value || node.r <= 0) continue;
    const fit = labelFor(node, node.r * k, lines);
    if (fit) out.set(node, fit);
  }
  return out;
}

function drawLabels() {
  const k = SIZE / view[2];
  // Label the focus's children: orders or families, or species when they are big enough.
  // At the top, a note about an order goes inside its circle when it fits (see drawNotes).
  const kids = (focus.children ?? []).filter((d) => d.r > 0 && d.value > 0);
  const callouts = new Map(focus === root ? (CALLOUTS_BY_FILTER[filterKey] ?? []).map(([n, f]) => [n, f]) : []);
  const shown = [];
  for (const d of kids) {
    const [, , r] = targetPos(d);
    const lines = labelFor(d, r * k, callouts.get(d.data.name));
    if (lines) shown.push([d, lines]);
  }
  labelLayer.selectAll("g.label")
    .data(shown, ([d]) => d.data.name)
    .join((enter) => enter.append("g").attr("class", "label"))
    .classed("on-dark", ([d]) => isDarkFill(d))
    .attr("transform", ([d]) => {
      const [x, y] = targetPos(d);
      return `translate(${toScreen(x, y)})`;
    })
    .each(function ([, { lines, s: sc }]) {
      // One text per line, the block centred on the circle.
      const size = ([, kind]) => (kind === "name" ? LABEL_NAME : LABEL_STAT) * sc;
      const hs = lines.map((l) => size(l) * 1.15);
      let y = -hs.reduce((a, b) => a + b, 0) / 2;
      d3.select(this).selectAll("text").data(lines).join("text")
        .attr("class", ([, kind]) => (kind === "name" ? "l1" : "l2"))
        .style("font-size", (l) => `${size(l)}px`)
        .attr("y", (_, i) => { const top = y; y += hs[i]; return top + hs[i] * 0.78; })
        .text(([t]) => t);
    });
}

function drawNotes() {
  notesLayer.selectAll("*").remove();
  if (focus !== root) return;
  const activeCallouts = CALLOUTS_BY_FILTER[filterKey] ?? [];
  if (!activeCallouts.length) return;
  const [rx, ry] = toScreen(root.x, root.y);
  const R = root.r * (SIZE / view[2]);
  const placed = [];
  const inside = calloutsInside(); // those are in their circles already (drawLabels)
  for (const [orderName, lines] of activeCallouts) {
    const node = groups.find((n) => n.data.name === orderName);
    if (!node || !node.value || node.r <= 0 || inside.has(node)) continue;
    const [cx, cy] = toScreen(node.x, node.y);
    const dist = Math.hypot(cx - rx, cy - ry) || 1;
    const dx = (cx - rx) / dist;
    const dy = (cy - ry) / dist;
    const screenR = node.r * (SIZE / view[2]);
    const x0 = cx + dx * screenR;
    const y0 = cy + dy * screenR;
    const x1 = rx + dx * (R + 22);
    let y1 = ry + dy * (R + 22);
    const left = dx < 0;
    const text = lines(stats(node), share(node));
    const h = text.length * 23 + 12;
    for (const p of placed) {
      if (p.left === left && Math.abs(p.y - y1) < (p.h + h) / 2) y1 = p.y + (y1 >= p.y ? 1 : -1) * (p.h + h) / 2;
    }
    placed.push({ left, y: y1, h });
    const g = notesLayer.append("g");
    g.append("circle").attr("cx", x0).attr("cy", y0).attr("r", 2.5);
    g.append("line").attr("x1", x0).attr("y1", y0).attr("x2", x1).attr("y2", y1);
    const t = g.append("text").attr("y", y1).attr("text-anchor", left ? "end" : "start");
    text.forEach(([s, bold], i) => {
      t.append("tspan").attr("x", x1 + (left ? -6 : 6))
        .attr("dy", i ? "1.25em" : `${0.35 - (text.length - 1) * 0.625}em`)
        .attr("class", bold ? "b" : null).text(s);
    });
  }
  if (calm.matches) notesLayer.attr("opacity", 1);
  else notesLayer.attr("opacity", 0).transition().duration(300).attr("opacity", 1);
}

function zoom(target, nextSort = "pack") {
  if (!target || target === focus || target.data.bird || !target.value) return;
  const wasSorted = Boolean(sortLayout);
  focus = target;
  familySort = focus.data.level === "family" ? nextSort : "pack";
  clearSelected();
  computeSortLayout();
  if (wasSorted || sortLayout) animateLayout();
  else showLevel();
  moveCamera();
  hideTooltip();
  updateChrome();
  syncUrl();
  if (focus.data.level === "family") familyTour(focus);
}
// Glide the view to the focus group's (current) position.
function moveCamera() {
  notesLayer.selectAll("*").remove();
  const end = [focus.x, focus.y, focus.r * 2.05];
  if (calm.matches) {
    svg.interrupt();
    zoomTo(end);
    drawNotes();
    return;
  }
  svg.transition().duration(dur(750)).tween("zoom", () => {
    const i = d3.interpolateZoom(view, end);
    return (t) => zoomTo(i(t));
  }).on("end", drawNotes);
}
const zoomOut = () => focus.parent && zoom(focus.parent);

// Clicking anything zooms one level deeper toward it (orders -> families -> species).
function stepToward(d) {
  if (d === focus) return null;
  if (focus.ancestors().includes(d)) return d;
  if (d.ancestors().includes(focus)) {
    let n = d;
    while (n.parent !== focus) n = n.parent;
    return n;
  }
  return d.ancestors().find((a) => a.depth === focus.depth) ?? null;
}
const targetOf = (d) => (d.data.bird && d.parent === focus ? d : stepToward(d));

world.on("click", (event) => {
  const d = d3.select(event.target).datum();
  if (!d) return;
  if (d === focus) return zoomOut();
  const t = targetOf(d);
  if (t?.data.bird) openSpecies(t);
  else zoom(t);
});

// ---------- pinch to zoom ----------
// Pinching steps through the same levels as clicking: spread your fingers over a circle
// to open it, pinch them together to step back out. A long pinch keeps going, one level
// at a time. Works with trackpads (ctrl + wheel in most browsers, gesture events in
// Safari) and touch screens (two pointers).
const chartEl = svg.node();
const PINCH_STEP_MS = 650; // the shortest time between two levels
// How far a pinch must go before it steps a level (lower = more sensitive).
const PINCH_WHEEL = 10;        // trackpad, summed ctrl+wheel deltaY
const PINCH_SCALE = 1.1;       // Safari gesture scale / touch finger spread
let pinchLockedUntil = 0;
function pinchStep(dir, clientX, clientY) {
  const now = performance.now();
  if (now < pinchLockedUntil || profileOpen()) return false;
  pinchLockedUntil = now + PINCH_STEP_MS;
  if (dir > 0) zoomInAt(clientX, clientY);
  else zoomOut();
  return true;
}
// Open the circle under the point or, over empty space, the nearest one.
function zoomInAt(clientX, clientY) {
  const el = document.elementFromPoint(clientX, clientY);
  const d = el && world.node().contains(el) ? d3.select(el).datum() : null;
  let t = d && d !== focus ? targetOf(d) : null;
  if (!t || t.data.bird || focus.ancestors().includes(t)) {
    const p = new DOMPoint(clientX, clientY).matrixTransform(world.node().getScreenCTM().inverse());
    const kids = (focus.children ?? []).filter((c) => c.children && c.value > 0);
    t = d3.least(kids, (c) => Math.hypot(c.x - p.x, c.y - p.y) - c.r);
    if (t && Math.hypot(t.x - p.x, t.y - p.y) - t.r > t.r) t = null; // too far from any circle
  }
  if (t && !t.data.bird) zoom(t);
}
// Trackpads: a pinch arrives as wheel events with ctrlKey set.
let pinchSum = 0;
let pinchAt = 0;
chartEl.addEventListener("wheel", (e) => {
  if (!e.ctrlKey) return;
  e.preventDefault(); // don't zoom the whole page
  if (e.timeStamp - pinchAt > 250) pinchSum = 0;
  pinchAt = e.timeStamp;
  pinchSum -= e.deltaY;
  if (Math.abs(pinchSum) > PINCH_WHEEL && pinchStep(Math.sign(pinchSum), e.clientX, e.clientY)) pinchSum = 0;
}, { passive: false });
// Safari's own trackpad pinch events.
let gestureScale = 1;
chartEl.addEventListener("gesturestart", (e) => { e.preventDefault(); gestureScale = 1; });
chartEl.addEventListener("gesturechange", (e) => {
  e.preventDefault();
  const r = e.scale / gestureScale;
  if ((r > PINCH_SCALE || r < 1 / PINCH_SCALE) && pinchStep(r > 1 ? 1 : -1, e.clientX, e.clientY)) gestureScale = e.scale;
});
// Touch screens: two fingers. (CSS lets one finger still scroll the page.)
const fingers = new Map();
let fingerDist = 0;
const spread = () => { const [a, b] = [...fingers.values()]; return Math.hypot(a[0] - b[0], a[1] - b[1]); };
chartEl.addEventListener("pointerdown", (e) => {
  if (e.pointerType !== "touch") return;
  fingers.set(e.pointerId, [e.clientX, e.clientY]);
  if (fingers.size === 2) fingerDist = spread();
});
chartEl.addEventListener("pointermove", (e) => {
  if (!fingers.has(e.pointerId)) return;
  fingers.set(e.pointerId, [e.clientX, e.clientY]);
  if (fingers.size !== 2 || !fingerDist) return;
  const r = spread() / fingerDist;
  if (r > PINCH_SCALE + 0.05 || r < 1 / (PINCH_SCALE + 0.05)) {
    const [a, b] = [...fingers.values()];
    if (pinchStep(r > 1 ? 1 : -1, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2)) fingerDist = spread();
  }
});
for (const type of ["pointerup", "pointercancel", "pointerleave"]) {
  chartEl.addEventListener(type, (e) => { fingers.delete(e.pointerId); if (fingers.size < 2) fingerDist = 0; });
}

// ---------- tooltip ----------
const stage = document.querySelector(".stage");
const tooltip = document.getElementById("tooltip");
let lastTipTarget = null;
world.on("mousemove", (event) => {
  const d = d3.select(event.target).datum();
  const t = d && targetOf(d);
  if (!t || focus.ancestors().includes(t)) return hideTooltip();
  if (t.data.bird) {
    // A species: its card, pinned in the corner (no tooltip).
    hoverRing.style("display", "none");
    magnify(t, event.target);
    showCard(t, event.clientX);
    lastTipTarget = t;
    tooltip.hidden = true;
    return;
  }
  hideCardSoon();
  const gap = 16; // from the pointer to the tooltip
  hideMag();
  hoverRing.style("display", null).attr("cx", t.x).attr("cy", t.y).attr("r", t.r);
  if (t !== lastTipTarget) {
    lastTipTarget = t;
    tooltip.innerHTML = groupTip(t);
  }
  tooltip.hidden = false;
  const box = stage.getBoundingClientRect();
  let x = event.clientX - box.left + gap;
  let y = event.clientY - box.top + gap;
  if (x + tooltip.offsetWidth > box.width) x = event.clientX - box.left - tooltip.offsetWidth - gap;
  if (y + tooltip.offsetHeight > box.height) y = event.clientY - box.top - tooltip.offsetHeight - gap;
  tooltip.style.left = `${Math.max(0, x)}px`;
  tooltip.style.top = `${Math.max(0, y)}px`;
});
world.on("mouseleave", hideTooltip);

function hideTooltip() {
  lastTipTarget = null;
  tooltip.hidden = true;
  hoverRing.style("display", "none");
  hideMag();
  hideCardSoon();
}

// ---------- the hover card ----------
// Hovering a species shows its bird card (js/bird-card.js) in the column left of the chart, under the key.
// It stays put: hovering another species swaps the bird, and it fades out shortly after the
// pointer leaves the species (so moving across the gaps between dots doesn't make it flicker).
const CARD_LINGER = 400; // ms
const CARD_PHOTO_DELAY = 150; // ms: a new photo is only fetched once the pointer rests on a dot
const hoverCard = document.createElement("div");
hoverCard.className = "hover-card";
hoverCard.setAttribute("aria-hidden", "true"); // the same facts are in the species list and the pop-up
// It sits over the chart, in the top corner on the side away from the pointer, so it never
// covers the dots you're looking at (see cardSide).
const chartWrap = document.querySelector(".chart-wrap") ?? stage;
chartWrap.append(hoverCard);
let cardFor = null;
let cardHideTimer = 0;
let cardPhotoTimer = 0;
// A leaf's bird, as a card wants it.
function cardBird(leaf) {
  const b = leaf.data.bird;
  const lo = b.clutchMin ?? b.clutchMax;
  const hi = b.clutchMax ?? b.clutchMin;
  return {
    ...b, familyName: commonName(leaf.parent), alone: leaf.parent.children.length === 1,
    eggs: lo == null ? null : [Math.max(1, Math.round(lo)), Math.max(1, Math.round(hi))],
  };
}
// Which corner: the left one while the pointer is on the right half of the chart, and the
// other way round. Near the middle it stays where it is, so it doesn't flip back and forth.
const CARD_SIDE_SLACK = 40; // px either side of the middle
function cardSide(clientX) {
  const r = chartWrap.getBoundingClientRect();
  const off = clientX - (r.left + r.width / 2);
  const onLeft = hoverCard.classList.contains("at-left");
  const left = hoverCard.classList.contains("on") ? (onLeft ? off > -CARD_SIDE_SLACK : off > CARD_SIDE_SLACK) : off > 0;
  hoverCard.classList.toggle("at-left", left);
}
function showCard(leaf, clientX) {
  clearTimeout(cardHideTimer);
  if (clientX != null) cardSide(clientX);
  if (cardFor === leaf) return;
  cardFor = leaf;
  const b = cardBird(leaf);
  if (hoverCard.firstChild) fillCard(hoverCard.firstChild, b, { photo: false });
  else hoverCard.append(makeCard(b, "", { photo: false }));
  const card = hoverCard.firstChild;
  clearTimeout(cardPhotoTimer);
  if (photoAsked(b.sci)) paintCard(card, b);
  else cardPhotoTimer = setTimeout(() => paintCard(card, b), CARD_PHOTO_DELAY);
  hoverCard.classList.add("on");
  fitType(card);
}
// Clicking a species while its hover card is up: the card flies from the chart's corner into its
// place in the pop-up, growing on the way. The pop-up's (detail) card makes the trip, fading in
// while the hover card on top of it fades out, so its extra rows don't jump in.
// Both ride in one layer above the pop-up, laid out at the pop-up card's size and scaled.
const FLIGHT_MS = 650;
let flightFor = null; // the species whose card should fly when its pop-up opens
function flyCard(small, card) {
  const from = small.getBoundingClientRect();
  const to = card.getBoundingClientRect();
  if (!from.width || !to.width) return hideCard();
  const slot = card.parentNode;
  const stand = document.createElement("div"); // keeps the card's room in the pop-up meanwhile
  stand.className = card.className;
  stand.style.visibility = "hidden";
  slot.replaceChild(stand, card);
  const layer = document.createElement("div");
  layer.className = "card-flight";
  Object.assign(layer.style, { left: `${to.left}px`, top: `${to.top}px`, width: `${to.width}px`, height: `${to.height}px` });
  layer.append(card, small);
  document.body.append(layer);
  const k = from.width / to.width;
  const trip = layer.animate(
    [{ transform: `translate(${from.left - to.left}px, ${from.top - to.top}px) scale(${k})` }, { transform: "none" }],
    { duration: FLIGHT_MS, easing: "cubic-bezier(.3, .7, .2, 1)" });
  // a cross-fade: the hover card out, the (longer) detail card in, over the first half
  small.animate([{ opacity: 1 }, { opacity: 0 }], { duration: FLIGHT_MS * 0.5, easing: "ease-in", fill: "forwards" });
  card.animate([{ opacity: 0 }, { opacity: 1 }], { duration: FLIGHT_MS * 0.45, easing: "ease-out" });
  const land = () => {
    if (stand.isConnected) stand.replaceWith(card);
    small.getAnimations().forEach((a) => a.cancel());
    hoverCard.append(small);
    layer.remove();
    hideCard();
  };
  trip.finished.then(land, land);
}
function hideCardSoon() {
  if (!cardFor) return;
  clearTimeout(cardHideTimer);
  cardHideTimer = setTimeout(hideCard, CARD_LINGER);
}
function hideCard() {
  clearTimeout(cardHideTimer);
  clearTimeout(cardPhotoTimer);
  cardFor = null;
  hoverCard.classList.remove("on");
}

let magFor = null;
// Grow the hovered species; returns the grown radius in screen pixels.
function magnify(leaf, el) {
  const b = leaf.data.bird;
  const x = +el.getAttribute("cx");
  const y = +el.getAttribute("cy");
  const baseR = leaf.drawn[2] || leaf.r;
  const perUnit = (SIZE / view[2]) * (svg.node().clientWidth / (SIZE + 2 * MARGIN)); // screen px per data unit
  const MAG_GROW = 1.45, MAG_MIN_PX = 13; // how much a hovered dot grows; its smallest radius on screen
  const R = Math.max(baseR * MAG_GROW, MAG_MIN_PX / perUnit);
  if (magFor !== leaf) {
    magFor = leaf;
    const m = mag.raise().style("display", null)
      .attr("cx", x).attr("cy", y)
      .attr("fill", GONE.has(b.status) ? token("--ex-light", "#9a9a9a") : STATUS[b.status].color)
      .attr("stroke-width", 3 / perUnit); // 3px: thinner lines break up in the pixel filter
    if (calm.matches) m.interrupt().attr("r", R);
    else m.attr("r", baseR).transition().duration(180).ease(d3.easeBackOut).attr("r", R);
  }
  return R * perUnit;
}
function hideMag() {
  magFor = null;
  mag.style("display", "none");
}

const dot = (s) => `<span class="dot ${GONE.has(s) ? "ring" : s.toLowerCase()}" style="background:${STATUS[s].color}"></span>`;
function mixBar(s) {
  const total = s.living + s.gone;
  return `<div class="mix">${RANK.filter((k) => s.counts[k]).map((k) =>
    `<span style="width:${(s.counts[k] / total) * 100}%;background:${STATUS[k].color}" title="${STATUS[k].name}"></span>`).join("")}</div>`;
}

function groupTip(node) {
  const s = stats(node, false);
  let html = `<div class="t-name">${esc(commonName(node))}</div>`;
  if (commonName(node) !== node.data.name) html += `<div class="t-latin">${esc(node.data.name)}</div>`;
  html += mixBar(s);
  html += `<div class="t-line"><strong>${s.threat}</strong> of ${num(s.living)} living species threatened (${pct(s.rate)})</div>`;
  if (s.gone) html += `<div class="t-line">${s.gone} extinct or extinct in the wild</div>`;
  if (filterKey !== "all") {
    const f = stats(node);
    html += `<div class="t-line">${f.living ? `${pct(f.rate)} of its ${FILTERS[filterKey].label} (${f.threat} of ${f.living})` : `No ${FILTERS[filterKey].label}`}</div>`;
  }
  return html;
}

// ---------- selected species ----------
// After its pop-up closes, a ring stays on the species you opened.
function markSelected(leaf) {
  const [x, y, r] = targetPos(leaf);
  selectedRing.style("display", null).attr("cx", x).attr("cy", y).attr("r", r);
}
function clearSelected() {
  selectedRing.style("display", "none");
}

// ---------- chrome: crumbs, reset button, readout, species list ----------
const crumbs = document.getElementById("crumbs");
const resetBtn = document.getElementById("reset");
const sortTabs = document.getElementById("sort-tabs");
const sortButtons = sortTabs ? [...sortTabs.querySelectorAll("button[data-sort]")] : [];
const readout = document.getElementById("readout");
const list = document.getElementById("species-list");

function setFamilySort(mode) {
  if (focus.data.level !== "family" || familySort === mode) return;
  familySort = mode;
  clearSelected();
  hideTooltip();
  computeSortLayout();
  animateLayout();
  drawLabels();
  drawSortOverlay();
  updateSortTabs();
  updateGuide();
  syncUrl();
}
sortButtons.forEach((btn) => btn.addEventListener("click", () => setFamilySort(btn.dataset.sort)));

function updateSortTabs() {
  if (!sortTabs) return;
  const canSort = focus.data.level === "family" && (focus.children?.filter((c) => c.value > 0).length ?? 0) >= 2;
  sortTabs.hidden = !canSort;
  sortButtons.forEach((btn) => btn.setAttribute("aria-pressed", String(btn.dataset.sort === familySort)));
}

function updateChrome() {
  crumbs.innerHTML = "";
  if (focus !== root) {
    focus.ancestors().reverse().forEach((node, i, arr) => {
      if (i) crumbs.insertAdjacentHTML("beforeend", '<span class="sep">›</span>');
      if (i === arr.length - 1) {
        crumbs.insertAdjacentHTML("beforeend", `<strong>${esc(commonName(node))}</strong>`);
      } else {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.textContent = commonName(node);
        btn.addEventListener("click", () => zoom(node));
        crumbs.append(btn);
      }
    });
  }
  resetBtn.hidden = focus === root;
  updateSortTabs();
  updateReadout();
  updateList();
  updateGuide();
}
resetBtn.addEventListener("click", () => zoom(root)); // all the way out (the crumbs step back less)
document.addEventListener("keydown", (e) => {
  if (e.key !== "Escape") return;
  if (profileOpen()) leaveProfile();
  else zoomOut();
});

// ---------- species profiles: each bird has its own URL, #sp=Genus_species ----------
const bySci = new Map(leaves.map((l) => [l.data.bird.sci, l]));
function leaveProfile() {
  history.pushState(null, "", location.pathname + location.search);
  closeProfile();
}
function route() {
  const m = location.hash.match(/^#sp=(.+)$/);
  const leaf = m && bySci.get(decodeURIComponent(m[1]).replace(/_/g, " "));
  closePhoto();
  closeCard();
  if (!leaf) return closeProfile();
  if (leaf === guideLeaf) endGuide(); // found it
  if (focus !== leaf.parent) zoom(leaf.parent); // coming back lands on its family
  markSelected(leaf);
  const dot = leafCircles.filter((d) => d === leaf).node().getBoundingClientRect();
  const b = cardBird(leaf);
  const card = makeCard(b, "detail");
  photoButton(card, b);
  cardButton(card, b);
  // Clicked while its hover card was up: that card flies into the pop-up (see flyCard).
  const fly = flightFor === leaf && !calm.matches ? hoverCard.firstChild : null;
  flightFor = null;
  openProfile({
    fade: !!fly,
    bird: leaf.data.bird,
    card,
    credit: photoOf(b).then((p) => p?.credit ?? ""),
    statusColor: statusVar(b.status),
    relatives: leaf.parent.leaves().map((l) => l.data.bird),
    from: dot.width ? [dot.x + dot.width / 2, dot.y + dot.height / 2] : null,
    // the profile's Prev / Next buttons (and arrow keys) step through the family
    onSelect: (sci) => { const next = bySci.get(sci); if (next) openSpecies(next); },
  }, leaveProfile);
  fitType(card);
  if (fly) flyCard(fly, card);
  if (!booting) popupTour(card);
}
// The first family they open themselves: the two ways to sort it, one after the other.
// Waits for a quiet moment: not while a Find guide, a pop-up or another note is up (then it
// waits for the next family they open).
let familyToured = false;
async function familyTour(fam) {
  if (familyToured || booting || guideLeaf || profileOpen() || spotlightOn) return;
  const btn = (mode) => sortButtons.find((b) => b.dataset.sort === mode);
  await new Promise((r) => setTimeout(r, 900)); // after the camera lands
  if (familyToured || focus !== fam || guideLeaf || profileOpen() || spotlightOn || sortTabs?.hidden) return;
  familyToured = true;
  const how = await spotlight(btn("mass"), "Click here to line them up from lightest to heaviest.");
  if (how === "skip") return;
  await new Promise((r) => setTimeout(r, how === "clicked" ? 1600 : 400)); // let them see it sort
  if (focus !== fam || profileOpen() || sortTabs?.hidden) return;
  await spotlight(btn("island"), "Click here to split them into mainland and island-only breeders.");
}
// The first pop-up they open (by a click, the guide, search or the species list; not one a
// shared link opens with): two notes, one after the other. The card (click it to see it big),
// then, once that's closed, the map (it zooms). After that, no more notes.
let toured = false;
let booting = true; // the page's first route(), from the link it was opened with
async function popupTour(card) {
  if (toured) return;
  toured = true;
  await new Promise((r) => setTimeout(r, FLIGHT_MS + 250)); // after the card lands
  if (!profileOpen() || !card.isConnected) return;
  if (await spotlight(card, "You can click on the card to see its features.") === "skip") return;
  while (cardOpen()) await new Promise((r) => setTimeout(r, 150));
  await new Promise((r) => setTimeout(r, 300));
  const map = document.querySelector(".profile .pf-mapbox");
  if (!profileOpen() || !map?.offsetWidth) return;
  await spotlight(map, "You can zoom in to see where it's been spotted.");
}
// Clicking the pop-up's card shows it big (js/card-viewer.js); its picture opens the photo instead.
function cardButton(card, b) {
  card.classList.add("zoomable-card");
  card.tabIndex = 0;
  card.setAttribute("role", "button");
  card.setAttribute("aria-label", `See ${b.name}'s card bigger`);
  card.title = "Click to see the card bigger";
  // On the big card, the picture opens the photo too.
  const big = () => openCard(card, { onPhoto: (art) => photoOf(b).then((p) => p && openPhoto(p, b.name, art)) });
  card.addEventListener("click", (e) => { if (!e.target.closest(".card-art.zoomable")) big(); });
  card.addEventListener("keydown", (e) => {
    if (e.target === card && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); big(); }
  });
}
// The pop-up card's picture opens the photo viewer, once there's a photo to show.
function photoButton(card, b) {
  const art = card.querySelector(".card-art");
  photoOf(b).then((p) => {
    if (!p || card.dataset.sci !== b.sci) return;
    art.classList.add("zoomable");
    art.tabIndex = 0;
    art.setAttribute("role", "button");
    art.setAttribute("aria-label", `Open the photo of ${b.name}`);
    art.title = "Click to see the photo";
    const open = () => openPhoto(p, b.name, art);
    art.addEventListener("click", open);
    art.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(); } });
  });
}
// Clicking a species dot pops its profile up over the atlas (and gives it a shareable URL).
function openSpecies(leaf) {
  flightFor = cardFor === leaf && hoverCard.classList.contains("on") && hoverCard.offsetWidth ? leaf : null;
  hideTooltip();
  if (!flightFor) hideCard();
  location.hash = `sp=${encodeURIComponent(leaf.data.bird.sci.replace(/ /g, "_"))}`;
}
window.addEventListener("hashchange", route);

function compare(rate, ref, refLabel) {
  if (!ref) return `while none of ${refLabel} are`;
  const ratio = rate / ref;
  if (ratio >= 1.9 && ratio < 2.15) return `about twice the rate for ${refLabel} (${pct(ref)})`;
  if (ratio >= 1.25) return `${d3.format(".1f")(ratio)} times the rate for ${refLabel} (${pct(ref)})`;
  if (ratio <= 0.8) return `below the ${pct(ref)} rate for ${refLabel}`;
  return `close to the ${pct(ref)} rate for ${refLabel}`;
}

function updateReadout() {
  const label = FILTERS[filterKey].label;
  const name = esc(commonName(focus));
  const whole = stats(focus, false);
  compareBox.classList.add("empty");
  compareBox.setAttribute("aria-hidden", "true");
  compareBox.innerHTML = "";
  let html;
  if (!label) {
    html = focus === root
      ? `<strong>${pct(whole.rate)}</strong> of living species are threatened (${num(whole.threat)} of ${num(whole.living)}).`
      : `In <strong>${name}</strong>, <strong>${pct(whole.rate)}</strong> of species are threatened (${num(whole.threat)} of ${num(whole.living)}), ${compare(whole.rate, base.rate, "all birds")}.`;
  } else {
    // Trait vs everyone else in the same view: all other birds, or the rest of the family.
    const f = stats(focus);
    const r = statsRest(focus);
    const others = focus === root ? "all other birds" : "the rest";
    if (!f.living) {
      html = focus === root ? `No ${label} in the data.` : `There are no ${label} in <strong>${name}</strong>.`;
    } else {
      html = `${focus === root ? "" : `In <strong>${name}</strong>, `}<strong>${pct(f.rate)}</strong> of ${label} are threatened (${num(f.threat)} of ${num(f.living)})`;
      html += r.living ? `, vs <strong>${pct(r.rate)}</strong> of ${others} (${num(r.threat)} of ${num(r.living)}).` : `. Every species here is one of the ${label}.`;
      if (f.living && r.living) drawCompare(f, r, label, others);
    }
  }
  readout.innerHTML = html;
}

// The simple diagram under the readout: % threatened, trait vs the rest.
const compareBox = document.getElementById("compare");
function drawCompare(f, r, label, others) {
  const avgPct = `${base.rate * 100}%`;
  const bar = (text, s, cls) => `<div class="cmp-row ${cls}"><span class="cmp-lab">${text}</span>
    <span class="cmp-track"><span class="cmp-fill" style="transform:scaleX(${s.rate})"></span><i class="cmp-avg" style="left:${avgPct}" aria-hidden="true"></i></span><span class="cmp-val">${pct(s.rate)}</span></div>`;
  compareBox.innerHTML = '<div class="cmp-title">Threatened</div>'
    + bar(label[0].toUpperCase() + label.slice(1), f, "on") + bar(others[0].toUpperCase() + others.slice(1), r, "")
    + `<div class="cmp-base">| ${pct(base.rate)} all-birds avg</div>`;
  compareBox.classList.remove("empty");
  compareBox.setAttribute("aria-hidden", "false");
}

let lastListFamily = null;
function updateList() {
  if (focus.data.level !== "family") {
    list.hidden = true;
    lastListFamily = null;
    return;
  }
  const species = focus.leaves().map((l) => l.data.bird);
  const filtered = filterKey !== "all";
  const matchCount = filtered ? species.filter(matches).length : species.length;
  list.hidden = false;
  if (lastListFamily !== focus) {
    list.open = false;
    lastListFamily = focus;
  }
  list.querySelector("summary").textContent =
    `All ${species.length} species${filtered ? ` (${matchCount} matching)` : ""}`;
  list.querySelector(".species-list-body").innerHTML = [...RANK].reverse().map((s) => {
    const group = species.filter((b) => b.status === s);
    if (!group.length) return "";
    return `<h4>${STATUS[s].name} (${group.length})</h4><ul>${group.map((b) => {
      const ok = !filtered || matches(b);
      return `<li><button type="button" class="sp-btn${ok ? "" : " non-match"}" data-sci="${esc(b.sci)}">${dot(s)}<span>${esc(b.name)}${b.possiblyExtinct ? " (possibly extinct)" : ""}</span></button></li>`;
    }).join("")}</ul>`;
  }).join("");
}
list.addEventListener("click", (e) => {
  const btn = e.target.closest("button[data-sci]");
  if (!btn) return;
  const leaf = bySci.get(btn.dataset.sci);
  if (leaf) openSpecies(leaf);
});

// ---------- filters ----------
const pills = document.querySelectorAll(".pills button");
function setFilter(key) {
  filterKey = key;
  pills.forEach((p) => p.setAttribute("aria-pressed", String(p.dataset.filter === key)));
  syncWeightBox();
  leafCircles.classed("faded", (d) => !matches(d.data.bird));
  clearSelected();
  hideTooltip();
  repack();
  // If the group in view lost all its matches, step out to the nearest group that kept some.
  while (!focus.value && focus.parent) focus = focus.parent;
  if (focus.data.level !== "family") familySort = "pack";
  computeSortLayout();
  animateLayout();
  moveCamera();
  drawLabels();
  drawSortOverlay();
  updateChrome();
  syncUrl();
}

// Re-pack with only the families that have at least one bird with the trait. A kept
// family keeps all its species (non-matching ones faded), so the within-family
// comparison stays visible; families with no match shrink away.
function repack() {
  const kept = new Set(leaves.filter((l) => matches(l.data.bird)).map((l) => l.parent));
  root.sum((d) => (d.bird ? 1 : 0)); // reset, then zero out the dropped families
  root.each((n) => { if (n.data.level === "family" && !kept.has(n)) n.each((m) => { m.value = 0; }); });
  root.eachAfter((n) => { if (n.children) n.value = d3.sum(n.children, (c) => c.value); });
  // Pack only the surviving branches (empty ones would still reserve padding),
  // then restore the full tree and park the dropped circles at their parent's center.
  const parents = root.descendants().filter((n) => n.children);
  parents.forEach((n) => { n.allKids = n.children; n.children = n.children.filter((c) => c.value > 0); });
  pack(root);
  parents.forEach((n) => { n.children = n.allKids; });
  root.each((n) => { if (!n.value) { n.x = n.parent.x; n.y = n.parent.y; n.r = 0; } });
}

// Slide what's on screen at this level to its new spot; everything hidden just jumps.
function animateLayout() {
  const path = new Set(focus.ancestors());
  const onScreen = (d) => live(d) && (d.data.bird ? d.parent === focus : path.has(d.parent));
  const put = (el, d, [x, y, r]) => {
    const gone = d.data.bird && GONE.has(d.data.bird.status);
    el.setAttribute("cx", x); el.setAttribute("cy", y); el.setAttribute("r", gone ? r * 0.72 : r);
    if (gone) el.setAttribute("stroke-width", r * 0.56);
  };
  for (const sel of [groupCircles, leafCircles]) {
    sel.filter((d) => !onScreen(d)).each(function (d) { d.drawn = targetPos(d); put(this, d, d.drawn); });
  }
  const g = groupCircles.filter(onScreen);
  const l = leafCircles.filter(onScreen);
  showLevel();
  const at = (d, t) => {
    const dest = targetPos(d);
    return [0, 1, 2].map((i) => d.drawn[i] + (dest[i] - d.drawn[i]) * t);
  };
  let lastT = 0;
  const draw = (t) => {
    lastT = t;
    g.each(function (d) { put(this, d, at(d, t)); });
    l.each(function (d) { put(this, d, at(d, t)); });
  };
  const settle = (t) => {
    [...g.data(), ...l.data()].forEach((d) => { d.drawn = at(d, t); });
    showLevel();
  };
  if (calm.matches) {
    world.interrupt("layout");
    draw(1);
    settle(1);
    return;
  }
  world.transition("layout").duration(dur(750)).ease(d3.easeCubicInOut)
    .tween("layout", () => draw)
    .on("end", () => settle(1))
    .on("interrupt", () => settle(lastT));
}
// Clicking the trait that's already on turns it off (back to All birds).
pills.forEach((p) => p.addEventListener("click", () => {
  const key = p.dataset.filter;
  setFilter(key === filterKey && key !== "all" ? "all" : key);
}));

// ---------- weight slider ----------
// Shown beside the Weight pill while that filter is on. The label and count follow the
// thumb right away; the circles re-pack once the thumb rests for a moment.
const weightBox = document.querySelector(".weight-pill");
const weightRange = document.getElementById("weight-range");
const weightOut = document.getElementById("weight-out");
const massCount = (g) => leaves.filter((l) => l.data.bird.mass >= g).length;
function showWeight(g = minMass) {
  if (!weightRange) return;
  weightRange.value = String(Math.max(0, MASS_STOPS.indexOf(g)));
  weightRange.setAttribute("aria-valuetext", `over ${fmtMass(g)}`);
  weightOut.innerHTML = `over <b>${fmtMass(g)}</b><small>${num(massCount(g))} species</small>`;
}
function syncWeightBox() {
  if (!weightBox) return;
  const on = filterKey === "heavy";
  weightBox.classList.toggle("on", on);
  weightBox.querySelector(".weight-slider").hidden = !on;
  showWeight();
}
function setMinMass(g) {
  if (g === minMass) return;
  minMass = g;
  if (filterKey === "heavy") setFilter("heavy");
  else showWeight();
}
let weightTimer = 0;
weightRange?.addEventListener("input", () => {
  const g = MASS_STOPS[+weightRange.value];
  showWeight(g);
  clearTimeout(weightTimer);
  weightTimer = setTimeout(() => setMinMass(g), 220);
});
weightRange?.addEventListener("change", () => {
  clearTimeout(weightTimer);
  setMinMass(MASS_STOPS[+weightRange.value]);
});

// ---------- "Your bird" (the bird chosen in cards.js) ----------
let featuredSci = "Balaeniceps rex";
const jumpFeaturedBtn = document.getElementById("jump-featured");
function syncFeaturedButton() {
  if (!jumpFeaturedBtn) return;
  const leaf = bySci.get(featuredSci);
  jumpFeaturedBtn.textContent = `Find your bird: ${leaf ? leaf.data.bird.name : "Shoebill"}`;
}
syncFeaturedButton();
window.addEventListener("feature-bird", (e) => {
  if (typeof e.detail === "string" && bySci.has(e.detail)) {
    featuredSci = e.detail;
    syncFeaturedButton();
    if (guideBtn === jumpFeaturedBtn) startGuide(bySci.get(featuredSci), jumpFeaturedBtn);
  }
});
// The button doesn't jump there: it shows the way, like a tutorial. The next circle to
// click glows red (the order, then the family, then the bird itself) until the bird's
// pop-up is opened. Off the path, the way back glows instead.
// Clicking it again stops the guide.
jumpFeaturedBtn?.addEventListener("click", () => {
  const leaf = bySci.get(featuredSci);
  if (guideBtn === jumpFeaturedBtn) endGuide();
  else if (leaf) startGuide(leaf, jumpFeaturedBtn);
});
// "Find me a threatened bird": the same guide, to a threatened species picked at random
// (one the current trait shows, if any). Which bird stays a surprise until you get there;
// clicking again picks another. Never from the same order twice in a row: perching birds
// are about half of all threatened species, so a plain draw would keep landing on them.
const jumpThreatenedBtn = document.getElementById("jump-threatened");
let lastPickOrder = null;
jumpThreatenedBtn?.addEventListener("click", () => {
  const threatened = leaves.filter((l) => THREATENED.has(l.data.bird.status) && l !== guideLeaf);
  const shown = threatened.filter((l) => l.parent.value && matches(l.data.bird));
  let pool = shown.length ? shown : threatened;
  const fresh = pool.filter((l) => l.parent.parent !== lastPickOrder);
  if (fresh.length) pool = fresh;
  const pick = pool[Math.floor(Math.random() * pool.length)];
  lastPickOrder = pick.parent.parent;
  startGuide(pick, jumpThreatenedBtn);
});

// ---------- the guide ----------
let guideLeaf = null;
let guideBtn = null; // the finder button that started it
// Drawn with the hover rings, so it's pixelated like the circles. The halo pulses (css).
const guideRing = worldTop.append("g").attr("class", "guide-ring").style("display", "none");
guideRing.append("circle").attr("class", "halo");
guideRing.append("circle").attr("class", "edge");

// While a guide is on, a Skip button under the finders stops it.
const guideSkip = document.getElementById("guide-skip");
guideSkip?.addEventListener("click", () => endGuide());
function startGuide(leaf, btn) {
  guideLeaf = leaf;
  guideBtn = btn;
  if (guideSkip) guideSkip.hidden = false;
  for (const b of [jumpFeaturedBtn, jumpThreatenedBtn]) b?.setAttribute("aria-pressed", String(b === btn));
  if (!leaf.parent.value) setFilter("all"); // a trait filter hid it
  // Somewhere the bird isn't (inside another family, say): zoom back out to the closest
  // group that holds it, so its glowing circle is in view. (zoom updates the guide.)
  const back = focus.ancestors().find((a) => leaf.ancestors().includes(a));
  if (back !== focus) zoom(back);
  else updateGuide();
}
function endGuide() {
  guideLeaf = null;
  guideBtn = null;
  if (guideSkip) guideSkip.hidden = true;
  for (const b of [jumpFeaturedBtn, jumpThreatenedBtn]) b?.setAttribute("aria-pressed", "false");
  updateGuide();
}
function updateGuide() {
  document.querySelectorAll(".guide-glow").forEach((el) => el.classList.remove("guide-glow"));
  guideRing.style("display", "none");
  if (!guideLeaf) return;
  const leaf = guideLeaf;
  const family = leaf.parent;
  // The next thing to click: the circle one level down toward the bird; a trait hiding it,
  // All birds; somewhere else, the crumb back to the closest group that holds it.
  let target = null;
  if (!family.value) target = [...pills].find((p) => p.dataset.filter === "all");
  else if (leaf.ancestors().includes(focus)) target = leaf.ancestors().find((a) => a.parent === focus);
  else {
    const back = focus.ancestors().find((a) => leaf.ancestors().includes(a));
    target = [...crumbs.querySelectorAll("button")].find((btn) => btn.textContent === commonName(back)) ?? resetBtn;
  }
  if (target instanceof Element) { target.classList.add("guide-glow"); return; }
  // In chart units, sized for the view the camera is heading to: a little outside the
  // circle, and never smaller than a few pixels (a species dot can be tiny).
  const unit = (focus.r * 2.05) / SIZE; // one chart pixel at that zoom
  const [x, y, r] = targetPos(target);
  const R = Math.max(r, 6 * unit);
  // The edge (4px wide) sits just outside the circle; the halo (12px) just outside that.
  guideRing.style("display", null);
  guideRing.select(".edge").attr("cx", x).attr("cy", y).attr("r", R + 3 * unit);
  guideRing.select(".halo").attr("cx", x).attr("cy", y).attr("r", R + 11 * unit);
}

// ---------- legend ----------
// Categorical IUCN status colors.
const item = (s, label = STATUS[s].name) => `<span class="item">${dot(s)}${label}</span>`;
document.getElementById("legend").innerHTML = `
  <div class="key" id="status-key">
    <span class="key-title">Status</span>
    <span class="key-items">${item("LC")}${item("NT")}<span class="group"><span class="group-label">Threatened</span><span class="group-items">${item("VU")}${item("EN")}${item("CR")}</span></span>${item("EX", "Extinct")}</span>
  </div>`;

// ---------- search ----------
// Find any species (common or scientific name), family or order. Picking a group zooms
// to it; picking a species opens its profile inside its family.
const plain = (t) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase(); // "Kākāpō" -> "kakapo"
const searchIndex = [
  ...groups.map((g) => ({
    node: g, label: commonName(g), rank: g.data.level === "family" ? 0 : 1,
    sub: `${g.data.level === "family" ? "Family" : "Order"} · ${pct(stats(g, false).rate)} threatened`,
    words: plain(`${commonName(g)} ${g.data.name}`),
  })),
  ...leaves.map((l) => ({
    node: l, label: l.data.bird.name, rank: 2, bird: l.data.bird,
    sub: `${l.data.bird.sci} · ${commonName(l.parent)}`,
    words: plain(`${l.data.bird.name} ${l.data.bird.sci}`),
  })),
];
const searchInput = document.getElementById("search-input");
const searchList = document.getElementById("search-list");
let hits = [];
let active = -1;
function findMatches(raw) {
  const q = plain(raw.trim());
  if (q.length < 2) return [];
  const score = (it) => (it.words.startsWith(q) ? 0 : it.words.includes(` ${q}`) ? 1 : it.words.includes(q) ? 2 : -1);
  return searchIndex.map((it) => [score(it), it]).filter(([sc]) => sc >= 0)
    .sort((a, b) => a[0] - b[0] || a[1].rank - b[1].rank || a[1].label.localeCompare(b[1].label))
    .slice(0, 8).map(([, it]) => it);
}
function showMatches() {
  hits = findMatches(searchInput.value);
  active = hits.length ? 0 : -1;
  searchList.innerHTML = hits.map((it, i) => `<li role="option" id="search-${i}" aria-selected="${i === active}">
      ${it.bird ? dot(it.bird.status) : `<span class="search-tag">${it.node.data.level === "family" ? "Family" : "Order"}</span>`}
      <span><b>${esc(it.label)}</b><small>${esc(it.sub)}</small></span></li>`).join("")
    || (plain(searchInput.value.trim()).length >= 2 ? '<li class="search-none">No bird, family or order by that name.</li>' : "");
  const open = searchList.innerHTML !== "";
  searchList.hidden = !open;
  searchInput.setAttribute("aria-expanded", String(open));
  searchInput.setAttribute("aria-activedescendant", active >= 0 ? `search-${active}` : "");
}
function highlight(i) {
  active = i;
  searchList.querySelectorAll('[role="option"]').forEach((li, k) => li.setAttribute("aria-selected", String(k === i)));
  searchInput.setAttribute("aria-activedescendant", `search-${i}`);
  searchList.querySelector(`#search-${i}`)?.scrollIntoView({ block: "nearest" });
}
function closeMatches() {
  searchList.hidden = true;
  searchInput.setAttribute("aria-expanded", "false");
}
function pick(it) {
  closeMatches();
  searchInput.value = it.label;
  searchInput.blur();
  const family = it.bird ? it.node.parent : it.node;
  if (!family.value) setFilter("all"); // the trait filter hid it
  if (it.bird) openSpecies(it.node); // its profile, over its family
  else zoom(it.node);
}
searchInput.addEventListener("input", showMatches);
searchInput.addEventListener("focus", () => { if (searchInput.value) showMatches(); });
searchInput.addEventListener("keydown", (e) => {
  if (e.key === "ArrowDown" || e.key === "ArrowUp") {
    e.preventDefault(); // also keeps the page from turning
    if (hits.length) highlight((active + (e.key === "ArrowDown" ? 1 : -1) + hits.length) % hits.length);
  } else if (e.key === "Enter") {
    e.preventDefault();
    if (hits[active]) pick(hits[active]);
  } else if (e.key === "Escape") {
    e.stopPropagation(); // close the list, not the atlas level
    if (!searchList.hidden) closeMatches();
    else { searchInput.value = ""; searchInput.blur(); }
  }
});
searchList.addEventListener("mousedown", (e) => e.preventDefault()); // keep focus in the box
searchList.addEventListener("click", (e) => {
  const li = e.target.closest('[role="option"]');
  if (li) pick(hits[+li.id.slice(7)]);
});
searchInput.addEventListener("blur", closeMatches);

// ---------- URL state persistence (?trait=...&group=...&sort=...) ----------
function syncUrl() {
  const params = new URLSearchParams(location.search);
  if (filterKey === "all") params.delete("trait");
  else params.set("trait", filterKey);
  if (filterKey === "heavy") params.set("over", minMass);
  else params.delete("over");
  if (focus === root) params.delete("group");
  else params.set("group", focus.data.name);
  if (familySort === "pack" || focus.data.level !== "family") params.delete("sort");
  else params.set("sort", familySort);
  const qs = params.toString();
  const next = location.pathname + (qs ? `?${qs}` : "") + location.hash;
  if (next !== location.pathname + location.search + location.hash) {
    history.replaceState(null, "", next);
  }
}

// ---------- start ----------
const initParams = new URLSearchParams(location.search);
const initTrait = initParams.get("trait");
const initOver = +initParams.get("over");
if (MASS_STOPS.includes(initOver)) minMass = initOver;
if (initTrait && initTrait in FILTERS && initTrait !== "all") {
  filterKey = initTrait;
  pills.forEach((p) => p.setAttribute("aria-pressed", String(p.dataset.filter === filterKey)));
  leafCircles.classed("faded", (d) => !matches(d.data.bird));
  repack();
  root.each((n) => { n.drawn = [n.x, n.y, n.r]; });
  groupCircles.attr("cx", (d) => d.x).attr("cy", (d) => d.y).attr("r", (d) => d.r);
  leafCircles.attr("cx", (d) => d.x).attr("cy", (d) => d.y)
    .attr("r", (d) => (GONE.has(d.data.bird.status) ? d.r * 0.72 : d.r))
    .attr("stroke-width", (d) => (GONE.has(d.data.bird.status) ? d.r * 0.56 : null));
}
const initGroup = initParams.get("group");
if (initGroup) {
  const match = groups.find((g) => g.data.name === initGroup && g.value > 0);
  if (match) {
    focus = match;
    view = [focus.x, focus.y, focus.r * 2.05];
  }
}
const initSort = initParams.get("sort");
if (focus.data.level === "family" && (initSort === "mass" || initSort === "island")) {
  familySort = initSort;
  computeSortLayout();
  if (sortLayout) {
    leafCircles.filter((d) => sortLayout.positions.has(d)).each(function (d) {
      d.drawn = targetPos(d);
      const [x, y, r] = d.drawn;
      const gone = GONE.has(d.data.bird.status);
      this.setAttribute("cx", x);
      this.setAttribute("cy", y);
      this.setAttribute("r", gone ? r * 0.72 : r);
      if (gone) this.setAttribute("stroke-width", r * 0.56);
    });
  }
}
showLevel();
zoomTo(view);
syncWeightBox();
updateChrome();
drawNotes();
route();
booting = false;

// ---------- the intro ----------
// The first time the atlas comes into view: a big line over the chart, then the trait buttons
// one at a time in a row, then they fly to their places in the left column and the atlas shows. Clicking a button there skips ahead and picks that trait.
// Skipped when the page opens on a shared view (a trait, a group or a bird already picked).
const INTRO_STEP_MS = 420;   // between buttons appearing
const INTRO_HOLD_MS = 1500;  // after the last one, before they fly
const INTRO_FLY_MS = 900;
const sideBody = document.querySelector(".atlas-body");
const sharedView = initParams.has("trait") || initParams.has("group") || /^#sp=/.test(location.hash);
if (sideBody && !sharedView) setupIntro();

function setupIntro() {
  const real = [...pills];
  const intro = document.createElement("div");
  intro.className = "atlas-intro";
  intro.innerHTML = `
    <div class="ai-inner">
      <h2 class="ai-title">Here are a few traits that come with a higher risk.</h2>
      <ul class="ai-list">${real.map((b) => `
        <li><button type="button" class="ai-pill" data-filter="${b.dataset.filter}" aria-pressed="${b.getAttribute("aria-pressed")}">${esc(b.textContent)}</button></li>`).join("")}
      </ul>
      <p class="ai-hint">You can click them to find which birds fall in these groups.</p>
    </div>
    <button type="button" class="ai-skip">Skip intro →</button>`;
  sideBody.append(intro);
  sideBody.classList.add("intro-on");
  const clones = [...intro.querySelectorAll(".ai-pill")];
  let state = "waiting"; // waiting → playing → flying → done
  const timers = [];
  const later = (ms, fn) => timers.push(setTimeout(fn, calm.matches ? 0 : ms));

  function play() {
    state = "playing";
    intro.classList.add("play");
    clones.forEach((c, i) => later(700 + i * INTRO_STEP_MS, () => c.closest("li").classList.add("in")));
    later(700 + clones.length * INTRO_STEP_MS, () => intro.classList.add("hint"));
    later(700 + clones.length * INTRO_STEP_MS + INTRO_HOLD_MS, () => fly());
  }
  // Each button flies from its spot in the list to the real one in the left column.
  function fly(pick) {
    if (state === "flying" || state === "done") return;
    state = "flying";
    timers.forEach(clearTimeout);
    observer.disconnect();
    clones.forEach((c) => c.closest("li").classList.add("in"));
    intro.classList.add("leaving");
    const finish = () => {
      if (state === "done") return;
      state = "done";
      intro.remove();
      sideBody.classList.remove("intro-on");
      if (jumpFeaturedBtn) spotlight(jumpFeaturedBtn, "Start by finding the bird you chose in the beginning.");
    };
    if (pick && pick !== filterKey) setFilter(pick);
    if (calm.matches) { finish(); return; }
    // The real buttons are hidden (but laid out) until their copies land on them.
    const flights = clones.map((c, i) => {
      const to = real[i].getBoundingClientRect();
      const from = c.getBoundingClientRect();
      const k = to.height / from.height;
      const dx = to.left - from.left, dy = to.top - from.top;
      return c.animate([
        { transform: "none" },
        { transform: `translate(${dx}px, ${dy}px) scale(${k})` },
      ], { duration: INTRO_FLY_MS, delay: i * 70, easing: "cubic-bezier(.5,0,.2,1)", fill: "forwards" }).finished;
    });
    intro.animate([{ backgroundColor: getComputedStyle(intro).backgroundColor }, { backgroundColor: "transparent" }],
      { duration: INTRO_FLY_MS + clones.length * 70, easing: "ease-in", fill: "forwards" });
    Promise.all(flights).then(finish, finish);
    setTimeout(finish, INTRO_FLY_MS + clones.length * 70 + 400); // in case an animation never ends
  }

  intro.addEventListener("click", (e) => {
    const c = e.target.closest(".ai-pill");
    if (c) fly(c.dataset.filter);
    else if (e.target.closest(".ai-skip")) fly();
  });
  window.addEventListener("keydown", (e) => { if (e.key === "Escape" && (state === "playing" || state === "waiting")) fly(); });
  // Using the search or a shortcut above the chart ends it too.
  const head = document.querySelector(".atlas-head");
  head?.addEventListener("focusin", () => { if (state === "playing") fly(); });
  head?.addEventListener("click", () => { if (state === "playing" || state === "waiting") fly(); }, true);
  // Start once most of the atlas is on screen; if it's scrolled away mid-way, skip to the end.
  const observer = new IntersectionObserver(([entry]) => {
    if (state === "waiting" && entry.intersectionRatio >= 0.6) play();
    else if (state === "playing" && entry.intersectionRatio < 0.15) fly();
  }, { threshold: [0, 0.15, 0.6] });
  observer.observe(sideBody);
}


// ---------- spotlight ----------
// Dims the page except one thing, with a note beside it. While it's up, nothing behind the
// dark part responds (no hovers, scrolling or clicks reach the page). Clicking the thing does
// what it does and puts the lights back on; clicking the dark part just puts them back on (a
// tour moves on to its next note); "Skip guide" (bottom middle) or Escape ends the whole tour.
// Returns a promise that settles when the lights are back on: "clicked", "dismissed" or "skip".
let spotlightOn = false;
function spotlight(target, text) {
  spotlightOn = true;
  // Off screen (the sort buttons can sit just above the top when the chart fills the screen):
  // bring it into view first, with a little room above.
  const start = target.getBoundingClientRect();
  if (start.top < 12 || start.bottom > innerHeight - 12) scrollBy({ top: start.top - 72, behavior: "instant" });
  const hole = document.createElement("div");
  hole.className = "atlas-spot";
  const note = document.createElement("p");
  note.className = "atlas-spot-note";
  note.textContent = text;
  const skipBtn = document.createElement("button");
  skipBtn.type = "button";
  skipBtn.className = "atlas-spot-skip";
  skipBtn.textContent = "Skip guide";
  document.body.append(hole, note, skipBtn);
  const PAD = 8, GAP = 22, EDGE = 12;
  let raf = 0;
  let settle;
  const closed = new Promise((r) => { settle = r; });
  const place = () => {
    const r = target.getBoundingClientRect();
    Object.assign(hole.style, { left: `${r.left - PAD}px`, top: `${r.top - PAD}px`, width: `${r.width + PAD * 2}px`, height: `${r.height + PAD * 2}px` });
    if (r.bottom < 0 || r.top > innerHeight) return done();
    // The note goes beside it where there's room: right, below, above, then left.
    note.style.maxWidth = "340px";
    const nw = note.offsetWidth, nh = note.offsetHeight;
    const midY = Math.min(Math.max(r.top + r.height / 2 - nh / 2, EDGE), innerHeight - nh - EDGE);
    const midX = Math.min(Math.max(r.left, EDGE), innerWidth - nw - EDGE);
    const spots = [
      ["right", innerWidth - (r.right + PAD + GAP) - EDGE >= nw, r.right + PAD + GAP, midY],
      ["below", innerHeight - (r.bottom + PAD + GAP) - EDGE >= nh, midX, r.bottom + PAD + GAP],
      ["above", r.top - PAD - GAP - EDGE >= nh, midX, r.top - PAD - GAP - nh],
      ["left", r.left - PAD - GAP - EDGE >= nw, r.left - PAD - GAP - nw, midY],
    ];
    const [side, , x, y] = spots.find((s) => s[1]) ?? ["inside", true, r.left + PAD + EDGE, r.top + PAD + EDGE];
    note.dataset.side = side;
    Object.assign(note.style, { left: `${x}px`, top: `${y}px` });
    // Above or below, the arrow lines up with the thing's middle (the note may have shifted to fit).
    note.style.setProperty("--ax", `${Math.min(Math.max(r.left + r.width / 2 - x, 18), nw - 18)}px`);
  };
  const follow = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(place); };
  let how = "done";
  const allowed = (el) => el instanceof Node && (target.contains(el) || el === skipBtn);
  const done = (e) => {
    if (!hole.isConnected || hole.dataset.leaving) return;
    if (e?.target === skipBtn || e?.key === "Escape") { how = "skip"; e.preventDefault?.(); }
    else if (e?.target && target.contains(e.target)) how = "clicked";
    else if (e?.type === "pointerdown") how = "dismissed";
    hole.dataset.leaving = "1";
    clearInterval(check);
    removeEventListener("scroll", follow, true);
    removeEventListener("resize", follow);
    removeEventListener("keydown", onKey, true);
    // A click on the dark part: the rest of that click (its mouseup and click) is still
    // swallowed, so it can't land on whatever was behind (a circle, or the pop-up's backdrop).
    if (how === "dismissed") setTimeout(release, 700);
    else release();
    const out = calm.matches ? Promise.resolve() : Promise.all([hole, note, skipBtn].map((el) => el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 250 }).finished));
    out.then(() => { hole.remove(); note.remove(); skipBtn.remove(); spotlightOn = false; settle(how); });
  };
  // Everything but the thing and Skip: swallowed before the page sees it.
  const BLOCKED = ["pointerdown", "pointerup", "mousedown", "mouseup", "click", "dblclick", "pointermove", "mousemove", "mouseover", "wheel", "touchstart", "touchmove"];
  const guard = (e) => {
    if (allowed(e.target) && !hole.dataset.leaving) {
      if (e.type === "pointerdown") done(e);
      return;
    }
    if (hole.dataset.leaving && how !== "dismissed") return;
    if (e.cancelable) e.preventDefault();
    e.stopImmediatePropagation();
    if (e.type === "pointerdown") done(e); // the dark part: on to the next note
    else if (e.type === "click" && how === "dismissed") release();
  };
  let released = false;
  function release() {
    if (released) return;
    released = true;
    // After this click's own listeners have run, so it's still swallowed.
    setTimeout(() => BLOCKED.forEach((type) => removeEventListener(type, guard, true)));
  }
  // If the thing goes away or gets hidden (the pop-up closes, the card is redrawn), the lights go back on.
  const check = setInterval(() => { if (!target.isConnected || !target.offsetWidth) done(); }, 300);
  // Keys: Escape skips; Tab only moves between the thing and Skip; Enter/Space elsewhere do nothing.
  const onKey = (e) => {
    if (e.key === "Escape") { e.stopImmediatePropagation(); done(e); return; }
    const stops = [target.matches("button, a[href], [tabindex]") ? target : target.querySelector("button, a[href], [tabindex]"), skipBtn].filter(Boolean);
    if (e.key === "Tab") {
      e.preventDefault(); e.stopImmediatePropagation();
      const i = stops.indexOf(document.activeElement);
      stops[(i + (e.shiftKey ? -1 : 1) + stops.length) % stops.length].focus();
    } else if ((e.key === "Enter" || e.key === " ") && !allowed(document.activeElement)) {
      e.preventDefault(); e.stopImmediatePropagation();
    } else if ((e.key === "Enter" || e.key === " ") && document.activeElement !== skipBtn) {
      done({ target: document.activeElement });
    }
  };
  place();
  addEventListener("scroll", follow, true);
  addEventListener("resize", follow);
  BLOCKED.forEach((type) => addEventListener(type, guard, { capture: true, passive: false }));
  addEventListener("keydown", onKey, true);
  if (!calm.matches) [hole, note, skipBtn].forEach((el, i) => el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 450, delay: i * 200, fill: "backwards" }));
  return closed;
}
