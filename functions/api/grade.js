// Cloudflare Pages Function: /api/grade
// Split Strategy:
// - Phoneme / Word: Scripted Azure Assessment + NBestPhonemes Substitution Check + Acoustic Word Stress (dB/F0)
// - Phrase: Unscripted (Listen-Only) Azure Assessment + Contraction-Aware Word Alignment + Prosody

const JSON_HEADERS = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store",
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

const REQUEST_TIMEOUT_MS = 8500;

// Quy đổi ký hiệu IPA hẹp của Azure về hệ thống 44 âm IPA Oxford của IPA Garden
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

// Các biến thể bản xứ/vùng miền hợp lệ (tránh phạt oan khi kiểm tra NBestPhonemes)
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

const CONTRACTIONS = [
  [/\bi'm\b/g, "i am"],
  [/\bi've\b/g, "i have"],
  [/\bi'll\b/g, "i will"],
  [/\bi'd\b/g, "i would"],
  [/\byou're\b/g, "you are"],
  [/\byou've\b/g, "you have"],
  [/\byou'll\b/g, "you will"],
  [/\byou'd\b/g, "you would"],
  [/\bwe're\b/g, "we are"],
  [/\bwe've\b/g, "we have"],
  [/\bwe'll\b/g, "we will"],
  [/\bwe'd\b/g, "we would"],
  [/\bthey're\b/g, "they are"],
  [/\bthey've\b/g, "they have"],
  [/\bthey'll\b/g, "they will"],
  [/\bthey'd\b/g, "they would"],
  [/\bshe's\b/g, "she is"],
  [/\bhe's\b/g, "he is"],
  [/\bit's\b/g, "it is"],
  [/\bthat's\b/g, "that is"],
  [/\bthere's\b/g, "there is"],
  [/\bwhat's\b/g, "what is"],
  [/\bwho's\b/g, "who is"],
  [/\blet's\b/g, "let us"],
  [/\bdon't\b/g, "do not"],
  [/\bdoesn't\b/g, "does not"],
  [/\bdidn't\b/g, "did not"],
  [/\bcan't\b/g, "can not"],
  [/\bcannot\b/g, "can not"],
  [/\bwon't\b/g, "will not"],
  [/\bwouldn't\b/g, "would not"],
  [/\bcouldn't\b/g, "could not"],
  [/\bshouldn't\b/g, "should not"],
  [/\bisn't\b/g, "is not"],
  [/\baren't\b/g, "are not"],
  [/\bwasn't\b/g, "was not"],
  [/\bweren't\b/g, "were not"],
  [/\bhaven't\b/g, "have not"],
  [/\bhasn't\b/g, "has not"],
  [/\bhadn't\b/g, "had not"],
];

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

function getSpeechConfigs(env) {
  const rawKeys = String(env.AZURE_SPEECH_KEY || "")
    .split(/[\n,;]+/)
    .map((k) => k.trim())
    .filter(Boolean);
  const region = String(env.AZURE_SPEECH_REGION || "japaneast").trim().toLowerCase();
  return rawKeys.map((key) => ({ key, region }));
}

function normalizeText(str) {
  let s = String(str || "").toLowerCase().replace(/[\u2018\u2019]/g, "'");
  for (const [re, rep] of CONTRACTIONS) {
    s = s.replace(re, rep);
  }
  return s
    .replace(/-/g, " ")
    .replace(/[^a-z0-9\s]/g, "")
    .replace(/\s+/g, " ")
    .trim();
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
// 1. So khớp câu nghe mù (Unscripted Phrase Alignment)
// =========================================================
function alignPhraseTokens(expectedStr, heardStr, targetWord = "") {
  const expTokens = normalizeText(expectedStr).split(" ").filter(Boolean);
  const hrdTokens = normalizeText(heardStr).split(" ").filter(Boolean);

  if (!expTokens.length) {
    return { matchRatio: 1, missingWords: [], wrongWords: [], targetWordMatched: true };
  }
  if (!hrdTokens.length) {
    return { matchRatio: 0, missingWords: expTokens, wrongWords: [], targetWordMatched: false };
  }

  // Trường hợp tách/gộp từ ghép (vd: "seashells" vs "sea shells")
  if (expTokens.join("") === hrdTokens.join("")) {
    return { matchRatio: 1, missingWords: [], wrongWords: [], targetWordMatched: true };
  }

  const m = expTokens.length;
  const n = hrdTokens.length;
  const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));

  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      if (expTokens[i - 1] === hrdTokens[j - 1]) {
        dp[i][j] = dp[i - 1][j - 1] + 1;
      } else {
        dp[i][j] = Math.max(dp[i - 1][j], dp[i][j - 1]);
      }
    }
  }

  // Truy ngược LCS để biết chính xác từ nào bị thiếu / từ nào bị nghe nhầm
  const matchedExp = new Set();
  const matchedHrd = new Set();
  let i = m;
  let j = n;
  while (i > 0 && j > 0) {
    if (expTokens[i - 1] === hrdTokens[j - 1]) {
      matchedExp.add(i - 1);
      matchedHrd.add(j - 1);
      i--;
      j--;
    } else if (dp[i - 1][j] >= dp[i][j - 1]) {
      i--;
    } else {
      j--;
    }
  }

  const missingWords = [];
  for (let idx = 0; idx < m; idx++) {
    if (!matchedExp.has(idx)) missingWords.push(expTokens[idx]);
  }
  const wrongWords = [];
  for (let idx = 0; idx < n; idx++) {
    if (!matchedHrd.has(idx)) wrongWords.push(hrdTokens[idx]);
  }

  // Kiểm tra từ trọng tâm (targetWord) trong câu có được máy nghe ra đúng không
  const targetNorm = normalizeText(targetWord);
  let targetWordMatched = true;
  if (targetNorm) {
    const targetIndices = [];
    for (let idx = 0; idx < m; idx++) {
      if (expTokens[idx] === targetNorm || expTokens[idx].startsWith(targetNorm)) {
        targetIndices.push(idx);
      }
    }
    if (targetIndices.length > 0) {
      targetWordMatched = targetIndices.some((idx) => matchedExp.has(idx));
    }
  }

  const common = dp[m][n];
  const matchRatio = common / Math.max(m, n);

  return { matchRatio, missingWords, wrongWords, targetWordMatched };
}

// =========================================================
// 2. Bắt lỗi đọc nhầm sang âm khác qua NBestPhonemes (có ngưỡng an toàn)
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
  // Chỉ kết luận đọc nhầm âm khi âm nghe nhầm vượt rõ rệt âm mục tiêu (>= 15 điểm) và âm mục tiêu chưa đạt chuẩn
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
// 3. Giải mã WAV PCM & Bộ đo trọng âm từ đơn (dB + F0)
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

async function callAzurePronunciation({ key, region, referenceText, wavBytes, sampleRate, isPhrase }) {
  // Tab Câu: Nghe mù (Unscripted, ReferenceText: "") + Prosody
  // Tab Từ / Âm: Có đáp án (Scripted) + NBestPhonemeCount: 5
  const assessmentConfig = isPhrase
    ? {
        ReferenceText: "",
        GradingSystem: "HundredMark",
        Granularity: "Phoneme",
        Dimension: "Comprehensive",
        PhonemeAlphabet: "IPA",
        EnableProsodyAssessment: true,
      }
    : {
        ReferenceText: referenceText,
        GradingSystem: "HundredMark",
        Granularity: "Phoneme",
        Dimension: "Comprehensive",
        EnableMiscue: true,
        PhonemeAlphabet: "IPA",
        NBestPhonemeCount: 5,
        EnableProsodyAssessment: false,
      };

  const url = `https://${encodeURIComponent(
    region
  )}.stt.speech.microsoft.com/speech/recognition/conversation/cognitiveservices/v1?language=en-US&format=detailed`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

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
      throw new Error("Quá thời gian phản hồi từ Azure Speech (timeout).");
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

export async function onRequestOptions() {
  return new Response(null, { status: 204, headers: JSON_HEADERS });
}

export async function onRequestGet({ env }) {
  const configs = getSpeechConfigs(env);
  return new Response(
    JSON.stringify({
      ok: true,
      engine: "Azure Speech (Scripted Word + Unscripted Phrase)",
      configured: configs.length > 0,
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

    const wavBytes = base64ToUint8Array(audioBase64);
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

    let azureData = null;
    let lastError = "Không kết nối được Azure Speech.";

    for (let i = 0; i < configs.length; i++) {
      try {
        azureData = await callAzurePronunciation({
          key: configs[i].key,
          region: configs[i].region,
          referenceText,
          wavBytes,
          sampleRate,
          isPhrase,
        });
        break;
      } catch (err) {
        lastError = `[Azure Key #${i + 1}] ${err.message || "Lỗi mạng"}`;
        if (err.status !== 429 && err.status !== 401 && err.status !== 403 && err.status < 500) {
          break;
        }
      }
    }

    if (!azureData) {
      return new Response(JSON.stringify({ error: lastError }), {
        status: 502,
        headers: JSON_HEADERS,
      });
    }

    const status = String(azureData.RecognitionStatus || "");
    const best = azureData.NBest?.[0];

    if (status !== "Success" || !best) {
      const isoHint = isIsolatedPhoneme
        ? ` Ở tab Âm, hãy đọc luôn từ mẫu "${referenceText}" để Azure đo chuẩn âm ${formatPhonemeLabel(targetPhoneme)}.`
        : "";
      return new Response(
        JSON.stringify({
          error: `Azure chưa nhận diện được giọng đọc (${status || "NoMatch"}). Hãy đọc rõ gần micro hơn.${isoHint}`,
        }),
        { status: 422, headers: JSON_HEADERS }
      );
    }

    const heard = String(best.Display || azureData.DisplayText || "").trim();
    const heardLexical = String(best.Lexical || heard).trim();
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
        const sub = !isPhrase ? detectPhonemeSubstitution(pSym, pScore, nBestList) : null;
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

    // 1. Lấy điểm nền theo từng cấp độ
    let rawScore = null;
    if (isIsolatedPhoneme && targetPhonemeMatch) {
      rawScore = targetPhonemeMatch.score;
    } else if (!isPhrase) {
      rawScore = firstWordAccuracy ?? toFiniteNumber(pron.AccuracyScore) ?? toFiniteNumber(pron.PronScore) ?? avgPhoneme;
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
    let stressInfo = null;
    let phraseCheck = null;
    let primarySub = null;
    let ok = false;
    let tip = "";

    const isUnstressedVowel = (sym) => ["ə", "ər"].includes(cleanIpa(sym));

    // =========================================================
    // NHÁNH A: TAB CÂU (UNSCRIPTED — NGHE MÙ 100%)
    // =========================================================
    if (isPhrase) {
      if (avgPhoneme !== null) {
        score = Math.min(score, avgPhoneme + 4);
      }

      phraseCheck = alignPhraseTokens(referenceText, heardLexical, targetWord);
      const exactPhraseMatch =
        phraseCheck.missingWords.length === 0 && phraseCheck.wrongWords.length === 0;

      if (!exactPhraseMatch) {
        const matchCap = Math.max(25, Math.round(phraseCheck.matchRatio * 86));
        score = Math.min(score, matchCap);
      }

      if (!phraseCheck.targetWordMatched) {
        score = Math.min(score, 68);
      }

      if (prosodyScore !== null && prosodyScore < 60) {
        score = Math.min(score, 78);
      }

      ok = score >= 80 && exactPhraseMatch && phraseCheck.targetWordMatched;

      if (!phraseCheck.targetWordMatched) {
        const wrongNote = phraseCheck.wrongWords.length
          ? ` (máy nghe nhầm thành: "${phraseCheck.wrongWords.slice(0, 3).join(", ")}")`
          : "";
        tip = `Nghe mù chưa nhận ra từ trọng tâm "${targetWord}"${wrongNote}. Hãy đọc rõ âm ${formatPhonemeLabel(
          targetPhoneme
        )} và bật đủ âm cuối của từ này!`;
      } else if (!exactPhraseMatch) {
        const parts = [];
        if (phraseCheck.missingWords.length) {
          parts.push(`thiếu/nuốt từ: ${phraseCheck.missingWords.slice(0, 4).join(", ")}`);
        }
        if (phraseCheck.wrongWords.length) {
          parts.push(`nghe lệch sang: ${phraseCheck.wrongWords.slice(0, 4).join(", ")}`);
        }
        tip = `Nghe mù phát hiện chưa khớp hoàn toàn câu mẫu (${parts.join(" • ")}). Hãy đọc rõ từng từ khóa và giữ đủ âm cuối.`;
      } else if (ok) {
        if (prosodyScore !== null && prosodyScore < 75) {
          tip = `Nghe mù khớp 100% câu mẫu (${score}/100), nhưng ngữ điệu còn hơi đều (Ngữ điệu: ${Math.round(
            prosodyScore
          )}/100). Hãy lên xuống giọng và nhấn rõ từ khóa hơn!`;
        } else if (targetPhonemeMatch && targetPhonemeMatch.score >= 80) {
          tip = `Quá chuẩn! Nghe mù bắt trúng 100% câu mẫu, âm trọng tâm ${formatPhonemeLabel(
            targetPhonemeMatch.phoneme
          )} đạt ${targetPhonemeMatch.score}/100 và ngữ điệu rất tự nhiên.`;
        } else {
          tip = "Nghe mù khớp 100% câu mẫu, phát âm rõ ràng và giữ nhịp điệu rất tốt!";
        }
      } else if (prosodyScore !== null && prosodyScore < 65) {
        tip = `Câu đã khớp chữ nhưng ngữ điệu còn cứng (${Math.round(
          prosodyScore
        )}/100). Hãy nối âm mượt hơn và nhấn trọng âm vào các từ mang nghĩa chính.`;
      } else if (weakestPhoneme && weakestPhoneme.score < 80) {
        const posNote = weakestPhoneme.isWordFinal ? " ở cuối từ" : "";
        tip = `Khớp chữ nhưng âm ${formatPhonemeLabel(weakestPhoneme.phoneme)}${posNote} trong từ "${
          weakestPhoneme.word
        }" còn yếu (${weakestPhoneme.score}/100). ${lookupPhonemeTip(
          weakestPhoneme.phoneme,
          weakestPhoneme.isWordFinal
        )}`;
      } else {
        tip = "Đã nghe ra đúng câu nhưng độ rõ âm vị chưa chạm mốc 80. Hãy đọc chậm lại một chút và giữ rõ âm cuối.";
      }
    }

    // =========================================================
    // NHÁNH B: TAB ÂM & TỪ ĐƠN (SCRIPTED + NBEST + TRỌNG ÂM WAV)
    // =========================================================
    else {
      if (!isIsolatedPhoneme && avgPhoneme !== null) {
        score = Math.min(score, avgPhoneme);
        if (targetPhonemeMatch && targetPhonemeMatch.score < 70) {
          score = Math.min(score, 76);
        }
        const severeFail = phonemeDetails.find(
          (p) => p.score < 55 && !isUnstressedVowel(p.phoneme)
        );
        if (severeFail) {
          score = Math.min(score, 76);
        }
      }

      // Kiểm tra lỗi đọc nhầm âm vị từ NBestPhonemes
      if (substitutions.length > 0) {
        const targetSub = targetPhonemeMatch?.heardAs
          ? substitutions.find((s) => s.expected === cleanIpa(targetPhonemeMatch.phoneme))
          : null;
        primarySub = targetSub || substitutions.sort((a, b) => b.gap - a.gap)[0];

        if (targetSub) {
          score = Math.min(score, 74);
        } else if (primarySub.gap >= 20) {
          score = Math.max(0, score - 10);
          if (primarySub.expectedScore < 65) score = Math.min(score, 78);
        }
      }

      // Kiểm tra đọc nhầm sang từ khác (giữ ngoại lệ cho từ đồng âm)
      const validWordSet = new Set([
        normalizeText(referenceText),
        ...(Array.isArray(homophones) ? homophones.map(normalizeText).filter(Boolean) : []),
      ]);
      const isMatchedWord = validWordSet.has(normalizeText(heardLexical)) || validWordSet.has(normalizeText(heard));

      if (!isIsolatedPhoneme && !isMatchedWord) {
        score = Math.min(score, 62);
      }

      // Bộ đo trọng âm từ đơn theo dấu ˈ trên sóng WAV
      if (!isIsolatedPhoneme && isMatchedWord) {
        stressInfo = analyzeWordStress({ ipa, phonemeDetails, samples, sampleRate });
        if (stressInfo && !stressInfo.ok) {
          score = Math.max(0, Math.min(score - 16, 74));
        }
      }

      const stressPassed = !stressInfo || stressInfo.ok;
      ok = score >= 80 && omittedWords.length === 0 && stressPassed;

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
        if (targetPhonemeMatch && targetPhonemeMatch.score >= 80) {
          tip = `Chuẩn xác! Âm trọng tâm ${formatPhonemeLabel(targetPhonemeMatch.phoneme)} đạt ${targetPhonemeMatch.score}/100, khẩu hình và trọng âm rất tốt.`;
        } else if (targetPhonemeMatch) {
          tip = `Đạt chuẩn (${score}/100)! Âm trọng tâm ${formatPhonemeLabel(targetPhonemeMatch.phoneme)} đạt ${targetPhonemeMatch.score}/100 — trau chuốt thêm chút khẩu hình để lên Sao Vàng.`;
        } else if (weakestPhoneme && weakestPhoneme.score < 78 && !isUnstressedVowel(weakestPhoneme.phoneme)) {
          tip = `Đạt chuẩn (${score}/100)! Để tự nhiên hơn nữa, bạn có thể đọc rõ thêm âm ${formatPhonemeLabel(weakestPhoneme.phoneme)} (${weakestPhoneme.score}/100).`;
        } else {
          tip = "Phát âm chuẩn xác, rõ âm tiết và đúng trọng âm!";
        }
      } else if (isIsolatedPhoneme) {
        tip = targetPhonemeMatch
          ? `Âm trọng tâm ${formatPhonemeLabel(targetPhonemeMatch.phoneme)} trong "${referenceText}" mới đạt ${targetPhonemeMatch.score}/100. ${lookupPhonemeTip(targetPhonemeMatch.phoneme, targetPhonemeMatch.isWordFinal)}`
          : `Để Azure đo chuẩn âm ${formatPhonemeLabel(targetPhoneme)}, bạn hãy đọc từ mẫu "${referenceText}" nhé.`;
      } else if (!isMatchedWord) {
        const targetTip = weakestPhoneme ? lookupPhonemeTip(weakestPhoneme.phoneme, weakestPhoneme.isWordFinal) : "";
        tip = `Hệ thống nghe thành "${heard}" thay vì "${referenceText}". ${targetTip}`;
      } else if (targetPhonemeMatch && targetPhonemeMatch.score < 78) {
        tip = `Âm trọng tâm ${formatPhonemeLabel(targetPhonemeMatch.phoneme)} mới đạt ${targetPhonemeMatch.score}/100. ${lookupPhonemeTip(
          targetPhonemeMatch.phoneme,
          targetPhonemeMatch.isWordFinal
        )}`;
      } else if (weakestPhoneme && weakestPhoneme.score < 80) {
        const posNote = weakestPhoneme.isWordFinal ? " ở cuối từ" : "";
        tip = `Âm ${formatPhonemeLabel(weakestPhoneme.phoneme)}${posNote} bị yếu (${weakestPhoneme.score}/100). ${lookupPhonemeTip(
          weakestPhoneme.phoneme,
          weakestPhoneme.isWordFinal
        )}`;
      } else {
        tip = "Âm tiết hoặc trọng âm chưa thật sự sắc nét, hãy đọc chậm lại một nhịp và nhấn rõ âm chính.";
      }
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
        unscripted: Boolean(isPhrase),
        phonemes: publicPhonemes,
        stressInfo,
        phraseCheck,
        prosodyScore: prosodyScore !== null ? Math.round(prosodyScore) : null,
        accuracyScore: Math.round(toFiniteNumber(pron.AccuracyScore) ?? score),
        fluencyScore: Math.round(toFiniteNumber(pron.FluencyScore) ?? score),
        completenessScore: isPhrase
          ? Math.round((phraseCheck?.matchRatio ?? 1) * 100)
          : Math.round(toFiniteNumber(pron.CompletenessScore) ?? 100),
        modelUsed: isPhrase ? "Azure Nghe Mù" : "Azure Speech",
      }),
      { status: 200, headers: JSON_HEADERS }
    );
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err.message || "Lỗi xử lý yêu cầu chấm điểm Azure Speech." }),
      { status: 500, headers: JSON_HEADERS }
    );
  }
}
