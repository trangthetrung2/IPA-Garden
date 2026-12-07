import { state, $, escapeHtml, getCropForPhoneme } from "./state.js";
import { triggerFarmHarvestFx, triggerWeedFailFx } from "./fx.js";

let appHooks = {
  getCurrentTarget: () => null,
  markMastered: () => {},
  markPhrasePassed: () => {},
  showResult: () => {},
  clearResult: () => {},
};

export function registerSpeechHooks(hooks) {
  appHooks = { ...appHooks, ...hooks };
}

// ---------------------------------------------------------
// Text-to-Speech (ONLY triggered when user clicks Nghe)
// ---------------------------------------------------------
export function loadPreferredVoice() {
  if (!("speechSynthesis" in window)) return;
  const voices = speechSynthesis.getVoices();
  if (!voices.length) return;
  const usVoices = voices.filter((v) => v.lang && v.lang.toLowerCase().startsWith("en-us"));
  state.preferredVoice =
    usVoices.find((v) => /samantha|google us english|alex|allison|ava/i.test(v.name)) ||
    usVoices[0] ||
    voices.find((v) => v.lang && v.lang.toLowerCase().startsWith("en")) ||
    null;
}

export function initVoices() {
  if ("speechSynthesis" in window) {
    loadPreferredVoice();
    speechSynthesis.onvoiceschanged = loadPreferredVoice;
  }
}

export function speakText(text, rate = 1.0) {
  if (!("speechSynthesis" in window) || !text) return;
  speechSynthesis.cancel();
  const utter = new SpeechSynthesisUtterance(text);
  utter.lang = "en-US";
  utter.rate = rate;
  if (state.preferredVoice) utter.voice = state.preferredVoice;
  speechSynthesis.speak(utter);
}

// ---------------------------------------------------------
// On-Demand Mic, Sensitive VAD, Silence Trim & 16kHz WAV Export
// ---------------------------------------------------------
function pickSupportedMime() {
  if (typeof MediaRecorder === "undefined") return "";
  const candidates = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"];
  return candidates.find((m) => MediaRecorder.isTypeSupported(m)) || "";
}

async function acquireFreshStream() {
  releaseActiveStream();
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
      channelCount: 1,
    },
  });
  state.activeStream = stream;
  return stream;
}

function releaseActiveStream() {
  if (state.activeStream) {
    state.activeStream.getTracks().forEach((t) => t.stop());
    state.activeStream = null;
  }
  $("meterBar").style.width = "0%";
}

function resetSpeechStats() {
  state.speechStats = {
    measured: false,
    heardVoice: false,
    peakRms: 0,
    voicedMs: 0,
    noiseFloor: 0.008,
    firstVoiceOffsetSec: null,
  };
}

function startVadMonitor(stream, silenceMs, onSilenceStop) {
  try {
    const AudioContextCls = window.AudioContext || window.webkitAudioContext;
    if (!state.audioCtx) state.audioCtx = new AudioContextCls();
    if (state.audioCtx.state === "suspended") state.audioCtx.resume();
    const source = state.audioCtx.createMediaStreamSource(stream);
    const analyser = state.audioCtx.createAnalyser();
    analyser.fftSize = 512;
    source.connect(analyser);
    state.analyser = analyser;

    const data = new Uint8Array(analyser.fftSize);
    let heardVoice = false;
    let silenceStart = 0;
    const startTime = performance.now();
    let lastFrameTime = startTime;
    let floorInitialized = false;

    function tick() {
      if (!state.isRecording) {
        $("meterBar").style.width = "0%";
        try { source.disconnect(); } catch {}
        return;
      }
      analyser.getByteTimeDomainData(data);
      let sum = 0;
      for (let i = 0; i < data.length; i++) {
        const v = (data[i] - 128) / 128;
        sum += v * v;
      }
      const rms = Math.sqrt(sum / data.length);
      const now = performance.now();
      const elapsed = now - startTime;
      const dt = Math.min(80, Math.max(0, now - lastFrameTime));
      lastFrameTime = now;

      state.speechStats.measured = true;
      if (rms > state.speechStats.peakRms) {
        state.speechStats.peakRms = rms;
      }

      if (elapsed >= 120 && rms > 0.0005) {
        if (!floorInitialized && rms < 0.065) {
          state.speechStats.noiseFloor = Math.min(0.065, Math.max(0.003, rms));
          floorInitialized = true;
        } else if (floorInitialized) {
          if (rms < state.speechStats.noiseFloor) {
            state.speechStats.noiseFloor = Math.max(0.003, state.speechStats.noiseFloor * 0.8 + rms * 0.2);
          } else if (rms < state.speechStats.noiseFloor * 1.35) {
            state.speechStats.noiseFloor = Math.min(0.065, state.speechStats.noiseFloor * 0.96 + rms * 0.04);
          }
        }
      }

      const speechThreshold = Math.max(0.011, state.speechStats.noiseFloor * 1.45);

      $("meterBar").style.width = Math.min(100, Math.round(rms * 550)) + "%";

      if (rms > speechThreshold) {
        if (state.speechStats.firstVoiceOffsetSec === null) {
          state.speechStats.firstVoiceOffsetSec = Math.max(0, elapsed / 1000);
        }
        state.speechStats.voicedMs += dt;
        silenceStart = 0;
        if (state.speechStats.voicedMs >= 65) {
          state.speechStats.heardVoice = true;
          heardVoice = true;
          $("meterLabel").textContent = "Đang thu giọng đọc...";
        }
      } else if (heardVoice && $("autoStopCheck").checked) {
        if (!silenceStart) silenceStart = now;
        if (now - silenceStart >= silenceMs) {
          try { source.disconnect(); } catch {}
          onSilenceStop();
          return;
        }
      }

      state.vadRaf = requestAnimationFrame(tick);
    }
    state.vadRaf = requestAnimationFrame(tick);
  } catch {}
}

