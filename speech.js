import { PHONEME_TTS_MAP } from "./config.js";
import { state } from "./state.js";

const GRADE_API_URL = "/api/grade";
const TARGET_SAMPLE_RATE = 16000;

let pcmBuffers = [];
let inputSampleRate = 48000;
let scriptProcessorNode = null;
let muteGainNode = null;
let lastWavBase64 = null;
let lastTargetPayload = null;
let lastGradeCallbacks = null;

export function initVoices() {
  if (!("speechSynthesis" in window)) return;
  const pickVoice = () => {
    const voices = window.speechSynthesis.getVoices() || [];
    state.preferredVoice =
      voices.find((v) => /en-US/i.test(v.lang) && /(Jenny|Aria|Guy|Samantha|Google US English)/i.test(v.name)) ||
      voices.find((v) => /en-US/i.test(v.lang)) ||
      voices.find((v) => /^en/i.test(v.lang)) ||
      null;
  };
  pickVoice();
  window.speechSynthesis.onvoiceschanged = pickVoice;
}

export function speakText(rawText, isIsolatedPhoneme = false) {
  if (!("speechSynthesis" in window)) return;
  window.speechSynthesis.cancel();

  const text = isIsolatedPhoneme
    ? (PHONEME_TTS_MAP[String(rawText || "").trim()] || String(rawText || "").replace(/\//g, ""))
    : String(rawText || "").trim();

  if (!text) return;
  const utter = new SpeechSynthesisUtterance(text);
  utter.lang = "en-US";
  if (state.preferredVoice) utter.voice = state.preferredVoice;
  utter.rate = isIsolatedPhoneme ? 0.85 : 0.92;
  window.speechSynthesis.speak(utter);
}

// ============================================================================
// WAV 16kHz PCM ENCODER (CHO AZURE SPEECH & ĐO TRỌNG ÂM F0/dB)
// ============================================================================
function mergeFloat32Chunks(chunks) {
  let totalLen = 0;
  for (const c of chunks) totalLen += c.length;
  const out = new Float32Array(totalLen);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.length;
  }
  return out;
}

function trimSilence(samples, sampleRate, threshold = 0.012, padSec = 0.16) {
  if (!samples.length) return samples;
  let start = 0;
  let end = samples.length - 1;

  while (start < end && Math.abs(samples[start]) < threshold) start++;
  while (end > start && Math.abs(samples[end]) < threshold) end--;

  if (end <= start) return samples;
  const padSamples = Math.floor(sampleRate * padSec);
  const s = Math.max(0, start - padSamples);
  const e = Math.min(samples.length, end + padSamples);
  return samples.slice(s, e);
}

function downsampleTo16k(samples, srcRate) {
  if (srcRate === TARGET_SAMPLE_RATE) return samples;
  const ratio = srcRate / TARGET_SAMPLE_RATE;
  const newLen = Math.max(1, Math.round(samples.length / ratio));
  const result = new Float32Array(newLen);
  for (let i = 0; i < newLen; i++) {
    const pos = i * ratio;
    const idx = Math.floor(pos);
    const frac = pos - idx;
    const s0 = samples[idx] || 0;
    const s1 = samples[idx + 1] !== undefined ? samples[idx + 1] : s0;
    result[i] = s0 + (s1 - s0) * frac;
  }
  return result;
}

function encodeWav16BitMono(samples16k, sampleRate = TARGET_SAMPLE_RATE) {
  const numSamples = samples16k.length;
  const dataBytes = numSamples * 2;
  const buffer = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(buffer);

  const writeStr = (offset, str) => {
    for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
  };

  writeStr(0, "RIFF");
  view.setUint32(4, 36 + dataBytes, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true);  // AudioFormat = 1 (PCM)
  view.setUint16(22, 1, true);  // NumChannels = 1 (Mono)
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // ByteRate
  view.setUint16(32, 2, true);  // BlockAlign
  view.setUint16(34, 16, true); // BitsPerSample = 16
  writeStr(36, "data");
  view.setUint32(40, dataBytes, true);

  let offset = 44;
  for (let i = 0; i < numSamples; i++) {
    const clamped = Math.max(-1, Math.min(1, samples16k[i]));
    view.setInt16(offset, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
    offset += 2;
  }

  return new Uint8Array(buffer);
}

function uint8ToBase64(bytes) {
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode.apply(null, slice);
  }
  return btoa(binary);
}

// ============================================================================
// SO KHỚP NHANH TRÊN TRÌNH DUYỆT (CHO CHẾ ĐỘ HYBRID & NHANH)
// ============================================================================
function normalizeWords(str) {
  return String(str || "")
    .toLowerCase()
    .replace(/[^a-z0-9'\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean);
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

function computeTextSimilarity(expected, spoken) {
  const expWords = normalizeWords(expected);
  const spkWords = normalizeWords(spoken);
  if (!expWords.length || !spkWords.length) return 0;

  if (expWords.length === 1) {
    const target = expWords[0];
    let best = 0;
    for (const w of spkWords) {
      const dist = levenshtein(target, w);
      const sim = 1 - dist / Math.max(target.length, w.length, 1);
      if (sim > best) best = sim;
    }
    return Math.round(best * 100);
  }

  let matched = 0;
  for (const ew of expWords) {
    let bestWordSim = 0;
    for (const sw of spkWords) {
      const dist = levenshtein(ew, sw);
      const sim = 1 - dist / Math.max(ew.length, sw.length, 1);
      if (sim > bestWordSim) bestWordSim = sim;
    }
    if (bestWordSim >= 0.72) matched += bestWordSim;
  }
  return Math.round((matched / expWords.length) * 100);
}

// ============================================================================
// RECORDING FLOW
// ============================================================================
export async function toggleRecording(targetInfo, callbacks) {
  if (state.isRecording) {
    stopRecording();
    return;
  }
  await startRecording(targetInfo, callbacks);
}

async function startRecording(targetInfo, callbacks) {
  const recordBtn = document.getElementById("recordBtn");
  const recordIcon = document.getElementById("recordIcon");
  const recordLabel = document.getElementById("recordLabel");
  const meterLabel = document.getElementById("meterLabel");
  const autoStopCheck = document.getElementById("autoStopCheck");

  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        channelCount: 1,
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    });

    state.activeStream = stream;
    state.isRecording = true;
    state.recSessionId += 1;
    const sessionId = state.recSessionId;

    lastTargetPayload = targetInfo;
    lastGradeCallbacks = callbacks;
    lastWavBase64 = null;
    pcmBuffers = [];

    state.speechResult = null;
    state.speechInterimResult = null;
    state.speechError = null;
    state.speechEnded = false;
    state.speechStats = {
      measured: true,
      heardVoice: false,
      peakRms: 0,
      voicedMs: 0,
      noiseFloor: 0.012,
      firstVoiceOffsetSec: null,
    };

    if (recordBtn) recordBtn.classList.add("recording");
    if (recordIcon) recordIcon.textContent = "⏹️";
    if (recordLabel) recordLabel.textContent = "Đang nghe... (bấm dừng)";
    if (meterLabel) {
      meterLabel.textContent =
        targetInfo.level === "phoneme"
          ? `Đọc to từ mẫu “${targetInfo.targetWord}”...`
          : "Hãy đọc to rõ vào micro...";
    }

    // 1. Web Speech API (chạy song song cho mode hybrid & browser)
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (SpeechRec && (state.mode === "hybrid" || state.mode === "browser")) {
      const rec = new SpeechRec();
      rec.lang = "en-US";
      rec.interimResults = true;
      rec.maxAlternatives = 3;
      state.speechRec = rec;

      rec.onresult = (event) => {
        let finalStr = "";
        let interimStr = "";
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const transcript = event.results[i][0]?.transcript || "";
          if (event.results[i].isFinal) finalStr += " " + transcript;
          else interimStr += " " + transcript;
        }
        if (finalStr.trim()) state.speechResult = finalStr.trim();
        if (interimStr.trim()) state.speechInterimResult = interimStr.trim();
      };

      rec.onerror = (e) => {
        state.speechError = e.error || "speech-error";
      };

      rec.onend = () => {
        state.speechEnded = true;
      };

      try {
        rec.start();
      } catch {}
    }

    // 2. AudioContext: Thu PCM thô để xuất WAV 16kHz + đo RMS ngắt im lặng
    const Ctx = window.AudioContext || window.webkitAudioContext;
    const audioCtx = new Ctx();
    if (audioCtx.state === "suspended") await audioCtx.resume();
    state.audioCtx = audioCtx;
    inputSampleRate = audioCtx.sampleRate || 48000;

    const source = audioCtx.createMediaStreamSource(stream);
    const analyser = audioCtx.createAnalyser();
    analyser.fftSize = 1024;
    source.connect(analyser);
    state.analyser = analyser;

    const processor = audioCtx.createScriptProcessor(4096, 1, 1);
    const muteGain = audioCtx.createGain();
    muteGain.gain.value = 0;

    processor.onaudioprocess = (e) => {
      if (!state.isRecording || sessionId !== state.recSessionId) return;
      const input = e.inputBuffer.getChannelData(0);
      pcmBuffers.push(new Float32Array(input));
    };

    source.connect(processor);
    processor.connect(muteGain);
    muteGain.connect(audioCtx.destination);
    scriptProcessorNode = processor;
    muteGainNode = muteGain;

    const data = new Uint8Array(analyser.fftSize);
    const meterBar = document.getElementById("meterBar");
    const startedAt = performance.now();
    let lastVoiceAt = startedAt;
    let lastFrameAt = startedAt;

    const tick = () => {
      if (!state.isRecording || sessionId !== state.recSessionId) return;
      const now = performance.now();
      const dt = now - lastFrameAt;
      lastFrameAt = now;

      analyser.getByteTimeDomainData(data);
      let sumSq = 0;
      for (let i = 0; i < data.length; i++) {
        const v = (data[i] - 128) / 128;
        sumSq += v * v;
      }
      const rms = Math.sqrt(sumSq / data.length);
      if (rms > state.speechStats.peakRms) state.speechStats.peakRms = rms;

      const pct = Math.min(100, Math.round(rms * 420));
      if (meterBar) meterBar.style.width = `${pct}%`;

      if (rms > 0.022) {
        state.speechStats.heardVoice = true;
        state.speechStats.voicedMs += dt;
        lastVoiceAt = now;
      }

      const elapsed = now - startedAt;
      const silenceAfterVoice = now - lastVoiceAt;

      if (autoStopCheck?.checked && state.speechStats.heardVoice && silenceAfterVoice > 1050) {
        stopRecording();
        return;
      }
      if (elapsed > 9500) {
        stopRecording();
        return;
      }

      state.vadRaf = requestAnimationFrame(tick);
    };

    state.vadRaf = requestAnimationFrame(tick);
  } catch (err) {
    state.isRecording = false;
    callbacks?.showToast?.("⚠️ Không truy cập được micro. Hãy cấp quyền micro cho trình duyệt!");
  }
}

