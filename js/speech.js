import { state, $, escapeHtml, getCropForPhoneme } from "./state.js";
import { triggerFarmHarvestFx } from "./fx.js";

const GRADE_API_URL = "/api/grade";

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

export function speakText(text, rate = 1.0) {
  if (!text || !("speechSynthesis" in window)) return;
  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    const voices = cachedVoices.length ? cachedVoices : window.speechSynthesis.getVoices();
    const preferred =
      voices.find((v) => /en[-_]GB/i.test(v.lang) && /female|daniel|serena|kate|google/i.test(v.name)) ||
      voices.find((v) => /en[-_]GB/i.test(v.lang)) ||
      voices.find((v) => /^en/i.test(v.lang));
    if (preferred) utter.voice = preferred;
    utter.lang = preferred?.lang || "en-GB";
    utter.rate = rate;
    window.speechSynthesis.speak(utter);
  } catch {
    // Ignore speech synthesis errors
  }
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
  const res = await fetch(GRADE_API_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      audioBase64,
      mimeType: audioBlob.type || "audio/wav",
      targetText: target.text,
      targetIpa: target.ipa,
      targetWord: target.targetWord,
      phoneme: target.phoneme?.ipa || "",
      level: target.level,
      isIsolatedPhoneme: Boolean(target.isIsolatedPhoneme),
    }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(errText || `HTTP ${res.status}`);
  }
  return res.json();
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
  label.textContent = recording ? "Dừng & chấm" : "Ấn để đọc";
}

let activeSession = null;

export async function startRecording() {
  if (state.isRecording) return;
  const target = hooks.getCurrentTarget();
  if (!target) return;

  hooks.clearResult();

  let stream = null;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    });
  } catch (err) {
    hooks.showResult(
      "error",
      "Không truy cập được micro",
      "Micro",
      escapeHtml(err?.message || "Vui lòng cấp quyền micro cho trình duyệt."),
      false
    );
    return;
  }

  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  const ctx = new AudioCtx();
  if (ctx.state === "suspended") {
    await ctx.resume().catch(() => {});
  }

  const source = ctx.createMediaStreamSource(stream);
  const processor = ctx.createScriptProcessor(4096, 1, 1);
  const chunks = [];
  let speechDetected = false;
  let lastLoudTime = performance.now();
  const startTime = performance.now();
  const silenceLimitMs = target.silenceMs || 1000;
  const maxDurationMs = target.isPhrase ? 12000 : 6500;

  let browserTranscript = "";
  let recognition = null;
  const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (SpeechRec && (state.mode === "browser" || state.mode === "hybrid")) {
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
      recognition.start();
    } catch {
      recognition = null;
    }
  }

  processor.onaudioprocess = (e) => {
    if (!state.isRecording) return;
    const input = e.inputBuffer.getChannelData(0);
    chunks.push(new Float32Array(input));

    let sumSq = 0;
    for (let i = 0; i < input.length; i++) {
      sumSq += input[i] * input[i];
    }
    const rms = Math.sqrt(sumSq / input.length);
    const meterPct = Math.min(100, Math.round(rms * 520));
    const bar = $("meterBar");
    if (bar) bar.style.width = `${meterPct}%`;

    const now = performance.now();
    if (rms >= 0.016) {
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

  activeSession = {
    stream,
    ctx,
    source,
    processor,
    chunks,
    recognition,
    target,
    getTranscript: () => browserTranscript,
  };

  state.isRecording = true;
  updateRecordButton(true);
}

export async function stopRecording() {
  if (!state.isRecording || !activeSession) return;
  state.isRecording = false;
  updateRecordButton(false);

  const session = activeSession;
  activeSession = null;

  const bar = $("meterBar");
  if (bar) bar.style.width = "0%";

  try { session.processor.disconnect(); } catch {}
  try { session.source.disconnect(); } catch {}
  try { session.stream.getTracks().forEach((t) => t.stop()); } catch {}
  if (session.recognition) {
    try { session.recognition.stop(); } catch {}
  }

  const inputRate = session.ctx.sampleRate || 48000;
  try { await session.ctx.close(); } catch {}

  const totalLen = session.chunks.reduce((acc, c) => acc + c.length, 0);
  const merged = new Float32Array(totalLen);
  let offset = 0;
  for (const c of session.chunks) {
    merged.set(c, offset);
    offset += c.length;
  }

  const downsampled = downsampleTo16k(merged, inputRate);
  const trimmed = trimSilenceVad(downsampled, 16000);
  const wavBlob = encodeWav16BitMono(trimmed, 16000);
  state.lastBlob = wavBlob;

  const playback = $("audioPlayback");
  if (playback) {
    playback.src = URL.createObjectURL(wavBlob);
    playback.style.display = "block";
  }

  const target = session.target;
  const transcript = session.getTranscript();

  // Isolated phoneme level always uses AI grading if available
  const effectiveMode = target.isIsolatedPhoneme && state.mode === "browser" ? "hybrid" : state.mode;

  if (effectiveMode === "browser") {
    const evalRes = evaluateBrowserTranscript(transcript, target);
    const isGold = evalRes.passed && evalRes.score >= 90;
    if (evalRes.passed) {
      if (target.isPhrase) hooks.markPhrasePassed(target.text);
      hooks.markMastered(target.phoneme.id, true, { score: evalRes.score, withFx: true });
    } else {
      triggerFarmHarvestFx(getCropForPhoneme(target.phoneme.id), false, { failed: true });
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

  hooks.showResult("neutral", "⏳ AI đang phân tích phát âm...", "Gemini AI", "Đang chấm khẩu hình âm thanh của bạn...", false);

  try {
    const aiRes = await gradeWithAI(wavBlob, target);
    const score = Number(aiRes.score) || 0;
    const passed = typeof aiRes.passed === "boolean" ? aiRes.passed : score >= 72;
    const isGold = passed && score >= 90;

    if (passed) {
      if (target.isPhrase) hooks.markPhrasePassed(target.text);
      hooks.markMastered(target.phoneme.id, true, { score, withFx: true });
    } else {
      triggerFarmHarvestFx(getCropForPhoneme(target.phoneme.id), false, { failed: true });
    }

    hooks.showResult(
      isGold ? "gold" : passed ? "pass" : "fail",
      isGold
        ? `⭐ AI chấm: Đạt chuẩn (${score}/100)`
        : passed
          ? `✓ AI chấm: Đạt (${score}/100)`
          : `Chưa đạt (${score}/100)`,
      "Gemini AI",
      `${escapeHtml(aiRes.feedback || "")}${aiRes.tip ? `<div style="margin-top:5px;color:#93c5fd;"><strong>Gợi ý:</strong> ${escapeHtml(aiRes.tip)}</div>` : ""}`,
      false
    );
  } catch (err) {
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
}
