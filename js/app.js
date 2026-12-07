import {
  PHONEMES_JSON_URL,
  ASSET_FOLDERS,
  STREAK_TIERS,
  STORAGE,
  getFallbackTip,
} from "./config.js";
import {
  state,
  getFarmDayKey,
  diffFarmDays,
  getStreakTier,
  getCropForPhoneme,
  buildRandomSessionSelections,
  resolvedStreakImages,
  calculateHarvestPayout,
  saveEconomyAndStreak,
} from "./state.js";
import { initVoices, speakText, toggleRecording } from "./speech.js";
import {
  playCoinSound,
  playBloomSound,
  playSoftErrorSound,
  spawnFxParticles,
} from "./fx.js";
import { initShop } from "./shop.js";

let toastTimer = null;
let harvestTimers = [];

export function showToast(msg, duration = 2300) {
  const el = document.getElementById("toast");
  if (!el) return;
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), duration);
}

// ============================================================================
// CHUẨN HÓA DỮ LIỆU PHONEMES.JSON
// ============================================================================
function normalizeIpa(raw) {
  const clean = String(raw || "").replace(/^\/+|\/+$/g, "").trim();
  return clean ? `/${clean}/` : "";
}

function normalizeCategory(rawCat, id) {
  const c = String(rawCat || "").toLowerCase().trim();
  if (c.includes("diph") || c.includes("đôi")) return "diphthong";
  if (c.includes("mono") || c.includes("đơn") || c === "vowel") return "monophthong";
  if (c.includes("cons") || c.includes("phụ")) return "consonant";
  const idx = Number(id) || 0;
  if (idx >= 1 && idx <= 12) return "monophthong";
  if (idx >= 13 && idx <= 20) return "diphthong";
  return "consonant";
}

function normalizePhonemesPayload(payload) {
  const list = Array.isArray(payload)
    ? payload
    : Array.isArray(payload?.phonemes)
      ? payload.phonemes
      : Array.isArray(payload?.items)
        ? payload.items
        : [];

  return list.map((raw, idx) => {
    const id = Number(raw.id) || idx + 1;
    const ipa = normalizeIpa(raw.ipa || raw.symbol || raw.phoneme);
    const category = normalizeCategory(raw.category || raw.cat || raw.type, id);
    const tip = String(raw.tip || raw.guide || raw.description || "").trim() || getFallbackTip(ipa, id);

    let words = [];
    if (Array.isArray(raw.words) && raw.words.length > 0) {
      words = raw.words.map((wItem) => {
        if (typeof wItem === "string") {
          return { w: wItem, ipa: "", m: "", p: [] };
        }
        const rawPhrases = Array.isArray(wItem.p)
          ? wItem.p
          : Array.isArray(wItem.phrases)
            ? wItem.phrases
            : wItem.phrase
              ? [{ t: wItem.phrase, ipa: wItem.phraseIpa || "", m: wItem.phraseMeaning || "" }]
              : [];

        const phrases = rawPhrases
          .map((pItem) =>
            typeof pItem === "string"
              ? { t: pItem, ipa: "", m: "" }
              : {
                  t: String(pItem.t || pItem.text || pItem.phrase || "").trim(),
                  ipa: String(pItem.ipa || pItem.transcription || "").trim(),
                  m: String(pItem.m || pItem.meaning || "").trim(),
                }
          )
          .filter((p) => p.t);

        return {
          w: String(wItem.w || wItem.word || "").trim(),
          ipa: String(wItem.ipa || wItem.transcription || "").trim(),
          m: String(wItem.m || wItem.meaning || "").trim(),
          p: phrases,
        };
      }).filter((w) => w.w);
    } else if (raw.word) {
      const phrases = raw.phrase
        ? [{ t: String(raw.phrase).trim(), ipa: String(raw.phraseIpa || "").trim(), m: String(raw.phraseMeaning || "").trim() }]
        : [];
      words = [
        {
          w: String(raw.word).trim(),
          ipa: String(raw.wordIpa || "").trim(),
          m: String(raw.meaning || "").trim(),
          p: phrases,
        },
      ];
    }

    return { id, ipa, category, tip, words };
  });
}

