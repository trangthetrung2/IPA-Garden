import { STREAK_TIERS } from "./config.js";
import { $, state, resolvedStreakImages, saveEconomyAndStreak, saveOwnedAndSelected, escapeHtml } from "./state.js";
import { playCoinSound } from "./fx.js";

export const scannedAssets = {
  farm: [],
  truck: [],
  city: [],
};

const TYPE_CONFIG = {
  farm: {
    label: "Farm",
    ownedSetKey: "ownedFarms",
    selectedKey: "selectedFarm",
    candidates: (n) => [
      `farm${n}.png`, `farm${n}.webp`, `farm${n}.jpg`,
      `asset/farm/farm${n}.png`, `asset/farm/farm${n}.webp`, `asset/farm/farm${n}.jpg`,
    ],
  },
  truck: {
    label: "Truck",
    ownedSetKey: "ownedTrucks",
    selectedKey: "selectedTruck",
    candidates: (n) => [
      `truck${n}.png`, `truck${n}.webp`, `truck${n}.jpg`,
      `asset/truck/truck${n}.png`, `asset/truck/truck${n}.webp`, `asset/truck/truck${n}.jpg`,
    ],
  },
  city: {
    label: "City",
    ownedSetKey: "ownedCities",
    selectedKey: "selectedCity",
    candidates: (n) => [
      `city${n}.png`, `city${n}.webp`, `city${n}.jpg`,
      `asset/city/city${n}.png`, `asset/city/city${n}.webp`, `city${n}.jpg`,
    ],
  },
};

export function parsePriceFromName(nameOrPath) {
  const base = String(nameOrPath || "").split("/").pop() || "";
  const clean = base.replace(/\.(png|webp|jpg|jpeg)$/i, "");
  const m = clean.match(/^(?:farm|truck|city)\d+_(\d+)$/i);
  return m ? Number(m[1]) : 0;
}

export function probeOptionalImage(candidates, onFound, onNotFound = () => {}) {
  let idx = 0;
  function tryNext() {
    if (idx >= candidates.length) {
      onNotFound();
      return;
    }
    const src = candidates[idx++];
    const img = new Image();
    img.onload = () => onFound(src);
    img.onerror = tryNext;
    img.src = src;
  }
  tryNext();
}

// Quét lần lượt 1, 2, 3...; tới số nào không có ảnh thì dừng ngay
export async function scanNumberedAssets(type, extraCandidatesByIndex = {}) {
  const cfg = TYPE_CONFIG[type];
  if (!cfg) return [];

  const found = [];
  let n = 1;

  while (n <= 99) {
    const extra = Array.isArray(extraCandidatesByIndex[n]) ? extraCandidatesByIndex[n] : [];
    const list = [...extra, ...cfg.candidates(n)];

    const item = await new Promise((resolve) => {
      probeOptionalImage(
        list,
        (src) => {
          const base = src.split("/").pop().replace(/\.(png|webp|jpg|jpeg)$/i, "");
          resolve({
            type,
            index: n,
            id: `${type}${n}`,
            fileKey: base,
            label: `${cfg.label} ${n}`,
            price: parsePriceFromName(src),
            src,
          });
        },
        () => resolve(null)
      );
    });

    if (!item) break;
    found.push(item);
    n += 1;
  }

  scannedAssets[type] = found;
  return found;
}

export function getOwnedItems(type) {
  const cfg = TYPE_CONFIG[type];
  if (!cfg) return [];
  const ownedSet = state[cfg.ownedSetKey];
  return (scannedAssets[type] || []).filter(
    (it) => ownedSet.has(it.id) || ownedSet.has(it.fileKey)
  );
}

// Chỉ lấy những cái quét ra được mà KHÔNG CÓ trong danh sách đã sở hữu
export function getUnownedItems(type) {
  const cfg = TYPE_CONFIG[type];
  if (!cfg) return [];
  const ownedSet = state[cfg.ownedSetKey];
  return (scannedAssets[type] || []).filter(
    (it) => !ownedSet.has(it.id) && !ownedSet.has(it.fileKey)
  );
}

