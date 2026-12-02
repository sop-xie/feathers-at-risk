import * as d3 from "https://cdn.jsdelivr.net/npm/d3@7.9.0/+esm";
import { ORDER_NAMES, FAMILY_NAMES } from "./names.js";
import { openProfile, closeProfile, profileOpen } from "./profile.js";

const SIZE = 800;
const MARGIN = 200;
const STATUS = {
  LC: { name: "Least concern", color: "#2fa283" },
  NT: { name: "Near threatened", color: "#e3dcbc" },
  VU: { name: "Vulnerable", color: "#f19d4c" },
  EN: { name: "Endangered", color: "#d9533f" },
  CR: { name: "Critically endangered", color: "#9b1b1b" },
  EW: { name: "Extinct in the wild", color: "#5c5c5c" },
  EX: { name: "Extinct", color: "#5c5c5c" },
};
const RANK = ["LC", "NT", "VU", "EN", "CR", "EW", "EX"];
const LIVING = ["LC", "NT", "VU", "EN", "CR"];
const THREATENED = new Set(["VU", "EN", "CR"]);
const GONE = new Set(["EW", "EX"]);
const calm = window.matchMedia("(prefers-reduced-motion: reduce)");
const dur = (ms) => (calm.matches ? 0 : ms);

const FILTERS = {
  all: { label: null, test: () => true },
  sea: { label: "seabirds", test: (b) => b.habitat === "Sea" },
  island: { label: "island-only breeders", test: (b) => b.island === 1 },
  heavy: { label: "birds over 1 kg", test: (b) => b.mass >= 1000 },
  flightless: { label: "flightless birds", test: (b) => b.flightless === 1 },
  clutch: { label: "birds laying 1–2 eggs", test: (b) => b.clutchMax != null && b.clutchMax <= 2 },
};

const CALLOUTS_ALL = [
  ["Passeriformes", (s, sh) => [
    ["Perching birds", true], [`are ${pct(sh)} of all species,`], [`but only ${pct(s.rate)} are threatened`]]],
  ["Psittaciformes", (s) => [["Parrots", true], [`about 1 in 4 threatened (${pct(s.rate)})`]]],
  ["Procellariiformes", (s) => [["Albatrosses & petrels", true], [`${pct(s.rate)} threatened`]]],
];

const CALLOUTS_ISLAND = [
  ["Gruiformes", (s) => [["Rails & cranes", true], [`${pct(s.rate)} of island breeders threatened`], ["Click to inspect Rallidae"]]],
  ["Procellariiformes", (s) => [["Albatrosses & petrels", true], [`${pct(s.rate)} threatened on islands`]]],
];

const pct = d3.format(".0%");
const num = d3.format(",");
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

function fmtMass(g) {
  if (g >= 1000) return `${d3.format(g >= 10000 ? ".0f" : ".1~f")(g / 1000)} kg`;
  return `${d3.format(g < 10 ? ".1~f" : ".0f")(g)} g`;
}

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
  .sort((a, b) => (a.data.bird && b.data.bird
    ? RANK.indexOf(b.data.bird.status) - RANK.indexOf(a.data.bird.status)
    : b.value - a.value));
const pack = d3.pack().size([SIZE, SIZE]).padding((n) => (n.depth === 0 ? 8 : n.depth === 1 ? 3 : 0.25));
pack(root);
root.each((n) => { n.drawn = [n.x, n.y, n.r]; });

const commonName = (n) =>
  n.data.level === "order" ? ORDER_NAMES[n.data.name] ?? n.data.name
    : n.data.level === "family" ? FAMILY_NAMES[n.data.name] ?? n.data.name
      : n.data.name;

let filterKey = "all";
let threatOnly = false;
const matches = (b) => FILTERS[filterKey].test(b);
const isLeafFaded = (b) => !matches(b) || (threatOnly && !THREATENED.has(b.status));

const stats = (node, useFilter = true) =>
  count(node.leaves().map((l) => l.data.bird).filter((b) => !useFilter || matches(b)));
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

const SHADE_MAX = 0.6;
// Uses the exact 5 IUCN species colors so group fills match the species dots inside when zooming in.
const SHADE_STOPS = [
  [0, STATUS.LC.color],
  [0.08, STATUS.LC.color],
  [0.2, STATUS.NT.color],
  [0.33, STATUS.VU.color],
  [0.46, STATUS.EN.color],
  [SHADE_MAX, STATUS.CR.color],
];
const shade = d3.scaleLinear(SHADE_STOPS.map((x) => x[0]), SHADE_STOPS.map((x) => x[1])).interpolate(d3.interpolateLab).clamp(true);
const shadeOf = (node) => { const s = stats(node); return s.living ? shade(s.rate) : "#c9c7c0"; };
const openFillOf = (node) => (node.data.level === "family" ? "#ffffff" : "#f7f7f5");
const openStrokeOf = (node) => d3.interpolateRgb("#ffffff", shadeOf(node))(0.6);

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

