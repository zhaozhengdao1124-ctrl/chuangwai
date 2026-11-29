const programme=(()=>{
  const segmenter=new Intl.Segmenter("zh",{granularity:"word"});
  function choose(rows,seen,previous){
    const page=[],channels=new Set(),titleSet=new Set(),lang=new Map(),place=new Map(),themes=new Map(),words=new Map();
    const lastChannels=new Set(previous.map(r=>r.channel));
    const recentLang=new Map(),recentPlaces=new Map();
    const add=(map,key)=>map.set(key,(map.get(key)||0)+1);
    for(const r of previous){add(recentLang,r.lang);if(r.country)add(recentPlaces,r.country)}
    const candidates=[];
    for(const r of new Map(rows.map(r=>[r.id,r])).values()){
      if(seen.has(r.id)||r.views<5000||r.views<r.cutoff||r.peers<5||!r.lang||!r.zh)continue;
      const title=r.title.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]/gu,"");
      // Limit the influence of engagement. A video that does well at home still competes for a diverse page.
      const response=(r.likes||0)/Math.max(5000,r.views) + (r.comments||0)/Math.max(5000,r.views);
      const jitter=Math.random()*2+.65*r.rank+Math.min(.55,response*6);
      const tokens=new Set([...segmenter.segment(r.zh)].filter(w=>w.isWordLike && w.segment.length>=2).map(w=>w.segment));
      candidates.push({r,title,tokens,jitter});
    }
    while(page.length<50){
      let best=null,highest=-Infinity;
      for(const c of candidates){
        const r=c.r;if(channels.has(r.channel)||titleSet.has(c.title))continue;
        let overlap=0;for(const w of c.tokens)overlap=Math.max(overlap,words.get(w)||0);
        const country=r.country?(place.get(r.country)||0):1+(place.get("")||0)*.8;
        const score=c.jitter-(lang.get(r.lang)||0)*2.6-country*1.65-(themes.get(r.topic)||0)*1.75-
          overlap*.95-(lastChannels.has(r.channel)?2:0)-(recentLang.get(r.lang)||0)*.09-(recentPlaces.get(r.country)||0)*.07;
        if(score>highest){best=c;highest=score}
      }
      if(!best)break;
      const {r,title,tokens}=best;page.push(r);channels.add(r.channel);titleSet.add(title);
      add(lang,r.lang);add(place,r.country);add(themes,r.topic);for(const w of tokens)add(words,w);
    }
    return page.length===50 && lang.size>=8 && [...place.keys()].filter(Boolean).length>=6?page:null;
  }
  let dbPromise;
  function db(){
    if(!dbPromise)dbPromise=new Promise((resolve,reject)=>{
      const req=indexedDB.open("chuangwai-public-cinema-v1",1);
      req.onupgradeneeded=()=>{req.result.createObjectStore("state");req.result.createObjectStore("pages")};
      req.onsuccess=()=>resolve(req.result);req.onerror=()=>{dbPromise=null;reject(req.error)};
    });
    return dbPromise;
  }
  async function read(store,key){
    const database=await db();
    return new Promise((resolve,reject)=>{
      const objectStore=database.transaction(store).objectStore(store);
      const req=key===undefined?objectStore.getAll():objectStore.get(key);
      req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);
    });
  }
  async function commit(index,page){
    const database=await db();
    return new Promise((resolve,reject)=>{
      const tx=database.transaction(["state","pages"],"readwrite"),state=tx.objectStore("state"),req=state.get("current");
      let conflict=false;
      req.onsuccess=()=>{
        const old=req.result||{n:0,seen:[]};
        if(old.n!==index){conflict=true;tx.abort();return}
        tx.objectStore("pages").put(page,index+1);state.put({n:index+1,seen:old.seen.concat(page.map(r=>r.id))},"current");
      };
      tx.oncomplete=()=>resolve(true);tx.onabort=()=>conflict?resolve(false):reject(tx.error);
    });
  }
  const topics=["手艺与修复","城市生活","自然观察","音乐现场","设计与建筑","厨房与饮食","科学实验","运动与身体","行业现场","影像创作","口述与记忆","软件与技术","表演与舞台","铁路与交通","海洋与水域","日常记录"];

  let cached, checkedAt = 0;
  async function catalog() {
    if (cached && Date.now() - checkedAt < 300000) return cached;
    try {
      const response = await fetch(new URL("catalog.json", document.baseURI), {cache:"no-cache", signal:AbortSignal.timeout(14000)});
      if (!response.ok) throw Error("候选库暂时不可用，请稍后刷新。");
      const data = await response.json();
      if (!Array.isArray(data.videos) || data.videos.length < 50) throw Error("候选库数据不完整。");
      cached = data.videos;
      checkedAt = Date.now();
    } catch (error) {
      if (!cached) throw error;
    }
    return cached;
  }
  async function fresh() {
    const rows = await catalog();
    async function draw() {
      for (let attempt=0; attempt<4; attempt++) {
        const state = await read("state","current");
        const n = state?.n || 0;
        const page = choose(rows,new Set(state?.seen || []),n ? await read("pages",n) : []);
        if (!page) throw Error("这一轮剩余视频已不足以组成新的 50 个。候选库每 6 小时补充一次，也可以回看上一批。");
        if (await commit(n,page)) return {n:n+1,page};
      }
      throw Error("另一个窗口也在换片，请再试一次。");
    }
    return navigator.locks ? navigator.locks.request("chuangwai-public-draw",draw) : draw();
  }
  return {fresh,read,topics};
})();
