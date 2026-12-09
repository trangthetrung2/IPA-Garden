import { OPENINGS } from "./road-openings.js";
const INTERVAL=30000, CACHE="ipa-road-opening-v1";
export function createDriver(slot,getIdentity){
  slot.innerHTML='<section class="road-driver"><strong>Driver</strong><p class="road-driver-line" aria-live="polite"></p><div class="road-driver-choices"></div><p class="road-driver-heard" aria-live="polite"></p><button class="road-driver-mic" type="button">🎙 Tap to speak</button><p class="road-driver-status" role="status"></p><button class="road-driver-replay" type="button" hidden>🔊 Listen</button><audio preload="none" playsinline hidden></audio></section>';
  const line=slot.querySelector(".road-driver-line"), choices=slot.querySelector(".road-driver-choices"), status=slot.querySelector(".road-driver-status"), replay=slot.querySelector(".road-driver-replay"), media=slot.querySelector("audio");
  let active=true,started=false,busy=false,serial=0,timer=0,request=null,history=[],ctx=null,node=null,url=null,audio=null,playSerial=0;
  const mic=slot.querySelector(".road-driver-mic"),heard=slot.querySelector(".road-driver-heard");
  let recording=null,micStream=null,micPending=false,recordTimer=0;
  function micUI(){mic.disabled=busy||micPending;mic.textContent=recording?"⏹ Tap to stop":micPending?"Opening microphone…":"🎙 Tap to speak";}
  function releaseMic(){
    clearTimeout(recordTimer);
    const r=recording;recording=null;micPending=false;
    if(r){r.onstop=null;r.ondataavailable=null;r.onerror=null;try{if(r.state!=="inactive")r.stop();}catch{}}
    if(micStream){micStream.getTracks().forEach(t=>t.stop());micStream=null;}
    micUI();
  }
  function encode(bytes){let s="";for(let i=0;i<bytes.length;i+=8192)s+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(s);}
  async function startMic(){
    if(!active||busy||micPending||recording||document.hidden)return;
    unlock();clearTimeout(timer);resetRequest();micPending=true;micUI();const id=serial;
    try{
      if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder)throw Error("Microphone is not supported on this browser.");
      const stream=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation:true,noiseSuppression:true},video:false});
      if(!active||id!==serial||document.hidden){stream.getTracks().forEach(t=>t.stop());return;}
      micStream=stream;
      const types=["audio/webm;codecs=opus","audio/mp4","audio/ogg;codecs=opus","audio/webm"];
      const mime=types.find(t=>MediaRecorder.isTypeSupported(t));
      const r=new MediaRecorder(stream,mime?{mimeType:mime,audioBitsPerSecond:64000}:undefined);
      const chunks=[];recording=r;micPending=false;
      r.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};
      r.onerror=()=>{if(active&&id===serial){releaseMic();status.textContent="Recording failed. Try again.";schedule();}};
      r.onstop=async()=>{
        if(!active||id!==serial||document.hidden)return;
        const blob=new Blob(chunks,{type:r.mimeType||chunks[0]?.type||mime||"audio/webm"});
        releaseMic();busy=true;micUI();status.textContent="Processing audio…";
        try{
          if(blob.size<100||blob.size>1500000)throw Error("Recording is empty or too large.");
          const bytes=new Uint8Array(await blob.arrayBuffer());
          if(!active||id!==serial||document.hidden)return;
          busy=false;void turn({audio:encode(bytes),mime:blob.type});
        }catch(e){if(active&&id===serial){busy=false;micUI();status.textContent=e.message;schedule();}}
      };
      r.start();micUI();status.textContent="Listening…";heard.textContent="";
      recordTimer=setTimeout(()=>{if(recording===r&&r.state==="recording"){mic.disabled=true;r.stop();}},25000);
    }catch(e){if(active&&id===serial){releaseMic();status.textContent=e.name==="NotAllowedError"?"Microphone permission denied.":e.message;schedule();}}
  }
  mic.onclick=()=>{if(recording){if(recording.state==="recording"){clearTimeout(recordTimer);mic.disabled=true;recording.stop();}}else void startMic();};
  function unlock(){
    if(!active)return;
    try{const Audio=window.AudioContext||window.webkitAudioContext;if(Audio&&(!ctx||ctx.state==="closed"))ctx=new Audio();if(ctx&&ctx.state!=="running")void ctx.resume().catch(()=>{});}catch{}
  }
  function stopSound(){
    ++playSerial;
    if(node){try{node.stop();}catch{}try{node.disconnect();}catch{}node=null;}
    media.pause();media.removeAttribute("src");media.load();
    if(url){URL.revokeObjectURL(url);url=null;}
  }
  async function speak(){
    if(!active||document.hidden||!audio)return;
    stopSound();const seq=playSerial;replay.hidden=true;
    const valid=()=>active&&seq===playSerial&&!document.hidden;
    try{
      const bytes=Uint8Array.from(atob(audio),c=>c.charCodeAt(0));
      if(ctx?.state==="running"){
        try{const buffer=await ctx.decodeAudioData(bytes.buffer.slice(0));if(!valid())return;if(ctx.state==="running"){node=ctx.createBufferSource();node.buffer=buffer;node.connect(ctx.destination);node.start();return;}}catch{}
      }
      if(!valid())return;
      url=URL.createObjectURL(new Blob([bytes],{type:"audio/mpeg"}));media.src=url;await media.play();
    }catch{if(valid())replay.hidden=false;}
  }
  function schedule(){clearTimeout(timer);if(active&&!document.hidden&&!recording&&!micPending&&!busy)timer=setTimeout(()=>void turn(null),INTERVAL);}
  function append(role,content){history.push({role,content});history=history.slice(-8);}
  function resetRequest(){++serial;request?.abort();request=null;busy=false;stopSound();audio=null;replay.hidden=true;}
  function render(data,id){
    append("assistant",data.line);line.textContent=data.line;choices.replaceChildren();
    const title=document.createElement("span");title.className="road-example-label";title.textContent="Examples";choices.append(title);
    for(const choice of data.choices){
      const example=document.createElement("div");example.className="road-example";example.textContent=choice;choices.append(example);
    }
    status.textContent="";
  }
  async function call(body,id){
    const ac=new AbortController();request=ac;const timeout=setTimeout(()=>ac.abort(),55000);
    try{
      const identity=await getIdentity();if(!active||id!==serial)throw Error("Journey ended");
      const res=await fetch("./api/road",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+identity.token},body:JSON.stringify(body),signal:ac.signal});
      const data=await res.json();if(!res.ok)throw Error(data.error||("HTTP "+res.status));return data;
    }finally{clearTimeout(timeout);if(request===ac)request=null;}
  }
  function useAudio(data,id){
    if(!active||id!==serial||document.hidden)return;
    audio=typeof data.audio==="string"?data.audio:null;
    if(audio)void speak();else status.textContent=data.voiceError||"Azure audio unavailable";
  }
  async function opening(){
    const item=OPENINGS[Math.floor(Math.random()*OPENINGS.length)],id=++serial;
    render(item,id);schedule();
    const key=new URL("./__road_opening_cache__/"+encodeURIComponent("jack:"+item.id),document.baseURI).href;
    let cache=null,cached=null;
    try{if("caches"in window){cache=await caches.open(CACHE);const res=await cache.match(key);if(res)cached=await res.json();}}catch{}
    if(!active||id!==serial||document.hidden)return;
    if(cached?.provider==="Azure Neural TTS"&&typeof cached.audio==="string"&&cached.audio.length>0&&cached.audio.length<=400000){useAudio(cached,id);return;}
    try{
      const data=await call({mode:"opening",id:item.id},id);
      if(data.audio&&cache){try{void cache.put(key,new Response(JSON.stringify({audio:data.audio,provider:"Azure Neural TTS"}),{headers:{"Content-Type":"application/json"}})).catch(()=>{});}catch{}}
      useAudio(data,id);
    }catch(err){if(active&&id===serial&&!document.hidden)status.textContent=String(err.message||"Azure audio unavailable");}
  }
  async function turn(voice){
    if(!active||busy||recording||micPending||document.hidden)return;
    clearTimeout(timer);resetRequest();const id=serial;busy=true;micUI();
    status.textContent=voice?"Driver is listening…":"Driver is thinking…";
    try{
      const data=await call(voice?{mode:"voice",history,...voice}:{mode:"idle",history},id);
      if(!active||id!==serial||document.hidden)return;
      if(typeof data.line!=="string"||!Array.isArray(data.choices)||data.choices.length!==3||data.choices.some(x=>typeof x!=="string"))throw Error("Invalid Driver response");
      if(voice){if(typeof data.transcript!=="string"||!data.transcript.trim())throw Error("No speech recognized.");append("user",data.transcript);heard.textContent="You: "+data.transcript;}else heard.textContent="";
      render(data,id);useAudio(data,id);
    }catch(err){if(active&&id===serial&&!document.hidden)status.textContent=err.name==="AbortError"?"Driver timed out.":String(err.message||"Driver unavailable");}
    finally{if(active&&id===serial){busy=false;micUI();schedule();}}
  }
  function visibility(){
    if(document.hidden){clearTimeout(timer);releaseMic();resetRequest();micUI();status.textContent="";}
    else if(active)schedule();
  }
  replay.onclick=()=>{unlock();void speak();};
  return {
    start(){if(!active||started)return;started=true;unlock();slot.addEventListener("pointerdown",unlock);slot.addEventListener("keydown",unlock);document.addEventListener("visibilitychange",visibility);void opening();},
    dispose(){if(!active)return;active=false;clearTimeout(timer);releaseMic();resetRequest();document.removeEventListener("visibilitychange",visibility);slot.removeEventListener("pointerdown",unlock);slot.removeEventListener("keydown",unlock);if(ctx&&ctx.state!=="closed")void ctx.close().catch(()=>{});slot.replaceChildren();}
  };
}