// ============================================================================
// LƯU TIẾN ĐỘ & XỬ LÝ NGÀY MỚI / STREAK (RESET LÚC 7H SÁNG)
// ============================================================================
function saveProgressSets() {
  localStorage.setItem(STORAGE.mastered, JSON.stringify([...state.mastered]));
  localStorage.setItem(STORAGE.goldStars, JSON.stringify([...state.goldStars]));
  localStorage.setItem(STORAGE.masteredPhrases, JSON.stringify([...state.masteredPhrases]));
}

function preloadStreakBadgeImages() {
  STREAK_TIERS.forEach((tier) => {
    const url = `${ASSET_FOLDERS.streak}/${tier.key}.png`;
    const img = new Image();
    img.onload = () => {
      resolvedStreakImages[tier.key] = url;
      renderEconomyAndStreak();
    };
    img.onerror = () => {
      resolvedStreakImages[tier.key] = null;
    };
    img.src = url;
  });
}

function syncDailyRollover() {
  const todayKey = getFarmDayKey();
  if (state.farmDay === todayKey) return;

  const gap = diffFarmDays(state.farmDay, todayKey);
  if (gap >= 1) {
    // Nếu hôm qua chưa đạt đủ 5 lượt thu hoạch mà đang có streak thì mất streak & mở cơ hội khôi phục
    if (state.streak > 0 && state.streakLastQualifiedDay !== state.farmDay && gap >= 2) {
      const lostStreak = state.streak;
      state.missedStreakOffer = {
        lostStreak,
        cost: Math.max(10, lostStreak * 5),
        offeredDay: todayKey,
      };
      state.streak = 0;
    } else if (state.streak > 0 && gap > 1) {
      const lostStreak = state.streak;
      state.missedStreakOffer = {
        lostStreak,
        cost: Math.max(10, lostStreak * 5),
        offeredDay: todayKey,
      };
      state.streak = 0;
    }
    state.farmDay = todayKey;
    state.dailyHarvestCount = 0;
    saveEconomyAndStreak();
  }

  // Hiển thị popup nhắc khôi phục streak 1 lần/ngày nếu vừa bỏ lỡ
  if (
    state.missedStreakOffer &&
    state.missedStreakOffer.lostStreak > 0 &&
    state.missedPromptShownDay !== todayKey
  ) {
    state.missedPromptShownDay = todayKey;
    saveEconomyAndStreak();
    openMissedStreakModal();
  }
}

function restoreMissedStreak() {
  const offer = state.missedStreakOffer;
  if (!offer) return;
  if (state.money < offer.cost) {
    showToast(`Cần ${offer.cost}$ để khôi phục chuỗi ${offer.lostStreak} ngày (hiện có ${state.money}$)!`);
    return;
  }
  state.money -= offer.cost;
  state.streak = offer.lostStreak;
  state.streakLastQualifiedDay = state.farmDay;
  state.missedStreakOffer = null;
  saveEconomyAndStreak();
  playCoinSound();
  renderEconomyAndStreak();
  closeMissedStreakModal();
  closeStreakModal();
  showToast(`🔥 Đã khôi phục chuỗi ${state.streak} ngày! (-${offer.cost}$)`);
}

// ============================================================================
// LẤY MỤC TIÊU HIỆN TẠI TRÊN THẺ STUDIO
// ============================================================================
function getCurrentPhoneme() {
  return state.phonemes.find((p) => p.id === state.selectedId) || state.phonemes[0] || null;
}

function getCurrentTargetInfo() {
  const p = getCurrentPhoneme();
  if (!p) return null;

  const wIdx = state.activeWordIdx[p.id] || 0;
  const wordObj = p.words[wIdx] || p.words[0] || { w: "", ipa: "", m: "", p: [] };
  const pIdx = state.activePhraseIdxByPhoneme[p.id] || 0;
  const phraseObj = wordObj.p?.[pIdx] || wordObj.p?.[0] || { t: wordObj.w, ipa: wordObj.ipa, m: wordObj.m };

  if (state.practiceLevel === "phoneme") {
    return {
      phonemeId: p.id,
      level: "phoneme",
      targetPhoneme: p.ipa,
      targetWord: wordObj.w,
      expectedText: wordObj.w,
      ipa: wordObj.ipa || p.ipa,
      meaning: wordObj.m,
    };
  }

  if (state.practiceLevel === "phrase") {
    return {
      phonemeId: p.id,
      level: "phrase",
      targetPhoneme: p.ipa,
      targetWord: wordObj.w,
      expectedText: phraseObj.t || wordObj.w,
      ipa: phraseObj.ipa || wordObj.ipa,
      meaning: phraseObj.m || wordObj.m,
    };
  }

  return {
    phonemeId: p.id,
    level: "word",
    targetPhoneme: p.ipa,
    targetWord: wordObj.w,
    expectedText: wordObj.w,
    ipa: wordObj.ipa || p.ipa,
    meaning: wordObj.m,
  };
}

