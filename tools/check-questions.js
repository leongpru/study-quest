/*
 * 題庫檢查工具：node tools/check-questions.js
 * 檢查 questions.js 的格式、答案索引、選項是否重複、編號是否重複，
 * 以及「去掉標籤前綴後」同科題幹是否重複。
 * 門檻：每科真正不同題目至少 1,000 題，且初／中／高階各至少 200 題。
 * 另外檢查：grade 1～6 與 tier 對應（1–2→初階、3–4→中階、5–6→高階），
 * 以及用標籤前綴（例如「總複習第 3 題：」「課堂複習：」）灌水的情況。
 */
var fs = require("fs");
var path = require("path");
var src = fs.readFileSync(path.join(__dirname, "..", "js", "questions.js"), "utf8");
var window = {};
new Function("window", src)(window);
var bank = window.QUESTION_BANK || [];
var subjects = ["math", "chinese", "english", "science", "social"];

// 只去掉「標籤型」前綴：前綴裡沒有數字、英文字母或引號內容，且以冒號結尾，
// 或是「第 N 題」「練習N」「題組A」這類序號標籤。
// 不會誤刪「比的比值：10：30」或英文對話「A: Hello!」這類題目本身的內容。
var FILLER_WORDS = /(練習|複習|復習|測驗|整理|挑戰|導向|加強|題組|觀念|填空|小試|回家|隨堂|重點|補充|能力|素養|基礎|課堂|總複習|卷|題)/;
function isLabel(prefix) {
  var p = prefix.trim();
  if (!p || p.length > 12) return false;
  if (/[「」『』《》]/.test(p)) return false;
  if (/第\s*[0-9０-９一二三四五六七八九十]+\s*題/.test(p)) return true;
  if (/[A-Za-z]/.test(p) && !/題組|練習|卷/.test(p)) return false;
  if (/[0-9０-９]/.test(p) && !/(練習|卷|題組|複習)\s*[0-9０-９]+$/.test(p)) return false;
  return FILLER_WORDS.test(p);
}
function stripLabels(stem) {
  var s = String(stem).trim();
  for (var guard = 0; guard < 5; guard++) {
    var m = s.match(/^([^：:]{1,14})[：:]\s*/);
    if (!m || !isLabel(m[1])) break;
    s = s.slice(m[0].length).trim();
  }
  return s.replace(/\s+/g, "");
}
function expectedTier(g) { return g <= 2 ? 1 : g <= 4 ? 2 : 3; }

var ids = {};
var stems = {};
var errors = [];
var raw = {}, distinct = {}, tierDistinct = {}, grades = {}, prefixed = {};
subjects.forEach(function (s) { raw[s] = 0; distinct[s] = {}; tierDistinct[s] = { 1: {}, 2: {}, 3: {} }; grades[s] = {}; prefixed[s] = 0; });

bank.forEach(function (q, i) {
  var where = q.id || ("第 " + (i + 1) + " 筆");
  if (!q.id) errors.push(where + "：缺少 id");
  if (ids[q.id]) errors.push(where + "：id 重複");
  ids[q.id] = true;
  if (subjects.indexOf(q.subject) < 0) { errors.push(where + "：subject 不正確"); return; }
  if ([1, 2, 3].indexOf(q.tier) < 0) errors.push(where + "：tier 必須是 1、2 或 3");
  if (q.grade != null) {
    if (!Number.isInteger(q.grade) || q.grade < 1 || q.grade > 6) errors.push(where + "：grade 必須是 1～6");
    else if (expectedTier(q.grade) !== q.tier) errors.push(where + "：grade " + q.grade + " 與 tier " + q.tier + " 不符");
    grades[q.subject][q.grade] = (grades[q.subject][q.grade] || 0) + 1;
  }
  var stem = String(q.question || "").trim();
  if (!stem) errors.push(where + "：題目是空的");
  var core = stripLabels(stem);
  if (core !== stem.replace(/\s+/g, "")) prefixed[q.subject]++;
  if (!core) errors.push(where + "：去掉標籤後題目是空的");
  var sk = q.subject + "::" + core;
  if (stems[sk]) errors.push(where + "：去掉標籤後與 " + stems[sk] + " 是同一題");
  stems[sk] = where;
  if (!Array.isArray(q.options) || q.options.length !== 4) errors.push(where + "：必須有 4 個選項");
  else {
    var set = {};
    q.options.forEach(function (o) {
      var t = String(o == null ? "" : o).trim();
      if (!t) errors.push(where + "：有空白選項");
      set[t] = true;
    });
    if (Object.keys(set).length !== 4) errors.push(where + "：選項內容重複");
  }
  if (!Number.isInteger(q.answerIndex) || q.answerIndex < 0 || q.answerIndex > 3) errors.push(where + "：answerIndex 必須是 0–3");
  if (!q.explanation || !String(q.explanation).trim()) errors.push(where + "：缺少解釋");

  raw[q.subject]++;
  distinct[q.subject][core] = true;
  if (tierDistinct[q.subject][q.tier]) tierDistinct[q.subject][q.tier][core] = true;
});

subjects.forEach(function (s) {
  var d = Object.keys(distinct[s]).length;
  if (d < 1000) errors.push(s + "：真正不同的題目只有 " + d + " 題，少於 1000 題");
  [1, 2, 3].forEach(function (t) {
    var c = Object.keys(tierDistinct[s][t]).length;
    if (c < 200) errors.push(s + " 難度 " + t + "：真正不同的題目只有 " + c + " 題，少於 200 題");
  });
  if (prefixed[s] > 0 && raw[s] - d > 0) errors.push(s + "：有 " + prefixed[s] + " 題帶標籤前綴，去掉後少了 " + (raw[s] - d) + " 題（疑似灌水）");
});

console.log("題目總數：" + bank.length);
subjects.forEach(function (s) {
  var d = Object.keys(distinct[s]).length;
  console.log("[" + s + "] 真正不同 " + d + " 題（原始 " + raw[s] + "）" +
    "（初階 " + Object.keys(tierDistinct[s][1]).length +
    " / 中階 " + Object.keys(tierDistinct[s][2]).length +
    " / 高階 " + Object.keys(tierDistinct[s][3]).length + "）" +
    " 年級 " + [1, 2, 3, 4, 5, 6].map(function (g) { return "小" + g + "=" + (grades[s][g] || 0); }).join(" "));
});
if (errors.length) {
  console.log("發現問題（共 " + errors.length + " 筆，顯示前 25 筆）：");
  errors.slice(0, 25).forEach(function (e) { console.log("  - " + e); });
  process.exit(1);
}
console.log("全部檢查通過 ✔");
