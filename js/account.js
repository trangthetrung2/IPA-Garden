import { FIREBASE_CONFIG } from "./firebase-config.js";
import { STORAGE } from "./config.js";
import { $, state, escapeHtml } from "./state.js";

const keys = Object.values(STORAGE);
const metrics = ["bestDailyEarned", "longestStreak"];
let auth, db, fs, au, user = null, busy = false, selected = metrics[0], rankEpoch = 0;
let ranks = {};
const configured = Boolean(FIREBASE_CONFIG?.apiKey && FIREBASE_CONFIG?.projectId && FIREBASE_CONFIG?.authDomain && FIREBASE_CONFIG?.appId);
const num = v => Number.isSafeInteger(v) && v >= 0 ? v : 0;
const idleGame = () => !(state.isRecording || state.recordingPending || state.processingRecording || state.gradingInFlight || state.isHarvestReturning || state.isSwiping);
const privateRef = u => fs.doc(db, "players", u.uid);
const publicRef = u => fs.doc(db, "leaderboard", u.uid);
function status(msg) { $("accountStatus").textContent = msg; }
export function renderRecords() {
  $("bestEarnValue").textContent = num(state.records.bestDailyEarned).toLocaleString("vi-VN") + "$";
  $("longestStreakValue").textContent = String(num(state.records.longestStreak));
  for (const [metric, id] of [[metrics[0],"bestEarnRank"],[metrics[1],"longestStreakRank"]]) {
    const r = ranks[metric];
    $(id).textContent = r && r.value === num(state.records[metric]) ? "Rank " + r.rank + "/" + r.total : "Rank —";
  }
  $("accountBtn").textContent = user ? "Tài khoản Google" : "Đăng nhập Google";
}
function snapshot() {
  return Object.fromEntries(keys.map(k => [k, localStorage.getItem(k)]));
}
function validateSnapshot(s) {
  if (!s || typeof s !== "object" || Array.isArray(s)) throw Error("Bản lưu không hợp lệ.");
  for (const k of Object.keys(s)) {
    if (!keys.includes(k) || (s[k] !== null && typeof s[k] !== "string") || (typeof s[k] === "string" && s[k].length > 400000)) throw Error("Bản lưu không hợp lệ.");
  }
  if (keys.some(k => !Object.prototype.hasOwnProperty.call(s,k))) throw Error("Bản lưu khác phiên bản; chưa thể nhập an toàn.");
}
function openAccount() {
  $("rankModal").classList.remove("show");
  $("accountModal").classList.add("show");
}
function syncUI() {
  $("googleLoginBtn").disabled = !auth || !!user || busy || !$("termsConsent").checked || !$("accountConsent").checked;
  $("accountConsentFields").hidden = !!user;
  $("googleLoginBtn").hidden = !!user;
  $("accountActions").hidden = !user;
  for (const id of ["uploadSaveBtn","downloadSaveBtn","publishRankBtn","unpublishRankBtn","logoutBtn","deleteAccountBtn"]) $(id).disabled = busy || !user;
  renderRecords();
}
async function action(fn) {
  if (busy) return;
  busy = true; syncUI();
  try { await fn(); } catch (e) { status(e?.message || "Không kết nối được Firebase."); }
  finally { busy = false; syncUI(); }
}
async function upload() {
  const u = user;
  if (!u || !idleGame()) throw Error("Hãy hoàn thành lượt chơi trước khi sao lưu.");
  const ref = privateRef(u), before = await fs.getDocFromServer(ref);
  if (!idleGame() || user?.uid !== u.uid) return;
  if (before.exists() && !confirm("Tài khoản đã có bản lưu. Ghi đè bằng bản trên thiết bị này? Không cộng dồn tiền hoặc tiến độ.")) return;
  const data = snapshot();
  validateSnapshot(data);
  await fs.runTransaction(db, async tx => {
    const now = await tx.get(ref);
    if (now.exists() !== before.exists() || (now.exists() && now.data().revision !== before.data().revision)) throw Error("Bản lưu đã thay đổi trên thiết bị khác. Hãy thử lại.");
    tx.set(ref, { snapshot: data, revision: crypto.randomUUID(), updatedAt: fs.serverTimestamp() });
  });
  status("Đã sao lưu. Bản lưu khách vẫn còn trên thiết bị.");
}
// Called only after an explicit Google sign-in, not on background session restore.
// Never replace an existing cloud save, even if another device creates one concurrently.
async function offerInitialBackup(u) {
  const sameUser = () => auth?.currentUser?.uid === u.uid;
  const ref = privateRef(u);
  if (!sameUser()) return;
  const existing = await fs.getDocFromServer(ref);
  if (!sameUser()) return;
  if (existing.exists()) {
    status("Tài khoản đã có bản lưu cloud. Tiến độ trên máy vẫn giữ nguyên. Chọn Khôi phục từ cloud nếu muốn dùng bản lưu đó.");
    return;
  }
  if (!idleGame()) {
    status("Tài khoản chưa có bản lưu cloud. Hoàn thành lượt chơi rồi chọn Sao lưu lên cloud để nhập tiến độ hiện tại.");
    return;
  }
  if (!confirm("Tài khoản chưa có bản lưu cloud. Bạn có muốn sao lưu toàn bộ tiến độ đang lưu trên thiết bị này vào tài khoản Google vừa đăng nhập không? Chỉ đồng ý nếu đây là tiến độ của bạn. Bản trên máy vẫn giữ nguyên.")) {
    status("Đã đăng nhập. Tiến độ trên máy giữ nguyên; bạn có thể sao lưu bất cứ lúc nào.");
    return;
  }
  if (!sameUser() || !idleGame()) return;
  const data = snapshot();
  validateSnapshot(data);
  const revision = crypto.randomUUID();
  const imported = await fs.runTransaction(db, async tx => {
    const current = await tx.get(ref);
    if (current.exists() || !sameUser() || !idleGame()) return false;
    tx.set(ref, {snapshot:data, revision, updatedAt:fs.serverTimestamp()});
    return true;
  });
  if (!sameUser()) return;
  status(imported ? "Đã đồng bộ tiến độ trên thiết bị lên cloud. Bản trên máy vẫn giữ nguyên." : "Chưa sao lưu: tài khoản hoặc lượt chơi đã thay đổi, hoặc đã có bản lưu cloud. Hãy kiểm tra rồi chọn sao lưu hoặc khôi phục.");
}
async function download() {
  const u = user;
  if (!u || !idleGame()) throw Error("Hãy hoàn thành lượt chơi trước khi khôi phục.");
  const doc = await fs.getDocFromServer(privateRef(u));
  if (!doc.exists()) throw Error("Tài khoản chưa có bản lưu.");
  const s = doc.data().snapshot;
  validateSnapshot(s);
  if (!idleGame() || user?.uid !== u.uid) return;
  if (!confirm("Khôi phục bản lưu tài khoản và thay thế tiến độ trên thiết bị này? Bản cũ được giữ dự phòng trong localStorage.")) return;
  const backup = snapshot();
  localStorage.setItem("ipa44_before_cloud_restore_v1", JSON.stringify(backup));
  try {
    for (const k of keys) s[k] === null ? localStorage.removeItem(k) : localStorage.setItem(k,s[k]);
  } catch(e) {
    for (const k of keys) backup[k] === null ? localStorage.removeItem(k) : localStorage.setItem(k,backup[k]);
    throw e;
  }
  location.reload();
}
async function publish() {
  const u = user, nickname = $("rankNickname").value.trim();
  if (!u || !nickname || nickname.length > 24) throw Error("Nhập nickname từ 1 đến 24 ký tự.");
  if (!confirm("Công khai nickname và hai kỷ lục cho người chơi đã đăng nhập? Thành tích chưa được máy chủ xác minh.")) return;
  await fs.runTransaction(db, async tx => {
    const ref = publicRef(u), doc = await tx.get(ref), prior = doc.exists() ? doc.data() : {};
    tx.set(ref, {nickname, bestDailyEarned: Math.max(num(prior.bestDailyEarned),num(state.records.bestDailyEarned)), longestStreak: Math.max(num(prior.longestStreak),num(state.records.longestStreak)), updatedAt:fs.serverTimestamp()});
  });
  status("Đã cập nhật bảng xếp hạng thử nghiệm.");
  await refreshRanks();
}
async function refreshRanks() {
  const u = user, epoch = ++rankEpoch;
  ranks = {};
  if (!u) { renderRecords(); return; }
  const col = fs.collection(db,"leaderboard"), mine = await fs.getDocFromServer(publicRef(u));
  if (!mine.exists()) { renderRecords(); return; }
  const total = (await fs.getCountFromServer(col)).data().count;
  const pairs = await Promise.all(metrics.map(async m => {
    const value = num(mine.data()[m]);
    const higher = (await fs.getCountFromServer(fs.query(col,fs.where(m,">",value)))).data().count;
    return [m,{value,rank:higher+1,total}];
  }));
  if (epoch === rankEpoch && user?.uid === u.uid) { ranks = Object.fromEntries(pairs); renderRecords(); }
}
let queryEpoch = 0;
async function openRank(metric) {
  selected = metrics.includes(metric) ? metric : metrics[0];
  const request = ++queryEpoch, m = selected;
  $("rankTitle").textContent = m === metrics[0] ? "Best Daily Earnings" : "Longest Streak";
  $("rankModal").classList.add("show");
  $("rankRows").replaceChildren();
  $("rankEarnTab").classList.toggle("btn-primary",m===metrics[0]);
  $("rankStreakTab").classList.toggle("btn-primary",m===metrics[1]);
  const s = $("rankStatus");
  if (!user) { s.textContent = configured ? "Đăng nhập và công khai nickname để tham gia." : "Bảng xếp hạng chưa được kết nối Firebase."; return; }
  s.textContent = "Đang tải...";
  try {
    const u = user;
    const docs = await fs.getDocsFromServer(fs.query(fs.collection(db,"leaderboard"),fs.orderBy(m,"desc"),fs.limit(50)));
    if (request !== queryEpoch || user?.uid !== u.uid) return;
    let last = null, rank = 0;
    docs.docs.forEach((d,i) => {
      const v = num(d.data()[m]);
      if (v !== last) rank = i+1;
      last = v;
      const row = document.createElement("div"); row.className = "rank-entry" + (d.id === u.uid ? " mine" : "");
      const name = document.createElement("span"); name.textContent = "#" + rank + " · " + d.data().nickname;
      const score = document.createElement("strong"); score.textContent = v.toLocaleString("vi-VN") + (m===metrics[0]?"$":" ngày");
      row.append(name,score); $("rankRows").append(row);
    });
    s.textContent = docs.empty ? "Chưa có người tham gia." : "Top 50 · Điểm bằng nhau đồng hạng · Thành tích thử nghiệm chưa xác minh.";
    await refreshRanks();
  } catch(e) { if (request === queryEpoch) s.textContent = "Không tải được bảng hạng. " + (e.message || ""); }
}
export function initAccount() {
  $("accountBtn").onclick = openAccount;
  $("closeAccountBtn").onclick = () => $("accountModal").classList.remove("show");
  $("closeRankBtn").onclick = () => { queryEpoch++; $("rankModal").classList.remove("show"); };
  $("rankAccountBtn").onclick = openAccount;
  $("bestEarnBtn").onclick = () => openRank(metrics[0]);
  $("longestStreakBtn").onclick = () => openRank(metrics[1]);
  $("rankEarnTab").onclick = () => openRank(metrics[0]);
  $("rankStreakTab").onclick = () => openRank(metrics[1]);
  $("uploadSaveBtn").onclick = () => action(upload);
  $("downloadSaveBtn").onclick = () => action(download);
  $("publishRankBtn").onclick = () => action(publish);
  $("unpublishRankBtn").onclick = () => action(async () => {
    if (user && confirm("Rút khỏi bảng xếp hạng?")) { await fs.deleteDoc(publicRef(user)); ranks = {}; renderRecords(); status("Đã rút khỏi bảng hạng."); }
  });
  $("logoutBtn").onclick = () => action(async () => { if (user) await au.signOut(auth); });
  $("termsConsent").onchange = syncUI;
  $("accountConsent").onchange = syncUI;
  $("googleLoginBtn").onclick = () => action(async () => {
    if (!auth || !$("termsConsent").checked || !$("accountConsent").checked) return;
    const result = await au.signInWithPopup(auth,new au.GoogleAuthProvider());
    // Local evidence only; production needs a durable consent record.
    try { localStorage.setItem("ipa_account_consent_v1", JSON.stringify({uid:result.user.uid,version:"2026-12-draft",at:new Date().toISOString()})); } catch {}
    try { await offerInitialBackup(result.user); }
    catch(e) { if (auth?.currentUser?.uid === result.user.uid) status("Đã đăng nhập nhưng chưa kiểm tra được bản lưu cloud. Tiến độ trên máy vẫn giữ nguyên. Hãy thử sao lưu lại. " + (e?.message || "")); }
  });
  $("deleteAccountBtn").onclick = () => action(async () => {
    const u = user;
    if (!u || !idleGame()) throw Error("Hãy hoàn thành lượt chơi trước.");
    if (!confirm("Xóa vĩnh viễn bản lưu cloud, thành tích và tài khoản IPA Garden? Tiến độ cục bộ và tài khoản Google của bạn không bị xóa.")) return;
    await au.reauthenticateWithPopup(u,new au.GoogleAuthProvider());
    if (user?.uid !== u.uid) throw Error("Tài khoản đã thay đổi.");
    const batch = fs.writeBatch(db);
    batch.delete(privateRef(u));
    batch.delete(publicRef(u));
    await batch.commit();
    try { await au.deleteUser(u); }
    catch(e) { throw Error("Dữ liệu cloud đã xóa nhưng chưa xóa được tài khoản đăng nhập. Hãy thử lại: " + (e?.message || "")); }
    try { localStorage.removeItem("ipa_account_consent_v1"); } catch {}
    $("termsConsent").checked = false;
    $("accountConsent").checked = false;
    status("Đã xóa dữ liệu cloud và tài khoản IPA Garden. Bản lưu cục bộ vẫn còn.");
  });
  syncUI();
  if (!configured) { status("Chưa cấu hình Firebase. Bạn vẫn chơi được với tư cách khách."); return; }
  status("Đang kết nối Firebase...");
  void (async () => {
    try {
      const base = "https://www.gstatic.com/firebasejs/13.4.0/";
      const [core,authSDK,firestoreSDK] = await Promise.all([import(base+"firebase-app.js"),import(base+"firebase-auth.js"),import(base+"firebase-firestore.js")]);
      au = authSDK; fs = firestoreSDK;
      const app = core.initializeApp(FIREBASE_CONFIG);
      auth = au.getAuth(app); db = fs.getFirestore(app);
      au.onAuthStateChanged(auth,async u => {
        user = u; rankEpoch++; queryEpoch++; ranks = {}; $("rankRows").replaceChildren(); $("rankNickname").value = "";
        status(u ? "Đã đăng nhập. Chọn sao lưu hoặc khôi phục bản chơi." : "Chưa đăng nhập.");
        syncUI();
        if (u) try {
          const doc = await fs.getDocFromServer(publicRef(u));
          if (user?.uid === u.uid && doc.exists()) $("rankNickname").value = doc.data().nickname;
          await refreshRanks();
        } catch(e) { status("Đăng nhập được nhưng chưa đọc được Firestore. Kiểm tra quy tắc bảo mật."); }
      });
      syncUI();
    } catch(e) { status("Không khởi tạo được Firebase: " + e.message); }
  })();
}
