const fs = require("node:fs/promises");
const path = require("node:path");
const finder = require("./youtube.js");
const {collectCaptioned} = require("./collect-captioned.cjs");
const {titleLanguage} = require("./captions.js");

const site = path.join(__dirname, "..", "site");
const catalogFile = path.join(site, "catalog.json");
const refillFile = path.join(site, "refill.json");
const limit = 4000;

async function cacheCover(row) {
  const file = path.join(site, "covers", row.id + ".jpg");
  const response = await fetch("https://i.ytimg.com/vi/" + row.id + "/mqdefault.jpg", {signal: AbortSignal.timeout(12000)});
  if (!response.ok) throw Error("封面暂时不可用");
  const bytes = Buffer.from(await response.arrayBuffer());
  if (bytes.length < 400 || bytes.length > 800000 || bytes[0] !== 0xff || bytes[1] !== 0xd8) throw Error("无效的 JPEG 封面");
  await fs.writeFile(file, bytes);
  row.coverLocal = true;
}

async function main() {
  const previous = JSON.parse(await fs.readFile(catalogFile, "utf8")).videos;
  const reserve = JSON.parse(await fs.readFile(refillFile, "utf8")).videos;
  const known = new Set([...previous,...reserve].filter(r=>!r.captionOnly).map(r => r.id));
  const byId = new Map(previous.map(r=>[r.id,r]));
  const langs = finder.shuffle(finder.languages);
  const topics = finder.shuffle(finder.topics.map((_, index) => index));
  const added = [],seed=process.argv.includes("--seed-captions");
  // A separate caption search keeps the on-demand list useful when the public batch is exhausted.
  const spare = await collectCaptioned([...previous,...reserve],seed?16:3);
  for (let i = 0; !seed && i < langs.length; i += 2) {
    const groups = await Promise.allSettled(langs.slice(i,i+2).map((language, offset) =>
      finder.cohort(language, topics[(i + offset) % topics.length], 4, known)));
    for (const group of groups) {
      if (group.status === "rejected") { console.warn("检索失败", group.reason.message); continue; }
      for (const row of group.value) {
        if (known.has(row.id) || !/^[\w-]{11}$/.test(row.id) || !row.zh || !row.lang || row.peers < 5 || row.views < Math.max(5000, row.cutoff)) continue;
        known.add(row.id);
        added.push(row);
      }
    }
  }
  const captioned = await collectCaptioned([...previous,...added,...reserve,...spare],seed ? 48 : 8);
  for (const row of captioned) {
    const normal = added.find(r=>r.id===row.id);
    if(normal) normal.captions=row.captions;
    else added.push(row);
  }
  let changedCaptions=0;
  if(previous.length){
    const count=Math.min(seed ? 72 : 24,previous.length);
    const start=(Math.floor(Date.now()/21600000)*count)%previous.length;
    const sample=Array.from({length:count},(_,i)=>previous[(start+i)%previous.length]);
    for(let n=0;n<sample.length;n+=3) {
      await Promise.allSettled(sample.slice(n,n+3).map(async row=>{
        const result=await finder.inspectCaptions(row.id);
        if(result.kind){
          row.captions={kind:result.kind,code:result.code,checked:new Date().toISOString().slice(0,10)};
          changedCaptions++;
        }else if(result.listed && row.captions){delete row.captions;changedCaptions++;}
      }));
    }
  }
  if (!added.length && !changedCaptions && !spare.length) throw Error("本次没有新候选或已确认的字幕更新，保留上一份已发布的候选库。");
  const collected=[...added,...spare];
  for (let i = 0; i < collected.length; i += 5) {
    await Promise.allSettled(collected.slice(i,i+5).map(cacheCover));
  }
  const backupById=new Map(reserve.map(row=>[row.id,row]));
  let normalCount=0;
  for(const row of collected){
    const prior=byId.get(row.id);
    const backup=backupById.get(row.id);
    if(!prior && (backup || spare.includes(row) || (!row.captionOnly && ++normalCount%5===0))){
      const record=backup && !backup.captionOnly && row.captionOnly?{...backup,captions:row.captions}:{...row,captions:row.captions||backup?.captions};
      backupById.delete(row.id);
      backupById.set(row.id,record);
      continue;
    }
    const merged=row.captionOnly && prior && !prior.captionOnly
      ? {...prior,captions:row.captions,coverLocal:row.coverLocal || prior.coverLocal}
      : {...row,captions:row.captions || prior?.captions,coverLocal:row.coverLocal || prior?.coverLocal};
    byId.delete(row.id);
    byId.set(row.id,merged);
  }
  const all=[...byId.values()];
  const backups=[...backupById.values()].filter(r=>!byId.has(r.id));
  const regularReserve=backups.filter(r=>!r.captionOnly).slice(-200), captionReserve=backups.filter(r=>r.captionOnly).slice(-100);
  const reserveVideos=[...regularReserve,...captionReserve];
  const videos=[...all.filter(r=>!r.captionOnly).slice(-(limit-regularReserve.length)),...all.filter(r=>r.captionOnly).slice(-(1000-captionReserve.length))];
  for(const row of [...videos,...reserveVideos])if(row.captionOnly && !row.audio)row.lang=titleLanguage(row.title,row.lang);
  const text = '{"updatedAt":' + JSON.stringify(new Date().toISOString()) + ',"videos":[\n' +
    videos.map(v => JSON.stringify(v)).join(",\n") + '\n]}\n';
  await fs.writeFile(catalogFile + ".tmp", text);
  await fs.rename(catalogFile + ".tmp", catalogFile);
  await fs.writeFile(refillFile,JSON.stringify({videos:reserveVideos})+"\n");
  const retained = new Set([...videos,...reserveVideos].map(r => r.id));
  for (const row of [...previous,...reserve,...collected]) {
    if (row.coverLocal && !retained.has(row.id)) await fs.rm(path.join(site, "covers", row.id + ".jpg"), {force:true});
  }
  console.log("本次采集", collected.length, "个视频，常规片单",videos.length,"个，备用片单",reserveVideos.length,"个。");
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
