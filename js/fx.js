
import { $ } from "./state.js";

// =========================================================
// SFX AUDIO MANAGER
// AudioContext độc lập với hệ thống ghi âm.
// =========================================================

let sfxCtx = null;

function getSfxContext() {
  const AudioContextCls =
    window.AudioContext || window.webkitAudioContext;

  if (!AudioContextCls) return null;

  if (!sfxCtx || sfxCtx.state === "closed") {
    sfxCtx = new AudioContextCls();
  }

  return sfxCtx;
}

// Mở khóa âm thanh từ tương tác trực tiếp của người dùng.
function unlockSfx() {
  try {
    const ctx = getSfxContext();

    if (!ctx) return;

    if (ctx.state !== "running") {
      ctx.resume().catch(err => {
        console.warn("[SFX] Resume:", err);
      });
    }
  } catch (err) {
    console.warn("[SFX] Unlock:", err);
  }
}

// Đảm bảo AudioContext hoạt động trước khi phát âm thanh.
async function getReadySfxContext() {
  let timer = null;

  try {
    if (document.hidden) return null;

    const ctx = getSfxContext();

    if (!ctx) return null;

    if (ctx.state !== "running") {
      await Promise.race([
        ctx.resume(),
        new Promise(resolve => {
          timer = setTimeout(resolve, 1500);
        }),
      ]);
    }

    if (ctx.state !== "running") {
      console.warn("[SFX] AudioContext:", ctx.state);
      return null;
    }

    return ctx;

  } catch (err) {
    console.warn("[SFX] AudioContext:", err);
    return null;

  } finally {
    if (timer !== null) {
      clearTimeout(timer);
    }
  }
}

// =========================================================
// AUDIO UNLOCK EVENTS
// Hỗ trợ Chrome, Safari, iPhone và Android.
// =========================================================

document.addEventListener(
  "pointerup",
  unlockSfx,
  true
);

document.addEventListener(
  "touchend",
  unlockSfx,
  { capture: true, passive: true }
);

document.addEventListener(
  "click",
  unlockSfx,
  true
);

document.addEventListener(
  "keydown",
  unlockSfx,
  true
);

// Thử khôi phục khi quay lại ứng dụng.
document.addEventListener("visibilitychange", () => {
  if (!document.hidden && sfxCtx) {
    unlockSfx();
  }
});

// Khôi phục khi quay lại trang.
window.addEventListener("pageshow", () => {
  if (sfxCtx) {
    unlockSfx();
  }
});

// Khôi phục khi cửa sổ lấy lại focus.
window.addEventListener("focus", () => {
  if (sfxCtx) {
    unlockSfx();
  }
});

// =========================================================
// CLEANUP AUDIO NODES
// =========================================================

function cleanupAudioNodes(osc, gain) {
  osc.onended = () => {
    try {
      osc.disconnect();
    } catch {}

    try {
      gain.disconnect();
    } catch {}

    osc.onended = null;
  };
}

// =========================================================
// COIN PICKUP SOUND
// Hiệu ứng âm thanh nhận tiền.
// =========================================================

export async function playCoinSound() {
  try {
    const ctx = await getReadySfxContext();

    if (!ctx) return;

    const now = ctx.currentTime;

    // Giữ nguyên giai điệu nhận tiền.
    // B5 -> E6 + nốt ngân lấp lánh.

    const coins = [
      {
        freq: 987.77,
        start: 0,
        dur: 0.09,
        gain: 0.2,
      },
      {
        freq: 1318.51,
        start: 0.075,
        dur: 0.34,
        gain: 0.22,
      },
      {
        freq: 1975.53,
        start: 0.16,
        dur: 0.28,
        gain: 0.09,
      },
    ];

    coins.forEach(c => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = "sine";

      osc.frequency.setValueAtTime(
        c.freq,
        now + c.start
      );

      gain.gain.setValueAtTime(
        0.001,
        now + c.start
      );

      gain.gain.linearRampToValueAtTime(
        c.gain,
        now + c.start + 0.012
      );

      gain.gain.exponentialRampToValueAtTime(
        0.001,
        now + c.start + c.dur
      );

      osc.connect(gain);
      gain.connect(ctx.destination);

      cleanupAudioNodes(osc, gain);

      osc.start(now + c.start);
      osc.stop(now + c.start + c.dur + 0.02);
    });

  } catch (err) {
    console.warn("[SFX] Coin sound:", err);
  }
}

// =========================================================
// TRUCK COIN POPUP
// Hiệu ứng số tiền nổi lên trên xe.
// =========================================================

export function showTruckCoinPopup(amount) {
  const truck = $("truckMover");

  if (!truck) return;

  const pop = document.createElement("div");

  pop.className = "truck-coin-pop";
  pop.textContent = `+${amount}$`;

  truck.appendChild(pop);

  setTimeout(() => {
    pop.remove();
  }, 1600);
}

// =========================================================
// FARM SOUNDS
// Gold / Harvest / Fail
// =========================================================

