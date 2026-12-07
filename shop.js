import { state, saveEconomyAndStreak, saveShopInventory, getEquippedAssetUrl } from "./state.js";
import { playCoinSound } from "./fx.js";

// Danh sách vật phẩm trong Shop tương lai:
// - Xe tải mới: truck2, truck3... (lưu ảnh trong asset/truck/)
// - Nông trại mới: farm2, farm3... (lưu ảnh trong asset/farm/)
// - Thành phố mới: city2, city3... (lưu ảnh trong asset/city/)
// - Vé thông hành (category: "pass"): mở khóa cảnh xe chạy & tuyến đường đặc biệt
export const SHOP_ITEMS = [
  // {
  //   id: "truck2",
  //   category: "truck",
  //   name: "Xe tải Nông Sản Pro",
  //   desc: "Nâng cấp ngoại hình xe tải & tăng +5% tiền bán nông sản",
  //   price: 300,
  //   icon: "🚛",
  // },
  // {
  //   id: "pass_highland",
  //   category: "pass",
  //   name: "Vé thông hành Cao Nguyên",
  //   desc: "Mở khóa cảnh xe chạy qua đồi chè & cao nguyên",
  //   price: 500,
  //   icon: "🎫",
  // },
];

let callbacks = {
  showToast: () => {},
  onEconomyChange: () => {},
  onAssetsChange: () => {},
};

export function initShop({ showToast, onEconomyChange, onAssetsChange } = {}) {
  if (showToast) callbacks.showToast = showToast;
  if (onEconomyChange) callbacks.onEconomyChange = onEconomyChange;
  if (onAssetsChange) callbacks.onAssetsChange = onAssetsChange;

  // 1. Bấm vào Tiền -> Mở Shop
  const moneyPill = document.getElementById("moneyPill");
  const modal = document.getElementById("shopModal");

  if (moneyPill) {
    moneyPill.addEventListener("click", () => {
      if (SHOP_ITEMS.length === 0) {
        callbacks.showToast("🛒 Cửa hàng (Xe, Nông trại, Thành phố & Vé thông hành) đang được phát triển!", 2800);
        return;
      }
      openShop();
    });
  }

  if (modal) {
    modal.addEventListener("click", (e) => {
      if (e.target === modal) closeShop();
    });
  }

  // 2. Bấm vào Nông trại / Xe / Thành phố -> Mở cảnh tương ứng (hiện tại báo đang phát triển)
  const farmNode = document.getElementById("farmNode");
  const truckMover = document.getElementById("truckMover");
  const cityNode = document.getElementById("cityNode");

  if (farmNode) {
    farmNode.addEventListener("click", () => {
      callbacks.showToast("🏡 Khu vực Nông trại đang được phát triển!", 2500);
    });
  }

  if (truckMover) {
    const handleTruckClick = (e) => {
      e.stopPropagation();
      callbacks.showToast("🚚 Cảnh xe đang chạy & Vé thông hành đang được phát triển!", 2600);
    };
    truckMover.addEventListener("click", handleTruckClick);
    truckMover.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        handleTruckClick(e);
      }
    });
  }

  if (cityNode) {
    cityNode.addEventListener("click", () => {
      callbacks.showToast("🏙️ Khu vực Thành phố đang được phát triển!", 2500);
    });
  }

  applyEquippedWorldAssets();
}

export function applyEquippedWorldAssets() {
  const farmImg = document.getElementById("farmStartImg");
  const truckImg = document.getElementById("truckMoverImg");
  const cityImg = document.getElementById("cityEndImg");

  if (farmImg) farmImg.src = getEquippedAssetUrl("farm");
  if (truckImg) truckImg.src = getEquippedAssetUrl("truck");
  if (cityImg) cityImg.src = getEquippedAssetUrl("city");
}

export function openShop() {
  const modal = document.getElementById("shopModal");
  if (!modal) return;
  renderShopModal();
  modal.classList.add("show");
}

export function closeShop() {
  const modal = document.getElementById("shopModal");
  if (modal) modal.classList.remove("show");
}

export function buyOrEquipShopItem(itemId) {
  const item = SHOP_ITEMS.find((i) => i.id === itemId);
  if (!item) return;

  const isOwned = state.shopInventory.owned.includes(item.id);
  if (isOwned) {
    state.shopInventory.equipped[item.category] = item.id;
    saveShopInventory();
    applyEquippedWorldAssets();
    callbacks.onAssetsChange();
    renderShopModal();
    callbacks.showToast(`✅ Đã trang bị ${item.name}!`);
    return;
  }

  if (state.money < item.price) {
    callbacks.showToast(`Không đủ tiền (cần ${item.price}$, hiện có ${state.money}$)!`);
    return;
  }

  state.money -= item.price;
  state.shopInventory.owned.push(item.id);
  state.shopInventory.equipped[item.category] = item.id;
  saveEconomyAndStreak();
  saveShopInventory();
  applyEquippedWorldAssets();

  playCoinSound();
  callbacks.onEconomyChange();
  callbacks.onAssetsChange();
  renderShopModal();
  callbacks.showToast(`🎉 Đã mua & trang bị ${item.name}! (-${item.price}$)`);
}

function renderShopModal() {
  const modal = document.getElementById("shopModal");
  if (!modal) return;

  modal.innerHTML = `
    <div class="modal-box" role="dialog" aria-modal="true" aria-labelledby="shopModalTitle">
      <div class="modal-header">
        <div id="shopModalTitle" class="modal-title">🛒 Cửa Hàng Nông Trại</div>
        <button id="closeShopModalBtn" class="modal-close" type="button" aria-label="Đóng">✕</button>
      </div>
      <div class="streak-rule-box">
        <div>Số dư hiện tại: <strong style="color:#fde047;">${state.money}$</strong></div>
        <div style="color:var(--muted);font-size:0.78rem;">Chức năng Shop đang được phát triển.</div>
      </div>
    </div>
  `;

  document.getElementById("closeShopModalBtn")?.addEventListener("click", closeShop);
}