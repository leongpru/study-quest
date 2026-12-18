/*
 * config.js — 遊戲設定（方便日後調整）
 * ---------------------------------------------------------
 * 想改進化門檻、傷害倍率、捕捉條件，只要改呢個檔就得。
 * 所有檔案都用傳統 <script> 載入，直接雙擊 index.html 都用得。
 */
(function () {
  "use strict";

  var CONFIG = {
    GAME_TITLE: "學識精靈地下城",
    SAVE_KEY: "xueshi-jingling-dungeon-save-v1",
    SAVE_VERSION: 1,

    DEFAULT_TRAINER_NAME: "小宇",

    PARTY_MAX: 6,          // 隊伍最多帶 6 隻
    TOTAL_FLOORS: 10,      // 主線地下城 10 層
    MID_BOSS_FLOOR: 5,     // 中段頭目
    FINAL_BOSS_FLOOR: 10,  // 最終頭目

    // 進化門檻：累積「答對該精靈所屬科目」的題數
    EVOLUTION: {
      STAGE2: 5,   // 第 1 階段 → 第 2 階段：該科累積答對 5 題
      STAGE3: 12   // 第 2 階段 → 第 3 階段：該科累積答對 12 題
    },

    // 屬性相剋倍率
    TYPE_MULTIPLIER: {
      SUPER: 1.5,     // 效果絕佳
      NOT_VERY: 0.75, // 效果不太好
      NORMAL: 1.0
    },

    SECOND_TRY_FACTOR: 0.5,     // 第二次才答對：效果減半
    SECOND_TRY_CAPTURE_RATE: 0.6, // 第二次才答對的捕捉成功率（60%）
    CAPTURE_HP_RATIO: 0.3,      // 敵方 HP 低於 30% 才可捕捉

    DEFEND_REDUCTION: 0.5,      // 首次答對防禦：敵人傷害變 50%
    DEFEND_REDUCTION_HALF: 0.75,// 第二次答對防禦（減半效果）：敵人傷害變 75%
    DEFEND_FOCUS_GAIN: 1,       // 防禦成功獲得的「專注」
    FOCUS_DAMAGE_BONUS: 0.25,   // 每點專注令下一次攻擊 +25%

    HEAL_RATIO: 0.35,           // 治療回復最大 HP 的 35%
    WATER_HEAL_BONUS: 0.10,     // 抽到國語（水）題時額外 +10%

    DAMAGE_RANDOM_MIN: 0.9,
    DAMAGE_RANDOM_MAX: 1.1,

    RECENT_QUESTION_MEMORY: 8   // 避免最近出過的題目重複出現
  };

  // 五科 ↔ 屬性
  var SUBJECTS = {
    math:    { key: "math",    name: "數學",     element: "thunder", elementName: "雷", color: "#f2c230", dark: "#8a6410" },
    chinese: { key: "chinese", name: "國語",     element: "water",   elementName: "水", color: "#4a90e2", dark: "#1d4f8f" },
    english: { key: "english", name: "英語",     element: "wind",    elementName: "風", color: "#7cc8b8", dark: "#2f7568" },
    science: { key: "science", name: "自然科學", element: "grass",   elementName: "草", color: "#6cbf4a", dark: "#2f6e22" },
    social:  { key: "social",  name: "社會",     element: "earth",   elementName: "土", color: "#c08a4a", dark: "#6e4520" }
  };
  var SUBJECT_ORDER = ["math", "chinese", "english", "science", "social"];

  // 屬性相剋：key 剋 value（key 攻擊 value 時效果絕佳）
  // 草(自然)剋土(社會) → 土(社會)剋雷(數學) → 雷(數學)剋水(國語) → 水(國語)剋風(英語) → 風(英語)剋草(自然)
  var ELEMENT_BEATS = {
    grass: "earth",
    earth: "thunder",
    thunder: "water",
    water: "wind",
    wind: "grass"
  };

  var ELEMENT_SUBJECT = {
    thunder: "math", water: "chinese", wind: "english", grass: "science", earth: "social"
  };

  /*
   * 精靈種族
   * line: starter（初始精靈進化線）／wild（地下城野生精靈）／boss（頭目）
   * sprite: sprites.js 入面的繪圖名稱
   */
  var SPECIES = {
    // ---- 初始精靈（五選一）----
    m1: { id: "m1", name: "電光鼠",   subject: "math",    line: "starter", stage: 1, evolvesTo: "m2", sprite: "m1", desc: "尾巴像閃電的小老鼠，一興奮就會冒出小火花。" },
    m2: { id: "m2", name: "雷電鼠",   subject: "math",    line: "starter", stage: 2, evolvesTo: "m3", sprite: "m2", desc: "耳朵變成閃電形狀，跑起來會留下電光。" },
    m3: { id: "m3", name: "霹靂雷鼠", subject: "math",    line: "starter", stage: 3, evolvesTo: null, sprite: "m3", desc: "頭上戴著閃電王冠的雷之王者，氣勢十足。" },

    c1: { id: "c1", name: "水滴仔",   subject: "chinese", line: "starter", stage: 1, evolvesTo: "c2", sprite: "c1", desc: "圓滾滾的小水滴，個性溫柔，喜歡說故事。" },
    c2: { id: "c2", name: "浪花獸",   subject: "chinese", line: "starter", stage: 2, evolvesTo: "c3", sprite: "c2", desc: "頭上長出浪花，身上的花紋像一圈圈文字。" },
    c3: { id: "c3", name: "滄海龍",   subject: "chinese", line: "starter", stage: 3, evolvesTo: null, sprite: "c3", desc: "能在大海中悠游的水龍，據說記得所有的詩。" },

    e1: { id: "e1", name: "微風雀",   subject: "english", line: "starter", stage: 1, evolvesTo: "e2", sprite: "e1", desc: "小小的雀鳥，啾啾聲聽起來像在說英文。" },
    e2: { id: "e2", name: "疾風鷹",   subject: "english", line: "starter", stage: 2, evolvesTo: "e3", sprite: "e2", desc: "翅膀變長，能乘著風飛得又快又遠。" },
    e3: { id: "e3", name: "天翔風凰", subject: "english", line: "starter", stage: 3, evolvesTo: null, sprite: "e3", desc: "展開巨大羽翼的風之王，羽毛像彩帶一樣飄動。" },

    s1: { id: "s1", name: "嫩芽蟲",   subject: "science", line: "starter", stage: 1, evolvesTo: "s2", sprite: "s1", desc: "頭上頂著一片嫩芽的毛毛蟲，喜歡曬太陽。" },
    s2: { id: "s2", name: "葉甲蟲",   subject: "science", line: "starter", stage: 2, evolvesTo: "s3", sprite: "s2", desc: "背上的葉子變成硬殼，像穿了綠色盔甲。" },
    s3: { id: "s3", name: "森林甲蟲王", subject: "science", line: "starter", stage: 3, evolvesTo: null, sprite: "s3", desc: "頭上長出大角與樹冠，是森林裡的守護者。" },

    o1: { id: "o1", name: "小石怪",   subject: "social",  line: "starter", stage: 1, evolvesTo: "o2", sprite: "o1", desc: "圓圓的小石頭，愛聽各地的歷史故事。" },
    o2: { id: "o2", name: "岩甲獸",   subject: "social",  line: "starter", stage: 2, evolvesTo: "o3", sprite: "o2", desc: "身上覆蓋岩石甲片，走起路來咚咚作響。" },
    o3: { id: "o3", name: "大地岩龜", subject: "social",  line: "starter", stage: 3, evolvesTo: null, sprite: "o3", desc: "背上馱著一座小山的巨龜，穩重又可靠。" },

    // ---- 地下城野生精靈 ----
    wm1: { id: "wm1", name: "電球仔",   subject: "math",    line: "wild", stage: 1, evolvesTo: "wm2", sprite: "wm1", desc: "漂浮在空中的黃色電球，會發出劈啪聲。" },
    wm2: { id: "wm2", name: "閃電球",   subject: "math",    line: "wild", stage: 2, evolvesTo: null,  sprite: "wm2", desc: "周圍纏繞閃電的電球，脾氣有點急。" },
    wc1: { id: "wc1", name: "泡泡魚",   subject: "chinese", line: "wild", stage: 1, evolvesTo: "wc2", sprite: "wc1", desc: "住在地下湖的小魚，會吐出泡泡。" },
    wc2: { id: "wc2", name: "波濤魚",   subject: "chinese", line: "wild", stage: 2, evolvesTo: null,  sprite: "wc2", desc: "背鰭像浪花一樣高高豎起的藍色大魚。" },
    we1: { id: "we1", name: "雲朵精",   subject: "english", line: "wild", stage: 1, evolvesTo: "we2", sprite: "we1", desc: "軟綿綿的小雲朵，一陣風就能把它吹走。" },
    we2: { id: "we2", name: "旋風雲",   subject: "english", line: "wild", stage: 2, evolvesTo: null,  sprite: "we2", desc: "身體捲成旋風的雲，轉起來呼呼響。" },
    ws1: { id: "ws1", name: "蘑菇仔",   subject: "science", line: "wild", stage: 1, evolvesTo: "ws2", sprite: "ws1", desc: "戴著紅點帽子的小蘑菇，躲在潮濕的角落。" },
    ws2: { id: "ws2", name: "孢子菇",   subject: "science", line: "wild", stage: 2, evolvesTo: null,  sprite: "ws2", desc: "會散出閃閃孢子的大蘑菇。" },
    wo1: { id: "wo1", name: "沙球獸",   subject: "social",  line: "wild", stage: 1, evolvesTo: "wo2", sprite: "wo1", desc: "由沙子滾成的圓球，喜歡在地上打滾。" },
    wo2: { id: "wo2", name: "砂岩獸",   subject: "social",  line: "wild", stage: 2, evolvesTo: null,  sprite: "wo2", desc: "沙子結成砂岩硬殼，背上有小仙人掌。" },

    // ---- 頭目 ----
    b5:  { id: "b5",  name: "熔岩巨像", subject: "social", line: "boss", stage: 1, evolvesTo: null, sprite: "b5",  desc: "第 5 層的中段頭目，身上流動著岩漿紋路。" },
    b10: { id: "b10", name: "深淵魔龍", subject: "wind",   line: "boss", stage: 1, evolvesTo: null, sprite: "b10", desc: "第 10 層的最終頭目，守護著地下城最深處。", elementOverride: "wind" }
  };

  // 頭目屬性：b5 土、b10 風（subject 只用於圖鑑分類顯示）
  SPECIES.b10.subject = "english";

  var STARTERS = ["m1", "c1", "e1", "s1", "o1"];

  /*
   * 每層地下城設定
   * pool: 可能出現的野生精靈
   * level: 敵方等級
   */
  var FLOORS = [
    { floor: 1,  name: "苔蘚入口",   tier: 1, level: 3,  pool: ["ws1", "wo1", "wc1"] },
    { floor: 2,  name: "滴水長廊",   tier: 1, level: 4,  pool: ["wc1", "we1", "ws1"] },
    { floor: 3,  name: "微光石室",   tier: 1, level: 5,  pool: ["wm1", "we1", "wo1"] },
    { floor: 4,  name: "回音洞穴",   tier: 2, level: 7,  pool: ["wm1", "wc2", "ws2", "we1"] },
    { floor: 5,  name: "熔岩之門",   tier: 2, level: 10, boss: "b5",  pool: ["wo2", "wm2"] },
    { floor: 6,  name: "晶簇地道",   tier: 2, level: 10, pool: ["wm2", "ws2", "we2"] },
    { floor: 7,  name: "地下水脈",   tier: 2, level: 11, pool: ["wc2", "we2", "wo2"] },
    { floor: 8,  name: "古文明遺跡", tier: 3, level: 13, pool: ["wo2", "ws2", "wm2", "wc2"] },
    { floor: 9,  name: "風暴迴廊",   tier: 3, level: 14, pool: ["we2", "wm2", "wc2", "ws2"] },
    { floor: 10, name: "深淵王座",   tier: 3, level: 17, boss: "b10", pool: ["we2", "wo2"] }
  ];

  var TIER_NAMES = { 1: "初階", 2: "中階", 3: "高階" };

  window.GAME_CONFIG = CONFIG;
  window.GAME_DATA = {
    SUBJECTS: SUBJECTS,
    SUBJECT_ORDER: SUBJECT_ORDER,
    ELEMENT_BEATS: ELEMENT_BEATS,
    ELEMENT_SUBJECT: ELEMENT_SUBJECT,
    SPECIES: SPECIES,
    STARTERS: STARTERS,
    FLOORS: FLOORS,
    TIER_NAMES: TIER_NAMES
  };
})();
