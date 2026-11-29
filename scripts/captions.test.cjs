const test = require("node:test");
const assert = require("node:assert/strict");
const {fromPlayer, fromPublisher} = require("./captions");
const id = "example0001";
function player(tracks, languages, status = "OK") {
  return {playabilityStatus:{status},videoDetails:{videoId:id}, captions:{playerCaptionsTracklistRenderer:{
    captionTracks:tracks, translationLanguages:languages.map(languageCode => ({languageCode}))
  }}};
}
test("Chinese track or an actual translatable track and Chinese target", () => {
  const track = {languageCode:"fr",isTranslatable:true};
  assert.equal(fromPlayer(player([{languageCode:"zh-Hant"}],[]),id),"track");
  assert.equal(fromPlayer(player([track],["de","zh-Hans"]),id),"translate");
  assert.equal(fromPlayer(player([track],["de"]),id),null);
  assert.equal(fromPlayer(player([{...track,isTranslatable:false}],["zh-Hans"]),id),null);
  assert.equal(fromPlayer(player([],["zh-Hans"]),id),null);
  assert.equal(fromPlayer(player([track],["zh-Hans"],"LOGIN_REQUIRED"),id),null);
  assert.equal(fromPlayer(player([track],["zh-Hans"]),"other"),null);
});
test("publisher evidence requires CC and an explicit Chinese subtitle statement", () => {
  assert.equal(fromPublisher(true,"手工艺【CC中文字幕】"),"publisher");
  assert.equal(fromPublisher(true,"Short film","Chinese subtitles are available."),"publisher");
  assert.equal(fromPublisher(true,"中文标题", "Turn on CC for subtitles."),null);
  assert.equal(fromPublisher(false,"【CC中文字幕】日常"),null);
  assert.equal(fromPublisher(true,"中英双语访谈","Chinese subtitles coming soon."),null);
  assert.equal(fromPublisher(true,"【中文字幕制作教程】"),null);
  assert.equal(fromPublisher(true,"山间散步","点 CC 字幕，自动翻译 → 选择中文（简体）"),"publisher-translate");
  assert.equal(fromPublisher(true,"山间散步","Subtitles: auto-translate → German."),null);
});
