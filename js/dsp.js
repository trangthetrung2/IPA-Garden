// IPA Garden: experimental local acoustic feedback, not a pronunciation score.
// Reference: Hillenbrand, Getty, Clark & Wheeler (1995), JASA 97, 3099–3111.
// DOI https://doi.org/10.1121/1.411872
// Raw data documentation and archive (hosted with author's permission):
// https://github.com/santiagobarreda/hillenbrand_et_al_1995
// Numeric summaries calculated from the vowdata.dat mirror:
// https://github.com/dyeallpies/dyeallpies-productions/blob/main/references/hillenbrand-vowdata.dat
// Source blob b298a15f8b78ce0dd2d544f1a0575e6ad663d430; 1668 rows checked; 1241 valid observations for nine vowels.
// Log F1/F2, midpoint, grouped by men/women/boys/girls; no demographic inference.
// h-V-d recordings, not isolated sounds. V2 score is acoustic fit, not validated pronunciation.
// Calibration: 139 leave-one-speaker-out folds; equal-weight target/non-target logistic margin.
// Absolute distance guard: full credit through target held-out D95, falls to zero beyond D99+1 (at least D95+1).
// No game rewards until independent isolated-recording validation.
// LPC is autocorrelation/Levinson-Durbin, not Burg. Quality gates are heuristics.
const REFERENCE = [{"group":"men","ipa":"æ","n":45,"mu":[6.4159378,7.528084],"cov":[0.0048083,-0.0002294,0.0038398]},{"group":"women","ipa":"æ","n":48,"mu":[6.6246537,7.6659779],"cov":[0.0070367,-0.000735,0.0050861]},{"group":"boys","ipa":"æ","n":27,"mu":[6.6229801,7.7438913],"cov":[0.0135716,-0.0038105,0.005589]},{"group":"girls","ipa":"æ","n":19,"mu":[6.7086109,7.7710611],"cov":[0.0228443,-0.0055606,0.0058048]},{"group":"men","ipa":"ɑː","n":45,"mu":[6.6252945,7.1862322],"cov":[0.0078955,0.0008974,0.0082667]},{"group":"women","ipa":"ɑː","n":47,"mu":[6.8174896,7.3479841],"cov":[0.0091179,0.00245,0.0069827]},{"group":"boys","ipa":"ɑː","n":26,"mu":[6.8591356,7.4073173],"cov":[0.0099938,-0.0014903,0.0093014]},{"group":"girls","ipa":"ɑː","n":19,"mu":[6.9432516,7.4752791],"cov":[0.0129693,0.0026533,0.010192]},{"group":"men","ipa":"ɔː","n":45,"mu":[6.5057439,6.9511508],"cov":[0.0044786,0.0010647,0.0040839]},{"group":"women","ipa":"ɔː","n":46,"mu":[6.7006309,7.1340378],"cov":[0.0066622,0.004365,0.0111488]},{"group":"boys","ipa":"ɔː","n":25,"mu":[6.6912152,7.1700857],"cov":[0.0107901,0.0050302,0.0174013]},{"group":"girls","ipa":"ɔː","n":18,"mu":[6.7973686,7.2543637],"cov":[0.0093244,0.0047846,0.0084494]},{"group":"men","ipa":"ɛ","n":45,"mu":[6.3822017,7.4790302],"cov":[0.0039434,0.0011029,0.0036494]},{"group":"women","ipa":"ɛ","n":48,"mu":[6.5874648,7.614711],"cov":[0.0067695,0.0003577,0.0039316]},{"group":"boys","ipa":"ɛ","n":27,"mu":[6.598873,7.6968777],"cov":[0.0121926,-0.0009419,0.0047951]},{"group":"girls","ipa":"ɛ","n":19,"mu":[6.6208577,7.7560132],"cov":[0.0136857,0.002291,0.0027833]},{"group":"men","ipa":"ɪ","n":45,"mu":[6.1261048,7.5692678],"cov":[0.0051925,0.0002182,0.0033108]},{"group":"women","ipa":"ɪ","n":48,"mu":[6.2520128,7.7248348],"cov":[0.0065862,-0.001314,0.0034517]},{"group":"boys","ipa":"ɪ","n":27,"mu":[6.2922692,7.7897763],"cov":[0.0067893,-0.000392,0.0034607]},{"group":"girls","ipa":"ɪ","n":19,"mu":[6.3143686,7.8449927],"cov":[0.0139921,0.001862,0.0025555]},{"group":"men","ipa":"iː","n":45,"mu":[5.825609,7.7554934],"cov":[0.0068584,0.0006968,0.0033972]},{"group":"women","ipa":"iː","n":48,"mu":[6.0737032,7.9240839],"cov":[0.008849,0.0014008,0.0028575]},{"group":"boys","ipa":"iː","n":27,"mu":[6.105456,8.0190882],"cov":[0.0101834,-0.0012621,0.0020158]},{"group":"girls","ipa":"iː","n":19,"mu":[6.1286834,8.0554259],"cov":[0.003461,0.0006699,0.0039631]},{"group":"men","ipa":"ʊ","n":45,"mu":[6.1792169,7.0933909],"cov":[0.0031662,0.0013934,0.0076834]},{"group":"women","ipa":"ʊ","n":48,"mu":[6.3290487,7.2255152],"cov":[0.0051044,0.0024966,0.0139183]},{"group":"boys","ipa":"ʊ","n":27,"mu":[6.3818024,7.3588028],"cov":[0.0075294,0.004771,0.0128893]},{"group":"girls","ipa":"ʊ","n":19,"mu":[6.3931921,7.4273563],"cov":[0.0098472,0.0035606,0.0067158]},{"group":"men","ipa":"ʌ","n":45,"mu":[6.4251299,7.1228424],"cov":[0.0025631,-0.0002591,0.0051037]},{"group":"women","ipa":"ʌ","n":48,"mu":[6.6194075,7.3158088],"cov":[0.0055547,0.0005221,0.0085832]},{"group":"boys","ipa":"ʌ","n":26,"mu":[6.5691703,7.3711551],"cov":[0.0075325,0.0021232,0.0098941]},{"group":"girls","ipa":"ʌ","n":19,"mu":[6.6275701,7.4502653],"cov":[0.0104265,0.000597,0.0038364]},{"group":"men","ipa":"uː","n":44,"mu":[5.9222544,6.8728491],"cov":[0.0073603,0.0018513,0.0112926]},{"group":"women","ipa":"uː","n":48,"mu":[6.1158935,6.9823489],"cov":[0.0095702,0.0004902,0.0237531]},{"group":"boys","ipa":"uː","n":26,"mu":[6.1865957,7.1517982],"cov":[0.0095945,0.0054036,0.0410878]},{"group":"girls","ipa":"uː","n":19,"mu":[6.1756883,7.2649086],"cov":[0.0088963,0.0080126,0.065784]}];
// Derived from the same reference data; only compact coefficients are shipped.
const CALIBRATION = {"æ":{"slope":1.27103401,"intercept":1.62455288,"d95":2.28964,"outer":3.632238,"nPositive":139,"nNegative":1102,"nearestCorrect":79},"ɑː":{"slope":1.41359924,"intercept":1.65005972,"d95":2.337355,"outer":4.226048,"nPositive":137,"nNegative":1104,"nearestCorrect":86},"ɔː":{"slope":1.33594168,"intercept":1.35274531,"d95":2.057416,"outer":3.694507,"nPositive":134,"nNegative":1107,"nearestCorrect":105},"ɛ":{"slope":1.24435054,"intercept":1.80266336,"d95":2.227708,"outer":3.904183,"nPositive":139,"nNegative":1102,"nearestCorrect":59},"ɪ":{"slope":1.2289044,"intercept":1.79065882,"d95":2.20426,"outer":3.598101,"nPositive":139,"nNegative":1102,"nearestCorrect":118},"iː":{"slope":0.72824298,"intercept":1.5030268,"d95":2.258654,"outer":3.84977,"nPositive":139,"nNegative":1102,"nearestCorrect":135},"ʊ":{"slope":1.36764986,"intercept":1.80649665,"d95":2.175896,"outer":3.884169,"nPositive":139,"nNegative":1102,"nearestCorrect":64},"ʌ":{"slope":1.4125147,"intercept":1.57051322,"d95":2.436339,"outer":3.876608,"nPositive":138,"nNegative":1103,"nearestCorrect":92},"uː":{"slope":1.55896758,"intercept":0.33246666,"d95":2.125605,"outer":3.632574,"nPositive":137,"nNegative":1104,"nearestCorrect":127}};
const CALIBRATION_META = { method: "leave-one-speaker-out margin calibration", speakers: 139, samples: 1241, nearestCorrect: 865, targetPrior: 0.5, sourceBlob: "b298a15f8b78ce0dd2d544f1a0575e6ad663d430" };

