const DEFAULT_MODEL = "gemini-3.5-flash-lite";
const FALLBACK_MODEL = "gemini-3.5-flash-lite";
const PASS_SCORE_THRESHOLD = 80;
const MAX_AUDIO_BASE64_LEN = 3_000_000;

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, X-App-Pin",
  "Cache-Control": "no-store",
};

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      ...CORS_HEADERS,
    },
  });
}

function normalizeMimeType(rawMime) {
  if (!rawMime || typeof rawMime !== "string") return "audio/webm";
  const base = rawMime.split(";")[0].trim().toLowerCase();
  const allowed = new Set([
    "audio/webm",
    "audio/mp4",
    "audio/m4a",
    "audio/ogg",
    "audio/wav",
    "audio/mpeg",
    "audio/aac",
  ]);
  return allowed.has(base) ? base : "audio/webm";
}

function extractJsonObject(text) {
  if (!text || typeof text !== "string") return null;
  const cleaned = text
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/```\s*$/i, "")
    .trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    const match = cleaned.match(/\{[\s\S]*\}/);
    if (!match) return null;
    try {
      return JSON.parse(match[0]);
    } catch {
      return null;
    }
  }
}

async function callGeminiModel(apiKey, model, payload) {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent?key=${encodeURIComponent(apiKey)}`;

  return fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

export async function onRequestOptions() {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}

export async function onRequestGet({ env }) {
  const hasKey = Boolean(env.GEMINI_API_KEY && env.GEMINI_API_KEY.trim());
  const requiresPin = Boolean(env.APP_PIN && env.APP_PIN.trim());
  const model = (env.GEMINI_MODEL || DEFAULT_MODEL).trim();

  return jsonResponse({
    ok: true,
    version: 3,
    strictMode: true,
    supportsIsolatedPhoneme: true,
    supportsPhrase: true,
    configured: hasKey,
    requiresPin,
    model,
    provider: "cloudflare-pages-function",
  });
}

export async function onRequestPost({ request, env }) {
  const apiKey = (env.GEMINI_API_KEY || "").trim();
  if (!apiKey) {
    return jsonResponse(
      {
        error:
          "Chưa cấu hình GEMINI_API_KEY trên Cloudflare Pages (Settings -> Variables and Secrets).",
        code: "MISSING_SERVER_KEY",
      },
      500
    );
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: "Dữ liệu JSON không hợp lệ." }, 400);
  }

  const serverPin = (env.APP_PIN || "").trim();
  if (serverPin) {
    const clientPin = (
      request.headers.get("X-App-Pin") ||
      body.pin ||
      ""
    ).trim();
    if (clientPin !== serverPin) {
      return jsonResponse(
        {
          error: "Sai hoặc thiếu mã PIN truy cập.",
          code: "INVALID_PIN",
          requiresPin: true,
        },
        401
      );
    }
  }

  const text = String(body.text || body.word || "").trim();
  const targetWord = String(body.targetWord || body.word || text).trim();
  const ipa = String(body.ipa || "").trim();
  const targetPhoneme = String(body.targetPhoneme || ipa || "").trim();
  const isIsolatedPhoneme = Boolean(body.isIsolatedPhoneme);
  const isPhrase = !isIsolatedPhoneme && (Boolean(body.isPhrase) || text.includes(" "));
  const audioBase64 = String(body.audioBase64 || "").trim();
  const mimeType = normalizeMimeType(body.mimeType);

  if (!text || !audioBase64) {
    return jsonResponse(
      { error: "Thiếu mục tiêu luyện đọc hoặc dữ liệu âm thanh (audioBase64)." },
      400
    );
  }

  if (audioBase64.length < 600) {
    return jsonResponse(
      { error: "Đoạn ghi âm quá ngắn hoặc rỗng — hãy bấm đọc rõ khoảng 1 giây." },
      400
    );
  }

  if (audioBase64.length > MAX_AUDIO_BASE64_LEN) {
    return jsonResponse(
      { error: "Đoạn ghi âm quá dài. Hãy đọc gọn trong khoảng 1–7 giây." },
      413
    );
  }

  let prompt;
  if (isIsolatedPhoneme) {
    prompt = [
      `You are an uncompromising, strict US English phonetician grading a Vietnamese learner producing an ISOLATED IPA phoneme.`,
      `Target isolated IPA phoneme: ${targetPhoneme}.`,
      `Listen closely to the raw acoustic audio and check ALL of the following:`,
      `1) Exact vowel quality/length or consonant place/manner/voicing of ${targetPhoneme} in General American English.`,
      `2) NO extra epenthetic vowel after voiceless consonants (e.g., /p, t, k, f, θ, s, ʃ, tʃ/ must be pure airflow/burst, NOT "pờ/tờ/kờ/sờ" with a loud schwa).`,
      `3) NO wrong phoneme substitution (e.g., /iː/ vs /ɪ/, /æ/ vs /ɛ/, /θ/ vs /t/ or /s/, /ð/ vs /d/ or /z/, /ʃ/ vs /s/, /v/ vs /w/ or /b/, missing r-coloring on /ɜːr, ɪr, ɛr, ʊr/).`,
      `4) If the user spoke a full word instead of isolating the sound, or audio is silent/noisy, fail it (ok=false, score<=45).`,
      `Scoring rubric: 85-100 = crisp native-like isolated sound; 80-84 = acceptable; <=79 (and ok=false) = wrong vowel length/tenseness, wrong voicing, or added vowel tail.`,
      `Return ONLY valid JSON: {"ok": boolean, "score": integer 0-100, "heard": "IPA or phonetic description of what you actually heard", "tip": "1 concise Vietnamese articulatory correction under 22 words"}`,
    ].join("\n");
  } else if (isPhrase) {
    prompt = [
      `You are an uncompromising, strict US English pronunciation examiner grading a Vietnamese learner.`,
      `Target phrase/sentence: "${text}" (${ipa}).`,
      `Focus IPA phoneme: ${targetPhoneme} (especially inside "${targetWord}").`,
      `Listen closely to the exact acoustic waveform (do NOT auto-correct mistakes based on context) and penalize strictly:`,
      `1) Added extraneous consonants at word endings (epenthesis, e.g., reading "blue" as "blued" or "blues", "see" as "seed") -> MUST set ok=false and score<=55.`,
      `2) Dropped/missing final consonants (ending sound deletion, e.g., missing /d, t, k, s, z, v, θ, l, n/) -> MUST set ok=false and score<=55.`,
      `3) Mispronunciation of target phoneme ${targetPhoneme} or wrong word substitution -> MUST set ok=false and score<=60.`,
      `4) Choppy word-by-word delivery without natural linking or wrong stress -> deduct 10-20 points.`,
      `If audio is silent or unintelligible, return ok=false, score=0, heard="", tip="Chưa nghe rõ giọng đọc, hãy nói gần micro hơn.".`,
      `Return ONLY valid JSON: {"ok": boolean, "score": integer 0-100, "heard": "exact words/sounds heard including extra or missing endings", "tip": "1-2 concise Vietnamese sentences under 32 words pointing out the exact phoneme, extra/missing ending sound, or linking"}`,
    ].join("\n");
  } else {
    prompt = [
      `You are an uncompromising, strict US English pronunciation examiner grading a Vietnamese learner on a SINGLE word.`,
      `Target word: "${text}" (${ipa}). Target IPA phoneme: ${targetPhoneme}.`,
      `Listen closely to the raw acoustic audio (do NOT mentally auto-correct to the target word) and check EVERY sound from start to finish:`,
      `1) EXTRA ENDING SOUND (Epenthesis): If the learner adds ANY consonant or syllable not in "${text}" (for example: reading "blue" as "blued" or "blues", "see" as "seed", "go" as "goes", "no" as "note"), you MUST set ok=false and score<=55, and report the extra sound in "heard" and "tip".`,
      `2) MISSING ENDING SOUND: If the learner drops a required final consonant (for example: reading "need" as "knee", "test" as "tes", "five" as "fie", "safe" as "say", "back" as "ba"), you MUST set ok=false and score<=55.`,
      `3) TARGET PHONEME ACCURACY: If ${targetPhoneme} has the wrong vowel length/tenseness, wrong voicing, or wrong tongue/lip placement, you MUST set ok=false and score<=60.`,
      `If audio is silent or unintelligible, return ok=false, score=0, heard="", tip="Chưa nghe rõ giọng đọc, hãy nói gần micro hơn.".`,
      `Return ONLY valid JSON: {"ok": boolean, "score": integer 0-100, "heard": "exact phonetic/word form heard, e.g. 'blued' if extra /d/ was added", "tip": "1 concise Vietnamese tip under 22 words naming the exact error"}`,
    ].join("\n");
  }

  const payload = {
    contents: [
      {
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
    generationConfig: {
      temperature: 0.05,
      maxOutputTokens: isPhrase ? 450 : 350,
      responseMimeType: "application/json",
    },
  };

  let activeModel = (env.GEMINI_MODEL || DEFAULT_MODEL).trim();
  let geminiRes;
  try {
    geminiRes = await callGeminiModel(apiKey, activeModel, payload);

    if (
      (geminiRes.status === 503 || geminiRes.status === 404) &&
      activeModel !== FALLBACK_MODEL
    ) {
      activeModel = FALLBACK_MODEL;
      geminiRes = await callGeminiModel(apiKey, activeModel, payload);
    }
  } catch (err) {
    return jsonResponse(
      { error: "Không thể kết nối tới máy chủ Gemini.", detail: String(err) },
      502
    );
  }

  if (!geminiRes.ok) {
    const errText = await geminiRes.text().catch(() => "");
    let googleMsg = "";
    try {
      const errObj = JSON.parse(errText);
      googleMsg = errObj?.error?.message || "";
    } catch {}

    if (geminiRes.status === 429) {
      return jsonResponse(
        {
          error:
            "API đang chạm giới hạn lượt gọi miễn phí (429). Hãy đợi vài giây rồi thử lại.",
          code: "RATE_LIMIT",
        },
        429
      );
    }
    if (geminiRes.status === 401 || geminiRes.status === 403) {
      return jsonResponse(
        {
          error:
            "GEMINI_API_KEY trên Cloudflare không hợp lệ hoặc đã bị thu hồi.",
          code: "INVALID_SERVER_KEY",
        },
        502
      );
    }
    return jsonResponse(
      {
        error: `Gemini trả về lỗi (${geminiRes.status})${
          googleMsg ? `: ${googleMsg}` : "."
        }`,
        detail: errText.slice(0, 300),
      },
      502
    );
  }

  const geminiJson = await geminiRes.json();
  const rawText =
    geminiJson?.candidates?.[0]?.content?.parts
      ?.map((p) => p.text || "")
      .join("")
      .trim() || "";

  const parsed = extractJsonObject(rawText);
  if (!parsed) {
    return jsonResponse(
      {
        error: "Không phân tích được phản hồi JSON từ AI.",
        raw: rawText.slice(0, 200),
      },
      502
    );
  }

  const score = Math.max(0, Math.min(100, Math.round(Number(parsed.score) || 0)));
  const ok = Boolean(parsed.ok) && score >= PASS_SCORE_THRESHOLD;

  return jsonResponse({
    ok,
    score,
    isIsolatedPhoneme,
    isPhrase,
    heard: String(parsed.heard || "").trim(),
    tip:
      String(parsed.tip || "").trim() ||
      (ok
        ? isIsolatedPhoneme
          ? "Phát âm âm riêng chuẩn khẩu hình, không dư âm phụ."
          : isPhrase
            ? "Phát âm cả câu tự nhiên, rõ âm mục tiêu và âm cuối."
            : "Phát âm chuẩn xác, không dư hay thiếu âm cuối."
        : isIsolatedPhoneme
          ? "Chỉnh lại khẩu hình và tránh bật thêm âm 'ờ' phía sau."
          : isPhrase
            ? "Soi kỹ âm mục tiêu, không thêm/nuốt âm cuối và nối âm mượt hơn."
            : "Chú ý giữ đúng âm mục tiêu và không thêm/bớt âm cuối."),
    source: "cloudflare",
    model: activeModel,
  });
}