const leafCircles = world.append("g").selectAll("circle").data(leaves).join("circle")
  .attr("class", (d) => `leaf ${d.data.bird.status.toLowerCase()}${GONE.has(d.data.bird.status) ? " gone" : ""}`)
  .attr("cx", (d) => d.x).attr("cy", (d) => d.y)
  .attr("r", (d) => (GONE.has(d.data.bird.status) ? d.r * 0.72 : d.r))
  .attr("stroke-width", (d) => (GONE.has(d.data.bird.status) ? d.r * 0.56 : null))
  .attr("fill", (d) => (GONE.has(d.data.bird.status) ? "none" : STATUS[d.data.bird.status].color))
  .style("pointer-events", "all");

const hoverRing = world.append("circle").attr("class", "ring").style("display", "none");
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

const live = (d) => d.drawn[2] > 0 || d.r > 0;
function showLevel() {
  const path = new Set(focus.ancestors());
  groupCircles
    .style("display", (d) => (live(d) && path.has(d.parent) ? null : "none"))
    .classed("solid", (d) => !path.has(d))
    .style("fill", (d) => (!path.has(d.parent) ? null : path.has(d) ? openFillOf(d) : shadeOf(d)))
    .style("stroke", (d) => (!path.has(d.parent) ? null : path.has(d) ? openStrokeOf(d) : "#ffffff"));
  leafCircles.style("display", (d) => (live(d) && d.parent === focus ? null : "none"));
}

function drawLabels() {
  const k = SIZE / view[2];
  const kids = focus.children ?? [];
  const activeCallouts = focus === root && filterKey === "all" ? CALLOUTS_ALL
    : focus === root && filterKey === "island" ? CALLOUTS_ISLAND : [];
  const called = new Set(activeCallouts.map((c) => c[0]));
  const shown = kids.filter((d) => {
    if (called.has(d.data.name) || d.r === 0) return false;
    const width = commonName(d).length * 7;
    return d.r * k > 30 && width < d.r * k * 1.9;
  });
  const second = (d) => (d.data.bird
    ? STATUS[d.data.bird.status].name
    : `${pct(stats(d, filterKey !== "all").rate)} threatened`);
  labelLayer.selectAll("g.label")
    .data(shown, (d) => d.data.name)
    .join((enter) => {
      const g = enter.append("g").attr("class", "label");
      g.append("text").attr("class", "l1").attr("dy", "-0.2em");
      g.append("text").attr("class", "l2").attr("dy", "1.05em");
      return g;
    })
    .attr("transform", (d) => `translate(${toScreen(d.x, d.y)})`)
    .call((g) => g.select(".l1").text((d) => commonName(d)))
    .call((g) => g.select(".l2").text(second));
}

