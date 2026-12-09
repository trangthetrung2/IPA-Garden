// Daily sales ledger: only actual reward contributors are transferred on sale.
// Word/phrase keys are independent and shared across phonemes.
export function saleKey(text,isPhrase=false){
  const normalized=String(text||"").normalize("NFKC").toLowerCase().replace(/[’‘]/g,"'").replace(/[^a-z0-9'\s]/g," ").replace(/\s+/g," ").trim();
  return normalized?(isPhrase?"p:":"w:")+normalized:"";
}
export function loadSaleLedger(raw,day){
  let v;try{v=JSON.parse(raw||"null");}catch{}
  const valid=k=>typeof k==="string"&&/^[wp]:.+/.test(k);
  const sold=new Set(v?.day===day&&Array.isArray(v.sold)?v.sold.filter(valid):[]);
  const pending=new Map();
  if(v?.day===day&&Array.isArray(v.pending))for(const entry of v.pending){
    if(Array.isArray(entry)&&Number.isSafeInteger(entry[0])&&Array.isArray(entry[1]))pending.set(entry[0],new Set(entry[1].filter(valid)));
  }
  return {day,sold,pending};
}
export function alignSaleDay(ledger,day){
  if(ledger.day!==day){ledger.day=day;ledger.sold.clear();ledger.pending.clear();}
}
export function isSold(ledger,key,day){return !!key&&ledger.day===day&&ledger.sold.has(key);}
export function addContributor(ledger,id,key,day){
  alignSaleDay(ledger,day);if(!key||ledger.sold.has(key))return false;
  if(!ledger.pending.has(id))ledger.pending.set(id,new Set());
  ledger.pending.get(id).add(key);return true;
}
export function settleSale(ledger,mastered,earned,earnedDay,currentDay){
  // A rollover sale is attributed to the old farm day; it never locks the new day's words.
  if(earned>0&&ledger.day===earnedDay&&earnedDay===currentDay){
    for(const id of mastered)for(const k of ledger.pending.get(id)||[])ledger.sold.add(k);
  }
  alignSaleDay(ledger,currentDay);ledger.pending.clear();
}
export function serializeSaleLedger(ledger){
  return JSON.stringify({day:ledger.day,sold:[...ledger.sold].sort(),pending:[...ledger.pending].map(([id,keys])=>[id,[...keys].sort()])});
}
