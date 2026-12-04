// Cloudflare Pages Function: /api/grade
// Parallel Architecture:
// 1. Azure Speech (Scripted + NBestPhonemeCount: 5 + Acoustic Word Stress dB/F0 + ProsodyScore)
// 2. Gemini Audio Auditor (True STT "heard", word-match verification, per-phoneme proportional multipliers)

const JSON_HEADERS = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store",
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

const AZURE_TIMEOUT_MS = 8500;
const GEMINI_TIMEOUT_MS = 6500;
const DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite";

const AZURE_DISPLAY_MAP = {
  "i": "iː",
  "u": "uː",
  "ɑ": "ɑː",
  "ɔ": "ɔː",
  "ɝ": "ɜːr",
  "ɜ": "ɜː",
  "ɚ": "ər",
  "g": "ɡ",
  "ɡ": "ɡ",
  "ɹ": "r",
  "ʊɹ": "ʊr",
  "ɪɹ": "ɪr",
  "ɛɹ": "ɛr",
  "eɹ": "ɛr",
  "ɑɹ": "ɑːr",
  "ɔɹ": "ɔːr",
  "t͡ʃ": "tʃ",
  "d͡ʒ": "dʒ",
};

const VOWEL_NUCLEI_SET = new Set([
  "iː", "i", "ɪ", "uː", "u", "ʊ", "e", "ɛ", "ə", "ər", "ɜːr", "ɜː",
  "ɔː", "ɔːr", "æ", "ʌ", "ɑː", "ɑːr", "ɒ",
  "eɪ", "aɪ", "ɔɪ", "oʊ", "əʊ", "aʊ", "ɪr", "ɛr", "ʊr", "ɪə", "eə", "ʊə",
]);

const ACCEPTABLE_VARIANTS = {
  "t": new Set(["d", "ɾ"]),
  "ɪ": new Set(["ɛ", "ə", "iː"]),
  "ɛ": new Set(["ɪ", "ə", "e"]),
  "e": new Set(["ɛ", "ɪ", "ə"]),
  "ə": new Set(["ʌ", "ɪ", "ɛ", "ʊ", "ər", "ɑː", "ɔː"]),
  "ʌ": new Set(["ə", "ɑː"]),
  "ɑː": new Set(["ɔː", "ɒ", "ʌ", "ɑːr"]),
  "ɔː": new Set(["ɑː", "ɒ", "ɔːr"]),
  "ɒ": new Set(["ɑː", "ɔː"]),
  "ɜːr": new Set(["ər", "r", "ɜː"]),
  "ər": new Set(["ɜːr", "ə", "r"]),
  "ɪr": new Set(["ɪ", "iː", "ɛr"]),
  "ɛr": new Set(["ɛ", "ɪr"]),
  "ʊr": new Set(["ʊ", "ɔːr", "ɜːr"]),
  "r": new Set(["ər", "ɜːr"]),
};

