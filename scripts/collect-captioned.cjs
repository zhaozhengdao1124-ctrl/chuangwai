const finder = require("./youtube.js");

async function collectCaptioned(previous, rounds = 6) {
  const zh = finder.languages.find(l => l.code === "zh");
  const en = finder.languages.find(l => l.code === "en");
  const languages=finder.shuffle(finder.languages.filter(l=>l.code!=="zh"));
  const topics = finder.shuffle(finder.topics.map((_, i) => i));
  const keywords=["木工","旅行","野生動物","音樂","建築","料理","科普","運動","製造","動畫","人物訪談","程式設計","舞台","鐵路","海洋","日常"];
  const queryStyles = finder.shuffle([
    i => 'CC中文字幕 ' + keywords[i],
    i => '【中文字幕】 ' + zh.terms[i],
    i => '"Chinese subtitles" ' + en.terms[i],
    i => '中英字幕 ' + keywords[i],
    i => 'CC 中文字幕 ' + en.terms[i],
    i => 'CC 中文字幕 ' + keywords[i]+' 紀錄',
    i => '繁體中文字幕 ' + keywords[i]
  ]);
  const known = new Set(previous.filter(v => v.captions).map(v => v.id));
  const added = [];
  for (let n = 0; n < rounds; n += 2) {
    const jobs = Array.from({length: Math.min(2, rounds - n)}, (_, offset) => {
      const i = n+offset, topic = topics[i % topics.length];
      const international=i%4===3;
      const language=international?languages[Math.floor(i/4)%languages.length]:zh;
      const query=international?language.terms[topic]:queryStyles[(i + Math.floor(i / topics.length)) % queryStyles.length](topic);
      return finder.cohort(language,topic,4,known,query);
    });
    for (const result of await Promise.allSettled(jobs)) {
      if (result.status !== "fulfilled") { console.warn("字幕检索失败",result.reason.message); continue; }
      for (const row of result.value) if (!known.has(row.id)) { known.add(row.id); added.push(row); }
    }
    console.log("字幕检索",Math.min(n+2,rounds),"/",rounds,"已找到",added.length);
  }
  return added;
}
module.exports = {collectCaptioned};
