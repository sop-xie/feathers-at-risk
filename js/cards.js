// The bird cards at the start of the story (index.html). Three parts:
//   1. Scrolling from the title page spins its shoebill picture into a big card
//      ("Here's our favourite bird"). Scrolling on, the card flips into the middle of
//      a hand of five, and the other four are dealt out from behind it.
//   2. The hand: hovering a card names it; clicking it opens the card as an "item
//      acquired" screen, to confirm or go back. "More birds please" deals five more.
//   3. Confirming tells story.js to follow that bird (a "feature-bird" event). Scrolling on
//      to the story, the picked card shrinks into that bird's dot, and the crowd joins it.
// Everything in part 1 follows the scroll position, so scrolling back up plays it backwards.
import * as d3 from "https://cdn.jsdelivr.net/npm/d3@7.9.0/+esm";
import { birdRows } from "./data.js";
import { FAMILY_NAMES } from "./names.js";
import { findPhoto } from "./profile.js";

const FAVOURITE = "Balaeniceps rex";
// Our own photos, used instead of Wikipedia's. focus: which part stays in frame when the
// photo is cropped to fill the card's picture. A missing file falls back to Wikipedia.
const LOCAL_PHOTOS = {
  [FAVOURITE]: {
    src: "assets/shoebill.jpg?v=3", focus: "50% 0%", // its head is at the top
    credit: 'Photo: <a href="https://commons.wikimedia.org/wiki/File:Balaeniceps_rex_qtl2.jpg" target="_blank" rel="noopener">Quartl</a>, CC BY-SA 3.0',
  },
  "Aegithalos caudatus": { src: "assets/long-tailed-tit.jpeg", focus: "50% 45%", credit: "" }, // TODO: credit the photographer
};
// Every hand is drawn at random from these, POOL and AT_RISK (our favourite sits in the middle of
// the first); once they run out, any living species at random. Hands lean toward threatened
// birds on purpose: see THREATENED_PER_HAND.
const FIRST = ["Aegithalos caudatus", "Pygoscelis adeliae", FAVOURITE, "Pelecanus occidentalis", "Cacatua galerita"];
const POOL = [
  "Strigops habroptila", "Fratercula arctica", "Ara macao", "Gymnogyps californianus", "Aptenodytes forsteri",
  "Phoenicopterus roseus", "Bubo scandiacus", "Archilochus colubris", "Pithecophaga jefferyi", "Ramphastos toco",
  "Spheniscus demersus", "Struthio camelus", "Erithacus rubecula", "Grus americana", "Pavo cristatus",
  "Haliaeetus leucocephalus", "Nestor notabilis", "Alcedo atthis", "Casuarius casuarius", "Harpia harpyja",
  "Cardinalis cardinalis", "Buceros bicornis", "Leucopsar rothschildi", "Cyanocitta cristata", "Psittacus erithacus",
  "Apteryx mantelli", "Rhynochetos jubatus", "Aix galericulata", "Upupa epops", "Menura novaehollandiae",
  "Paradisaea raggiana", "Anodorhynchus hyacinthinus", "Sagittarius serpentarius", "Sula nebouxii", "Opisthocomus hoazin",
  "Pharomachrus mocinno", "Goura victoria", "Didunculus strigirostris", "Tyto alba", "Falco peregrinus",
  "Eudyptes chrysocome", "Fregata magnificens", "Corvus corax", "Cygnus olor", "Bucorvus leadbeateri",
];
// More well-known threatened birds (Vulnerable, Endangered or Critically Endangered), so the
// threatened share of each hand lasts through many "more birds please".
const AT_RISK = [
  "Calidris pygmaea", "Geronticus eremita", "Haliaeetus pelagicus", "Rhinoplax vigil", "Himantopus novaezelandiae",
  "Porphyrio hochstetteri", "Grus japonensis", "Vanellus gregarius", "Cacatua haematuropygia", "Megadyptes antipodes",
  "Neophron percnopterus", "Gyps rueppelli", "Ara glaucogularis", "Anodorhynchus leari", "Ardeotis nigriceps",
  "Hydrornis gurneyi", "Falco punctatus", "Nesoenas mayeri", "Podiceps gallardoi", "Leucogeranus leucogeranus",
  "Diomedea exulans", "Spheniscus mendiculus", "Amazona vittata", "Torgos tracheliotos", "Balearica regulorum",
  "Platalea minor", "Nipponia nippon", "Lathamus discolor", "Anthochaera phrygia", "Aratinga solstitialis",
];
// Only about 1 in 8 bird species is threatened, but each hand of five shows this many, so
// readers meet the birds the story is about. Among them, the worse off come up more often.
const THREATENED_PER_HAND = 3;
const RISK_WEIGHT = { VU: 1, EN: 1.5, CR: 2 };
const RARITY = { LC: "Common", NT: "Uncommon", VU: "Rare", EN: "Super rare", CR: "Ultra rare" }; // the rarer the bird, the rarer the card
const HP = { LC: 100, NT: 85, VU: 70, EN: 50, CR: 30 }; // the status as hit points
// 8 x 8 pixel icons ("#" = a pixel), drawn in the card's ink. Habitats share icons by look.
const ICONS = {
  LC: ["..####..", ".######.", "########", "########", "########", "########", ".######.", "..####.."], // rarity marks, one per status
  NT: ["...##...", "..####..", ".######.", "########", "########", ".######.", "..####..", "...##..."],
  VU: ["...##...", "...##...", "########", ".######.", "..####..", ".######.", ".##..##.", "##....##"],
  EN: ["...##...", "...##...", "..####..", "########", "########", "..####..", "...##...", "...##..."],
  CR: ["#..##..#", "##.##.##", "########", "########", "########", ".######.", "........", "########"],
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
};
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
const STATUS_NAMES = { LC: "Least concern", NT: "Near threatened", VU: "Vulnerable", EN: "Endangered", CR: "Critically endangered" };
const MAX_EGGS = 16; // a card shows at most this many eggs, then a "+"
const PHOTO_MAX = 800; // photos are kept at most this many pixels across

