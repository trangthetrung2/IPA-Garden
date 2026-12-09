import { OPENINGS } from "./road-openings.js";
const INTERVAL=30000, CACHE="ipa-road-opening-v1";
export function createDriver(slot,getIdentity){
  slot.innerHTML='<section class="road-driver"><strong>Driver</strong><p class="road-driver-line" aria-live="polite"></p><div class="road-driver-choices"></div><p class="road-driver-status" role="status"></p><button class="road-driver-replay" type="button" hidden>🔊 Listen</button><audio preload="none" playsinline hidden></audio></section>';
  const line=slot.querySelector(".road-driver-line"), choices=slot.querySelector(".road-driver-choices"), status=slot.querySelector(".road-driver-status"), replay=slot.querySelector(".road-driver-replay"), media=slot.querySelector("audio");
  let active=true,started=false,busy=false,serial=0,timer=0,request=null,history=[],ctx=null,node=null,url=null,audio=null,playSerial=0;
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
  function schedule(){clearTimeout(timer);if(active&&!document.hidden)timer=setTimeout(()=>void turn(null),INTERVAL);}
  function append(role,content){history.push({role,content});history=history.slice(-8);}
  function resetRequest(){++serial;request?.abort();request=null;busy=false;stopSound();audio=null;replay.hidden=true;}
  function render(data,id){
    append("assistant",data.line);line.textContent=data.line;choices.replaceChildren();
    for(const choice of data.choices){
      const btn=document.createElement("button");btn.type="button";btn.textContent=choice;
      btn.onclick=()=>{unlock();if(active&&!document.hidden&&id===serial&&!busy)void turn(choice);};choices.append(btn);
    }
    status.textContent="";
  }
  async function call(body,id){
    const ac=new AbortController();request=ac;const timeout=setTimeout(()=>ac.abort(),35000);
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
  async function turn(selected){
    if(!active||busy||document.hidden)return;
    clearTimeout(timer);resetRequest();const id=serial;busy=true;choices.replaceChildren();
    if(selected!==null)append("user",selected);
    status.textContent="Driver is thinking…";
    try{
      const data=await call({mode:selected===null?"idle":"reply",history},id);
      if(!active||id!==serial||document.hidden)return;
      if(typeof data.line!=="string"||!Array.isArray(data.choices)||data.choices.length!==3||data.choices.some(x=>typeof x!=="string"))throw Error("Invalid Driver response");
      render(data,id);useAudio(data,id);
    }catch(err){if(active&&id===serial&&!document.hidden)status.textContent=err.name==="AbortError"?"Driver timed out.":String(err.message||"Driver unavailable");}
    finally{if(active&&id===serial){busy=false;schedule();}}
  }
  function visibility(){
    if(document.hidden){clearTimeout(timer);resetRequest();choices.replaceChildren();status.textContent="";}
    else if(active)schedule();
  }
  replay.onclick=()=>{unlock();void speak();};
  return {
    start(){if(!active||started)return;started=true;unlock();slot.addEventListener("pointerdown",unlock);slot.addEventListener("keydown",unlock);document.addEventListener("visibilitychange",visibility);void opening();},
    dispose(){if(!active)return;active=false;clearTimeout(timer);resetRequest();document.removeEventListener("visibilitychange",visibility);slot.removeEventListener("pointerdown",unlock);slot.removeEventListener("keydown",unlock);if(ctx&&ctx.state!=="closed")void ctx.close().catch(()=>{});slot.replaceChildren();}
  };
}
