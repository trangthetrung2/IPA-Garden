import { FIREBASE_CONFIG } from "./firebase-config.js";
import { STORAGE } from "./config.js";
import { $, state, escapeHtml } from "./state.js";
import { activeScope, readProgress, writeProgress, selectScope, readMeta, writeMeta, metaKey, backupKey, readTransfer, writeTransfer, clearTransfer, withGuestTransferLock, resetTransferredGuest } from "./progress-storage.js";

const keys = Object.values(STORAGE);
const metrics = ["bestDailyEarned", "longestStreak"];
let auth, db, fs, au, user = null, busy = false, selected = metrics[0], rankEpoch = 0;
let ranks = {};
let loginInProgress = false, switching = false, syncInFlight = null, syncConflict = false;
const sameSnapshot = (x,y) => !!x && !!y && keys.every(k => x[k] === y[k]);
const accountReady = () => !!user && activeScope === user.uid && auth?.currentUser?.uid === user.uid && !switching;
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
  return readProgress(keys);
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
  $("accountActions").hidden = !user || !accountReady();
  for (const id of ["uploadSaveBtn","downloadSaveBtn","publishRankBtn","unpublishRankBtn","logoutBtn","deleteAccountBtn"]) $(id).disabled = busy || !accountReady();
  renderRecords();
}
async function action(fn) {
  if (busy) return;
  busy = true; syncUI();
  try { await fn(); } catch (e) { status(e?.message || "Không kết nối được Firebase."); }
  finally { busy = false; syncUI(); }
}
// Store account data in its own namespace; guest is reset only on a confirmed first transfer.
function useCloud(u, data, revision, preserveLocal = false) {
  validateSnapshot(data);
  const prior = readProgress(keys,u.uid);
  if (preserveLocal && !sameSnapshot(prior,data)) localStorage.setItem(backupKey(u.uid),JSON.stringify(prior));
  writeProgress(keys,data,u.uid);
  writeMeta(u.uid,revision,data);
  selectScope(u.uid);
  location.reload();
}
async function enterAccount(u, explicit) {
  if (switching || auth?.currentUser?.uid !== u.uid) return;
  switching = true; syncUI(); if (explicit || activeScope !== u.uid) openAccount(); status("Đang tải tiến độ tài khoản...");
  try {
    const ref = privateRef(u);
    const doc = await withGuestTransferLock(async () => {
      let current = await fs.getDocFromServer(ref);
      if (auth?.currentUser?.uid !== u.uid) throw Error("Tài khoản đã thay đổi.");
      let pending = readTransfer();
      if (pending && pending.uid === u.uid && current.exists() &&
          current.data().revision === pending.revision && sameSnapshot(current.data().snapshot,pending.snapshot)) {
        // A previous attempt reached the server but did not finish locally.
        validateSnapshot(current.data().snapshot);
        writeProgress(keys,current.data().snapshot,u.uid);
        writeMeta(u.uid,current.data().revision,current.data().snapshot);
        resetTransferredGuest(keys,pending);
        return current;
      }
      if (current.exists()) {
        // Existing account: never consume the guest save. An unresolved prior
        // transfer is not discarded unless we know it did not create this doc.
        if (pending?.uid === u.uid) throw Error("Có lần chuyển bản khách chưa xác minh được. Không tự xóa bản khách; hãy liên hệ hỗ trợ.");
        return current;
      }
      if (!explicit && pending?.uid !== u.uid) throw Error("Tài khoản chưa có bản lưu cloud. Hãy đăng xuất rồi đăng nhập lại để khởi tạo.");
      if (!idleGame()) throw Error("Hãy hoàn thành lượt chơi trước khi đăng nhập.");
      if (pending && pending.uid !== u.uid) throw Error("Bản khách đang chờ xác nhận chuyển sang tài khoản khác. Hãy đăng nhập tài khoản đó trước.");
      if (!pending) {
        const data = readProgress(keys,"");
        validateSnapshot(data);
        pending = {uid:u.uid,revision:crypto.randomUUID(),snapshot:data};
        writeTransfer(pending);
      }
      validateSnapshot(pending.snapshot);
      const created = await fs.runTransaction(db, async tx => {
        const existing = await tx.get(ref);
        if (auth?.currentUser?.uid !== u.uid) throw Error("Tài khoản đã thay đổi.");
        if (existing.exists()) return existing.data().revision === pending.revision && sameSnapshot(existing.data().snapshot,pending.snapshot);
        tx.set(ref,{snapshot:pending.snapshot,revision:pending.revision,updatedAt:fs.serverTimestamp()});
        return true;
      });
      current = await fs.getDocFromServer(ref);
      if (!current.exists()) throw Error("Chưa tạo được bản lưu cloud.");
      if (auth?.currentUser?.uid !== u.uid) throw Error("Tài khoản đã thay đổi.");
      if (created && current.data().revision === pending.revision && sameSnapshot(current.data().snapshot,pending.snapshot)) {
        writeProgress(keys,current.data().snapshot,u.uid);
        writeMeta(u.uid,current.data().revision,current.data().snapshot);
        resetTransferredGuest(keys,pending);
      } else if (!created) {
        // Another device created the account first; this attempt wrote nothing.
        clearTransfer();
      } else {
        throw Error("Chưa xác minh được bản lưu vừa chuyển. Không xóa bản khách.");
      }
      return current;
    });
    if (auth?.currentUser?.uid !== u.uid) { switching = false; syncUI(); return; }
    const cloud = doc.data(); validateSnapshot(cloud.snapshot);
    const local = readProgress(keys,u.uid), meta = readMeta(u.uid);
    if (activeScope !== u.uid) {
      // Recover local changes after an offline sign-out only if the cloud baseline still matches.
      if (meta?.revision === cloud.revision && !sameSnapshot(local,meta.snapshot)) {
        selectScope(u.uid); location.reload(); return;
      }
      useCloud(u,cloud.snapshot,cloud.revision,!!meta && !sameSnapshot(local,meta.snapshot)); return;
    }
    if (meta?.revision === cloud.revision) {
      // Normal reload: retain unsynced changes from the same account.
      switching = false; syncConflict = false; syncUI(); status("Đã đăng nhập. Tiến độ tài khoản đang được đồng bộ."); return;
    }
    if (meta && !sameSnapshot(local,meta.snapshot)) {
      switching = false; syncConflict = true; syncUI(); status("Cloud đã thay đổi trên thiết bị khác. Chọn Khôi phục hoặc Sao lưu để giải quyết xung đột."); return;
    }
    useCloud(u,cloud.snapshot,cloud.revision);
  } catch(e) {
    switching = false; syncUI();
    status("Chưa tải được tài khoản: " + (e?.message || ""));
    if (activeScope !== u.uid && auth?.currentUser?.uid === u.uid) {
      // Never play under a Google identity using unscoped guest data after a failed switch.
      await au.signOut(auth).catch(() => {});
      status("Chưa chuyển được bản lưu tài khoản. Bản khách không bị xóa nếu chưa xác nhận cloud. Hãy đăng nhập lại khi có mạng.");
    }
  }
}
async function saveCloud(force = false) {
  if (syncInFlight) { await syncInFlight; return saveCloud(force); }
  if (!accountReady() || !idleGame()) throw Error("Hãy hoàn thành lượt chơi và kết nối tài khoản trước.");
  if (syncConflict && !force) throw Error("Bản lưu cloud đã thay đổi. Hãy chọn khôi phục hoặc sao lưu trước.");
  const u = user, ref = privateRef(u), data = snapshot(), meta = readMeta(u.uid);
  validateSnapshot(data);
  if (!force && meta && sameSnapshot(data,meta.snapshot)) return;
  if (!meta && !force) throw Error("Chưa xác định được phiên bản bản lưu cloud.");
  const work = (async () => {
    const before = force ? await fs.getDocFromServer(ref) : null;
    if (force && before.exists() && !confirm("Ghi đè bản lưu cloud bằng tiến độ tài khoản đang chơi trên máy này? Không cộng dồn dữ liệu.")) return;
    const expected = force ? (before.exists() ? before.data().revision : null) : meta.revision;
    const revision = crypto.randomUUID();
    await fs.runTransaction(db, async tx => {
      const current = await tx.get(ref);
      if (auth?.currentUser?.uid !== u.uid || activeScope !== u.uid) throw Error("Tài khoản đã thay đổi.");
      if ((current.exists() ? current.data().revision : null) !== expected) {
        const e = Error("Cloud đã thay đổi trên thiết bị khác."); e.ipaConflict = true; throw e;
      }
      tx.set(ref,{snapshot:data,revision,updatedAt:fs.serverTimestamp()});
    });
    writeMeta(u.uid,revision,data);
    syncConflict = false;
    if (auth?.currentUser?.uid === u.uid) status("Đã đồng bộ tiến độ tài khoản lên cloud.");
  })();
  syncInFlight = work;
  try { await work; } catch(e) { if (e.ipaConflict) syncConflict = true; throw e; }
  finally { if (syncInFlight === work) syncInFlight = null; }
}
async function upload() { await saveCloud(true); }
async function download() {
  if (!accountReady() || !idleGame()) throw Error("Hãy hoàn thành lượt chơi trước khi khôi phục.");
  if (syncInFlight) await syncInFlight;
  const u = user, doc = await fs.getDocFromServer(privateRef(u));
  if (!doc.exists()) throw Error("Tài khoản chưa có bản lưu.");
  const data = doc.data(); validateSnapshot(data.snapshot);
  if (!accountReady() || user.uid !== u.uid || !idleGame()) return;
  if (!confirm("Khôi phục tiến độ cloud của tài khoản? Bản tài khoản trên thiết bị được giữ dự phòng; bản khách không thay đổi.")) return;
  useCloud(u,data.snapshot,data.revision,true);
}
function autosave() {
  if (busy || syncInFlight || syncConflict || !accountReady() || !idleGame()) return;
  void saveCloud().catch(e => { if (accountReady()) status("Chưa đồng bộ: " + (e?.message || "") + ". Tiến độ vẫn lưu trên máy."); });
}
async function publish() {
  const u = user, nickname = $("rankNickname").value.trim();
  if (!accountReady() || !u || !nickname || nickname.length > 24) throw Error("Nhập nickname từ 1 đến 24 ký tự.");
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
  if (!accountReady()) { s.textContent = configured ? "Đăng nhập và công khai nickname để tham gia." : "Bảng xếp hạng chưa được kết nối Firebase."; return; }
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
  $("closeAccountBtn").onclick = () => { if (!switching && !loginInProgress) $("accountModal").classList.remove("show"); };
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
  $("logoutBtn").onclick = () => action(async () => {
    if (!accountReady() || !idleGame()) throw Error("Hãy hoàn thành lượt chơi trước khi đăng xuất.");
    try { await saveCloud(); } catch(e) {
      if (!confirm("Chưa đồng bộ được tiến độ tài khoản lên cloud. Bản tài khoản vẫn lưu riêng trên thiết bị. Bạn có muốn đăng xuất và quay về bản khách không?")) throw e;
    }
    await au.signOut(auth);
    selectScope(""); location.reload();
  });
  $("termsConsent").onchange = syncUI;
  $("accountConsent").onchange = syncUI;
  $("googleLoginBtn").onclick = () => action(async () => {
    if (!auth || !$("termsConsent").checked || !$("accountConsent").checked) return;
    if (!idleGame()) throw Error("Hãy hoàn thành lượt chơi trước khi đăng nhập.");
    loginInProgress = true;
    try {
    const result = await au.signInWithPopup(auth,new au.GoogleAuthProvider());
    // Local evidence only; production needs a durable consent record.
    try { localStorage.setItem("ipa_account_consent_v1", JSON.stringify({uid:result.user.uid,version:"2026-12-08-v1.0",at:new Date().toISOString()})); } catch {}
    user = result.user;
    await enterAccount(result.user,true);
    } finally { loginInProgress = false; }
  });
  $("deleteAccountBtn").onclick = () => action(async () => {
    const u = user;
    if (!accountReady() || !u || !idleGame()) throw Error("Hãy hoàn thành lượt chơi trước.");
    if (syncInFlight) await syncInFlight;
    if (!confirm("Xóa vĩnh viễn bản lưu cloud, thành tích và tài khoản IPA Garden? Bản lưu cục bộ của tài khoản cũng sẽ bị xóa; bản khách và tài khoản Google không bị xóa.")) return;
    await au.reauthenticateWithPopup(u,new au.GoogleAuthProvider());
    if (user?.uid !== u.uid) throw Error("Tài khoản đã thay đổi.");
    const batch = fs.writeBatch(db);
    batch.delete(privateRef(u));
    batch.delete(publicRef(u));
    await batch.commit();
    // Stop autosave while deleting and remove only this account namespace.
    switching = true;
    try { await au.deleteUser(u); }
    catch(e) { switching = false; syncConflict = true; throw Error("Dữ liệu cloud đã xóa nhưng chưa xóa được tài khoản đăng nhập. Hãy thử lại: " + (e?.message || "")); }
    try { localStorage.removeItem("ipa_account_consent_v1"); } catch {}
    $("termsConsent").checked = false;
    $("accountConsent").checked = false;
    writeProgress(keys,Object.fromEntries(keys.map(k=>[k,null])),u.uid);
    localStorage.removeItem(metaKey(u.uid)); localStorage.removeItem(backupKey(u.uid));
    selectScope(""); location.reload();
  });
  syncUI();
  if (!configured) { if (activeScope) { selectScope(""); location.reload(); return; } status("Chưa cấu hình Firebase. Bạn vẫn chơi được với tư cách khách."); return; }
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
        if (!u) {
          if (activeScope && !switching) { selectScope(""); location.reload(); return; }
          status("Chưa đăng nhập."); syncUI(); return;
        }
        if (loginInProgress || switching) { syncUI(); return; }
        await enterAccount(u,false);
        if (!accountReady()) return;
        syncUI();
        if (u) try {
          const doc = await fs.getDocFromServer(publicRef(u));
          if (user?.uid === u.uid && doc.exists()) $("rankNickname").value = doc.data().nickname;
          await refreshRanks();
        } catch(e) { status("Đăng nhập được nhưng chưa đọc được Firestore. Kiểm tra quy tắc bảo mật."); }
      });
      syncUI();
      setInterval(autosave,15000);
      document.addEventListener("visibilitychange",() => { if (document.hidden) autosave(); });
    } catch(e) { status("Không khởi tạo được Firebase: " + e.message); }
  })();
}
