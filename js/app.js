import {
  PHONEMES_JSON_URL,
  STREAK_TIERS,
  PHONEME_TTS_MAP,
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
  normalizeForMatch,
  gradeWithAI,
  startRecording,
  stopRecording,
  updateRecordButton,
  registerSpeechHooks,
} from "./speech.js";
import { initCustomVisualAssets, initShop } from "./shop.js";

const gridEl = $("phonemeGrid");

let toastTimer = null;
function showToast(msg, duration = 3400) {
  const el = $("toast");
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), duration);
}

function addMoney(amount) {
  if (amount <= 0) return;
  state.money += amount;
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

// Chạy xe ngược về quê trên con đường nở hoa, lụm tiền rồi mới reset thành đường thường
function runHarvestPayoutAndTruckReturn(earned, notificationText, onComplete = null) {
  if (state.isHarvestReturning) return;
  state.isHarvestReturning = true;

  if (earned > 0) {
    playCoinSound();
    showTruckCoinPopup(earned);
    addMoney(earned);
  }
  if (notificationText) {
    showToast(notificationText, 4600);
  }

  const truck = $("truckMover");
  if (truck && state.mastered.size > 0) {
    // Giữ nguyên con đường nở hoa hiện tại, xoay ngược xe và chạy về quê
    truck.classList.add("returning");
    requestAnimationFrame(() => {
      truck.style.left = "15px";
    });

    setTimeout(() => {
      // Về tới quê: reset dữ liệu mùa vụ, trả về con đường thường và quay đầu xe hướng thành phố
      state.mastered.clear();
      state.goldStars.clear();
      state.masteredPhrases.clear();
      localStorage.removeItem(STORAGE.mastered);
      localStorage.removeItem(STORAGE.goldStars);
      localStorage.removeItem(STORAGE.masteredPhrases);

      truck.classList.remove("returning");
      state.isHarvestReturning = false;
      renderAll();
      if (typeof onComplete === "function") onComplete();
    }, 1220);
  } else {
    state.mastered.clear();
    state.goldStars.clear();
    state.masteredPhrases.clear();
    localStorage.removeItem(STORAGE.mastered);
    localStorage.removeItem(STORAGE.goldStars);
    localStorage.removeItem(STORAGE.masteredPhrases);
    state.isHarvestReturning = false;
    renderAll();
    if (typeof onComplete === "function") onComplete();
  }
}

// Kiểm tra chuyển sang ngày mới sau 07:00 sáng
function checkNewFarmDayRollover() {
  const currentDayKey = getFarmDayKey(new Date());
  const prevDayKey = state.farmDay;
  if (!prevDayKey) {
    state.farmDay = currentDayKey;
    saveEconomyAndStreak();
    return;
  }

  const dayDiff = diffFarmDays(prevDayKey, currentDayKey);
  if (dayDiff <= 0) return;

  // 1. Tính tiền mùa vụ trước (dùng hạng streak trước khi reset)
  const prevMasteredCount = state.mastered.size;
  const prevGoldCount = state.goldStars.size;
  const totalCount = state.phonemes.length || 44;
  const earned = calculateHarvestPayout(prevMasteredCount, prevGoldCount, totalCount, state.streak);

  const timeLabel = dayDiff === 1 ? "hôm qua" : `${dayDiff} ngày trước`;
  const dayMsg = `Chào ngày mới! Mùa vụ ${timeLabel} bán được ${earned}$`;

  // 2. Kiểm tra Streak: cần >= 5 nông sản mỗi ngày
  let missedOfferToPrompt = null;
  if (state.streak > 0 && state.streakLastQualifiedDay) {
    const gapFromQualified = diffFarmDays(state.streakLastQualifiedDay, currentDayKey);
    if (gapFromQualified >= 2) {
      const missedDays = gapFromQualified - 1;
      const lostStreak = state.streak;
      const cost = 10 * lostStreak * missedDays;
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

  // Cập nhật sang ngày mới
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
    runHarvestPayoutAndTruckReturn(earned, dayMsg, afterReturn);
  } else {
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
    <span style="font-size:0.78rem;color:var(--muted);">(Phí khôi phục = 10 × ${offer.lostStreak} streak × ${offer.missedDays} ngày bỏ lỡ • Số dư hiện tại: ${state.money}$)</span>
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
  // Đặt mốc đạt gần nhất là hôm qua để hôm nay thu hoạch đủ 5 sẽ lên tiếp streak + 1
  state.streakLastQualifiedDay = shiftDayKey(state.farmDay, -1);
  state.missedStreakOffer = null;
  saveEconomyAndStreak();

  $("missedStreakModal").classList.remove("show");
  $("streakModal").classList.remove("show");
  playCoinSound();
  renderTopBar();
  showToast(`🔥 Đã khôi phục streak ${state.streak} ngày! (-${offer.cost}$)`);
}

function openStreakModal() {
  const tier = getStreakTier(state.streak);
  const todayProgress = Math.min(5, state.dailyHarvestCount);
  const qualText = state.streakLastQualifiedDay === state.farmDay
    ? "✓ Đã giữ streak hôm nay!"
    : `Hôm nay: ${todayProgress}/5 nông sản`;

  $("streakModalStatus").textContent = `Hiện tại: ${state.streak} ngày (${tier.name}) • ${qualText}`;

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
          ${t.bonusPct > 0 ? `+${t.bonusPct}% tiền nông sản` : "Cơ bản (+0%)"}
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
  $("moneyText").textContent = `${state.money}$`;
  const tier = getStreakTier(state.streak);
  const badgeEl = $("topStreakBadge");
  const imgSrc = resolvedStreakImages[tier.key];
  if (imgSrc) {
    badgeEl.innerHTML = `<img src="${imgSrc}" alt="${escapeHtml(tier.name)}" />`;
  } else {
    badgeEl.textContent = tier.fallback;
  }
  $("topStreakText").textContent = `${state.streak} ngày`;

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
    const directIpa = String(
      wItem.pIpa ?? wItem.p_ipa ?? wItem.phraseIpa ?? ""
    ).trim();
    const directVi = String(
      wItem.vi ?? wItem.VI ?? wItem.Vi ?? ""
    ).trim();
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

    // Kiểm tra qua 7h sáng ngày tiếp theo ngay sau khi tải danh sách 44 âm
    checkNewFarmDayRollover();
  } catch (err) {
    state.phonemes = [];
    state.selectedId = null;
    state.isLoadingData = false;
    state.loadError = err?.message || "Không thể tải dữ liệu âm từ ./phonemes.json.";
    renderAll();
  }
}

// ---------------------------------------------------------
// 1. Target Helper (Âm / Từ đơn / Câu)
// ---------------------------------------------------------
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
      isIsolatedPhoneme: false,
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
      isIsolatedPhoneme: false,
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

  return {
    level: "phoneme",
    isIsolatedPhoneme: true,
    isPhrase: false,
    phraseIdx: null,
    text: phoneme.ipa,
    speakText: PHONEME_TTS_MAP[phoneme.ipa] || wordObj.w,
    ipa: phoneme.ipa,
    vi: "",
    targetWord: wordObj.w,
    homophones: [],
    phoneme,
    wordObj,
    silenceMs: 1000,
  };
}

function setPracticeLevel(level, phraseIdx = null) {
  state.practiceLevel = level;
  if (level === "phrase" && phraseIdx !== null) {
    state.activePhraseIdxByPhoneme[state.selectedId] = phraseIdx;
  }
  clearResult();
  renderBigCard();
}

function selectWordForPhoneme(wordIdx) {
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

// ---------------------------------------------------------
// 2. Sequential Phoneme Navigation (1..44 Wrap-Around)
// ---------------------------------------------------------
function switchPhoneme(direction, popEnter = true) {
  const total = state.phonemes.length;
  if (!total) return;
  const curIdx = Math.max(0, state.phonemes.findIndex((p) => p.id === state.selectedId));
  const nextIdx = (((curIdx + direction) % total) + total) % total;
  selectPhoneme(state.phonemes[nextIdx].id, popEnter);
}

function tossAndSwitchPhoneme(direction) {
  if (state.isSwiping || state.isRecording || !state.phonemes.length) return;
  state.isSwiping = true;
  const card = $("focusCard");
  const overlay = $("cardSwipeOverlay");

  overlay.style.transition = "background-color 0.18s ease-out";
  overlay.style.backgroundColor = direction > 0
    ? "rgba(56, 189, 248, 0.26)"
    : "rgba(167, 139, 250, 0.26)";

  card.style.transition = "transform 0.34s ease-in, opacity 0.26s ease-in";
  card.style.transform = `translate(${direction > 0 ? 720 : -720}px, 16px) rotate(${direction > 0 ? 26 : -26}deg)`;
  card.style.opacity = "0";

  setTimeout(() => {
    card.style.transition = "none";
    card.style.transform = "translate(0px, 0px) rotate(0deg)";
    card.style.opacity = "1";
    overlay.style.transition = "none";
    overlay.style.backgroundColor = "transparent";
    state.isSwiping = false;
    switchPhoneme(direction, true);
  }, 260);
}

// ---------------------------------------------------------
// 4. Rendering Big Focus Card & 44-Plot Farm Directory
// ---------------------------------------------------------
function renderProgress() {
  const total = state.phonemes.length;
  const count = state.mastered.size;
  const goldCount = state.goldStars.size;
  const pct = total > 0 ? Math.min(100, Math.max(0, (count / total) * 100)) : 0;

  $("progressText").textContent = `${count}/${total}`;

  // Layer 2 (cây xanh & hoa nở) mở lộ dần từ trái sang phải theo % tiến độ
  const bloomLayer = $("roadBloomLayer");
  if (bloomLayer) {
    const rightInset = Math.max(0, Math.min(100, 100 - pct));
    const clipVal = `inset(0 ${rightInset}% 0 0)`;
    bloomLayer.style.clipPath = clipVal;
    bloomLayer.style.webkitClipPath = clipVal;
  }

  const allTab = document.querySelector('#categoryTabs .tab[data-cat="all"]');
  if (allTab) allTab.textContent = `Tất cả (${total})`;

  // Chỉ cập nhật vị trí xe nếu xe không đang chạy ngược về quê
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
  $("recordBtn").disabled = !hasData;
  $("prevPhonemeBtn").disabled = !hasData;
  $("nextPhonemeBtn").disabled = !hasData;
  $("toggleMasterBtn").disabled = !hasData;

  if (state.isLoadingData) {
    $("focusTopIpa").textContent = "⏳ Đang tải...";
    $("stageBox").innerHTML = `<div style="padding:26px 10px;color:var(--muted);font-size:0.9rem;">Đang tải dữ liệu âm từ ./phonemes.json...</div>`;
    $("indexLabel").textContent = "Đang tải...";
    return;
  }

  if (state.loadError || !p) {
    $("focusTopIpa").textContent = "⚠️ Lỗi dữ liệu";
    $("stageBox").innerHTML = `
      <div style="padding:18px 10px;color:#fca5a5;font-size:0.86rem;">
        Không tải được dữ liệu âm: ${escapeHtml(state.loadError || "Danh sách trống")}
      </div>
      <div class="stage-controls">
        <button id="retryLoadBtn" class="btn" type="button">Tải lại dữ liệu</button>
      </div>
    `;
    $("retryLoadBtn").addEventListener("click", loadPhonemesFromJson);
    $("indexLabel").textContent = "0 / 0";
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

  $("focusTopIpa").textContent = `${cropIcon} ${p.ipa}${isGold ? " ⭐" : ""}`;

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
      <div class="stage-controls">
        <button id="listenNormalBtn" class="btn" type="button">Nghe</button>
        <button id="listenSlowBtn" class="btn" type="button">Nghe chậm</button>
      </div>
    `;
    $("listenNormalBtn").addEventListener("click", () => {
      const t = getCurrentTarget();
      speakText(t.speakText, 0.9);
    });
    $("listenSlowBtn").addEventListener("click", () => {
      const t = getCurrentTarget();
      speakText(t.speakText, 0.4);
    });
  } else if (state.practiceLevel === "word") {
    const wordPillsHtml = p.words.map((item, idx) => {
      const isAct = idx === wordIdx;
      return `<button type="button" class="phrase-pill-btn${isAct ? " active" : ""}" data-widx="${idx}">${escapeHtml(item.w)}</button>`;
    }).join("");

    stageBox.innerHTML = `
      <div class="phrase-pills" id="wordPills">${wordPillsHtml}</div>
      <div class="stage-main-word">${escapeHtml(wObj.w)}</div>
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
        <button id="switchToWordBtn" class="btn" type="button">Chuyển sang Từ đơn</button>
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
      return `<button type="button" class="phrase-pill-btn${isAct ? " active" : ""}${isPassed ? " passed" : ""}" data-pidx="${idx}">${isPassed ? "✓ " : ""}Câu ${idx + 1}</button>`;
    }).join("");

    stageBox.innerHTML = `
      <div class="phrase-pills" id="phrasePills">${pillsHtml}</div>
      <div class="stage-main-phrase">${highlightTargetWord(en, wObj.w)}</div>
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

  const curIdx = Math.max(0, state.phonemes.findIndex((item) => item.id === p.id));
  $("indexLabel").textContent = `${curIdx + 1} / ${state.phonemes.length}`;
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
      ${isGold ? `<span class="star-badge">⭐</span>` : ""}
      <span class="ipa-symbol">${escapeHtml(p.ipa)}</span>
      <span class="crop-icon">${crop}</span>
      <span class="card-word">${escapeHtml(wObj.w)}</span>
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
  const { score = null, withFx = false } = options;
  const wasMastered = state.mastered.has(id);
  const wasGold = state.goldStars.has(id);
  let upgradedToGold = false;

  if (value) {
    state.mastered.add(id);
    if (typeof score === "number" && score >= 90) {
      state.goldStars.add(id);
      if (!wasGold) upgradedToGold = true;
    }
    if (!wasMastered || upgradedToGold) {
      state.justBloomedId = id;
    }

    // Cập nhật tiến độ thu hoạch trong ngày để giữ/tăng Streak (5 nông sản / ngày)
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
  }

  localStorage.setItem(STORAGE.mastered, JSON.stringify([...state.mastered]));
  localStorage.setItem(STORAGE.goldStars, JSON.stringify([...state.goldStars]));

  if (value && withFx) {
    const isGoldNow = state.goldStars.has(id);
    triggerFarmHarvestFx(getCropForPhoneme(id), isGoldNow);
  }

  renderTopBar();
  renderProgress();
  renderBigCard();
  renderGrid();

  // Kiểm tra nếu đã hoàn thành đủ 44/44 âm -> Bonus +50% + Streak bonus, xe quay đầu chạy về quê nhận tiền!
  const total = state.phonemes.length;
  if (value && total > 0 && state.mastered.size >= total) {
    const earned = calculateHarvestPayout(state.mastered.size, state.goldStars.size, total, state.streak);
    setTimeout(() => {
      runHarvestPayoutAndTruckReturn(
        earned,
        `Nông sản bội thu, mùa vụ này bán được ${earned}$`
      );
    }, 480);
  }
}

function markPhrasePassed(phraseText) {
  const k = normalizeForMatch(phraseText);
  if (!k) return;
  state.masteredPhrases.add(k);
  localStorage.setItem(STORAGE.masteredPhrases, JSON.stringify([...state.masteredPhrases]));
  renderBigCard();
}

function showResult(type, title, badge, bodyHtml, showAskAi = false) {
  const card = $("resultCard");
  card.className = "result-card show" + (type !== "neutral" ? " " + type : "");
  $("resultTitle").innerHTML = title;
  $("resultBadge").textContent = badge;
  $("resultBody").innerHTML = bodyHtml;
  $("askAiBtn").style.display = showAskAi && state.lastBlob ? "inline-flex" : "none";
}

function clearResult() {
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

// ---------------------------------------------------------
// 10. Card Swipe-Toss Gesture (Sequential Phoneme Switch)
// ---------------------------------------------------------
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
    if (state.isRecording || state.isSwiping || !state.phonemes.length) return;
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
    card.style.transform = `translate(${dx}px, ${dy}px) rotate(${rotate}deg)`;

    const opacity = Math.min(Math.hypot(dx, dy) / 100, 0.35);
    if (dx > 0) {
      overlay.style.backgroundColor = `rgba(56, 189, 248, ${opacity})`;
    } else {
      overlay.style.backgroundColor = `rgba(167, 139, 250, ${opacity})`;
    }
  });

  function finishDrag(e) {
    if (!isDragging) return;
    isDragging = false;
    if (e && card.hasPointerCapture && card.hasPointerCapture(e.pointerId)) {
      try { card.releasePointerCapture(e.pointerId); } catch {}
    }
    if (!horizontalLocked) return;
    horizontalLocked = false;

    const dx = currentX - startX;
    const dy = currentY - startY;

    if (dx > 60) {
      state.isSwiping = true;
      card.style.transition = "transform 0.36s ease-in, opacity 0.28s ease-in";
      card.style.transform = `translate(800px, ${dy + dy * 2}px) rotate(30deg)`;
      card.style.opacity = "0";
      setTimeout(() => {
        card.style.transition = "none";
        card.style.transform = "translate(0px, 0px) rotate(0deg)";
        card.style.opacity = "1";
        overlay.style.transition = "none";
        overlay.style.backgroundColor = "transparent";
        state.isSwiping = false;
        switchPhoneme(1, true);
      }, 280);
    } else if (dx < -60) {
      state.isSwiping = true;
      card.style.transition = "transform 0.36s ease-in, opacity 0.28s ease-in";
      card.style.transform = `translate(-800px, ${dy + dy * 2}px) rotate(-30deg)`;
      card.style.opacity = "0";
      setTimeout(() => {
        card.style.transition = "none";
        card.style.transform = "translate(0px, 0px) rotate(0deg)";
        card.style.opacity = "1";
        overlay.style.transition = "none";
        overlay.style.backgroundColor = "transparent";
        state.isSwiping = false;
        switchPhoneme(-1, true);
      }, 280);
    } else {
      card.style.transition = "transform 0.22s ease-out";
      card.style.transform = "translate(0px, 0px) rotate(0deg)";
      overlay.style.transition = "background-color 0.2s ease-out";
      overlay.style.backgroundColor = "transparent";
    }
  }

  card.addEventListener("pointerup", finishDrag);
  card.addEventListener("pointercancel", finishDrag);
})();

// Khóa vuốt mép trái/phải & khóa kéo xuống đầu trang trên mobile
(function lockBrowserSwipeMistakes() {
  let touchStartY = 0;

  document.addEventListener("touchstart", (e) => {
    if (!e.touches || e.touches.length !== 1) return;
    touchStartY = e.touches[0].clientY;
    if (e.target && e.target.closest("button, input, select, audio, a, label")) return;
    const x = e.touches[0].pageX;
    if (x < 18 || x > window.innerWidth - 18) {
      e.preventDefault();
    }
  }, { passive: false });

  document.addEventListener("touchmove", (e) => {
    if (!e.touches || e.touches.length !== 1) return;
    const dy = e.touches[0].clientY - touchStartY;
    const scrollTop = window.scrollY || document.documentElement.scrollTop || document.body.scrollTop || 0;
    if (scrollTop <= 0 && dy > 0) {
      e.preventDefault();
    }
  }, { passive: false });
})();

// ---------------------------------------------------------
// 11. UI Events, Modals & Keyboard Shortcuts
// ---------------------------------------------------------
$("streakBtn").addEventListener("click", openStreakModal);
$("closeStreakModalBtn").addEventListener("click", () => {
  $("streakModal").classList.remove("show");
});
$("streakModal").addEventListener("click", (e) => {
  if (e.target === $("streakModal")) $("streakModal").classList.remove("show");
});

$("dismissMissedStreakBtn").addEventListener("click", () => {
  $("missedStreakModal").classList.remove("show");
});
$("confirmRestoreStreakBtn").addEventListener("click", restoreMissedStreak);
$("streakRestoreInlineBtn").addEventListener("click", restoreMissedStreak);

$("levelTabs").addEventListener("click", (e) => {
  const btn = e.target.closest(".level-tab-btn");
  if (!btn || btn.disabled) return;
  setPracticeLevel(btn.dataset.level, null);
});

$("categoryTabs").addEventListener("click", (e) => {
  const btn = e.target.closest(".tab");
  if (!btn) return;
  state.category = btn.dataset.cat;
  document.querySelectorAll("#categoryTabs .tab").forEach((t) => t.classList.toggle("active", t === btn));
  renderGrid();
});

$("searchInput").addEventListener("input", (e) => {
  state.search = e.target.value;
  renderGrid();
});

$("modeSwitch").addEventListener("click", (e) => {
  const btn = e.target.closest(".mode-btn");
  if (!btn) return;
  state.mode = btn.dataset.mode;
  localStorage.setItem(STORAGE.mode, state.mode);
  renderBigCard();
});

$("recordBtn").addEventListener("click", () => (state.isRecording ? stopRecording() : startRecording()));

$("askAiBtn").addEventListener("click", () => {
  if (!state.lastBlob) return;
  const target = state.lastRecordedTarget || getCurrentTarget();
  gradeWithAI(state.lastBlob, target);
});

$("toggleMasterBtn").addEventListener("click", () => {
  if (state.selectedId == null || state.isHarvestReturning) return;
  const nextVal = !state.mastered.has(state.selectedId);
  markMastered(state.selectedId, nextVal, { withFx: nextVal });
});

$("resetProgressBtn").addEventListener("click", () => {
  if (state.isHarvestReturning) return;
  if (!confirm("Đặt lại mùa vụ hiện tại? (Dùng đặt lại sẽ không nhận được tiền)")) return;
  state.mastered.clear();
  state.goldStars.clear();
  state.masteredPhrases.clear();
  localStorage.removeItem(STORAGE.mastered);
  localStorage.removeItem(STORAGE.goldStars);
  localStorage.removeItem(STORAGE.masteredPhrases);
  renderAll();
  showToast("Đặt lại: Không nhận được tiền.", 3200);
});

$("prevPhonemeBtn").addEventListener("click", () => tossAndSwitchPhoneme(-1));
$("nextPhonemeBtn").addEventListener("click", () => tossAndSwitchPhoneme(1));

document.addEventListener("keydown", (e) => {
  const tag = (e.target.tagName || "").toLowerCase();
  if (tag === "input" || tag === "textarea" || tag === "select") return;
  const key = e.key.toLowerCase();
  if (key === "escape") {
    $("streakModal").classList.remove("show");
    $("missedStreakModal").classList.remove("show");
    return;
  }
  if (key === "r") { e.preventDefault(); state.isRecording ? stopRecording() : startRecording(); }
  else if (key === "l") {
    const t = getCurrentTarget();
    if (t) speakText(t.speakText, t.isIsolatedPhoneme ? 0.9 : t.isPhrase ? 0.94 : 1.0);
  }
  else if (key === "s") {
    const t = getCurrentTarget();
    if (t) speakText(t.speakText, 0.4);
  }
  else if (key === "arrowleft") { e.preventDefault(); tossAndSwitchPhoneme(-1); }
  else if (key === "arrowright") { e.preventDefault(); tossAndSwitchPhoneme(1); }
});

// Tự kiểm tra qua 7:00 sáng ngày mới nếu người dùng mở sẵn tab qua đêm
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && !state.isLoadingData) {
    checkNewFarmDayRollover();
  }
});
setInterval(() => {
  if (!state.isLoadingData && !state.isRecording && !state.isHarvestReturning) {
    checkNewFarmDayRollover();
  }
}, 30000);

// Boot
renderTopBar();
initVoices();
initCustomVisualAssets(renderTopBar);
initShop(showToast);
loadPhonemesFromJson();