// Cloudflare Pages Function: /api/grade
// Pure Azure Speech Pronunciation Assessment:
// - Phoneme-level IPA grading + NBestPhonemeCount: 5 substitution detection
// - Acoustic Word Stress detection (dB + F0) on WAV PCM
// - Balanced phrase scoring (word accuracy + ProsodyScore)

const JSON_HEADERS = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store",
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

const AZURE_TIMEOUT_MS = 8500;

// Legacy reference map: keys validate the existing IPA inventory; isolated mode sends no reference.
const ISOLATED_REFERENCES = {
  "iː": "E",
  "ɪ": "it",
  "uː": "ooh",
  "ʊ": "put",
  "ɛ": "bet",
  "ə": "about",
  "ɜːr": "err",
  "ɔː": "awe",
  "æ": "at",
  "ʌ": "up",
  "ɑː": "ah",
  "ɒ": "hot",
  "eɪ": "A",
  "aɪ": "eye",
  "ɔɪ": "oy",
  "oʊ": "O",
  "aʊ": "ow",
  "ɪr": "ear",
  "ɛr": "air",
  "ʊr": "tour",
  "p": "pea",
  "b": "bee",
  "t": "tea",
  "d": "day",
  "k": "key",
  "ɡ": "go",
  "tʃ": "chew",
  "dʒ": "jay",
  "f": "fee",
  "v": "vie",
  "θ": "thin",
  "ð": "they",
  "s": "see",
  "z": "zoo",
  "ʃ": "shoe",
  "ʒ": "beige",
  "h": "he",
  "m": "me",
  "n": "no",
  "ŋ": "sing",
  "l": "lee",
  "r": "ray",
  "w": "we",
  "j": "you"
};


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
  "ɪ": ["ɪ"],
  "uː": ["uː", "u"],
  "ʊ": ["ʊ"],
  "ɛ": ["ɛ", "e"],
  "e": ["e", "ɛ"],
  "ə": ["ə", "ər"],
  "ɜːr": ["ɜːr", "ɜː", "ər"],
  "ɔː": ["ɔː", "ɔːr"],
  "æ": ["æ"],
  "ʌ": ["ʌ", "ə"],
  "ɑː": ["ɑː", "ɑːr"],
  "ɒ": ["ɒ", "ɑː", "ɔː"],
  "eɪ": ["eɪ"],
  "aɪ": ["aɪ"],
  "ɔɪ": ["ɔɪ"],
  "oʊ": ["oʊ", "əʊ"],
  "aʊ": ["aʊ"],
  "ɪr": ["ɪr", "ɪə"],
  "ɛr": ["ɛr", "er", "eə"],
  "ʊr": ["ʊr", "ʊə"],
  "ɡ": ["ɡ", "g"],
  "r": ["r", "ɜːr", "ər", "ɪr", "ɛr", "ʊr", "ɑːr", "ɔːr"],
  "tʃ": ["tʃ"],
  "dʒ": ["dʒ"],
  "j": ["j"],
  "θ": ["θ"],
  "ð": ["ð"],
  "ʃ": ["ʃ"],
  "ʒ": ["ʒ"],
  "ŋ": ["ŋ"],
};

