import { state, $, escapeHtml } from "./state.js";
import { triggerWeedFailFx } from "./fx.js";
import { analyzeVowel, dspVowelKey } from "./dsp.js";

const GRADE_API_URL = "/api/grade";
// Fixed recordings; loaded only when the user presses Listen. No phoneme TTS fallback.
const PHONEME_SAMPLES = {
  "iː": {
    "url": "../asset/ipa-i-long.mp3",
    "source": "Wikimedia / Schwa",
    "local": true
  },
  "ɪ": {
    "url": "https://raw.githubusercontent.com/vocamax/ipa-audios/0026575221451ac589c9c1f2c6e284e9eae17cf2/sounds/ih.mp3",
    "source": "Vocamax"
  },
  "uː": {
    "url": "https://raw.githubusercontent.com/vocamax/ipa-audios/0026575221451ac589c9c1f2c6e284e9eae17cf2/sounds/uw.mp3",
    "source": "Vocamax"
  },
  "ʊ": {
    "url": "https://raw.githubusercontent.com/vocamax/ipa-audios/0026575221451ac589c9c1f2c6e284e9eae17cf2/sounds/uh.mp3",
    "source": "Vocamax"
  },
  "ɛ": {
    "url": "https://raw.githubusercontent.com/vocamax/ipa-audios/0026575221451ac589c9c1f2c6e284e9eae17cf2/sounds/eh.mp3",
    "source": "Vocamax"
  },
  "ə": {
    "url": "https://raw.githubusercontent.com/vocamax/ipa-audios/0026575221451ac589c9c1f2c6e284e9eae17cf2/sounds/ax.mp3",
    "source": "Vocamax"
  },
  "ɜːr": {
    "url": "https://raw.githubusercontent.com/vocamax/ipa-audios/0026575221451ac589c9c1f2c6e284e9eae17cf2/sounds/er.mp3",
    "source": "Vocamax"
  },
  "ɔː": {
    "url": "https://raw.githubusercontent.com/vocamax/ipa-audios/0026575221451ac589c9c1f2c6e284e9eae17cf2/sounds/ao.mp3",
    "source": "Vocamax"
  },
  "æ": {
    "url": "https://raw.githubusercontent.com/vocamax/ipa-audios/0026575221451ac589c9c1f2c6e284e9eae17cf2/sounds/ae.mp3",
    "source": "Vocamax"
  },
  "ʌ": {
    "url": "https://raw.githubusercontent.com/vocamax/ipa-audios/0026575221451ac589c9c1f2c6e284e9eae17cf2/sounds/ah.mp3",
    "source": "Vocamax"
  },
  "ɑː": {
    "url": "https://raw.githubusercontent.com/vocamax/ipa-audios/0026575221451ac589c9c1f2c6e284e9eae17cf2/sounds/aa.mp3",
    "source": "Vocamax"
  },
  "eɪ": {
    "url": "https://raw.githubusercontent.com/vocamax/ipa-audios/0026575221451ac589c9c1f2c6e284e9eae17cf2/sounds/ey.mp3",
    "source": "Vocamax"
  },
  "aɪ": {
    "url": "https://raw.githubusercontent.com/vocamax/ipa-audios/0026575221451ac589c9c1f2c6e284e9eae17cf2/sounds/ay.mp3",
    "source": "Vocamax"
  },
  "ɔɪ": {
    "url": "https://raw.githubusercontent.com/vocamax/ipa-audios/0026575221451ac589c9c1f2c6e284e9eae17cf2/sounds/oy.mp3",
    "source": "Vocamax"
  },
  "oʊ": {
    "url": "https://raw.githubusercontent.com/vocamax/ipa-audios/0026575221451ac589c9c1f2c6e284e9eae17cf2/sounds/ow.mp3",
    "source": "Vocamax"
  },
  "aʊ": {
    "url": "https://raw.githubusercontent.com/vocamax/ipa-audios/0026575221451ac589c9c1f2c6e284e9eae17cf2/sounds/aw.mp3",
    "source": "Vocamax"
  },
  "p": {
    "url": "https://raw.githubusercontent.com/vocamax/ipa-audios/0026575221451ac589c9c1f2c6e284e9eae17cf2/sounds/p.mp3",
    "source": "Vocamax"
  },
  "b": {
    "url": "https://raw.githubusercontent.com/vocamax/ipa-audios/0026575221451ac589c9c1f2c6e284e9eae17cf2/sounds/b.mp3",
    "source": "Vocamax"
  },
  "t": {
    "url": "https://raw.githubusercontent.com/vocamax/ipa-audios/0026575221451ac589c9c1f2c6e284e9eae17cf2/sounds/t.mp3",
    "source": "Vocamax"
  },
  "d": {
    "url": "https://raw.githubusercontent.com/vocamax/ipa-audios/0026575221451ac589c9c1f2c6e284e9eae17cf2/sounds/d.mp3",
    "source": "Vocamax"
  },
  "k": {
    "url": "https://raw.githubusercontent.com/vocamax/ipa-audios/0026575221451ac589c9c1f2c6e284e9eae17cf2/sounds/k.mp3",
    "source": "Vocamax"
  },
  "ɡ": {
    "url": "https://raw.githubusercontent.com/vocamax/ipa-audios/0026575221451ac589c9c1f2c6e284e9eae17cf2/sounds/g.mp3",
    "source": "Vocamax"
  },
  "tʃ": {
    "url": "https://raw.githubusercontent.com/vocamax/ipa-audios/0026575221451ac589c9c1f2c6e284e9eae17cf2/sounds/ch.mp3",
    "source": "Vocamax"
  },
  "dʒ": {
    "url": "https://raw.githubusercontent.com/vocamax/ipa-audios/0026575221451ac589c9c1f2c6e284e9eae17cf2/sounds/jh.mp3",
    "source": "Vocamax"
  },
  "f": {
    "url": "https://raw.githubusercontent.com/vocamax/ipa-audios/0026575221451ac589c9c1f2c6e284e9eae17cf2/sounds/f.mp3",
    "source": "Vocamax"
  },
  "v": {
    "url": "https://raw.githubusercontent.com/vocamax/ipa-audios/0026575221451ac589c9c1f2c6e284e9eae17cf2/sounds/v.mp3",
    "source": "Vocamax"
  },
  "θ": {
    "url": "https://raw.githubusercontent.com/vocamax/ipa-audios/0026575221451ac589c9c1f2c6e284e9eae17cf2/sounds/th.mp3",
    "source": "Vocamax"
  },
  "ð": {
    "url": "https://raw.githubusercontent.com/vocamax/ipa-audios/0026575221451ac589c9c1f2c6e284e9eae17cf2/sounds/dh.mp3",
    "source": "Vocamax"
  },
  "s": {
    "url": "https://raw.githubusercontent.com/vocamax/ipa-audios/0026575221451ac589c9c1f2c6e284e9eae17cf2/sounds/s.mp3",
    "source": "Vocamax"
  },
  "z": {
    "url": "https://raw.githubusercontent.com/vocamax/ipa-audios/0026575221451ac589c9c1f2c6e284e9eae17cf2/sounds/z.mp3",
    "source": "Vocamax"
  },
  "ʃ": {
    "url": "https://raw.githubusercontent.com/vocamax/ipa-audios/0026575221451ac589c9c1f2c6e284e9eae17cf2/sounds/sh.mp3",
    "source": "Vocamax"
  },
  "ʒ": {
    "url": "https://raw.githubusercontent.com/vocamax/ipa-audios/0026575221451ac589c9c1f2c6e284e9eae17cf2/sounds/zh.mp3",
    "source": "Vocamax"
  },
  "h": {
    "url": "https://raw.githubusercontent.com/vocamax/ipa-audios/0026575221451ac589c9c1f2c6e284e9eae17cf2/sounds/hh.mp3",
    "source": "Vocamax"
  },
  "m": {
    "url": "https://raw.githubusercontent.com/vocamax/ipa-audios/0026575221451ac589c9c1f2c6e284e9eae17cf2/sounds/m.mp3",
    "source": "Vocamax"
  },
  "n": {
    "url": "https://raw.githubusercontent.com/vocamax/ipa-audios/0026575221451ac589c9c1f2c6e284e9eae17cf2/sounds/n.mp3",
    "source": "Vocamax"
  },
  "ŋ": {
    "url": "https://raw.githubusercontent.com/vocamax/ipa-audios/0026575221451ac589c9c1f2c6e284e9eae17cf2/sounds/ng.mp3",
    "source": "Vocamax"
  },
  "l": {
    "url": "https://raw.githubusercontent.com/vocamax/ipa-audios/0026575221451ac589c9c1f2c6e284e9eae17cf2/sounds/l.mp3",
    "source": "Vocamax"
  },
  "r": {
    "url": "https://raw.githubusercontent.com/vocamax/ipa-audios/0026575221451ac589c9c1f2c6e284e9eae17cf2/sounds/r.mp3",
    "source": "Vocamax"
  },
  "w": {
    "url": "https://raw.githubusercontent.com/vocamax/ipa-audios/0026575221451ac589c9c1f2c6e284e9eae17cf2/sounds/w.mp3",
    "source": "Vocamax"
  },
  "j": {
    "url": "https://raw.githubusercontent.com/vocamax/ipa-audios/0026575221451ac589c9c1f2c6e284e9eae17cf2/sounds/y.mp3",
    "source": "Vocamax"
  },
  "ɒ": {
    "url": "https://raw.githubusercontent.com/Nico-Sanchez/schwa/720907443ddd1811756dc4a73b686c774fc277d7/site/audio/o.mp3",
    "source": "Wikimedia / Schwa"
  },
  "ɪr": {
    "url": "https://englishexplorations.check.uni-hamburg.de/wp-content/uploads/2019/04/hear.mp3",
    "source": "Universität Hamburg",
    "example": "hear"
  },
  "ɛr": {
    "url": "https://englishexplorations.check.uni-hamburg.de/wp-content/uploads/2019/04/bear.mp3",
    "source": "Universität Hamburg",
    "example": "bear"
  },
  "ʊr": {
    "url": "https://englishexplorations.check.uni-hamburg.de/wp-content/uploads/2019/04/allure.mp3",
    "source": "Universität Hamburg",
    "example": "allure"
  }
};
const DSP_VOWELS = new Set(["iː","ɪ","uː","ʊ","ɛ","ɔː","æ","ʌ","ɑː"]);
const SOUND_PASS_SCORE = 80;
export function requiresContextForSound(target) {
  return Boolean(target?.isIsolatedPhoneme && !DSP_VOWELS.has(dspVowelKey(target.phoneme?.ipa)));
}
function sampleKey(ipa) {
  return String(ipa || "").trim().replace(/^\/+|\/+$/g,"").replace(/:/g,"ː").replace(/^g$/,"ɡ");
}
export function soundSampleInfo(ipa) {
  return PHONEME_SAMPLES[sampleKey(ipa)] || null;
}

