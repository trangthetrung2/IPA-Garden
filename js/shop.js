import { STREAK_TIERS } from "./config.js";
import { $, state, resolvedStreakImages, saveEconomyAndStreak, saveOwnedAndSelected, escapeHtml } from "./state.js";
import { playCoinSound } from "./fx.js";

// Danh mục chỉ đọc value.json; không dò tên hoặc giá của ảnh nâng cấp.
export const scannedAssets = { farm: [], truck: [], city: [] };
const TYPES = ["farm", "truck", "city"];
const ASSET_DIR = "./asset/";
const META = {
  farm: { owned: "ownedFarms", selected: "selectedFarm", img: "farmStartImg", fallback: "farmStartFallback", node: "farmStartNode", emoji: "🏡" },
  truck: { owned: "ownedTrucks", selected: "selectedTruck", img: "truckMoverImg", fallback: "truckMoverFallback", node: "truckMover", emoji: "🚚" },
  city: { owned: "ownedCities", selected: "selectedCity", img: "cityEndImg", fallback: "cityEndFallback", node: "cityEndNode", emoji: "🏙️" },
};
let catalogStatus = "loading";
let currentBagCategory = "farm";
let shopAfterChange = () => {};

function parseItem(file, price) {
  const m = file.match(/^(farm|truck|city)([1-9]\d*)\.(png|webp|jpe?g)$/i);
  if (!m || !Number.isSafeInteger(price) || price < 0) return null;
  const type = m[1].toLowerCase(), index = Number(m[2]);
  if (!Number.isSafeInteger(index)) return null;
  return { type, index, id: `${type}${index}`, fileKey: file.replace(/\.[^.]+$/, ""), price, src: ASSET_DIR + file };
}
function setCatalog(values) {
  const items = new Map();
  for (const type of TYPES) {
    const item = parseItem(`${type}1.png`, 0);
    items.set(item.id, item);
  }
  for (const [file, price] of Object.entries(values)) {
    const item = parseItem(file, price);
    if (item && item.index !== 1 && !items.has(item.id)) items.set(item.id, item);
  }
  for (const type of TYPES) {
    scannedAssets[type] = [...items.values()].filter(it => it.type === type).sort((a,b) => a.index - b.index);
  }
}
setCatalog({});
export function getCatalogStatus() { return catalogStatus; }
async function loadCatalog() {
  catalogStatus = "loading";
  try {
    const res = await fetch(ASSET_DIR + "value.json", { cache: "no-store" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const values = await res.json();
    if (!values || typeof values !== "object" || Array.isArray(values)) throw new Error("value.json phải là object tên ảnh: giá");
    setCatalog(values);
    catalogStatus = "ready";
  } catch (err) {
    catalogStatus = "error";
    console.warn("[Assets] value.json:", err);
  }
}

// Tương thích ID đã lưu từ phiên bản tên ảnh chứa giá.
function normalizeId(value) {
  const m = String(value || "").match(/^(farm|truck|city)([1-9]\d*)(?:_\d+)?(?:\.(?:png|webp|jpe?g))?$/i);
  return m ? m[1].toLowerCase() + m[2] : "";
}
function owns(type, item) {
  return item.index === 1 || [...(state[META[type].owned] || [])].some(key => normalizeId(key) === item.id);
}
export function getOwnedItems(type) {
  return META[type] ? scannedAssets[type].filter(it => owns(type, it)) : [];
}
export function getUnownedItems(type) {
  return META[type] ? scannedAssets[type].filter(it => !owns(type, it)) : [];
}
export function getSelectedItem(type) {
  if (!META[type]) return null;
  const owned = getOwnedItems(type);
  return owned.find(it => it.id === normalizeId(state[META[type].selected])) || owned.find(it => it.index === 1) || null;
}

// Đợi ảnh tải và giải mã. Ảnh hỏng sẽ dùng fallback, không khóa loading.
const imageTasks = new Map();
const loadedImages = new Set();
function preloadAsset(src) {
  if (imageTasks.has(src)) return imageTasks.get(src);
  const task = new Promise(resolve => {
    const img = new Image();
    let done = false;
    const finish = ok => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      img.onload = img.onerror = null;
      if (ok) loadedImages.add(src);
      resolve(ok);
    };
    const timer = setTimeout(() => finish(false), 8000);
    img.onload = async () => {
      try { if (img.decode) await img.decode(); } catch {}
      finish(img.naturalWidth > 0);
    };
    img.onerror = () => finish(false);
    img.src = src;
  });
  imageTasks.set(src, task);
  task.then(ok => { if (!ok && imageTasks.get(src) === task) imageTasks.delete(src); });
  return task;
}

// Chỉ thử các tên tương thích cũ của BG, road và streak, không quét shop.
export async function probeOptionalImage(candidates, onFound, onNotFound = () => {}) {
  for (const src of candidates) {
    if (await preloadAsset(src)) {
      await onFound(src);
      return src;
    }
  }
  await onNotFound();
  return null;
}
const paintVersions = { farm: 0, truck: 0, city: 0 };
async function applySelectedAsset(type) {
  const meta = META[type], item = getSelectedItem(type);
  if (!meta || !item) return;
  const img = $(meta.img), fallback = $(meta.fallback), node = $(meta.node);
  if (!img || !fallback || !node) return;
  const version = ++paintVersions[type];
  const ok = await preloadAsset(item.src);
  if (version !== paintVersions[type]) return;
  const show = success => {
    if (version !== paintVersions[type]) return;
    img.style.display = success ? "block" : "none";
    fallback.style.display = success ? "none" : "";
    node.classList.toggle("has-img", success);
  };
  if (!ok) { show(false); return; }
  await new Promise(resolve => {
    let done = false;
    const finish = ok => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      show(ok);
      resolve();
    };
    const timer = setTimeout(() => finish(false), 8000);
    img.onload = async () => {
      try { if (img.decode) await img.decode(); } catch {}
      finish(img.naturalWidth > 0);
    };
    img.onerror = () => finish(false);
    img.src = item.src;
    if (img.complete && img.naturalWidth > 0) img.onload();
  });
}