function downsampleMono(samples, inputRate, targetRate = 16000) {
  if (!inputRate || inputRate <= targetRate) {
    return { samples, sampleRate: inputRate || targetRate };
  }
  const ratio = inputRate / targetRate;
  const newLen = Math.max(1, Math.floor(samples.length / ratio));
  const out = new Float32Array(newLen);
  for (let i = 0; i < newLen; i++) {
    const start = Math.floor(i * ratio);
    const end = Math.min(samples.length, Math.floor((i + 1) * ratio));
    let acc = 0;
    let count = 0;
    for (let j = start; j < end; j++) {
      acc += samples[j];
      count++;
    }
    out[i] = count > 0 ? acc / count : samples[start];
  }
  return { samples: out, sampleRate: targetRate };
}

function encodeMonoWav(samples, sampleRate) {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);
  const writeStr = (offset, str) => {
    for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
  };
  writeStr(0, "RIFF");
  view.setUint32(4, 36 + samples.length * 2, true);
  view.setUint8(8, 87); view.setUint8(9, 65); view.setUint8(10, 86); view.setUint8(11, 69);
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, "data");
  view.setUint32(40, samples.length * 2, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i++, offset += 2) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return new Blob([buffer], { type: "audio/wav" });
}

async function analyzeAndTrimAudio(rawBlob) {
  try {
    const AudioContextCls = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextCls) {
      return { hasSpeech: rawBlob.size >= 400, blob: rawBlob };
    }
    if (!state.audioCtx) state.audioCtx = new AudioContextCls();
    if (state.audioCtx.state === "suspended") await state.audioCtx.resume();

    const arrBuf = await rawBlob.arrayBuffer();
    const audioBuf = await state.audioCtx.decodeAudioData(arrBuf);
    const sr = audioBuf.sampleRate;
    const numCh = audioBuf.numberOfChannels;
    const len = audioBuf.length;

    const ch = new Float32Array(len);
    for (let c = 0; c < numCh; c++) {
      const chData = audioBuf.getChannelData(c);
      for (let i = 0; i < len; i++) {
        ch[i] += chData[i] / numCh;
      }
    }

    let peak = 0;
    for (let i = 0; i < ch.length; i++) {
      const abs = Math.abs(ch[i]);
      if (abs > peak) peak = abs;
    }

    const frameSize = Math.max(1, Math.floor(sr * 0.01));
    const totalFrames = Math.floor(ch.length / frameSize);
    const frameRmsList = new Float32Array(totalFrames);
    const nonZeroRms = [];

    for (let f = 0; f < totalFrames; f++) {
      let sum = 0;
      const base = f * frameSize;
      for (let j = 0; j < frameSize; j++) {
        const v = ch[base + j];
        sum += v * v;
      }
      const r = Math.sqrt(sum / frameSize);
      frameRmsList[f] = r;
      if (r > 0.0002) nonZeroRms.push(r);
    }

    nonZeroRms.sort((a, b) => a - b);
    const p20 = nonZeroRms.length ? nonZeroRms[Math.floor(nonZeroRms.length * 0.2)] : 0.005;
    const noiseFloor = Math.min(0.065, Math.max(0.003, p20));
    const onsetThreshold = Math.max(0.010, noiseFloor * 1.65);

    let firstSpeechFrame = -1;
    let lastSpeechFrame = -1;
    let voicedFrames = 0;
    for (let f = 0; f < totalFrames; f++) {
      if (frameRmsList[f] >= onsetThreshold) {
        voicedFrames++;
        const isConfirmed =
          (f + 1 < totalFrames && frameRmsList[f + 1] >= onsetThreshold * 0.85) ||
          frameRmsList[f] >= onsetThreshold * 1.35;
        if (firstSpeechFrame === -1 && isConfirmed) firstSpeechFrame = f;
        if (isConfirmed) lastSpeechFrame = f;
      }
    }
    if (firstSpeechFrame === -1 && voicedFrames > 0) {
      for (let f = 0; f < totalFrames; f++) {
        if (frameRmsList[f] >= onsetThreshold) {
          firstSpeechFrame = f;
          break;
        }
      }
    }
    if (lastSpeechFrame === -1) lastSpeechFrame = totalFrames - 1;

    const voicedDurationMs = voicedFrames * 10;
    const hasSpeech =
      (peak >= 0.012 && voicedDurationMs >= 50) ||
      (state.speechStats.measured && state.speechStats.heardVoice && state.speechStats.peakRms >= 0.011);

    if (!hasSpeech) {
      return { hasSpeech: false, blob: rawBlob };
    }

    const padSamples = Math.floor(sr * 0.12);
    const startSample = firstSpeechFrame > 14
      ? Math.max(0, firstSpeechFrame * frameSize - padSamples)
      : 0;
    const endSample = (totalFrames - 1 - lastSpeechFrame) > 16
      ? Math.min(ch.length, (lastSpeechFrame + 1) * frameSize + padSamples)
      : ch.length;

    const finalSlice = (endSample - startSample > sr * 0.14)
      ? ch.subarray(startSample, endSample)
      : ch;

    const { samples: dsSamples, sampleRate: dsRate } = downsampleMono(finalSlice, sr, 16000);
    const wavBlob = encodeMonoWav(dsSamples, dsRate);
    return { hasSpeech: true, blob: wavBlob };
  } catch {
    const fallbackOk = state.speechStats.measured
      ? state.speechStats.heardVoice && state.speechStats.peakRms >= 0.011
      : rawBlob.size >= 450;
    return { hasSpeech: fallbackOk, blob: rawBlob };
  }
}