let hooks = {
  getCurrentTarget: () => null,
  markMastered: () => {},
  markPhrasePassed: () => {},
  showResult: () => {},
  clearResult: () => {},
};

export function registerSpeechHooks(newHooks = {}) {
  hooks = { ...hooks, ...newHooks };
}

let cachedVoices = [];
export function initVoices() {
  if (!("speechSynthesis" in window)) return;
  const load = () => {
    cachedVoices = window.speechSynthesis.getVoices() || [];
  };
  load();
  window.speechSynthesis.onvoiceschanged = load;
}

let soundSample = null;
function stopSoundSample() {
  if (soundSample) {
    const old = soundSample;
    soundSample = null;
    try { old.pause(); } catch {}
  }
}

function playSoundSample(ipa, rate) {
  stopSoundSample();
  try { window.speechSynthesis?.cancel(); } catch {}
  const sample = soundSampleInfo(ipa);
  const title = "Không phát được âm mẫu /" + sampleKey(ipa) + "/";
  const fail = () => hooks.showResult("error", escapeHtml(title), "Âm mẫu", "Hãy kiểm tra mạng rồi bấm Nghe lại.", false);
  if (!sample) { fail(); return; }
  try {
    const audio = new Audio(new URL(sample.url, import.meta.url).href);
    soundSample = audio;
    audio.playbackRate = rate <= 0.5 ? 0.65 : 1;
    audio.preservesPitch = true;
    if ("webkitPreservesPitch" in audio) audio.webkitPreservesPitch = true;
    const failed = () => {
      if (soundSample !== audio) return;
      stopSoundSample();
      fail();
    };
    audio.addEventListener("error", failed, { once: true });
    audio.play().catch(failed);
  } catch { fail(); }
}

