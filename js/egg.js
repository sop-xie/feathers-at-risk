// The small egg in the bottom-right corner: click it 8 times and it hatches into Shoebill Swamp.
// Each click adds one piece of a zigzag crack, wobbles the egg and plays a crack sound;
// the 8th splits it open and the game opens over the page.
const egg = document.querySelector(".hatch-egg");
const cv = egg.querySelector("canvas"), g = cv.getContext("2d");
const status = document.querySelector(".egg-status");
const dialog = document.querySelector(".game-dialog");
const frame = dialog.querySelector("iframe");
const CRACKS = 8, DROP = 6; // the egg sits DROP pixels down, so its top can lift off when it hatches
const CRACK = [[1, 17], [4, 14], [7, 18], [9, 14], [12, 18], [14, 14], [17, 18], [19, 14], [22, 17]]; // 8 pieces, left to right
const css = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
let cracks = 0, audio = null;
const CLUES = ["Crack.", "It moved.", "Crack!", "Something knocked back.", "Crack.", "It's getting louder.", "CRACK."];

const crackY = (x) => { // the crack's height at column x
  for (let i = 1; i < CRACK.length; i++) {
    const [x0, y0] = CRACK[i - 1], [x1, y1] = CRACK[i];
    if (x <= x1) return y0 + (y1 - y0) * Math.max(0, x - x0) / (x1 - x0);
  }
  return CRACK[CRACK.length - 1][1];
};

function draw() {
  const ink = css("--ink") || "#222", shell = css("--hi") || "#f4f1e6", shade = css("--paper-2") || "#d8d2c0";
  const open = cracks >= CRACKS;
  g.clearRect(0, 0, cv.width, cv.height);
  const px = (x, y, c) => { g.fillStyle = c; g.fillRect(x, y, 1, 1); };
  if (open) { // a shoebill chick peeking out: grey head, a big pale bill
    for (const [x, y, c] of [[9, 12, ink], [10, 11, ink], [11, 11, ink], [12, 11, ink], [13, 12, ink], [10, 12, "#8a9ab0"], [11, 12, "#8a9ab0"], [12, 12, "#8a9ab0"],
      [9, 13, ink], [10, 13, "#8a9ab0"], [11, 13, ink], [12, 13, "#8a9ab0"], [13, 13, "#cdb27a"], [14, 13, "#cdb27a"], [15, 14, ink], [13, 14, "#cdb27a"], [14, 14, "#cdb27a"]]) px(x, y + DROP, c);
  }
  const inside = (x, y) => { const dx = (x + .5 - 12) / 10.5, dy = (y + .5 - 17) / (y < 17 ? 15.5 : 12.5); return dx * dx + dy * dy <= 1; };
  for (let y = 0; y < 30; y++) for (let x = 0; x < 24; x++) { // an egg: narrower at the top
    if (!inside(x, y)) continue;
    const top = y < crackY(x);
    const ox = open && top ? -2 : 0, oy = open && top ? -DROP : 0; // the lid lifts off and tips aside
    const edge = !inside(x - 1, y) || !inside(x + 1, y) || !inside(x, y - 1) || !inside(x, y + 1);
    const dx = (x - 12) / 10.5, dy = (y - 17) / 14, lit = (dx + .45) ** 2 + (dy + .45) ** 2 < .03; // one small shine
    px(x + ox, y + DROP + oy, edge ? ink : lit ? "#ffffff" : dx + dy > .55 ? shade : shell);
  }
  g.fillStyle = ink; // the crack so far, one piece per click
  for (let i = 1; i <= Math.min(cracks, CRACK.length - 1); i++) {
    const [x0, y0] = CRACK[i - 1], [x1, y1] = CRACK[i];
    for (let k = 0; k <= 8; k++) g.fillRect(Math.round(x0 + (x1 - x0) * k / 8), Math.round(y0 + (y1 - y0) * k / 8) + DROP, 1, 1);
  }
}

function crackSound(n) { // a dry snap, higher with every crack; the last one also chirps
  audio ??= new AudioContext();
  const at = audio.currentTime, len = .09;
  const buf = audio.createBuffer(1, audio.sampleRate * len, audio.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 3;
  const s = audio.createBufferSource(), f = audio.createBiquadFilter(), v = audio.createGain();
  s.buffer = buf; f.type = "bandpass"; f.frequency.value = 1800 + n * 250; f.Q.value = 1.5; v.gain.value = .5;
  s.connect(f).connect(v).connect(audio.destination); s.start(at);
  if (n === CRACKS) for (const [m, t] of [[84, .15], [89, .23]]) {
    const o = audio.createOscillator(), og = audio.createGain();
    o.type = "square"; o.frequency.value = 440 * 2 ** ((m - 69) / 12);
    og.gain.setValueAtTime(.05, at + t); og.gain.exponentialRampToValueAtTime(.001, at + t + .12);
    o.connect(og).connect(audio.destination); o.start(at + t); o.stop(at + t + .13);
  }
}

function openGame() {
  frame.src = "game.html";
  dialog.showModal();
  frame.addEventListener("load", () => frame.focus(), { once: true }); // so the arrow keys reach the game
}
dialog.querySelector(".close").addEventListener("click", () => dialog.close());
dialog.addEventListener("close", () => { frame.src = "about:blank"; egg.focus(); }); // stops the game and its music

egg.addEventListener("click", () => {
  if (cracks >= CRACKS) return openGame(); // already hatched: straight back in
  cracks++;
  crackSound(cracks); draw();
  egg.classList.remove("shake"); void egg.offsetWidth; egg.classList.add("shake");
  status.textContent = cracks < CRACKS ? CLUES[cracks - 1] : "It hatched!"; // never says how many clicks are left
  if (cracks === CRACKS) { egg.setAttribute("aria-label", "A hatched shoebill egg. Play Shoebill Swamp"); setTimeout(openGame, 900); }
});
draw();
