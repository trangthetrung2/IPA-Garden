// Guest uses the original keys, preserving all pre-account progress.
// Account storage is isolated by UID; the selected scope is tab-local and survives reload.
const SCOPE_KEY = "ipa44_active_account_v2";
export const activeScope = sessionStorage.getItem(SCOPE_KEY) || "";
const GUEST_EPOCH = "ipa44_guest_epoch_v3";
const guestEpochAtLoad = localStorage.getItem(GUEST_EPOCH) || "";
const staleGuest = () => !activeScope && (localStorage.getItem(GUEST_EPOCH) || "") !== guestEpochAtLoad;
if (!activeScope) window.addEventListener("storage", e => {
  if (e.key === GUEST_EPOCH && staleGuest()) location.reload();
});
const scopedKey = (key, uid = activeScope) => uid ? "ipa44_user_v2:" + uid + ":" + key : key;
export const progressStorage = {
  getItem: key => localStorage.getItem(scopedKey(key)),
  setItem: (key,value) => { if (!staleGuest()) localStorage.setItem(scopedKey(key),value); },
  removeItem: key => { if (!staleGuest()) localStorage.removeItem(scopedKey(key)); }
};
export function readProgress(keys, uid = activeScope) {
  return Object.fromEntries(keys.map(k => [k,localStorage.getItem(scopedKey(k,uid))]));
}
export function writeProgress(keys, data, uid = activeScope) {
  const backup = readProgress(keys,uid);
  try { for (const k of keys) data[k] === null ? localStorage.removeItem(scopedKey(k,uid)) : localStorage.setItem(scopedKey(k,uid),data[k]); }
  catch(e) { for (const k of keys) backup[k] === null ? localStorage.removeItem(scopedKey(k,uid)) : localStorage.setItem(scopedKey(k,uid),backup[k]); throw e; }
}
export function selectScope(uid) {
  if (uid) sessionStorage.setItem(SCOPE_KEY,uid);
  else sessionStorage.removeItem(SCOPE_KEY);
}
export const metaKey = uid => "ipa44_cloud_meta_v2:" + uid;
export const backupKey = uid => "ipa44_cloud_backup_v2:" + uid;
export function readMeta(uid) {
  try { return JSON.parse(localStorage.getItem(metaKey(uid)) || "null"); } catch { return null; }
}
export function writeMeta(uid, revision, snapshot) {
  localStorage.setItem(metaKey(uid),JSON.stringify({revision,snapshot}));
}

// A transfer journal survives reloads and ambiguous network failures.
const TRANSFER_KEY = "ipa44_guest_transfer_v3";
export function readTransfer() {
  const raw = localStorage.getItem(TRANSFER_KEY);
  return raw ? JSON.parse(raw) : null;
}
export function writeTransfer(value) { localStorage.setItem(TRANSFER_KEY, JSON.stringify(value)); }
export function clearTransfer() { localStorage.removeItem(TRANSFER_KEY); }
export async function withGuestTransferLock(fn) {
  return navigator.locks?.request ? navigator.locks.request("ipa44-guest-transfer-v3",fn) : fn();
}
export function resetTransferredGuest(keys, pending) {
  const current = readProgress(keys,"");
  if (!keys.every(k => current[k] === pending.snapshot[k] || current[k] === null)) {
    throw Error("Bản khách đã thay đổi trong khi chuyển. Không tự xóa dữ liệu mới; hãy liên hệ hỗ trợ.");
  }
  // Prevent older guest tabs from restoring the consumed progress.
  localStorage.setItem(GUEST_EPOCH,pending.revision);
  writeProgress(keys,Object.fromEntries(keys.map(k=>[k,null])),"");
  clearTransfer();
}
