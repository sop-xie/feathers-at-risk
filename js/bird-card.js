// One bird card: the trading card the deck deals (cards.js), on its own so the atlas can show
// them too. Styled by css/cards.css (".bird-card").
// WORK IN PROGRESS: only atlas.html uses this so far. The card code in cards.js is the same;
// when the atlas is merged, cards.js should import makeCard etc. from here instead.
//
// A bird: { sci, name, status, mass (g), familyName, alone (only species in its family),
//           habitat, diet, eggs: [fewest, most] or null, island (1/0), flightless (1/0),
//           beak (mm), range (km²) }
import * as d3 from "https://cdn.jsdelivr.net/npm/d3@7.9.0/+esm";
import { findPhoto } from "./profile.js";

export const FAVOURITE = "Balaeniceps rex";
// Our own photos, used instead of Wikipedia's. focus: which part stays in frame when the
// photo is cropped to fill the card's picture. A missing file falls back to Wikipedia.
const LOCAL_PHOTOS = {
  [FAVOURITE]: {
    src: "assets/shoebill.jpg?v=3", focus: "50% 0%", // its head is at the top
    credit: 'Photo: <a href="https://commons.wikimedia.org/wiki/File:Balaeniceps_rex_qtl2.jpg" target="_blank" rel="noopener">Quartl</a>, CC BY-SA 3.0',
  },
  "Aegithalos caudatus": { src: "assets/long-tailed-tit.jpeg", focus: "50% 45%", credit: "" }, // TODO: credit the photographer
};
export const STATUS_NAMES = { LC: "Least concern", NT: "Near threatened", VU: "Vulnerable", EN: "Endangered", CR: "Critically endangered", EW: "Extinct in the wild", EX: "Extinct" };
const RARITY = { LC: "Common", NT: "Uncommon", VU: "Rare", EN: "Super rare", CR: "Ultra rare", EW: "Lost", EX: "Lost" }; // the rarer the bird, the rarer the card
const HP = { LC: 100, NT: 85, VU: 70, EN: 50, CR: 30, EW: 0, EX: 0 }; // the status as hit points
// 8 x 8 pixel icons ("#" = a pixel), drawn in the card's ink. Habitats share icons by look.
const ICONS = {
  LC: ["..####..", ".######.", "########", "########", "########", "########", ".######.", "..####.."], // rarity marks, one per status
  NT: ["...##...", "..####..", ".######.", "########", "########", ".######.", "..####..", "...##..."],
  VU: ["...##...", "...##...", "########", ".######.", "..####..", ".######.", ".##..##.", "##....##"],
  EN: ["...##...", "...##...", "..####..", "########", "########", "..####..", "...##...", "...##..."],
  CR: ["#..##..#", "##.##.##", "########", "########", "########", ".######.", "........", "########"],
  EX: ["##....##", ".##..##.", "..####..", "...##...", "..####..", ".##..##.", "##....##", "........"],
  weight: ["....kkkk....", "...k....k...", "...k....k...", "..kkkkkkkk..", ".kSSSSSSSSk.", "kSswSSSSSSSk", "kSsSSSSSSSSk", "kSSSSSSSSSSk", "kSSSSSSSSSSk", ".kSSSSSSSSk.", "..kkkkkkkk..", "............"],
  tree: ["....kkkk....", "..kkgglgkk..", ".kggllgggk..", ".kgllggggkk.", "kgggggggggk.", "kgggglggggk.", ".kgggggggk..", "..kkktkkk...", "....ktk.....", "....ktk.....", "...kttk.....", "..llllllll.."],
  bush: ["............", "............", "...kkk.kkk..", "..kgllkglgk.", ".kglggggggk.", "kggggpgggglk", "kgpgggggpggk", "kggggggggggk", ".kggggggggk.", "..kkkkkkkk..", "...t....t...", ".llllllllll."],
  grass: [".........yy.", "........yyyy", ".........yy.", "............", "..l.....l...", "..l..l..l.l.", ".gl..l.gl.l.", ".gl.gl.gl.lg", "lgllglgglglg", "gggggggggggg", "ssssssssssss", "SSSSSSSSSSSS"],
  reeds: ["..t......t..", "..t...t..t..", "..g...t..g..", "..g...g..g..", ".gg..gg..gg.", ".g...g...g..", "bbgbbgbbbgbb", "bcbbbbbcbbbb", "bbbbcbbbbbcb", "bbbbbbbbbbbb", "bbcbbbbbcbbb", "............"],
  waves: ["........yy..", ".......yyyy.", "........yy..", "............", "..ww.....ww.", ".wccw...wccw", "wcbbcw.wcbbc", "cbbbbcwcbbbb", "bbbbbbcbbbbb", "bbcbbbbbbcbb", "bbbbbbbbbbbb", "bbbbbcbbbbbb"],
  rock: ["............", "....kk......", "...ksSk.....", "..ksssSk....", "..kssssSkk..", ".ksswsssSSk.", ".kswssssssSk", "ksssssssssSk", "kssssSsssssk", "kkkkkkkkkkkk", "............", "............"],
  cactus: [".....kk...yy", "....kglk..yy", "....kglk....", ".kk.kggk.kk.", "kgk.kglk.kgk", "kgkkkggkkkgk", ".kggggggggk.", "..kkkglkkk..", "....kggk....", "....kglk....", "ssssssssssss", "sSsssSsssSss"],
  egg: ["..kk..", ".kwok.", "kwoook", "kooook", "koooek", "kooeek", ".keek.", "..kk.."],
  house: [".....kk.....", "....krrk....", "...krrrrk...", "..krrrrrrk..", ".krrrrrrrrk.", "kkkkkkkkkkkk", ".kssssssssk.", ".ksccssccsk.", ".ksccssccsk.", ".ksssttsssk.", ".ksssttsssk.", "llllllllllll"],
  // the detail card's extra rows
  food: ["............", "....kk......", "...kssk.....", "..ksSssk....", "..kssssk....", "...kssk.....", "....kk..kk..", "........kssk", ".......ksSsk", ".......kssk.", "........kk..", "............"],
  beak: ["............", "............", "...kkkk.....", "..kSSSSk....", ".kSSwkSSk...", ".kSSkkSSkyy.", ".kSSSSSSyyyy", ".kSSSSSSkyy.", "..kSSSSk....", "...kkkk.....", "............", "............"],
  feather: ["..........kk", ".........kwk", "........kwwk", ".......kwwk.", "......kwwwk.", ".....kwwwk..", "....kwwwk...", "...kwwwk....", "..kwwk......", ".kkk........", "kk..........", "k..........."],
  globe: ["....kkkk....", "..kkbbbbkk..", ".kbbgglbbbk.", ".kbgglgbbbk.", "kbbbglbbgbbk", "kbbbbbbgglbk", "kbbbbbbgggbk", "kbgbbbbbgbbk", ".kgglbbbbbk.", ".kbggbbbbbk.", "..kkbbbbkk..", "....kkkk...."],
  island: ["............", "..........yy", "..........yy", ".....gg.....", "....gllg....", "...gllllg...", "..ssssssss..", "wbbsssssssbw", "bbbbbbbbbbbb", "bbcbbbbbcbbb", "bbbbbbbbbbbb", "bbbbbcbbbbbb"],
};
ICONS.EW = ICONS.EX;
const HABITAT_ICON = { Forest: "tree", Woodland: "tree", Bamboo: "tree", Shrub: "bush", Grassland: "grass", Savanna: "grass", Plains: "grass",
  Wetland: "reeds", Riparian: "reeds", Coastal: "waves", Sea: "waves", Rocky: "rock", Desert: "cactus", Artificial: "house" };
