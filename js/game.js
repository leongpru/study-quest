/*
 * game.js — 學識精靈地下城 主程式（v2）
 * ---------------------------------------------------------
 * v2：寶可夢式戰鬥（速度／先制／STAB／複合屬性／能力階級／異常狀態）、
 *     培育（種族值／IV／EV／性格）、金幣商店、刪去卡／提示卡、
 *     連續戰鬥波次、題庫難度隨樓層。
 * v3：殺戮尖塔式分岔爬塔（三幕＋終幕）、遺物、鑰匙解鎖終幕。
 * 存檔：自動寫入 localStorage；舊存檔會自動升級到 v3。
 */
(function () {
  "use strict";

  var CFG = window.GAME_CONFIG;
  var D = window.GAME_DATA;
  var SUBJECTS = D.SUBJECTS;
  var SPECIES = D.SPECIES;
  var NATURES = D.NATURES;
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
  function deepClone(o) { return JSON.parse(JSON.stringify(o)); }

  function speciesOf(mon) { return SPECIES[mon.sid]; }
  function isHiddenSpecies(sid) {
    var sp = SPECIES[sid];
    return !!(sp && (sp.hidden || sp.rarity === "hidden"));
  }
  function hiddenBadgeText(sid) {
    return isHiddenSpecies(sid) ? "★ 隱藏稀有 " : "";
  }
  function wildName(sid) {
    return hiddenBadgeText(sid) + SPECIES[sid].name;
  }
  function subjectOfSpecies(sid) { return SPECIES[sid].subject; }

  function typesOf(monOrSid) {
    var sid = typeof monOrSid === "string" ? monOrSid : monOrSid.sid;
    var sp = SPECIES[sid];
    if (sp.types && sp.types.length) return sp.types.slice();
    return [SUBJECTS[sp.subject].element];
  }
  function primaryElement(sid) { return typesOf(sid)[0]; }
  function elementName(el) {
    for (var k in SUBJECTS) if (SUBJECTS[k].element === el) return SUBJECTS[k].elementName;
    return el;
  }
  function subjectTag(subjectKey) {
    var s = SUBJECTS[subjectKey];
    return '<span class="tag" style="background:' + s.color + '">' + s.name + "・" + s.elementName + "</span>";
  }
  function typeBadgesHtml(sid) {
    return '<span class="type-badges">' + typesOf(sid).map(function (el) {
      var sub = D.ELEMENT_SUBJECT[el];
      var s = SUBJECTS[sub];
      return '<span class="tag" style="background:' + s.color + '">' + s.elementName + "</span>";
    }).join("") + "</span>";
  }
  function natureById(id) {
    for (var i = 0; i < NATURES.length; i++) if (NATURES[i].id === id) return NATURES[i];
    return NATURES[0];
  }
  function natureHint(n) {
    if (!n.up) return "無能力修正";
    var names = { hp: "HP", atk: "攻擊", def: "防禦", spd: "速度" };
    return names[n.up] + "＋10%／" + names[n.down] + "－10%";
  }

  function spriteEl(name, scale, opts) { return window.Sprites.spriteCanvas(name, scale, opts); }
  function mountSprite(container, name, scale, opts) {
    container.innerHTML = "";
    container.appendChild(spriteEl(name, scale, opts));
  }

  /* ======================= 存檔 ======================= */
  var state = null;
  var battle = null;
  var view = "title";
  var selectedFloor = 1;
  var climbCursor = null; // selected node id on map
  var climbUi = { panX: 0, panY: 0 };


  /* ======================= v3 爬塔／遺物 ======================= */
  function hasRelic(id) {
    return !!(state && state.relics && state.relics.indexOf(id) >= 0);
  }
  function grantRelic(id, silent) {
    if (!state.relics) state.relics = [];
    if (state.relics.indexOf(id) >= 0) return false;
    state.relics.push(id);
    if (!silent) {
      var r = window.Climb.relicById(id);
      toast("獲得遺物「" + (r ? r.icon + r.name : id) + "」！");
    }
    return true;
  }
  function relicsHtml() {
    if (!state.relics || !state.relics.length) return '<div class="relic-empty">尚未持有遺物。精英／寶箱會掉落。</div>';
    return '<div class="relic-grid">' + state.relics.map(function (id) {
      var r = window.Climb.relicById(id);
      if (!r) return "";
      return '<div class="relic-chip" title="' + esc(r.desc) + '"><span class="relic-ico">' + r.icon + '</span><b>' + esc(r.name) + "</b><small>" + esc(r.desc) + "</small></div>";
    }).join("") + "</div>";
  }
  function ensureClimbMap(s) {
    s = s || state;
    if (!s) return;
    if (!s.climbSeed) s.climbSeed = (Date.now() % 999983) + 1;
    if (!s.climbAct) s.climbAct = 1;
    if (!s.relics) s.relics = [];
    if (s.climbKeys == null) s.climbKeys = 0;
    if (!s.actsCleared) s.actsCleared = [];
    if (s.climbEventPity == null) s.climbEventPity = 0;
    if (s.retrainCost == null) s.retrainCost = CFG.RETRAIN_BASE_COST || 75;
    var act = s.climbAct;
    // If finale not unlocked, clamp to 1-3
    if (act === 4 && !finaleUnlockedFor(s)) act = s.climbAct = 3;
    s.climbMap = window.Climb.generateAct(s.climbSeed, act);
    // Start available = row 0 nodes
    if (!s.climbPath) s.climbPath = [];
    if (!s.climbAvailable || !s.climbAvailable.length) {
      if (!s.climbPath.length) {
        s.climbAvailable = s.climbMap.rows[0].map(function (n) { return n.id; });
        s.climbNode = null;
      } else {
        // rebuild available from last path node
        var last = s.climbPath[s.climbPath.length - 1];
        var node = window.Climb.findNode(s.climbMap.rows, last);
        s.climbNode = last;
        s.climbAvailable = node ? node.next.slice() : [];
      }
    }
  }
  function isTopTierSpecies(sp) {
    // v3.6：最終階段，或至少第 3 階（兼容舊存檔以 3 階為頂的進度）
    if (!sp || sp.line === "boss") return false;
    return !sp.evolvesTo || (sp.stage || 1) >= 3;
  }
  function finaleUnlockedFor(s) {
    s = s || state;
    var act3 = (s.actsCleared || []).indexOf(3) >= 0 || (s.clearedFloors || []).indexOf(CFG.FINAL_BOSS_FLOOR) >= 0 || !!s.champion;
    var maxed = 0;
    var map = { math: false, chinese: false, english: false, science: false, social: false };
    (s.party || []).concat(s.box || []).forEach(function (m) {
      var sp = SPECIES[m.sid];
      if (isTopTierSpecies(sp)) map[sp.subject] = true;
    });
    D.SUBJECT_ORDER.forEach(function (k) { if (map[k]) maxed++; });
    var keys = (s.climbKeys || 0) >= (CFG.CLIMB_KEYS_FOR_FINALE || 3);
    return act3 && maxed >= D.SUBJECT_ORDER.length && keys;
  }
  function finaleUnlockHtml() {
    var act3 = (state.actsCleared || []).indexOf(3) >= 0 || state.champion;
    var map = maxedSubjectsMap();
    var maxed = maxedSubjectCount();
    var keys = state.climbKeys || 0;
    var need = CFG.CLIMB_KEYS_FOR_FINALE || 3;
    var badges = D.SUBJECT_ORDER.map(function (s) {
      return '<span class="tag" style="background:' + (map[s] ? SUBJECTS[s].color : "#cfcaba") + '">' + SUBJECTS[s].name + (map[s] ? "✔" : "・") + "</span>";
    }).join(" ");
    return '<div class="finale-tracker pxbox">' +
      "<b>終幕解鎖條件</b>" +
      "<div>① 通關第三幕：" + (act3 ? "✔" : "尚未") + "</div>" +
      "<div>② 五科各有一隻第3階以上（或最終階段）精靈（" + maxed + "/5）：" + badges + "</div>" +
      "<div>③ 火焰精英鑰匙（" + keys + "/" + need + "）🔥</div>" +
      (finaleUnlockedFor(state) ? '<div class="ok-line">已解鎖終幕・全知星龍！</div>' : "<div>三項齊備後可挑戰終幕。</div>") +
      "</div>";
  }
  function findClimbNode(id) {
    if (!state.climbMap) return null;
    return window.Climb.findNode(state.climbMap.rows, id);
  }
  /* v3.8.9：舊存檔可能保存了含「商店」格的地圖；新版已刪商店格，舊商店格進入時改走學識試煉。
     讀格子資料時一律經這裡，未知格子名也不會令畫面出錯。 */
  var LEGACY_NODE_TYPES = {
    shop: { id: "shop", name: "學識試煉（舊商店）", icon: "🎓", color: "#3b6ea5" }
  };
  function climbNodeType(type) {
    var types = (window.Climb && window.Climb.NODE_TYPES) || {};
    return types[type] || LEGACY_NODE_TYPES[type] || { id: type, name: "節點", icon: "❔", color: "#6a6a6a" };
  }
  function migrateLegacyClimbMap(s) {
    if (!s || !s.climbMap || !s.climbMap.rows) return;
    s.climbMap.rows.forEach(function (row) {
      (row || []).forEach(function (n) {
        if (n && n.type === "shop") { n.type = "trial"; n.legacyShop = true; }
      });
    });
  }
  function beginAct(act) {
    state.climbAct = act;
    state.climbPath = [];
    state.climbNode = null;
    state.climbEventPity = 0;
    state.climbBuffs = {};
    // new map with shifted seed per act
    state.climbMap = window.Climb.generateAct(state.climbSeed + act * 10007, act);
    state.climbAvailable = state.climbMap.rows[0].map(function (n) { return n.id; });
    climbCursor = state.climbAvailable[0] || null;
    save();
  }
  function shopPrice(base) {
    var p = base;
    if (hasRelic("shop_coupon")) p = Math.max(1, Math.round(p * 0.85));
    return p;
  }


  function emptyBag() {
    return {
      ball_poke: 5, ball_great: 0, ball_ultra: 0,
      potion: 2, fullcure: 1,
      cutcard: 1, hintcard: 1,
      vit_hp: 0, vit_atk: 0, vit_def: 0, vit_spd: 0,
      evo_stone: 0
    };
  }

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
      legend: false,
      battlesWon: 0,
      gold: CFG.GOLD_START,
      bag: emptyBag(),
      savedBattle: null,
      // v3 climb
      relics: [],
      climbKeys: 0,
      climbSeed: 0,
      climbAct: 1,
      climbMap: null,
      climbPath: [], // visited node ids this act
      climbAvailable: [], // currently clickable node ids
      climbNode: null, // current node id (last cleared / standing)
      climbEventPity: 0, // consecutive ? without fight
      actsCleared: [],
      retrainCost: CFG.RETRAIN_BASE_COST || 75,
      climbMode: true,
      goldEconomyV33: true
    };
  }

  function migrateMon(m) {
    if (!m.iv) m.iv = { hp: randInt(32), atk: randInt(32), def: randInt(32), spd: randInt(32) };
    if (!m.ev) m.ev = { hp: 0, atk: 0, def: 0, spd: 0 };
    if (!m.nature) m.nature = pick(NATURES).id;
    if (m.status === undefined) m.status = null;
    if (m.sleepTurns === undefined) m.sleepTurns = 0;
    if (typeof m.exp !== "number" || m.exp < 0) m.exp = 0; // v3.4 經驗值，舊存檔預設 0
    // 重新校正 HP 上限（種族值公式）
    var mh = maxHp(m);
    if (m.hp == null || m.hp > mh) m.hp = mh;
    if (m.hp < 0) m.hp = 0;
    return m;
  }

  function migrateState(s) {
    if (!s) return null;
    var ecoAlready = !!s.goldEconomyV33; // 要在補預設值之前判斷（新遊戲預設已是新經濟）
    var base = newState(s.trainerName);
    for (var k in base) if (s[k] === undefined) s[k] = base[k];
    if (!s.bag) s.bag = emptyBag();
    for (var bk in base.bag) if (s.bag[bk] === undefined) s.bag[bk] = base.bag[bk];
    if (s.gold == null) s.gold = CFG.GOLD_START;
    if (s.version < 2) {
      (s.party || []).forEach(migrateMon);
      (s.box || []).forEach(migrateMon);
      if ((s.bag.ball_poke || 0) < 1) s.bag.ball_poke = 1;
      s.version = 2;
    } else {
      (s.party || []).forEach(migrateMon);
      (s.box || []).forEach(migrateMon);
    }
    if (s.version < 3) {
      if (!s.relics) s.relics = [];
      if (s.climbKeys == null) s.climbKeys = 0;
      if (!s.actsCleared) s.actsCleared = [];
      if (s.champion && s.actsCleared.indexOf(3) < 0) s.actsCleared.push(3);
      if (s.clearedFloors && s.clearedFloors.indexOf(CFG.FINAL_BOSS_FLOOR) >= 0 && s.actsCleared.indexOf(3) < 0) s.actsCleared.push(3);
      if (s.clearedFloors && s.clearedFloors.indexOf(CFG.MID_BOSS_FLOOR) >= 0 && s.actsCleared.indexOf(1) < 0) s.actsCleared.push(1);
      if (!s.climbSeed) s.climbSeed = (Date.now() % 1000000) ^ ((s.battlesWon || 0) * 997);
      if (s.retrainCost == null) s.retrainCost = CFG.RETRAIN_BASE_COST || 75;
      if (s.climbMode == null) s.climbMode = true;
      if (s.climbEventPity == null) s.climbEventPity = 0;
      if (!s.climbMap) ensureClimbMap(s);
      s.version = 3;
    } else {
      if (!s.climbMap) ensureClimbMap(s);
    }
    migrateLegacyClimbMap(s);
    // v3.3 金幣經濟改制：舊存檔金幣與再訓練費用按比例換算一次（只換一次）
    if (!ecoAlready) {
      if (typeof s.gold === "number") s.gold = Math.max(CFG.GOLD_START, Math.round(s.gold / 15));
      if (typeof s.retrainCost === "number") s.retrainCost = Math.max(CFG.RETRAIN_BASE_COST || 20, Math.round(s.retrainCost / 4));
      s.goldEconomyV33 = true;
    }
    // 防卡關：沒球就送 1
    if ((s.bag.ball_poke || 0) + (s.bag.ball_great || 0) + (s.bag.ball_ultra || 0) <= 0) {
      s.bag.ball_poke = 1;
    }
    return s;
  }

  /* ======================= v3.5 存檔轉移（存檔碼／存檔檔） =======================
   * 純前端、免伺服器：把整個存檔 JSON 壓縮（瀏覽器內建 CompressionStream；沒有就用內建簡易壓縮）
   * 再轉成 Base64 文字，加上格式標記與檢查碼，方便複製到另一部裝置貼上匯入。
   */
  var SAVE_CODE_TAG = "SQ36";
  var SAVE_CODE_TAG_LEGACY = ["SQ35", "SQ36"];
  var SAVE_FILE_TAG = "xueshi-jingling-dungeon-save";

  function fnv1a(bytes) {
    var h = 0x811c9dc5;
    for (var i = 0; i < bytes.length; i++) { h ^= bytes[i]; h = Math.imul(h, 0x01000193) >>> 0; }
    return ("0000000" + h.toString(16)).slice(-8);
  }
  function bytesToB64(bytes) {
    var bin = "";
    for (var i = 0; i < bytes.length; i += 0x2000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x2000));
    return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }
  function b64ToBytes(str) {
    var s = str.replace(/-/g, "+").replace(/_/g, "/");
    while (s.length % 4) s += "=";
    var bin = atob(s);
    var out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  /* 內建簡易壓縮（LZW，以 UTF-8 位元組為單位）：不依賴外部函式庫，瀏覽器沒有 CompressionStream 時使用 */
  function lzCompress(bytes) {
    if (!bytes.length) return new Uint8Array(0);
    var out = [], table = new Map(), dictSize = 256;
    var w = bytes[0];
    for (var i = 1; i < bytes.length; i++) {
      var c = bytes[i], key = w * 256 + c;
      if (table.has(key)) { w = table.get(key); continue; }
      out.push(w);
      if (dictSize < 65535) table.set(key, dictSize++);
      w = c;
    }
    out.push(w);
    var res = new Uint8Array(out.length * 2);
    for (var j = 0; j < out.length; j++) { res[j * 2] = out[j] >> 8; res[j * 2 + 1] = out[j] & 255; }
    return res;
  }
  function lzDecompress(bytes) {
    if (!bytes.length || bytes.length % 2) throw new Error("bad lz");
    var codes = [];
    for (var i = 0; i < bytes.length; i += 2) codes.push((bytes[i] << 8) | bytes[i + 1]);
    var dict = [], dictSize = 256;
    if (codes[0] > 255) throw new Error("bad lz");
    var w = [codes[0]];
    var parts = [w];
    var total = 1;
    for (var k = 1; k < codes.length; k++) {
      var code = codes[k], entry;
      if (code < 256) entry = [code];
      else if (dict[code]) entry = dict[code];
      else if (code === dictSize) entry = w.concat([w[0]]);
      else throw new Error("bad lz");
      parts.push(entry);
      total += entry.length;
      if (dictSize < 65535) dict[dictSize++] = w.concat([entry[0]]);
      w = entry;
    }
    var out = new Uint8Array(total), pos = 0;
    for (var q = 0; q < parts.length; q++) { var part = parts[q]; for (var z = 0; z < part.length; z++) out[pos++] = part[z]; }
    return out;
  }
  function streamBytes(bytes, stream) {
    return new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer().then(function (b) { return new Uint8Array(b); });
  }
  function currentSaveJson() {
    if (state) save();
    var raw = null;
    try { raw = localStorage.getItem(CFG.SAVE_KEY); } catch (e) {}
    if (!raw && state) raw = JSON.stringify(state);
    return raw;
  }
  /** 產生存檔碼：SQ36-/SQ35-<Z|L|P>-<檢查碼>-<內容> */
  function makeSaveCode() {
    var json = currentSaveJson();
    if (!json) return Promise.reject(new Error("no save"));
    var rawBytes = new TextEncoder().encode(json);
    var sum = fnv1a(rawBytes);
    var lz = function () { return { m: "L", bytes: lzCompress(rawBytes) }; };
    var p = typeof CompressionStream === "function"
      ? streamBytes(rawBytes, new CompressionStream("deflate-raw")).then(function (b) { return { m: "Z", bytes: b }; }, lz)
      : Promise.resolve().then(lz);
    return p.then(function (r) {
      if (r.bytes.length >= rawBytes.length) r = { m: "P", bytes: rawBytes };
      return SAVE_CODE_TAG + "-" + r.m + "-" + sum + "-" + bytesToB64(r.bytes);
    });
  }
  function saveError(msg) { var e = new Error(msg); e.userMessage = msg; return e; }
  var MSG_DAMAGED = "存檔碼已損壞或不完整（可能沒有複製完整）。目前的進度沒有改變。";
  function validateImportedSave(o) {
    var bad = function () { throw saveError("這不是「學識精靈地下城」的有效存檔。目前的進度沒有改變。"); };
    if (!o || typeof o !== "object" || Array.isArray(o)) bad();
    if (!Array.isArray(o.party) || !o.party.length) bad();
    if (typeof o.trainerName !== "string") bad();
    if (typeof o.version !== "number" || o.version < 1 || o.version > (CFG.SAVE_VERSION || 3)) bad();
    for (var i = 0; i < o.party.length; i++) {
      var m = o.party[i];
      if (!m || typeof m.sid !== "string" || !SPECIES[m.sid]) bad();
    }
    if (o.box != null && !Array.isArray(o.box)) bad();
    if (o.bag != null && (typeof o.bag !== "object" || Array.isArray(o.bag))) bad();
    return o;
  }
  /** 解析存檔碼或存檔檔內容：成功 resolve 存檔物件，失敗 reject（帶中文 userMessage） */
  function parseSaveInput(text) {
    return Promise.resolve().then(function () {
      var src = String(text || "");
      var t = src.replace(/[\s\u200b\uFEFF]+/g, "");
      if (!t) throw saveError("沒有輸入任何內容。目前的進度沒有改變。");
      if (t.charAt(0) === "{") {
        var obj;
        try { obj = JSON.parse(src); } catch (e) { throw saveError("存檔檔內容損壞，無法讀取。目前的進度沒有改變。"); }
        if (obj && obj.tag === SAVE_FILE_TAG && obj.save) obj = obj.save;
        return validateImportedSave(obj);
      }
      t = t.replace(/[\uFF01-\uFF5E]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 0xFEE0); });
      var mm = /^SQ3[56]-([ZLP])-([0-9a-fA-F]{8})-([A-Za-z0-9\-_]+)$/.exec(t);
      if (!mm) {
        if (/^SQ3[56]/i.test(t)) throw saveError(MSG_DAMAGED);
        throw saveError("這不是「學識精靈地下城」的存檔碼。請確認貼上的是本遊戲匯出的存檔碼。目前的進度沒有改變。");
      }
      var method = mm[1], sum = mm[2].toLowerCase(), payload;
      try { payload = b64ToBytes(mm[3]); } catch (e) { throw saveError(MSG_DAMAGED); }
      var bytesP;
      if (method === "Z") {
        if (typeof DecompressionStream !== "function") throw saveError("這部裝置的瀏覽器太舊，無法解開這個存檔碼。請改用存檔檔，或更新瀏覽器。");
        bytesP = streamBytes(payload, new DecompressionStream("deflate-raw")).then(function (b) { return b; }, function () { throw saveError(MSG_DAMAGED); });
      } else if (method === "L") {
        bytesP = Promise.resolve().then(function () { return lzDecompress(payload); }, function () { throw saveError(MSG_DAMAGED); });
      } else bytesP = Promise.resolve(payload);
      return bytesP.then(function (bytes) {
        if (fnv1a(bytes) !== sum) throw saveError("存檔碼已損壞或不完整（檢查碼不符）。目前的進度沒有改變。");
        var obj;
        try { obj = JSON.parse(new TextDecoder().decode(bytes)); } catch (e) { throw saveError(MSG_DAMAGED); }
        return validateImportedSave(obj);
      });
    });
  }
  function applyImportedSave(obj) {
    var migrated = migrateState(deepClone(obj));
    if (!migrated || !migrated.party || !migrated.party.length) throw saveError("存檔內容無法使用。目前的進度沒有改變。");
    var json = JSON.stringify(migrated);
    try { localStorage.setItem(CFG.SAVE_KEY, json); } catch (e) { throw saveError("無法寫入這部裝置的存檔空間。目前的進度沒有改變。"); }
    state = migrated;
    battle = null;
    if (!state.settings) state.settings = { sound: true };
    window.SFX.setEnabled(state.settings.sound !== false);
    closeModal();
    var hiddenGoneImp = discardHiddenSavedBattle();
    if (state.savedBattle && !state.savedBattle.over && state.savedBattle.enemy) {
      battle = state.savedBattle;
      if (!battle.waves) { battle.waves = [battle.enemy]; battle.waveIndex = 0; }
      if (!battle.pStages) battle.pStages = { atk: 0, def: 0, spd: 0 };
      if (!battle.eStages) battle.eStages = { atk: 0, def: 0, spd: 0 };
      renderBattle();
      resumeBattle();
    } else renderHub(hiddenGoneImp ? HIDDEN_RELOAD_MSG : null);
    toast("已匯入存檔：訓練家 " + state.trainerName + " 的進度已接續！");
  }
  function confirmImport(obj) {
    var existing = null;
    try { existing = localStorage.getItem(CFG.SAVE_KEY); } catch (e) {}
    var summary = "訓練家「" + esc(obj.trainerName) + "」・隊伍 " + obj.party.length + " 隻・金幣 " + (typeof obj.gold === "number" ? obj.gold : 0) +
      "・第 " + (obj.climbAct || 1) + " 幕";
    if (!existing && !state) {
      try { applyImportedSave(obj); } catch (e) { toast(e.userMessage || "匯入失敗，目前的進度沒有改變。"); }
      return;
    }
    var bd = modal("匯入存檔？",
      "<p>找到存檔：" + summary + "</p><p><b>匯入後會覆蓋這部裝置目前的進度</b>，確定要匯入嗎？</p>",
      '<button class="btn" id="import-no">取消</button><button class="btn btn-danger" id="import-yes">確定匯入</button>');
    $("#import-no", bd).onclick = function () { closeModal(); openSaveTransfer(); };
    $("#import-yes", bd).onclick = function () {
      try { applyImportedSave(obj); } catch (e) { closeModal(); toast(e.userMessage || "匯入失敗，目前的進度沒有改變。"); }
    };
  }
  function downloadSaveFile() {
    var json = currentSaveJson();
    if (!json) { toast("目前沒有存檔可以下載"); return; }
    var wrapped = '{"tag":"' + SAVE_FILE_TAG + '","exportedAt":"' + new Date().toISOString() + '","save":' + json + "}";
    try {
      var blob = new Blob([wrapped], { type: "application/json" });
      var a = document.createElement("a");
      var d = new Date();
      var stamp = d.getFullYear() + ("0" + (d.getMonth() + 1)).slice(-2) + ("0" + d.getDate()).slice(-2);
      a.href = URL.createObjectURL(blob);
      a.download = "xueshi-save-" + stamp + ".json";
      document.body.appendChild(a);
      a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
      toast("已下載存檔檔");
    } catch (e) { toast("這部裝置無法下載檔案，請改用存檔碼"); }
  }
  function openSaveTransfer() {
    var hasNow = !!state;
    if (!hasNow) { try { hasNow = !!localStorage.getItem(CFG.SAVE_KEY); } catch (e) {} }
    if (hasNow && !state) state = load();
    var body =
      '<div class="save-transfer">' +
      '<div class="st-sec"><b>① 匯出：把進度帶到另一部裝置</b>' +
      '<p class="st-note">按「複製存檔碼」，到另一部裝置打開遊戲，按「存檔轉移」→ 貼上 → 「讀取存檔碼」。</p>' +
      '<textarea class="st-code" id="st-export-code" readonly rows="3" placeholder="產生中…"></textarea>' +
      '<div class="st-btns"><button class="btn btn-primary btn-small" id="st-copy"' + (hasNow ? "" : " disabled") + '>複製存檔碼</button>' +
      '<button class="btn btn-small" id="st-select"' + (hasNow ? "" : " disabled") + '>全選存檔碼</button>' +
      '<button class="btn btn-small" id="st-download"' + (hasNow ? "" : " disabled") + '>下載存檔檔</button></div>' +
      '<div class="st-info" id="st-export-info"></div></div>' +
      '<div class="st-sec"><b>② 匯入：接續另一部裝置的進度</b>' +
      '<p class="st-note">把存檔碼貼在下面，或選擇存檔檔。匯入前會先請你確認；錯誤的存檔碼不會影響目前進度。</p>' +
      '<textarea class="st-code" id="st-import-code" rows="3" placeholder="在這裡貼上存檔碼（SQ36-…／舊版 SQ35-…）" autocapitalize="off" autocorrect="off" spellcheck="false"></textarea>' +
      '<div class="st-info st-error" id="st-import-msg" role="alert"></div>' +
      '<div class="st-btns"><button class="btn btn-primary btn-small" id="st-import">讀取存檔碼</button>' +
      '<label class="btn btn-small st-file-label" for="st-file">選擇存檔檔</label>' +
      '<input type="file" id="st-file" accept=".json,application/json,text/plain" hidden></div>' +
      "</div>" +
      "</div>";
    var bd = modal("💾 存檔轉移（換裝置接續進度）", body, "", function (root) {
      var out = $("#st-export-code", root);
      if (hasNow) {
        makeSaveCode().then(function (code) {
          out.value = code;
          $("#st-export-info", root).textContent = "存檔碼長度：" + code.length + " 個字元";
        }, function () { out.placeholder = "無法產生存檔碼，請改用下載存檔檔"; });
      } else out.placeholder = "目前沒有存檔";
      function selectOut() { out.focus(); out.select(); try { out.setSelectionRange(0, out.value.length); } catch (e) {} }
      $("#st-select", root).onclick = selectOut;
      $("#st-copy", root).onclick = function () {
        selectOut();
        var done = function () { toast("已複製存檔碼！"); };
        var fallback = function () {
          var okCopy = false;
          try { okCopy = document.execCommand("copy"); } catch (e) {}
          if (okCopy) done(); else toast("請長按已選取的存檔碼，選擇「拷貝」");
        };
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(out.value).then(done, fallback);
        else fallback();
      };
      $("#st-download", root).onclick = downloadSaveFile;
      var msg = $("#st-import-msg", root);
      function handleText(text) {
        msg.textContent = "";
        parseSaveInput(text).then(function (obj) { confirmImport(obj); }, function (e) {
          msg.textContent = (e && e.userMessage) || "存檔碼無法讀取。目前的進度沒有改變。";
        });
      }
      $("#st-import", root).onclick = function () { handleText($("#st-import-code", root).value); };
      $("#st-file", root).onchange = function (ev) {
        var f = ev.target.files && ev.target.files[0];
        if (!f) return;
        var reader = new FileReader();
        reader.onload = function () { handleText(String(reader.result || "")); };
        reader.onerror = function () { msg.textContent = "無法讀取這個檔案。目前的進度沒有改變。"; };
        reader.readAsText(f);
      };
    });
    return bd;
  }

  function save() {
    if (!state) return;
    try {
      state.savedBattle = battle && !battle.over ? battle : null;
      localStorage.setItem(CFG.SAVE_KEY, JSON.stringify(state));
    } catch (e) {}
  }

  function load() {
    try {
      var raw = localStorage.getItem(CFG.SAVE_KEY);
      if (!raw) return null;
      var s = JSON.parse(raw);
      if (!s || !s.party || !s.party.length) return null;
      var needEcoSave = !s.goldEconomyV33;
      var m = migrateState(s);
      if (needEcoSave && m) { try { localStorage.setItem(CFG.SAVE_KEY, JSON.stringify(m)); } catch (e) {} }
      return m;
    } catch (e) { return null; }
  }

  function hasSave() { return !!load(); }

  /* ======================= 培育：種族值／IV／EV／性格 ======================= */
  function rollIV() { return { hp: randInt(32), atk: randInt(32), def: randInt(32), spd: randInt(32) }; }
  function emptyEV() { return { hp: 0, atk: 0, def: 0, spd: 0 }; }

  function natureMod(mon, stat) {
    var n = natureById(mon.nature);
    if (n.up === stat) return 1.1;
    if (n.down === stat) return 0.9;
    return 1.0;
  }

  function lineageOf(monOrSid) {
    var sid = typeof monOrSid === "string" ? monOrSid : (monOrSid && monOrSid.sid);
    var sp = SPECIES[sid];
    var id = (sp && sp.lineage) || "tome_balance";
    var L = (D.LINEAGES && D.LINEAGES[id]) || null;
    return L || { id: id, name: "均衡成長系", desc: "", growth: { hp: 1, atk: 1, def: 1, spd: 1 } };
  }
  function lineageGrowth(mon, stat) {
    var g = lineageOf(mon).growth || {};
    var v = g[stat];
    return typeof v === "number" ? v : 1;
  }
  function snapshotStats(mon) {
    return { hp: calcStat(mon, "hp"), atk: calcStat(mon, "atk"), def: calcStat(mon, "def"), spd: calcStat(mon, "spd") };
  }
  function formatStatDelta(before, after) {
    function d(k, label) {
      var n = after[k] - before[k];
      return label + (n >= 0 ? "＋" : "") + n;
    }
    return d("hp", "HP ") + "・" + d("atk", "攻 ") + "・" + d("def", "防 ") + "・" + d("spd", "速 ");
  }
  function levelUpMon(mon, times) {
    times = times || 1;
    if (!mon || mon.level >= 20) return null;
    var before = snapshotStats(mon);
    var gained = 0;
    for (var i = 0; i < times && mon.level < 20; i++) {
      var ratio = mon.hp / Math.max(1, maxHp(mon));
      mon.level += 1;
      mon.hp = Math.max(1, Math.round(maxHp(mon) * ratio));
      gained++;
    }
    if (!gained) return null;
    var after = snapshotStats(mon);
    var lin = lineageOf(mon);
    var nat = natureById(mon.nature);
    return {
      mon: mon,
      gained: gained,
      before: before,
      after: after,
      deltaText: formatStatDelta(before, after),
      lineageName: lin.name,
      lineageDesc: lin.desc || "",
      natureName: nat.name,
      natureHint: natureHint(nat)
    };
  }

  /* ======================= v3.4 經驗值 ======================= */
  function maxLevel() { return (CFG.EXP && CFG.EXP.MAX_LEVEL) || 20; }
  function expToNext(level) {
    // 升到下一級所需經驗：Lv5→6 約 27（2～3 場）、Lv10～14 約 48～65（4～5 場）、Lv15～19 約 69～86（6～8 場）
    if (level >= maxLevel()) return 0;
    return Math.round(6 + level * 4.2);
  }
  function expFromEnemy(e) {
    var base = 8 + Math.floor((e.level || 5) * 0.35);
    var sp = SPECIES[e.sid];
    if (sp && sp.line === "boss") base = Math.round(base * 2.2);
    else if (e._burnElite) base = Math.round(base * 1.8);
    else if (e._elite) base = Math.round(base * 1.5);
    return Math.max(6, base);
  }
  function gainExp(mon, amount) {
    if (!mon) return null;
    if (typeof mon.exp !== "number") mon.exp = 0;
    var before = snapshotStats(mon);
    var startLevel = mon.level;
    var gained = 0;
    if (mon.level < maxLevel()) {
      mon.exp += amount;
      while (mon.level < maxLevel() && mon.exp >= expToNext(mon.level)) {
        mon.exp -= expToNext(mon.level);
        var ratio = mon.hp / Math.max(1, maxHp(mon));
        mon.level += 1;
        if (mon.hp > 0) mon.hp = Math.max(1, Math.round(maxHp(mon) * ratio));
        else mon.hp = Math.min(mon.hp, maxHp(mon));
        gained++;
      }
      if (mon.level >= maxLevel()) mon.exp = 0;
    }
    var after = snapshotStats(mon);
    var lin = lineageOf(mon);
    var nat = natureById(mon.nature);
    var need = expToNext(mon.level);
    return {
      mon: mon, amount: amount, gained: gained, startLevel: startLevel,
      before: before, after: after,
      deltaText: formatStatDelta(before, after),
      lineageName: lin.name, lineageDesc: lin.desc || "",
      natureName: nat.name, natureHint: natureHint(nat),
      exp: mon.exp, need: need, remain: need ? Math.max(0, need - mon.exp) : 0
    };
  }
  function expBarHtml(mon) {
    if (!mon || mon.level >= maxLevel()) return '<div class="exp-line">EXP：已達最高等級 Lv' + maxLevel() + "</div>";
    var need = expToNext(mon.level);
    var cur = mon.exp || 0;
    var pct = Math.round(clamp(cur / need, 0, 1) * 100);
    return '<div class="exp-line">EXP ' + cur + "／" + need + "（距離升級還差 " + (need - cur) + "）</div>" +
      '<div class="exp-bar"><i style="width:' + pct + '%"></i></div>';
  }

  // 寶可夢風格公式（Lv 約 3–20）＋系列特長成長倍率＋性格修正
  function calcStat(mon, stat) {
    var sp = SPECIES[mon.sid];
    var base = (sp.base && sp.base[stat]) || 40;
    var iv = (mon.iv && mon.iv[stat]) || 0;
    var ev = (mon.ev && mon.ev[stat]) || 0;
    var lv = mon.level || 5;
    var growth = lineageGrowth(mon, stat);
    if (stat === "hp") {
      var hp = Math.floor((2 * base + iv + Math.floor(ev / 4)) * lv / 100 * growth) + lv + 10;
      if (typeof hasRelic === "function" && hasRelic("star_scale") && mon && !mon._enemy) hp = Math.max(1, Math.floor(hp * 1.08));
      return hp;
    }
    var raw = Math.floor((2 * base + iv + Math.floor(ev / 4)) * lv / 100 * growth) + 5;
    var v = Math.max(1, Math.floor(raw * natureMod(mon, stat)));
    if (typeof hasRelic === "function" && hasRelic("star_scale") && mon && !mon._enemy) v = Math.max(1, Math.floor(v * 1.08));
    return v;
  }

  function maxHp(mon) { return calcStat(mon, "hp"); }
  function atkOf(mon) { return calcStat(mon, "atk"); }
  function defOf(mon) { return calcStat(mon, "def"); }
  function spdOf(mon) { return calcStat(mon, "spd"); }

  function stageMult(stage) {
    stage = clamp(stage || 0, -6, 6);
    if (stage >= 0) return (2 + stage) / 2;
    return 2 / (2 - stage);
  }

  function battleAtk(mon, stages, isEnemy) {
    var st = stages || { atk: 0, def: 0, spd: 0 };
    var v = atkOf(mon) * stageMult(st.atk);
    if (mon.status === "burn") v *= CFG.BURN_ATK_MULT;
    return v;
  }
  function battleDef(mon, stages) {
    var st = stages || { atk: 0, def: 0, spd: 0 };
    return defOf(mon) * stageMult(st.def);
  }
  function battleSpd(mon, stages) {
    var st = stages || { atk: 0, def: 0, spd: 0 };
    var v = spdOf(mon) * stageMult(st.spd);
    if (mon.status === "para") v *= CFG.PARA_SPEED_MULT;
    return v;
  }

  function ivTotal(mon) {
    return (mon.iv.hp + mon.iv.atk + mon.iv.def + mon.iv.spd);
  }
  function talentLabel(mon) {
    var vcount = 0;
    ["hp", "atk", "def", "spd"].forEach(function (k) { if (mon.iv[k] === 31) vcount++; });
    if (vcount >= 4) return vcount + "V 天才！";
    if (vcount >= 2) return vcount + "V 優秀";
    if (ivTotal(mon) >= 90) return "優秀";
    if (ivTotal(mon) >= 60) return "不錯";
    return "普通";
  }
  function formatIV(v) {
    return v === 31 ? '<span class="iv-v">' + v + " V</span>" : String(v);
  }

  function evTotal(mon) {
    return (mon.ev.hp || 0) + (mon.ev.atk || 0) + (mon.ev.def || 0) + (mon.ev.spd || 0);
  }
  function grantEV(mon, yieldMap) {
    if (!yieldMap) return;
    Object.keys(yieldMap).forEach(function (stat) {
      var add = yieldMap[stat];
      var roomStat = CFG.EV_STAT_CAP - (mon.ev[stat] || 0);
      var roomTotal = CFG.EV_TOTAL_CAP - evTotal(mon);
      var n = Math.min(add, roomStat, roomTotal);
      if (n > 0) mon.ev[stat] = (mon.ev[stat] || 0) + n;
    });
  }
  function applyVitamin(mon, stat) {
    var roomStat = CFG.EV_STAT_CAP - (mon.ev[stat] || 0);
    var roomTotal = CFG.EV_TOTAL_CAP - evTotal(mon);
    var n = Math.min(CFG.EV_VITAMIN, roomStat, roomTotal);
    if (n <= 0) return 0;
    mon.ev[stat] = (mon.ev[stat] || 0) + n;
    // HP 可能上升：按比例補血
    var ratio = mon.hp / Math.max(1, maxHp(mon));
    // recalc after EV
    mon.hp = Math.min(maxHp(mon), Math.max(1, Math.round(maxHp(mon) * ratio)));
    return n;
  }

  function makeMon(sid, level) {
    var mon = {
      uid: state.nextUid++,
      sid: sid,
      level: level || 5,
      iv: rollIV(),
      ev: emptyEV(),
      nature: pick(NATURES).id,
      status: null,
      sleepTurns: 0,
      exp: 0,
      hp: 1
    };
    mon.hp = maxHp(mon);
    return mon;
  }

  function allOwned() { return state.party.concat(state.box); }

  function addCaught(mon) {
    state.dexCaught[mon.sid] = true;
    state.dexSeen[mon.sid] = true;
    if (state.party.length < CFG.PARTY_MAX) { state.party.push(mon); return "party"; }
    state.box.push(mon);
    return "box";
  }

  /* ======================= 屬性相剋（支援複合）======================= */
  function typePairMult(attEl, defEl) {
    var extra = D.ELEMENT_BEATS_EXTRA || {};
    if (D.ELEMENT_BEATS[attEl] === defEl || extra[attEl] === defEl) return CFG.TYPE_MULTIPLIER.SUPER;
    if (D.ELEMENT_BEATS[defEl] === attEl || extra[defEl] === attEl) return CFG.TYPE_MULTIPLIER.NOT_VERY;
    return CFG.TYPE_MULTIPLIER.NORMAL;
  }
  function effectiveness(attEl, defTypes) {
    var types = Array.isArray(defTypes) ? defTypes : [defTypes];
    var mult = 1;
    types.forEach(function (t) { mult *= typePairMult(attEl, t); });
    var label = "";
    if (mult >= 4) label = "超級絕佳！";
    else if (mult > 1) label = "效果絕佳！";
    else if (mult <= 0.25) label = "幾乎無效……";
    else if (mult < 1) label = "效果不太好……";
    return { mult: mult, label: label };
  }
  function hasSTAB(mon, attEl) {
    return typesOf(mon).indexOf(attEl) >= 0;
  }

  /* ======================= 進化 ======================= */
  function evoNeed(sp) {
    var E = CFG.EVOLUTION;
    var need;
    if (sp.stage === 1) need = { count: E.STAGE2, level: E.STAGE2_LEVEL || 1 };
    else if (sp.stage === 2) need = { count: E.STAGE3, level: E.STAGE3_LEVEL || 1 };
    else if (sp.stage === 3) need = { count: E.STAGE4 || 55, level: E.STAGE4_LEVEL || 22 };
    else need = { count: E.STAGE5 || 80, level: E.STAGE5_LEVEL || 26 };
    if (sp.hidden || sp.rarity === "hidden") {
      var mult = E.HIDDEN_STAGE_MULT || 1.15;
      need = { count: Math.ceil(need.count * mult), level: need.level + 1 };
    }
    return need;
  }
  function evoTarget(mon) {
    var sp = SPECIES[mon.sid];
    if (!sp.evolvesTo) return null;
    var count = state.subjectCorrect[sp.subject] || 0;
    var need = evoNeed(sp);
    // 只會向前進化，已進化的舊存檔不受新門檻影響
    if (count >= need.count && (mon.level || 1) >= need.level) return sp.evolvesTo;
    return null;
  }
  function evoProgress(mon) {
    var sp = SPECIES[mon.sid];
    var count = state.subjectCorrect[sp.subject] || 0;
    if (!sp.evolvesTo) return { text: sp.line === "boss" ? "" : "已是最終階段", pct: 100, count: count, need: count };
    var need = evoNeed(sp);
    var from = 0;
    if (sp.stage === 2) from = CFG.EVOLUTION.STAGE2;
    else if (sp.stage === 3) from = CFG.EVOLUTION.STAGE3;
    else if (sp.stage === 4) from = CFG.EVOLUTION.STAGE4 || CFG.EVOLUTION.STAGE3;
    else if (sp.stage >= 5) from = CFG.EVOLUTION.STAGE5 || CFG.EVOLUTION.STAGE4 || CFG.EVOLUTION.STAGE3;
    var pct = clamp((count - from) / Math.max(1, need.count - from), 0, 1) * 100;
    var lvOk = (mon.level || 1) >= need.level;
    var text = SUBJECTS[sp.subject].name + "答對 " + count + "／" + need.count + " 題　＋　Lv" + need.level +
      (lvOk ? "✔" : "（現在 Lv" + (mon.level || 1) + "）") + " 進化";
    return { text: text, pct: pct, count: count, need: need.count };
  }

  var evoQueue = [];
  function checkEvolutions() {
    allOwned().forEach(function (mon) {
      var guard = 0;
      var to = evoTarget(mon);
      while (to && guard++ < 6) {
        var fromSid = mon.sid;
        var ratio = mon.hp / Math.max(1, maxHp(mon));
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
  function floorInfo(floor) {
    for (var i = 0; i < D.FLOORS.length; i++) if (D.FLOORS[i].floor === floor) return D.FLOORS[i];
    // climb synthetic floor
    if (battle && battle.isGrind) {
      var gdiff = window.Climb.difficultyFor(state.climbAct, battle.grindRow || 0, "monster");
      return {
        floor: floor,
        name: window.Climb.actMeta(state.climbAct).name + "・R" + ((battle.grindRow || 0) + 1),
        tier: gdiff.tier || battle.tier || 1,
        level: gdiff.level || 5,
        waves: 1,
        boss: null,
        pool: []
      };
    }
    if (battle && battle.climbNodeId) {
      var node = findClimbNode(battle.climbNodeId);
      var diff = node ? window.Climb.difficultyFor(state.climbAct, node.row, node.type || battle.climbType) : null;
      return {
        floor: floor,
        name: (window.Climb.actMeta(state.climbAct).name) + (node ? ("・R" + (node.row + 1)) : ""),
        tier: (diff && diff.tier) || battle.tier || 1,
        level: (diff && diff.level) || 5,
        waves: battle.waves ? battle.waves.length : 1,
        boss: battle.boss ? (state.climbMap && state.climbMap.bossId) : null,
        pool: []
      };
    }
    return D.FLOORS[0];
  }

  function shuffleOptions(q) {
    var idx = [0, 1, 2, 3];
    for (var i = idx.length - 1; i > 0; i--) {
      var j = randInt(i + 1);
      var t = idx[i]; idx[i] = idx[j]; idx[j] = t;
    }
    return {
      id: q.id, subject: q.subject, tier: q.tier, grade: q.grade, question: q.question,
      options: idx.map(function (k) { return q.options[k]; }),
      answerIndex: idx.indexOf(q.answerIndex),
      explanation: q.explanation
    };
  }

  /* v3.3：精靈等級越高，題目難度越高 */
  function levelDifficulty(level) {
    level = level || 1;
    if (level <= 7) return { tiers: [1], grades: [1, 2] };
    if (level <= 12) return { tiers: [1, 2], grades: [2, 3] };
    if (level <= 18) return { tiers: [2], grades: [3, 4] };
    if (level <= 25) return { tiers: [2, 3], grades: [4, 5] };
    return { tiers: [3], grades: [5, 6] };
  }
  function drawQuestion(tier, forceSubject) {
    var bank = window.QUESTION_BANK || [];
    var locked = !!(forceSubject && D.SUBJECT_ORDER.indexOf(forceSubject) >= 0);
    var subj = locked ? forceSubject : pick(D.SUBJECT_ORDER);
    var recent = state.recentQuestions || [];
    var floorTier = tier || 1;
    var am = battle ? activeMon() : null;
    var ld = levelDifficulty(am ? am.level : 1);
    var levelTier = Math.min.apply(null, ld.tiers);
    var effTier = Math.max(floorTier, levelTier);
    // 允許的難度：等級區間內且不低於樓層難度；樓層較高時以樓層為準
    var allowed = ld.tiers.filter(function (t) { return t >= floorTier; });
    if (!allowed.length) allowed = [Math.max(floorTier, Math.max.apply(null, ld.tiers))];
    var gradeFloor = floorTier > Math.max.apply(null, ld.tiers);
    function pickFrom(list) { return list.length ? list : null; }
    function filt(s, tiers, grades, avoidRecent) {
      return bank.filter(function (q) {
        return q.subject === s && tiers.indexOf(q.tier) >= 0 &&
          (!grades || grades.indexOf(q.grade) >= 0) &&
          (!avoidRecent || recent.indexOf(q.id) < 0);
      });
    }
    var subjects = locked ? [subj] : [subj].concat(D.SUBJECT_ORDER.filter(function (x) { return x !== subj; }));
    var list = null;
    for (var pass = 0; pass < 2 && !list; pass++) {
      var avoid = pass === 0;
      for (var i = 0; i < subjects.length && !list; i++) {
        var sj = subjects[i];
        list = pickFrom(filt(sj, allowed, gradeFloor ? null : ld.grades, avoid)) ||
               pickFrom(filt(sj, allowed, null, avoid)) ||
               pickFrom(filt(sj, [effTier], null, avoid));
        if (list) subj = sj;
      }
    }
    if (!list && locked) list = pickFrom(bank.filter(function (q) { return q.subject === subj; }));
    if (!list) list = pickFrom(bank.filter(function (q) { return allowed.indexOf(q.tier) >= 0; }));
    if (!list) list = bank;
    var q = shuffleOptions(pick(list));
    q._effTier = effTier;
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
      '<p class="title-sub">臺灣國小一～六年級・五科學習冒險</p>' +
      '<h1 class="title-logo">學識精靈<br>地下城</h1>' +
      '<div class="title-cast" id="title-cast"></div>' +
      '<div class="title-menu" id="title-menu"></div>' +
      '<p class="title-foot">方向鍵／數字鍵選擇　Enter 確定　進度會自動存檔</p>' +
      '<div class="title-credit">by 房靖軒 的舅舅</div>' +
      "</section>";
    var cast = $("#title-cast");
    ["m3", "c3", "trainer", "e3", "s3", "o3"].forEach(function (n) {
      cast.appendChild(spriteEl(n, 3));
    });
    var menu = $("#title-menu");
    if (saved) {
      menu.innerHTML =
        '<button class="btn btn-primary" data-act="continue" id="btn-continue">繼續冒險</button>' +
        '<button class="btn" data-act="new" id="btn-new">新的冒險</button>' +
        '<button class="btn" data-act="import" id="btn-title-import">💾 匯入存檔碼</button>' +
        '<button class="btn" data-act="help" id="btn-title-help">❓ 遊戲說明</button>';
    } else {
      menu.innerHTML = '<button class="btn btn-primary" data-act="new" id="btn-new">開始冒險</button>' +
        '<button class="btn" data-act="import" id="btn-title-import">💾 匯入存檔碼</button>' +
        '<button class="btn" data-act="help" id="btn-title-help">❓ 遊戲說明</button>';
    }
    $all("button", menu).forEach(function (b) {
      b.onclick = function () {
        window.SFX.unlock();
        window.SFX.play("start");
        if (b.getAttribute("data-act") === "continue") {
          state = load();
          window.SFX.setEnabled(state.settings.sound !== false);
          var hiddenGone = discardHiddenSavedBattle();
          if (state.savedBattle && !state.savedBattle.over) {
            battle = state.savedBattle;
            if (!battle.waves) { battle.waves = [battle.enemy]; battle.waveIndex = 0; }
            if (!battle.pStages) battle.pStages = { atk: 0, def: 0, spd: 0 };
            if (!battle.eStages) battle.eStages = { atk: 0, def: 0, spd: 0 };
            renderBattle();
            resumeBattle();
          } else {
            renderHub(hiddenGone ? HIDDEN_RELOAD_MSG : undefined);
          }
        } else if (b.getAttribute("data-act") === "import") {
          openSaveTransfer();
        } else if (b.getAttribute("data-act") === "help") {
          if (window.GameHelp) window.GameHelp.open("quick");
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

  var chosenStarter = null;
  function renderStarter() {
    view = "starter";
    chosenStarter = null;
    screenEl.innerHTML =
      '<section class="scene panel-scene">' +
      '<div class="pxbox panel-head"><h2 class="panel-title">選擇初始精靈</h2></div>' +
      '<div class="pxbox panel-body">' +
      "<p>五種屬性各一隻，之後還能在地下城收服更多夥伴。選一隻當作你的第一位夥伴吧！</p>" +
      '<div class="starter-grid" id="starter-grid"></div>' +
      '<p id="starter-desc" style="min-height:48px;font-weight:700"></p>' +
      '<button class="btn btn-primary" id="starter-ok" disabled>決定這隻！</button>' +
      "</div></section>";
    var grid = $("#starter-grid");
    D.STARTERS.forEach(function (sid) {
      var sp = SPECIES[sid];
      var card = document.createElement("button");
      card.className = "starter-card";
      card.id = "starter-" + sid;
      card.appendChild(spriteEl(sp.sprite, 3));
      card.insertAdjacentHTML("beforeend",
        "<div><b>" + esc(sp.name) + "</b></div>" + subjectTag(sp.subject) +
        '<div style="font-size:12px;margin-top:4px">' + esc(sp.archetype) + "</div>");
      card.onclick = function () {
        chosenStarter = sid;
        window.SFX.play("cursor");
        $all(".starter-card").forEach(function (c) { c.classList.remove("selected"); });
        card.classList.add("selected");
        $("#starter-desc").textContent = sp.desc;
        $("#starter-ok").disabled = false;
      };
      grid.appendChild(card);
    });
    $("#starter-ok").onclick = function () {
      if (!chosenStarter) return;
      window.SFX.play("select");
      var mon = makeMon(chosenStarter, 5);
      state.party.push(mon);
      state.dexSeen[chosenStarter] = true;
      state.dexCaught[chosenStarter] = true;
      save();
      renderHub("歡迎，訓練家 " + state.trainerName + "！金幣 " + state.gold + "，可以去商店準備道具。");
    };
  }

  function goldChip() {
    return '<span class="gold-chip" id="gold-chip">🪙 ' + state.gold + "</span>";
  }
  function updateGoldChip() {
    var el = document.getElementById("gold-chip");
    if (el) el.textContent = "🪙 " + state.gold;
    var bal = document.querySelector(".shop-bal");
    if (bal) {
      var tip = hasRelic("shop_coupon") ? ' <span class="tag" style="background:#8a6a20">金幣磁鐵－15%</span>' : "";
      bal.innerHTML = "目前金幣：" + goldChip() + tip;
    }
  }

  function renderHub(message) {
    view = "hub";
    battle = null;
    if (!state.climbMap) ensureClimbMap(state);
    var map = state.climbMap;
    var meta = window.Climb.actMeta(state.climbAct);
    var html =
      '<section class="scene hub-scene climb-hub" id="hub-scene">' +
      '<div class="hub-top"><div class="who" id="hub-trainer"></div>' +
      '<span>訓練家 <b>' + esc(state.trainerName) + "</b></span>" +
      goldChip() +
      '<span class="key-chip" title="火焰精英鑰匙">🔥' + (state.climbKeys || 0) + "</span>" +
      '<span class="spacer"></span>' +
      "<span>" + esc(meta.name) + "</span>" +
      (state.legend ? "<span>👑 全科大師</span>" : state.champion ? "<span>🏆 塔頂征服者</span>" : "") +
      '<button class="btn btn-small" id="hub-title">標題</button></div>' +
      '<div class="hub-main climb-main">' +
      '<div class="climb-panel pxbox">' +
      '<div class="climb-head">' +
      "<div><h2>知識巨塔・分岔地圖</h2>" +
      '<div class="climb-boss-banner">本幕頭目：<b>' + esc(meta.bossName) + "</b>（先規劃路線）</div></div>" +
      '<div class="climb-head-actions">' +
      '<button class="btn btn-small" id="btn-relics">遺物(' + (state.relics ? state.relics.length : 0) + ")</button>" +
      '<button class="btn btn-small" id="btn-finale-info">終幕條件</button>' +
      (finaleUnlockedFor(state) && state.climbAct < 4 ? '<button class="btn btn-primary btn-small" id="btn-enter-finale">進入終幕</button>' : "") +
      ((state.actsCleared || []).indexOf(state.climbAct) >= 0 && state.climbAct < 3 ? '<button class="btn btn-primary btn-small" id="btn-next-act">下一幕</button>' : "") +
      ((state.actsCleared || []).indexOf(3) >= 0 && state.climbAct === 3 && !finaleUnlockedFor(state) ? '<span class="hint-inline">終幕尚未解鎖</span>' : "") +
      "</div></div>" +
      '<div class="climb-map-wrap" id="climb-map-wrap">' +
      ((state.climbAct === 3 || state.climbAct === 4) ? '<div class="preboss-map-note" id="preboss-map-note">⚠ 第 ' + (window.Climb.ROWS - 5) + "～" + (window.Climb.ROWS - 1) + " 列＝" + PREBOSS_LABEL + "</div>" : "") +
      '<div class="climb-map" id="climb-map"></div></div>' +
      '<div class="climb-legend">' +
      Object.keys(window.Climb.NODE_TYPES).map(function (k) {
        var t = window.Climb.NODE_TYPES[k];
        return '<span class="leg"><i style="background:' + t.color + '">' + t.icon + "</i>" + t.name + "</span>";
      }).join("") +
      "</div></div>" +
      '<div class="camp">' +
      '<div class="pxbox camp-party" id="camp-party"></div>' +
      '<div class="camp-actions">' +
      '<button class="btn btn-primary enter-btn" id="enter-node">進入選中節點</button>' +
      '<button class="btn grind-btn" id="btn-grind" title="在目前樓層反覆挑戰野生怪物，不會前進地圖">🔁 同層刷怪</button>' +
      '<button class="btn" id="btn-rest">休息回復</button>' +
      '<button class="btn" id="btn-shop">🪙 商店</button>' +
      '<button class="btn" id="btn-party">隊伍／保管箱</button>' +
      '<button class="btn" id="btn-dex">精靈圖鑑</button>' +
      '<button class="btn" id="btn-notes">錯題筆記</button>' +
      '<button class="btn" id="btn-chart">屬性相剋表</button>' +
      '<button class="btn" id="btn-mastery">五科進度</button>' +
      '<button class="btn" id="btn-leaderboard">🏆 年度榜</button>' +
      '<button class="btn" id="btn-help">❓ 說明</button>' +
      '<button class="btn" id="btn-sound">音效：' + (state.settings.sound !== false ? "開" : "關") + "</button>" +
      '<button class="btn btn-danger" id="btn-reset">重新開始</button>' +
      '<button class="btn btn-save" id="btn-save-transfer" title="匯出／匯入存檔碼，換裝置接續進度">💾 存檔轉移</button>' +
      "</div></div></div></section>";
    screenEl.innerHTML = html;
    mountSprite($("#hub-trainer"), "trainer", 1);
    paintClimbMap();
    var cp = $("#camp-party");
    cp.innerHTML = "<b>隊伍</b>";
    state.party.forEach(function (m) {
      var d = document.createElement("div");
      d.className = "mini";
      d.appendChild(spriteEl(SPECIES[m.sid].sprite, 1.5, { silhouette: m.hp <= 0 }));
      d.insertAdjacentHTML("beforeend", "<span>" + esc(SPECIES[m.sid].name) + "</span><span>" + m.hp + "/" + maxHp(m) + "</span>");
      cp.appendChild(d);
    });
    if (state.box.length) cp.insertAdjacentHTML("beforeend", '<span class="camp-box-count" style="font-size:13px">保管箱：' + state.box.length + " 隻</span>");
    var camp = $(".camp");
    if (camp && !$("#five-subject-box")) {
      var wrap = document.createElement("div");
      wrap.innerHTML = fiveSubjectProgressHtml();
      var actions = camp.querySelector(".camp-actions");
      if (actions) camp.insertBefore(wrap.firstChild, actions);
      else camp.appendChild(wrap.firstChild);
    }
    $("#enter-node").onclick = function () {
      var id = climbCursor;
      if (!id || state.climbAvailable.indexOf(id) < 0) { toast("請先在地圖上點選可前往的節點"); return; }
      window.SFX.play("start");
      enterClimbNode(id);
    };
    if ($("#btn-grind")) $("#btn-grind").onclick = function () {
      window.SFX.play("start");
      startGrindBattle();
    };
    $("#btn-rest").onclick = function () {
      var bonus = hasRelic("heal_amulet") ? 0.1 : 0;
      state.party.concat(state.box).forEach(function (m) {
        m.hp = maxHp(m); m.status = null; m.sleepTurns = 0;
        if (bonus) m.hp = maxHp(m); // full already
      });
      window.SFX.play("heal"); save();
      toast("大家好好休息，HP 與異常狀態都回復了！" + (bonus ? "（恢復掛飾）" : ""));
      renderHub();
    };
    $("#btn-shop").onclick = function () { openShop({ fromClimb: false }); };
    $("#btn-party").onclick = openParty;
    $("#btn-dex").onclick = openDex;
    $("#btn-notes").onclick = openNotes;
    $("#btn-chart").onclick = openTypeChart;
    if ($("#btn-mastery")) $("#btn-mastery").onclick = function () { modal("五科全能進度", fiveSubjectProgressHtml()); };
    if ($("#btn-leaderboard")) $("#btn-leaderboard").onclick = function () { openLeaderboard(); };
    if ($("#btn-help")) $("#btn-help").onclick = function () { if (window.GameHelp) window.GameHelp.open(); };
    $("#btn-relics").onclick = function () { modal("持有遺物", relicsHtml()); };
    $("#btn-finale-info").onclick = function () { modal("終幕・全知星龍", finaleUnlockHtml()); };
    if ($("#btn-enter-finale")) $("#btn-enter-finale").onclick = function () {
      if (!finaleUnlockedFor(state)) { toast("終幕尚未解鎖"); return; }
      beginAct(4); renderHub("進入終幕！面對全知星龍！");
    };
    if ($("#btn-next-act")) $("#btn-next-act").onclick = function () {
      var n = state.climbAct + 1;
      if (n > 3) return;
      beginAct(n); renderHub("進入" + window.Climb.actMeta(n).name + "！");
    };
    $("#btn-sound").onclick = function () {
      state.settings.sound = !(state.settings.sound !== false);
      window.SFX.setEnabled(state.settings.sound);
      save(); renderHub();
    };
    $("#btn-reset").onclick = function () {
      confirmModal("重新開始？", "所有進度（夥伴、圖鑑、錯題筆記、金幣、爬塔、遺物）都會清除，確定嗎？", function () {
        try { localStorage.removeItem(CFG.SAVE_KEY); } catch (e) {}
        state = null; battle = null; renderTitle();
      });
    };
    if ($("#btn-save-transfer")) $("#btn-save-transfer").onclick = function () { window.SFX.play("select"); openSaveTransfer(); };
    $("#hub-title").onclick = function () { save(); renderTitle(); };
    if (message) toast(message);
  }

  function paintClimbMap() {
    var wrap = $("#climb-map-wrap");
    var mapEl = $("#climb-map");
    if (!wrap || !mapEl || !state.climbMap) return;
    var map = state.climbMap;
    var W = 720, rowH = 64, padTop = 28, padBot = 40;
    var H = padTop + window.Climb.ROWS * rowH + padBot;
    mapEl.style.width = W + "px";
    mapEl.style.height = H + "px";
    mapEl.innerHTML = "";
    // edges
    var svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("class", "climb-edges");
    svg.setAttribute("width", W);
    svg.setAttribute("height", H);
    function pos(node) {
      return { x: Math.round(node.x * (W - 80) + 40), y: padTop + node.row * rowH + 20 };
    }
    map.rows.forEach(function (row) {
      row.forEach(function (n) {
        var a = pos(n);
        n.next.forEach(function (nid) {
          var ch = window.Climb.findNode(map.rows, nid);
          if (!ch) return;
          var b = pos(ch);
          var line = document.createElementNS("http://www.w3.org/2000/svg", "line");
          line.setAttribute("x1", a.x); line.setAttribute("y1", a.y);
          line.setAttribute("x2", b.x); line.setAttribute("y2", b.y);
          var visited = state.climbPath.indexOf(n.id) >= 0 && state.climbPath.indexOf(nid) >= 0;
          var avail = state.climbAvailable.indexOf(nid) >= 0 && (state.climbNode === n.id || (!state.climbNode && n.row === 0));
          line.setAttribute("class", "climb-edge" + (visited ? " visited" : "") + (avail ? " avail" : ""));
          svg.appendChild(line);
        });
      });
    });
    mapEl.appendChild(svg);
    // nodes
    map.rows.forEach(function (row) {
      row.forEach(function (n) {
        var p = pos(n);
        var t = window.Climb.NODE_TYPES[n.type] || window.Climb.NODE_TYPES.monster;
        var btn = document.createElement("button");
        var visited = state.climbPath.indexOf(n.id) >= 0;
        var available = state.climbAvailable.indexOf(n.id) >= 0;
        var selected = climbCursor === n.id;
        btn.className = "climb-node t-" + n.type +
          (visited ? " visited" : "") +
          (available ? " available" : " dim") +
          (selected ? " selected" : "") +
          (state.climbNode === n.id ? " here" : "");
        btn.style.left = (p.x - 22) + "px";
        btn.style.top = (p.y - 22) + "px";
        btn.title = t.name + "（第 " + (n.row + 1) + " 列）" + (n.type === "burn_elite" ? "・掉鑰匙・高風險" : "");
        btn.innerHTML = '<span class="cn-ico">' + t.icon + '</span><span class="cn-row">R' + (n.row + 1) + "</span>";
        if (n.type === "boss") {
          btn.innerHTML += '<span class="cn-boss">' + esc(map.bossName) + "</span>";
        }
        if (n.type === "burn_elite") btn.innerHTML += '<span class="cn-risk">危</span>';
        if (n.type !== "boss" && isPreBossRow(state.climbAct, n.row)) {
          btn.classList.add("preboss");
          btn.innerHTML += '<span class="cn-preboss" title="' + PREBOSS_LABEL + '">⚠</span>';
          btn.title += "・" + PREBOSS_LABEL;
        }
        btn.disabled = !available && !visited;
        if (available) {
          btn.onclick = function () {
            climbCursor = n.id;
            window.SFX.play("cursor");
            paintClimbMap();
            var enter = $("#enter-node");
            if (enter) enter.textContent = "進入：" + t.name;
          };
        }
        mapEl.appendChild(btn);
      });
    });
    // row labels
    for (var r = 0; r < window.Climb.ROWS; r++) {
      var lab = document.createElement("div");
      lab.className = "climb-row-lab";
      lab.style.top = (padTop + r * rowH) + "px";
      lab.textContent = (r + 1);
      mapEl.appendChild(lab);
    }
    if (!climbCursor || state.climbAvailable.indexOf(climbCursor) < 0) {
      climbCursor = state.climbAvailable[0] || null;
    }
    var enter = $("#enter-node");
    if (enter && climbCursor) {
      var cn = findClimbNode(climbCursor);
      var tt = cn ? climbNodeType(cn.type).name : "節點";
      enter.textContent = "進入：" + tt;
    }
  }

  function enterClimbNode(nodeId) {
    if (state.climbAvailable.indexOf(nodeId) < 0) return;
    var node = findClimbNode(nodeId);
    if (!node) return;
    if (state.party.every(function (m) { return m.hp <= 0; })) {
      toast("夥伴們都累壞了，先按「休息」回復吧！");
      return;
    }
    var type = node.type;
    if (type === "monster" || type === "elite" || type === "burn_elite" || type === "boss") {
      startClimbBattle(node);
      return;
    }
    if (type === "rest") {
      if (state.climbPath.indexOf(node.id) < 0) {
        state.climbPath.push(node.id);
        state.climbNode = node.id;
        state.climbAvailable = (node.next || []).slice();
        climbCursor = state.climbAvailable[0] || null;
        save();
      }
      doClimbRest(node);
      return;
    }
    if (type === "trial") { doClimbTrial(node); return; }
    if (type === "review") { doClimbReview(node); return; }
    if (type === "shop") {
      // 向下相容舊地圖：改走學識試煉
      doClimbTrial(node);
      return;
    }
    if (type === "treasure") { doClimbTreasure(node); return; }
    if (type === "event") { doClimbEvent(node); return; }
  }

  function completeClimbNode(node, opts) {
    opts = opts || {};
    if (state.climbPath.indexOf(node.id) < 0) state.climbPath.push(node.id);
    state.climbNode = node.id;
    state.climbAvailable = (node.next || []).slice();
    climbCursor = state.climbAvailable[0] || null;
    // Boss clear → act clear
    if (node.type === "boss") {
      if (state.actsCleared.indexOf(state.climbAct) < 0) state.actsCleared.push(state.climbAct);
      if (state.climbAct === 1 && state.unlockedFloor < 5) state.unlockedFloor = Math.max(state.unlockedFloor, 5);
      if (state.climbAct === 3) {
        state.champion = true;
        if (state.clearedFloors.indexOf(CFG.FINAL_BOSS_FLOOR) < 0) state.clearedFloors.push(CFG.FINAL_BOSS_FLOOR);
        state.unlockedFloor = Math.max(state.unlockedFloor, CFG.TOTAL_FLOORS);
      }
      if (state.climbAct === 4) {
        state.legend = true;
        if (state.clearedFloors.indexOf(CFG.HIDDEN_BOSS_FLOOR) < 0) state.clearedFloors.push(CFG.HIDDEN_BOSS_FLOOR);
      }
      // also mark synthetic floor clears for compatibility
      if (state.climbAct === 1 && state.clearedFloors.indexOf(CFG.MID_BOSS_FLOOR) < 0) state.clearedFloors.push(CFG.MID_BOSS_FLOOR);
    }
    save();
    if (opts.stay) return;
    renderHub(opts.message || null);
  }

  /* 同層刷怪：目前所在樓層（尚未進入任何節點時＝第 1 列） */
  function grindRow() {
    var node = state.climbNode ? findClimbNode(state.climbNode) : null;
    return node ? node.row : 0;
  }

  /* ======================= v3.7 隱藏稀有：打不過（逃跑／戰敗／中途關閉）後，下一次改出普通怪物 ======================= */
  function battleHasHiddenRare(b) {
    if (!b || b.boss) return false;
    var list = [];
    if (b.enemy) list.push(b.enemy);
    (b.waves || []).forEach(function (e) { list.push(e); });
    (b.enemies || []).forEach(function (e) { list.push(e); });
    return list.some(function (e) { return e && (e._hiddenRare || isHiddenSpecies(e.sid)); });
  }
  function markHiddenSkip(b) {
    if (!state || !battleHasHiddenRare(b)) return;
    if (!state.hiddenSkip) state.hiddenSkip = { nodes: {}, grind: {} };
    if (!state.hiddenSkip.nodes) state.hiddenSkip.nodes = {};
    if (!state.hiddenSkip.grind) state.hiddenSkip.grind = {};
    var act = String(state.climbAct || 1);
    if (b.isGrind) state.hiddenSkip.grind[act + ":" + (b.grindRow || 0)] = true;
    else if (b.climbNodeId) state.hiddenSkip.nodes[act + ":" + b.climbNodeId] = true;
  }
  /** 這次進入是否要保證普通怪物；若是，消耗掉這一次的保證 */
  function takeHiddenSkip(kind, key) {
    var hs = state && state.hiddenSkip;
    if (!hs) return false;
    var bag = kind === "grind" ? hs.grind : hs.nodes;
    var k = String(state.climbAct || 1) + ":" + key;
    if (bag && bag[k]) { delete bag[k]; return true; }
    return false;
  }
  function normalSidFrom(pool, avoid) {
    var list = (pool || []).filter(function (sid) { return !isHiddenSpecies(sid) && sid !== avoid; });
    if (!list.length) list = (pool || []).filter(function (sid) { return !isHiddenSpecies(sid); });
    return list.length ? list[randInt(list.length)] : null;
  }
  /** 重新載入／匯入時：未完成的隱藏稀有戰鬥視為「當刻打不過」，丟棄戰鬥並回到原本階梯 */
  var HIDDEN_RELOAD_MSG = "上次遇到的隱藏稀有敵人已經離開了，回到原本的階梯。下次再來時會遇到普通怪物。";
  function discardHiddenSavedBattle() {
    var sb = state && state.savedBattle;
    if (!sb || sb.over || !battleHasHiddenRare(sb)) return false;
    markHiddenSkip(sb);
    state.savedBattle = null;
    state.party.concat(state.box || []).forEach(function (m) { m.hp = maxHp(m); m.status = null; m.sleepTurns = 0; });
    battle = null;
    save();
    return true;
  }

  /** 保險：把戰鬥中任何隱藏稀有敵人換成普通怪物（含雙打第二隻、連續波次） */
  function replaceHiddenEnemies(pool) {
    if (!battle || battle.boss) return;
    var all = [];
    (battle.waves || []).forEach(function (e) { if (all.indexOf(e) < 0) all.push(e); });
    (battle.enemies || []).forEach(function (e) { if (all.indexOf(e) < 0) all.push(e); });
    if (battle.enemy && all.indexOf(battle.enemy) < 0) all.push(battle.enemy);
    all.forEach(function (e) {
      if (!e || !(e._hiddenRare || isHiddenSpecies(e.sid))) return;
      var sid = normalSidFrom(pool, null);
      if (!sid) return;
      var fresh = makeEnemy(sid, Math.max(1, e.level - 3));
      var keep = { _elite: e._elite, _burnElite: e._burnElite };
      Object.keys(e).forEach(function (k) { delete e[k]; });
      Object.keys(fresh).forEach(function (k) { e[k] = fresh[k]; });
      if (keep._elite) e._elite = true;
      if (keep._burnElite) e._burnElite = true;
      state.dexSeen[sid] = true;
    });
  }

  function startGrindBattle(row) {
    if (state.party.every(function (m) { return m.hp <= 0; })) {
      renderHub();
      toast("夥伴們都累壞了，先按「休息」回復吧！");
      return;
    }
    if (row == null) row = grindRow();
    var diff = window.Climb.difficultyFor(state.climbAct, row, "monster");
    var pool = window.Climb.enemyPools(state.climbAct, !!diff.weakPool);
    var sid = pool[randInt(pool.length)];
    var noHiddenG = takeHiddenSkip("grind", row); // v3.7：上次在這層對隱藏稀有逃跑／戰敗
    var hChanceFarm = state.climbAct >= 3 ? 0.05 : (state.climbAct >= 2 ? 0.025 : 0);
    if (!noHiddenG && Math.random() < hChanceFarm) {
      var hPoolF = window.Climb.hiddenEncounterPool(state.climbAct);
      if (hPoolF && hPoolF.length) sid = hPoolF[randInt(hPoolF.length)];
    }
    var enemy = makeEnemy(sid, diff.level);
    if (isHiddenSpecies(sid)) {
      enemy.level = Math.max(enemy.level, diff.level + 3);
      enemy.iv.hp = Math.min(31, (enemy.iv.hp || 0) + 8);
      enemy.iv.atk = Math.min(31, (enemy.iv.atk || 0) + 8);
      enemy.iv.def = Math.min(31, (enemy.iv.def || 0) + 6);
      enemy.iv.spd = Math.min(31, (enemy.iv.spd || 0) + 6);
      enemy.hp = maxHp(enemy);
    }
    state.dexSeen[sid] = true;
    var first = 0;
    for (var i = 0; i < state.party.length; i++) if (state.party[i].hp > 0) { first = i; break; }
    battle = {
      floor: (state.climbAct - 1) * 20 + (row + 1),
      climbNodeId: null,
      isGrind: true,
      grindRow: row,
      climbType: "monster",
      tier: diff.tier,
      boss: false,
      waves: [enemy],
      waveIndex: 0,
      enemy: enemy,
      active: first,
      phase: "intro",
      action: null,
      tactic: null,
      question: null,
      attempt: 1,
      wrongChoices: [],
      cutUsed: false,
      hintUsed: false,
      shield: hasRelic("iron_mirror") ? 0.25 : 0,
      focus: 0,
      pStages: { atk: 0, def: 0, spd: 0 },
      eStages: { atk: 0, def: 0, spd: 0 },
      protect: false,
      goldEarned: 0,
      firstTryBonus: 0,
      over: false,
      stats: { correct: 0, wrong: 0 },
      log: "",
      secondWindUsed: false,
      subjectProc: {}
    };
    finalizeDoubleBattle(diff, pool, false);
    if (noHiddenG) replaceHiddenEnemies(pool);
    renderBattle();
    var intro;
    if (battle.double) {
      intro = window.Climb.actMeta(state.climbAct).name + " R" + (row + 1) + "「同層刷怪・雙打」——野生的 " + wildName(battle.enemies[0].sid) + " 與 " + wildName(battle.enemies[1].sid) + " 同時出現了！";
    } else {
      intro = window.Climb.actMeta(state.climbAct).name + " R" + (row + 1) + "「同層刷怪」——野生的 " + wildName(enemy.sid) + " 出現了！（刷怪不會前進地圖）";
    }
    say(intro, function () {
      if (battle.double) {
        say("去吧！" + battle.actives.map(function (i) { return SPECIES[state.party[i].sid].name; }).join("、") + "！", function () { beginDoubleCommandRound(); });
      } else {
        say("去吧！" + SPECIES[activeMon().sid].name + "！", function () { showCommands(); });
      }
    });
  }

  function startClimbBattle(node) {
    var diff = window.Climb.difficultyFor(state.climbAct, node.row, node.type);
    var pool = window.Climb.enemyPools(state.climbAct, !!diff.weakPool);
    var waves = [];
    var count = diff.waves || 1;
    var noHiddenN = !diff.boss && takeHiddenSkip("node", node.id); // v3.7：上次在這節點對隱藏稀有逃跑／戰敗
    var bossId = state.climbMap.bossId;
    for (var i = 0; i < count; i++) {
      var sid;
      if (diff.boss && i === count - 1) sid = bossId;
      else {
        sid = pool[randInt(pool.length)];
        var tries = 0;
        while (tries < 6 && waves.length && waves[waves.length - 1].sid === sid && pool.length > 1) {
          sid = pool[randInt(pool.length)]; tries++;
        }
        // v3.6：中後期／精英有低機率遭遇隱藏稀有（以高階型態出現）
        if (!diff.boss) {
          var hChance = 0;
          if (state.climbAct >= 2) hChance = 0.04;
          if (state.climbAct >= 3) hChance = 0.07;
          if (state.climbAct >= 4) hChance = 0.10;
          if (node.type === "elite" || node.type === "burn_elite") hChance += 0.06;
          if (node.row >= 10) hChance += 0.03;
          if (!noHiddenN && Math.random() < hChance) {
            var hPool = window.Climb.hiddenEncounterPool(state.climbAct);
            if (hPool && hPool.length) sid = hPool[randInt(hPool.length)];
          }
        }
      }
      var lv = diff.level + (i > 0 && !diff.boss ? Math.floor(i / 2) : 0);
      if (diff.boss && i === count - 1) lv = diff.level;
      if (node.type === "burn_elite") lv += 1;
      var enemy = makeEnemy(sid, lv);
      if (isHiddenSpecies(sid)) {
        enemy.level = Math.max(enemy.level, lv + 3);
        enemy.iv.hp = Math.min(31, (enemy.iv.hp || 0) + 8);
        enemy.iv.atk = Math.min(31, (enemy.iv.atk || 0) + 8);
        enemy.iv.def = Math.min(31, (enemy.iv.def || 0) + 6);
        enemy.iv.spd = Math.min(31, (enemy.iv.spd || 0) + 6);
        enemy.hp = maxHp(enemy);
        enemy._hiddenRare = true;
      }
      if (node.type === "burn_elite") {
        enemy.iv.hp = Math.min(31, (enemy.iv.hp || 0) + 10);
        enemy.iv.atk = Math.min(31, (enemy.iv.atk || 0) + 6);
        enemy.iv.def = Math.min(31, (enemy.iv.def || 0) + 4);
        enemy.hp = maxHp(enemy);
        enemy._burnElite = true;
      }
      if (node.type === "elite" || node.type === "burn_elite") enemy._elite = true;
      waves.push(enemy);
      state.dexSeen[sid] = true;
    }
    var first = 0;
    for (var i = 0; i < state.party.length; i++) if (state.party[i].hp > 0) { first = i; break; }
    // synthetic floor number for UI/compat: act*20 + row
    var synthFloor = (state.climbAct - 1) * 20 + (node.row + 1);
    battle = {
      floor: synthFloor,
      climbNodeId: node.id,
      climbType: node.type,
      tier: diff.tier,
      boss: !!diff.boss,
      waves: waves,
      waveIndex: 0,
      enemy: waves[0],
      active: first,
      phase: "intro",
      action: null,
      tactic: null,
      question: null,
      attempt: 1,
      wrongChoices: [],
      cutUsed: false,
      hintUsed: false,
      shield: hasRelic("iron_mirror") ? 0.25 : 0,
      focus: 0,
      pStages: { atk: 0, def: 0, spd: 0 },
      eStages: { atk: 0, def: 0, spd: 0 },
      protect: false,
      goldEarned: 0,
      firstTryBonus: 0,
      over: false,
      stats: { correct: 0, wrong: 0 },
      log: "",
      secondWindUsed: false,
      subjectProc: {}
    };
    var poolForDouble = window.Climb.enemyPools(state.climbAct, !!diff.weakPool);
    finalizeDoubleBattle(diff, poolForDouble, node.type === "elite" || node.type === "burn_elite");
    if (noHiddenN) replaceHiddenEnemies(poolForDouble);
    renderBattle();
    var label = climbNodeType(node.type).name;
    var intro;
    if (battle.double) {
      intro = metaActLine() + "「" + label + "・雙打」——野生的 " + SPECIES[battle.enemies[0].sid].name +
        " 與 " + SPECIES[battle.enemies[1].sid].name + " 同時出現了！";
    } else {
      intro = metaActLine() + "「" + label + "」——" +
        (battle.waves.length > 1
          ? ("連續戰鬥 " + battle.waves.length + " 隻！第 1 隻是 " + SPECIES[battle.enemy.sid].name + "！")
          : ((battle.boss ? "頭目 " : "野生的 ") + SPECIES[battle.enemy.sid].name + " 出現了！"));
    }
    if (node.type === "burn_elite") intro += "（火焰強化・高風險，勝利可獲鑰匙🔥）";
    function afterGo() {
      if (battle.double) beginDoubleCommandRound();
      else showCommands();
    }
    function goLine() {
      if (battle.double) {
        say("去吧！" + battle.actives.map(function (i) { return SPECIES[state.party[i].sid].name; }).join("、") + "！", afterGo);
      } else {
        say("去吧！" + SPECIES[activeMon().sid].name + "！", afterGo);
      }
    }
    say(intro, function () {
      if (hasRelic("iron_mirror")) {
        say("堅韌護心鏡發動！暫時減傷！", goLine);
      } else {
        goLine();
      }
    });
  }

  function metaActLine() {
    var m = window.Climb.actMeta(state.climbAct);
    return m.name + " R" + ((findClimbNode(battle.climbNodeId) || { row: 0 }).row + 1);
  }

  function doClimbRest(node) {
    var body = '<p>休息處：選擇一項。</p>' +
      '<div class="rest-choices">' +
      '<button class="btn btn-primary" id="rest-heal">睡覺回復（全體 HP／異常）</button>' +
      '<button class="btn" id="rest-upgrade">鍛造強化（選一隻夥伴能力小幅提升）</button>' +
      "</div>";
    var bd = modal("🏕 休息處", body);
    $("#rest-heal", bd).onclick = function () {
      closeModal();
      state.party.concat(state.box).forEach(function (m) {
        var mh = maxHp(m);
        var ratio = hasRelic("heal_amulet") ? 1 : 1;
        m.hp = mh; m.status = null; m.sleepTurns = 0;
      });
      window.SFX.play("heal");
      renderHub("好好睡了一覺，精神百倍！");
    };
    $("#rest-upgrade", bd).onclick = function () {
      closeModal();
      openRestUpgrade(node);
    };
  }

  function openRestUpgrade(node) {
    var body = '<p>選擇一隻出戰隊伍夥伴：永久小幅強化（HP／攻擊／防禦／速度隨機 +IV 或努力值）。</p><div id="rest-up-list"></div>';
    var bd = modal("鍛造強化", body, "", function (box) {
      var list = $("#rest-up-list", box);
      state.party.forEach(function (m, i) {
        var b = document.createElement("button");
        b.className = "btn";
        b.appendChild(spriteEl(SPECIES[m.sid].sprite, 2));
        b.insertAdjacentHTML("beforeend", " " + esc(SPECIES[m.sid].name) + " Lv" + m.level);
        b.onclick = function () {
          var stats = ["hp", "atk", "def", "spd"];
          var st = pick(stats);
          if (randInt(2) === 0) {
            m.iv[st] = Math.min(31, (m.iv[st] || 0) + 2);
            toast(SPECIES[m.sid].name + " 的個體值（" + st.toUpperCase() + "）提升了！");
          } else {
            grantEV(m, (function () { var o = {}; o[st] = 12; return o; })());
            toast(SPECIES[m.sid].name + " 的努力值（" + st.toUpperCase() + "）提升了！");
          }
          var ratio = m.hp / maxHp(m);
          m.hp = Math.max(1, Math.round(maxHp(m) * Math.min(1, ratio + 0.15)));
          closeModal();
          window.SFX.play("win");
          renderHub("鍛造完成！");
        };
        list.appendChild(b);
      });
    });
  }


  function climbGuardShield() {
    var g = state && state.climbBuffs ? Number(state.climbBuffs.guardShield) || 0 : 0;
    return Math.max(0, Math.min(0.8, g));
  }

  function ensureSeasonBuffs() {
    if (!state.climbBuffs) state.climbBuffs = {};
    return state.climbBuffs;
  }

  /* v3.8.9：試煉題目鎖定在該節點。
     以前可以按「關閉」再重新進入，每次都會重抽題，等於可以揀識做的題先答。
     現在第一次進入時抽題並存入存檔；關閉只是暫時收起，再進入（或重新載入）仍是同一條題，
     直到答題（答對或答錯）為止。關閉不會令小朋友卡住，也不能刷題。 */
  function trialQuestionFor(node) {
    var act = state.climbAct || 1;
    var lock = state.climbTrialLock;
    if (lock && lock.nodeId === node.id && (lock.act || 1) === act && lock.q && lock.q.options &&
        typeof lock.q.answerIndex === "number") {
      return lock.q;
    }
    var tier = Math.min(3, act);
    var subj = pick(D.SUBJECT_ORDER);
    var q = drawQuestion(tier, subj);
    state.climbTrialLock = { nodeId: node.id, act: act, q: deepClone(q) };
    save();
    return state.climbTrialLock.q;
  }

  function doClimbTrial(node) {
    var act = state.climbAct || 1;
    var q = trialQuestionFor(node);
    var body =
      '<div class="quiz-meta">' + subjectTag(q.subject) +
      ' <span class="tag tier-' + q.tier + '">' + D.TIER_NAMES[q.tier] + '</span></div>' +
      '<p style="font-weight:700;margin:8px 0">' + esc(q.question) + '</p>' +
      '<div id="trial-opts" style="display:grid;gap:6px"></div>';
    var bd = modal("🎓 學識試煉（答對拿獎勵）", body, "", function (root) {
      var closeBtn = $("#modal-close", root);
      if (closeBtn) {
        closeBtn.textContent = "暫時關閉";
        closeBtn.title = "暫時關閉；再進入這個節點仍是同一條題";
      }
      var wrap = $("#trial-opts", root);
      q.options.forEach(function (opt, idx) {
        var b = document.createElement("button");
        b.className = "btn opt";
        b.innerHTML = '<span class="letter">' + (idx + 1) + '</span><span>' + esc(opt) + '</span>';
        b.onclick = function () {
          if (b.disabled) return;
          wrap.querySelectorAll("button").forEach(function (x) { x.disabled = true; });
          var ok = idx === q.answerIndex;
          state.climbTrialLock = null;
          if (ok) {
            window.SFX.play("correct");
            state.subjectCorrect[q.subject] = (state.subjectCorrect[q.subject] || 0) + 2;
            var goldGain = 4 + act * 2;
            state.gold += goldGain;
            state.bag.cutcard = (state.bag.cutcard || 0) + 1;
            checkEvolutions();
            save();
            closeModal();
            showEvolutionThen(function () {
              completeClimbNode(node, {
                message: "🎓 試煉通過！🪙 +" + goldGain + "、進化進度 +2、刪去卡 +1"
              });
            });
          } else {
            window.SFX.play("wrong");
            recordWrong(q);
            closeModal();
            completeClimbNode(node, {
              message: "試煉未通過，題目已收錄進錯題筆記。正解：" + q.options[q.answerIndex]
            });
          }
        };
        wrap.appendChild(b);
      });
    });
    return bd;
  }

  function doClimbReview(node) {
    var notes = state.wrongNotes || [];
    var buffs = ensureSeasonBuffs();
    var targetQ = notes.length ? notes[notes.length - 1] : null;
    var body = targetQ
      ? ('<p>錯題補給站：先複習你最近答錯的一題，即可獲得本幕增益！</p>' +
         '<div class="note"><div class="n-meta">' + SUBJECTS[targetQ.subject].name + '</div>' +
         '<div class="n-q">' + esc(targetQ.question) + '</div>' +
         '<div class="n-a">重點：' + esc(targetQ.options[targetQ.answerIndex]) + '</div>' +
         '<div class="n-e">' + esc(targetQ.explanation) + '</div></div>')
      : '<p>目前沒有錯題紀錄！完成補給站可直接領取本幕「首次答對加倍金幣」增益。</p>';
    var bd = modal("🃏 錯題補給站", body, '<button class="btn btn-primary" id="rev-ok">完成複習並領取增益</button>');
    $("#rev-ok", bd).onclick = function () {
      buffs.doubleFirstTryGold = true;
      buffs.guardShield = Math.max(buffs.guardShield || 0, 0.2);
      state.bag.hintcard = (state.bag.hintcard || 0) + 1;
      window.SFX.play("heal");
      closeModal();
      completeClimbNode(node, {
        message: "🃏 補給完成！獲得提示卡 +1 與本幕護盾／首答加倍增益"
      });
    };
    return bd;
  }

  function doClimbTreasure(node) {
    var rng = window.Climb.mulberry32((state.climbSeed || 1) ^ (node.row * 999 + state.climbAct * 77 + state.climbPath.length));
    var gold = 4 + Math.floor(rng() * 4) + state.climbAct; // v3.3：約 5～10 金幣
    state.gold += gold;
    var rid = window.Climb.randomRelicId(rng, state.relics);
    grantRelic(rid, true);
    var r = window.Climb.relicById(rid);
    window.SFX.play("win");
    completeClimbNode(node, {
      message: "寶箱！🪙 +" + gold + (r ? ("，遺物「" + r.icon + r.name + "」") : "")
    });
  }

  function doClimbEvent(node) {
    var pity = state.climbEventPity || 0;
    var fightChance = Math.min(0.75, 0.22 + pity * 0.18);
    if (hasRelic("lucky_clover")) fightChance *= 0.7;
    var roll = Math.random();
    var kind;
    if (roll < fightChance) kind = "fight";
    else if (roll < fightChance + 0.22) kind = "treasure";
    else if (roll < fightChance + 0.32) kind = "trial";
    else if (roll < fightChance + 0.44) kind = "review";
    else kind = "boon";

    if (kind === "fight") {
      state.climbEventPity = 0;
      // convert to monster fight
      var fake = { id: node.id, row: node.row, col: node.col, type: "monster", next: node.next };
      toast("問號變成戰鬥了！");
      startClimbBattle(fake);
      // after battle completeClimbNode uses climbNodeId - need to set
      return;
    }
    state.climbEventPity = pity + 1;
    if (kind === "treasure") { doClimbTreasure(node); return; }
    if (kind === "trial") { doClimbTrial(node); return; }
    if (kind === "review") { doClimbReview(node); return; }
    // boon
    var options = [
      { t: "發現補品，全體回復 35% HP", fn: function () {
        state.party.forEach(function (m) { m.hp = Math.min(maxHp(m), m.hp + Math.round(maxHp(m) * 0.35)); });
      }},
      { t: "拾獲金幣", fn: function () { var g = 3 + state.climbAct * 2; state.gold += g; toast("🪙 +" + g); } },
      { t: "獲得一張刪去卡", fn: function () { state.bag.cutcard = (state.bag.cutcard || 0) + 1; } },
      { t: "獲得提示卡", fn: function () { state.bag.hintcard = (state.bag.hintcard || 0) + 1; } }
    ];
    if (hasRelic("lucky_clover") && Math.random() < 0.35) {
      options.push({ t: "幸運四葉草共鳴：額外遺物！", fn: function () {
        var rid = window.Climb.randomRelicId(null, state.relics);
        grantRelic(rid);
      }});
    }
    var pickEv = pick(options);
    var body = "<p>野外事件：</p><p><b>" + esc(pickEv.t) + "</b></p>";
    var bd = modal("❓ 問號事件", body, '<button class="btn btn-primary" id="ev-ok">好</button>');
    $("#ev-ok", bd).onclick = function () {
      closeModal();
      pickEv.fn();
      window.SFX.play("select");
      completeClimbNode(node, { message: pickEv.t });
    };
  }


  function toast(msg) {
    var t = document.createElement("div");
    t.className = "toast"; t.textContent = msg;
    screenEl.appendChild(t);
    setTimeout(function () { if (t.parentNode) t.remove(); }, 2800);
  }

  function modal(title, bodyHtml, footHtml, onMount) {
    closeModal();
    var bd = document.createElement("div");
    bd.className = "modal-backdrop"; bd.id = "modal";
    bd.innerHTML = '<div class="modal" role="dialog" aria-modal="true">' +
      '<div class="modal-head"><h2>' + title + '</h2><button class="btn btn-small" id="modal-close">關閉</button></div>' +
      '<div class="modal-body">' + bodyHtml + "</div>" +
      (footHtml ? '<div class="modal-foot">' + footHtml + "</div>" : "") + "</div>";
    screenEl.appendChild(bd);
    $("#modal-close", bd).onclick = function () { window.SFX.play("cursor"); closeModal(); };
    if (onMount) onMount(bd);
    return bd;
  }
  function closeModal() { var m = $("#modal"); if (m) m.remove(); }
  function confirmModal(title, text, onYes) {
    var bd = modal(title, "<p>" + text + "</p>",
      '<button class="btn" id="confirm-no">取消</button><button class="btn btn-danger" id="confirm-yes">確定</button>');
    $("#confirm-no", bd).onclick = closeModal;
    $("#confirm-yes", bd).onclick = function () { closeModal(); onYes(); };
  }

  /* ======================= 商店 ======================= */
  function openShop(opts) {
    opts = opts || {};
    state._shopCtx = opts;
    var foot = opts.fromClimb
      ? '<button class="btn" id="shop-leave">離開商店（繼續前進）</button>'
      : "";
    var body = '<div class="shop-bal">目前金幣：' + goldChip() +
      (hasRelic("shop_coupon") ? ' <span class="tag" style="background:#8a6a20">金幣磁鐵－15%</span>' : "") +
      '</div><div class="shop-grid" id="shop-grid"></div>';
    var bd = modal("🪙 商店", body, foot, function () {
      renderShopItems(bd);
      if ($("#shop-leave", bd)) {
        $("#shop-leave", bd).onclick = function () {
          closeModal();
          state._shopCtx = null;
          renderHub("離開商店");
        };
      }
    });
  }

  function renderShopItems(bd) {
    var grid = $("#shop-grid", bd);
    grid.innerHTML = "";
    D.SHOP.forEach(function (it) {
      var owned = it.cat === "service" ? "—" : (state.bag[it.id] || 0);
      var price = it.id === "retrain" ? (state.retrainCost || it.price) : shopPrice(it.price);
      var row = document.createElement("div");
      row.className = "shop-item";
      row.innerHTML =
        '<div class="si-name">' + esc(it.name) + (it.cat === "service" ? "" : ("（持有 " + owned + "）")) + "</div>" +
        '<div class="si-price">🪙 ' + price + "</div>" +
        '<div class="si-desc">' + esc(it.desc) + "</div>" +
        '<button class="btn btn-small" data-buy="' + it.id + '"' + (state.gold < price ? " disabled" : "") + ">購買</button>";
      grid.appendChild(row);
    });
    $all("[data-buy]", bd).forEach(function (b) {
      b.onclick = function () {
        var id = b.getAttribute("data-buy");
        var it = D.SHOP.filter(function (x) { return x.id === id; })[0];
        if (!it) return;
        var price = it.id === "retrain" ? (state.retrainCost || it.price) : shopPrice(it.price);
        if (state.gold < price) return;
        if (it.cat === "service" && it.id === "retrain") {
          pickPartyMon("選擇要再訓練的夥伴（重置努力值＋重抽性格）", function (mon) {
            mon.ev = emptyEV();
            mon.nature = pick(NATURES).id;
            var ratio = mon.hp / maxHp(mon);
            mon.hp = Math.max(1, Math.round(maxHp(mon) * ratio));
            state.gold -= price;
            state.retrainCost = (state.retrainCost || CFG.RETRAIN_BASE_COST || 75) + (CFG.RETRAIN_COST_STEP || 25);
            window.SFX.play("select");
            toast(SPECIES[mon.sid].name + " 完成再訓練！性格：" + natureById(mon.nature).name);
            save(); renderShopItems(bd); updateGoldChip();
          });
          return;
        }
        if (it.cat === "ev") {
          pickPartyMon("選擇要使用「" + it.name + "」的夥伴", function (mon) {
            var n = applyVitamin(mon, it.stat);
            if (n <= 0) { toast("這隻的努力值已達上限！"); return; }
            state.gold -= price;
            window.SFX.play("select");
            toast(SPECIES[mon.sid].name + " 的努力值 +" + n + "！");
            save(); renderShopItems(bd); updateGoldChip();
          });
          return;
        }
        if (it.cat === "evo") {
          pickPartyMon("選擇要使用進化結晶的夥伴", function (mon) {
            var sp = SPECIES[mon.sid];
            if (!sp.evolvesTo) { toast("這隻已是最終階段！"); return; }
            state.subjectCorrect[sp.subject] = (state.subjectCorrect[sp.subject] || 0) + (CFG.EVO_STONE_PROGRESS || 5);
            state.gold -= price;
            window.SFX.play("select");
            checkEvolutions();
            toast("進化進度提升！");
            save(); renderShopItems(bd); updateGoldChip();
          });
          return;
        }
        state.gold -= price;
        state.bag[it.id] = (state.bag[it.id] || 0) + 1;
        window.SFX.play("select");
        toast("買到「" + it.name + "」！");
        save(); renderShopItems(bd); updateGoldChip();
      };
    });
  }

  function pickPartyMon(title, onPick) {
    var body = '<div class="mon-list" id="pick-list"></div>';
    var bd = modal(title, body, '<button class="btn" id="pick-cancel">取消</button>', function () {
      var list = $("#pick-list", bd);
      state.party.concat(state.box).forEach(function (m) {
        var b = document.createElement("button");
        b.className = "mon-card";
        b.innerHTML = monCardHtml(m);
        b.onclick = function () { closeModal(); onPick(m); };
        list.appendChild(b);
      });
      fillSprites(list);
      $("#pick-cancel", bd).onclick = closeModal;
    });
  }

  /* ======================= 隊伍／圖鑑／筆記／相剋表 ======================= */
  function monCardHtml(m, extra) {
    var sp = SPECIES[m.sid];
    var ep = evoProgress(m);
    var mh = maxHp(m);
    return '<div class="m-sprite" data-sprite-name="' + sp.sprite + '"></div>' +
      '<div><div class="m-name">' + esc(sp.name) + ' <span style="font-family:var(--font-pixel);font-weight:400">Lv' + m.level + "</span> " + typeBadgesHtml(m.sid) + "</div>" +
      '<div class="m-sub">HP ' + m.hp + "／" + mh + (m.hp <= 0 ? "（失去戰鬥能力）" : "") +
      (m.status ? "・" + statusName(m.status) : "") + "</div>" +
      '<div class="bar' + hpClass(m.hp / mh) + '"><i style="width:' + (m.hp / mh * 100) + '%"></i></div>' +
      (sp.line !== "boss" ? '<div class="evo-line">' + ep.text + '</div><div class="evo-bar"><i style="width:' + ep.pct + '%"></i></div>' : "") +
      expBarHtml(m) +
      (extra || "") + "</div>";
  }
  function hpClass(r) { return r <= 0.2 ? " low" : r <= 0.5 ? " mid" : ""; }
  function statusName(st) {
    return { burn: "灼傷", para: "麻痺", poison: "中毒", sleep: "睡眠" }[st] || st;
  }
  function fillSprites(root) {
    $all("[data-sprite-name]", root).forEach(function (el) {
      var n = el.getAttribute("data-sprite-name");
      var sc = parseFloat(el.getAttribute("data-scale") || "2");
      mountSprite(el, n, sc);
    });
  }

  /* ======================= v3.8 保管箱精靈換金幣 =======================
   * 只可以換「保管箱」入面嘅精靈；隊伍中的精靈要先放進保管箱。
   * 金額：1 ＋（進化階段－1）＋（Lv10 以上＋1）＋（★隱藏稀有＋1），上限 4。
   * 精靈球 5 金幣，所以任何精靈換到的金幣都一定少過一顆最便宜的球，
   * 亦唔多過打贏一場普通戰鬥（捕捉本身已會得到戰鬥金幣）。
   */
  var BOX_SELL_MAX = 4;
  /* v3.8.1：原本呢度再宣告一次 isHiddenSpecies(sp)，會覆蓋上面按 sid 判斷的 isHiddenSpecies(sid)，
     令隱藏稀有重刷（逃跑／戰敗／重新載入後下一次保證普通怪）失效。改名，保留保管箱金幣判斷。 */
  function isHiddenBoxSpecies(sp) { return !!(sp && (sp.hidden || sp.rarity === "hidden" || sp.line === "hidden")); }
  function boxSellGold(m) {
    var sp = SPECIES[m && m.sid];
    if (!sp) return 1;
    var stage = Math.max(1, sp.stage || 1);
    var g = 1 + (stage - 1);
    if ((m.level || 1) >= 10) g += 1;
    if (isHiddenBoxSpecies(sp)) g += 1;
    return Math.max(1, Math.min(BOX_SELL_MAX, g));
  }
  function boxSellBreakdown(m) {
    var sp = SPECIES[m.sid];
    var stage = Math.max(1, sp.stage || 1);
    var parts = ["基本 1"];
    if (stage > 1) parts.push("第 " + stage + " 階段 ＋" + (stage - 1));
    if ((m.level || 1) >= 10) parts.push("Lv10 以上 ＋1");
    if (isHiddenBoxSpecies(sp)) parts.push("★隱藏稀有 ＋1");
    var raw = 1 + (stage - 1) + ((m.level || 1) >= 10 ? 1 : 0) + (isHiddenBoxSpecies(sp) ? 1 : 0);
    return parts.join("、") + (raw > BOX_SELL_MAX ? "（最多 " + BOX_SELL_MAX + "）" : "");
  }

  var partySelected = null;
  function openParty() {
    var body = '<div class="section-label">隊伍（' + state.party.length + "／" + CFG.PARTY_MAX + "）　點選一隻夥伴，再選擇要做的事</div>" +
      '<div class="mon-list" id="party-list"></div>' +
      '<div class="row-actions" id="party-actions"></div>' +
      '<div class="section-label" id="box-label">保管箱（精靈牧場）：' + state.box.length + " 隻</div>" +
      '<div class="box-sell-note" id="box-sell-note">💰 保管箱裡的精靈可以換成少量金幣（1～' + BOX_SELL_MAX + ' 金幣）。隊伍中的精靈要先「放進保管箱」才可以換。</div>' +
      '<div class="mon-list box-list" id="box-list"></div>';
    var bd = modal("隊伍／保管箱", body, "", function () { renderPartyLists(bd); });
  }
  function renderPartyLists(bd) {
    bd = bd || $("#modal"); // openParty 的 onMount 執行時 bd 變數仲未賦值，改用當前彈窗
    function build(list, where, container) {
      container.innerHTML = list.length ? "" : '<p style="font-size:14px">（沒有精靈）</p>';
      list.forEach(function (m, i) {
        var b = document.createElement("button");
        var host = container;
        b.className = "mon-card" + (partySelected && partySelected.where === where && partySelected.index === i ? " active" : "") + (m.hp <= 0 ? " fainted-card" : "");
        b.innerHTML = monCardHtml(m, where === "party" && i === 0 ? '<div class="m-sub">★ 目前排第一位（戰鬥先發）</div>' : "");
        b.onclick = function () {
          partySelected = { where: where, index: i };
          window.SFX.play("cursor");
          renderPartyLists(bd);
        };
        if (where === "box") {
          // v3.8：每隻保管箱精靈旁邊有自己的「換金幣」按鈕（按鈕不能放在卡片 button 裡面）
          host = document.createElement("div");
          host.className = "box-slot";
          host.appendChild(b);
          var sb = document.createElement("button");
          var g = boxSellGold(m);
          sb.type = "button";
          sb.className = "btn btn-small box-sell-btn";
          sb.setAttribute("data-sell-index", String(i));
          sb.setAttribute("aria-label", "把 " + SPECIES[m.sid].name + " Lv" + m.level + " 換成 " + g + " 金幣");
          sb.textContent = "💰 換 " + g + " 金";
          sb.onclick = function (ev) {
            ev.stopPropagation();
            window.SFX.play("cursor");
            openBoxSellConfirm(bd, m);
          };
          host.appendChild(sb);
        }
        if (host !== container) container.appendChild(host);
        else container.appendChild(b);
      });
      fillSprites(container);
    }
    build(state.party, "party", $("#party-list", bd));
    build(state.box, "box", $("#box-list", bd));
    var bl = $("#box-label", bd);
    if (bl) bl.textContent = "保管箱（精靈牧場）：" + state.box.length + " 隻";
    var act = $("#party-actions", bd);
    act.innerHTML = "";
    if (partySelected) {
      var list = partySelected.where === "party" ? state.party : state.box;
      if (partySelected.index >= list.length) { partySelected = null; return; }
      var m = list[partySelected.index];
      var name = SPECIES[m.sid].name;
      act.appendChild(actionBtn("查看詳細（種族值／天賦／努力值）", function () {
        closeModal(); openMonDetail(m);
      }));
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
      b.onclick = function () { fn(); window.SFX.play("select"); save(); if ($("#modal")) renderPartyLists($("#modal")); refreshHubParty(); };
      return b;
    }
  }
  function syncCampBoxCount() {
    var cp = $("#camp-party");
    if (!cp) return;
    var old = cp.querySelector(".camp-box-count");
    if (old) old.remove();
    if (state.box.length) cp.insertAdjacentHTML("beforeend", '<span class="camp-box-count" style="font-size:13px">保管箱：' + state.box.length + " 隻</span>");
  }
  function closeBoxSellConfirm(bd) {
    var ov = bd && bd.querySelector(".box-sell-overlay");
    if (ov) ov.remove();
  }
  function openBoxSellConfirm(bd, m) {
    bd = bd || $("#modal");
if (!bd || state.box.indexOf(m) < 0) return; // 只處理保管箱裡的精靈
    closeBoxSellConfirm(bd);
    var sp = SPECIES[m.sid];
    var g = boxSellGold(m);
    var hidden = isHiddenBoxSpecies(sp);
    var stage = Math.max(1, sp.stage || 1);
    var warns = [];
    if (hidden) warns.push("★ 這是隱藏稀有精靈，很難再遇到！");
    if (stage >= 4) warns.push("⚠ 這是第 " + stage + " 階段的高階精靈，辛苦養成的！");
    if ((m.level || 1) >= 15) warns.push("⚠ 這隻已經 Lv" + m.level + "，等級很高！");
    var ov = document.createElement("div");
    ov.className = "box-sell-overlay";
    ov.id = "box-sell-confirm";
    ov.innerHTML = '<div class="box-sell-dialog pxbox" role="dialog" aria-modal="true" aria-labelledby="box-sell-title">' +
      '<h3 id="box-sell-title">確定要換金幣嗎？</h3>' +
      '<div class="box-sell-mon"><div class="m-sprite" data-sprite-name="' + sp.sprite + '"></div>' +
      '<div><div class="m-name">' + esc(sp.name) + (hidden ? " ★" : "") + ' <span style="font-family:var(--font-pixel);font-weight:400">Lv' + m.level + "</span></div>" +
      '<div class="m-sub">第 ' + stage + " 階段・保管箱</div></div></div>" +
      '<p class="box-sell-gain">換成 <b>🪙 ' + g + " 金幣</b>（" + esc(boxSellBreakdown(m)) + "）</p>" +
      '<p class="box-sell-after">換了之後，你會有 🪙 ' + (state.gold + g) + " 金幣。</p>" +
      (warns.length ? '<div class="box-sell-warn">' + warns.map(esc).join("<br>") + "</div>" : "") +
      '<p class="box-sell-final">換掉後這隻精靈會離開保管箱，<b>不能復原</b>。</p>' +
      '<div class="box-sell-actions"><button class="btn" id="box-sell-no">取消</button>' +
      '<button class="btn btn-danger" id="box-sell-yes">確定換 ' + g + " 金</button></div></div>";
    bd.appendChild(ov);
    fillSprites(ov);
    $("#box-sell-no", ov).onclick = function () {
      window.SFX.play("cursor");
      closeBoxSellConfirm(bd);
    };
    ov.onclick = function (ev) { if (ev.target === ov) { window.SFX.play("cursor"); closeBoxSellConfirm(bd); } };
    $("#box-sell-yes", ov).onclick = function () {
      var idx = state.box.indexOf(m);
      closeBoxSellConfirm(bd);
      if (idx < 0) return; // 已經不在保管箱（例如重複點擊）
      var gain = boxSellGold(m);
      state.box.splice(idx, 1);
      state.gold += gain;
      if (partySelected && partySelected.where === "box") {
        if (partySelected.index === idx) partySelected = null;
        else if (partySelected.index > idx) partySelected.index -= 1;
      }
      save();
      window.SFX.play("select");
      var body = $(".modal-body", bd);
      var top = body ? body.scrollTop : 0;
      renderPartyLists(bd);
      if (body) body.scrollTop = top;
      updateGoldChip();
      syncCampBoxCount();
      toast("💰 " + sp.name + " 換成了 " + gain + " 金幣！（持有 " + state.gold + "）");
    };
    setTimeout(function () { var no = $("#box-sell-no", ov); if (no) no.focus(); }, 0);
  }

  function refreshHubParty() {
    if (view === "hub") { renderHub.keepSelection = true; var sel = partySelected; renderHub(); openParty(); partySelected = sel; if (partySelected) renderPartyLists($("#modal")); }
  }

  function openMonDetail(m) {
    var sp = SPECIES[m.sid];
    var n = natureById(m.nature);
    var body =
      '<div class="detail-grid">' +
      '<div id="detail-sprite"></div>' +
      '<div class="detail-stats">' +
      "<h3 style='margin:0 0 4px'>" + esc(sp.name) + " Lv" + m.level +
      ' <span class="talent-badge">' + talentLabel(m) + "</span></h3>" +
      typeBadgesHtml(m.sid) +
      "<p style='margin:4px 0;font-size:13px'>" + esc(sp.desc) + "</p>" +
      "<p><b>定位：</b>" + esc(sp.archetype || "") + "　<b>性格：</b>" + esc(n.name) + "（" + natureHint(n) + "）</p>" +
      "<p><b>系列特長：</b>" + esc(lineageOf(m).name) + "　<span style='font-size:12px;font-weight:600'>" + esc(lineageOf(m).desc || "") + "</span></p>" +
      "<table><tr><th></th><th>種族值</th><th>天賦 IV</th><th>努力 EV</th><th>實際</th></tr>" +
      ["hp", "atk", "def", "spd"].map(function (st) {
        var labels = { hp: "HP", atk: "攻擊", def: "防禦", spd: "速度" };
        return "<tr><th>" + labels[st] + "</th><td>" + sp.base[st] + "</td><td>" + formatIV(m.iv[st]) +
          "</td><td>" + (m.ev[st] || 0) + "/" + CFG.EV_STAT_CAP + "</td><td><b>" + calcStat(m, st) + "</b></td></tr>";
      }).join("") +
      "</table>" +
      "<p style='font-size:13px;margin-top:6px'>努力值合計 " + evTotal(m) + "／" + CFG.EV_TOTAL_CAP +
      "　｜　" + evoProgress(m).text + "</p>" + expBarHtml(m) +
      "</div></div>";
    var bd = modal("精靈詳細", body, '<button class="btn" id="detail-back">返回隊伍</button>', function () {
      mountSprite($("#detail-sprite", bd), sp.sprite, 4);
      $("#detail-back", bd).onclick = function () { closeModal(); openParty(); };
    });
  }

  function openDex() {
    var ids = Object.keys(SPECIES);
    var caughtCount = ids.filter(function (id) { return state.dexCaught[id]; }).length;
    var order = D.SUBJECT_ORDER.concat(["boss"]);
    function subjectOf(id) {
      var sp = SPECIES[id];
      if (!sp) return "boss";
      if (sp.line === "boss") return "boss";
      return sp.subject;
    }
    var sections = "";
    var globalNo = 0;
    order.forEach(function (sk) {
      var list = ids.filter(function (id) { return subjectOf(id) === sk; });
      if (!list.length) return;
      var title = sk === "boss" ? "頭目" : (SUBJECTS[sk].elementName + "・" + SUBJECTS[sk].name);
      var color = sk === "boss" ? "#8a3030" : SUBJECTS[sk].color;
      var secCaught = list.filter(function (id) { return state.dexCaught[id]; }).length;
      sections += '<div class="dex-section"><div class="dex-sec-title" style="border-color:' + color + '">' +
        esc(title) + "（" + secCaught + "/" + list.length + "）</div><div class='dex-grid'>";
      list.forEach(function (id) {
        globalNo++;
        var sp = SPECIES[id];
        var caught = state.dexCaught[id];
        var seen = state.dexSeen[id];
        var no = ("00" + globalNo).slice(-3);
        var isHidden = !!(sp.hidden || sp.rarity === "hidden");
        if (!seen) {
          sections += '<div class="dex-cell unknown' + (isHidden ? " dex-hidden" : "") + '"><div>#' + no + '</div><div>' +
            (isHidden ? "★？？？" : "？？？") + "</div></div>";
          return;
        }
        sections += '<div class="dex-cell' + (isHidden ? " dex-hidden" : "") + '"><div>#' + no +
          (isHidden ? ' <span class="tag-hidden-mini">★隱藏</span>' : "") +
          "</div><div class='m-sprite' data-sprite-name='" +
          sp.sprite + "' data-scale='2'></div><div>" + (caught ? esc(sp.name) : "？？？") +
          "</div>" + (caught ? typeBadgesHtml(id) : "") + "</div>";
      });
      sections += "</div></div>";
    });
    var body = "<p class='dex-summary'>已收服 <b>" + caughtCount + "</b> ／ " + ids.length + " 種</p>" + sections;
    var bd = modal("精靈圖鑑", body, "", function () { fillSprites(bd); });
  }

  function openNotes() {
    var notes = state.wrongNotes || [];
    var body = notes.length ? notes.map(function (n) {
      return '<div class="note"><div class="n-meta">' + SUBJECTS[n.subject].name + "・" + D.TIER_NAMES[n.tier] +
        (n.floor ? "・第" + n.floor + "層" : "") + '</div><div class="n-q">' + esc(n.question) +
        '</div><div class="n-a">正解：' + esc(n.options[n.answerIndex]) + '</div><div class="n-e">' + esc(n.explanation) + "</div></div>";
    }).join("") : "<p>還沒有錯題。答錯兩次的題目會自動記錄在這裡喔！</p>";
    modal("錯題筆記（" + notes.length + "）", body);
  }


  function openLeaderboard() {
    var lb = window.AnnualLeaderboard;
    var year = lb ? lb.currentSeasonYear() : new Date().getFullYear();
    var savedClass = "";
    try { savedClass = localStorage.getItem("sq_class_code") || ""; } catch (e) {}
    var body =
      '<div class="lb-controls" style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:8px">' +
      '<label>班級／組別：<input id="lb-class" value="' + esc(savedClass || "4A") + '" maxlength="16" style="width:110px;padding:4px 6px"></label>' +
      '<button class="btn btn-small" id="lb-refresh">重新整理</button>' +
      '<button class="btn btn-small btn-primary" id="lb-submit-now">上傳我的年度分數</button>' +
      '</div>' +
      '<div id="lb-status" style="font-size:13px;color:#5a5548;margin-bottom:6px">賽季：' + year + ' 年（每年 1 月 1 日 00:00 重置計算）</div>' +
      '<div id="lb-table-wrap">載入中…</div>';
    var bd = modal("🏆 " + year + " 年度排行榜", body, "", function (root) {
      function loadList() {
        var cls = ($("#lb-class", root).value || "default").trim() || "default";
        try { localStorage.setItem("sq_class_code", cls); } catch (e) {}
        if (!lb) { $("#lb-table-wrap", root).textContent = "未載入排行榜模組"; return; }
        lb.fetchLeaderboard({ year: year, classCode: cls }).then(function (res) {
          var modeText = res.mode === "cloud" ? "雲端同步" : "本機／同裝置備援（尚未設定 Supabase）";
          $("#lb-status", root).textContent = "賽季：" + year + " 年・組別：" + cls + "・模式：" + modeText;
          if (!res.rows || !res.rows.length) {
            $("#lb-table-wrap", root).innerHTML = "<p>今年度這個組別還沒有分數，打贏一場就會自動登錄！</p>";
            return;
          }
          var rowsHtml = res.rows.map(function (r, idx) {
            return "<tr><td>#" + (idx + 1) + "</td><td><b>" + esc(r.player_name) + "</b></td><td>" +
              (r.score || 0) + "</td><td>" + (r.wins || 0) + "</td><td>" + (r.max_streak || 0) + "</td></tr>";
          }).join("");
          $("#lb-table-wrap", root).innerHTML =
            '<table class="chart-table"><tr><th>名次</th><th>玩家</th><th>年度積分</th><th>勝場</th><th>最高連擊</th></tr>' +
            rowsHtml + "</table>";
        });
      }
      $("#lb-refresh", root).onclick = loadList;
      $("#lb-submit-now", root).onclick = function () {
        if (!lb || !state) return;
        var cls = ($("#lb-class", root).value || "default").trim() || "default";
        var sum = lb.getSeasonSummary ? lb.getSeasonSummary(year) : { seasonScore: 0, uniqueWins: 0, maxStreak: 0 };
        var sc = lb.computeScore(state, { crits: 0, maxStreak: sum.maxStreak || 0 });
        lb.submitScore({
          classCode: cls,
          playerName: state.trainerName,
          score: sc,
          wins: Math.max(state.battlesWon || 0, sum.uniqueWins || 0),
          maxStreak: sum.maxStreak || 0
        }).then(function (res) {
          toast(res.mode === "cloud" ? "已同步到雲端排行榜！" : "已記錄至本機年度榜（設定 Supabase 可跨裝置共享）");
          loadList();
        });
      };
      loadList();
    });
    return bd;
  }

  function openTypeChart() {
    var els = ["grass", "earth", "thunder", "water", "wind"];
    var names = els.map(elementName);
    var body = '<div class="cycle">' + names.map(function (n, i) {
      return esc(n) + (i < names.length - 1 ? " → " : " → " + esc(names[0]));
    }).join("") + "</div>" +
      "<p style='text-align:center;font-size:14px'>實線循環是基本克制（" + CFG.TYPE_MULTIPLIER.SUPER + "×）；另外還有「隔一屬」的克制，所以複合屬性相乘時可能出現 " + (CFG.TYPE_MULTIPLIER.SUPER * CFG.TYPE_MULTIPLIER.SUPER).toFixed(2).replace(/0$/, "") + "×（超級絕佳）或 0.25×（幾乎無效）！本系招式還有 " + CFG.STAB_MULT + "× STAB。</p>" +
      '<table class="chart-table"><tr><th>攻擊＼防禦</th>' + names.map(function (n) { return "<th>" + n + "</th>"; }).join("") + "</tr>" +
      els.map(function (att) {
        return "<tr><th>" + elementName(att) + "</th>" + els.map(function (def) {
          var m = typePairMult(att, def);
          var t = m > 1 ? "◎ " + m + "×" : m < 1 ? "△ " + m + "×" : "－";
          return "<td>" + t + "</td>";
        }).join("") + "</tr>";
      }).join("") + "</table>";
    body += "<p style='text-align:center;font-size:15px;font-weight:800'>屬性與科目對照：" + elementSubjectMapLine() + "</p>";
    modal("屬性相剋表", body);
  }

  /* ======================= 戰鬥開始／波次 ======================= */
  function makeEnemy(sid, level) {
    var mon = {
      sid: sid, level: level, iv: rollIV(), ev: emptyEV(),
      nature: pick(NATURES).id, status: null, sleepTurns: 0, hp: 1, _enemy: true
    };
    mon.hp = maxHp(mon);
    return mon;
  }

  function buildWaves(floor) {
    var f = floorInfo(floor);
    if (f.fixedWaves && f.fixedWaves.length) {
      return f.fixedWaves.map(function (sid, i) {
        var lv = i === f.fixedWaves.length - 1 ? f.level : Math.max(15, f.level - 2);
        state.dexSeen[sid] = true;
        return makeEnemy(sid, lv);
      });
    }
    var count = f.waves || 1;
    var waves = [];
    for (var i = 0; i < count; i++) {
      var sid;
      if (f.boss && i === count - 1) {
        sid = f.boss;
      } else {
        var pool = f.pool.slice();
        var tries = 0;
        do { sid = pick(pool); tries++; } while (tries < 8 && waves.length && waves[waves.length - 1].sid === sid && pool.length > 1);
      }
      var lv = f.level + (i > 0 ? Math.floor(i / 2) : 0);
      if (f.boss && i === count - 1) lv = f.level;
      var enemy = makeEnemy(sid, lv);
      waves.push(enemy);
      state.dexSeen[sid] = true;
    }
    return waves;
  }

  function startFloor(floor) {
    var f = floorInfo(floor);
    var first = 0;
    for (var i = 0; i < state.party.length; i++) if (state.party[i].hp > 0) { first = i; break; }
    if (state.party.every(function (m) { return m.hp <= 0; })) {
      toast("夥伴們都累壞了，先按「休息」回復吧！");
      return;
    }
    var waves = buildWaves(floor);
    battle = {
      floor: floor,
      tier: f.tier,
      boss: !!f.boss,
      waves: waves,
      waveIndex: 0,
      enemy: waves[0],
      active: first,
      phase: "intro",
      action: null,
      tactic: null,
      question: null,
      attempt: 1,
      wrongChoices: [],
      cutUsed: false,
      hintUsed: false,
      shield: 0,
      focus: 0,
      pStages: { atk: 0, def: 0, spd: 0 },
      eStages: { atk: 0, def: 0, spd: 0 },
      protect: false,
      goldEarned: 0,
      firstTryBonus: 0,
      over: false,
      stats: { correct: 0, wrong: 0 },
      log: ""
    };
    renderBattle();
    var intro = "第 " + floor + " 層「" + f.name + "」——" +
      (battle.waves.length > 1
        ? ("連續戰鬥 " + battle.waves.length + " 隻！第 1 隻是 " + (battle.boss && battle.waveIndex === battle.waves.length - 1 ? "頭目 " : "野生的 ") + SPECIES[battle.enemy.sid].name + "！")
        : ((battle.boss ? "頭目 " : "野生的 ") + SPECIES[battle.enemy.sid].name + " 出現了！"));
    say(intro, function () {
      say("去吧！" + SPECIES[activeMon().sid].name + "！", function () { showCommands(); });
    });
  }

  function resumeBattle() {
    if (!battle) return;
    if (battle.double && battle.enemies && battle.enemies.length) {
      // v3.8.1：雙打中途重新載入／匯入，恢復成可以繼續操作的狀態
      battle.enemies.forEach(function (en) { if (en && en.caught) en.hp = 0; });
      if (aliveEnemies().length === 0) { winBattle(); return; }
      syncDoubleTarget();
      if (battle._resolvingPending || battle._doubleAwait || battle.phase === "resolving") {
        battle._resolvingPending = false;
        battle._doubleAwait = false;
        battle._doubleContinue = null;
        beginDoubleCommandRound();
        return;
      }
    }
    if (battle.phase === "quiz" && battle.question) { renderQuiz(); }
    else if (battle.phase === "explain") { showExplain(battle.explainText || ""); }
    else showCommands();
  }

  /* ======================= v3.4 雙打對戰 ======================= */
  function livingPartyIndices() {
    var out = [];
    state.party.forEach(function (m, i) { if (m.hp > 0) out.push(i); });
    return out;
  }
  function pickDoubleActives() {
    return livingPartyIndices().slice(0, 2);
  }
  function isDouble() { return !!(battle && battle.double); }
  function aliveEnemies() {
    if (!battle) return [];
    if (!battle.double) return battle.enemy && battle.enemy.hp > 0 ? [battle.enemy] : [];
    return (battle.enemies || []).filter(function (e) { return e && e.hp > 0 && !e.caught; });
  }
  function enemyGone(e) { return !e || e.hp <= 0 || !!e.caught; }
  /* v3.8.1 雙打修正：玩家行動把其中一隻敵人打倒／收服後，要回到原本的行動佇列繼續結算
     （其他敵人仍會行動、回合結束效果、下一回合指令）。這個接續函式不能存檔，
     所以另外用 _doubleAwait 記錄「正在等這個接續」，重新載入時可以安全恢復。 */
  function continueDoubleAfterEnemyGone() {
    var cont = battle._doubleContinue;
    battle._doubleContinue = null;
    battle._doubleAwait = false;
    if (typeof cont === "function") { cont(); return; }
    battle._resolvingPending = false;
    endOfTurnEffects(function () { beginDoubleCommandRound(); });
  }
  function syncDoubleTarget() {
    if (!battle || !battle.double) return;
    if (!battle.enemies) return;
    if (enemyGone(battle.enemies[battle.targetEnemy])) {
      for (var i = 0; i < battle.enemies.length; i++) {
        if (!enemyGone(battle.enemies[i])) { battle.targetEnemy = i; break; }
      }
    }
    battle.enemy = battle.enemies[battle.targetEnemy];
    battle.eStages = (battle.eStagesArr && battle.eStagesArr[battle.targetEnemy]) || battle.eStages || { atk: 0, def: 0, spd: 0 };
  }
  function syncActiveStages() {
    if (!battle) return;
    if (battle.double && battle.slotStages) {
      var key = String(battle.active);
      if (!battle.slotStages[key]) battle.slotStages[key] = { atk: 0, def: 0, spd: 0 };
      battle.pStages = battle.slotStages[key];
    }
  }
  function setBattleActive(partyIdx) {
    battle.active = partyIdx;
    if (battle.actives) {
      var slot = battle.actives.indexOf(partyIdx);
      if (slot >= 0) battle.activeSlot = slot;
    }
    syncActiveStages();
  }
  function shouldDoubleEncounter(act, row, nodeType, rng) {
    rng = rng || Math.random;
    var r = typeof rng === "function" ? rng() : Math.random();
    if (nodeType === "boss") return false;
    if (nodeType === "burn_elite") return act >= 1 && r < 0.70;
    if (nodeType === "elite") return act >= 1 && r < (act >= 2 ? 0.55 : 0.35);
    if (nodeType === "monster" || nodeType === "grind") {
      if (act === 1 && row >= 8) return r < 0.28;
      if (act === 2 && row >= 5) return r < 0.38;
      if (act >= 3) return r < (row >= 4 ? 0.45 : 0.25);
    }
    return false;
  }

  function finalizeDoubleBattle(diff, pool, eliteLike) {
    if (!battle || battle.boss) return;
    var chance = (diff && diff.doubleChance) || 0;
    if (!(battle._forceDouble || (chance > 0 && Math.random() < chance))) return;
    pool = pool || [];
    var e0 = battle.enemy || (battle.waves && battle.waves[0]);
    if (!e0) return;
    var sid2 = pool.length ? pool[Math.floor(Math.random() * pool.length)] : e0.sid;
    var tries = 0;
    while (tries < 8 && sid2 === e0.sid && pool.length > 1) {
      sid2 = pool[Math.floor(Math.random() * pool.length)]; tries++;
    }
    var e1 = makeEnemy(sid2, (diff && diff.level) || e0.level);
    if (eliteLike || e0._elite) e1._elite = true;
    if (e0._burnElite) {
      e1.iv.hp = Math.min(31, (e1.iv.hp || 0) + 8);
      e1.iv.atk = Math.min(31, (e1.iv.atk || 0) + 4);
      e1.hp = maxHp(e1);
      e1._burnElite = true;
    }
    state.dexSeen[sid2] = true;
    battle.double = true;
    battle.enemies = [e0, e1];
    battle.waves = [e0, e1];
    battle.waveIndex = 0;
    battle.targetEnemy = 0;
    battle.enemy = e0;
    battle.actives = pickDoubleActives();
    battle.active = battle.actives[0];
    battle.activeSlot = 0;
    battle.slotStages = {};
    battle.actives.forEach(function (i) { battle.slotStages[String(i)] = { atk: 0, def: 0, spd: 0 }; });
    battle.pStages = battle.slotStages[String(battle.active)];
    battle.eStagesArr = [{ atk: 0, def: 0, spd: 0 }, { atk: 0, def: 0, spd: 0 }];
    battle.eStages = battle.eStagesArr[0];
    battle.pending = [];
    battle.koCounted = {};
    battle.commandsDone = 0;
  }

  function beginDoubleCommandRound() {
    if (!battle || !battle.double) { showCommands(); return; }
    battle.pending = [];
    battle.commandQueue = (battle.actives || []).filter(function (i) { return state.party[i] && state.party[i].hp > 0; });
    if (!battle.commandQueue.length) { loseBattle(); return; }
    battle.commandsDone = 0;
    setBattleActive(battle.commandQueue[0]);
    remountDoubleSprites();
    showCommands();
  }
  function queuePlayerPending(factor, prefix, subj) {
    battle.pending = battle.pending || [];
    battle.pending.push({
      side: "player",
      partyIdx: battle.active,
      action: battle.action,
      tactic: battle.tactic,
      skillElement: battle.skillElement,
      normalAttack: battle.normalAttack,
      factor: factor,
      prefix: prefix || "",
      subj: subj,
      targetEnemy: battle.targetEnemy || 0,
      priority: playerPriority(),
      spd: battleSpd(activeMon(), battle.pStages),
      // v3.8.9：每隻各自保存答題當刻的暴擊結果，避免後面那隻覆蓋前面那隻
      crit: !!battle._critPending,
      critChance: battle._critChance || 0,
      critStreak: battle._critStreakAtRoll || 0
    });
  }
  function enqueueEnemyIntents() {
    (battle.enemies || []).forEach(function (e, i) {
      if (enemyGone(e)) return;
      var stages = (battle.eStagesArr && battle.eStagesArr[i]) || { atk: 0, def: 0, spd: 0 };
      var targets = (battle.actives || []).filter(function (pi) { return state.party[pi] && state.party[pi].hp > 0; });
      if (!targets.length) return;
      var tIdx = targets[Math.floor(Math.random() * targets.length)];
      battle.pending.push({
        side: "enemy",
        enemyIdx: i,
        action: "attack",
        targetPartyIdx: tIdx,
        priority: 0,
        spd: battleSpd(e, stages)
      });
    });
  }
  function resolvePendingQueue(done) {
    done = done || function () { battle._resolvingPending = false; endOfTurnEffects(function () { beginDoubleCommandRound(); }); };
    battle.pending.sort(function (a, b) {
      if ((b.priority || 0) !== (a.priority || 0)) return (b.priority || 0) - (a.priority || 0);
      if ((b.spd || 0) !== (a.spd || 0)) return (b.spd || 0) - (a.spd || 0);
      return Math.random() < 0.5 ? -1 : 1;
    });
    var queue = battle.pending.slice();
    battle.pending = [];
    battle._resolvingPending = true;
    battle._doubleAwait = false;
    function next() {
      if (!battle || battle.over) return;
      battle._doubleContinue = null;
      battle._doubleAwait = false;
      if (aliveEnemies().length === 0) { winBattle(); return; }
      if (!livingPartyIndices().length) { loseBattle(); return; }
      if (!queue.length) { done(); return; }
      var act = queue.shift();
      if (act.side === "player") {
        if (!state.party[act.partyIdx] || state.party[act.partyIdx].hp <= 0) { next(); return; }
        setBattleActive(act.partyIdx);
        battle.action = act.action;
        battle.tactic = act.tactic;
        battle.skillElement = act.skillElement;
        battle.normalAttack = act.normalAttack;
        battle.targetEnemy = act.targetEnemy || 0;
        syncDoubleTarget();
        if (enemyGone(battle.enemy)) { next(); return; }
        battle._doubleContinue = next;
        battle._critPending = !!act.crit;
        battle._critChance = act.critChance || 0;
        battle._critStreakAtRoll = act.critStreak || 0;
        runPlayerAction(act.factor, act.prefix || "", act.subj, function () {
          if (!battle || battle.over) return;
          next();
        });
      } else {
        var e = battle.enemies[act.enemyIdx];
        if (enemyGone(e)) { next(); return; }
        var tIdx = act.targetPartyIdx;
        if (!state.party[tIdx] || state.party[tIdx].hp <= 0) {
          var alts = (battle.actives || []).filter(function (pi) { return state.party[pi] && state.party[pi].hp > 0; });
          if (!alts.length) { loseBattle(); return; }
          tIdx = alts[0];
        }
        setBattleActive(tIdx);
        battle.enemy = e;
        battle.targetEnemy = act.enemyIdx;
        battle.eStages = (battle.eStagesArr && battle.eStagesArr[act.enemyIdx]) || { atk: 0, def: 0, spd: 0 };
        doEnemyAttack(function () {
          if (!battle || battle.over) return;
          if (state.party[tIdx].hp <= 0) {
            handleDoubleFaint(tIdx, function () { next(); });
          } else next();
        }, true);
      }
    }
    next();
  }
  function handleDoubleFaint(partyIdx, then) {
    say(SPECIES[state.party[partyIdx].sid].name + " 失去戰鬥能力了！", function () {
      var bench = -1;
      for (var i = 0; i < state.party.length; i++) {
        if (state.party[i].hp > 0 && (battle.actives || []).indexOf(i) < 0) { bench = i; break; }
      }
      if (bench >= 0) {
        var slot = (battle.actives || []).indexOf(partyIdx);
        if (slot >= 0) battle.actives[slot] = bench;
        setBattleActive(bench);
        if (battle.slotStages) battle.slotStages[String(bench)] = { atk: 0, def: 0, spd: 0 };
        remountDoubleSprites();
        say("去吧！" + SPECIES[state.party[bench].sid].name + "！", then);
      } else {
        battle.actives = (battle.actives || []).filter(function (i) { return state.party[i].hp > 0; });
        if (!battle.actives.length) { loseBattle(); return; }
        setBattleActive(battle.actives[0]);
        remountDoubleSprites();
        then();
      }
    });
  }
  function remountDoubleSprites() {
    if (!battle || !battle.double) return;
    (battle.enemies || []).forEach(function (e, i) {
      var el = $("#enemy-mon-" + i);
      if (!el) return;
      el.classList.toggle("caught", !!e.caught);
      if (enemyGone(e)) { el.classList.add("fainted"); return; }
      el.classList.remove("fainted");
      mountSprite(el, SPECIES[e.sid].sprite, i === 0 ? 4 : 3.5);
    });
    (battle.actives || []).forEach(function (pi, i) {
      var el = $("#player-mon-" + i);
      if (!el) return;
      var m = state.party[pi];
      if (!m || m.hp <= 0) { el.classList.add("fainted"); return; }
      el.classList.remove("fainted");
      mountSprite(el, SPECIES[m.sid].sprite, i === 0 ? 5 : 4.5, { flip: true });
      if (pi === battle.active) el.classList.add("active-actor");
      else el.classList.remove("active-actor");
    });
    updateHuds();
  }
  function targetPickerHtml() {
    if (!isDouble()) return "";
    return '<div class="target-row" id="target-row">' +
      (battle.enemies || []).map(function (e, i) {
        if (e && e.caught) return '<button class="btn target-btn dead caught" disabled>已收服</button>';
        if (!e || e.hp <= 0) return '<button class="btn target-btn dead" disabled>倒下</button>';
        var sel = (battle.targetEnemy === i) ? " selected" : "";
        return '<button class="btn target-btn' + sel + '" data-target="' + i + '">瞄準 ' + esc(SPECIES[e.sid].name) +
          " Lv" + e.level + "</button>";
      }).join("") + "</div>";
  }
  function bindTargetPicker() {
    $all("[data-target]").forEach(function (b) {
      b.onclick = function () {
        battle.targetEnemy = parseInt(b.getAttribute("data-target"), 10);
        syncDoubleTarget();
        window.SFX.play("cursor");
        updateHuds();
        $all(".target-btn").forEach(function (x) { x.classList.remove("selected"); });
        b.classList.add("selected");
        refreshCaptureButton();
      };
    });
  }
  /* v3.8.1：雙打切換瞄準目標後，捕捉掣要按新目標的 HP 重新判斷 */
  function refreshCaptureButton() {
    var cb = $("#cmd-capture");
    if (!cb || !battle) return;
    var isBossNow = battle.boss && battle.waveIndex === battle.waves.length - 1;
    var ok = canCapture();
    cb.disabled = !ok;
    cb.title = isBossNow ? "頭目無法捕捉" : ok ? "捕捉" : "敵方 HP 低於 " + Math.round(CFG.CAPTURE_HP_RATIO * 100) + "% 才能捕捉";
  }

  function activeMon() { return state.party[battle.active]; }

  function renderBattle() {
    view = "battle";
    var f = floorInfo(battle.floor);
    var waveLabel = "";
    if (battle.double) {
      waveLabel = '<div class="wave-banner" id="wave-banner">雙打對戰 2vs' + Math.min(2, (battle.actives || []).length) + "</div>";
    } else if (battle.waves.length > 1) {
      waveLabel = '<div class="wave-banner" id="wave-banner">第 ' + (battle.waveIndex + 1) + " / " + battle.waves.length + " 隻</div>";
    }
    var fieldInner;
    if (battle.double) {
      fieldInner =
        '<div class="platform enemy e0"></div><div class="platform enemy e1"></div>' +
        '<div class="platform player p0"></div><div class="platform player p1"></div>' +
        '<div class="combatant enemy-mon idle double e0" id="enemy-mon-0"></div>' +
        '<div class="combatant enemy-mon idle double e1" id="enemy-mon-1"></div>' +
        '<div class="combatant player-mon idle double p0" id="player-mon-0"></div>' +
        '<div class="combatant player-mon idle double p1" id="player-mon-1"></div>' +
        '<div class="hud enemy double e0" id="hud-enemy-0"></div>' +
        '<div class="hud enemy double e1" id="hud-enemy-1"></div>' +
        '<div class="hud player double p0" id="hud-player-0"></div>' +
        '<div class="hud player double p1" id="hud-player-1"></div>';
    } else {
      fieldInner =
        '<div class="platform enemy"></div><div class="platform player"></div>' +
        '<div class="combatant enemy-mon idle" id="enemy-mon"></div>' +
        '<div class="combatant player-mon idle" id="player-mon"></div>' +
        '<div class="hud enemy" id="hud-enemy"></div>' +
        '<div class="hud player" id="hud-player"></div>';
    }
    screenEl.innerHTML =
      '<section class="scene battle-scene' + (battle.double ? " double-battle" : "") + '" id="battle-scene">' +
      '<div class="battlefield" id="battlefield">' +
      '<canvas class="bg" id="battle-bg"></canvas>' +
      '<div class="floor-banner">第 ' + battle.floor + " 層・" + f.name + "　" + D.TIER_NAMES[battle.tier] + "題　🪙 " + state.gold +
      (battle.double ? "　⚔️雙打" : "") + "</div>" +
      (isPreBossBattle() ? '<div class="preboss-banner" id="preboss-banner">⚠ ' + PREBOSS_LABEL + "</div>" : "") +
      waveLabel + fieldInner +
      '<div class="fx-layer" id="fx-layer"><canvas id="fx"></canvas></div>' +
      "</div>" +
      '<div class="battle-bottom" id="battle-bottom"></div>' +
      "</section>";
    drawBattleBg(battle.floor);
    if (battle.double) remountDoubleSprites();
    else {
      mountSprite($("#enemy-mon"), SPECIES[battle.enemy.sid].sprite, 5);
      mountSprite($("#player-mon"), SPECIES[activeMon().sid].sprite, 6, { flip: true });
      updateHuds();
    }
    showMessageBox("");
  }

  function drawBattleBg(floor) {
    var c = $("#battle-bg");
    if (!c) return;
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
    for (var y = 0; y < horizon; y += px * 2) {
      for (var x = 0; x < w; x += px * 4) {
        var off = (y / (px * 2)) % 2 ? px * 2 : 0;
        ctx.fillStyle = ((x + y) / px) % 3 === 0 ? p.wall2 : p.wall;
        ctx.fillRect(x - off, y, px * 4 - 2, px * 2 - 2);
      }
    }
    for (var y2 = horizon; y2 < h; y2 += px * 2) {
      var depth = (y2 - horizon) / (h - horizon);
      var size = px * (2 + Math.floor(depth * 3));
      for (var x2 = -size; x2 < w + size; x2 += size * 2) {
        ctx.fillStyle = ((x2 / size + y2 / (px * 2)) % 2 < 1) ? p.floor : p.floor2;
        ctx.fillRect(x2, y2, size * 2 - 2, px * 2 - 1);
      }
    }
    ctx.fillStyle = p.wall2; ctx.fillRect(0, horizon - 4, w, 6);
    ctx.fillStyle = p.moss;
    for (var i = 0; i < 14; i++) {
      var mx = (i * 97 + floor * 31) % w, my = horizon + 10 + ((i * 53) % Math.max(10, h - horizon - 20));
      ctx.fillRect(mx, my, px, px / 2);
      ctx.fillRect(mx + px, my - px / 2, px / 2, px / 2);
    }
    [0.12, 0.88].forEach(function (fx) {
      var tx = Math.floor(w * fx);
      ctx.fillStyle = "#5a3a22"; ctx.fillRect(tx, horizon * 0.35, 6, 26);
      ctx.fillStyle = "#f2c14e"; ctx.fillRect(tx - 3, horizon * 0.35 - 12, 12, 12);
      ctx.fillStyle = "#fff0a0"; ctx.fillRect(tx, horizon * 0.35 - 9, 6, 6);
    });
  }

  function stagesHtml(stages) {
    var out = "";
    [["atk", "攻"], ["def", "防"], ["spd", "速"]].forEach(function (pair) {
      var v = stages[pair[0]] || 0;
      if (v) out += '<span class="stage-pill ' + (v > 0 ? "up" : "down") + '">' + pair[1] + (v > 0 ? "+" : "") + v + "</span>";
    });
    return out;
  }
  function statusHtml(mon, extra) {
    var out = "";
    if (mon.status) out += '<span class="status-pill ' + mon.status + '">' + statusName(mon.status) + "</span>";
    if (extra) out += extra;
    return out;
  }

  function fillHud(el, mon, stages, opts) {
    if (!el || !mon) return;
    opts = opts || {};
    var sp = SPECIES[mon.sid];
    var r = mon.hp / maxHp(mon);
    var namePrefix = opts.boss ? "頭目 " : "";
    var activeMark = opts.active ? "✦ " : "";
    var targetMark = opts.targeted ? "◎ " : "";
    var hiddenMark = (sp.hidden || sp.rarity === "hidden") ? "★ " : "";
    el.classList.toggle("hud-active", !!opts.active);
    el.classList.toggle("hud-target", !!opts.targeted);
    el.classList.toggle("hud-caught", !!opts.caught);
    el.classList.toggle("hud-hidden", !!(sp.hidden || sp.rarity === "hidden"));
    el.innerHTML =
      '<div class="hud-row"><span class="hud-name">' + targetMark + activeMark + hiddenMark + namePrefix + esc(sp.name) + '</span><span class="hud-lv">Lv' + mon.level + "</span></div>" +
      '<div class="hud-tags">' + typeBadgesHtml(mon.sid) +
      (opts.caught ? '<span class="tag tag-caught">已收服</span>' : (enemyGone(mon) && mon.hp <= 0 && opts.doubleEnemy ? '<span class="tag tag-down">倒下</span>' : "")) +
      ((sp.hidden || sp.rarity === "hidden") ? '<span class="tag tag-hidden">★ 隱藏稀有</span>' : "") +
      statusHtml(mon, opts.extraStatus || "") + stagesHtml(stages || { atk: 0, def: 0, spd: 0 }) +
      (opts.boss ? '<span class="tag" style="background:#f2bfae">無法捕捉</span>' :
        (opts.capturable && r < CFG.CAPTURE_HP_RATIO ? '<span class="tag" style="background:#ffe08a">可捕捉！</span>' : "")) + "</div>" +
      '<div class="hud-hpbar"><span class="hp-label">HP</span><div class="bar' + hpClass(r) + '"><i style="width:' + (r * 100) + '%"></i></div></div>' +
      (opts.showNum ? '<div class="hud-hpnum">' + mon.hp + " / " + maxHp(mon) + "</div>" : "");
  }
  function updateHuds() {
    if (!battle) return;
    if (battle.double) {
      (battle.enemies || []).forEach(function (e, i) {
        fillHud($("#hud-enemy-" + i), e, (battle.eStagesArr && battle.eStagesArr[i]) || {}, {
          targeted: battle.targetEnemy === i && !enemyGone(e),
          caught: !!e.caught,
          doubleEnemy: true,
          capturable: true,
          boss: false
        });
        var em = $("#enemy-mon-" + i);
        if (em) {
          em.classList.toggle("is-target", battle.targetEnemy === i && !enemyGone(e));
          em.classList.toggle("fainted", enemyGone(e));
          em.classList.toggle("caught", !!e.caught);
        }
      });
      (battle.actives || []).forEach(function (pi, i) {
        var m = state.party[pi];
        var st = (battle.slotStages && battle.slotStages[String(pi)]) || { atk: 0, def: 0, spd: 0 };
        fillHud($("#hud-player-" + i), m, st, {
          active: pi === battle.active,
          showNum: true,
          extraStatus: (pi === battle.active && (battle.protect || battle.shield)) ? '<span class="status-pill protect">防禦中</span>' : ""
        });
        var pm = $("#player-mon-" + i);
        if (pm) {
          pm.classList.toggle("active-actor", pi === battle.active);
          pm.classList.toggle("fainted", !m || m.hp <= 0);
        }
      });
      // hide unused player slot hud if only 1 active
      if ((battle.actives || []).length < 2) {
        var h1 = $("#hud-player-1"); if (h1) h1.innerHTML = "<div class='hud-name'>（空位）</div>";
        var p1 = $("#player-mon-1"); if (p1) p1.classList.add("fainted");
      }
      var wb = $("#wave-banner");
      if (wb) wb.textContent = "雙打・輪到 " + SPECIES[activeMon().sid].name;
      return;
    }
    var e = battle.enemy, esp = SPECIES[e.sid];
    var eh = $("#hud-enemy");
    if (eh) {
      var isBossNow = battle.boss && battle.waveIndex === battle.waves.length - 1;
      fillHud(eh, e, battle.eStages, { boss: isBossNow, capturable: !isBossNow });
    }
    var m = activeMon();
    var ph = $("#hud-player");
    if (ph && m) {
      fillHud(ph, m, battle.pStages, {
        showNum: true,
        extraStatus: battle.protect || battle.shield ? '<span class="status-pill protect">防禦中</span>' : "",
        active: true
      });
      if (battle.focus) {
        ph.innerHTML += '<div class="hud-tags"><span class="tag status-focus">專注 ×' + battle.focus + "</span></div>";
      }
    }
    var wb2 = $("#wave-banner");
    if (wb2 && !battle.double) wb2.textContent = "第 " + (battle.waveIndex + 1) + " / " + battle.waves.length + " 隻";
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
  function say(text, cb) {
    if (view !== "battle") return;
    var bb = $("#battle-bottom");
    if (!$("#msgbox") || !$("#msg-side") || bb.querySelector(".quiz-panel") || bb.querySelector(".cmd-grid") || bb.querySelector(".switch-list") || bb.querySelector(".tactic-list") || bb.querySelector(".item-list")) showMessageBox("");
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

  function canCapture() {
    var e = battle.enemy;
    var isBossNow = battle.boss && battle.waveIndex === battle.waves.length - 1;
    return !isBossNow && e.hp > 0 && e.hp / maxHp(e) < CFG.CAPTURE_HP_RATIO;
  }

  function showCommands() {
    if (!battle || battle.over) return;
    battle.phase = "command";
    battle.action = null;
    battle.tactic = null;
    battle.skillElement = null;
    battle.normalAttack = false;
    battle.forcedSubject = null;
    battle.question = null;
    battle.cutUsed = false;
    battle.hintUsed = false;
    msgCallback = null;
    battle.protect = false;
    var bb = $("#battle-bottom");
    var m = activeMon();
    var fullHp = m.hp >= maxHp(m);
    var healOk = canUseElementSkill(m, HEAL_ELEMENT);
    var capOk = canCapture();
    var capTitle = (battle.boss && battle.waveIndex === battle.waves.length - 1) ? "頭目無法捕捉" : capOk ? "捕捉" : "敵方 HP 低於 " + Math.round(CFG.CAPTURE_HP_RATIO * 100) + "% 才能捕捉";
    bb.innerHTML =
      targetPickerHtml() +
      '<div class="pxbox msgbox" id="msgbox"><span id="msg-text">' + (battle.double ? "【雙打】" : "") + esc(SPECIES[m.sid].name) + " 要做什麼？\n選擇行動後，會出現一題" + D.TIER_NAMES[battle.tier] + "題目。</span></div>" +
      '<div class="cmd-grid v2" id="cmd-grid">' +
      '<button class="btn cmd-attack" data-cmd="attack" id="cmd-attack"><span class="key">1</span>攻擊</button>' +
      '<button class="btn cmd-defend" data-cmd="defend" id="cmd-defend"><span class="key">2</span>防禦</button>' +
      '<button class="btn cmd-heal" data-cmd="heal" id="cmd-heal"' + (!healOk ? ' disabled title="只有水屬性精靈才能使用治療"' : fullHp ? ' disabled title="HP 已滿"' : "") + '><span class="key">3</span>治療' + (healOk ? '<small class="el-subj">（' + elementSubjectLabel(HEAL_ELEMENT) + '）</small>' : '<small class="need-el">（需' + elementName(HEAL_ELEMENT) + '屬・' + subjectShortName(D.ELEMENT_SUBJECT[HEAL_ELEMENT]) + '）</small>') + '</button>' +
      '<button class="btn cmd-tactic" data-cmd="tactic" id="cmd-tactic"><span class="key">4</span>特技</button>' +
      '<button class="btn cmd-item" data-cmd="item" id="cmd-item"><span class="key">5</span>道具</button>' +
      '<button class="btn cmd-catch" data-cmd="capture" id="cmd-capture"' + (capOk ? "" : " disabled") + ' title="' + capTitle + '"><span class="key">6</span>捕捉</button>' +
      '<button class="btn cmd-switch" data-cmd="switch" id="cmd-switch"><span class="key">7</span>換夥伴</button>' +
      '<button class="btn cmd-flee" data-cmd="flee" id="cmd-flee" title="逃跑：退回原本的階梯，不會推進進度（和戰敗一樣）"><span class="key">8</span>🏃 逃跑</button>' +
      "</div>";
    bindTargetPicker();
    $all("[data-cmd]").forEach(function (b) {
      b.onclick = function () {
        var cmd = b.getAttribute("data-cmd");
        window.SFX.play("select");
        if (cmd === "switch") { openSwitch(false); return; }
        if (cmd === "flee") { confirmFlee(); return; }
        if (cmd === "tactic") { openTactics(); return; }
        if (cmd === "item") { openBattleItems(); return; }
        if (cmd === "attack") { openAttackSkills(); return; }
        if (cmd === "heal" && !canUseElementSkill(activeMon(), HEAL_ELEMENT)) {
          toast("只有" + elementName(HEAL_ELEMENT) + "屬性的精靈才能使用治療！");
          return;
        }
        startQuestion(cmd);
      };
    });
    save();
  }

  var ACTION_NAMES = { attack: "攻擊", defend: "防禦", heal: "治療", capture: "捕捉", tactic: "特技" };

  /* ===== v3.3 屬性特殊技能：只有種族屬性相符的精靈才能使用 ===== */
  var HEAL_ELEMENT = "water"; // 治療是水屬性特殊技能
  var ELEMENT_SKILLS = [
    { element: "thunder", name: "雷電衝擊" },
    { element: "water",   name: "水之波動" },
    { element: "wind",    name: "旋風斬" },
    { element: "grass",   name: "葉刃飛舞" },
    { element: "earth",   name: "大地投石" }
  ];
  var TACTIC_ELEMENT = { para: "thunder", poison: "grass" }; // 有明確屬性的特技
  function canUseElementSkill(mon, el) {
    if (!el) return true;
    return typesOf(mon).indexOf(el) >= 0;
  }
  function skillElementFor(mon, chosen) {
    var types = typesOf(mon);
    if (chosen && types.indexOf(chosen) >= 0) return chosen;
    return types[0];
  }
  function subjectShortName(subjectKey) {
    return subjectKey === "science" ? "自然" : (SUBJECTS[subjectKey] ? SUBJECTS[subjectKey].name : subjectKey);
  }
  function elementSubjectLabel(el) {
    var sj = D.ELEMENT_SUBJECT[el];
    return elementName(el) + "・" + subjectShortName(sj);
  }
  function elementSubjectMapLine() {
    return ["thunder", "water", "wind", "grass", "earth"].map(function (el) {
      return elementName(el) + "＝" + subjectShortName(D.ELEMENT_SUBJECT[el]);
    }).join("｜");
  }
  function openAttackSkills() {
    battle.phase = "skill";
    var m = activeMon();
    var types = typesOf(m);
    var bb = $("#battle-bottom");
    bb.innerHTML = '<div class="pxbox msgbox"><b>' + esc(SPECIES[m.sid].name) + '</b> 選擇特殊技能（屬性：' +
      types.map(elementName).join("／") + '）<br><span style="font-size:13px">使用對應屬性特殊技能時，只會出該屬性對應科目的題目；「普通攻擊」則會從五科隨機出題。</span><br><span class="el-subj-map">' + elementSubjectMapLine() + '</span></div>' +
      '<div class="skill-list" id="skill-list"></div>';
    var list = $("#skill-list");
    var nb = document.createElement("button");
    nb.className = "btn skill-btn skill-normal";
    nb.id = "skill-normal";
    nb.innerHTML = "<b>普通攻擊</b>（無屬性）<br><small>五科隨機出題</small>";
    nb.onclick = function () {
      window.SFX.play("select");
      battle.skillElement = null;
      battle.normalAttack = true;
      battle.forcedSubject = null;
      startQuestion("attack");
    };
    list.appendChild(nb);
    ELEMENT_SKILLS.forEach(function (sk) {
      var ok = canUseElementSkill(m, sk.element);
      var b = document.createElement("button");
      b.className = "btn skill-btn";
      b.id = "skill-" + sk.element;
      b.setAttribute("data-element", sk.element);
      b.disabled = !ok;
      b.innerHTML = "<b>" + esc(sk.name) + "</b><br><span class=\"el-subj\">（" + elementSubjectLabel(sk.element) + "）</span>" + (ok ? "" : "<small class=\"need-el\">（需" + elementName(sk.element) + "屬）</small>");
      b.onclick = function () {
        if (!canUseElementSkill(activeMon(), sk.element)) { toast("只有" + elementName(sk.element) + "屬性的精靈才能使出「" + sk.name + "」！"); return; }
        window.SFX.play("select");
        battle.skillElement = sk.element;
        battle.normalAttack = false;
        startQuestion("attack");
      };
      list.appendChild(b);
    });
    var back = document.createElement("button");
    back.className = "btn"; back.textContent = "返回";
    back.onclick = function () { window.SFX.play("cursor"); showCommands(); };
    back.classList.add("skill-back");
    $("#battle-bottom").appendChild(back);
  }

  function openTactics() {
    battle.phase = "tactic";
    var bb = $("#battle-bottom");
    bb.innerHTML = '<div class="pxbox msgbox"><b>選擇特技／戰術</b>（答對題目後發動）</div><div class="tactic-list" id="tactic-list"></div>';
    var list = $("#tactic-list");
    D.TACTICS.forEach(function (t) {
      var b = document.createElement("button");
      b.className = "btn";
      var tEl = TACTIC_ELEMENT[t.id];
      var tOk = canUseElementSkill(activeMon(), tEl);
      b.disabled = !tOk;
      b.id = "tactic-" + t.id;
      b.innerHTML = "<b>" + esc(t.name) + "</b>（優先度 " + (t.priority > 0 ? "+" : "") + t.priority + "）" +
        (tEl ? "<span class=\"el-subj\">（" + elementSubjectLabel(tEl) + "）</span>" : "") + (tOk ? "" : "<small class='need-el'>（需" + elementName(tEl) + "屬）</small>") +
        "<br><span style='font-size:13px'>" + esc(t.desc) + "</span>";
      b.onclick = function () {
        if (!canUseElementSkill(activeMon(), TACTIC_ELEMENT[t.id])) { toast("只有" + elementName(TACTIC_ELEMENT[t.id]) + "屬性的精靈才能使用「" + t.name + "」！"); return; }
        window.SFX.play("select");
        battle.tactic = t.id;
        startQuestion("tactic");
      };
      list.appendChild(b);
    });
    var back = document.createElement("button");
    back.className = "btn"; back.textContent = "返回";
    back.onclick = function () { window.SFX.play("cursor"); showCommands(); };
    list.appendChild(back);
  }

  function openBattleItems() {
    battle.phase = "item";
    var bb = $("#battle-bottom");
    bb.innerHTML = '<div class="pxbox msgbox"><b>使用道具</b>（藥水／解藥免答題；球類用於捕捉）</div><div class="item-list" id="item-list"></div>';
    var list = $("#item-list");
    function addItem(id, label, fn, disabled) {
      var n = state.bag[id] || 0;
      var b = document.createElement("button");
      b.className = "btn";
      b.disabled = !!disabled || n <= 0;
      b.innerHTML = label + "（剩 " + n + "）";
      b.onclick = function () { window.SFX.play("select"); fn(); };
      list.appendChild(b);
    }
    addItem("potion", "回復藥水（回復 " + Math.round((CFG.POTION_HEAL_RATIO || 0.5) * 100) + "% HP）", function () {
      var m = activeMon();
      if (m.hp >= maxHp(m)) { toast("HP 已滿"); return; }
      state.bag.potion--;
      var heal = Math.max(1, Math.round(maxHp(m) * (CFG.POTION_HEAL_RATIO || 0.5)));
      m.hp = Math.min(maxHp(m), m.hp + heal);
      window.SFX.play("heal"); updateHuds();
      say(SPECIES[m.sid].name + " 回復了 " + heal + " 點 HP！", function () { enemyTurn(); });
    }, activeMon().hp >= maxHp(activeMon()));
    addItem("fullcure", "萬能解藥（解除異常）", function () {
      var m = activeMon();
      if (!m.status) { toast("沒有異常狀態"); return; }
      state.bag.fullcure--;
      m.status = null; m.sleepTurns = 0;
      window.SFX.play("heal"); updateHuds();
      say(SPECIES[m.sid].name + " 的異常狀態解除了！", function () { enemyTurn(); });
    }, !activeMon().status);
    if (canCapture()) {
      addItem("ball_poke", "精靈球（捕捉 ×1.0）", function () { useBall("poke"); });
      addItem("ball_great", "超級球（捕捉 ×1.5）", function () { useBall("great"); });
      addItem("ball_ultra", "高級球（捕捉 ×2.2）", function () { useBall("ultra"); });
    }
    var back = document.createElement("button");
    back.className = "btn"; back.textContent = "返回";
    back.onclick = function () { window.SFX.play("cursor"); showCommands(); };
    list.appendChild(back);
  }

  function catchChancePercent(ballKey) {
    var e = battle.enemy;
    var hpMax = maxHp(e);
    var hpRatio = e.hp / hpMax;
    // 簡化捕捉率：基礎依 HP，狀態與球種加乘
    var base = clamp(1 - hpRatio, 0.05, 0.95);
    var statusMult = 1;
    if (e.status && CFG.STATUS_CATCH_MULT[e.status]) statusMult = CFG.STATUS_CATCH_MULT[e.status];
    var ballMult = CFG.BALL_MULT[ballKey] || 1;
    var relicMult = hasRelic("catch_glove") ? 1.2 : 1;
    var spMult = 1;
    var spE = SPECIES[e.sid];
    if (spE && typeof spE.catchMult === "number") spMult = spE.catchMult;
    else if (spE && (spE.hidden || spE.rarity === "hidden")) spMult = 0.30;
    return clamp(base * statusMult * ballMult * relicMult * spMult * 0.85, 0.03, 0.95);
  }

  function useBall(ballKey) {
    var bagKey = "ball_" + ballKey;
    // 防卡關：沒球送 1 顆基本球
    if ((state.bag.ball_poke || 0) + (state.bag.ball_great || 0) + (state.bag.ball_ultra || 0) <= 0) {
      state.bag.ball_poke = 1;
    }
    if ((state.bag[bagKey] || 0) <= 0) { toast("沒有這種球了"); return; }
    var chance = catchChancePercent(ballKey);
    var bb = $("#battle-bottom");
    bb.innerHTML = '<div class="pxbox msgbox"><b>確認捕捉</b><div class="catch-chance">預估成功率約 ' + Math.round(chance * 100) +
      "%（HP、異常狀態、球種都會影響）</div></div>" +
      '<div class="item-list">' +
      '<button class="btn btn-primary" id="ball-yes">投出！</button>' +
      '<button class="btn" id="ball-no">取消</button></div>';
    $("#ball-yes").onclick = function () {
      state.bag[bagKey]--;
      // 仍保證至少能有基本球路徑：若全空，下次會自動補
      startQuestion("capture");
      battle.ballKey = ballKey;
      battle.precomputedCatch = chance;
      // actually capture should still require quiz in original design - keep quiz
      // Wait - we already started question above wrongly. Fix: set action and render quiz
    };
    // Fix flow: set capture with ball then quiz
    $("#ball-yes").onclick = function () {
      window.SFX.play("select");
      state.bag[bagKey]--;
      battle.ballKey = ballKey;
      battle.precomputedCatch = chance;
      startQuestion("capture");
    };
    $("#ball-no").onclick = function () { openBattleItems(); };
  }

  /* v3.3：屬性特殊技能只出該屬性對應科目的題目；普通攻擊／防禦／捕捉／非屬性特技五科隨機 */
  function forcedSubjectFor(action) {
    if (action === "attack") return battle.skillElement ? (D.ELEMENT_SUBJECT[battle.skillElement] || null) : null;
    if (action === "heal") return D.ELEMENT_SUBJECT[HEAL_ELEMENT] || "chinese";
    if (action === "tactic") {
      var el = TACTIC_ELEMENT[battle.tactic];
      return el ? (D.ELEMENT_SUBJECT[el] || null) : null;
    }
    return null;
  }
  function startQuestion(action) {
    battle.action = action;
    if (action !== "attack") { battle.skillElement = null; battle.normalAttack = false; }
    battle.forcedSubject = forcedSubjectFor(action);
    battle.question = drawQuestion(battle.tier, battle.forcedSubject);
    battle.attempt = 1;
    battle.wrongChoices = [];
    battle.cutUsed = false;
    battle.hintUsed = false;
    renderQuiz();
    save();
  }

  /* ======================= v3.7 婉轉提示＋第三幕起禁用提示 ======================= */
  function hintsLockedForAct() {
    return ((state && state.climbAct) || 1) >= 3;
  }
  function softHintFor(q) {
    if (window.SoftHints && typeof window.SoftHints.forQuestion === "function") return window.SoftHints.forQuestion(q);
    return "先看清楚題目在問什麼，找出關鍵字，再回想學過的相關概念。";
  }

  function renderQuiz() {
    battle.phase = "quiz";
    var q = battle.question;
    var bb = $("#battle-bottom");
    var actLabel = battle.action === "tactic"
      ? ("特技・" + (D.TACTICS.filter(function (t) { return t.id === battle.tactic; })[0] || {}).name)
      : ACTION_NAMES[battle.action];
    var cutN = state.bag.cutcard || 0;
    var hintN = state.bag.hintcard || 0;
    var freeCut = hasRelic("cut_charm") && !battle.cutUsed && !battle._charmCutUsed;
    var autoHint = hasRelic("wise_quill");
    var hintsOff = hintsLockedForAct(); // v3.7：第三幕起不能使用提示
    bb.innerHTML =
      '<div class="quiz-panel" id="quiz-panel">' +
      '<div class="pxbox quiz-q">' +
      '<div class="quiz-meta"><span class="tag" style="background:#2f3a5c;color:#ffd84a">行動：' + esc(actLabel) + "</span>" +
      subjectTag(q.subject) + '<span class="tag tier-' + q.tier + '">' + D.TIER_NAMES[q.tier] + "</span>" + (q.grade ? '<span class="tag grade-tag">小' + ["", "一", "二", "三", "四", "五", "六"][q.grade] + "</span>" : "") + "</div>" +
      '<div class="quiz-text" id="quiz-text">' + esc(q.question) + "</div>" +
      (isPreBossBattle() ? '<div class="preboss-label" id="preboss-label">⚠ ' + PREBOSS_LABEL + "</div>" : "") +
      '<div class="quiz-hint" id="quiz-hint">' + (battle.attempt === 2 ? "再試一次！這次答對的話，效果會減半。" : "選出正確答案（可按鍵盤 1–4）") + "</div>" +
      '<div class="quiz-helpers" id="quiz-helpers">' +
      '<button class="btn btn-small" id="use-cut"' + ((!freeCut && cutN <= 0) || battle.cutUsed || battle.wrongChoices.length >= 2 ? " disabled" : "") + '>' + (freeCut ? "✂ 刪去護符" : ("🪙 刪去卡（剩 " + cutN + "）")) + '</button>' +
      (hintsOff
        ? '<button class="btn btn-small hint-locked" id="use-hint" disabled title="第三幕起不能使用提示">🚫 第三幕起不能使用提示</button>'
        : '<button class="btn btn-small" id="use-hint"' + ((!autoHint && hintN <= 0) || battle.hintUsed ? " disabled" : "") + '>' + (autoHint ? "✒ 智慧羽筆" : ("💡 提示卡（剩 " + hintN + "）")) + '</button>') +
      "</div>" +
      '<div class="hint-box" id="hint-box" hidden></div>' +
      "</div>" +
      '<div class="quiz-options" id="quiz-options"></div>' +
      "</div>";
    var opts = $("#quiz-options");
    q.options.forEach(function (o, i) {
      var b = document.createElement("button");
      var cut = battle.wrongChoices.indexOf(i) >= 0;
      b.className = "btn opt" + (cut ? " wrong cut" : "");
      b.id = "opt-" + i;
      b.setAttribute("data-opt", i);
      b.disabled = cut;
      b.innerHTML = '<span class="letter">' + (i + 1) + "</span><span>" + esc(o) + "</span>";
      b.onclick = function () { answerQuestion(i); };
      opts.appendChild(b);
    });
    $("#use-cut").onclick = function () {
      if (battle.cutUsed) return;
      var usingCharm = hasRelic("cut_charm") && !battle._charmCutUsed;
      if (!usingCharm && (state.bag.cutcard || 0) <= 0) return;
      var wrongs = [0, 1, 2, 3].filter(function (i) { return i !== q.answerIndex && battle.wrongChoices.indexOf(i) < 0; });
      // shuffle and take 2
      for (var i = wrongs.length - 1; i > 0; i--) {
        var j = randInt(i + 1); var t = wrongs[i]; wrongs[i] = wrongs[j]; wrongs[j] = t;
      }
      var remove = wrongs.slice(0, 2);
      remove.forEach(function (i) {
        if (battle.wrongChoices.indexOf(i) < 0) battle.wrongChoices.push(i);
      });
      if (hasRelic("cut_charm") && !battle._charmCutUsed) {
        battle._charmCutUsed = true;
      } else {
        state.bag.cutcard--;
      }
      battle.cutUsed = true;
      window.SFX.play("select");
      save();
      renderQuiz();
      toast("刪去了 2 個錯誤選項！");
    };
    $("#use-hint").onclick = function () {
      if (hintsLockedForAct()) return;
      if (battle.hintUsed) return;
      if (!(hasRelic("wise_quill")) && (state.bag.hintcard || 0) <= 0) return;
      if (!hasRelic("wise_quill")) state.bag.hintcard--;
      battle.hintUsed = true;
      window.SFX.play("select");
      save();
      renderQuiz();
      var box = $("#hint-box");
      // v3.7：婉轉提示（依題型給思考方向，不取用答案解析）
      box.hidden = false;
      box.textContent = "提示：" + softHintFor(q);
    };
    function showHintBox() {
      var box2 = $("#hint-box");
      if (!box2) return;
      box2.hidden = false;
      box2.textContent = "提示：" + softHintFor(q);
    }
    if (hintsOff) {
      // 第三幕／終幕：不顯示任何提示
    } else if (battle.hintUsed) showHintBox();
    else if (hasRelic("wise_quill")) {
      battle.hintUsed = true;
      showHintBox();
    }
  }

  /* ======================= v3.5 魔王前哨：第三幕／終幕頭目前 5 列答錯受額外傷害 ======================= */
  var PREBOSS_LABEL = "魔王前哨：答錯會受到額外傷害";
  var PREBOSS_DAMAGE_RATIO = 0.15;
  function isPreBossRow(act, row) {
    var rows = (window.Climb && window.Climb.ROWS) || 15;
    return (act === 3 || act === 4) && row >= rows - 6 && row <= rows - 2; // 頭目在最後一列（索引 rows-1）
  }
  function battleRowIndex() {
    if (!battle) return -1;
    if (battle.isGrind) return battle.grindRow == null ? -1 : battle.grindRow;
    if (battle.climbNodeId) {
      var n = findClimbNode(battle.climbNodeId);
      return n ? (n.row || 0) : -1;
    }
    return -1;
  }
  function isPreBossBattle() {
    if (!battle || !state) return false;
    if (battle.boss || battle.climbType === "boss") return false;
    return isPreBossRow(state.climbAct || 1, battleRowIndex());
  }
  /** 答錯時的額外傷害：出戰精靈最大 HP 的 15%（至少 1）。回傳 {dmg, fainted} 或 null */
  function applyPreBossPenalty() {
    if (!isPreBossBattle()) return null;
    var m = activeMon();
    if (!m || m.hp <= 0) return null;
    var dmg = Math.max(1, Math.round(maxHp(m) * PREBOSS_DAMAGE_RATIO));
    m.hp = Math.max(0, m.hp - dmg);
    var note = "";
    if (m.hp <= 0 && hasRelic("second_wind") && !battle.secondWindUsed) {
      m.hp = 1; battle.secondWindUsed = true;
      note = "（再起之證發動，以 1 HP 撐住）";
    }
    updateHuds();
    toast("⚠ 魔王前哨：答錯了！" + SPECIES[m.sid].name + " 受到 " + dmg + " 點額外傷害！" + note);
    return { dmg: dmg, fainted: m.hp <= 0 };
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
      if (!half) battle.firstTryBonus += CFG.GOLD_FIRST_TRY_BONUS;
      battle.phase = "resolving";
      $all(".opt").forEach(function (b) { b.disabled = true; });
      recordCorrect(q.subject);
      setTimeout(function () { resolveAction(half); }, 450);
    } else if (battle.attempt === 1) {
      window.SFX.play("wrong");
      // v3.8.9：第一次答錯即斷連擊（之後第二次答對由 1 重新計）
      battle.critStreak = 0;
      battle.attempt = 2;
      battle.wrongChoices.push(i);
      battle.stats.wrong++;
      var pen1 = applyPreBossPenalty();
      if (pen1 && pen1.fainted) {
        battle.phase = "resolving";
        $all(".opt").forEach(function (b) { b.disabled = true; });
        save();
        setTimeout(function () { if (battle && !battle.over) afterFaint(); }, 900);
        return;
      }
      renderQuiz();
      save();
    } else {
      window.SFX.play("wrong");
      battle.wrongChoices.push(i);
      battle.stats.wrong++;
      recordWrong(q);
      var btn2 = $("#opt-" + i);
      if (btn2) btn2.classList.add("wrong");
      battle.phase = "resolving";
      $all(".opt").forEach(function (b) { b.disabled = true; });
      var pen2 = applyPreBossPenalty();
      setTimeout(function () {
        if (!battle || battle.over) return;
        if (pen2 && pen2.fainted) { afterFaint(); return; }
        showExplain(ACTION_NAMES[battle.action] + "失敗！");
      }, pen2 ? 900 : 400);
    }
  }

  function recordCorrect(subject) {
    battle.stats.correct++;
    battle.critStreak = (battle.critStreak || 0) + 1;
    var critChance = Math.min(0.85, 0.12 + battle.critStreak * 0.15);
    battle._critChance = critChance;
    battle._critPending = Math.random() < critChance;
    battle._critStreakAtRoll = battle.critStreak;
    if (battle._critPending) battle.stats.crits = (battle.stats.crits || 0) + 1;
    if (battle.critStreak > (battle.stats.maxStreak || 0)) battle.stats.maxStreak = battle.critStreak;
    var add = 1 + (hasRelic("evo_catalyst") ? 1 : 0);
    state.subjectCorrect[subject] = (state.subjectCorrect[subject] || 0) + add;
    // subject badges
    if (battle && !battle.subjectProc) battle.subjectProc = {};
    if (subject === "math" && hasRelic("math_badge")) battle._dmgBonus = (battle._dmgBonus || 0) + 0.15;
    if (subject === "english" && hasRelic("eng_badge") && !battle.subjectProc.eng) {
      battle.pStages.spd = clamp((battle.pStages.spd || 0) + 1, -6, 6);
      battle.subjectProc.eng = true;
    }
    if (subject === "science" && hasRelic("sci_badge") && !battle.subjectProc.sci) {
      battle.pStages.def = clamp((battle.pStages.def || 0) + 1, -6, 6);
      battle.subjectProc.sci = true;
    }
    if (subject === "social" && hasRelic("soc_badge")) battle._socGuard = true;
    checkEvolutions();
  }
  function recordWrong(q) {
    // v3.8.9：學識試煉在營地答錯時不在戰鬥中（battle 為 null），不可寫戰鬥用連擊紀錄
    if (battle) {
      battle.critStreak = 0;
      battle._critPending = false;
    }
    var exists = state.wrongNotes.some(function (n) { return n.id === q.id; });
    if (!exists) {
      state.wrongNotes.push({
        id: q.id, subject: q.subject, tier: q.tier, question: q.question,
        options: q.options.slice(), answerIndex: q.answerIndex, explanation: q.explanation,
        floor: battle ? battle.floor : climbNoteFloor()
      });
    }
  }
  function climbNoteFloor() {
    var n = state && state.climbNode ? findClimbNode(state.climbNode) : null;
    return ((state && state.climbAct) || 1) * 100 + (n ? n.row + 1 : 0);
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

  /* ---------- 優先度與行動結算 ---------- */
  function playerPriority() {
    if (battle.action === "tactic") {
      var t = D.TACTICS.filter(function (x) { return x.id === battle.tactic; })[0];
      return t ? t.priority : 0;
    }
    return 0;
  }

  function resolveAction(half) {
    var factor = half ? (hasRelic("scholar_glasses") ? 0.7 : CFG.SECOND_TRY_FACTOR) : 1;
    var q = battle.question;
    var subj = SUBJECTS[q.subject];
    showMessageBox("");
    var prefix = half ? "第二次答對了！效果減半。" : "答對了！";

    if (battle.double) {
      syncDoubleTarget();
      queuePlayerPending(factor, prefix, subj);
      battle.commandsDone = (battle.commandsDone || 0) + 1;
      var need = (battle.commandQueue || []).length;
      if (battle.commandsDone < need) {
        setBattleActive(battle.commandQueue[battle.commandsDone]);
        remountDoubleSprites();
        say(prefix + "接著輪到 " + SPECIES[activeMon().sid].name + "！", function () { showCommands(); });
        return;
      }
      enqueueEnemyIntents();
      say(prefix + "雙方同時行動！", function () { resolvePendingQueue(); });
      return;
    }

    // 先制：玩家優先度 > 0 時先結算玩家行動，再敵方
    var pPri = playerPriority();
    if (pPri > 0) {
      runPlayerAction(factor, prefix, subj, function () {
        if (!battle || battle.over) return;
        if (battle.enemy.hp <= 0) { onEnemyDefeated(); return; }
        enemyTurn();
      });
    } else {
      // 比速度：玩家快則先手，否則敵方可能先手（對攻擊／特技）
      var m = activeMon(), e = battle.enemy;
      var pSpd = battleSpd(m, battle.pStages);
      var eSpd = battleSpd(e, battle.eStages);
      var playerFirst = pSpd > eSpd || (pSpd === eSpd && Math.random() < 0.5);
      if (battle.action === "defend" || battle.action === "heal" || battle.action === "capture") {
        playerFirst = true; // 這些行動視為準備動作，先結算
      }
      if (playerFirst) {
        var orderMsg = pSpd > eSpd ? "速度較快，搶先行動！" : "";
        runPlayerAction(factor, prefix + (orderMsg ? orderMsg : ""), subj, function () {
          if (!battle || battle.over) return;
          if (battle.enemy.hp <= 0) { onEnemyDefeated(); return; }
          enemyTurn();
        });
      } else {
        say(prefix + "但是對手速度較快，搶先行動！", function () {
          enemyTurnThenPlayer(factor, prefix, subj);
        });
      }
    }
  }

  function enemyTurnThenPlayer(factor, prefix, subj) {
    // 敵方先打，若玩家沒倒再做玩家行動
    doEnemyAttack(function () {
      if (!battle || battle.over) return;
      if (activeMon().hp <= 0) { afterFaint(); return; }
      runPlayerAction(factor, "", subj, function () {
        if (!battle || battle.over) return;
        if (battle.enemy.hp <= 0) { onEnemyDefeated(); return; }
        // 敵方已出手過，進指令
        endOfTurnEffects(function () { showCommands(); });
      });
    }, true); // skipEndTurn - we'll handle after player
  }

  function runPlayerAction(factor, prefix, subj, then) {
    if (battle.action === "attack") doAttack(factor, prefix, subj, then);
    else if (battle.action === "defend") doDefend(factor < 1, prefix, then);
    else if (battle.action === "heal") {
      if (!canUseElementSkill(activeMon(), HEAL_ELEMENT)) {
        say(SPECIES[activeMon().sid].name + " 不是" + elementName(HEAL_ELEMENT) + "屬性，無法使用治療！", function () { showCommands(); });
        return;
      }
      doHeal(factor, prefix, battle.question.subject, then);
    }
    else if (battle.action === "capture") doCapture(factor < 1, prefix, then);
    else if (battle.action === "tactic") doTactic(factor, prefix, subj, then);
    else then();
  }

  function doAttack(factor, prefix, subj, then) {
    then = then || function () { showEvolutionThen(function () { enemyTurn(); }); };
    var m = activeMon(), e = battle.enemy;
    var normal = !!battle.normalAttack || !battle.skillElement;
    var attEl = normal ? null : skillElementFor(m, battle.skillElement);
    var defTypes = typesOf(e);
    var ef = normal ? { mult: 1, label: "" } : effectiveness(attEl, defTypes);
    var stab = normal ? false : hasSTAB(m, attEl);
    var focusBonus = 1 + battle.focus * CFG.FOCUS_DAMAGE_BONUS;
    battle.focus = 0;
    var dmg = (battleAtk(m, battle.pStages) * 1.6 + 4 - battleDef(e, battle.eStages) * 0.4) * (CFG.DAMAGE_SCALE || 1)
      * ef.mult * factor * focusBonus * (stab ? CFG.STAB_MULT : 1) * masteryBonusMult() * rand(CFG.DAMAGE_RANDOM_MIN, CFG.DAMAGE_RANDOM_MAX);
    if (battle._dmgBonus) dmg *= (1 + battle._dmgBonus);
    battle._dmgBonus = 0;
    var isCrit = !!battle._critPending;
    var critRatePct = Math.round((battle._critChance || 0.12) * 100);
    var critStreakNow = battle._critStreakAtRoll || battle.critStreak || 0;
    battle._critPending = false;
    if (isCrit) dmg *= 2;
    dmg = Math.max(1, Math.round(dmg));
    e.hp = Math.max(0, e.hp - dmg);
    var moveName = normal ? "普通攻擊" : { thunder: "雷電衝擊", water: "水之波動", wind: "旋風斬", grass: "葉刃飛舞", earth: "大地投石" }[attEl];
    var badges = (isCrit ? '<span class="log-badge crit-hit">⚡ 暴擊×2！</span>' : "") +
      (stab ? '<span class="log-badge">本系加成！</span>' : "") +
      (ef.label ? '<span class="log-badge">' + ef.label + "</span>" : "");
    window.SFX.play("attack");
    say(prefix + SPECIES[m.sid].name + " 使出" + moveName + "！" + badges.replace(/<[^>]+>/g, " "), function () {
      animateAttack(attEl || "normal", "enemy", ef.mult > 1 || isCrit).then(function () {
        updateHuds();
        var critNote = isCrit ? " ⚡ 暴擊！(連擊 " + critStreakNow + "，暴擊率 " + critRatePct + "%)" : "";
        say("造成 " + dmg + " 點傷害！" + critNote + (stab ? " 本系加成！" : "") + (ef.label ? " " + ef.label : ""), function () {
          if (e.hp <= 0) { onEnemyDefeated(); return; }
          showEvolutionThen(then);
        });
      });
    });
  }

  function doDefend(half, prefix, then) {
    then = then || function () { showEvolutionThen(function () { enemyTurn(); }); };
    battle.shield = half ? 1 - CFG.DEFEND_REDUCTION_HALF : 1 - CFG.DEFEND_REDUCTION;
    battle.focus = Math.min(3, battle.focus + CFG.DEFEND_FOCUS_GAIN + (hasRelic("focus_band") ? 1 : 0));
    battle.pStages.def = clamp((battle.pStages.def || 0) + 1, -6, 6);
    window.SFX.play("shield");
    shieldFx();
    updateHuds();
    say(prefix + SPECIES[activeMon().sid].name + " 舉起護盾！防禦階級＋1！" +
      (half ? "這回合受到的傷害減少 25%。" : "這回合受到的傷害減少一半。"), function () {
      showEvolutionThen(then);
    });
  }

  function doHeal(factor, prefix, subject, then) {
    then = then || function () { showEvolutionThen(function () { enemyTurn(); }); };
    var m = activeMon();
    var ratio = CFG.HEAL_RATIO + (subject === "chinese" ? CFG.WATER_HEAL_BONUS : 0) + ((subject === "chinese" && hasRelic("chi_badge")) ? (CFG.CHI_BADGE_HEAL_BONUS != null ? CFG.CHI_BADGE_HEAL_BONUS : 0.15) : 0);
    var amount = Math.max(1, Math.round(maxHp(m) * ratio * factor));
    var before = m.hp;
    m.hp = Math.min(maxHp(m), m.hp + amount);
    var healed = m.hp - before;
    window.SFX.play("heal");
    sparkleFx("player", "#8ff0c0");
    setTimeout(updateHuds, 300);
    say(prefix + SPECIES[m.sid].name + " 回復了 " + healed + " 點 HP！" +
      (subject === "chinese" ? "（國語水屬性加成）" : ""), function () {
      showEvolutionThen(then);
    });
  }

  function doCapture(half, prefix, then) {
    then = then || function () { showEvolutionThen(function () { enemyTurn(); }); };
    var ballKey = battle.ballKey || "poke";
    var chance = battle.precomputedCatch != null ? battle.precomputedCatch : catchChancePercent(ballKey);
    if (half) chance *= CFG.SECOND_TRY_CAPTURE_RATE;
    var success = Math.random() < chance;
    window.SFX.play("capture");
    captureFx().then(function () {
      if (success) {
        window.SFX.play("caught");
        var e = battle.enemy;
        var em0 = $("#enemy-mon"); if (em0) em0.classList.add("fainted");
        var caughtSp = SPECIES[e.sid];
        var catchSid = e.sid;
        var catchLevel = e.level;
        var hiddenReset = false;
        if (caughtSp && (caughtSp.hidden || caughtSp.rarity === "hidden")) {
          catchSid = caughtSp.baseStageId || e.sid.replace(/\d+$/, "1");
          catchLevel = 1;
          hiddenReset = true;
          state.dexSeen[e.sid] = true;
          state.dexCaught[e.sid] = true;
          state.dexSeen[catchSid] = true;
        }
        var mon = makeMon(catchSid, catchLevel);
        mon.iv = e.iv ? deepClone(e.iv) : mon.iv;
        mon.nature = e.nature || mon.nature;
        mon.exp = 0;
        mon.hp = maxHp(mon);
        if (!hiddenReset) mon.hp = Math.max(1, Math.min(maxHp(mon), e.hp || 1));
        var where = addCaught(mon);
        checkEvolutions();
        // 捕捉成功：視為這隻被收服，移出波次勝利條件——直接清關該波並視同擊敗
        var gold = calcMonsterGold(e);
        state.gold += gold;
        battle.goldEarned += gold;
        battle.over = true;
        var msg = (half ? "險勝收服！" : "收服成功！") + SPECIES[e.sid].name + " 成為你的夥伴了！（🪙 +" + gold + "）" +
          (where === "box" ? "隊伍已滿，已送到保管箱。" : "已加入隊伍。");
        if (hiddenReset) {
          msg += "★ 隱藏精靈的力量收斂了——它回到 Lv1・第一階（" + SPECIES[catchSid].name + "），需要重新慢慢養成，練成後會非常強大！";
        }
        if (battle.double && battle.enemies && battle.enemies.length > 1) {
          // v3.8.1 雙打修正：只把被收服的那一隻移出戰場，另一隻仍在就繼續戰鬥
          var cIdx = battle.enemies.indexOf(e);
          if (cIdx < 0) cIdx = battle.targetEnemy || 0;
          e.caught = true;
          e.hp = 0;
          if (!battle.koCounted) battle.koCounted = {};
          battle.koCounted[String(cIdx)] = true;
          var cNode = $("#enemy-mon-" + cIdx);
          if (cNode) { cNode.classList.add("fainted"); cNode.classList.add("caught"); }
          say(msg, function () {
            battle.over = false;
            showEvolutionThen(function () {
              if (!battle || battle.over) return;
              if (aliveEnemies().length === 0) { winBattle(); return; }
              syncDoubleTarget();
              remountDoubleSprites();
              say(SPECIES[e.sid].name + " 被收服了！還有對手！", function () {
                updateHuds();
                if (battle._resolvingPending) { battle._doubleAwait = true; continueDoubleAfterEnemyGone(); return; }
                showCommands();
              });
            });
          });
          return;
        }
        say(msg, function () {
          // 捕捉後跳過剩餘波次？較合理：收服當前這隻後若還有下一隻就繼續
          battle.over = false;
          showEvolutionThen(function () { advanceWaveOrWin(true); });
        });
      } else {
        window.SFX.play("flee");
        say("可惜！" + SPECIES[battle.enemy.sid].name + " 掙脫了！（成功率約 " + Math.round(chance * 100) + "%）", function () {
          showEvolutionThen(then);
        });
      }
    });
  }

  function doTactic(factor, prefix, subj, then) {
    then = then || function () { showEvolutionThen(function () { enemyTurn(); }); };
    var t = D.TACTICS.filter(function (x) { return x.id === battle.tactic; })[0];
    if (!t) { then(); return; }
    var m = activeMon(), e = battle.enemy;
    if (t.priority > 0) {
      say(prefix + "先制出手！使用「" + t.name + "」！", function () { applyTactic(t, factor, subj, then); });
    } else {
      say(prefix + SPECIES[m.sid].name + " 使用「" + t.name + "」！", function () { applyTactic(t, factor, subj, then); });
    }
  }

  function applyTactic(t, factor, subj, then) {
    var m = activeMon(), e = battle.enemy;
    if (!canUseElementSkill(m, TACTIC_ELEMENT[t.id])) {
      say(SPECIES[m.sid].name + " 不是" + elementName(TACTIC_ELEMENT[t.id]) + "屬性，無法使用「" + t.name + "」！", function () { showEvolutionThen(then); });
      return;
    }
    if (t.kind === "attack") {
      var attEl = skillElementFor(m, null); // 先制攻擊使用自己的屬性
      var ef = effectiveness(attEl, typesOf(e));
      var stab = hasSTAB(m, attEl);
      var power = t.power || CFG.QUICK_STRIKE_POWER;
      var dmg = (battleAtk(m, battle.pStages) * 1.6 + 4 - battleDef(e, battle.eStages) * 0.4) * (CFG.DAMAGE_SCALE || 1)
        * ef.mult * factor * power * (stab ? CFG.STAB_MULT : 1) * masteryBonusMult() * rand(CFG.DAMAGE_RANDOM_MIN, CFG.DAMAGE_RANDOM_MAX);
      var qCrit = !!battle._critPending;
      var qCritRate = Math.round((battle._critChance || 0.12) * 100);
      var qStreak = battle._critStreakAtRoll || battle.critStreak || 0;
      battle._critPending = false;
      if (qCrit) dmg *= 2;
      dmg = Math.max(1, Math.round(dmg));
      e.hp = Math.max(0, e.hp - dmg);
      window.SFX.play("attack");
      animateAttack(attEl, "enemy", ef.mult > 1 || qCrit).then(function () {
        updateHuds();
        var qCritNote = qCrit ? " ⚡ 暴擊！(連擊 " + qStreak + "，暴擊率 " + qCritRate + "%)" : "";
        say("先制攻擊造成 " + dmg + " 點傷害！" + qCritNote + (stab ? " 本系加成！" : "") + (ef.label ? " " + ef.label : ""), function () {
          if (e.hp <= 0) { onEnemyDefeated(); return; }
          showEvolutionThen(then);
        });
      });
      return;
    }
    if (t.kind === "guard") {
      battle.shield = 1 - CFG.DEFEND_REDUCTION;
      battle.protect = true;
      battle.pStages.def = clamp((battle.pStages.def || 0) + 1, -6, 6);
      window.SFX.play("shield"); shieldFx(); updateHuds();
      say("快速防禦！防禦階級＋1，本回合減傷！", function () { showEvolutionThen(then); });
      return;
    }
    if (t.kind === "buff") {
      Object.keys(t.stage || {}).forEach(function (k) {
        battle.pStages[k] = clamp((battle.pStages[k] || 0) + t.stage[k], -6, 6);
      });
      updateHuds();
      window.SFX.play("heal");
      say("能力上升了！", function () { showEvolutionThen(then); });
      return;
    }
    if (t.kind === "status") {
      if (e.status) {
        say("對手已經有異常狀態了……", function () { showEvolutionThen(then); });
        return;
      }
      e.status = t.status;
      if (t.status === "sleep") e.sleepTurns = CFG.SLEEP_TURNS_MIN + randInt(CFG.SLEEP_TURNS_MAX - CFG.SLEEP_TURNS_MIN + 1);
      updateHuds();
      window.SFX.play("shield");
      say("對手陷入了「" + statusName(t.status) + "」狀態！", function () { showEvolutionThen(then); });
      return;
    }
    then();
  }

  /* v3.3 金幣經濟：初級怪 1 金幣、普通精靈球 5 金幣 */
  function calcMonsterGold(enemy) {
    var act = state.climbAct || 1;
    var row = 0;
    if (battle.isGrind) row = battle.grindRow || 0;
    else if (battle.climbNodeId) {
      var n = findClimbNode(battle.climbNodeId);
      if (n) row = n.row || 0;
    } else {
      row = Math.max(0, (battle.floor || 1) - 1) % 20;
    }
    var late = row >= 8;
    var g;
    if (act <= 1) g = late ? 2 : 1;
    else if (act === 2) g = late ? 3 : 2;
    else if (act === 3) g = late ? 4 : 3;
    else g = 4;
    var isBoss = SPECIES[enemy.sid].line === "boss" || (battle.boss && battle.waves && battle.waveIndex === battle.waves.length - 1);
    if (isBoss) g = act <= 1 ? 8 : act === 2 ? 10 : 12;
    else if (enemy._elite || enemy._burnElite) g = Math.min(6, g + 3);
    if (typeof hasRelic === "function" && hasRelic("gold_watch")) g = Math.ceil(g * 1.25);
    return Math.max(1, g);
  }

  function onEnemyDefeated() {
    var e = battle.enemy;
    if (battle.double) {
      var eKey = String(battle.targetEnemy);
      if (!battle.koCounted) battle.koCounted = {};
      if (!battle.koCounted[eKey]) {
        battle.koCounted[eKey] = true;
        var gold = calcMonsterGold(e);
        state.gold += gold;
        battle.goldEarned += gold;
        grantEV(activeMon(), SPECIES[e.sid].evYield);
      }
      remountDoubleSprites();
      if (aliveEnemies().length > 0) {
        syncDoubleTarget();
        window.SFX.play("faint");
        (battle.enemies || []).forEach(function (en, i) {
          var node = $("#enemy-mon-" + i);
          if (node && enemyGone(en)) node.classList.add("fainted");
        });
        say(SPECIES[e.sid].name + " 倒下了！還有對手！", function () {
          updateHuds();
          // v3.8.1 雙打修正：以前這裡直接 return，行動佇列永遠不會繼續 → 卡住
          if (battle._resolvingPending) { battle._doubleAwait = true; continueDoubleAfterEnemyGone(); return; }
          showCommands();
        });
        return;
      }
      winBattle();
      return;
    }
    var e = battle.enemy;
    var em = $("#enemy-mon"); if (em) em.classList.add("fainted");
    window.SFX.play("faint");
    var gold = calcMonsterGold(e);
    state.gold += gold;
    battle.goldEarned += gold;
    // EV
    grantEV(activeMon(), SPECIES[e.sid].evYield);
    if (hasRelic("gauntlet_band") && battle.waves.length > 1) {
      var am = activeMon();
      if (am && am.hp > 0) {
        var heal = Math.max(1, Math.round(maxHp(am) * (CFG.GAUNTLET_HEAL_RATIO || 0.10)));
        am.hp = Math.min(maxHp(am), am.hp + heal);
        updateHuds();
      }
    }
    say(SPECIES[e.sid].name + " 被打倒了！🪙 +" + gold, function () {
      showEvolutionThen(function () { advanceWaveOrWin(false); });
    });
  }

  function advanceWaveOrWin(fromCapture) {
    if (battle.waveIndex < battle.waves.length - 1) {
      battle.waveIndex++;
      battle.enemy = battle.waves[battle.waveIndex];
      battle.eStages = { atk: 0, def: 0, spd: 0 };
      battle.shield = 0;
      battle.protect = false;
      var em = $("#enemy-mon");
      if (em) { em.classList.remove("fainted"); mountSprite(em, SPECIES[battle.enemy.sid].sprite, 5); }
      updateHuds();
      var isBossNow = battle.boss && battle.waveIndex === battle.waves.length - 1;
      say("下一隻出現了！第 " + (battle.waveIndex + 1) + " / " + battle.waves.length + " 隻——" +
        (isBossNow ? "頭目 " : "") + SPECIES[battle.enemy.sid].name + "！", function () {
        showCommands();
      });
      save();
      return;
    }
    // 全波次勝利
    var bonus = battle.waves.length > 1 ? CFG.GOLD_GAUNTLET_BONUS * (battle.tier) : 0;
    if (battle.firstTryBonus) {
      var ftb = battle.firstTryBonus;
      if (state.climbBuffs && state.climbBuffs.doubleFirstTryGold) ftb *= 2;
      state.gold += ftb;
      battle.goldEarned += ftb;
    }
    if (bonus) {
      state.gold += bonus;
      battle.goldEarned += bonus;
    }
    winBattle();
  }

  /* ---------- 敵方回合 ---------- */
  function enemyTurn() {
    if (!battle || battle.over) return;
    if (battle.enemy.hp <= 0) { onEnemyDefeated(); return; }
    doEnemyAttack(function () {
      if (!battle || battle.over) return;
      if (activeMon().hp <= 0) afterFaint();
      else endOfTurnEffects(function () { showCommands(); });
    }, false);
  }

  function doEnemyAttack(then, skipStatusDot) {
    var e = battle.enemy, m = activeMon();
    // 睡眠
    if (e.status === "sleep") {
      e.sleepTurns = (e.sleepTurns || 1) - 1;
      if (e.sleepTurns <= 0) {
        e.status = null;
        say(SPECIES[e.sid].name + " 醒過來了！", function () { doEnemyAttack(then, skipStatusDot); });
        return;
      }
      say(SPECIES[e.sid].name + " 正在睡覺……", function () { then(); });
      return;
    }
    // 麻痺
    if (e.status === "para" && Math.random() < CFG.PARA_FULL_CHANCE) {
      say(SPECIES[e.sid].name + " 麻痺了，無法動彈！", function () { then(); });
      return;
    }

    // 偶爾上狀態／降能力（頭目較常）
    var isBossNow = battle.boss && battle.waveIndex === battle.waves.length - 1;
    var statusChance = (isBossNow ? 0.28 : 0.12) * (hasRelic("status_bell") ? 0.5 : 1);
    if (Math.random() < statusChance && !m.status) {
      var st = pick(["burn", "para", "poison", "sleep"]);
      m.status = st;
      if (st === "sleep") m.sleepTurns = CFG.SLEEP_TURNS_MIN + randInt(2);
      updateHuds();
      say(SPECIES[e.sid].name + " 的特技讓 " + SPECIES[m.sid].name + " 陷入「" + statusName(st) + "」！", function () {
        then();
      });
      return;
    }
    if (Math.random() < (isBossNow ? 0.2 : 0.08)) {
      var key = pick(["atk", "def", "spd"]);
      battle.pStages[key] = clamp((battle.pStages[key] || 0) - 1, -6, 6);
      updateHuds();
      var nm = { atk: "攻擊", def: "防禦", spd: "速度" };
      say(SPECIES[e.sid].name + " 削弱了你的" + nm[key] + "！", function () { then(); });
      return;
    }

    // 玩家睡眠則跳過被打？不——敵人仍可打睡眠中的玩家
    if (m.status === "sleep") {
      // 玩家睡中仍會被打
    }

    var attEl = primaryElement(e.sid);
    var ef = effectiveness(attEl, typesOf(m));
    var strong = isBossNow && Math.random() < 0.3;
    var dmg = (battleAtk(e, battle.eStages) * 1.25 + 3 - battleDef(m, battle.pStages) * 0.4) * (CFG.ENEMY_DAMAGE_SCALE || CFG.DAMAGE_SCALE || 1)
      * ef.mult * (strong ? 1.4 : 1) * rand(CFG.DAMAGE_RANDOM_MIN, CFG.DAMAGE_RANDOM_MAX);
    var shielded = battle.shield;
    if (shielded) dmg = dmg * (1 - shielded);
    // v3.8.9：錯題補給的本幕護盾（guardShield = 0.2）以前沒有任何地方讀取，現在真正減傷 20%
    var guardBuff = climbGuardShield();
    if (guardBuff) dmg = dmg * (1 - guardBuff);
    if (battle._socGuard) { dmg *= 0.85; battle._socGuard = false; }
    dmg = Math.max(1, Math.round(dmg));
    m.hp = Math.max(0, m.hp - dmg);
    if (m.hp <= 0 && hasRelic("second_wind") && !battle.secondWindUsed) {
      m.hp = 1;
      battle.secondWindUsed = true;
      toast("再起之證發動！以 1 HP 撐住！");
    }
    battle.shield = 0;
    battle.protect = false;
    say(SPECIES[e.sid].name + (strong ? " 使出強力攻擊！" : " 發動攻擊！"), function () {
      animateAttack(attEl, "player", ef.mult > 1).then(function () {
        updateHuds();
        if (m.hp <= 0) {
          var pm = $("#player-mon"); if (pm) pm.classList.add("fainted");
          window.SFX.play("faint");
        }
        say(SPECIES[m.sid].name + " 受到 " + dmg + " 點傷害！" + (shielded ? "（防禦減傷）" : "") + (guardBuff ? "（補給護盾－" + Math.round(guardBuff * 100) + "%）" : "") + (ef.label ? " " + ef.label : ""), function () {
          updateHuds();
          then();
        });
      });
    });
  }

  function endOfTurnEffects(then) {
    var msgs = [];
    function dot(mon, label, ratio) {
      if (!mon || mon.hp <= 0) return;
      var d = Math.max(1, Math.round(maxHp(mon) * ratio));
      mon.hp = Math.max(0, mon.hp - d);
      msgs.push(SPECIES[mon.sid].name + " 因" + label + "失去了 " + d + " 點 HP！");
    }
    var m = activeMon(), e = battle.enemy;
    if (m.status === "burn") dot(m, "灼傷", CFG.BURN_DOT); // player burn
    if (m.status === "poison") dot(m, "中毒", CFG.POISON_DOT);
    if (e.status === "burn") dot(e, "灼傷", CFG.BURN_DOT * (hasRelic("burn_sigil") ? 1.5 : 1));
    if (e.status === "poison") dot(e, "中毒", CFG.POISON_DOT);
    // 玩家睡眠倒數
    if (m.status === "sleep") {
      m.sleepTurns = (m.sleepTurns || 1) - 1;
      if (m.sleepTurns <= 0) { m.status = null; msgs.push(SPECIES[m.sid].name + " 醒過來了！"); }
    }
    updateHuds();
    if (e.hp <= 0) { onEnemyDefeated(); return; }
    if (m.hp <= 0) { afterFaint(); return; }
    if (!msgs.length) { then(); return; }
    var i = 0;
    function next() {
      if (i >= msgs.length) { then(); return; }
      say(msgs[i++], next);
    }
    next();
  }

  function afterFaint() {
    var alive = state.party.filter(function (x) { return x.hp > 0; });
    say(SPECIES[activeMon().sid].name + " 失去戰鬥能力了！", function () {
      if (!alive.length) { loseBattle(); return; }
      openSwitch(true);
    });
  }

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
        if (battle.double) {
          var slot = (battle.actives || []).indexOf(prev);
          if (slot < 0) slot = 0;
          // 若換上的已在場上另一格，只切換操作中；否則替換目前格
          var already = (battle.actives || []).indexOf(i);
          if (already >= 0) setBattleActive(i);
          else {
            battle.actives[slot] = i;
            setBattleActive(i);
            if (battle.slotStages) battle.slotStages[String(i)] = { atk: 0, def: 0, spd: 0 };
          }
          battle.shield = 0; battle.protect = false;
          remountDoubleSprites();
        } else {
          battle.active = i;
          var pm = $("#player-mon");
          pm.classList.remove("fainted");
          mountSprite(pm, SPECIES[m.sid].sprite, 6, { flip: true });
          battle.shield = 0;
          battle.protect = false;
          battle.pStages = { atk: 0, def: 0, spd: 0 };
          updateHuds();
        }
        showMessageBox("");
        if (forced) {
          say("去吧！" + SPECIES[m.sid].name + "！", function () { showCommands(); });
        } else if (battle.double) {
          say("回來吧！" + SPECIES[state.party[prev].sid].name + "！去吧！" + SPECIES[m.sid].name + "！", function () { beginDoubleCommandRound(); });
        } else {
          say("回來吧！" + SPECIES[state.party[prev].sid].name + "！去吧！" + SPECIES[m.sid].name + "！", function () { enemyTurn(); });
        }
      };
      list.appendChild(b);
    });
    if (!forced) {
      var back = document.createElement("button");
      back.className = "btn"; back.textContent = "返回";
      back.onclick = function () { window.SFX.play("cursor"); showCommands(); };
      list.appendChild(back);
    }
  }

  function winBattle() {
    battle.over = true;
    state.battlesWon++;
    var floor = battle.floor;
    var climbNode = battle.climbNodeId ? findClimbNode(battle.climbNodeId) : null;

    // legacy floor tracking (compat)
    if (!climbNode && !battle.isGrind) {
      if (state.clearedFloors.indexOf(floor) < 0) state.clearedFloors.push(floor);
      if (floor >= state.unlockedFloor && floor < CFG.TOTAL_FLOORS) state.unlockedFloor = floor + 1;
      if (floor === CFG.FINAL_BOSS_FLOOR) state.champion = true;
      if (floor === CFG.HIDDEN_BOSS_FLOOR) state.legend = true;
    }

    // climb rewards
    if (climbNode) {
      if (climbNode.type === "elite" || climbNode.type === "burn_elite") {
        var rng = window.Climb.mulberry32((state.climbSeed || 1) ^ state.battlesWon * 13);
        var rid = window.Climb.randomRelicId(rng, state.relics);
        grantRelic(rid);
      }
      if (climbNode.type === "burn_elite") {
        state.climbKeys = (state.climbKeys || 0) + 1;
        toast("獲得火焰鑰匙！🔥 目前 " + state.climbKeys + " 把");
      }
    }

    // v3.4 經驗值：出戰精靈依打倒的敵人獲得 EXP，累積足夠才升級
    var expReports = [];
    var levelUps = [];
    var defeated = battle.double ? (battle.enemies || []) : (battle.waves || []);
    var totalExp = 0;
    defeated.forEach(function (e) { if (e) totalExp += expFromEnemy(e); });
    if (hasRelic("xp_stone")) totalExp = Math.round(totalExp * ((CFG.EXP && CFG.EXP.XP_STONE_MULT) || 1.45));
    var recipients = [];
    if (battle.double && battle.actives) {
      battle.actives.forEach(function (idx) { if (state.party[idx]) recipients.push(state.party[idx]); });
    } else {
      recipients.push(activeMon());
    }
    recipients.forEach(function (mon) {
      if (!mon || mon.level >= maxLevel()) return;
      var info = gainExp(mon, totalExp);
      if (info) {
        expReports.push(info);
        if (info.gained > 0) levelUps.push(info);
      }
    });
    if (levelUps.length) checkEvolutions();
    window.SFX.play("win");
    save();
    var lbReport = null;
    if (window.AnnualLeaderboard && state) {
      var lbClass = "default";
      try { lbClass = localStorage.getItem("sq_class_code") || "4A"; } catch (e) {}
      var defeatedList = battle.double ? (battle.enemies || []) : (battle.waves || []);
      var actClearedNum = (climbNode && climbNode.type === "boss") ? state.climbAct : 0;
      lbReport = window.AnnualLeaderboard.recordBattleForSeason({
        act: state.climbAct || 1,
        row: climbNode ? climbNode.row : (battle.grindRow || 0),
        nodeId: battle.climbNodeId || null,
        isGrind: !!battle.isGrind,
        isBoss: !!(climbNode && climbNode.type === "boss"),
        defeated: defeatedList,
        correct: (battle.stats && battle.stats.correct) || 0,
        maxStreak: (battle.stats && battle.stats.maxStreak) || 0,
        actCleared: actClearedNum
      });
      window.AnnualLeaderboard.submitScore({
        classCode: lbClass,
        playerName: state.trainerName,
        score: lbReport.seasonScore,
        wins: lbReport.uniqueWins,
        maxStreak: (battle.stats && battle.stats.maxStreak) || 0
      });
    }
    var title = "戰鬥勝利！";
    if (climbNode && climbNode.type === "boss") {
      if (state.climbAct === 4) title = "👑 全科大師・傳說誕生！";
      else if (state.climbAct === 3) title = "征服第三幕！";
      else title = "本幕頭目打倒！";
    } else if (floor === CFG.HIDDEN_BOSS_FLOOR) title = "👑 全科大師・傳說誕生！";
    else if (battle.boss && floor === CFG.FINAL_BOSS_FLOOR) title = "征服地下城！";

    var ov = document.createElement("div");
    ov.className = "overlay-full";
    ov.id = "win-overlay";
    ov.innerHTML = '<div class="result-scroll" id="result-scroll">' + "<h2>" + title + "</h2>" +
      '<div id="win-sprite"></div>' +
      '<div class="result-stats">打倒 ' + (battle.double ? (battle.enemies || battle.waves).length : battle.waves.length) + " 隻　答對 " + battle.stats.correct + " 題　答錯 " + battle.stats.wrong +
      " 題<br>本場金幣 🪙 +" + battle.goldEarned + "（持有 " + state.gold + "）" +
      (climbNode && climbNode.type === "burn_elite" ? "<br>🔥 火焰鑰匙 +1" : "") +
      (lbReport ? "<br>🏆 年度積分 +" + lbReport.gained + "（累計 " + lbReport.seasonScore + "）" + (lbReport.skippedGrindKills ? "・重複刷怪不計分 " + lbReport.skippedGrindKills + " 隻" : "") : "") +
      (expReports.length ? "<br><br><b>經驗值</b>" + (hasRelic("xp_stone") ? "（雙倍經驗石 ＋45%）" : "") + "<br>" + expReports.map(function (lu) {
        var line = esc(SPECIES[lu.mon.sid].name) + " 獲得 EXP ＋" + lu.amount;
        if (lu.gained > 0) {
          line += "<br><b style='color:#b8740a'>升級！Lv" + lu.startLevel + " → Lv" + lu.mon.level + "</b>" +
            (lu.gained > 1 ? "（升 " + lu.gained + " 級）" : "") + "<br>" +
            '<span style="color:#2f7d3a;font-weight:900">' + esc(lu.deltaText) + "</span><br>" +
            "<span style='font-size:12px'>系列特長：" + esc(lu.lineageName) + "　性格：" + esc(lu.natureName) + "（" + esc(lu.natureHint) + "）</span>";
        }
        line += "<br>" + (lu.mon.level >= maxLevel() ? "已達最高等級" : "距離升級還差 " + lu.remain);
        return line;
      }).join("<br>") : "") +
      "</div>" +
      evoSummaryHtml() +
      '</div>' +
      '<div class="result-btns">' +
      '<button class="btn btn-primary" id="result-ok">' + (battle.isGrind ? "回到營地" : "繼續前進") + "</button>" +
      (canGrindAgain(climbNode) ? '<button class="btn" id="result-grind">🔁 同層再刷一場</button>' : "") +
      "</div>";
    screenEl.appendChild(ov);
    $("#win-sprite").appendChild(spriteEl(SPECIES[activeMon().sid].sprite, 5));
    $("#result-ok").onclick = function () {
      window.SFX.play("select");
      var node = climbNode;
      battle = null;
      if (node) {
        completeClimbNode(node, {
          message: node.type === "boss"
            ? (state.climbAct === 4 ? "你征服了終幕！" : ("第 " + state.climbAct + " 幕通關！可進入下一幕。"))
            : null
        });
      } else {
        selectedFloor = Math.min(CFG.TOTAL_FLOORS, state.unlockedFloor);
        renderHub();
      }
    };
    $("#result-ok").focus();
    if ($("#result-grind")) {
      var againRow = battle.isGrind ? (battle.grindRow || 0) : (climbNode ? climbNode.row : grindRow());
      var wonNode = battle.isGrind ? null : climbNode;
      $("#result-grind").onclick = function () {
        window.SFX.play("start");
        battle = null;
        // 一般怪物戰勝利後再刷：先照常完成該節點（地圖前進、不會重複領獎），再在同一層刷怪
        if (wonNode) completeClimbNode(wonNode, { stay: true });
        startGrindBattle(againRow);
      };
    }
  }

  /* 只有一般怪物戰或刷怪戰的勝利畫面提供「同層再刷一場」（頭目／精英／火焰精英不提供） */
  function canGrindAgain(climbNode) {
    if (battle.isGrind) return true;
    return !!(climbNode && climbNode.type === "monster");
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

  /* ======================= v3.7 逃跑 ======================= */
  var FLEE_MESSAGE = "你選擇逃跑，退回原本的階梯（未推進進度）。";
  function confirmFlee() {
    if (!battle || battle.over || $("#flee-overlay")) return;
    var ov = document.createElement("div");
    ov.className = "overlay-full flee-overlay";
    ov.id = "flee-overlay";
    ov.innerHTML = "<h2>要逃跑嗎？</h2>" +
      '<div class="result-stats">逃跑後會回到營地，停在原本的階梯。<br>這場戰鬥不會推進進度，已經打倒的怪物所得會保留。</div>' +
      '<div class="flee-actions">' +
      '<button class="btn btn-primary" id="flee-yes">🏃 確定逃跑</button>' +
      '<button class="btn" id="flee-cancel">繼續戰鬥</button>' +
      "</div>";
    screenEl.appendChild(ov);
    $("#flee-cancel").onclick = function () {
      window.SFX.play("cursor");
      if (ov.parentNode) ov.parentNode.removeChild(ov);
    };
    $("#flee-yes").onclick = function () {
      if (ov.parentNode) ov.parentNode.removeChild(ov);
      fleeBattle();
    };
    $("#flee-cancel").focus();
  }
  function fleeBattle() {
    if (!battle || battle.over) return;
    markHiddenSkip(battle);
    battle.over = true;
    battle.fled = true;
    window.SFX.play("lose");
    var ov = document.createElement("div");
    ov.className = "overlay-full";
    ov.id = "flee-result";
    ov.innerHTML = "<h2>逃跑成功</h2>" +
      '<div id="flee-sprite"></div>' +
      '<div class="result-stats" id="flee-message">' + FLEE_MESSAGE + "<br>回到營地休息，準備好再挑戰吧！<br>答對 " + battle.stats.correct + " 題　本場金幣 🪙 +" + battle.goldEarned + "</div>" +
      '<button class="btn btn-primary" id="flee-ok">回到營地</button>';
    screenEl.appendChild(ov);
    $("#flee-sprite").appendChild(spriteEl("trainer", 4));
    // 與 loseBattle 的「回到營地」完全相同：全隊回復、清除戰鬥（savedBattle）、回到地圖原位置
    $("#flee-ok").onclick = function () {
      state.party.concat(state.box).forEach(function (m) { m.hp = maxHp(m); m.status = null; m.sleepTurns = 0; });
      battle = null;
      renderHub("🏃 " + FLEE_MESSAGE + "大家休息好了，HP 全部回復！");
    };
    save();
  }

  function loseBattle() {
    markHiddenSkip(battle);
    battle.over = true;
    window.SFX.play("lose");
    var ov = document.createElement("div");
    ov.className = "overlay-full";
    ov.id = "lose-overlay";
    ov.innerHTML = "<h2>挑戰失敗……</h2>" +
      '<div id="lose-sprite"></div>' +
      '<div class="result-stats">所有夥伴都累倒了。<br>回到營地休息，複習錯題筆記後再挑戰吧！<br>答對 ' + battle.stats.correct + " 題　本場金幣 🪙 +" + battle.goldEarned + "</div>" +
      '<button class="btn btn-primary" id="lose-ok">回到營地</button>';
    screenEl.appendChild(ov);
    $("#lose-sprite").appendChild(spriteEl("trainer", 4));
    $("#lose-ok").onclick = function () {
      state.party.concat(state.box).forEach(function (m) { m.hp = maxHp(m); m.status = null; m.sleepTurns = 0; });
      battle = null;
      renderHub("大家休息好了，HP 全部回復！");
    };
  }

  /* ======================= 五科全能進度 ======================= */
  function maxedSubjectsMap() {
    var map = { math: false, chinese: false, english: false, science: false, social: false };
    allOwned().forEach(function (m) {
      var sp = SPECIES[m.sid];
      if (isTopTierSpecies(sp)) { map[sp.subject] = true;
      }
    });
    return map;
  }
  function maxedSubjectCount() {
    var map = maxedSubjectsMap();
    return D.SUBJECT_ORDER.filter(function (s) { return map[s]; }).length;
  }
  function hiddenBossUnlocked() {
    // 舊樓層模式相容；終幕以 finaleUnlockedFor（含鑰匙）為準
    return finaleUnlockedFor(state);
  }
  function hiddenBossTrackerHtml() {
    var map = maxedSubjectsMap();
    var cnt = maxedSubjectCount();
    var f10 = state.clearedFloors.indexOf(CFG.FINAL_BOSS_FLOOR) >= 0;
    var badges = D.SUBJECT_ORDER.map(function (s) {
      var ok = map[s];
      return '<span class="tag" style="background:' + (ok ? SUBJECTS[s].color : "#cfcaba") + ';opacity:' + (ok ? "1" : "0.65") + '">' +
        (ok ? "★" : "○") + SUBJECTS[s].name + "</span>";
    }).join(" ");
    var status = hiddenBossUnlocked()
      ? '<span style="color:#2f7d3a;font-weight:900">✔ 已解鎖！可挑戰第 11 層「全知星龍」</span>'
      : "條件：" + (f10 ? "✔" : "○") + "通過第10層 ＋ " + cnt + "/5 科精靈達第3階以上";
    return '<div style="margin-top:6px;padding-top:6px;border-top:2px dashed #c9bd97;font-size:12px">' +
      "<b>👑 隱藏大魔王解鎖進度（" + cnt + "/5 科第3階＋）</b>" +
      '<div style="display:flex;flex-wrap:wrap;gap:4px;margin:4px 0">' + badges + "</div>" +
      "<div>" + status + "</div></div>";
  }

  function subjectMasteryLevel(count) {
    var th = CFG.MASTERY_THRESHOLDS || [10, 25, 50, 80];
    var lv = 0;
    for (var i = 0; i < th.length; i++) if (count >= th[i]) lv = i + 1;
    return lv;
  }
  function allSubjectCounts() {
    var o = {};
    D.SUBJECT_ORDER.forEach(function (s) { o[s] = state.subjectCorrect[s] || 0; });
    return o;
  }
  function balancedMasteryRank() {
    // 五科都達到的最低門檻等級（0–4）
    var min = 99;
    D.SUBJECT_ORDER.forEach(function (s) {
      var lv = subjectMasteryLevel(state.subjectCorrect[s] || 0);
      if (lv < min) min = lv;
    });
    return min === 99 ? 0 : min;
  }
  function masteryBonusMult() {
    var rank = balancedMasteryRank();
    return 1 + rank * (CFG.MASTERY_BONUS_PER_RANK || 0.04);
  }
  function masteryRankName(rank) {
    return ["新手", "五科入門", "五科均衡", "五科精通", "全能訓練家"][rank] || "新手";
  }
  function weakestSubjects(n) {
    n = n || 2;
    return D.SUBJECT_ORDER.slice().sort(function (a, b) {
      return (state.subjectCorrect[a] || 0) - (state.subjectCorrect[b] || 0);
    }).slice(0, n);
  }
  function fiveSubjectProgressHtml() {
    var rank = balancedMasteryRank();
    var th = CFG.MASTERY_THRESHOLDS || [10, 25, 50, 80];
    var nextNeed = rank < th.length ? th[rank] : th[th.length - 1];
    var rows = D.SUBJECT_ORDER.map(function (s) {
      var c = state.subjectCorrect[s] || 0;
      var lv = subjectMasteryLevel(c);
      var pct = Math.min(100, Math.round(c / nextNeed * 100));
      return '<div class="fs-row" style="display:grid;grid-template-columns:5.5em 1fr 3.2em;gap:6px;align-items:center;margin:3px 0">' +
        '<span style="font-weight:800;font-size:13px">' + SUBJECTS[s].name + "</span>" +
        '<div class="evo-bar"><i style="width:' + pct + '%;background:' + SUBJECTS[s].color + '"></i></div>' +
        '<span style="font-size:12px;font-weight:700">' + c + "題</span></div>";
    }).join("");
    var weak = weakestSubjects(2).map(function (s) { return SUBJECTS[s].name; }).join("、");
    return '<div class="pxbox" style="padding:8px;margin-top:8px" id="five-subject-box">' +
      "<b>五科進度・" + masteryRankName(rank) + "</b>" +
      '<span class="talent-badge" style="margin-left:6px">全體能力 ×' + masteryBonusMult().toFixed(2) + "</span>" +
      "<div class='fs-hint' style='font-size:12px;color:#5a5548;margin:4px 0'>五科都練到下一個門檻（每人至少 " + nextNeed + " 題答對）會再變強！現在較少練：" + weak + "</div>" +
      '<div class="fs-rows">' + rows + "</div></div>";
  }

  /* ---------- 動畫特效 ---------- */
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

  function enemyDom() {
    if (battle && battle.double) return $("#enemy-mon-" + (battle.targetEnemy || 0)) || $("#enemy-mon-0");
    return $("#enemy-mon");
  }
  function playerDom() {
    if (battle && battle.double) {
      var slot = (battle.actives || []).indexOf(battle.active);
      if (slot < 0) slot = 0;
      return $("#player-mon-" + slot) || $("#player-mon-0");
    }
    return $("#player-mon");
  }
  function animateAttack(element, targetWho, strong) {
    return new Promise(function (resolve) {
      var c = fxCanvas();
      var target = targetWho === "enemy" ? enemyDom() : playerDom();
      var source = targetWho === "enemy" ? playerDom() : enemyDom();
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
    var target = who === "enemy" ? enemyDom() : playerDom();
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
    var target = playerDom();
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
      var target = enemyDom();
      if (!c || !target) { resolve(); return; }
      var ctx = c.getContext("2d");
      var from = centerOf(playerDom()), to = centerOf(target);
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
      if (k === "Escape") {
        var sellOv = $("#box-sell-confirm");
        if (sellOv) sellOv.remove(); else closeModal();
      }
      return;
    }
    if ($("#evo-overlay")) {
      if (k === "Enter" || k === " ") { ev.preventDefault(); var eo = $("#evo-ok"); if (eo) eo.click(); }
      return;
    }
    if (view === "battle" && battle) {
      if (battle.phase === "message" && (k === "Enter" || k === " ")) { ev.preventDefault(); advanceMessage(); return; }
      if (battle.phase === "explain" && (k === "Enter" || k === " ")) { ev.preventDefault(); var eok = $("#explain-ok"); if (eok) eok.click(); return; }
      if (battle.phase === "quiz" && /^[1-4]$/.test(k)) {
        var ob = $("#opt-" + (parseInt(k, 10) - 1));
        if (ob && !ob.disabled) ob.click();
        return;
      }
      if ($("#flee-overlay")) {
        if (k === "Escape") { ev.preventDefault(); var fc = $("#flee-cancel"); if (fc) fc.click(); }
        return;
      }
      if (battle.phase === "command" && /^[1-8]$/.test(k)) {
        var map = { 1: "cmd-attack", 2: "cmd-defend", 3: "cmd-heal", 4: "cmd-tactic", 5: "cmd-item", 6: "cmd-capture", 7: "cmd-switch", 8: "cmd-flee" };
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
    getView: function () { return view; },
    forceDoubleGrind: function () {
      var row = typeof grindRow === 'function' ? grindRow() : 8;
      var diff = window.Climb.difficultyFor(state.climbAct || 1, Math.max(8, row), 'monster');
      diff.doubleChance = 1;
      var pool = window.Climb.enemyPools(state.climbAct || 1, false);
      var sid = pool[0];
      var enemy = makeEnemy(sid, diff.level);
      state.dexSeen[sid] = true;
      var first = livingPartyIndices()[0] || 0;
      battle = {
        floor: ((state.climbAct || 1) - 1) * 20 + (Math.max(8, row) + 1),
        climbNodeId: null, isGrind: true, grindRow: Math.max(8, row), climbType: 'monster',
        tier: diff.tier, boss: false, waves: [enemy], waveIndex: 0, enemy: enemy, active: first,
        phase: 'intro', action: null, tactic: null, question: null, attempt: 1, wrongChoices: [],
        cutUsed: false, hintUsed: false, shield: 0, focus: 0,
        pStages: { atk: 0, def: 0, spd: 0 }, eStages: { atk: 0, def: 0, spd: 0 },
        protect: false, goldEarned: 0, firstTryBonus: 0, over: false,
        stats: { correct: 0, wrong: 0 }, log: '', secondWindUsed: false, subjectProc: {},
        _forceDouble: true
      };
      finalizeDoubleBattle(diff, pool, false);
      renderBattle();
      beginDoubleCommandRound();
      return battle;
    },
    snapshotAndLevel: function (sid) {
      var mon = {
        uid: 1, sid: sid || "m1", level: 5,
        iv: { hp: 20, atk: 20, def: 20, spd: 20 },
        ev: { hp: 0, atk: 0, def: 0, spd: 0 },
        nature: "jolly", status: null, sleepTurns: 0, hp: 1
      };
      mon.hp = maxHp(mon);
      return levelUpMon(mon, 1);
    },
    mastery: function () { return { counts: allSubjectCounts(), rank: balancedMasteryRank(), mult: masteryBonusMult(), maxed: maxedSubjectsMap(), hiddenUnlocked: hiddenBossUnlocked() }; },
    climb: function () { return { act: state && state.climbAct, keys: state && state.climbKeys, relics: state && state.relics, available: state && state.climbAvailable, path: state && state.climbPath, finale: state && finaleUnlockedFor(state) }; },
    genMap: function (seed, act) { return window.Climb.generateAct(seed, act); },
    validateMap: function (seed, act) { return window.Climb.validateAct(window.Climb.generateAct(seed, act)); }
  };
  renderTitle();
})();
