import { progressStorage } from "./progress-storage.js";
import {
  PHONEMES_JSON_URL,
  STREAK_TIERS,
  streakRestoreCost,
  STORAGE,
  getFallbackTip,
} from "./config.js";
import {
  resolvedStreakImages,
  getFarmDayKey,
  shiftDayKey,
  diffFarmDays,
  getStreakTier,
  buildRandomSessionSelections,
  state,
  $,
  escapeHtml,
  saveEconomyAndStreak,
  calculateHarvestPayout,
  goldUnits,
  awardGold,
  recordEarnings,
  getCropForPhoneme,
} from "./state.js";
import {
  playCoinSound,
  showTruckCoinPopup,
  triggerFarmHarvestFx,
} from "./fx.js";
import {
  initVoices,
  speakText,
  playSoundSample,
  soundSampleInfo,
  normalizeForMatch,
  retryLastRecording,
  clearRecordedAudio,
  startRecording,
  stopRecording,
  updateRecordButton,
  registerSpeechHooks,
} from "./speech.js";
import {
  initCustomVisualAssets,
  initShop,
  getUnownedItems,
  getCatalogStatus,
  getSelectedItem,
  buyUnownedItem,
} from "./shop.js";

import { initAccount, renderRecords } from "./account.js";
import { openRoad, closeRoad } from "./road.js";
import { saleKey, loadSaleLedger, alignSaleDay, isSold, addContributor, settleSale, serializeSaleLedger } from "./sale-ledger.js";

const saleLedger=loadSaleLedger(progressStorage.getItem(STORAGE.saleLedger),state.farmDay);
const saveSaleLedger=()=>progressStorage.setItem(STORAGE.saleLedger,serializeSaleLedger(saleLedger));
const soldText=(text,isPhrase=false)=>isSold(saleLedger,saleKey(text,isPhrase),state.farmDay);
const soldTarget=target=>!!target&&soldText(target.text,target.isPhrase);
const lockLabel=text=>`<span title="Đã bán hôm nay · vẫn luyện đọc được, không nhận thêm tiền" aria-label="Đã bán hôm nay">🔒</span> ${text}`;
const soldNote=`<div class="tip-inline">🔒 Đã bán hôm nay · vẫn luyện đọc và chấm điểm, không cộng nông sản hoặc sao vàng.</div>`;

const gridEl = $("phonemeGrid");

let toastTimer = null;
function showToast(msg, duration = 3400) {
  const el = $("toast");
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), duration);
}

function pulseElement(el, className = "node-tap", duration = 260) {
  if (!el) return;
  el.classList.remove(className);
  void el.offsetWidth;
  el.classList.add(className);
  setTimeout(() => el.classList.remove(className), duration);
}

let currentLocationType = null;
function openLocationModal(type) {
  const titleEl = $("locationModalTitle");
  const statusEl = $("locationModalStatus");
  if (!titleEl || !statusEl) return;
  currentLocationType = type;

  // Ảnh lớn của vật phẩm đang trang bị, lấy từ danh mục.
  const preview = $("locationAssetPreview");
  if (preview) {
    const item = getSelectedItem(type);
    const fallback = { farm: "🏡", truck: "🚚", city: "🏙️" }[type] || "🌱";
    const showFallback = () => {
      const span = document.createElement("span");
      span.className = "asset-fallback";
      span.textContent = fallback;
      preview.replaceChildren(span);
    };
    if (item) {
      const img = document.createElement("img");
      img.alt = item.id;
      img.onerror = () => { if (preview.contains(img)) showFallback(); };
      preview.replaceChildren(img);
      img.src = item.src;
    } else showFallback();
  }

  const total = state.phonemes.length || 44;
  const count = state.mastered.size;
  const goldCount = goldUnits();
  const estPayout = calculateHarvestPayout(count, goldCount, total, state.streak);

  if (type === "farm") {
    titleEl.textContent = "🏡 Nông trại IPA";
    statusEl.innerHTML = `
      <div>Vườn ươm hiện tại: <strong>${count}/${total}</strong> nông sản (⭐ ${goldCount})</div>
      <div style="font-size:0.78rem;color:#cbd5e1;">Mỗi âm đạt sẽ nở thành một loại nông sản trên luống đất và dọc con đường tới thành phố.</div>
    `;
  } else if (type === "truck") {
    titleEl.textContent = "🚚 Xe chở nông sản";
    statusEl.innerHTML = `
      <div>Hàng trên xe: <strong>${count}/${total}</strong> nông sản • Tạm tính: <strong style="color:#fde047;">${estPayout}$</strong></div>
      <div style="font-size:0.78rem;color:#cbd5e1;">Đạt đủ ${total}/${total} âm (hoặc qua 07:00 sáng hôm sau), xe sẽ chạy về quê nhận tiền.</div>
    `;
  } else {
    titleEl.textContent = "🏙️ Chợ Thành phố";
    statusEl.innerHTML = `
      <div>Thưởng bội thu: <strong style="color:#4ade80;">+50%</strong> giá trị toàn bộ mùa vụ</div>
      <div style="font-size:0.78rem;color:#cbd5e1;">Chở đủ ${total}/${total} nông sản tới thành phố để nhận thưởng tối đa cùng hệ số hạng Streak.</div>
    `;
  }

  const modalBox = document.querySelector("#locationModal .modal-box");
  let unownedBox = $("locationUnownedBox");
  if (!unownedBox && modalBox) {
    const noticeEl = $("locationModalNotice");
    unownedBox = document.createElement("div");
    unownedBox.id = "locationUnownedBox";
    if (noticeEl) {
      noticeEl.replaceWith(unownedBox);
    } else {
      modalBox.appendChild(unownedBox);
    }
  }

  if (unownedBox) {
    const unowned = getUnownedItems(type);
    if (getCatalogStatus() !== "ready") {
      unownedBox.textContent = getCatalogStatus() === "loading"
        ? "Đang tải danh mục..." : "Không tải được danh mục value.json.";
    } else if (!unowned.length) {
      unownedBox.innerHTML = `<div style="font-size:0.82rem;color:#cbd5e1;">Đã sở hữu hết.</div>`;
    } else {
      unownedBox.innerHTML = `
        <div style="display:flex;flex-wrap:wrap;gap:8px;justify-content:flex-start;">
          ${unowned
            .map(
              (it) => `
            <div style="width:82px;background:rgba(15,23,42,0.9);border:1px solid rgba(148,163,184,0.22);border-radius:10px;padding:6px;display:flex;flex-direction:column;align-items:center;gap:5px;">
              <img src="${escapeHtml(it.src)}" alt="" style="width:52px;height:52px;object-fit:contain;display:block;" />
              <button
                type="button"
                class="btn btn-primary unowned-buy-btn"
                style="width:100%;padding:4px 6px;font-size:0.72rem;"
                data-buy-id="${escapeHtml(it.id)}"
                ${state.money < it.price ? "disabled" : ""}
              >${it.price}$</button>
            </div>
          `
            )
            .join("")}
        </div>
      `;

      unownedBox.querySelectorAll(".unowned-buy-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
          const res = buyUnownedItem(type, btn.dataset.buyId, () => {
            renderTopBar();
            openLocationModal(type);
          });
          if (!res.ok && res.reason === "not-enough-money") {
            showToast(`Không đủ tiền (${res.item.price}$).`);
          } else if (res.ok && !res.alreadyOwned) {
            showToast(`-${res.item.price}$`);
          }
        });
      });
    }
  }

  $("locationModal")?.classList.add("show");
}

