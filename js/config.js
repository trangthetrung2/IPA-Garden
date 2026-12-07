export const PHONEMES_JSON_URL = "./phonemes.json";

export const ASSET_FOLDERS = {
  farm: "./asset/farm",
  truck: "./asset/truck",
  city: "./asset/city",
  streak: "./streak",
};

export const DEFAULT_EQUIPPED_ASSETS = {
  farm: "farm1",
  truck: "truck1",
  city: "city1",
  pass: null,
};

export const FARM_CROPS = [
  "🌻", "🌸", "🍓", "🍊", "🍎", "🍇", "🍑", "🍉", "🍍", "🥭", "🫐",
  "🌹", "🌷", "🪷", "🌼", "🌺", "🍒", "🥝", "🍋", "🍌", "🍐", "🍏",
  "🍈", "🥥", "🍅", "🍆", "🥑", "🌽", "🥕", "🫑", "🥒", "🥦", "🍄",
  "🌰", "🥜", "🫛", "🫚", "🧅", "🧄", "🥔", "🍠", "💐", "🪻", "🏵️"
];

export const STREAK_TIERS = [
  { key: "bronze",   name: "Huy hiệu Đồng",      min: 0,   max: 4,        rangeText: "0 – 4 ngày",   bonusPct: 0,  fallback: "🥉" },
  { key: "silver",   name: "Huy hiệu Bạc",       min: 5,   max: 14,       rangeText: "5 – 14 ngày",  bonusPct: 3,  fallback: "🥈" },
  { key: "gold",     name: "Huy hiệu Vàng",      min: 15,  max: 29,       rangeText: "15 – 29 ngày", bonusPct: 7,  fallback: "🥇" },
  { key: "platinum", name: "Huy hiệu Bạch Kim",  min: 30,  max: 59,       rangeText: "30 – 59 ngày", bonusPct: 12, fallback: "💠" },
  { key: "emerald",  name: "Huy hiệu Lục Bảo",   min: 60,  max: 99,       rangeText: "60 – 99 ngày", bonusPct: 20, fallback: "❇️" },
  { key: "diamond",  name: "Huy hiệu Kim Cương", min: 100, max: Infinity, rangeText: "100+ ngày",    bonusPct: 35, fallback: "💎" },
];

export const PHONEME_TTS_MAP = {
  "/iː/": "ee", "/ɪ/": "ih", "/uː/": "oo", "/ʊ/": "uh", "/ɛ/": "eh", "/ə/": "uh",
  "/ɜːr/": "err", "/ɔː/": "aw", "/æ/": "aa", "/ʌ/": "uh", "/ɑː/": "aah", "/ɒ/": "ah",
  "/eɪ/": "ay", "/aɪ/": "eye", "/ɔɪ/": "oy", "/oʊ/": "oh", "/aʊ/": "ow",
  "/ɪr/": "ear", "/ɛr/": "air", "/ʊr/": "oor",
  "/p/": "puh", "/b/": "buh", "/t/": "tuh", "/d/": "duh", "/k/": "kuh", "/ɡ/": "guh",
  "/tʃ/": "ch", "/dʒ/": "juh", "/f/": "fff", "/v/": "vvv", "/θ/": "thhh", "/ð/": "thh",
  "/s/": "sss", "/z/": "zzz", "/ʃ/": "shhh", "/ʒ/": "zhh", "/h/": "hhh",
  "/m/": "mmm", "/n/": "nnn", "/ŋ/": "ng", "/l/": "lll", "/r/": "rrr", "/w/": "wuh", "/j/": "yuh"
};

