const DEFAULT_MODEL = "gemini-3.5-flash-lite";
const FALLBACK_MODEL = "gemini-3.5-flash-lite";
const MAX_AUDIO_BASE64_LEN = 3_000_000; // ~2.2 MB giới hạn an toàn cho cụm từ 5–7 giây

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
    version: 2.1,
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
  const targetPhoneme = String(body.targetPhoneme || "").trim();
  const isPhrase = Boolean(body.isPhrase) || text.includes(" ");
  const audioBase64 = String(body.audioBase64 || "").trim();
  const mimeType = normalizeMimeType(body.mimeType);

  if (!text || !audioBase64) {
    return jsonResponse(
      { error: "Thiếu từ/cụm từ mục tiêu hoặc dữ liệu âm thanh (audioBase64)." },
      400
    );
  }

  if (audioBase64.length < 600) {
    return jsonResponse(
      { error: "File âm thanh quá ngắn hoặc rỗng — hãy giữ micro nói rõ khoảng 1 giây." },
      400
    );
  }

  if (audioBase64.length > MAX_AUDIO_BASE64_LEN) {
    return jsonResponse(
      { error: "Đoạn ghi âm quá dài. Hãy đọc gọn trong khoảng 1–7 giây." },
      413
    );
  }

  const prompt = isPhrase
    ? [
        `You are a strict US English pronunciation coach for Vietnamese learners.`,
        `Target phrase: "${text}" (${ipa}).`,
        `Focus IPA phoneme: ${targetPhoneme} (especially in "${targetWord}").`,
        `Listen carefully to the user's audio and evaluate:`,
        `1) Accuracy of ${targetPhoneme} inside "${targetWord}" and the phrase,`,
        `2) Missing final consonants (ending sounds), word linking, and natural stress/rhythm.`,
        `If audio is silent, noise-only, or unintelligible, return ok=false, score=0, heard="", tip="Chưa nghe rõ giọng đọc, hãy nói gần micro hơn.".`,
        `Return ONLY valid JSON with exact keys: {"ok": boolean, "score": integer 0-100, "heard": "string", "tip": "1-2 concise Vietnamese sentences under 32 words pointing out the target phoneme, ending sounds, or linking"}`,
      ].join("\n")
    : [
        `You are a strict US English pronunciation coach for Vietnamese learners.`,
        `Target word: "${text}" (${ipa}). Target IPA phoneme: ${targetPhoneme}.`,
        `Listen carefully to the user's audio and evaluate both the word and the target phoneme.`,
        `If audio is silent, noise-only, or unintelligible, return ok=false, score=0, heard="", tip="Chưa nghe rõ giọng đọc, hãy nói gần micro hơn.".`,
        `Return ONLY valid JSON with exact keys: {"ok": boolean, "score": integer 0-100, "heard": "string", "tip": "1 concise Vietnamese articulatory tip under 18 words"}`,
      ].join("\n");

  // Không ép thinkingConfig để tương thích mọi đời Gemini 3.5 / 3.8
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
      temperature: 0.1,
      maxOutputTokens: isPhrase ? 450 : 350,
      responseMimeType: "application/json",
    },
  };

  let activeModel = (env.GEMINI_MODEL || DEFAULT_MODEL).trim();
  let geminiRes;
  try {
    geminiRes = await callGeminiModel(apiKey, activeModel, payload);

    // Nếu model chính quá tải (503) hoặc không tìm thấy (404), tự chuyển sang model dự phòng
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
  const ok = typeof parsed.ok === "boolean" ? parsed.ok : score >= 75;

  return jsonResponse({
    ok,
    score,
    isPhrase,
    heard: String(parsed.heard || "").trim(),
    tip:
      String(parsed.tip || "").trim() ||
      (ok
        ? isPhrase
          ? "Phát âm cả cụm tự nhiên, rõ âm mục tiêu và âm cuối."
          : "Phát âm rõ và đạt chuẩn âm mục tiêu."
        : isPhrase
          ? "Chú ý giữ rõ âm mục tiêu, bật đủ âm cuối và nối âm mượt hơn."
          : "Hãy chú ý lại khẩu hình lưỡi/môi và thử đọc lại."),
    source: "cloudflare",
    model: activeModel,
  });
}