function addMoney(amount, earnedDay = state.farmDay) {
  if (amount <= 0) return;
  state.money += amount;
  recordEarnings(amount, earnedDay);
  saveEconomyAndStreak();
  renderTopBar();
  const pill = $("moneyPill");
  if (pill) {
    pill.classList.remove("pop");
    void pill.offsetWidth;
    pill.classList.add("pop");
    setTimeout(() => pill.classList.remove("pop"), 320);
  }
}

function runHarvestPayoutAndTruckReturn(earned, notificationText, onComplete = null, earnedDay = state.farmDay) {
  if (state.isHarvestReturning) return;
  state.isHarvestReturning = true;
  state.lastRecordedTarget = null;
  $("askAiBtn").style.display = "none";
  updateRecordButton(false);

  progressStorage.removeItem(STORAGE.mastered);
  progressStorage.removeItem(STORAGE.goldStars);
  progressStorage.removeItem(STORAGE.tripleGoldStars);
  progressStorage.removeItem(STORAGE.masteredPhrases);

  if (earned > 0) {
    playCoinSound();
    showTruckCoinPopup(earned);
    addMoney(earned, earnedDay);
  }
  settleSale(saleLedger,state.mastered,earned,earnedDay,state.farmDay);
  saveSaleLedger();
  if (notificationText) {
    showToast(notificationText, 4600);
  }

  const truck = $("truckMover");
  if (truck && state.mastered.size > 0) {
    truck.classList.add("returning");
    requestAnimationFrame(() => {
      truck.style.left = "15px";
    });

    setTimeout(() => {
      state.mastered.clear();
      state.goldStars.clear();
      state.tripleGoldStars.clear();
      state.masteredPhrases.clear();
      progressStorage.removeItem(STORAGE.mastered);
      progressStorage.removeItem(STORAGE.goldStars);
      progressStorage.removeItem(STORAGE.tripleGoldStars);
      progressStorage.removeItem(STORAGE.masteredPhrases);

      truck.classList.remove("returning");
      state.isHarvestReturning = false;
      renderAll();
      if (typeof onComplete === "function") onComplete();
    }, 1220);
  } else {
    state.mastered.clear();
    state.goldStars.clear();
    state.tripleGoldStars.clear();
    state.masteredPhrases.clear();
    progressStorage.removeItem(STORAGE.mastered);
    progressStorage.removeItem(STORAGE.goldStars);
    progressStorage.removeItem(STORAGE.tripleGoldStars);
    progressStorage.removeItem(STORAGE.masteredPhrases);
    state.isHarvestReturning = false;
    renderAll();
    if (typeof onComplete === "function") onComplete();
  }
}

function checkNewFarmDayRollover() {
  if (state.isRecording || state.recordingPending || state.processingRecording || state.gradingInFlight || state.isHarvestReturning) return;
  const currentDayKey = getFarmDayKey(new Date());
  const prevDayKey = state.farmDay;
  if (!prevDayKey) {
    state.farmDay = currentDayKey;
    alignSaleDay(saleLedger,currentDayKey);saveSaleLedger();
    saveEconomyAndStreak();
    return;
  }

  const dayDiff = diffFarmDays(prevDayKey, currentDayKey);
  if (dayDiff <= 0) return;

  const prevMasteredCount = state.mastered.size;
  const prevGoldCount = goldUnits();
  const totalCount = state.phonemes.length || 44;
  const earned = calculateHarvestPayout(prevMasteredCount, prevGoldCount, totalCount, state.streak);

  const timeLabel = dayDiff === 1 ? "hôm qua" : `${dayDiff} ngày trước`;
  const dayMsg = `Chào ngày mới! Mùa vụ ${timeLabel} bán được ${earned}$`;

  let missedOfferToPrompt = null;
  if (state.streak > 0 && state.streakLastQualifiedDay) {
    const gapFromQualified = diffFarmDays(state.streakLastQualifiedDay, currentDayKey);
    if (gapFromQualified >= 2) {
      const missedDays = gapFromQualified - 1;
      const lostStreak = state.streak;
      const cost = streakRestoreCost(lostStreak, missedDays);
      state.streak = 0;
      state.missedStreakOffer = {
        lostStreak,
        missedDays,
        cost,
        offeredOnDay: currentDayKey,
      };
      missedOfferToPrompt = state.missedStreakOffer;
    }
  }

  state.farmDay = currentDayKey;
  state.dailyHarvestCount = 0;
  saveEconomyAndStreak();
  renderTopBar();

  const afterReturn = () => {
    if (missedOfferToPrompt && state.missedPromptShownDay !== currentDayKey) {
      state.missedPromptShownDay = currentDayKey;
      saveEconomyAndStreak();
      openMissedStreakModal(missedOfferToPrompt);
    }
  };

  if (prevMasteredCount > 0) {
    runHarvestPayoutAndTruckReturn(earned, dayMsg, afterReturn, prevDayKey);
  } else {
    alignSaleDay(saleLedger,currentDayKey);saveSaleLedger();
    showToast(dayMsg, 4400);
    renderAll();
    setTimeout(afterReturn, 700);
  }
}

function openMissedStreakModal(offer) {
  if (!offer) return;
  $("missedStreakBody").innerHTML = `
    Bạn đã bỏ lỡ streak <strong>${offer.lostStreak} ngày</strong> (${offer.missedDays} ngày chưa đủ 5 nông sản).<br/>
    Đồng ý tiêu hao <strong>${offer.cost}$</strong> để khôi phục streak?<br/>
    <span style="font-size:0.78rem;color:var(--muted);">(Phí khôi phục = 5 × ${offer.lostStreak} streak × ${offer.missedDays} ngày bỏ lỡ • Số dư hiện tại: ${state.money}$)</span>
  `;
  const confirmBtn = $("confirmRestoreStreakBtn");
  confirmBtn.textContent = `Đồng ý (-${offer.cost}$)`;
  confirmBtn.disabled = state.money < offer.cost;
  $("missedStreakModal").classList.add("show");
}

function restoreMissedStreak() {
  const offer = state.missedStreakOffer;
  if (!offer) return;
  if (state.money < offer.cost) {
    showToast(`Không đủ tiền (cần ${offer.cost}$, hiện có ${state.money}$)!`);
    return;
  }
  state.money -= offer.cost;
  state.streak = offer.lostStreak;
  state.streakLastQualifiedDay = shiftDayKey(state.farmDay, -1);
  state.missedStreakOffer = null;
  saveEconomyAndStreak();

  $("missedStreakModal").classList.remove("show");
  $("streakModal").classList.remove("show");
  $("shopModal")?.classList.remove("show");
  playCoinSound();
  renderTopBar();
  showToast(`🔥 Đã khôi phục streak ${state.streak} ngày! (-${offer.cost}$)`);
}