function dspVowelKey(ipa){const s=String(ipa||"").replace(/^\/+|\/+$/g,"").trim();return ({"i":"iː","u":"uː","ɑ":"ɑː","ɔ":"ɔː","e":"ɛ"})[s]||s;}

function median(a){const b=[...a].sort((x,y)=>x-y),k=b.length>>1;return b.length%2?b[k]:(b[k-1]+b[k])/2;}

function rms(a){let m=0,s=0;for(const x of a){m+=x;s+=x*x;}return Math.sqrt(Math.max(0,s/a.length-(m/a.length)**2));}

function resample10k(input){
  // 16k -> 10k, windowed-sinc lowpass. Five fractional phases.
  const bank=Array.from({length:5},(_,p)=>{let taps=[],sum=0;for(let k=-15;k<=15;k++){const d=k-p/5, t=0.55*d, h=.55*(t===0?1:Math.sin(Math.PI*t)/(Math.PI*t))*(.5+.5*Math.cos(Math.PI*d/16));taps.push(h);sum+=h;}return taps.map(h=>h/sum);});
  const out=new Float64Array(Math.floor(input.length*5/8));
  for(let j=0;j<out.length;j++){const base=Math.floor(j*8/5),taps=bank[j*8%5];let v=0;for(let k=-15;k<=15;k++){const pos=base+k;if(pos>=0&&pos<input.length)v+=input[pos]*taps[k+15];}out[j]=v;}return out;
}

