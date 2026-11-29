const filmFinder=(()=>{
  const {fromPlayer,fromPublisher,preferredChinese}=require("./captions.js");
  const {worldLanguages:languages,worldTopics:topics}=typeof module==="undefined"?{worldLanguages,worldTopics}:require("./languages.js");
  const yt="https://www.youtube.com", day=86400000, pick=list=>list[Math.floor(Math.random()*list.length)];
  const local=typeof location!=="undefined" && ["http:","https:"].includes(location.protocol);
  const countries=new Map();
  const regionNames=new Intl.DisplayNames(["en"],{type:"region",fallback:"none"});
  for(let a=65;a<=90;a++)for(let b=65;b<=90;b++){
    const code=String.fromCharCode(a,b),name=regionNames.of(code);
    if(name)countries.set(name,code);
  }
  countries.set("South Korea","KR");countries.set("Turkey","TR");countries.set("Taiwan","TW");
  const retryAt=new Map();
  async function read(url,format="text"){
    const origin=new URL(url).origin;
    if((retryAt.get(origin)||0)>Date.now())throw Error("来源正在限流，稍后再试");
    const addr=local?"/fetch?url="+encodeURIComponent(url):url;
    const response=await fetch(addr,{credentials:"omit",referrerPolicy:"no-referrer",signal:AbortSignal.timeout(14000)});
    if(response.status===429){
      const after=response.headers.get("retry-after")||"";
      const until=/^\d+$/.test(after)?Date.now()+Number(after)*1000:Date.parse(after);
      retryAt.set(origin,Math.max(until||0,Date.now()+600000));
    }
    if(!response.ok)throw Error("来源暂时无法读取");
    return response[format]();
  }
  function initial(html,name="ytInitialData"){
    const start=html.indexOf(name+" = {");
    if(start<0)return {};
    const body=html.slice(start+name.length+3,html.indexOf("</script>",start)).trim().replace(/;$/,"");
    try{return JSON.parse(body)}catch{return {}}
  }
  function find(object,key){
    if(!object || typeof object!=="object")return;
    if(object[key])return object[key];
    for(const val of Object.values(object)){const hit=find(val,key);if(hit)return hit}
  }
  const label=v=>v?.simpleText||v?.runs?.map(r=>r.text).join("")||"";
  function viewsFrom(value){
    let s=value.normalize("NFKC").replace(/[٠-٩]/g,x=>String(x.charCodeAt(0)-1632)).replace(/[०-९]/g,x=>String(x.charCodeAt(0)-2406));
    const compact=s.match(/([\d.]+)\s*(万|萬|億|亿|만|억|लाख|करोड़)/);
    if(compact)return Math.round(Number(compact[1])*({"万":1e4,"萬":1e4,"億":1e8,"亿":1e8,"만":1e4,"억":1e8,"लाख":1e5,"करोड़":1e7}[compact[2]]));
    const number=s.match(/\d[\d.,\s\u066c\u202f]*/)?.[0];
    if(!number || /\d[.,]\d{1,2}\s*[KMB]\b/i.test(s))return 0;
    return Number(number.replace(/\D/g,""));
  }
  function compactCount(str){
    const m=/^([\d,]+(?:\.\d+)?)\s*([KMB])?$/i.exec(str.trim());
    if(!m)return null;
    return Math.round(Number(m[1].replaceAll(",",""))*({K:1e3,M:1e6,B:1e9}[m[2]?.toUpperCase()]||1));
  }
  async function search(language,topic,captionQuery){
    const end=Date.now()-Math.floor(Math.random()*365*7)*day,start=end-(65+Math.floor(Math.random()*270))*day;
    const iso=t=>new Date(t).toISOString().slice(0,10);
    const hl=language.code==="zh"?"zh-TW":language.code;
    const params=new URLSearchParams({search_query:captionQuery || language.terms[topic]+" after:"+iso(start)+" before:"+iso(end),hl:captionQuery?"en":hl,gl:pick(language.regions),sp:captionQuery?"EgIoAQ==":"EgIQAQ=="});
    const result=initial(await read(yt+"/results?"+params));
    const sections=result.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer?.contents||[];
    const rows=[];
    for(const section of sections)for(const entry of section.itemSectionRenderer?.contents||[]){
      const v=entry.videoRenderer;if(!v || !/^[\w-]{11}$/.test(v.videoId) || !v.lengthText)continue;
      const owner=v.ownerText?.runs?.[0],channel=owner?.navigationEndpoint?.browseEndpoint?.browseId;
      const duration=label(v.lengthText),views=viewsFrom(label(v.viewCountText));
      if(!/^UC[\w-]{22}$/.test(channel)||!views||!duration)continue;
      const hasCC=v.badges?.some(b=>b.metadataBadgeRenderer?.icon?.iconType==="CLOSED_CAPTION" || ["CC","字幕"].includes(b.metadataBadgeRenderer?.label)) || false;
      rows.push({id:v.videoId,channel,by:owner.text,title:label(v.title),duration,views,topic,hasCC,...(captionQuery?{}:{start:iso(start),end:iso(end)})});
    }
    const peers=[...new Map(rows.map(r=>[r.id,r])).values()].sort((a,b)=>a.views-b.views);
    if(peers.length<5)return [];
    const cutoff=Math.max(5000,peers[Math.floor(peers.length*.55)].views);
    return peers.filter(r=>r.views>=cutoff).map(r=>({...r,peers:peers.length,cutoff,rank:peers.filter(p=>p.views<=r.views).length/peers.length}));
  }
  const geoCache=new Map();
  async function geography(id){
    if(!geoCache.has(id)){
      const pending=read(yt+"/channel/"+id+"/about?hl=en").then(s=>{
        const about=find(initial(s),"aboutChannelViewModel");
        return countries.get(about?.country)||"";
      }).catch(()=>"");
      geoCache.set(id,pending);
      if(geoCache.size>1500)geoCache.delete(geoCache.keys().next().value);
    }
    return geoCache.get(id);
  }
  async function details(id){
    const html=await read(yt+"/watch?v="+id+"&hl=en");
    const player=initial(html,"ytInitialPlayerResponse");
    const data=initial(html),header=find(data.engagementPanels,"videoDescriptionHeaderRenderer")||find(data.contents,"videoDescriptionHeaderRenderer");
    const commentPanel=data.engagementPanels?.find(x=>x.engagementPanelSectionListRenderer?.panelIdentifier==="engagement-panel-comments-section");
    const comments=label(find(commentPanel,"engagementPanelTitleHeaderRenderer")?.contextualInfo);
    const likes=header?.factoid?.map(f=>f.factoidRenderer).find(f=>label(f?.label)==="Likes");
    const caption=player.captions?.playerCaptionsTracklistRenderer?.captionTracks?.find(t=>t.kind==="asr");
    const stamp=player.microformat?.playerMicroformatRenderer?.publishDate||label(header?.publishDate);
    const pub=Date.parse(stamp);
    const description=player.videoDetails?.shortDescription || find(data.contents,"videoSecondaryInfoRenderer")?.attributedDescription?.content || find(data.engagementPanels,"expandableVideoDescriptionBodyRenderer")?.attributedDescriptionBodyText?.content || "";
    const playerListsTracks=player.playabilityStatus?.status==="OK" && player.videoDetails?.videoId===id && Array.isArray(player.captions?.playerCaptionsTracklistRenderer?.captionTracks);
    const captionKind=fromPlayer(player,id),list=player.captions?.playerCaptionsTracklistRenderer;
    const code=captionKind && preferredChinese(captionKind==="track"?list.captionTracks:list.translationLanguages);
    return {likes:compactCount(label(likes?.value)),comments:compactCount(comments),audio:caption?.languageCode||"",captionKind,captionCode:code,playerListsTracks,description,date:Number.isFinite(pub)?new Date(pub).toISOString().slice(0,10):""};
  }
  async function translate(title){
    const params=new URLSearchParams({client:"gtx",sl:"auto",tl:"zh-CN",dt:"t",q:title});
    const response=await read("https://translate.googleapis.com/translate_a/single?"+params,"json");
    const zh=response[0]?.map(v=>v[0]).filter(Boolean).join("").trim();
    const language=response[2]?.toLowerCase().split(/[-_]/)[0];
    if(!zh || !language)throw Error("标题译文暂不可用");
    return {zh,language:language==="iw"?"he":language};
  }
  async function enrich(row,language,captionOnly=false){
    const url=yt+"/watch?v="+row.id;
    const oembed=await read(yt+"/oembed?"+new URLSearchParams({url,format:"json"}),"json");
    if(!oembed.title)return null;
    const [translation,metadata,country]=await Promise.all([translate(oembed.title),details(row.id).catch(()=>({})),geography(row.channel)]);
    const {description,playerListsTracks,captionKind,captionCode,...publicMetadata}=metadata;
    const kind=captionKind || (!playerListsTracks && fromPublisher(row.hasCC,oembed.title,description)) || null;
    if(captionOnly && !kind)return null;
    const audio=metadata.audio?.split("-")[0].toLowerCase()||"";
    const lang=audio||translation.language;
    if(!captionOnly && lang!==language.code)return null;
    if(row.start && metadata.date && (metadata.date<row.start || metadata.date>row.end))return null;
    const observed=new Date().toISOString().slice(0,10);
    const {hasCC,...base}=row;
    return {...base,title:oembed.title,by:oembed.author_name||row.by,...publicMetadata,audio,lang,country,zh:translation.zh,observed,...(kind?{captions:{kind,code:captionCode||undefined,checked:observed}}:{}),...(captionOnly?{captionOnly:true}:{})};
  }
  function shuffle(list){
    const copy=[...list];for(let i=copy.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[copy[i],copy[j]]=[copy[j],copy[i]]}return copy;
  }
  async function cohort(language,topic,limit=4,known=new Set(),captionQuery){
    const rows=shuffle(await search(language,topic,captionQuery)),channels=new Set(),candidates=[];
    if(captionQuery)rows.sort((a,b)=>Number(!!fromPublisher(b.hasCC,b.title))-Number(!!fromPublisher(a.hasCC,a.title)));
    for(const r of rows)if(!known.has(r.id)&&!channels.has(r.channel)){channels.add(r.channel);candidates.push(r)}
    const result=[];
    for(let i=0;i<candidates.length && result.length<limit;i+=limit){
      const part=await Promise.allSettled(candidates.slice(i,i+limit).map(r=>enrich(r,language,!!captionQuery)));
      for(const x of part)if(x.status==="fulfilled"&&x.value)result.push(x.value);
    }
    return result.slice(0,limit);
  }
  async function inspectCaptions(id){
    const {captionKind,captionCode,playerListsTracks}=await details(id);
    return {kind:captionKind,code:captionCode||undefined,listed:playerListsTracks};
  }
  return {languages,topics,shuffle,cohort,search,inspectCaptions};
})();
if(typeof module!=="undefined")module.exports=filmFinder;