// ============================================================================
// RENDER GIAO DIỆN
// ============================================================================
function renderEconomyAndStreak() {
  const moneyText = document.getElementById("moneyText");
  const topStreakBadge = document.getElementById("topStreakBadge");
  const topStreakText = document.getElementById("topStreakText");
  const topStreakBonus = document.getElementById("topStreakBonus");

  if (moneyText) moneyText.textContent = `${state.money}$`;

  const tier = getStreakTier(state.streak);
  if (topStreakBadge) {
    const imgUrl = resolvedStreakImages[tier.key];
    topStreakBadge.innerHTML = imgUrl
      ? `<img src="${imgUrl}" alt="${tier.name}" />`
      : tier.fallback;
  }
  if (topStreakText) topStreakText.textContent = `${state.streak} ngày`;
  if (topStreakBonus) {
    if (tier.bonusPct > 0) {
      topStreakBonus.style.display = "inline-block";
      topStreakBonus.textContent = `+${tier.bonusPct}%`;
    } else {
      topStreakBonus.style.display = "none";
    }
  }
}

function renderProgressAndRoad() {
  const total = state.phonemes.length || 44;
  const masteredCount = state.mastered.size;
  const goldCount = state.goldStars.size;
  const pct = total > 0 ? Math.min(100, (masteredCount / total) * 100) : 0;

  const progressText = document.getElementById("progressText");
  const goldCountBadge = document.getElementById("goldCountBadge");
  const resetBtn = document.getElementById("resetProgressBtn");
  const roadBloomLayer = document.getElementById("roadBloomLayer");
  const truckMover = document.getElementById("truckMover");

  if (progressText) progressText.textContent = `${masteredCount}/${total}`;

  if (goldCountBadge) {
    if (goldCount > 0) {
      goldCountBadge.style.display = "inline-block";
      goldCountBadge.textContent = `⭐${goldCount}`;
    } else {
      goldCountBadge.style.display = "none";
    }
  }

  if (resetBtn) {
    if (masteredCount > 0) {
      const payout = calculateHarvestPayout(masteredCount, goldCount, total, state.streak);
      resetBtn.textContent = `🚜 Thu hoạch (+${payout}$)`;
      resetBtn.classList.remove("btn-ghost");
      resetBtn.classList.add("btn-primary");
    } else {
      resetBtn.textContent = "Đặt lại";
      resetBtn.classList.add("btn-ghost");
      resetBtn.classList.remove("btn-primary");
    }
  }

  if (!state.isHarvestReturning) {
    if (roadBloomLayer) {
      const rightClip = Math.max(0, 100 - pct);
      roadBloomLayer.style.clipPath = `inset(0 ${rightClip}% 0 0)`;
    }
    if (truckMover) {
      truckMover.style.left = `${pct}%`;
    }
  }
}