export function buyScannedItem(type, itemId, onUpdated = () => {}) {
  const cfg = TYPE_CONFIG[type];
  if (!cfg) return { ok: false };
  const item = (scannedAssets[type] || []).find((it) => it.id === itemId || it.fileKey === itemId);
  if (!item) return { ok: false, reason: "not-found" };

  const ownedSet = state[cfg.ownedSetKey];
  if (ownedSet.has(item.id) || ownedSet.has(item.fileKey)) {
    state[cfg.selectedKey] = item.id;
    saveOwnedAndSelected();
    onUpdated(type, item);
    return { ok: true, alreadyOwned: true, item };
  }

  if (state.money < item.price) {
    return { ok: false, reason: "insufficient-funds", item };
  }

  state.money -= item.price;
  ownedSet.add(item.id);
  state[cfg.selectedKey] = item.id;
  saveEconomyAndStreak();
  saveOwnedAndSelected();
  playCoinSound();
  onUpdated(type, item);
  return { ok: true, item };
}

export function selectOwnedItem(type, itemId, onUpdated = () => {}) {
  const cfg = TYPE_CONFIG[type];
  if (!cfg) return;
  const item = getOwnedItems(type).find((it) => it.id === itemId || it.fileKey === itemId);
  if (!item) return;
  state[cfg.selectedKey] = item.id;
  saveOwnedAndSelected();
  playCoinSound();
  onUpdated(type, item);
}

export function initCustomVisualAssets(
  onStreakBadgeLoaded = () => {},
  onAssetsScanned = () => {},
  extraCandidatesByType = {}
) {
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

  Promise.all([
    scanNumberedAssets("farm", extraCandidatesByType.farm || {}),
    scanNumberedAssets("truck", extraCandidatesByType.truck || {}),
    scanNumberedAssets("city", extraCandidatesByType.city || {}),
  ]).then(() => onAssetsScanned(scannedAssets));
}

function renderOwnedGroupHtml(type, title) {
  const cfg = TYPE_CONFIG[type];
  const items = getOwnedItems(type);
  if (!items.length) return "";
  const activeId = state[cfg.selectedKey];

  const cards = items
    .map((it) => {
      const active = it.id === activeId || it.fileKey === activeId ? " active" : "";
      return `
        <button type="button" class="owned-pick-btn${active}" data-type="${type}" data-id="${escapeHtml(it.id)}">
          <img src="${escapeHtml(it.src)}" alt="${escapeHtml(it.label)}" />
          <span>${escapeHtml(it.label)}</span>
        </button>
      `;
    })
    .join("");

  return `
    <div class="owned-group">
      <div class="owned-group-title">${escapeHtml(title)}</div>
      <div class="owned-group-grid">${cards}</div>
    </div>
  `;
}

// Bấm vào Tiền -> chỉ hiển thị những món đã sở hữu để chọn Farm / Truck / City
export function openShopModal(onSelectOwned = () => {}) {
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

  const ownedBox = $("shopOwnedBox");
  if (ownedBox) {
    const html = [
      renderOwnedGroupHtml("farm", "Farm"),
      renderOwnedGroupHtml("truck", "Truck"),
      renderOwnedGroupHtml("city", "City"),
    ]
      .filter(Boolean)
      .join("");

    ownedBox.innerHTML = html || `<div class="shop-coming-box">Chưa có món nào đã sở hữu.</div>`;

    ownedBox.querySelectorAll(".owned-pick-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        selectOwnedItem(btn.dataset.type, btn.dataset.id, (t, it) => {
          openShopModal(onSelectOwned);
          onSelectOwned(t, it);
        });
      });
    });
  }

  $("shopModal")?.classList.add("show");
}

export function initShop({ onRestoreStreak = () => {}, onSelectOwned = () => {} } = {}) {
  $("moneyPill")?.addEventListener("click", () => openShopModal(onSelectOwned));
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