export function speakText(text, rate = 1.0) {
  const target = hooks.getCurrentTarget();
  if (target?.isIsolatedPhoneme) {
    playSoundSample(target.phoneme?.ipa, rate);
    return;
  }
  stopSoundSample();
  if (!text || !("speechSynthesis" in window)) return;
  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    const voices = cachedVoices.length ? cachedVoices : window.speechSynthesis.getVoices();
    const preferred = voices.find((v) => /en[-_]GB/i.test(v.lang) && /female|daniel|serena|kate|google/i.test(v.name)) ||
      voices.find((v) => /en[-_]GB/i.test(v.lang)) ||
      voices.find((v) => /^en/i.test(v.lang));
    if (preferred) utter.voice = preferred;
    utter.lang = preferred?.lang || "en-GB";
    utter.rate = rate;
    window.speechSynthesis.speak(utter);
  } catch {}
}

export function normalizeForMatch(str) {
  return String(str || "")
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function levenshtein(a, b) {
  const m = a.length;
  const n = b.length;
  if (!m) return n;
  if (!n) return m;
  const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
    }
  }
  return dp[m][n];
}

function wordSimilarity(a, b) {
  const na = normalizeForMatch(a);
  const nb = normalizeForMatch(b);
  if (!na || !nb) return 0;
  if (na === nb) return 1;
  const dist = levenshtein(na, nb);
  return Math.max(0, 1 - dist / Math.max(na.length, nb.length));
}

function evaluateBrowserTranscript(transcript, target) {
  const normSpoken = normalizeForMatch(transcript);
  if (!normSpoken) {
    return { score: 0, passed: false, matchedText: "" };
  }

  if (target.isPhrase) {
    const targetWords = normalizeForMatch(target.text).split(" ").filter(Boolean);
    const spokenWords = normSpoken.split(" ").filter(Boolean);
    if (!targetWords.length) return { score: 0, passed: false, matchedText: normSpoken };

    let matchedWeight = 0;
    targetWords.forEach((tw) => {
      let best = 0;
      spokenWords.forEach((sw) => {
        const sim = wordSimilarity(tw, sw);
        if (sim > best) best = sim;
      });
      if (best >= 0.72) matchedWeight += best;
    });

    const targetWordNorm = normalizeForMatch(target.targetWord);
    const hasFocusWord = !targetWordNorm || spokenWords.some((sw) => wordSimilarity(targetWordNorm, sw) >= 0.75);
    const ratio = matchedWeight / targetWords.length;
    const rawScore = Math.round(ratio * 100);
    const passed = rawScore >= 72 && hasFocusWord;
    return { score: rawScore, passed, matchedText: transcript };
  }

  const candidates = [target.targetWord, ...(target.homophones || [])]
    .map(normalizeForMatch)
    .filter(Boolean);
  const spokenTokens = normSpoken.split(" ").filter(Boolean);

  let bestSim = 0;
  candidates.forEach((cand) => {
    bestSim = Math.max(bestSim, wordSimilarity(cand, normSpoken));
    spokenTokens.forEach((tok) => {
      bestSim = Math.max(bestSim, wordSimilarity(cand, tok));
    });
  });

  const score = Math.round(bestSim * 100);
  const passed = score >= 75;
  return { score, passed, matchedText: transcript };
}

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const dataUrl = String(reader.result || "");
      const idx = dataUrl.indexOf(",");
      resolve(idx >= 0 ? dataUrl.slice(idx + 1) : dataUrl);
    };
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

export async function gradeWithAI(audioBlob, target) {
  const audioBase64 = await blobToBase64(audioBlob);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20000);
  try {
    const res = await fetch(GRADE_API_URL, {
      method: "POST",
      signal: controller.signal,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        audioBase64,
        mimeType: audioBlob.type || "audio/wav",
        text: target.text,
        ipa: target.ipa,
        targetWord: target.targetWord,
        targetPhoneme: target.phoneme?.ipa || "",
        level: target.level,
        isPhrase: Boolean(target.isPhrase),
        isIsolatedPhoneme: Boolean(target.isIsolatedPhoneme),
        phonemeContext: target.phonemeContext === true,
      }),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      let message = errText;
      try { message = JSON.parse(errText).error || errText; } catch {}
      throw new Error(message || `HTTP ${res.status}`);
    }
    return await res.json();
  } finally {
    clearTimeout(timeout);
  }
}

function downsampleTo16k(float32Samples, inputSampleRate) {
  const targetRate = 16000;
  if (inputSampleRate === targetRate) return float32Samples;
  const ratio = inputSampleRate / targetRate;
  const outLength = Math.max(1, Math.round(float32Samples.length / ratio));
  const result = new Float32Array(outLength);
  for (let i = 0; i < outLength; i++) {
    const start = Math.floor(i * ratio);
    const end = Math.min(float32Samples.length, Math.floor((i + 1) * ratio));
    let sum = 0;
    let count = 0;
    for (let j = start; j < end; j++) {
      sum += float32Samples[j];
      count++;
    }
    result[i] = count > 0 ? sum / count : float32Samples[start] || 0;
  }
  return result;
}