// ---------------------------------------------------------
// Strict Browser Speech Recognition (for Hybrid / Nhanh)
// ---------------------------------------------------------
const SpeechRecognitionCls = window.SpeechRecognition || window.webkitSpeechRecognition || null;

const CONTRACTIONS = [
  [/\bi'm\b/g, "i am"],
  [/\byou've\b/g, "you have"],
  [/\byou're\b/g, "you are"],
  [/\bwe're\b/g, "we are"],
  [/\bwe'll\b/g, "we will"],
  [/\bthey're\b/g, "they are"],
  [/\bshe's\b/g, "she is"],
  [/\bhe's\b/g, "he is"],
  [/\bit's\b/g, "it is"],
  [/\bdon't\b/g, "do not"],
  [/\bcan't\b/g, "cannot"],
  [/\bwon't\b/g, "will not"],
  [/\bdoesn't\b/g, "does not"],
];

export function normalizeForMatch(str) {
  let s = String(str || "").toLowerCase().replace(/[\u2018\u2019]/g, "'");
  CONTRACTIONS.forEach(([re, rep]) => { s = s.replace(re, rep); });
  return s
    .replace(/-/g, " ")
    .replace(/[^a-z0-9\s]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function lcsLength(a, b) {
  const m = a.length, n = b.length;
  const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      dp[i][j] = a[i - 1] === b[j - 1]
        ? dp[i - 1][j - 1] + 1
        : Math.max(dp[i - 1][j], dp[i][j - 1]);
    }
  }
  return dp[m][n];
}

function matchBrowserTranscript(alternatives, target) {
  if (target.isIsolatedPhoneme) {
    return { matched: false, heard: alternatives[0]?.transcript || "", confidence: 0, ratio: 0 };
  }

  const alt = alternatives[0];
  if (!alt) return { matched: false, heard: "", confidence: 0, ratio: 0 };

  const hasRawConf = typeof alt.confidence === "number" && alt.confidence > 0;
  const conf = hasRawConf ? alt.confidence : 0.9;
  const confPass = !hasRawConf || conf >= 0.82;

  if (!target.isPhrase) {
    const targetNorm = normalizeForMatch(target.text);
    const validSet = new Set([targetNorm, ...(target.homophones || []).map(normalizeForMatch)]);
    const transcript = normalizeForMatch(alt.transcript);
    if (validSet.has(transcript) && confPass) {
      return { matched: true, heard: alt.transcript, confidence: conf, ratio: 1 };
    }
    return { matched: false, heard: alt.transcript || "", confidence: conf, ratio: 0 };
  }

  const targetTokens = normalizeForMatch(target.text).split(" ").filter(Boolean);
  const heardTokens = normalizeForMatch(alt.transcript).split(" ").filter(Boolean);
  if (!heardTokens.length || !targetTokens.length) {
    return { matched: false, heard: alt.transcript || "", confidence: 0, ratio: 0 };
  }
  const common = lcsLength(targetTokens, heardTokens);
  const denom = Math.max(targetTokens.length, heardTokens.length);
  const ratio = common / denom;
  if (ratio === 1 && confPass) {
    return { matched: true, heard: alt.transcript, confidence: conf, ratio };
  }
  return { matched: false, heard: alt.transcript || "", confidence: conf, ratio };
}

// ---------------------------------------------------------
// Azure Speech Pronunciation Grading (Cloudflare /api/grade)
// ---------------------------------------------------------
function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const res = String(reader.result || "");
      const idx = res.indexOf(",");
      resolve(idx >= 0 ? res.slice(idx + 1) : res);
    };
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

async function callCloudflareApi(payload) {
  const res = await fetch("/api/grade", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const ct = res.headers.get("content-type") || "";
  if (!ct.includes("application/json")) {
    throw new Error("Endpoint /api/grade không trả về JSON.");
  }
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || `Lỗi Cloudflare API (${res.status})`);
  }
  return { ...data, via: data.modelUsed || "Azure Speech" };
}

export async function gradeWithAI(blob, target) {
  if (state.gradingInFlight) return;
  state.gradingInFlight = true;
  const t0 = performance.now();
  appHooks.showResult(
    "neutral",
    "⏳ Đang phân tích sóng âm...",
    "Azure + Gemini",
    "Đang chấm từng âm vị IPA & kiểm tra độ tự nhiên..."
  );

  try {
    const audioBase64 = await blobToBase64(blob);
    const payload = {
      text: target.text,
      word: target.text,
      targetWord: target.targetWord,
      ipa: target.ipa,
      targetPhoneme: target.phoneme.ipa,
      homophones: target.homophones || [],
      isIsolatedPhoneme: target.isIsolatedPhoneme,
      isPhrase: target.isPhrase,
      mimeType: "audio/wav",
      audioBase64,
    };

    const result = await callCloudflareApi(payload);
    const elapsed = ((performance.now() - t0) / 1000).toFixed(1);
    const heardLine = result.heard ? `AI nghe thành: <strong>"${escapeHtml(result.heard)}"</strong> • ` : "";

    const wordRows = [];
    if (Array.isArray(result.phonemes) && result.phonemes.length > 0) {
      const wordGroups = [];
      for (const ph of result.phonemes) {
        const wLabel = String(ph.word || "").trim();
        const lastGrp = wordGroups[wordGroups.length - 1];
        if (lastGrp && lastGrp.word === wLabel) {
          lastGrp.items.push(ph);
        } else {
          wordGroups.push({ word: wLabel, items: [ph] });
        }
      }

      wordGroups.forEach((grp) => {
        const chips = grp.items
          .map((ph) => {
            const color = ph.heardAs
              ? "#f87171"
              : ph.score >= 80 ? "#4ade80" : ph.score >= 60 ? "#facc15" : "#f87171";
            const border = ph.heardAs
              ? "rgba(239,68,68,0.55)"
              : ph.score >= 80 ? "rgba(34,197,94,0.4)" : ph.score >= 60 ? "rgba(250,204,21,0.4)" : "rgba(239,68,68,0.4)";
            const subTag = ph.heardAs ? `→/${escapeHtml(ph.heardAs)}/` : "";
            return `<span style="display:inline-block;padding:1px 6px;margin:1px 3px 1px 0;border-radius:6px;font-size:0.75rem;font-weight:700;background:rgba(15,23,42,0.85);border:1px solid ${border};color:${color};">/${escapeHtml(ph.phoneme)}/ ${ph.score}${subTag}</span>`;
          })
          .join("");

        const wordPrefix = grp.word
          ? `<span style="display:inline-block;min-width:44px;font-weight:700;color:#e2e8f0;margin-right:4px;">${escapeHtml(grp.word)}:</span>`
          : "";
        wordRows.push(`<div style="margin:2px 0;line-height:1.55;">${wordPrefix}${chips}</div>`);
      });
    }

    const metaTags = [];
    if (result.stressInfo && result.stressInfo.checked) {
      const sOk = result.stressInfo.ok;
      const sColor = sOk ? "#38bdf8" : "#f87171";
      const sBorder = sOk ? "rgba(56,189,248,0.45)" : "rgba(239,68,68,0.5)";
      const sLabel = sOk
        ? `Trọng âm: Đúng (tiết ${result.stressInfo.expectedSyllable}) ✓`
        : `Trọng âm: Lệch sang tiết ${result.stressInfo.detectedSyllable} ✗`;
      metaTags.push(
        `<span style="display:inline-block;padding:1px 7px;margin:2px 4px 2px 0;border-radius:6px;font-size:0.74rem;font-weight:700;background:rgba(15,23,42,0.85);border:1px solid ${sBorder};color:${sColor};">${sLabel}</span>`
      );
    }
    if (typeof result.prosodyScore === "number") {
      const pScore = result.prosodyScore;
      const pColor = pScore >= 80 ? "#4ade80" : pScore >= 65 ? "#facc15" : "#f87171";
      const pBorder = pScore >= 80 ? "rgba(34,197,94,0.4)" : pScore >= 65 ? "rgba(250,204,21,0.4)" : "rgba(239,68,68,0.4)";
      metaTags.push(
        `<span style="display:inline-block;padding:1px 7px;margin:2px 4px 2px 0;border-radius:6px;font-size:0.74rem;font-weight:700;background:rgba(15,23,42,0.85);border:1px solid ${pBorder};color:${pColor};">Ngữ điệu: ${pScore}</span>`
      );
    }
    if (typeof result.naturalnessScore === "number") {
      const nScore = result.naturalnessScore;
      const nColor = nScore >= 80 ? "#38bdf8" : nScore >= 68 ? "#facc15" : "#f87171";
      const nBorder = nScore >= 80 ? "rgba(56,189,248,0.45)" : nScore >= 68 ? "rgba(250,204,21,0.4)" : "rgba(239,68,68,0.45)";
      metaTags.push(
        `<span style="display:inline-block;padding:1px 7px;margin:2px 4px 2px 0;border-radius:6px;font-size:0.74rem;font-weight:700;background:rgba(15,23,42,0.85);border:1px solid ${nBorder};color:${nColor};">Tự nhiên: ${nScore}</span>`
      );
    }

    const phonemeHtml = wordRows.length ? `<div style="margin:6px 0 3px;">${wordRows.join("")}</div>` : "";
    const metaHtml = metaTags.length ? `<div style="margin:2px 0 4px;">${metaTags.join("")}</div>` : "";
    const sourceTag = escapeHtml(result.via || result.modelUsed || "Azure + Gemini");
    const bodyHtml = `${heardLine}Điểm: <strong>${result.score}/100</strong>${phonemeHtml}${metaHtml}<div style="margin-top:4px;">${escapeHtml(result.tip)}</div>`;

    if (result.ok) {
      const isGold = result.score >= 90;
      const crop = getCropForPhoneme(target.phoneme.id);
      appHooks.markMastered(target.phoneme.id, true, { score: result.score, withFx: true });
      if (target.isPhrase) {
        appHooks.markPhrasePassed(target.text);
      }
      const title = isGold
        ? `⭐ Thu hoạch Sao Vàng! ${crop} (${result.score}/100)`
        : `✅ Thu hoạch ${crop}! (${result.score}/100)`;
      appHooks.showResult(
        isGold ? "gold" : "pass",
        title,
        `${sourceTag} • ${elapsed}s`,
        bodyHtml,
        false
      );
    } else {
      triggerWeedFailFx();
      appHooks.showResult("fail", `❌ Chưa đạt (${result.score}/100)`, `${sourceTag} • ${elapsed}s`, bodyHtml, false);
    }
  } catch (err) {
    triggerWeedFailFx();
    appHooks.showResult("error", "⚠️ Không chấm được bằng AI", "Lỗi kết nối", escapeHtml(err.message), false);
  } finally {
    state.gradingInFlight = false;
  }
}

// ---------------------------------------------------------
// Record & Grade Controller
// ---------------------------------------------------------
function cleanupSpeechRec() {
  if (state.browserStopTimer) {
    clearTimeout(state.browserStopTimer);
    state.browserStopTimer = null;
  }
  if (state.speechRec) {
    const oldRec = state.speechRec;
    state.speechRec = null;
    try {
      oldRec.onresult = null;
      oldRec.onerror = null;
      oldRec.onend = null;
      oldRec.onaudiostart = null;
      oldRec.onspeechstart = null;
      oldRec.abort();
    } catch {}
  }
}

function describeSpeechError(errCode) {
  switch (errCode) {
    case "not-allowed":
    case "service-not-allowed":
      return {
        title: "⚠️ Trình duyệt chặn nhận diện giọng nói",
        badge: `Web Speech • ${errCode}`,
        body: "Hãy cấp quyền <strong>Micro</strong> (và bật <strong>Dictation / Đọc chính tả</strong> nếu dùng Safari trên Mac/iPhone), hoặc chuyển sang <strong>Hybrid / Chấm AI</strong>.",
      };
    case "network":
      return {
        title: "⚠️ Trình duyệt không kết nối được máy chủ nhận diện giọng nói",
        badge: "Web Speech • network",
        body: "Trình duyệt hiện tại (như Brave/Arc hoặc mạng chặn Web Speech) không chạy được chế độ <strong>Nhanh</strong>. Hãy chuyển sang <strong>Chấm AI</strong> hoặc <strong>Hybrid</strong>.",
      };
    case "audio-capture":
      return {
        title: "⚠️ Không truy cập được Micro",
        badge: "Web Speech • audio-capture",
        body: "Micro đang bận hoặc chưa sẵn sàng. Hãy đóng ứng dụng khác dùng mic rồi thử lại.",
      };
    case "language-not-supported":
      return {
        title: "⚠️ Trình duyệt chưa hỗ trợ giọng en-US",
        badge: "Web Speech",
        body: "Hãy chuyển sang <strong>Chấm AI</strong> để chấm trực tiếp bằng Azure Speech.",
      };
    default:
      return null;
  }
}

function launchSpeechRecognition(target, effectiveMode, sessionId, allowRetry = true) {
  cleanupSpeechRec();
  const startedAt = performance.now();
  let gotSpeechEvent = false;
  let latestError = null;

  try {
    const rec = new SpeechRecognitionCls();
    rec.lang = "en-US";
    rec.interimResults = true;
    rec.maxAlternatives = 3;
    rec.continuous = false;
    state.speechRec = rec;

    rec.onaudiostart = () => {
      if (sessionId !== state.recSessionId || !state.isRecording) return;
      if (effectiveMode === "browser") {
        $("meterLabel").textContent = "Đang nghe — hãy đọc rõ...";
        $("meterBar").style.width = "32%";
      }
    };

    rec.onspeechstart = () => {
      if (sessionId !== state.recSessionId || !state.isRecording) return;
      gotSpeechEvent = true;
      if (effectiveMode === "browser") {
        $("meterLabel").textContent = "Đang thu giọng đọc...";
        $("meterBar").style.width = "72%";
      }
    };

    rec.onresult = (event) => {
      if (sessionId !== state.recSessionId) return;
      gotSpeechEvent = true;

      let finalTranscript = "";
      let finalConf = 0;
      let interimTranscript = "";
      let lastAlts = [];

      for (let i = 0; i < event.results.length; i++) {
        const res = event.results[i];
        const first = res?.[0];
        if (!first) continue;
        if (res.isFinal) {
          finalTranscript += (finalTranscript ? " " : "") + first.transcript;
          if (typeof first.confidence === "number" && first.confidence > 0) {
            finalConf = first.confidence;
          }
        } else {
          interimTranscript += (interimTranscript ? " " : "") + first.transcript;
        }
        if (i === event.results.length - 1) {
          lastAlts = Array.from(res);
        }
      }

      if (interimTranscript.trim()) {
        state.speechInterimResult = matchBrowserTranscript(
          [{ transcript: interimTranscript.trim(), confidence: 0 }],
          target
        );
        if (effectiveMode === "browser" && state.isRecording) {
          $("meterLabel").textContent = `Đang nghe: "${interimTranscript.trim()}"`;
          $("meterBar").style.width = "88%";
        }
      }

      if (finalTranscript.trim()) {
        const alts = event.results.length === 1 && lastAlts.length
          ? lastAlts
          : [{ transcript: finalTranscript.trim(), confidence: finalConf }];
        state.speechResult = matchBrowserTranscript(alts, target);
        if (effectiveMode === "browser" && state.isRecording) {
          stopRecording();
        } else if (effectiveMode === "hybrid" && state.isRecording && state.speechResult.matched) {
          setTimeout(() => {
            if (sessionId === state.recSessionId && state.isRecording) stopRecording();
          }, 160);
        }
      }
    };

    rec.onerror = (event) => {
      if (sessionId !== state.recSessionId) return;
      latestError = event?.error || "unknown";
      state.speechError = latestError;
    };

    rec.onend = () => {
      if (sessionId !== state.recSessionId) return;
      const elapsed = performance.now() - startedAt;

      if (
        effectiveMode === "browser" &&
        allowRetry &&
        state.isRecording &&
        elapsed < 350 &&
        !gotSpeechEvent &&
        !state.speechResult &&
        !state.speechInterimResult &&
        (!latestError || latestError === "aborted" || latestError === "no-speech")
      ) {
        state.speechError = null;
        setTimeout(() => {
          if (sessionId === state.recSessionId && state.isRecording) {
            launchSpeechRecognition(target, effectiveMode, sessionId, false);
          }
        }, 140);
        return;
      }

      state.speechEnded = true;
      if (effectiveMode === "browser") {
        finalizeBrowserOnly(target, sessionId);
      }
    };

    rec.start();
  } catch (err) {
    state.speechError = err?.name || "start-failed";
    state.speechEnded = true;
    if (effectiveMode === "browser") {
      finalizeBrowserOnly(target, sessionId);
    }
  }
}

export async function startRecording() {
  if (state.isRecording || state.gradingInFlight || state.isHarvestReturning) return;
  if ("speechSynthesis" in window) {
    try { speechSynthesis.cancel(); } catch {}
  }

  const target = appHooks.getCurrentTarget();
  if (!target) return;
  const sessionId = ++state.recSessionId;
  state.lastRecordedTarget = target;
  state.speechResult = null;
  state.speechInterimResult = null;
  state.speechError = null;
  state.speechEnded = false;
  state.audioChunks = [];
  resetSpeechStats();
  cleanupSpeechRec();

  const isIOS = /iP(hone|ad|od)/i.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const effectiveMode = target.isIsolatedPhoneme
    ? "ai"
    : (state.mode === "hybrid" && isIOS ? "ai" : state.mode);
  const useBrowser = (effectiveMode === "browser" || effectiveMode === "hybrid") && Boolean(SpeechRecognitionCls);
  const useRecorder = effectiveMode === "ai" || effectiveMode === "hybrid" || !SpeechRecognitionCls;

  if (effectiveMode === "browser" && !SpeechRecognitionCls) {
    appHooks.showResult("error", "⚠️ Trình duyệt không hỗ trợ chế độ Nhanh", "Web Speech", "Hãy chuyển sang <strong>Hybrid</strong> hoặc <strong>Chấm AI</strong>.");
    return;
  }

  if (effectiveMode === "browser") {
    state.isRecording = true;
    updateRecordButton(true);
    appHooks.clearResult();
    $("meterLabel").textContent = "Đang khởi động nhận diện nhanh...";
    launchSpeechRecognition(target, effectiveMode, sessionId, true);
    return;
  }

  let stream = null;
  if (useRecorder) {
    try { stream = await acquireFreshStream(); }
    catch {
      appHooks.showResult("error", "⚠️ Chưa cấp quyền Micro", "Micro", "Hãy cho phép trình duyệt dùng micro.");
      return;
    }
  }

  if (sessionId !== state.recSessionId) {
    releaseActiveStream();
    return;
  }

  state.isRecording = true;
  updateRecordButton(true);
  appHooks.clearResult();
  $("meterLabel").textContent = target.isIsolatedPhoneme && state.mode !== "ai"
    ? "Âm đơn dùng Azure soi âm vị — hãy đọc..."
    : "Đang thu — hãy đọc tự nhiên...";

  if (useRecorder && stream) {
    const mime = pickSupportedMime();
    state.audioMimeType = mime || "audio/webm";
    const options = { audioBitsPerSecond: 48000 };
    if (mime) options.mimeType = mime;

    const recorder = new MediaRecorder(stream, options);
    state.mediaRecorder = recorder;
    recorder.ondataavailable = (e) => { if (e.data && e.data.size > 0) state.audioChunks.push(e.data); };
    recorder.onstop = () => {
      releaseActiveStream();
      handleRecordingFinished(target, effectiveMode, sessionId);
    };
    recorder.start(100);

    startVadMonitor(stream, target.silenceMs, () => {
      if (state.isRecording && sessionId === state.recSessionId) stopRecording();
    });
  }

  if (useBrowser) {
    launchSpeechRecognition(target, effectiveMode, sessionId, false);
  }
}

export function stopRecording() {
  if (!state.isRecording) return;
  const sessionId = state.recSessionId;
  state.isRecording = false;
  updateRecordButton(false);
  if (state.vadRaf) cancelAnimationFrame(state.vadRaf);
  $("meterBar").style.width = "0%";
  $("meterLabel").textContent = "Đang xử lý...";

  if (state.speechRec) {
    try { state.speechRec.stop(); } catch {}
  }

  if (state.mediaRecorder && state.mediaRecorder.state !== "inactive") {
    state.mediaRecorder.stop();
  } else {
    releaseActiveStream();
    const target = state.lastRecordedTarget || appHooks.getCurrentTarget();
    if (state.browserStopTimer) clearTimeout(state.browserStopTimer);
    state.browserStopTimer = setTimeout(() => {
      finalizeBrowserOnly(target, sessionId);
    }, 1400);
  }
}

function finalizeBrowserOnly(target, sessionId = state.recSessionId) {
  if (sessionId !== state.recSessionId) return;
  if (state.browserFinalizedSessionId === sessionId) return;
  state.browserFinalizedSessionId = sessionId;

  if (state.browserStopTimer) {
    clearTimeout(state.browserStopTimer);
    state.browserStopTimer = null;
  }
  state.isRecording = false;
  updateRecordButton(false);
  releaseActiveStream();
  $("meterBar").style.width = "0%";
  $("meterLabel").textContent = "Bấm micro để đọc";

  const sr = (state.speechResult && state.speechResult.heard)
    ? state.speechResult
    : state.speechInterimResult;

  if (!sr || !sr.heard || !sr.heard.trim()) {
    triggerWeedFailFx();
    const errInfo = describeSpeechError(state.speechError);
    if (errInfo) {
      appHooks.showResult("error", errInfo.title, errInfo.badge, errInfo.body, false);
    } else {
      appHooks.showResult(
        "fail",
        "🔇 Chưa nghe thấy giọng đọc",
        "Trình duyệt • Im lặng",
        "Chưa nghe thấy giọng đọc. Hãy nói rõ gần micro rồi thử lại (hoặc chuyển sang <strong>Hybrid</strong>)."
      );
    }
    return;
  }

  if (sr.matched) {
    const crop = getCropForPhoneme(target.phoneme.id);
    appHooks.markMastered(target.phoneme.id, true, { withFx: true });
    if (target.isPhrase) appHooks.markPhrasePassed(target.text);
    const pct = Math.round((sr.confidence || 0.9) * 100);
    appHooks.showResult(
      "pass",
      `✅ Thu hoạch ${crop}! ("${escapeHtml(sr.heard)}")`,
      `Trình duyệt • ${pct}%`,
      `Khớp <strong>${escapeHtml(target.text)}</strong>.`,
      false
    );
  } else {
    triggerWeedFailFx();
    appHooks.showResult(
      "fail",
      `❌ Chưa khớp "${escapeHtml(target.text)}"`,
      "Trình duyệt",
      `Máy nghe thành <strong>"${escapeHtml(sr.heard)}"</strong>. Hãy thử lại hoặc chuyển sang <strong>Hybrid / Chấm AI</strong>.`
    );
  }
}

async function handleRecordingFinished(target, effectiveMode, sessionId = state.recSessionId) {
  if (sessionId !== state.recSessionId) return;
  $("meterLabel").textContent = "Bấm micro để đọc";
  const rawBlob = new Blob(state.audioChunks, { type: state.audioMimeType || "audio/webm" });

  const { hasSpeech, blob: cleanBlob } = await analyzeAndTrimAudio(rawBlob);

  if (state.lastBlobUrl) URL.revokeObjectURL(state.lastBlobUrl);
  state.lastBlob = cleanBlob;
  state.lastBlobUrl = URL.createObjectURL(cleanBlob);

  const audioEl = $("audioPlayback");
  audioEl.src = state.lastBlobUrl;
  audioEl.style.display = "inline-block";

  if (!hasSpeech) {
    cleanupSpeechRec();
    triggerWeedFailFx();
    appHooks.showResult(
      "fail",
      "🔇 Chưa nghe thấy giọng đọc",
      "Micro • Im lặng",
      "Chưa nghe thấy giọng đọc. Hãy đọc rõ gần micro rồi thử lại."
    );
    return;
  }

  if (effectiveMode === "ai") {
    cleanupSpeechRec();
    await gradeWithAI(cleanBlob, target);
    return;
  }

  if (!state.speechResult && !state.speechEnded && SpeechRecognitionCls) {
    const waitMax = target.isPhrase ? 500 : 380;
    const tStart = performance.now();
    while (!state.speechResult && !state.speechEnded && performance.now() - tStart < waitMax) {
      await new Promise((r) => setTimeout(r, 50));
    }
  }
  cleanupSpeechRec();

  const sr = (state.speechResult && state.speechResult.heard)
    ? state.speechResult
    : state.speechInterimResult;

  if (sr && sr.matched) {
    const crop = getCropForPhoneme(target.phoneme.id);
    appHooks.markMastered(target.phoneme.id, true, { withFx: true });
    if (target.isPhrase) appHooks.markPhrasePassed(target.text);
    const pct = Math.round((sr.confidence || 0.9) * 100);
    appHooks.showResult(
      "pass",
      `✅ Thu hoạch ${crop}! ("${escapeHtml(sr.heard)}")`,
      `Hybrid • ${pct}%`,
      `Khớp nhanh <strong>${escapeHtml(target.text)}</strong>. Bấm <strong>Nhờ AI soi kỹ</strong> để săn ⭐ Sao Vàng (≥90 điểm).`,
      true
    );
  } else {
    await gradeWithAI(cleanBlob, target);
  }
}

export function updateRecordButton(recording) {
  const btn = $("recordBtn");
  const target = appHooks.getCurrentTarget();
  if (!target) return;
  btn.classList.toggle("recording", recording);
  btn.classList.toggle("phrase-mode", target.isPhrase && !recording);
  $("recordIcon").textContent = recording ? "⏹️" : "🎤";
  if (recording) {
    $("recordLabel").textContent = "Đang thu... (Bấm dừng)";
  } else if (target.isIsolatedPhoneme) {
    $("recordLabel").textContent = `Đọc âm: ${target.text}`;
  } else if (target.isPhrase) {
    const shortText = target.text.length > 30 ? target.text.slice(0, 29) + "…" : target.text;
    $("recordLabel").textContent = `Đọc câu: "${shortText}"`;
  } else {
    $("recordLabel").textContent = `Đọc từ: "${target.text}"`;
  }
}