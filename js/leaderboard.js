/*
 * leaderboard.js — 年度排行榜模組（每年 1 月 1 日重新計算）
 * 支援兩種後端：
 * 1. Supabase REST API（若在 window.LEADERBOARD_CONFIG 設定 url 與 anonKey）
 * 2. 本機／同裝置備援（localStorage，供離線或未接雲端時預覽）
 *
 * 計分原則：
 * - 依「擊敗怪物級別、數量、地下城層次、通關幕數、首次答對／連擊」計算年度總分
 * - 同年度內，同一「幕＋樓層／節點＋怪物種類」的重複刷怪（isGrind 或已記錄過的節點/樓層怪）不重複加分
 */
(function () {
  "use strict";

  var STORAGE_PREFIX = "sq_annual_lb_";
  var LEDGER_PREFIX = "sq_annual_ledger_";

  function currentSeasonYear(date) {
    var d = date instanceof Date ? date : new Date();
    return d.getFullYear();
  }

  function seasonKey(year) {
    return STORAGE_PREFIX + String(year || currentSeasonYear());
  }

  function ledgerKey(year) {
    return LEDGER_PREFIX + String(year || currentSeasonYear());
  }

  function readLedger(year) {
    try {
      var raw = localStorage.getItem(ledgerKey(year));
      var obj = raw ? JSON.parse(raw) : null;
      if (obj && typeof obj === "object" && !Array.isArray(obj)) {
        obj.defeatedKeys = obj.defeatedKeys || {};
        obj.clearedFloors = obj.clearedFloors || {};
        obj.clearedActs = obj.clearedActs || {};
        return obj;
      }
    } catch (e) {}
    return { defeatedKeys: {}, clearedFloors: {}, clearedActs: {} };
  }

  function writeLedger(year, ledger) {
    try {
      localStorage.setItem(ledgerKey(year), JSON.stringify(ledger));
    } catch (e) {}
  }

  function enemyTierPoints(enemy, isBoss) {
    var lv = Number(enemy && enemy.level) || 1;
    var base = Math.max(10, lv * 6);
    if (isBoss) return Math.round(base * 2.5) + 120;
    if (enemy && enemy._burnElite) return Math.round(base * 1.9) + 60;
    if (enemy && enemy._elite) return Math.round(base * 1.5) + 35;
    if (enemy && enemy._hiddenRare) return Math.round(base * 1.8) + 50;
    return base;
  }

  function recordBattleForSeason(ctx) {
    ctx = ctx || {};
    var year = currentSeasonYear();
    var ledger = readLedger(year);
    var act = Number(ctx.act) || 1;
    var row = Number(ctx.row) || 0;
    var nodeId = ctx.nodeId || null;
    var isGrind = !!ctx.isGrind;
    var isBoss = !!ctx.isBoss;
    var defeated = Array.isArray(ctx.defeated) ? ctx.defeated : [];

    var newKills = 0;
    var skippedGrindKills = 0;
    var killPoints = 0;
    var maxEnemyLevel = 0;

    defeated.forEach(function (e) {
      if (!e || !e.sid) return;
      var lv = Number(e.level) || 1;
      if (lv > maxEnemyLevel) maxEnemyLevel = lv;

      // 重複刷同一樓層的怪物不算分（同層刷怪或已結算過的節點/樓層怪）
      var slotKey = isGrind
        ? ("grind:act" + act + ":r" + row + ":" + e.sid)
        : (nodeId ? ("node:act" + act + ":" + nodeId + ":" + e.sid) : ("floor:act" + act + ":r" + row + ":" + e.sid));

      if (isGrind || ledger.defeatedKeys[slotKey]) {
        skippedGrindKills++;
        return;
      }
      ledger.defeatedKeys[slotKey] = true;
      newKills++;
      killPoints += enemyTierPoints(e, isBoss && e === defeated[defeated.length - 1]);
    });

    // 地下城層次推進加分（每個新到達的幕＋樓層只算一次）
    var depthPoints = 0;
    if (!isGrind) {
      var depthKey = "act" + act + ":r" + row;
      if (!ledger.clearedFloors[depthKey]) {
        ledger.clearedFloors[depthKey] = true;
        depthPoints = act * 45 + (row + 1) * 12;
      }
    }

    // 通關幕數加分（每幕首次通關算一次）
    var actClearPoints = 0;
    if (ctx.actCleared && !ledger.clearedActs["act" + ctx.actCleared]) {
      ledger.clearedActs["act" + ctx.actCleared] = true;
      actClearPoints = Number(ctx.actCleared) * 300;
    }

    // 答題品質微幅加分（受當場新擊敗數上限約束，避免刷怪洗分）
    var correctBonus = Math.min(Number(ctx.correct) || 0, Math.max(1, newKills * 3)) * 10;
    var streakBonus = (Number(ctx.maxStreak) || 0) * 15;

    var gained = killPoints + depthPoints + actClearPoints + (newKills > 0 ? (correctBonus + streakBonus) : 0);

    var prevScore = Number(ledger.seasonScore) || 0;
    var prevKills = Number(ledger.uniqueKills) || 0;
    var prevMaxDepth = Number(ledger.maxDepth) || 0;
    var prevMaxLv = Number(ledger.maxEnemyLevel) || 0;
    var prevStreak = Number(ledger.maxStreak) || 0;
    var prevWins = Number(ledger.uniqueWins) || 0;

    var depthScore = act * 100 + (row + 1);
    ledger.seasonScore = prevScore + gained;
    ledger.uniqueKills = prevKills + newKills;
    ledger.maxDepth = Math.max(prevMaxDepth, depthScore);
    ledger.maxEnemyLevel = Math.max(prevMaxLv, maxEnemyLevel);
    ledger.maxStreak = Math.max(prevStreak, Number(ctx.maxStreak) || 0);
    if (newKills > 0 || actClearPoints > 0) ledger.uniqueWins = prevWins + 1;

    writeLedger(year, ledger);

    return {
      year: year,
      gained: gained,
      seasonScore: ledger.seasonScore,
      newKills: newKills,
      skippedGrindKills: skippedGrindKills,
      depthPoints: depthPoints,
      actClearPoints: actClearPoints,
      uniqueKills: ledger.uniqueKills,
      uniqueWins: ledger.uniqueWins,
      maxEnemyLevel: ledger.maxEnemyLevel
    };
  }

  function getSeasonSummary(year) {
    var y = year || currentSeasonYear();
    var l = readLedger(y);
    return {
      year: y,
      seasonScore: Number(l.seasonScore) || 0,
      uniqueKills: Number(l.uniqueKills) || 0,
      uniqueWins: Number(l.uniqueWins) || 0,
      maxDepth: Number(l.maxDepth) || 0,
      maxEnemyLevel: Number(l.maxEnemyLevel) || 0,
      maxStreak: Number(l.maxStreak) || 0
    };
  }

  function computeScore(state, battleStats) {
    var sum = getSeasonSummary(currentSeasonYear());
    if (sum.seasonScore > 0) return sum.seasonScore;
    var s = state || {};
    var b = battleStats || {};
    return Math.round((s.battlesWon || 0) * 40 + ((s.actsCleared || []).length) * 300 + (b.maxStreak || 0) * 15);
  }

  function readLocal(year) {
    try {
      var raw = localStorage.getItem(seasonKey(year));
      var arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr : [];
    } catch (e) {
      return [];
    }
  }

  function writeLocal(year, rows) {
    try {
      localStorage.setItem(seasonKey(year), JSON.stringify(rows));
    } catch (e) {}
  }

  function cloudConfig() {
    var c = window.LEADERBOARD_CONFIG;
    if (!c || !c.url || !c.anonKey) return null;
    return {
      url: String(c.url).replace(/\/+$/, ""),
      anonKey: String(c.anonKey),
      table: c.table || "annual_scores",
      classCode: c.classCode || "default"
    };
  }

  function normalizeAndSort(rows) {
    var byPlayer = {};
    (rows || []).forEach(function (r) {
      var key = (r.class_code || "default") + "::" + String(r.player_name || "匿名").trim().toLowerCase();
      if (!byPlayer[key] || (r.score || 0) > (byPlayer[key].score || 0)) {
        byPlayer[key] = r;
      }
    });
    return Object.keys(byPlayer).map(function (k) { return byPlayer[k]; }).sort(function (a, b) {
      if ((b.score || 0) !== (a.score || 0)) return (b.score || 0) - (a.score || 0);
      return String(a.updated_at || "").localeCompare(String(b.updated_at || ""));
    });
  }

  function submitScore(entry) {
    var year = currentSeasonYear();
    var cfg = cloudConfig();
    var sum = getSeasonSummary(year);
    var record = {
      season_year: year,
      class_code: String((entry && entry.classCode) || (cfg && cfg.classCode) || "default").trim() || "default",
      player_name: String((entry && entry.playerName) || "匿名").trim().slice(0, 16) || "匿名",
      score: Number(entry && entry.score != null ? entry.score : sum.seasonScore) || 0,
      wins: Number(entry && entry.wins != null ? entry.wins : sum.uniqueWins) || 0,
      max_streak: (entry && entry.maxStreak != null) ? Number(entry.maxStreak) : (Number(sum.maxStreak) || 0),
      updated_at: new Date().toISOString()
    };

    var localRows = readLocal(year);
    localRows.push(record);
    writeLocal(year, normalizeAndSort(localRows).slice(0, 100));

    if (!cfg || typeof fetch !== "function") {
      return Promise.resolve({ mode: "local", year: year, record: record });
    }

    var endpoint = cfg.url + "/rest/v1/" + encodeURIComponent(cfg.table) + "?on_conflict=season_year,class_code,player_name";
    return fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "apikey": cfg.anonKey,
        "Authorization": "Bearer " + cfg.anonKey,
        "Prefer": "resolution=merge-duplicates,return=representation"
      },
      body: JSON.stringify([record])
    }).then(function (res) {
      if (!res.ok) throw new Error("HTTP " + res.status);
      return res.json();
    }).then(function (data) {
      return { mode: "cloud", year: year, record: (data && data[0]) || record };
    }).catch(function (err) {
      return { mode: "local_fallback", year: year, record: record, error: String(err && err.message || err) };
    });
  }

  function fetchLeaderboard(opts) {
    opts = opts || {};
    var year = opts.year || currentSeasonYear();
    var classCode = String(opts.classCode || (cloudConfig() && cloudConfig().classCode) || "default").trim() || "default";
    var cfg = cloudConfig();

    if (!cfg || typeof fetch !== "function") {
      var localAll = readLocal(year).filter(function (r) {
        return (r.class_code || "default") === classCode;
      });
      return Promise.resolve({ mode: "local", year: year, classCode: classCode, rows: normalizeAndSort(localAll) });
    }

    var endpoint = cfg.url + "/rest/v1/" + encodeURIComponent(cfg.table) +
      "?season_year=eq." + encodeURIComponent(year) +
      "&class_code=eq." + encodeURIComponent(classCode) +
      "&order=score.desc,updated_at.asc&limit=50";

    return fetch(endpoint, {
      headers: {
        "apikey": cfg.anonKey,
        "Authorization": "Bearer " + cfg.anonKey
      }
    }).then(function (res) {
      if (!res.ok) throw new Error("HTTP " + res.status);
      return res.json();
    }).then(function (rows) {
      return { mode: "cloud", year: year, classCode: classCode, rows: normalizeAndSort(rows) };
    }).catch(function () {
      var localAll = readLocal(year).filter(function (r) {
        return (r.class_code || "default") === classCode;
      });
      return { mode: "local_fallback", year: year, classCode: classCode, rows: normalizeAndSort(localAll) };
    });
  }

  window.AnnualLeaderboard = {
    currentSeasonYear: currentSeasonYear,
    recordBattleForSeason: recordBattleForSeason,
    getSeasonSummary: getSeasonSummary,
    computeScore: computeScore,
    submitScore: submitScore,
    fetchLeaderboard: fetchLeaderboard
  };
})();
