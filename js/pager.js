// One scroll, one page: however hard you scroll, the story moves one page and stops.
// A page is the title, a page of bird cards, a story step, the takeaway, or the atlas section. Once the
// atlas section is reached, everything below its top scrolls normally.
//
// Scrolling again moves straight on, even if the page is still sliding or its dots are
// still moving (story.js sends them to the next scene from wherever they are).
//
// Touch screens don't need this file: scroll-snap in story.css stops swipes at the
// next page. Trackpads do, because they keep sending scroll events for a second or
// two after a hard flick. So here the start of a flick turns the page and the rest of
// it is ignored. flicks.js works out when a new flick begins.
import { watchFlicks } from "./flicks.js";

const TURN_MS = 200;     // shortest time between page turns; raise it to slow readers down
const MIN_PX = 4;        // ignore smaller nudges (one slow mouse-wheel click can be just 4px)
const MIN_AGAIN_PX = 10; // the same, for a new flick with no pause before it

const pages = [...document.querySelectorAll(".title-page, .deck-page, .step, .take-page, .explore")]; // .explore is last
const calm = window.matchMedia("(prefers-reduced-motion: reduce)");

// Where the page can stop. Text too tall for the screen gets extra stops, so all of it
// can be read. On small screens, scroll-padding keeps steps below the pinned chart.
let gateY = Infinity; // the hand's stop (see turn)
let quizzes = [];     // { y, el }: quiz pages' stops (see turn)
function findStops() {
  quizzes = [];
  const stops = [];
  const px = (value) => parseFloat(value) || 0;
  const padding = px(getComputedStyle(document.documentElement).scrollPaddingTop);
  for (const page of pages) {
    const inset = padding + px(getComputedStyle(page).scrollMarginTop);
    let y = window.scrollY + page.getBoundingClientRect().top - inset;
    stops.push(y);
    if (page.id === "choose") gateY = y;
    if (page.matches(".quiz")) quizzes.push({ y, el: page });
    if (page === pages.at(-1)) break;
    const end = window.scrollY + page.lastElementChild.getBoundingClientRect().bottom + 8 - window.innerHeight;
    while (y < end - 1) {
      y = Math.min(end, y + (window.innerHeight - inset) * 0.8);
      stops.push(y);
    }
  }
  return stops;
}

let turnedAt = -Infinity; // when the page last turned
let slide = null;         // where that turn started and where it's going
function goTo(y, time) {
  turnedAt = time;
  slide = { from: window.scrollY, to: y };
  window.scrollTo({ top: y, behavior: calm.matches ? "instant" : "smooth" });
}
// Where the page is or, if it's still sliding, where it will stop. That way, scrolling
// again counts from the page you're heading to. Anything else that moves the page
// (such as a link) takes it off the slide's path, which cancels the slide.
function position(time) {
  const y = window.scrollY;
  if (slide) {
    const onPath = y > Math.min(slide.from, slide.to) - 2 && y < Math.max(slide.from, slide.to) + 2;
    if (!onPath || Math.abs(y - slide.to) <= 2 || time - turnedAt > 1500) slide = null;
  }
  return slide ? slide.to : y;
}
function turn(stops, dir, time) {
  const y = position(time);
  const next = dir > 0 ? stops.find((s) => s > y + 2) : stops.findLast((s) => s < y - 2);
  if (dir > 0 && next > gateY + 2 && document.documentElement.classList.contains("must-pick")) { // pick a card first (cards.js)
    window.dispatchEvent(new Event("pick-first"));
    return;
  }
  // An unanswered quiz: the first scroll on shows its answer, and the page stays (story.js).
  const quiz = dir > 0 && quizzes.find((q) => Math.abs(q.y - y) <= 2 && !q.el.classList.contains("revealed"));
  if (quiz) {
    quiz.el.dispatchEvent(new Event("quiz-reveal"));
    turnedAt = time;
    return;
  }
  if (next !== undefined) goTo(next, time);
}
// True where the browser should scroll normally: from the top of the atlas section down.
const isFree = (stops, dir, y) => (dir > 0 ? y >= stops.at(-1) - 2 : y > stops.at(-1) + 2);
// Normal scrolling can't start mid-slide, so jump to the end of the slide first.
function finishSlide() {
  if (slide) window.scrollTo({ top: slide.to, behavior: "instant" });
  slide = null;
}
// Leave scrolling alone while a bird's profile is open or the reader has zoomed in.
// (cards.js uses the same pf-lock class while a picked card is on show.)
const isOff = () => document.documentElement.classList.contains("pf-lock") || window.visualViewport?.scale > 1.01;