function trimSilenceVad(samples, sampleRate = 16000, threshold = 0.012) {
  if (!samples.length) return samples;
  let first = -1;
  let last = -1;
  for (let i = 0; i < samples.length; i++) {
    if (Math.abs(samples[i]) >= threshold) {
      if (first === -1) first = i;
      last = i;
    }
  }
  if (first === -1) return samples;
  const pad = Math.floor(sampleRate * 0.14);
  const start = Math.max(0, first - pad);
  const end = Math.min(samples.length, last + pad);
  return samples.slice(start, end);
}

function encodeWav16BitMono(samples, sampleRate = 16000) {
  const dataBytes = samples.length * 2;
  const buffer = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(buffer);

  const writeStr = (offset, str) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, "RIFF");
  view.setUint32(4, 36 + dataBytes, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, "data");
  view.setUint32(40, dataBytes, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    offset += 2;
  }

  return new Blob([buffer], { type: "audio/wav" });
}

export function updateRecordButton(recording) {
  const btn = $("recordBtn");
  const label = $("recordLabel");
  if (!btn || !label) return;
  const target = hooks.getCurrentTarget ? hooks.getCurrentTarget() : null;
  btn.classList.toggle("recording", Boolean(recording));
  btn.classList.toggle("phrase-mode", Boolean(!recording && target && target.isPhrase));
  const busy = state.recordingPending || state.processingRecording || state.gradingInFlight;
  btn.disabled = !target || (!recording && Boolean(busy || state.isHarvestReturning || state.isSwiping));
  label.textContent = recording ? "Dừng & chấm"
    : state.recordingPending ? "Đang mở micro..."
    : busy ? "Đang chấm điểm..." : requiresContextForSound(target) ? "Đọc từ mẫu (AI)" : "Ấn để đọc";
  const askBtn = $("askAiBtn");
  if (askBtn) askBtn.disabled = Boolean(busy || recording || state.isHarvestReturning);
}

let activeSession = null;
let openingSession = null;

function deadline(promise, ms, message) {
  let timer;
  return Promise.race([Promise.resolve(promise), new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(message)), ms);
  })]).finally(() => clearTimeout(timer));
}

// A backgrounded iOS standalone app may retain a live-looking but unusable stream.
// Discard interrupted takes without scoring and require a fresh user gesture.
function abortCapture(message) {
  const opening = openingSession, session = activeSession;
  if (!opening && !session) return;
  openingSession = null;
  activeSession = null;
  state.isRecording = false;
  state.recordingPending = false;
  const bar = $("meterBar");
  if (bar) bar.style.width = "0%";
  if (opening) {
    opening.cancelled = true;
    void releaseRecording(opening, true);
  }
  if (session && session !== opening) {
    session.cancelled = true;
    session.chunks.length = 0;
    void releaseRecording(session, true);
  }
  updateRecordButton(false);
  if (message) hooks.showResult("error", "Micro chưa nhận âm", "Micro", escapeHtml(message), false);
}

function onCaptureBackground() {
  stopSoundSample();
  try { window.speechSynthesis?.cancel(); } catch {}
  abortCapture("Phiên ghi âm đã bị gián đoạn. Hãy bấm ghi âm lại.");
}
document.addEventListener("visibilitychange", () => {
  if (document.hidden) onCaptureBackground();
});
window.addEventListener("pagehide", onCaptureBackground);

function speechBusy() {
  return state.isRecording || state.recordingPending || state.processingRecording ||
    state.gradingInFlight || state.isHarvestReturning || state.isSwiping;
}

// Clear a recording when the user changes target or starts a new attempt.
export function clearRecordedAudio() {
  const playback = $("audioPlayback");
  if (playback) {
    try { playback.pause(); playback.removeAttribute("src"); playback.load(); } catch {}
    playback.style.display = "none";
  }
  if (state.lastBlobUrl) URL.revokeObjectURL(state.lastBlobUrl);
  state.lastBlobUrl = null;
  state.lastBlob = null;
  state.lastRecordedTarget = null;
}

async function releaseRecording({ stream, ctx, source, processor, recognition, watchdog }, abort = false) {
  if (watchdog) clearInterval(watchdog);
  if (processor) processor.onaudioprocess = null;
  try { processor?.disconnect(); } catch {}
  try { source?.disconnect(); } catch {}
  let recognitionDone = Promise.resolve();
  if (recognition) {
    if (abort || recognition.ipaGardenEnded) {
      try { recognition.abort(); } catch {}
    } else {
      recognitionDone = new Promise((resolve) => {
        const timer = setTimeout(() => {
          try { recognition.abort(); } catch {}
          resolve();
        }, 350);
        recognition.onend = () => { clearTimeout(timer); resolve(); };
        try { recognition.stop(); } catch { clearTimeout(timer); resolve(); }
      });
    }
  }
  try { stream?.getTracks().forEach((t) => t.stop()); } catch {}
  try { if (ctx && ctx.state !== "closed") await deadline(ctx.close(), 1000, "AudioContext close timeout"); } catch {}
  await recognitionDone;
  if (recognition) {
    recognition.onresult = recognition.onerror = recognition.onend = null;
  }
}