export async function playFarmSound(type) {
  try {
    const ctx = await getReadySfxContext();

    if (!ctx) return;

    const now = ctx.currentTime;

    // -----------------------------------------------------
    // GOLD STAR SOUND
    // -----------------------------------------------------

    if (type === "gold") {
      const notes = [
        880,
        1174.66,
        1567.98,
        1760,
      ];

      notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();

        const start = now + idx * 0.068;

        osc.type = "triangle";

        osc.frequency.setValueAtTime(
          freq,
          start
        );

        gain.gain.setValueAtTime(
          0.001,
          start
        );

        gain.gain.linearRampToValueAtTime(
          0.18,
          start + 0.015
        );

        gain.gain.exponentialRampToValueAtTime(
          0.001,
          start + 0.34
        );

        osc.connect(gain);
        gain.connect(ctx.destination);

        cleanupAudioNodes(osc, gain);

        osc.start(start);
        osc.stop(start + 0.36);
      });

    // -----------------------------------------------------
    // NORMAL HARVEST SOUND
    // -----------------------------------------------------

    } else if (type === "harvest") {
      const notes = [
        783.99,
        1174.66,
      ];

      notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();

        const start = now + idx * 0.085;

        osc.type = "sine";

        osc.frequency.setValueAtTime(
          freq,
          start
        );

        gain.gain.setValueAtTime(
          0.001,
          start
        );

        gain.gain.linearRampToValueAtTime(
          0.17,
          start + 0.015
        );

        gain.gain.exponentialRampToValueAtTime(
          0.001,
          start + 0.3
        );

        osc.connect(gain);
        gain.connect(ctx.destination);

        cleanupAudioNodes(osc, gain);

        osc.start(start);
        osc.stop(start + 0.32);
      });

    // -----------------------------------------------------
    // FAILED PRONUNCIATION SOUND
    // -----------------------------------------------------

    } else {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = "triangle";

      osc.frequency.setValueAtTime(
        240,
        now
      );

      osc.frequency.exponentialRampToValueAtTime(
        145,
        now + 0.19
      );

      gain.gain.setValueAtTime(
        0.15,
        now
      );

      gain.gain.exponentialRampToValueAtTime(
        0.001,
        now + 0.22
      );

      osc.connect(gain);
      gain.connect(ctx.destination);

      cleanupAudioNodes(osc, gain);

      osc.start(now);
      osc.stop(now + 0.24);
    }

  } catch (err) {
    console.warn("[SFX] Farm sound:", err);
  }
}

// =========================================================
// FARM HARVEST VISUAL EFFECT
// Ánh sáng, tưới nước và nông sản.
// =========================================================

export function triggerFarmHarvestFx(
  cropEmoji,
  isGold = false
) {
  // Phát âm thanh độc lập với hiệu ứng hình ảnh.
  playFarmSound(
    isGold ? "gold" : "harvest"
  );

  const fxLayer = $("fxLayer");

  if (!fxLayer) return;

  // -----------------------------------------------------
  // SUN GLOW
  // -----------------------------------------------------

  const glow = document.createElement("div");

  glow.className =
    "sun-glow-burst" + (isGold ? " gold" : "");

  fxLayer.appendChild(glow);

  setTimeout(() => {
    glow.remove();
  }, 980);

  // -----------------------------------------------------
  // SUN RAYS
  // -----------------------------------------------------

  const rayCount = isGold ? 12 : 8;

  for (let i = 0; i < rayCount; i++) {
    const ray = document.createElement("div");

    ray.className = "sun-ray";

    const deg = Math.round(
      (360 / rayCount) * i
    );

    ray.style.setProperty(
      "--ray-deg",
      `${deg}deg`
    );

    fxLayer.appendChild(ray);

    setTimeout(() => {
      ray.remove();
    }, 880);
  }

  // -----------------------------------------------------
  // WATER RIPPLE
  // -----------------------------------------------------

  const ripple = document.createElement("div");

  ripple.className = "water-ripple";

  fxLayer.appendChild(ripple);

  setTimeout(() => {
    ripple.remove();
  }, 880);

  // -----------------------------------------------------
  // WATER DROPLETS
  // -----------------------------------------------------

  const dropCount = isGold ? 14 : 10;

  for (let i = 0; i < dropCount; i++) {
    const drop = document.createElement("div");

    drop.className = "water-droplet";

    const side =
      i % 2 === 0 ? 1 : -1;

    const spread =
      35 + Math.random() * 115;

    const midX =
      side * spread * 0.55;

    const endX =
      side * spread;

    const midY =
      -(35 + Math.random() * 55);

    const endY =
      30 + Math.random() * 65;

    drop.style.left =
      `calc(50% + ${(Math.random() - 0.5) * 40}px)`;

    drop.style.top = "36%";

    drop.style.setProperty(
      "--dx-mid",
      `${Math.round(midX)}px`
    );

    drop.style.setProperty(
      "--dy-mid",
      `${Math.round(midY)}px`
    );

    drop.style.setProperty(
      "--dx-end",
      `${Math.round(endX)}px`
    );

    drop.style.setProperty(
      "--dy-end",
      `${Math.round(endY)}px`
    );

    drop.style.animationDelay =
      `${(i % 4) * 0.03}s`;

    fxLayer.appendChild(drop);

    setTimeout(() => {
      drop.remove();
    }, 950);
  }

  // -----------------------------------------------------
  // FLOATING CROP BADGE
  // -----------------------------------------------------

  const badge = document.createElement("div");

  badge.className = "crop-float-badge";

  badge.textContent = isGold
    ? `${cropEmoji}⭐`
    : cropEmoji;

  fxLayer.appendChild(badge);

  setTimeout(() => {
    badge.remove();
  }, 980);
}

// =========================================================
// FAILED PRONUNCIATION VISUAL EFFECT
// =========================================================

export function triggerWeedFailFx() {
  playFarmSound("fail");

  const card = $("focusCard");

  if (!card) return;

  card.classList.remove("weed-shake");

  void card.offsetWidth;

  card.classList.add("weed-shake");
}