function openStreakModal() {
  const tier = getStreakTier(state.streak);
  const todayProgress = Math.min(5, state.dailyHarvestCount);
  $("streakModalTitle").textContent = `${state.streak} day${state.streak === 1 ? "" : "s"} streak`;
  $("streakModalStatus").textContent = `Thu hoạch 5 nông sản mỗi ngày để giữ streak (${todayProgress}/5)`;

  const listEl = $("streakTierList");
  listEl.innerHTML = STREAK_TIERS.map((t) => {
    const isCurrent = t.key === tier.key;
    const imgSrc = resolvedStreakImages[t.key];
    const iconHtml = imgSrc
      ? `<img src="${imgSrc}" alt="${escapeHtml(t.name)}" />`
      : `<span style="font-size:1.35rem;line-height:1;">${t.fallback}</span>`;
    return `
      <div class="streak-tier-row${isCurrent ? " active" : ""}">
        <div class="tier-left">
          <span class="tier-icon">${iconHtml}</span>
          <div>
            <div>${escapeHtml(t.name)}</div>
            <div style="font-size:0.73rem;color:var(--muted);">${escapeHtml(t.rangeText)}</div>
          </div>
        </div>
        <span class="tier-bonus${t.bonusPct === 0 ? " zero" : ""}">
          ${t.bonusPct > 0 ? `+${t.bonusPct}% earnings` : "Base (+0%)"}
        </span>
      </div>
    `;
  }).join("");

  const inlineBox = $("streakRestoreInlineBox");
  if (state.missedStreakOffer && state.missedStreakOffer.offeredOnDay === state.farmDay) {
    const off = state.missedStreakOffer;
    inlineBox.style.display = "block";
    $("streakRestoreInlineText").innerHTML = `Bạn đã bỏ lỡ streak <strong>${off.lostStreak} ngày</strong> (${off.missedDays} ngày). Tiêu hao <strong>${off.cost}$</strong> để khôi phục?`;
    $("streakRestoreInlineBtn").textContent = `Khôi phục Streak (-${off.cost}$) • Hiện có ${state.money}$`;
    $("streakRestoreInlineBtn").disabled = state.money < off.cost;
  } else {
    inlineBox.style.display = "none";
  }

  $("streakModal").classList.add("show");
}

function renderTopBar() {
  renderRecords();
  $("moneyText").textContent = `${state.money}$`;
  const tier = getStreakTier(state.streak);
  const badgeEl = $("topStreakBadge");
  badgeEl.dataset.tier = tier.key;
  const imgSrc = resolvedStreakImages[tier.key];
  if (imgSrc) {
    badgeEl.innerHTML = `<img src="${imgSrc}" alt="${escapeHtml(tier.name)}" />`;
  } else {
    badgeEl.textContent = tier.fallback;
  }

  const bonusEl = $("topStreakBonus");
  if (tier.bonusPct > 0) {
    bonusEl.style.display = "inline-block";
    bonusEl.textContent = `+${tier.bonusPct}%`;
  } else {
    bonusEl.style.display = "none";
  }
}

