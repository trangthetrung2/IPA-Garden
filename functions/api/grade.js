// Cloudflare Pages Function: /api/grade
// Gemini 3.5 Flash Lite + Blind Acoustic & Stress Audit (Word & Phrase) + Deterministic JS Stress/Accent Caps + Multi-Key Rotation

const JSON_HEADERS = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store",
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

const DEFAULT_MODEL = "gemini-3.5-flash-lite";
const THINKING_BUDGET_TOKENS = 512;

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
  [/\bcancelled\b/g, "canceled"],
  [/\bcolour\b/g, "color"],
  [/\bfavourite\b/g, "favorite"],
];

function normalizeForMatch(str) {
  let s = String(str || "").toLowerCase().replace(/[\u2018\u2019]/g, "'");
  for (let i = 0; i < CONTRACTIONS.length; i++) {
    s = s.replace(CONTRACTIONS[i][0], CONTRACTIONS[i][1]);
  }
  return s
    .replace(/-/g, " ")
    .replace(/[^a-z0-9\s]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function analyzePhraseCoverage(targetText, heardText) {
  const targetTokens = normalizeForMatch(targetText).split(" ").filter(Boolean);
  const heardTokens = normalizeForMatch(heardText).split(" ").filter(Boolean);
  const m = targetTokens.length;
  const n = heardTokens.length;

  if (m === 0) {
    return { coverage: 1, matchedCount: 0, totalCount: 0, missingWords: [] };
  }

  const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      dp[i][j] =
        targetTokens[i - 1] === heardTokens[j - 1]
          ? dp[i - 1][j - 1] + 1
          : Math.max(dp[i - 1][j], dp[i][j - 1]);
    }
  }

  const matchedIndices = new Set();
  let i = m;
  let j = n;
  while (i > 0 && j > 0) {
    if (targetTokens[i - 1] === heardTokens[j - 1]) {
      matchedIndices.add(i - 1);
      i--;
      j--;
    } else if (dp[i - 1][j] >= dp[i][j - 1]) {
      i--;
    } else {
      j--;
    }
  }

  const missingWords = [];
  for (let k = 0; k < m; k++) {
    if (!matchedIndices.has(k)) missingWords.push(targetTokens[k]);
  }

  const matchedCount = dp[m][n];
  return {
    coverage: matchedCount / m,
    matchedCount,
    totalCount: m,
    missingWords,
  };
}