function periodicity(a){
  let mean=0;for(const v of a)mean+=v;mean/=a.length;let best=0;
  for(let lag=20;lag<=154;lag++){let xy=0,xx=0,yy=0;for(let i=lag;i<a.length;i+=2){const u=a[i]-mean,v=a[i-lag]-mean;xy+=u*v;xx+=u*u;yy+=v*v;}if(xx*yy>0)best=Math.max(best,xy/Math.sqrt(xx*yy));}
  return best;
}

function lpcFormants(frame){
  // 10 kHz sampling; autocorrelation LPC via Levinson-Durbin.
  const n=frame.length,order=12,x=new Float64Array(n),r=new Float64Array(order+1);
  let mean=0;for(const v of frame)mean+=v;mean/=n;
  for(let i=0;i<n;i++){const a=frame[i]-mean,b=i?frame[i-1]-mean:0;x[i]=(a-.97*b)*(.54-.46*Math.cos(2*Math.PI*i/(n-1)));}
  for(let k=0;k<=order;k++)for(let i=k;i<n;i++)r[k]+=x[i]*x[i-k];
  if(r[0]<1e-12)return null;
  let err=r[0]*(1+1e-5),a=new Float64Array(order+1);a[0]=1;
  for(let k=1;k<=order;k++){let s=r[k];for(let j=1;j<k;j++)s+=a[j]*r[k-j];const q=-s/err;if(!Number.isFinite(q)||Math.abs(q)>=.9999)return null;const next=a.slice();next[k]=q;for(let j=1;j<k;j++)next[j]=a[j]+q*a[k-j];a=next;err*=1-q*q;if(err<=1e-14)return null;}
  // Resonance peaks of all-pole spectral envelope, not FFT harmonics.
  const vals=[];for(let f=100;f<=4000;f+=10){const w=2*Math.PI*f/10000;let re=1,im=0;for(let j=1;j<=order;j++){re+=a[j]*Math.cos(w*j);im-=a[j]*Math.sin(w*j);}vals.push(-10*Math.log10(Math.max(1e-20,re*re+im*im)));}
  const peaks=[];for(let i=1;i<vals.length-1;i++){const f=100+i*10;if(f<180||f>3800||vals[i]<=vals[i-1]||vals[i]<vals[i+1])continue;const div=vals[i-1]-2*vals[i]+vals[i+1],d=div?Math.max(-.5,Math.min(.5,.5*(vals[i-1]-vals[i+1])/div)):0;peaks.push(Math.round(f+10*d));}
  if(peaks.length<2||peaks[0]>1300||peaks[1]-peaks[0]<100||peaks[1]>3700)return null;
  return {f1:peaks[0],f2:peaks[1]};
}