export function stopRecording() {
  if (!state.isRecording) return;
  state.isRecording = false;

  if (state.vadRaf) {
    cancelAnimationFrame(state.vadRaf);
    state.vadRaf = null;
  }

  const recordBtn = document.getElementById("recordBtn");
  const recordIcon = document.getElementById("recordIcon");
  const recordLabel = document.getElementById("recordLabel");
  const meterBar = document.getElementById("meterBar");
  const meterLabel = document.getElementById("meterLabel");

  if (recordBtn) recordBtn.classList.remove("recording");
  if (recordIcon) recordIcon.textContent = "🎤";
  if (recordLabel) recordLabel.textContent = "Bấm để đọc";
  if (meterBar) meterBar.style.width = "0%";
  if (meterLabel) meterLabel.textContent = "Đang phân tích giọng đọc...";

  try {
    if (state.speechRec) state.speechRec.stop();
  } catch {}

  try {
    if (scriptProcessorNode) {
      scriptProcessorNode.disconnect();
      scriptProcessorNode.onaudioprocess = null;
      scriptProcessorNode = null;
    }
    if (muteGainNode) {
      muteGainNode.disconnect();
      muteGainNode = null;
    }
  } catch {}

  if (state.activeStream) {
    state.activeStream.getTracks().forEach((t) => t.stop());
    state.activeStream = null;
  }

  if (state.audioCtx) {
    state.audioCtx.close().catch(() => {});
    state.audioCtx = null;
  }

  // Đóng gói WAV 16kHz & gắn vào trình phát lại
  const rawMerged = mergeFloat32Chunks(pcmBuffers);
  const trimmed = trimSilence(rawMerged, inputSampleRate);
  const samples16k = downsampleTo16k(trimmed, inputSampleRate);
  const wavBytes = encodeWav16BitMono(samples16k, TARGET_SAMPLE_RATE);

  lastWavBase64 = uint8ToBase64(wavBytes);
  const wavBlob = new Blob([wavBytes], { type: "audio/wav" });
  state.lastBlob = wavBlob;
  if (state.lastBlobUrl) URL.revokeObjectURL(state.lastBlobUrl);
  state.lastBlobUrl = URL.createObjectURL(wavBlob);

  const audioEl = document.getElementById("audioPlayback");
  if (audioEl) {
    audioEl.src = state.lastBlobUrl;
    audioEl.style.display = "block";
  }

  setTimeout(() => {
    processGrading(lastTargetPayload, lastGradeCallbacks);
  }, 160);
}