// Parse primary stress syllable index from IPA string (e.g. "/kəmˈpeər/" -> 2, "/ˈoʊt.miːl/" -> 1)
function analyzeExpectedWordStress(ipa) {
  const cleaned = String(ipa || "")
    .replace(/^\/+|\/+$/g, "")
    .replace(/^\[+\vert{}\]+$/g, "")
    .trim();
  if (!cleaned) return { totalSyllables: 0, primarySyllable: 0 };

  const vowelRegex = /[aeiouɑɒɔəɛɜɪʊʌæ]+/gi;
  const allMatches = cleaned.match(vowelRegex) || [];
  const totalSyllables = allMatches.length;

  const stressPos = cleaned.search(/[ˈ']/);
  if (stressPos === -1 || totalSyllables < 2) {
    return { totalSyllables, primarySyllable: totalSyllables === 1 ? 1 : 0 };
  }

  const beforeStress = cleaned.slice(0, stressPos);
  const syllablesBefore = (beforeStress.match(vowelRegex) || []).length;
  return {
    totalSyllables,
    primarySyllable: syllablesBefore + 1,
  };
}

function parseSyllableOrdinal(label) {
  const s = String(label || "").toLowerCase().trim();
  if (s.startsWith("1")) return 1;
  if (s.startsWith("2")) return 2;
  if (s.startsWith("3")) return 3;
  if (s.startsWith("4")) return 4;
  return 0;
}

function maskSensitiveError(msg) {
  return String(msg || "Lỗi mạng").replace(/key=[^&\s"']+/gi, "key=***");
}

function getApiKeys(env) {
  const raw = String(env.GEMINI_API_KEY || "");
  return raw
    .split(/[\n,;]+/)
    .map((k) => k.trim())
    .filter(Boolean);
}

function normalizeAudioMimeType(rawMime) {
  const base = String(rawMime || "audio/webm")
    .split(";")[0]
    .trim()
    .toLowerCase();
  if (base === "audio/x-wav") return "audio/wav";
  if (base === "audio/m4a" || base === "audio/x-m4a") return "audio/mp4";
  const allowed = new Set([
    "audio/wav",
    "audio/webm",
    "audio/mp4",
    "audio/ogg",
    "audio/mpeg",
    "audio/mp3",
    "audio/aac",
    "audio/flac",
  ]);
  return allowed.has(base) ? base : "audio/webm";
}

function modelSupportsThinking(modelName) {
  return /gemini-(2\.5|3|4)/i.test(String(modelName || ""));
}

function getApiBase() {
  return (
    "https://" +
    ["generativelanguage", "googleapis", "com"].join(".") +
    "/v1beta/models/"
  );
}

function buildGeminiPayload(prompt, mimeType, audioBase64, useThinking) {
  const generationConfig = {
    temperature: 0,
    responseMimeType: "application/json",
  };
  if (useThinking) {
    generationConfig.thinkingConfig = {
      thinkingBudget: THINKING_BUDGET_TOKENS,
    };
  }
  return {
    contents: [
      {
        role: "user",
        parts: [
          {
            inline_data: {
              mime_type: mimeType,
              data: audioBase64,
            },
          },
          { text: prompt },
        ],
      },
    ],
    generationConfig,
  };
}

function extractJsonObject(rawText) {
  const cleaned = String(rawText || "")
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    if (start !== -1 && end > start) {
      return JSON.parse(cleaned.slice(start, end + 1));
    }
    throw new Error("Không parse được JSON phản hồi từ model.");
  }
}

async function callGeminiOnce(endpoint, prompt, cleanMimeType, audioBase64, thinkingState) {
  let res = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(
      buildGeminiPayload(prompt, cleanMimeType, audioBase64, thinkingState.enabled)
    ),
  });

  let data = await res.json().catch(() => ({}));

  if (!res.ok && res.status === 400 && thinkingState.enabled) {
    const errDetail = String(data?.error?.message || "");
    if (/thinking|budget|generationconfig|unknown name/i.test(errDetail)) {
      thinkingState.enabled = false;
      res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(buildGeminiPayload(prompt, cleanMimeType, audioBase64, false)),
      });
      data = await res.json().catch(() => ({}));
    }
  }

  if (!res.ok) {
    const errDetail = maskSensitiveError(data?.error?.message || `HTTP ${res.status}`);
    const err = new Error(errDetail);
    err.status = res.status;
    throw err;
  }

  const candidate = data?.candidates?.[0];
  const parts = candidate?.content?.parts || [];
  const textPart =
    parts.find((p) => typeof p.text === "string" && !p.thought && p.text.trim()) ||
    parts[parts.length - 1];
  const rawText = String(textPart?.text || "").trim();

  if (!rawText) {
    throw new Error("Phản hồi rỗng từ model.");
  }

  return extractJsonObject(rawText);
}

async function runAcrossKeys({
  keys,
  modelName,
  prompt,
  cleanMimeType,
  audioBase64,
  enableThinking,
}) {
  const apiBase = getApiBase();
  const thinkingState = {
    enabled: Boolean(enableThinking && modelSupportsThinking(modelName)),
  };
  const startIdx = Math.floor(Math.random() * keys.length);
  let lastError = "Không gọi được Gemini API.";

  for (let offset = 0; offset < keys.length; offset++) {
    const idx = (startIdx + offset) % keys.length;
    const apiKey = keys[idx];
    const endpoint =
      apiBase +
      encodeURIComponent(modelName) +
      ":generateContent?key=" +
      encodeURIComponent(apiKey);

    try {
      const obj = await callGeminiOnce(
        endpoint,
        prompt,
        cleanMimeType,
        audioBase64,
        thinkingState
      );
      return { ok: true, data: obj, modelUsed: modelName, keyIndex: idx + 1 };
    } catch (err) {
      const errDetail = maskSensitiveError(err.message || "Lỗi mạng");
      lastError = `[${modelName} | Key #${idx + 1}] ${errDetail}`;
      if (err.status === 400 && !/api[_\s]?key|quota|limit|not found/i.test(errDetail)) {
        break;
      }
    }
  }

  return { ok: false, error: lastError };
}

