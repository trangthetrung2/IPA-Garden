import { progressStorage } from "./progress-storage.js";
import { STORAGE, FARM_CROPS, STREAK_TIERS, streakRestoreCost } from "./config.js";

export const resolvedStreakImages = {};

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

export function loadSavedJson(key, fallback) {
  try {
    const raw = progressStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function createDefaultOwnedSet(storageKey, defaultId) {
  const saved = loadSavedJson(storageKey, null);
  if (!Array.isArray(saved) || saved.length === 0) {
    return new Set([defaultId]);
  }
  const set = new Set(saved);
  set.add(defaultId);
  return set;
}

// Reprice existing recovery offers from older versions without resetting progress.
function loadMissedStreakOffer() {
  const offer = loadSavedJson(STORAGE.missedStreakOffer, null);
  if (!offer) return null;
  return { ...offer, cost: streakRestoreCost(offer.lostStreak, offer.missedDays) };
}

const ownedFarmsSet = createDefaultOwnedSet(STORAGE.ownedFarms, "farm1");
const ownedTrucksSet = createDefaultOwnedSet(STORAGE.ownedTrucks, "truck1");
const ownedCitiesSet = createDefaultOwnedSet(STORAGE.ownedCities, "city1");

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
  mode: progressStorage.getItem(STORAGE.mode) || "hybrid",
  mastered: new Set(loadSavedJson(STORAGE.mastered, [])),
  goldStars: new Set(loadSavedJson(STORAGE.goldStars, [])),
  tripleGoldStars: new Set(loadSavedJson(STORAGE.tripleGoldStars, [])),
  records: loadSavedJson(STORAGE.records, null) || { day: "", earned: 0, bestDailyEarned: 0, longestStreak: 0 },
  masteredPhrases: new Set(loadSavedJson(STORAGE.masteredPhrases, [])),
  money: Math.max(0, Number(progressStorage.getItem(STORAGE.money)) || 0),
  farmDay: progressStorage.getItem(STORAGE.farmDay) || getFarmDayKey(),
  dailyHarvestCount: Math.max(0, Number(progressStorage.getItem(STORAGE.dailyHarvestCount)) || 0),
  streak: Math.max(0, Number(progressStorage.getItem(STORAGE.streak)) || 0),
  streakLastQualifiedDay: progressStorage.getItem(STORAGE.streakLastQualifiedDay) || null,
  missedStreakOffer: loadMissedStreakOffer(),
  missedPromptShownDay: progressStorage.getItem(STORAGE.missedPromptShownDay) || null,
  ownedFarms: ownedFarmsSet,
  ownedTrucks: ownedTrucksSet,
  ownedCities: ownedCitiesSet,
  selectedFarm: progressStorage.getItem(STORAGE.selectedFarm) || "farm1",
  selectedTruck: progressStorage.getItem(STORAGE.selectedTruck) || "truck1",
  selectedCity: progressStorage.getItem(STORAGE.selectedCity) || "city1",
  isHarvestReturning: false,
  justBloomedId: null,
  cfHealth: { checked: false, available: false, configured: false, model: "" },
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

export const $ = (id) => document.getElementById(id);

export function escapeHtml(s) {
  return String(s || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function goldUnits() {
  return state.goldStars.size + [...state.tripleGoldStars].filter(id => state.goldStars.has(id)).length * 2;
}
export function awardGold(id, isPhrase) {
  const before = state.goldStars.has(id) ? (state.tripleGoldStars.has(id) ? 3 : 1) : 0;
  state.goldStars.add(id);
  if (isPhrase) state.tripleGoldStars.add(id);
  return before < (isPhrase ? 3 : 1);
}
export function todayEarnings(day = getFarmDayKey()) {
  const earned = state.records.earned;
  return state.records.day === day && Number.isSafeInteger(earned) && earned >= 0 ? earned : 0;
}
export function saveRecords() {
  // Preserve the highest daily total, including existing saves.
  state.records.bestDailyEarned = Math.max(0, Number(state.records.bestDailyEarned) || 0, Number(state.records.earned) || 0);
  state.records.longestStreak = Math.max(0, Number(state.records.longestStreak) || 0, state.streak, state.missedStreakOffer?.lostStreak || 0);
  progressStorage.setItem(STORAGE.records, JSON.stringify(state.records));
}
export function recordEarnings(amount, day) {
  if (!Number.isSafeInteger(amount) || amount <= 0) return;
  if (state.records.day !== day) {
    // Finalize the old daily total before moving the earning counter to another day.
    saveRecords();
    state.records.day = day;
    state.records.earned = 0;
  }
  state.records.earned = (Number(state.records.earned) || 0) + amount;
  state.records.bestDailyEarned = Math.max(Number(state.records.bestDailyEarned) || 0, state.records.earned);
  saveRecords();
}
saveRecords();

export function saveEconomyAndStreak() {
  saveRecords();
  progressStorage.setItem(STORAGE.money, String(state.money));
  progressStorage.setItem(STORAGE.farmDay, state.farmDay);
  progressStorage.setItem(STORAGE.dailyHarvestCount, String(state.dailyHarvestCount));
  progressStorage.setItem(STORAGE.streak, String(state.streak));
  if (state.streakLastQualifiedDay) {
    progressStorage.setItem(STORAGE.streakLastQualifiedDay, state.streakLastQualifiedDay);
  } else {
    progressStorage.removeItem(STORAGE.streakLastQualifiedDay);
  }
  if (state.missedStreakOffer) {
    progressStorage.setItem(STORAGE.missedStreakOffer, JSON.stringify(state.missedStreakOffer));
  } else {
    progressStorage.removeItem(STORAGE.missedStreakOffer);
  }
  if (state.missedPromptShownDay) {
    progressStorage.setItem(STORAGE.missedPromptShownDay, state.missedPromptShownDay);
  }
}

export function saveOwnedAndSelected() {
  state.ownedFarms.add("farm1");
  state.ownedTrucks.add("truck1");
  state.ownedCities.add("city1");

  progressStorage.setItem(STORAGE.ownedFarms, JSON.stringify([...state.ownedFarms]));
  progressStorage.setItem(STORAGE.ownedTrucks, JSON.stringify([...state.ownedTrucks]));
  progressStorage.setItem(STORAGE.ownedCities, JSON.stringify([...state.ownedCities]));

  if (state.selectedFarm) progressStorage.setItem(STORAGE.selectedFarm, state.selectedFarm);
  if (state.selectedTruck) progressStorage.setItem(STORAGE.selectedTruck, state.selectedTruck);
  if (state.selectedCity) progressStorage.setItem(STORAGE.selectedCity, state.selectedCity);
}

export function calculateHarvestPayout(masteredCount, goldCount, totalCount = 44, streakVal = state.streak) {
  if (masteredCount <= 0) return 0;
  const base = masteredCount + goldCount * 2;
  const afterFullBonus = (totalCount > 0 && masteredCount >= totalCount) ? base * 1.5 : base;
  const tier = getStreakTier(streakVal);
  return Math.round(afterFullBonus * (1 + tier.bonusPct / 100));
}

export function getCropForPhoneme(id) {
  return FARM_CROPS[(Math.max(1, Number(id) || 1) - 1) % FARM_CROPS.length] || "🌸";
}