function normalizeHomophones(rawH) {
  if (Array.isArray(rawH)) {
    return rawH.map((s) => String(s ?? "").trim()).filter(Boolean);
  }
  if (typeof rawH === "string") {
    return rawH
      .split(/[,;|]/)
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return [];
}

function normalizePhraseEntry(entry) {
  if (Array.isArray(entry)) {
    const en = String(entry[0] ?? "").trim();
    const pIpa = String(entry[1] ?? "").trim();
    const vi = String(entry[2] ?? "").trim();
    return en ? [en, pIpa, vi] : null;
  }
  if (typeof entry === "string") {
    const en = entry.trim();
    return en ? [en, "", ""] : null;
  }
  if (entry && typeof entry === "object") {
    const en = String(
      entry.en ?? entry.EN ?? entry.En ?? entry.phrase ?? entry.sentence ?? entry.text ?? entry.example ?? ""
    ).trim();
    const pIpa = String(
      entry.pIpa ?? entry.p_ipa ?? entry.phraseIpa ?? entry.ipa ?? entry.IPA ?? entry.phonetic ?? ""
    ).trim();
    const vi = String(
      entry.vi ?? entry.VI ?? entry.Vi ?? entry.meaning ?? entry.translation ?? ""
    ).trim();
    return en ? [en, pIpa, vi] : null;
  }
  return null;
}

function extractPhrasesFromWordItem(wItem) {
  if (!wItem || typeof wItem !== "object") return [];

  const rawList = Array.isArray(wItem.p)
    ? wItem.p
    : Array.isArray(wItem.phrases)
      ? wItem.phrases
      : Array.isArray(wItem.sentences)
        ? wItem.sentences
        : Array.isArray(wItem.examples)
          ? wItem.examples
          : null;

  if (rawList) {
    return rawList.map(normalizePhraseEntry).filter(Boolean);
  }

  const directEn = String(
    wItem.en ?? wItem.EN ?? wItem.En ?? wItem.phrase ?? wItem.sentence ?? ""
  ).trim();
  if (directEn) {
    const directIpa = String(wItem.pIpa ?? wItem.p_ipa ?? wItem.phraseIpa ?? "").trim();
    const directVi = String(wItem.vi ?? wItem.VI ?? wItem.Vi ?? "").trim();
    return [[directEn, directIpa, directVi]];
  }

  return [];
}

function normalizeWordsList(rawWords, phonemeLevelPhrases) {
  const source = Array.isArray(rawWords) ? rawWords : [];
  const wordMap = new Map();

  source.forEach((wItem) => {
    if (typeof wItem === "string") {
      const w = wItem.trim();
      if (!w) return;
      const key = w.toLowerCase();
      if (!wordMap.has(key)) {
        wordMap.set(key, { w, t: "", h: [], p: [], m: "" });
      }
      return;
    }
    if (!wItem || typeof wItem !== "object") return;

    const w = String(wItem.w ?? wItem.word ?? "").trim();
    if (!w) return;

    const key = w.toLowerCase();
    const t = String(wItem.t ?? wItem.ipa ?? wItem.wordIpa ?? "").trim();
    const m = String(wItem.m ?? wItem.meaning ?? wItem.viMeaning ?? "").trim();
    const h = normalizeHomophones(wItem.h ?? wItem.homophones);
    const extractedP = extractPhrasesFromWordItem(wItem);

    if (!wordMap.has(key)) {
      wordMap.set(key, { w, t, h: [...h], p: [], m });
    }

    const bucket = wordMap.get(key);
    if (!bucket.t && t) bucket.t = t;
    if (!bucket.m && m) bucket.m = m;
    h.forEach((hom) => {
      if (!bucket.h.includes(hom)) bucket.h.push(hom);
    });

    extractedP.forEach((ph) => {
      const dup = bucket.p.some((existing) => existing[0].toLowerCase() === ph[0].toLowerCase());
      if (!dup) bucket.p.push(ph);
    });
  });

  const words = Array.from(wordMap.values());

  if (Array.isArray(phonemeLevelPhrases) && phonemeLevelPhrases.length && words.length) {
    const normalizedTopPhrases = phonemeLevelPhrases
      .map(normalizePhraseEntry)
      .filter(Boolean);
    const hasAnyWordPhrase = words.some((w) => w.p.length > 0);
    if (!hasAnyWordPhrase && normalizedTopPhrases.length) {
      normalizedTopPhrases.forEach((ph) => {
        const lowerEn = ph[0].toLowerCase();
        const matched = words.find((w) => lowerEn.includes(w.w.toLowerCase())) || words[0];
        matched.p.push(ph);
      });
    }
  }

  return words;
}

function normalizePhonemesPayload(raw) {
  const list = Array.isArray(raw)
    ? raw
    : Array.isArray(raw?.phonemes)
      ? raw.phonemes
      : Array.isArray(raw?.data)
        ? raw.data
        : Array.isArray(raw?.items)
          ? raw.items
          : [];

  return list
    .filter((item) => item && typeof item === "object")
    .map((item, idx) => {
      const id = Number(item.id) || idx + 1;
      const ipa = String(item.ipa || "").trim();
      const rawWords = Array.isArray(item.words)
        ? item.words
        : Array.isArray(item.rows)
          ? item.rows
          : [];
      const phonemeLevelPhrases = Array.isArray(item.phrases)
        ? item.phrases
        : Array.isArray(item.sentences)
          ? item.sentences
          : [];
      const words = normalizeWordsList(rawWords, phonemeLevelPhrases);
      const apiTip = String(
        item.tip ?? item.meo ?? item.note ?? item.khauHinh ?? ""
      ).trim();

      return {
        ...item,
        id,
        ipa,
        ukNote: String(item.ukNote || "").trim(),
        category: String(item.category || "consonant").trim(),
        voicing: String(item.voicing || "").trim(),
        tip: apiTip || getFallbackTip(ipa, id),
        words,
      };
    });
}

async function loadPhonemesFromJson() {
  state.isLoadingData = true;
  state.loadError = null;
  renderAll();

  try {
    const res = await fetch(PHONEMES_JSON_URL, {
      method: "GET",
      cache: "no-store",
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    const raw = await res.json();
    const list = normalizePhonemesPayload(raw);
    if (!list.length) {
      throw new Error("File ./phonemes.json trả về danh sách rỗng hoặc sai cấu trúc.");
    }

    const randomSelections = buildRandomSessionSelections(list);
    state.phonemes = list;
    state.activeWordIdx = randomSelections.wordMap;
    state.activePhraseIdxByPhoneme = randomSelections.phraseMap;
    state.selectedId = list[0].id;
    state.isLoadingData = false;
    state.loadError = null;
    renderAll();

    checkNewFarmDayRollover();
  } catch (err) {
    state.phonemes = [];
    state.selectedId = null;
    state.isLoadingData = false;
    state.loadError = err?.message || "Không thể tải dữ liệu âm từ ./phonemes.json.";
    renderAll();
  }
}

function getSelectedPhoneme() {
  if (!state.phonemes.length) return null;
  return state.phonemes.find((p) => p.id === state.selectedId) || state.phonemes[0];
}

function getActiveWord(p) {
  if (!p || !Array.isArray(p.words) || !p.words.length) {
    return { w: "", t: "", h: [], p: [], m: "" };
  }
  const idx = state.activeWordIdx[p.id] ?? 0;
  return p.words[idx] || p.words[0];
}

function getCurrentTarget() {
  const phoneme = getSelectedPhoneme();
  if (!phoneme) return null;
  const wordObj = getActiveWord(phoneme);
  const phrases = wordObj.p || [];

  if (state.practiceLevel === "phrase" && phrases.length > 0) {
    const rawIdx = state.activePhraseIdxByPhoneme[phoneme.id] ?? 0;
    const safeIdx = Math.max(0, Math.min(phrases.length - 1, rawIdx));
    const [en, pIpa, vi] = phrases[safeIdx];
    return {
      level: "phrase",
      isPhrase: true,
      phraseIdx: safeIdx,
      text: en,
      speakText: en,
      ipa: pIpa || "",
      vi: vi || "",
      targetWord: wordObj.w,
      homophones: [],
      phoneme,
      wordObj,
      silenceMs: 1000,
    };
  }

  if (state.practiceLevel === "word") {
    return {
      level: "word",
      isPhrase: false,
      phraseIdx: null,
      text: wordObj.w,
      speakText: wordObj.w,
      ipa: wordObj.t,
      vi: "",
      targetWord: wordObj.w,
      homophones: wordObj.h || [],
      phoneme,
      wordObj,
      silenceMs: 1000,
    };
  }

  return null;
}

function setPracticeLevel(level, phraseIdx = null) {
  if (state.isRecording || state.recordingPending || state.processingRecording || state.gradingInFlight || state.isHarvestReturning) return;
  state.practiceLevel = level;
  if (level === "phrase" && phraseIdx !== null) {
    state.activePhraseIdxByPhoneme[state.selectedId] = phraseIdx;
  }
  clearResult();
  renderBigCard();
}

function selectWordForPhoneme(wordIdx) {
  if (state.isRecording || state.recordingPending || state.processingRecording || state.gradingInFlight || state.isHarvestReturning) return;
  const p = getSelectedPhoneme();
  if (!p || !p.words[wordIdx]) return;
  state.activeWordIdx[p.id] = wordIdx;
  const wObj = p.words[wordIdx];
  const pLen = wObj && Array.isArray(wObj.p) ? wObj.p.length : 0;
  state.activePhraseIdxByPhoneme[p.id] = pLen > 0 ? Math.floor(Math.random() * pLen) : 0;
  clearResult();
  renderAll();
}

function selectPhoneme(id, popEnter = false) {
  if (state.isRecording || state.recordingPending || state.processingRecording || state.gradingInFlight || state.isHarvestReturning) return;
  state.selectedId = id;
  clearResult();
  renderAll();

  if (popEnter) {
    const card = $("focusCard");
    card.classList.remove("card-enter");
    void card.offsetWidth;
    card.classList.add("card-enter");
  }
}

function switchPhoneme(direction, popEnter = true) {
  const total = state.phonemes.length;
  if (!total) return;
  const curIdx = Math.max(0, state.phonemes.findIndex((p) => p.id === state.selectedId));
  const nextIdx = (((curIdx + direction) % total) + total) % total;
  selectPhoneme(state.phonemes[nextIdx].id, popEnter);
}

function tossAndSwitchPhoneme(direction) {
  if (state.isRecording || state.recordingPending || state.processingRecording || state.gradingInFlight || state.isHarvestReturning) return;
  if (state.isSwiping || state.isRecording || !state.phonemes.length) return;
  state.isSwiping = true;
  const card = $("focusCard");
  const overlay = $("cardSwipeOverlay");

  overlay.style.transition = "background-color 0.18s ease-out";
  overlay.style.backgroundColor = direction > 0
    ? "rgba(56, 189, 248, 0.26)"
    : "rgba(167, 139, 250, 0.26)";

  card.style.transition = "transform 0.32s ease-in, opacity 0.24s ease-in";
  card.style.transform = `translate(${direction > 0 ? -720 : 720}px, 16px) rotate(${direction > 0 ? -24 : 24}deg)`;
  card.style.opacity = "0";

  setTimeout(() => {
    card.style.transition = "none";
    card.style.transform = "translate(0px, 0px) rotate(0deg)";
    card.style.opacity = "1";
    overlay.style.transition = "none";
    overlay.style.backgroundColor = "transparent";
    state.isSwiping = false;
    switchPhoneme(direction, true);
  }, 245);
}

function renderProgress() {
  const total = state.phonemes.length;
  const count = state.mastered.size;
  const goldCount = goldUnits();
  const pct = total > 0 ? Math.min(100, Math.max(0, (count / total) * 100)) : 0;

  $("progressText").textContent = `${count}/${total}`;

  const bloomLayer = $("roadBloomLayer");
  if (bloomLayer) {
    const rightInset = Math.max(0, Math.min(100, 100 - pct));
    const clipVal = `inset(0 ${rightInset}% 0 0)`;
    bloomLayer.style.clipPath = clipVal;
    bloomLayer.style.webkitClipPath = clipVal;
  }

  const allTab = document.querySelector('#categoryTabs .tab[data-cat="all"]');
  if (allTab) allTab.textContent = `Tất cả (${total})`;

  const truck = $("truckMover");
  if (truck && !state.isHarvestReturning) {
    truck.style.left = `clamp(15px, ${pct}%, calc(100% - 15px))`;
  }

  const goldBadge = $("goldCountBadge");
  if (goldCount > 0) {
    goldBadge.style.display = "inline-flex";
    goldBadge.textContent = `⭐${goldCount}`;
  } else {
    goldBadge.style.display = "none";
  }
}

function highlightTargetWord(phrase, targetWord) {
  const safePhrase = escapeHtml(phrase);
  if (!targetWord) return safePhrase;
  const escapedWord = targetWord.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const regex = new RegExp(`\\b(${escapedWord}[a-z']*)\\b`, "gi");
  return safePhrase.replace(regex, "<mark>$1</mark>");
}

function renderBigCard() {
  const p = getSelectedPhoneme();
  const hasData = Boolean(p && !state.isLoadingData && !state.loadError);
  const canRead = hasData && Boolean(getCurrentTarget());
  $("recordUnifiedBox").classList.toggle("streak-only", state.practiceLevel === "phoneme");
  $("recordControlsCol").style.display = canRead ? "" : "none";
  $("autoStopTop").style.display = canRead ? "" : "none";
  $("recordBtn").disabled = !canRead;
  $("prevPhonemeBtn").disabled = !hasData;
  $("nextPhonemeBtn").disabled = !hasData;
  $("toggleMasterBtn").disabled = !hasData;

  if (state.isLoadingData) {
    $("phonemeTabLabel").textContent = "⏳ ...";
    $("stageBox").innerHTML = `<div style="padding:26px 10px;color:var(--muted);font-size:0.9rem;">Đang tải dữ liệu âm từ ./phonemes.json...</div>`;
    return;
  }

  if (state.loadError || !p) {
    $("phonemeTabLabel").textContent = "⚠️ Lỗi";
    $("stageBox").innerHTML = `
      <div style="padding:18px 10px;color:#fca5a5;font-size:0.86rem;">
        Không tải được dữ liệu âm: ${escapeHtml(state.loadError || "Danh sách trống")}
      </div>
      <div class="stage-controls">
        <button id="retryLoadBtn" class="btn" type="button">Tải lại dữ liệu</button>
      </div>
    `;
    $("retryLoadBtn").addEventListener("click", loadPhonemesFromJson);
    return;
  }

  const wordIdx = state.activeWordIdx[p.id] ?? 0;
  const wObj = getActiveWord(p);
  const phrases = wObj.p || [];
  const mastered = state.mastered.has(p.id);
  const isGold = mastered && state.goldStars.has(p.id);
  const cropIcon = mastered ? getCropForPhoneme(p.id) : "🌱";

  const focusCard = $("focusCard");
  focusCard.classList.toggle("mastered", mastered);
  focusCard.classList.toggle("gold-star", isGold);

  $("phonemeTabLabel").textContent = `${cropIcon} ${p.ipa}${isGold ? (state.tripleGoldStars.has(p.id) ? " ⭐×3" : " ⭐") : ""}`;

  const mBtn = $("toggleMasterBtn");
  if (isGold) {
    mBtn.textContent = `⭐ Đạt chuẩn`;
    mBtn.className = "master-pill gold";
  } else if (mastered) {
    mBtn.textContent = `✓ Đã đạt`;
    mBtn.className = "master-pill done";
  } else {
    mBtn.textContent = `○ Chưa đạt`;
    mBtn.className = "master-pill";
  }

  document.querySelectorAll("#levelTabs .level-tab-btn").forEach((btn) => {
    const lvl = btn.dataset.level;
    btn.classList.toggle("active", lvl === state.practiceLevel);
    if (lvl === "phrase") {
      btn.disabled = phrases.length === 0;
    }
  });

  const stageBox = $("stageBox");
  const catLabel = p.category === "monophthong" ? "Nguyên âm đơn" : p.category === "diphthong" ? "Nguyên âm đôi" : "Phụ âm";
  const vClass = p.voicing === "Nguyên âm" ? "vowel" : p.voicing === "Vô thanh" ? "voiceless" : "voiced";

  if (state.practiceLevel === "phoneme") {
    stageBox.innerHTML = `
      <div class="stage-main-ipa">${escapeHtml(p.ipa)}</div>
      <div class="tag-row">
        <span class="tag">${catLabel}</span>
        <span class="tag ${vClass}">${escapeHtml(p.voicing)}</span>
        ${p.ukNote ? `<span class="tag">${escapeHtml(p.ukNote)}</span>` : ""}
      </div>
      ${p.tip ? `<div class="tip-inline"><strong>Khẩu hình:</strong> ${escapeHtml(p.tip)}</div>` : ""}
      ${soundSampleInfo(p.ipa)?.example ? `<div class="tip-inline">Mẫu thu âm: ${escapeHtml(soundSampleInfo(p.ipa).example)} (nguồn từ mẫu)</div>` : ""}
      <div class="stage-controls">
        <button id="listenNormalBtn" class="btn" type="button">Nghe</button>
        <button id="listenSlowBtn" class="btn" type="button">Nghe chậm</button>
      </div>
    `;
    $("listenNormalBtn").addEventListener("click", () => playSoundSample(p.ipa, 0.9));
    $("listenSlowBtn").addEventListener("click", () => playSoundSample(p.ipa, 0.4));
  } else if (state.practiceLevel === "word") {
    const wordPillsHtml = p.words.map((item, idx) => {
      const isAct = idx === wordIdx;
      return `<button type="button" class="phrase-pill-btn${isAct ? " active" : ""}" data-widx="${idx}">${soldText(item.w)?lockLabel(escapeHtml(item.w)):escapeHtml(item.w)}</button>`;
    }).join("");

    stageBox.innerHTML = `
      <div class="phrase-pills" id="wordPills">${wordPillsHtml}</div>
      <div class="stage-main-word">${soldText(wObj.w)?lockLabel(escapeHtml(wObj.w)):escapeHtml(wObj.w)}</div>
      ${soldText(wObj.w)?soldNote:""}
      <div class="stage-sub-ipa">${escapeHtml(wObj.t)}</div>
      ${wObj.m ? `<div class="stage-sub-vi">${escapeHtml(wObj.m)}</div>` : ""}
      ${p.tip ? `<div class="tip-inline"><strong>Mẹo âm ${escapeHtml(p.ipa)}:</strong> ${escapeHtml(p.tip)}</div>` : ""}
      <div class="stage-controls">
        <button id="listenNormalBtn" class="btn" type="button">Nghe</button>
        <button id="listenSlowBtn" class="btn" type="button">Nghe chậm</button>
      </div>
    `;
    $("wordPills").addEventListener("click", (e) => {
      const btn = e.target.closest(".phrase-pill-btn");
      if (!btn) return;
      selectWordForPhoneme(Number(btn.dataset.widx));
    });
    $("listenNormalBtn").addEventListener("click", () => speakText(wObj.w, 1.0));
    $("listenSlowBtn").addEventListener("click", () => speakText(wObj.w, 0.4));
  } else if (phrases.length === 0) {
    stageBox.innerHTML = `
      <div style="padding:18px 10px;color:var(--muted);font-size:0.88rem;">
        Chưa có câu ví dụ (cột <strong>en</strong>) cho từ <strong>${escapeHtml(wObj.w || p.ipa)}</strong>.
      </div>
      <div class="stage-controls">
        <button id="switchToWordBtn" class="btn" type="button">Chuyển sang Từ</button>
      </div>
    `;
    $("switchToWordBtn").addEventListener("click", () => setPracticeLevel("word"));
  } else {
    const rawIdx = state.activePhraseIdxByPhoneme[p.id] ?? 0;
    const safeIdx = Math.max(0, Math.min(phrases.length - 1, rawIdx));
    const [en, pIpa, vi] = phrases[safeIdx];
    const pillsHtml = phrases.map((ph, idx) => {
      const isPassed = state.masteredPhrases.has(normalizeForMatch(ph[0]));
      const isAct = idx === safeIdx;
      return `<button type="button" class="phrase-pill-btn${isAct ? " active" : ""}${isPassed ? " passed" : ""}" data-pidx="${idx}">${soldText(ph[0],true)?"🔒 ":isPassed?"✓ ":""}Câu ${idx + 1}</button>`;
    }).join("");

    stageBox.innerHTML = `
      <div class="phrase-pills" id="phrasePills">${pillsHtml}</div>
      <div class="stage-main-phrase">${soldText(en,true)?lockLabel(highlightTargetWord(en,wObj.w)):highlightTargetWord(en,wObj.w)}</div>
      ${soldText(en,true)?soldNote:""}
      ${pIpa ? `<div class="stage-sub-ipa">${escapeHtml(pIpa)}</div>` : ""}
      ${vi ? `<div class="stage-sub-vi">${escapeHtml(vi)}</div>` : ""}
      ${p.tip ? `<div class="tip-inline"><strong>Mẹo âm ${escapeHtml(p.ipa)}:</strong> ${escapeHtml(p.tip)}</div>` : ""}
      <div class="stage-controls">
        <button id="listenNormalBtn" class="btn" type="button">Nghe</button>
        <button id="listenSlowBtn" class="btn" type="button">Nghe chậm</button>
      </div>
    `;
    $("phrasePills").addEventListener("click", (e) => {
      const btn = e.target.closest(".phrase-pill-btn");
      if (!btn) return;
      setPracticeLevel("phrase", Number(btn.dataset.pidx));
    });
    $("listenNormalBtn").addEventListener("click", () => speakText(en, 0.94));
    $("listenSlowBtn").addEventListener("click", () => speakText(en, 0.4));
  }

  $("autoStopLabel").textContent = "Tự ngắt sau 1s im lặng cuối";
  updateRecordButton(state.isRecording);

  document.querySelectorAll("#modeSwitch .mode-btn").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.mode === state.mode);
  });
}