// ============================================================================
// GRADING ROUTER (AZURE SPEECH /api/grade + BROWSER FAST MODE)
// ============================================================================
async function processGrading(targetInfo, callbacks) {
  const meterLabel = document.getElementById("meterLabel");
  if (meterLabel) meterLabel.textContent = "Bấm micro để đọc";

  const stats = state.speechStats;
  if (!stats.heardVoice || stats.voicedMs < 110 || !lastWavBase64) {
    renderResultCard({
      passed: false,
      score: 0,
      title: "Chưa nghe rõ tiếng đọc",
      detail: "Micro chưa thu được âm thanh đủ rõ. Hãy đưa micro gần hơn và đọc to dứt khoát nhé!",
      showAskAi: false,
    });
    callbacks?.onFail?.();
    return;
  }

  const spoken = (state.speechResult || state.speechInterimResult || "").trim();
  const isPhonemeTab = targetInfo.level === "phoneme";

  // 1. Chế độ "Chấm AI": Gửi thẳng lên Azure Speech (/api/grade)
  if (state.mode === "ai") {
    await gradeWithAzure(targetInfo, callbacks);
    return;
  }

  // 2. Chế độ "Nhanh": Chỉ chấm bằng trình duyệt + hiện nút "Nhờ AI soi kỹ"
  if (state.mode === "browser") {
    gradeWithBrowserOnly(targetInfo, spoken, callbacks);
    return;
  }

  // 3. Chế độ "Hybrid":
  // - Tab Âm đơn lẻ luôn gửi Azure để đo đúng âm vị IPA trọng tâm trên từ mẫu
  // - Tab Từ/Câu: Nếu trình duyệt nghe chuẩn >= 88% thì chốt nhanh, ngược lại nhờ Azure soi kỹ
  if (isPhonemeTab) {
    await gradeWithAzure(targetInfo, callbacks);
    return;
  }

  const browserSim = spoken ? computeTextSimilarity(targetInfo.expectedText, spoken) : 0;
  if (browserSim >= 88) {
    renderResultCard({
      passed: true,
      score: browserSim,
      title: targetInfo.level === "phrase" ? "Chuẩn xác! Nhận sao vàng ⭐" : "Chuẩn rồi! Cây đã nở hoa 🌸",
      detail: `Nhận diện nhanh: “${spoken}” (khớp ${browserSim}%). Bấm “Nhờ AI soi kỹ” nếu muốn xem điểm từng âm vị.`,
      showAskAi: true,
    });
    callbacks?.onPass?.(targetInfo, browserSim);
  } else {
    await gradeWithAzure(targetInfo, callbacks);
  }
}

