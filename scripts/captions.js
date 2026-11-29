const chinese = code => /^zh(?:$|[-_])/i.test(code || "");
function preferredChinese(list) {
  const codes=(list||[]).map(item=>item.languageCode).filter(chinese);
  return codes.find(code=>/^zh[-_](?:Hans|CN|SG)(?:$|[-_])/i.test(code)) || codes[0];
}

function fromPlayer(player, id) {
  if (player?.playabilityStatus?.status !== "OK" || player.videoDetails?.videoId !== id) return null;
  const list = player.captions?.playerCaptionsTracklistRenderer;
  const tracks = list?.captionTracks || [];
  if (tracks.some(t => chinese(t.languageCode))) return "track";
  if (tracks.some(t => t.isTranslatable === true) && list?.translationLanguages?.some(t => chinese(t.languageCode))) return "translate";
  return null;
}

// The CC badge alone does not identify any language. Pair it with a specific
// affirmative caption declaration in the original title or creator's instructions.
function fromPublisher(hasCC, originalTitle, description = "") {
  if (!hasCC) return null;
  const zh = "(?:(?:繁體|繁体|简体|簡體)?中文|繁中|簡中|简中|中英(?:文|雙語|双语)?|英中(?:文)?|中日(?:文)?|中韓(?:文)?)字幕";
  const tag = new RegExp("(?:[【\\[（(｜|／/]\\s*(?:CC\\s*)?" + zh + "|(?:CC\\s*[-:：｜|]?\\s*|附(?:有)?|提供)" + zh + "|" + zh + "\\s*[（(]?CC\\b|[【\\[(]Chinese (?:subtitles|captions)[】\\])]|\\bwith Chinese (?:subtitles|captions)\\b)", "i");
  const instruction = new RegExp("(?:請|请|可)(?:點擊|点击|開啟|开启|打開|打开|選擇|选择|啟用|启用)\\s*(?:CC\\s*)?" + zh + "|(?:Chinese (?:subtitles|captions) (?:are )?available|subtitles? (?:available )?in (?:simplified |traditional )?Chinese)\\b", "i");
  const negative = /無字幕|无字幕|未提供|不提供|還沒|还没|暂无|暫無|尚無|尚无|即將|即将|no Chinese|without Chinese|not available|coming soon|字幕(?:製作|制作|教學|教程|工具)|如何.{0,12}(?:字幕|翻譯|翻译)|how to.{0,24}(?:subtitles|captions)/i;
  if (negative.test(originalTitle)) return null;
  if (tag.test(originalTitle)) return "publisher";
  const lines=description.split(/\r?\n/).filter(s=>!negative.test(s));
  const toChinese=/自[動动]翻[譯译]\s*(?:(?:[，,、:：→＞>\s-]|再|然后|然後|选择|選擇|点击|點擊|成|为|為|到|「|“|【){0,12})(?:(?:简体|簡體|繁體|繁体)?中文|汉语|漢語)|auto[- ]translate\s*(?:(?:[→>:,\s-]|then |select |choose |to ){0,10})(?:simplified |traditional )?Chinese/i;
  if (lines.some(s=>toChinese.test(s) && /字幕|captions|subtitles|\bCC\b/i.test(s))) return "publisher-translate";
  return lines.some(s=>instruction.test(s)) ? "publisher" : null;
}

// Caption searches often return multilingual titles. Some translation responses
// label clearly CJK titles as English; use strong script evidence in those cases.
function titleLanguage(title, detected) {
  if (detected !== "en") return detected;
  const text=title.replace(/[【\[(（][^】\])）]{0,60}(?:字幕|subtitles|\bCC\b)[^】\])）]{0,30}[】\])）]/gi,"");
  const count=re=>(text.match(re)||[]).length;
  const letters=Math.max(1,count(/\p{L}/gu));
  if (count(/\p{Script=Hangul}/gu)>letters*.35) return "ko";
  if (count(/[\p{Script=Hiragana}\p{Script=Katakana}]/gu)>letters*.18) return "ja";
  if (count(/\p{Script=Han}/gu)>letters*.55 && /[的了與与們们這这個个體体語语嗎吗將将從从麼么你我她他裡里來来為为國国學学]/u.test(text)) return "zh";
  return detected;
}
module.exports = {fromPlayer, fromPublisher, preferredChinese, titleLanguage};