export const DEFAULT_PHONEME_TIPS = {
  "/iː/": "Kéo khóe miệng sang hai bên như mỉm cười nhẹ, đầu lưỡi đặt sau răng dưới, giữ hơi dài.",
  "/ɪ/": "Thả lỏng môi và hàm, miệng mở hơn /iː/ một chút, phát âm ngắn gọn giữa 'i' và 'ê'.",
  "/uː/": "Chu môi tròn nhỏ về phía trước, nâng gốc lưỡi lên cao, kéo dài âm 'u'.",
  "/ʊ/": "Môi hơi tròn nhưng thả lỏng, không chu chặt như /uː/, bật âm 'u' thật ngắn và gọn.",
  "/ɛ/": "Mở miệng vừa phải, thả lỏng môi và lưỡi, phát âm ngắn gọn gần giống 'e' tiếng Việt.",
  "/ə/": "Thả lỏng hoàn toàn môi, hàm và lưỡi; phát âm 'ơ' cực nhẹ, ngắn và không nhấn trọng âm.",
  "/ɜːr/": "Môi hơi tròn nhẹ, kéo đầu lưỡi cong nhẹ vào trong (không chạm vòm miệng), giữ hơi dài.",
  "/ɔː/": "Hạ hàm nhẹ, môi tròn và hơi đưa ra trước, kéo dài âm 'o' sâu trong khoang miệng.",
  "/æ/": "Mở rộng miệng theo cả chiều dọc và ngang, hạ cằm xuống, phát âm bẹt giữa 'a' và 'e'.",
  "/ʌ/": "Thả lỏng miệng, mở nhẹ và phát âm ngắn gọn từ giữa khoang miệng, gần giống 'â/ă'.",
  "/ɑː/": "Hạ hàm rộng xuống, mở lớn khoang miệng, lưỡi hạ thấp phía sau, kéo dài âm 'a' trầm.",
  "/ɒ/": "Mở miệng rộng và hơi tròn môi, phát âm ngắn gọn giữa 'o' và 'a' (giọng Mỹ thường đọc gần /ɑː/).",
  "/eɪ/": "Bắt đầu từ miệng mở vừa (/e/), sau đó trượt mượt khóe miệng sang hai bên về /ɪ/.",
  "/aɪ/": "Mở rộng miệng ở âm /a/, rồi nâng lưỡi và thu nhẹ khóe miệng lướt nhanh sang /ɪ/.",
  "/ɔɪ/": "Tròn môi phát âm /ɔ/, sau đó giãn nhẹ khóe miệng lướt mượt sang /ɪ/.",
  "/oʊ/": "Bắt đầu với âm /o/, rồi khép tròn môi dần về phía trước tạo đuôi /ʊ/ rõ ràng.",
  "/aʊ/": "Mở rộng miệng ở âm /a/, sau đó chu tròn môi dần về trước lướt sang /ʊ/.",
  "/ɪr/": "Bắt đầu với âm /ɪ/ ngắn, rồi cuộn nhẹ đầu lưỡi vào trong về âm /r/ (giọng Anh lướt sang /ə/).",
  "/ɛr/": "Mở miệng ở âm /ɛ/, sau đó cuộn nhẹ đầu lưỡi vào trong sang /r/ (giọng Anh lướt sang /ə/).",
  "/ʊr/": "Chu nhẹ môi ở âm /ʊ/, rồi kéo cong nhẹ đầu lưỡi về sau sang /r/ (giọng Anh lướt sang /ə/).",
  "/p/": "Mím chặt hai môi, nén hơi bên trong rồi bật mạnh luồng khí ra ngoài; cổ họng không rung.",
  "/b/": "Khẩu hình mím hai môi giống /p/, nhưng khi bật ra cần rung dây thanh quản ở cổ họng.",
  "/t/": "Đặt đầu lưỡi chạm chân răng hàm trên, nén hơi rồi bật mạnh dứt khoát; cổ họng không rung.",
  "/d/": "Đặt đầu lưỡi ở chân răng trên giống /t/, bật nhẹ hơn và làm rung dây thanh ở cổ họng.",
  "/k/": "Nâng gốc lưỡi chạm ngạc mềm phía sau, chặn hơi rồi bật mạnh ra ngoài; cổ họng không rung.",
  "/ɡ/": "Vị trí gốc lưỡi giống /k/, nhưng bật âm kèm rung dây thanh quản ở cổ họng.",
  "/tʃ/": "Chu nhẹ môi, đặt đầu lưỡi chạm lợi trên như /t/ rồi bật mạnh luồng hơi xát ra như 'ch'; không rung cổ.",
  "/dʒ/": "Chu nhẹ môi và đặt lưỡi giống /tʃ/, bật âm kèm rung rõ dây thanh quản ở cổ họng.",
  "/f/": "Đặt nhẹ cạnh răng cửa hàm trên lên môi dưới, thổi luồng hơi ma sát qua khe; cổ họng không rung.",
  "/v/": "Răng trên chạm nhẹ môi dưới giống /f/, đẩy hơi qua khe đồng thời rung dây thanh quản.",
  "/θ/": "Đưa nhẹ đầu lưỡi ra giữa hai hàm răng (không cắn chặt), thổi hơi êm qua khe; cổ họng không rung.",
  "/ð/": "Đặt đầu lưỡi giữa hai hàm răng giống /θ/, thổi hơi ra đồng thời rung rõ cổ họng.",
  "/s/": "Khép nhẹ hai hàm răng, đầu lưỡi gần lợi trên (không chạm răng), đẩy hơi xì sắc nét; không rung cổ.",
  "/z/": "Khẩu hình giống /s/, đẩy hơi qua khe răng đồng thời làm rung dây thanh như tiếng ong kêu.",
  "/ʃ/": "Chu môi tròn ra trước, nâng mặt lưỡi gần vòm miệng rồi thổi luồng hơi dài 'suỵt'; không rung cổ.",
  "/ʒ/": "Chu môi và đặt lưỡi giống /ʃ/, thổi hơi ma sát đồng thời rung dây thanh quản ở cổ họng.",
  "/h/": "Mở nhẹ miệng và thả lỏng lưỡi, đẩy một luồng hơi ấm trực tiếp từ cổ họng ra ngoài; không rung thanh.",
  "/m/": "Mím kín hai môi, đẩy âm rung đi qua khoang mũi; cổ họng rung rõ.",
  "/n/": "Đặt đầu lưỡi áp chặt vào chân răng hàm trên để chặn hơi miệng, cho âm rung thoát qua mũi.",
  "/ŋ/": "Hơi mở miệng, nâng gốc lưỡi chạm vòm mềm phía sau (như 'ng' cuối từ), đẩy âm rung qua mũi.",
  "/l/": "Chạm đầu lưỡi lên chân răng hàm trên, để luồng âm rung thoát ra hai bên cạnh lưỡi.",
  "/r/": "Chu nhẹ môi, cuộn đầu lưỡi cong lên về phía sau (tuyệt đối không chạm vòm miệng); cổ họng rung.",
  "/w/": "Chu môi tròn nhỏ như sắp đọc /uː/, rồi mở nhanh sang nguyên âm kế tiếp; cổ họng rung.",
  "/j/": "Nâng phần giữa lưỡi sát vòm cứng như chuẩn bị đọc /iː/, rồi lướt nhanh sang nguyên âm sau; cổ họng rung."
};