function compareVowels(f1,f2){
  // Minimum Mahalanobis distance across reference groups; descriptive only.
  const out=new Map();
  for(const m of REFERENCE){const [a,b,c]=m.cov,det=a*c-b*b,dx=Math.log(f1)-m.mu[0],dy=Math.log(f2)-m.mu[1];const d=Math.sqrt(Math.max(0,(c*dx*dx-2*b*dx*dy+a*dy*dy)/det));const old=out.get(m.ipa);if(!old||d<old.distance)out.set(m.ipa,{ipa:m.ipa,distance:d});}
  return [...out.values()].sort((a,b)=>a.distance-b.distance);
}

function scoreVowel(candidates, target){
  const c=CALIBRATION[target],requested=candidates.find(x=>x.ipa===target),rival=candidates.find(x=>x.ipa!==target);
  if(!c||!requested||!rival||!Number.isFinite(requested.distance)||!Number.isFinite(rival.distance))return null;
  const margin=rival.distance-requested.distance;
  const z=Math.max(-40,Math.min(40,c.slope*margin+c.intercept));
  const contrast=100/(1+Math.exp(-z));
  const fitCap=100*Math.max(0,Math.min(1,(c.outer-requested.distance)/(c.outer-c.d95)));
  return {score:Math.round(Math.min(contrast,fitCap)),contrastScore:Math.round(contrast),fitCap:Math.round(fitCap),margin,nearestRival:rival.ipa,targetDistance:requested.distance,calibration:{...c,...CALIBRATION_META}};
}

function analyzeVowel(samples,sampleRate,ipa){
  const target=dspVowelKey(ipa),base={target,version:"dsp-vowel-v2",experimental:true,source:"Hillenbrand et al. 1995, h-V-d, F1/F2 at 50%",score:null};
  const no=(reason,extra={})=>({...base,status:"inconclusive",reason,...extra});
  if(!REFERENCE.some(x=>x.ipa===target))return no("unsupported");
  if(sampleRate!==16000||!samples||samples.length<1600||samples.length>16000*15)return no("invalid_audio");
  let peak=0,nearClipping=0;for(const x of samples){if(!Number.isFinite(x))return no("invalid_audio");peak=Math.max(peak,Math.abs(x));if(Math.abs(x)>=.999)nearClipping++;}
  const quality={peak,nearClipping};
  if(peak<.003)return no("quiet",{quality});
  if(nearClipping>=Math.max(3,samples.length*.001))return no("possible_clipping",{quality});
  // Limit work and ignore silence, without changing the recorded WAV.
  const y=resample10k(samples),win=400,hop=200,frames=[];
  for(let start=0;start+win<=y.length;start+=hop){const x=y.subarray(start,start+win);frames.push({start,x,energy:rms(x)});}
  if(!frames.length)return no("too_short",{quality});
  const maxRms=Math.max(...frames.map(f=>f.energy));const threshold=Math.max(.0015,maxRms*.12);
  const runs=[];let current=[];
  for(const f of frames){if(f.energy>=threshold&&periodicity(f.x)>=.58){current.push(f);}else if(current.length){runs.push(current);current=[];}}
  if(current.length)runs.push(current);
  runs.sort((a,b)=>b.length-a.length);
  const run=runs[0]||[];
  if(run.length<5)return no("no_stable_voicing",{quality});
  const durationMs=(run.length-1)*20+40;
  if(runs[1]?.length>=Math.max(5,run.length*.6))return no("multiple_voiced_segments",{quality,durationMs});
  const center=run.slice(Math.floor(run.length*.25),Math.ceil(run.length*.75));
  const measures=center.map(f=>lpcFormants(f.x)).filter(Boolean);
  if(measures.length<3||measures.length<center.length*.6)return no("formants_unreliable",{quality,durationMs});
  const f1=median(measures.map(m=>m.f1)),f2=median(measures.map(m=>m.f2));
  const spread1=median(measures.map(m=>Math.abs(m.f1-f1))),spread2=median(measures.map(m=>Math.abs(m.f2-f2)));
  const measured={f1:Math.round(f1),f2:Math.round(f2),durationMs,frames:measures.length,spread1:Math.round(spread1),spread2:Math.round(spread2)};
  if(spread1>Math.max(80,f1*.2)||spread2>Math.max(160,f2*.15))return no("unstable_formants",{quality,measured});
  const candidates=compareVowels(f1,f2),scoring=scoreVowel(candidates,target);
  if(!scoring)return no("formants_unreliable",{quality,measured,candidates});
  return {...base,status:"measured",quality,measured,candidates,score:scoring.score,scoring};
}

export { analyzeVowel, dspVowelKey };
