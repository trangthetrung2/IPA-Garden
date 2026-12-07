import { STORAGE, FARM_CROPS, STREAK_TIERS, ASSET_FOLDERS, DEFAULT_EQUIPPED_ASSETS } from "./config.js";

function loadSavedJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

export function getFarmDayKey(date = new Date()) {
  const shifted = new Date(date.getTime() - 7 * 60 * 60 * 1000);
  const y = shifted.getFullYear();
  const m = String(shifted.getMonth() + 1).padStart(2, "0");
  const d = String(shifted.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function shiftDayKey(dayKey, deltaDays) {
  const [y, m, d] = dayKey.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(dt.getUTCDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}

export function diffFarmDays(fromKey, toKey) {
  if (!fromKey || !toKey) return 0;
  const [y1, m1, d1] = fromKey.split("-").map(Number);
  const [y2, m2, d2] = toKey.split("-").map(Number);
  const t1 = Date.UTC(y1, m1 - 1, d1);
  const t2 = Date.UTC(y2, m2 - 1, d2);
  return Math.round((t2 - t1) / 86400000);
}

export function getStreakTier(streakVal) {
  const s = Math.max(0, Number(streakVal) || 0);
  return STREAK_TIERS.find((t) => s >= t.min && s <= t.max) || STREAK_TIERS[0];
}

export function getCropForPhoneme(id) {
  return FARM_CROPS[(Math.max(1, Number(id) || 1) - 1) % FARM_CROPS.length] || "🌸";
}

export function buildRandomSessionSelections(phonemes) {
  const wordMap = {};
  const phraseMap = {};
  phonemes.forEach((p) => {
    const wLen = Array.isArray(p.words) ? p.words.length : 0;
    const wIdx = wLen > 0 ? Math.floor(Math.random() * wLen) : 0;
    wordMap[p.id] = wIdx;

    const wObj = Array.isArray(p.words) ? p.words[wIdx] : null;
    const pLen = wObj && Array.isArray(wObj.p) ? wObj.p.length : 0;
    phraseMap[p.id] = pLen > 0 ? Math.floor(Math.random() * pLen) : 0;
  });
  return { wordMap, phraseMap };
}

export const resolvedStreakImages = {};

const savedInventory = loadSavedJson(STORAGE.shopInventory, null);

export const state = {
  phonemes: [],
  isLoadingData: true,
  loadError: null,
  selectedId: null,
  practiceLevel: "phoneme",
  activeWordIdx: {},
  activePhraseIdxByPhoneme: {},
  category: "all",
  search: "",
  mode: localStorage.getItem(STORAGE.mode) || "hybrid",
  mastered: new Set(loadSavedJson(STORAGE.mastered, [])),
  goldStars: new Set(loadSavedJson(STORAGE.goldStars, [])),
  masteredPhrases: new Set(loadSavedJson(STORAGE.masteredPhrases, [])),
  money: Math.max(0, Number(localStorage.getItem(STORAGE.money)) || 0),
  farmDay: localStorage.getItem(STORAGE.farmDay) || getFarmDayKey(),
  dailyHarvestCount: Math.max(0, Number(localStorage.getItem(STORAGE.dailyHarvestCount)) || 0),
  streak: Math.max(0, Number(localStorage.getItem(STORAGE.streak)) || 0),
  streakLastQualifiedDay: localStorage.getItem(STORAGE.streakLastQualifiedDay) || null,
  missedStreakOffer: loadSavedJson(STORAGE.missedStreakOffer, null),
  missedPromptShownDay: localStorage.getItem(STORAGE.missedPromptShownDay) || null,
  shopInventory: {
    owned: Array.isArray(savedInventory?.owned) ? savedInventory.owned : ["farm1", "truck1", "city1"],
    equipped: {
      ...DEFAULT_EQUIPPED_ASSETS,
      ...(savedInventory?.equipped || {}),
    },
  },
  isHarvestReturning: false,
  justBloomedId: null,
  isRecording: false,
  isSwiping: false,
  activeStream: null,
  mediaRecorder: null,
  audioChunks: [],
  audioMimeType: "audio/webm",
  audioCtx: null,
  analyser: null,
  vadRaf: null,
  speechStats: {
    measured: false,
    heardVoice: false,
    peakRms: 0,
    voicedMs: 0,
    noiseFloor: 0.008,
    firstVoiceOffsetSec: null,
  },
  speechRec: null,
  speechResult: null,
  speechInterimResult: null,
  speechError: null,
  speechEnded: false,
  recSessionId: 0,
  browserFinalizedSessionId: 0,
  browserStopTimer: null,
  lastBlob: null,
  lastBlobUrl: null,
  lastRecordedTarget: null,
  gradingInFlight: false,
  preferredVoice: null,
};

export function getEquippedAssetUrl(type) {
  const folder = ASSET_FOLDERS[type];
  const assetKey = state.shopInventory?.equipped?.[type] || DEFAULT_EQUIPPED_ASSETS[type];
  if (!folder || !assetKey) return "";
  return `${folder}/${assetKey}.png`;
}

export function calculateHarvestPayout(masteredCount, goldCount, totalCount = 44, streakVal = state.streak) {
  if (masteredCount <= 0) return 0;
  const base = masteredCount + goldCount * 2;
  const afterFullBonus = (totalCount > 0 && masteredCount >= totalCount) ? base * 1.5 : base;
  const tier = getStreakTier(streakVal);
  return Math.round(afterFullBonus * (1 + tier.bonusPct / 100));
}

export function saveEconomyAndStreak() {
  localStorage.setItem(STORAGE.money, String(state.money));
  localStorage.setItem(STORAGE.farmDay, state.farmDay);
  localStorage.setItem(STORAGE.dailyHarvestCount, String(state.dailyHarvestCount));
  localStorage.setItem(STORAGE.streak, String(state.streak));
  if (state.streakLastQualifiedDay) {
    localStorage.setItem(STORAGE.streakLastQualifiedDay, state.streakLastQualifiedDay);
  } else {
    localStorage.removeItem(STORAGE.streakLastQualifiedDay);
  }
  if (state.missedStreakOffer) {
    localStorage.setItem(STORAGE.missedStreakOffer, JSON.stringify(state.missedStreakOffer));
  } else {
    localStorage.removeItem(STORAGE.missedStreakOffer);
  }
  if (state.missedPromptShownDay) {
    localStorage.setItem(STORAGE.missedPromptShownDay, state.missedPromptShownDay);
  }
}

export function saveShopInventory() {
  localStorage.setItem(STORAGE.shopInventory, JSON.stringify(state.shopInventory));
}