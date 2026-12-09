import { getRoadIdentity } from "./account.js";

const ROUTES = { countryside:"Countryside", coast:"Coast", forest:"Forest", mountain:"Mountain" };
const VOICES = { jack:"Jack · US", arthur:"Arthur · UK", oliver:"Oliver · AU", emily:"Emily · US" };
const LANG = { jack:"en-US", arthur:"en-GB", oliver:"en-AU", emily:"en-US" };
const MAX_SECONDS = 25;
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
      <label class="road-consent"><input type="checkbox" data-r="consent"> Tôi đủ 18 tuổi và đồng ý gửi ghi âm/hội thoại tới Gemini, gửi câu trả lời tới dịch vụ TTS. Không nói thông tin riêng tư hoặc thông tin bệnh nhân. <a href="./privacy.html" target="_blank" rel="noopener">Quyền riêng tư</a></label>
      <button type="button" data-r="start" disabled>Start journey</button>
      <button type="button" data-r="scenic">Scenic only · Không dùng AI</button>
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
        <details data-r="feedbackBox" hidden><summary>English feedback</summary><p data-r="feedback"></p></details>
        <p data-r="status" class="road-status" role="status"></p>
      </div>
      <div class="road-tools">
        <button data-r="replay" type="button" disabled>↻ Replay</button>
        <button data-r="subtitle" type="button" aria-pressed="true">CC</button>
        <button data-r="topic" type="button" disabled>New topic</button>
        <label>Speed <select data-r="speed"><option value="0.8">0.8×</option><option value="1" selected>1×</option><option value="1.2">1.2×</option></select></label>
      </div>
      <button class="road-mic" data-r="mic" type="button" disabled aria-label="Start recording">🎙</button>
      <p class="road-mic-label" data-r="micLabel">Tap to speak</p>
      <form data-r="textForm" class="road-text"><input data-r="text" maxlength="300" placeholder="Or type your answer…" aria-label="Type your answer"><button type="submit" data-r="send" disabled>Send</button></form>
      <button class="road-exit" data-r="end" type="button">End journey</button>
    </section>`;
  screen.append(root);
  const $=name=>root.querySelector('[data-r="'+name+'"]');
  const picker=root.querySelector(".road-picker"), trip=root.querySelector(".road-trip");
  let active=true, ai=false, epoch=0, mode="idle", history=[], lastReply="", lastAudio=null, audioProvider="", voiceDiagnostic="", identity=null;
  let ctx=null, stream=null, source=null, processor=null, mute=null, chunks=[], sampleCount=0, recTimer=null, playback=null, request=null, speaking=false, utterance=null;
  const alive=e=>active&&epoch===e;
  const setStatus=s=>{if(active)$("status").textContent=s;};
  function controls(){
    const ready=active&&ai&&mode==="idle"&&!speaking;
    $("mic").disabled=!(ready||mode==="recording");$("send").disabled=!ready;$("topic").disabled=!ready;
    $("text").disabled=!ready;$("replay").disabled=!(lastReply&&mode==="idle"&&!speaking);
    $("mic").classList.toggle("recording",mode==="recording");
    $("mic").textContent=mode==="recording"?"■":"🎙";
    $("mic").setAttribute("aria-label",mode==="recording"?"Stop and send recording":"Start recording");
    $("micLabel").textContent=mode==="recording"?"Tap to stop · tối đa 25 giây":mode==="busy"?"Driver is thinking…":speaking?"Driver is speaking…":"Tap to speak";
  }
  function stopPlayback(){
    if(playback){try{playback.onended=null;playback.stop();}catch{} playback=null;}
    if(utterance){try{speechSynthesis.cancel();}catch{}utterance=null;} speaking=false;
  }
  function releaseMic(){
    clearTimeout(recTimer);recTimer=null;
    if(processor){processor.onaudioprocess=null;try{processor.disconnect();}catch{}processor=null;}
    for(const node of [source,mute])try{node?.disconnect();}catch{}
    source=mute=null;stream?.getTracks().forEach(t=>t.stop());stream=null;
  }
  function reset(){
    epoch++;request?.abort();request=null;releaseMic();stopPlayback();chunks=[];sampleCount=0;history=[];lastReply="";lastAudio=null;audioProvider="";voiceDiagnostic="";identity=null;ai=false;mode="idle";
    if(ctx){ctx.close().catch(()=>{});ctx=null;}
    $("reply").textContent="Enjoy the view!";$("transcript").textContent="";$("feedback").textContent="";$("feedbackBox").hidden=true;$("text").value="";
    $("scene").classList.remove("road-running");trip.hidden=true;picker.hidden=false;$("setupStatus").textContent="";$("start").disabled=!$("consent").checked;$("scenic").disabled=false;controls();
  }
  function dispose(){if(!active)return;reset();active=false;document.removeEventListener("visibilitychange",onVisibility);root.remove();if(placeholder)placeholder.hidden=false;}
  current={dispose};
  function onVisibility(){if(document.hidden&&["recording","micpending"].includes(mode)){epoch++;releaseMic();chunks=[];sampleCount=0;mode="idle";setStatus("Micro đã dừng vì rời màn hình.");controls();}}
  document.addEventListener("visibilitychange",onVisibility);
  async function ensureAudio(){
    const Audio=window.AudioContext||window.webkitAudioContext;
    if(!Audio)throw Error("Thiết bị không hỗ trợ Web Audio.");
    if(!ctx||ctx.state==="closed")ctx=new Audio();
    if(ctx.state!=="running")await ctx.resume();
    return ctx;
  }
  function showTrip(){
    const route=$("route").value;
    $("scene").dataset.route=route;$("routeLabel").textContent=ROUTES[route];$("speaker").textContent=VOICES[$("voice").value];
    if(truckSrc){$("truck").onload=()=>{$("truck").hidden=false;$("truckEmoji").hidden=true;};$("truck").onerror=()=>{$("truck").hidden=true;$("truckEmoji").hidden=false;};$("truck").src=truckSrc;}
    picker.hidden=true;trip.hidden=false;$("scene").classList.add("road-running");$("reply").hidden=false;$("subtitle").setAttribute("aria-pressed","true");controls();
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
  async function playReply(e){
    if(!alive(e)||!lastReply)return;
    stopPlayback();speaking=true;controls();
    if(lastAudio){
      try{
        const a=await ensureAudio();if(!alive(e))return;
        const bytes=Uint8Array.from(atob(lastAudio),c=>c.charCodeAt(0));
        const buffer=await a.decodeAudioData(bytes.buffer);if(!alive(e))return;
        const node=a.createBufferSource();node.buffer=buffer;node.playbackRate.value=Number($("speed").value);node.connect(a.destination);playback=node;
        node.onended=()=>{if(alive(e)&&playback===node){playback=null;speaking=false;controls();}};node.start();setStatus("Voice: "+audioProvider+(voiceDiagnostic?" · "+voiceDiagnostic:""));return;
      }catch{if(!alive(e))return;voiceDiagnostic="AUDIO_PLAYBACK_ERROR"+(audioProvider?" ("+audioProvider+")":"");}
    }
    if("speechSynthesis" in window){
      const u=new SpeechSynthesisUtterance(lastReply);u.lang=LANG[$("voice").value];u.rate=Number($("speed").value);
      const available=speechSynthesis.getVoices();u.voice=available.find(v=>v.lang===u.lang)||available.find(v=>v.lang.startsWith("en"))||null;
      utterance=u;u.onend=u.onerror=()=>{if(alive(e)&&utterance===u){utterance=null;speaking=false;controls();}};
      try{speechSynthesis.speak(u);setStatus("Voice: browser fallback"+(voiceDiagnostic?" · "+voiceDiagnostic:""));return;}catch{}
    }
    speaking=false;setStatus("Không phát được âm thanh. Bấm Replay để thử lại."+(voiceDiagnostic?" · "+voiceDiagnostic:""));controls();
  }
  async function turn(input){
    if(!active||!ai||mode!=="idle")return;
    const e=epoch;mode="busy";stopPlayback();controls();setStatus("Driver is thinking…");
    try{
      const data=await api({action:"turn",route:$("route").value,level:$("level").value,voice:$("voice").value,history:history.slice(-12),...input},e);
      if(!alive(e))return;
      $("transcript").textContent=data.transcript?"You: "+data.transcript:"";$("feedback").textContent=data.feedback||"";$("feedbackBox").hidden=!data.feedback;
      if(data.transcript)history.push({role:"user",text:data.transcript});else if(input.topic)history.push({role:"user",text:"Let's change the topic."});
      history.push({role:"model",text:data.reply});history=history.slice(-12);
      lastReply=data.reply;lastAudio=null;audioProvider="";voiceDiagnostic="";$("reply").textContent=lastReply;
      setStatus("Preparing voice…");
      try{const voice=await api({action:"voice",text:lastReply,voice:$("voice").value},e);if(!alive(e))return;lastAudio=voice.audio||null;audioProvider=voice.provider||"";voiceDiagnostic=typeof voice.diagnostic==="string"?voice.diagnostic.slice(0,80):"";if(!lastAudio&&!voiceDiagnostic)voiceDiagnostic="VOICE_NO_AUDIO";}catch(err){if(!alive(e))return;voiceDiagnostic=err?.name==="AbortError"?"VOICE_API_TIMEOUT":"VOICE_API_ERROR";}
      mode="idle";await playReply(e);
    }catch(err){if(alive(e)){mode="idle";setStatus(err.name==="AbortError"?"Hết thời gian chờ. Hãy thử lại.":err.message);controls();}}
  }
  async function startRecording(){
    if(mode!=="idle"||!ai||speaking)return;
    const e=epoch;mode="micpending";controls();setStatus("Đang xin quyền micro…");
    try{
      const a=await ensureAudio();if(!alive(e)||mode!=="micpending")return;
      if(!navigator.mediaDevices?.getUserMedia)throw Error("Micro cần HTTPS và trình duyệt hỗ trợ.");
      const st=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation:true,noiseSuppression:true},video:false});
      if(!alive(e)||mode!=="micpending"){st.getTracks().forEach(t=>t.stop());return;}
      stream=st;chunks=[];sampleCount=0;source=a.createMediaStreamSource(st);
      processor=a.createScriptProcessor(4096,1,1);mute=a.createGain();mute.gain.value=0;
      processor.onaudioprocess=ev=>{if(mode!=="recording"||!alive(e))return;const values=new Float32Array(ev.inputBuffer.getChannelData(0));chunks.push(values);sampleCount+=values.length;};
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
    void turn({audio:wav(data,rate)});
  }
  $("consent").addEventListener("change",()=>{$("start").disabled=!$("consent").checked||$("scenic").disabled;});
  $("start").onclick=async()=>{if(!$("consent").checked)return;const e=epoch;$("start").disabled=true;$("scenic").disabled=true;$("setupStatus").textContent="Đang kiểm tra tài khoản…";
    try{await ensureAudio();identity=await getRoadIdentity();if(!alive(e))return;if(!$("consent").checked)throw Error("Cần đồng ý trước khi dùng AI.");ai=true;showTrip();void turn({start:true});}
    catch(err){if(alive(e)){$("setupStatus").textContent=err.message;$("start").disabled=!$("consent").checked;$("scenic").disabled=false;}}};
  $("scenic").onclick=()=>{ai=false;showTrip();setStatus("Scenic mode · No microphone or AI requests");};
  $("mic").onclick=()=>mode==="recording"?stopRecording():void startRecording();
  $("topic").onclick=()=>void turn({topic:true});
  $("replay").onclick=()=>void playReply(epoch);
  $("subtitle").onclick=()=>{const hidden=!$("reply").hidden;$("reply").hidden=hidden;$("subtitle").setAttribute("aria-pressed",String(!hidden));};
  $("textForm").onsubmit=ev=>{ev.preventDefault();const text=$("text").value.trim();if(text&&mode==="idle"&&!speaking){$("text").value="";void turn({text});}};
  $("end").onclick=reset;
  controls();
}
export function closeRoad(){if(current){const c=current;current=null;c.dispose();}}