function renderFocusCard() {
  const p = getCurrentPhoneme();
  const stageBox = document.getElementById("stageBox");
  if (!stageBox) return;

  if (state.isLoadingData) {
    stageBox.innerHTML = `<div style="color:var(--muted);padding:18px 0;">Đang tải dữ liệu 44 âm IPA...</div>`;
    return;
  }

  if (state.loadError || !p) {
    stageBox.innerHTML = `<div style="color:#fca5a5;padding:12px 0;">${state.loadError || "Không tìm thấy dữ liệu âm IPA."}</div>`;
    return;
  }

  const isMastered = state.mastered.has(p.id);
  const isGold = state.goldStars.has(p.id);
  const crop = getCropForPhoneme(p.id);

  const focusCard = document.getElementById("focusCard");
  if (focusCard) {
    focusCard.classList.toggle("is-mastered", isMastered);
    focusCard.classList.toggle("is-gold", isGold);
  }

  const focusTopIpa = document.getElementById("focusTopIpa");
  if (focusTopIpa) {
    focusTopIpa.textContent = `${isMastered ? crop : "🌱"} ${p.ipa}${isGold ? " ⭐" : ""}`;
  }

  const toggleMasterBtn = document.getElementById("toggleMasterBtn");
  if (toggleMasterBtn) {
    toggleMasterBtn.classList.toggle("done", isMastered);
    toggleMasterBtn.textContent = isMastered ? "✓ Đã đạt" : "○ Chưa đạt";
  }

  document.querySelectorAll("#levelTabs .level-tab-btn").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.level === state.practiceLevel);
  });

  document.querySelectorAll("#modeSwitch .mode-btn").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.mode === state.mode);
  });

  const wIdx = state.activeWordIdx[p.id] || 0;
  const wordObj = p.words[wIdx] || p.words[0] || { w: "", ipa: "", m: "", p: [] };
  const pIdx = state.activePhraseIdxByPhoneme[p.id] || 0;
  const phraseObj = wordObj.p?.[pIdx] || wordObj.p?.[0] || null;

  let html = "";

  if (state.practiceLevel === "phoneme") {
    html = `
      <div class="stage-main-row">
        <div class="stage-hero-text">${escapeHtml(p.ipa)}</div>
        <button id="stageSpeakBtn" class="speak-btn" type="button" title="Nghe âm mẫu">🔊</button>
      </div>
      ${
        wordObj.w
          ? `<div class="stage-sub-ipa" style="margin-top:8px;">
               Từ mẫu chấm điểm: <strong>${escapeHtml(wordObj.w)}</strong> ${escapeHtml(wordObj.ipa || "")}
               <button id="stageSampleWordBtn" class="variant-pill" style="margin-left:6px;" type="button">🔊 Nghe từ</button>
             </div>`
          : ""
      }
      ${p.tip ? `<div class="stage-tip">💡 ${escapeHtml(p.tip)}</div>` : ""}
    `;
  } else if (state.practiceLevel === "word") {
    const variantButtons =
      p.words.length > 1
        ? `<div class="variant-pills">
            ${p.words
              .map(
                (w, idx) =>
                  `<button class="variant-pill ${idx === wIdx ? "active" : ""}" data-word-idx="${idx}" type="button">${escapeHtml(w.w)}</button>`
              )
              .join("")}
          </div>`
        : "";

    html = `
      <div class="stage-main-row">
        <div class="stage-hero-text">${escapeHtml(wordObj.w)}</div>
        <button id="stageSpeakBtn" class="speak-btn" type="button" title="Nghe phát âm">🔊</button>
      </div>
      ${wordObj.ipa ? `<div class="stage-sub-ipa">${escapeHtml(wordObj.ipa)}</div>` : ""}
      ${wordObj.m ? `<div class="stage-meaning">${escapeHtml(wordObj.m)}</div>` : ""}
      ${variantButtons}
      ${p.tip ? `<div class="stage-tip">💡 ${escapeHtml(p.tip)}</div>` : ""}
    `;
  } else {
    const phrases = wordObj.p || [];
    const activePhrase = phraseObj || { t: wordObj.w, ipa: wordObj.ipa, m: wordObj.m };
    const phraseButtons =
      phrases.length > 1
        ? `<div class="variant-pills">
            ${phrases
              .map(
                (_, idx) =>
                  `<button class="variant-pill ${idx === pIdx ? "active" : ""}" data-phrase-idx="${idx}" type="button">Câu ${idx + 1}</button>`
              )
              .join("")}
          </div>`
        : "";

    html = `
      <div class="stage-main-row">
        <div class="stage-hero-text is-phrase">${escapeHtml(activePhrase.t)}</div>
        <button id="stageSpeakBtn" class="speak-btn" type="button" title="Nghe câu mẫu">🔊</button>
      </div>
      ${activePhrase.ipa ? `<div class="stage-sub-ipa">${escapeHtml(activePhrase.ipa)}</div>` : ""}
      ${activePhrase.m ? `<div class="stage-meaning">${escapeHtml(activePhrase.m)}</div>` : ""}
      ${phraseButtons}
    `;
  }

  stageBox.innerHTML = html;

  document.getElementById("stageSpeakBtn")?.addEventListener("click", () => {
    if (state.practiceLevel === "phoneme") {
      speakText(p.ipa, true);
    } else if (state.practiceLevel === "word") {
      speakText(wordObj.w, false);
    } else {
      speakText((phraseObj || wordObj).t || wordObj.w, false);
    }
  });

  document.getElementById("stageSampleWordBtn")?.addEventListener("click", () => {
    if (wordObj.w) speakText(wordObj.w, false);
  });

  stageBox.querySelectorAll("[data-word-idx]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.activeWordIdx[p.id] = Number(btn.dataset.wordIdx) || 0;
      state.activePhraseIdxByPhoneme[p.id] = 0;
      hideResultCard();
      renderFocusCard();
      renderGrid();
    });
  });

  stageBox.querySelectorAll("[data-phrase-idx]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.activePhraseIdxByPhoneme[p.id] = Number(btn.dataset.phraseIdx) || 0;
      hideResultCard();
      renderFocusCard();
    });
  });

  const currentPos = state.phonemes.findIndex((item) => item.id === p.id);
  const indexLabel = document.getElementById("indexLabel");
  if (indexLabel) {
    indexLabel.textContent = `${currentPos >= 0 ? currentPos + 1 : 1} / ${state.phonemes.length}`;
  }
}

