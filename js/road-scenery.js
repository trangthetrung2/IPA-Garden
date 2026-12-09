// Four independently scrolling layers. Original Road art is cropped at render time.
const ART={
  sky:new URL("../asset/road/sky.svg",import.meta.url).href,
  far:new URL("../asset/road/farmland.svg",import.meta.url).href,
  bloom:new URL("../asset/road/road-bloom.png",import.meta.url).href,
  road:new URL("../asset/road/road-base.png",import.meta.url).href
};
const ratios={sky:.02,far:.12,near:.60,ground:1};
// A mirrored pair has identical boundaries at every join; the two-tile loop returns
// to its exact starting pixels. At most viewport width plus one pair is rendered.
export function roadGeometry(w,h){
  if(!(w>0&&h>0))return null;
  const scale=h/240,edge=132,roadEnd=178;
  // Double the vertical thickness of the pavement, preserving its lower edge
  // and the original thin foreground. Only the asphalt strip scales vertically.
  const roadScale=scale*2,roadH=(roadEnd-edge)*roadScale;
  const roadTop=h*.77-(roadEnd-edge)*scale,nearH=edge*scale;
  const skyH=h,farTop=h*.19,farH=roadTop-farTop;
  return [
    {key:"sky",top:0,height:skyH,width:3200*skyH/512,rows:[{url:ART.sky,top:0,height:skyH,srcHeight:skyH,offset:0}]},
    {key:"far",top:farTop,height:farH,width:4096*farH/512,rows:[{url:ART.far,top:0,height:farH,srcHeight:farH,offset:0}]},
    {key:"near",top:roadTop-nearH,height:nearH,width:2048*scale,rows:[{url:ART.bloom,top:0,height:nearH,srcHeight:215*scale,offset:0}]},
    {key:"ground",top:roadTop,height:h-roadTop,width:2048*scale,rows:[
      {url:ART.road,top:0,height:roadH,srcHeight:215*roadScale,offset:edge*roadScale},
      {url:ART.bloom,top:roadH,height:h-roadTop-roadH,srcHeight:215*scale,offset:roadEnd*scale}
    ]}
  ].map(x=>({...x,count:Math.max(3,Math.ceil(w/x.width)+2),duration:2*x.width/(h*.45*ratios[x.key])}));
}
export function mountRoadScenery(scene){
  const layers={
    sky:scene.querySelector(".road-sky"),far:scene.querySelector(".road-hills"),
    near:scene.querySelector(".road-trees"),ground:scene.querySelector(".road-ground")
  };
  let disposed=false,lastW=0,lastH=0;
  const tracks=Object.fromEntries(Object.entries(layers).map(([key,layer])=>{
    const track=document.createElement("div");track.className="road-strip";layer.replaceChildren(track);return [key,track];
  }));
  function layout(){
    if(disposed)return;
    const w=scene.clientWidth,h=scene.clientHeight;
    if(w===lastW&&h===lastH)return;
    const geometry=roadGeometry(w,h);if(!geometry)return;lastW=w;lastH=h;
    for(const spec of geometry){
      const layer=layers[spec.key],track=tracks[spec.key];
      layer.style.top=spec.top+"px";layer.style.height=spec.height+"px";
      track.style.setProperty("--road-loop",(-2*spec.width)+"px");
      track.style.setProperty("--road-period",spec.duration+"s");
      track.style.width=(spec.count*spec.width)+"px";
      track.style.height=spec.height+"px";
      while(track.children.length>spec.count)track.lastElementChild.remove();
      while(track.children.length<spec.count){
        const tile=document.createElement("div");tile.className="road-tile";
        if(track.children.length%2)tile.classList.add("road-tile-mirror");
        for(const row of spec.rows){
          const cell=document.createElement("div");cell.className="road-tile-row";
          cell.style.backgroundImage='url("'+row.url+'")';tile.append(cell);
        }
        track.append(tile);
      }
      for(const tile of track.children){
        tile.style.width=spec.width+"px";tile.style.height=spec.height+"px";
        spec.rows.forEach((row,i)=>{
          const el=tile.children[i];
          el.style.top=row.top+"px";el.style.height=Math.max(0,row.height)+"px";
          el.style.backgroundSize=spec.width+"px "+row.srcHeight+"px";
          el.style.backgroundPosition="0 "+(-row.offset)+"px";
        });
      }
    }
  }
  function visibility(){scene.classList.toggle("road-scene-paused",document.hidden);}
  const resize=typeof ResizeObserver==="function"?new ResizeObserver(layout):null;
  resize?.observe(scene);window.addEventListener("resize",layout);document.addEventListener("visibilitychange",visibility);
  layout();visibility();
  return ()=>{disposed=true;resize?.disconnect();window.removeEventListener("resize",layout);document.removeEventListener("visibilitychange",visibility);for(const track of Object.values(tracks))track.replaceChildren();};
}