const PHONEME_TIPS = {
  "iː": "Âm /iː/ dài: kéo khóe miệng sang hai bên như đang cười, căng lưỡi và ngân dài hơi hơn âm 'i' tiếng Việt.",
  "ɪ": "Âm /ɪ/ ngắn: thả lỏng môi và lưỡi, phát âm ngắn gọn dứt khoát giữa 'i' và 'ê', không kéo dài.",
  "uː": "Âm /uː/ dài: chu tròn môi nhỏ về phía trước, đẩy cuống lưỡi lên cao và ngân dài hơi.",
  "ʊ": "Âm /ʊ/ ngắn: thả lỏng môi (không chu chặt), đẩy nhẹ hơi ngắn gọn giữa 'u' và 'ư'.",
  "e": "Âm /e/: mở miệng vừa phải tự nhiên, phát âm gọn như 'e' nhưng dứt khoát.",
  "ɛ": "Âm /ɛ/: mở miệng tự nhiên, hạ nhẹ hàm dưới, phát âm ngắn gọn.",
  "ə": "Âm /ə/ (schwa): thả lỏng hoàn toàn môi và lưỡi, đọc thật nhẹ và lướt nhanh ở âm tiết không nhấn trọng âm.",
  "ər": "Âm /ər/: thả lỏng hàm, cong nhẹ đầu lưỡi về phía sau ở âm tiết không nhấn.",
  "ɜːr": "Âm /ɜːr/: hơi chu nhẹ môi, cong đầu lưỡi về phía sau (không chạm vòm miệng) và ngân dài.",
  "ɜː": "Âm /ɜːr/: hơi chu nhẹ môi, cong đầu lưỡi về phía sau (không chạm vòm miệng) và ngân dài.",
  "ɔː": "Âm /ɔː/ dài: tròn môi và hạ hàm dưới, phát âm sâu từ cuống họng và ngân dài hơn 'o' Việt.",
  "ɔːr": "Âm /ɔːr/: tròn môi sâu từ cuống họng rồi cuộn nhẹ đầu lưỡi về sau sang /r/.",
  "æ": "Âm /æ/: mở rộng miệng cả chiều ngang lẫn chiều dọc, hạ thấp hàm dưới, phát âm lai giữa 'a' và 'e'.",
  "ʌ": "Âm /ʌ/: mở miệng tự nhiên, bật hơi ngắn và dứt khoát từ giữa khoang miệng (gần như 'ă' ngắn).",
  "ɑː": "Âm /ɑː/ dài: mở rộng khẩu hình theo chiều dọc, hạ thấp lưỡi và kéo dài âm 'a' sâu trong họng.",
  "ɑːr": "Âm /ɑːr/: mở rộng miệng sâu ở /ɑː/ rồi cuộn cong nhẹ đầu lưỡi về sau sang /r/.",
  "ɒ": "Âm /ɒ/ ngắn: tròn môi nhẹ, hạ hàm dưới và bật âm 'o' ngắn dứt khoát.",
  "eɪ": "Âm đôi /eɪ/: bắt đầu bằng /e/ rồi lướt nhanh sang /ɪ/ (nâng nhẹ hàm), tránh đọc thành 'ê' phẳng.",
  "aɪ": "Âm đôi /aɪ/: mở rộng miệng ở /a/ rồi khép dần về /ɪ/, đọc liền mạch hai khẩu hình.",
  "ɔɪ": "Âm đôi /ɔɪ/: tròn môi ở /ɔ/ rồi kéo khóe miệng sang ngang về /ɪ/.",
  "oʊ": "Âm đôi /oʊ/: bắt đầu từ giữa khoang miệng rồi thu tròn môi nhỏ lại về /ʊ/, không đọc thành 'ô' cứng.",
  "əʊ": "Âm đôi /oʊ/: bắt đầu từ giữa khoang miệng rồi thu tròn môi nhỏ lại về /ʊ/, không đọc thành 'ô' cứng.",
  "aʊ": "Âm đôi /aʊ/: mở rộng miệng ở /a/ rồi thu tròn môi dần về /ʊ/.",
  "ɪr": "Âm /ɪr/: đọc /ɪ/ ngắn rồi cuộn nhẹ đầu lưỡi về sau sang /r/.",
  "ɛr": "Âm /ɛr/: mở miệng ở /ɛ/ rồi cuộn nhẹ đầu lưỡi về sau sang /r/.",
  "ʊr": "Âm /ʊr/: chu nhẹ môi ở /ʊ/ rồi kéo cong nhẹ đầu lưỡi về sau sang /r/.",
  "p": "Âm /p/: mím chặt hai môi, nén hơi rồi bật mạnh luồng gió ra ngoài (không rung cổ họng, không thêm 'ờ').",
  "b": "Âm /b/: mím môi và bật âm có rung dây thanh quản.",
  "t": "Âm /t/: đặt đầu lưỡi chạm chân răng trên, bật luồng gió mạnh và sắc gọn, không đọc thành 'tờ'.",
  "d": "Âm /d/: đặt đầu lưỡi chạm chân răng trên, bật âm có rung cổ họng.",
  "k": "Âm /k/: nâng cuống lưỡi chạm vòm mềm và bật mạnh luồng hơi ra ngoài (không thêm 'ờ' ở đuôi).",
  "ɡ": "Âm /ɡ/: nâng cuống lưỡi chạm vòm mềm và bật âm có rung cổ họng.",
  "f": "Âm /f/: đặt nhẹ răng cửa trên chạm môi dưới, thổi luồng gió đều ra ngoài (không bặm hai môi như 'ph').",
  "v": "Âm /v/: đặt nhẹ răng cửa trên chạm môi dưới và rung dây thanh quản rõ ràng.",
  "θ": "Âm /θ/ (th vô thanh): đưa nhẹ đầu lưỡi ra giữa hai hàm răng và thổi gió đều, không đọc thành 'thờ' hay 's'.",
  "ð": "Âm /ð/ (th hữu thanh): đặt nhẹ đầu lưỡi giữa hai hàm răng và rung cổ họng (không đọc thành 'dờ').",
  "s": "Âm /s/: khép nhẹ hai hàm răng, đẩy luồng gió xì sắc gọn qua kẽ răng (không rung cổ họng).",
  "z": "Âm /z/: giữ khẩu hình giống /s/ nhưng phải rung rõ dây thanh quản tạo tiếng vo ve.",
  "ʃ": "Âm /ʃ/ (sh): chu tròn môi hướng về trước, nâng mặt lưỡi và thổi luồng gió dày.",
  "ʒ": "Âm /ʒ/: chu tròn môi giống /ʃ/ nhưng rung mạnh dây thanh quản.",
  "tʃ": "Âm /tʃ/ (ch): chu môi nhẹ, đặt đầu lưỡi chạm lợi trên chặn hơi rồi bật mạnh luồng gió ra.",
  "dʒ": "Âm /dʒ/ (j): giữ khẩu hình giống /tʃ/ nhưng bật âm kèm rung dây thanh quản.",
  "r": "Âm /r/: hơi chu môi, uốn cong đầu lưỡi về phía sau (tuyệt đối không để đầu lưỡi chạm vòm miệng).",
  "l": "Âm /l/: chạm chắc đầu lưỡi lên chân răng hàm trên; nếu đứng cuối từ phải giữ đầu lưỡi chạm lợi, tránh nuốt thành 'u/o'.",
  "w": "Âm /w/: chu tròn môi nhỏ như huýt sáo rồi mở nhanh sang nguyên âm kế tiếp.",
  "j": "Âm /j/ (y): nâng phần giữa lưỡi sát vòm cứng và lướt nhanh sang nguyên âm sau.",
  "ŋ": "Âm /ŋ/ (ng): nâng cuống lưỡi chạm vòm mềm và đẩy âm thoát qua đường mũi.",
  "h": "Âm /h/: mở miệng tự nhiên, đẩy nhẹ một luồng hơi ấm từ cổ họng ra ngoài.",
};

const IPA_EQUIVALENTS = {
  "iː": ["iː", "i"],
  "ɪ": ["ɪ", "i"],
  "uː": ["uː", "u"],
  "ʊ": ["ʊ", "u"],
  "ɛ": ["ɛ", "e"],
  "e": ["e", "ɛ"],
  "ə": ["ə", "ər", "ʌ"],
  "ɜːr": ["ɜːr", "ɜː", "ər"],
  "ɔː": ["ɔː", "ɔːr", "ɔ"],
  "æ": ["æ", "a"],
  "ʌ": ["ʌ", "ə"],
  "ɑː": ["ɑː", "ɑːr", "ɑ", "a"],
  "ɒ": ["ɒ", "ɑː", "ɔː", "o"],
  "eɪ": ["eɪ", "e"],
  "aɪ": ["aɪ"],
  "ɔɪ": ["ɔɪ"],
  "oʊ": ["oʊ", "əʊ", "o"],
  "aʊ": ["aʊ"],
  "ɪr": ["ɪr", "ɪə"],
  "ɛr": ["ɛr", "er", "eə"],
  "ʊr": ["ʊr", "ʊə"],
  "ɡ": ["ɡ", "g"],
  "r": ["r", "ɜːr", "ər", "ɪr", "ɛr", "ʊr", "ɑːr", "ɔːr"],
  "tʃ": ["tʃ"],
  "dʒ": ["dʒ"],
  "j": ["j", "y"],
  "θ": ["θ"],
  "ð": ["ð"],
  "ʃ": ["ʃ"],
  "ʒ": ["ʒ"],
  "ŋ": ["ŋ"],
};

function cleanIpa(sym) {
  return String(sym || "").replace(/^\/+|\/+$/g, "").replace(/\u0361/g, "").trim();
}