export async function startRecording(contextual = false) {
  if (speechBusy()) return;
  const current = hooks.getCurrentTarget();
  if (!current) return;
  // Non-DSP sounds are assessed in a clearly labelled reference word, not guessed from an isolated phone.
  const target = (contextual === true || requiresContextForSound(current)) && current.isIsolatedPhoneme && current.targetWord
    ? { ...current, phonemeContext: true } : current;

  state.recordingPending = true;
  updateRecordButton(false);
  let stream = null, ctx = null, source = null, processor = null, recognition = null;
  const attempt = { cancelled: false };
  openingSession = attempt;
  const ensureCurrent = () => {
    if (attempt.cancelled || openingSession !== attempt || document.hidden) throw new Error("Phiên ghi âm đã bị gián đoạn.");
  };
  const mode = state.mode;
  try {
    hooks.clearResult();
    if (state.lastBlob || state.lastBlobUrl) clearRecordedAudio();
    stopSoundSample();
    try { window.speechSynthesis?.cancel(); } catch {}
    // Open/resume Web Audio inside the click gesture, BEFORE any permission await.
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) throw new Error("Trình duyệt không hỗ trợ AudioContext.");
    ctx = new AudioCtx();
    attempt.ctx = ctx;
    if (ctx.state !== "running") {
      try { Promise.resolve(ctx.resume()).catch(() => {}); } catch {}
    }
    // Only a recording-button gesture requests microphone permission.
    ensureCurrent();
    stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: !target.isIsolatedPhoneme || target.phonemeContext === true,
        noiseSuppression: !target.isIsolatedPhoneme || target.phonemeContext === true,
        autoGainControl: !target.isIsolatedPhoneme,
      },
    });
    attempt.stream = stream;
    ensureCurrent();
    const track = stream.getAudioTracks()[0];
    if (!track || track.readyState !== "live") throw new Error("Micro không có luồng âm thanh hoạt động. Hãy bấm ghi âm lại.");
    // Permission sheets and iOS audio interruptions may suspend the context again.
    if (ctx.state !== "running") await deadline(ctx.resume(), 2500, "Micro đã có quyền nhưng AudioContext chưa chạy. Hãy bấm ghi âm lại.");
    ensureCurrent();
    if (ctx.state !== "running") throw new Error("AudioContext chưa hoạt động. Hãy bấm ghi âm lại.");
    source = ctx.createMediaStreamSource(stream);
    attempt.source = source;
    processor = ctx.createScriptProcessor(4096, 1, 1);
    attempt.processor = processor;
    const chunks = [];
    let speechDetected = false;
    let lastLoudTime = performance.now();
    const startTime = performance.now();
    let lastFrameAt = startTime, lastSignalAt = startTime;
    const silenceLimitMs = target.silenceMs || 1000;
    const maxDurationMs = target.isPhrase ? 12000 : 6500;

    let browserTranscript = "";
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!target.isIsolatedPhoneme && SpeechRec && (mode === "browser" || mode === "hybrid")) {
      try {
        recognition = new SpeechRec();
        recognition.lang = "en-US";
        recognition.interimResults = true;
        recognition.continuous = true;
        recognition.onresult = (event) => {
          let full = "";
          for (let i = 0; i < event.results.length; i++) {
            full += event.results[i][0].transcript + " ";
          }
          browserTranscript = full.trim();
        };
        recognition.onerror = () => {};
        recognition.onend = (event) => { if (event?.target) event.target.ipaGardenEnded = true; };
        recognition.start();
      } catch {
        try { recognition?.abort(); } catch {}
        recognition = null;
      }
    }

    attempt.recognition = recognition;
    processor.onaudioprocess = (e) => {
      if (!state.isRecording || activeSession !== session) return;
      lastFrameAt = performance.now();
      const input = e.inputBuffer.getChannelData(0);
      chunks.push(new Float32Array(input));

      let sumSq = 0, peak = 0;
      for (let i = 0; i < input.length; i++) {
        sumSq += input[i] * input[i];
        peak = Math.max(peak, Math.abs(input[i]));
      }
      const rms = Math.sqrt(sumSq / input.length);
      if (peak > 1e-7) lastSignalAt = lastFrameAt;
      // A logarithmic meter makes quiet sounds visible without pegging normal speech.
      // This is display-only; neither recorded samples nor VAD thresholds are changed.
      const rmsDb = 20 * Math.log10(Math.max(rms, 1e-10));
      const meterPct = Math.round(Math.max(0, Math.min(100, (rmsDb + 65) / 59 * 100)));
      const bar = $("meterBar");
      if (bar) bar.style.width = `${meterPct}%`;

      const now = performance.now();
      if (target.isIsolatedPhoneme ? (rms >= 0.005 || peak >= 0.025) : rms >= 0.016) {
        speechDetected = true;
        lastLoudTime = now;
      }

      const autoStopEnabled = $("autoStopCheck")?.checked !== false;
      if (autoStopEnabled && speechDetected && now - lastLoudTime >= silenceLimitMs) {
        stopRecording(false);
      } else if (now - startTime >= maxDurationMs) {
        stopRecording(false);
      }
    };

    source.connect(processor);
    processor.connect(ctx.destination);

    const session = {
      stream,
      ctx,
      source,
      processor,
      chunks,
      recognition,
      target,
      mode,
      getTranscript: () => browserTranscript,
    };
    activeSession = session;
    openingSession = null;
    state.isRecording = true;
    // Independent of onaudioprocess: catches zero callbacks, muted tracks, or digital silence.
    session.watchdog = setInterval(() => {
      if (activeSession !== session || !state.isRecording) return;
      const now = performance.now();
      if (document.hidden || track.readyState !== "live") {
        abortCapture("Micro bị ngắt. Hãy bấm ghi âm lại.");
      } else if (now - lastFrameAt > 2500 || now - lastSignalAt > 2500 ||
                 ((track.muted || ctx.state !== "running") && now - lastFrameAt > 1000)) {
        abortCapture("Đã cấp quyền nhưng không nhận được tín hiệu micro. Hãy bấm ghi âm lại.");
      } else if (now - startTime >= maxDurationMs) {
        void stopRecording(false);
      }
    }, 250);
    if (target.phonemeContext) hooks.showResult("neutral", "Đang ghi âm từ mẫu", "Chấm âm trong từ",
      `Hãy đọc cả từ <strong>${escapeHtml(target.targetWord)}</strong>. Chỉ âm mục tiêu được tính điểm.`, false);
  } catch (err) {
    // An older permission request may finish after the app was backgrounded.
    // Release only that attempt's resources; never overwrite a newer session.
    const stale = attempt.cancelled || openingSession !== attempt;
    await releaseRecording({ stream, ctx, source, processor, recognition }, true);
    if (!stale && openingSession === attempt) {
      hooks.showResult("error", "Không mở được micro", "Micro",
        escapeHtml(err?.message || "Vui lòng cấp quyền micro cho trình duyệt."), false);
    }
  } finally {
    if (openingSession === attempt) openingSession = null;
    if (!attempt.cancelled) {
      state.recordingPending = false;
      updateRecordButton(state.isRecording);
    }
  }
}

