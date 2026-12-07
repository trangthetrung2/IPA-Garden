import { STREAK_TIERS } from "./config.js";
import {
  $,
  state,
  resolvedStreakImages,
  saveEconomyAndStreak,
  saveOwnedAndSelected,
  escapeHtml,
} from "./state.js";
import { playCoinSound } from "./fx.js";

export const scannedAssets = {
  farm: [],
  truck: [],
  city: [],
};

const ASSET_META = {
  farm: {
    label: "Farm",
    ownedKey: "ownedFarms",
    selectedKey: "selectedFarm",
  },
  truck: {
    label: "Truck",
    ownedKey: "ownedTrucks",
    selectedKey: "selectedTruck",
  },
  city: {
    label: "City",
    ownedKey: "ownedCities",
    selectedKey: "selectedCity",
  },
};

const EXTS = ["png", "webp", "jpg", "jpeg"];

export function parseAssetFileMeta(pathOrName) {
  const file = String(pathOrName || "").split("/").pop() || "";
  const clean = file.replace(/\.(png|webp|jpg|jpeg)$/i, "");
  const m = clean.match(/^(farm|truck|city)(\d+)(?:_(\d+))?$/i);
  if (!m) return null;
  const type = m[1].toLowerCase();
  const index = Number(m[2]);
  const price = m[3] ? Number(m[3]) : 0;
  return {
    type,
    index,
    price,
    id: `${type}${index}`,
    fileKey: clean,
    label: `${ASSET_META[type]?.label || type} ${index}`,
    src: pathOrName,
  };
}

function buildCandidatesForNumber(type, n, priceHintMap = {}) {
  const list = [];
  const roots = ["", `asset/${type}/`];
  const hintPrice = Object.prototype.hasOwnProperty.call(priceHintMap, n) ? priceHintMap[n] : null;

  roots.forEach((root) => {
    if (hintPrice !== null && hintPrice !== undefined) {
      EXTS.forEach((ext) => list.push(`${root}${type}${n}_${hintPrice}.${ext}`));
    }
    EXTS.forEach((ext) => list.push(`${root}${type}${n}.${ext}`));
  });
  return list;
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

// Quét 1, 2, 3... tới số nào không có thì dừng ngay
export async function scanSequenceForType(type, priceHintMap = {}) {
  const found = [];
  let n = 1;

  while (n <= 99) {
    const candidates = buildCandidatesForNumber(type, n, priceHintMap);
    const item = await new Promise((resolve) => {
      probeOptionalImage(
        candidates,
        (src) => {
          const parsed = parseAssetFileMeta(src);
          resolve(
            parsed || {
              type,
              index: n,
              price: Number(priceHintMap[n]) || 0,
              id: `${type}${n}`,
              fileKey: `${type}${n}`,
              label: `${ASSET_META[type]?.label || type} ${n}`,
              src,
            }
          );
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
  const meta = ASSET_META[type];
  if (!meta) return [];
  const ownedSet = state[meta.ownedKey];
  if (!(ownedSet instanceof Set)) return [];
  return (scannedAssets[type] || []).filter(
    (it) => ownedSet.has(it.id) || ownedSet.has(it.fileKey)
  );
}

// Những cái quét ra được mà KHÔNG CÓ trong đồ mình đang có
export function getUnownedItems(type) {
  const meta = ASSET_META[type];
  if (!meta) return [];
  const ownedSet = state[meta.ownedKey];
  if (!(ownedSet instanceof Set)) return [...(scannedAssets[type] || [])];
  return (scannedAssets[type] || []).filter(
    (it) => !ownedSet.has(it.id) && !ownedSet.has(it.fileKey)
  );
}

export function selectOwnedItem(type, itemId, onAfterChange = () => {}) {
  const meta = ASSET_META[type];
  if (!meta) return;
  const item = getOwnedItems(type).find((it) => it.id === itemId || it.fileKey === itemId);
  if (!item) return;
  state[meta.selectedKey] = item.id;
  saveOwnedAndSelected();
  playCoinSound();
  onAfterChange(type, item);
}

export function buyUnownedItem(type, itemId, onAfterChange = () => {}) {
  const meta = ASSET_META[type];
  if (!meta) return { ok: false, reason: "invalid-type" };
  const item = (scannedAssets[type] || []).find((it) => it.id === itemId || it.fileKey === itemId);
  if (!item) return { ok: false, reason: "not-found" };

  const ownedSet = state[meta.ownedKey];
  if (ownedSet.has(item.id) || ownedSet.has(item.fileKey)) {
    state[meta.selectedKey] = item.id;
    saveOwnedAndSelected();
    onAfterChange(type, item);
    return { ok: true, alreadyOwned: true, item };
  }

  if (state.money < item.price) {
    return { ok: false, reason: "not-enough-money", item };
  }

  state.money -= item.price;
  ownedSet.add(item.id);
  state[meta.selectedKey] = item.id;
  saveEconomyAndStreak();
  saveOwnedAndSelected();
  playCoinSound();
  onAfterChange(type, item);
  return { ok: true, item };
}

export function initCustomVisualAssets(
  onStreakBadgeLoaded = () => {},
  onAssetsScanned = () => {},
  priceHintsByType = {}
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
    scanSequenceForType("farm", priceHintsByType.farm || {}),
    scanSequenceForType("truck", priceHintsByType.truck || {}),
    scanSequenceForType("city", priceHintsByType.city || {}),
  ]).then(() => onAssetsScanned(scannedAssets));
}

function renderOwnedCategoryHtml(type, title) {
  const meta = ASSET_META[type];
  const items = getOwnedItems(type);
  if (!items.length) return "";
  const selectedId = state[meta.selectedKey];

  const cardsHtml = items
    .map((it) => {
      const isSelected = it.id === selectedId || it.fileKey === selectedId;
      return `
        <button type="button" class="owned-card-btn${isSelected ? " active" : ""}" data-type="${type}" data-id="${escapeHtml(it.id)}">
          <img src="${escapeHtml(it.src)}" alt="${escapeHtml(it.label)}" />
          <span>${escapeHtml(it.label)}</span>
        </button>
      `;
    })
    .join("");

  return `
    <div class="owned-category-block">
      <div class="owned-category-title">${escapeHtml(title)}</div>
      <div class="owned-category-grid">${cardsHtml}</div>
    </div>
  `;
}

// Bấm vào Tiền -> chỉ hiện những gì mình ĐÃ CÓ để chọn Farm / Truck / City
export function openShopModal(onAfterChange = () => {}) {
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
    const sections = [
      renderOwnedCategoryHtml("farm", "Farm"),
      renderOwnedCategoryHtml("truck", "Truck"),
      renderOwnedCategoryHtml("city", "City"),
    ].filter(Boolean);

    ownedBox.innerHTML = sections.length
      ? sections.join("")
      : `<div class="shop-coming-box">Chưa có Farm, Truck hoặc City nào đã sở hữu.</div>`;

    ownedBox.querySelectorAll(".owned-card-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        selectOwnedItem(btn.dataset.type, btn.dataset.id, (t, it) => {
          openShopModal(onAfterChange);
          onAfterChange(t, it);
        });
      });
    });
  }

  $("shopModal")?.classList.add("show");
}

export function initShop({ onRestoreStreak = () => {}, onAfterChange = () => {} } = {}) {
  $("moneyPill")?.addEventListener("click", () => openShopModal(onAfterChange));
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