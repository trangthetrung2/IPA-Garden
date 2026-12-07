import { STREAK_TIERS } from "./config.js";
import { $, state, resolvedStreakImages } from "./state.js";

export function probeOptionalImage(candidates, onFound) {
  let idx = 0;
  function tryNext() {
    if (idx >= candidates.length) return;
    const src = candidates[idx++];
    const img = new Image();
    img.onload = () => onFound(src);
    img.onerror = tryNext;
    img.src = src;
  }
  tryNext();
}

export function initCustomVisualAssets(onStreakBadgeLoaded = () => {}) {
  probeOptionalImage(["bg.jpg", "bg.png", "bg.webp", "bg.jpeg"], (src) => {
    const bgEl = $("bgLayer");
    if (!bgEl) return;
    bgEl.style.backgroundImage = `url("${src}")`;
    bgEl.classList.add("active");
  });

  probeOptionalImage(["road-base.png", "road-base.webp", "road-base.jpg", "asset/road/road-base.png"], (src) => {
    const img = $("roadBaseImg");
    const svg = $("roadBaseSvg");
    if (img && svg) {
      img.src = src;
      img.style.display = "block";
      svg.style.display = "none";
    }
  });

  probeOptionalImage(["road-bloom.png", "road-bloom.webp", "road-bloom.jpg", "asset/road/road-bloom.png"], (src) => {
    const img = $("roadBloomImg");
    const svg = $("roadBloomSvg");
    if (img && svg) {
      img.src = src;
      img.style.display = "block";
      svg.style.display = "none";
    }
  });

  probeOptionalImage(["farm-start.png", "farm-start.webp", "farm-start.jpg", "asset/farm/farm1.png"], (src) => {
    const img = $("farmStartImg");
    const fb = $("farmStartFallback");
    if (img && fb) {
      img.src = src;
      img.style.display = "block";
      fb.style.display = "none";
      if (img.parentElement) img.parentElement.classList.add("has-img");
    }
  });

  probeOptionalImage(["truck-mover.png", "truck-mover.webp", "truck-mover.jpg", "asset/truck/truck1.png"], (src) => {
    const img = $("truckMoverImg");
    const fb = $("truckMoverFallback");
    if (img && fb) {
      img.src = src;
      img.style.display = "block";
      fb.style.display = "none";
      const mover = $("truckMover");
      if (mover) mover.classList.add("has-img");
    }
  });

  probeOptionalImage(["city-end.png", "city-end.webp", "city-end.jpg", "asset/city/city1.png"], (src) => {
    const img = $("cityEndImg");
    const fb = $("cityEndFallback");
    if (img && fb) {
      img.src = src;
      img.style.display = "block";
      fb.style.display = "none";
      if (img.parentElement) img.parentElement.classList.add("has-img");
    }
  });

  STREAK_TIERS.forEach((tier) => {
    probeOptionalImage(
      [`streak/${tier.key}.png`, `streak/${tier.key}.webp`, `streak/${tier.key}.jpg`, `streak/${tier.key}.svg`],
      (src) => {
        resolvedStreakImages[tier.key] = src;
        onStreakBadgeLoaded();
      }
    );
  });
}

export function openShopModal() {
  const balEl = $("shopModalBalance");
  if (balEl) balEl.textContent = `${state.money}$`;

  const restoreBox = $("shopStreakRestoreBox");
  if (restoreBox) {
    if (state.missedStreakOffer && state.missedStreakOffer.offeredOnDay === state.farmDay) {
      const off = state.missedStreakOffer;
      restoreBox.style.display = "block";
      $("shopStreakRestoreText").innerHTML = `Bạn đã bỏ lỡ streak <strong>${off.lostStreak} ngày</strong> (${off.missedDays} ngày). Tiêu hao <strong>${off.cost}$</strong> để khôi phục?`;
      $("shopStreakRestoreBtn").textContent = `Khôi phục Streak (-${off.cost}$) • Hiện có ${state.money}$`;
      $("shopStreakRestoreBtn").disabled = state.money < off.cost;
    } else {
      restoreBox.style.display = "none";
    }
  }

  $("shopModal")?.classList.add("show");
}

export function initShop({ onRestoreStreak = () => {} } = {}) {
  $("moneyPill")?.addEventListener("click", openShopModal);
  $("closeShopModalBtn")?.addEventListener("click", () => {
    $("shopModal")?.classList.remove("show");
  });
  $("shopModal")?.addEventListener("click", (e) => {
    if (e.target === $("shopModal")) $("shopModal").classList.remove("show");
  });
  $("shopStreakRestoreBtn")?.addEventListener("click", () => {
    $("shopModal")?.classList.remove("show");
    onRestoreStreak();
  });
}