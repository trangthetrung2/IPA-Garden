// Cloudflare Pages Function: /api/grade
// Azure Speech Pronunciation Assessment (REST API v1 — Phoneme-Level Scoring) + Vietnamese IPA Tip Engine

const JSON_HEADERS = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store",
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

const REQUEST_TIMEOUT_MS = 8000;

const PHONEME_TIPS = {
  "iː": "Âm /iː/ dài: kéo khóe miệng sang hai bên như đang cười, căng lưỡi và ngân dài hơi hơn âm 'i' tiếng Việt.",
  "i": "Âm /iː/ dài: kéo khóe miệng sang hai bên như đang cười, căng lưỡi và ngân dài hơi hơn âm 'i' tiếng Việt.",
  "iy": "Âm /iː/ dài: kéo khóe miệng sang hai bên như đang cười, căng lưỡi và ngân dài hơi hơn âm 'i' tiếng Việt.",
  "ɪ": "Âm /ɪ/ ngắn: thả lỏng môi và lưỡi, phát âm ngắn gọn dứt khoát giữa 'i' và 'ê', không kéo dài.",
  "ih": "Âm /ɪ/ ngắn: thả lỏng môi và lưỡi, phát âm ngắn gọn dứt khoát giữa 'i' và 'ê', không kéo dài.",
  "uː": "Âm /uː/ dài: chu tròn môi nhỏ về phía trước, đẩy cuống lưỡi lên cao và ngân dài hơi.",
  "u": "Âm /uː/ dài: chu tròn môi nhỏ về phía trước, đẩy cuống lưỡi lên cao và ngân dài hơi.",
  "uw": "Âm /uː/ dài: chu tròn môi nhỏ về phía trước, đẩy cuống lưỡi lên cao và ngân dài hơi.",
  "ʊ": "Âm /ʊ/ ngắn: thả lỏng môi (không chu chặt), đẩy nhẹ hơi ngắn gọn giữa 'u' và 'ư'.",
  "uh": "Âm /ʊ/ ngắn: thả lỏng môi (không chu chặt), đẩy nhẹ hơi ngắn gọn giữa 'u' và 'ư'.",
  "e": "Âm /e/: mở miệng vừa phải tự nhiên, phát âm gọn như 'e' nhưng dứt khoát, không kéo thành 'ê'.",
  "ɛ": "Âm /ɛ/: mở miệng tự nhiên, hạ nhẹ hàm dưới, phát âm ngắn gọn.",
  "eh": "Âm /ɛ/: mở miệng tự nhiên, hạ nhẹ hàm dưới, phát âm ngắn gọn.",
  "ə": "Âm /ə/ (schwa): thả lỏng hoàn toàn môi và lưỡi, đọc thật nhẹ và lướt nhanh ở âm tiết không nhấn trọng âm.",
  "ax": "Âm /ə/ (schwa): thả lỏng hoàn toàn môi và lưỡi, đọc thật nhẹ và lướt nhanh ở âm tiết không nhấn trọng âm.",
  "ɜː": "Âm /ɜː/ dài: hơi chu nhẹ môi, cong đầu lưỡi về phía sau (không chạm vòm miệng) và ngân dài.",
  "ɝ": "Âm /ɜːr/: hơi chu nhẹ môi, cong đầu lưỡi về phía sau (không chạm vòm miệng) và ngân dài.",
  "ɚ": "Âm /ər/: thả lỏng hàm, cong nhẹ đầu lưỡi về sau ở âm tiết nhẹ.",
  "er": "Âm /ɜː/ hoặc /ər/: cong nhẹ đầu lưỡi về phía sau (không chạm vòm miệng) để tạo độ rền đặc trưng.",
  "ɔː": "Âm /ɔː/ dài: tròn môi và hạ hàm dưới, phát âm sâu từ cuống họng và ngân dài hơn 'o' Việt.",
  "ɔ": "Âm /ɔː/: tròn môi và hạ hàm dưới, phát âm sâu từ cuống họng.",
  "ao": "Âm /ɔː/ dài: tròn môi và hạ hàm dưới, phát âm sâu từ cuống họng và ngân dài hơn 'o' Việt.",
  "æ": "Âm /æ/: mở rộng miệng cả chiều ngang lẫn chiều dọc, hạ thấp hàm dưới, phát âm lai giữa 'a' và 'e'.",
  "ae": "Âm /æ/: mở rộng miệng cả chiều ngang lẫn chiều dọc, hạ thấp hàm dưới, phát âm lai giữa 'a' và 'e'.",
  "ʌ": "Âm /ʌ/: mở miệng tự nhiên, bật hơi ngắn và dứt khoát từ giữa khoang miệng (gần như 'ă' ngắn).",
  "ah": "Âm /ʌ/: mở miệng tự nhiên, bật hơi ngắn và dứt khoát từ giữa khoang miệng (gần như 'ă' ngắn).",
  "ɑː": "Âm /ɑː/ dài: mở rộng khẩu hình theo chiều dọc, hạ thấp lưỡi và kéo dài âm 'a' sâu trong họng.",
  "ɑ": "Âm /ɑː/: mở rộng khẩu hình theo chiều dọc, hạ thấp lưỡi và phát âm 'a' sâu trong họng.",
  "aa": "Âm /ɑː/ dài: mở rộng khẩu hình theo chiều dọc, hạ thấp lưỡi và kéo dài âm 'a' sâu trong họng.",
  "ɒ": "Âm /ɒ/ ngắn: tròn môi nhẹ, hạ hàm dưới và bật âm 'o' ngắn dứt khoát.",

  "eɪ": "Âm đôi /eɪ/: bắt đầu bằng /e/ rồi lướt nhanh sang /ɪ/ (nâng nhẹ hàm), tránh đọc thành 'ê' phẳng.",
  "ey": "Âm đôi /eɪ/: bắt đầu bằng /e/ rồi lướt nhanh sang /ɪ/ (nâng nhẹ hàm), tránh đọc thành 'ê' phẳng.",
  "aɪ": "Âm đôi /aɪ/: mở rộng miệng ở /a/ rồi khép dần về /ɪ/, đọc liền mạch hai khẩu hình.",
  "ay": "Âm đôi /aɪ/: mở rộng miệng ở /a/ rồi khép dần về /ɪ/, đọc liền mạch hai khẩu hình.",
  "ɔɪ": "Âm đôi /ɔɪ/: tròn môi ở /ɔ/ rồi kéo khóe miệng sang ngang về /ɪ/.",
  "oy": "Âm đôi /ɔɪ/: tròn môi ở /ɔ/ rồi kéo khóe miệng sang ngang về /ɪ/.",
  "əʊ": "Âm đôi /oʊ/: bắt đầu từ giữa khoang miệng rồi thu tròn môi nhỏ lại về /ʊ/, không đọc thành 'ô' cứng.",
  "oʊ": "Âm đôi /oʊ/: bắt đầu từ giữa khoang miệng rồi thu tròn môi nhỏ lại về /ʊ/, không đọc thành 'ô' cứng.",
  "ow": "Âm đôi /oʊ/: bắt đầu từ giữa khoang miệng rồi thu tròn môi nhỏ lại về /ʊ/, không đọc thành 'ô' cứng.",
  "aʊ": "Âm đôi /aʊ/: mở rộng miệng ở /a/ rồi thu tròn môi dần về /ʊ/.",
  "aw": "Âm đôi /aʊ/: mở rộng miệng ở /a/ rồi thu tròn môi dần về /ʊ/.",
  "ɪə": "Âm đôi /ɪə/: đọc /ɪ/ ngắn rồi thả lỏng hàm lướt nhẹ về /ə/.",
  "eə": "Âm đôi /eə/: mở miệng ở /e/ rồi thả lỏng hàm lướt về /ə/.",
  "ʊə": "Âm đôi /ʊə/: chu nhẹ môi ở /ʊ/ rồi thả lỏng lướt sang /ə/.",

  "p": "Âm /p/: mím chặt hai môi, nén hơi rồi bật mạnh luồng gió ra ngoài (không rung cổ họng, không thêm 'ờ').",
  "b": "Âm /b/: mím môi và bật âm có rung dây thanh quản.",
  "t": "Âm /t/: đặt đầu lưỡi chạm chân răng trên, bật luồng gió mạnh và sắc gọn, không đọc thành 'tờ'.",
  "d": "Âm /d/: đặt đầu lưỡi chạm chân răng trên, bật âm có rung cổ họng.",
  "k": "Âm /k/: nâng cuống lưỡi chạm vòm mềm và bật mạnh luồng hơi ra ngoài (không thêm 'ờ' ở đuôi).",
  "g": "Âm /g/: nâng cuống lưỡi chạm vòm mềm và bật âm có rung cổ họng.",
  "ɡ": "Âm /ɡ/: nâng cuống lưỡi chạm vòm mềm và bật âm có rung cổ họng.",
  "f": "Âm /f/: đặt nhẹ răng cửa trên chạm môi dưới, thổi luồng gió đều ra ngoài (không đọc thành 'ph' hai môi).",
  "v": "Âm /v/: đặt nhẹ răng cửa trên chạm môi dưới và rung dây thanh quản rõ ràng.",
  "θ": "Âm /θ/ (th vô thanh): đưa nhẹ đầu lưỡi ra giữa hai hàm răng và thổi gió đều, không đọc thành 'thờ' hay 's'.",
  "th": "Âm /θ/ (th vô thanh): đưa nhẹ đầu lưỡi ra giữa hai hàm răng và thổi gió đều, không đọc thành 'thờ' hay 's'.",
  "ð": "Âm /ð/ (th hữu thanh): đặt nhẹ đầu lưỡi giữa hai hàm răng và rung cổ họng (không đọc thành 'dờ').",
  "dh": "Âm /ð/ (th hữu thanh): đặt nhẹ đầu lưỡi giữa hai hàm răng và rung cổ họng (không đọc thành 'dờ').",
  "s": "Âm /s/: khép nhẹ hai hàm răng, đẩy luồng gió xì sắc gọn qua kẽ răng (không rung cổ họng).",
  "z": "Âm /z/: giữ khẩu hình giống /s/ nhưng phải rung rõ dây thanh quản tạo tiếng vo ve.",
  "ʃ": "Âm /ʃ/ (sh): chu tròn môi hướng về trước, nâng mặt lưỡi và thổi luồng gió dày (như ra hiệu im lặng).",
  "sh": "Âm /ʃ/ (sh): chu tròn môi hướng về trước, nâng mặt lưỡi và thổi luồng gió dày (như ra hiệu im lặng).",
  "ʒ": "Âm /ʒ/: chu tròn môi giống /ʃ/ nhưng rung mạnh dây thanh quản.",
  "zh": "Âm /ʒ/: chu tròn môi giống /ʃ/ nhưng rung mạnh dây thanh quản.",
  "tʃ": "Âm /tʃ/ (ch): chu môi nhẹ, đặt đầu lưỡi chạm lợi trên chặn hơi rồi bật mạnh luồng gió ra.",
  "ch": "Âm /tʃ/ (ch): chu môi nhẹ, đặt đầu lưỡi chạm lợi trên chặn hơi rồi bật mạnh luồng gió ra.",
  "dʒ": "Âm /dʒ/ (j): giữ khẩu hình giống /tʃ/ nhưng bật âm kèm rung dây thanh quản.",
  "jh": "Âm /dʒ/ (j): giữ khẩu hình giống /tʃ/ nhưng bật âm kèm rung dây thanh quản.",
  "r": "Âm /r/: hơi chu môi, uốn cong đầu lưỡi về phía sau (tuyệt đối không để đầu lưỡi chạm vòm miệng).",
  "ɹ": "Âm /r/: hơi chu môi, uốn cong đầu lưỡi về phía sau (tuyệt đối không để đầu lưỡi chạm vòm miệng).",
  "l": "Âm /l/: chạm chắc đầu lưỡi lên chân răng hàm trên; nếu đứng cuối từ phải giữ đầu lưỡi chạm lợi, tránh nuốt thành 'u/o'.",
  "w": "Âm /w/: chu tròn môi nhỏ như huýt sáo rồi mở nhanh sang nguyên âm kế tiếp.",
  "j": "Âm /j/ (y): nâng phần giữa lưỡi sát vòm cứng và lướt nhanh sang nguyên âm sau.",
  "y": "Âm /j/ (y): nâng phần giữa lưỡi sát vòm cứng và lướt nhanh sang nguyên âm sau.",
  "ŋ": "Âm /ŋ/ (ng): nâng cuống lưỡi chạm vòm mềm và đẩy âm thoát qua đường mũi.",
  "ng": "Âm /ŋ/ (ng): nâng cuống lưỡi chạm vòm mềm và đẩy âm thoát qua đường mũi.",
  "h": "Âm /h/: mở miệng tự nhiên, đẩy nhẹ một luồng hơi ấm từ cổ họng ra ngoài.",
  "hh": "Âm /h/: mở miệng tự nhiên, đẩy nhẹ một luồng hơi ấm từ cổ họng ra ngoài.",
};