function renderGrid() {
  const grid = document.getElementById("phonemeGrid");
  if (!grid) return;

  const q = state.search.trim().toLowerCase();
  const filtered = state.phonemes.filter((p) => {
    if (state.category === "unlearned" && state.mastered.has(p.id)) return false;
    if (
      state.category !== "all" &&
      state.category !== "unlearned" &&
      p.category !== state.category
    ) {
      return false;
    }
    if (!q) return true;
    const inIpa = p.ipa.toLowerCase().includes(q);
    const inWords = p.words.some(
      (w) => w.w.toLowerCase().includes(q) || w.m.toLowerCase().includes(q)
    );
    return inIpa || inWords;
  });

  grid.innerHTML = filtered
    .map((p) => {
      const isMastered = state.mastered.has(p.id);
      const isGold = state.goldStars.has(p.id);
      const isActive = p.id === state.selectedId;
      const isBloomed = p.id === state.justBloomedId;
      const wIdx = state.activeWordIdx[p.id] || 0;
      const sampleWord = p.words[wIdx]?.w || p.words[0]?.w || "";
      const crop = isMastered ? getCropForPhoneme(p.id) : "🌱";

      return `
        <button
          class="cell ${isActive ? "active" : ""} ${isMastered ? "mastered" : ""} ${isGold ? "gold" : ""} ${isBloomed ? "just-bloomed" : ""}"
          data-id="${p.id}"
          type="button"
        >
          ${isGold ? `<span class="cell-star">⭐</span>` : ""}
          <div class="cell-crop">${crop}</div>
          <div class="cell-ipa">${escapeHtml(p.ipa)}</div>
          <div class="cell-word">${escapeHtml(sampleWord)}</div>
        </button>
      `;
    })
    .join("");

  grid.querySelectorAll(".cell").forEach((cell) => {
    cell.addEventListener("click", () => {
      selectPhoneme(Number(cell.dataset.id));
      document.getElementById("focusScene")?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    });
  });
}

function hideResultCard() {
  const card = document.getElementById("resultCard");
  if (card) card.classList.remove("show", "pass", "fail");
}

function selectPhoneme(id) {
  if (!state.phonemes.some((p) => p.id === id)) return;
  state.selectedId = id;
  hideResultCard();
  renderFocusCard();
  renderGrid();
}

function navigatePhoneme(delta) {
  if (!state.phonemes.length) return;
  const idx = state.phonemes.findIndex((p) => p.id === state.selectedId);
  const nextIdx = (idx + delta + state.phonemes.length) % state.phonemes.length;
  selectPhoneme(state.phonemes[nextIdx].id);
}

