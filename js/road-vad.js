// Silero inference runs on-device. Only completed speech is sent to the server.
const VAD_BASE="https://cdn.jsdelivr.net/npm/@ricky0123/vad-web@0.0.31/dist/";
const ORT_BASE="https://cdn.jsdelivr.net/npm/onnxruntime-web@1.22.0/dist/";
let loading=null;
function script(src,ready){
  if(ready())return Promise.resolve();
  return new Promise((resolve,reject)=>{
    const el=document.createElement("script");el.src=src;el.async=true;el.crossOrigin="anonymous";
    let timer=setTimeout(()=>{el.remove();reject(Error("VAD download timed out"));},25000);
    el.onload=()=>{clearTimeout(timer);ready()?resolve():reject(Error("VAD library missing"));};
    el.onerror=()=>{clearTimeout(timer);el.remove();reject(Error("VAD download failed"));};
    document.head.append(el);
  });
}
async function library(){
  if(!loading)loading=(async()=>{
    await script(ORT_BASE+"ort.wasm.min.js",()=>!!window.ort);
    await script(VAD_BASE+"bundle.min.js",()=>!!window.vad?.MicVAD);
    return window.vad;
  })().catch(e=>{loading=null;throw e;});
  return loading;
}
export async function createRoadVAD(stream,context,onFrame,isCurrent){
  const lib=await library();if(!isCurrent())throw Error("Microphone closed");
  let instance;
  try{
    instance=await lib.MicVAD.new({
      model:"v5",startOnLoad:false,audioContext:context,
      baseAssetPath:VAD_BASE,onnxWASMBasePath:ORT_BASE,
      getStream:async()=>{if(!isCurrent())throw Error("Microphone closed");return stream;},
      pauseStream:async()=>{},resumeStream:async()=>stream,
      positiveSpeechThreshold:0.5,negativeSpeechThreshold:0.35,
      minSpeechMs:250,preSpeechPadMs:500,redemptionMs:2000,
      submitUserSpeechOnPause:false,
      ortConfig:ort=>{ort.env.wasm.numThreads=1;ort.env.logLevel="error";},
      onFrameProcessed:(p,frame)=>{if(isCurrent())onFrame(p.isSpeech,frame);},
      onSpeechEnd:()=>{},onVADMisfire:()=>{}
    });
    if(!isCurrent())throw Error("Microphone closed");
    await instance.start();
    if(!isCurrent())throw Error("Microphone closed");
    return instance;
  }catch(e){if(instance)try{await instance.destroy();}catch{}throw e;}
}
export function wavBase64(frames){
  const count=frames.reduce((n,f)=>n+f.length,0);
  const buf=new ArrayBuffer(44+count*2),d=new DataView(buf);
  const tag=(at,s)=>{for(let i=0;i<s.length;i++)d.setUint8(at+i,s.charCodeAt(i));};
  tag(0,"RIFF");d.setUint32(4,36+count*2,true);tag(8,"WAVE");tag(12,"fmt ");
  d.setUint32(16,16,true);d.setUint16(20,1,true);d.setUint16(22,1,true);
  d.setUint32(24,16000,true);d.setUint32(28,32000,true);d.setUint16(32,2,true);d.setUint16(34,16,true);
  tag(36,"data");d.setUint32(40,count*2,true);
  let at=44;for(const f of frames)for(const x of f){const v=Math.max(-1,Math.min(1,x));d.setInt16(at,v<0?v*32768:v*32767,true);at+=2;}
  const bytes=new Uint8Array(buf);let s="";for(let i=0;i<bytes.length;i+=8192)s+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(s);
}
// 16 kHz sample counts, independent of wall-clock jitter or device frame rate.
export function createSegmenter(onStart,onEnd){
  const PAD=8000,MIN=4000,SILENCE=32000,MAX=400000;
  let ring=[],ringN=0,candidate=0,gap=0,frames=null,total=0,silent=0;
  function reset(){ring=[];ringN=0;candidate=0;gap=0;frames=null;total=0;silent=0;}
  function push(p,input){
    const f=new Float32Array(input),n=f.length;if(!n)return;
    if(!frames){
      ring.push(f);ringN+=n;
      while(ring.length>1&&ringN-ring[0].length>=PAD)ringN-=ring.shift().length;
      if(p>=0.5){candidate+=n;gap=0;}
      else if(p<0.35){gap+=n;if(gap>=2400){candidate=0;gap=0;}}
      if(candidate>=MIN){frames=ring;total=ringN;ring=[];ringN=0;silent=0;onStart();}
      return;
    }
    frames.push(f);total+=n;
    if(p>=0.5)silent=0;
    else if(p<0.35)silent+=n;
    if(silent>=SILENCE||total>=MAX){
      const completed=frames;
      // Preserve about 200ms of trailing silence; avoid uploading two silent seconds.
      if(silent>=SILENCE){let trim=silent-3200;while(trim>0&&completed.length){const last=completed.at(-1);if(last.length<=trim){trim-=last.length;completed.pop();}else{completed[completed.length-1]=last.slice(0,last.length-trim);trim=0;}}}
      reset();onEnd(completed);
    }
  }
  return {push,reset};
}
