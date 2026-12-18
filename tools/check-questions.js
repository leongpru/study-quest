/*
 * 題庫檢查工具：node tools/check-questions.js
 * 檢查 questions.js 的格式、答案索引、選項是否重複、編號是否重複，並統計各科各難度題數。
 */
var fs = require("fs");
var path = require("path");
var src = fs.readFileSync(path.join(__dirname, "..", "js", "questions.js"), "utf8");
var window = {};
new Function("window", src)(window);
var bank = window.QUESTION_BANK || [];
var subjects = ["math", "chinese", "english", "science", "social"];
var ids = {};
var errors = [];
var counts = {};
bank.forEach(function (q, i) {
  var where = q.id || ("第 " + (i + 1) + " 筆");
  if (!q.id) errors.push(where + "：缺少 id");
  if (ids[q.id]) errors.push(where + "：id 重複");
  ids[q.id] = true;
  if (subjects.indexOf(q.subject) < 0) errors.push(where + "：subject 不正確");
  if ([1, 2, 3].indexOf(q.tier) < 0) errors.push(where + "：tier 必須是 1、2 或 3");
  if (!q.question || !String(q.question).trim()) errors.push(where + "：題目是空的");
  if (!Array.isArray(q.options) || q.options.length !== 4) errors.push(where + "：必須有 4 個選項");
  else {
    var set = {};
    q.options.forEach(function (o) { if (!String(o).trim()) errors.push(where + "：有空白選項"); set[String(o).trim()] = true; });
    if (Object.keys(set).length !== 4) errors.push(where + "：選項內容重複");
  }
  if (!Number.isInteger(q.answerIndex) || q.answerIndex < 0 || q.answerIndex > 3) errors.push(where + "：answerIndex 必須是 0–3");
  if (!q.explanation || !String(q.explanation).trim()) errors.push(where + "：缺少解釋");
  var k = q.subject + " / 難度 " + q.tier;
  counts[k] = (counts[k] || 0) + 1;
});
subjects.forEach(function (s) {
  var total = bank.filter(function (q) { return q.subject === s; }).length;
  if (total < 20) errors.push(s + "：只有 " + total + " 題，少於 20 題");
});
console.log("題目總數：" + bank.length);
Object.keys(counts).sort().forEach(function (k) { console.log("  " + k + "：" + counts[k] + " 題"); });
if (errors.length) { console.log("發現問題："); errors.forEach(function (e) { console.log("  - " + e); }); process.exit(1); }
console.log("全部檢查通過 ✔");
