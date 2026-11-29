const fs = require("node:fs/promises");
const path = require("node:path");
const finder = require("./youtube.js");

const site = path.join(__dirname, "..", "site");
const catalogFile = path.join(site, "catalog.json");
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
  const known = new Set(previous.map(r => r.id));
  const langs = finder.shuffle(finder.languages);
  const topics = finder.shuffle(finder.topics.map((_, index) => index));
  const added = [];
  for (let i = 0; i < langs.length; i += 2) {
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
  if (!added.length) throw Error("本次未取得新候选，保留上一份已发布的候选库。");
  for (let i = 0; i < added.length; i += 5) {
    await Promise.allSettled(added.slice(i,i+5).map(cacheCover));
  }
  const videos = [...previous, ...added].slice(-limit);
  const text = '{"updatedAt":' + JSON.stringify(new Date().toISOString()) + ',"videos":[\n' +
    videos.map(v => JSON.stringify(v)).join(",\n") + '\n]}\n';
  await fs.writeFile(catalogFile + ".tmp", text);
  await fs.rename(catalogFile + ".tmp", catalogFile);
  const retained = new Set(videos.map(r => r.id));
  for (const row of previous) {
    if (row.coverLocal && !retained.has(row.id)) await fs.rm(path.join(site, "covers", row.id + ".jpg"), {force:true});
  }
  console.log("新增", added.length, "个视频；候选库共", videos.length, "个视频。");
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
