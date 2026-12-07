// The card viewer: click the pop-up's card to see it big. The copy is laid out at the big
// size (the card's type is in container units), so it's sharp, not a stretched picture.
// It grows out of the card you clicked and shrinks back into it. Clicking its picture calls
// onPhoto (the atlas opens the photo viewer over it); Escape, the close button or any other
// click closes it (and only it: the pop-up underneath stays open).

const box = document.createElement("div");
box.className = "card-viewer";
box.hidden = true;
box.setAttribute("role", "dialog");
box.setAttribute("aria-modal", "true");
box.setAttribute("aria-label", "The bird's card, enlarged");
box.innerHTML = `<div class="cv-stage"></div>
  <button type="button" class="pv-close cv-close" aria-label="Close the card">✕ Close</button>`;
document.body.append(box);
const stage = box.querySelector(".cv-stage");
const calm = matchMedia("(prefers-reduced-motion: reduce)");
let from = null; // the card it grew out of
let onPhoto = null;
let returnFocus = null;

// A copy of the card. Canvases don't copy their pixels, so paint those over.
function copyOf(card) {
  const copy = card.cloneNode(true);
  const src = card.querySelectorAll("canvas");
  copy.querySelectorAll("canvas").forEach((c, i) => c.getContext("2d")?.drawImage(src[i], 0, 0));
  copy.removeAttribute("tabindex");
  copy.querySelectorAll("[tabindex]").forEach((el) => el.removeAttribute("tabindex"));
  copy.querySelectorAll("[role=button]").forEach((el) => el.removeAttribute("role"));
  return copy;
}

// The move that puts the big card over `rect`.
const toRect = (el, rect) => {
  const r = el.getBoundingClientRect();
  return `translate(${rect.left - r.left}px, ${rect.top - r.top}px) scale(${rect.width / r.width})`;
};

export function openCard(card, opts = {}) {
  from = card;
  onPhoto = opts.onPhoto ?? null;
  returnFocus = document.activeElement;
  const copy = copyOf(card);
  stage.replaceChildren(copy);
  copy.querySelector(".card-art")?.classList.toggle("zoomable", !!onPhoto);
  box.hidden = false;
  box.querySelector(".cv-close").focus({ preventScroll: true });
  if (calm.matches) return;
  copy.animate([{ transform: toRect(copy, card.getBoundingClientRect()), transformOrigin: "0 0" }, { transform: "none", transformOrigin: "0 0" }],
    { duration: 360, easing: "cubic-bezier(.2,.8,.2,1)" });
  box.animate([{ backgroundColor: "rgba(16, 35, 15, 0)" }, {}], { duration: 360 });
}

export function closeCard() {
  if (box.hidden) return;
  const copy = stage.firstChild;
  const done = () => { box.hidden = true; stage.replaceChildren(); };
  returnFocus?.focus?.({ preventScroll: true });
  if (calm.matches || !copy || !from?.isConnected) return done();
  copy.animate([{ transform: "none", transformOrigin: "0 0" }, { transform: toRect(copy, from.getBoundingClientRect()), transformOrigin: "0 0" }],
    { duration: 260, easing: "ease-in" });
  box.animate([{}, { backgroundColor: "rgba(16, 35, 15, 0)" }], { duration: 260 }).finished.then(done);
}
export const cardOpen = () => !box.hidden;

box.addEventListener("click", (e) => {
  const art = e.target.closest(".card-art");
  if (art && onPhoto) onPhoto(art);
  else closeCard();
});
// Capture, so Escape closes the card before the pop-up underneath hears it.
// (While the photo viewer is open over it, the keys are the photo's.)
window.addEventListener("keydown", (e) => {
  if (box.hidden || document.querySelector(".photo-viewer:not([hidden])")) return;
  if (e.key === "Escape") { e.preventDefault(); e.stopImmediatePropagation(); closeCard(); }
  else if (e.key === "Tab") { e.preventDefault(); box.querySelector(".cv-close").focus(); }
  else if (e.key === "ArrowLeft" || e.key === "ArrowRight") e.stopImmediatePropagation();
}, true);