const PAL = { k: "var(--ink-2)", g: "#5d8e52", l: "#9cc47e", t: "#7a5a36", b: "#3f78b5", c: "#a9d3f0", s: "#c9ad7c", S: "#8a7250", y: "#e8b84a", w: "#ffffff", r: "#c8553d", p: "#f6a6b2", o: "#fbf5da", e: "#ddd0a0" };
const icon = (name, cls = "stat-icon") => { // "#" takes the CSS fill; other letters are colours from PAL
  const rows = ICONS[name]; if (!rows) return "";
  const paths = {};
  rows.forEach((r, y) => [...r].forEach((ch, x) => { if (ch !== ".") paths[ch] = (paths[ch] || "") + `M${x} ${y}h1v1h-1z`; }));
  return `<svg class="${cls}" viewBox="0 0 ${rows[0].length} ${rows.length}" aria-hidden="true" shape-rendering="crispEdges">${
    Object.entries(paths).map(([ch, d]) => `<path d="${d}"${ch === "#" ? "" : ` style="fill:${PAL[ch]}"`}/>`).join("")}</svg>`; };
const EGG = icon("egg", "egg-art");
const MAX_EGGS = 16; // a card shows at most this many eggs, then a "+"
const PHOTO_MAX = 800; // photos are kept at most this many pixels across

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const fmtMass = (g) => (g >= 1000 ? `${d3.format(".1~f")(g / 1000)} kg` : `${d3.format(g < 10 ? ".1~f" : ".0f")(g)} g`);
const fmtNum = d3.format(",");
const $ = (sel, root = document) => root.querySelector(sel);
// The CSS colour token for a status (extinct in the wild shares extinct's grey).
export const statusVar = (s) => `var(--${s === "EW" ? "ex" : s.toLowerCase()})`;