function renderGrid() {
  if (state.isLoadingData) {
    gridEl.innerHTML = `<div style="grid-column:1/-1;text-align:center;padding:18px;color:var(--muted);font-size:0.84rem;">Đang tải danh sách âm...</div>`;
    return;
  }
  if (state.loadError) {
    gridEl.innerHTML = `<div style="grid-column:1/-1;text-align:center;padding:18px;color:#fca5a5;font-size:0.84rem;">Lỗi tải dữ liệu. Bấm "Tải lại dữ liệu" ở khung trên.</div>`;
    return;
  }
  const q = state.search.trim().toLowerCase();
  const filtered = state.phonemes.filter((p) => {
    if (state.category === "unlearned" && state.mastered.has(p.id)) return false;
    if (state.category !== "all" && state.category !== "unlearned" && p.category !== state.category) return false;
    if (!q) return true;
    return (
      p.ipa.toLowerCase().includes(q) ||
      p.tip.toLowerCase().includes(q) ||
      p.words.some((item) => item.w.toLowerCase().includes(q))
    );
  });

  gridEl.innerHTML = "";
  if (!filtered.length) {
    gridEl.innerHTML = `<div style="grid-column:1/-1;text-align:center;padding:18px;color:var(--muted);font-size:0.84rem;">Không có âm phù hợp.</div>`;
    return;
  }

  filtered.forEach((p) => {
    const wObj = getActiveWord(p);
    const card = document.createElement("button");
    card.type = "button";
    const isSelected = p.id === state.selectedId;
    const isMastered = state.mastered.has(p.id);
    const isGold = isMastered && state.goldStars.has(p.id);
    const justBloomed = state.justBloomedId === p.id;
    card.className = `card${isSelected ? " selected" : ""}${isMastered ? " mastered" : ""}${isGold ? " gold-star" : ""}${justBloomed ? " just-bloomed" : ""}`;

    const dotClass = p.voicing === "Nguyên âm" ? "v-vowel" : p.voicing === "Vô thanh" ? "v-voiceless" : "v-voiced";
    const crop = isMastered ? getCropForPhoneme(p.id) : "🌱";
    card.innerHTML = `
      ${!isMastered ? `<span class="voicing-dot ${dotClass}"></span>` : ""}
      ${isGold ? `<span class="star-badge">${state.tripleGoldStars.has(p.id) ? "⭐×3" : "⭐"}</span>` : ""}
      <span class="ipa-symbol">${escapeHtml(p.ipa)}</span>
      <span class="crop-icon">${crop}</span>
      <span class="card-word">${soldText(wObj.w)?lockLabel(escapeHtml(wObj.w)):escapeHtml(wObj.w)}</span>
    `;
    card.addEventListener("click", () => {
      selectPhoneme(p.id, true);
      $("focusScene").scrollIntoView({ behavior: "smooth", block: "nearest" });
    });
    gridEl.appendChild(card);
  });

  if (state.justBloomedId !== null) {
    state.justBloomedId = null;
  }
}