function drawNotes() {
  notesLayer.selectAll("*").remove();
  const callouts = focus === root && filterKey === "all" ? CALLOUTS_ALL
    : focus === root && filterKey === "island" ? CALLOUTS_ISLAND : null;
  if (!callouts) return;
  const [rx, ry] = toScreen(root.x, root.y);
  const k = SIZE / view[2];
  const R = root.r * k;
  const placed = [];
  for (const [orderName, lines] of callouts) {
    const node = groups.find((n) => n.data.name === orderName);
    if (!node || !node.r) continue;
    const [cx, cy] = toScreen(node.x, node.y);
    const dist = Math.hypot(cx - rx, cy - ry) || 1;
    const dx = (cx - rx) / dist;
    const dy = (cy - ry) / dist;
    const x0 = cx + dx * node.r * k;
    const y0 = cy + dy * node.r * k;
    const x1 = rx + dx * (R + 22);
    let y1 = ry + dy * (R + 22);
    const left = dx < 0;
    const text = lines(stats(node, filterKey !== "all"), share(node));
    const h = text.length * 16 + 12;
    for (const p of placed) {
      if (p.left === left && Math.abs(p.y - y1) < (p.h + h) / 2) {
        y1 = p.y + (y1 >= p.y ? 1 : -1) * (p.h + h) / 2;
      }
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
  notesLayer.attr("opacity", 0).transition().duration(dur(300)).attr("opacity", 1);
}

function zoom(target) {
  if (!target || target === focus || target.data.bird || !target.value) return;
  focus = target;
  clearSelected();
  showLevel();
  moveCamera();
  hideTooltip();
  updateChrome();
}

function moveCamera() {
  notesLayer.selectAll("*").remove();
  const end = [focus.x, focus.y, focus.r * 2.05];
  svg.transition().duration(dur(750)).tween("zoom", () => {
    const i = d3.interpolateZoom(view, end);
    return (t) => zoomTo(i(t));
  }).on("end", drawNotes);
}

const zoomOut = () => focus.parent && zoom(focus.parent);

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

const stage = document.querySelector(".stage");
const tooltip = document.getElementById("tooltip");

world.on("mousemove", (event) => {
  const d = d3.select(event.target).datum();
  const t = d && targetOf(d);
  if (!t || focus.ancestors().includes(t)) return hideTooltip();
  hoverRing.style("display", null).attr("cx", t.x).attr("cy", t.y).attr("r", t.r);
  tooltip.innerHTML = t.data.bird ? speciesTip(t.data.bird) : groupTip(t);
  tooltip.hidden = false;
  const box = stage.getBoundingClientRect();
  let x = event.clientX - box.left + 16;
  let y = event.clientY - box.top + 16;
  if (x + tooltip.offsetWidth > box.width) x = event.clientX - box.left - tooltip.offsetWidth - 16;
  if (y + tooltip.offsetHeight > box.height) y = event.clientY - box.top - tooltip.offsetHeight - 16;
  tooltip.style.left = `${Math.max(0, x)}px`;
  tooltip.style.top = `${Math.max(0, y)}px`;
});
world.on("mouseleave", hideTooltip);

function hideTooltip() {
  tooltip.hidden = true;
  hoverRing.style("display", "none");
}

const dot = (s) => `<span class="dot ${GONE.has(s) ? "ring" : s.toLowerCase()}" style="background:${STATUS[s].color}"></span>`;
const statusLine = (b) => `<span class="status">${dot(b.status)}${STATUS[b.status].name}${b.possiblyExtinct ? " (possibly extinct)" : ""}</span>`;

function speciesTip(b) {
  return `<div class="t-name">${esc(b.name)}</div>
    <div class="t-latin">${esc(b.sci)}</div>
    ${statusLine(b)}
    <div class="t-line">${fmtMass(b.mass)} · ${esc(b.habitat)}${b.island ? " · breeds only on islands" : ""}</div>
    <div class="t-hint">Click for full profile &amp; sighting map</div>`;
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
    const r = statsRest(node);
    if (f.living && r.living) {
      html += `<div class="t-line"><strong>${pct(f.rate)}</strong> of its ${FILTERS[filterKey].label} (${f.threat}/${f.living}) vs <strong>${pct(r.rate)}</strong> of the rest (${r.threat}/${r.living})</div>`;
    } else if (f.living) {
      html += `<div class="t-line"><strong>${pct(f.rate)}</strong> of its ${FILTERS[filterKey].label} (${f.threat} of ${f.living})</div>`;
    } else {
      html += `<div class="t-line">No ${FILTERS[filterKey].label}</div>`;
    }
  }
  return html + '<div class="t-hint">Click to zoom in</div>';
}

function markSelected(leaf) {
  selectedRing.style("display", null).attr("cx", leaf.x).attr("cy", leaf.y).attr("r", leaf.r);
}
function clearSelected() {
  selectedRing.style("display", "none");
}

const crumbs = document.getElementById("crumbs");
const resetBtn = document.getElementById("reset");
const readout = document.getElementById("readout");
const listEl = document.getElementById("species-list");
const listLabel = document.getElementById("species-list-label");
const listBody = document.getElementById("species-list-body");
const spotlightWrap = document.getElementById("spotlight-wrap");
const threatSwitch = document.getElementById("atlas-threat-only");

function applyLeafFading() {
  leafCircles.classed("faded", (d) => isLeafFaded(d.data.bird));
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
  spotlightWrap.hidden = focus.data.level !== "family";
  updateReadout();
  updateList();
}

resetBtn.addEventListener("click", () => zoom(root));
threatSwitch?.addEventListener("checkedchange", (e) => {
  threatOnly = Boolean(e.detail?.value);
  applyLeafFading();
  updateList();
});

document.addEventListener("keydown", (e) => {
  if (e.key !== "Escape") return;
  if (profileOpen()) leaveProfile();
  else if (document.activeElement?.closest("ui-combobox")) return;
  else zoomOut();
});

const bySci = new Map(leaves.map((l) => [l.data.bird.sci, l]));
const byFamily = new Map(groups.filter((g) => g.data.level === "family").map((g) => [g.data.name, g]));
const byOrder = new Map(groups.filter((g) => g.data.level === "order").map((g) => [g.data.name, g]));

function leaveProfile() {
  history.pushState(null, "", location.pathname + location.search);
  closeProfile();
}

function route() {
  const m = location.hash.match(/^#sp=(.+)$/);
  const leaf = m && bySci.get(decodeURIComponent(m[1]).replace(/_/g, " "));
  if (!leaf) return closeProfile();
  if (focus !== leaf.parent) {
    if (!leaf.parent.value) applyFilter("all");
    zoom(leaf.parent);
  }
  markSelected(leaf);
  const dotNode = leafCircles.filter((d) => d === leaf).node();
  const rect = dotNode ? dotNode.getBoundingClientRect() : { width: 0 };
  const relatives = leaf.parent.leaves().map((l) => l.data.bird);
  openProfile({
    bird: leaf.data.bird,
    relatives,
    familyName: commonName(leaf.parent),
    allRate: base.rate,
    from: rect.width ? [rect.x + rect.width / 2, rect.y + rect.height / 2] : null,
    onSelect: (sci) => {
      const next = bySci.get(sci);
      if (next) openSpecies(next);
    },
  }, leaveProfile);
}

function openSpecies(leaf) {
  hideTooltip();
  location.hash = `sp=${encodeURIComponent(leaf.data.bird.sci.replace(/ /g, "_"))}`;
}
window.addEventListener("hashchange", route);

function compare(rate, ref, refLabel) {
  if (!ref) return `while none of ${refLabel} are`;
  const ratio = rate / ref;
  if (ratio >= 1.9 && ratio < 2.15) return `about twice the rate for ${refLabel} (${pct(ref)})`;
  if (ratio >= 1.25) return `${d3.format(".1f")(ratio)}× the rate for ${refLabel} (${pct(ref)})`;
  if (ratio <= 0.8) return `below the ${pct(ref)} rate for ${refLabel}`;
  return `close to the ${pct(ref)} rate for ${refLabel}`;
}

const compareBox = document.getElementById("compare");

function updateReadout() {
  const label = FILTERS[filterKey].label;
  const name = esc(commonName(focus));
  const whole = stats(focus, false);
  compareBox.classList.add("empty");
  compareBox.setAttribute("aria-hidden", "true");
  let html;
  if (!label) {
    html = focus === root
      ? `<strong>${num(whole.threat)}</strong> of ${num(whole.living)} living species, or <strong>${pct(whole.rate)}</strong>, are threatened with extinction. Another ${whole.gone} are already extinct or survive only in captivity.`
      : `In <strong>${name}</strong>, <strong>${pct(whole.rate)}</strong> of species are threatened (${num(whole.threat)} of ${num(whole.living)}), ${compare(whole.rate, base.rate, "all birds")}.`;
  } else {
    const f = stats(focus);
    const r = statsRest(focus);
    const others = focus === root ? "all other birds" : "the rest of the family";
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

function drawCompare(f, r, label, others) {
  const bar = (text, s, cls) => `<div class="cmp-row ${cls}"><span class="cmp-lab">${text}</span>
    <span class="cmp-track"><span class="cmp-fill" style="width:${s.rate * 100}%"></span></span><span class="cmp-val">${pct(s.rate)}</span></div>`;
  const where = focus === root ? "" : ` in ${esc(commonName(focus).toLowerCase())}`;
  compareBox.innerHTML = `<div class="cmp-title">Share threatened${where}</div>`
    + bar(label[0].toUpperCase() + label.slice(1), f, "on") + bar(others[0].toUpperCase() + others.slice(1), r, "");
  compareBox.classList.remove("empty");
  compareBox.removeAttribute("aria-hidden");
}

function updateList() {
  if (focus.data.level !== "family") {
    listEl.hidden = true;
    if ("open" in listEl) listEl.open = false;
    return;
  }
  const species = focus.leaves().map((l) => l.data.bird);
  listEl.hidden = false;
  listLabel.textContent = `List all ${species.length} species of ${commonName(focus).toLowerCase()}, by status`;
  listBody.innerHTML = [...RANK].reverse().map((s) => {
    const group = species.filter((b) => b.status === s);
    if (!group.length) return "";
    return `<h4>${STATUS[s].name} (${group.length})</h4><ul>${group.map((b) =>
      `<li><button type="button" class="species-btn${isLeafFaded(b) ? " dimmed" : ""}" data-sci="${esc(b.sci)}">${dot(s)}<span>${esc(b.name)}${b.possiblyExtinct ? " (possibly extinct)" : ""}</span></button></li>`).join("")}</ul>`;
  }).join("");
}

listBody.addEventListener("click", (e) => {
  const btn = e.target.closest("button[data-sci]");
  if (!btn) return;
  const leaf = bySci.get(btn.dataset.sci);
  if (leaf) openSpecies(leaf);
});

const filterControl = document.getElementById("atlas-filter");

function setFilter(key) {
  if (!FILTERS[key] || key === filterKey) return;
  filterKey = key;
  applyLeafFading();
  document.getElementById("shade-title").textContent = key === "all"
    ? SHADE_TITLE : `Orders & families: share of their ${FILTERS[key].label} threatened`;
  clearSelected();
  hideTooltip();
  repack();
  while (!focus.value && focus.parent) focus = focus.parent;
  animateLayout();
  moveCamera();
  updateChrome();
}

function applyFilter(key) {
  if (!FILTERS[key]) return;
  if (filterControl) filterControl.value = key;
  setFilter(key);
}

filterControl?.addEventListener("valuechange", (e) => {
  const next = e.detail?.value;
  if (next && FILTERS[next]) setFilter(next);
});

function repack() {
  const kept = new Set(leaves.filter((l) => matches(l.data.bird)).map((l) => l.parent));
  root.sum((d) => (d.bird ? 1 : 0));
  root.each((n) => { if (n.data.level === "family" && !kept.has(n)) n.each((m) => { m.value = 0; }); });
  root.eachAfter((n) => { if (n.children) n.value = d3.sum(n.children, (c) => c.value); });
  const parents = root.descendants().filter((n) => n.children);
  parents.forEach((n) => { n.allKids = n.children; n.children = n.children.filter((c) => c.value > 0); });
  pack(root);
  parents.forEach((n) => { n.children = n.allKids; });
  root.each((n) => { if (!n.value) { n.x = n.parent.x; n.y = n.parent.y; n.r = 0; } });
}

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
  world.transition("layout").duration(dur(750)).ease(d3.easeCubicInOut)
    .tween("layout", () => draw)
    .on("end", () => settle(1))
    .on("interrupt", () => settle(lastT));
}

const searchBox = document.getElementById("atlas-search");
const searchList = document.getElementById("atlas-search-list");
const searchEmpty = document.getElementById("atlas-search-empty");

const searchIndex = [
  ...groups.filter((g) => g.data.level === "family").map((g) => {
    const s = stats(g, false);
    const cn = commonName(g);
    return {
      value: `family:${g.data.name}`,
      label: cn,
      sub: `${g.data.name} · Family · ${pct(s.rate)} threatened`,
      search: `${cn} ${g.data.name}`.toLowerCase(),
      kind: "family",
      status: null,
      rank: 0,
    };
  }),
  ...groups.filter((g) => g.data.level === "order").map((g) => {
    const s = stats(g, false);
    const cn = commonName(g);
    return {
      value: `order:${g.data.name}`,
      label: cn,
      sub: `${g.data.name} · Order · ${pct(s.rate)} threatened`,
      search: `${cn} ${g.data.name}`.toLowerCase(),
      kind: "order",
      status: null,
      rank: 1,
    };
  }),
  ...leaves.map((l) => {
    const b = l.data.bird;
    const fam = FAMILY_NAMES[b.family] ?? b.family;
    return {
      value: `species:${b.sci}`,
      label: b.name,
      sub: `${b.sci} · ${fam}`,
      search: `${b.name} ${b.sci} ${fam}`.toLowerCase(),
      kind: "species",
      status: b.status,
      rank: 2,
    };
  }),
];

const CURATED_SEARCH = [
  "species:Strigops habroptila",
  "family:Rallidae",
  "family:Diomedeidae",
  "family:Spheniscidae",
  "family:Psittacidae",
  "species:Diomedea exulans",
  "species:Gymnogyps californianus",
  "species:Aptenodytes forsteri",
].map((v) => searchIndex.find((x) => x.value === v)).filter(Boolean);

function renderSearchItems(rawQuery) {
  const q = (rawQuery ?? "").trim().toLowerCase();
  let hits;
  if (!q) {
    hits = CURATED_SEARCH;
  } else {
    const prefix = [];
    const mid = [];
    for (const item of searchIndex) {
      const idx = item.search.indexOf(q);
      if (idx === -1) continue;
      if (idx === 0 || item.label.toLowerCase().startsWith(q)) prefix.push(item);
      else mid.push(item);
      if (prefix.length >= 14) break;
    }
    prefix.sort((a, b) => a.rank - b.rank || a.label.localeCompare(b.label));
    mid.sort((a, b) => a.rank - b.rank || a.label.localeCompare(b.label));
    hits = [...prefix, ...mid].slice(0, 14);
  }
  searchEmpty.hidden = hits.length > 0;
  searchList.innerHTML = hits.map((it) => `
    <ui-combobox-item value="${esc(it.value)}" label="${esc(it.label)}">
      <span class="cb-row">
        ${it.status ? dot(it.status) : `<span class="cb-tag">${it.kind === "family" ? "FAM" : "ORD"}</span>`}
        <span class="cb-text">
          <span class="cb-label">${esc(it.label)}</span>
          <span class="cb-sub">${esc(it.sub)}</span>
        </span>
      </span>
    </ui-combobox-item>
  `).join("");
}

if (searchBox && searchList) {
  renderSearchItems("");
  searchBox.addEventListener("querychange", (e) => renderSearchItems(e.detail?.value ?? ""));
  searchBox.addEventListener("valuechange", (e) => {
    const val = e.detail?.value;
    if (!val) return;
    if (val.startsWith("species:")) {
      const leaf = bySci.get(val.slice(8));
      if (leaf) {
        if (!leaf.parent.value) applyFilter("all");
        zoom(leaf.parent);
        openSpecies(leaf);
      }
    } else if (val.startsWith("family:")) {
      const fam = byFamily.get(val.slice(7));
      if (fam) {
        if (!fam.value) applyFilter("all");
        zoom(fam);
      }
    } else if (val.startsWith("order:")) {
      const ord = byOrder.get(val.slice(6));
      if (ord) {
        if (!ord.value) applyFilter("all");
        zoom(ord);
      }
    }
  });
}

document.querySelectorAll("[data-open-species]").forEach((btn) => {
  btn.addEventListener("click", () => {
    const leaf = bySci.get(btn.dataset.openSpecies);
    if (leaf) openSpecies(leaf);
  });
});

document.getElementById("try-rails")?.addEventListener("click", () => {
  applyFilter("island");
  document.getElementById("atlas-figure")?.scrollIntoView({ behavior: calm.matches ? "auto" : "smooth" });
  zoom(byFamily.get("Rallidae"));
});

document.getElementById("try-albatross")?.addEventListener("click", () => {
  applyFilter("sea");
  document.getElementById("atlas-figure")?.scrollIntoView({ behavior: calm.matches ? "auto" : "smooth" });
  zoom(byFamily.get("Diomedeidae"));
});

document.getElementById("try-heavy")?.addEventListener("click", () => {
  applyFilter("heavy");
  zoom(root);
  document.getElementById("atlas-figure")?.scrollIntoView({ behavior: calm.matches ? "auto" : "smooth" });
});

const SHADE_TITLE = "Orders & families: share of species threatened";
const item = (s, label = STATUS[s].name) => `<span class="item">${dot(s)}${label}</span>`;
const at = (v) => `${(v / SHADE_MAX) * 100}%`;
const ticks = [[0, "0%"], [base.rate, `│ ${pct(base.rate)}, all birds`], [SHADE_MAX, `${pct(SHADE_MAX)}+`]];
document.getElementById("legend").innerHTML = `
  <div class="key">
    <span class="key-title" id="shade-title">${SHADE_TITLE}</span>
    <span class="ramp" style="background:linear-gradient(90deg, ${SHADE_STOPS.map(([v, c]) => `${c} ${at(v)}`).join(", ")})"></span>
    <span class="ramp-ticks">${ticks.map(([v, t]) => `<span style="left:${at(v)}">${t}</span>`).join("")}</span>
  </div>
  <div class="key">
    <span class="key-title">Species, once you open a family: Red List status</span>
    <span class="key-items">${item("LC")}${item("NT")}<span class="group"><span class="group-label">Threatened</span><span class="group-items">${item("VU")}${item("EN")}${item("CR")}</span></span>${item("EX", "Extinct")}</span>
  </div>`;

showLevel();
zoomTo(view);
updateChrome();
drawNotes();
route();