function showDspResult(samples, target) {
  const result = analyzeVowel(samples, 16000, target.phoneme?.ipa);
  const reasons = {
    unsupported: "Hãy đọc từ mẫu để chấm âm này.",
    invalid_audio: "Bản ghi không hợp lệ. Hãy thu lại.",
    quiet: "Tín hiệu quá yếu. Hãy đọc gần microphone hơn.",
    possible_clipping: "Tín hiệu có nguy cơ bão hòa. Hãy lùi xa microphone.",
    too_short: "Bản ghi quá ngắn. Hãy thu lại.",
    no_stable_voicing: "Không thu được nguyên âm hữu thanh ổn định. Hãy đọc lại.",
    multiple_voiced_segments: "Hãy chỉ đọc một âm riêng.",
    formants_unreliable: "Không đo được F1/F2. Hãy thu lại.",
    unstable_formants: "Hãy đọc nguyên âm ổn định rồi thử lại."
  };
  const scored = result.status === "measured" && Number.isFinite(result.score);
  const score = scored ? Math.round(Math.max(0, Math.min(100, result.score))) : null;
  const passed = scored && score >= SOUND_PASS_SCORE;
  let body;
  if (scored) {
    const m = result.measured, nearest = result.candidates[0];
    body = '<div>Âm mục tiêu: <strong>/' + escapeHtml(result.target) + '/</strong></div>'
      + '<div>Âm gần nhất: <strong>/' + escapeHtml(nearest.ipa) + '/</strong></div>'
      + '<div>F1: ' + m.f1 + ' Hz • F2: ' + m.f2 + ' Hz</div>'
      + '<div style="margin-top:5px;">Ngưỡng đạt: ' + SOUND_PASS_SCORE + '/100</div>';
  } else {
    body = escapeHtml(reasons[result.reason] || "Bản ghi không đủ chất lượng. Hãy thu lại.");
  }
  body += '<details style="margin-top:8px;"><summary>Debug DSP</summary><div style="font-size:.78rem;">Điểm phù hợp âm học thử nghiệm, dữ liệu Hillenbrand 1995 trong h-V-d. Chưa kiểm định âm đứng riêng; không tự cộng/trừ tiến độ.</div><pre style="white-space:pre-wrap;overflow-wrap:anywhere;max-height:280px;overflow:auto;font-size:.72rem;">' + escapeHtml(JSON.stringify(result,null,2)) + '</pre></details>'
    + renderContextOption(target);
  hooks.showResult(scored ? (passed ? (score >= 90 ? "gold" : "pass") : "fail") : "error",
    scored ? (passed ? "✓ Đạt (" : "✗ Chưa đạt (") + score + "/100)" : "Thu âm lại",
    "DSP • Offline • Thử nghiệm", body, true);
  bindContextOption();
}

export async function stopRecording() {
  if (!state.isRecording || !activeSession) return;
  state.processingRecording = true;
  state.isRecording = false;
  updateRecordButton(false);

  const session = activeSession;
  activeSession = null;

  const bar = $("meterBar");
  if (bar) bar.style.width = "0%";

  try {
    const inputRate = session.ctx.sampleRate || 48000;
    await releaseRecording(session);

    const totalLen = session.chunks.reduce((acc, c) => acc + c.length, 0);
    if (!totalLen) throw new Error("Chưa thu được âm thanh. Hãy thử đọc lại.");
    const merged = new Float32Array(totalLen);
    let offset = 0;
    for (const c of session.chunks) {
      merged.set(c, offset);
      offset += c.length;
    }

    session.chunks.length = 0;
    if (!merged.some(sample => Math.abs(sample) > 1e-7)) {
      throw new Error("Micro không gửi tín hiệu âm thanh. Hãy bấm ghi âm lại.");
    }
    const downsampled = downsampleTo16k(merged, inputRate);
    const trimmed = session.target.isIsolatedPhoneme ? downsampled : trimSilenceVad(downsampled, 16000);
    const wavBlob = encodeWav16BitMono(trimmed, 16000);
    state.lastBlob = wavBlob;
    state.lastRecordedTarget = session.target;

    const playback = $("audioPlayback");
    if (playback) {
      if (state.lastBlobUrl) URL.revokeObjectURL(state.lastBlobUrl);
      state.lastBlobUrl = URL.createObjectURL(wavBlob);
      playback.src = state.lastBlobUrl;
      playback.style.display = "block";
    }

    const target = session.target;
    const transcript = session.getTranscript();

    // Local DSP only for stand-alone sounds; AI retry and in-word mode remain explicit.
    if (target.isIsolatedPhoneme && !target.phonemeContext) {
      showDspResult(downsampled, target);
      return;
    }

    const effectiveMode = target.isIsolatedPhoneme && session.mode === "browser" ? "hybrid" : session.mode;

    if (effectiveMode === "browser") {
      const evalRes = evaluateBrowserTranscript(transcript, target);
      const isGold = evalRes.passed && evalRes.score >= 90;
      if (evalRes.passed) {
        if (target.isPhrase) hooks.markPhrasePassed(target.text);
        hooks.markMastered(target.phoneme.id, true, { score: evalRes.score, withFx: true });
      } else {
        triggerWeedFailFx();
      }

      hooks.showResult(
        isGold ? "gold" : evalRes.passed ? "pass" : "fail",
        isGold
          ? `⭐ Đạt chuẩn (${evalRes.score}/100)`
          : evalRes.passed
            ? `✓ Đạt (${evalRes.score}/100)`
            : `Chưa đạt (${evalRes.score}/100)`,
        "Chấm nhanh",
        transcript
          ? `Máy nghe được: <strong>"${escapeHtml(transcript)}"</strong>`
          : "Chưa nhận diện rõ giọng đọc. Hãy thử đọc to rõ hơn hoặc bấm <strong>Nhờ AI soi kỹ</strong>.",
        true
      );
      return;
    }

    if (effectiveMode === "hybrid" && !target.isIsolatedPhoneme) {
      const quick = evaluateBrowserTranscript(transcript, target);
      if (quick.passed && quick.score >= 82) {
        const isGold = quick.score >= 90;
        if (target.isPhrase) hooks.markPhrasePassed(target.text);
        hooks.markMastered(target.phoneme.id, true, { score: quick.score, withFx: true });
        hooks.showResult(
          isGold ? "gold" : "pass",
          isGold ? `⭐ Đạt chuẩn (${quick.score}/100)` : `✓ Đạt (${quick.score}/100)`,
          "Hybrid • Nhanh",
          `Nhận diện khớp: <strong>"${escapeHtml(transcript)}"</strong>`,
          true
        );
        return;
      }
    }

    try {
      await gradeAndShow(wavBlob, target);
    } catch (err) {
      if (target.isIsolatedPhoneme) {
        hooks.showResult("error", "Chưa chấm được âm riêng", "Azure Speech",
          escapeHtml(err?.message || "Hãy thử đọc lại âm này."), true);
        return;
      }
      const fallback = evaluateBrowserTranscript(transcript, target);
      if (fallback.passed) {
        const isGold = fallback.score >= 90;
        if (target.isPhrase) hooks.markPhrasePassed(target.text);
        hooks.markMastered(target.phoneme.id, true, { score: fallback.score, withFx: true });
        hooks.showResult(
          isGold ? "gold" : "pass",
          `✓ Đạt (${fallback.score}/100)`,
          "Dự phòng",
          `AI tạm bận, chấm nhanh ghi nhận: <strong>"${escapeHtml(transcript)}"</strong>`,
          true
        );
      } else {
        hooks.showResult(
          "error",
          "Không kết nối được AI",
          "Lỗi",
          escapeHtml(err?.message || "Vui lòng kiểm tra mạng hoặc thử lại."),
          true
        );
      }
    }
  } catch (err) {
    hooks.showResult("error", "Không xử lý được bản ghi âm", "Micro",
      escapeHtml(err?.message || "Hãy thử ghi âm lại."), false);
  } finally {
    session.chunks.length = 0;
    state.processingRecording = false;
    updateRecordButton(false);
  }
}