function renderAll() {
  renderTopBar();
  renderProgress();
  renderBigCard();
  renderGrid();
}

function markMastered(id, value = true, options = {}) {
  if (state.isHarvestReturning) return;
  const { score = null, withFx = false, isPhrase = false, goldEligible = false, target = null } = options;
  if(value&&soldTarget(target)){renderBigCard();return false;}
  const wasMastered = state.mastered.has(id);
  let upgradedToGold = false;

  if (value) {
    state.mastered.add(id);
    if (goldEligible && typeof score === "number" && score >= 90) {
      upgradedToGold = awardGold(id, isPhrase);
    }
    if (!wasMastered || upgradedToGold) {
      state.justBloomedId = id;
      if(target&&addContributor(saleLedger,id,saleKey(target.text,target.isPhrase),state.farmDay))saveSaleLedger();
    }

    if (!wasMastered) {
      state.dailyHarvestCount += 1;
      if (state.dailyHarvestCount >= 5 && state.streakLastQualifiedDay !== state.farmDay) {
        const yesterdayKey = shiftDayKey(state.farmDay, -1);
        if (state.streakLastQualifiedDay === yesterdayKey) {
          state.streak += 1;
        } else {
          state.streak = 1;
        }
        state.streakLastQualifiedDay = state.farmDay;
        showToast(`🔥 Đạt 5 nông sản hôm nay! Streak: ${state.streak} ngày`, 3200);
      }
      saveEconomyAndStreak();
    }
  } else {
    state.mastered.delete(id);
    state.goldStars.delete(id);
    state.tripleGoldStars.delete(id);
    saleLedger.pending.delete(id);saveSaleLedger();
  }

  progressStorage.setItem(STORAGE.mastered, JSON.stringify([...state.mastered]));
  progressStorage.setItem(STORAGE.goldStars, JSON.stringify([...state.goldStars]));
  progressStorage.setItem(STORAGE.tripleGoldStars, JSON.stringify([...state.tripleGoldStars]));

  if (value && withFx) {
    const isGoldNow = goldEligible && typeof score === "number" && score >= 90 && state.goldStars.has(id);
    triggerFarmHarvestFx(getCropForPhoneme(id), isGoldNow);
  }

  renderTopBar();
  renderProgress();
  renderBigCard();
  renderGrid();

  const total = state.phonemes.length;
  if (value && total > 0 && state.mastered.size >= total) {
    const settleHarvest = () => {
      if (state.mastered.size < total || state.isHarvestReturning) return;
      if (state.isRecording || state.recordingPending || state.processingRecording || state.gradingInFlight) {
        setTimeout(settleHarvest, 100);
        return;
      }
      const earned = calculateHarvestPayout(state.mastered.size, goldUnits(), total, state.streak);
      runHarvestPayoutAndTruckReturn(
        earned,
        `Nông sản bội thu, mùa vụ này bán được ${earned}$`
      );
    };
    setTimeout(settleHarvest, 480);
  }
}

