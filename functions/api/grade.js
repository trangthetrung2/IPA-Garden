// Cloudflare Pages Function: /api/grade
// Strict Phonetic Grading + Multi-Key Rotation + Clean MIME Normalization + Safe Thinking Fallback

const JSON_HEADERS = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store",
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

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
          { text: prompt },
          {
            inline_data: {
              mime_type: mimeType,
              data: audioBase64,
            },
          },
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
    const prompt = buildStrictRubricPrompt({
      targetText,
      targetWord,
      ipa,
      targetPhoneme,
      isIsolatedPhoneme,
      isPhrase,
    });

    let useThinking = modelSupportsThinking(model);
    let lastErrorMsg = "Không gọi được Gemini API.";
    let parsedResult = null;

    // Rotate through all configured Gemini API keys automatically on rate-limit / overload / key error
    for (let i = 0; i < keys.length; i++) {
      const apiKey = keys[i];
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        model
      )}:generateContent?key=${encodeURIComponent(apiKey)}`;

      try {
        let res = await fetch(endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(buildGeminiPayload(prompt, cleanMimeType, audioBase64, useThinking)),
        });

        let data = await res.json().catch(() => ({}));

        // If the configured model rejects thinkingConfig with 400, immediately retry on the same key without thinkingConfig
        if (!res.ok && res.status === 400 && useThinking) {
          const errDetail = String(data?.error?.message || "");
          if (/thinking|budget|generationconfig|unknown name/i.test(errDetail)) {
            useThinking = false;
            res = await fetch(endpoint, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(buildGeminiPayload(prompt, cleanMimeType, audioBase64, false)),
            });
            data = await res.json().catch(() => ({}));
          }
        }

        if (!res.ok) {
          const errDetail = String(data?.error?.message || `HTTP ${res.status}`);
          lastErrorMsg = `Key #${i + 1}: ${errDetail}`;
          // Stop rotating if 400 is a genuine bad-request payload error (not an invalid API key)
          if (res.status === 400 && !/api[_\s]?key/i.test(errDetail)) {
            break;
          }
          continue;
        }

        const candidate = data?.candidates?.[0];
        const parts = candidate?.content?.parts || [];
        const textPart =
          parts.find((p) => typeof p.text === "string" && !p.thought && p.text.trim()) ||
          parts[parts.length - 1];
        const rawText = String(textPart?.text || "").trim();

        if (!rawText) {
          lastErrorMsg = `Key #${i + 1}: Phản hồi rỗng từ model.`;
          continue;
        }

        const obj = extractJsonObject(rawText);
        const score = Math.max(0, Math.min(100, Math.round(Number(obj.score) || 0)));
        const ok = score >= 80 && Boolean(obj.ok !== false);
        const heard = String(obj.heard || "").trim();
        const tip = String(obj.tip || (ok ? "Phát âm chuẩn xác!" : "Cần chỉnh lại khẩu hình.")).trim();

        parsedResult = { ok, score, heard, tip };
        break;
      } catch (err) {
        lastErrorMsg = `Key #${i + 1}: ${err.message || "Lỗi mạng"}`;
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
      JSON.stringify({ error: err.message || "Lỗi xử lý yêu cầu chấm điểm." }),
      { status: 500, headers: JSON_HEADERS }
    );
  }
}

function buildStrictRubricPrompt({
  targetText,
  targetWord,
  ipa,
  targetPhoneme,
  isIsolatedPhoneme,
  isPhrase,
}) {
  const antiSilenceRule = `
CRITICAL SILENCE & NOISE CHECK FIRST:
- Listen carefully to the audio. If the audio contains ONLY silence, breathing, background fan/room noise, tapping, or unintelligible mumbling without actual English speech, you MUST immediately return:
  {"ok": false, "score": 0, "heard": "", "tip": "Chưa nghe thấy giọng đọc rõ ràng. Hãy đọc to và rõ hơn gần micro."}
- NEVER hallucinate or guess the target word from silence.`;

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

Return ONLY valid JSON with keys:
- "ok": boolean (true ONLY if score >= 80)
- "score": integer 0-100
- "heard": short IPA or phonetic description of what the learner actually produced
- "tip": 1-2 concise, actionable sentences in Vietnamese explaining exact tongue/lip/airflow adjustment.`;
  }

  if (isPhrase) {
    return `You are a strict, world-class English pronunciation examiner grading a PHRASE/SENTENCE spoken by a Vietnamese learner.

Target Phrase: "${targetText}"
IPA Reference: ${ipa}
Focus Phoneme: ${targetPhoneme} (in key word "${targetWord}")
${antiSilenceRule}

STRICT PHONETIC RUBRIC FOR PHRASE/SENTENCE:
1. Word accuracy & minimal pairs: Every word must be clearly articulated. Substitutions or dropped words fail (score <= 65).
2. Focus phoneme accuracy (${targetPhoneme} in "${targetWord}"): Must be pronounced accurately without Vietnamese substitution.
3. Final consonants & consonant clusters: Strictly penalize dropped word-final stops/fricatives (/t/, /d/, /k/, /s/, /z/, /θ/, /v/, /l/). Dropping final consonants caps score at 72 (FAIL).
4. Word stress & sentence rhythm: Check proper primary stress on content words and natural stress-timing (not flat syllable-by-syllable staccato).
5. Scoring scale:
   - 90-100: Natural rhythm, crisp final consonants, accurate focus phoneme.
   - 80-89: Clear and accurate overall with minor rhythm/linking imperfection.
   - 60-79: Dropped final consonants, flat stress, or distorted focus phoneme (FAIL).
   - 0-59: Missing words, wrong words, or silence (FAIL).

Return ONLY valid JSON with keys:
- "ok": boolean (true ONLY if score >= 80)
- "score": integer 0-100
- "heard": exact transcription of what you actually heard the learner say
- "tip": 1-2 concise, specific sentences in Vietnamese pointing out which word/sound needs fixing.`;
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

Return ONLY valid JSON with keys:
- "ok": boolean (true ONLY if score >= 80)
- "score": integer 0-100
- "heard": exact English word(s) you actually heard
- "tip": 1-2 concise, specific sentences in Vietnamese telling the learner how to fix mouth/tongue position or ending sound.`;
}