// ---------- photos ----------
// Each species' photo (at most PHOTO_MAX across), with its credit:
// { small, credit, focus, sources (URLs of bigger copies for the photo viewer, best first) }
// or null. Fetched once per species.
const photos = new Map();
export const photoAsked = (sci) => photos.has(sci); // already fetched (or fetching)?
export function photoOf(b) {
  if (!photos.has(b.sci)) {
    photos.set(b.sci, (async () => {
      const load = async (src) => { const img = new Image(); img.src = src; await img.decode(); return img; };
      const local = LOCAL_PHOTOS[b.sci];
      let img = local && await load(local.src).catch(() => null);
      let credit = local?.credit ?? "";
      const focus = img ? local.focus : null;
      let sources = img ? [local.src] : []; // URLs for the photo viewer, best first
      if (!img) {
        const { photo } = await findPhoto(b.sci);
        if (!photo) return null;
        const m = photo.meta;
        const artist = new DOMParser().parseFromString(m.Artist?.value ?? "Unknown", "text/html").body.textContent.trim();
        const file = `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(photo.name.replace(/ /g, "_"))}`;
        credit = `Photo: ${esc(artist)}, ${esc(m.LicenseShortName?.value ?? "see file")}, via <a href="${esc(file)}" target="_blank" rel="noopener">Wikimedia Commons</a>`;
        img = await load(photo.src);
        // For the photo viewer: the same Commons file 1280px wide, else the original (when it's
        // smaller than that, Commons won't scale up), else the card's own copy.
        sources = /\/thumb\//.test(photo.src)
          ? [photo.src.replace(/\/\d+px-([^/]+)$/, "/1280px-$1"), photo.src.replace("/thumb/", "/").replace(/\/[^/]+$/, ""), photo.src]
          : [photo.src];
      }
      const w = Math.min(PHOTO_MAX, img.naturalWidth);
      const h = Math.round((w * img.naturalHeight) / img.naturalWidth);
      const small = Object.assign(document.createElement("canvas"), { width: w, height: h });
      small.getContext("2d").drawImage(img, 0, 0, w, h);
      return { small, credit, focus, sources };
    })().catch(() => null));
  }
  return photos.get(b.sci);
}
// Paint a card's picture once its photo is in.
export async function paintCard(card, b) {
  const art = $(".card-art", card);
  const p = await photoOf(b);
  if (card.dataset.sci !== b.sci) return; // the card was filled with another bird meanwhile
  if (!p) { art.classList.add("none"); return; }
  // The whole photo, so the bird is never cut off, over a blurred copy that fills the
  // frame around it. Our own photos are cropped to fill instead, keeping their focus in frame.
  art.querySelectorAll("canvas").forEach((c) => {
    c.width = p.small.width;
    c.height = p.small.height;
    const g = c.getContext("2d");
    // Blur the backdrop once here, not with a CSS filter the browser redoes whenever the card moves.
    if (c.classList.contains("backdrop") && "filter" in g) { g.filter = `blur(${Math.round(c.width * 0.02)}px) saturate(.8)`; art.classList.add("baked"); }
    g.drawImage(p.small, 0, 0);
  });
  art.classList.toggle("cover", !!p.focus);
  art.style.setProperty("--focus", p.focus ?? "50% 50%");
  art.classList.add("ready");
}

