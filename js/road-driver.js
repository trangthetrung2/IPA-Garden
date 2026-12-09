import { OPENINGS } from "./road-openings.js";
import { createRoadVAD,createSegmenter,wavBase64 } from "./road-vad.js";
const INTERVAL=30000,CACHE="ipa-road-opening-v1";
export function createDriver(slot,getIdentity){
  slot.innerHTML='<section class="road-driver"><div class="road-dialogue" aria-live="polite"></div><div class="road-example-head"><span class="road-example-label">Example</span><button class="road-language" type="button" aria-pressed="false">VI</button><button class="road-example-change" type="button">Change</button></div><div class="road-example"></div><button class="road-driver-mic" type="button" aria-pressed="true">🎙 Live microphone: on</button><p class="road-mic-state" role="status"></p><p class="road-driver-status" role="status"></p><button class="road-driver-replay" type="button" hidden>🔊 Listen</button><audio preload="none" playsinline hidden></audio></section>';
  const $=s=>slot.querySelector(s),dialogue=$(".road-dialogue"),example=$(".road-example"),language=$(".road-language"),change=$(".road-example-change"),status=$(".road-driver-status"),mic=$(".road-driver-mic"),micState=$(".road-mic-state"),replay=$(".road-driver-replay"),media=$("audio");
  let active=true,started=false,phase="thinking",serial=0,timer=0,request=null,history=[],ctx=null,node=null,url=null,audio=null,playSerial=0,playTimer=0,gateTimer=0;
  let wanted=true,micStream=null,vad=null,micPending=false,micGeneration=0,micError="",gate=false,canListen=false,previousSession=null,sessionChanged=false;
  let currentTurn=null,exampleIndex=0,showVI=false,visibleHistory=[];
  const segment=createSegmenter(()=>{
    if(!active||!gate||phase!=="waiting")return;
    clearTimeout(timer);phase="recording";updateMic();
  },frames=>{
    if(!active||!gate||phase!=="recording")return;
    closeGate();phase="thinking";updateMic();void turn({audio:wavBase64(frames),mime:"audio/wav"});
  });
  function unlock(){
    if(!active)return;
    try{const Audio=window.AudioContext||window.webkitAudioContext;if(Audio&&(!ctx||ctx.state==="closed"))ctx=new Audio();if(ctx&&ctx.state!=="running")void ctx.resume().catch(()=>{});}catch{}
  }
  function audioSession(type){try{if(navigator.audioSession){if(!sessionChanged){previousSession=navigator.audioSession.type;sessionChanged=true;}navigator.audioSession.type=type;}}catch{}}
  function restoreSession(){if(sessionChanged)try{navigator.audioSession.type=previousSession||"auto";}catch{}sessionChanged=false;}
  function updateMic(){
    mic.setAttribute("aria-pressed",String(wanted));mic.textContent=wanted?"🎙 Live microphone: on":"🎙 Live microphone: off";
    let s=micError||(!wanted?"Microphone off":micPending?"Opening microphone / loading VAD…":phase==="speaking"?"Driver is speaking…":phase==="recording"?"You are speaking…":phase==="thinking"?"Driver is thinking…":gate?"Listening…":vad?"Waiting for audio…":"Microphone unavailable");
    micState.textContent=s;micState.dataset.state=gate?(phase==="recording"?"recording":"listening"):"idle";
  }
  function closeGate(){
    clearTimeout(gateTimer);gate=false;segment.reset();
    if(micStream)for(const t of micStream.getAudioTracks())t.enabled=false;
  }
  function armGate(){
    closeGate();
    if(!active||!wanted||!vad||!micStream||!canListen||phase!=="waiting"||document.hidden){updateMic();return;}
    gateTimer=setTimeout(()=>{
      if(!active||!wanted||!vad||!micStream||!canListen||phase!=="waiting"||document.hidden)return;
      segment.reset();gate=true;for(const t of micStream.getAudioTracks())t.enabled=true;updateMic();
    },200);updateMic();
  }
  function releaseMic(){
    ++micGeneration;micPending=false;closeGate();
    const old=vad;vad=null;if(old)void Promise.resolve().then(()=>old.destroy()).catch(()=>{});
    if(micStream){micStream.getTracks().forEach(t=>t.stop());micStream=null;}
    restoreSession();updateMic();
  }
  async function openMic(){
    if(!active||!wanted||micPending||micStream||document.hidden)return;
    micPending=true;micError="";const gen=++micGeneration;unlock();updateMic();
    const valid=()=>active&&wanted&&gen===micGeneration&&!document.hidden;
    try{
      if(!navigator.mediaDevices?.getUserMedia||!ctx)throw Error("Microphone is not supported.");
      audioSession("play-and-record");
      const stream=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation:true,noiseSuppression:true,autoGainControl:true},video:false});
      if(!valid()){stream.getTracks().forEach(t=>t.stop());return;}
      micStream=stream;for(const t of stream.getAudioTracks()){t.enabled=false;t.onended=()=>{if(valid()){releaseMic();wanted=false;micError="Microphone disconnected. Tap to retry.";if(phase==="recording"){phase="waiting";schedule();}updateMic();}};}
      const engine=await createRoadVAD(stream,ctx,(prob,frame)=>{if(gate&&(phase==="waiting"||phase==="recording"))segment.push(prob,frame);},valid);
      if(!valid()){try{await engine.destroy();}catch{}return;}
      vad=engine;micPending=false;armGate();updateMic();
    }catch(e){
      if(!valid())return;
      releaseMic();wanted=false;micError=e.name==="NotAllowedError"?"Microphone permission denied. Tap to retry.":"Live microphone unavailable: "+(e.message||"VAD error");updateMic();
    }
  }
  function schedule(){
    clearTimeout(timer);
    if(active&&!document.hidden&&phase==="waiting")timer=setTimeout(()=>{if(phase==="waiting")void turn(null);},INTERVAL);
  }
  function wait(allow=true){
    if(!active||document.hidden)return;
    phase="waiting";canListen=allow;armGate();schedule();updateMic();
  }
  function stopSound(){
    ++playSerial;clearTimeout(playTimer);
    if(node){node.onended=null;try{node.stop();}catch{}try{node.disconnect();}catch{}node=null;}
    media.onended=null;media.onerror=null;media.pause();media.removeAttribute("src");media.load();
    if(url){URL.revokeObjectURL(url);url=null;}
  }
  async function speak(){
    if(!active||document.hidden||!audio)return;
    clearTimeout(timer);closeGate();canListen=false;phase="speaking";stopSound();const seq=playSerial;replay.hidden=true;updateMic();
    const valid=()=>active&&seq===playSerial&&!document.hidden;
    function finish(ok){if(!valid())return;stopSound();replay.hidden=ok;if(!ok)status.textContent="Audio blocked. Tap Listen to retry.";wait(ok);}
    playTimer=setTimeout(()=>finish(false),60000);
    try{
      const bytes=Uint8Array.from(atob(audio),c=>c.charCodeAt(0));
      if(ctx?.state==="running"){
        try{
          const buffer=await ctx.decodeAudioData(bytes.buffer.slice(0));
          if(!valid())return;
          if(ctx.state==="running"){node=ctx.createBufferSource();node.buffer=buffer;node.connect(ctx.destination);node.onended=()=>finish(true);node.start();return;}
        }catch{}
      }
      if(!valid())return;
      url=URL.createObjectURL(new Blob([bytes],{type:"audio/mpeg"}));media.src=url;media.onended=()=>finish(true);media.onerror=()=>finish(false);await media.play();
    }catch{finish(false);}
  }
  function append(role,content){history.push({role,content});history=history.slice(-20);}
  function resetRequest(){++serial;request?.abort();request=null;stopSound();audio=null;replay.hidden=true;}
  function addVisible(role,en,vi){
    visibleHistory.push({role,en,vi:typeof vi==="string"&&vi.trim()?vi:en});
    visibleHistory=visibleHistory.slice(-2);
  }
  function paint(){
    dialogue.replaceChildren();
    for(const item of visibleHistory){
      const row=document.createElement("div");row.className="road-dialogue-entry road-dialogue-"+item.role;
      const label=document.createElement("strong");label.textContent=item.role==="user"?"You":"Driver";
      const body=document.createElement("p");body.className="road-driver-line";body.textContent=showVI?item.vi:item.en;
      row.append(label,body);dialogue.append(row);
    }
    example.textContent=currentTurn?(showVI?currentTurn.viChoices:currentTurn.choices)[exampleIndex]||"":"";
    language.textContent=showVI?"EN":"VI";language.setAttribute("aria-pressed",String(showVI));
    language.disabled=!currentTurn;change.disabled=!currentTurn;
    change.setAttribute("aria-label","Change example ("+(exampleIndex+1)+" of 3)");
  }
  function render(data){
    append("assistant",data.line);
    if(typeof data.transcript==="string"&&data.transcript.trim())addVisible("user",data.transcript,data.viTranscript);
    addVisible("assistant",data.line,data.viLine);
    currentTurn={choices:data.choices,viChoices:Array.isArray(data.viChoices)&&data.viChoices.length===3?data.viChoices:data.choices};
    exampleIndex=0;showVI=false;paint();status.textContent="";
  }
  language.onclick=()=>{if(currentTurn){showVI=!showVI;paint();}};
  change.onclick=()=>{if(currentTurn){exampleIndex=(exampleIndex+1)%3;paint();}};
  paint();
  async function call(body,id){
    const ac=new AbortController();request=ac;const timeout=setTimeout(()=>ac.abort(),75000);
    try{
      const identity=await getIdentity();if(!active||id!==serial)throw Error("Journey ended");
      const res=await fetch("./api/road",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+identity.token},body:JSON.stringify(body),signal:ac.signal});
      const data=await res.json();if(!res.ok)throw Error(data.error||("HTTP "+res.status));return data;
    }finally{clearTimeout(timeout);if(request===ac)request=null;}
  }
  function useAudio(data,id){
    if(!active||id!==serial||document.hidden)return;
    audio=typeof data.audio==="string"&&data.audio?data.audio:null;
    if(audio)void speak();else{status.textContent=data.voiceError||"Azure audio unavailable";wait(false);}
  }
  async function opening(){
    closeGate();phase="thinking";updateMic();
    const item=OPENINGS[Math.floor(Math.random()*OPENINGS.length)],id=++serial;
    render(item);
    const key=new URL("./__road_opening_cache__/"+encodeURIComponent("jack:"+item.id),document.baseURI).href;
    let cache=null,cached=null;
    try{if("caches"in window){cache=await caches.open(CACHE);const res=await cache.match(key);if(res)cached=await res.json();}}catch{}
    if(!active||id!==serial||document.hidden)return;
    if(cached?.provider==="Azure Neural TTS"&&typeof cached.audio==="string"&&cached.audio.length>0&&cached.audio.length<=400000){useAudio(cached,id);return;}
    try{
      const data=await call({mode:"opening",id:item.id},id);
      if(data.audio&&cache)try{void cache.put(key,new Response(JSON.stringify({audio:data.audio,provider:"Azure Neural TTS"}),{headers:{"Content-Type":"application/json"}})).catch(()=>{});}catch{}
      useAudio(data,id);
    }catch(e){if(active&&id===serial&&!document.hidden){status.textContent=e.message||"Azure audio unavailable";wait(false);}}
  }
  async function turn(voice){
    if(!active||document.hidden||(!voice&&phase!=="waiting")||(voice&&phase!=="thinking"))return;
    clearTimeout(timer);closeGate();canListen=false;resetRequest();const id=serial;phase="thinking";updateMic();
    status.textContent=voice?"Recognizing speech…":"Driver is thinking…";
    try{
      const data=await call(voice?{mode:"voice",history,...voice}:{mode:"idle",history},id);
      if(!active||id!==serial||document.hidden)return;
      if(typeof data.line!=="string"||!Array.isArray(data.choices)||data.choices.length!==3||data.choices.some(x=>typeof x!=="string"))throw Error("Invalid Driver response");
      if(voice){if(typeof data.transcript!=="string"||!data.transcript.trim())throw Error("No speech recognized.");append("user",data.transcript);}
      render(data);useAudio(data,id);
    }catch(e){if(active&&id===serial&&!document.hidden){status.textContent=e.name==="AbortError"?"Driver timed out.":String(e.message||"Driver unavailable");wait(true);}}
  }
  function visibility(){
    if(document.hidden){clearTimeout(timer);closeGate();releaseMic();resetRequest();phase="waiting";canListen=false;status.textContent="";}
    else if(active){unlock();if(wanted)void openMic();wait(true);}
  }
  mic.onclick=()=>{
    unlock();
    if(wanted){wanted=false;micError="";releaseMic();if(phase==="recording")wait(true);}
    else{wanted=true;micError="";void openMic();}
    updateMic();
  };
  replay.onclick=()=>{if(phase!=="waiting")return;unlock();void speak();};
  return {
    start(){if(!active||started)return;started=true;unlock();slot.addEventListener("pointerdown",unlock);slot.addEventListener("keydown",unlock);document.addEventListener("visibilitychange",visibility);void opening();void openMic();},
    dispose(){if(!active)return;active=false;clearTimeout(timer);closeGate();releaseMic();resetRequest();document.removeEventListener("visibilitychange",visibility);slot.removeEventListener("pointerdown",unlock);slot.removeEventListener("keydown",unlock);if(ctx&&ctx.state!=="closed")void ctx.close().catch(()=>{});slot.replaceChildren();}
  };
}
