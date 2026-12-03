// Cloudflare Pages Function: /api/grade
// 2-Step Blind Transcription (Phrase Mode) + Strict Phonetic Grading + Proportional Coverage Cap + Multi-Key Rotation

const JSON_HEADERS = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store",
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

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

  // Backtrack LCS to list exact missing words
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
  return /gemini-(2\.5|3)/i.test(String(modelName || ""));
}

function buildGeminiPayload(prompt, mimeType, audioBase64, useThinking) {
  const generationConfig = {
    temperature: 0,
    responseMimeType: "application/json",
  };
  if (useThinking) {
    generationConfig.thinkingConfig = {
      thinkingBudget: 1024,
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

export async function onRequestOptions() {
  return new Response(null, { status: 204, headers: JSON_HEADERS });
}

export async function onRequestGet({ env }) {
  const keys = getApiKeys(env);
  const model = env.GEMINI_MODEL || "gemini-3.5-flash-lite";
  return new Response(
    JSON.stringify({
      ok: true,
      configured: keys.length > 0,
      keyCount: keys.length,
      model,
      thinkingEnabled: modelSupportsThinking(model),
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

    const model = env.GEMINI_MODEL || "gemini-3.5-flash-lite";
    const cleanMimeType = normalizeAudioMimeType(mimeType);
    const apiBase =
      "https://" +
      ["generativelanguage", "googleapis", "com"].join(".") +
      "/v1beta/models/";

    const thinkingState = { enabled: modelSupportsThinking(model) };
    let lastErrorMsg = "Không gọi được Gemini API.";
    let parsedResult = null;

    // Rotate through all configured Gemini API keys automatically on rate-limit / overload / key error
    for (let i = 0; i < keys.length; i++) {
      const apiKey = keys[i];
      const endpoint =
        apiBase +
        encodeURIComponent(model) +
        ":generateContent?key=" +
        encodeURIComponent(apiKey);

      try {
        let blindHeard = null;
        let coverageInfo = null;

        // STEP 1 (Phrase only): Blind verbatim transcription without showing target sentence
        if (isPhrase) {
          const blindObj = await callGeminiOnce(
            endpoint,
            buildBlindTranscriptionPrompt(),
            cleanMimeType,
            audioBase64,
            { enabled: false }
          );
          blindHeard = String(blindObj.heard || "").trim();

          // Short-circuit immediately on silence
          if (!blindHeard) {
            parsedResult = {
              ok: false,
              score: 0,
              heard: "",
              tip: "Chưa nghe thấy giọng đọc rõ ràng. Hãy đọc to và rõ hơn gần micro.",
            };
            break;
          }

          coverageInfo = analyzePhraseCoverage(targetText, blindHeard);
        }

        // STEP 2: Strict phonetic grading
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

        const obj = await callGeminiOnce(
          endpoint,
          prompt,
          cleanMimeType,
          audioBase64,
          thinkingState
        );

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

        parsedResult = { ok, score, heard, tip };
        break;
      } catch (err) {
        const errDetail = maskSensitiveError(err.message || "Lỗi mạng");
        lastErrorMsg = `Key #${i + 1}: ${errDetail}`;
        if (err.status === 400 && !/api[_\s]?key/i.test(errDetail)) {
          break;
        }
      }
    }

    if (!parsedResult) {
      return new Response(
        JSON.stringify({ error: `Không chấm được (${keys.length} key). Chi tiết: ${lastErrorMsg}` }),
        { status: 502, headers: JSON_HEADERS }
      );
    }

    return new Response(JSON.stringify(parsedResult), {
      status: 200,
      headers: JSON_HEADERS,
    });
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
- Listen carefully to the audio. If the audio contains ONLY silence, breathing, background fan/room noise, tapping, or unintelligible mumbling without actual English speech, you MUST immediately return:
  {"heard": "", "ok": false, "score": 0, "tip": "Chưa nghe thấy giọng đọc rõ ràng. Hãy đọc to và rõ hơn gần micro."}
- NEVER hallucinate or guess the target word/phrase from silence.`;

  if (isIsolatedPhoneme) {
    return `You are a strict, world-class English phonetics examiner (IPA / General American & RP specialist) grading an ISOLATED PHONEME production by a Vietnamese learner.

Target Phoneme: ${targetText} (Example reference word: "${targetWord}")
${antiSilenceRule}

STRICT PHONETIC RUBRIC FOR ISOLATED PHONEME:
1. Articulatory accuracy: Check exact tongue height/backness, lip rounding, and airflow.
2. Vowel length & tension (if vowel): Strictly distinguish tense/long vs lax/short vowels (e.g. /iː/ vs /ɪ/, /uː/ vs /ʊ/, /ɑː/ vs /ʌ/, /æ/ vs /ɛ/). A Vietnamese-style flat vowel fails (< 65).
3. Voicing & aspiration (if consonant): Strictly check vocal fold vibration (/p/ vs /b/, /t/ vs /d/, /k/ vs /ɡ/, /f/ vs /v/, /θ/ vs /ð/, /s/ vs /z/, /ʃ/ vs /ʒ/, /tʃ/ vs /dʒ/).
4. Epenthetic schwa penalty (CRITICAL for Vietnamese learners): If the learner adds an extra vowel like /ə/ or /ɯ/ after a consonant (e.g., pronouncing /p/ as "pờ", /t/ as "tờ", /s/ as "sờ"), deduct 25-35 points and fail them (score <= 65).
5. Scoring scale:
  - 90-100: Native-like, crisp, textbook articulation.
  - 80-89: Clear and accurate enough to pass, minor imperfection.
  - 60-79: Noticeable accent distortion, wrong vowel length, or slight trailing schwa (FAIL).
  - 0-59: Wrong phoneme, missing voicing distinction, or silence (FAIL).

Return ONLY valid JSON with keys in this EXACT order:
- "heard": short IPA or phonetic description of what the learner actually produced
- "ok": boolean (true ONLY if score >= 80)
- "score": integer 0-100
- "tip": 1-2 concise, actionable sentences in Vietnamese explaining exact tongue/lip/airflow adjustment.`;
  }

  if (isPhrase) {
    const missingLine =
      coverageInfo && coverageInfo.missingWords.length > 0
        ? `Detected Missing/Skipped Words: [${coverageInfo.missingWords.join(", ")}] (${coverageInfo.matchedCount}/${coverageInfo.totalCount} words spoken)`
        : `All target words detected in blind transcript.`;

    return `You are a strict, world-class English pronunciation examiner grading a PHRASE/SENTENCE spoken by a Vietnamese learner.

Target Phrase: "${targetText}"
IPA Reference: ${ipa}
Focus Phoneme: ${targetPhoneme} (in key word "${targetWord}")
Verified Blind Transcript (what was physically spoken): "${blindHeard || ""}"
${missingLine}
${antiSilenceRule}

STRICT PHONETIC RUBRIC FOR PHRASE/SENTENCE:
1. Completeness & word accuracy: Compare the Verified Blind Transcript against the Target Phrase. Any missing/skipped words MUST fail (ok = false), scale score proportionally to words spoken, and mention the exact missing word(s) in "tip".
2. Focus phoneme accuracy (${targetPhoneme} in "${targetWord}"): Must be pronounced accurately without Vietnamese substitution.
3. Final consonants & consonant clusters: Strictly penalize dropped word-final stops/fricatives (/t/, /d/, /k/, /s/, /z/, /θ/, /v/, /l/). Dropping final consonants caps score at 72 (FAIL).
4. Word stress & sentence rhythm: Check proper primary stress on content words and natural stress-timing (not flat syllable-by-syllable staccato).
5. Scoring scale:
  - 90-100: Complete sentence, natural rhythm, crisp final consonants, accurate focus phoneme.
  - 80-89: Complete sentence, clear and accurate overall with minor rhythm/linking imperfection.
  - 60-79: Complete words but dropped final consonants, flat stress, or distorted focus phoneme (FAIL).
  - 0-59: Incomplete sentence, missing/skipped words, wrong words, or silence (FAIL).

Return ONLY valid JSON with keys in this EXACT order:
- "heard": repeat the Verified Blind Transcript verbatim
- "ok": boolean (true ONLY if score >= 80 and no words are missing)
- "score": integer 0-100
- "tip": 1-2 concise, specific sentences in Vietnamese pointing out missing words (if any) or which word/sound needs fixing.`;
  }

  return `You are a strict, world-class English pronunciation examiner grading a SINGLE WORD spoken by a Vietnamese learner.

Target Word: "${targetText}"
Target IPA: ${ipa}
Focus Phoneme: ${targetPhoneme}
${antiSilenceRule}

STRICT PHONETIC RUBRIC FOR SINGLE WORD:
1. Minimal-pair strictness: If the pronunciation sounds like a different English word (e.g., "ship" vs "sheep", "bed" vs "bad", "think" vs "sink", "live" vs "leave", "blue" vs "blued"), score MUST be <= 55 (FAIL).
2. Focus phoneme (${targetPhoneme}): Must match target vowel length/quality or consonant place/manner/voicing.
3. Final consonants & endings: Strictly check word-final consonants and clusters (/t/, /d/, /k/, /p/, /s/, /z/, /ʃ/, /tʃ/, /dʒ/, /l/, /r/). Omitting final consonants or adding an extra Vietnamese /ə/ vowel after the final consonant caps score at 68 (FAIL).
4. Lexical stress: Multi-syllable words must have stress on the exact right syllable.
5. Scoring scale:
  - 90-100: Native-like clarity, exact vowel/consonant quality, crisp ending.
  - 80-89: Clear and accurate, minor non-distorting imperfection.
  - 60-79: Weak/missing final consonant, slightly off vowel length, or slight trailing schwa (FAIL).
  - 0-59: Wrong word/minimal pair error, wrong stress, or silence (FAIL).

Return ONLY valid JSON with keys in this EXACT order:
- "heard": exact verbatim English word(s) physically spoken in the audio (NEVER copy Target Word if not actually spoken)
- "ok": boolean (true ONLY if score >= 80)
- "score": integer 0-100
- "tip": 1-2 concise, specific sentences in Vietnamese telling the learner how to fix mouth/tongue position or ending sound.`;
}
