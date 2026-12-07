import { state, $ } from "./state.js";

// Hiệu ứng âm thanh lụm tiền trong game (Coin pickup chime)
export function playCoinSound() {
  try {
    const AudioContextCls = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextCls) return;
    if (!state.audioCtx) state.audioCtx = new AudioContextCls();
    if (state.audioCtx.state === "suspended") state.audioCtx.resume();

    const ctx = state.audioCtx;
    const now = ctx.currentTime;
    // Hai nốt đặc trưng lụm xu (B5 -> E6) + nốt ngân lấp lánh
    const coins = [
      { freq: 987.77, start: 0, dur: 0.09, gain: 0.2 },
      { freq: 1318.51, start: 0.075, dur: 0.34, gain: 0.22 },
      { freq: 1975.53, start: 0.16, dur: 0.28, gain: 0.09 },
    ];
    coins.forEach((c) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(c.freq, now + c.start);
      gain.gain.setValueAtTime(0.001, now + c.start);
      gain.gain.linearRampToValueAtTime(c.gain, now + c.start + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.001, now + c.start + c.dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + c.start);
      osc.stop(now + c.start + c.dur + 0.02);
    });
  } catch {}
}

export function showTruckCoinPopup(amount) {
  const truck = $("truckMover");
  if (!truck) return;
  const pop = document.createElement("div");
  pop.className = "truck-coin-pop";
  pop.textContent = `+${amount}$`;
  truck.appendChild(pop);
  setTimeout(() => pop.remove(), 1600);
}

// ---------------------------------------------------------
// Rich Farm Watering & Sunlight Audio + Visual FX
// ---------------------------------------------------------
export function playFarmSound(type) {
  try {
    const AudioContextCls = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextCls) return;
    if (!state.audioCtx) state.audioCtx = new AudioContextCls();
    if (state.audioCtx.state === "suspended") state.audioCtx.resume();

    const ctx = state.audioCtx;
    const now = ctx.currentTime;

    if (type === "gold") {
      const notes = [880, 1174.66, 1567.98, 1760];
      notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(freq, now + idx * 0.068);
        gain.gain.setValueAtTime(0.001, now + idx * 0.068);
        gain.gain.linearRampToValueAtTime(0.18, now + idx * 0.068 + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.068 + 0.34);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + idx * 0.068);
        osc.stop(now + idx * 0.068 + 0.36);
      });
    } else if (type === "harvest") {
      const notes = [783.99, 1174.66];
      notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, now + idx * 0.085);
        gain.gain.setValueAtTime(0.001, now + idx * 0.085);
        gain.gain.linearRampToValueAtTime(0.17, now + idx * 0.085 + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.085 + 0.3);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + idx * 0.085);
        osc.stop(now + idx * 0.085 + 0.32);
      });
    } else {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(240, now);
      osc.frequency.exponentialRampToValueAtTime(145, now + 0.19);
      gain.gain.setValueAtTime(0.15, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.24);
    }
  } catch {}
}

export function triggerFarmHarvestFx(cropEmoji, isGold = false) {
  playFarmSound(isGold ? "gold" : "harvest");
  const fxLayer = $("fxLayer");
  if (!fxLayer) return;

  const glow = document.createElement("div");
  glow.className = "sun-glow-burst" + (isGold ? " gold" : "");
  fxLayer.appendChild(glow);
  setTimeout(() => glow.remove(), 980);

  const rayCount = isGold ? 12 : 8;
  for (let i = 0; i < rayCount; i++) {
    const ray = document.createElement("div");
    ray.className = "sun-ray";
    const deg = Math.round((360 / rayCount) * i);
    ray.style.setProperty("--ray-deg", `${deg}deg`);
    fxLayer.appendChild(ray);
    setTimeout(() => ray.remove(), 880);
  }

  const ripple = document.createElement("div");
  ripple.className = "water-ripple";
  fxLayer.appendChild(ripple);
  setTimeout(() => ripple.remove(), 880);

  const dropCount = isGold ? 14 : 10;
  for (let i = 0; i < dropCount; i++) {
    const drop = document.createElement("div");
    drop.className = "water-droplet";
    const side = i % 2 === 0 ? 1 : -1;
    const spread = 35 + Math.random() * 115;
    const midX = side * spread * 0.55;
    const endX = side * spread;
    const midY = -(35 + Math.random() * 55);
    const endY = 30 + Math.random() * 65;

    drop.style.left = `calc(50% + ${(Math.random() - 0.5) * 40}px)`;
    drop.style.top = `36%`;
    drop.style.setProperty("--dx-mid", `${Math.round(midX)}px`);
    drop.style.setProperty("--dy-mid", `${Math.round(midY)}px`);
    drop.style.setProperty("--dx-end", `${Math.round(endX)}px`);
    drop.style.setProperty("--dy-end", `${Math.round(endY)}px`);
    drop.style.animationDelay = `${(i % 4) * 0.03}s`;

    fxLayer.appendChild(drop);
    setTimeout(() => drop.remove(), 950);
  }

  const badge = document.createElement("div");
  badge.className = "crop-float-badge";
  badge.textContent = isGold ? `${cropEmoji}⭐` : cropEmoji;
  fxLayer.appendChild(badge);
  setTimeout(() => badge.remove(), 980);
}

export function triggerWeedFailFx() {
  playFarmSound("fail");
  const card = $("focusCard");
  if (!card) return;
  card.classList.remove("weed-shake");
  void card.offsetWidth;
  card.classList.add("weed-shake");
}