function gradeWithBrowserOnly(targetInfo, spoken, callbacks) {
  if (targetInfo.level === "phoneme") {
    const sim = spoken ? computeTextSimilarity(targetInfo.targetWord, spoken) : 0;
    const passed = sim >= 75;
    renderResultCard({
      passed,
      score: sim,
      title: passed ? "Đạt (Chế độ Nhanh) 🌸" : "Chưa rõ âm mẫu",
      detail: spoken
        ? `Trình duyệt nghe: “${spoken}” (mẫu: “${targetInfo.targetWord}”). Bấm “Nhờ AI soi kỹ” để chấm chuẩn từng âm vị IPA!`
        : `Trình duyệt không nhận diện được từ mẫu “${targetInfo.targetWord}”. Bấm “Nhờ AI soi kỹ” để chấm bằng Azure Speech.`,
      showAskAi: true,
    });
    if (passed) callbacks?.onPass?.(targetInfo, sim);
    else callbacks?.onFail?.();
    return;
  }

  const score = spoken ? computeTextSimilarity(targetInfo.expectedText, spoken) : 0;
  const passed = score >= 80;
  renderResultCard({
    passed,
    score,
    title: passed
      ? (targetInfo.level === "phrase" ? "Chuẩn xác! Nhận sao vàng ⭐" : "Chuẩn rồi! Cây đã nở hoa 🌸")
      : "Gần đạt rồi, thử lại nhé!",
    detail: spoken
      ? `Mẫu: “${targetInfo.expectedText}” • Bạn đọc: “${spoken}”`
      : `Chưa nhận diện rõ từ “${targetInfo.expectedText}”. Thử bấm “Nhờ AI soi kỹ” bên dưới nhé!`,
    showAskAi: true,
  });

  if (passed) callbacks?.onPass?.(targetInfo, score);
  else callbacks?.onFail?.();
}