// ---------- one card ----------
// extra: more classes. "detail" (the atlas's pop-up) adds diet, where it breeds, beak length,
// flightless and range size, and makes the card a little longer (css/atlas.css).
export function makeCard(b, extra = "", { photo = true } = {}) {
  const card = document.createElement("div");
  card.className = `bird-card ${extra}`;
  fillCard(card, b, { photo });
  return card;
}
// Fill (or refill) a card with a bird. photo: false leaves the picture for paintCard later.
export function fillCard(card, b, { photo = true } = {}) {
  card.dataset.sci = b.sci;
  card.dataset.rarity = b.status; // sets its foil (cards.css)
  card.style.setProperty("--status", statusVar(b.status));
  card.style.setProperty("--name-len", Math.max(10, b.name.length));
  const type = b.alone ? "The only one in its family" : `${b.familyName ?? "Unknown"} family`;
  card.style.setProperty("--type-len", Math.max(22, type.length));
  const isDetail = card.classList.contains("detail");
  const detail = isDetail ? `
          <div>${icon("food")}<dt>Diet</dt><dd>${esc(b.diet || "?")}</dd></div>
          <div>${icon("island")}<dt>Breeds on</dt><dd>${b.island ? "Islands only" : "Mainland"}</dd></div>
          <div>${icon("beak")}<dt>Beak length</dt><dd>${Number.isFinite(b.beak) && b.beak > 0 ? `${b.beak} mm` : "?"}</dd></div>
          <div>${icon("feather")}<dt>Flightless</dt><dd>${b.flightless ? "Yes" : "No"}</dd></div>` : "";
  const rangeRow = isDetail ? `
          <div class="wide-row">${icon("globe")}<dt>Range size</dt><dd>${Number.isFinite(b.range) && b.range > 0 ? `${fmtNum(Math.round(b.range))} km²` : "?"}</dd></div>` : "";
  card.innerHTML = `
    <div class="card-float"><div class="card-spin">
      <div class="card-face front">
        <div class="card-art"><canvas class="backdrop"></canvas><canvas class="main"></canvas><span class="card-none">No photo found</span></div>
        <div class="card-top"><span class="card-name">${esc(b.name)}</span>${hp(b.status)}</div>
        <div class="card-type">${esc(type)}</div>
        <dl class="card-stats">
          <div class="status-row">${icon(b.status)}<dt>${RARITY[b.status]}</dt><dd>${STATUS_NAMES[b.status]}</dd></div>
          <div>${icon("weight")}<dt>Weight</dt><dd>${b.mass > 0 ? fmtMass(b.mass) : "?"}</dd></div>
          <div>${icon(HABITAT_ICON[b.habitat])}<dt>Habitat</dt><dd>${esc(b.habitat || "?")}</dd></div>${detail}
          <div class="eggs-row"><dt>Eggs</dt><dd>${eggs(b.eggs)}</dd></div>${rangeRow}
        </dl>
        <p class="card-latin">${esc(b.sci)}</p>
        <div class="card-shine"></div>
      </div>
      <div class="card-face back"><span>Feathers<br>at Risk</span></div>
    </div></div>`;
  if (photo) paintCard(card, b);
}
// Status as hit points: 100 for least concern, down to 30 for critically endangered (0 if extinct).
function hp(status) {
  const label = `${STATUS_NAMES[status]}: ${HP[status]} HP`;
  return `<span class="card-hp" role="img" aria-label="${label}" title="${label}"><small>HP</small>${HP[status]}</span>`;
}
// Clutch size as a row of little pixel eggs: the usual number solid, the rest of the range faded.
function eggs(range) {
  if (!range) return "?";
  const [lo, hi] = range;
  const shown = Math.min(hi, MAX_EGGS);
  const label = lo === hi ? `${lo} egg${lo > 1 ? "s" : ""}` : `${lo} to ${hi} eggs`;
  return `<span class="eggs${shown > 10 ? " many" : ""}" role="img" aria-label="${label}" title="${label}">${
    Array.from({ length: shown }, (_, k) => `<i class="egg${k >= lo ? " maybe" : ""}">${EGG}</i>`).join("")
  }${hi > MAX_EGGS ? "<b>+</b>" : ""}</span>`;
}
// The family line stays on one line: shrink it if this font runs wide (CSS: --fit).
// Call it once the card is on the page (it measures).
export function fitType(card) {
  const el = $(".card-type", card);
  if (!el?.clientWidth) return;
  el.style.removeProperty("--fit");
  const over = el.scrollWidth / el.clientWidth;
  if (over > 1) el.style.setProperty("--fit", (0.97 / over).toFixed(3));
}
