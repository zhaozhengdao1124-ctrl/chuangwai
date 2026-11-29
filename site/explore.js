(()=>{
  const $=id=>document.getElementById(id),cards=$("cards"),status=$("status"),summary=$("coverage");
  const filter=$("only-zh");
  try{filter.checked=localStorage.getItem("cw.cinema.onlyZh")==="1"}catch{}
  function positionKey(){return filter.checked?"cw.cinema.position.zh":"cw.cinema.position"}
  const langNames=new Intl.DisplayNames("zh-CN",{type:"language"}),regionNames=new Intl.DisplayNames("zh-CN",{type:"region"});
  let n=0,total=0,busy=false;
  const el=(tag,cls,text="")=>{const node=document.createElement(tag);node.className=cls;node.textContent=text;return node};
  function link(url,cls,text){
    const a=el("a",cls,text);a.href=url;a.target="_blank";a.rel="noopener noreferrer";return a;
  }
  const cinema=$("cinema");
  let opener=null;
  function playInside(a,row){
    a.setAttribute("aria-haspopup","dialog");
    a.addEventListener("click",event=>{
      if(event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
      event.preventDefault();opener=a;
      $("playing-title").textContent=row.zh;$("playing-by").textContent=row.by;
      $("watch-original").href=a.href;
      const frame=document.createElement("iframe");
      frame.title="YouTube 播放器 · "+row.zh;
      frame.allow="autoplay; encrypted-media; picture-in-picture; fullscreen";
      frame.allowFullscreen=true;frame.referrerPolicy="strict-origin-when-cross-origin";
      const url=new URL("https://www.youtube.com/embed/"+row.id);
      url.searchParams.set("autoplay","1");url.searchParams.set("playsinline","1");url.searchParams.set("rel","0");
      url.searchParams.set("hl","zh-CN");
      url.searchParams.set("cc_lang_pref",filter.checked && row.captions?.code || "zh-Hans");
      url.searchParams.set("cc_load_policy","1");
      cinema.showModal();$("screen").replaceChildren(frame);$("close-player").focus({preventScroll:true});syncFilm();
      frame.src=url.href;
    });
  }
  $("close-player").onclick=()=>cinema.close();
  cinema.addEventListener("close",()=>{
    $("screen").replaceChildren();opener?.focus({preventScroll:true});opener=null;syncFilm();
  });
  cinema.addEventListener("click",event=>{
    const bounds=cinema.getBoundingClientRect();
    if(event.target===cinema&&(event.clientX<bounds.left||event.clientX>bounds.right||event.clientY<bounds.top||event.clientY>bounds.bottom))cinema.close();
  });
  function card(row,i){
    const url="https://www.youtube.com/watch?v="+row.id,article=el("article","card"),cover=link(url,"cover","");
    cover.setAttribute("aria-label","在本页播放《"+row.zh+"》");playInside(cover,row);
    const img=el("img",""),remote="https://i.ytimg.com/vi/"+row.id+"/mqdefault.jpg";
    img.alt=row.zh;img.width=320;img.height=180;img.decoding="async";img.loading=i<8?"eager":"lazy";
    const sources=row.coverLocal?["covers/"+row.id+".jpg",remote]:[remote,"https://i.ytimg.com/vi/"+row.id+"/hqdefault.jpg"];
    img.onerror=()=>{if(sources.length)img.src=sources.shift();else img.replaceWith(el("span","thumb-fail","封面暂不可用 · 打开视频"))};
    img.src=sources.shift();cover.append(img,el("span","duration",row.duration));
    const copy=el("div","copy"),meta=[(row.audio?"原声 · ":"标题 · ")+langNames.of(row.lang)];
    if(row.country)meta.push(regionNames.of(row.country));
    if(row.originalOnly)meta.push("原标题");
    if(filter.checked)meta.push({track:"自带中文字幕",translate:"可自动翻译为中文",publisher:"中文字幕 · 作者标注","publisher-translate":"可自动翻译为中文 · 作者说明"}[row.captions.kind]);
    const tags=el("p","meta",meta.join("　/　"));tags.title=programme.topics[row.topic]+(row.country?" · 频道地区 "+regionNames.of(row.country):"");
    const h=el("h3",""),headline=link(url,"",row.zh);playInside(headline,row);h.append(headline);copy.append(tags,h);
    if(row.title.trim()!==row.zh.trim()){const orig=el("p","original",row.title);orig.dir="auto";orig.title=row.title;copy.append(orig)}
    const foot=el("p","by"),author=el("span","");author.append(link("https://www.youtube.com/channel/"+row.channel+"/about","",row.by));
    const count=Intl.NumberFormat("zh-CN",{notation:"compact",maximumFractionDigits:1}).format(row.views);
    foot.append(author,el("span","",count+"次观看"));copy.append(foot);article.append(cover,copy);return article;
  }
  function controls(){
    filter.disabled=busy;
    $("refill").disabled=busy;
    document.querySelectorAll("[data-refresh]").forEach(b=>b.disabled=busy);
    $("prev").disabled=busy||n<=1;$("next").disabled=busy||n>=total;
    cards.setAttribute("aria-busy",String(busy));
  }
  function show(page,index){
    n=index;total=Math.max(total,n);
    cards.replaceChildren(...page.map(card));
    const langs=new Set(page.map(r=>r.lang)),regions=new Set(page.map(r=>r.country).filter(Boolean));
    summary.textContent=page.length+" 个视频 · "+langs.size+" 种语种 · "+regions.size+" 个已知频道地区";
    $("position").textContent="第 "+n+" / "+total+" 批";
    try{sessionStorage.setItem(positionKey(),String(n))}catch{}
    controls();
  }
  function goToFilms(){document.querySelector("#screenings").scrollIntoView({block:"start"})}
  async function load(action){
    if(busy)return;busy=true;controls();status.textContent="";
    try{
      const state=await programme.read("state","current",filter.checked);total=state?.n||0;
      if(action==="open"&&total){
        let index=total;try{index=Math.max(1,Math.min(total,Number(sessionStorage.getItem(positionKey()))||total))}catch{}
        show(await programme.readPage(index,filter.checked),index);
      }else if(action==="prev"||action==="next"){
        const index=Math.max(1,Math.min(total,n+(action==="prev"?-1:1)));
        show(await programme.readPage(index,filter.checked),index);goToFilms();
      }else{
        const refill=action==="refill";
        if(action==="new"||refill)goToFilms();
        if(refill)$("refill").textContent="正在补片…";
        status.textContent=refill?"正在查找符合当前筛选条件的新视频…":action==="new"?"正在检查最新片单…":"正在准备本批视频…";
        const batch=await programme.fresh(filter.checked,action==="new"||refill,refill);
        if(batch.page.length)show(batch.page,batch.n);
        else if(!n)summary.textContent="当前没有符合条件的新视频";
        const messages=[];
        if(!batch.verified)messages.push("暂时无法检查公共片单的更新。");
        if(refill){
          if(batch.page.length)messages.push("已补入 "+batch.page.length+" 个本模式下未展示的视频。");
          if(!batch.extra.live)messages.push("实时片源暂未连通。");
          if(!batch.page.length){
            if(!batch.extra.reserve)messages.push("备用片单暂时无法读取。");
            messages.push("本次没有找到符合条件的新视频，已保留当前页。可以稍后再补。");
          }
        }else if(!batch.remaining){
          messages.push(batch.page.length?"本批已列出最后 "+batch.page.length+" 个未展示的视频。":"当前片单里符合条件的视频都已展示。");
          messages.push("点「立即补片」可继续找新视频。");
        }else if(batch.page.length<50){
          messages.push("本批有 "+batch.page.length+" 个不同频道，继续换片还可发现 "+batch.remaining+" 个未展示的视频。");
        }
        status.textContent=messages.join("");
      }
    }catch(e){status.textContent=e.name==="QuotaExceededError"?"本机存储空间不足，已保存的批次可继续回看。":e.message||"暂时无法读取视频，请重试。";if(!n)summary.textContent="视频暂未就绪";}
    finally{busy=false;$("refill").textContent="立即补片";controls()}
  }
  document.querySelectorAll("[data-refresh]").forEach(b=>b.onclick=()=>load("new"));
  $("refill").onclick=()=>load("refill");
  filter.onchange=()=>{
    try{localStorage.setItem("cw.cinema.onlyZh",filter.checked?"1":"0")}catch{}
    n=0;total=0;cards.replaceChildren();summary.textContent="正在准备视频…";$("position").textContent="";
    load("open");
  };
  $("prev").onclick=()=>load("prev");$("next").onclick=()=>load("next");
  const dialog=$("rules");$("about").onclick=()=>dialog.showModal();dialog.onclick=e=>{if(e.target===dialog){const b=dialog.getBoundingClientRect();if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)dialog.close()}};
  const film=$("film"),motion=$("motion"),reduced=matchMedia("(prefers-reduced-motion: reduce)");
  let paused=reduced.matches||!!navigator.connection?.saveData,inView=false;
  function motionLabel(){
    const playing=!film.paused,text=playing?"暂停背景影像":"播放背景影像";
    motion.ariaLabel=text;motion.title=text;motion.firstElementChild.className=playing?"pause":"play";
  }
  function syncFilm(){
    if(paused||!inView||document.hidden||cinema.open){film.pause();motionLabel();return}
    if(!film.getAttribute("src"))film.src="orbit.mp4?v=2";
    film.play().catch(motionLabel);
  }
  film.onplaying=film.onpause=motionLabel;film.onerror=()=>{motion.hidden=true};
  new IntersectionObserver(entries=>{inView=entries[0].isIntersecting;syncFilm()}).observe(film);
  motion.onclick=()=>{paused=!film.paused;syncFilm()};
  document.addEventListener("visibilitychange",syncFilm);
  reduced.addEventListener("change",e=>{paused=e.matches;syncFilm()});
  load("open");
})();