function cleanWord(str) {
  return String(str || "")
    .toLowerCase()
    .replace(/[^a-z0-9']/g, "")
    .trim();
}

function normalizeAzureDisplayIpa(sym) {
  const raw = cleanIpa(sym);
  if (!raw) return "";
  if (AZURE_DISPLAY_MAP[raw]) return AZURE_DISPLAY_MAP[raw];
  return raw.replace(/ɹ/g, "r").replace(/g/g, "ɡ");
}

function formatPhonemeLabel(sym) {
  const clean = cleanIpa(sym);
  return clean ? `/${clean}/` : "";
}

function splitEnvKeys(raw) {
  return String(raw || "")
    .split(/[\n,;]+/)
    .map((k) => k.trim())
    .filter(Boolean);
}

function getSpeechConfigs(env) {
  const rawKeys = splitEnvKeys(env.AZURE_SPEECH_KEY);
  const region = String(env.AZURE_SPEECH_REGION || "japaneast").trim().toLowerCase();
  return rawKeys.map((key) => ({ key, region }));
}

function getGeminiKeys(env) {
  return splitEnvKeys(env.GEMINI_API_KEY);
}

function getGeminiModel(env) {
  return String(env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL).trim();
}

function base64ToUint8Array(base64) {
  const clean = String(base64 || "").replace(/^data:[^;]+;base64,/, "").trim();
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function encodeUtf8Base64(str) {
  const bytes = new TextEncoder().encode(str);
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function toFiniteNumber(val) {
  if (val === null || val === undefined || val === "") return null;
  const n = Number(val);
  return Number.isFinite(n) ? n : null;
}

function lookupPhonemeTip(sym, isWordFinal = false) {
  const raw = normalizeAzureDisplayIpa(sym);
  if (isWordFinal && raw === "l") {
    return "Lỗi nuốt âm /l/ cuối (Dark L): khi kết thúc từ, bạn phải đưa đầu lưỡi chạm hẳn lên chân răng trên, không buông lưỡi thành âm 'u/o'.";
  }
  return (
    PHONEME_TIPS[raw] ||
    PHONEME_TIPS[raw.replace(/ː/g, "")] ||
    `Âm ${formatPhonemeLabel(raw)} chưa chuẩn xác, hãy chú ý đặt đúng vị trí lưỡi và độ mở của môi.`
  );
}

function isSameIpaSymbol(chipSym, querySym) {
  const a = normalizeAzureDisplayIpa(chipSym);
  const b = normalizeAzureDisplayIpa(querySym);
  if (!a || !b) return false;
  if (a === b) return true;
  if (a.replace(/ː/g, "") === b.replace(/ː/g, "")) return true;
  if (IPA_EQUIVALENTS[a]?.includes(b)) return true;
  if (IPA_EQUIVALENTS[b]?.includes(a)) return true;
  return false;
}

// =========================================================
// 1. Bắt lỗi đọc nhầm âm vị qua NBestPhonemes của Azure
// =========================================================
function detectPhonemeSubstitution(expectedSym, expectedScore, nBestList) {
  if (!Array.isArray(nBestList) || !nBestList.length) return null;
  const expClean = cleanIpa(expectedSym);
  if (!expClean || expClean === "ə" || expClean === "ər") return null;

  const top = nBestList[0];
  const heardSym = normalizeAzureDisplayIpa(top?.Phoneme || "");
  const heardScore = Math.round(toFiniteNumber(top?.Score ?? top?.AccuracyScore) ?? 0);

  if (!heardSym || heardSym === expClean) return null;
  if (heardSym.replace(/ː/g, "") === expClean.replace(/ː/g, "")) return null;
  if (ACCEPTABLE_VARIANTS[expClean]?.has(heardSym)) return null;

  const gap = heardScore - expectedScore;
  if (expectedScore < 78 && heardScore >= 65 && gap >= 15) {
    return {
      expected: expClean,
      heardAs: heardSym,
      expectedScore,
      heardScore,
      gap,
    };
  }
  return null;
}

// =========================================================
// 2. Giải mã WAV PCM & Bộ đo trọng âm từ đơn (dB + F0)
// =========================================================
function parseWavPcm(bytes) {
  if (!bytes || bytes.length < 44) return { isWav: false, sampleRate: 16000, samples: null };
  const isRiff =
    bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46;
  if (!isRiff) return { isWav: false, sampleRate: 16000, samples: null };

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const sampleRate = view.getUint32(24, true) || 16000;
  const bitsPerSample = view.getUint16(34, true) || 16;
  if (bitsPerSample !== 16) return { isWav: true, sampleRate, samples: null };

  let offset = 12;
  let dataStart = 44;
  let dataLen = bytes.length - 44;

  while (offset + 8 <= bytes.length) {
    const id = String.fromCharCode(
      bytes[offset],
      bytes[offset + 1],
      bytes[offset + 2],
      bytes[offset + 3]
    );
    const size = view.getUint32(offset + 4, true);
    if (id === "data") {
      dataStart = offset + 8;
      dataLen = Math.min(size, bytes.length - dataStart);
      break;
    }
    offset += 8 + size;
  }

  const numSamples = Math.floor(dataLen / 2);
  const samples = new Float32Array(numSamples);
  for (let i = 0; i < numSamples; i++) {
    samples[i] = view.getInt16(dataStart + i * 2, true) / 32768;
  }
  return { isWav: true, sampleRate, samples };
}

function parseExpectedStressFromIpa(ipa) {
  const clean = cleanIpa(ipa).replace(/\s+/g, "");
  const stressPos = clean.indexOf("ˈ");
  if (stressPos < 0) return null;

  const nucleusRe =
    /(?:eɪ|aɪ|ɔɪ|oʊ|əʊ|aʊ|ɪə|eə|ʊə|ɜːr|ɑːr|ɔːr|ɪr|ɛr|ʊr|er|ər|[iɪuʊeɛəɜɝɚɔæʌɑɒ]ː?)/g;
  const totalMatches = clean.match(nucleusRe) || [];
  if (totalMatches.length < 2) return null;

  const beforeStress = clean.slice(0, stressPos);
  const beforeMatches = beforeStress.match(nucleusRe) || [];
  return {
    expectedIdx: beforeMatches.length,
    totalSyllables: totalMatches.length,
  };
}

function measureVowelAcoustics(samples, sampleRate, offsetTicks, durationTicks) {
  if (!samples || !samples.length || !durationTicks || durationTicks <= 0) return null;

  const startSec = Math.max(0, offsetTicks / 1e7);
  const durSec = durationTicks / 1e7;
  const startIdx = Math.max(0, Math.floor(startSec * sampleRate));
  const endIdx = Math.min(samples.length, Math.floor((startSec + durSec) * sampleRate));
  const len = endIdx - startIdx;
  if (len < Math.floor(sampleRate * 0.015)) return null;

  const frameLen = Math.max(32, Math.floor(sampleRate * 0.01));
  const frameRms = [];
  for (let i = startIdx; i + frameLen <= endIdx; i += frameLen) {
    let sumSq = 0;
    for (let j = 0; j < frameLen; j++) {
      const v = samples[i + j];
      sumSq += v * v;
    }
    frameRms.push(Math.sqrt(sumSq / frameLen));
  }

  let coreRms = 0;
  if (frameRms.length > 0) {
    frameRms.sort((a, b) => b - a);
    const topCount = Math.max(1, Math.ceil(frameRms.length * 0.5));
    let sum = 0;
    for (let i = 0; i < topCount; i++) sum += frameRms[i];
    coreRms = sum / topCount;
  } else {
    let sumSq = 0;
    for (let i = startIdx; i < endIdx; i++) sumSq += samples[i] * samples[i];
    coreRms = Math.sqrt(sumSq / len);
  }
  const db = 20 * Math.log10(Math.max(coreRms, 1e-5));

  let pitchHz = null;
  const maxWin = Math.min(len, Math.floor(sampleRate * 0.07));
  if (maxWin >= Math.floor(sampleRate * 0.025)) {
    const winStart = startIdx + Math.floor((len - maxWin) / 2);
    let mean = 0;
    for (let i = 0; i < maxWin; i++) mean += samples[winStart + i];
    mean /= maxWin;

    const seg = new Float32Array(maxWin);
    for (let i = 0; i < maxWin; i++) seg[i] = samples[winStart + i] - mean;

    const minLag = Math.max(16, Math.floor(sampleRate / 400));
    const maxLag = Math.min(Math.floor(maxWin / 2), Math.ceil(sampleRate / 75));
    let bestLag = -1;
    let bestCorr = 0;

    for (let lag = minLag; lag <= maxLag; lag++) {
      let num = 0;
      let denA = 0;
      let denB = 0;
      const limit = maxWin - lag;
      for (let i = 0; i < limit; i++) {
        const a = seg[i];
        const b = seg[i + lag];
        num += a * b;
        denA += a * a;
        denB += b * b;
      }
      const denom = Math.sqrt(denA * denB);
      if (denom > 1e-7) {
        const corr = num / denom;
        if (corr > bestCorr) {
          bestCorr = corr;
          bestLag = lag;
        }
      }
    }
    if (bestLag > 0 && bestCorr >= 0.45) {
      pitchHz = sampleRate / bestLag;
    }
  }

  return { db, pitchHz, durMs: durSec * 1000 };
}

function analyzeWordStress({ ipa, phonemeDetails, samples, sampleRate }) {
  if (!samples || !ipa || !phonemeDetails.length) return null;

  const expected = parseExpectedStressFromIpa(ipa);
  if (!expected) return null;

  const nuclei = phonemeDetails
    .map((p, detailIdx) => ({ ...p, detailIdx }))
    .filter((p) => VOWEL_NUCLEI_SET.has(cleanIpa(p.phoneme)) && p.duration > 0);
  if (nuclei.length < 2) return null;
  if (expected.expectedIdx >= nuclei.length) return null;
  if (expected.expectedIdx > 0 && expected.totalSyllables !== nuclei.length) return null;

  const metrics = nuclei.map((n, idx) => {
    const m = measureVowelAcoustics(samples, sampleRate, n.offset, n.duration);
    return m ? { idx, detailIdx: n.detailIdx, phoneme: n.phoneme, ...m } : null;
  });
  if (metrics.some((m) => m === null)) return null;

  const expM = metrics[expected.expectedIdx];
  let strongestWrong = null;
  let maxWrongStrength = -999;

  for (const m of metrics) {
    if (m.idx === expected.expectedIdx) continue;
    const dbDiff = m.db - expM.db;
    const pitchDiff =
      m.pitchHz && expM.pitchHz ? 12 * Math.log2(m.pitchHz / expM.pitchHz) : 0;
    const durRatio = m.durMs / Math.max(25, expM.durMs);
    const durTerm =
      m.idx === metrics.length - 1
        ? 0
        : Math.max(-1.5, Math.min(2.8, Math.log2(durRatio) * 1.6));

    const strength =
      dbDiff * 1.0 + Math.max(-2.5, Math.min(5.5, pitchDiff)) * 0.75 + durTerm;

    if (strength > maxWrongStrength) {
      maxWrongStrength = strength;
      strongestWrong = { ...m, dbDiff, pitchDiff, strength };
    }
  }

  const misplaced =
    Boolean(strongestWrong) &&
    strongestWrong.strength >= 2.8 &&
    (strongestWrong.dbDiff >= 1.3 || (strongestWrong.dbDiff >= 0.4 && strongestWrong.pitchDiff >= 2.0));

  return {
    checked: true,
    ok: !misplaced,
    expectedSyllable: expected.expectedIdx + 1,
    expectedPhoneme: expM.phoneme,
    detectedSyllable: misplaced ? strongestWrong.idx + 1 : expected.expectedIdx + 1,
    detectedPhoneme: misplaced ? strongestWrong.phoneme : expM.phoneme,
    detectedDetailIdx: misplaced ? strongestWrong.detailIdx : expM.detailIdx,
    dbDiff: strongestWrong ? Number(strongestWrong.dbDiff.toFixed(1)) : 0,
  };
}

function findTargetPhonemeMatch(phonemeDetails, targetPhoneme) {
  const target = normalizeAzureDisplayIpa(targetPhoneme);
  if (!target || !phonemeDetails.length) return null;

  const candidates = new Set(IPA_EQUIVALENTS[target] || [target]);
  let bestMatch = null;

  for (const item of phonemeDetails) {
    const pNorm = cleanIpa(item.phoneme);
    if (candidates.has(pNorm) || pNorm.replace(/ː/g, "") === target.replace(/ː/g, "")) {
      if (!bestMatch || item.score < bestMatch.score) {
        bestMatch = item;
      }
    }
  }
  if (bestMatch) return bestMatch;

  if (["ɪr", "ɛr", "ʊr"].includes(target)) {
    const vowelHead = target[0];
    for (let i = 0; i < phonemeDetails.length - 1; i++) {
      const a = cleanIpa(phonemeDetails[i].phoneme);
      const b = cleanIpa(phonemeDetails[i + 1].phoneme);
      if (a === vowelHead && (b === "r" || b === "ər")) {
        return {
          word: phonemeDetails[i].word,
          phoneme: target,
          score: Math.round((phonemeDetails[i].score + phonemeDetails[i + 1].score) / 2),
          isWordFinal: phonemeDetails[i + 1].isWordFinal,
          heardAs: phonemeDetails[i].heardAs || phonemeDetails[i + 1].heardAs || null,
        };
      }
    }
  }

  return null;
}

// =========================================================
// 3. Áp dụng hệ số nhân từ Gemini trực tiếp lên từng chip
// =========================================================
function applyGeminiMultipliers(phonemeDetails, gemini) {
  if (!gemini) return { appliedCount: 0, topPenalty: null };

  const penalties = Array.isArray(gemini.penalties) ? gemini.penalties : [];
  const bestMultiplierByIdx = new Map();
  let topPenalty = null;

  for (const pen of penalties) {
    const rawMult = toFiniteNumber(pen?.multiplier);
    if (rawMult === null || rawMult >= 0.98) continue;
    const mult = Math.max(0.15, Math.min(0.95, rawMult));

    const targetW = cleanWord(pen?.word || "");
    const targetP = cleanIpa(pen?.phoneme || "");
    if (!targetP) continue;

    // Ưu tiên khớp đúng cả từ + âm vị
    let matchedIndices = [];
    for (let i = 0; i < phonemeDetails.length; i++) {
      const item = phonemeDetails[i];
      const wOk = !targetW || cleanWord(item.word) === targetW;
      if (wOk && isSameIpaSymbol(item.phoneme, targetP)) {
        matchedIndices.push(i);
      }
    }

    // Dự phòng nếu có đúng 1 từ mà Gemini ghi lệch nhẹ ký hiệu nguyên âm
    if (!matchedIndices.length && targetW) {
      const isVowelQuery = VOWEL_NUCLEI_SET.has(normalizeAzureDisplayIpa(targetP)) || /^[aeiouɑɔəɛɪʊʌæɒ]/.test(targetP);
      if (isVowelQuery) {
        const wordVowels = [];
        for (let i = 0; i < phonemeDetails.length; i++) {
          if (cleanWord(phonemeDetails[i].word) === targetW && VOWEL_NUCLEI_SET.has(cleanIpa(phonemeDetails[i].phoneme))) {
            wordVowels.push(i);
          }
        }
        if (wordVowels.length === 1) {
          matchedIndices.push(wordVowels[0]);
        }
      }
    }

    for (const idx of matchedIndices) {
      const prev = bestMultiplierByIdx.get(idx);
      if (!prev || mult < prev.mult) {
        const heardAsClean = cleanIpa(pen?.heardAs || "");
        bestMultiplierByIdx.set(idx, {
          mult,
          heardAs: mult <= 0.75 && heardAsClean ? heardAsClean : null,
          reason: typeof pen?.reason === "string" ? pen.reason.trim() : "",
        });
      }
    }
  }

  // Dự phòng khi đọc sai từ (wordMatch === false) nhưng Gemini chưa trả penalties cho từ lệch
  if (gemini.wordMatch === false && bestMultiplierByIdx.size === 0 && gemini.heard) {
    const heardSet = new Set(
      String(gemini.heard)
        .toLowerCase()
        .replace(/[^a-z0-9'\s]/g, " ")
        .split(/\s+/)
        .filter(Boolean)
    );
    for (let i = 0; i < phonemeDetails.length; i++) {
      const wNorm = cleanWord(phonemeDetails[i].word);
      if (wNorm && !heardSet.has(wNorm)) {
        bestMultiplierByIdx.set(i, {
          mult: 0.35,
          heardAs: null,
          reason: "Đọc nhầm sang từ khác",
        });
      }
    }
  }

  for (const [idx, info] of bestMultiplierByIdx.entries()) {
    const item = phonemeDetails[idx];
    const oldScore = item.score;
    const newScore = Math.max(0, Math.min(100, Math.round(oldScore * info.mult)));
    item.score = newScore;
    if (info.heardAs) {
      item.heardAs = info.heardAs;
    }

    if (!topPenalty || info.mult < topPenalty.mult) {
      topPenalty = {
        word: item.word,
        phoneme: item.phoneme,
        oldScore,
        newScore,
        mult: info.mult,
        heardAs: info.heardAs,
        reason: info.reason,
        isWordFinal: item.isWordFinal,
      };
    }
  }

  return { appliedCount: bestMultiplierByIdx.size, topPenalty };
}

// =========================================================
// 4. Gọi Azure Speech (Scripted + NBestPhonemeCount: 5)
// =========================================================
async function callAzurePronunciation({ configs, referenceText, wavBytes, sampleRate, isPhrase }) {
  const assessmentConfig = {
    ReferenceText: referenceText,
    GradingSystem: "HundredMark",
    Granularity: "Phoneme",
    Dimension: "Comprehensive",
    EnableMiscue: true,
    PhonemeAlphabet: "IPA",
    NBestPhonemeCount: 5,
    EnableProsodyAssessment: Boolean(isPhrase),
  };

  let lastError = "Không kết nối được Azure Speech.";

  for (let i = 0; i < configs.length; i++) {
    const { key, region } = configs[i];
    const url = `https://${encodeURIComponent(
      region
    )}.stt.speech.microsoft.com/speech/recognition/conversation/cognitiveservices/v1?language=en-US&format=detailed`;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), AZURE_TIMEOUT_MS);

    try {
      const res = await fetch(url, {
        method: "POST",
        headers: {
          "Ocp-Apim-Subscription-Key": key,
          "Content-Type": `audio/wav; codecs=audio/pcm; samplerate=${sampleRate}`,
          "Pronunciation-Assessment": encodeUtf8Base64(JSON.stringify(assessmentConfig)),
          Accept: "application/json",
        },
        body: wavBytes,
        signal: controller.signal,
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = data?.Message || data?.error?.message || `HTTP ${res.status}`;
        const err = new Error(msg);
        err.status = res.status;
        throw err;
      }
      return data;
    } catch (err) {
      if (err && err.name === "AbortError") {
        lastError = "Quá thời gian phản hồi từ Azure Speech (timeout).";
      } else {
        lastError = `[Azure Key #${i + 1}] ${err.message || "Lỗi mạng"}`;
      }
      if (err.status !== 429 && err.status !== 401 && err.status !== 403 && err.status < 500) {
        break;
      }
    } finally {
      clearTimeout(timer);
    }
  }

  throw new Error(lastError);
}

// =========================================================
// 5. Gọi Gemini Audio Auditor (chạy song song với Azure)
// =========================================================
async function callGeminiGatekeeper({ env, cleanBase64, referenceText, ipa, homophones, isPhrase, isIsolatedPhoneme }) {
  const keys = getGeminiKeys(env);
  if (!keys.length) return { ok: false, reason: "Thiếu GEMINI_API_KEY" };

  const model = getGeminiModel(env);
  const ipaNote = ipa ? `Reference IPA: /${cleanIpa(ipa)}/.` : "";
  const homophoneNote =
    Array.isArray(homophones) && homophones.length
      ? `Valid homophones: ${homophones.join(", ")}.`
      : "";

  const prompt = [
    "You are an expert English pronunciation auditor evaluating a Vietnamese learner's audio.",
    `Target ${isPhrase ? "sentence/phrase" : "word"}: "${referenceText}".`,
    ipaNote,
    isIsolatedPhoneme ? "Note: The user is practicing a target phoneme by speaking this sample word." : "",
    homophoneNote,
    "Listen carefully to the audio and return ONLY a JSON object with these exact keys:",
    '- "heard": string — transcribe literally the English word(s) the speaker ACTUALLY said (do NOT auto-correct to the target if they said a different word, e.g. "I am a car" instead of "I am a cat").',
    '- "wordMatch": boolean — true ONLY if the speaker actually pronounced all words of the target text (or a listed valid homophone) intelligibly without substituting or dropping words.',
    '- "naturalness": integer (0-100) — rate overall English rhythm, diphthong glides, aspiration, word stress, and absence of Vietnamese lexical tones.',
    '- "penalties": array of objects — list ONLY the specific target phonemes that suffer from Vietnamese accent habits, Vietnamese lexical tones (e.g. reading "lotion" as "lố sần" with sắc/huyền tones, flat Vietnamese "ô" instead of /oʊ/), weak aspiration, dropped endings, or wrong word substitution. Each object must have:',
    '    * "word": string (exact English word from the target text)',
    '    * "phoneme": string (IPA symbol of the affected phoneme without slashes, e.g. "oʊ", "ə", "t", "æ")',
    '    * "multiplier": number between 0.2 and 0.85 (0.75-0.85 = mild stiffness/flat diphthong; 0.50-0.65 = Vietnamese tone/syllable reading like "lố sần"; 0.20-0.40 = completely wrong sound or wrong word substitution)',
    '    * "heardAs": string (short IPA or Vietnamese sound heard if multiplier <= 0.75, e.g. "ô", "ần", "r", "t"; otherwise "")',
    '    * "reason": string (very brief Vietnamese note, e.g. "đọc thành \'lố\' có dấu sắc, bẹt âm đôi /oʊ/")',
    '- "tip": string — 1-2 short, helpful sentences in Vietnamese explaining the main pronunciation adjustment needed.',
  ]
    .filter(Boolean)
    .join("\n");

  const generationConfig = {
    temperature: 0.1,
    responseMimeType: "application/json",
  };
  if (model.startsWith("gemini-2.5")) {
    generationConfig.thinkingConfig = { thinkingBudget: 0 };
  }

  const payload = {
    contents: [
      {
        role: "user",
        parts: [
          { text: prompt },
          {
            inlineData: {
              mimeType: "audio/wav",
              data: cleanBase64,
            },
          },
        ],
      },
    ],
    generationConfig,
  };

  let lastReason = "Gemini không phản hồi";

  for (let i = 0; i < keys.length; i++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), GEMINI_TIMEOUT_MS);

    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        model
      )}:generateContent?key=${encodeURIComponent(keys[i])}`;

      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const errMsg = data?.error?.message || `HTTP ${res.status}`;
        lastReason = `Gemini ${res.status}: ${errMsg.slice(0, 70)}`;
        if (res.status === 429 || res.status === 403 || res.status >= 500) continue;
        return { ok: false, reason: lastReason };
      }

      const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || "";
      const cleaned = rawText.replace(/^```json\s*|\s*```$/g, "").trim();
      if (!cleaned) {
        lastReason = "Gemini trả rỗng";
        continue;
      }

      const parsed = JSON.parse(cleaned);
      const nat = toFiniteNumber(parsed.naturalness);
      return {
        ok: true,
        data: {
          heard: typeof parsed.heard === "string" ? parsed.heard.trim() : "",
          wordMatch: typeof parsed.wordMatch === "boolean" ? parsed.wordMatch : true,
          naturalness: nat !== null ? Math.max(0, Math.min(100, Math.round(nat))) : null,
          penalties: Array.isArray(parsed.penalties) ? parsed.penalties : [],
          tip: typeof parsed.tip === "string" ? parsed.tip.trim() : "",
        },
      };
    } catch (err) {
      lastReason = err?.name === "AbortError" ? "Gemini timeout" : (err?.message || "Lỗi gọi Gemini");
      return { ok: false, reason: lastReason };
    } finally {
      clearTimeout(timer);
    }
  }

  return { ok: false, reason: lastReason };
}

export async function onRequestOptions() {
  return new Response(null, { status: 204, headers: JSON_HEADERS });
}

export async function onRequestGet({ env }) {
  const configs = getSpeechConfigs(env);
  const geminiKeys = getGeminiKeys(env);
  return new Response(
    JSON.stringify({
      ok: true,
      engine: "Azure Speech + Gemini Phoneme Multipliers (Parallel)",
      azureConfigured: configs.length > 0,
      geminiConfigured: geminiKeys.length > 0,
      geminiModel: getGeminiModel(env),
      keyCount: configs.length,
      region: configs[0]?.region || null,
    }),
    { status: 200, headers: JSON_HEADERS }
  );
}

export async function onRequestPost({ request, env }) {
  try {
    const configs = getSpeechConfigs(env);
    if (!configs.length) {
      return new Response(
        JSON.stringify({
          error: "Chưa cấu hình AZURE_SPEECH_KEY trên Cloudflare Pages (Variables and Secrets).",
        }),
        { status: 500, headers: JSON_HEADERS }
      );
    }

    const body = await request.json();
    const {
      text = "",
      word = "",
      targetWord = "",
      ipa = "",
      targetPhoneme = "",
      homophones = [],
      isIsolatedPhoneme = false,
      isPhrase = false,
      audioBase64 = "",
    } = body || {};

    const rawTarget = String(text || word || "").trim();
    const referenceText = isIsolatedPhoneme && targetWord ? String(targetWord).trim() : rawTarget;

    if (!referenceText || !audioBase64) {
      return new Response(
        JSON.stringify({ error: "Thiếu dữ liệu âm thanh hoặc từ/câu mục tiêu." }),
        { status: 400, headers: JSON_HEADERS }
      );
    }

    const cleanBase64 = String(audioBase64 || "").replace(/^data:[^;]+;base64,/, "").trim();
    const wavBytes = base64ToUint8Array(cleanBase64);
    if (wavBytes.length < 100) {
      return new Response(
        JSON.stringify({
          error: "Đoạn ghi âm quá ngắn hoặc trống. Hãy bấm micro và đọc rõ ràng hơn.",
        }),
        { status: 400, headers: JSON_HEADERS }
      );
    }

    const { isWav, sampleRate, samples } = parseWavPcm(wavBytes);
    if (!isWav) {
      return new Response(
        JSON.stringify({
          error: "Trình duyệt chưa chuyển được file ghi âm sang chuẩn WAV 16kHz cho Azure Speech.",
        }),
        { status: 400, headers: JSON_HEADERS }
      );
    }

    // Chạy song song Azure (chấm âm vị + trọng âm) và Gemini (nghe thực tế + gán hệ số nhân âm vị)
    const [azureOutcome, geminiOutcome] = await Promise.allSettled([
      callAzurePronunciation({ configs, referenceText, wavBytes, sampleRate, isPhrase }),
      callGeminiGatekeeper({ env, cleanBase64, referenceText, ipa, homophones, isPhrase, isIsolatedPhoneme }),
    ]);

    if (azureOutcome.status === "rejected") {
      return new Response(
        JSON.stringify({ error: azureOutcome.reason?.message || "Không kết nối được Azure Speech." }),
        { status: 502, headers: JSON_HEADERS }
      );
    }

    const azureData = azureOutcome.value;
    const geminiRes = geminiOutcome.status === "fulfilled" ? geminiOutcome.value : null;
    const gemini = geminiRes?.ok ? geminiRes.data : null;
    const geminiDebug = !gemini ? (geminiRes?.reason || "Gemini lỗi") : null;

    const status = String(azureData.RecognitionStatus || "");
    const best = azureData.NBest?.[0];

    if (status !== "Success" || !best) {
      const isoHint = isIsolatedPhoneme
        ? ` Ở tab Âm, hãy đọc luôn từ mẫu "${referenceText}" để đo chuẩn âm ${formatPhonemeLabel(targetPhoneme)}.`
        : "";
      return new Response(
        JSON.stringify({
          error: `Chưa nhận diện được giọng đọc (${status || "NoMatch"}). Hãy đọc rõ gần micro hơn.${isoHint}`,
        }),
        { status: 422, headers: JSON_HEADERS }
      );
    }

    const azureHeard = String(best.Display || azureData.DisplayText || "").trim();
    const heard = gemini && gemini.heard ? gemini.heard : azureHeard;
    const pron = { ...best, ...(best.PronunciationAssessment || {}) };
    const words = Array.isArray(best.Words) ? best.Words : [];

    const phonemeDetails = [];
    const substitutions = [];
    const omittedWords = [];

    for (let wIdx = 0; wIdx < words.length; wIdx++) {
      const wObj = words[wIdx];
      const wText = String(wObj.Word || "");
      const wAssess = { ...wObj, ...(wObj.PronunciationAssessment || {}) };
      const errType = String(wAssess.ErrorType || "None");

      if (errType === "Omission") {
        omittedWords.push(wText);
      }

      const phList = Array.isArray(wObj.Phonemes) ? wObj.Phonemes : [];
      for (let pIdx = 0; pIdx < phList.length; pIdx++) {
        const pObj = phList[pIdx];
        const pSym = normalizeAzureDisplayIpa(pObj.Phoneme || "");
        const pAssess = { ...pObj, ...(pObj.PronunciationAssessment || {}) };
        const pScore = Math.round(toFiniteNumber(pAssess.AccuracyScore) ?? 0);
        const isWordFinal = pIdx === phList.length - 1;

        const nBestList = pObj.NBestPhonemes || pObj.PronunciationAssessment?.NBestPhonemes || [];
        const sub = detectPhonemeSubstitution(pSym, pScore, nBestList);
        if (sub) {
          substitutions.push({ ...sub, word: wText, isWordFinal });
        }

        phonemeDetails.push({
          wordIdx: wIdx,
          word: wText,
          phoneme: pSym,
          score: pScore,
          isWordFinal,
          heardAs: sub ? sub.heardAs : null,
          offset: Number(pObj.Offset || 0),
          duration: Number(pObj.Duration || 0),
        });
      }
    }

    // 1. Nhân hệ số tỷ lệ từ Gemini trực tiếp lên từng chip âm vị bị dính tiếng Việt / đọc sai
    const { topPenalty: geminiTopPenalty } = applyGeminiMultipliers(phonemeDetails, gemini);

    // 2. Bộ đo trọng âm từ đơn trên sóng WAV (nhân trực tiếp 0.65 vào chip nguyên âm nhấn sai)
    let stressInfo = null;
    if (!isPhrase && !isIsolatedPhoneme) {
      stressInfo = analyzeWordStress({ ipa, phonemeDetails, samples, sampleRate });
      if (stressInfo && !stressInfo.ok && typeof stressInfo.detectedDetailIdx === "number") {
        const wrongChip = phonemeDetails[stressInfo.detectedDetailIdx];
        if (wrongChip) {
          wrongChip.score = Math.max(0, Math.round(wrongChip.score * 0.65));
        }
      }
    }

    // 3. Tính lại toàn bộ điểm từ & điểm tổng từ các chip âm vị đã cập nhật (không ghim trần ngầm)
    let weakestPhoneme = null;
    const perWordScores = [];
    const weakWords = [];

    for (let wIdx = 0; wIdx < words.length; wIdx++) {
      const wObj = words[wIdx];
      const wText = String(wObj.Word || "");
      const wAssess = { ...wObj, ...(wObj.PronunciationAssessment || {}) };
      const errType = String(wAssess.ErrorType || "None");

      const wChips = phonemeDetails.filter((p) => p.wordIdx === wIdx);
      for (const chip of wChips) {
        if (!weakestPhoneme || chip.score < weakestPhoneme.score) {
          weakestPhoneme = chip;
        }
      }

      if (errType === "Omission") {
        perWordScores.push(0);
      } else if (wChips.length > 0) {
        const wAvg = wChips.reduce((sum, c) => sum + c.score, 0) / wChips.length;
        perWordScores.push(wAvg);
        if (Math.round(wAvg) < 75) {
          weakWords.push({ word: wText, score: Math.round(wAvg) });
        }
      } else {
        const fallbackW = toFiniteNumber(wAssess.AccuracyScore) ?? 0;
        perWordScores.push(fallbackW);
      }
    }

    const avgPhoneme =
      phonemeDetails.length > 0
        ? Math.round(phonemeDetails.reduce((acc, p) => acc + p.score, 0) / phonemeDetails.length)
        : null;

    const avgWordScore =
      perWordScores.length > 0
        ? perWordScores.reduce((sum, s) => sum + s, 0) / perWordScores.length
        : null;

    const targetPhonemeMatch = findTargetPhonemeMatch(phonemeDetails, targetPhoneme);
    const prosodyScore = isPhrase ? toFiniteNumber(pron.ProsodyScore) : null;

    let rawScore = null;
    if (isIsolatedPhoneme && targetPhonemeMatch) {
      rawScore = targetPhonemeMatch.score;
    } else if (!isPhrase) {
      rawScore = perWordScores[0] ?? avgPhoneme ?? toFiniteNumber(pron.AccuracyScore);
    } else if (avgWordScore !== null) {
      const pVal = prosodyScore ?? avgWordScore;
      rawScore = avgWordScore * 0.82 + pVal * 0.18 - omittedWords.length * 8;
    } else {
      rawScore = avgPhoneme ?? toFiniteNumber(pron.PronScore);
    }

    if (rawScore === null) {
      return new Response(
        JSON.stringify({
          error: "Azure phản hồi thiếu dữ liệu điểm PronunciationAssessment.",
        }),
        { status: 502, headers: JSON_HEADERS }
      );
    }

    const score = Math.max(0, Math.min(100, Math.round(rawScore)));
    const isUnstressedVowel = (sym) => ["ə", "ər"].includes(cleanIpa(sym));
    const naturalnessScore = gemini?.naturalness ?? null;
    const geminiWordMismatch = gemini?.wordMatch === false;
    const stressPassed = !stressInfo || stressInfo.ok;

    const ok =
      score >= 80 &&
      omittedWords.length === 0 &&
      stressPassed &&
      !geminiWordMismatch;

    // 4. Tổng hợp nhận xét khớp trực tiếp với chip bị trừ điểm
    let primarySub = null;
    if (substitutions.length > 0) {
      const targetSub = targetPhonemeMatch?.heardAs
        ? substitutions.find((s) => s.expected === cleanIpa(targetPhonemeMatch.phoneme))
        : null;
      primarySub = targetSub || substitutions.sort((a, b) => b.gap - a.gap)[0];
    }

    let tip = "";
    if (geminiWordMismatch) {
      tip =
        gemini.tip ||
        `AI nghe bạn đọc thành "${heard}" thay vì "${referenceText}". Hãy đọc rõ đúng từng từ và âm cuối nhé!`;
    } else if (stressInfo && !stressInfo.ok) {
      tip = `Sai trọng âm! Bạn đang nhấn mạnh vào âm tiết ${stressInfo.detectedSyllable} (${formatPhonemeLabel(
        stressInfo.detectedPhoneme
      )}), nhưng từ "${referenceText}" cần nhấn mạnh và cao giọng hơn ở âm tiết ${
        stressInfo.expectedSyllable
      } (${formatPhonemeLabel(stressInfo.expectedPhoneme)}).`;
    } else if (!ok && geminiTopPenalty) {
      const reasonPart = geminiTopPenalty.reason
        ? ` (${geminiTopPenalty.reason})`
        : geminiTopPenalty.heardAs
        ? ` — nghe thành /${geminiTopPenalty.heardAs}/`
        : "";
      const extraTip = gemini?.tip || lookupPhonemeTip(geminiTopPenalty.phoneme, geminiTopPenalty.isWordFinal);
      tip = `Âm ${formatPhonemeLabel(geminiTopPenalty.phoneme)} trong từ "${geminiTopPenalty.word}" còn ${
        geminiTopPenalty.newScore
      }/100${reasonPart}. ${extraTip}`;
    } else if (!ok && primarySub) {
      const posNote = primarySub.isWordFinal ? " ở cuối từ" : "";
      tip = `Âm ${formatPhonemeLabel(primarySub.expected)}${posNote} đang bị đọc thành ${formatPhonemeLabel(
        primarySub.heardAs
      )} (${primarySub.expectedScore}/100). ${lookupPhonemeTip(primarySub.expected, primarySub.isWordFinal)}`;
    } else if (ok) {
      if (geminiTopPenalty) {
        tip = `Đạt chuẩn (${score}/100)! Muốn lên Sao Vàng, bạn chỉnh thêm âm ${formatPhonemeLabel(
          geminiTopPenalty.phoneme
        )} trong từ "${geminiTopPenalty.word}" (${geminiTopPenalty.newScore}/100${
          geminiTopPenalty.reason ? ` — ${geminiTopPenalty.reason}` : ""
        }).`;
      } else if (targetPhonemeMatch && targetPhonemeMatch.score >= 80) {
        tip = `Chuẩn xác! Âm trọng tâm ${formatPhonemeLabel(targetPhonemeMatch.phoneme)} đạt ${targetPhonemeMatch.score}/100 và phát âm rất tự nhiên.`;
      } else if (targetPhonemeMatch) {
        tip = `Đạt chuẩn (${score}/100)! Âm trọng tâm ${formatPhonemeLabel(targetPhonemeMatch.phoneme)} đạt ${targetPhonemeMatch.score}/100 — trau chuốt thêm chút khẩu hình để lên Sao Vàng.`;
      } else if (weakestPhoneme && weakestPhoneme.score < 78 && !isUnstressedVowel(weakestPhoneme.phoneme)) {
        tip = `Đạt chuẩn (${score}/100)! Để tự nhiên hơn nữa, bạn có thể đọc rõ thêm âm ${formatPhonemeLabel(weakestPhoneme.phoneme)} (${weakestPhoneme.score}/100).`;
      } else {
        tip = isPhrase
          ? "Phát âm rõ ràng, đúng nhịp điệu và ngữ điệu câu rất tự nhiên!"
          : "Phát âm chuẩn xác, rõ âm tiết và đúng trọng âm!";
      }
    } else if (isIsolatedPhoneme) {
      tip = targetPhonemeMatch
        ? `Âm trọng tâm ${formatPhonemeLabel(targetPhonemeMatch.phoneme)} trong "${referenceText}" mới đạt ${targetPhonemeMatch.score}/100. ${lookupPhonemeTip(targetPhonemeMatch.phoneme, targetPhonemeMatch.isWordFinal)}`
        : `Để đo chuẩn âm ${formatPhonemeLabel(targetPhoneme)}, bạn hãy đọc từ mẫu "${referenceText}" nhé.`;
    } else if (omittedWords.length > 0) {
      tip = `Bạn bị đọc thiếu hoặc nuốt mất từ: "${omittedWords.join(", ")}". Hãy đọc chậm lại và đủ tất cả các từ.`;
    } else if (targetPhonemeMatch && targetPhonemeMatch.score < 78) {
      tip = `Âm trọng tâm ${formatPhonemeLabel(targetPhonemeMatch.phoneme)} mới đạt ${targetPhonemeMatch.score}/100. ${lookupPhonemeTip(
        targetPhonemeMatch.phoneme,
        targetPhonemeMatch.isWordFinal
      )}`;
    } else if (weakestPhoneme && weakestPhoneme.score < 80) {
      const posNote = weakestPhoneme.isWordFinal ? " ở cuối từ" : "";
      const wordContext = isPhrase ? ` trong từ "${weakestPhoneme.word}"` : "";
      tip = `Âm ${formatPhonemeLabel(weakestPhoneme.phoneme)}${posNote}${wordContext} bị yếu (${weakestPhoneme.score}/100). ${lookupPhonemeTip(
        weakestPhoneme.phoneme,
        weakestPhoneme.isWordFinal
      )}`;
    } else {
      tip =
        gemini?.tip ||
        "Âm tiết hoặc ngữ điệu chưa thật sự tự nhiên, hãy đọc chậm lại một nhịp và nhấn rõ trọng âm.";
    }

    const publicPhonemes = phonemeDetails.map(({ word: w, phoneme, score: s, isWordFinal, heardAs }) => ({
      word: w,
      phoneme,
      score: s,
      isWordFinal,
      ...(heardAs ? { heardAs } : {}),
    }));

    const engineLabel = gemini ? "Azure + Gemini" : "Azure Speech";

    return new Response(
      JSON.stringify({
        ok,
        score,
        heard,
        tip,
        phonemes: publicPhonemes,
        stressInfo,
        prosodyScore: prosodyScore !== null ? Math.round(prosodyScore) : null,
        naturalnessScore,
        accuracyScore: avgWordScore !== null ? Math.round(avgWordScore) : score,
        fluencyScore: Math.round(toFiniteNumber(pron.FluencyScore) ?? score),
        completenessScore: Math.round(toFiniteNumber(pron.CompletenessScore) ?? 100),
        via: engineLabel,
        modelUsed: engineLabel,
        geminiDebug,
      }),
      { status: 200, headers: JSON_HEADERS }
    );
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err.message || "Lỗi xử lý yêu cầu chấm điểm phát âm." }),
      { status: 500, headers: JSON_HEADERS }
    );
  }
}
