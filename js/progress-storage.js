// Guest uses the original keys, preserving all pre-account progress.
// Account storage is isolated by UID; the selected scope is tab-local and survives reload.
const SCOPE_KEY = "ipa44_active_account_v2";
export const activeScope = sessionStorage.getItem(SCOPE_KEY) || "";
const scopedKey = (key, uid = activeScope) => uid ? "ipa44_user_v2:" + uid + ":" + key : key;
export const progressStorage = {
  getItem: key => localStorage.getItem(scopedKey(key)),
  setItem: (key,value) => localStorage.setItem(scopedKey(key),value),
  removeItem: key => localStorage.removeItem(scopedKey(key))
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
