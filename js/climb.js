/*
 * climb.js — 知識巨塔・分岔爬塔（原創，靈感來自爬塔 Roguelike，非素材抄襲）
 * ---------------------------------------------------------
 * 三幕＋隱藏第四幕「終幕」；每幕 15 列分岔地圖。
 * 節點：普通怪／精英／火焰精英／休息／商店／寶箱／問號／頭目。
 * 由 window.Climb 對外提供：generateAct、validateAct、relic helpers。
 */
(function () {
  "use strict";

  var ROWS = 15;
  var NODE_TYPES = {
    monster: { id: "monster", name: "普通敵人", icon: "⚔", color: "#4a6a8a" },
    elite: { id: "elite", name: "精英", icon: "💀", color: "#8a3030" },
    burn_elite: { id: "burn_elite", name: "火焰精英", icon: "🔥", color: "#c04810" },
    rest: { id: "rest", name: "休息處", icon: "🏕", color: "#3a7a4a" },
    trial: { id: "trial", name: "學識試煉", icon: "🎓", color: "#3b6ea5" },
    review: { id: "review", name: "錯題補給", icon: "🃏", color: "#2e8b7a" },
    treasure: { id: "treasure", name: "寶箱", icon: "📦", color: "#b09020" },
    event: { id: "event", name: "？？？", icon: "❓", color: "#5a4a8a" },
    boss: { id: "boss", name: "頭目", icon: "👑", color: "#5a1020" }
  };

  var ACT_META = [
    { act: 1, name: "第一幕・入門迴廊", bossId: "b5",  bossName: "熔岩巨像", tierBase: 1, levelBase: 5 },
    { act: 2, name: "第二幕・試煉中層", bossId: "b7",  bossName: "雙塔石衛", tierBase: 2, levelBase: 10 },
    { act: 3, name: "第三幕・深淵王冠", bossId: "b10", bossName: "深淵魔龍", tierBase: 3, levelBase: 15 },
    { act: 4, name: "終幕・全知之巔", bossId: "b11", bossName: "全知星龍", tierBase: 3, levelBase: 19, hidden: true }
  ];

  var RELICS = [
    { id: "gold_watch", name: "黃金懷錶", icon: "⏱", desc: "戰鬥獲得金幣＋25%。", tags: ["gold"] },
    { id: "wise_quill", name: "智慧羽筆", icon: "✒", desc: "答題時自動顯示提示（不消耗提示卡）。", tags: ["quiz"] },
    { id: "cut_charm", name: "刪去護符", icon: "✂", desc: "每場戰鬥第一次答題可免費刪去 2 個錯選項。", tags: ["quiz"] },
    { id: "catch_glove", name: "捕捉手套", icon: "🧤", desc: "捕捉成功率＋20%。", tags: ["capture"] },
    { id: "heal_amulet", name: "恢復掛飾", icon: "💊", desc: "休息處回復提升；營地休息多回一點。", tags: ["heal"] },
    { id: "math_badge", name: "雷紋徽章", icon: "⚡", desc: "數學題答對時傷害＋15%。", tags: ["subject"] },
    { id: "chi_badge", name: "水紋徽章", icon: "💧", desc: "國語題答對時回復效果＋15%。", tags: ["subject"] },
    { id: "eng_badge", name: "風紋徽章", icon: "🌪", desc: "英語題答對時，本場速度階級＋1（每場一次）。", tags: ["subject"] },
    { id: "sci_badge", name: "草紋徽章", icon: "🌿", desc: "自然題答對時，本場防禦階級＋1（每場一次）。", tags: ["subject"] },
    { id: "soc_badge", name: "土紋徽章", icon: "🪨", desc: "社會題答對後，本回合受傷－15%。", tags: ["subject"] },
    { id: "shop_coupon", name: "金幣磁鐵", icon: "🧲", desc: "商店價格－15%。", tags: ["shop"] },
    { id: "evo_catalyst", name: "進化催化劑", icon: "💎", desc: "答對題目時進化進度額外＋1。", tags: ["evo"] },
    { id: "gauntlet_band", name: "連戰護符", icon: "🎗", desc: "連戰中每打倒一隻回復最大 HP 10%。", tags: ["battle"] },
    { id: "focus_band", name: "專注頭帶", icon: "🎀", desc: "防禦後獲得的集氣＋1。", tags: ["battle"] },
    { id: "scholar_glasses", name: "學者眼鏡", icon: "👓", desc: "第二次嘗試傷害為 70%（原本 50%）。", tags: ["quiz"] },
    { id: "lucky_clover", name: "幸運四葉草", icon: "🍀", desc: "問號事件更容易遇到好事。", tags: ["event"] },
    { id: "iron_mirror", name: "堅韌護心鏡", icon: "🪞", desc: "每場戰鬥開始獲得一回合 25% 減傷護盾。", tags: ["battle"] },
    { id: "second_wind", name: "再起之證", icon: "♾", desc: "每場戰鬥第一次本應倒下時以 1 HP 撐住。", tags: ["battle"] },
    { id: "xp_stone", name: "雙倍經驗石", icon: "🪨", desc: "勝利時出戰精靈獲得的經驗值 ＋45%。", tags: ["battle"] },
    { id: "status_bell", name: "寧靜鈴鐺", icon: "🔔", desc: "敵人施加異常狀態機率減半。", tags: ["battle"] },
    { id: "burn_sigil", name: "火焰印記", icon: "🔥", desc: "灼傷傷害＋50%。", tags: ["battle"] },
    { id: "star_scale", name: "星龍鱗片", icon: "✨", desc: "全能力＋8%。", tags: ["finale"] }
  ];

  function mulberry32(a) {
    return function () {
      var t = (a += 0x6d2b79f5);
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function pick(rng, arr) { return arr[Math.floor(rng() * arr.length)]; }
  function shuffle(rng, arr) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(rng() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  function actMeta(act) {
    for (var i = 0; i < ACT_META.length; i++) if (ACT_META[i].act === act) return ACT_META[i];
    return ACT_META[0];
  }

  function relicById(id) {
    for (var i = 0; i < RELICS.length; i++) if (RELICS[i].id === id) return RELICS[i];
    return null;
  }

  function rowNodeCount(row, rng) {
    // row: 0..14
    if (row === 0) return 1;
    if (row === 8) return 1 + (rng() < 0.45 ? 1 : 0); // treasure row
    if (row === 13) return 1; // campfire
    if (row === 14) return 1; // boss
    // mid rows: 3–5
    var n = 3 + Math.floor(rng() * 3); // 3..5
    return n;
  }

  function isProtectedRow(row) { return row < 5; } // first 5 rows (0-4)

  function allowedTypesForRow(row, act) {
    if (row === 0) return ["monster"];
    if (row === 8) return ["treasure"];
    if (row === 13) return ["rest"];
    if (row === 14) return ["boss"];
    var types = ["monster", "monster", "monster", "event", "trial", "review"];
    if (!isProtectedRow(row)) {
      types.push("elite", "elite", "rest");
      if (act < 4) types.push("burn_elite");
    } else {
      types.push("event", "monster");
    }
    return types;
  }

  function conflictsConsecutive(a, b) {
    var heavy = { rest: 1, elite: 1, burn_elite: 1, trial: 1, review: 1 };
    if (!heavy[a] || !heavy[b]) return false;
    // elite and burn_elite both count as elite family
    var fa = (a === "elite" || a === "burn_elite") ? "elite" : a;
    var fb = (b === "elite" || b === "burn_elite") ? "elite" : b;
    return fa === fb;
  }

  /**
   * Generate one act map.
   * Returns { act, seed, rows: [[{id,row,col,type,next,x}]], bossId, bossName, name }
   */
  function generateAct(seed, act) {
    var rng = mulberry32((seed >>> 0) ^ (act * 0x9e3779b9));
    var meta = actMeta(act);
    var rows = [];
    var idSeq = 0;

    // 1) Place nodes
    for (var r = 0; r < ROWS; r++) {
      var count = rowNodeCount(r, rng);
      var rowNodes = [];
      for (var c = 0; c < count; c++) {
        var x = count === 1 ? 0.5 : (c + 1) / (count + 1);
        rowNodes.push({
          id: "a" + act + "r" + r + "n" + (idSeq++),
          row: r,
          col: c,
          type: null,
          next: [],
          x: x
        });
      }
      rows.push(rowNodes);
    }

    // 2) Connect row r -> r+1
    for (var r = 0; r < ROWS - 1; r++) {
      var cur = rows[r];
      var nxt = rows[r + 1];
      // Ensure every next node has ≥1 parent
      var parentHits = nxt.map(function () { return 0; });
      cur.forEach(function (node, i) {
        // Each node connects to 1–2 children
        var targets = [];
        // Prefer nearest columns
        var ideal = node.x;
        var ranked = nxt.map(function (n, j) { return { j: j, d: Math.abs(n.x - ideal) }; })
          .sort(function (a, b) { return a.d - b.d; });
        targets.push(ranked[0].j);
        if (nxt.length > 1 && rng() < 0.55) {
          // second child different
          for (var k = 1; k < ranked.length; k++) {
            if (ranked[k].j !== targets[0]) { targets.push(ranked[k].j); break; }
          }
        }
        // Avoid crossing extremes occasionally by sorting
        targets = targets.filter(function (v, idx, a) { return a.indexOf(v) === idx; });
        targets.forEach(function (j) {
          node.next.push(nxt[j].id);
          parentHits[j]++;
        });
      });
      // Orphan fix
      for (var j = 0; j < nxt.length; j++) {
        if (parentHits[j] === 0) {
          // connect from nearest parent
          var best = 0, bestD = 99;
          for (var i = 0; i < cur.length; i++) {
            var d = Math.abs(cur[i].x - nxt[j].x);
            if (d < bestD) { bestD = d; best = i; }
          }
          if (cur[best].next.indexOf(nxt[j].id) < 0) cur[best].next.push(nxt[j].id);
        }
      }
    }

    // 3) Assign types
    for (var r = 0; r < ROWS; r++) {
      var pool = allowedTypesForRow(r, act);
      var usedInRow = {};
      rows[r].forEach(function (node) {
        var candidates = pool.slice();
        // Prefer diversity in row
        candidates = shuffle(rng, candidates);
        var chosen = null;
        for (var t = 0; t < candidates.length; t++) {
          var ty = candidates[t];
          // fixed rows already constrained by pool
          if (r === 0) { chosen = "monster"; break; }
          if (r === 8) { chosen = "treasure"; break; }
          if (r === 13) { chosen = "rest"; break; }
          if (r === 14) { chosen = "boss"; break; }
          // Avoid too many shops/rests in same row
          if ((ty === "trial" || ty === "review" || ty === "rest") && usedInRow[ty]) continue;
          if (ty === "burn_elite" && usedInRow.burn_elite) continue;
          if (ty === "elite" && (usedInRow.elite || 0) >= 2) continue;
          chosen = ty;
          break;
        }
        if (!chosen) chosen = "monster";
        node.type = chosen;
        usedInRow[chosen] = (usedInRow[chosen] || 0) + 1;
      });
    }

    // 4) Enforce no consecutive heavy types along edges; diversify child types
    for (var pass = 0; pass < 4; pass++) {
      for (var r = 0; r < ROWS - 1; r++) {
        rows[r].forEach(function (node) {
          var childTypes = {};
          var children = node.next.map(function (nid) { return findNode(rows, nid); }).filter(Boolean);
          children.forEach(function (ch) {
            // consecutive heavy
            if (conflictsConsecutive(node.type, ch.type) && ch.row !== 8 && ch.row !== 13 && ch.row !== 14) {
              ch.type = "monster";
            }
            // protected rows
            if (isProtectedRow(ch.row) && (ch.type === "elite" || ch.type === "burn_elite" || ch.type === "rest")) {
              ch.type = rng() < 0.5 ? "monster" : "event";
            }
          });
          // children should be different types (except into treasure row)
          if (r + 1 !== 8) {
            children.forEach(function (ch) {
              if (childTypes[ch.type] && ch.type !== "monster" && ch.type !== "boss" && ch.type !== "treasure" && ch.type !== "rest") {
                // reassign
                var alt = ["monster", "event", "trial", "review", "elite"].filter(function (t) {
                  if (isProtectedRow(ch.row) && (t === "elite" || t === "rest")) return false;
                  return !childTypes[t] && !conflictsConsecutive(node.type, t);
                });
                if (alt.length) {
                  ch.type = pick(rng, alt);
                } else {
                  ch.type = "monster";
                }
              }
              childTypes[ch.type] = true;
            });
          }
        });
      }
      // Re-fix fixed rows
      rows[0].forEach(function (n) { n.type = "monster"; });
      rows[8].forEach(function (n) { n.type = "treasure"; });
      rows[13].forEach(function (n) { n.type = "rest"; });
      rows[14].forEach(function (n) { n.type = "boss"; });
    }

    // Ensure at least one burn_elite in acts 1-3 (for keys), placed in late rows
    if (act >= 1 && act <= 3) {
      function isEliteFamily(t) { return t === "elite" || t === "burn_elite"; }
      function neighborsOk(node) {
        // parents
        for (var rr = 0; rr < rows.length; rr++) {
          for (var cc = 0; cc < rows[rr].length; cc++) {
            var p = rows[rr][cc];
            if (p.next.indexOf(node.id) >= 0 && (isEliteFamily(p.type) || p.type === "trial" || p.type === "rest")) return false;
          }
        }
        // children
        for (var i = 0; i < node.next.length; i++) {
          var ch = findNode(rows, node.next[i]);
          if (ch && (isEliteFamily(ch.type) || ch.type === "trial" || ch.type === "rest")) return false;
        }
        return true;
      }
      var hasBurn = false;
      rows.forEach(function (row) { row.forEach(function (n) { if (n.type === "burn_elite") hasBurn = true; }); });
      if (!hasBurn) {
        var candidates = [];
        for (var r = 6; r <= 12; r++) {
          if (r === 8 || r === 13) continue;
          rows[r].forEach(function (n) {
            if ((n.type === "monster" || n.type === "event") && neighborsOk(n)) candidates.push(n);
          });
        }
        if (!candidates.length) {
          for (var r = 6; r <= 12; r++) {
            if (r === 8 || r === 13) continue;
            rows[r].forEach(function (n) {
              if (n.type === "monster" && neighborsOk(n)) candidates.push(n);
            });
          }
        }
        if (candidates.length) pick(rng, candidates).type = "burn_elite";
      }
      // Final sweep: break any remaining elite-family consecutives
      for (var r = 0; r < ROWS - 1; r++) {
        rows[r].forEach(function (n) {
          n.next.forEach(function (nid) {
            var ch = findNode(rows, nid);
            if (!ch) return;
            if (conflictsConsecutive(n.type, ch.type) && ch.row !== 8 && ch.row !== 13 && ch.row !== 14) {
              if (ch.type === "burn_elite" && isEliteFamily(n.type)) ch.type = "monster";
              else if (n.type === "burn_elite" && isEliteFamily(ch.type)) ch.type = "monster";
              else if (conflictsConsecutive(n.type, ch.type)) ch.type = "monster";
            }
          });
        });
      }
      // Re-check burn exists after sweep
      hasBurn = false;
      rows.forEach(function (row) { row.forEach(function (n) { if (n.type === "burn_elite") hasBurn = true; }); });
      if (!hasBurn) {
        for (var r = 9; r <= 12; r++) {
          var placed = false;
          for (var c = 0; c < rows[r].length; c++) {
            var n = rows[r][c];
            if (n.type === "monster" && neighborsOk(n)) { n.type = "burn_elite"; placed = true; break; }
          }
          if (placed) break;
        }
      }
    }

    // Final repair: a node's destinations should not share a special type.
    // Changing one child can create a duplicate for another parent, so each
    // replacement must stay unique for every parent of that child.
    function parentsOf(id) {
      var ps = [];
      rows.forEach(function (row) {
        row.forEach(function (n) {
          if (n.next.indexOf(id) >= 0) ps.push(n);
        });
      });
      return ps;
    }
    function specialType(t) {
      return t !== "monster" && t !== "treasure" && t !== "rest" && t !== "boss";
    }
    function siblingClash(child, type) {
      if (!specialType(type)) return false;
      var ps = parentsOf(child.id);
      for (var i = 0; i < ps.length; i++) {
        var p = ps[i];
        if (p.row === 7) continue;
        for (var j = 0; j < p.next.length; j++) {
          if (p.next[j] === child.id) continue;
          var sib = findNode(rows, p.next[j]);
          if (sib && sib.type === type) return true;
        }
      }
      return false;
    }
    function edgeClash(child, type) {
      var ps = parentsOf(child.id);
      for (var i = 0; i < ps.length; i++) {
        if (conflictsConsecutive(ps[i].type, type)) return true;
      }
      for (var j = 0; j < child.next.length; j++) {
        var ch = findNode(rows, child.next[j]);
        if (ch && ch.row !== 8 && ch.row !== 13 && ch.row !== 14 && conflictsConsecutive(type, ch.type)) return true;
      }
      return false;
    }
    for (var pass = 0; pass < 8; pass++) {
      var changed = false;
      for (var rr = 0; rr < ROWS - 1; rr++) {
        if (rr === 7) continue;
        rows[rr].forEach(function (node) {
          var seen = {};
          node.next.forEach(function (nid) {
            var ch = findNode(rows, nid);
            if (!ch || !specialType(ch.type)) return;
            if (!seen[ch.type]) { seen[ch.type] = true; return; }
            var burnCount = 0;
            rows.forEach(function (row) { row.forEach(function (n) { if (n.type === "burn_elite") burnCount++; }); });
            var alts = ["event", "trial", "review", "elite", "burn_elite", "monster"];
            var chosen = "monster";
            for (var a = 0; a < alts.length; a++) {
              var t = alts[a];
              if (t === ch.type) continue;
              if (ch.type === "burn_elite" && burnCount <= 1 && act >= 1 && act <= 3) continue;
              if (isProtectedRow(ch.row) && (t === "elite" || t === "burn_elite" || t === "rest")) continue;
              if (act === 4 && t === "burn_elite") continue;
              if (siblingClash(ch, t)) continue;
              if (edgeClash(ch, t)) continue;
              chosen = t;
              break;
            }
            ch.type = chosen;
            changed = true;
            if (specialType(ch.type)) seen[ch.type] = true;
          });
        });
      }
      if (!changed) break;
    }

    // Guarantee one flame elite in acts 1-3 so a key can be earned in every act.
    if (act >= 1 && act <= 3) {
      var burnNow = 0;
      rows.forEach(function (row) { row.forEach(function (n) { if (n.type === "burn_elite") burnNow++; }); });
      if (!burnNow) {
        var placedBurn = false;
        var prefer = ["monster", "event", "elite", "trial"];
        for (var pi = 0; pi < prefer.length && !placedBurn; pi++) {
          for (var br = 5; br <= 12 && !placedBurn; br++) {
            if (br === 8) continue;
            for (var bc = 0; bc < rows[br].length; bc++) {
              var bn = rows[br][bc];
              if (bn.type !== prefer[pi]) continue;
              if (siblingClash(bn, "burn_elite")) continue;
              if (edgeClash(bn, "burn_elite")) continue;
              bn.type = "burn_elite";
              placedBurn = true;
              break;
            }
          }
        }
      }
    }

    return {
      act: act,
      seed: seed,
      name: meta.name,
      bossId: meta.bossId,
      bossName: meta.bossName,
      hidden: !!meta.hidden,
      rows: rows
    };
  }

  function findNode(rows, id) {
    for (var r = 0; r < rows.length; r++) {
      for (var c = 0; c < rows[r].length; c++) {
        if (rows[r][c].id === id) return rows[r][c];
      }
    }
    return null;
  }

  function flatten(map) {
    var out = [];
    map.rows.forEach(function (row) { row.forEach(function (n) { out.push(n); }); });
    return out;
  }

  /**
   * Validate generation rules. Returns { ok, errors: [] }
   */
  function validateAct(map) {
    var errors = [];
    if (!map || !map.rows || map.rows.length !== ROWS) {
      return { ok: false, errors: ["列數不是 15"] };
    }
    // Row 1 monster
    map.rows[0].forEach(function (n) {
      if (n.type !== "monster") errors.push("第 1 列必須是普通敵人：" + n.id);
    });
    map.rows[8].forEach(function (n) {
      if (n.type !== "treasure") errors.push("第 9 列必須是寶箱：" + n.id);
    });
    map.rows[13].forEach(function (n) {
      if (n.type !== "rest") errors.push("第 14 列必須是休息處：" + n.id);
    });
    map.rows[14].forEach(function (n) {
      if (n.type !== "boss") errors.push("第 15 列必須是頭目：" + n.id);
    });
    // first 5 rows no elite/rest
    for (var r = 0; r < 5; r++) {
      map.rows[r].forEach(function (n) {
        if (n.type === "elite" || n.type === "burn_elite" || n.type === "rest") {
          errors.push("前 5 列不可有精英／休息：" + n.id + " @" + (r + 1));
        }
      });
    }
    // consecutive along edges
    map.rows.forEach(function (row) {
      row.forEach(function (n) {
        n.next.forEach(function (nid) {
          var ch = findNode(map.rows, nid);
          if (!ch) { errors.push("連線失效 " + n.id + "->" + nid); return; }
          if (conflictsConsecutive(n.type, ch.type) && ch.row !== 8 && ch.row !== 13) {
            errors.push("連續重節點 " + n.type + "->" + ch.type + " (" + n.id + ")");
          }
        });
        // child type diversity (except into row 9)
        if (n.row !== 7) {
          var seen = {};
          var dup = false;
          n.next.forEach(function (nid) {
            var ch = findNode(map.rows, nid);
            if (!ch) return;
            if (ch.type === "monster" || ch.type === "treasure" || ch.type === "rest" || ch.type === "boss") return;
            if (seen[ch.type]) dup = true;
            seen[ch.type] = true;
          });
          if (dup && n.next.length > 1) {
            errors.push("子節點類型重複 " + n.id);
          }
        }
      });
    });
    // connectivity: every node except start reachable? check boss reachable from start
    var start = map.rows[0][0];
    var seen = {};
    var q = [start.id];
    seen[start.id] = true;
    while (q.length) {
      var id = q.shift();
      var node = findNode(map.rows, id);
      (node.next || []).forEach(function (nid) {
        if (!seen[nid]) { seen[nid] = true; q.push(nid); }
      });
    }
    map.rows[14].forEach(function (n) {
      if (!seen[n.id]) errors.push("頭目不可達");
    });
    return { ok: errors.length === 0, errors: errors };
  }

  /** Difficulty for a node based on act + row */
  function difficultyFor(act, row, nodeType) {
    var meta = actMeta(act);
    var tier = meta.tierBase;
    if (act === 1) {
      if (row <= 4) tier = 1;
      else if (row <= 10) tier = 1;
      else tier = 2;
    } else if (act === 2) {
      if (row <= 5) tier = 2;
      else tier = 2;
      if (row >= 12) tier = 3;
    } else {
      tier = 3;
    }
    if (nodeType === "boss") {
      if (act === 1) tier = 2;
      else tier = 3;
    }
    var level = meta.levelBase + Math.floor(row * (act === 4 ? 0.2 : 0.35));
    if (nodeType === "elite" || nodeType === "burn_elite") level += 2;
    if (nodeType === "boss") level = meta.levelBase + (act === 1 ? 5 : act === 2 ? 4 : act === 3 ? 2 : 1);
    var waves = 1;
    if (nodeType === "elite") waves = act >= 3 ? 3 : 2;
    if (nodeType === "burn_elite") waves = act >= 3 ? 3 : 2;
    if (nodeType === "boss") {
      if (act === 1) waves = 3;
      else if (act === 2) waves = 4;
      else if (act === 3) waves = 5;
      else waves = 6;
    }
    // early monsters weaker
    var weakPool = row < 5 && nodeType === "monster";
    var doubleChance = 0;
    if (nodeType !== "boss") {
      if (nodeType === "burn_elite") doubleChance = act >= 1 ? 0.70 : 0;
      else if (nodeType === "elite") doubleChance = act >= 2 ? 0.55 : (act >= 1 ? 0.35 : 0);
      else if (nodeType === "monster") {
        if (act === 1 && row >= 8) doubleChance = 0.28;
        else if (act === 2 && row >= 5) doubleChance = 0.38;
        else if (act >= 3) doubleChance = row >= 4 ? 0.45 : 0.25;
      }
    }
    return { tier: tier, level: level, waves: waves, weakPool: weakPool, boss: nodeType === "boss", doubleChance: doubleChance };
  }

  function enemyPools(act, weak) {
    // v3.6：豐富各幕野生池（含新進化階；隱藏系另由 hiddenEncounterPool 低機率插入）
    if (weak) {
      return {
        1: ["wm1", "wc1", "we1", "ws1", "wo1", "ym1", "xc1", "xe1", "xs1", "xo1", "ys1", "zc1", "ze1", "zs1", "yo1"],
        2: ["wm1", "wc1", "we1", "ws1", "wo1", "wm2", "xm1", "yc1", "ye1", "ys1", "zo1", "zm1"],
        3: ["wm2", "wc2", "we2", "ws2", "wo2", "xm2", "xc2", "xe2", "xs2", "xo2", "ym2", "zc2"]
      }[act] || ["wm1", "wc1", "we1", "ws1", "wo1"];
    }
    return {
      1: ["wm1", "wc1", "we1", "ws1", "wo1", "wm2", "wc2", "xm1", "xc1", "xe1", "xs1", "xo1", "ym1", "yc1", "ye1", "ys1", "yo1", "zm1", "zc1", "ze1", "zs1", "zo1"],
      2: ["wm2", "wc2", "we2", "ws2", "wo2", "xm2", "xc2", "xe2", "xs2", "xo2", "ym2", "yc2", "ye2", "ys2", "yo2", "zm2", "zc2", "ze2", "zs2", "zo2", "wm3", "wc3", "we3"],
      3: ["we2", "wo2", "wm3", "ws3", "wc3", "we3", "wo3", "xm3", "xc3", "xe3", "xs3", "xo3", "ym3", "yc3", "ye3", "ys3", "yo3", "zm3", "zc3", "ze3", "zs3", "zo3", "um1", "uc1", "ue1", "us1", "uo1", "xm4", "xe4"],
      4: ["m4", "c4", "e4", "s4", "o4", "m3", "c3", "e3", "xm4", "xc4", "xe4", "xs4", "xo4", "um2", "uc2", "ue2", "us2", "uo2", "wm3", "wo3", "we3"]
    }[act] || ["wm2", "wc2", "we2"];
  }

  function hiddenEncounterPool(act) {
    // 野生隱藏以高階型態出現（捉到會重置回第一階 Lv1）
    if (act <= 1) return ["hm2", "hc2", "he2", "hs2", "ho2"];
    if (act === 2) return ["hm3", "hc3", "he3", "hs3", "ho3", "hm2", "hc2"];
    if (act === 3) return ["hm3", "hc3", "he3", "hs3", "ho3", "hm4", "hc4", "he4"];
    return ["hm4", "hc4", "he4", "hs4", "ho4", "hm3", "hc3", "he3", "hs3", "ho3"];
  }

  function randomRelicId(rng, owned) {
    owned = owned || [];
    var pool = RELICS.filter(function (r) {
      if (owned.indexOf(r.id) >= 0) return false;
      if (r.id === "star_scale") return false; // finale only unless forced
      return true;
    });
    if (!pool.length) {
      pool = RELICS.filter(function (r) { return r.id !== "star_scale"; });
    }
    return pick(rng || Math.random, pool).id;
  }

  window.Climb = {
    ROWS: ROWS,
    NODE_TYPES: NODE_TYPES,
    ACT_META: ACT_META,
    RELICS: RELICS,
    mulberry32: mulberry32,
    generateAct: generateAct,
    validateAct: validateAct,
    findNode: findNode,
    flatten: flatten,
    actMeta: actMeta,
    relicById: relicById,
    difficultyFor: difficultyFor,
    enemyPools: enemyPools,
    hiddenEncounterPool: hiddenEncounterPool,
    randomRelicId: randomRelicId,
    conflictsConsecutive: conflictsConsecutive
  };
})();