export function selectOwnedItem(type, id, onAfterChange = () => {}) {
  const item = getOwnedItems(type).find(it => it.id === normalizeId(id));
  if (!item) return;
  state[META[type].selected] = item.id;
  saveOwnedAndSelected();
  void applySelectedAsset(type);
  playCoinSound();
  onAfterChange(type, item);
}
export function buyUnownedItem(type, id, onAfterChange = () => {}) {
  if (!META[type]) return { ok: false, reason: "invalid-type" };
  const item = scannedAssets[type].find(it => it.id === normalizeId(id));
  if (!item) return { ok: false, reason: "not-found" };
  const alreadyOwned = owns(type, item);
  if (!alreadyOwned) {
    if (state.money < item.price) return { ok: false, reason: "not-enough-money", item };
    state.money -= item.price;
    state[META[type].owned].add(item.id);
    saveEconomyAndStreak();
  }
  state[META[type].selected] = item.id;
  saveOwnedAndSelected();
  void applySelectedAsset(type);
  if (!alreadyOwned) playCoinSound();
  onAfterChange(type, item);
  return { ok: true, alreadyOwned, item };
}

function warmWorkerCache() {
  if (!("serviceWorker" in navigator)) return;
  // Lần mở đầu có thể chưa được SW kiểm soát: lưu lại các ảnh đã tải.
  navigator.serviceWorker.ready.then(reg => {
    reg.active?.postMessage({ type: "WARM_IMAGES", urls: [...loadedImages].map(src => new URL(src, document.baseURI).href) });
  }).catch(() => {});
}
async function preloadMany(items) {
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const item = items[next++];
      await preloadAsset(item.src);
    }
  }
  await Promise.all(Array.from({ length: Math.min(5, items.length) }, worker));
}

export async function initCustomVisualAssets(onStreakBadgeLoaded = () => {}, onAssetsScanned = () => {}) {
  const optional = [
    probeOptionalImage(["bg.png", "bg.jpg", "bg.webp", "bg.jpeg"], src => {
      const el = $("bgLayer");
      if (el) { el.style.backgroundImage = `url("${src}")`; el.classList.add("active"); }
    }),
    ...[ ["road-base", "roadBaseImg", "roadBaseSvg"], ["road-bloom", "roadBloomImg", "roadBloomSvg"] ].map(([name, imgId, svgId]) =>
      probeOptionalImage([`asset/road/${name}.png`, `asset/${name}.png`, `${name}.png`, `${name}.webp`, `${name}.jpg`], src => {
        const img = $(imgId), svg = $(svgId);
        if (img && svg) { img.src = src; img.style.display = "block"; svg.style.display = "none"; }
      })),
    ...STREAK_TIERS.map(tier => probeOptionalImage([`streak/${tier.key}.png`, `streak/${tier.key}.webp`, `streak/${tier.key}.jpg`, `streak/${tier.key}.svg`], src => {
      resolvedStreakImages[tier.key] = src;
      onStreakBadgeLoaded();
    })),
  ];
  const optionalReady = Promise.allSettled(optional);
  await loadCatalog();
  // Trang bị hiện tại ưu tiên trước, rồi tải các ảnh còn lại (tối đa 5 ảnh đồng thời).
  await Promise.allSettled(TYPES.map(applySelectedAsset));
  if ($("shopModal")?.classList.contains("show")) openShopModal(shopAfterChange);
  onAssetsScanned(scannedAssets);
  await Promise.allSettled([optionalReady, preloadMany(TYPES.flatMap(type => scannedAssets[type]))]);
  warmWorkerCache();
}

function renderBagCategoryGrid(type) {
  const meta = META[type];
  const items = getOwnedItems(type);
  if (!items.length) return `<div class="shop-coming-box">Trống</div>`;
  const selectedId = state[meta.selected];

  const cards = items
    .map((it) => {
      const isSelected = it.id === normalizeId(selectedId);
      return `
        <button
          type="button"
          class="bag-img-btn${isSelected ? " active" : ""}"
          data-type="${type}"
          data-id="${escapeHtml(it.id)}"
          style="width:68px;height:68px;padding:4px;border-radius:10px;display:inline-flex;align-items:center;justify-content:center;background:rgba(15,23,42,0.85);border:2px solid ${isSelected ? "#fde047" : "rgba(148,163,184,0.28)"};cursor:pointer;"
        >
          <img src="${escapeHtml(it.src)}" alt="${escapeHtml(it.id)}" style="width:54px;height:54px;object-fit:contain;display:block;" />
        </button>
      `;
    })
    .join("");

  return `<div style="display:flex;flex-wrap:wrap;gap:8px;justify-content:flex-start;">${cards}</div>`;
}

export function openShopModal(onAfterChange = () => {}) {
  shopAfterChange = onAfterChange;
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
      ${catalogStatus === "error" ? '<div style="color:#fca5a5;font-size:.8rem">Không tải được value.json.</div>' : catalogStatus === "loading" ? '<div style="color:#94a3b8;font-size:.8rem">Đang tải danh mục...</div>' : ""}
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
