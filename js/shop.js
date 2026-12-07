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

export const DEFAULT_PRICE_BY_INDEX = {
  farm: {},
  truck: {
    2: 2000,
    3: 2000,
    4: 5000,
    5: 10000,
  },
  city: {},
};

const ASSET_META = {
  farm: {
    ownedKey: "ownedFarms",
    selectedKey: "selectedFarm",
  },
  truck: {
    ownedKey: "ownedTrucks",
    selectedKey: "selectedTruck",
  },
  city: {
    ownedKey: "ownedCities",
    selectedKey: "selectedCity",
  },
};

const EXTS = ["png", "webp", "jpg", "jpeg"];
let currentBagCategory = "farm";

export function parsePriceFromName(pathOrName) {
  const file = String(pathOrName || "").split("/").pop() || "";
  const clean = file.replace(/\.(png|webp|jpg|jpeg)$/i, "");
  const m = clean.match(/^(?:farm|truck|city)\d+_(\d+)$/i);
  return m ? Number(m[1]) : 0;
}

function buildCandidatesForNumber(type, n, priceHint = null) {
  const list = [];
  const roots = [`${type}/`, ""];

  if (priceHint !== null && priceHint !== undefined) {
    roots.forEach((root) => {
      EXTS.forEach((ext) => list.push(`${root}${type}${n}_${priceHint}.${ext}`));
    });
  }
  roots.forEach((root) => {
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

export async function scanSequenceForType(type, priceHintMap = DEFAULT_PRICE_BY_INDEX[type] || {}) {
  const found = [];
  let n = 1;

  while (n <= 99) {
    const hint = Object.prototype.hasOwnProperty.call(priceHintMap, n) ? priceHintMap[n] : null;
    const candidates = buildCandidatesForNumber(type, n, hint);

    const item = await new Promise((resolve) => {
      probeOptionalImage(
        candidates,
        (src) => {
          const file = src.split("/").pop().replace(/\.(png|webp|jpg|jpeg)$/i, "");
          const parsedPrice = parsePriceFromName(src);
          resolve({
            type,
            index: n,
            id: `${type}${n}`,
            fileKey: file,
            price: parsedPrice || Number(hint) || 0,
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
  const meta = ASSET_META[type];
  if (!meta) return [];
  const ownedSet = state[meta.ownedKey];
  if (!(ownedSet instanceof Set)) return [];
  return (scannedAssets[type] || []).filter(
    (it) => ownedSet.has(it.id) || ownedSet.has(it.fileKey)
  );
}

export function getUnownedItems(type) {
  const meta = ASSET_META[type];
  if (!meta) return [];
  const ownedSet = state[meta.ownedKey];
  if (!(ownedSet instanceof Set)) return [...(scannedAssets[type] || [])];
  return (scannedAssets[type] || []).filter(
    (it) => !ownedSet.has(it.id) && !ownedSet.has(it.fileKey)
  );
}


function applySelectedAsset(type) {
  const meta = ASSET_META[type];
  const item = getOwnedItems(type).find(it => it.id === state[meta.selectedKey] || it.fileKey === state[meta.selectedKey]);
  if (!item) return;
  const ids = { farm: ["farmStartImg", "farmStartFallback", "farmStartNode"], truck: ["truckMoverImg", "truckMoverFallback", "truckMover"], city: ["cityEndImg", "cityEndFallback", "cityEndNode"] }[type];
  const [img, fallback, node] = ids.map($);
  if (!img || !fallback || !node) return;
  img.src = item.src;
  img.style.display = "block";
  fallback.style.display = "none";
  node.classList.add("has-img");
}

export function selectOwnedItem(type, itemId, onAfterChange = () => {}) {
  const meta = ASSET_META[type];
  if (!meta) return;
  const item = getOwnedItems(type).find((it) => it.id === itemId || it.fileKey === itemId);
  if (!item) return;
  state[meta.selectedKey] = item.id;
  saveOwnedAndSelected();
  applySelectedAsset(type);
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
    applySelectedAsset(type);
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
  applySelectedAsset(type);
  playCoinSound();
  onAfterChange(type, item);
  return { ok: true, item };
}

export function initCustomVisualAssets(
  onStreakBadgeLoaded = () => {},
  onAssetsScanned = () => {},
  priceHintsByType = DEFAULT_PRICE_BY_INDEX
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

  probeOptionalImage(["farm-start.png", "farm-start.webp", "farm-start.jpg", "farm/farm1.png"], (src) => {
    if (getOwnedItems("farm").some(it => it.id === state[ASSET_META["farm"].selectedKey])) { applySelectedAsset("farm"); return; }
    const img = $("farmStartImg");
    const fb = $("farmStartFallback");
    if (img && fb) {
      img.src = src;
      img.style.display = "block";
      fb.style.display = "none";
      if (img.parentElement) img.parentElement.classList.add("has-img");
    }
  });

  probeOptionalImage(["truck-mover.png", "truck-mover.webp", "truck-mover.jpg", "truck/truck1.png"], (src) => {
    if (getOwnedItems("truck").some(it => it.id === state[ASSET_META["truck"].selectedKey])) { applySelectedAsset("truck"); return; }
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

  probeOptionalImage(["city-end.png", "city-end.webp", "city-end.jpg", "city/city1.png"], (src) => {
    if (getOwnedItems("city").some(it => it.id === state[ASSET_META["city"].selectedKey])) { applySelectedAsset("city"); return; }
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
    scanSequenceForType("farm", priceHintsByType.farm || DEFAULT_PRICE_BY_INDEX.farm),
    scanSequenceForType("truck", priceHintsByType.truck || DEFAULT_PRICE_BY_INDEX.truck),
    scanSequenceForType("city", priceHintsByType.city || DEFAULT_PRICE_BY_INDEX.city),
  ]).then(() => {
    ["farm", "truck", "city"].forEach(applySelectedAsset);
    onAssetsScanned(scannedAssets);
  });
}

function renderBagCategoryGrid(type) {
  const meta = ASSET_META[type];
  const items = getOwnedItems(type);
  if (!items.length) return `<div class="shop-coming-box">Trống</div>`;
  const selectedId = state[meta.selectedKey];

  const cards = items
    .map((it) => {
      const isSelected = it.id === selectedId || it.fileKey === selectedId;
      return `
        <button
          type="button"
          class="bag-img-btn${isSelected ? " active" : ""}"
          data-type="${type}"
          data-id="${escapeHtml(it.id)}"
          style="width:68px;height:68px;padding:4px;border-radius:10px;display:inline-flex;align-items:center;justify-content:center;background:rgba(15,23,42,0.85);border:2px solid ${isSelected ? "#fde047" : "rgba(148,163,184,0.28)"};cursor:pointer;"
        >
          <img src="${escapeHtml(it.src)}" alt="" style="width:54px;height:54px;object-fit:contain;display:block;" />
        </button>
      `;
    })
    .join("");

  return `<div style="display:flex;flex-wrap:wrap;gap:8px;justify-content:flex-start;">${cards}</div>`;
}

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

  let ownedBox = $("shopOwnedBox");
  const modalBox = document.querySelector("#shopModal .modal-box");
  if (!ownedBox && modalBox) {
    const comingEl = modalBox.querySelector(".shop-coming-box");
    ownedBox = document.createElement("div");
    ownedBox.id = "shopOwnedBox";
    if (comingEl) {
      comingEl.replaceWith(ownedBox);
    } else {
      modalBox.appendChild(ownedBox);
    }
  }

  if (ownedBox) {
    const activeCat = ["farm", "truck", "city"].includes(currentBagCategory)
      ? currentBagCategory
      : "farm";

    ownedBox.innerHTML = `
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:10px;">
        <span style="font-size:0.8rem;font-weight:700;color:#cbd5e1;">Túi đồ</span>
        <select id="bagCategorySelect" style="background:#0f172a;color:#f8fafc;border:1px solid rgba(148,163,184,0.35);border-radius:8px;padding:5px 8px;font-size:0.8rem;">
          <option value="farm"${activeCat === "farm" ? " selected" : ""}>Farm</option>
          <option value="truck"${activeCat === "truck" ? " selected" : ""}>Truck</option>
          <option value="city"${activeCat === "city" ? " selected" : ""}>City</option>
        </select>
      </div>
      ${renderBagCategoryGrid(activeCat)}
    `;

    const selectEl = ownedBox.querySelector("#bagCategorySelect");
    if (selectEl) {
      selectEl.addEventListener("change", () => {
        currentBagCategory = selectEl.value;
        openShopModal(onAfterChange);
      });
    }

    ownedBox.querySelectorAll(".bag-img-btn").forEach((btn) => {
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