const calm = window.matchMedia("(prefers-reduced-motion: reduce)");
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const fmtMass = (g) => (g >= 1000 ? `${d3.format(".1~f")(g / 1000)} kg` : `${d3.format(g < 10 ? ".1~f" : ".0f")(g)} g`);
const clamp01 = (t) => Math.min(1, Math.max(0, t));
const ease = d3.easeCubicInOut;
const mix = (a, b, t) => a + (b - a) * t;
const mixRect = (a, b, t) => ({ left: mix(a.left, b.left, t), top: mix(a.top, b.top, t), width: mix(a.width, b.width, t), height: mix(a.height, b.height, t) });
const $ = (sel, root = document) => root.querySelector(sel);

const deck = $(".deck");
if (deck) start();

async function start() {
  const rows = await birdRows;
  const familySize = d3.rollup(rows, (v) => v.length, (d) => d.family);
  const living = rows.filter((d) => d.status in STATUS_NAMES);
  const bySci = new Map(living.map((d) => [d.sci, d]));
  const bird = (sci) => {
    const d = bySci.get(sci);
    return d && {
      sci: d.sci, name: d.name, status: d.status, mass: +d.mass, family: d.family,
      familyName: FAMILY_NAMES[d.family], alone: familySize.get(d.family) === 1,
      habitat: d.habitat, diet: d.diet,
      eggs: d.clutch_min === "" ? null : [Math.max(1, Math.round(+d.clutch_min)), Math.max(1, Math.round(+d.clutch_max))],
    };
  };
  // Who's dealt next.
  // Two piles, in a new order every visit: threatened birds (shuffled with the worse off
  // nearer the top) and the rest. Each hand takes from both.
  const isAtRisk = (sci) => bySci.get(sci).status in RISK_WEIGHT;
  const listed = [...new Set([...FIRST, ...POOL, ...AT_RISK])].filter((s) => s !== FAVOURITE && bySci.has(s));
  const weightedShuffle = (list, weight) => list.map((s) => [Math.random() ** (1 / weight(s)), s]).sort((a, b) => b[0] - a[0]).map((d) => d[1]);
  const atRiskPile = weightedShuffle(listed.filter(isAtRisk), (s) => RISK_WEIGHT[bySci.get(s).status]);
  const safePile = d3.shuffle(listed.filter((s) => !isAtRisk(s)));
  // once a pile runs out: any living species of that kind
  const anyAtRisk = living.filter((d) => isAtRisk(d.sci)).map((d) => d.sci);
  const anySafe = living.filter((d) => !isAtRisk(d.sci)).map((d) => d.sci);
  const shown = new Set();
  function dealHand(atRisk, safe) {
    const out = [];
    const take = (pile, backup) => {
      let sci;
      do sci = pile.length ? pile.shift() : backup[Math.floor(Math.random() * backup.length)];
      while (shown.has(sci) || out.includes(sci));
      out.push(sci);
    };
    for (let k = 0; k < atRisk; k++) take(atRiskPile, anyAtRisk);
    for (let k = 0; k < safe; k++) take(safePile, anySafe);
    return d3.shuffle(out);
  }
  const nextFive = () => dealHand(THREATENED_PER_HAND, 5 - THREATENED_PER_HAND);

  // ---------- photos ----------
  // Each species' photo (at most PHOTO_MAX across), with its credit. Fetched once per species.
  const photos = new Map();
  function photoOf(b) {
    if (!photos.has(b.sci)) {
      photos.set(b.sci, (async () => {
        const load = async (src) => { const img = new Image(); img.src = src; await img.decode(); return img; };
        const local = LOCAL_PHOTOS[b.sci];
        let img = local && await load(local.src).catch(() => null);
        let credit = local?.credit ?? "";
        const focus = img ? local.focus : null;
        if (!img) {
          const { photo } = await findPhoto(b.sci);
          if (!photo) return null;
          const m = photo.meta;
          const artist = new DOMParser().parseFromString(m.Artist?.value ?? "Unknown", "text/html").body.textContent.trim();
          const file = `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(photo.name.replace(/ /g, "_"))}`;
          credit = `Photo: ${esc(artist)}, ${esc(m.LicenseShortName?.value ?? "see file")}, via <a href="${esc(file)}" target="_blank" rel="noopener">Wikimedia Commons</a>`;
          img = await load(photo.src);
        }
        const w = Math.min(PHOTO_MAX, img.naturalWidth);
        const h = Math.round((w * img.naturalHeight) / img.naturalWidth);
        const small = Object.assign(document.createElement("canvas"), { width: w, height: h });
        small.getContext("2d").drawImage(img, 0, 0, w, h);
        return { small, credit, focus };
      })().catch(() => null));
    }
    return photos.get(b.sci);
  }
  // Paint a card's picture once its photo is in.
  async function paint(card, b) {
    const art = $(".card-art", card);
    const p = await photoOf(b);
    if (card.dataset.sci !== b.sci) return; // the card was dealt again meanwhile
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
  function makeCard(b, extra = "") {
    const card = document.createElement("div");
    card.className = `bird-card ${extra}`;
    fill(card, b);
    return card;
  }
  function fill(card, b) {
    card.dataset.sci = b.sci;
    card.dataset.rarity = b.status; // sets its foil (cards.css)
    card.style.setProperty("--status", `var(--${b.status.toLowerCase()})`);
    card.style.setProperty("--name-len", Math.max(10, b.name.length));
    const type = b.alone ? "The only one in its family" : `${b.familyName ?? b.family} family`;
    card.style.setProperty("--type-len", Math.max(22, type.length));
    card.innerHTML = `
      <div class="card-float"><div class="card-spin">
        <div class="card-face front">
          <div class="card-art"><canvas class="backdrop"></canvas><canvas class="main"></canvas><span class="card-none">No photo found</span></div>
          <div class="card-top"><span class="card-name">${esc(b.name)}</span>${hp(b.status)}</div>
          <div class="card-type">${esc(type)}</div>
          <dl class="card-stats">
            <div class="status-row">${icon(b.status)}<dt>${RARITY[b.status]}</dt><dd>${STATUS_NAMES[b.status]}</dd></div>
            <div>${icon("weight")}<dt>Weight</dt><dd>${b.mass > 0 ? fmtMass(b.mass) : "?"}</dd></div>
            <div>${icon(HABITAT_ICON[b.habitat])}<dt>Habitat</dt><dd>${esc(b.habitat || "?")}</dd></div>
            <div class="eggs-row"><dt>Eggs</dt><dd>${eggs(b.eggs)}</dd></div>
          </dl>
          <p class="card-latin">${esc(b.sci)}</p>
          <div class="card-shine"></div>
        </div>
        <div class="card-face back"><span>Feathers<br>at Risk</span></div>
      </div></div>`;
    paint(card, b);
  }
  // Big names are sized so their longest word fits (CSS: --len).
  const longest = (s) => d3.max(s.split(/\s+/), (w) => w.length);
  const setName = (el, b) => {
    el.innerHTML = esc(theName(b)).replace(/^The /, "The <br>");
    el.style.setProperty("--len", Math.max(6, longest(b.name)));
  };
  // Status as hit points: 100 for least concern, down to 30 for critically endangered.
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
  function fitType(card) {
    const el = $(".card-type", card);
    if (!el?.clientWidth) return;
    el.style.removeProperty("--fit");
    const over = el.scrollWidth / el.clientWidth;
    if (over > 1) el.style.setProperty("--fit", (0.97 / over).toFixed(3));
  }
  const fitHand = () => requestAnimationFrame(() => cards.forEach((btn) => fitType(btn.firstChild)));
  const theName = (b) => (b.sci === FAVOURITE ? "The Shoebill" : b.name.startsWith("The ") ? b.name : `The ${b.name}`);

  // ---------- part 1: the title picture, the big card, the hand ----------
  const titlePage = $(".title-page");
  const titleArt = $(".title-art canvas");
  const reveal = $("#reveal"); // where the page stops for the big card
  const choose = $("#choose"); // ... and for the hand
  const firstStep = $(".story .step"); // ... and for the story's first page (the crowd)
  const revealLayer = $(".deck-layer.reveal");
  const chooseLayer = $(".deck-layer.choose");
  const revealSlot = $(".card-slot", revealLayer);
  const revealStage = $(".acq-stage", revealLayer);
  setName($(".acq-name", revealLayer), bird(FAVOURITE));
  const hand = $(".hand", chooseLayer);
  const flyer = makeCard(bird(FAVOURITE), "flyer shiny");
  document.body.append(flyer);
  let cards = []; // the hand's .hand-card buttons, left to right
  let picked = FAVOURITE;
  let dealing = false; // "more birds" is flipping the hand

  function deal(list) {
    list.forEach((s) => shown.add(s));
    hand.replaceChildren(...list.map((sci) => {
      const b = bird(sci);
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "hand-card";
      btn.setAttribute("aria-label", `${b.name}, ${STATUS_NAMES[b.status]}. Pick this bird`);
      btn.append(makeCard(b));
      wire(btn);
      return btn;
    }));
    cards = [...hand.children];
    markPicked();
    fitHand();
  }
  // Four birds around our favourite (itself threatened), so the first hand has the same mix.
  const firstAtRisk = THREATENED_PER_HAND - (isAtRisk(FAVOURITE) ? 1 : 0);
  const first = dealHand(firstAtRisk, 4 - firstAtRisk);
  first.splice(2, 0, FAVOURITE);
  deal(first);
  document.fonts?.ready.then(fitHand); // measure again with the pixel font in

  const docTop = (el) => el.getBoundingClientRect().top + window.scrollY;
  // Where the page stops for a page marker, as pager.js works it out.
  const px = (v) => parseFloat(v) || 0;
  const stopOf = (el) => docTop(el) - px(getComputedStyle(document.documentElement).scrollPaddingTop) - px(getComputedStyle(el).scrollMarginTop);
  // The flying card keeps the big card's layout the whole way and is only scaled, so its
  // text never re-wraps mid-flight and the browser has nothing to lay out each frame.
  function place(el, r, base) {
    Object.assign(el.style, { left: "0px", top: "0px", width: `${base.width}px`, height: `${base.height}px`,
      transform: `translate(${r.left}px, ${r.top}px) scale(${r.width / base.width}, ${r.height / base.height})` });
  }
  // The cards don't move with the scroll exactly: they chase it, catching up over about a
  // second (LAG), so a quick page turn still gets an unhurried spin. `at` runs from 0 (title
  // page) to 1 (the big card) to 2 (the hand) to 3 (the story's first page). Each move is
  // also eased in and out, so it starts gently and settles exactly in place.
  const LAG = 0.5; // seconds; larger = slower, smoother
  const MIN_SPEED = 0.5; // stops per second, at the least (see frame)
  let at = null;
  let landed = false;
  let flyerFit = false;
  function target() {
    const y = window.scrollY;
    const stops = [0, stopOf(reveal), stopOf(choose), stopOf(firstStep)];
    // Within 3px of a stop counts as there (with display scaling, scrolling can stop a fraction short).
    const k = stops.findIndex((s) => Math.abs(y - s) <= 3);
    if (k >= 0) return k;
    if (y > stops[3]) return 3;
    const i = d3.bisectRight(stops, y) - 1;
    return i + (y - stops[i]) / (stops[i + 1] - stops[i]);
  }
  // Part 3's flight: the picked card, from its place in the hand (as it was before the
  // hand scrolled away) to its dot in the story's crowd (as it will be once that page is up).
  function handRect() {
    const btn = cards.find((c) => c.firstChild.dataset.sci === picked) ?? cards[2];
    const r = btn.firstChild.getBoundingClientRect();
    const shift = Math.max(0, window.scrollY - stopOf(choose)); // the pinned hand scrolls away after its stop
    return { left: r.left, top: r.top + shift, width: r.width, height: r.height, btn };
  }
  function dotRect() {
    const ask = new CustomEvent("featured-spot", { detail: {} });
    window.dispatchEvent(ask); // story.js fills in the detail
    const spot = ask.detail;
    if (!spot.stage) return null;
    const r = spot.stage.getBoundingClientRect();
    const D = stopOf(firstStep);
    const y = window.scrollY;
    const top = y <= D ? Math.max(px(getComputedStyle(spot.stage).top), r.top + y - D) : r.top;
    return { left: r.left + spot.x - spot.half, top: top + spot.y - spot.half, width: 2 * spot.half, height: 2 * spot.half };
  }
  // Tell story.js how the picked card is doing: on its way (story.js doesn't draw its dot
  // then), or landed (the crowd joins).
  function setDeckState(flying, down) {
    const html = document.documentElement;
    if (html.classList.contains("deck-flying") === flying && html.classList.contains("deck-down") === down) return;
    html.classList.toggle("deck-flying", flying);
    html.classList.toggle("deck-down", down);
    window.dispatchEvent(new CustomEvent("deck-change"));
  }
  function render(d) {
    const middle = cards[2];
    const standIn = middle?.firstChild.dataset.sci === FAVOURITE; // the big card becomes the middle one
    const title = titleArt.getBoundingClientRect();
    const slotA = revealSlot.getBoundingClientRect();
    const slotB = middle ? $(".bird-card", middle).getBoundingClientRect() : slotA;
    // The flyer is our favourite until the hand; after that, whichever bird was picked.
    const flyerBird = d > 2 ? picked : FAVOURITE;
    if (flyer.dataset.sci !== flyerBird) { fill(flyer, bird(flyerBird)); flyerFit = false; }
    const spin = $(".card-spin", flyer);
    let q = 0; // big card -> hand
    flyer.style.opacity = "";
    flyer.style.removeProperty("--dot");
    if (d > 0.001 && d < 1) {
      // Title -> big card: grows from the square picture into a card, spinning once.
      const e = ease(d);
      place(flyer, mixRect(title, slotA, e), slotA);
      flyer.style.setProperty("--c", clamp01((e - 0.1) / 0.7)); // the card's frame and text come in
      spin.style.transform = calm.matches ? "" : `rotateY(${e * 360}deg) rotateZ(${Math.sin(e * Math.PI) * -6}deg)`;
    } else if (d >= 1 && d < 1.999) {
      // Big card -> the hand, on the same pinned screen: it flips back into its place in the
      // middle while the rest of the hand fades in around it.
      q = d - 1;
      const e = ease(q);
      place(flyer, mixRect(slotA, slotB, e), slotA);
      flyer.style.setProperty("--c", 1);
      spin.style.transform = calm.matches ? "" : `rotateY(${e * 360}deg)`;
      if (!standIn) flyer.style.opacity = 1 - clamp01(q / 0.5);
    } else if (d >= 1.999) {
      q = 1;
    }
    // Hand -> story: the picked card shrinks into its dot. The frame and words go first,
    // then the picture takes on the dot's color; the dot itself takes over at the very end.
    const t = clamp01(d - 2);
    const trip = t > 0.001 && t < 0.999 ? [handRect(), dotRect()] : null;
    if (trip?.[1]) {
      const [a, b] = trip;
      const e = ease(t);
      // The size shrinks evenly to the eye (geometrically); the center moves in a line.
      const w = a.width * (b.width / a.width) ** e;
      const h = a.height * (b.height / a.height) ** e;
      const cx = mix(a.left + a.width / 2, b.left + b.width / 2, e);
      const cy = mix(a.top + a.height / 2, b.top + b.height / 2, e);
      place(flyer, { left: cx - w / 2, top: cy - h / 2, width: w, height: h }, slotA);
      flyer.style.setProperty("--c", 1 - clamp01(e / 0.45));
      flyer.style.setProperty("--dot", clamp01((e - 0.6) / 0.3));
      spin.style.transform = "";
      flyer.style.opacity = 1 - clamp01((e - 0.92) / 0.08);
    }
    const there = ease(t) >= 0.92; // close enough that the dot takes over, and the crowd joins
    setDeckState(!!trip?.[1] && !there, d > 2 && there);
    cards.forEach((btn) => btn.classList.toggle("away", !!trip && btn === trip[0].btn));
    flyer.hidden = d <= 0.001 || (d >= 1.999 && !trip?.[1]);
    if (!flyer.hidden && !flyerFit) { fitType(flyer); flyerFit = true; } // fit its text before it's seen, not when it lands
    titleArt.style.visibility = d > 0.001 ? "hidden" : "";
    titleArt.parentElement.classList.toggle("empty", d > 0.001);
    // Resting on the big card's page: it floats and shines.
    // (Within 5% of the way: the easing has it all but in place by then.)
    const resting = Math.abs(d - 1) < 0.05;
    const bobAt = !resting && landed && getComputedStyle($(".card-float", flyer)).translate;
    flyer.classList.toggle("resting", resting);
    if (resting !== landed) {
      // Leaving the rest: glide out of the bob from wherever it is, instead of snapping back.
      landed = resting;
      if (bobAt && bobAt !== "none" && !calm.matches) $(".card-float", flyer).animate([{ translate: bobAt }, { translate: "0 0" }], { duration: 300, easing: "ease-out" });
      revealStage.classList.toggle("landed", resting);
      revealLayer.classList.toggle("landed", resting); // (shows the scroll cue after a moment)
    }
    // The two layers: the big card's page fades out, the hand's fades in. The other cards
    // come first, as if they'd been there all along; the words follow.
    const fade = (from, len) => clamp01((q - from) / len);
    revealLayer.style.opacity = 1 - fade(0, 0.4);
    chooseLayer.style.visibility = q > 0 ? "" : "hidden";
    chooseLayer.style.pointerEvents = q > 0.9 ? "" : "none";
    [".choose-title", ".choose-name", ".more"].forEach((sel) => { $(sel, chooseLayer).style.opacity = fade(0.4, 0.45); });
    if (!dealing) {
      cards.forEach((btn, k) => {
        const card = $(".bird-card", btn);
        const isStandIn = k === 2 && standIn;
        btn.classList.toggle("waiting", isStandIn && q < 1);
        card.style.opacity = isStandIn ? "" : fade(0.1, 0.5);
      });
    }
  }
  let running = false;
  let last = 0;
  function frame(now) {
    const goal = target();
    if (at === null || calm.matches) at = goal;
    else {
      const dt = Math.min(0.1, (now - last) / 1000);
      const gap = goal - at;
      // Catch up a share of the way each frame, but never slower than MIN_SPEED: the chase
      // alone would crawl through the last few degrees, delaying the title picture and the
      // shine. (The easing still brings each move to a gentle stop.)
      const step = Math.max(Math.abs(gap) * (1 - Math.exp(-dt / LAG)), MIN_SPEED * dt);
      at = Math.abs(gap) <= step ? goal : at + Math.sign(gap) * step;
    }
    last = now;
    render(at);
    if (at !== goal) requestAnimationFrame(frame);
    else running = false;
  }
  const schedule = () => {
    if (running) return;
    running = true;
    last = performance.now();
    requestAnimationFrame(frame);
  };
  const onScroll = () => { if (at !== null) render(at); }; // redraw in place (after "more birds")
  // Past the story's first page the cards are done: don't redraw them (and re-measure the page) on every scroll.
  let deckEnd = null; // stopOf(firstStep), measured once per layout
  window.addEventListener("scroll", () => { if (!(at === 3 && window.scrollY > (deckEnd ??= stopOf(firstStep)) + 3)) schedule(); }, { passive: true });
  const relayout = () => { deckEnd = null; schedule(); };
  window.addEventListener("resize", relayout);
  new ResizeObserver(relayout).observe(document.body);
  schedule();
  // "Start the story" slides down to the big card, so the picture spins into it.
  $("#start-deck")?.addEventListener("click", (event) => {
    event.preventDefault();
    window.scrollTo({ top: docTop(reveal), behavior: calm.matches ? "instant" : "smooth" });
  });

  // ---------- part 2: the hand ----------
  const nameLine = $(".choose-name", chooseLayer);
  const who = $(".who", nameLine);
  function showName(b, hovering) {
    who.textContent = theName(b);
    nameLine.classList.toggle("hovering", hovering);
  }
  function markPicked() {
    cards.forEach((btn) => {
      const on = btn.firstChild.dataset.sci === picked;
      btn.classList.toggle("picked", on);
      btn.setAttribute("aria-pressed", on);
    });
  }
  function wire(btn) {
    const card = () => btn.firstChild;
    const b = () => bird(card().dataset.sci);
    btn.addEventListener("pointerenter", () => showName(b(), true));
    btn.addEventListener("focus", () => showName(b(), true));
    const leave = () => { showName(bird(picked), false); btn.style.removeProperty("--rx"); btn.style.removeProperty("--ry"); };
    btn.addEventListener("pointerleave", leave);
    btn.addEventListener("blur", leave);
    // A little tilt toward the pointer, with the shine following it.
    btn.addEventListener("pointermove", (event) => {
      const r = btn.getBoundingClientRect();
      const x = (event.clientX - r.left) / r.width;
      const y = (event.clientY - r.top) / r.height;
      btn.style.setProperty("--rx", `${(0.5 - y) * 16}deg`);
      btn.style.setProperty("--ry", `${(x - 0.5) * 18}deg`);
      btn.style.setProperty("--mx", `${x * 100}%`);
      btn.style.setProperty("--my", `${y * 100}%`);
    });
    btn.addEventListener("click", () => { if (!dealing) openAcquired(b(), card()); });
  }

  // "More birds please": the hand turns face down, and five new cards turn up.
  // "More birds please": the hand is swept off to the right, a deck drops in above, and five new
  // cards are dealt from it one by one, flipping face up as they land.
  $(".more", chooseLayer).addEventListener("click", async () => {
    if (dealing) return;
    dealing = true;
    const list = nextFive(), slow = !calm.matches;
    const photosIn = Promise.race([Promise.all(list.map((sci) => photoOf(bird(sci)))), new Promise((r) => setTimeout(r, 1500))]); // so cards don't land blank
    let floats = cards.map((btn) => $(".card-float", btn));
    if (slow) await Promise.all(floats.map((el, k) => el.animate(
      [{ transform: "none" }, { transform: `translate(${window.innerWidth}px, -8%) rotate(28deg)` }],
      { duration: 460, delay: (floats.length - 1 - k) * 50, easing: "cubic-bezier(.55, 0, .9, .45)", fill: "forwards" }).finished));
    list.forEach((sci, k) => {
      const card = $(".bird-card", cards[k]);
      fill(card, bird(sci));
      cards[k].setAttribute("aria-label", `${bird(sci).name}, ${STATUS_NAMES[bird(sci).status]}. Pick this bird`);
      shown.add(sci);
    });
    markPicked();
    fitHand();
    if (slow) {
      cards.forEach((btn) => btn.classList.add("away")); // hidden until dealt
      floats = cards.map((btn) => $(".card-float", btn)); // fill() made new ones
      await photosIn;
      const h = hand.getBoundingClientRect(), cw = cards[0].offsetWidth, ch = cards[0].offsetHeight;
      const deck = Object.assign(document.createElement("div"), { className: "deal-deck", innerHTML: "<i></i>".repeat(5) });
      Object.assign(deck.style, { width: `${cw}px`, height: `${ch}px`, left: `${h.left + h.width / 2 - cw / 2}px`, top: `${Math.max(8, h.top - ch * .8)}px` });
      document.body.append(deck);
      await deck.animate([{ opacity: 0, transform: "translateY(-40px) scale(.9)" }, { opacity: 1, transform: "none" }], { duration: 280, easing: "cubic-bezier(.2, .9, .3, 1.2)" }).finished;
      const d = deck.getBoundingClientRect(), layers = [...deck.children].reverse();
      await Promise.all(cards.map((btn, k) => {
        const r = btn.getBoundingClientRect(), dx = d.left + d.width / 2 - (r.left + r.width / 2), dy = d.top + d.height / 2 - (r.top + r.height / 2);
        const timing = { duration: 560, delay: 120 + k * 130, fill: "backwards" };
        setTimeout(() => { layers[k]?.remove(); btn.classList.remove("away"); }, timing.delay); // the deck thins as it deals
        return Promise.all([
          floats[k].animate([{ transform: `translate(${dx}px, ${dy}px) rotate(${-8 + k * 4}deg)` }, { transform: "none" }], { ...timing, easing: "cubic-bezier(.2, .8, .25, 1)" }).finished,
          $(".card-spin", btn).animate([{ transform: "rotateY(180deg)" }, { transform: "rotateY(180deg)", offset: .4 }, { transform: "rotateY(0deg)" }], { ...timing, easing: "ease-in-out" }).finished,
        ]);
      }));
      deck.remove();
    }
    dealing = false;
    onScroll();
  });

  // ---------- the "item acquired" screen ----------
  const screen = $(".acquired");
  const screenSlot = $(".card-slot", screen);
  const screenStage = $(".acq-stage", screen);
  const screenName = $(".acq-name", screen);
  let open = null; // { b, from (the hand's card), card (the big one) }
  let credit = Object.assign(document.createElement("p"), { className: "acq-credit" });
  $(".acquire", screen).append(credit);

  // The big card flies between the hand and the screen's slot, spinning.
  function flight(card, fromRect, toRect, back) {
    const dx = fromRect.left - toRect.left;
    const dy = fromRect.top - toRect.top;
    const s = fromRect.width / toRect.width;
    const a = { transform: `translate(${dx}px, ${dy}px) scale(${s})` };
    const z = { transform: "none" };
    const turn = [{ transform: "rotateY(0deg)" }, { transform: `rotateY(${back ? -360 : 720}deg)` }];
    const opts = { duration: calm.matches ? 1 : back ? 600 : 1100, easing: "cubic-bezier(.3, 0, .2, 1)" };
    card.style.transformOrigin = "0 0";
    return Promise.all([
      card.animate(back ? [z, a] : [a, z], { ...opts, fill: "forwards" }).finished,
      calm.matches ? null : $(".card-spin", card).animate(turn, opts).finished,
    ]);
  }
  async function openAcquired(b, from) {
    if (open) return;
    const card = makeCard(b, "shiny");
    screenSlot.replaceChildren(card);
    setName(screenName, b);
    if (b.sci === FAVOURITE) screenName.insertAdjacentHTML("beforeend", '<span class="acq-correct">(the correct choice)</span>');
    credit.innerHTML = "";
    photoOf(b).then((p) => { if (open?.b === b) credit.innerHTML = p?.credit ?? ""; });
    screen.hidden = false;
    fitType(card);
    document.documentElement.classList.add("pf-lock");
    open = { b, from, card };
    from.style.visibility = "hidden";
    screenStage.classList.remove("landed");
    requestAnimationFrame(() => screen.classList.add("on"));
    await flight(card, from.getBoundingClientRect(), screenSlot.getBoundingClientRect(), false).catch(() => {});
    if (open?.card !== card || open.closing) return; // "No" during the flight: closing owns the card now
    card.getAnimations().forEach((a) => a.cancel());
    card.classList.add("resting");
    screenStage.classList.add("landed");
    $(".yes", screen).focus({ preventScroll: true });
  }
  async function closeAcquired(confirmed) {
    if (!open || open.closing) return;
    open.closing = true;
    const { b, from, card } = open;
    if (confirmed) {
      picked = b.sci;
      document.documentElement.classList.remove("must-pick");
      markPicked();
      showName(b, false);
      window.dispatchEvent(new CustomEvent("feature-bird", { detail: b.sci }));
    }
    screen.classList.remove("on");
    screenStage.classList.remove("landed");
    card.classList.remove("resting");
    if (!confirmed) await flight(card, from.getBoundingClientRect(), screenSlot.getBoundingClientRect(), true).catch(() => {});
    else await new Promise((r) => setTimeout(r, calm.matches ? 0 : 350));
    from.style.visibility = "";
    screen.hidden = true;
    open = null;
    document.documentElement.classList.remove("pf-lock");
    if (confirmed) {
      // On to the story, which now follows this bird.
      window.scrollTo({ top: stopOf(firstStep), behavior: calm.matches ? "instant" : "smooth" });
    } else {
      from.closest(".hand-card")?.focus({ preventScroll: true });
    }
  }
  // The hand is a gate: until a card is confirmed, nothing scrolls past it (pager.js reads
  // html.must-pick for the wheel and keys; this catches touch and the scrollbar). A link
  // into the atlas, such as "Skip to the atlas", opens the gate and the story keeps our favourite.
  const html = document.documentElement;
  if (!location.hash) html.classList.add("must-pick");
  document.addEventListener("click", (event) => {
    const link = event.target.closest('a[href^="#"]');
    if (link && document.getElementById(decodeURIComponent(link.hash.slice(1)))?.closest(".explore")) html.classList.remove("must-pick");
  }, true);
  window.addEventListener("scroll", () => {
    if (html.classList.contains("must-pick") && window.scrollY > stopOf(choose) + 2) {
      window.scrollTo({ top: stopOf(choose), behavior: "instant" });
      window.dispatchEvent(new Event("pick-first"));
    }
  }, { passive: true });
  // Scrolling at the gate: a nudge of the hand and a short note, so it's clear why the page won't move.
  const hint = Object.assign(document.createElement("p"), { className: "pick-hint", textContent: "▲ Pick a card first to keep going" });
  hint.setAttribute("role", "status");
  chooseLayer.append(hint);
  let hintAt = 0;
  window.addEventListener("pick-first", () => {
    const now = performance.now();
    if (now - hintAt < 700) return; // one nudge per flick
    hintAt = now;
    hint.classList.remove("on"); void hint.offsetWidth; hint.classList.add("on");
    if (!calm.matches) hand.animate([{ translate: "0 0" }, { translate: "0 -14px" }, { translate: "0 3px" }, { translate: "0 0" }], { duration: 420, easing: "ease-out" });
  });
  $(".yes", screen).addEventListener("click", () => closeAcquired(true));
  $(".no", screen).addEventListener("click", () => closeAcquired(false));
  window.addEventListener("keydown", (event) => { if (open && event.key === "Escape") closeAcquired(false); });
  // The picked card can be looked at from any angle: drag to tilt it or spin it round to its back;
  // let go and it springs back to face you.
  screenSlot.title = "Drag to turn the card";
  screenSlot.addEventListener("pointerdown", (event) => {
    if (!open || !open.card.classList.contains("resting")) return;
    event.preventDefault(); // a drag, not a text selection
    const spin = $(".card-spin", open.card), x0 = event.clientX, y0 = event.clientY, stop = new AbortController();
    let rx = 0, ry = 0;
    spin.getAnimations().forEach((a) => a.cancel());
    screenSlot.setPointerCapture(event.pointerId);
    screenSlot.classList.add("turning");
    screenSlot.addEventListener("pointermove", (e) => {
      ry = (e.clientX - x0) * 0.6;
      rx = Math.max(-70, Math.min(70, -(e.clientY - y0) * 0.5));
      spin.style.transform = `rotateX(${rx}deg) rotateY(${ry}deg)`;
    }, { signal: stop.signal });
    const up = () => {
      stop.abort();
      screenSlot.classList.remove("turning");
      const home = ((ry % 360) + 540) % 360 - 180; // the same angle, the short way back
      spin.style.transform = "";
      if (!calm.matches) spin.animate([{ transform: `rotateX(${rx}deg) rotateY(${home}deg)` }, { transform: "none" }], { duration: 700, easing: "cubic-bezier(.3, 1.4, .5, 1)" });
    };
    screenSlot.addEventListener("pointerup", up, { signal: stop.signal });
    screenSlot.addEventListener("pointercancel", up, { signal: stop.signal });
  });
}