// Display Azure's original phoneme-level results without changing scoring.
function renderAzureDetails(result) {
  const validScore = (n) => typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= 100;
  const tone = (n) => n >= 90 ? "#4ade80" : n >= 80 ? "#86efac" : n >= 70 ? "#facc15" : "#f87171";
  const phonemes = Array.isArray(result.phonemes) ? result.phonemes : [];
  const groups = [];
  let group = null;
  for (const p of phonemes) {
    if (!p || typeof p.phoneme !== "string" || !p.phoneme) continue;
    const word = String(p.word || "");
    if (!group || group.word !== word) {
      group = { word, sounds: [] };
      groups.push(group);
    }
    group.sounds.push(p);
    if (p.isWordFinal) group = null;
  }
  const rows = groups.map(({ word, sounds }) => {
    const chips = sounds.map(p => {
      const hasScore = validScore(p.score);
      const color = hasScore ? tone(p.score) : "#94a3b8";
      const heardAs = p.heardAs ? `<span style="font-size:.72rem;color:#fca5a5;">Có thể nhầm: /${escapeHtml(p.heardAs)}/</span>` : "";
      return `<span style="display:inline-flex;flex-direction:column;align-items:center;gap:3px;padding:5px 9px;border:1px solid ${color};border-radius:8px;background:rgba(15,23,42,.65);min-width:46px;"><strong style="color:${color};font-size:1.03rem;">/${escapeHtml(p.phoneme)}/</strong><span style="color:${color};font-weight:700;">${hasScore ? Math.round(p.score) : "—"}</span>${heardAs}</span>`;
    }).join("");
    return `<div style="margin-top:7px;"><strong style="color:#e2e8f0;">${escapeHtml(word)}</strong><div style="display:flex;flex-wrap:wrap;gap:5px;margin-top:4px;">${chips}</div></div>`;
  }).join("");
  const metrics = [["Độ chính xác", result.accuracyScore], ["Độ trôi chảy", result.fluencyScore], ["Độ đầy đủ", result.completenessScore], ["Ngữ điệu", result.prosodyScore]]
    .filter(([, value]) => validScore(value))
    .map(([label, value]) => `<span style="display:inline-flex;gap:5px;padding:3px 7px;border:1px solid rgba(148,163,184,.24);border-radius:7px;">${label}: <strong style="color:${tone(value)};">${Math.round(value)}</strong></span>`).join("");
  const st = result.stressInfo;
  const stress = st?.checked && typeof st.ok === "boolean"
    ? `<div style="margin-top:8px;color:${st.ok ? "#4ade80" : "#f87171"};"><strong>Trọng âm: ${st.ok ? "Đúng" : "Chưa đúng"}</strong>${Number.isInteger(st.expectedSyllable) && Number.isInteger(st.detectedSyllable) ? ` • Cần nhấn âm tiết ${st.expectedSyllable}, nhận diện âm tiết ${st.detectedSyllable}` : ""}</div>` : "";
  return `<div style="margin-top:9px;padding-top:8px;border-top:1px solid rgba(148,163,184,.2);"><strong>Điểm từng âm IPA</strong>${rows || '<div style="color:#94a3b8;">Azure chưa trả dữ liệu điểm từng âm cho bản ghi này.</div>'}${metrics ? `<div style="display:flex;flex-wrap:wrap;gap:5px;margin-top:9px;font-size:.75rem;">${metrics}</div>` : ""}${stress}</div>`;
}