const DEFAULT_TIPS_BY_ID = [
  "/iː/", "/ɪ/", "/uː/", "/ʊ/", "/ɛ/", "/ə/", "/ɜːr/", "/ɔː/", "/æ/", "/ʌ/",
  "/ɑː/", "/ɒ/", "/eɪ/", "/aɪ/", "/ɔɪ/", "/oʊ/", "/aʊ/", "/ɪr/", "/ɛr/", "/ʊr/",
  "/p/", "/b/", "/t/", "/d/", "/k/", "/ɡ/", "/tʃ/", "/dʒ/", "/f/", "/v/",
  "/θ/", "/ð/", "/s/", "/z/", "/ʃ/", "/ʒ/", "/h/", "/m/", "/n/", "/ŋ/",
  "/l/", "/r/", "/w/", "/j/"
];

export function getFallbackTip(ipa, id) {
  const cleanIpa = String(ipa || "").trim();
  if (DEFAULT_PHONEME_TIPS[cleanIpa]) return DEFAULT_PHONEME_TIPS[cleanIpa];
  const normalized = cleanIpa.replace(/g/g, "ɡ").replace(/^\/e\/$/, "/ɛ/");
  if (DEFAULT_PHONEME_TIPS[normalized]) return DEFAULT_PHONEME_TIPS[normalized];
  const byIdKey = DEFAULT_TIPS_BY_ID[(Number(id) || 0) - 1];
  return byIdKey ? (DEFAULT_PHONEME_TIPS[byIdKey] || "") : "";
}

export const STORAGE = {
  mastered: "ipa44_mastered_v2",
  goldStars: "ipa44_gold_stars_v6",
  masteredPhrases: "ipa44_mastered_phrases_v3",
  mode: "ipa44_grade_mode_v8",
  money: "ipa44_money_v1",
  farmDay: "ipa44_farm_day_7am_v1",
  dailyHarvestCount: "ipa44_daily_harvest_count_v1",
  streak: "ipa44_streak_v1",
  streakLastQualifiedDay: "ipa44_streak_last_qual_day_v1",
  missedStreakOffer: "ipa44_missed_streak_offer_v1",
  missedPromptShownDay: "ipa44_missed_prompt_shown_day_v1",
  shopInventory: "ipa44_shop_inventory_v1",
};

export const ASSET_FOLDERS = {
  farm: "./asset/farm",
  truck: "./asset/truck",
  city: "./asset/city",
  road: "./asset/road",
  streak: "./streak",
};

export const DEFAULT_EQUIPPED_ASSETS = {
  farm: "farm1",
  truck: "truck1",
  city: "city1",
  roadBase: "road-base",
  roadBloom: "road-bloom",
  pass: null,
};
