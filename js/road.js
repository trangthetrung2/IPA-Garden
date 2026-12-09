import { getRoadIdentity } from "./account.js";
import { pickGreeting } from "./road-greetings.js";

const ROUTES = { countryside:"Countryside", coast:"Coast", forest:"Forest", mountain:"Mountain" };
const VOICES = { jack:"Jack · US", arthur:"Arthur · UK", oliver:"Oliver · AU", emily:"Emily · US" };
const LANG = { jack:"en-US", arthur:"en-GB", oliver:"en-AU", emily:"en-US" };
const MAX_SECONDS = 25;
// Fixed English examples with local Vietnamese translations; no IPA.
const HELP = {
  repeat:{title:"Repeat",intro:"Đọc một trong các câu sau để nhờ tài xế nói lại.",phrases:[
    {text:"Could you repeat that, please?",translation:"Bạn có thể nhắc lại được không?"},{text:"Could you say that again?",translation:"Bạn có thể nói lại được không?"},{text:"Could you speak more slowly, please?",translation:"Bạn có thể nói chậm hơn được không?"}
  ]},
  topic:{title:"Change topic",intro:"Chọn một câu để nói. Với câu đầu, thay dấu … bằng chủ đề bạn muốn.",phrases:[
    {text:"Can we talk about …?",translation:"Mình có thể nói về … được không?"},{text:"Could we talk about something else?",translation:"Mình nói về chuyện khác được không?"},{text:"Let's change the topic.",translation:"Mình đổi chủ đề nhé."}
  ]}
};
let current = null;
// Only fixed, non-personal greeting audio is cached. Never cache conversation recordings or replies.
const greetingAudio=new Map(), GREETING_CACHE="ipa-road-opening-v1";
function greetingCacheURL(key){return new URL("./__road_opening_cache__/"+encodeURIComponent(key),document.baseURI).href;}
function rememberGreeting(key,value){greetingAudio.set(key,value);if(greetingAudio.size>80)greetingAudio.delete(greetingAudio.keys().next().value);}
async function loadGreetingAudio(key){
  if(greetingAudio.has(key))return greetingAudio.get(key);
  try{
    if(!("caches" in window))return null;
    const cache=await caches.open(GREETING_CACHE),res=await cache.match(greetingCacheURL(key));if(!res)return null;
    const value=await res.json();
    if(value?.provider!=="Azure Neural TTS"||typeof value.audio!=="string"||!value.audio||value.audio.length>300000)return null;
    rememberGreeting(key,value);return value;
  }catch{return null;}
}
function saveGreetingAudio(key,value){
  if(value?.provider!=="Azure Neural TTS"||typeof value.audio!=="string"||!value.audio||value.audio.length>300000)return;
  const clip={audio:value.audio,provider:value.provider};rememberGreeting(key,clip);
  if("caches" in window)void (async()=>{try{const cache=await caches.open(GREETING_CACHE);await cache.put(greetingCacheURL(key),new Response(JSON.stringify(clip),{headers:{"Content-Type":"application/json"}}));}catch{}})();
}