export async function gradeWithAzure(targetInfo = lastTargetPayload, callbacks = lastGradeCallbacks) {
  if (!targetInfo || !lastWavBase64 || state.gradingInFlight) return;
  state.gradingInFlight = true;

  const askAiBtn = document.getElementById("askAiBtn");
  if (askAiBtn) askAiBtn.style.display = "none";

  renderResultCard({
    passed: true,
    score: "...",
    title: "⏳ Azure Speech đang phân tích âm vị...",
    detail: "Đang đo từng âm IPA, trọng âm và ngữ điệu của bạn...",
    showAskAi: false,
    isPending: true,
  });

  try {
    const payload = {
      text: targetInfo.expectedText,
      word: targetInfo.expectedText,
      targetWord: targetInfo.targetWord,
      ipa: targetInfo.ipa,
      targetPhoneme: targetInfo.targetPhoneme,
      isIsolatedPhoneme: targetInfo.level === "phoneme",
      isPhrase: targetInfo.level === "phrase",
      audioBase64: lastWavBase64,
    };

    const res = await fetch(GRADE_API_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.error) {
      throw new Error(data.error || `Lỗi máy chủ (${res.status})`);
    }

    const passed = Boolean(data.ok);
    const score = Number(data.score) || 0;
    const detailHtml = buildAzureDetailHtml(data);

    renderResultCard({
      passed,
      score,
      title: passed
        ? (targetInfo.level === "phrase" ? "Xuất sắc! Nhận sao vàng ⭐" : "Chuẩn rồi! Cây đã nở hoa 🌸")
        : "Cần chỉnh lại một chút khẩu hình",
      detailHtml,
      showAskAi: false,
    });

    if (passed) {
      callbacks?.onPass?.(targetInfo, score);
    } else {
      callbacks?.onFail?.();
    }
  } catch (err) {
    renderResultCard({
      passed: false,
      score: "!",
      title: "Không kết nối được Azure Speech",
      detail: err.message || "Kiểm tra lại AZURE_SPEECH_KEY trên Cloudflare Pages.",
      showAskAi: true,
    });
    callbacks?.onFail?.();
  } finally {
    state.gradingInFlight = false;
  }
}

function buildAzureDetailHtml(data) {
  const parts = [];

  if (data.tip) {
    parts.push(`<div style="margin-bottom:6px;line-height:1.45;">${escapeHtml(data.tip)}</div>`);
  }

  if (data.heard) {
    parts.push(
      `<div style="font-size:0.76rem;color:#94a3b8;margin-bottom:6px;">Azure nghe thấy: <strong style="color:#e2e8f0;">“${escapeHtml(data.heard)}”</strong></div>`
    );
  }

  // Hiển thị từng âm vị IPA với màu xanh / vàng / đỏ
  if (Array.isArray(data.phonemes) && data.phonemes.length > 0) {
    const chips = data.phonemes
      .map((p) => {
        const s = Number(p.score) || 0;
        const bg =
          s >= 80
            ? "rgba(34,197,94,0.22);border-color:rgba(74,222,128,0.45);color:#86efac"
            : s >= 65
              ? "rgba(245,158,11,0.2);border-color:rgba(251,191,36,0.45);color:#fde047"
              : "rgba(239,68,68,0.22);border-color:rgba(248,113,113,0.5);color:#fca5a5";
        const subNote = p.heardAs ? ` → /${escapeHtml(p.heardAs)}/` : "";
        return `<span style="display:inline-flex;align-items:center;gap:3px;padding:2px 7px;border-radius:8px;border:1px solid;background:${bg};font-size:0.74rem;font-weight:700;">/${escapeHtml(p.phoneme)}/ ${s}${subNote}</span>`;
      })
      .join("");

    parts.push(`<div style="display:flex;flex-wrap:wrap;gap:5px;margin-top:4px;">${chips}</div>`);
  }

  return parts.join("");
}

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function renderResultCard({ passed, score, title, detail = "", detailHtml = "", showAskAi = false, isPending = false }) {
  const card = document.getElementById("resultCard");
  const titleEl = document.getElementById("resultTitle");
  const badgeEl = document.getElementById("resultBadge");
  const bodyEl = document.getElementById("resultBody");
  const askAiBtn = document.getElementById("askAiBtn");

  if (!card) return;
  card.classList.add("show");
  card.classList.toggle("pass", !isPending && passed);
  card.classList.toggle("fail", !isPending && !passed);

  if (titleEl) titleEl.textContent = title;
  if (badgeEl) {
    badgeEl.textContent = typeof score === "number" ? `${score}/100` : String(score);
  }
  if (bodyEl) {
    if (detailHtml) bodyEl.innerHTML = detailHtml;
    else bodyEl.textContent = detail;
  }

  if (askAiBtn) {
    askAiBtn.style.display = showAskAi && lastWavBase64 ? "inline-block" : "none";
    askAiBtn.onclick = () => gradeWithAzure();
  }
}