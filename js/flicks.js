// Tells a new flick from the glide of the last one. After a trackpad flick, the
// computer keeps sending scroll events for a second or two, and nothing in them says
// whether fingers are still moving. Their speed does, though:
//   - a glide only slows down, and very smoothly
//   - fingers landing on the trackpad cut the glide short, so the speed suddenly drops
//   - a new flick starts with small steps, then speeds up
// A busy computer can disguise this in two ways. It may combine several events into
// one big one, so this mostly compares speeds (pixels per millisecond), not sizes. Or
// it may deliver an event late and the next few in a burst, which looks like a drop
// and then a rise. But a late event is still full size, and a new flick's first isn't.
const SMOOTH_MS = 40;    // how much to even out the speed; higher is steadier but slower to react
const PAUSE_MS = 300;    // after this long with no scrolling, the next event is always a new flick
const CUT = 0.25;        // dropping below this share of the speed means fingers stopped the glide
const STEADY_EVENTS = 5; // this many smooth events in a row mean it's gliding

// Returns a function to call on every scroll event. Its answer:
//   0 = same flick as before, 1 = new flick after a pause, 2 = new flick with no pause
export function watchFlicks() {
  let lastTime = -Infinity;
  let lastDir = 0;
  let lastSize = 0;
  let speed = 0;      // smoothed
  let slowest = 0;    // the lowest speed so far in this glide
  let steady = 0;     // smooth events in a row
  let gliding = false;
  let owed = 0;       // pixels that a late event left out

  function check(gap, now, dir, size) {
    if (gap > PAUSE_MS) return 1;
    if (dir !== lastDir) return 2;
    // Before it's clearly gliding, or when it's slow, a sudden drop needs a short gap too.
    const enoughGap = speed > 0.3 ? gliding || gap >= 40 : gap > 100;
    return enoughGap && now < speed * CUT && size < lastSize / 2 ? 2 : 0;
  }

  return (time, delta) => {
    const gap = time - lastTime;
    const dir = Math.sign(delta);
    const size = Math.abs(delta);
    let now = size / (gap > PAUSE_MS ? 16 : Math.max(gap, 8)); // trackpads wait at least 8 ms
    let answer = check(gap, now, dir, size);
    // A full-size event after a gap was just late, so don't count it as slowing down.
    // The scrolling it left out comes next, in a burst, so don't count that as speeding up.
    if (gap > PAUSE_MS || answer) {
      owed = 0;
    } else if (gliding && gap > 25 && size > lastSize / 2 && now < speed * 0.85) {
      owed += (speed - now) * gap;
      now = speed * 0.85;
    } else if (owed > 0 && now > speed) {
      owed -= size - speed * gap;
      now = speed;
    }

    const before = speed;
    const keep = Math.exp(-Math.min(gap, PAUSE_MS) / SMOOTH_MS);
    speed = before * keep + now * (1 - keep);
    if (!answer && gliding && speed > slowest * 1.5 + 0.2) answer = 2; // it sped up

    if (answer) {
      steady = 0;
      gliding = false;
    } else {
      steady = now < before * 1.1 && now > before * 0.5 ? steady + 1 : 0;
      if (!gliding && steady >= STEADY_EVENTS) {
        gliding = true;
        slowest = speed;
      }
    }
    if (gliding) slowest = Math.min(slowest, speed);
    lastTime = time;
    lastDir = dir;
    lastSize = size;
    return answer;
  };
}