export async function onRequestOptions() {
  return new Response(null, { status: 204, headers: JSON_HEADERS });
}

export async function onRequestGet({ env }) {
  const keys = getApiKeys(env);
  const model = env.GEMINI_MODEL || DEFAULT_MODEL;
  return new Response(
    JSON.stringify({
      ok: true,
      configured: keys.length > 0,
      keyCount: keys.length,
      model,
      thinkingEnabled: modelSupportsThinking(model),
      thinkingBudget: THINKING_BUDGET_TOKENS,
      blindWordAndPhraseAudit: true,
    }),
    { status: 200, headers: JSON_HEADERS }
  );
}

export async function onRequestPost({ request, env }) {
  try {
    const keys = getApiKeys(env);
    if (!keys.length) {
      return new Response(
        JSON.stringify({
          error: "Chưa cấu hình GEMINI_API_KEY trên Cloudflare Pages (Environment Variables).",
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
      isPhrase = false,
      mimeType = "audio/webm",
      audioBase64 = "",
    } = body || {};

    const targetText = String(text || word || "").trim();
    if (!targetText || !audioBase64) {
      return new Response(
        JSON.stringify({ error: "Thiếu dữ liệu âm thanh hoặc từ/câu mục tiêu." }),
        { status: 400, headers: JSON_HEADERS }
      );
    }

    const model = env.GEMINI_MODEL || DEFAULT_MODEL;
    const cleanMimeType = normalizeAudioMimeType(mimeType);

    let blindHeard = null;
    let coverageInfo = null;
    let blindWordAudit = null;

    // STEP 1A (Phrase): Blind verbatim transcription without showing target sentence
    if (isPhrase) {
      const blindRes = await runAcrossKeys({
        keys,
        modelName: model,
        prompt: buildBlindTranscriptionPrompt(),
        cleanMimeType,
        audioBase64,
        enableThinking: false,
      });

      if (!blindRes.ok) {
        return new Response(
          JSON.stringify({
            error: `Không chép mù được (${keys.length} key). Chi tiết: ${blindRes.error}`,
          }),
          { status: 502, headers: JSON_HEADERS }
        );
      }

      blindHeard = String(blindRes.data.heard || "").trim();

      if (!blindHeard) {
        return new Response(
          JSON.stringify({
            ok: false,
            score: 0,
            heard: "",
            tip: "Chưa nghe thấy giọng đọc rõ ràng. Hãy đọc to và rõ hơn gần micro.",
          }),
          { status: 200, headers: JSON_HEADERS }
        );
      }

      coverageInfo = analyzePhraseCoverage(targetText, blindHeard);
    }

    // STEP 1B (Single Word): Blind acoustic, stress & Vietnamese tone audit WITHOUT showing target word
    if (!isPhrase && !isIsolatedPhoneme) {
      const wordAuditRes = await runAcrossKeys({
        keys,
        modelName: model,
        prompt: buildBlindWordAcousticAuditPrompt(),
        cleanMimeType,
        audioBase64,
        enableThinking: false,
      });

      if (wordAuditRes.ok && wordAuditRes.data) {
        blindWordAudit = {
          heard: String(wordAuditRes.data.heard || "").trim(),
          stressedSyllable: String(wordAuditRes.data.stressedSyllable || "").trim(),
          vietnameseToneOrAccent: String(
            wordAuditRes.data.vietnameseToneOrAccent || "none"
          )
            .toLowerCase()
            .trim(),
          acousticNotes: String(wordAuditRes.data.acousticNotes || "").trim(),
        };

        if (!blindWordAudit.heard) {
          return new Response(
            JSON.stringify({
              ok: false,
              score: 0,
              heard: "",
              tip: "Chưa nghe thấy giọng đọc rõ ràng. Hãy đọc to và rõ hơn gần micro.",
            }),
            { status: 200, headers: JSON_HEADERS }
          );
        }
      }
    }

    // STEP 2 (All modes): Strict phonetic grading using blind acoustic evidence
    const prompt = buildStrictRubricPrompt({
      targetText,
      targetWord,
      ipa,
      targetPhoneme,
      isIsolatedPhoneme,
      isPhrase,
      blindHeard,
      coverageInfo,
      blindWordAudit,
    });

    const gradeRes = await runAcrossKeys({
      keys,
      modelName: model,
      prompt,
      cleanMimeType,
      audioBase64,
      enableThinking: true,
    });

    if (!gradeRes.ok) {
      return new Response(
        JSON.stringify({
          error: `Không chấm được (${keys.length} key). Chi tiết: ${gradeRes.error}`,
        }),
        { status: 502, headers: JSON_HEADERS }
      );
    }

    const obj = gradeRes.data;
    let score = Math.max(0, Math.min(100, Math.round(Number(obj.score) || 0)));
    const heard =
      isPhrase && blindHeard !== null
        ? blindHeard
        : String(obj.heard || blindWordAudit?.heard || "").trim();
    let ok = score >= 80 && Boolean(obj.ok !== false);
    let tip = String(obj.tip || (ok ? "Phát âm chuẩn xác!" : "Cần chỉnh lại khẩu hình.")).trim();

    // Deterministic JS enforcement for Phrase coverage
    if (isPhrase && coverageInfo && coverageInfo.totalCount >= 2 && coverageInfo.coverage < 1) {
      const maxAllowed = Math.min(75, Math.round(coverageInfo.coverage * 100));
      if (score > maxAllowed) {
        score = maxAllowed;
      }
      ok = false;
      if (coverageInfo.missingWords.length && !/thiếu|bỏ sót|chưa đọc/i.test(tip)) {
        const missingPreview = coverageInfo.missingWords.slice(0, 5).join(", ");
        tip = `Bạn đọc thiếu từ (${missingPreview}). ${tip}`;
      }
    }

    // Deterministic JS enforcement for Single Word lexical stress & Vietnamese L1 tone/accent
    if (!isPhrase && !isIsolatedPhoneme && blindWordAudit) {
      const expectedStress = analyzeExpectedWordStress(ipa);
      const heardStressOrd = parseSyllableOrdinal(blindWordAudit.stressedSyllable);
      const isFlatStress = /flat|equal/i.test(blindWordAudit.stressedSyllable);

      // 1. Wrong primary stress on multi-syllable word (e.g. "CỐM phè" instead of "com-PARE")
      if (
        expectedStress.totalSyllables >= 2 &&
        expectedStress.primarySyllable > 0 &&
        ((heardStressOrd > 0 && heardStressOrd !== expectedStress.primarySyllable) || isFlatStress)
      ) {
        if (score > 58) score = 58;
        ok = false;
        if (!/trọng âm|nhấn/i.test(tip)) {
          tip = `Sai trọng âm (từ này phải nhấn mạnh âm tiết thứ ${expectedStress.primarySyllable}, không nhấn âm tiết ${heardStressOrd || 1} hay đọc ngang). ${tip}`;
        }
      }

      // 2. Heavy Vietnamese tonal contour or L1 vowel/ending substitution detected blindly
      if (blindWordAudit.vietnameseToneOrAccent === "heavy") {
        if (score > 60) score = 60;
        ok = false;
      } else if (blindWordAudit.vietnameseToneOrAccent === "mild") {
        if (score > 74) score = 74;
        ok = false;
      }
    }

    return new Response(
      JSON.stringify({
        ok,
        score,
        heard,
        tip,
        modelUsed: gradeRes.modelUsed,
      }),
      { status: 200, headers: JSON_HEADERS }
    );
  } catch (err) {
    return new Response(
      JSON.stringify({ error: maskSensitiveError(err.message || "Lỗi xử lý yêu cầu chấm điểm.") }),
      { status: 500, headers: JSON_HEADERS }
    );
  }
}

function buildBlindTranscriptionPrompt() {
  return `Listen carefully to the audio clip and transcribe ONLY the exact English words physically spoken and audible.
STRICT RULES:
- Do NOT guess, infer, correct grammar, or add any unspoken words.
- If a word is skipped or cut off, do NOT fill it in.
- If the audio contains only silence, breathing, or background noise without English speech, return {"heard": ""}.
Return ONLY valid JSON: {"heard": "..."}`;
}

function buildBlindWordAcousticAuditPrompt() {
  return `You are a blind phonetician analyzing a single spoken word WITHOUT knowing the target spelling. Listen purely to the raw acoustics (pitch contour, syllable loudness, vowel quality, consonant aspiration, and endings).

Analyze and return ONLY valid JSON:
- "heard": the closest English word or phonetic spelling of what was physically spoken (return "" if silence/noise only)
- "stressedSyllable": which syllable actually had the highest pitch, volume, and duration? Must be one of: "1st", "2nd", "3rd", "4th", "flat_equal", or "single_syllable"
- "vietnameseToneOrAccent": "heavy" if you hear Vietnamese lexical tones (e.g., sharp high-rising sắc tone, low-falling huyền tone, glottal nặng tone), unreduced full vowels instead of schwa /ə/, dark-/l/ turned into "u/o", or unaspirated stops; "mild" if slight Vietnamese accent; "none" ONLY if natural English prosody and articulation
- "acousticNotes": 1 short sentence describing the exact pitch pattern, vowel sounds, and ending consonants heard.`;
}

function buildStrictRubricPrompt({
  targetText,
  targetWord,
  ipa,
  targetPhoneme,
  isIsolatedPhoneme,
  isPhrase,
  blindHeard = null,
  coverageInfo = null,
  blindWordAudit = null,
}) {
  const antiSilenceRule = `
CRITICAL SILENCE & NOISE CHECK FIRST:
- Listen carefully to the raw audio waveform. If the audio contains ONLY silence, breathing, background fan/room noise, tapping, or unintelligible mumbling without actual English speech, you MUST immediately return:
  {"heard": "", "flaws": "silence or noise only", "score": 0, "ok": false, "tip": "Chưa nghe thấy giọng đọc rõ ràng. Hãy đọc to và rõ hơn gần micro."}
- NEVER hallucinate or guess the target word/phrase from silence.`;

  const vietnameseL1Catalog = `
MANDATORY VIETNAMESE L1 INTERFERENCE CHECKLIST (INSPECT EVERY DETAIL):
1. Vietnamese Tonal Contour & Wrong Lexical Stress (LỖI DẤU THANH & NGƯỢC TRỌNG ÂM):
   - Applying Vietnamese tones (dấu sắc high-rising, dấu huyền low-falling, dấu nặng glottalized) onto English syllables (e.g. "compare" read as "cốm phè" with high pitch on 1st syllable and falling pitch on 2nd instead of weak /kəm/ + stressed /ˈpeər/) is a MAJOR error. Cap score <= 58 (FAIL).
   - Failing to reduce unstressed syllables to weak schwa /ə/ or /ɪ/ (e.g. pronouncing "com-" as full Vietnamese "cốm/com" instead of weak /kəm/) caps score <= 65 (FAIL).
2. Dark /l/ vocalization (LỖI NUỐT ÂM /l/ CUỐI):
   - Turning syllable-final or word-final /l/ into Vietnamese "u/o/w" without tongue-tip contact on the alveolar ridge (e.g., "oatmeal" -> "ấu miu", "meal" -> "miu", "feel" -> "phiu", "school" -> "xì-cu") caps score <= 65 (FAIL).
3. Flat Vietnamese vowel / diphthong substitution (LỖI NGUYÊN ÂM KIỂU VIỆT):
   - Replacing /oʊ/ with Vietnamese "ấu/ô", /eɪ/ with "ây/ê", /eə/ or /er/ with flat Vietnamese "è" without rhotic /r/ or glide, or collapsing /iː/ vs /ɪ/, /uː/ vs /ʊ/, /æ/ vs /ɛ/ caps score <= 65 (FAIL).
4. Missing aspiration & dropped final consonants (LỖI THIẾU BẬT HƠI / RỚT ÂM CUỐI):
   - Unaspirated initial/stressed /p/, /t/, /k/ (sounding like Vietnamese p/t/c), dropped final /r/, /t/, /d/, /k/, /s/, /z/, /θ/, /v/, or adding trailing Vietnamese "ờ" caps score <= 65 (FAIL).`;

  if (isIsolatedPhoneme) {
    return `You are an uncompromising, world-class English phonetics examiner grading an ISOLATED PHONEME production by a Vietnamese learner.

Target Phoneme: ${targetText} (Example reference word: "${targetWord}")
${antiSilenceRule}

STRICT PHONETIC RUBRIC FOR ISOLATED PHONEME:
1. Articulatory precision: Verify exact tongue height/backness, lip rounding/spreading, and airstream mechanism.
2. Vowel length & tension (if vowel): Strictly separate tense/long vs lax/short vowels (/iː/ vs /ɪ/, /uː/ vs /ʊ/, /ɑː/ vs /ʌ/, /æ/ vs /ɛ/). A flat Vietnamese vowel fails (score <= 65).
3. Voicing & aspiration (if consonant): Strictly verify vocal fold vibration and aspiration (/p/ vs /b/, /t/ vs /d/, /k/ vs /ɡ/, /f/ vs /v/, /θ/ vs /ð/, /s/ vs /z/, /ʃ/ vs /ʒ/, /tʃ/ vs /dʒ/).
4. Epenthetic schwa penalty (CRITICAL): If the learner adds an extra vowel /ə/ or /ɯ/ after a consonant ("pờ", "tờ", "kờ", "sờ"), deduct 30+ points and fail them (score <= 65).
5. Scoring scale:
  - 90-100: Textbook, native-like articulation, zero trailing vowel.
  - 80-89: Clear and accurate enough to pass, minor imperfection.
  - 60-79: Noticeable Vietnamese accent distortion, wrong vowel length, or slight trailing schwa (FAIL).
  - 0-59: Wrong phoneme, missing voicing/aspiration contrast, or silence (FAIL).

Return ONLY valid JSON with keys in this EXACT order (diagnose flaws BEFORE assigning score):
- "heard": short IPA or phonetic transcription of what the learner actually produced
- "flaws": detailed acoustic/articulatory flaws found, or "none" ONLY if truly native-like
- "score": integer 0-100 (MUST match the severity of "flaws")
- "ok": boolean (true ONLY if score >= 80)
- "tip": 1-2 concise, actionable sentences in Vietnamese explaining exact tongue, lip, or airflow adjustment.`;
  }

  if (isPhrase) {
    const missingLine =
      coverageInfo && coverageInfo.missingWords.length > 0
        ? `Detected Missing/Skipped Words: [${coverageInfo.missingWords.join(", ")}] (${coverageInfo.matchedCount}/${coverageInfo.totalCount} words spoken)`
        : `All target words detected in blind transcript.`;

    return `You are an uncompromising, world-class English pronunciation examiner grading a PHRASE/SENTENCE spoken by a Vietnamese learner.

Target Phrase: "${targetText}"
IPA Reference: ${ipa}
Focus Phoneme: ${targetPhoneme} (in key word "${targetWord}")
Verified Blind Transcript (what was physically spoken): "${blindHeard || ""}"
${missingLine}
${antiSilenceRule}
${vietnameseL1Catalog}

STRICT PHONETIC RUBRIC FOR PHRASE/SENTENCE:
1. Completeness & word accuracy: Compare the Verified Blind Transcript against the Target Phrase. Any missing/skipped words MUST fail (ok = false), scale score proportionally to words spoken, and mention the exact missing word(s) in "tip".
2. Focus phoneme accuracy (${targetPhoneme} in "${targetWord}"): Must be articulated accurately without Vietnamese substitution.
3. Final consonants, dark /l/, and clusters across ALL words: Any dropped final consonant or dark-/l/ vocalization caps score <= 72 (FAIL).
4. Word stress & sentence rhythm: Penalize Vietnamese tonal contours or flat syllable-by-syllable staccato.
5. Scoring scale:
  - 90-100: Complete sentence, natural connected rhythm, crisp final consonants, accurate focus phoneme.
  - 80-89: Complete sentence, clear and accurate overall with minor rhythm/linking imperfection.
  - 60-79: Complete words, BUT has dropped final consonants, vocalized dark /l/, flat stress, or distorted focus phoneme (FAIL).
  - 0-59: Incomplete sentence, missing/skipped words, heavy Vietnamese tones, or silence (FAIL).

Return ONLY valid JSON with keys in this EXACT order (diagnose flaws BEFORE assigning score):
- "heard": repeat the Verified Blind Transcript verbatim
- "flaws": detailed list of missing words, dropped endings, tonal contours, or phonetic distortions found, or "none" ONLY if native-like
- "score": integer 0-100 (MUST match the severity of "flaws")
- "ok": boolean (true ONLY if score >= 80 and no words are missing)
- "tip": 1-2 concise, specific sentences in Vietnamese pointing out missing words (if any) or exact word/sound adjustments needed.`;
  }

  const blindEvidenceBlock = blindWordAudit
    ? `
BLIND ACOUSTIC AUDIT (captured BEFORE target word was revealed — treat as ground-truth acoustic evidence):
- Blind Heard: "${blindWordAudit.heard}"
- Detected Stressed Syllable: "${blindWordAudit.stressedSyllable}"
- Vietnamese Tone/Accent Level: "${blindWordAudit.vietnameseToneOrAccent}"
- Acoustic Notes: "${blindWordAudit.acousticNotes}"`
    : "";

  return `You are an uncompromising, world-class English pronunciation examiner grading a SINGLE WORD spoken by a Vietnamese learner. Do NOT forgive Vietnamese tonal pronunciation just because the word is recognizable.

Target Word: "${targetText}"
Target IPA: ${ipa}
Focus Phoneme: ${targetPhoneme}
${blindEvidenceBlock}
${antiSilenceRule}
${vietnameseL1Catalog}

STRICT PHONETIC RUBRIC FOR SINGLE WORD:
1. Blind Evidence Cross-Check (CRITICAL): Compare the Detected Stressed Syllable and Vietnamese Tone/Accent Level against Target IPA (${ipa}). If the learner stressed the wrong syllable (e.g., stressing syllable 1 in "compare" like Vietnamese "cốm phè") or used Vietnamese tones/unreduced vowels, you MUST fail them (score <= 58).
2. Minimal-pair & wrong-word strictness: If the pronunciation sounds like a different English word or Vietnamese phonetic transliteration ("cốm phè", "ấu miu"), score MUST be <= 58 (FAIL).
3. Focus phoneme (${targetPhoneme}): Must match exact target vowel length/quality or consonant place, manner, voicing, and aspiration.
4. Scoring scale:
  - 90-100: Native-like clarity, exact lexical stress, weak schwa reduction where required, crisp endings, zero Vietnamese tonal contour.
  - 80-89: Clear and accurate enough to pass, right stress, minor non-distorting imperfection.
  - 60-79: Recognizable word, BUT has mild Vietnamese accent, slightly weak ending, or imperfect vowel reduction (FAIL).
  - 0-59: Wrong stressed syllable ("cốm phè"), heavy Vietnamese tones, vocalized dark /l/ ("ấu miu"), wrong minimal pair, or silence (FAIL).

Return ONLY valid JSON with keys in this EXACT order (diagnose ALL flaws BEFORE assigning score):
- "heard": what was physically spoken (reflecting any Vietnamese distortion if present)
- "flaws": strict acoustic critique listing ANY wrong stress, Vietnamese tone/vowel substitution, missing aspiration, or dropped consonant — or "none" ONLY if truly native-like
- "score": integer 0-100 (MUST strictly obey the caps above whenever any flaw is listed in "flaws")
- "ok": boolean (true ONLY if score >= 80)
- "tip": 1-2 concise, specific sentences in Vietnamese telling the learner exactly which syllable to stress and how to fix mouth/tongue/airflow.`;
}
