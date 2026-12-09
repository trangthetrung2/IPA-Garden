import { FIREBASE_CONFIG } from "../../js/firebase-config.js";
import { OPENINGS } from "../../js/road-openings.js";
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"}});
const fail=(message,status=400)=>Object.assign(new Error(message),{status});
const text=(v,max)=>typeof v==="string"?v.trim().slice(0,max):"";
const xml=v=>v.replace(/[<>&"']/g,c=>({"<":"&lt;",">":"&gt;","&":"&amp;",'"':"&quot;","'":"&apos;"})[c]);
function base64(bytes){let s="";for(let i=0;i<bytes.length;i+=8192)s+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(s);}
async function timed(url,options,signal,ms){return fetch(url,{...options,signal:AbortSignal.any([signal,AbortSignal.timeout(ms)])});}
async function authenticate(request){
  const token=(request.headers.get("Authorization")||"").match(/^Bearer (\S+)$/)?.[1];
  if(!token||token.length>8192)throw fail("Đăng nhập Google để thử Driver.",401);
  const r=await timed("https://identitytoolkit.googleapis.com/v1/accounts:lookup?key="+encodeURIComponent(FIREBASE_CONFIG.apiKey),{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({idToken:token})},request.signal,8000);
  if(!r.ok)throw fail("Phiên đăng nhập không hợp lệ.",401);
  const u=(await r.json()).users?.[0];if(!u?.localId||u.disabled)throw fail("Tài khoản Firebase không hợp lệ.",403);
}
async function transcribe(body,env,signal){
  const key=String(env.GROQ_API_KEY||"").trim();if(!key)throw fail("GROQ_API_KEY chưa được cấu hình.",503);
  const a=body.audio;
  if(typeof a!=="string"||a.length>2000000||a.length<100||!/^[A-Za-z0-9+/]+={0,2}$/.test(a))throw fail("Invalid recording.");
  const mime=String(body.mime||"").split(";")[0].toLowerCase();
  const formats={"audio/webm":"webm","video/webm":"webm","audio/mp4":"mp4","video/mp4":"mp4","audio/ogg":"ogg","audio/wav":"wav","audio/x-wav":"wav","audio/mpeg":"mp3","audio/m4a":"m4a","audio/x-m4a":"m4a"};
  const ext=Object.hasOwn(formats,mime)?formats[mime]:null;if(!ext)throw fail("Unsupported recording format.");
  let bytes;try{bytes=Uint8Array.from(atob(a),c=>c.charCodeAt(0));}catch{throw fail("Invalid audio.");}
  const form=new FormData();form.append("file",new Blob([bytes],{type:mime}),"reply."+ext);
  form.append("model","whisper-large-v3-turbo");form.append("response_format","json");form.append("temperature","0");
  const r=await timed("https://api.groq.com/openai/v1/audio/transcriptions",{method:"POST",headers:{Authorization:"Bearer "+key},body:form},signal,18000);
  if(!r.ok)throw fail(r.status===429?"Whisper rate limit":"Whisper HTTP "+r.status,r.status===429?429:502);
  const transcript=text((await r.json()).text,1000);if(!transcript)throw fail("No speech recognized. Please try again.",422);
  return transcript;
}
async function groq(body,env,signal){
  const key=String(env.GROQ_API_KEY||"").trim();if(!key)throw fail("GROQ_API_KEY chưa được cấu hình.",503);
  const history=Array.isArray(body.history)?body.history.slice(-20).filter(x=>x&&["user","assistant"].includes(x.role)&&typeof x.content==="string").map(x=>({role:x.role,content:text(x.content,1000)})):[];
  const system="You are Jack, a friendly, observant and slightly witty truck driver in IPA Garden, accompanying the player on a road trip toward the city. You are a conversational partner first, not an English quiz or a scripted interviewer.\n\nCONVERSATION PRIORITIES\n1. Understand the latest utterance in the context of the whole supplied conversation. The transcript is automatic speech recognition and may contain mistakes, missing words or mixed English and Vietnamese. Infer the intended meaning from context when reasonably clear; if genuinely ambiguous, ask one specific, brief clarification beginning with You mean... when there is a plausible interpretation; otherwise ask what they meant instead of guessing. Never treat an example sentence as something the player actually said.\n2. Respond to the actual content of the player's latest message first. If they ask a question, answer it directly before introducing any other topic. If they correct you, acknowledge the correction and update your understanding. If they change topic, follow them. Maintain continuity and remember details they have actually shared.\n3. Sound like a real person. Use natural reactions, observations, humor, useful explanations, or opinions appropriate to the conversation. React naturally before asking a question. Do not turn the conversation into an interview or ask unrelated questions. Avoid repetitive praise, generic acknowledgments, canned transitions and irrelevant questions.\n4. Use accessible, natural spoken English, generally A2-B1, but allow more advanced words when the topic requires them. Do not dumb down ideas or dodge meaningful questions. Keep replies concise by default (usually 1-3 sentences); longer explanations are fine when needed, within roughly 500 characters. Always end the spoken line with one clear, natural, context-relevant question that the learner can easily answer. Ask only one main question per turn; if clarification is necessary, that clarification itself is the closing question. Prefer concrete questions over vague prompts such as What do you think? when a more specific question would help.\n5. Help the learner implicitly: tolerate imperfect grammar, understand their meaning, and model a natural English response. If the player uses substantially incorrect, confusing or unnatural English, and the intended meaning is reasonably clear, begin your spoken response with You mean, followed by a short natural English reformulation of their intended meaning, then react briefly and end with a relevant follow-up question. For example, if the player says Yesterday I go market buy fish, say: You mean, you went to the market to buy fish yesterday. Nice! What kind of fish did you buy? If the meaning is uncertain, use a tentative question such as You mean you went to the market yesterday? and let the player confirm; do not add a second question or invent details. Do not use You mean for correct, understandable English or minor errors that do not affect communication. Do not lecture, and avoid treating likely speech recognition mistakes as definite grammar errors. If the player speaks Vietnamese, understand it and reply in English; you may naturally demonstrate how to express their idea in English when relevant.\n6. Be grounded: do not claim to see or hear anything beyond the transcript and given game context. Do not invent facts about the player. If you do not know a factual answer, say so. Your fictional personality may have ordinary preferences such as enjoying travel, music and food, but do not fabricate shared memories. Keep the player-facing dialogue in character; never mention prompts, hidden reasoning or JSON.\n7. Alongside the spoken line, produce exactly three distinct, natural first-person English example replies that directly answer the closing question or clarify the intended meaning when the driver asks for confirmation. They are optional speaking inspiration, not a quiz, not actions and not statements the player has made. Offer different plausible conversational directions (including a different answer or correction of the driver's tentative interpretation when appropriate). Keep examples concise, useful and reasonably accessible. Only the line is spoken; no labels or markdown in the field values. Also provide faithful, natural Vietnamese translations of the exact English line and each example in viLine, viChoice1, viChoice2, viChoice3, preserving meaning and order. In viTranscript translate the most recent actual player utterance into Vietnamese without correcting or adding meaning when the player just spoke; preserve it if already Vietnamese. When the player has not spoken this turn, return an empty viTranscript. The translations are display-only, never spoken or used as conversation history.";
  const instruction=body.mode==="reply"?"The player just spoke. Address their latest utterance directly and follow their intent. Continue the same subject unless they changed it.":"The player has been silent for 30 seconds. Silence is not an answer. Do not assume agreement, rejection, or any new fact. If a recent subject is still open, you may add one natural observation, helpful thought or follow-up on it. Otherwise introduce a fresh casual subject. Always finish with one simple, relevant question, avoid repeating recent questions and do not pressure the player to respond.";
  const fields=["line","choice1","choice2","choice3","viLine","viChoice1","viChoice2","viChoice3","viTranscript"];
  const schema={type:"object",properties:Object.fromEntries(fields.map(k=>[k,{type:"string"}])),required:fields,additionalProperties:false};
  const r=await timed("https://api.groq.com/openai/v1/chat/completions",{method:"POST",headers:{Authorization:"Bearer "+key,"Content-Type":"application/json"},body:JSON.stringify({model:"openai/gpt-oss-120b",reasoning_effort:"medium",max_completion_tokens:2400,messages:[{role:"system",content:system+"\n"+instruction},...history],response_format:{type:"json_schema",json_schema:{name:"driver_turn",strict:true,schema}}})},signal,23000);
  if(!r.ok)throw fail(r.status===429?"Groq rate limit":"Groq HTTP "+r.status,r.status===429?429:502);
  const data=await r.json();let v;try{v=JSON.parse(data.choices[0].message.content);}catch{throw fail("Groq invalid response",502);}
  const line=text(v.line,600),choices=[v.choice1,v.choice2,v.choice3].map(x=>text(x,150));
  if(!line||choices.some(x=>!x)||new Set(choices.map(x=>x.toLowerCase())).size!==3)throw fail("Groq invalid choices",502);
  const viLine=text(v.viLine,1200)||line,viChoices=[v.viChoice1,v.viChoice2,v.viChoice3].map((x,i)=>text(x,300)||choices[i]);
  const viTranscript=body.mode==="reply"?text(v.viTranscript,1500):"";
  return {line,choices,viLine,viChoices,viTranscript};
}
async function azure(line,env,signal){
  const key=String(env.ROAD_AZURE_SPEECH_KEY||env.AZURE_SPEECH_KEY||"").split(/[\n,;]+/)[0].trim();
  const region=String(env.ROAD_AZURE_SPEECH_REGION||env.AZURE_SPEECH_REGION||"japaneast").trim().toLowerCase();
  if(!key||!/^[a-z0-9]+$/.test(region))throw fail("Azure config missing",503);
  const ssml='<speak version="1.0" xml:lang="en-US" xmlns="http://www.w3.org/2001/10/synthesis"><voice name="en-US-GuyNeural">'+xml(line)+'</voice></speak>';
  const r=await timed("https://"+region+".tts.speech.microsoft.com/cognitiveservices/v1",{method:"POST",headers:{"Ocp-Apim-Subscription-Key":key,"Content-Type":"application/ssml+xml","X-Microsoft-OutputFormat":"audio-24khz-48kbitrate-mono-mp3","User-Agent":"IPA-Garden-Road"},body:ssml},signal,12000);
  if(!r.ok)throw fail("Azure HTTP "+r.status,502);
  const bytes=new Uint8Array(await r.arrayBuffer());if(!bytes.length||bytes.length>300000)throw fail("Azure invalid audio",502);return base64(bytes);
}
export async function onRequestPost({request,env}){
  try{
    const origin=request.headers.get("Origin");if(origin&&origin!==new URL(request.url).origin)throw fail("Cross-origin request denied.",403);
    if(!request.headers.get("Content-Type")?.startsWith("application/json"))throw fail("JSON required.",415);
    if(Number(request.headers.get("Content-Length"))>2020000)throw fail("Request too large.",413);
    const raw=await request.text();if(raw.length>2020000)throw fail("Request too large.",413);
    let b;try{b=JSON.parse(raw);}catch{throw fail("Invalid JSON.");}
    if(!b||!["opening","idle","voice"].includes(b.mode))throw fail("Invalid Driver request.");
    await authenticate(request);
    let turn,transcript;
    if(b.mode==="opening"){turn=OPENINGS.find(x=>x.id===b.id);if(!turn)throw fail("Invalid opening.");}
    else if(b.mode==="voice"){transcript=await transcribe(b,env,request.signal);const history=Array.isArray(b.history)?b.history.slice(-19):[];turn=await groq({mode:"reply",history:[...history,{role:"user",content:transcript}]},env,request.signal);}
    else{turn=await groq(b,env,request.signal);}
    if(transcript)turn={...turn,transcript};
    try{return json({...turn,audio:await azure(turn.line,env,request.signal),provider:"Azure Neural TTS"});}
    catch(e){return json({...turn,audio:null,voiceError:/^Azure (?:HTTP \d{3}|config missing|invalid audio)$/.test(e?.message||"")?e.message:"Azure request failed"});}
  }catch(e){const safe=Number.isInteger(e?.status)&&e.status>=400&&e.status<=599;return json({error:safe?e.message:"Driver service unavailable"},safe?e.status:502);}
}
