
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

// =========================================================
// CONFIGURATION
// =========================================================

export const scannedAssets = {
  farm: [],
  truck: [],
  city: [],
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

const TYPES = ["farm", "truck", "city"];
const ASSET_DIR = "./asset/";

const STARTER_FILES = [
  "farm1.png",
  "truck1.png",
  "city1.png",
];

let currentBagCategory = "farm";
let catalogStatus = "loading";
let shopAfterChange = () => {};

// =========================================================
// ASSET CATALOG
// Giá lấy hoàn toàn từ value.json.
// Tên ảnh không chứa giá tiền.
// =========================================================

function parseAssetName(name, price) {
  const match = name.match(
    /^(farm|truck|city)([1-9]\d*)\.(png|webp|jpe?g)$/i
  );

  if (
    !match ||
    !Number.isSafeInteger(price) ||
    price < 0
  ) return null;

  const type = match[1].toLowerCase();
  const index = Number(match[2]);

  if (!Number.isSafeInteger(index)) return null;

  return {
    type,
    index,
    id: `${type}${index}`,
    fileKey: name.replace(/\.[^.]+$/, ""),
    price,
    src: ASSET_DIR + name,
  };
}

function setCatalog(values) {
  const items = new Map();

  // Ba vật phẩm mặc định, luôn miễn phí.
  for (const name of STARTER_FILES) {
    const item = parseAssetName(name, 0);
    items.set(item.id, item);
  }

  // Đọc danh mục nâng cấp từ value.json.
  for (const [name, price] of Object.entries(values)) {
    const item = parseAssetName(name, price);

    if (!item) continue;
    if (item.index === 1) continue;
    if (items.has(item.id)) continue;

    items.set(item.id, item);
  }

  // Phân loại và sắp xếp theo cấp bậc.
  for (const type of TYPES) {
    scannedAssets[type] = [...items.values()]
      .filter(it => it.type === type)
      .sort((a, b) => a.index - b.index);
  }
}

// Khởi tạo sẵn ba vật phẩm miễn phí.
setCatalog({});

// =========================================================
// LOAD VALUE.JSON
// =========================================================

async function loadCatalog() {
  catalogStatus = "loading";

  try {
    const res = await fetch(
      `${ASSET_DIR}value.json`,
      { cache: "no-store" }
    );

    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }

    const values = await res.json();

    if (
      !values ||
      typeof values !== "object" ||
      Array.isArray(values)
    ) {
      throw new Error(
        "value.json phải có cấu trúc tên file: giá tiền."
      );
    }

    setCatalog(values);
    catalogStatus = "ready";

  } catch (err) {
    catalogStatus = "error";

    console.error(
      "Không tải được asset/value.json:",
      err
    );
  }
}

export function getCatalogStatus() {
  return catalogStatus;
}

// =========================================================
// OPTIONAL IMAGE LOADER
// Chỉ dành cho background, road và streak.
// Không dùng để quét vật phẩm trong shop.
// =========================================================

