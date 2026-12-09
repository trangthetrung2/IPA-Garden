import { getRoadIdentity } from "./account.js";

const ROUTES = { countryside:"Countryside", coast:"Coast", forest:"Forest", mountain:"Mountain" };
const VOICES = { jack:"Jack · US", arthur:"Arthur · UK", oliver:"Oliver · AU", emily:"Emily · US" };
const LANG = { jack:"en-US", arthur:"en-GB", oliver:"en-AU", emily:"en-US" };
const MAX_SECONDS = 25;
// Fixed English learning examples; translation is on demand.
const HELP = {
  repeat:{title:"Repeat",intro:"Đọc một trong các câu sau để nhờ tài xế nói lại.",phrases:[
    "Could you repeat that, please?","Could you say that again?","Could you speak more slowly, please?"
  ]},
  topic:{title:"Change topic",intro:"Chọn một câu để nói. Với câu đầu, thay dấu … bằng chủ đề bạn muốn.",phrases:[
    "Can we talk about …?","Could we talk about something else?","Let's change the topic."
  ]}
};
let current = null;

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
        <button data-r="translateExternal" type="button" hidden>Mở Google Translate ↗</button>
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
        <button data-r="helpExternal" type="button" hidden>Mở Google Translate ↗</button>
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
  let helpKind=null, lastHints=[], busyPhase="thinking", helpTexts=[], translator=null, translatorPending=null, translationVersion=0, helpVersion=0;
  const translationCache=new Map();
  function setMeter(pct){
    for(const name of ["meterBar","helpMeterBar"])$(name).style.width=pct+"%";
  }
  function hideHelp(){
    const trigger=$({repeat:"repeat",topic:"topic",hint:"hint"}[helpKind]||"topic");
    helpVersion++;helpKind=null;helpTexts=[];$("help").hidden=true;$("helpStatus").textContent="";
    if(active&&!trigger.disabled)trigger.focus();
  }
  function openHelp(kind){
    if(!active||!ai||mode!=="idle"||speaking)return;
    const item=kind==="hint"?{title:"Hint",intro:"Chọn một câu phù hợp với ý của bạn, hoặc thay đổi nội dung rồi nói vào micro.",phrases:lastHints}:HELP[kind];
    if(!item)return;
    helpKind=kind;
    $("helpTitle").textContent=item.title;$("helpIntro").textContent=item.intro;
    helpTexts=item.phrases.slice();helpVersion++;
    $("helpVI").setAttribute("aria-pressed","false");$("helpVI").disabled=!helpTexts.length;
    $("helpTranslation").hidden=true;$("helpTranslation").textContent="";$("helpExternal").hidden=true;
    const rows=helpTexts.map(phrase=>{
      const row=document.createElement("div");row.className="road-help-phrase";
      const p=document.createElement("p");p.className="road-help-en";p.textContent=phrase;row.append(p);
      return row;
    });
    if(!rows.length){const note=document.createElement("p");note.textContent="Chưa có gợi ý cho lượt này. Bạn có thể tự trả lời hoặc thử ở lượt tiếp theo.";rows.push(note);}
    $("helpPhrases").replaceChildren(...rows);$("helpStatus").textContent="";$("help").hidden=false;controls();$("helpMic").focus();
  }
  function cancelHelp(){
    if(mode==="recording"||mode==="micpending"){
      epoch++;releaseMic();chunks=[];sampleCount=0;mode="idle";setStatus("Recording cancelled.");
    }
    hideHelp();controls();
  }
  function controls(){
    const ready=active&&ai&&mode==="idle"&&!speaking;
    $("topic").disabled=!ready;$("repeat").disabled=!(ready&&lastReply);$("hint").disabled=!(ready&&lastReply);
    $("audioRetry").hidden=!(needsTap&&ready&&lastReply);$("subtitle").disabled=!lastReply||mode==="busy"&&busyPhase==="thinking";
    const recording=mode==="recording";
    const label=recording?"Tap to stop · tối đa 25 giây":mode==="micpending"?"Opening microphone…":mode==="busy"?(busyPhase==="voice"?"Preparing voice…":"Driver is thinking…"):speaking?"Driver is speaking…":"Tap to speak";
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
    epoch++;request?.abort();request=null;releaseMic();stopPlayback();chunks=[];sampleCount=0;history=[];lastReply="";lastAudio=null;audioProvider="";voiceDiagnostic="";identity=null;ai=false;mode="idle";needsTap=false;
    if(sessionChanged)try{navigator.audioSession.type=previousSession||"auto";}catch{}
    sessionChanged=false;
    if(ctx){ctx.close().catch(()=>{});ctx=null;}
    translationVersion++;helpVersion++;helpKind=null;lastHints=[];helpTexts=[];translationCache.clear();if(translator){try{translator.destroy();}catch{}translator=null;}
    $("translateExternal").hidden=true;$("helpExternal").hidden=true;$("latency").textContent="";busyPhase="thinking";$("help").hidden=true;$("helpStatus").textContent="";
    $("reply").textContent="Enjoy the view!";$("transcript").textContent="";$("translation").textContent="";$("translation").hidden=true;
    $("scene").classList.remove("road-running");trip.hidden=true;picker.hidden=false;$("setupStatus").textContent="";$("start").disabled=false;controls();
  }
  function dispose(){if(!active)return;reset();active=false;document.removeEventListener("visibilitychange",onVisibility);root.remove();if(placeholder)placeholder.hidden=false;}
  current={dispose};
  function onVisibility(){
    if(document.hidden&&["recording","micpending"].includes(mode)){epoch++;releaseMic();chunks=[];sampleCount=0;mode="idle";setStatus("Micro đã dừng vì rời màn hình.");controls();}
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
  async function api(body,e){
    const id=await getRoadIdentity();if(!alive(e))throw Error("Journey ended");
    if(identity&&id.uid!==identity.uid)throw Error("Tài khoản đã thay đổi.");
    identity=id; const ac=new AbortController();request=ac;
    const timer=setTimeout(()=>ac.abort(),35000);
    try {
      const res=await fetch("./api/road",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+id.token},body:JSON.stringify(body),signal:ac.signal});
      const data=await res.json().catch(()=>null);
      if(!res.ok)throw Error(data?.error||"Road API unavailable ("+res.status+").");
      if(!data)throw Error("Phản hồi API không hợp lệ.");return data;
    }finally{clearTimeout(timer);if(request===ac)request=null;}
  }
  async function playReply(e,manual=false){
    if(!alive(e)||!lastReply||mode!=="idle")return;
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
    const e=epoch;mode="busy";busyPhase="thinking";stopPlayback();needsTap=false;controls();setStatus("Driver is thinking…");
    const began=performance.now();$("latency").textContent="";
    const elapsed=t=>((performance.now()-t)/1000).toFixed(1)+"s";
    try{
      const data=await api({action:"turn",route:$("route").value,level:$("level").value,voice:$("voice").value,history:history.slice(-12),...input},e);
      if(!alive(e))return;
      const geminiTime=elapsed(began);
      $("latency").textContent="Gemini request: "+geminiTime;
      $("transcript").textContent=data.transcript?"You: "+data.transcript:"";resetTranslation();
      if(data.transcript)history.push({role:"user",text:data.transcript});else if(input.topic)history.push({role:"user",text:"Let's change the topic."});
      history.push({role:"model",text:data.reply});history=history.slice(-12);
      lastHints=Array.isArray(data.hints)?data.hints.filter(h=>typeof h==="string"&&h.trim()).slice(0,3):[];
      lastReply=data.reply;lastAudio=null;audioProvider="";voiceDiagnostic="";$("reply").textContent=lastReply;
      busyPhase="voice";controls();setStatus("Preparing voice…");
      const voiceBegan=performance.now();
      try{const voice=await api({action:"voice",text:lastReply,voice:$("voice").value},e);if(!alive(e))return;lastAudio=voice.audio||null;audioProvider=voice.provider||"";voiceDiagnostic=typeof voice.diagnostic==="string"?voice.diagnostic.slice(0,80):"";if(!lastAudio&&!voiceDiagnostic)voiceDiagnostic="VOICE_NO_AUDIO";}catch(err){if(!alive(e))return;voiceDiagnostic=err?.name==="AbortError"?"VOICE_API_TIMEOUT":"VOICE_API_ERROR";}
      $("latency").textContent="Gemini request: "+geminiTime+" · Voice request: "+elapsed(voiceBegan);
      mode="idle";await playReply(e);
    }catch(err){if(alive(e)){mode="idle";$("latency").textContent="Request failed after "+elapsed(began);setStatus(err.name==="AbortError"?"Hết thời gian chờ. Hãy thử lại.":err.message);controls();}}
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
  $("start").onclick=async()=>{if($("start").disabled)return;const e=epoch;$("start").disabled=true;$("setupStatus").textContent="Đang kiểm tra tài khoản…";
    try{audioSession("playback");try{await ensureAudio();}catch{}if(!alive(e))return;identity=await getRoadIdentity();if(!alive(e))return;ai=true;showTrip();void turn({start:true});}
    catch(err){if(alive(e)){$("setupStatus").textContent=err.message;$("start").disabled=false;}}};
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
    if($("subtitle").getAttribute("aria-pressed")!=="true"){$("translation").hidden=true;$("translateExternal").hidden=true;}
  }
  function resetTranslation(){
    translationVersion++;$("subtitle").setAttribute("aria-pressed","false");
    $("translation").textContent="";updateCaptions();
  }
  async function getTranslator(){
    if(translator)return translator;
    if(translatorPending)return translatorPending;
    if(!window.Translator?.create)throw Error("UNSUPPORTED");
    // Start create directly in the click path so model download can receive user activation.
    const e=epoch;
    translatorPending=window.Translator.create({sourceLanguage:"en",targetLanguage:"vi"}).then(t=>{
      if(!alive(e)){try{t.destroy();}catch{}throw Error("CANCELLED");}
      translator=t;return t;
    }).finally(()=>{translatorPending=null;});
    return translatorPending;
  }
  async function translateText(text){
    if(translationCache.has(text))return translationCache.get(text);
    const t=await getTranslator();const result=await t.translate(text);
    if(!active)throw Error("CANCELLED");
    if(translationCache.size>=60)translationCache.delete(translationCache.keys().next().value);
    translationCache.set(text,result);return result;
  }
  function externalTranslation(text){
    if(!text)return;
    window.open("https://translate.google.com/?sl=en&tl=vi&text="+encodeURIComponent(text)+"&op=translate","_blank","noopener,noreferrer");
  }
  async function toggleTranslation(help=false){
    const button=$(help?"helpVI":"subtitle"),out=$(help?"helpTranslation":"translation"),external=$(help?"helpExternal":"translateExternal");
    const version=help?++helpVersion:++translationVersion;
    const valid=()=>active&&version===(help?helpVersion:translationVersion)&&(!help||!!helpKind);
    const on=button.getAttribute("aria-pressed")==="true";
    button.setAttribute("aria-pressed",String(!on));external.hidden=true;
    if(on){out.hidden=true;return;}
    const texts=help?helpTexts.slice():[lastReply];
    if(!texts.length||!texts[0]){button.setAttribute("aria-pressed","false");return;}
    out.hidden=false;out.textContent="Đang dịch… (lần đầu có thể tải gói ngôn ngữ)";
    try{
      const translated=await Promise.all(texts.map(translateText));
      if(valid())out.textContent=translated.map((s,i)=>help?(i+1)+". "+s:s).join("\n");
    }catch{
      if(valid()){
        out.textContent="Trình duyệt chưa hỗ trợ dịch tại chỗ hoặc chưa tải được gói dịch. Bạn có thể mở Google Translate (gửi văn bản tiếng Anh sang Google).";
        external.hidden=false;
      }
    }
  }
  $("subtitle").onclick=()=>void toggleTranslation();
  $("helpVI").onclick=()=>void toggleTranslation(true);
  $("translateExternal").onclick=()=>externalTranslation(lastReply);
  $("helpExternal").onclick=()=>externalTranslation(helpTexts.join("\n"));
  controls();
}
export function closeRoad(){if(current){const c=current;current=null;c.dispose();}}
