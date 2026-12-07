import * as d3 from "https://cdn.jsdelivr.net/npm/d3@7.9.0/+esm";
import { ORDER_NAMES, FAMILY_NAMES } from "./names.js";
import { openProfile, closeProfile, profileOpen, findThumb, peekThumb } from "./profile.js";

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

const FILTERS = {
  all: { label: null, test: () => true },
  sea: { label: "seabirds", test: (b) => b.habitat === "Sea" },
  island: { label: "island-only breeders", test: (b) => b.island === 1 },
  heavy: { label: "birds over 1 kg", test: (b) => b.mass >= 1000 },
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
    ["Accipitriformes", (s) => [["Hawks & eagles", true], [`${pct(s.rate)} over 1 kg threatened`]]],
    ["Anseriformes", (s) => [["Ducks, geese & swans", true], [`only ${pct(s.rate)} over 1 kg`], ["are threatened"]]],
    ["Galliformes", (s) => [["Gamebirds", true], [`${pct(s.rate)} over 1 kg threatened`]]],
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
const birds = await d3.csv("data/birds_atlas.csv", (d) => ({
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

const world = svg.append("g");
const groups = root.descendants().filter((n) => n.depth > 0 && n.children);
const leaves = root.leaves();

const groupCircles = world.append("g").selectAll("circle").data(groups).join("circle")
  .attr("class", (d) => `group ${d.data.level}`)
  .attr("cx", (d) => d.x).attr("cy", (d) => d.y).attr("r", (d) => d.r);

// Extinct species are hollow gray rings (outer edge = the dot's radius).
const leafCircles = world.append("g").selectAll("circle").data(leaves).join("circle")
  .attr("class", (d) => `leaf ${d.data.bird.status.toLowerCase()}${GONE.has(d.data.bird.status) ? " gone" : ""}`)
  .attr("cx", (d) => d.x).attr("cy", (d) => d.y)
  .attr("r", (d) => (GONE.has(d.data.bird.status) ? d.r * 0.72 : d.r))
  .attr("stroke-width", (d) => (GONE.has(d.data.bird.status) ? d.r * 0.56 : null))
  .attr("fill", (d) => (GONE.has(d.data.bird.status) ? "none" : STATUS[d.data.bird.status].color))
  .style("pointer-events", "all");

const hoverRing = world.append("circle").attr("class", "ring").style("display", "none");
// Hovering a species grows it into a bigger copy of its dot. The copy ignores the
// pointer, so the dots under it can still be hovered.
const mag = world.append("circle").attr("class", "mag").attr("pointer-events", "none").style("display", "none");
const selectedRing = world.append("circle").attr("class", "ring selected").style("display", "none");
const labelLayer = svg.append("g").attr("class", "labels").attr("pointer-events", "none");
const notesLayer = svg.append("g").attr("class", "notes").attr("pointer-events", "none");

let focus = root;
let view = [root.x, root.y, root.r * 2];
const toScreen = (x, y) => {
  const k = SIZE / view[2];
  return [(x - view[0]) * k + SIZE / 2, (y - view[1]) * k + SIZE / 2];
};

function zoomTo(v) {
  view = v;
  const k = SIZE / v[2];
  world.attr("transform", `translate(${SIZE / 2},${SIZE / 2}) scale(${k}) translate(${-v[0]},${-v[1]})`);
  drawLabels();
}

// Only the level in view gets detail: groups on the zoom path are open containers,
// their children are solid circles shaded by share threatened, and species dots
// appear only inside the family you've zoomed into.
const live = (d) => d.drawn[2] > 0 || d.r > 0; // not dropped by the trait filter
function showLevel() {
  const path = new Set(focus.ancestors());
  groupCircles
    .style("display", (d) => (live(d) && path.has(d.parent) ? null : "none"))
    .classed("solid", (d) => !path.has(d))
    .style("fill", (d) => (path.has(d) || !path.has(d.parent) ? null : shadeOf(d)));
  leafCircles.style("display", (d) => (live(d) && d.parent === focus ? null : "none"));
}

const isDarkFill = (d) => {
  const fill = d.data.bird
    ? (GONE.has(d.data.bird.status) ? token("--paper", "#ffffff") : STATUS[d.data.bird.status].color)
    : shadeOf(d);
  const lab = d3.lab(fill);
  return Number.isFinite(lab.l) && lab.l < 52;
};

function drawLabels() {
  const k = SIZE / view[2];
  // Label the focus's children: orders or families, or species when they are big enough.
  const kids = (focus.children ?? []).filter((d) => d.r > 0 && d.value > 0);
  const activeCallouts = focus === root ? (CALLOUTS_BY_FILTER[filterKey] ?? []) : [];
  const called = new Set(activeCallouts.map((c) => c[0]));
  const second = (d) => {
    if (d.data.bird) return STATUS[d.data.bird.status].name;
    const s = stats(d);
    return s.living ? `${pct(s.rate)} threatened` : "No living matches";
  };
  const charW = parseFloat(token("--label-char-w", "7.4")) || 7.4;
  const shown = kids.filter((d) => {
    if (called.has(d.data.name)) return false;
    const width = Math.max(commonName(d).length, second(d).length * 0.82) * charW;
    return d.r * k > 32 && width < d.r * k * 1.85;
  });
  labelLayer.selectAll("g.label")
    .data(shown, (d) => d.data.name)
    .join((enter) => {
      const g = enter.append("g").attr("class", "label");
      g.append("text").attr("class", "l1").attr("dy", "-0.2em");
      g.append("text").attr("class", "l2").attr("dy", "1.05em");
      return g;
    })
    .classed("on-dark", isDarkFill)
    .attr("transform", (d) => `translate(${toScreen(d.x, d.y)})`)
    .call((g) => g.select(".l1").text((d) => commonName(d)))
    .call((g) => g.select(".l2").text(second));
}

function drawNotes() {
  notesLayer.selectAll("*").remove();
  if (focus !== root) return;
  const activeCallouts = CALLOUTS_BY_FILTER[filterKey] ?? [];
  if (!activeCallouts.length) return;
  const [rx, ry] = toScreen(root.x, root.y);
  const R = root.r * (SIZE / view[2]);
  const placed = [];
  for (const [orderName, lines] of activeCallouts) {
    const node = groups.find((n) => n.data.name === orderName);
    if (!node || !node.value || node.r <= 0) continue;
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
    const h = text.length * 16 + 12;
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

function zoom(target) {
  if (!target || target === focus || target.data.bird || !target.value) return;
  focus = target;
  clearSelected();
  showLevel();
  moveCamera();
  hideTooltip();
  updateChrome();
  syncUrl();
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
  if (Math.abs(pinchSum) > 30 && pinchStep(Math.sign(pinchSum), e.clientX, e.clientY)) pinchSum = 0;
}, { passive: false });
// Safari's own trackpad pinch events.
let gestureScale = 1;
chartEl.addEventListener("gesturestart", (e) => { e.preventDefault(); gestureScale = 1; });
chartEl.addEventListener("gesturechange", (e) => {
  e.preventDefault();
  const r = e.scale / gestureScale;
  if ((r > 1.25 || r < 0.8) && pinchStep(r > 1 ? 1 : -1, e.clientX, e.clientY)) gestureScale = e.scale;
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
  if (r > 1.3 || r < 0.77) {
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
let thumbTimer = 0;
let thumbSeq = 0;

function clearThumbTask() {
  clearTimeout(thumbTimer);
  thumbTimer = 0;
  thumbSeq++;
}

function attachTooltipThumb(bird, src) {
  const slot = tooltip.querySelector(".t-thumb");
  if (!slot) return;
  slot.innerHTML = `<img src="${esc(src)}" alt="${esc(bird.name)}">`;
  slot.hidden = false;
  tooltip.classList.add("has-thumb");
  const maxLeft = Math.max(0, stage.clientWidth - tooltip.offsetWidth);
  if (tooltip.offsetLeft > maxLeft) tooltip.style.left = `${maxLeft}px`;
}

function requestThumb(bird) {
  clearThumbTask();
  const cached = peekThumb(bird.sci);
  if (cached !== undefined) {
    if (cached) attachTooltipThumb(bird, cached);
    return;
  }
  const seq = ++thumbSeq;
  thumbTimer = setTimeout(async () => {
    const src = await findThumb(bird.sci);
    if (seq !== thumbSeq || lastTipTarget?.data?.bird !== bird || !src) return;
    attachTooltipThumb(bird, src);
  }, 180);
}

world.on("mousemove", (event) => {
  const d = d3.select(event.target).datum();
  const t = d && targetOf(d);
  if (!t || focus.ancestors().includes(t)) return hideTooltip();
  let gap = 16; // from the pointer to the tooltip
  if (t.data.bird) {
    hoverRing.style("display", "none");
    gap += magnify(t, event.target);
  } else {
    hideMag();
    hoverRing.style("display", null).attr("cx", t.x).attr("cy", t.y).attr("r", t.r);
  }
  if (t !== lastTipTarget) {
    lastTipTarget = t;
    clearThumbTask();
    tooltip.classList.remove("has-thumb");
    if (t.data.bird) {
      const b = t.data.bird;
      const cached = peekThumb(b.sci);
      tooltip.innerHTML = speciesTip(b, cached);
      if (cached) tooltip.classList.add("has-thumb");
      else requestThumb(b);
    } else {
      tooltip.innerHTML = groupTip(t);
    }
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
  clearThumbTask();
  tooltip.hidden = true;
  tooltip.classList.remove("has-thumb");
  hoverRing.style("display", "none");
  hideMag();
}

let magFor = null;
// Grow the hovered species; returns the grown radius in screen pixels.
function magnify(leaf, el) {
  const b = leaf.data.bird;
  const x = +el.getAttribute("cx");
  const y = +el.getAttribute("cy");
  const perUnit = (SIZE / view[2]) * (svg.node().clientWidth / (SIZE + 2 * MARGIN)); // screen px per data unit
  const R = Math.max(leaf.r * 1.8, 16 / perUnit); // at least 16 px across the radius
  if (magFor !== leaf) {
    magFor = leaf;
    const m = mag.raise().style("display", null)
      .attr("cx", x).attr("cy", y)
      .attr("fill", GONE.has(b.status) ? token("--ex-light", "#9a9a9a") : STATUS[b.status].color)
      .attr("stroke-width", 2 / perUnit);
    if (calm.matches) m.interrupt().attr("r", R);
    else m.attr("r", leaf.r).transition().duration(180).ease(d3.easeBackOut).attr("r", R);
  }
  return R * perUnit;
}
function hideMag() {
  magFor = null;
  mag.style("display", "none");
}

const dot = (s) => `<span class="dot ${GONE.has(s) ? "ring" : s.toLowerCase()}" style="background:${STATUS[s].color}"></span>`;
const statusLine = (b) => `<span class="status">${dot(b.status)}${STATUS[b.status].name}${b.possiblyExtinct ? " (possibly extinct)" : ""}</span>`;

function speciesTraits(b) {
  const tag = (text, on) => (on ? `<span class="t-match">${text}</span>` : text);
  const parts = [
    tag(fmtMass(b.mass), filterKey === "heavy" && b.mass >= 1000),
    tag(esc(b.habitat), filterKey === "sea" && b.habitat === "Sea"),
  ];
  if (b.island) parts.push(tag("breeds only on islands", filterKey === "island"));
  if (b.flightless) parts.push(tag("flightless", filterKey === "flightless"));
  return parts.join(" · ");
}

function speciesTip(b, thumbSrc) {
  const thumbHtml = `<div class="t-thumb"${thumbSrc ? "" : " hidden"}>${thumbSrc ? `<img src="${esc(thumbSrc)}" alt="${esc(b.name)}">` : ""}</div>`;
  return `<div class="t-row">${thumbHtml}<div class="t-body">
    <div class="t-name">${esc(b.name)}</div>
    <div class="t-latin">${esc(b.sci)}</div>
    ${statusLine(b)}
    <div class="t-line">${speciesTraits(b)}</div>
  </div></div>`;
}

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
  selectedRing.style("display", null).attr("cx", leaf.x).attr("cy", leaf.y).attr("r", leaf.r);
}
function clearSelected() {
  selectedRing.style("display", "none");
}

// ---------- chrome: crumbs, reset button, readout, species list ----------
const crumbs = document.getElementById("crumbs");
const resetBtn = document.getElementById("reset");
const readout = document.getElementById("readout");
const list = document.getElementById("species-list");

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
  updateReadout();
  updateList();
}
resetBtn.addEventListener("click", () => zoom(root));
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
  if (!leaf) return closeProfile();
  if (focus !== leaf.parent) zoom(leaf.parent); // coming back lands on its family
  markSelected(leaf);
  const dot = leafCircles.filter((d) => d === leaf).node().getBoundingClientRect();
  openProfile({
    bird: leaf.data.bird,
    relatives: leaf.parent.leaves().map((l) => l.data.bird),
    familyName: commonName(leaf.parent),
    allRate: base.rate,
    from: dot.width ? [dot.x + dot.width / 2, dot.y + dot.height / 2] : null,
    // the profile's Prev / Next buttons (and arrow keys) step through the family
    onSelect: (sci) => { const next = bySci.get(sci); if (next) openSpecies(next); },
  }, leaveProfile);
}
// Clicking a species dot pops its profile up over the atlas (and gives it a shareable URL).
function openSpecies(leaf) {
  hideTooltip();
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
  leafCircles.classed("faded", (d) => !matches(d.data.bird));
  clearSelected();
  hideTooltip();
  repack();
  // If the group in view lost all its matches, step out to the nearest group that kept some.
  while (!focus.value && focus.parent) focus = focus.parent;
  animateLayout();
  moveCamera();
  drawLabels();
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
    sel.filter((d) => !onScreen(d)).each(function (d) { d.drawn = [d.x, d.y, d.r]; put(this, d, d.drawn); });
  }
  const g = groupCircles.filter(onScreen);
  const l = leafCircles.filter(onScreen);
  showLevel();
  const at = (d, t) => [0, 1, 2].map((i) => d.drawn[i] + ([d.x, d.y, d.r][i] - d.drawn[i]) * t);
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
pills.forEach((p) => p.addEventListener("click", () => setFilter(p.dataset.filter)));

// ---------- guided jumps & chosen bird from cards.js ----------
let featuredSci = "Balaeniceps rex";
const jumpFeaturedBtn = document.getElementById("jump-featured");
function syncFeaturedButton() {
  if (!jumpFeaturedBtn) return;
  const leaf = bySci.get(featuredSci);
  jumpFeaturedBtn.textContent = leaf ? `Your bird: ${leaf.data.bird.name}` : "Your bird: Shoebill";
}
syncFeaturedButton();
window.addEventListener("feature-bird", (e) => {
  if (typeof e.detail === "string" && bySci.has(e.detail)) {
    featuredSci = e.detail;
    syncFeaturedButton();
  }
});
jumpFeaturedBtn?.addEventListener("click", () => {
  const leaf = bySci.get(featuredSci);
  if (!leaf) return;
  if (!leaf.parent.value) setFilter("all");
  if (focus === leaf.parent) {
    openSpecies(leaf);
  } else {
    zoom(leaf.parent);
    markSelected(leaf);
  }
});
document.querySelectorAll("[data-jump-family]").forEach((btn) => btn.addEventListener("click", () => {
  const famName = btn.dataset.jumpFamily;
  const filt = btn.dataset.jumpFilter || "all";
  if (filterKey !== filt) setFilter(filt);
  const fam = groups.find((g) => g.data.level === "family" && g.data.name === famName);
  if (fam && fam.value) zoom(fam);
}));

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

// ---------- URL state persistence (?trait=...&group=...) ----------
function syncUrl() {
  const params = new URLSearchParams(location.search);
  if (filterKey === "all") params.delete("trait");
  else params.set("trait", filterKey);
  if (focus === root) params.delete("group");
  else params.set("group", focus.data.name);
  const qs = params.toString();
  const next = location.pathname + (qs ? `?${qs}` : "") + location.hash;
  if (next !== location.pathname + location.search + location.hash) {
    history.replaceState(null, "", next);
  }
}

// ---------- start ----------
const initParams = new URLSearchParams(location.search);
const initTrait = initParams.get("trait");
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
showLevel();
zoomTo(view);
updateChrome();
drawNotes();
route();
