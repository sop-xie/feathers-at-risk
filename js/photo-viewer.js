// The photo viewer: click a card's picture to see the photo big, with its credit.
// It grows out of the picture you clicked and shrinks back into it when closed.
// Escape, the close button or a click outside the photo closes it (and only it: a pop-up
// underneath stays open).

const box = document.createElement("div");
box.className = "photo-viewer";
box.hidden = true;
box.setAttribute("role", "dialog");
box.setAttribute("aria-modal", "true");
box.innerHTML = `
  <figure class="pv-frame">
    <img class="pv-img" alt="">
    <figcaption><b class="pv-name"></b><span class="pv-credit"></span></figcaption>
  </figure>
  <button type="button" class="pv-close" aria-label="Close photo">✕ Close</button>`;
document.body.append(box);
const img = box.querySelector(".pv-img");
const calm = matchMedia("(prefers-reduced-motion: reduce)");
let from = null; // the picture it grew out of
let returnFocus = null;

// Try each URL until one loads.
async function loadFirst(urls) {
  for (const src of urls) {
    const probe = new Image();
    probe.src = src;
    try { await probe.decode(); return src; } catch { /* try the next */ }
  }
  return null;
}

// Scale/move the photo so it sits over `rect`.
const toRect = (rect) => {
  const r = img.getBoundingClientRect();
  return `translate(${rect.left - r.left}px, ${rect.top - r.top}px) scale(${rect.width / r.width}, ${rect.height / r.height})`;
};

// photo: from photoOf(); name: the bird's name; art: the picture element clicked.
export async function openPhoto(photo, name, art) {
  if (!photo?.sources?.length) return;
  from = art;
  returnFocus = document.activeElement;
  // Show the card's own copy at once (the browser has it already), then swap in the
  // bigger one when it's in.
  img.src = photo.sources.at(-1);
  img.alt = `Photo of ${name}`;
  box.querySelector(".pv-name").textContent = name;
  box.querySelector(".pv-credit").innerHTML = photo.credit || "";
  box.hidden = false;
  box.querySelector(".pv-close").focus({ preventScroll: true });
  if (!calm.matches && art) {
    await img.decode().catch(() => {});
    img.animate([{ transform: toRect(art.getBoundingClientRect()), transformOrigin: "0 0" }, { transform: "none", transformOrigin: "0 0" }],
      { duration: 320, easing: "cubic-bezier(.2,.8,.2,1)" });
    box.animate([{ backgroundColor: "rgba(16, 35, 15, 0)" }, {}], { duration: 320 });
  }
  const big = photo.sources.length > 1 ? await loadFirst(photo.sources) : null;
  if (big && !box.hidden && img.alt === `Photo of ${name}`) img.src = big;
}

export function closePhoto() {
  if (box.hidden) return;
  const done = () => { box.hidden = true; img.removeAttribute("src"); };
  returnFocus?.focus?.({ preventScroll: true });
  if (calm.matches || !from?.isConnected) return done();
  const to = toRect(from.getBoundingClientRect());
  img.animate([{ transform: "none", transformOrigin: "0 0" }, { transform: to, transformOrigin: "0 0" }], { duration: 240, easing: "ease-in" });
  box.animate([{}, { backgroundColor: "rgba(16, 35, 15, 0)" }], { duration: 240 }).finished.then(done);
}
export const photoOpen = () => !box.hidden;

box.addEventListener("click", (e) => {
  if (e.target.closest("a")) return; // the credit's link
  if (e.target === img) return;
  closePhoto();
});
// Capture, so Escape closes the photo before the pop-up underneath hears it.
window.addEventListener("keydown", (e) => {
  if (box.hidden) return;
  if (e.key === "Escape") { e.preventDefault(); e.stopImmediatePropagation(); closePhoto(); }
  else if (e.key === "Tab") { // keep focus inside: the close button and the credit's link
    e.preventDefault();
    const stops = [...box.querySelectorAll("button, a[href]")];
    const i = stops.indexOf(document.activeElement);
    stops[(i + (e.shiftKey ? -1 : 1) + stops.length) % stops.length].focus();
  }
  else if (e.key === "ArrowLeft" || e.key === "ArrowRight") e.stopImmediatePropagation();
}, true);