// ---------- trackpad & mouse wheel ----------
const checkFlick = watchFlicks();
let spent = false; // this flick has already turned a page
let total = 0;     // how far it has scrolled, if it hasn't
let minimum = 0;   // how far it must scroll to turn the page
let free = false;  // this flick began inside the atlas section
let glide = false; // it's also going up, so this script does the scrolling (see below)

window.addEventListener("wheel", (event) => {
  // Skip pinch-zooming (which arrives as ctrl + wheel) and sideways swipes.
  if (event.ctrlKey || event.shiftKey || isOff() || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
  const time = event.timeStamp;
  const delta = event.deltaY * [1, 20, window.innerHeight][event.deltaMode]; // pixels, lines or pages
  const dir = Math.sign(delta);
  if (!dir) return;

  const stops = findStops();
  const atlasTop = stops.at(-1);
  const newFlick = checkFlick(time, delta);
  if (newFlick) {
    spent = false;
    total = 0;
    minimum = newFlick === 1 ? MIN_PX : MIN_AGAIN_PX;
    free = isFree(stops, dir, position(time));
    if (free) finishSlide();
    // A browser may not let a script stop a scroll it has already started, so a hard
    // flick up from the atlas could fly through the story. To prevent that, this script
    // does the scrolling from the first event. Trackpads start with small steps; bigger
    // ones come from a mouse wheel, which is left alone to keep its smooth scrolling.
    glide = free && dir < 0 && event.cancelable && event.deltaMode === 0 && Math.abs(delta) < 40;
  }
  if (!event.cancelable) return; // the browser is already scrolling

  if (!spent && free) {
    const inside = dir > 0 ? isFree(stops, dir, window.scrollY) : window.scrollY + delta > atlasTop;
    if (inside && !glide) return;
    event.preventDefault();
    if (inside) {
      window.scrollBy({ top: delta, behavior: "instant" });
    } else {
      // Leaving the atlas section: stop at its top first.
      spent = true;
      goTo(atlasTop, time);
    }
    return;
  }
  event.preventDefault();
  if (spent) return;
  total += delta;
  if (Math.abs(total) >= minimum && time - turnedAt >= TURN_MS) {
    spent = true;
    turn(stops, dir, time);
  }
}, { passive: false });

// ---------- keyboard ----------
const KEYS = { ArrowDown: 1, PageDown: 1, " ": 1, ArrowUp: -1, PageUp: -1 };
window.addEventListener("keydown", (event) => {
  let dir = KEYS[event.key];
  if (!dir || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || isOff()) return;
  if (event.key === " ") {
    if (event.target.closest("button, summary, input, select, textarea")) return; // Space presses these
    if (event.shiftKey) dir = -1;
  }
  const stops = findStops();
  if (isFree(stops, dir, position(event.timeStamp))) return finishSlide();
  event.preventDefault();
  if (!event.repeat) turn(stops, dir, event.timeStamp); // holding a key down turns one page
});

// ---------- links to the atlas ----------
// A link from the story to the atlas glides there quickly instead of jumping, so readers
// see the atlas is further down the same page. Snapping pauses for the glide, the story
// skips redrawing the pages it passes (story.js checks html.gliding), and any wheel,
// touch or key stops it where it is.
const GLIDE_MS = 900;
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
document.addEventListener("click", (event) => {
  const link = event.target.closest('a[href^="#"]');
  const target = link && document.getElementById(decodeURIComponent(link.hash.slice(1)));
  const atlas = pages.at(-1);
  if (!target || !atlas.contains(target) || atlas.contains(link) || event.defaultPrevented) return;
  event.preventDefault();
  const px = (value) => parseFloat(value) || 0;
  const y = window.scrollY + target.getBoundingClientRect().top
    - px(getComputedStyle(document.documentElement).scrollPaddingTop) - px(getComputedStyle(target).scrollMarginTop);
  glideTo(Math.max(0, y));
});
function glideTo(y) {
  const from = window.scrollY;
  slide = null;
  if (calm.matches || Math.abs(y - from) < 2) {
    window.scrollTo({ top: y, behavior: "instant" });
    return;
  }
  const html = document.documentElement;
  html.classList.add("gliding");
  const t0 = performance.now();
  let stopped = false;
  const stop = () => { stopped = true; };
  const events = ["wheel", "touchstart", "keydown"];
  events.forEach((type) => window.addEventListener(type, stop, { passive: true }));
  const end = () => {
    events.forEach((type) => window.removeEventListener(type, stop));
    html.classList.remove("gliding");
  };
  requestAnimationFrame(function step(now) {
    if (stopped) return end();
    const t = Math.min(1, (now - t0) / GLIDE_MS);
    window.scrollTo({ top: from + (y - from) * ease(t), behavior: "instant" });
    if (t < 1) requestAnimationFrame(step);
    else end();
  });
}