// ============================================================================
// THU HOẠCH NÔNG SẢN & CHUYỂN ĐỘNG XE TẢI / CON ĐƯỜNG HOA
// ============================================================================
function handleHarvestOrReset() {
  const masteredCount = state.mastered.size;
  if (masteredCount === 0) {
    showToast("Chưa có cây nào nở hoa để thu hoạch!");
    return;
  }

  const total = state.phonemes.length || 44;
  const goldCount = state.goldStars.size;
  const payout = calculateHarvestPayout(masteredCount, goldCount, total, state.streak);

  state.money += payout;
  state.dailyHarvestCount += masteredCount;

  const todayKey = getFarmDayKey();
  let streakLeveledUp = false;
  if (state.dailyHarvestCount >= 5 && state.streakLastQualifiedDay !== todayKey) {
    state.streak += 1;
    state.streakLastQualifiedDay = todayKey;
    state.missedStreakOffer = null;
    streakLeveledUp = true;
  }

  saveEconomyAndStreak();

  // Xóa trạng thái cây đã thu hoạch
  state.mastered.clear();
  state.goldStars.clear();
  state.masteredPhrases.clear();
  saveProgressSets();

  // Hiệu ứng tiền & hạt
  playCoinSound();
  spawnFxParticles(["💰", "🌾", "✨"], 14);
  const moneyPill = document.getElementById("moneyPill");
  if (moneyPill) {
    moneyPill.classList.remove("pop");
    void moneyPill.offsetWidth;
    moneyPill.classList.add("pop");
  }

  // Hiệu ứng đường hoa mờ dần 2s & xe tải quay về 4s
  harvestTimers.forEach((t) => clearTimeout(t));
  harvestTimers = [];
  state.isHarvestReturning = true;

  const roadBloomLayer = document.getElementById("roadBloomLayer");
  const truckMover = document.getElementById("truckMover");

  if (roadBloomLayer) {
    roadBloomLayer.classList.add("fading-out");
  }
  if (truckMover) {
    truckMover.classList.add("returning");
    truckMover.style.transition = "left 4s ease-in-out";
    requestAnimationFrame(() => {
      truckMover.style.left = "0%";
    });
  }

  harvestTimers.push(
    setTimeout(() => {
      if (roadBloomLayer) {
        roadBloomLayer.classList.remove("fading-out");
        roadBloomLayer.style.clipPath = "inset(0 100% 0 0)";
      }
    }, 2050)
  );

  harvestTimers.push(
    setTimeout(() => {
      state.isHarvestReturning = false;
      if (truckMover) {
        truckMover.classList.remove("returning");
        truckMover.style.transition = "left 0.55s cubic-bezier(0.22, 1, 0.36, 1)";
      }
      renderProgressAndRoad();
    }, 4050)
  );

  renderEconomyAndStreak();
  renderProgressAndRoad();
  renderFocusCard();
  renderGrid();

  showToast(
    streakLeveledUp
      ? `🎉 Thu hoạch +${payout}$ & đạt chuỗi ${state.streak} ngày!`
      : `🚜 Thu hoạch thành công +${payout}$! (${state.dailyHarvestCount}/5 nông sản hôm nay)`
  );
}

// ============================================================================
// MODALS STREAK
// ============================================================================
function openStreakModal() {
  const modal = document.getElementById("streakModal");
  if (!modal) return;

  const currentEl = document.getElementById("streakModalCurrent");
  const statusEl = document.getElementById("streakModalStatus");
  const listEl = document.getElementById("streakTierList");
  const restoreBox = document.getElementById("streakRestoreInlineBox");
  const restoreText = document.getElementById("streakRestoreInlineText");

  const activeTier = getStreakTier(state.streak);
  const doneToday = Math.min(5, state.dailyHarvestCount);

  if (currentEl) {
    currentEl.textContent = `🔥 Chuỗi hiện tại: ${state.streak} ngày (${activeTier.name})`;
  }
  if (statusEl) {
    statusEl.textContent =
      state.dailyHarvestCount >= 5
        ? `✅ Đã hoàn thành mục tiêu hôm nay (${state.dailyHarvestCount}/5 nông sản)!`
        : `Thu hoạch 5 nông sản mỗi ngày để giữ streak: ${doneToday}/5`;
  }

  if (listEl) {
    listEl.innerHTML = STREAK_TIERS.map((t) => {
      const isCurrent = t.key === activeTier.key;
      const imgUrl = resolvedStreakImages[t.key];
      const iconHtml = imgUrl ? `<img src="${imgUrl}" alt="${t.name}" />` : t.fallback;
      return `
        <div class="streak-tier-row ${isCurrent ? "current" : ""}">
          <div class="tier-left">
            <span class="tier-icon">${iconHtml}</span>
            <div>
              <div style="font-weight:700;">${t.name}</div>
              <div style="font-size:0.74rem;color:var(--muted);">${t.rangeText}</div>
            </div>
          </div>
          <div style="font-weight:800;color:#86efac;">+${t.bonusPct}% tiền</div>
        </div>
      `;
    }).join("");
  }

  if (restoreBox && restoreText) {
    if (state.missedStreakOffer && state.missedStreakOffer.lostStreak > 0) {
      restoreBox.style.display = "block";
      restoreText.textContent = `Bạn vừa bỏ lỡ chuỗi ${state.missedStreakOffer.lostStreak} ngày. Khôi phục ngay với ${state.missedStreakOffer.cost}$?`;
    } else {
      restoreBox.style.display = "none";
    }
  }

  modal.classList.add("show");
}

