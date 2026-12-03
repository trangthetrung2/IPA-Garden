// Cloudflare Pages Function: /api/grade
// Pure Gemini 3.5 Flash Lite + Deep Thinking (2048 budget) + 2-Step Blind Phrase Check + Vietnamese L1 Acoustic Trap Detection + Load-Balanced Multi-Key Rotation

const JSON_HEADERS = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store",
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

const DEFAULT_MODEL = "gemini-3.5-flash-lite";
const THINKING_BUDGET_TOKENS = 2048;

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

  // Retry immediately without thinkingConfig if model rejects it with 400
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

// Load-balanced rotation across all keys starting from a random offset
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
      blindPhraseCheck: true,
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

    // STEP 1 (Phrase only): Blind verbatim transcription without showing target sentence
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

    // STEP 2 (All modes): Deep-thinking strict phonetic grading
    const prompt = buildStrictRubricPrompt({
      targetText,
      targetWord,
      ipa,
      targetPhoneme,
      isIsolatedPhoneme,
      isPhrase,
      blindHeard,
      coverageInfo,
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
    const heard = isPhrase && blindHeard !== null ? blindHeard : String(obj.heard || "").trim();
    let ok = score >= 80 && Boolean(obj.ok !== false);
    let tip = String(obj.tip || (ok ? "Phát âm chuẩn xác!" : "Cần chỉnh lại khẩu hình.")).trim();

    // Enforce strict proportional word-coverage cap on Phrase mode using blind transcription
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

function buildStrictRubricPrompt({
  targetText,
  targetWord,
  ipa,
  targetPhoneme,
  isIsolatedPhoneme,
  isPhrase,
  blindHeard = null,
  coverageInfo = null,
}) {
  const antiSilenceRule = `
CRITICAL SILENCE & NOISE CHECK FIRST:
- Listen carefully to the raw audio waveform. If the audio contains ONLY silence, breathing, background fan/room noise, tapping, or unintelligible mumbling without actual English speech, you MUST immediately return:
  {"heard": "", "flaws": "silence or noise only", "score": 0, "ok": false, "tip": "Chưa nghe thấy giọng đọc rõ ràng. Hãy đọc to và rõ hơn gần micro."}
- NEVER hallucinate or guess the target word/phrase from silence.`;

  const vietnameseL1Catalog = `
MANDATORY VIETNAMESE L1 INTERFERENCE CHECKLIST (INSPECT EVERY DETAIL):
1. Dark /l/ vocalization (LỖI NUỐT ÂM /l/ CUỐI): Vietnamese learners frequently replace syllable-final or word-final /l/ with a back vowel /u/, /o/, or /w/ without raising the tongue tip to the alveolar ridge behind the upper front teeth (e.g., "oatmeal" pronounced "ấu miu", "meal" -> "miu", "feel" -> "phiu", "school" -> "xì-cu", "call" -> "co", "people" -> "pi-pồ"). If the tongue-tip lateral contact is missing, flag it explicitly in "flaws" and cap score <= 68 (FAIL).
2. Flat Vietnamese vowel / diphthong substitution (LỖI NGUYÊN ÂM KIỂU VIỆT):
   - Replacing English /oʊ/ with Vietnamese "ấu" or "ô" (e.g. "oatmeal" -> "ấu...", "go" -> "gô", "no" -> "nô").
   - Replacing /eɪ/ with Vietnamese "ây" or "ê" (e.g. "cake" -> "kếch", "rain" -> "rên").
   - Collapsing tense/long vs lax/short pairs: /iː/ vs /ɪ/ ("sheep/ship", "leave/live"), /uː/ vs /ʊ/ ("pool/pull", "food/good" -> "gút"), /æ/ vs /ɛ/ or /ɑː/ ("bad/bed", "cat/cut").
   - Any Vietnamese vowel flattening caps score <= 68 (FAIL).
3. Omitted medial/final consonants & clusters (LỖI RỚT ÂM CUỐI): Dropping stops (/t/, /d/, /k/, /p/, /b/, /ɡ/), fricatives (/s/, /z/, /f/, /v/, /θ/, /ð/, /ʃ/, /ʒ/), affricates (/tʃ/, /dʒ/), or rhotic /r/ at syllable/word boundaries caps score <= 68 (FAIL).
4. Epenthetic Vietnamese schwa (LỖI THÊM ĐUÔI "Ờ"): Adding an extra /ə/ or /ɯ/ vowel after a final consonant (e.g., "good" -> "gút-đờ", "like" -> "lai-kờ", /p/ -> "pờ") caps score <= 65 (FAIL).
5. Dental fricatives & palatal consonants: Replacing /θ/ with Vietnamese "th" (aspirated dental stop) or /t/, /ð/ with "d/đ", /ʃ/ with flat "s", or /r/ with trilled/retroflex Vietnamese "r" caps score <= 72 (FAIL).`;

  if (isIsolatedPhoneme) {
    return `You are an uncompromising, world-class English phonetics examiner (IPA / General American & RP specialist) grading an ISOLATED PHONEME production by a Vietnamese learner. Use your full reasoning budget to analyze formants, airflow, voicing, and tongue placement before scoring.

Target Phoneme: ${targetText} (Example reference word: "${targetWord}")
${antiSilenceRule}

STRICT PHONETIC RUBRIC FOR ISOLATED PHONEME:
1. Articulatory precision: Verify exact tongue height/backness, lip rounding/spreading, and airstream mechanism.
2. Vowel length & tension (if vowel): Strictly separate tense/long vs lax/short vowels (/iː/ vs /ɪ/, /uː/ vs /ʊ/, /ɑː/ vs /ʌ/, /æ/ vs /ɛ/, /ɔː/ vs /ɒ/). A flat Vietnamese vowel fails (score <= 65).
3. Voicing & aspiration (if consonant): Strictly verify vocal fold vibration and aspiration (/p/ vs /b/, /t/ vs /d/, /k/ vs /ɡ/, /f/ vs /v/, /θ/ vs /ð/, /s/ vs /z/, /ʃ/ vs /ʒ/, /tʃ/ vs /dʒ/).
4. Epenthetic schwa penalty (CRITICAL): If the learner adds an extra vowel /ə/ or /ɯ/ after a consonant ("pờ", "tờ", "kờ", "sờ", "fờ"), deduct 30+ points and fail them (score <= 65).
5. Scoring scale:
  - 90-100: Textbook, native-like articulation, crisp onset and release, zero trailing vowel.
  - 80-89: Clear and accurate enough to pass, minor non-distorting imperfection.
  - 60-79: Noticeable Vietnamese accent distortion, wrong vowel length/tension, or slight trailing schwa (FAIL).
  - 0-59: Wrong phoneme, missing voicing/aspiration contrast, heavy trailing vowel, or silence (FAIL).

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

    return `You are an uncompromising, world-class English pronunciation examiner grading a PHRASE/SENTENCE spoken by a Vietnamese learner. Use your full reasoning budget to inspect every word, consonant ending, and prosodic contour directly from the audio.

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
3. Final consonants, dark /l/, and clusters across ALL words: Do NOT overlook dropped endings or vocalized dark /l/ on non-focus words. Any dropped final consonant or dark-/l/ vocalization caps score <= 72 (FAIL).
4. Word stress & sentence rhythm: Check proper primary stress on content words, weak forms on function words, and natural stress-timing (penalize flat syllable-by-syllable Vietnamese-accented staccato).
5. Scoring scale:
  - 90-100: Complete sentence, natural connected rhythm, crisp final consonants, accurate focus phoneme.
  - 80-89: Complete sentence, clear and accurate overall with minor rhythm/linking imperfection.
  - 60-79: Complete words, BUT has dropped final consonants, vocalized dark /l/, flat stress, or distorted focus phoneme (FAIL).
  - 0-59: Incomplete sentence, missing/skipped words, wrong words, heavy Vietnamese accent distortion, or silence (FAIL).

Return ONLY valid JSON with keys in this EXACT order (diagnose flaws BEFORE assigning score):
- "heard": repeat the Verified Blind Transcript verbatim
- "flaws": detailed list of missing words, dropped endings, dark-/l/ vocalizations, or phonetic distortions found, or "none" ONLY if native-like
- "score": integer 0-100 (MUST match the severity of "flaws")
- "ok": boolean (true ONLY if score >= 80 and no words are missing)
- "tip": 1-2 concise, specific sentences in Vietnamese pointing out missing words (if any) or exact word/sound adjustments needed.`;
  }

  return `You are an uncompromising, world-class English pronunciation examiner grading a SINGLE WORD spoken by a Vietnamese learner. Do NOT be lenient just because the word is intelligible; use your full reasoning budget to dissect every syllable, vowel quality, consonant cluster, and ending directly from the audio waveform.

Target Word: "${targetText}"
Target IPA: ${ipa}
Focus Phoneme: ${targetPhoneme}
${antiSilenceRule}
${vietnameseL1Catalog}

STRICT PHONETIC RUBRIC FOR SINGLE WORD:
1. Minimal-pair & wrong-word strictness: If the pronunciation sounds like a different English word (e.g., "ship" vs "sheep", "bed" vs "bad", "think" vs "sink", "live" vs "leave", "blue" vs "blued", "oatmeal" vs "ấu miu"), score MUST be <= 55 (FAIL).
2. Focus phoneme (${targetPhoneme}): Must match exact target vowel length/quality or consonant place, manner, and voicing.
3. Vietnamese L1 Accent Traps: Strictly enforce every rule in the MANDATORY VIETNAMESE L1 INTERFERENCE CHECKLIST above. In particular, if "oatmeal" is spoken with Vietnamese "ấu" or "miu" (missing alveolar dark /l/), you MUST list both flaws in "flaws" and score <= 65 (FAIL).
4. Lexical stress & vowel reduction: Multi-syllable words must place primary stress on the exact right syllable and reduce unstressed syllables properly (avoid giving equal Vietnamese syllable weight to every syllable).
5. Scoring scale:
  - 90-100: Native-like clarity, exact vowel/consonant quality, crisp dark /l/ & endings, zero Vietnamese L1 distortion.
  - 80-89: Clear and accurate enough to pass, minor non-distorting imperfection.
  - 60-79: Recognizable word, BUT has Vietnamese L1 vocalization (e.g. "miu" for "meal"), flat diphthong ("ấu" for /oʊ/), weak/missing final consonant, or trailing schwa (FAIL).
  - 0-59: Wrong word/minimal pair error, heavy Vietnamese distortion ("ấu miu"), wrong stress, or silence (FAIL).

Return ONLY valid JSON with keys in this EXACT order (diagnose ALL flaws BEFORE assigning score):
- "heard": exact verbatim English word(s) or phonetic approximation of what was physically spoken (NEVER blindly copy Target Word)
- "flaws": strict acoustic critique listing ANY dark-/l/ vocalization, Vietnamese vowel substitution, dropped consonant, or stress error — or "none" ONLY if truly native-like
- "score": integer 0-100 (MUST strictly obey the caps above whenever any flaw is listed in "flaws")
- "ok": boolean (true ONLY if score >= 80)
- "tip": 1-2 concise, specific sentences in Vietnamese telling the learner exactly how to fix mouth/tongue position or ending sound.`;
}
