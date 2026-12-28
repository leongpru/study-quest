/*
 * help.js — 全局「❓ 說明」功能模組
 * 在首頁及每一個頁面右下角顯示固定說明按鈕，並根據目前所在畫面
 * （標題／營地／戰鬥／商店／隊伍／其他）自動切換到最相關的說明分頁。
 */
(function () {
  "use strict";

  var HELP_TABS = [
    {
      id: "quick",
      title: "快速上手",
      html:
        "<h3>🎮 如何開始與繼續遊玩</h3>" +
        "<ol>" +
        "<li><b>首頁</b>：第一次遊玩請按「開始冒險」，輸入名字並選一隻初始精靈；若已有進度，按「繼續冒險」就會接著玩。</li>" +
        "<li><b>分岔地圖（爬塔）</b>（地圖上的「🎓 學識試煉」可答題拿獎勵、「🃏 錯題補給」可複習拿增益；商店不在地圖上，隨時可在營地右側按「🪙 商店」開啟）：在營地左側地圖點選亮起的可前往節點（怪物、精英、休息、學識試煉、錯題補給、寶箱、問號事件），再按「進入」。試煉途中按「暫時關閉」不會換題，再進入仍是同一條題。</li>" +
        "<li><b>同層刷怪</b>：覺得目前樓層有點吃力，可以點「🔁 同層刷怪」練等級與賺金幣（不會前進地圖，也不會重複加年度榜分數）。</li>" +
        "<li><b>換裝置繼續玩</b>：點「💾 存檔轉移」可複製完整存檔碼（保留錯題筆記、圖鑑與五科進度），或下載 <code>.json</code> 存檔檔做長期備份。</li>" +
        "</ol>"
    },
    {
      id: "battle",
      title: "戰鬥與屬性",
      html:
        "<h3>⚔️ 戰鬥操作與特色</h3>" +
        "<ul>" +
        "<li><b>答題發動行動</b>：選擇「攻擊、防禦、治療、特技、捕捉」後，回答一題五科題目。第一次答對發揮完整威力；第二次答對效果減半。</li>" +
        "<li><b>屬性對應科目</b>：使用屬性特殊技能時，只會出現對應科目的題目；「普通攻擊」則是五科隨機出題。<ul>" +
        "<li>雷＝數學｜水＝國語（含治療）｜風＝英語｜草＝自然｜土＝社會</li></ul></li>" +
        "<li><b>連擊暴擊</b>：連續答對題目會累積連擊，提高暴擊率，暴擊時傷害 <b>×2</b>！</li>" +
        "<li><b>捕捉精靈</b>：頭目以外的野生精靈，當 HP 低於門檻（顯示「可捕捉！」）時，可用精靈球收服。</li>" +
        "<li><b>第三幕起提醒</b>：第三幕與終幕不能使用提示卡，且頭目前 5 列為「魔王前哨」，答錯會受到額外傷害。</li>" +
        "<li><b>鍵盤快捷鍵</b>：戰鬥中可按數字鍵 <code>1–8</code> 選指令，答題時按 <code>1–4</code> 選答案，按 <code>Enter</code>／空白鍵繼續對話。</li>" +
        "</ul>"
    },
    {
      id: "features",
      title: "遊戲特色",
      html:
        "<h3>✨ 五大特色系統</h3>" +
        "<ul>" +
        "<li><b>五科全能進度</b>：五科均衡答對達到門檻，會提升「全體能力倍率」，讓整支隊伍變強。</li>" +
        "<li><b>培育與進化</b>：每隻精靈都有種族值、個體值（IV）、努力值（EV）與性格。答對對應科目並提升等級即可進化！</li>" +
        "<li><b>錯題筆記</b>：答錯兩次的題目會自動存進「錯題筆記」，隨時可以複習。</li>" +
        "<li><b>保管箱換金幣</b>：隊伍放滿後的精靈會送到保管箱；不再需要的可以換成少量金幣（1～4 金）。</li>" +
        "<li><b>🏆 年度排行榜</b>：每年 1 月 1 日重新計算賽季。依擊敗怪物級別、數量、新到達樓層與通關幕數計分，<b>重複刷同一樓層的怪物不算分</b>，公平又好玩！</li>" +
        "</ul>"
    },
    {
      id: "save",
      title: "存檔與常見問題",
      html:
        "<h3>💾 存檔與疑難排解</h3>" +
        "<ul>" +
        "<li><b>進度會不會不見？</b>：遊戲會自動存檔在瀏覽器。建議定期用「💾 存檔轉移 → 下載存檔檔」備份 <code>.json</code> 檔，最安心。</li>" +
        "<li><b>存檔碼太長怎麼辦？</b>：完整版存檔碼會保留所有錯題筆記、圖鑑與培育資料，若通訊軟體截斷了，請改傳 <code>.json</code> 存檔檔。</li>" +
        "<li><b>沒有精靈球卡關？</b>：如果所有球都用完了，進入戰鬥道具或重新載入時會自動補 1 顆基本精靈球。</li>" +
        "<li><b>逃跑會怎樣？</b>：逃跑會退回營地、停在原本的階梯並回滿 HP，不會推進進度。</li>" +
        "</ul>"
    }
  ];

  function detectDefaultTab() {
    var view = window.GameDebug && window.GameDebug.getView ? window.GameDebug.getView() : "title";
    if (view === "battle") return "battle";
    if (view === "title" || view === "name" || view === "starter") return "quick";
    return "features";
  }

  function openHelpModal(tabId) {
    var old = document.getElementById("global-help-modal");
    if (old) old.remove();

    var activeTab = tabId || detectDefaultTab();
    var bd = document.createElement("div");
    bd.className = "modal-backdrop";
    bd.id = "global-help-modal";
    bd.style.zIndex = "9999";

    function render(currentId) {
      var tabObj = HELP_TABS.filter(function (t) { return t.id === currentId; })[0] || HELP_TABS[0];
      var tabsHtml = HELP_TABS.map(function (t) {
        var cls = "btn btn-small" + (t.id === currentId ? " btn-primary" : "");
        return '<button class="' + cls + '" data-help-tab="' + t.id + '">' + t.title + "</button>";
      }).join("");

      bd.innerHTML =
        '<div class="modal" role="dialog" aria-modal="true" aria-label="遊戲說明" style="max-width:680px">' +
        '<div class="modal-head"><h2>❓ 遊戲說明與攻略</h2><button class="btn btn-small" id="help-close">關閉</button></div>' +
        '<div class="modal-body" style="line-height:1.65;font-size:14px">' +
        '<div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:12px;padding-bottom:8px;border-bottom:2px dashed #c9bd97">' + tabsHtml + "</div>" +
        '<div class="help-content">' + tabObj.html + "</div>" +
        "</div>" +
        '<div class="modal-foot"><button class="btn btn-primary" id="help-ok">我知道了</button></div>' +
        "</div>";

      var closeBtn = bd.querySelector("#help-close");
      var okBtn = bd.querySelector("#help-ok");
      if (closeBtn) closeBtn.onclick = closeHelp;
      if (okBtn) okBtn.onclick = closeHelp;
      Array.prototype.slice.call(bd.querySelectorAll("[data-help-tab]")).forEach(function (b) {
        b.onclick = function () { render(b.getAttribute("data-help-tab")); };
      });
    }

    function closeHelp() {
      if (bd.parentNode) bd.remove();
    }

    bd.onclick = function (ev) {
      if (ev.target === bd) closeHelp();
    };

    render(activeTab);
    document.body.appendChild(bd);
  }

  /* v3.8.9：首頁已有「❓ 遊戲說明」掣，而且右下角浮動掣會遮住署名「by 房靖軒 的舅舅」，
     所以在首頁隱藏浮動掣；其他畫面照常顯示。 */
  function syncFloatingButton() {
    var btn = document.getElementById("global-help-fab");
    if (!btn) return;
    var onTitle = !!document.querySelector("#screen .title-scene");
    btn.style.display = onTitle ? "none" : "";
  }

  function watchScreen() {
    var screen = document.getElementById("screen");
    if (screen && typeof MutationObserver === "function") {
      new MutationObserver(syncFloatingButton).observe(screen, { childList: true });
    }
    syncFloatingButton();
  }

  function injectFloatingButton() {
    if (document.getElementById("global-help-fab")) return;
    var btn = document.createElement("button");
    btn.id = "global-help-fab";
    btn.type = "button";
    btn.className = "btn btn-small";
    btn.textContent = "❓ 說明";
    btn.title = "隨時查看遊戲說明與玩法";
    btn.setAttribute("aria-label", "開啟遊戲說明");
    btn.style.cssText =
      "position:fixed;right:16px;bottom:16px;z-index:9000;" +
      "border-radius:999px;padding:8px 14px;font-weight:800;" +
      "box-shadow:0 4px 12px rgba(0,0,0,0.28);background:#fff6d6;color:#3b2f1e;border:2px solid #8a6d3b;";
    btn.onclick = function () { openHelpModal(); };
    document.body.appendChild(btn);
    watchScreen();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", injectFloatingButton);
  } else {
    injectFloatingButton();
  }

  // Also add Escape key close support
  document.addEventListener("keydown", function (ev) {
    if (ev.key === "Escape") {
      var m = document.getElementById("global-help-modal");
      if (m) m.remove();
    }
  });

  window.GameHelp = { open: openHelpModal };
})();