function closeStreakModal() {
  document.getElementById("streakModal")?.classList.remove("show");
}

function openMissedStreakModal() {
  const modal = document.getElementById("missedStreakModal");
  const body = document.getElementById("missedStreakBody");
  const offer = state.missedStreakOffer;
  if (!modal || !body || !offer) return;

  body.innerHTML = `Chuỗi <strong>${offer.lostStreak} ngày</strong> của bạn đã bị ngắt do hôm qua chưa thu hoạch đủ 5 nông sản.<br/>Bạn có muốn dùng <strong style="color:#fde047;">${offer.cost}$</strong> (hiện có ${state.money}$) để khôi phục lại không?`;
  modal.classList.add("show");
}

function closeMissedStreakModal() {
  document.getElementById("missedStreakModal")?.classList.remove("show");
}

// ============================================================================
// GẮN SỰ KIỆN & KHỞI ĐỘNG
// ============================================================================
function bindEvents() {
  // Tab cấp độ: Âm / Từ đơn / Câu
  document.querySelectorAll("#levelTabs .level-tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.practiceLevel = btn.dataset.level || "phoneme";
      hideResultCard();
      renderFocusCard();
    });
  });

  // Chế độ chấm: Hybrid / Chấm AI / Nhanh
  document.querySelectorAll("#modeSwitch .mode-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.mode = btn.dataset.mode || "hybrid";
      localStorage.setItem(STORAGE.mode, state.mode);
      renderFocusCard();
    });
  });

  // Nút đánh dấu Đạt / Chưa đạt thủ công
  document.getElementById("toggleMasterBtn")?.addEventListener("click", () => {
    const p = getCurrentPhoneme();
    if (!p) return;
    if (state.mastered.has(p.id)) {
      state.mastered.delete(p.id);
      state.goldStars.delete(p.id);
    } else {
      state.mastered.add(p.id);
      state.justBloomedId = p.id;
      playBloomSound();
      spawnFxParticles([getCropForPhoneme(p.id), "✨", "🌸"], 8);
    }
    saveProgressSets();
    renderProgressAndRoad();
    renderFocusCard();
    renderGrid();
  });

  // Nút Ghi âm
  document.getElementById("recordBtn")?.addEventListener("click", () => {
    const targetInfo = getCurrentTargetInfo();
    if (!targetInfo) return;

    toggleRecording(targetInfo, {
      showToast,
      onPass: (info) => {
        const id = info.phonemeId;
        state.mastered.add(id);
        if (info.level === "phrase") {
          state.goldStars.add(id);
          state.masteredPhrases.add(`${id}:${info.expectedText}`);
        }
        state.justBloomedId = id;
        saveProgressSets();
        playBloomSound();
        spawnFxParticles(
          info.level === "phrase" ? ["⭐", "✨", getCropForPhoneme(id)] : [getCropForPhoneme(id), "🌸", "✨"],
          10
        );
        renderProgressAndRoad();
        renderFocusCard();
        renderGrid();
      },
      onFail: () => {
        playSoftErrorSound();
      },
    });
  });

  // Điều hướng Âm trước / Âm sau
  document.getElementById("prevPhonemeBtn")?.addEventListener("click", () => navigatePhoneme(-1));
  document.getElementById("nextPhonemeBtn")?.addEventListener("click", () => navigatePhoneme(1));

  // Vuốt trái/phải trên Focus Card để đổi âm
  const focusCard = document.getElementById("focusCard");
  const swipeOverlay = document.getElementById("cardSwipeOverlay");
  if (focusCard) {
    let startX = 0;
    let startY = 0;
    let dragging = false;

    focusCard.addEventListener("touchstart", (e) => {
      if (e.touches.length !== 1) return;
      startX = e.touches[0].clientX;
      startY = e.touches[0].clientY;
      dragging = true;
    }, { passive: true });

    focusCard.addEventListener("touchmove", (e) => {
      if (!dragging || e.touches.length !== 1) return;
      const dx = e.touches[0].clientX - startX;
      const dy = e.touches[0].clientY - startY;
      if (Math.abs(dx) > Math.abs(dy) && Math.abs(dx) > 12) {
        focusCard.style.transform = `translateX(${Math.max(-48, Math.min(48, dx * 0.35))}px)`;
        if (swipeOverlay) {
          swipeOverlay.style.opacity = String(Math.min(0.25, Math.abs(dx) / 360));
          swipeOverlay.style.background = dx < 0 ? "rgba(56,189,248,0.25)" : "rgba(34,197,94,0.25)";
        }
      }
    }, { passive: true });

    focusCard.addEventListener("touchend", (e) => {
      if (!dragging) return;
      dragging = false;
      const endX = e.changedTouches[0]?.clientX ?? startX;
      const endY = e.changedTouches[0]?.clientY ?? startY;
      const dx = endX - startX;
      const dy = endY - startY;

      focusCard.style.transform = "";
      if (swipeOverlay) swipeOverlay.style.opacity = "0";

      if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy) * 1.25) {
        navigatePhoneme(dx < 0 ? 1 : -1);
      }
    });
  }

  // Lọc danh mục & tìm kiếm
  document.querySelectorAll("#categoryTabs .tab").forEach((tab) => {
    tab.addEventListener("click", () => {
      state.category = tab.dataset.cat || "all";
      document.querySelectorAll("#categoryTabs .tab").forEach((t) => t.classList.remove("active"));
      tab.classList.add("active");
      renderGrid();
    });
  });

  document.getElementById("searchInput")?.addEventListener("input", (e) => {
    state.search = e.target.value || "";
    renderGrid();
  });

  // Nút Thu hoạch / Đặt lại
  document.getElementById("resetProgressBtn")?.addEventListener("click", handleHarvestOrReset);

  // Modals Streak
  document.getElementById("streakBtn")?.addEventListener("click", openStreakModal);
  document.getElementById("closeStreakModalBtn")?.addEventListener("click", closeStreakModal);
  document.getElementById("streakModal")?.addEventListener("click", (e) => {
    if (e.target.id === "streakModal") closeStreakModal();
  });
  document.getElementById("streakRestoreInlineBtn")?.addEventListener("click", restoreMissedStreak);
  document.getElementById("confirmRestoreStreakBtn")?.addEventListener("click", restoreMissedStreak);
  document.getElementById("dismissMissedStreakBtn")?.addEventListener("click", closeMissedStreakModal);

  // Đồng bộ hướng ảnh xe tải nếu load được truck1.png
  const truckImg = document.getElementById("truckMoverImg");
  if (truckImg) {
    const markCustomTruck = () => truckImg.parentElement?.classList.add("has-custom-img");
    if (truckImg.complete && truckImg.naturalWidth > 0) markCustomTruck();
    truckImg.addEventListener("load", markCustomTruck);
  }
}

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