function cleanIpa(sym) {
  return String(sym || "").replace(/^\/+|\/+$/g, "").replace(/\u0361/g, "").trim();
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

  const nuclei = phonemeDetails.filter(
    (p) => VOWEL_NUCLEI_SET.has(cleanIpa(p.phoneme)) && p.duration > 0
  );
  if (nuclei.length < 2) return null;
  if (expected.expectedIdx >= nuclei.length) return null;
  if (expected.expectedIdx > 0 && expected.totalSyllables !== nuclei.length) return null;

  const metrics = nuclei.map((n, idx) => {
    const m = measureVowelAcoustics(samples, sampleRate, n.offset, n.duration);
    return m ? { idx, phoneme: n.phoneme, ...m } : null;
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
// 3. Gọi Azure Speech (Scripted + NBestPhonemeCount: 5)
// =========================================================
async function callAzurePronunciation({ configs, referenceText, wavBytes, sampleRate, isPhrase, isIsolatedPhoneme = false }) {
  const assessmentConfig = {
    ReferenceText: referenceText,
    GradingSystem: "HundredMark",
    Granularity: "Phoneme",
    Dimension: "Comprehensive",
    EnableMiscue: !isIsolatedPhoneme,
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


// Separate normalization: never merge acoustically different target sounds.
function isolatedCanonical(sym) {
  const p = normalizeAzureDisplayIpa(String(sym || "").trim());
  return ({ "e": "ɛ", "əʊ": "oʊ", "er": "ɛr" })[p] || p;
}

const ISOLATED_SPLITS = {
  "ɪr": [["ɪ", "r"]], "ɛr": [["ɛ", "r"]],
  "ʊr": [["ʊ", "r"]], "ɜːr": [["ɜː", "r"]],
  "tʃ": [["t", "ʃ"]], "dʒ": [["d", "ʒ"]],
  "eɪ": [["ɛ", "ɪ"]], "aɪ": [["a", "ɪ"]],
  "ɔɪ": [["ɔː", "ɪ"]], "oʊ": [["o", "ʊ"]], "aʊ": [["a", "ʊ"]],
};

function isolatedScore(n) {
  const v = toFiniteNumber(n);
  return v !== null && v >= 0 && v <= 100 ? v : null;
}

// Isolated recording only: a bounded linear gain, no synthesized phones or score adjustment.
function isolatedAudioStats(samples, sampleRate) {
  let peak = 0, sum = 0, nearFullScaleSamples = 0;
  for (const x of samples || []) {
    const abs = Math.abs(x);
    peak = Math.max(peak, abs);
    sum += x * x;
    if (abs >= 0.999) nearFullScaleSamples++;
  }
  return { sampleRate, durationMs: Math.round((samples?.length || 0) / sampleRate * 1000),
    peak: Number(peak.toFixed(5)), rms: Number(Math.sqrt(sum / Math.max(1, samples?.length || 0)).toFixed(5)),
    nearFullScaleSamples, possibleClipping: nearFullScaleSamples > 0 };
}

function prepareIsolatedAudio(samples, sampleRate) {
  const raw = isolatedAudioStats(samples, sampleRate);
  // Reject digital silence/very weak recordings rather than amplifying them without limit.
  if (!samples?.length || sampleRate !== 16000 || raw.peak < 0.003) {
    return { raw, reason: "WEAK_AUDIO" };
  }
  // Restore up to 12x for quiet recordings, without exceeding the 0.5 peak target.
  // Attenuation cannot restore a signal already clipped at the microphone.
  const gain = Math.min(12, 0.5 / raw.peak);
  const adjusted = Float32Array.from(samples, x => Math.max(-1, Math.min(1, x * gain)));
  // Keep the entire recording to avoid cutting off weak consonants or bursts.
  const bytes = new Uint8Array(44 + adjusted.length * 2);
  const view = new DataView(bytes.buffer);
  const put = (offset, text) => { for (let i = 0; i < text.length; i++) bytes[offset+i] = text.charCodeAt(i); };
  put(0,"RIFF"); view.setUint32(4,bytes.length-8,true); put(8,"WAVE"); put(12,"fmt ");
  view.setUint32(16,16,true); view.setUint16(20,1,true); view.setUint16(22,1,true);
  view.setUint32(24,sampleRate,true); view.setUint32(28,sampleRate*2,true);
  view.setUint16(32,2,true); view.setUint16(34,16,true); put(36,"data");
  view.setUint32(40,adjusted.length*2,true);
  for (let i=0;i<adjusted.length;i++) view.setInt16(44+i*2,Math.round(adjusted[i]*(adjusted[i]<0?32768:32767)),true);
  return { raw, gain, samples:adjusted, bytes, processed:isolatedAudioStats(adjusted,sampleRate) };
}

function gradeIsolated({ azureData, referenceText, isolatedKey, samples, sampleRate, audioPrep, phonemeContext = false }) {
  const best = azureData.NBest?.[0];
  const status = String(azureData.RecognitionStatus || "NoMatch");
  const heard = String(best?.Display || azureData.DisplayText || best?.Lexical || "").trim();
  const words = Array.isArray(best?.Words) ? best.Words : [];
  const debug = {
    version: phonemeContext ? "isolated-debug-v3" : "isolated-unscripted-v1", locale: "en-US", target: isolatedKey, referenceText,
    mode: phonemeContext ? "in-word" : "unscripted",
    recognitionStatus: status, heard,
    audio: isolatedAudioStats(samples, sampleRate),
    audioRaw: audioPrep?.raw || null, gain: audioPrep?.gain ?? 1,
    // Raw recognition fields only; no credentials, request headers or recorded audio.
    azure: { RecognitionStatus: status, DisplayText: azureData.DisplayText, NBest: azureData.NBest },
    decisions: [],
  };
  const common = { experimental: !phonemeContext, phonemeContext, referenceText, heard, via: "Azure Speech", modelUsed: "Azure Speech",
    accuracyScore: null, fluencyScore: null, completenessScore: null, prosodyScore: null, stressInfo: null, debug };
  const inconclusive = (code, tip) => {
    debug.reason = code;
    return { ...common, outcome: "inconclusive", ok: false, score: null, phonemes: [], tip };
  };
  if (audioPrep?.reason) return inconclusive(audioPrep.reason, "Tín hiệu quá yếu hoặc không đúng định dạng. Hãy đọc gần micro hơn.");
  if (status !== "Success" || !best) return inconclusive("NO_RECOGNITION", phonemeContext
    ? `Azure chưa nhận diện được từ ${referenceText}. Hãy đọc lại cả từ.`
    : `Azure chưa nhận diện được âm (${status}). Hãy đọc lại riêng /${isolatedKey}/.`);
  if (!words.length) return inconclusive("NO_WORDS", "Azure không trả về dữ liệu âm vị.");
  const wordKey = text => String(text || "").toLowerCase().replace(/[^a-z]/g, "");
  const sequences = [[isolatedKey], ...(ISOLATED_SPLITS[isolatedKey] || [])];
  const candidates = [];
  const spokenWords = words.filter(w => String(w.PronunciationAssessment?.ErrorType || w.ErrorType || "").toLowerCase() !== "omission");
  for (const w of words) {
    const err = String(w.PronunciationAssessment?.ErrorType || w.ErrorType || "").toLowerCase();
    if (err === "omission" || err === "insertion") { debug.decisions.push({word: w.Word, reject: err}); continue; }
    const parts = (Array.isArray(w.Phonemes) ? w.Phonemes : []).map(p => {
      const rawNBest = p.NBestPhonemes || p.PronunciationAssessment?.NBestPhonemes || [];
      const nbest = (Array.isArray(rawNBest) ? rawNBest : []).map(n => ({
        phoneme: isolatedCanonical(n.Phoneme), score: isolatedScore(n.Score ?? n.AccuracyScore)
      })).filter(n => n.phoneme && n.score !== null).sort((a,b) => b.score - a.score);
      return { phoneme: isolatedCanonical(p.Phoneme), score: isolatedScore(p.PronunciationAssessment?.AccuracyScore ?? p.AccuracyScore),
        duration: toFiniteNumber(p.Duration), nbest };
    });
    const refMatch = phonemeContext && wordKey(w.Word) === wordKey(referenceText);
    if (!phonemeContext) {
      (debug.recognizedPhonemes ||= []).push({word:w.Word, parts});
    }
    for (const seq of sequences) for (let i = 0; i <= parts.length - seq.length; i++) {
      const group = parts.slice(i, i + seq.length);
      if (!seq.every((sym,j) => group[j].phoneme === sym)) continue;
      const reasons = [];
      if (group.some(p => p.score === null || (p.duration !== null && p.duration <= 0))) reasons.push("missing-score-or-zero-duration");
      // Unknown timing is allowed only if there is explicit phoneme evidence.
      if (group.some(p => p.duration === null && !p.nbest.length)) reasons.push("missing-timing-and-nbest");
      // In unscripted mode the recognized word is not a reference. Only a full
      // recognized phone sequence matching the target counts as an isolated sound.
      const isolatedAlternative = spokenWords.length === 1 && parts.length === seq.length;
      if (phonemeContext ? !refMatch : !isolatedAlternative) reasons.push("unrelated-word-or-ambiguous-alignment");
      debug.decisions.push({word:w.Word, sequence:seq, parts:group, referenceMatched:refMatch, reasons});
      if (reasons.length) continue;
      const disagreement = group.some(p => {
        const top = p.nbest[0], expected = p.nbest.find(n => n.phoneme === p.phoneme);
        return top && top.phoneme !== p.phoneme && top.score >= 65 &&
          (!expected || top.score - expected.score >= 15);
      });
      const otherPhones = parts.filter((_, index) => index < i || index >= i + seq.length);
      candidates.push({group, seq, refMatch, disagreement, otherPhones,
        score:Math.round(Math.min(...group.map(p=>p.score)))});
    }
  }
  if (!candidates.length && !phonemeContext) {
    const detected = (debug.recognizedPhonemes || []).flatMap(w => w.parts.map(p => p.phoneme)).filter(Boolean);
    return inconclusive("UNSCRIPTED_NO_TARGET_MATCH", detected.length
      ? `Azure tự nhận diện: /${detected.join(" ")}/. Chưa đủ căn cứ chấm riêng /${isolatedKey}/. Xem Debug Azure.`
      : `Azure không trả âm vị có thể dùng để chấm /${isolatedKey}/. Xem Debug Azure.`);
  }
  if (!candidates.length) return inconclusive("NO_TARGET_ALIGNMENT", isolatedKey === "ɒ"
    ? "Azure en-US có thể không phân biệt /ɒ/ với /ɑː/. Không gán điểm khi thiếu âm mục tiêu."
    : `Chưa tìm được đoạn âm /${isolatedKey}/ đủ dữ liệu để chấm. Xem Debug Azure.`);
  // Prefer a matching reference and direct phone; no cherry-picking highest score.
  const matching = candidates.filter(c => c.refMatch);
  const pool = matching.length ? matching : candidates;
  const direct = pool.filter(c => c.seq.length === 1);
  const chosen = direct.length ? direct : pool;
  if (chosen.length !== 1) return inconclusive("AMBIGUOUS_TARGET", "Azure trả về nhiều đoạn âm mục tiêu, chưa xác định được đoạn cần chấm.");
  const c = chosen[0];
  debug.selected = c;
  // A scripted alignment to a multi-phone word is not evidence of a stand-alone sound.
  // Preserve Azure's original scores in debug, but do not use them for game scoring.
  if (!phonemeContext && (c.otherPhones.length || spokenWords.length !== 1)) {
    return inconclusive("MULTI_PHONE_REFERENCE", `Azure đang căn chỉnh âm riêng vào từ ${referenceText} có nhiều âm vị. Không thể dùng điểm đó để kết luận phát âm đúng/sai. Có thể chấm riêng âm mục tiêu trong từ mẫu.`);
  }
  // Unscripted experiment: retain the returned AccuracyScore and expose the
  // NBest disagreement in debug, without inventing a confidence-to-score formula.
  if (phonemeContext && (spokenWords.length !== 1 || c.otherPhones.some(p => p.score === null || p.duration === null || p.duration <= 0 || p.score < 45))) {
    return inconclusive("CONTEXT_INCOMPLETE", `Chưa đủ bằng chứng bạn đã đọc trọn từ ${referenceText}. Hãy đọc cả từ; chỉ âm mục tiêu được tính điểm.`);
  }
  const score = c.score;
  debug.reason = phonemeContext ? "SCORED_IN_WORD" : "SCORED_UNSCRIPTED_EXPERIMENTAL";
  return { ...common, outcome:"scored", ok:score >= 80, score,
    tip: phonemeContext ? `Âm /${isolatedKey}/ trong từ ${referenceText}: ${score}/100. Chỉ tính điểm âm mục tiêu.`
      : `Unscripted /${isolatedKey}/: ${score}/100. Điểm âm vị Azure${c.seq.length > 1 ? " (thấp nhất trong chuỗi âm vị)" : ""}; chưa được kiểm định cho âm riêng.`,
    phonemes:[{word:phonemeContext ? referenceText : "", phoneme:isolatedKey, score, isWordFinal:true}] };
}

export async function onRequestOptions() {
  return new Response(null, { status: 204, headers: JSON_HEADERS });
}

export async function onRequestGet({ env }) {
  const configs = getSpeechConfigs(env);
  return new Response(
    JSON.stringify({
      ok: true,
      engine: "Azure Speech",
      azureConfigured: configs.length > 0,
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
      isIsolatedPhoneme = false,
      phonemeContext = false,
      isPhrase = false,
      audioBase64 = "",
    } = body || {};

    const rawTarget = String(text || word || "").trim();
    const isolatedKey = isolatedCanonical(targetPhoneme);
    const inWord = isIsolatedPhoneme && phonemeContext === true;
    const contextWord = String(targetWord || "").trim();
    const referenceText = isIsolatedPhoneme
      ? (inWord ? (/^[a-z]+(?:['’-][a-z]+)*$/i.test(contextWord) && contextWord.length <= 60 ? contextWord : "") : "")
      : rawTarget;

    if (isIsolatedPhoneme && ((inWord && !referenceText) || !Object.prototype.hasOwnProperty.call(ISOLATED_REFERENCES, isolatedKey))) {
      return new Response(JSON.stringify({ outcome:"inconclusive", ok:false, score:null, experimental:true,
        tip:"Âm mục tiêu chưa có cấu hình tham chiếu.", phonemes:[],
        debug:{version:"isolated-debug-v3", reason:"UNKNOWN_TARGET", target:String(targetPhoneme || ""), normalized:isolatedKey} }),
        {status:200, headers:JSON_HEADERS});
    }
    if ((!referenceText && (!isIsolatedPhoneme || inWord)) || !audioBase64) {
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

    const audioPrep = isIsolatedPhoneme ? prepareIsolatedAudio(samples, sampleRate) : null;
    const azureData = audioPrep?.reason ? {} : await callAzurePronunciation({
      configs,
      referenceText,
      wavBytes: audioPrep?.bytes || wavBytes,
      sampleRate,
      isPhrase,
      isIsolatedPhoneme: isIsolatedPhoneme && !inWord,
    });

    if (isIsolatedPhoneme) {
      const result = gradeIsolated({ azureData, referenceText, isolatedKey, samples: audioPrep.samples || samples, sampleRate, audioPrep, phonemeContext: inWord });
      return new Response(JSON.stringify(result), {status:200, headers:JSON_HEADERS});
    }

    const status = String(azureData.RecognitionStatus || "");
    const best = azureData.NBest?.[0];

    if (status !== "Success" || !best) {
      return new Response(
        JSON.stringify({
          error: `Chưa nhận diện được giọng đọc (${status || "NoMatch"}). Hãy đọc rõ gần micro hơn.`,
        }),
        { status: 422, headers: JSON_HEADERS }
      );
    }

    const heard = String(best.Display || azureData.DisplayText || "").trim();
    const pron = { ...best, ...(best.PronunciationAssessment || {}) };
    const words = Array.isArray(best.Words) ? best.Words : [];

    const phonemeDetails = [];
    const substitutions = [];
    const omittedWords = [];
    const weakWords = [];
    let weakestPhoneme = null;
    let firstWordAccuracy = null;

    for (let wIdx = 0; wIdx < words.length; wIdx++) {
      const wObj = words[wIdx];
      const wText = String(wObj.Word || "");
      const wAssess = { ...wObj, ...(wObj.PronunciationAssessment || {}) };
      const wAcc = toFiniteNumber(wAssess.AccuracyScore);
      const wScore = Math.round(wAcc ?? 0);
      const errType = String(wAssess.ErrorType || "None");

      if (wIdx === 0 && wAcc !== null) firstWordAccuracy = wAcc;

      if (errType === "Omission") {
        omittedWords.push(wText);
      } else if (wScore < 75 || errType === "Mispronunciation") {
        weakWords.push({ word: wText, score: wScore });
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

        const item = {
          word: wText,
          phoneme: pSym,
          score: pScore,
          isWordFinal,
          heardAs: sub ? sub.heardAs : null,
          offset: Number(pObj.Offset || 0),
          duration: Number(pObj.Duration || 0),
        };
        phonemeDetails.push(item);

        if (!weakestPhoneme || pScore < weakestPhoneme.score) {
          weakestPhoneme = item;
        }
      }
    }

    const avgPhoneme =
      phonemeDetails.length > 0
        ? Math.round(phonemeDetails.reduce((acc, p) => acc + p.score, 0) / phonemeDetails.length)
        : null;

    const targetPhonemeMatch = findTargetPhonemeMatch(phonemeDetails, targetPhoneme);
    const prosodyScore = isPhrase ? toFiniteNumber(pron.ProsodyScore) : null;

    // 1. Điểm nền từ Azure (công thức cân bằng cho tab Câu)
    const wordScoreList = words.map((wObj) => {
      const wAssess = { ...wObj, ...(wObj.PronunciationAssessment || {}) };
      return String(wAssess.ErrorType || "") === "Omission"
        ? 0
        : Math.round(toFiniteNumber(wAssess.AccuracyScore) ?? 0);
    });
    const avgWordScore =
      wordScoreList.length > 0
        ? wordScoreList.reduce((sum, s) => sum + s, 0) / wordScoreList.length
        : null;

    let rawScore = null;
    if (isIsolatedPhoneme && targetPhonemeMatch) {
      rawScore = targetPhonemeMatch.score;
    } else if (!isPhrase) {
      rawScore = firstWordAccuracy ?? toFiniteNumber(pron.AccuracyScore) ?? toFiniteNumber(pron.PronScore) ?? avgPhoneme;
    } else if (avgWordScore !== null) {
      const pVal = prosodyScore ?? avgWordScore;
      const blended = avgWordScore * 0.78 + pVal * 0.22;
      const weakWordCount = weakWords.length + omittedWords.length;
      rawScore = blended - weakWordCount * 6;
    } else {
      rawScore = toFiniteNumber(pron.PronScore) ?? toFiniteNumber(pron.AccuracyScore) ?? avgPhoneme;
    }

    if (rawScore === null) {
      return new Response(
        JSON.stringify({
          error: "Azure phản hồi thiếu dữ liệu điểm PronunciationAssessment.",
        }),
        { status: 502, headers: JSON_HEADERS }
      );
    }

    let score = Math.max(0, Math.min(100, Math.round(rawScore)));
    const isUnstressedVowel = (sym) => ["ə", "ər"].includes(cleanIpa(sym));

    // 2. Khóa trần theo âm trọng tâm & tỷ lệ lỗi thực tế
    if (!isIsolatedPhoneme && avgPhoneme !== null) {
      score = Math.min(score, isPhrase ? avgPhoneme + 4 : avgPhoneme);

      if (targetPhonemeMatch && targetPhonemeMatch.score < 70) {
        score = Math.min(score, 76);
      }

      if (!isPhrase) {
        const severeFail = phonemeDetails.find(
          (p) => p.score < 55 && !isUnstressedVowel(p.phoneme)
        );
        if (severeFail) {
          score = Math.min(score, 76);
        }
      } else {
        const totalW = Math.max(1, words.length);
        const weakRatio = (weakWords.length + omittedWords.length) / totalW;
        if (omittedWords.length > 0 || weakRatio >= 0.25) {
          score = Math.min(score, 76);
        }
      }
    }

    // 3. Kiểm tra lỗi đọc nhầm âm vị từ NBestPhonemes
    let primarySub = null;
    if (substitutions.length > 0) {
      const targetSub = targetPhonemeMatch?.heardAs
        ? substitutions.find((s) => s.expected === cleanIpa(targetPhonemeMatch.phoneme))
        : null;
      primarySub = targetSub || substitutions.sort((a, b) => b.gap - a.gap)[0];

      if (targetSub) {
        score = Math.min(score, 74);
      } else if (!isPhrase && primarySub.gap >= 20) {
        score = Math.max(0, score - 10);
        if (primarySub.expectedScore < 65) score = Math.min(score, 78);
      } else if (isPhrase && primarySub.gap >= 20) {
        score = Math.max(0, score - 3);
      }
    }

    // 4. Kiểm tra ngữ điệu câu của Azure
    if (isPhrase && prosodyScore !== null && prosodyScore < 60) {
      score = Math.min(score, 78);
    }

    // 5. Bộ đo trọng âm từ đơn trên sóng WAV
    let stressInfo = null;
    if (!isPhrase && !isIsolatedPhoneme) {
      stressInfo = analyzeWordStress({ ipa, phonemeDetails, samples, sampleRate });
      if (stressInfo && !stressInfo.ok) {
        score = Math.max(0, Math.min(score - 16, 74));
      }
    }

    const stressPassed = !stressInfo || stressInfo.ok;
    const ok = score >= 80 && omittedWords.length === 0 && stressPassed;

    // 6. Tổng hợp nhận xét
    let tip = "";
    if (stressInfo && !stressInfo.ok) {
      tip = `Sai trọng âm! Bạn đang nhấn mạnh vào âm tiết ${stressInfo.detectedSyllable} (${formatPhonemeLabel(
        stressInfo.detectedPhoneme
      )}), nhưng từ "${referenceText}" cần nhấn mạnh và cao giọng hơn ở âm tiết ${
        stressInfo.expectedSyllable
      } (${formatPhonemeLabel(stressInfo.expectedPhoneme)}).`;
    } else if (!ok && primarySub) {
      const posNote = primarySub.isWordFinal ? " ở cuối từ" : "";
      tip = `Âm ${formatPhonemeLabel(primarySub.expected)}${posNote} đang bị đọc thành ${formatPhonemeLabel(
        primarySub.heardAs
      )} (${primarySub.expectedScore}/100). ${lookupPhonemeTip(primarySub.expected, primarySub.isWordFinal)}`;
    } else if (ok) {
      if (primarySub && isPhrase) {
        tip = `Đạt chuẩn (${score}/100)! Âm trọng tâm ${formatPhonemeLabel(
          targetPhonemeMatch?.phoneme || targetPhoneme
        )} rất tốt — chỉ cần chỉnh nhẹ âm ${formatPhonemeLabel(primarySub.expected)} trong từ "${
          primarySub.word
        }" để lên Sao Vàng.`;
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
    } else if (omittedWords.length > 0) {
      tip = `Bạn bị đọc thiếu hoặc nuốt mất từ: "${omittedWords.join(", ")}". Hãy đọc chậm lại và đủ tất cả các từ.`;
    } else if (isPhrase && prosodyScore !== null && prosodyScore < 65) {
      tip = `Ngữ điệu câu còn hơi đều (${Math.round(
        prosodyScore
      )}/100). Hãy nhấn rõ trọng âm ở các từ mang nghĩa chính và nối âm mượt hơn.`;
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
      tip = "Âm tiết hoặc ngữ điệu chưa thật sự tự nhiên, hãy đọc chậm lại một nhịp và nhấn rõ trọng âm.";
    }

    const publicPhonemes = phonemeDetails.map(({ word: w, phoneme, score: s, isWordFinal, heardAs }) => ({
      word: w,
      phoneme,
      score: s,
      isWordFinal,
      ...(heardAs ? { heardAs } : {}),
    }));

    return new Response(
      JSON.stringify({
        ok,
        score,
        heard,
        tip,
        phonemes: publicPhonemes,
        stressInfo,
        prosodyScore: prosodyScore !== null ? Math.round(prosodyScore) : null,
        accuracyScore: Math.round(toFiniteNumber(pron.AccuracyScore) ?? score),
        fluencyScore: Math.round(toFiniteNumber(pron.FluencyScore) ?? score),
        completenessScore: Math.round(toFiniteNumber(pron.CompletenessScore) ?? 100),
        via: "Azure Speech",
        modelUsed: "Azure Speech",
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
