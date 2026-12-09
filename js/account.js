import { FIREBASE_CONFIG } from "./firebase-config.js";
import { STORAGE, STREAK_TIERS } from "./config.js";
import { $, state, escapeHtml, getStreakTier, resolvedStreakImages, todayEarnings, saveRecords } from "./state.js";
import { activeScope, readProgress, writeProgress, selectScope, readMeta, writeMeta, metaKey, backupKey, readTransfer, writeTransfer, clearTransfer, withGuestTransferLock, resetTransferredGuest } from "./progress-storage.js";

const keys = Object.values(STORAGE);
const metrics = ["bestDailyEarned", "longestStreak"];
// Fictional sample profiles: display-only, not authenticated accounts or Firestore records.
// Fixed sample badges deliberately do not derive from the historical streak records.
const demoPlayers = [
  {id:"demo:hardworking", nickname:"Ông già chăm chỉ", bestDailyEarned:565, longestStreak:19, badgeTier:"gold", demo:true},
  {id:"demo:nep", nickname:"Nếp nẹt bô", bestDailyEarned:580, longestStreak:16, badgeTier:"platinum", demo:true}
];
let auth, db, fs, au, user = null, busy = false, selected = metrics[0], rankEpoch = 0;
let ranks = {};
let accountReloadPending = false, loadingTemplate = null;
function reloadAccountView() { accountReloadPending = true; location.reload(); }
function beginAccountLoading() {
  if ($("gameLoadingScreen") || !loadingTemplate) return () => {};
  const screen = loadingTemplate.cloneNode(true);
  screen.classList.remove("finished");
  document.body.prepend(screen);
  const finish = () => { if (!screen.isConnected) return; screen.classList.add("finished"); setTimeout(() => screen.remove(),500); };
  const fallback = setTimeout(finish,15000);
  return () => { if (!accountReloadPending) { clearTimeout(fallback); finish(); } };
}
let nickname = "", rankDoc = null, rankLoaded = false, rankEnabled = false, rankInFlight = null;
let badgeWritesSupported = true;
const rankConsentKey = uid => "ipa44_auto_rank_consent_v1:" + uid;
const nicknameKey = uid => "ipa44_nickname_v1:" + uid;
const anonymousName = u => "Player " + u.uid.slice(-8);
const safeNickname = n => typeof n === "string" && n.trim().length > 0 && n.trim().length <= 24 && !n.includes("@");
let loginInProgress = false, switching = false, syncInFlight = null, syncConflict = false;
const sameSnapshot = (x,y) => !!x && !!y && keys.every(k => k===STORAGE.saleLedger ? (x[k]??null)===(y[k]??null) : x[k]===y[k]);
const accountReady = () => !!user && activeScope === user.uid && auth?.currentUser?.uid === user.uid && !switching;
export async function getRoadIdentity() {
  if (!accountReady()) throw Error("Đăng nhập Google để sử dụng Road.");
  const u = auth.currentUser;
  const token = await u.getIdToken();
  if (!accountReady() || auth.currentUser?.uid !== u.uid) throw Error("Tài khoản đã thay đổi.");
  return { token, uid: u.uid };
}
const configured = Boolean(FIREBASE_CONFIG?.apiKey && FIREBASE_CONFIG?.projectId && FIREBASE_CONFIG?.authDomain && FIREBASE_CONFIG?.appId);
const num = v => Number.isSafeInteger(v) && v >= 0 ? v : 0;
// Public records are historical maxima, never daily balances. Import only
// the signed-in player's own records, and never add an undated public best.
function mergeRankRecords(profile) {
  if (!profile || !accountReady()) return false;
  let changed = false;
  for (const metric of metrics) {
    const best = Math.max(num(state.records[metric]), num(profile[metric]));
    if (best !== state.records[metric]) {
      state.records[metric] = best;
      changed = true;
    }
  }
  if (changed) saveRecords();
  return changed;
}
function snapshotWithPreservedRecords(incoming, prior) {
  const parse = raw => {
    try { const r = JSON.parse(raw); return r && typeof r === "object" && !Array.isArray(r) ? r : {}; }
    catch { return {}; }
  };
  const next = parse(incoming[STORAGE.records]), old = parse(prior[STORAGE.records]);
  const merged = {...next};
  // Same-day snapshots are cumulative, not independent payouts: use max,
  // never sum them. Leave different-day earnings to the chosen cloud save.
  if (next.day && next.day === old.day) merged.earned = Math.max(num(next.earned), num(old.earned));
  merged.bestDailyEarned = Math.max(num(next.bestDailyEarned), num(old.bestDailyEarned), num(next.earned), num(old.earned));
  merged.longestStreak = Math.max(num(next.longestStreak), num(old.longestStreak));
  return {...incoming, [STORAGE.records]:JSON.stringify(merged)};
}
const idleGame = () => !(state.isRecording || state.recordingPending || state.processingRecording || state.gradingInFlight || state.isHarvestReturning || state.isSwiping);
const privateRef = u => fs.doc(db, "players", u.uid);
const publicRef = u => fs.doc(db, "leaderboard", u.uid);
function status(msg) { $("accountStatus").textContent = msg; }
export function renderRecords() {
  $("todayEarnValue").textContent = todayEarnings().toLocaleString("vi-VN") + "$";
  $("bestEarnValue").textContent = num(state.records.bestDailyEarned).toLocaleString("vi-VN") + "$";
  $("longestStreakValue").textContent = String(num(state.records.longestStreak));
  for (const [metric, id] of [[metrics[0],"bestEarnRank"],[metrics[1],"longestStreakRank"]]) {
    const r = ranks[metric];
    $(id).textContent = r && r.value === num(state.records[metric]) ? "Rank " + r.rank + "/" + r.total : "Rank —";
  }
  $("accountBtn").textContent = user ? "Xin chào, " + (nickname || user.email || "bạn") : "Đăng nhập Google";
}
function snapshot() {
  return readProgress(keys);
}
function validateSnapshot(s) {
  if (!s || typeof s !== "object" || Array.isArray(s)) throw Error("Bản lưu không hợp lệ.");
  for (const k of Object.keys(s)) {
    if (!keys.includes(k) || (s[k] !== null && typeof s[k] !== "string") || (typeof s[k] === "string" && s[k].length > 400000)) throw Error("Bản lưu không hợp lệ.");
  }
  if (keys.some(k => k!==STORAGE.saleLedger && !Object.prototype.hasOwnProperty.call(s,k))) throw Error("Bản lưu khác phiên bản; chưa thể nhập an toàn.");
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
  for (const id of ["changeNicknameBtn","autoRankConsent","resolveConflictBtn","logoutBtn","deleteAccountBtn"]) $(id).disabled = busy || !accountReady();
  $("autoRankConsent").checked = rankEnabled;
  $("resolveConflictBtn").hidden = !syncConflict;
  $("resolveConflictBtn").style.display = syncConflict ? "" : "none";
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
  writeProgress(keys,snapshotWithPreservedRecords(data,prior),u.uid);
  // Keep the actual server snapshot as the baseline so autosave uploads the repair.
  writeMeta(u.uid,revision,data);
  selectScope(u.uid);
  reloadAccountView();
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
        selectScope(u.uid); reloadAccountView(); return;
      }
      useCloud(u,cloud.snapshot,cloud.revision,!!meta && !sameSnapshot(local,meta.snapshot)); return;
    }
    if (meta?.revision === cloud.revision) {
      // Normal reload: retain unsynced changes from the same account.
      switching = false; syncConflict = false; syncUI(); status("Đã đăng nhập. Tiến độ tài khoản đang được đồng bộ."); return;
    }
    if (meta && !sameSnapshot(local,meta.snapshot)) {
      switching = false; syncConflict = true; syncUI(); status("Cloud đã thay đổi trên thiết bị khác. Chọn Giải quyết xung đột tiến độ."); return;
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
  if (syncConflict && !force) throw Error("Bản lưu cloud đã thay đổi. Hãy giải quyết xung đột tiến độ trước.");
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
  try { await work; } catch(e) { if (e.ipaConflict) { syncConflict = true; syncUI(); } throw e; }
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
async function syncRank({allowCreate=false}={}) {
  if (rankInFlight) { await rankInFlight; return syncRank({allowCreate}); }
  if (!accountReady() || !rankEnabled || !rankLoaded || syncConflict) return;
  const u = user;
  const desired = safeNickname(nickname) ? nickname : anonymousName(u);
  mergeRankRecords(rankDoc);
  const earned = num(state.records.bestDailyEarned), streak = num(state.records.longestStreak);
  const badgeTier = getStreakTier(state.streak).key;
  if (rankDoc && rankDoc.nickname === desired && num(rankDoc.bestDailyEarned) >= earned && num(rankDoc.longestStreak) >= streak && (!badgeWritesSupported || rankDoc.badgeTier === badgeTier)) return;
  const work = (async () => {
    const writeRank = includeBadge => fs.runTransaction(db, async tx => {
      const ref = publicRef(u), doc = await tx.get(ref);
      if (auth?.currentUser?.uid !== u.uid || !rankEnabled) throw Error("Tài khoản hoặc lựa chọn bảng hạng đã thay đổi.");
      if (!doc.exists() && !allowCreate) return null;
      const old = doc.exists() ? doc.data() : {};
      const next = {nickname:desired,bestDailyEarned:Math.max(num(old.bestDailyEarned),earned),longestStreak:Math.max(num(old.longestStreak),streak)};
      if (includeBadge) next.badgeTier = badgeTier;
      if (!doc.exists() || next.nickname !== old.nickname || next.bestDailyEarned !== old.bestDailyEarned || next.longestStreak !== old.longestStreak || (includeBadge && next.badgeTier !== old.badgeTier))
        tx.set(ref,{...next,updatedAt:fs.serverTimestamp()});
      return next;
    });
    let result;
    try { result = await writeRank(badgeWritesSupported); }
    catch(e) {
      if (!badgeWritesSupported || e?.code !== "permission-denied") throw e;
      // Backwards compatible until the operator publishes updated Firestore rules.
      badgeWritesSupported = false;
      result = await writeRank(false);
    }
    if (user?.uid !== u.uid) return;
    rankDoc = result;
    mergeRankRecords(rankDoc);
    if (!result) { rankEnabled = false; localStorage.setItem(rankConsentKey(u.uid),"no"); }
    syncUI();
  })();
  rankInFlight = work;
  try { await work; } finally { if (rankInFlight === work) rankInFlight = null; }
}
async function setRankParticipation(enabled) {
  if (!accountReady()) throw Error("Hãy đăng nhập trước.");
  const u = user;
  if (rankInFlight) await rankInFlight;
  if (!enabled) {
    rankEnabled = false;
    try { await fs.deleteDoc(publicRef(u)); } catch(e) { rankEnabled = true; throw e; }
    rankDoc = null; rankLoaded = true; ranks = {}; localStorage.setItem(rankConsentKey(u.uid),"no"); syncUI();
    return;
  }
  rankEnabled = true; rankLoaded = true;
  localStorage.setItem(rankConsentKey(u.uid),"yes");
  try { await syncRank({allowCreate:true}); }
  catch(e) { rankEnabled = false; localStorage.setItem(rankConsentKey(u.uid),"no"); throw e; }
}
async function loadRankProfile(u) {
  const doc = await fs.getDocFromServer(publicRef(u));
  if (!accountReady() || user.uid !== u.uid) return;
  rankDoc = doc.exists() ? doc.data() : null;
  rankLoaded = true;
  mergeRankRecords(rankDoc);
  const stored = localStorage.getItem(nicknameKey(u.uid));
  const publicName = rankDoc?.nickname;
  nickname = safeNickname(publicName) && publicName !== anonymousName(u) ? publicName : safeNickname(stored) ? stored : "";
  let choice = localStorage.getItem(rankConsentKey(u.uid));
  if (choice === "pending") {
    await setRankParticipation(true);
  } else if (choice === "yes" && rankDoc) {
    rankEnabled = true;
    await syncRank();
  } else if (choice === null && rankDoc) {
    // Keep the existing published entry, without enabling new automatic writes
    // until the player explicitly opts in using the account menu checkbox.
    rankEnabled = false;
  } else {
    rankEnabled = false;
  }
  syncUI();
  if (rankEnabled) await refreshRanks();
}
async function changeNickname() {
  if (!accountReady()) throw Error("Hãy đăng nhập trước.");
  const u = user, value = prompt("Nhập nickname (1–24 ký tự, không dùng email).",nickname || "");
  if (value === null) return;
  const next = value.trim();
  if (!safeNickname(next)) throw Error("Nickname phải có 1–24 ký tự và không chứa @.");
  const previous = nickname;
  nickname = next; syncUI();
  try {
    if (rankEnabled) await syncRank();
    localStorage.setItem(nicknameKey(u.uid),next);
  } catch(e) { nickname = previous; syncUI(); throw e; }
  status("Đã đổi nickname.");
}
function autosave() {
  if (busy || syncInFlight || syncConflict || !accountReady() || !idleGame()) return;
  void (async () => {
    // Check the private revision before publishing any public record.
    await saveCloud();
    await syncRank();
    // Persist any higher public record imported during the rank transaction.
    if (accountReady() && idleGame() && !syncConflict) await saveCloud();
  })().catch(e => { if (accountReady()) status("Chưa đồng bộ: " + (e?.message || "") + ". Tiến độ vẫn lưu trên máy."); });
}
async function refreshRanks() {
  const u = user, epoch = ++rankEpoch;
  ranks = {};
  if (!u || !rankEnabled) { renderRecords(); return; }
  const col = fs.collection(db,"leaderboard"), mine = await fs.getDocFromServer(publicRef(u));
  if (epoch !== rankEpoch || !accountReady() || user?.uid !== u.uid) return;
  if (!mine.exists()) { renderRecords(); return; }
  rankDoc = mine.data();
  mergeRankRecords(rankDoc);
  const total = (await fs.getCountFromServer(col)).data().count;
  const pairs = await Promise.all(metrics.map(async m => {
    const value = num(mine.data()[m]);
    const higher = (await fs.getCountFromServer(fs.query(col,fs.where(m,">",value)))).data().count;
    return [m,{value,rank:higher+demoPlayers.filter(p=>p[m]>value).length+1,total:total+demoPlayers.length}];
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
  if (!accountReady()) { s.textContent = configured ? "Đăng nhập để xem bảng xếp hạng." : "Bảng xếp hạng chưa được kết nối Firebase."; return; }
  s.textContent = "Đang tải...";
  try {
    const u = user;
    // Pull the latest own record even if automatic publishing is disabled.
    const mine = await fs.getDocFromServer(publicRef(u));
    if (request !== queryEpoch || !accountReady() || user?.uid !== u.uid) return;
    rankDoc = mine.exists() ? mine.data() : null;
    mergeRankRecords(rankDoc);
    if (rankEnabled) await syncRank();
    if (request !== queryEpoch || !accountReady() || user?.uid !== u.uid) return;
    renderRecords();
    const docs = await fs.getDocsFromServer(fs.query(fs.collection(db,"leaderboard"),fs.orderBy(m,"desc"),fs.limit(50)));
    if (request !== queryEpoch || user?.uid !== u.uid) return;
    const entries = [...docs.docs.map(d=>({...d.data(),id:d.id,demo:false})), ...demoPlayers]
      .sort((a,b)=>num(b[m])-num(a[m]) || String(a.id).localeCompare(String(b.id))).slice(0,50);
    let last = null, rank = 0;
    entries.forEach((d,i) => {
      const v = num(d[m]);
      if (v !== last) rank = i+1;
      last = v;
      const row = document.createElement("div"); row.className = "rank-entry" + (d.id === u.uid ? " mine" : "");
      const name = document.createElement("span"); name.className = "rank-player-name";
      const nameText = document.createElement("span"); nameText.textContent = "#" + rank + " · " + d.nickname;
      name.append(nameText);
      const tier = STREAK_TIERS.find(t => t.key === d.badgeTier);
      if (tier) {
        const medal = document.createElement("img"); medal.className = "rank-mini-medal";
        medal.alt = tier.name; medal.title = tier.name; medal.width = 22; medal.height = 22;
        medal.src = resolvedStreakImages[tier.key] || "./streak/" + tier.key + ".png";
        medal.onerror = () => { const fallback = document.createElement("span"); fallback.className = "rank-mini-medal"; fallback.textContent = tier.fallback; fallback.title = tier.name; medal.replaceWith(fallback); };
        name.append(medal);
      }
      const score = document.createElement("strong"); score.textContent = v.toLocaleString("vi-VN") + (m===metrics[0]?"$":" ngày");
      row.append(name,score); $("rankRows").append(row);
    });
    s.textContent = "";
    await refreshRanks();
  } catch(e) { if (request === queryEpoch) s.textContent = "Không tải được bảng hạng. " + (e.message || ""); }
}
export function initAccount() {
  loadingTemplate = $("gameLoadingScreen")?.cloneNode(true) || null;
  $("accountBtn").onclick = openAccount;
  $("closeAccountBtn").onclick = () => { if (!switching && !loginInProgress) $("accountModal").classList.remove("show"); };
  $("closeRankBtn").onclick = () => { queryEpoch++; $("rankModal").classList.remove("show"); };
  $("rankAccountBtn").onclick = openAccount;
  $("bestEarnBtn").onclick = () => openRank(metrics[0]);
  $("longestStreakBtn").onclick = () => openRank(metrics[1]);
  $("rankEarnTab").onclick = () => openRank(metrics[0]);
  $("rankStreakTab").onclick = () => openRank(metrics[1]);
  $("changeNicknameBtn").onclick = () => action(changeNickname);
  $("autoRankConsent").onchange = () => { const wanted = $("autoRankConsent").checked; void action(() => setRankParticipation(wanted)); };
  $("resolveConflictBtn").onclick = () => action(async () => {
    if (!syncConflict) return;
    if (confirm("Dùng bản cloud? Bản trên máy được giữ dự phòng. Bấm Hủy để xem lựa chọn giữ bản trên máy.")) {
      await download();
    } else if (confirm("Giữ bản trên máy và ghi đè cloud?")) { await upload(); }
  });
  $("logoutBtn").onclick = () => action(async () => {
    if (!accountReady() || !idleGame()) throw Error("Hãy hoàn thành lượt chơi trước khi đăng xuất.");
    try { await saveCloud(); await syncRank(); } catch(e) {
      if (!confirm("Chưa đồng bộ được tiến độ tài khoản lên cloud. Bản tài khoản vẫn lưu riêng trên thiết bị. Bạn có muốn đăng xuất và quay về bản khách không?")) throw e;
    }
    await au.signOut(auth);
    selectScope(""); reloadAccountView();
  });
  $("termsConsent").onchange = syncUI;
  $("accountConsent").onchange = syncUI;
  $("googleLoginBtn").onclick = () => action(async () => {
    if (!auth || !$("termsConsent").checked || !$("accountConsent").checked) return;
    if (!idleGame()) throw Error("Hãy hoàn thành lượt chơi trước khi đăng nhập.");
    loginInProgress = true;
    let finishLoading = () => {};
    try {
    const result = await au.signInWithPopup(auth,new au.GoogleAuthProvider());
    finishLoading = beginAccountLoading();
    // Local evidence only; production needs a durable consent record.
    try { localStorage.setItem("ipa_account_consent_v1", JSON.stringify({uid:result.user.uid,version:"2026-12-08-v1.1",at:new Date().toISOString()})); } catch {}
    user = result.user;
    if ($("rankConsent").checked) localStorage.setItem(rankConsentKey(user.uid),"pending");
    await enterAccount(result.user,true);
    if (accountReady() && !accountReloadPending) await loadRankProfile(result.user);
    } finally { loginInProgress = false; finishLoading(); }
  });
  $("deleteAccountBtn").onclick = () => action(async () => {
    const u = user;
    if (!accountReady() || !u || !idleGame()) throw Error("Hãy hoàn thành lượt chơi trước.");
    if (syncInFlight) await syncInFlight;
    if (rankInFlight) await rankInFlight;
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
    localStorage.removeItem(rankConsentKey(u.uid)); localStorage.removeItem(nicknameKey(u.uid));
    selectScope(""); reloadAccountView();
  });
  syncUI();
  if (!configured) { if (activeScope) { selectScope(""); reloadAccountView(); return; } status("Chưa cấu hình Firebase. Bạn vẫn chơi được với tư cách khách."); return; }
  status("Đang kết nối Firebase...");
  // Resolve startup only after Firebase has delivered the initial auth state and account progress.
  return new Promise(resolve => {
    let settled = false;
    const finishStartup = () => { if (!settled && !accountReloadPending) { settled = true; resolve(); } };
    void (async () => {
    try {
      const base = "https://www.gstatic.com/firebasejs/13.4.0/";
      const [core,authSDK,firestoreSDK] = await Promise.all([import(base+"firebase-app.js"),import(base+"firebase-auth.js"),import(base+"firebase-firestore.js")]);
      au = authSDK; fs = firestoreSDK;
      const app = core.initializeApp(FIREBASE_CONFIG);
      auth = au.getAuth(app); db = fs.getFirestore(app);
      au.onAuthStateChanged(auth,async u => {
        try {
        user = u; rankEpoch++; queryEpoch++; ranks = {}; nickname = ""; rankDoc = null; rankEnabled = false; rankLoaded = false; $("rankRows").replaceChildren();
        if (!u) {
          if (activeScope && !switching) { selectScope(""); reloadAccountView(); return; }
          status("Chưa đăng nhập."); syncUI(); return;
        }
        if (loginInProgress || switching) { syncUI(); return; }
        await enterAccount(u,false);
        if (!accountReady()) return;
        syncUI();
        if (u) try { await loadRankProfile(u); }
        catch(e) { status("Đăng nhập được nhưng chưa tải được bảng xếp hạng: " + (e?.message || "")); }
        } finally { finishStartup(); }
      }, e => { status("Không kiểm tra được phiên Google: " + (e?.message || "")); finishStartup(); });
      syncUI();
      setInterval(autosave,15000);
      document.addEventListener("visibilitychange",() => { if (document.hidden) autosave(); });
    } catch(e) { status("Không khởi tạo được Firebase: " + e.message); finishStartup(); }
    })();
  });
}