function renderIsolatedDebug(result) {
  if (!result.debug) return "";
  const d = result.debug;
  const target = d.target || "";
  const reference = d.mode === "unscripted" ? "(trống — Unscripted)" : (d.referenceText || "—");
  const audio = d.audio || {};
  const note = result.phonemeContext ? "Đang chấm âm mục tiêu trong từ đầy đủ."
    : d.mode === "unscripted"
    ? "Unscripted: không ép Azure theo từ tham chiếu. Âm mẫu TTS có thể chỉ là gần đúng."
    : "Âm mẫu TTS chỉ là gần đúng; điểm âm riêng mang tính thử nghiệm.";
  const raw = escapeHtml(JSON.stringify(d, null, 2));
  return `<div style="margin-top:8px;color:#94a3b8;font-size:.76rem;">${escapeHtml(note)}</div>
    <details style="margin-top:10px;padding:8px;border:1px solid rgba(148,163,184,.35);border-radius:8px;">
      <summary style="cursor:pointer;font-weight:700;color:#93c5fd;">Debug Azure • ${escapeHtml(d.reason || "—")}</summary>
      <div style="margin-top:6px;">Âm: /${escapeHtml(target)}/ • Tham chiếu: ${escapeHtml(reference)} • Giọng: ${escapeHtml(d.locale || "en-US")}</div>
      <div>Nhận diện: ${escapeHtml(d.recognitionStatus || "—")} • Máy nghe: ${escapeHtml(d.heard || "—")}</div>
      <div>Ghi âm: ${escapeHtml(String(audio.durationMs ?? "—"))} ms • Peak: ${escapeHtml(String(audio.peak ?? "—"))} • RMS: ${escapeHtml(String(audio.rms ?? "—"))}</div>
      <div>Peak gốc: ${escapeHtml(String(d.audioRaw?.peak ?? "—"))} • RMS gốc: ${escapeHtml(String(d.audioRaw?.rms ?? "—"))} • Gain: ${escapeHtml(String(d.gain ?? "—"))}×</div>
      ${d.audioRaw?.possibleClipping ? `<div style="color:#fbbf24;">Cảnh báo: tín hiệu gốc có ${escapeHtml(String(d.audioRaw.nearFullScaleSamples))} mẫu gần ngưỡng bão hòa (|x| ≥ 0,999). Có khả năng clipping; giảm âm lượng đầu vào hoặc lùi xa micro. Hạ gain sau thu không khôi phục được tín hiệu đã méo.</div>` : ""}
      <pre style="white-space:pre-wrap;overflow-wrap:anywhere;max-height:300px;overflow:auto;font-size:.72rem;">${raw}</pre>
    </details>`;
}

function renderContextOption(target) {
  if (!target.isIsolatedPhoneme || !target.targetWord) return "";
  return `<div style="margin-top:10px;"><button type="button" id="ipaContextRecordBtn" style="padding:9px 12px;border:1px solid #38bdf8;border-radius:8px;background:#13334a;color:#e0f2fe;font:inherit;cursor:pointer;">Chấm âm trong từ ${escapeHtml(target.targetWord)}</button><div style="font-size:.76rem;color:#94a3b8;margin-top:4px;">Ấn nút rồi đọc cả từ mẫu. Không tính điểm các âm khác.</div></div>`;
}

function bindContextOption() {
  const btn = $("ipaContextRecordBtn");
  if (btn) btn.onclick = () => startRecording(true);
}

// Both direct grading and the retry button use exactly the same Azure result.
async function gradeAndShow(blob, target, retry = false) {
  state.gradingInFlight = true;
  updateRecordButton(false);
  try {
    hooks.showResult("neutral", "⏳ AI đang phân tích phát âm...", "Azure Speech",
      "Đang chấm phát âm của bạn...", false);
    const aiRes = await gradeWithAI(blob, target);
    if (target.isIsolatedPhoneme && aiRes.outcome === "inconclusive") {
      hooks.showResult("error", "Thu âm lại", aiRes.phonemeContext ? "Azure • Trong từ" : "Azure • Thử nghiệm",
        `${escapeHtml(aiRes.tip || "Hãy thử đọc lại âm này.")}${renderContextOption(target)}${renderIsolatedDebug(aiRes)}`, true);
      bindContextOption();
      return;
    }
    if (typeof aiRes.ok !== "boolean" || !Number.isFinite(aiRes.score)) {
      throw new Error("Máy chủ trả về kết quả chấm điểm không hợp lệ.");
    }
    const score = aiRes.score;
    const passed = aiRes.ok;
    const isGold = passed && score >= 90;
    if (passed) {
      if (target.isPhrase) hooks.markPhrasePassed(target.text);
      hooks.markMastered(target.phoneme.id, true, { score, withFx: true });
    } else {
      triggerWeedFailFx();
    }
    const prefix = retry ? "AI soi kỹ" : "AI chấm";
    hooks.showResult(
      isGold ? "gold" : passed ? "pass" : "fail",
      isGold ? `⭐ ${prefix}: Đạt chuẩn (${score}/100)`
        : passed ? `✓ ${prefix}: Đạt (${score}/100)` : `Chưa đạt (${score}/100)`,
      target.isIsolatedPhoneme ? (aiRes.phonemeContext ? "Azure • Trong từ" : "Azure • Thử nghiệm") : "Azure Speech",
      `${aiRes.heard ? `Máy nghe được: <strong>"${escapeHtml(aiRes.heard)}"</strong>` : ""}${aiRes.tip ? `<div style="margin-top:5px;color:#93c5fd;"><strong>Gợi ý:</strong> ${escapeHtml(aiRes.tip)}</div>` : ""}${renderAzureDetails(aiRes)}${target.isIsolatedPhoneme ? renderContextOption(target) + renderIsolatedDebug(aiRes) : ""}`,
      false
    );
    if (target.isIsolatedPhoneme) bindContextOption();
  } finally {
    state.gradingInFlight = false;
    updateRecordButton(false);
  }
}

export async function retryLastRecording() {
  if (speechBusy() || !state.lastBlob || !state.lastRecordedTarget) return;
  const target = state.lastRecordedTarget;
  const current = hooks.getCurrentTarget();
  if (!current || current.phoneme.id !== target.phoneme.id ||
      current.level !== target.level || current.text !== target.text ||
      current.targetWord !== target.targetWord) return;
  try {
    await gradeAndShow(state.lastBlob, target, true);
  } catch (err) {
    hooks.showResult("error", "Không gọi được AI", "Lỗi",
      escapeHtml(err?.message || "Lỗi kết nối máy chủ."), true);
  }
}
