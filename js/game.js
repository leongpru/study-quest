/*
 * game.js — 學識精靈地下城 主程式
 * ---------------------------------------------------------
 * 畫面流程：標題 → 命名 → 選擇初始精靈 → 營地（地下城入口） → 戰鬥 → 回到營地
 * 存檔：每次狀態改變都自動寫入 localStorage。
 */
(function () {
  "use strict";

  var CFG = window.GAME_CONFIG;
  var D = window.GAME_DATA;
  var SUBJECTS = D.SUBJECTS;
  var SPECIES = D.SPECIES;
  var screenEl = document.getElementById("screen");

  /* ======================= 小工具 ======================= */
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function rand(a, b) { return a + Math.random() * (b - a); }
  function randInt(n) { return Math.floor(Math.random() * n); }
  function pick(arr) { return arr[randInt(arr.length)]; }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function wait(ms) {
    var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    return new Promise(function (r) { setTimeout(r, reduce ? Math.min(ms, 120) : ms); });
  }
  function $(sel, root) { return (root || screenEl).querySelector(sel); }
  function $all(sel, root) { return Array.prototype.slice.call((root || screenEl).querySelectorAll(sel)); }

  function speciesOf(mon) { return SPECIES[mon.sid]; }
  function subjectOfSpecies(sid) { return SPECIES[sid].subject; }
  function elementOfSpecies(sid) { return SUBJECTS[SPECIES[sid].subject].element; }
  function elementName(el) {
    for (var k in SUBJECTS) if (SUBJECTS[k].element === el) return SUBJECTS[k].elementName;
    return el;
  }
  function subjectTag(subjectKey) {
    var s = SUBJECTS[subjectKey];
    return '<span class="tag" style="background:' + s.color + '">' + s.name + "・" + s.elementName + "</span>";
  }
  function elementTagByElement(el) {
    return subjectTag(D.ELEMENT_SUBJECT[el]);
  }

  function spriteEl(name, scale, opts) {
    return window.Sprites.spriteCanvas(name, scale, opts);
  }
  function mountSprite(container, name, scale, opts) {
    container.innerHTML = "";
    container.appendChild(spriteEl(name, scale, opts));
  }

  /* ======================= 存檔 ======================= */
  var state = null;     // 永久進度
  var battle = null;    // 戰鬥進行中的狀態
  var view = "title";   // title | name | starter | hub | battle

  function newState(name) {
    return {
      version: CFG.SAVE_VERSION,
      trainerName: name || CFG.DEFAULT_TRAINER_NAME,
      party: [],
      box: [],
      dexSeen: {},
      dexCaught: {},
      subjectCorrect: { math: 0, chinese: 0, english: 0, science: 0, social: 0 },
      unlockedFloor: 1,
      clearedFloors: [],
      wrongNotes: [],
      recentQuestions: [],
      settings: { sound: true },
      nextUid: 1,
      champion: false,
      battlesWon: 0,
      savedBattle: null
    };
  }

  function save() {
    if (!state) return;
    try {
      state.savedBattle = battle && !battle.over ? battle : null;
      localStorage.setItem(CFG.SAVE_KEY, JSON.stringify(state));
    } catch (e) { /* 無痕模式或空間不足時略過 */ }
  }

  function load() {
    try {
      var raw = localStorage.getItem(CFG.SAVE_KEY);
      if (!raw) return null;
      var s = JSON.parse(raw);
      if (!s || !s.party || !s.party.length) return null;
      var base = newState(s.trainerName);
      for (var k in base) if (s[k] === undefined) s[k] = base[k];
      return s;
    } catch (e) { return null; }
  }

  function hasSave() { return !!load(); }

  /* ======================= 精靈資料 ======================= */
  function makeMon(sid, level) {
    var mon = { uid: state.nextUid++, sid: sid, level: level || 5, hp: 1 };
    mon.hp = maxHp(mon);
    return mon;
  }
  function maxHp(mon) {
    var sp = SPECIES[mon.sid];
    var base = sp.line === "boss" ? 40 : 24;
    return Math.round(base + mon.level * 3 + sp.stage * 6);
  }
  function atkOf(mon) {
    var sp = SPECIES[mon.sid];
    return 7 + mon.level * 0.9 + sp.stage * 2.5 + (sp.line === "boss" ? 3 : 0);
  }
  function defOf(mon) {
    var sp = SPECIES[mon.sid];
    return 5 + mon.level * 0.5 + sp.stage * 1.5;
  }

  function allOwned() { return state.party.concat(state.box); }

  function addCaught(mon) {
    state.dexCaught[mon.sid] = true;
    state.dexSeen[mon.sid] = true;
    if (state.party.length < CFG.PARTY_MAX) { state.party.push(mon); return "party"; }
    state.box.push(mon);
    return "box";
  }

  /* ======================= 屬性相剋 ======================= */
  // 回傳 { mult, label }
  function effectiveness(attEl, defEl) {
    if (D.ELEMENT_BEATS[attEl] === defEl) return { mult: CFG.TYPE_MULTIPLIER.SUPER, label: "效果絕佳！" };
    if (D.ELEMENT_BEATS[defEl] === attEl) return { mult: CFG.TYPE_MULTIPLIER.NOT_VERY, label: "效果不太好……" };
    return { mult: CFG.TYPE_MULTIPLIER.NORMAL, label: "" };
  }

  /* ======================= 進化 ======================= */
  function evoTarget(mon) {
    var sp = SPECIES[mon.sid];
    if (!sp.evolvesTo) return null;
    var count = state.subjectCorrect[sp.subject] || 0;
    if (sp.stage === 1 && count >= CFG.EVOLUTION.STAGE2) return sp.evolvesTo;
    if (sp.stage === 2 && count >= CFG.EVOLUTION.STAGE3) return sp.evolvesTo;
    return null;
  }
  function evoProgress(mon) {
    var sp = SPECIES[mon.sid];
    var count = state.subjectCorrect[sp.subject] || 0;
    if (!sp.evolvesTo) return { text: sp.line === "boss" ? "" : "已是最終階段", pct: 100, count: count };
    var need = sp.stage === 1 ? CFG.EVOLUTION.STAGE2 : CFG.EVOLUTION.STAGE3;
    var from = sp.stage === 1 ? 0 : CFG.EVOLUTION.STAGE2;
    var pct = clamp((count - from) / (need - from), 0, 1) * 100;
    return { text: SUBJECTS[sp.subject].name + "答對 " + count + "／" + need + " 題進化", pct: pct, count: count };
  }

  var evoQueue = [];
  function checkEvolutions() {
    allOwned().forEach(function (mon) {
      var guard = 0;
      var to = evoTarget(mon);
      while (to && guard++ < 3) {
        var fromSid = mon.sid;
        var ratio = mon.hp / maxHp(mon);
        mon.sid = to;
        mon.hp = Math.max(1, Math.round(maxHp(mon) * Math.max(ratio, 0.5)));
        state.dexSeen[to] = true;
        state.dexCaught[to] = true;
        evoQueue.push({ mon: mon, from: fromSid, to: to });
        to = evoTarget(mon);
      }
    });
  }

  function showEvolutionThen(done) {
    if (!evoQueue.length) { done(); return; }
    var ev = evoQueue.shift();
    save();
    window.SFX.play("evolve");
    var ov = document.createElement("div");
    ov.className = "overlay-full";
    ov.id = "evo-overlay";
    var fromSp = SPECIES[ev.from], toSp = SPECIES[ev.to];
    ov.innerHTML =
      "<h2>進化！</h2>" +
      '<div class="evo-stage"><div id="evo-a"></div><div class="evo-arrow">▶</div><div id="evo-b"></div></div>' +
      '<p style="font-size:20px;font-weight:700">恭喜！<b>' + esc(fromSp.name) + "</b> 進化成 <b>" + esc(toSp.name) + "</b>！</p>" +
      "<p>" + esc(toSp.desc) + "</p>" +
      '<button class="btn btn-primary" id="evo-ok">太棒了！</button>';
    screenEl.appendChild(ov);
    mountSprite($("#evo-a", ov), fromSp.sprite, 4);
    var b = spriteEl(toSp.sprite, 5);
    b.className += " sparkle";
    $("#evo-b", ov).appendChild(b);
    $("#evo-ok", ov).focus();
    $("#evo-ok", ov).onclick = function () {
      window.SFX.play("select");
      ov.remove();
      showEvolutionThen(done);
    };
  }

  /* ======================= 題目抽取 ======================= */
  function tierForFloor(floor) {
    for (var i = 0; i < D.FLOORS.length; i++) if (D.FLOORS[i].floor === floor) return D.FLOORS[i].tier;
    return 1;
  }

  // 每次出題時隨機排列選項順序，避免正確答案總是在同一個位置
  function shuffleOptions(q) {
    var idx = [0, 1, 2, 3];
    for (var i = idx.length - 1; i > 0; i--) {
      var j = randInt(i + 1);
      var t = idx[i]; idx[i] = idx[j]; idx[j] = t;
    }
    return {
      id: q.id, subject: q.subject, tier: q.tier, question: q.question,
      options: idx.map(function (k) { return q.options[k]; }),
      answerIndex: idx.indexOf(q.answerIndex),
      explanation: q.explanation
    };
  }

  function drawQuestion(tier) {
    var bank = window.QUESTION_BANK || [];
    var subj = pick(D.SUBJECT_ORDER);
    var recent = state.recentQuestions || [];
    function pool(t, s, avoidRecent) {
      return bank.filter(function (q) {
        return q.tier === t && q.subject === s && (!avoidRecent || recent.indexOf(q.id) < 0);
      });
    }
    var list = pool(tier, subj, true);
    if (!list.length) {
      // 該科此難度最近都出過：換其他科目
      var others = D.SUBJECT_ORDER.filter(function (s) { return s !== subj; });
      for (var i = 0; i < others.length && !list.length; i++) {
        var cand = pool(tier, others[i], true);
        if (cand.length) { list = cand; subj = others[i]; }
      }
    }
    if (!list.length) list = pool(tier, subj, false);
    if (!list.length) list = bank.filter(function (q) { return q.tier === tier; });
    if (!list.length) list = bank;
    var q = shuffleOptions(pick(list));
    recent.push(q.id);
    while (recent.length > CFG.RECENT_QUESTION_MEMORY) recent.shift();
    state.recentQuestions = recent;
    return q;
  }

  /* ======================= 標題 ======================= */
  function renderTitle() {
    view = "title";
    battle = null;
    var saved = load();
    screenEl.innerHTML =
      '<section class="scene title-scene" id="title-scene">' +
      '<div class="title-ground"></div>' +
      '<p class="title-sub">臺灣國小四年級・五科學習冒險</p>' +
      '<h1 class="title-logo">學識精靈<br>地下城</h1>' +
      '<div class="title-cast" id="title-cast"></div>' +
      '<div class="title-menu" id="title-menu"></div>' +
      '<p class="title-foot">方向鍵／數字鍵選擇　Enter 確定　進度會自動存檔</p>' +
      "</section>";
    var cast = $("#title-cast");
    ["m3", "c3", "trainer", "e3", "s3", "o3"].forEach(function (n, i) {
      cast.appendChild(spriteEl(n, n === "trainer" ? 3 : 3));
    });
    var menu = $("#title-menu");
    if (saved) {
      menu.innerHTML =
        '<button class="btn btn-primary" data-act="continue" id="btn-continue">繼續冒險</button>' +
        '<button class="btn" data-act="new" id="btn-new">新的冒險</button>';
    } else {
      menu.innerHTML = '<button class="btn btn-primary" data-act="new" id="btn-new">開始冒險</button>';
    }
    $all("button", menu).forEach(function (b) {
      b.onclick = function () {
        window.SFX.unlock();
        window.SFX.play("start");
        if (b.getAttribute("data-act") === "continue") {
          state = load();
          window.SFX.setEnabled(state.settings.sound !== false);
          if (state.savedBattle && !state.savedBattle.over) {
            battle = state.savedBattle;
            renderBattle();
            resumeBattle();
          } else {
            renderHub();
          }
        } else if (saved) {
          confirmModal("開始新的冒險？", "目前的存檔（" + esc(saved.trainerName) + "）會被清除，確定嗎？", function () {
            try { localStorage.removeItem(CFG.SAVE_KEY); } catch (e) {}
            renderName();
          });
        } else {
          renderName();
        }
      };
    });
    var first = $("button", menu);
    if (first) first.focus();
  }

  /* ======================= 命名 ======================= */
  function renderName() {
    view = "name";
    state = newState();
    screenEl.innerHTML =
      '<section class="scene panel-scene">' +
      '<div class="pxbox panel-head"><h2 class="panel-title">你的名字是？</h2></div>' +
      '<div class="pxbox panel-body"><div class="name-wrap">' +
      '<div id="name-trainer"></div>' +
      "<p>歡迎來到學識精靈的世界！請輸入訓練家的名字。</p>" +
      '<input class="name-input" id="trainer-name" maxlength="8" value="' + esc(CFG.DEFAULT_TRAINER_NAME) + '" aria-label="訓練家名字">' +
      '<div class="preset-names" id="preset-names"></div>' +
      '<button class="btn btn-primary" id="name-ok">決定了！</button>' +
      "</div></div></section>";
    mountSprite($("#name-trainer"), "trainer", 4);
    var presets = ["小宇", "小晴", "阿豪", "小安"];
    $("#preset-names").innerHTML = presets.map(function (n) {
      return '<button class="btn btn-small" data-name="' + n + '">' + n + "</button>";
    }).join("");
    $all("[data-name]").forEach(function (b) {
      b.onclick = function () { $("#trainer-name").value = b.getAttribute("data-name"); window.SFX.play("cursor"); };
    });
    $("#name-ok").onclick = function () {
      var n = ($("#trainer-name").value || "").trim().slice(0, 8) || CFG.DEFAULT_TRAINER_NAME;
      state.trainerName = n;
      window.SFX.play("select");
      renderStarter();
    };
    $("#trainer-name").focus();
  }

  /* ======================= 初始精靈 ======================= */
  var chosenStarter = null;
  function renderStarter() {
    view = "starter";
    chosenStarter = null;
    screenEl.innerHTML =
      '<section class="scene panel-scene">' +
      '<div class="pxbox panel-head"><h2 class="panel-title">' + esc(state.trainerName) + '，選擇你的第一隻夥伴！</h2>' +
      '<button class="btn btn-small" id="chart-btn">屬性相剋表</button></div>' +
      '<div class="pxbox panel-body">' +
      '<div class="starter-grid" id="starter-grid"></div>' +
      '<div class="pxbox starter-detail" id="starter-detail">點選一隻精靈看看牠的介紹。</div>' +
      '<div style="text-align:center;margin-top:10px"><button class="btn btn-primary" id="starter-ok" disabled>就決定是你了！</button></div>' +
      "</div></section>";
    var grid = $("#starter-grid");
    D.STARTERS.forEach(function (sid, i) {
      var sp = SPECIES[sid];
      var card = document.createElement("button");
      card.className = "starter-card";
      card.id = "starter-" + sid;
      card.setAttribute("data-sid", sid);
      card.innerHTML = '<span class="key" style="font-family:var(--font-pixel);font-size:12px">' + (i + 1) + "</span>";
      card.appendChild(spriteEl(sp.sprite, 3));
      card.insertAdjacentHTML("beforeend",
        '<span class="s-name">' + sp.name + "</span>" + subjectTag(sp.subject) +
        '<span class="s-desc">' + esc(sp.desc) + "</span>");
      card.onclick = function () {
        chosenStarter = sid;
        window.SFX.play("cursor");
        $all(".starter-card").forEach(function (c) { c.classList.remove("selected"); });
        card.classList.add("selected");
        $("#starter-detail").innerHTML = "<b>" + sp.name + "</b>（" + SUBJECTS[sp.subject].name + "・" + SUBJECTS[sp.subject].elementName + "屬性）：" + esc(sp.desc);
        $("#starter-ok").disabled = false;
      };
      grid.appendChild(card);
    });
    $("#chart-btn").onclick = openTypeChart;
    $("#starter-ok").onclick = function () {
      if (!chosenStarter) return;
      window.SFX.play("caught");
      var mon = makeMon(chosenStarter, 5);
      state.party.push(mon);
      state.dexSeen[chosenStarter] = true;
      state.dexCaught[chosenStarter] = true;
      save();
      renderHub("獲得了夥伴「" + SPECIES[chosenStarter].name + "」！前往地下城入口吧。");
    };
  }

  /* ======================= 營地 ======================= */
  var selectedFloor = 1;
  function renderHub(message) {
    view = "hub";
    battle = null;
    selectedFloor = clamp(selectedFloor || 1, 1, state.unlockedFloor);
    if (!renderHub.keepSelection) selectedFloor = state.unlockedFloor;
    renderHub.keepSelection = false;
    var html =
      '<section class="scene hub-scene" id="hub-scene">' +
      '<div class="hub-top"><div class="who" id="hub-trainer"></div>' +
      '<span>訓練家 <b>' + esc(state.trainerName) + "</b></span>" +
      '<span class="spacer"></span>' +
      "<span>已解鎖：第 " + state.unlockedFloor + " 層</span>" +
      (state.champion ? "<span>🏆 地下城征服者</span>" : "") +
      '<button class="btn btn-small" id="hub-title">標題</button></div>' +
      '<div class="hub-main">' +
      '<div class="floors pxbox" style="padding:8px"><h2>知識地下城・選擇樓層</h2><div class="floor-list" id="floor-list"></div></div>' +
      '<div class="camp">' +
      '<div class="pxbox camp-party" id="camp-party"></div>' +
      '<div class="camp-actions">' +
      '<button class="btn btn-primary enter-btn" id="enter-floor">進入第 ' + selectedFloor + " 層</button>" +
      '<button class="btn" id="btn-rest">休息（全體回復）</button>' +
      '<button class="btn" id="btn-party">隊伍／保管箱</button>' +
      '<button class="btn" id="btn-dex">精靈圖鑑</button>' +
      '<button class="btn" id="btn-notes">錯題筆記</button>' +
      '<button class="btn" id="btn-chart">屬性相剋表</button>' +
      '<button class="btn" id="btn-sound">音效：' + (state.settings.sound !== false ? "開" : "關") + "</button>" +
      '<button class="btn btn-danger" id="btn-reset">重新開始</button>' +
      "</div></div></div></section>";
    screenEl.innerHTML = html;
    mountSprite($("#hub-trainer"), "trainer", 1);

    var fl = $("#floor-list");
    D.FLOORS.forEach(function (f) {
      var unlocked = f.floor <= state.unlockedFloor;
      var cleared = state.clearedFloors.indexOf(f.floor) >= 0;
      var b = document.createElement("button");
      b.className = "floor-row" + (unlocked ? "" : " locked") + (cleared ? " cleared" : "") + (f.boss ? " boss" : "") + (f.floor === selectedFloor ? " selected" : "");
      b.disabled = !unlocked;
      b.id = "floor-" + f.floor;
      b.innerHTML =
        '<span class="f-no">B' + f.floor + "F</span>" +
        "<span>" + f.name + (f.boss ? (f.floor === CFG.FINAL_BOSS_FLOOR ? "・最終頭目" : "・中段頭目") : "") + "</span>" +
        '<span class="f-state">' + (cleared ? "✔ 已通過" : unlocked ? "" : "🔒") + "</span>" +
        '<span class="f-tier tier-' + f.tier + '">' + D.TIER_NAMES[f.tier] + "</span>";
      b.onclick = function () {
        selectedFloor = f.floor;
        window.SFX.play("cursor");
        renderHub.keepSelection = true;
        renderHub();
      };
      fl.appendChild(b);
    });

    var cp = $("#camp-party");
    cp.innerHTML = "<b>隊伍</b>";
    state.party.forEach(function (m) {
      var d = document.createElement("div");
      d.className = "mini";
      d.appendChild(spriteEl(SPECIES[m.sid].sprite, 1.5, { silhouette: m.hp <= 0 }));
      d.insertAdjacentHTML("beforeend", "<span>" + esc(SPECIES[m.sid].name) + "</span><span>" + m.hp + "/" + maxHp(m) + "</span>");
      cp.appendChild(d);
    });
    if (state.box.length) cp.insertAdjacentHTML("beforeend", '<span style="font-size:13px">保管箱：' + state.box.length + " 隻</span>");

    $("#enter-floor").onclick = function () { window.SFX.play("start"); startFloor(selectedFloor); };
    $("#btn-rest").onclick = function () {
      state.party.concat(state.box).forEach(function (m) { m.hp = maxHp(m); });
      window.SFX.play("heal");
      save();
      toast("大家好好休息，HP 全部回復了！");
      renderHub.keepSelection = true; renderHub();
    };
    $("#btn-party").onclick = openParty;
    $("#btn-dex").onclick = openDex;
    $("#btn-notes").onclick = openNotes;
    $("#btn-chart").onclick = openTypeChart;
    $("#btn-sound").onclick = function () {
      state.settings.sound = !(state.settings.sound !== false);
      window.SFX.setEnabled(state.settings.sound);
      window.SFX.play("select");
      save();
      renderHub.keepSelection = true; renderHub();
    };
    $("#btn-reset").onclick = function () {
      confirmModal("重新開始？", "所有進度（夥伴、圖鑑、錯題筆記）都會清除，確定嗎？", function () {
        try { localStorage.removeItem(CFG.SAVE_KEY); } catch (e) {}
        state = null; battle = null; selectedFloor = 1;
        renderTitle();
      });
    };
    $("#hub-title").onclick = function () { save(); renderTitle(); };
    if (message) toast(message);
    save();
  }

  function toast(msg) {
    var old = $(".toast");
    if (old) old.remove();
    var t = document.createElement("div");
    t.className = "toast";
    t.id = "toast";
    t.textContent = msg;
    screenEl.appendChild(t);
    setTimeout(function () { if (t.parentNode) t.remove(); }, 2800);
  }

  /* ======================= 彈窗共用 ======================= */
  function modal(title, bodyHtml, footHtml, onMount) {
    closeModal();
    var bd = document.createElement("div");
    bd.className = "modal-backdrop";
    bd.id = "modal";
    bd.innerHTML =
      '<div class="modal" role="dialog" aria-modal="true" aria-label="' + esc(title) + '">' +
      '<div class="modal-head"><h2>' + title + '</h2><button class="btn btn-small" id="modal-close">關閉 ✕</button></div>' +
      '<div class="modal-body">' + bodyHtml + "</div>" +
      (footHtml ? '<div class="modal-foot">' + footHtml + "</div>" : "") +
      "</div>";
    screenEl.appendChild(bd);
    $("#modal-close", bd).onclick = function () { window.SFX.play("cursor"); closeModal(); };
    if (onMount) onMount(bd);
    return bd;
  }
  function closeModal() { var m = $("#modal"); if (m) m.remove(); }

  function confirmModal(title, text, onYes) {
    var bd = modal(title, "<p style='font-size:18px'>" + text + "</p>",
      '<button class="btn" id="confirm-no">取消</button><button class="btn btn-danger" id="confirm-yes">確定</button>');
    $("#confirm-no", bd).onclick = closeModal;
    $("#confirm-yes", bd).onclick = function () { closeModal(); onYes(); };
  }

  function monCardHtml(m, extra) {
    var sp = SPECIES[m.sid];
    var ep = evoProgress(m);
    var mh = maxHp(m);
    return '<div class="m-sprite" data-sprite-name="' + sp.sprite + '"></div>' +
      '<div><div class="m-name">' + esc(sp.name) + ' <span style="font-family:var(--font-pixel);font-weight:400">Lv' + m.level + "</span> " + subjectTag(sp.subject) + "</div>" +
      '<div class="m-sub">HP ' + m.hp + "／" + mh + (m.hp <= 0 ? "（失去戰鬥能力）" : "") + "</div>" +
      '<div class="bar' + hpClass(m.hp / mh) + '"><i style="width:' + (m.hp / mh * 100) + '%"></i></div>' +
      (sp.line !== "boss" ? '<div class="evo-line">' + ep.text + '</div><div class="evo-bar"><i style="width:' + ep.pct + '%"></i></div>' : "") +
      (extra || "") + "</div>";
  }
  function hpClass(r) { return r <= 0.2 ? " low" : r <= 0.5 ? " mid" : ""; }
  function fillSprites(root) {
    $all("[data-sprite-name]", root).forEach(function (el) {
      var n = el.getAttribute("data-sprite-name");
      var sc = parseFloat(el.getAttribute("data-scale") || "2");
      mountSprite(el, n, sc);
    });
  }

  var partySelected = null; // { where: 'party'|'box', index }
  function openParty() {
    var body = '<div class="section-label">隊伍（' + state.party.length + "／" + CFG.PARTY_MAX + "）　點選一隻夥伴，再選擇要做的事</div>" +
      '<div class="mon-list" id="party-list"></div>' +
      '<div class="row-actions" id="party-actions"></div>' +
      '<div class="section-label">保管箱（精靈牧場）：' + state.box.length + " 隻</div>" +
      '<div class="mon-list" id="box-list"></div>';
    var bd = modal("隊伍／保管箱", body, "", function () { renderPartyLists(bd); });
  }
  function renderPartyLists(bd) {
    function build(list, where, container) {
      container.innerHTML = list.length ? "" : '<p style="font-size:14px">（沒有精靈）</p>';
      list.forEach(function (m, i) {
        var b = document.createElement("button");
        b.className = "mon-card" + (partySelected && partySelected.where === where && partySelected.index === i ? " active" : "") + (m.hp <= 0 ? " fainted-card" : "");
        b.setAttribute("data-where", where);
        b.setAttribute("data-index", i);
        b.innerHTML = monCardHtml(m, where === "party" && i === 0 ? '<div class="m-sub">★ 目前排第一位（戰鬥先發）</div>' : "");
        b.onclick = function () {
          partySelected = { where: where, index: i };
          window.SFX.play("cursor");
          renderPartyLists(bd);
        };
        container.appendChild(b);
      });
      fillSprites(container);
    }
    build(state.party, "party", $("#party-list", bd));
    build(state.box, "box", $("#box-list", bd));
    var act = $("#party-actions", bd);
    act.innerHTML = "";
    if (partySelected) {
      var list = partySelected.where === "party" ? state.party : state.box;
      if (partySelected.index >= list.length) { partySelected = null; return; }
      var m = list[partySelected.index];
      var name = SPECIES[m.sid].name;
      if (partySelected.where === "party") {
        if (partySelected.index > 0) act.appendChild(actionBtn("排到第一位（先發）", function () {
          state.party.splice(partySelected.index, 1); state.party.unshift(m); partySelected.index = 0;
        }));
        if (partySelected.index < state.party.length - 1) act.appendChild(actionBtn("往後移", function () {
          var i = partySelected.index; state.party.splice(i, 1); state.party.splice(i + 1, 0, m); partySelected.index = i + 1;
        }));
        if (state.party.length > 1) act.appendChild(actionBtn("放進保管箱", function () {
          state.party.splice(partySelected.index, 1); state.box.push(m); partySelected = null;
        }, "btn-small"));
      } else {
        act.appendChild(actionBtn(state.party.length < CFG.PARTY_MAX ? "加入隊伍" : "隊伍已滿（先把一隻放進保管箱）", function () {
          if (state.party.length >= CFG.PARTY_MAX) return;
          state.box.splice(partySelected.index, 1); state.party.push(m); partySelected = null;
        }, null, state.party.length >= CFG.PARTY_MAX));
      }
      act.insertAdjacentHTML("afterbegin", '<span style="align-self:center;font-weight:700">已選：' + esc(name) + "</span>");
    }
    function actionBtn(label, fn, cls, disabled) {
      var b = document.createElement("button");
      b.className = "btn btn-small " + (cls || "");
      b.textContent = label;
      b.disabled = !!disabled;
      b.onclick = function () { fn(); window.SFX.play("select"); save(); renderPartyLists(bd); refreshHubParty(); };
      return b;
    }
  }
  function refreshHubParty() {
    if (view === "hub") { renderHub.keepSelection = true; var sel = partySelected; renderHub(); openParty(); partySelected = sel; if (partySelected) renderPartyLists($("#modal")); }
  }

  function openDex() {
    var ids = Object.keys(SPECIES);
    var caughtCount = ids.filter(function (id) { return state.dexCaught[id]; }).length;
    var body = "<p>已收服 <b>" + caughtCount + "</b> ／ " + ids.length + " 種</p><div class='dex-grid'>" +
      ids.map(function (id, i) {
        var sp = SPECIES[id];
        var caught = state.dexCaught[id];
        var seen = state.dexSeen[id];
        var no = ("00" + (i + 1)).slice(-3);
        if (!seen) return '<div class="dex-cell unknown"><span>No.' + no + '</span><div style="font-size:36px;margin:14px 0">？</div><span>？？？</span></div>';
        return '<div class="dex-cell' + (caught ? "" : " unknown") + '"><span>No.' + no + " " + (caught ? "●" : "○ 見過") + '</span>' +
          '<div data-sprite-name="' + sp.sprite + '" data-scale="2"></div><span>' + esc(sp.name) + "</span>" + subjectTag(sp.subject) +
          (caught ? '<span style="font-weight:400;font-size:12px;margin-top:3px">' + esc(sp.desc) + "</span>" : "") + "</div>";
      }).join("") + "</div>";
    var bd = modal("精靈圖鑑", body);
    $all(".dex-cell.unknown [data-sprite-name]", bd).forEach(function (el) { el.setAttribute("data-sil", "1"); });
    $all("[data-sprite-name]", bd).forEach(function (el) {
      mountSprite(el, el.getAttribute("data-sprite-name"), 2, el.getAttribute("data-sil") ? { silhouette: true, tint: "#4a4a55" } : {});
    });
  }

  function openNotes() {
    var notes = state.wrongNotes || [];
    var body;
    if (!notes.length) body = "<p>目前沒有錯題。答錯兩次的題目會自動記在這裡，方便複習！</p>";
    else body = "<p>共 " + notes.length + " 題。再挑戰一次，把牠們變成你的力量吧！</p>" + notes.slice().reverse().map(function (n) {
      var q = n;
      return '<div class="note"><div class="n-meta">' + SUBJECTS[q.subject].name + "・" + D.TIER_NAMES[q.tier] + "　第 " + q.floor + " 層</div>" +
        '<div class="n-q">' + esc(q.question) + "</div>" +
        '<div class="n-a">正確答案：' + esc(q.options[q.answerIndex]) + "</div>" +
        '<div class="n-e">' + esc(q.explanation) + "</div></div>";
    }).join("");
    modal("錯題筆記", body);
  }

  function openTypeChart() {
    var order = ["grass", "earth", "thunder", "water", "wind"];
    var cycle = "";
    for (var i = 0; i < order.length; i++) {
      var el = order[i];
      cycle += elementTagByElement(el) + '<span>剋 ▶</span>';
    }
    cycle += elementTagByElement(order[0]);
    var head = "<tr><th>攻擊＼防守</th>" + order.map(function (e) { return "<th>" + elementTagByElement(e) + "</th>"; }).join("") + "</tr>";
    var rows = order.map(function (a) {
      return "<tr><th>" + elementTagByElement(a) + "</th>" + order.map(function (d) {
        var ef = effectiveness(a, d);
        var txt = ef.mult === 1.5 ? "◎ 1.5×" : ef.mult === 0.75 ? "△ 0.75×" : "1×";
        var bg = ef.mult === 1.5 ? "#cfe8b8" : ef.mult === 0.75 ? "#f2bfae" : "#fffdf2";
        return '<td style="background:' + bg + '">' + txt + "</td>";
      }).join("") + "</tr>";
    }).join("");
    var body = '<div class="cycle">' + cycle + "</div>" +
      '<table class="chart-table">' + head + rows + "</table>" +
      '<p style="margin-top:10px">◎ 效果絕佳：傷害 ×1.5　　△ 效果不太好：傷害 ×0.75</p>' +
      "<p>攻擊的屬性由<b>抽到的題目科目</b>決定：答對數學題就使出雷屬性攻擊，答對英語題就使出風屬性攻擊。</p>" +
      "<p>治療不受科目影響，答對任何科目都能治療；抽到國語（水）題時會額外多回復一點。</p>";
    modal("屬性相剋表", body);
  }

  /* ======================= 戰鬥 ======================= */
  function floorInfo(n) { return D.FLOORS[n - 1]; }

  function startFloor(floor) {
    var f = floorInfo(floor);
    var sid = f.boss ? f.boss : pick(f.pool);
    // 先發：第一隻還能戰鬥的
    var first = 0;
    for (var i = 0; i < state.party.length; i++) if (state.party[i].hp > 0) { first = i; break; }
    if (state.party.every(function (m) { return m.hp <= 0; })) {
      toast("夥伴們都累壞了，先按「休息」回復吧！");
      return;
    }
    var enemy = { sid: sid, level: f.level, hp: 1 };
    enemy.hp = maxHp(enemy);
    state.dexSeen[sid] = true;
    battle = {
      floor: floor,
      tier: f.tier,
      boss: !!f.boss,
      enemy: enemy,
      active: first,
      phase: "intro",
      action: null,
      question: null,
      attempt: 1,
      wrongChoices: [],
      shield: 0,       // 0 無、0.5 減傷一半、0.25 減傷四分之一
      focus: 0,
      over: false,
      stats: { correct: 0, wrong: 0 },
      log: ""
    };
    renderBattle();
    var intro = "第 " + floor + " 層「" + f.name + "」——" +
      (battle.boss ? "頭目 " : "野生的 ") + SPECIES[sid].name + " 出現了！";
    say(intro, function () {
      say("去吧！" + SPECIES[activeMon().sid].name + "！", function () { showCommands(); });
    });
  }

  function resumeBattle() {
    if (!battle) return;
    if (battle.phase === "quiz" && battle.question) { renderQuiz(); }
    else if (battle.phase === "explain") { showExplain(battle.explainText || ""); }
    else showCommands();
  }

  function activeMon() { return state.party[battle.active]; }

  function renderBattle() {
    view = "battle";
    var f = floorInfo(battle.floor);
    screenEl.innerHTML =
      '<section class="scene battle-scene" id="battle-scene">' +
      '<div class="battlefield" id="battlefield">' +
      '<canvas class="bg" id="battle-bg"></canvas>' +
      '<div class="floor-banner">第 ' + battle.floor + " 層・" + f.name + "　" + D.TIER_NAMES[battle.tier] + "題</div>" +
      '<div class="platform enemy"></div><div class="platform player"></div>' +
      '<div class="combatant enemy-mon idle" id="enemy-mon"></div>' +
      '<div class="combatant player-mon idle" id="player-mon"></div>' +
      '<div class="hud enemy" id="hud-enemy"></div>' +
      '<div class="hud player" id="hud-player"></div>' +
      '<div class="fx-layer" id="fx-layer"><canvas id="fx"></canvas></div>' +
      "</div>" +
      '<div class="battle-bottom" id="battle-bottom"></div>' +
      "</section>";
    drawBattleBg(battle.floor);
    mountSprite($("#enemy-mon"), SPECIES[battle.enemy.sid].sprite, 5);
    mountSprite($("#player-mon"), SPECIES[activeMon().sid].sprite, 6, { flip: true });
    updateHuds();
    showMessageBox("");
  }

  function drawBattleBg(floor) {
    var c = $("#battle-bg");
    var w = c.clientWidth || 800, h = c.clientHeight || 400;
    c.width = w; c.height = h;
    var ctx = c.getContext("2d");
    var palettes = [
      { wall: "#5b6b4a", wall2: "#4c5a3e", floor: "#7d8a5a", floor2: "#707d50", moss: "#8fb05a" },
      { wall: "#4a5568", wall2: "#3d4758", floor: "#6b7280", floor2: "#5f6673", moss: "#7fa08a" },
      { wall: "#6a4a3a", wall2: "#593d30", floor: "#8a6a4a", floor2: "#7a5c40", moss: "#c8703a" },
      { wall: "#3e3450", wall2: "#332a44", floor: "#5a4e70", floor2: "#504566", moss: "#8a70c0" }
    ];
    var p = palettes[floor >= 10 ? 3 : floor >= 8 ? 3 : floor >= 5 ? 2 : floor >= 4 ? 1 : 0];
    var px = 8;
    var horizon = Math.floor(h * 0.42);
    // 牆壁磚塊
    for (var y = 0; y < horizon; y += px * 2) {
      for (var x = 0; x < w; x += px * 4) {
        var off = (y / (px * 2)) % 2 ? px * 2 : 0;
        ctx.fillStyle = ((x + y) / px) % 3 === 0 ? p.wall2 : p.wall;
        ctx.fillRect(x - off, y, px * 4 - 2, px * 2 - 2);
      }
    }
    // 地面
    for (var y2 = horizon; y2 < h; y2 += px * 2) {
      var depth = (y2 - horizon) / (h - horizon);
      var size = px * (2 + Math.floor(depth * 3));
      for (var x2 = -size; x2 < w + size; x2 += size * 2) {
        ctx.fillStyle = ((x2 / size + y2 / (px * 2)) % 2 < 1) ? p.floor : p.floor2;
        ctx.fillRect(x2, y2, size * 2 - 2, px * 2 - 1);
      }
    }
    ctx.fillStyle = p.wall2;
    ctx.fillRect(0, horizon - 4, w, 6);
    // 苔蘚 / 裝飾
    ctx.fillStyle = p.moss;
    for (var i = 0; i < 14; i++) {
      var mx = (i * 97 + floor * 31) % w, my = horizon + 10 + ((i * 53) % Math.max(10, h - horizon - 20));
      ctx.fillRect(mx, my, px, px / 2);
      ctx.fillRect(mx + px, my - px / 2, px / 2, px / 2);
    }
    // 火把光點
    ctx.fillStyle = "#f2c14e";
    [0.12, 0.88].forEach(function (fx) {
      var tx = Math.floor(w * fx);
      ctx.fillStyle = "#5a3a22"; ctx.fillRect(tx, horizon * 0.35, 6, 26);
      ctx.fillStyle = "#f2c14e"; ctx.fillRect(tx - 3, horizon * 0.35 - 12, 12, 12);
      ctx.fillStyle = "#fff0a0"; ctx.fillRect(tx, horizon * 0.35 - 9, 6, 6);
    });
  }

  function updateHuds() {
    var e = battle.enemy, esp = SPECIES[e.sid];
    var eh = $("#hud-enemy");
    if (eh) {
      var er = e.hp / maxHp(e);
      eh.innerHTML =
        '<div class="hud-row"><span class="hud-name">' + (battle.boss ? "頭目 " : "") + esc(esp.name) + '</span><span class="hud-lv">Lv' + e.level + "</span></div>" +
        '<div class="hud-tags">' + subjectTag(esp.subject) + (battle.boss ? '<span class="tag" style="background:#f2bfae">無法捕捉</span>' : (er < CFG.CAPTURE_HP_RATIO ? '<span class="tag" style="background:#ffe08a">可捕捉！</span>' : "")) + "</div>" +
        '<div class="hud-hpbar"><span class="hp-label">HP</span><div class="bar' + hpClass(er) + '"><i style="width:' + (er * 100) + '%"></i></div></div>';
    }
    var m = activeMon(), sp = SPECIES[m.sid];
    var ph = $("#hud-player");
    if (ph) {
      var mr = m.hp / maxHp(m);
      ph.innerHTML =
        '<div class="hud-row"><span class="hud-name">' + esc(sp.name) + '</span><span class="hud-lv">Lv' + m.level + "</span></div>" +
        '<div class="hud-tags">' + subjectTag(sp.subject) +
        (battle.shield ? '<span class="tag status-shield">防禦中</span>' : "") +
        (battle.focus ? '<span class="tag status-focus">專注 ×' + battle.focus + "</span>" : "") + "</div>" +
        '<div class="hud-hpbar"><span class="hp-label">HP</span><div class="bar' + hpClass(mr) + '"><i style="width:' + (mr * 100) + '%"></i></div></div>' +
        '<div class="hud-hpnum">' + m.hp + " / " + maxHp(m) + "</div>";
    }
  }

  /* ---------- 訊息框 ---------- */
  var msgCallback = null;
  function showMessageBox(text) {
    var bb = $("#battle-bottom");
    if (!bb) return;
    bb.style.gridTemplateColumns = "";
    bb.innerHTML = '<div class="pxbox msgbox" id="msgbox" tabindex="0"><span id="msg-text"></span><span class="continue" id="msg-continue" hidden>▼</span></div><div id="msg-side"></div>';
    $("#msg-text").textContent = text || "";
  }
  // 顯示訊息，點一下或按 Enter 繼續
  function say(text, cb) {
    if (view !== "battle") return;
    var bb = $("#battle-bottom");
    if (!$("#msgbox") || !$("#msg-side") || bb.querySelector(".quiz-panel") || bb.querySelector(".cmd-grid") || bb.querySelector(".switch-list")) showMessageBox("");
    battle.phase = "message";
    $("#msg-text").textContent = text;
    var cont = $("#msg-continue");
    cont.hidden = false;
    msgCallback = cb || null;
    var box = $("#msgbox");
    box.onclick = advanceMessage;
    save();
  }
  function advanceMessage() {
    if (!msgCallback && battle && battle.phase !== "message") return;
    var cb = msgCallback;
    msgCallback = null;
    var box = $("#msgbox");
    if (box) box.onclick = null;
    if (cb) cb();
  }

  /* ---------- 指令 ---------- */
  function canCapture() {
    var e = battle.enemy;
    return !battle.boss && e.hp > 0 && e.hp / maxHp(e) < CFG.CAPTURE_HP_RATIO;
  }

  function showCommands() {
    if (!battle || battle.over) return;
    battle.phase = "command";
    battle.action = null;
    battle.question = null;
    msgCallback = null;
    var bb = $("#battle-bottom");
    var m = activeMon();
    var fullHp = m.hp >= maxHp(m);
    var capOk = canCapture();
    var capTitle = battle.boss ? "頭目無法捕捉" : capOk ? "捕捉" : "敵方 HP 低於 30% 才能捕捉";
    bb.innerHTML =
      '<div class="pxbox msgbox" id="msgbox"><span id="msg-text">' + esc(SPECIES[m.sid].name) + " 要做什麼？\n選擇行動後，會出現一題" + D.TIER_NAMES[battle.tier] + "題目。</span></div>" +
      '<div class="cmd-grid" id="cmd-grid">' +
      '<button class="btn cmd-attack" data-cmd="attack" id="cmd-attack"><span class="key">1</span>攻擊</button>' +
      '<button class="btn cmd-defend" data-cmd="defend" id="cmd-defend"><span class="key">2</span>防禦</button>' +
      '<button class="btn cmd-heal" data-cmd="heal" id="cmd-heal"' + (fullHp ? ' disabled title="HP 已滿"' : "") + '><span class="key">3</span>治療</button>' +
      '<button class="btn cmd-catch" data-cmd="capture" id="cmd-capture"' + (capOk ? "" : " disabled") + ' title="' + capTitle + '"><span class="key">4</span>捕捉</button>' +
      '<button class="btn cmd-switch" data-cmd="switch" id="cmd-switch"><span class="key">5</span>換夥伴</button>' +
      "</div>";
    $all("[data-cmd]").forEach(function (b) {
      b.onclick = function () {
        var cmd = b.getAttribute("data-cmd");
        window.SFX.play("select");
        if (cmd === "switch") { openSwitch(false); return; }
        startQuestion(cmd);
      };
    });
    save();
  }

  var ACTION_NAMES = { attack: "攻擊", defend: "防禦", heal: "治療", capture: "捕捉" };

  function startQuestion(action) {
    battle.action = action;
    battle.question = drawQuestion(battle.tier);
    battle.attempt = 1;
    battle.wrongChoices = [];
    renderQuiz();
    save();
  }

  function renderQuiz() {
    battle.phase = "quiz";
    var q = battle.question;
    var subj = SUBJECTS[q.subject];
    var bb = $("#battle-bottom");
    bb.innerHTML =
      '<div class="quiz-panel" id="quiz-panel">' +
      '<div class="pxbox quiz-q">' +
      '<div class="quiz-meta"><span class="tag" style="background:#2f3a5c;color:#ffd84a">行動：' + ACTION_NAMES[battle.action] + "</span>" +
      subjectTag(q.subject) + '<span class="tag tier-' + q.tier + '">' + D.TIER_NAMES[q.tier] + "</span></div>" +
      '<div class="quiz-text" id="quiz-text">' + esc(q.question) + "</div>" +
      '<div class="quiz-hint" id="quiz-hint">' + (battle.attempt === 2 ? "再試一次！這次答對的話，效果會減半。" : "選出正確答案（可按鍵盤 1–4）") + "</div>" +
      "</div>" +
      '<div class="quiz-options" id="quiz-options"></div>' +
      "</div>";
    var opts = $("#quiz-options");
    q.options.forEach(function (o, i) {
      var b = document.createElement("button");
      b.className = "btn opt" + (battle.wrongChoices.indexOf(i) >= 0 ? " wrong" : "");
      b.id = "opt-" + i;
      b.setAttribute("data-opt", i);
      b.disabled = battle.wrongChoices.indexOf(i) >= 0;
      b.innerHTML = '<span class="letter">' + (i + 1) + "</span><span>" + esc(o) + "</span>";
      b.onclick = function () { answerQuestion(i); };
      opts.appendChild(b);
    });
  }

  function answerQuestion(i) {
    if (!battle || battle.phase !== "quiz") return;
    if (battle.wrongChoices.indexOf(i) >= 0) return;
    var q = battle.question;
    var correct = i === q.answerIndex;
    if (correct) {
      window.SFX.play("correct");
      var btn = $("#opt-" + i);
      if (btn) btn.classList.add("right");
      var half = battle.attempt === 2;
      battle.phase = "resolving";
      $all(".opt").forEach(function (b) { b.disabled = true; });
      recordCorrect(q.subject);
      setTimeout(function () { resolveAction(half); }, 450);
    } else if (battle.attempt === 1) {
      window.SFX.play("wrong");
      battle.attempt = 2;
      battle.wrongChoices.push(i);
      battle.stats.wrong++;
      renderQuiz();
      save();
    } else {
      window.SFX.play("wrong");
      battle.wrongChoices.push(i);
      battle.stats.wrong++;
      recordWrong(q);
      var btn2 = $("#opt-" + i);
      if (btn2) { btn2.classList.add("wrong"); }
      battle.phase = "resolving";
      $all(".opt").forEach(function (b) { b.disabled = true; });
      setTimeout(function () {
        showExplain(ACTION_NAMES[battle.action] + "失敗！");
      }, 400);
    }
  }

  function recordCorrect(subject) {
    battle.stats.correct++;
    state.subjectCorrect[subject] = (state.subjectCorrect[subject] || 0) + 1;
    checkEvolutions();
  }
  function recordWrong(q) {
    var exists = state.wrongNotes.some(function (n) { return n.id === q.id; });
    if (!exists) {
      state.wrongNotes.push({
        id: q.id, subject: q.subject, tier: q.tier, question: q.question,
        options: q.options.slice(), answerIndex: q.answerIndex, explanation: q.explanation,
        floor: battle.floor
      });
    }
  }

  function showExplain(prefix) {
    battle.phase = "explain";
    var q = battle.question;
    var text = prefix + " 正確答案是：「" + q.options[q.answerIndex] + "」。" + q.explanation;
    battle.explainText = text;
    var bb = $("#battle-bottom");
    bb.innerHTML =
      '<div class="pxbox explain" id="explain-box">' +
      "<div><b>" + esc(prefix) + "</b> 正確答案是：<span class='ans' id='correct-answer'>" + esc(q.options[q.answerIndex]) + "</span></div>" +
      "<div id='explanation-text'>" + esc(q.explanation) + "</div>" +
      "<div style='font-size:13px;color:#6a6556'>已加入錯題筆記。</div>" +
      '<button class="btn btn-primary" id="explain-ok">繼續 ▼</button>' +
      "</div>";
    $("#explain-ok").onclick = function () {
      window.SFX.play("cursor");
      battle.explainText = "";
      showMessageBox("");
      enemyTurn();
    };
    $("#explain-ok").focus();
    save();
  }

  /* ---------- 行動結算 ---------- */
  function resolveAction(half) {
    var factor = half ? CFG.SECOND_TRY_FACTOR : 1;
    var q = battle.question;
    var subj = SUBJECTS[q.subject];
    showMessageBox("");
    var prefix = half ? "第二次答對了！效果減半。" : "答對了！";
    if (battle.action === "attack") doAttack(factor, prefix, subj);
    else if (battle.action === "defend") doDefend(half, prefix);
    else if (battle.action === "heal") doHeal(factor, prefix, q.subject);
    else if (battle.action === "capture") doCapture(half, prefix);
  }

  function doAttack(factor, prefix, subj) {
    var m = activeMon(), e = battle.enemy;
    var attEl = subj.element;
    var defEl = elementOfSpecies(e.sid);
    var ef = effectiveness(attEl, defEl);
    var focusBonus = 1 + battle.focus * CFG.FOCUS_DAMAGE_BONUS;
    var usedFocus = battle.focus;
    battle.focus = 0;
    var dmg = (atkOf(m) * 1.6 + 4 - defOf(e) * 0.4) * ef.mult * factor * focusBonus * rand(CFG.DAMAGE_RANDOM_MIN, CFG.DAMAGE_RANDOM_MAX);
    dmg = Math.max(1, Math.round(dmg));
    e.hp = Math.max(0, e.hp - dmg);
    var moveName = { thunder: "雷電衝擊", water: "水之波動", wind: "旋風斬", grass: "葉刃飛舞", earth: "大地投石" }[attEl];
    say(prefix + SPECIES[m.sid].name + " 使出" + subj.name + "的" + subj.elementName + "屬性招式「" + moveName + "」！" +
      (usedFocus ? "（專注加成）" : ""), function () {
      animateAttack(attEl, "enemy", ef.mult > 1).then(function () {
        updateHuds();
        var msg = "造成 " + dmg + " 點傷害！" + (ef.label ? " " + ef.label : "");
        say(msg, function () {
          showEvolutionThen(function () {
            if (e.hp <= 0) winBattle();
            else enemyTurn();
          });
        });
      });
    });
  }

  function doDefend(half, prefix) {
    battle.shield = half ? 1 - CFG.DEFEND_REDUCTION_HALF : 1 - CFG.DEFEND_REDUCTION;
    battle.focus = Math.min(3, battle.focus + CFG.DEFEND_FOCUS_GAIN); // 專注最多累積 3
    window.SFX.play("shield");
    shieldFx();
    updateHuds();
    say(prefix + SPECIES[activeMon().sid].name + " 舉起護盾！" +
      (half ? "這回合受到的傷害減少 25%。" : "這回合受到的傷害減少一半。") + "並獲得專注，下次攻擊更強！", function () {
      showEvolutionThen(function () { enemyTurn(); });
    });
  }

  function doHeal(factor, prefix, subject) {
    var m = activeMon();
    var ratio = CFG.HEAL_RATIO + (subject === "chinese" ? CFG.WATER_HEAL_BONUS : 0);
    var amount = Math.max(1, Math.round(maxHp(m) * ratio * factor));
    var before = m.hp;
    m.hp = Math.min(maxHp(m), m.hp + amount);
    var healed = m.hp - before;
    window.SFX.play("heal");
    sparkleFx("player", "#8ff0c0");
    setTimeout(updateHuds, 300);
    say(prefix + SPECIES[m.sid].name + " 回復了 " + healed + " 點 HP！" +
      (subject === "chinese" ? "（國語水屬性加成）" : ""), function () {
      showEvolutionThen(function () { enemyTurn(); });
    });
  }

  function doCapture(half, prefix) {
    var success = !half || Math.random() < CFG.SECOND_TRY_CAPTURE_RATE;
    window.SFX.play("capture");
    captureFx().then(function () {
      if (success) {
        window.SFX.play("caught");
        var e = battle.enemy;
        var em0 = $("#enemy-mon"); if (em0) em0.classList.add("fainted");
        var mon = { uid: state.nextUid++, sid: e.sid, level: e.level, hp: Math.max(1, e.hp) };
        if (mon.hp > maxHp(mon)) mon.hp = maxHp(mon);
        var where = addCaught(mon);
        checkEvolutions();
        battle.over = true;
        var msg = (half ? "險勝收服！" : "收服成功！") + SPECIES[e.sid].name + " 成為你的夥伴了！" +
          (where === "box" ? "隊伍已滿，已送到保管箱。" : "已加入隊伍。");
        say(msg, function () {
          showEvolutionThen(function () { clearFloor(true); });
        });
      } else {
        window.SFX.play("flee");
        say("可惜！第二次才答對，" + SPECIES[battle.enemy.sid].name + " 掙脫了捕捉球！（第二次答對的捕捉成功率為 60%）", function () {
          showEvolutionThen(function () { enemyTurn(); });
        });
      }
    });
  }

  /* ---------- 敵方回合 ---------- */
  function enemyTurn() {
    if (!battle || battle.over) return;
    var e = battle.enemy, m = activeMon();
    if (e.hp <= 0) { winBattle(); return; }
    var esp = SPECIES[e.sid];
    var attEl = elementOfSpecies(e.sid);
    var defEl = elementOfSpecies(m.sid);
    var ef = effectiveness(attEl, defEl);
    var strong = battle.boss && Math.random() < 0.3;
    var dmg = (atkOf(e) * 1.25 + 3 - defOf(m) * 0.4) * ef.mult * (strong ? 1.4 : 1) * rand(CFG.DAMAGE_RANDOM_MIN, CFG.DAMAGE_RANDOM_MAX);
    var shielded = battle.shield;
    if (shielded) dmg = dmg * (1 - shielded);
    dmg = Math.max(1, Math.round(dmg));
    m.hp = Math.max(0, m.hp - dmg);
    battle.shield = 0;
    say(esp.name + (strong ? " 使出強力攻擊！" : " 發動攻擊！"), function () {
      animateAttack(attEl, "player", ef.mult > 1).then(function () {
        updateHuds();
        if (m.hp <= 0) {
          var pm = $("#player-mon"); if (pm) pm.classList.add("fainted");
          window.SFX.play("faint");
        }
        say(SPECIES[m.sid].name + " 受到 " + dmg + " 點傷害！" + (shielded ? "（防禦減傷）" : "") + (ef.label ? " " + ef.label : ""), function () {
          updateHuds();
          if (m.hp <= 0) afterFaint();
          else showCommands();
        });
      });
    });
  }

  function afterFaint() {
    var alive = state.party.filter(function (x) { return x.hp > 0; });
    say(SPECIES[activeMon().sid].name + " 失去戰鬥能力了！", function () {
      if (!alive.length) { loseBattle(); return; }
      openSwitch(true);
    });
  }

  /* ---------- 換夥伴 ---------- */
  function openSwitch(forced) {
    battle.phase = "switch";
    var bb = $("#battle-bottom");
    bb.innerHTML = '<div class="switch-list" id="switch-list"></div>';
    var list = $("#switch-list");
    state.party.forEach(function (m, i) {
      var sp = SPECIES[m.sid];
      var b = document.createElement("button");
      b.className = "btn switch-item";
      b.id = "switch-" + i;
      var disabled = m.hp <= 0 || (!forced && i === battle.active);
      b.disabled = disabled;
      b.appendChild(spriteEl(sp.sprite, 1.5));
      var r = m.hp / maxHp(m);
      b.insertAdjacentHTML("beforeend", "<span><b>" + esc(sp.name) + "</b><br>HP " + m.hp + "/" + maxHp(m) +
        (i === battle.active ? "（出戰中）" : "") + '<div class="bar' + hpClass(r) + '"><i style="width:' + (r * 100) + '%"></i></div></span>');
      b.onclick = function () {
        window.SFX.play("select");
        var prev = battle.active;
        battle.active = i;
        var pm = $("#player-mon");
        pm.classList.remove("fainted");
        mountSprite(pm, SPECIES[m.sid].sprite, 6, { flip: true });
        battle.shield = 0;
        updateHuds();
        showMessageBox("");
        if (forced) {
          say("去吧！" + SPECIES[m.sid].name + "！", function () { showCommands(); });
        } else {
          say("回來吧！" + SPECIES[state.party[prev].sid].name + "！去吧！" + SPECIES[m.sid].name + "！", function () { enemyTurn(); });
        }
      };
      list.appendChild(b);
    });
    if (!forced) {
      var back = document.createElement("button");
      back.className = "btn switch-item";
      back.id = "switch-back";
      back.innerHTML = "<b>◀ 返回</b>";
      back.onclick = function () { showCommands(); };
      list.appendChild(back);
    } else {
      list.insertAdjacentHTML("afterbegin", '<div class="pxbox" style="grid-column:1/-1;padding:6px 10px;font-weight:700">選擇下一隻出戰的夥伴！</div>');
    }
  }

  /* ---------- 勝負 ---------- */
  function markCleared() {
    if (state.clearedFloors.indexOf(battle.floor) < 0) state.clearedFloors.push(battle.floor);
    if (battle.floor >= state.unlockedFloor && battle.floor < CFG.TOTAL_FLOORS) state.unlockedFloor = battle.floor + 1;
    if (battle.floor === CFG.TOTAL_FLOORS) state.champion = true;
  }

  function winBattle() {
    battle.over = true;
    var em = $("#enemy-mon"); if (em) em.classList.add("fainted");
    window.SFX.play("win");
    say(SPECIES[battle.enemy.sid].name + " 倒下了！", function () { clearFloor(false); });
  }

  function clearFloor(byCapture) {
    markCleared();
    state.battlesWon++;
    // 勝利經驗：隊伍等級提升
    state.party.forEach(function (m) {
      m.level = Math.min(30, m.level + (battle.boss ? 2 : 1));
      if (m.hp > maxHp(m)) m.hp = maxHp(m);
    });
    battle.over = true;
    save();
    var floor = battle.floor;
    var isFinal = floor === CFG.TOTAL_FLOORS;
    var ov = document.createElement("div");
    ov.className = "overlay-full";
    ov.id = "result-overlay";
    var nextText = floor < CFG.TOTAL_FLOORS ? "解鎖了第 " + (floor + 1) + " 層！" : "";
    ov.innerHTML =
      "<h2>" + (isFinal ? "地下城征服！" : byCapture ? "收服成功！" : "第 " + floor + " 層 通過！") + "</h2>" +
      '<div id="result-sprite"></div>' +
      '<div class="result-stats">答對 ' + battle.stats.correct + " 題　答錯 " + battle.stats.wrong + " 次<br>" +
      "夥伴等級提升！" + (nextText ? "<br>" + nextText : "") +
      (isFinal ? "<br>你打敗了最終頭目，成為知識地下城的冠軍！<br>還可以繼續探索、收服更多精靈。" : "") + "</div>" +
      evoSummaryHtml() +
      '<button class="btn btn-primary" id="result-ok">回到營地</button>';
    screenEl.appendChild(ov);
    mountSprite($("#result-sprite"), SPECIES[battle.enemy.sid].sprite, 4);
    $("#result-ok").onclick = function () {
      window.SFX.play("select");
      battle = null;
      selectedFloor = Math.min(CFG.TOTAL_FLOORS, state.unlockedFloor);
      renderHub();
    };
    $("#result-ok").focus();
  }

  function evoSummaryHtml() {
    var rows = state.party.map(function (m) {
      var ep = evoProgress(m);
      if (SPECIES[m.sid].line === "boss" || !ep.text) return "";
      return '<div style="display:flex;align-items:center;gap:8px;justify-content:center;font-size:14px"><span>' + esc(SPECIES[m.sid].name) + "</span><span>" + ep.text +
        '</span><span class="evo-bar" style="width:90px;display:inline-block"><i style="width:' + ep.pct + '%"></i></span></div>';
    }).join("");
    return '<div style="width:min(520px,100%)">' + rows + "</div>";
  }

  function loseBattle() {
    battle.over = true;
    window.SFX.play("lose");
    var ov = document.createElement("div");
    ov.className = "overlay-full";
    ov.id = "lose-overlay";
    ov.innerHTML = "<h2>挑戰失敗……</h2>" +
      '<div id="lose-sprite"></div>' +
      '<div class="result-stats">所有夥伴都累倒了。<br>回到營地休息，複習錯題筆記後再挑戰吧！<br>答對 ' + battle.stats.correct + " 題</div>" +
      '<button class="btn btn-primary" id="lose-ok">回到營地</button>';
    screenEl.appendChild(ov);
    var ls = spriteEl("trainer", 4);
    $("#lose-sprite").appendChild(ls);
    $("#lose-ok").onclick = function () {
      state.party.concat(state.box).forEach(function (m) { m.hp = maxHp(m); });
      battle = null;
      renderHub("大家休息好了，HP 全部回復！");
    };
  }

  /* ---------- 動畫特效 ---------- */
  function fxCanvas() {
    var layer = $("#fx-layer"), c = $("#fx");
    if (!c) return null;
    c.width = layer.clientWidth; c.height = layer.clientHeight;
    var ctx = c.getContext("2d");
    ctx.imageSmoothingEnabled = false;
    return c;
  }
  function centerOf(el) {
    var layer = $("#fx-layer");
    if (!el || !layer) return { x: 0, y: 0 };
    var a = el.getBoundingClientRect(), b = layer.getBoundingClientRect();
    return { x: a.left - b.left + a.width / 2, y: a.top - b.top + a.height / 2 };
  }
  var ELEMENT_FX = {
    thunder: ["#fff27a", "#f2c230", "#ffffff"],
    water: ["#8fd0ff", "#3d86dc", "#e0f4ff"],
    wind: ["#d8fff4", "#7cc8b8", "#ffffff"],
    grass: ["#b8f08a", "#5fae3c", "#e8ffd0"],
    earth: ["#e0c080", "#a87a48", "#f4e0b0"]
  };

  function animateAttack(element, targetWho, strong) {
    return new Promise(function (resolve) {
      var c = fxCanvas();
      var target = $(targetWho === "enemy" ? "#enemy-mon" : "#player-mon");
      var source = $(targetWho === "enemy" ? "#player-mon" : "#enemy-mon");
      window.SFX.play(strong ? "superHit" : "hit");
      if (!c || !target) { resolve(); return; }
      var ctx = c.getContext("2d");
      var from = centerOf(source), to = centerOf(target);
      var colors = ELEMENT_FX[element] || ELEMENT_FX.earth;
      var parts = [];
      for (var i = 0; i < 10; i++) parts.push({ t: -i * 0.08, size: 6 + randInt(8) });
      var burst = [];
      var start = performance.now();
      var flashed = false;
      function frame(now) {
        var t = (now - start) / 700;
        ctx.clearRect(0, 0, c.width, c.height);
        parts.forEach(function (p) {
          var k = clamp(t * 1.6 + p.t, 0, 1);
          if (k <= 0 || k >= 1) return;
          var x = from.x + (to.x - from.x) * k, y = from.y + (to.y - from.y) * k;
          ctx.fillStyle = colors[1];
          ctx.fillRect(Math.round(x / 4) * 4, Math.round(y / 4) * 4, p.size, p.size);
          ctx.fillStyle = colors[0];
          ctx.fillRect(Math.round(x / 4) * 4 + 2, Math.round(y / 4) * 4 + 2, p.size / 2, p.size / 2);
        });
        if (t > 0.6) {
          if (!flashed) {
            flashed = true;
            target.classList.add("hit");
            var cv = $("canvas", target);
            if (cv) {
              var nm = cv.getAttribute("data-sprite");
              var sc = cv.width / 32;
              window.Sprites.draw(cv, nm, { scale: sc, flash: 0.85, flip: targetWho === "player" });
              setTimeout(function () { window.Sprites.draw(cv, nm, { scale: sc, flip: targetWho === "player" }); }, 120);
            }
          }
          var bt = (t - 0.6) / 0.4;
          for (var j = 0; j < 12; j++) {
            var ang = (j / 12) * Math.PI * 2;
            var r = bt * 70;
            ctx.fillStyle = colors[j % 3];
            ctx.fillRect(Math.round((to.x + Math.cos(ang) * r) / 4) * 4, Math.round((to.y + Math.sin(ang) * r) / 4) * 4, 8, 8);
          }
        }
        if (t < 1) requestAnimationFrame(frame);
        else { ctx.clearRect(0, 0, c.width, c.height); target.classList.remove("hit"); resolve(); }
      }
      requestAnimationFrame(frame);
    });
  }

  function sparkleFx(who, color) {
    var c = fxCanvas();
    var target = $(who === "enemy" ? "#enemy-mon" : "#player-mon");
    if (!c || !target) return;
    var ctx = c.getContext("2d");
    var p = centerOf(target);
    var start = performance.now();
    function frame(now) {
      var t = (now - start) / 800;
      ctx.clearRect(0, 0, c.width, c.height);
      for (var i = 0; i < 14; i++) {
        var x = p.x - 60 + ((i * 37) % 120);
        var y = p.y + 60 - t * 130 - (i % 3) * 14;
        ctx.fillStyle = i % 2 ? color : "#ffffff";
        var s = 6;
        ctx.fillRect(Math.round(x / 3) * 3, Math.round(y / 3) * 3, s, 2);
        ctx.fillRect(Math.round(x / 3) * 3 + 2, Math.round(y / 3) * 3 - 2, 2, s);
      }
      if (t < 1) requestAnimationFrame(frame); else ctx.clearRect(0, 0, c.width, c.height);
    }
    requestAnimationFrame(frame);
  }

  function shieldFx() {
    var c = fxCanvas();
    var target = $("#player-mon");
    if (!c || !target) return;
    var ctx = c.getContext("2d");
    var p = centerOf(target);
    var start = performance.now();
    function frame(now) {
      var t = (now - start) / 600;
      ctx.clearRect(0, 0, c.width, c.height);
      ctx.strokeStyle = "#9fd0f0";
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 60 + t * 30, 0, Math.PI * 2);
      ctx.stroke();
      if (t < 1) requestAnimationFrame(frame); else ctx.clearRect(0, 0, c.width, c.height);
    }
    requestAnimationFrame(frame);
  }

  function captureFx() {
    return new Promise(function (resolve) {
      var c = fxCanvas();
      var target = $("#enemy-mon");
      if (!c || !target) { resolve(); return; }
      var ctx = c.getContext("2d");
      var from = centerOf($("#player-mon")), to = centerOf(target);
      var orb = window.Sprites.render("orb");
      var start = performance.now();
      var hidden = false;
      function frame(now) {
        var t = (now - start) / 1400;
        ctx.clearRect(0, 0, c.width, c.height);
        var x, y, rot = 0;
        if (t < 0.45) {
          var k = t / 0.45;
          x = from.x + (to.x - from.x) * k;
          y = from.y + (to.y - from.y) * k - Math.sin(k * Math.PI) * 120;
        } else {
          if (!hidden) { hidden = true; target.style.visibility = "hidden"; }
          x = to.x;
          y = to.y + 20;
          rot = Math.sin((t - 0.45) * 30) * 0.3;
        }
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(rot);
        ctx.drawImage(orb, -32, -32, 64, 64);
        ctx.restore();
        if (t < 1) requestAnimationFrame(frame);
        else {
          ctx.clearRect(0, 0, c.width, c.height);
          target.style.visibility = "";
          resolve();
        }
      }
      requestAnimationFrame(frame);
    });
  }

  /* ======================= 鍵盤 ======================= */
  document.addEventListener("keydown", function (ev) {
    var k = ev.key;
    if ($("#modal")) {
      if (k === "Escape") closeModal();
      return;
    }
    if ($("#evo-overlay")) {
      if (k === "Enter" || k === " ") { ev.preventDefault(); $("#evo-ok").click(); }
      return;
    }
    if (view === "battle" && battle) {
      if (battle.phase === "message" && (k === "Enter" || k === " ")) { ev.preventDefault(); advanceMessage(); return; }
      if (battle.phase === "explain" && (k === "Enter" || k === " ")) { ev.preventDefault(); var eo = $("#explain-ok"); if (eo) eo.click(); return; }
      if (battle.phase === "quiz" && /^[1-4]$/.test(k)) {
        var ob = $("#opt-" + (parseInt(k, 10) - 1));
        if (ob && !ob.disabled) ob.click();
        return;
      }
      if (battle.phase === "command" && /^[1-5]$/.test(k)) {
        var map = { 1: "cmd-attack", 2: "cmd-defend", 3: "cmd-heal", 4: "cmd-capture", 5: "cmd-switch" };
        var cb = $("#" + map[k]);
        if (cb && !cb.disabled) cb.click();
        return;
      }
    }
    if (view === "starter" && /^[1-5]$/.test(k)) {
      var sc = $("#starter-" + D.STARTERS[parseInt(k, 10) - 1]);
      if (sc) sc.click();
    }
    if ((view === "title") && k === "Enter") {
      var f = $(".title-menu button");
      if (f && document.activeElement !== f) f.click();
    }
  });

  window.addEventListener("resize", function () {
    if (view === "battle" && battle) drawBattleBg(battle.floor);
  });

  /* ======================= 啟動 ======================= */
  window.GameDebug = {
    getState: function () { return state; },
    getBattle: function () { return battle; },
    getView: function () { return view; }
  };
  renderTitle();
})();