function wav(samples, sourceRate) {
  const rate = 16000, n = Math.floor(samples.length * rate / sourceRate);
  const buf = new ArrayBuffer(44 + n*2), d = new DataView(buf);
  const tag = (at, s) => { for(let i=0;i<s.length;i++) d.setUint8(at+i,s.charCodeAt(i)); };
  tag(0,"RIFF"); d.setUint32(4,36+n*2,true); tag(8,"WAVE"); tag(12,"fmt ");
  d.setUint32(16,16,true); d.setUint16(20,1,true); d.setUint16(22,1,true);
  d.setUint32(24,rate,true); d.setUint32(28,rate*2,true); d.setUint16(32,2,true); d.setUint16(34,16,true);
  tag(36,"data"); d.setUint32(40,n*2,true);
  for(let i=0;i<n;i++){
    const a=Math.floor(i*sourceRate/rate), b=Math.min(samples.length, Math.max(a+1,Math.floor((i+1)*sourceRate/rate)));
    let v=0; for(let j=a;j<b;j++)v+=samples[j]; v=Math.max(-1,Math.min(1,v/(b-a)));
    d.setInt16(44+i*2,v<0?v*32768:v*32767,true);
  }
  const bytes=new Uint8Array(buf); let binary="";
  for(let i=0;i<bytes.length;i+=8192) binary+=String.fromCharCode(...bytes.subarray(i,i+8192));
  return btoa(binary);
}
export function openRoad(screen, truckSrc) {
  closeRoad();
  if(!document.querySelector("#road-style")){
    const link=document.createElement("link");link.id="road-style";link.rel="stylesheet";link.href="./css/road.css";document.head.append(link);
  }
  const placeholder=screen.querySelector(".mini-game-placeholder");if(placeholder)placeholder.hidden=true;
  const root=document.createElement("div");root.className="road-ui";
  root.innerHTML=`
    <section class="road-picker">
      <h3>Scenic Journey</h3><p>Choose a road and practise everyday English with your driver.</p>
      <label>Route <select data-r="route">${Object.entries(ROUTES).map(([v,n])=>`<option value="${v}">${n}</option>`).join("")}</select></label>
      <label>Driver <select data-r="voice">${Object.entries(VOICES).map(([v,n])=>`<option value="${v}">${n}</option>`).join("")}</select></label>
      <label>English level <select data-r="level">${["A1","A2","B1","B2","C1"].map(x=>`<option ${x==="B1"?"selected":""}>${x}</option>`).join("")}</select></label>
      <p class="road-consent">Bấm Start journey để xác nhận bạn đủ 18 tuổi và đồng ý xử lý hội thoại/ghi âm qua Gemini và dịch vụ TTS. Không nói thông tin riêng tư hay thông tin bệnh nhân. <a href="./privacy.html" target="_blank" rel="noopener">Quyền riêng tư</a></p>
      <button type="button" data-r="start">Start journey</button>
      <p data-r="setupStatus" role="status"></p>
    </section>
    <section class="road-trip" hidden>
      <div class="road-scene" data-r="scene" data-route="countryside" aria-label="Animated scenic road">
        <div class="road-sky"></div><div class="road-hills"></div><div class="road-trees"></div><div class="road-ground"></div>
        <div class="road-truck"><span data-r="truckEmoji">🚚</span><img data-r="truck" alt="Truck" hidden></div>
        <span class="road-route-label" data-r="routeLabel"></span>
      </div>
      <div class="road-dialogue">
        <div class="road-speaker" data-r="speaker">Driver</div>
        <p data-r="reply" class="road-reply" aria-live="polite">Enjoy the view!</p>
        <p data-r="transcript" class="road-transcript"></p>
        <p data-r="translation" class="road-translation" hidden></p>
        <p data-r="status" class="road-status" role="status"></p>
        <p data-r="latency" class="road-status" aria-label="Request timings"></p>
        <button data-r="audioRetry" type="button" hidden>🔊 Bấm để nghe giọng tài xế</button>
        <audio data-r="audioPlayer" preload="auto" playsinline hidden></audio>
      </div>
      <div class="road-tools">
        <button data-r="repeat" type="button" disabled>↻ Repeat</button>
        <button data-r="subtitle" type="button" aria-pressed="false" aria-label="Vietnamese translation">VI</button>
        <button data-r="hint" type="button" disabled>💡 Hint</button>
        <button data-r="topic" type="button" disabled>Change topic</button>
        <label>Speed <select data-r="speed"><option value="0.8">0.8×</option><option value="1" selected>1×</option><option value="1.2">1.2×</option></select></label>
      </div>
      <button class="road-mic" data-r="mic" type="button" disabled aria-label="Start recording">🎙</button>
      <div class="meter-track road-meter" data-r="meter" hidden aria-hidden="true"><div class="meter-bar" data-r="meterBar"></div></div>
      <p class="road-mic-label" data-r="micLabel">Tap to speak</p>
    </section>
    <div class="road-help" data-r="help" hidden>
      <section class="road-help-panel" role="dialog" aria-modal="true" aria-labelledby="roadHelpTitle">
        <header><h3 id="roadHelpTitle" data-r="helpTitle"></h3><button data-r="helpClose" type="button" aria-label="Đóng">✕</button></header>
        <p data-r="helpIntro"></p>
        <button data-r="helpVI" type="button" aria-pressed="false">VI</button>
        <p data-r="helpTranslation" class="road-translation" hidden></p>
        <div class="road-help-phrases" data-r="helpPhrases"></div>
        <button class="road-mic" data-r="helpMic" type="button" aria-label="Start recording">🎙</button>
        <div class="meter-track road-meter" data-r="helpMeter" hidden aria-hidden="true"><div class="meter-bar" data-r="helpMeterBar"></div></div>
        <p class="road-mic-label" data-r="helpMicLabel">Tap to speak</p>
        <p class="road-status" data-r="helpStatus" role="status"></p>
      </section>
    </div>`;
  screen.append(root);
  const $=name=>root.querySelector('[data-r="'+name+'"]');
  const picker=root.querySelector(".road-picker"), trip=root.querySelector(".road-trip");
  let active=true, ai=false, epoch=0, mode="idle", history=[], lastReply="", lastAudio=null, audioProvider="", voiceDiagnostic="", identity=null;
  let ctx=null, stream=null, source=null, processor=null, mute=null, chunks=[], sampleCount=0, recTimer=null, playback=null, request=null, speaking=false, utterance=null;
  const media=$("audioPlayer");
  const mobile=/Android|iPhone|iPad|iPod/i.test(navigator.userAgent)||(navigator.platform==="MacIntel"&&navigator.maxTouchPoints>1);
  let mediaUrl=null,voiceTimer=null,playSeq=0,needsTap=false,previousSession=null,sessionChanged=false;
  function audioSession(type){
    try{if(navigator.audioSession){
      if(!sessionChanged){previousSession=navigator.audioSession.type;sessionChanged=true;}
      navigator.audioSession.type=type;
    }}catch{}
  }
  function deadline(p,ms,message){
    let timer;return Promise.race([Promise.resolve(p),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error(message)),ms);})]).finally(()=>clearTimeout(timer));
  }
  const alive=e=>active&&epoch===e;
  const setStatus=s=>{if(active){$("status").textContent=s;$("helpStatus").textContent=s;}};
  let helpKind=null,lastHints=[],busyPhase="thinking",helpTexts=[],lastTranslation="",learningPending=false,learningError="",turnSeq=0;
  function setMeter(pct){
    for(const name of ["meterBar","helpMeterBar"])$(name).style.width=pct+"%";
  }
  function hideHelp(){
    const trigger=$({repeat:"repeat",topic:"topic",hint:"hint"}[helpKind]||"topic");
    helpKind=null;helpTexts=[];$("help").hidden=true;$("helpStatus").textContent="";
    if(active&&!trigger.disabled)trigger.focus();
  }
  function openHelp(kind){
    if(!active||!ai||mode!=="idle"||speaking)return;
    const item=kind==="hint"?{title:"Hint",intro:"Chọn một câu phù hợp với ý của bạn, hoặc thay đổi nội dung rồi nói vào micro.",phrases:lastHints}:HELP[kind];
    if(!item)return;
    helpKind=kind;
    $("helpTitle").textContent=item.title;$("helpIntro").textContent=item.intro;
    helpTexts=item.phrases.slice();
    $("helpVI").setAttribute("aria-pressed","false");$("helpVI").disabled=!helpTexts.length;
    $("helpTranslation").hidden=true;$("helpTranslation").textContent="";
    const rows=helpTexts.map(phrase=>{
      const row=document.createElement("div");row.className="road-help-phrase";
      const p=document.createElement("p");p.className="road-help-en";p.textContent=phrase.text;row.append(p);
      const vi=document.createElement("p");vi.className="road-help-vi";vi.textContent=phrase.translation||"";vi.hidden=true;row.append(vi);
      return row;
    });
    if(!rows.length){const note=document.createElement("p");note.textContent=kind==="hint"&&learningPending?"Đang tạo 3 gợi ý…":kind==="hint"&&learningError?learningError:"Chưa có gợi ý cho lượt này. Bạn có thể tự trả lời hoặc thử ở lượt tiếp theo.";rows.push(note);}
    $("helpPhrases").replaceChildren(...rows);$("helpStatus").textContent="";$("help").hidden=false;controls();$("helpMic").focus();
  }
  function cancelHelp(){
    if(mode==="recording"||mode==="micpending"){
      epoch++;request?.abort();request=null;learningPending=false;releaseMic();chunks=[];sampleCount=0;mode="idle";setStatus("Recording cancelled.");updateCaptions();
    }
    hideHelp();controls();
  }
  function controls(){
    const ready=active&&ai&&mode==="idle"&&!speaking;
    $("topic").disabled=!ready;$("repeat").disabled=!(ready&&lastReply);$("hint").disabled=!(ready&&lastReply);$("hint").textContent=learningPending?"💡 Hint…":"💡 Hint";
    $("audioRetry").hidden=!(needsTap&&ready&&lastReply);$("subtitle").disabled=!lastReply||mode==="busy"&&busyPhase==="thinking";
    const recording=mode==="recording";
    const label=recording?"Tap to stop · tối đa 25 giây":mode==="micpending"?"Opening microphone…":speaking?"Driver is speaking…":mode==="busy"?(busyPhase==="voice"?"Preparing voice…":busyPhase==="hints"?"Finishing hints…":"Driver is thinking…"):"Tap to speak";
    for(const name of ["mic","helpMic"]){
      const button=$(name);button.disabled=!(ready||recording);
      button.classList.toggle("recording",recording);button.textContent=recording?"■":"🎙";
      button.setAttribute("aria-label",recording?"Stop and send recording":"Start recording");
    }
    $("micLabel").textContent=label;$("helpMicLabel").textContent=label;
    $("meter").hidden=!recording;$("helpMeter").hidden=!recording;
    if(!recording)setMeter(0);
  }
  function clearMedia(){
    media.onended=media.onerror=media.onplaying=null;
    try{media.pause();media.removeAttribute("src");media.load();}catch{}
    if(mediaUrl){URL.revokeObjectURL(mediaUrl);mediaUrl=null;}
  }
  function stopPlayback(){
    playSeq++;clearTimeout(voiceTimer);voiceTimer=null;
    if(playback){try{playback.onended=null;playback.stop();}catch{} playback=null;}
    clearMedia();
    if(utterance){const old=utterance;utterance=null;old.onstart=old.onend=old.onerror=null;try{speechSynthesis.cancel();}catch{}}
    speaking=false;
  }
  function releaseMic(){
    clearTimeout(recTimer);recTimer=null;setMeter(0);
    if(processor){processor.onaudioprocess=null;try{processor.disconnect();}catch{}processor=null;}
    for(const node of [source,mute])try{node?.disconnect();}catch{}
    const wasRecording=!!stream||mode==="micpending"||mode==="recording";
    source=mute=null;stream?.getTracks().forEach(t=>t.stop());stream=null;
    if(wasRecording)audioSession("playback");
  }
  function reset(){
    epoch++;turnSeq++;request?.abort();request=null;learningPending=false;learningError="";releaseMic();stopPlayback();chunks=[];sampleCount=0;history=[];lastReply="";lastAudio=null;audioProvider="";voiceDiagnostic="";identity=null;ai=false;mode="idle";needsTap=false;
    if(sessionChanged)try{navigator.audioSession.type=previousSession||"auto";}catch{}
    sessionChanged=false;
    if(ctx){ctx.close().catch(()=>{});ctx=null;}
    helpKind=null;lastHints=[];helpTexts=[];lastTranslation="";$("latency").textContent="";busyPhase="thinking";$("help").hidden=true;$("helpStatus").textContent="";
    $("reply").textContent="Enjoy the view!";$("transcript").textContent="";$("translation").textContent="";$("translation").hidden=true;
    $("scene").classList.remove("road-running");trip.hidden=true;picker.hidden=false;$("setupStatus").textContent="";$("start").disabled=false;controls();
  }
  function dispose(){if(!active)return;reset();active=false;document.removeEventListener("visibilitychange",onVisibility);root.remove();if(placeholder)placeholder.hidden=false;}
  current={dispose};
  function onVisibility(){
    if(document.hidden&&["recording","micpending"].includes(mode)){epoch++;request?.abort();request=null;learningPending=false;updateCaptions();releaseMic();chunks=[];sampleCount=0;mode="idle";setStatus("Micro đã dừng vì rời màn hình.");controls();}
    else if(document.hidden&&speaking){stopPlayback();needsTap=!!lastReply;setStatus("Âm thanh tạm dừng. Bấm nút loa khi quay lại.");controls();}
  }
  document.addEventListener("visibilitychange",onVisibility);
  async function ensureAudio(){
    const Audio=window.AudioContext||window.webkitAudioContext;
    if(!Audio)throw Error("Thiết bị không hỗ trợ Web Audio.");
    if(!ctx||ctx.state==="closed")ctx=new Audio();
    const a=ctx;if(a.state!=="running")await deadline(a.resume(),2500,"AUDIO_CONTEXT_RESUME_TIMEOUT");
    if(a.state!=="running")throw Error("AUDIO_CONTEXT_NOT_RUNNING");return a;
  }
  function showTrip(){
    const route=$("route").value;
    $("scene").dataset.route=route;$("routeLabel").textContent=ROUTES[route];$("speaker").textContent=VOICES[$("voice").value];
    if(truckSrc){$("truck").onload=()=>{$("truck").hidden=false;$("truckEmoji").hidden=true;};$("truck").onerror=()=>{$("truck").hidden=true;$("truckEmoji").hidden=false;};$("truck").src=truckSrc;}
    picker.hidden=true;trip.hidden=false;$("scene").classList.add("road-running");$("subtitle").setAttribute("aria-pressed","false");updateCaptions();controls();
  }
  async function api(body,e,onEvent){
    const id=await getRoadIdentity();if(!alive(e))throw Error("Journey ended");
    if(identity&&id.uid!==identity.uid)throw Error("Tài khoản đã thay đổi.");
    identity=id; const ac=new AbortController();request=ac;
    const timer=setTimeout(()=>ac.abort(),body.stream?65000:35000);
    try {
      const res=await fetch("./api/road",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+id.token},body:JSON.stringify(body),signal:ac.signal});
      if(res.ok&&onEvent&&(res.headers.get("Content-Type")||"").includes("application/x-ndjson")){
        const reader=res.body?.getReader();if(!reader)throw Error("Trình duyệt không đọc được stream.");
        const decoder=new TextDecoder();let pending="",doneSeen=false;
        function line(s){
          if(!s.trim())return;
          let event;try{event=JSON.parse(s);}catch{throw Error("Road stream không hợp lệ.");}
          if(!alive(e))throw Error("Journey ended");
          if(event.type==="error")throw Error(event.error||"Road stream gặp lỗi.");
          if(event.type==="done"){doneSeen=true;return;}
          onEvent(event);
        }
        function feed(s){
          pending+=s;let at;
          while((at=pending.indexOf("\n"))!==-1){line(pending.slice(0,at));pending=pending.slice(at+1);}
          if(pending.length>2000000)throw Error("Road stream quá lớn.");
        }
        try{
          for(;;){const part=await reader.read();if(part.done)break;feed(decoder.decode(part.value,{stream:true}));}
          feed(decoder.decode());if(pending.trim())line(pending);
          if(!doneSeen)throw Error("Kết nối Road bị ngắt giữa chừng.");
          return {streamed:true};
        }finally{
          if(!doneSeen){ac.abort();try{await reader.cancel();}catch{}}
          try{reader.releaseLock();}catch{}
        }
      }
      const data=await res.json().catch(()=>null);
      if(!res.ok)throw Error(data?.error||"Road API unavailable ("+res.status+").");
      if(!data)throw Error("Phản hồi API không hợp lệ.");return data;
    }finally{clearTimeout(timer);if(request===ac)request=null;}
  }
  async function playReply(e,manual=false,duringTurn=false){
    if(!alive(e)||!lastReply||(mode!=="idle"&&!(duringTurn&&mode==="busy")))return;
    stopPlayback();needsTap=false;audioSession("playback");
    const seq=playSeq,valid=()=>alive(e)&&seq===playSeq;
    const report=label=>setStatus("Voice: "+label+(voiceDiagnostic?" · "+voiceDiagnostic:""));
    function finish(){if(!valid())return;clearTimeout(voiceTimer);voiceTimer=null;speaking=false;controls();}
    function blocked(reason){
      if(!valid())return;stopPlayback();needsTap=true;
      setStatus("Không phát được âm thanh · "+reason+" · Bấm nút loa để nghe.");controls();
    }
    if(document.hidden){needsTap=true;setStatus("Bấm nút loa để nghe khi quay lại.");controls();return;}
    speaking=true;controls();
    const speed=Number($("speed").value);
    if(lastAudio){
      if(mobile||manual){
        try{
          const bytes=Uint8Array.from(atob(lastAudio),c=>c.charCodeAt(0));
          mediaUrl=URL.createObjectURL(new Blob([bytes],{type:"audio/mpeg"}));
          media.src=mediaUrl;media.playbackRate=speed;media.muted=false;media.volume=1;
          media.onended=finish;media.onerror=()=>blocked("MEDIA_ERROR");media.onplaying=()=>{if(valid())report(audioProvider);};
          await deadline(media.play(),5000,"MEDIA_START_TIMEOUT");
          if(!valid())return;report(audioProvider);
          if(speaking)voiceTimer=setTimeout(()=>blocked("MEDIA_PLAYBACK_TIMEOUT"),120000);
          return;
        }catch(err){if(!valid())return;blocked(err?.name==="NotAllowedError"?"AUTOPLAY_BLOCKED":err?.message==="MEDIA_START_TIMEOUT"?"MEDIA_START_TIMEOUT":"MEDIA_PLAYBACK_ERROR");return;}
      }
      try{
        const a=await ensureAudio();if(!valid())return;
        const bytes=Uint8Array.from(atob(lastAudio),c=>c.charCodeAt(0));
        const buffer=await deadline(a.decodeAudioData(bytes.buffer),5000,"AUDIO_DECODE_TIMEOUT");if(!valid())return;
        if(a.state!=="running")throw Error("AUDIO_CONTEXT_NOT_RUNNING");
        const node=a.createBufferSource();node.buffer=buffer;node.playbackRate.value=speed;node.connect(a.destination);playback=node;
        node.onended=()=>{if(valid()&&playback===node){playback=null;finish();}};node.start();report(audioProvider);
        voiceTimer=setTimeout(()=>blocked("AUDIO_PLAYBACK_TIMEOUT"),Math.max(5000,buffer.duration/speed*1000+4000));return;
      }catch{if(valid())blocked("AUDIO_PLAYBACK_ERROR");return;}
    }
    if("speechSynthesis" in window){
      try{
        const u=new SpeechSynthesisUtterance(lastReply);u.lang=LANG[$("voice").value];u.rate=speed;u.volume=1;
        const available=speechSynthesis.getVoices();u.voice=available.find(v=>v.lang===u.lang)||available.find(v=>v.lang.startsWith("en"))||null;
        utterance=u;u.onstart=()=>{if(valid()){clearTimeout(voiceTimer);report("browser fallback");voiceTimer=setTimeout(()=>blocked("BROWSER_VOICE_TIMEOUT"),120000);}};
        u.onend=()=>{if(valid()&&utterance===u){utterance=null;finish();}};
        u.onerror=()=>blocked("BROWSER_VOICE_ERROR");
        voiceTimer=setTimeout(()=>blocked("BROWSER_VOICE_NOT_STARTED"),4000);
        speechSynthesis.speak(u);return;
      }catch{}
    }
    blocked("NO_AUDIO");
  }
  async function turn(input){
    if(!active||!ai||mode!=="idle")return;
    const e=epoch,seq=++turnSeq;request?.abort();request=null;learningPending=false;learningError="";
    const currentTurn=()=>alive(e)&&seq===turnSeq;
    mode="busy";busyPhase="thinking";stopPlayback();needsTap=false;controls();setStatus("Driver is thinking…");
    const began=performance.now();$("latency").textContent="";
    const elapsed=t=>((performance.now()-t)/1000).toFixed(1)+"s";
    const seconds=ms=>typeof ms==="number"&&Number.isFinite(ms)?(ms/1000).toFixed(1)+"s":"";
    let newReply=false,gotData=false,gotVoice=false,released=false,gotLearning=false,replyTime="",geminiTime="",voiceTime="",audioReady="",learningTime="";
    function releaseTurn(){if(gotData&&gotVoice&&!released){released=true;mode="idle";controls();}}
    function timing(){
      $("latency").textContent=[replyTime&&"Reply: "+replyTime,geminiTime&&"Gemini: "+geminiTime,voiceTime&&"Voice: "+voiceTime,audioReady&&"Audio ready: "+audioReady,learningTime&&"Hint + VI: "+learningTime].filter(Boolean).join(" · ");
    }
    function showReply(text){
      if(newReply)return;
      if(typeof text!=="string"||!text.trim())throw Error("AI chưa có câu trả lời.");
      newReply=true;replyTime=elapsed(began);
      lastReply=text;lastAudio=null;audioProvider="";voiceDiagnostic="";lastHints=[];lastTranslation="";learningPending=true;learningError="";
      $("reply").textContent=text;$("transcript").textContent="";updateCaptions();
      busyPhase="voice";controls();setStatus("Preparing voice…");timing();
    }
    function showData(data){
      if(gotData)return;
      showReply(data.reply);
      if(lastReply!==data.reply)throw Error("Câu trả lời streaming không khớp.");
      gotData=true;geminiTime=seconds(data.geminiMs)||elapsed(began);
      $("transcript").textContent=data.transcript?"You: "+data.transcript:"";
      learningPending=data.learningPending===true;lastTranslation=typeof data.translation==="string"?data.translation:"";resetTranslation();
      if(data.transcript)history.push({role:"user",text:data.transcript});else if(input.topic)history.push({role:"user",text:"Let's change the topic."});
      history.push({role:"model",text:data.reply});history=history.slice(-12);
      lastHints=Array.isArray(data.hints)?data.hints.filter(h=>h&&typeof h.text==="string"&&h.text.trim()).slice(0,3):[];
      if(!gotVoice){busyPhase="voice";setStatus("Preparing voice…");}
      if(!learningPending)gotLearning=true;
      releaseTurn();controls();timing();
    }
    function refreshHint(){
      if(helpKind!=="hint")return;
      // Update an open loading popup in place; do not disturb recording or reset its controls.
      helpTexts=lastHints.slice();const viOn=$("helpVI").getAttribute("aria-pressed")==="true";
      const rows=helpTexts.map(phrase=>{const row=document.createElement("div");row.className="road-help-phrase";const en=document.createElement("p");en.className="road-help-en";en.textContent=phrase.text;const vi=document.createElement("p");vi.className="road-help-vi";vi.textContent=phrase.translation||"";vi.hidden=!viOn||!vi.textContent;row.append(en,vi);return row;});
      if(!rows.length){const note=document.createElement("p");note.textContent=learningError||"Chưa có gợi ý cho lượt này.";rows.push(note);}
      $("helpPhrases").replaceChildren(...rows);$("helpVI").disabled=!helpTexts.length;
    }
    function showLearning(data,error=false){
      gotLearning=true;learningPending=false;learningTime=seconds(data.learningMs);
      if(error){learningError="Hint/VI: "+(data.error||"Không tạo được gợi ý.");}
      else{lastTranslation=typeof data.translation==="string"?data.translation:"";lastHints=Array.isArray(data.hints)?data.hints.filter(h=>h&&typeof h.text==="string"&&h.text.trim()).slice(0,3):[];}
      updateCaptions();refreshHint();controls();timing();
    }
    function showVoice(voice){
      if(gotVoice)return;
      if(!newReply)throw Error("Road nhận âm thanh trước câu trả lời.");
      gotVoice=true;voiceTime=seconds(voice.voiceMs);audioReady=elapsed(began);
      lastAudio=voice.audio||null;audioProvider=voice.provider||"";
      voiceDiagnostic=typeof voice.diagnostic==="string"?voice.diagnostic.slice(0,80):"";
      if(!lastAudio&&!voiceDiagnostic)voiceDiagnostic="VOICE_NO_AUDIO";
      if(!gotData)busyPhase="hints";
      releaseTurn();timing();
      // Start playback immediately, even if the translation and hints are still arriving.
      void playReply(e,false,true);
    }
    try{
      const data=await api({action:"turn",stream:true,splitHints:true,route:$("route").value,level:$("level").value,voice:$("voice").value,history:history.slice(-12),...input},e,event=>{
        if(!currentTurn())return;
        if(event.type==="reply")showReply(event.reply);
        else if(event.type==="data")showData(event);
        else if(event.type==="voice")showVoice(event);
        else if(event.type==="learning")showLearning(event);
        else if(event.type==="learningError")showLearning(event,true);
      });
      if(!currentTurn())return;
      if(!data.streamed){
        // Compatibility: legacy server or ROAD_STREAMING=false returns the original JSON.
        // Only this path requests a separate voice; never re-submit a failed stream.
        showData(data);
        const voiceBegan=performance.now();let voice;
        try{voice=await api({action:"voice",text:lastReply,voice:$("voice").value},e);}
        catch(err){if(!currentTurn())return;voice={audio:null,provider:"browser",diagnostic:err?.name==="AbortError"?"VOICE_API_TIMEOUT":"VOICE_API_ERROR"};}
        if(!currentTurn())return;
        showVoice({...voice,voiceMs:performance.now()-voiceBegan});
      }
      if(!gotData||!gotVoice)throw Error("Road stream chưa hoàn tất.");
      if(!gotLearning&&learningPending)showLearning({error:"Kết nối kết thúc trước khi nhận Hint."},true);
      releaseTurn();controls();timing();
    }catch(err){
      if(!currentTurn())return;
      if(released){if(learningPending)showLearning({error:err.message},true);return;}
      mode="idle";learningPending=false;
      if(newReply&&!gotData)history=[...history,{role:"model",text:lastReply}].slice(-12);
      if(newReply&&!gotVoice)needsTap=true;
      $("latency").textContent=[ $("latency").textContent, "Request failed after "+elapsed(began)].filter(Boolean).join(" · ");
      setStatus(err.name==="AbortError"?"Hết thời gian chờ. Hãy thử lại.":err.message);
      controls();
    }
  }
  async function startRecording(){
    if(mode!=="idle"||!ai||speaking)return;
    const e=epoch;mode="micpending";controls();setStatus("Đang xin quyền micro…");
    try{
      audioSession("play-and-record");
      const a=await ensureAudio();if(!alive(e)||mode!=="micpending")return;
      if(!navigator.mediaDevices?.getUserMedia)throw Error("Micro cần HTTPS và trình duyệt hỗ trợ.");
      const st=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation:true,noiseSuppression:true},video:false});
      if(!alive(e)||mode!=="micpending"){st.getTracks().forEach(t=>t.stop());return;}
      stream=st;chunks=[];sampleCount=0;source=a.createMediaStreamSource(st);
      processor=a.createScriptProcessor(4096,1,1);mute=a.createGain();mute.gain.value=0;
      processor.onaudioprocess=ev=>{
        if(mode!=="recording"||!alive(e))return;
        const values=new Float32Array(ev.inputBuffer.getChannelData(0));chunks.push(values);sampleCount+=values.length;
        // Same logarithmic RMS mapping as the main IPA recording meter.
        let sumSq=0;for(const v of values)sumSq+=v*v;
        const rms=Math.sqrt(sumSq/Math.max(1,values.length));
        const rmsDb=20*Math.log10(Math.max(rms,1e-10));
        setMeter(Math.round(Math.max(0,Math.min(100,(rmsDb+65)/59*100))));
      };
      source.connect(processor);processor.connect(mute);mute.connect(a.destination);mode="recording";controls();setStatus("Listening…");
      recTimer=setTimeout(()=>{if(alive(e)&&mode==="recording")stopRecording();},MAX_SECONDS*1000);
    }catch(err){releaseMic();if(alive(e)){mode="idle";setStatus("Không bật được micro: "+err.message);controls();}}
  }
  function stopRecording(){
    if(mode!=="recording")return;
    const rate=ctx.sampleRate;releaseMic();mode="idle";controls();
    const data=new Float32Array(sampleCount);let pos=0;for(const c of chunks){data.set(c,pos);pos+=c.length;}chunks=[];sampleCount=0;
    if(data.length<rate*.25){setStatus("Đoạn ghi âm quá ngắn. Thử lại nhé.");return;}
    let energy=0;for(const v of data)energy+=v*v;if(Math.sqrt(energy/data.length)<.001){setStatus("Không nghe thấy giọng nói. Thử lại nhé.");return;}
    if(helpKind)hideHelp();
    void turn({audio:wav(data,rate)});
  }
  async function opening(e,greeting,voice){
    if(!alive(e))return;
    // Install the real opening line as conversation history so the first AI reply
    // understands what the player is answering, including repeat requests.
    history=[{role:"model",text:greeting.reply}];
    lastReply=greeting.reply;lastTranslation=greeting.translation;lastHints=greeting.hints;
    lastAudio=null;audioProvider="";voiceDiagnostic="";learningPending=false;learningError="";needsTap=false;
    mode="busy";busyPhase="voice";
    $("reply").textContent=lastReply;$("transcript").textContent="";updateCaptions();controls();
    $("latency").textContent="Opening: local · Gemini: 0 requests";
    setStatus("Preparing voice…");
    const key=voice+":"+greeting.id, began=performance.now();
    let result=null,cached=false;
    try{result=await deadline(loadGreetingAudio(key),350,"GREETING_CACHE_TIMEOUT");}catch{}
    if(!alive(e))return;
    if(result)cached=true;
    else{
      try{result=await api({action:"voice",text:greeting.reply,voice},e);}
      catch(err){if(!alive(e))return;result={audio:null,provider:"browser",diagnostic:err?.name==="AbortError"?"VOICE_API_TIMEOUT":"VOICE_API_ERROR"};}
      if(!alive(e))return;
      saveGreetingAudio(key,result);
    }
    lastAudio=result?.audio||null;audioProvider=result?.provider||"browser";voiceDiagnostic=result?.diagnostic||"";
    if(!lastAudio&&!voiceDiagnostic)voiceDiagnostic="VOICE_NO_AUDIO";
    $("latency").textContent="Opening: local · Gemini: 0 requests · Voice: "+(cached?"cached":((performance.now()-began)/1000).toFixed(1)+"s");
    mode="idle";void playReply(e);
  }
  $("start").onclick=async()=>{if($("start").disabled)return;const e=epoch;$("start").disabled=true;$("setupStatus").textContent="Đang kiểm tra tài khoản…";
    try{
      const greeting=pickGreeting($("level").value),voice=$("voice").value;
      audioSession("playback");void ensureAudio().catch(()=>{});
      identity=await getRoadIdentity();if(!alive(e))return;
      ai=true;showTrip();void opening(e,greeting,voice);
    }catch(err){if(alive(e)){$("setupStatus").textContent=err.message;$("start").disabled=false;}}
  };
  const toggleMic=()=>mode==="recording"?stopRecording():void startRecording();
  $("mic").onclick=toggleMic;$("helpMic").onclick=toggleMic;
  $("topic").onclick=()=>openHelp("topic");
  $("hint").onclick=()=>openHelp("hint");
  $("repeat").onclick=()=>openHelp("repeat");
  $("audioRetry").onclick=()=>void playReply(epoch,true);
  $("helpClose").onclick=cancelHelp;
  $("help").addEventListener("click",ev=>{if(ev.target===$("help"))cancelHelp();});
  $("help").addEventListener("keydown",ev=>{
    if(ev.key==="Escape"){ev.preventDefault();ev.stopPropagation();cancelHelp();}
    if(ev.key==="Tab"){
      const items=[$("helpClose"),$("helpMic")].filter(x=>!x.disabled);
      if(items.length===1||(ev.shiftKey&&document.activeElement===items[0])||(!ev.shiftKey&&document.activeElement===items.at(-1))){
        ev.preventDefault();(ev.shiftKey?items.at(-1):items[0])?.focus();
      }
    }
  });
  function updateCaptions(){
    $("reply").hidden=false;$("transcript").hidden=false;
    const on=$("subtitle").getAttribute("aria-pressed")==="true";
    $("translation").textContent=lastTranslation||(learningPending?"Đang nhận bản dịch…":learningError||"Chưa có bản dịch cho câu này.");
    $("translation").hidden=!on;
  }
  function resetTranslation(){
    // Preserve the player's VI toggle across turns; update to the new translation.
    updateCaptions();
  }
  $("subtitle").onclick=()=>{
    const on=$("subtitle").getAttribute("aria-pressed")==="true";
    $("subtitle").setAttribute("aria-pressed",String(!on));updateCaptions();
  };
  $("helpVI").onclick=()=>{
    const on=$("helpVI").getAttribute("aria-pressed")==="true";
    $("helpVI").setAttribute("aria-pressed",String(!on));
    for(const p of $("helpPhrases").querySelectorAll(".road-help-vi"))p.hidden=on||!p.textContent;
  };
  controls();
}
export function closeRoad(){if(current){const c=current;current=null;c.dispose();}}
