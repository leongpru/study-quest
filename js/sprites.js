/*
 * sprites.js — 原創像素精靈繪圖
 * ---------------------------------------------------------
 * 所有精靈都由程式用像素圖形（橢圓、矩形、三角形）即時畫出，
 * 沒有使用任何外部圖片或商業遊戲素材。
 * 每隻精靈先畫在 32×32 的小畫布上，再放大（關閉平滑）保持像素清晰。
 */
(function () {
  "use strict";

  var OUT = "#1d1a2b";

  function makeCanvas(w, h) {
    var c = document.createElement("canvas");
    c.width = w; c.height = h;
    return c;
  }

  function P(ctx) {
    var api = {
      ctx: ctx,
      px: function (x, y, c) { ctx.fillStyle = c; ctx.fillRect(x | 0, y | 0, 1, 1); },
      rect: function (x, y, w, h, c) { ctx.fillStyle = c; ctx.fillRect(x | 0, y | 0, w, h); },
      ell: function (cx, cy, rx, ry, c) {
        ctx.fillStyle = c;
        for (var y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) {
          for (var x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
            var dx = (x + 0.5 - cx) / rx, dy = (y + 0.5 - cy) / ry;
            if (dx * dx + dy * dy <= 1) ctx.fillRect(x, y, 1, 1);
          }
        }
      },
      tri: function (x1, y1, x2, y2, x3, y3, c) {
        var minX = Math.floor(Math.min(x1, x2, x3)), maxX = Math.ceil(Math.max(x1, x2, x3));
        var minY = Math.floor(Math.min(y1, y2, y3)), maxY = Math.ceil(Math.max(y1, y2, y3));
        function sign(ax, ay, bx, by, cx, cy) { return (ax - cx) * (by - cy) - (bx - cx) * (ay - cy); }
        ctx.fillStyle = c;
        for (var y = minY; y <= maxY; y++) {
          for (var x = minX; x <= maxX; x++) {
            var px = x + 0.5, py = y + 0.5;
            var d1 = sign(px, py, x1, y1, x2, y2);
            var d2 = sign(px, py, x2, y2, x3, y3);
            var d3 = sign(px, py, x3, y3, x1, y1);
            var neg = d1 < 0 || d2 < 0 || d3 < 0;
            var pos = d1 > 0 || d2 > 0 || d3 > 0;
            if (!(neg && pos)) ctx.fillRect(x, y, 1, 1);
          }
        }
      },
      line: function (x1, y1, x2, y2, c) {
        x1 |= 0; y1 |= 0; x2 |= 0; y2 |= 0;
        var dx = Math.abs(x2 - x1), dy = -Math.abs(y2 - y1);
        var sx = x1 < x2 ? 1 : -1, sy = y1 < y2 ? 1 : -1, err = dx + dy;
        ctx.fillStyle = c;
        for (var guard = 0; guard < 200; guard++) {
          ctx.fillRect(x1, y1, 1, 1);
          if (x1 === x2 && y1 === y2) break;
          var e2 = 2 * err;
          if (e2 >= dy) { err += dy; x1 += sx; }
          if (e2 <= dx) { err += dx; y1 += sy; }
        }
      }
    };
    return api;
  }

  // 幫所有非透明像素加上深色外框
  function outline(src, color) {
    var w = src.width, h = src.height;
    var sctx = src.getContext("2d");
    var data = sctx.getImageData(0, 0, w, h).data;
    var out = makeCanvas(w, h);
    var octx = out.getContext("2d");
    function alpha(x, y) {
      if (x < 0 || y < 0 || x >= w || y >= h) return 0;
      return data[(y * w + x) * 4 + 3];
    }
    octx.fillStyle = color;
    for (var y = 0; y < h; y++) {
      for (var x = 0; x < w; x++) {
        if (alpha(x, y) > 0) continue;
        if (alpha(x + 1, y) || alpha(x - 1, y) || alpha(x, y + 1) || alpha(x, y - 1)) octx.fillRect(x, y, 1, 1);
      }
    }
    octx.drawImage(src, 0, 0);
    return out;
  }

  function eyes(p, x1, x2, y, opt) {
    opt = opt || {};
    var w = opt.w || 2, h = opt.h || 3;
    p.rect(x1, y, w, h, "#ffffff");
    p.rect(x2, y, w, h, "#ffffff");
    p.rect(x1 + w - 1, y + 1, 1, h - 1, opt.pupil || "#15121f");
    p.rect(x2 + (opt.lookLeft ? 0 : w - 1), y + 1, 1, h - 1, opt.pupil || "#15121f");
    if (w >= 2) { p.px(x1, y, "#ffffff"); }
  }
  function blush(p, x1, x2, y, c) {
    p.rect(x1, y, 2, 1, c || "#f28b82");
    p.rect(x2, y, 2, 1, c || "#f28b82");
  }

  /* ===================== 繪製各種精靈 ===================== */
  var DRAW = {};

  // ---------- 雷：數學（鼠） ----------
  DRAW.m1 = function (p) {
    // 尾巴閃電
    p.tri(23, 22, 30, 14, 26, 20, "#f6d43a");
    p.tri(26, 19, 30, 17, 28, 12, "#f6d43a");
    p.rect(27, 12, 2, 3, "#fff4a8");
    // 耳朵
    p.ell(10, 10, 4, 4, "#f2c84b"); p.ell(21, 10, 4, 4, "#f2c84b");
    p.ell(10, 10, 2, 2, "#e88a6a"); p.ell(21, 10, 2, 2, "#e88a6a");
    // 身體
    p.ell(16, 21, 8, 7, "#f2c84b");
    p.ell(16, 23, 5, 4, "#fff1b0");
    // 頭
    p.ell(15.5, 14, 7, 6, "#f6d25a");
    p.ell(13, 12, 3, 2, "#fff0a0");
    eyes(p, 11, 18, 12);
    p.px(15, 16, "#7a3b2e"); p.px(16, 16, "#7a3b2e");
    blush(p, 9, 21, 16, "#f09a6a");
    // 腳
    p.rect(10, 27, 4, 2, "#d9a62e"); p.rect(19, 27, 4, 2, "#d9a62e");
  };
  DRAW.m2 = function (p) {
    // 閃電耳朵
    p.tri(5, 12, 9, 1, 12, 9, "#f7d23c"); p.tri(9, 1, 7, 7, 12, 5, "#fff3a0");
    p.tri(27, 12, 23, 1, 20, 9, "#f7d23c"); p.tri(23, 1, 25, 7, 20, 5, "#fff3a0");
    // 尾巴
    p.line(24, 24, 30, 20, "#e0a820"); p.line(30, 20, 27, 15, "#f7d23c"); p.line(27, 15, 31, 10, "#fff3a0");
    p.line(25, 24, 30, 21, "#f7d23c");
    // 身體
    p.ell(16, 22, 9, 7, "#f0bf36");
    p.ell(16, 24, 5, 4, "#fff0a8");
    // 頭
    p.ell(16, 14, 8, 6.5, "#f5cc45");
    // 額頭閃電紋
    p.line(15, 8, 17, 10, "#c7771a"); p.line(17, 10, 15, 11, "#c7771a");
    eyes(p, 11, 19, 12);
    p.rect(15, 16, 2, 1, "#7a3b2e");
    blush(p, 8, 22, 16, "#ef8f5a");
    p.rect(9, 27, 5, 2, "#cf9a22"); p.rect(19, 27, 5, 2, "#cf9a22");
    // 手臂
    p.ell(7, 22, 2, 3, "#f0bf36"); p.ell(25, 22, 2, 3, "#f0bf36");
  };
  DRAW.m3 = function (p) {
    // 閃電王冠
    p.tri(9, 8, 11, 1, 14, 7, "#fff07a");
    p.tri(14, 7, 16, 0, 18, 7, "#ffe040");
    p.tri(18, 7, 21, 1, 23, 8, "#fff07a");
    p.rect(9, 7, 14, 2, "#e8a820");
    // 背後電弧
    p.line(2, 18, 5, 14, "#ffe66a"); p.line(5, 14, 3, 12, "#ffe66a");
    p.line(30, 18, 27, 14, "#ffe66a"); p.line(27, 14, 29, 12, "#ffe66a");
    // 尾巴大閃電
    p.tri(24, 26, 31, 18, 27, 24, "#f7d23c"); p.tri(27, 23, 31, 21, 30, 14, "#fff3a0");
    // 耳朵
    p.tri(4, 13, 6, 4, 11, 10, "#f2c030"); p.tri(28, 13, 26, 4, 21, 10, "#f2c030");
    // 身體
    p.ell(16, 22, 10, 8, "#eab52c");
    p.ell(16, 24, 6, 5, "#fff0a8");
    p.tri(13, 21, 16, 26, 19, 21, "#e08a1a"); // 胸前閃電徽章
    // 頭
    p.ell(16, 14, 8.5, 6.5, "#f3c63c");
    eyes(p, 10, 19, 12, { w: 3 });
    p.rect(15, 17, 3, 1, "#6e3020");
    blush(p, 7, 23, 16, "#ef8a50");
    p.rect(8, 28, 6, 2, "#c8921c"); p.rect(19, 28, 6, 2, "#c8921c");
    p.ell(6, 22, 2.5, 3.5, "#eab52c"); p.ell(26, 22, 2.5, 3.5, "#eab52c");
  };

  // ---------- 水：國語（水滴） ----------
  DRAW.c1 = function (p) {
    p.tri(16, 4, 8, 17, 24, 17, "#4f9be8");
    p.ell(16, 20, 9, 8, "#4f9be8");
    p.ell(12, 18, 2, 3, "#a8d8ff");
    p.px(11, 15, "#d8f0ff");
    eyes(p, 12, 19, 18);
    p.rect(15, 23, 3, 1, "#1d4f8f");
    blush(p, 9, 22, 22, "#f4a0b0");
  };
  DRAW.c2 = function (p) {
    // 浪花冠
    p.ell(10, 8, 4, 3, "#bfe6ff"); p.ell(16, 6, 5, 4, "#d8f2ff"); p.ell(22, 8, 4, 3, "#bfe6ff");
    p.tri(16, 3, 8, 16, 24, 16, "#3d86dc");
    p.ell(16, 20, 11, 9, "#3d86dc");
    p.ell(16, 23, 7, 5, "#7fbcf2");
    // 文字波紋
    p.line(11, 24, 14, 24, "#2a64b0"); p.line(17, 24, 21, 24, "#2a64b0");
    p.ell(11, 17, 2, 3, "#bfe6ff");
    eyes(p, 11, 19, 17);
    p.rect(15, 22, 3, 1, "#173f78");
    blush(p, 8, 23, 21, "#f4a0b0");
    // 小手
    p.ell(5, 22, 2, 3, "#3d86dc"); p.ell(27, 22, 2, 3, "#3d86dc");
  };
  DRAW.c3 = function (p) {
    // 尾鰭
    p.tri(24, 24, 31, 18, 31, 28, "#2f6fc4");
    p.tri(29, 19, 31, 18, 30, 23, "#8cc8f8");
    // 身體
    p.ell(16, 22, 12, 7, "#2f6fc4");
    p.ell(15, 24, 8, 4, "#8cc8f8");
    // 背鰭
    p.tri(12, 17, 18, 10, 22, 17, "#5aa0e6");
    // 頭
    p.ell(12, 14, 9, 7.5, "#3a80d4");
    // 角
    p.line(8, 8, 5, 2, "#f0e0a0"); p.line(14, 7, 15, 1, "#f0e0a0");
    p.px(5, 2, "#fff6cc"); p.px(15, 1, "#fff6cc");
    // 鬃毛浪花
    p.ell(19, 9, 4, 3, "#cfeeff"); p.ell(22, 13, 3, 3, "#bfe6ff");
    p.ell(8, 12, 2, 2, "#a8d8ff");
    eyes(p, 7, 14, 12, { w: 2 });
    p.rect(4, 17, 4, 1, "#173f78");
    blush(p, 4, 17, 16, "#f4a0b0");
    // 腳
    p.rect(9, 27, 4, 2, "#275ea8"); p.rect(19, 27, 4, 2, "#275ea8");
  };

  // ---------- 風：英語（鳥） ----------
  DRAW.e1 = function (p) {
    // 尾羽
    p.tri(22, 20, 30, 17, 29, 23, "#5fb0a4");
    p.ell(16, 20, 8, 7, "#8fd8c8");
    p.ell(15, 22, 5, 4, "#e6fbf4");
    // 翅膀
    p.ell(20, 20, 4, 3, "#6cc0b2");
    // 頭
    p.ell(14, 13, 6.5, 6, "#9fe0d0");
    // 冠羽
    p.line(14, 7, 13, 3, "#4f9c90"); p.line(15, 7, 17, 3, "#4f9c90");
    // 嘴
    p.tri(7, 13, 10, 11, 10, 15, "#f2a93a");
    eyes(p, 11, 16, 11, { w: 2, h: 2, lookLeft: true });
    blush(p, 17, 17, 15, "#f4a0a0");
    p.rect(12, 26, 1, 3, "#d8902a"); p.rect(17, 26, 1, 3, "#d8902a");
  };
  DRAW.e2 = function (p) {
    // 展開的翅膀
    p.tri(9, 18, 0, 10, 2, 22, "#5fb0a4");
    p.tri(23, 18, 31, 10, 30, 22, "#5fb0a4");
    p.tri(8, 19, 2, 14, 3, 20, "#b8efe2");
    p.tri(24, 19, 30, 14, 29, 20, "#b8efe2");
    // 尾
    p.tri(13, 26, 10, 31, 16, 28, "#4f9c90"); p.tri(18, 26, 22, 31, 16, 28, "#4f9c90");
    p.ell(16, 20, 7, 8, "#86d2c2");
    p.ell(16, 22, 4, 5, "#e6fbf4");
    p.ell(16, 12, 6.5, 6, "#9fe0d0");
    // 頭冠
    p.tri(13, 7, 16, 1, 18, 7, "#f2d060");
    p.tri(10, 12, 6, 13, 10, 15, "#f2a93a");
    eyes(p, 12, 18, 10, { w: 2, lookLeft: false });
    p.rect(13, 26, 1, 3, "#d8902a"); p.rect(18, 26, 1, 3, "#d8902a");
  };
  DRAW.e3 = function (p) {
    // 大翅膀
    p.tri(10, 17, 0, 4, 1, 24, "#4fa89a");
    p.tri(22, 17, 31, 4, 31, 24, "#4fa89a");
    p.tri(9, 18, 2, 9, 3, 21, "#a8eadc");
    p.tri(23, 18, 30, 9, 29, 21, "#a8eadc");
    p.line(4, 12, 7, 20, "#3b8478"); p.line(28, 12, 25, 20, "#3b8478");
    // 長尾羽
    p.tri(14, 25, 8, 31, 15, 29, "#f0c850");
    p.tri(17, 25, 24, 31, 17, 29, "#7fd0c0");
    p.tri(15, 25, 16, 31, 18, 25, "#e88aa0");
    p.ell(16, 20, 7, 8, "#7fcfbe");
    p.ell(16, 22, 4, 5, "#ecfcf6");
    p.ell(16, 11, 6.5, 6, "#95dccb");
    // 三叉冠
    p.tri(10, 6, 9, 0, 13, 5, "#f0c850");
    p.tri(14, 5, 16, 0, 18, 5, "#f6dc78");
    p.tri(19, 5, 23, 0, 22, 6, "#f0c850");
    p.tri(10, 11, 5, 12, 10, 14, "#f2a93a");
    eyes(p, 12, 18, 9, { w: 2 });
    p.rect(12, 26, 2, 3, "#d8902a"); p.rect(18, 26, 2, 3, "#d8902a");
  };

  // ---------- 草：自然（蟲） ----------
  DRAW.s1 = function (p) {
    p.ell(8, 22, 5, 4, "#7cc850");
    p.ell(15, 23, 5, 4, "#8ad45a");
    p.ell(22, 21, 5, 5, "#7cc850");
    p.ell(23, 15, 6, 6, "#9ade66");
    // 芽
    p.line(23, 9, 23, 5, "#3f7f2a");
    p.ell(20, 4, 3, 2, "#5fae3c"); p.ell(26, 4, 3, 2, "#5fae3c");
    eyes(p, 20, 25, 13, { w: 2 });
    p.rect(22, 18, 2, 1, "#2c5a1c");
    blush(p, 18, 27, 17, "#f0a0a0");
    p.rect(6, 26, 2, 2, "#5a9a38"); p.rect(13, 27, 2, 2, "#5a9a38"); p.rect(20, 26, 2, 2, "#5a9a38");
  };
  DRAW.s2 = function (p) {
    // 腳
    p.line(8, 24, 4, 28, "#2f5e22"); p.line(15, 26, 14, 30, "#2f5e22"); p.line(23, 24, 27, 28, "#2f5e22");
    p.ell(15, 21, 11, 7, "#3f7a2c");
    // 葉殼
    p.ell(14, 18, 10, 6, "#6cbf4a");
    p.line(6, 19, 22, 16, "#3f7a2c");
    p.line(11, 14, 12, 19, "#4f9a36"); p.line(16, 13, 16, 18, "#4f9a36");
    // 頭
    p.ell(24, 17, 5, 5, "#8ad45a");
    p.line(25, 12, 27, 7, "#3f7a2c"); p.line(23, 12, 22, 7, "#3f7a2c");
    p.ell(28, 6, 2, 1.5, "#a8e070"); p.ell(21, 6, 2, 1.5, "#a8e070");
    eyes(p, 22, 26, 15, { w: 2, h: 2 });
    blush(p, 21, 27, 19, "#f0a0a0");
  };
  DRAW.s3 = function (p) {
    // 腳
    p.line(7, 24, 2, 29, "#274f1c"); p.line(13, 26, 11, 30, "#274f1c"); p.line(20, 26, 22, 30, "#274f1c"); p.line(25, 23, 30, 27, "#274f1c");
    p.ell(15, 21, 12, 8, "#356a26");
    p.ell(14, 18, 11, 7, "#62b444");
    p.line(4, 19, 24, 16, "#2f6422");
    // 樹冠
    p.ell(13, 8, 7, 4, "#4c9a36"); p.ell(8, 10, 4, 3, "#5fb043"); p.ell(19, 9, 5, 3, "#5fb043");
    p.rect(12, 10, 2, 4, "#6b4a26");
    // 頭
    p.ell(25, 18, 5.5, 5.5, "#86cf58");
    // 大角
    p.tri(24, 13, 20, 3, 26, 11, "#3a2a1a");
    p.tri(27, 13, 31, 4, 29, 12, "#3a2a1a");
    p.tri(21, 6, 20, 3, 23, 6, "#5a4630");
    eyes(p, 23, 27, 16, { w: 2, h: 3 });
    blush(p, 21, 28, 21, "#f0a0a0");
  };

  // ---------- 土：社會（石） ----------
  DRAW.o1 = function (p) {
    p.ell(16, 19, 10, 9, "#b58a5a");
    p.ell(12, 15, 4, 3, "#d2aa78");
    p.px(21, 24, "#8a6238"); p.px(9, 22, "#8a6238"); p.px(22, 16, "#8a6238");
    eyes(p, 11, 19, 16);
    p.rect(15, 21, 3, 1, "#4a3018");
    blush(p, 8, 22, 20, "#e08a70");
    p.rect(9, 27, 5, 2, "#8e6840"); p.rect(19, 27, 5, 2, "#8e6840");
  };
  DRAW.o2 = function (p) {
    // 背甲
    p.ell(16, 19, 12, 10, "#8a6238");
    p.ell(16, 18, 9, 8, "#c49a66");
    p.line(16, 10, 16, 26, "#8a6238"); p.line(8, 18, 24, 18, "#8a6238");
    p.ell(12, 14, 2, 1.5, "#dcb98a");
    // 頭
    p.ell(16, 12, 6, 5, "#d0a674");
    eyes(p, 12, 18, 10, { w: 2, h: 2 });
    p.rect(15, 14, 2, 1, "#4a3018");
    // 手臂
    p.ell(4, 20, 3, 4, "#b58a5a"); p.ell(28, 20, 3, 4, "#b58a5a");
    p.rect(8, 27, 6, 3, "#8e6840"); p.rect(18, 27, 6, 3, "#8e6840");
  };
  DRAW.o3 = function (p) {
    // 背上小山
    p.tri(8, 16, 15, 2, 23, 16, "#6f8f4a");
    p.tri(15, 2, 13, 6, 17, 6, "#e8e4d8");
    p.tri(17, 16, 24, 7, 30, 16, "#7f9f55");
    // 殼
    p.ell(16, 19, 14, 8, "#7a5630");
    p.ell(16, 18, 12, 6.5, "#a87a48");
    p.ell(11, 18, 3, 2.5, "#8a6238"); p.ell(17, 16, 3, 2.5, "#8a6238"); p.ell(22, 19, 3, 2.5, "#8a6238");
    // 頭
    p.ell(4, 21, 4, 3.5, "#c8a070");
    eyes(p, 2, 5, 19, { w: 1, h: 2 });
    // 腳
    p.rect(7, 25, 5, 4, "#b08a5a"); p.rect(20, 25, 5, 4, "#b08a5a");
    p.tri(28, 22, 31, 24, 28, 26, "#b08a5a");
  };

  // ---------- 野生 ----------
  DRAW.wm1 = function (p) {
    p.ell(16, 17, 9, 9, "#f6d43a");
    p.ell(13, 13, 3, 2, "#fff4a8");
    p.tri(25, 12, 30, 6, 27, 13, "#ffe66a");
    eyes(p, 12, 18, 15);
    p.rect(15, 20, 2, 1, "#7a5a10");
    blush(p, 9, 21, 19, "#f0a060");
  };
  DRAW.wm2 = function (p) {
    // 閃電環
    p.line(3, 10, 6, 14, "#fff07a"); p.line(6, 14, 3, 17, "#fff07a");
    p.line(29, 10, 26, 14, "#fff07a"); p.line(26, 14, 29, 17, "#fff07a");
    p.line(14, 2, 17, 5, "#fff07a"); p.line(17, 5, 14, 7, "#fff07a");
    p.ell(16, 18, 10, 10, "#f2c230");
    p.ell(16, 18, 7, 7, "#f8dc5a");
    p.ell(12, 13, 3, 2, "#fff6b8");
    eyes(p, 11, 18, 15, { w: 3 });
    p.line(13, 22, 15, 21, "#7a5a10"); p.line(15, 21, 17, 22, "#7a5a10"); p.line(17, 22, 19, 21, "#7a5a10");
  };
  DRAW.wc1 = function (p) {
    p.tri(24, 18, 31, 12, 31, 24, "#e88a5a");
    p.ell(15, 18, 10, 7, "#f2a06a");
    p.ell(15, 21, 7, 3, "#ffd8b8");
    p.tri(13, 11, 17, 6, 20, 12, "#e07050");
    p.ell(7, 8, 2, 2, "#cfeeff"); p.ell(11, 4, 1.5, 1.5, "#cfeeff");
    eyes(p, 9, 14, 15, { w: 2 });
    p.px(6, 19, "#9a4030");
  };
  DRAW.wc2 = function (p) {
    p.tri(23, 18, 31, 8, 31, 27, "#2f6fc4");
    p.tri(10, 11, 16, 1, 22, 11, "#5aa0e6");
    p.tri(14, 9, 16, 4, 19, 9, "#bfe6ff");
    p.ell(14, 18, 12, 8, "#3a80d4");
    p.ell(13, 21, 8, 4, "#9fd0f8");
    p.tri(12, 20, 18, 26, 20, 20, "#2f6fc4");
    eyes(p, 6, 11, 15, { w: 2 });
    p.line(3, 20, 6, 20, "#173f78");
    blush(p, 8, 8, 19, "#f4a0b0");
  };
  DRAW.we1 = function (p) {
    p.ell(10, 18, 6, 5, "#f4f8fb");
    p.ell(22, 18, 6, 5, "#f4f8fb");
    p.ell(16, 14, 7, 6, "#ffffff");
    p.ell(16, 19, 9, 5, "#e4eef5");
    eyes(p, 12, 18, 15, { w: 2 });
    p.rect(15, 19, 2, 1, "#5a6a7a");
    blush(p, 9, 21, 18, "#f4b0c0");
  };
  DRAW.we2 = function (p) {
    p.tri(6, 10, 26, 10, 17, 22, "#d6e4ee");
    p.tri(12, 21, 21, 21, 16, 30, "#c4d6e4");
    p.ell(9, 10, 6, 5, "#eef5fa");
    p.ell(23, 10, 6, 5, "#eef5fa");
    p.ell(16, 8, 8, 6, "#ffffff");
    p.line(9, 15, 22, 14, "#a8bfd0");
    p.line(12, 20, 20, 19, "#a8bfd0");
    eyes(p, 12, 18, 8, { w: 2 });
    p.rect(15, 12, 2, 1, "#5a6a7a");
    blush(p, 9, 21, 11, "#f4b0c0");
  };
  DRAW.ws1 = function (p) {
    p.rect(12, 17, 8, 10, "#f4ead2");
    p.ell(16, 27, 4, 1.5, "#f4ead2");
    p.ell(16, 15, 11, 7, "#d8483a");
    p.ell(16, 18, 11, 3, "#b8342a");
    p.ell(11, 13, 2, 1.5, "#fff4e0"); p.ell(19, 11, 2.5, 2, "#fff4e0"); p.ell(23, 15, 1.5, 1.5, "#fff4e0");
    eyes(p, 13, 18, 20, { w: 1, h: 3 });
    blush(p, 11, 20, 24, "#f0a0a0");
  };
  DRAW.ws2 = function (p) {
    p.rect(10, 17, 12, 11, "#f0e2c0");
    p.ell(7, 8, 1.5, 1.5, "#f6e27a"); p.ell(25, 6, 1.5, 1.5, "#f6e27a"); p.ell(28, 12, 1, 1, "#f6e27a"); p.ell(3, 12, 1, 1, "#f6e27a");
    p.ell(16, 14, 14, 8, "#b85ad0");
    p.ell(16, 18, 14, 3, "#8e3aa8");
    p.ell(9, 12, 2.5, 2, "#f4d8ff"); p.ell(17, 9, 3, 2, "#f4d8ff"); p.ell(24, 13, 2, 1.5, "#f4d8ff");
    eyes(p, 12, 18, 20, { w: 2, h: 3 });
    p.rect(15, 25, 3, 1, "#6a4a2a");
    blush(p, 10, 21, 24, "#f0a0a0");
  };
  DRAW.wo1 = function (p) {
    p.ell(16, 19, 10, 9, "#e0c080");
    p.ell(12, 14, 3, 2, "#f2dca8");
    p.px(20, 24, "#b89458"); p.px(10, 23, "#b89458"); p.px(23, 17, "#b89458"); p.px(14, 26, "#b89458");
    eyes(p, 11, 18, 16, { w: 2 });
    p.rect(14, 21, 4, 1, "#6a4a20");
    blush(p, 8, 22, 20, "#e0906a");
  };
  DRAW.wo2 = function (p) {
    // 仙人掌
    p.rect(15, 3, 3, 8, "#4f9a3c"); p.rect(12, 5, 3, 2, "#4f9a3c"); p.rect(12, 5, 1, 4, "#4f9a3c");
    p.rect(18, 6, 3, 2, "#4f9a3c"); p.rect(20, 4, 1, 4, "#4f9a3c");
    p.px(16, 2, "#f08aa0");
    p.ell(16, 20, 12, 9, "#c8a060");
    p.rect(6, 18, 20, 1, "#a07c40"); p.rect(8, 23, 16, 1, "#a07c40");
    p.ell(11, 14, 4, 2, "#e2c488");
    eyes(p, 10, 19, 16, { w: 2, h: 3 });
    p.rect(14, 22, 4, 1, "#5a3a18");
    p.rect(7, 27, 6, 2, "#9a7440"); p.rect(19, 27, 6, 2, "#9a7440");
  };

  // ---------- 頭目 ----------
  DRAW.b5 = function (p) {
    // 角
    p.tri(6, 9, 3, 1, 11, 7, "#4a3a38"); p.tri(26, 9, 29, 1, 21, 7, "#4a3a38");
    // 手臂
    p.rect(1, 14, 6, 12, "#5a4642"); p.rect(25, 14, 6, 12, "#5a4642");
    p.rect(0, 25, 7, 4, "#463634"); p.rect(25, 25, 7, 4, "#463634");
    // 身體
    p.rect(7, 7, 18, 21, "#6a5450");
    p.rect(8, 8, 16, 3, "#826a64");
    // 岩漿裂紋
    p.line(11, 16, 13, 19, "#ff7a2a"); p.line(13, 19, 12, 23, "#ffb040");
    p.line(20, 15, 19, 19, "#ff7a2a"); p.line(19, 19, 22, 23, "#ffb040");
    p.line(15, 25, 17, 27, "#ff7a2a");
    // 眼睛
    p.rect(10, 11, 4, 2, "#ffd24a"); p.rect(18, 11, 4, 2, "#ffd24a");
    p.rect(12, 11, 1, 2, "#c03010"); p.rect(19, 11, 1, 2, "#c03010");
    // 嘴
    p.rect(12, 15, 8, 1, "#2a1e1c");
    p.rect(8, 28, 6, 3, "#463634"); p.rect(18, 28, 6, 3, "#463634");
  };
  DRAW.b7 = function (p) {
    // 雙塔石衛：雙峰岩石巨人（原創）
    p.rect(6, 14, 8, 14, "#7a8a6a");
    p.rect(18, 12, 8, 16, "#6a7a5a");
    p.rect(10, 18, 12, 10, "#8a9a78");
    p.rect(8, 8, 6, 8, "#9aaa88");
    p.rect(18, 6, 6, 8, "#8a9a70");
    p.ell(11, 10, 2, 2, "#c8e070");
    p.ell(21, 8, 2, 2, "#c8e070");
    p.rect(14, 20, 4, 3, "#4a5a38");
    eyes(p, 12, 20, 16, { w: 2, h: 2 });
    p.rect(7, 28, 5, 2, "#4a4030");
    p.rect(20, 28, 5, 2, "#4a4030");
  };
  DRAW.b10 = function (p) {
    // 翅膀
    p.tri(9, 16, 0, 3, 2, 20, "#3a2a5a"); p.tri(9, 16, 1, 8, 4, 19, "#5a4488");
    p.tri(23, 16, 31, 3, 30, 20, "#3a2a5a"); p.tri(23, 16, 31, 8, 28, 19, "#5a4488");
    // 尾巴
    p.line(24, 25, 30, 27, "#4a3470"); p.tri(29, 25, 31, 28, 28, 29, "#7a5ab0");
    // 身體
    p.ell(16, 22, 9, 8, "#4a3470");
    p.ell(16, 24, 5, 5, "#8a70b8");
    // 頭
    p.ell(16, 12, 8, 6.5, "#543c80");
    // 角
    p.tri(9, 8, 6, 0, 13, 6, "#d8d0e8"); p.tri(23, 8, 26, 0, 19, 6, "#d8d0e8");
    // 眼
    p.rect(10, 10, 4, 2, "#ff4a5a"); p.rect(18, 10, 4, 2, "#ff4a5a");
    p.rect(12, 10, 1, 2, "#fff0a0"); p.rect(19, 10, 1, 2, "#fff0a0");
    // 嘴
    p.rect(12, 15, 8, 2, "#2a1a40");
    p.px(13, 15, "#ffffff"); p.px(18, 15, "#ffffff");
    // 爪
    p.rect(9, 28, 5, 2, "#3a2a5a"); p.rect(18, 28, 5, 2, "#3a2a5a");
  };


  // 隱藏大魔王：全知星龍（金紫星空雙翼龍）
  DRAW.b11 = function (p) {
    // 星光雙翼
    p.tri(10, 16, 0, 3, 2, 23, "#2d4b9a");
    p.tri(22, 16, 31, 3, 29, 23, "#2d4b9a");
    p.tri(10, 16, 2, 7, 4, 21, "#f2c94c");
    p.tri(22, 16, 29, 7, 27, 21, "#f2c94c");
    p.px(4, 10, "#fff8d0"); p.px(27, 10, "#fff8d0");
    p.px(5, 17, "#7fe0c8"); p.px(26, 17, "#7fe0c8");
    // 尾
    p.tri(21, 26, 30, 22, 26, 30, "#243b7a");
    p.px(29, 22, "#ffd84a");
    // 身體
    p.ell(16, 22, 7.5, 7, "#3a56a8");
    p.ell(16, 23, 4.5, 5, "#f5dc82");
    // 五科寶石胸紋
    p.px(16, 20, "#f2c230");
    p.px(14, 22, "#4a90e2");
    p.px(18, 22, "#7cc8b8");
    p.px(15, 25, "#6cbf4a");
    p.px(17, 25, "#c08a4a");
    // 頭
    p.ell(16, 11, 7.5, 6, "#4668c4");
    // 星冠角
    p.tri(10, 7, 7, 0, 13, 5, "#ffd84a");
    p.tri(22, 7, 25, 0, 19, 5, "#ffd84a");
    p.tri(16, 5, 14, 0, 18, 0, "#fff3b0");
    // 眼
    p.rect(10, 10, 4, 2, "#7fe0c8"); p.rect(18, 10, 4, 2, "#7fe0c8");
    p.rect(12, 10, 1, 2, "#ffffff"); p.rect(19, 10, 1, 2, "#ffffff");
    // 嘴
    p.rect(13, 14, 6, 2, "#1c2854");
    p.px(14, 14, "#ffffff"); p.px(17, 14, "#ffffff");
    // 爪
    p.rect(9, 28, 5, 2, "#ffd84a"); p.rect(18, 28, 5, 2, "#ffd84a");
  };

  // ---------- v3.4 新精靈（雷／水／風／草／土） ----------
  // 雷：電刺豬線
  DRAW.xm1 = function (p) {
    p.ell(16, 18, 9, 8, "#f6d43a");
    p.tri(8, 12, 5, 4, 12, 10, "#ffe66a");
    p.tri(24, 12, 27, 4, 20, 10, "#ffe66a");
    p.tri(16, 8, 14, 2, 18, 2, "#fff07a");
    p.tri(10, 22, 6, 28, 12, 26, "#e8b820");
    p.tri(22, 22, 26, 28, 20, 26, "#e8b820");
    eyes(p, 12, 18, 16, { w: 2 });
    p.rect(15, 21, 2, 1, "#7a5a10");
    blush(p, 9, 21, 20, "#f0a060");
  };
  DRAW.xm2 = function (p) {
    p.ell(16, 20, 11, 8, "#f2c230");
    p.ell(16, 14, 8, 6, "#f6d43a");
    p.tri(6, 10, 1, 2, 10, 8, "#ffe66a");
    p.tri(26, 10, 31, 2, 22, 8, "#ffe66a");
    p.tri(12, 6, 10, 0, 15, 4, "#fff07a");
    p.tri(20, 6, 22, 0, 17, 4, "#fff07a");
    p.rect(8, 26, 5, 3, "#c8921c"); p.rect(19, 26, 5, 3, "#c8921c");
    eyes(p, 11, 18, 13, { w: 2 });
    p.rect(14, 18, 4, 1, "#7a5a10");
    p.line(4, 16, 7, 14, "#fff07a"); p.line(28, 16, 25, 14, "#fff07a");
  };
  DRAW.xm3 = function (p) {
    p.ell(16, 22, 12, 7, "#eab52c");
    p.ell(14, 14, 9, 7, "#f2c230");
    // 背刺排
    p.tri(8, 12, 4, 0, 12, 10, "#fff07a");
    p.tri(14, 10, 12, 0, 17, 8, "#ffe66a");
    p.tri(20, 10, 20, 0, 24, 9, "#fff07a");
    p.tri(26, 14, 30, 2, 28, 16, "#ffe66a");
    p.tri(6, 18, 0, 10, 8, 16, "#f6d43a");
    // 牙與鼻
    eyes(p, 8, 15, 12, { w: 2 });
    p.rect(5, 17, 3, 1, "#6e3020");
    p.px(4, 16, "#ffffff"); p.px(10, 16, "#ffffff");
    p.rect(8, 27, 5, 3, "#a07818"); p.rect(18, 27, 6, 3, "#a07818");
    p.tri(26, 22, 31, 18, 31, 26, "#c8921c");
  };
  // 雷：算珠蟲
  DRAW.ym1 = function (p) {
    p.ell(8, 18, 4, 4, "#f2c230");
    p.ell(14, 16, 4, 4, "#f6d43a");
    p.ell(20, 18, 4, 4, "#f2c230");
    p.ell(26, 16, 3.5, 3.5, "#ffe66a");
    p.line(10, 18, 12, 16, "#c8921c");
    p.line(16, 16, 18, 18, "#c8921c");
    p.line(22, 18, 24, 16, "#c8921c");
    eyes(p, 6, 9, 16, { w: 1, h: 2 });
    p.px(12, 14, "#ffffff"); p.px(20, 15, "#ffffff");
  };
  DRAW.ym2 = function (p) {
    p.ell(5, 20, 3.5, 3.5, "#f2c230");
    p.ell(10, 16, 4, 4, "#f6d43a");
    p.ell(16, 14, 4.5, 4, "#f2c230");
    p.ell(22, 16, 4, 4, "#f6d43a");
    p.ell(27, 20, 3.5, 3.5, "#ffe66a");
    p.line(7, 18, 9, 16, "#a07818");
    p.line(13, 14, 14, 14, "#a07818");
    p.line(19, 14, 21, 16, "#a07818");
    p.line(24, 18, 26, 19, "#a07818");
    // 觸角
    p.line(14, 10, 12, 4, "#fff07a"); p.line(18, 10, 20, 4, "#fff07a");
    p.px(12, 4, "#ffffff"); p.px(20, 4, "#ffffff");
    eyes(p, 13, 17, 12, { w: 2 });
    p.rect(15, 16, 2, 1, "#6e3020");
  };
  // 雷：磁鐵
  DRAW.zm1 = function (p) {
    p.rect(8, 10, 5, 14, "#e05050");
    p.rect(19, 10, 5, 14, "#5080e0");
    p.rect(8, 8, 16, 5, "#c0c8d0");
    p.rect(10, 22, 3, 4, "#808890");
    p.rect(19, 22, 3, 4, "#808890");
    eyes(p, 12, 18, 12, { w: 2 });
    p.rect(15, 16, 2, 1, "#3a4050");
  };
  DRAW.zm2 = function (p) {
    p.rect(2, 8, 8, 18, "#e05050");
    p.rect(22, 8, 8, 18, "#5080e0");
    p.rect(8, 10, 16, 14, "#a8b0b8");
    p.rect(10, 6, 12, 6, "#c8d0d8");
    p.rect(12, 12, 8, 6, "#6a7380");
    eyes(p, 11, 18, 8, { w: 2, h: 2 });
    p.rect(14, 18, 4, 2, "#2a3040");
    p.rect(10, 26, 5, 4, "#5a6270"); p.rect(17, 26, 5, 4, "#5a6270");
    p.line(6, 4, 6, 8, "#fff07a"); p.line(26, 4, 26, 8, "#a0c8ff");
  };
  // 雷：公式獅
  DRAW.um1 = function (p) {
    p.ell(16, 20, 10, 8, "#f2c230");
    p.ell(16, 12, 8, 7, "#f6d43a");
    // 鬃毛閃電
    p.tri(6, 10, 0, 2, 10, 8, "#fff07a");
    p.tri(26, 10, 31, 2, 22, 8, "#fff07a");
    p.tri(10, 4, 8, 0, 14, 3, "#ffe66a");
    p.tri(22, 4, 24, 0, 18, 3, "#ffe66a");
    p.tri(16, 3, 14, 0, 18, 0, "#ffffff");
    eyes(p, 11, 18, 11, { w: 2 });
    p.rect(14, 16, 4, 1, "#6e3020");
    p.px(12, 17, "#ffffff"); p.px(19, 17, "#ffffff");
    p.rect(10, 27, 4, 3, "#c8921c"); p.rect(18, 27, 4, 3, "#c8921c");
    p.tri(24, 22, 31, 18, 28, 26, "#eab52c");
  };

  // 水：墨蝌蚪線
  DRAW.xc1 = function (p) {
    p.ell(14, 16, 7, 6, "#3a80d4");
    p.tri(20, 16, 30, 12, 28, 22, "#1d4f8f");
    p.ell(20, 18, 3, 2, "#2a64b0");
    p.ell(24, 20, 2, 2, "#1d4f8f");
    eyes(p, 10, 15, 14, { w: 2 });
    p.px(8, 18, "#a8d8ff");
    blush(p, 8, 17, 18, "#f4a0b0");
  };
  DRAW.xc2 = function (p) {
    p.ell(16, 20, 11, 8, "#2f6fc4");
    p.ell(16, 12, 8, 6, "#3a80d4");
    // 硯台背
    p.rect(10, 8, 12, 5, "#3a3a48");
    p.ell(16, 10, 4, 2, "#1a1a28");
    p.ell(16, 10, 2, 1, "#4a90e2");
    eyes(p, 11, 18, 12, { w: 2 });
    p.rect(14, 16, 4, 1, "#173f78");
    p.ell(6, 22, 3, 2, "#3a80d4"); p.ell(26, 22, 3, 2, "#3a80d4");
    blush(p, 8, 22, 15, "#f4a0b0");
  };
  DRAW.xc3 = function (p) {
    p.tri(24, 22, 31, 14, 31, 28, "#2f6fc4");
    p.ell(16, 22, 11, 7, "#3a80d4");
    p.ell(14, 13, 9, 7, "#4a90e2");
    // 書卷雲鬃
    p.ell(22, 8, 5, 3, "#cfeeff");
    p.ell(26, 12, 4, 3, "#bfe6ff");
    p.ell(8, 8, 4, 3, "#d8f2ff");
    p.line(10, 6, 6, 1, "#f0e0a0"); p.line(16, 5, 16, 0, "#f0e0a0");
    eyes(p, 9, 15, 12, { w: 2 });
    p.rect(6, 17, 4, 1, "#173f78");
    p.rect(10, 27, 4, 2, "#275ea8"); p.rect(18, 27, 4, 2, "#275ea8");
    // 墨紋
    p.line(18, 20, 22, 22, "#1d4f8f"); p.line(14, 24, 18, 24, "#1d4f8f");
  };
  DRAW.yc1 = function (p) {
    p.ell(15, 18, 10, 6, "#f4ead2");
    p.rect(8, 15, 14, 1, "#c9bd97");
    p.rect(8, 19, 14, 1, "#c9bd97");
    p.tri(24, 18, 31, 12, 31, 24, "#e8d8b0");
    eyes(p, 9, 14, 16, { w: 2 });
    p.px(6, 14, "#4a90e2");
    blush(p, 8, 18, 20, "#f4a0b0");
  };
  DRAW.yc2 = function (p) {
    p.ell(15, 20, 13, 8, "#4a90e2");
    p.ell(14, 22, 9, 5, "#8cc8f8");
    p.tri(26, 18, 31, 10, 31, 26, "#2f6fc4");
    // 背上的書
    p.rect(10, 8, 12, 8, "#f4ead2");
    p.rect(16, 8, 1, 8, "#c9bd97");
    p.line(11, 11, 15, 11, "#8a7a50"); p.line(17, 11, 21, 11, "#8a7a50");
    eyes(p, 6, 11, 18, { w: 2 });
    p.rect(4, 22, 3, 1, "#173f78");
    p.ell(8, 10, 2, 2, "#cfeeff");
  };
  DRAW.zc1 = function (p) {
    p.ell(16, 18, 7, 8, "#a8d8ff");
    p.ell(16, 14, 6, 5, "#cfeeff");
    p.tri(16, 6, 12, 14, 20, 14, "#7fbcf2");
    p.ell(16, 26, 3, 2, "#4a90e2");
    eyes(p, 12, 18, 15, { w: 2 });
    p.rect(15, 20, 2, 1, "#1d4f8f");
    blush(p, 10, 20, 19, "#f4a0b0");
    p.px(10, 24, "#cfeeff"); p.px(22, 22, "#cfeeff");
  };
  DRAW.zc2 = function (p) {
    // 裙擺水波
    p.ell(10, 26, 5, 3, "#7fbcf2");
    p.ell(16, 28, 6, 3, "#a8d8ff");
    p.ell(22, 26, 5, 3, "#7fbcf2");
    p.ell(16, 20, 8, 7, "#cfeeff");
    p.ell(16, 12, 7, 6, "#e8f6ff");
    // 月冠
    p.ell(16, 6, 5, 3, "#fff8d0");
    p.ell(16, 7, 3, 2, "#cfeeff");
    eyes(p, 12, 18, 11, { w: 2 });
    p.rect(15, 15, 2, 1, "#1d4f8f");
    blush(p, 10, 20, 14, "#f4a0b0");
    p.ell(6, 18, 2, 3, "#a8d8ff"); p.ell(26, 18, 2, 3, "#a8d8ff");
  };
  DRAW.uc1 = function (p) {
    p.ell(16, 20, 13, 10, "#d8c8a0");
    p.ell(16, 20, 10, 8, "#f0e2c0");
    p.ell(16, 18, 7, 6, "#a8d8ff");
    p.ell(16, 16, 4, 3, "#cfeeff");
    // 貝紋
    p.line(8, 14, 12, 24, "#b89458");
    p.line(24, 14, 20, 24, "#b89458");
    p.line(16, 10, 16, 28, "#b89458");
    eyes(p, 12, 18, 15, { w: 2 });
    p.rect(15, 19, 2, 1, "#1d4f8f");
  };

  // 風：紙鳶線
  DRAW.xe1 = function (p) {
    p.tri(16, 6, 6, 20, 26, 20, "#f4a0b0");
    p.line(16, 20, 16, 28, "#c08090");
    p.tri(16, 24, 12, 30, 16, 28, "#7cc8b8");
    p.tri(16, 24, 20, 30, 16, 28, "#f2c230");
    eyes(p, 12, 18, 14, { w: 2 });
    p.rect(15, 17, 2, 1, "#5a6a7a");
  };
  DRAW.xe2 = function (p) {
    p.tri(8, 16, 16, 4, 16, 18, "#f4f8fb");
    p.tri(24, 16, 16, 4, 16, 18, "#e4eef5");
    p.tri(10, 22, 16, 18, 16, 28, "#c4d6e4");
    p.tri(22, 22, 16, 18, 16, 28, "#d6e4ee");
    p.line(16, 28, 16, 31, "#7cc8b8");
    eyes(p, 12, 17, 12, { w: 2 });
    p.rect(15, 15, 2, 1, "#5a6a7a");
    blush(p, 10, 19, 14, "#f4b0c0");
  };
  DRAW.xe3 = function (p) {
    p.tri(8, 14, 0, 4, 10, 18, "#f4a0b0");
    p.tri(24, 14, 31, 4, 22, 18, "#7cc8b8");
    p.tri(10, 12, 16, 2, 16, 16, "#fff8f0");
    p.tri(22, 12, 16, 2, 16, 16, "#f0e8e0");
    p.ell(16, 18, 7, 6, "#e4eef5");
    p.tri(12, 22, 16, 30, 20, 22, "#c4d6e4");
    // 彩羽
    p.line(4, 8, 8, 12, "#f2c230"); p.line(28, 8, 24, 12, "#4a90e2");
    eyes(p, 12, 18, 15, { w: 2 });
    p.rect(15, 19, 2, 1, "#5a6a7a");
    p.px(8, 6, "#ffffff"); p.px(24, 6, "#ffffff");
  };
  DRAW.ye1 = function (p) {
    p.ell(16, 20, 9, 7, "#d8d0e8");
    p.ell(16, 12, 7, 6, "#e8e0f0");
    p.tri(10, 8, 8, 2, 13, 7, "#d8d0e8");
    p.tri(22, 8, 24, 2, 19, 7, "#d8d0e8");
    // 風鈴
    p.line(16, 18, 16, 24, "#c0b0d0");
    p.ell(16, 25, 2, 2, "#f2c230");
    eyes(p, 12, 18, 11, { w: 2 });
    p.rect(15, 15, 2, 1, "#5a4a70");
    p.rect(10, 26, 4, 2, "#b0a0c0"); p.rect(18, 26, 4, 2, "#b0a0c0");
    blush(p, 10, 20, 14, "#f4b0c0");
  };
  DRAW.ye2 = function (p) {
    p.ell(15, 20, 11, 7, "#8a70b8");
    p.ell(14, 12, 8, 6, "#a088c8");
    p.tri(6, 10, 0, 4, 10, 12, "#6a5098");
    p.tri(8, 8, 4, 0, 12, 6, "#c4b0e0");
    p.tri(20, 8, 24, 0, 18, 6, "#c4b0e0");
    // 風紋
    p.line(22, 16, 30, 12, "#d6e4ee");
    p.line(22, 20, 30, 22, "#d6e4ee");
    eyes(p, 9, 15, 10, { w: 2 });
    p.rect(7, 15, 3, 1, "#2a1a40");
    p.px(6, 14, "#ffffff");
    p.rect(8, 26, 5, 3, "#5a4488"); p.rect(16, 26, 5, 3, "#5a4488");
    p.tri(24, 24, 31, 20, 28, 28, "#6a5098");
  };
  DRAW.ze1 = function (p) {
    p.ell(16, 17, 9, 9, "#cfeeff");
    p.ell(16, 17, 7, 7, "#e8f6ff");
    p.ell(12, 14, 2, 2, "#ffffff");
    eyes(p, 12, 18, 15, { w: 2 });
    p.rect(15, 20, 2, 1, "#5a6a7a");
    blush(p, 10, 20, 19, "#f4b0c0");
    p.px(24, 10, "#a8d8ff"); p.px(8, 22, "#a8d8ff");
  };
  DRAW.ze2 = function (p) {
    p.ell(10, 14, 5, 4, "#cfeeff");
    p.ell(22, 14, 5, 4, "#cfeeff");
    p.ell(16, 18, 8, 7, "#e8f6ff");
    p.tri(8, 20, 2, 28, 12, 24, "#7cc8b8");
    p.tri(24, 20, 30, 28, 20, 24, "#7cc8b8");
    p.tri(16, 8, 12, 14, 20, 14, "#bfe6ff");
    eyes(p, 12, 18, 16, { w: 2 });
    p.rect(15, 20, 2, 1, "#5a6a7a");
    blush(p, 10, 20, 19, "#f4b0c0");
  };
  DRAW.ue1 = function (p) {
    p.ell(16, 20, 9, 8, "#c08a4a");
    p.ell(16, 12, 8, 7, "#d4a060");
    // 字典翅膀
    p.rect(2, 12, 8, 12, "#f4ead2");
    p.rect(22, 12, 8, 12, "#f4ead2");
    p.line(6, 14, 6, 22, "#c9bd97");
    p.line(26, 14, 26, 22, "#c9bd97");
    p.line(3, 16, 9, 16, "#8a7a50"); p.line(23, 16, 29, 16, "#8a7a50");
    p.tri(12, 6, 10, 0, 14, 4, "#8a6a40");
    p.tri(20, 6, 22, 0, 18, 4, "#8a6a40");
    eyes(p, 12, 18, 11, { w: 2, h: 3 });
    p.rect(15, 16, 2, 1, "#4a3020");
    p.rect(12, 27, 3, 2, "#6a4a28"); p.rect(17, 27, 3, 2, "#6a4a28");
  };

  // 草：種子鼠線
  DRAW.xs1 = function (p) {
    p.ell(16, 20, 9, 7, "#8bc34a");
    p.ell(16, 13, 7, 6, "#a5d66a");
    p.tri(10, 8, 8, 2, 13, 7, "#6cbf4a");
    p.tri(22, 8, 24, 2, 19, 7, "#6cbf4a");
    // 腮幫種子
    p.ell(8, 18, 3, 3, "#c08a4a");
    p.ell(24, 18, 3, 3, "#c08a4a");
    eyes(p, 12, 18, 12, { w: 2 });
    p.rect(15, 16, 2, 1, "#2f6e22");
    p.rect(11, 26, 3, 2, "#5a8a30"); p.rect(18, 26, 3, 2, "#5a8a30");
    blush(p, 10, 20, 15, "#f0a0a0");
  };
  DRAW.xs2 = function (p) {
    p.ell(15, 20, 10, 7, "#6cbf4a");
    p.ell(14, 12, 8, 6, "#8bc34a");
    p.tri(8, 8, 4, 0, 12, 6, "#a5d66a");
    p.tri(20, 8, 24, 0, 18, 6, "#a5d66a");
    // 芽尾
    p.tri(24, 18, 31, 10, 28, 24, "#4f9a3c");
    p.ell(29, 10, 2, 2, "#8bc34a");
    eyes(p, 10, 16, 10, { w: 2 });
    p.rect(12, 15, 3, 1, "#2f6e22");
    p.rect(9, 26, 4, 3, "#4f9a3c"); p.rect(16, 26, 4, 3, "#4f9a3c");
  };
  DRAW.xs3 = function (p) {
    p.ell(15, 20, 10, 8, "#4f9a3c");
    p.ell(14, 12, 8, 7, "#6cbf4a");
    // 九葉尾暗示：多片葉
    p.tri(22, 14, 31, 6, 28, 18, "#8bc34a");
    p.tri(24, 18, 31, 14, 30, 24, "#a5d66a");
    p.tri(22, 22, 30, 26, 24, 28, "#6cbf4a");
    p.tri(8, 6, 4, 0, 12, 5, "#a5d66a");
    p.tri(20, 6, 24, 0, 18, 5, "#a5d66a");
    p.tri(14, 4, 12, 0, 16, 0, "#c8e070");
    eyes(p, 9, 15, 10, { w: 2 });
    p.rect(11, 15, 3, 1, "#2f6e22");
    p.rect(8, 27, 5, 3, "#3a7a28"); p.rect(16, 27, 5, 3, "#3a7a28");
    p.px(26, 8, "#ffffff"); p.px(28, 16, "#ffffff");
  };
  DRAW.ys1 = function (p) {
    p.rect(14, 18, 4, 10, "#8bc34a");
    p.ell(16, 14, 9, 7, "#f080a0");
    p.ell(16, 14, 5, 4, "#ffb0c8");
    p.ell(10, 12, 2, 2, "#cfeeff");
    p.ell(22, 11, 2, 2, "#cfeeff");
    p.ell(16, 8, 2, 2, "#cfeeff");
    eyes(p, 12, 18, 20, { w: 1, h: 2 });
    blush(p, 11, 19, 24, "#f0a0a0");
  };
  DRAW.ys2 = function (p) {
    p.rect(13, 18, 6, 10, "#6cbf4a");
    p.ell(16, 12, 12, 8, "#b85ad0");
    p.ell(16, 12, 7, 5, "#e0a0f0");
    p.ell(8, 8, 2, 2, "#f6e27a");
    p.ell(24, 7, 2, 2, "#f6e27a");
    p.ell(16, 4, 2, 2, "#7fe0c8");
    p.ell(4, 14, 2, 2, "#f080a0");
    p.ell(28, 14, 2, 2, "#f080a0");
    eyes(p, 11, 18, 18, { w: 2 });
    p.rect(15, 22, 2, 1, "#4a2060");
    blush(p, 9, 21, 22, "#f0a0a0");
  };
  DRAW.zs1 = function (p) {
    p.ell(16, 22, 9, 7, "#e8d8b0");
    p.ell(16, 14, 7, 6, "#f0e2c0");
    // 竹筍帽
    p.tri(16, 2, 8, 14, 24, 14, "#8bc34a");
    p.line(12, 10, 20, 10, "#4f9a3c");
    p.line(13, 7, 19, 7, "#4f9a3c");
    eyes(p, 12, 18, 14, { w: 2 });
    p.rect(15, 18, 2, 1, "#6a4a20");
    p.rect(11, 28, 4, 2, "#c8a060"); p.rect(17, 28, 4, 2, "#c8a060");
    blush(p, 10, 20, 17, "#e0906a");
  };
  DRAW.zs2 = function (p) {
    p.ell(16, 20, 11, 9, "#f4f4f0");
    p.ell(16, 12, 8, 7, "#ffffff");
    p.ell(10, 14, 3, 3, "#2a2a2a");
    p.ell(22, 14, 3, 3, "#2a2a2a");
    // 竹子
    p.rect(26, 6, 4, 20, "#6cbf4a");
    p.rect(26, 10, 4, 1, "#4f9a3c");
    p.rect(26, 16, 4, 1, "#4f9a3c");
    p.ell(28, 5, 2, 2, "#8bc34a");
    eyes(p, 12, 18, 12, { w: 2 });
    p.rect(15, 16, 2, 1, "#4a4a4a");
    p.ell(16, 20, 3, 2, "#2a2a2a");
    p.rect(10, 28, 5, 2, "#c0c0b8"); p.rect(17, 28, 5, 2, "#c0c0b8");
    blush(p, 8, 22, 15, "#f0a0a0");
  };
  DRAW.us1 = function (p) {
    p.rect(10, 10, 12, 18, "#8a6a40");
    p.rect(8, 6, 16, 6, "#6a4a28");
    // 樹冠
    p.ell(16, 6, 12, 6, "#4f9a3c");
    p.ell(8, 8, 5, 4, "#6cbf4a");
    p.ell(24, 8, 5, 4, "#6cbf4a");
    // 年輪
    p.ell(16, 18, 5, 5, "#c8a060");
    p.ell(16, 18, 3, 3, "#a07840");
    p.ell(16, 18, 1, 1, "#6a4a28");
    eyes(p, 11, 18, 12, { w: 2 });
    p.rect(14, 22, 4, 1, "#3a2a18");
    p.rect(10, 28, 5, 2, "#5a3a20"); p.rect(17, 28, 5, 2, "#5a3a20");
  };

  // 土：泥偶線
  DRAW.xo1 = function (p) {
    p.ell(16, 20, 8, 8, "#c08a4a");
    p.ell(16, 12, 7, 6, "#d4a060");
    eyes(p, 12, 18, 11, { w: 2 });
    p.rect(14, 15, 4, 2, "#6e4520");
    p.px(13, 15, "#ffffff"); p.px(18, 15, "#ffffff");
    p.rect(10, 26, 4, 3, "#a07038"); p.rect(18, 26, 4, 3, "#a07038");
    blush(p, 10, 20, 14, "#e0906a");
  };
  DRAW.xo2 = function (p) {
    p.rect(10, 12, 12, 14, "#c08a4a");
    p.rect(11, 6, 10, 8, "#d4a060");
    // 盔
    p.rect(10, 4, 12, 4, "#8a6030");
    p.rect(14, 2, 4, 3, "#6e4520");
    eyes(p, 12, 18, 10, { w: 2 });
    p.rect(14, 14, 4, 1, "#4a3020");
    p.rect(6, 14, 4, 8, "#a07038"); p.rect(22, 14, 4, 8, "#a07038");
    p.rect(10, 26, 5, 4, "#8a6030"); p.rect(17, 26, 5, 4, "#8a6030");
  };
  DRAW.xo3 = function (p) {
    p.rect(9, 12, 14, 14, "#a07038");
    p.rect(10, 6, 12, 8, "#c08a4a");
    p.rect(8, 2, 16, 5, "#6e4520");
    p.rect(14, 0, 4, 3, "#f2c230");
    // 盾
    p.ell(4, 18, 4, 6, "#8a6030");
    p.line(4, 14, 4, 22, "#f2c230");
    // 戟
    p.line(28, 4, 28, 26, "#c0c8d0");
    p.tri(28, 4, 24, 10, 32, 10, "#f2c230");
    eyes(p, 12, 18, 9, { w: 2 });
    p.rect(14, 13, 4, 1, "#3a2a18");
    p.rect(10, 26, 5, 4, "#5a3a20"); p.rect(17, 26, 5, 4, "#5a3a20");
  };
  DRAW.yo1 = function (p) {
    p.ell(16, 20, 8, 7, "#d4a060");
    p.ell(16, 13, 6, 5, "#e0b878");
    // 銅錢
    p.ell(16, 22, 5, 5, "#f2c230");
    p.ell(16, 22, 3, 3, "#c08a4a");
    p.rect(15, 20, 2, 4, "#c08a4a");
    eyes(p, 12, 17, 11, { w: 2 });
    p.rect(14, 15, 3, 1, "#6e4520");
    p.tri(10, 8, 8, 3, 12, 7, "#d4a060");
    p.tri(22, 8, 24, 3, 20, 7, "#d4a060");
    blush(p, 10, 19, 14, "#e0906a");
  };
  DRAW.yo2 = function (p) {
    p.rect(8, 10, 16, 16, "#c08a4a");
    p.rect(9, 11, 14, 6, "#e0b878");
    p.rect(12, 14, 8, 5, "#5a3a20");
    p.ell(16, 16, 2, 2, "#f2c230");
    // 腳
    p.rect(10, 26, 4, 4, "#8a6030"); p.rect(18, 26, 4, 4, "#8a6030");
    eyes(p, 11, 18, 8, { w: 2 });
    p.rect(14, 12, 4, 1, "#4a3020");
    p.rect(8, 6, 3, 4, "#f2c230"); p.rect(21, 6, 3, 4, "#f2c230");
  };
  DRAW.zo1 = function (p) {
    p.ell(16, 20, 10, 6, "#8bc34a");
    p.ell(12, 14, 6, 5, "#a5d66a");
    p.tri(22, 18, 30, 14, 28, 24, "#6cbf4a");
    // 地圖斑
    p.px(14, 20, "#c08a4a"); p.px(18, 19, "#c08a4a"); p.px(16, 22, "#4a90e2");
    eyes(p, 9, 13, 12, { w: 2 });
    p.rect(8, 16, 2, 1, "#2f6e22");
    p.rect(8, 24, 3, 2, "#4f9a3c"); p.rect(14, 24, 3, 2, "#4f9a3c");
  };
  DRAW.zo2 = function (p) {
    p.ell(14, 20, 10, 7, "#6cbf4a");
    p.ell(12, 12, 7, 6, "#8bc34a");
    // 翼膜
    p.tri(20, 14, 31, 6, 28, 20, "#c08a4a");
    p.tri(20, 18, 30, 22, 24, 24, "#d4a060");
    p.tri(24, 20, 31, 16, 30, 26, "#4f9a3c");
    eyes(p, 8, 13, 10, { w: 2 });
    p.rect(6, 15, 3, 1, "#2f6e22");
    p.px(10, 18, "#4a90e2"); p.px(14, 20, "#c08a4a");
    p.rect(8, 26, 4, 3, "#4f9a3c"); p.rect(14, 26, 4, 3, "#4f9a3c");
    p.tri(4, 8, 2, 2, 8, 6, "#a5d66a");
  };
  DRAW.uo1 = function (p) {
    p.rect(8, 6, 16, 22, "#a09080");
    p.rect(6, 4, 20, 4, "#8a7a68");
    // 碑文
    p.line(11, 12, 21, 12, "#5a4a38");
    p.line(11, 16, 21, 16, "#5a4a38");
    p.line(11, 20, 18, 20, "#5a4a38");
    eyes(p, 11, 18, 8, { w: 2, h: 2 });
    p.rect(14, 24, 4, 2, "#3a3028");
    p.rect(8, 28, 6, 2, "#6a5a48"); p.rect(18, 28, 6, 2, "#6a5a48");
    p.px(16, 14, "#f2c230");
  };

  // ---------- 訓練家 ----------
  DRAW.trainer = function (p) {
    // 背包
    p.rect(7, 18, 3, 8, "#3a6ab0");
    // 腿
    p.rect(12, 25, 3, 5, "#3a4a7a"); p.rect(18, 25, 3, 5, "#3a4a7a");
    p.rect(11, 29, 4, 2, "#e8e0d0"); p.rect(18, 29, 4, 2, "#e8e0d0");
    // 身體
    p.rect(10, 17, 12, 9, "#e0584a");
    p.rect(15, 17, 2, 9, "#f4e8d0");
    // 手臂
    p.rect(8, 18, 2, 6, "#f0c8a0"); p.rect(22, 18, 2, 6, "#f0c8a0");
    // 頭
    p.ell(16, 11, 6, 6, "#f4cba4");
    // 頭髮
    p.ell(16, 7, 6.5, 3.5, "#3a2a22");
    p.rect(10, 7, 2, 5, "#3a2a22"); p.rect(20, 7, 2, 5, "#3a2a22");
    // 帽子
    p.ell(16, 5, 7, 3, "#f2f0e6");
    p.rect(9, 6, 14, 2, "#3a78c8");
    p.rect(20, 6, 7, 2, "#2a5a9a");
    eyes(p, 13, 18, 10, { w: 1, h: 2 });
    p.rect(15, 14, 2, 1, "#b0604a");
  };

  // 捕捉球（原創設計：木紋精靈球）
  DRAW.orb = function (p) {
    p.ell(16, 16, 11, 11, "#c8874a");
    p.ell(16, 16, 11, 4, "#c8874a");
    p.rect(5, 15, 22, 3, "#3a2a22");
    p.ell(16, 11, 8, 5, "#e8a868");
    p.ell(16, 21, 8, 4, "#f0d8a8");
    p.ell(16, 16, 3, 3, "#3a2a22");
    p.ell(16, 16, 1.5, 1.5, "#7fe0c8");
    p.ell(11, 9, 2, 1.5, "#fff0d0");
  };

  var cache = {};
  function render(name) {
    if (cache[name]) return cache[name];
    var c = makeCanvas(32, 32);
    var ctx = c.getContext("2d");
    var fn = DRAW[name] || DRAW.o1;
    fn(P(ctx));
    var outlined = outline(c, OUT);
    cache[name] = outlined;
    return outlined;
  }

  /**
   * 把精靈畫到目標 canvas。
   * opts: { scale, flip, flash (0~1 白色閃光), silhouette, tint }
   */
  function draw(target, name, opts) {
    opts = opts || {};
    var img = render(name);
    var scale = opts.scale || Math.max(1, Math.floor(target.width / 32));
    var ctx = target.getContext("2d");
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, target.width, target.height);
    var dw = 32 * scale, dh = 32 * scale;
    var ox = Math.floor((target.width - dw) / 2);
    var oy = Math.floor((target.height - dh) / 2) + (opts.dy || 0);

    var src = img;
    if (opts.flash || opts.silhouette) {
      var tmp = makeCanvas(32, 32);
      var tctx = tmp.getContext("2d");
      tctx.drawImage(img, 0, 0);
      tctx.globalCompositeOperation = "source-in";
      tctx.fillStyle = opts.silhouette ? (opts.tint || "#1d1a2b") : "#ffffff";
      if (opts.flash && !opts.silhouette) tctx.globalAlpha = Math.min(1, opts.flash);
      tctx.fillRect(0, 0, 32, 32);
      if (opts.flash && !opts.silhouette) {
        var base = makeCanvas(32, 32);
        base.getContext("2d").drawImage(img, 0, 0);
        base.getContext("2d").drawImage(tmp, 0, 0);
        src = base;
      } else {
        src = tmp;
      }
    }
    ctx.save();
    if (opts.flip) {
      ctx.translate(target.width, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(src, ox, oy, dw, dh);
    ctx.restore();
  }

  function spriteCanvas(name, scale, opts) {
    var c = makeCanvas(32 * scale, 32 * scale);
    c.className = "sprite";
    var o = opts || {};
    o.scale = scale;
    draw(c, name, o);
    c.setAttribute("data-sprite", name);
    return c;
  }

  window.Sprites = {
    draw: draw,
    render: render,
    spriteCanvas: spriteCanvas,
    names: function () { return Object.keys(DRAW); }
  };
})();
