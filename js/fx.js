import { $ } from "./state.js";

let audioCtx = null;

function getAudioCtx() {
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) {
    audioCtx = new Ctx();
  }
  if (audioCtx.state === "suspended") {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

export function playCoinSound() {
  try {
    const ctx = getAudioCtx();
    if (!ctx) return;

    const now = ctx.currentTime;
    const notes = [987.77, 1318.51]; // B5 -> E6

    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, now + idx * 0.085);

      gain.gain.setValueAtTime(0.0001, now + idx * 0.085);
      gain.gain.exponentialRampToValueAtTime(0.18, now + idx * 0.085 + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.085 + 0.34);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(now + idx * 0.085);
      osc.stop(now + idx * 0.085 + 0.36);
    });
  } catch {
    // Ignore audio restriction errors
  }
}

export function showTruckCoinPopup(amount) {
  const truck = $("truckMover");
  if (!truck || amount <= 0) return;

  const pop = document.createElement("div");
  pop.className = "truck-coin-pop";
  pop.textContent = `+${amount}$`;
  truck.appendChild(pop);

  setTimeout(() => {
    pop.remove();
  }, 1600);
}

export function triggerFarmHarvestFx(cropEmoji = "🌾", isGold = false, options = {}) {
  if (options.failed) {
    const card = $("focusCard");
    if (!card) return;
    card.classList.remove("weed-shake");
    void card.offsetWidth;
    card.classList.add("weed-shake");
    setTimeout(() => card.classList.remove("weed-shake"), 460);
    return;
  }

  const layer = $("fxLayer");
  if (!layer) return;

  const spawned = [];

  // 1. Sunlight burst
  const burst = document.createElement("div");
  burst.className = `sun-glow-burst${isGold ? " gold" : ""}`;
  layer.appendChild(burst);
  spawned.push(burst);

  // 2. Sun rays
  const rayCount = 8;
  for (let i = 0; i < rayCount; i++) {
    const ray = document.createElement("div");
    ray.className = "sun-ray";
    ray.style.setProperty("--ray-deg", `${(360 / rayCount) * i}deg`);
    layer.appendChild(ray);
    spawned.push(ray);
  }

  // 3. Water droplets
  for (let i = 0; i < 10; i++) {
    const drop = document.createElement("div");
    drop.className = "water-droplet";
    const startLeft = 22 + Math.random() * 56;
    const startTop = 18 + Math.random() * 24;
    const spreadX = (Math.random() - 0.5) * 120;
    drop.style.left = `${startLeft}%`;
    drop.style.top = `${startTop}%`;
    drop.style.setProperty("--dx-mid", `${spreadX * 0.55}px`);
    drop.style.setProperty("--dy-mid", `${-18 - Math.random() * 18}px`);
    drop.style.setProperty("--dx-end", `${spreadX}px`);
    drop.style.setProperty("--dy-end", `${44 + Math.random() * 34}px`);
    layer.appendChild(drop);
    spawned.push(drop);
  }

  // 4. Water ripple
  const ripple = document.createElement("div");
  ripple.className = "water-ripple";
  layer.appendChild(ripple);
  spawned.push(ripple);

  // 5. 2x Larger Harvest Crop / Gold Star Badge (1.45s duration = 50% longer)
  const badge = document.createElement("div");
  badge.className = "crop-float-badge";
  badge.textContent = isGold ? `${cropEmoji} ⭐` : cropEmoji;
  layer.appendChild(badge);

  setTimeout(() => {
    spawned.forEach((el) => el.remove());
  }, 1000);

  setTimeout(() => {
    badge.remove();
  }, 1520);
}