async function initApp() {
  initVoices();
  preloadStreakBadgeImages();
  syncDailyRollover();
  bindEvents();

  initShop({
    showToast,
    onEconomyChange: renderEconomyAndStreak,
    onAssetsChange: () => {
      const truckImg = document.getElementById("truckMoverImg");
      if (truckImg) truckImg.parentElement?.classList.remove("has-custom-img");
    },
  });

  renderEconomyAndStreak();
  renderProgressAndRoad();
  renderFocusCard();

  try {
    const res = await fetch(PHONEMES_JSON_URL, { cache: "no-cache" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const rawJson = await res.json();
    const list = normalizePhonemesPayload(rawJson);
    if (!list.length) throw new Error("File phonemes.json đang trống.");

    state.phonemes = list;
    const { wordMap, phraseMap } = buildRandomSessionSelections(list);
    state.activeWordIdx = wordMap;
    state.activePhraseIdxByPhoneme = phraseMap;
    state.selectedId = list[0].id;
    state.isLoadingData = false;
  } catch (err) {
    state.isLoadingData = false;
    state.loadError = `Không tải được phonemes.json (${err.message}). Kiểm tra file phonemes.json ở thư mục gốc nhé!`;
  }

  renderProgressAndRoad();
  renderFocusCard();
  renderGrid();
}

initApp();