export function probeOptionalImage(
  candidates,
  onFound,
  onNotFound = () => {}
) {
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

// =========================================================
// NORMALIZE ITEM ID
// Tương thích dữ liệu đã mua từ phiên bản cũ.
// truck2_2000 -> truck2
// truck2.png -> truck2
// =========================================================

function normalizeItemId(value) {
  const match = String(value || "").match(
    /^(farm|truck|city)([1-9]\d*)(?:_\d+)?(?:\.(?:png|webp|jpe?g))?$/i
  );

  return match
    ? `${match[1].toLowerCase()}${match[2]}`
    : "";
}

function ownsItem(ownedSet, item) {
  return [...ownedSet].some(
    key => normalizeItemId(key) === item.id
  );
}

// =========================================================
// INVENTORY
// =========================================================

export function getOwnedItems(type) {
  const meta = ASSET_META[type];

  if (!meta) return [];

  const ownedSet = state[meta.ownedKey];

  if (!(ownedSet instanceof Set)) return [];

  return (scannedAssets[type] || []).filter(
    it => ownsItem(ownedSet, it)
  );
}

export function getUnownedItems(type) {
  const meta = ASSET_META[type];

  if (!meta) return [];

  const ownedSet = state[meta.ownedKey];

  if (!(ownedSet instanceof Set)) {
    return [...(scannedAssets[type] || [])];
  }

  return (scannedAssets[type] || []).filter(
    it => !ownsItem(ownedSet, it)
  );
}

// =========================================================
// APPLY SELECTED ASSET
// =========================================================

function applySelectedAsset(type) {
  const meta = ASSET_META[type];

  if (!meta) return;

  const owned = getOwnedItems(type);

  const item = owned.find(
    it => it.id === normalizeItemId(state[meta.selectedKey])
  ) || owned.find(
    it => it.index === 1
  );

  if (!item) return;

  const ids = {
    farm: [
      "farmStartImg",
      "farmStartFallback",
      "farmStartNode",
    ],
    truck: [
      "truckMoverImg",
      "truckMoverFallback",
      "truckMover",
    ],
    city: [
      "cityEndImg",
      "cityEndFallback",
      "cityEndNode",
    ],
  }[type];

  const [img, fallback, node] = ids.map($);

  if (!img || !fallback || !node) return;

  img.onload = () => {
    img.style.display = "block";
    fallback.style.display = "none";
    node.classList.add("has-img");
  };

  img.onerror = () => {
    img.style.display = "none";
    fallback.style.display = "";
    node.classList.remove("has-img");
  };

  img.src = item.src;

  if (img.complete && img.naturalWidth > 0) {
    img.onload();
  }
}

// =========================================================
// EQUIP OWNED ITEM
// =========================================================

export function selectOwnedItem(
  type,
  itemId,
  onAfterChange = () => {}
) {
  const meta = ASSET_META[type];

  if (!meta) return;

  const item = getOwnedItems(type).find(
    it => it.id === normalizeItemId(itemId)
  );

  if (!item) return;

  state[meta.selectedKey] = item.id;

  saveOwnedAndSelected();
  applySelectedAsset(type);
  playCoinSound();

  onAfterChange(type, item);
}

// =========================================================
// BUY ITEM
// =========================================================

export function buyUnownedItem(
  type,
  itemId,
  onAfterChange = () => {}
) {
  const meta = ASSET_META[type];

  if (!meta) {
    return {
      ok: false,
      reason: "invalid-type",
    };
  }

  const item = (scannedAssets[type] || []).find(
    it => it.id === normalizeItemId(itemId)
  );

  if (!item) {
    return {
      ok: false,
      reason: "not-found",
    };
  }

  const ownedSet = state[meta.ownedKey];

  // Nếu đã sở hữu: trang bị, không trừ tiền.
  if (ownsItem(ownedSet, item)) {
    state[meta.selectedKey] = item.id;

    saveOwnedAndSelected();
    applySelectedAsset(type);

    onAfterChange(type, item);

    return {
      ok: true,
      alreadyOwned: true,
      item,
    };
  }

  // Kiểm tra số dư.
  if (state.money < item.price) {
    return {
      ok: false,
      reason: "not-enough-money",
      item,
    };
  }

  // Mua vật phẩm.
  state.money -= item.price;
  ownedSet.add(item.id);

  // Tự động trang bị sau khi mua.
  state[meta.selectedKey] = item.id;

  // Lưu dữ liệu.
  saveEconomyAndStreak();
  saveOwnedAndSelected();

  applySelectedAsset(type);
  playCoinSound();

  onAfterChange(type, item);

  return {
    ok: true,
    item,
  };
}

// =========================================================
// INITIALIZE VISUAL ASSETS
// =========================================================

export function initCustomVisualAssets(
  onStreakBadgeLoaded = () => {},
  onAssetsScanned = () => {}
) {
  // Background.
  probeOptionalImage(
    ["bg.jpg", "bg.png", "bg.webp", "bg.jpeg"],
    src => {
      const bgEl = $("bgLayer");

      if (!bgEl) return;

      bgEl.style.backgroundImage = `url("${src}")`;
      bgEl.classList.add("active");
    }
  );

  // Road base.
  probeOptionalImage(
    [
      "asset/road/road-base.png",
      "asset/road-base.png",
      "road-base.png",
      "road-base.webp",
      "road-base.jpg",
    ],
    src => {
      const img = $("roadBaseImg");
      const svg = $("roadBaseSvg");

      if (img && svg) {
        img.src = src;
        img.style.display = "block";
        svg.style.display = "none";
      }
    }
  );

  // Road bloom.
  probeOptionalImage(
    [
      "asset/road/road-bloom.png",
      "asset/road-bloom.png",
      "road-bloom.png",
      "road-bloom.webp",
      "road-bloom.jpg",
    ],
    src => {
      const img = $("roadBloomImg");
      const svg = $("roadBloomSvg");

      if (img && svg) {
        img.src = src;
        img.style.display = "block";
        svg.style.display = "none";
      }
    }
  );

  // Hiển thị ngay các vật phẩm mặc định.
  TYPES.forEach(applySelectedAsset);

  // Streak medals.
  STREAK_TIERS.forEach(tier => {
    probeOptionalImage(
      [
        `streak/${tier.key}.png`,
        `streak/${tier.key}.webp`,
        `streak/${tier.key}.jpg`,
        `streak/${tier.key}.svg`,
      ],
      src => {
        resolvedStreakImages[tier.key] = src;
        onStreakBadgeLoaded();
      }
    );
  });

  // Đọc value.json và khôi phục trang bị.
  return loadCatalog().then(() => {
    TYPES.forEach(applySelectedAsset);

    if ($("shopModal")?.classList.contains("show")) {
      openShopModal(shopAfterChange);
    }

    onAssetsScanned(scannedAssets);
  });
}

// =========================================================
// INVENTORY UI
// =========================================================

function renderBagCategoryGrid(type) {
  const meta = ASSET_META[type];
  const items = getOwnedItems(type);

  if (!items.length) {
    return `
      <div class="shop-coming-box">
        Trống
      </div>
    `;
  }

  const selectedId = state[meta.selectedKey];

  const cards = items.map(it => {
    const isSelected =
      it.id === normalizeItemId(selectedId);

    return `
      <button
        type="button"
        class="bag-img-btn${isSelected ? " active" : ""}"
        data-type="${type}"
        data-id="${escapeHtml(it.id)}"
        style="
          width:68px;
          height:68px;
          padding:4px;
          border-radius:10px;
          display:inline-flex;
          align-items:center;
          justify-content:center;
          background:rgba(15,23,42,0.85);
          border:2px solid ${
            isSelected
              ? "#fde047"
              : "rgba(148,163,184,0.28)"
          };
          cursor:pointer;
        "
      >
        <img
          src="${escapeHtml(it.src)}"
          alt="${escapeHtml(it.id)}"
          style="
            width:54px;
            height:54px;
            object-fit:contain;
            display:block;
          "
        />
      </button>
    `;
  }).join("");

  return `
    <div style="
      display:flex;
      flex-wrap:wrap;
      gap:8px;
      justify-content:flex-start;
    ">
      ${cards}
    </div>
  `;
}

// =========================================================
// SHOP MODAL
// =========================================================

export function openShopModal(
  onAfterChange = () => {}
) {
  shopAfterChange = onAfterChange;

  const balEl = $("shopModalBalance");

  if (balEl) {
    balEl.textContent = `${state.money}$`;
  }

  // Khôi phục streak.
  const restoreBox = $("shopStreakRestoreBox");

  if (restoreBox) {
    if (
      state.missedStreakOffer &&
      state.missedStreakOffer.offeredOnDay === state.farmDay
    ) {
      const off = state.missedStreakOffer;

      restoreBox.style.display = "block";

      $("shopStreakRestoreText").innerHTML = `
        Bạn đã bỏ lỡ streak
        <strong>${off.lostStreak} ngày</strong>
        (${off.missedDays} ngày).
        Tiêu hao <strong>${off.cost}$</strong>
        để khôi phục?
      `;

      $("shopStreakRestoreBtn").textContent =
        `Khôi phục Streak (-${off.cost}$) • Hiện có ${state.money}$`;

      $("shopStreakRestoreBtn").disabled =
        state.money < off.cost;

    } else {
      restoreBox.style.display = "none";
    }
  }

  let ownedBox = $("shopOwnedBox");

  const modalBox = document.querySelector(
    "#shopModal .modal-box"
  );

  if (!ownedBox && modalBox) {
    const comingEl = modalBox.querySelector(
      ".shop-coming-box"
    );

    ownedBox = document.createElement("div");
    ownedBox.id = "shopOwnedBox";

    if (comingEl) {
      comingEl.replaceWith(ownedBox);
    } else {
      modalBox.appendChild(ownedBox);
    }
  }

  if (ownedBox) {
    const activeCat = TYPES.includes(currentBagCategory)
      ? currentBagCategory
      : "farm";

    const catalogNotice =
      catalogStatus === "loading"
        ? `<div style="color:#94a3b8;">
            Đang tải danh mục...
           </div>`
        : catalogStatus === "error"
          ? `<div style="color:#fca5a5;">
              Không tải được asset/value.json.
             </div>`
          : "";

    ownedBox.innerHTML = `
      <div style="
        display:flex;
        align-items:center;
        justify-content:space-between;
        gap:8px;
        margin-bottom:10px;
      ">
        <span style="
          font-size:0.8rem;
          font-weight:700;
          color:#cbd5e1;
        ">
          Túi đồ
        </span>

        <select
          id="bagCategorySelect"
          style="
            background:#0f172a;
            color:#f8fafc;
            border:1px solid rgba(148,163,184,0.35);
            border-radius:8px;
            padding:5px 8px;
            font-size:0.8rem;
          "
        >
          <option value="farm"${
            activeCat === "farm" ? " selected" : ""
          }>Farm</option>

          <option value="truck"${
            activeCat === "truck" ? " selected" : ""
          }>Truck</option>

          <option value="city"${
            activeCat === "city" ? " selected" : ""
          }>City</option>
        </select>
      </div>

      ${catalogNotice}
      ${renderBagCategoryGrid(activeCat)}
    `;

    const selectEl = ownedBox.querySelector(
      "#bagCategorySelect"
    );

    if (selectEl) {
      selectEl.addEventListener("change", () => {
        currentBagCategory = selectEl.value;

        openShopModal(onAfterChange);
      });
    }

    ownedBox
      .querySelectorAll(".bag-img-btn")
      .forEach(btn => {
        btn.addEventListener("click", () => {
          selectOwnedItem(
            btn.dataset.type,
            btn.dataset.id,
            (t, it) => {
              openShopModal(onAfterChange);
              onAfterChange(t, it);
            }
          );
        });
      });
  }

  $("shopModal")?.classList.add("show");
}

// =========================================================
// INITIALIZE SHOP EVENTS
// =========================================================

export function initShop({
  onRestoreStreak = () => {},
  onAfterChange = () => {},
} = {}) {

  $("moneyPill")?.addEventListener("click", () => {
    openShopModal(onAfterChange);
  });

  $("closeShopModalBtn")?.addEventListener("click", () => {
    $("shopModal")?.classList.remove("show");
  });

  $("shopModal")?.addEventListener("click", e => {
    if (e.target === $("shopModal")) {
      $("shopModal").classList.remove("show");
    }
  });

  $("shopStreakRestoreBtn")?.addEventListener("click", () => {
    $("shopModal")?.classList.remove("show");
    onRestoreStreak();
  });
}