function markPhrasePassed(phraseText) {
  if(soldText(phraseText,true))return;
  const k = normalizeForMatch(phraseText);
  if (!k) return;
  state.masteredPhrases.add(k);
  progressStorage.setItem(STORAGE.masteredPhrases, JSON.stringify([...state.masteredPhrases]));
  renderBigCard();
}

function showResult(type, title, badge, bodyHtml, showAskAi = false) {
  const card = $("resultCard");
  card.className = "result-card show" + (type !== "neutral" ? " " + type : "");
  $("resultTitle").innerHTML = title;
  $("resultBadge").textContent = badge;
  $("resultBody").innerHTML = bodyHtml + ((type==="pass"||type==="gold")&&soldTarget(state.lastRecordedTarget)?soldNote:"");
  $("askAiBtn").style.display = showAskAi && state.lastBlob ? "inline-flex" : "none";
}

function clearResult() {
  clearRecordedAudio();
  $("resultCard").className = "result-card";
  $("audioPlayback").style.display = "none";
  $("askAiBtn").style.display = "none";
}

registerSpeechHooks({
  getCurrentTarget,
  markMastered,
  markPhrasePassed,
  showResult,
  clearResult,
});

(function setupCardSwipe() {
  const card = $("focusCard");
  const overlay = $("cardSwipeOverlay");
  let startX = 0;
  let startY = 0;
  let currentX = 0;
  let currentY = 0;
  let isDragging = false;
  let horizontalLocked = false;

  card.addEventListener("pointerdown", (e) => {
    if (state.isRecording || state.recordingPending || state.processingRecording || state.gradingInFlight || state.isSwiping || state.isHarvestReturning || !state.phonemes.length) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    const interactive = e.target.closest("button, input, select, audio, a, label");
    if (interactive) return;

    isDragging = true;
    horizontalLocked = false;
    startX = e.clientX;
    startY = e.clientY;
    currentX = startX;
    currentY = startY;
  });

  card.addEventListener("pointermove", (e) => {
    if (!isDragging) return;
    currentX = e.clientX;
    currentY = e.clientY;
    const dx = currentX - startX;
    const dy = currentY - startY;

    if (!horizontalLocked) {
      if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx) * 1.15) {
        isDragging = false;
        return;
      }
      if (Math.abs(dx) > 8 && Math.abs(dx) >= Math.abs(dy)) {
        horizontalLocked = true;
        try { card.setPointerCapture(e.pointerId); } catch {}
        card.style.transition = "none";
        overlay.style.transition = "none";
      } else {
        return;
      }
    }

    e.preventDefault();
    const rotate = dx * 0.05;
    card.style.transform = `translate(${dx}px, ${dy * 0.25}px) rotate(${rotate}deg)`;

    const opacity = Math.min(Math.hypot(dx, dy) / 100, 0.35);
    if (dx < 0) {
      overlay.style.backgroundColor = `rgba(56, 189, 248, ${opacity})`;
    } else {
      overlay.style.backgroundColor = `rgba(167, 139, 250, ${opacity})`;
    }
  });

  function finishSwipe(e) {
    if (!isDragging) return;
    isDragging = false;
    if (horizontalLocked) {
      try { card.releasePointerCapture(e.pointerId); } catch {}
    }

    const dx = currentX - startX;
    if (e.type !== "pointercancel" && horizontalLocked && Math.abs(dx) >= 58 &&
        !state.isRecording && !state.recordingPending && !state.processingRecording && !state.gradingInFlight && !state.isHarvestReturning) {
      tossAndSwitchPhoneme(dx < 0 ? 1 : -1);
      return;
    }

    card.style.transition = "transform 0.35s cubic-bezier(0.22, 1.35, 0.36, 1)";
    card.style.transform = "translate(0px, 0px) rotate(0deg)";
    overlay.style.transition = "background-color 0.25s ease-out";
    overlay.style.backgroundColor = "transparent";
  }

  card.addEventListener("pointerup", finishSwipe);
  card.addEventListener("pointercancel", finishSwipe);
})();

(function lockBrowserSwipeMistakes() {
  document.addEventListener("touchstart", (e) => {
    if (e.touches.length !== 1) return;
    const x = e.touches[0].clientX;
    const edgeZone = 26;
    if (x <= edgeZone || x >= window.innerWidth - edgeZone) {
      e.preventDefault();
    }
  }, { passive: false });

  let lastTouchY = 0;
  document.addEventListener("touchstart", (e) => {
    if (e.touches.length === 1) {
      lastTouchY = e.touches[0].clientY;
    }
  }, { passive: true });

  document.addEventListener("touchmove", (e) => {
    if (e.touches.length !== 1) return;
    const curY = e.touches[0].clientY;
    const dy = curY - lastTouchY;
    lastTouchY = curY;

    const scrollTop = window.scrollY || document.documentElement.scrollTop || 0;
    if (scrollTop <= 0 && dy > 0 && !e.target.closest(".modal-box")) {
      e.preventDefault();
    }
  }, { passive: false });
})();

// ---------------------------------------------------------
// Event Wiring
// ---------------------------------------------------------
$("prevPhonemeBtn").addEventListener("click", () => switchPhoneme(-1, true));
$("nextPhonemeBtn").addEventListener("click", () => switchPhoneme(1, true));

$("toggleMasterBtn").addEventListener("click", () => {
  const p = getSelectedPhoneme();
  if (!p) return;
  if (state.isRecording || state.recordingPending || state.processingRecording || state.gradingInFlight || state.isHarvestReturning) return;
  const nextVal = !state.mastered.has(p.id);
  const target=getCurrentTarget();
  if(nextVal&&soldTarget(target)){showToast("🔒 Từ/câu này đã bán hôm nay, hãy chọn bài khác.");return;}
  // Manual phoneme progress is retained; no unspoken item is falsely marked as sold.
  markMastered(p.id, nextVal, { withFx: nextVal });
});