function getSpeechConfigs(env) {
  const rawKeys = String(env.AZURE_SPEECH_KEY || "")
    .split(/[\n,;]+/)
    .map((k) => k.trim())
    .filter(Boolean);
  const region = String(env.AZURE_SPEECH_REGION || "japaneast").trim().toLowerCase();
  return rawKeys.map((key) => ({ key, region }));
}

function normalizeText(str) {
  return String(str || "")
    .toLowerCase()
    .replace(/[^a-z0-9\s']/g, "")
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

function formatPhonemeLabel(sym) {
  const clean = String(sym || "").replace(/^\/+|\/+$/g, "").trim();
  return clean ? `/${clean}/` : "";
}

function lookupPhonemeTip(sym, isWordFinal = false) {
  const raw = String(sym || "").replace(/^\/+|\/+$/g, "").trim();
  const lower = raw.toLowerCase();
  if (isWordFinal && lower === "l") {
    return "Lỗi nuốt âm /l/ cuối (Dark L): khi kết thúc từ, bạn phải đưa đầu lưỡi chạm hẳn lên chân răng trên, không buông lưỡi thành âm 'u/o'.";
  }
  return (
    PHONEME_TIPS[raw] ||
    PHONEME_TIPS[lower] ||
    `Âm ${formatPhonemeLabel(raw)} chưa chuẩn xác, hãy chú ý đặt đúng vị trí lưỡi và độ mở của môi.`
  );
}

function inspectWavHeader(bytes) {
  const isRiff =
    bytes.length >= 44 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46;
  if (!isRiff) return { isWav: false, sampleRate: 16000 };
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const sampleRate = view.getUint32(24, true) || 16000;
  return { isWav: true, sampleRate };
}

async function callAzurePronunciation({ key, region, referenceText, wavBytes, sampleRate }) {
  const assessmentConfig = {
    ReferenceText: referenceText,
    GradingSystem: "HundredMark",
    Granularity: "Phoneme",
    Dimension: "Comprehensive",
    EnableMiscue: true,
    PhonemeAlphabet: "IPA",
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
      engine: "Azure Speech Pronunciation Assessment",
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
      targetPhoneme = "",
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
          ok: false,
          score: 0,
          heard: "",
          tip: "Đoạn ghi âm quá ngắn hoặc trống. Hãy bấm micro và đọc rõ ràng hơn.",
          modelUsed: "Azure Speech",
        }),
        { status: 200, headers: JSON_HEADERS }
      );
    }

    const { isWav, sampleRate } = inspectWavHeader(wavBytes);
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
      return new Response(
        JSON.stringify({
          ok: false,
          score: 0,
          heard: "",
          tip: `Azure chưa nghe rõ từ/câu (${status || "NoMatch"}). Hãy đưa micro lại gần và đọc dứt khoát hơn.`,
          modelUsed: "Azure Speech",
        }),
        { status: 200, headers: JSON_HEADERS }
      );
    }

    const heard = String(best.Display || azureData.DisplayText || "").trim();
    // REST API v1 trả điểm trực tiếp trên `best` (phẳng); SDK trả lồng trong `best.PronunciationAssessment`
    const pron = best.PronunciationAssessment || best;
    const words = Array.isArray(best.Words) ? best.Words : [];

    const firstWordAssess = words.length ? (words[0].PronunciationAssessment || words[0]) : null;
    const rawScore =
      pron.PronScore ??
      pron.AccuracyScore ??
      firstWordAssess?.AccuracyScore ??
      0;

    let score = Math.max(0, Math.min(100, Math.round(Number(rawScore || 0))));

    // Thu thập điểm từng âm vị & tìm lỗi cụ thể
    const phonemeDetails = [];
    const omittedWords = [];
    const weakWords = [];
    let weakestPhoneme = null;
    let targetPhonemeMatch = null;
    const cleanFocusPhoneme = String(targetPhoneme || "").replace(/^\/+|\/+$/g, "").trim();

    for (let wIdx = 0; wIdx < words.length; wIdx++) {
      const wObj = words[wIdx];
      const wText = String(wObj.Word || "");
      const wAssess = wObj.PronunciationAssessment || wObj;
      const wScore = Math.round(Number(wAssess.AccuracyScore ?? 0));
      const errType = String(wAssess.ErrorType || "None");

      if (errType === "Omission") {
        omittedWords.push(wText);
      } else if (wScore < 75 || errType === "Mispronunciation") {
        weakWords.push({ word: wText, score: wScore });
      }

      const phList = Array.isArray(wObj.Phonemes) ? wObj.Phonemes : [];
      for (let pIdx = 0; pIdx < phList.length; pIdx++) {
        const pObj = phList[pIdx];
        const pSym = String(pObj.Phoneme || "");
        const pAssess = pObj.PronunciationAssessment || pObj;
        const pScore = Math.round(Number(pAssess.AccuracyScore ?? 0));
        const isWordFinal = pIdx === phList.length - 1;

        const item = {
          word: wText,
          phoneme: pSym,
          score: pScore,
          isWordFinal,
        };
        phonemeDetails.push(item);

        if (cleanFocusPhoneme && pSym === cleanFocusPhoneme) {
          if (!targetPhonemeMatch || pScore < targetPhonemeMatch.score) {
            targetPhonemeMatch = item;
          }
        }
        if (!weakestPhoneme || pScore < weakestPhoneme.score) {
          weakestPhoneme = item;
        }
      }
    }

    // Kiểm tra từ đơn đọc nhầm sang từ khác (vd: "endure" -> "enjoy")
    if (!isPhrase && !isIsolatedPhoneme && normalizeText(heard) !== normalizeText(referenceText)) {
      if (score > 62) score = 62;
    }

    // Kiểm tra đọc thiếu từ trong câu/cụm từ
    if (isPhrase && omittedWords.length > 0) {
      const cap = Math.max(
        30,
        Math.round(((words.length - omittedWords.length) / Math.max(1, words.length)) * 85)
      );
      if (score > cap) score = cap;
    }

    const ok = score >= 80 && omittedWords.length === 0;
    let tip = "";

    if (ok) {
      if (targetPhonemeMatch) {
        tip = `Chuẩn xác! Âm trọng tâm ${formatPhonemeLabel(targetPhonemeMatch.phoneme)} đạt ${targetPhonemeMatch.score}/100, khẩu hình và độ rõ rất tốt.`;
      } else if (weakestPhoneme && weakestPhoneme.score < 82) {
        tip = `Đạt chuẩn (${score}/100)! Để tự nhiên như bản xứ hơn, bạn có thể nhấn rõ thêm âm ${formatPhonemeLabel(weakestPhoneme.phoneme)} (${weakestPhoneme.score}/100).`;
      } else {
        tip = "Phát âm chuẩn xác, rõ âm tiết và giữ đúng nhịp điệu!";
      }
    } else if (omittedWords.length > 0) {
      tip = `Bạn đọc thiếu từ (${omittedWords.slice(0, 4).join(", ")}). Hãy đọc đầy đủ từng từ và không nuốt âm cuối.`;
    } else if (isIsolatedPhoneme) {
      tip = `Azure chấm chính xác nhất theo từ/câu hoàn chỉnh. Ở tab Âm, hãy thử đọc hẳn từ mẫu "${referenceText}" hoặc chuyển sang tab Từ đơn.`;
    } else if (!isPhrase && normalizeText(heard) !== normalizeText(referenceText)) {
      const targetTip = weakestPhoneme ? lookupPhonemeTip(weakestPhoneme.phoneme, weakestPhoneme.isWordFinal) : "";
      tip = `Hệ thống nghe thành "${heard}" thay vì "${referenceText}". ${targetTip}`;
    } else if (targetPhonemeMatch && targetPhonemeMatch.score < 78) {
      tip = `Âm trọng tâm ${formatPhonemeLabel(targetPhonemeMatch.phoneme)} mới đạt ${targetPhonemeMatch.score}/100. ${lookupPhonemeTip(
        targetPhonemeMatch.phoneme,
        targetPhonemeMatch.isWordFinal
      )}`;
    } else if (weakestPhoneme && weakestPhoneme.score < 80) {
      const posNote = weakestPhoneme.isWordFinal ? " ở cuối từ" : "";
      const wordNote = isPhrase ? ` trong từ "${weakestPhoneme.word}"` : "";
      tip = `Âm ${formatPhonemeLabel(weakestPhoneme.phoneme)}${posNote}${wordNote} bị yếu (${weakestPhoneme.score}/100). ${lookupPhonemeTip(
        weakestPhoneme.phoneme,
        weakestPhoneme.isWordFinal
      )}`;
    } else if (weakWords.length > 0) {
      const worstWord = weakWords.sort((a, b) => a.score - b.score)[0];
      tip = `Từ "${worstWord.word}" chưa rõ (${worstWord.score}/100), hãy chú ý nhấn đúng trọng âm và bật rõ phụ âm cuối.`;
    } else {
      tip = "Âm tiết hoặc trọng âm chưa thật sự sắc nét, hãy đọc chậm lại một nhịp và nhấn rõ âm chính.";
    }

    return new Response(
      JSON.stringify({
        ok,
        score,
        heard,
        tip,
        phonemes: phonemeDetails,
        accuracyScore: Math.round(Number(pron.AccuracyScore ?? score)),
        fluencyScore: Math.round(Number(pron.FluencyScore ?? score)),
        completenessScore: Math.round(Number(pron.CompletenessScore ?? 100)),
        modelUsed: "Azure Speech",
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