$("levelTabs").addEventListener("click", (e) => {
  const btn = e.target.closest(".level-tab-btn");
  if (!btn || btn.disabled) return;
  setPracticeLevel(btn.dataset.level);
});

$("modeSwitch").addEventListener("click", (e) => {
  const btn = e.target.closest(".mode-btn");
  if (!btn) return;
  if (state.isRecording || state.recordingPending || state.processingRecording || state.gradingInFlight) return;
  state.mode = btn.dataset.mode;
  progressStorage.setItem(STORAGE.mode, state.mode);
  renderBigCard();
});

$("recordBtn").addEventListener("click", () => {
  if (state.isRecording) {
    stopRecording(true);
  } else {
    startRecording();
  }
});

$("askAiBtn").addEventListener("click", async () => {
  await retryLastRecording();
});

$("categoryTabs").addEventListener("click", (e) => {
  const tab = e.target.closest(".tab");
  if (!tab) return;
  state.category = tab.dataset.cat;
  document.querySelectorAll("#categoryTabs .tab").forEach((t) => t.classList.toggle("active", t === tab));
  renderGrid();
});

$("searchInput").addEventListener("input", (e) => {
  state.search = e.target.value;
  renderGrid();
});

$("resetProgressBtn").addEventListener("click", () => {
  if (state.isHarvestReturning || state.isRecording || state.recordingPending || state.processingRecording || state.gradingInFlight) return;
  if (!confirm("Huỷ đơn hàng hiện tại và đặt lại toàn bộ tiến độ 44 âm?")) return;
  state.mastered.clear();
  state.goldStars.clear();
  state.tripleGoldStars.clear();
  state.masteredPhrases.clear();
  progressStorage.removeItem(STORAGE.mastered);
  progressStorage.removeItem(STORAGE.goldStars);
  progressStorage.removeItem(STORAGE.tripleGoldStars);
  progressStorage.removeItem(STORAGE.masteredPhrases);
  saleLedger.pending.clear();saveSaleLedger();
  clearResult();
  renderAll();
  showToast("Đã huỷ đơn và đặt lại tiến độ mùa vụ.");
});

// Streak Modal Listeners
$("streakBtn").addEventListener("click", openStreakModal);
$("closeStreakModalBtn").addEventListener("click", () => $("streakModal").classList.remove("show"));
$("streakModal").addEventListener("click", (e) => {
  if (e.target === $("streakModal")) $("streakModal").classList.remove("show");
});
$("streakRestoreInlineBtn").addEventListener("click", restoreMissedStreak);

// Missed Streak Daily Prompt Listeners
$("confirmRestoreStreakBtn").addEventListener("click", restoreMissedStreak);
$("dismissMissedStreakBtn").addEventListener("click", () => {
  $("missedStreakModal").classList.remove("show");
});
$("missedStreakModal").addEventListener("click", (e) => {
  if (e.target === $("missedStreakModal")) $("missedStreakModal").classList.remove("show");
});

// Farm, Truck & City Clickable Nodes -> Open Location Modal
function bindLocationNode(el, type, tapClass = "node-tap") {
  if (!el) return;
  const trigger = () => {
    pulseElement(el, tapClass);
    openLocationModal(type);
  };
  el.addEventListener("click", trigger);
  el.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      trigger();
    }
  });
}

bindLocationNode($("farmStartNode"), "farm", "node-tap");
bindLocationNode($("truckMover"), "truck", "truck-tap");
bindLocationNode($("cityEndNode"), "city", "node-tap");

$("closeLocationModalBtn").addEventListener("click", () => {
  $("locationModal").classList.remove("show");
});
$("locationModal").addEventListener("click", (e) => {
  if (e.target === $("locationModal")) $("locationModal").classList.remove("show");
});

// Open the location's future mini game by tapping its equipped image.
function openMiniGame() {
  const titles = {farm:"Farm",truck:"Road",city:"City"};
  const title = titles[currentLocationType];
  if (!title) return;
  if (currentLocationType === "truck" && (state.isRecording || state.recordingPending || state.processingRecording || state.gradingInFlight)) { showToast("Hãy kết thúc lượt ghi âm IPA trước khi vào Road."); return; }
  closeRoad();
  $("miniGameTitle").textContent = title;
  $("miniGameBackBtn").textContent = currentLocationType === "truck" ? "← Back" : "← Quay lại";
  $("locationModal").classList.remove("show");
  $("miniGameScreen").hidden = false;
  if (currentLocationType === "truck") openRoad($("miniGameScreen"), getSelectedItem("truck")?.src, () => {
    if ($("miniGameScreen").hidden || currentLocationType !== "truck") return;
    closeRoad();
    currentLocationType = "city";
    $("miniGameTitle").textContent = "City";
    $("miniGameBackBtn").textContent = "← Quay lại";
    $("miniGameBackBtn").focus();
  });
  $("miniGameBackBtn").focus();
}
function closeMiniGame() {
  if ($("miniGameScreen").hidden) return;
  const wasRoad = currentLocationType === "truck";
  closeRoad();
  $("miniGameScreen").hidden = true;
  $("miniGameBackBtn").textContent = "← Quay lại";
  if (wasRoad) {
    $("locationModal").classList.remove("show");
    $("truckMover").focus();
    return;
  }
  if (currentLocationType) {
    openLocationModal(currentLocationType);
    $("locationAssetPreview").focus();
  }
}
$("locationAssetPreview").addEventListener("click", openMiniGame);
$("miniGameBackBtn").addEventListener("click", closeMiniGame);
document.addEventListener("keydown", e => {
  if (e.key === "Escape" && !$("miniGameScreen").hidden) {
    e.preventDefault();
    closeMiniGame();
  }
});

// Periodic 07:00 AM rollover check
document.addEventListener("visibilitychange", () => {
  if (!document.hidden && state.phonemes.length) {
    checkNewFarmDayRollover();
  }
});
setInterval(() => {
  if (state.phonemes.length) {
    checkNewFarmDayRollover();
  }
}, 60000);

// Initialize
const visualReady = initCustomVisualAssets(renderTopBar, () => {
  const modal = $("locationModal");
  if (!modal || !modal.classList.contains("show")) return;
  const title = $("locationModalTitle")?.textContent || "";
  if (title.includes("Nông trại")) openLocationModal("farm");
  else if (title.includes("Xe chở")) openLocationModal("truck");
  else if (title.includes("Thành phố")) openLocationModal("city");
});
initShop({ onRestoreStreak: restoreMissedStreak, onAfterChange: renderTopBar });
initVoices();
const accountReady = initAccount();
// Restore the correct account snapshot before any harvest/day rollover can run.
const dataReady = Promise.resolve(accountReady).then(() => loadPhonemesFromJson());
Promise.allSettled([visualReady, dataReady, accountReady]).then(() => {
  clearTimeout(window.gameLoadingTimeout);
  const screen = $("gameLoadingScreen");
  if (!screen) return;
  // Cho trình duyệt dựng xong bố cục trước khi bỏ lớp che.
  requestAnimationFrame(() => requestAnimationFrame(() => {
    screen.classList.add("finished");
    setTimeout(() => screen.remove(), 500);
  }));
});
