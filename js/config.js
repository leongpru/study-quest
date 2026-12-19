/*
 * config.js — 遊戲設定（v2）
 * ---------------------------------------------------------
 * 想改進化門檻、傷害倍率、捕捉條件、金幣／商店，只要改呢個檔就得。
 * 所有檔案都用傳統 <script> 載入，直接雙擊 index.html 都用得。
 */
(function () {
  "use strict";

  var CONFIG = {
    GAME_TITLE: "學識精靈地下城",
    SAVE_KEY: "xueshi-jingling-dungeon-save-v1",
    SAVE_VERSION: 3,

    DEFAULT_TRAINER_NAME: "小宇",

    PARTY_MAX: 6,
    TOTAL_FLOORS: 10,
    MID_BOSS_FLOOR: 5,
    FINAL_BOSS_FLOOR: 10,
    HIDDEN_BOSS_FLOOR: 11,
    // 爬塔（v3）
    CLIMB_ACTS: 3,
    CLIMB_ROWS: 15,
    CLIMB_KEYS_FOR_FINALE: 3,
    RETRAIN_BASE_COST: 20,
    RETRAIN_COST_STEP: 6,


    EVOLUTION: {
      STAGE2: 5,
      STAGE3: 12
    },

    // 屬性相剋倍率（v2：2×／0.5×，複合屬性可疊成 4×／0.25×）
    TYPE_MULTIPLIER: {
      SUPER: 1.4,
      NOT_VERY: 0.5,
      NORMAL: 1.0
    },

    STAB_MULT: 1.25,

    // v3.3 全面調低傷害：同等級普通攻擊約扣 22–32% HP，克制＋本系也不易一擊打倒野生精靈
    DAMAGE_SCALE: 0.33,
    ENEMY_DAMAGE_SCALE: 0.45,

    SECOND_TRY_FACTOR: 0.5,
    SECOND_TRY_CAPTURE_RATE: 0.6,
    CAPTURE_HP_RATIO: 0.35,

    DEFEND_REDUCTION: 0.5,
    DEFEND_REDUCTION_HALF: 0.75,
    DEFEND_FOCUS_GAIN: 1,
    FOCUS_DAMAGE_BONUS: 0.25,

    HEAL_RATIO: 0.20,
    WATER_HEAL_BONUS: 0.06,
    POTION_HEAL_RATIO: 0.28,
    CHI_BADGE_HEAL_BONUS: 0.08,
    GAUNTLET_HEAL_RATIO: 0.06,

    DAMAGE_RANDOM_MIN: 0.9,
    DAMAGE_RANDOM_MAX: 1.1,

    QUICK_STRIKE_POWER: 0.78,

    RECENT_QUESTION_MEMORY: 40,

    // 金幣
    GOLD_START: 5,
    GOLD_FLOOR_BASE: 28,
    GOLD_PER_LEVEL: 3,
    GOLD_BOSS_MULT: 3.2,
    GOLD_FIRST_TRY_BONUS: 1,
    GOLD_GAUNTLET_BONUS: 2,

    // 狀態
    BURN_DOT: 1 / 12,
    BURN_ATK_MULT: 0.7,
    POISON_DOT: 1 / 8,
    PARA_SPEED_MULT: 0.5,
    PARA_FULL_CHANCE: 0.25,
    SLEEP_TURNS_MIN: 1,
    SLEEP_TURNS_MAX: 2,

    // 捕捉球倍率
    BALL_MULT: { poke: 1.0, great: 1.5, ultra: 2.2 },
    STATUS_CATCH_MULT: { sleep: 1.8, burn: 1.4, poison: 1.4, para: 1.4 },

    // 努力值
    EV_TOTAL_CAP: 510,
    EV_STAT_CAP: 252,
    EV_VITAMIN: 20,
    EVO_STONE_PROGRESS: 5,

    // 五科全能：每科答對題數門檻；五科都達標才升一階，全體能力加成
    MASTERY_THRESHOLDS: [10, 25, 50, 80],
    MASTERY_BONUS_PER_RANK: 0.04
  };

  var SUBJECTS = {
    math:    { key: "math",    name: "數學",     element: "thunder", elementName: "雷", color: "#f2c230", dark: "#8a6410" },
    chinese: { key: "chinese", name: "國語",     element: "water",   elementName: "水", color: "#4a90e2", dark: "#1d4f8f" },
    english: { key: "english", name: "英語",     element: "wind",    elementName: "風", color: "#7cc8b8", dark: "#2f7568" },
    science: { key: "science", name: "自然科學", element: "grass",   elementName: "草", color: "#6cbf4a", dark: "#2f6e22" },
    social:  { key: "social",  name: "社會",     element: "earth",   elementName: "土", color: "#c08a4a", dark: "#6e4520" }
  };
  var SUBJECT_ORDER = ["math", "chinese", "english", "science", "social"];

  var ELEMENT_BEATS = {
    grass: "earth",
    earth: "thunder",
    thunder: "water",
    water: "wind",
    wind: "grass"
  };
  var ELEMENT_BEATS_EXTRA = {
    grass: "thunder",
    earth: "water",
    thunder: "wind",
    water: "grass",
    wind: "earth"
  };

  var ELEMENT_SUBJECT = {
    thunder: "math", water: "chinese", wind: "english", grass: "science", earth: "social"
  };

  /*
   * 性格：25 種（20 種 ±10%，5 種中性）
   * up/down: hp|atk|def|spd 或 null
   */
  var NATURES = [
    { id: "hardy",   name: "勤奮", up: null, down: null },
    { id: "lonely",  name: "怕寂寞", up: "atk", down: "def" },
    { id: "brave",   name: "勇敢", up: "atk", down: "spd" },
    { id: "adamant", name: "固執", up: "atk", down: "spd" },
    { id: "naughty", name: "頑皮", up: "atk", down: "def" },
    { id: "bold",    name: "大膽", up: "def", down: "atk" },
    { id: "docile",  name: "坦率", up: null, down: null },
    { id: "relaxed", name: "悠閒", up: "def", down: "spd" },
    { id: "impish",  name: "淘氣", up: "def", down: "atk" },
    { id: "lax",     name: "樂天", up: "def", down: "spd" },
    { id: "timid",   name: "膽小", up: "spd", down: "atk" },
    { id: "hasty",   name: "急躁", up: "spd", down: "def" },
    { id: "serious", name: "認真", up: null, down: null },
    { id: "jolly",   name: "爽朗", up: "spd", down: "atk" },
    { id: "naive",   name: "天真", up: "spd", down: "def" },
    { id: "modest",  name: "內斂", up: "atk", down: "def" },
    { id: "mild",    name: "溫和", up: "atk", down: "def" },
    { id: "bashful", name: "害羞", up: null, down: null },
    { id: "quiet",   name: "冷靜", up: "atk", down: "spd" },
    { id: "rash",    name: "馬虎", up: "atk", down: "def" },
    { id: "calm",    name: "溫順", up: "def", down: "atk" },
    { id: "gentle",  name: "溫柔", up: "def", down: "atk" },
    { id: "careful", name: "慎重", up: "def", down: "atk" },
    { id: "sassy",   name: "自大", up: "def", down: "spd" },
    { id: "quirky",  name: "浮躁", up: null, down: null }
  ];

  /*
   * 精靈種族
   * base: 種族值 { hp, atk, def, spd }
   * types: 屬性陣列（可複合）
   * archetype: 快攻手／坦克／均衡／強攻
   * evYield: 打倒後給予的努力值
   */
  function B(hp, atk, def, spd) { return { hp: hp, atk: atk, def: def, spd: spd }; }

  var SPECIES = {
    // ---- 初始精靈 ----
    m1: { id: "m1", name: "電光鼠",   subject: "math",    line: "starter", stage: 1, evolvesTo: "m2", sprite: "m1", archetype: "快攻手", base: B(38, 52, 35, 60), types: ["thunder"], evYield: { spd: 4 }, desc: "尾巴像閃電的小老鼠，一興奮就會冒出小火花。" },
    m2: { id: "m2", name: "雷電鼠",   subject: "math",    line: "starter", stage: 2, evolvesTo: "m3", sprite: "m2", archetype: "快攻手", base: B(55, 72, 48, 85), types: ["thunder"], evYield: { spd: 6 }, desc: "耳朵變成閃電形狀，跑起來會留下電光。" },
    m3: { id: "m3", name: "霹靂雷鼠", subject: "math",    line: "starter", stage: 3, evolvesTo: null, sprite: "m3", archetype: "快攻手", base: B(72, 95, 62, 110), types: ["thunder"], evYield: { spd: 8, atk: 4 }, desc: "頭上戴著閃電王冠的雷之王者，氣勢十足。" },

    c1: { id: "c1", name: "水滴仔",   subject: "chinese", line: "starter", stage: 1, evolvesTo: "c2", sprite: "c1", archetype: "均衡", base: B(48, 42, 45, 40), types: ["water"], evYield: { hp: 4 }, desc: "圓滾滾的小水滴，個性溫柔，喜歡說故事。" },
    c2: { id: "c2", name: "浪花獸",   subject: "chinese", line: "starter", stage: 2, evolvesTo: "c3", sprite: "c2", archetype: "均衡", base: B(68, 60, 62, 55), types: ["water"], evYield: { hp: 6 }, desc: "頭上長出浪花，身上的花紋像一圈圈文字。" },
    c3: { id: "c3", name: "滄海龍",   subject: "chinese", line: "starter", stage: 3, evolvesTo: null, sprite: "c3", archetype: "均衡", base: B(90, 82, 80, 78), types: ["water"], evYield: { hp: 8, atk: 4 }, desc: "能在大海中悠游的水龍，據說記得所有的詩。" },

    e1: { id: "e1", name: "微風雀",   subject: "english", line: "starter", stage: 1, evolvesTo: "e2", sprite: "e1", archetype: "快攻手", base: B(36, 48, 32, 65), types: ["wind"], evYield: { spd: 4 }, desc: "小小的雀鳥，啾啾聲聽起來像在說英文。" },
    e2: { id: "e2", name: "疾風鷹",   subject: "english", line: "starter", stage: 2, evolvesTo: "e3", sprite: "e2", archetype: "快攻手", base: B(52, 70, 45, 92), types: ["wind"], evYield: { spd: 6 }, desc: "翅膀變長，能乘著風飛得又快又遠。" },
    e3: { id: "e3", name: "天翔風凰", subject: "english", line: "starter", stage: 3, evolvesTo: null, sprite: "e3", archetype: "快攻手", base: B(70, 92, 60, 120), types: ["wind", "thunder"], evYield: { spd: 8, atk: 4 }, desc: "展開巨大羽翼的風之王，羽毛像彩帶一樣飄動。" },

    s1: { id: "s1", name: "嫩芽蟲",   subject: "science", line: "starter", stage: 1, evolvesTo: "s2", sprite: "s1", archetype: "強攻", base: B(42, 55, 40, 38), types: ["grass"], evYield: { atk: 4 }, desc: "頭上頂著一片嫩芽的毛毛蟲，喜歡曬太陽。" },
    s2: { id: "s2", name: "葉甲蟲",   subject: "science", line: "starter", stage: 2, evolvesTo: "s3", sprite: "s2", archetype: "強攻", base: B(60, 78, 58, 50), types: ["grass"], evYield: { atk: 6 }, desc: "背上的葉子變成硬殼，像穿了綠色盔甲。" },
    s3: { id: "s3", name: "森林甲蟲王", subject: "science", line: "starter", stage: 3, evolvesTo: null, sprite: "s3", archetype: "強攻", base: B(82, 105, 78, 65), types: ["grass", "earth"], evYield: { atk: 8, def: 4 }, desc: "頭上長出大角與樹冠，是森林裡的守護者。" },

    o1: { id: "o1", name: "小石怪",   subject: "social",  line: "starter", stage: 1, evolvesTo: "o2", sprite: "o1", archetype: "坦克", base: B(55, 40, 60, 28), types: ["earth"], evYield: { def: 4 }, desc: "圓圓的小石頭，愛聽各地的歷史故事。" },
    o2: { id: "o2", name: "岩甲獸",   subject: "social",  line: "starter", stage: 2, evolvesTo: "o3", sprite: "o2", archetype: "坦克", base: B(75, 55, 85, 35), types: ["earth"], evYield: { def: 6 }, desc: "身上覆蓋岩石甲片，走起路來咚咚作響。" },
    o3: { id: "o3", name: "大地岩龜", subject: "social",  line: "starter", stage: 3, evolvesTo: null, sprite: "o3", archetype: "坦克", base: B(100, 72, 115, 42), types: ["earth"], evYield: { def: 8, hp: 4 }, desc: "背上馱著一座小山的巨龜，穩重又可靠。" },

    // ---- 地下城野生 ----
    wm1: { id: "wm1", name: "電球仔",   subject: "math",    line: "wild", stage: 1, evolvesTo: "wm2", sprite: "wm1", archetype: "快攻手", base: B(35, 48, 30, 58), types: ["thunder"], evYield: { spd: 4 }, desc: "漂浮在空中的黃色電球，會發出劈啪聲。" },
    wm2: { id: "wm2", name: "閃電球",   subject: "math",    line: "wild", stage: 2, evolvesTo: null,  sprite: "wm2", archetype: "快攻手", base: B(52, 70, 42, 88), types: ["thunder", "wind"], evYield: { spd: 6, atk: 2 }, desc: "周圍纏繞閃電的電球，脾氣有點急。" },
    wc1: { id: "wc1", name: "泡泡魚",   subject: "chinese", line: "wild", stage: 1, evolvesTo: "wc2", sprite: "wc1", archetype: "均衡", base: B(45, 40, 42, 45), types: ["water"], evYield: { hp: 4 }, desc: "住在地下湖的小魚，會吐出泡泡。" },
    wc2: { id: "wc2", name: "波濤魚",   subject: "chinese", line: "wild", stage: 2, evolvesTo: null,  sprite: "wc2", archetype: "均衡", base: B(70, 62, 60, 58), types: ["water"], evYield: { hp: 6 }, desc: "背鰭像浪花一樣高高豎起的藍色大魚。" },
    we1: { id: "we1", name: "雲朵精",   subject: "english", line: "wild", stage: 1, evolvesTo: "we2", sprite: "we1", archetype: "快攻手", base: B(40, 38, 35, 62), types: ["wind"], evYield: { spd: 4 }, desc: "軟綿綿的小雲朵，一陣風就能把它吹走。" },
    we2: { id: "we2", name: "旋風雲",   subject: "english", line: "wild", stage: 2, evolvesTo: null,  sprite: "we2", archetype: "快攻手", base: B(58, 65, 48, 95), types: ["wind"], evYield: { spd: 6 }, desc: "身體捲成旋風的雲，轉起來呼呼響。" },
    ws1: { id: "ws1", name: "蘑菇仔",   subject: "science", line: "wild", stage: 1, evolvesTo: "ws2", sprite: "ws1", archetype: "強攻", base: B(42, 50, 38, 36), types: ["grass"], evYield: { atk: 4 }, desc: "戴著紅點帽子的小蘑菇，躲在潮濕的角落。" },
    ws2: { id: "ws2", name: "孢子菇",   subject: "science", line: "wild", stage: 2, evolvesTo: null,  sprite: "ws2", archetype: "強攻", base: B(65, 78, 55, 48), types: ["grass", "earth"], evYield: { atk: 6, def: 2 }, desc: "會散出閃閃孢子的大蘑菇。" },
    wo1: { id: "wo1", name: "沙球獸",   subject: "social",  line: "wild", stage: 1, evolvesTo: "wo2", sprite: "wo1", archetype: "坦克", base: B(50, 38, 55, 30), types: ["earth"], evYield: { def: 4 }, desc: "由沙子滾成的圓球，喜歡在地上打滾。" },
    wo2: { id: "wo2", name: "砂岩獸",   subject: "social",  line: "wild", stage: 2, evolvesTo: null,  sprite: "wo2", archetype: "坦克", base: B(78, 55, 88, 38), types: ["earth"], evYield: { def: 6, hp: 2 }, desc: "沙子結成砂岩硬殼，背上有小仙人掌。" },

    // ---- 頭目（複合屬性）----
    b5:  { id: "b5",  name: "熔岩巨像", subject: "social",  line: "boss", stage: 1, evolvesTo: null, sprite: "b5",  archetype: "坦克", base: B(110, 88, 100, 45), types: ["earth", "thunder"], evYield: { def: 12, hp: 8 }, desc: "第一幕頭目，身上流動著岩漿紋路。" },
    b7:  { id: "b7",  name: "雙塔石衛", subject: "science", line: "boss", stage: 1, evolvesTo: null, sprite: "b7",  archetype: "均衡", base: B(115, 98, 105, 70), types: ["grass", "earth"], evYield: { def: 10, hp: 10 }, desc: "第二幕頭目，雙肩聳立如塔的岩石守護者。" },
    b10: { id: "b10", name: "深淵魔龍", subject: "english", line: "boss", stage: 1, evolvesTo: null, sprite: "b10", archetype: "強攻", base: B(120, 115, 90, 95), types: ["wind", "water"], evYield: { atk: 12, spd: 8 }, desc: "第三幕頭目，守護著知識巨塔最深處。" },
    b11: { id: "b11", name: "全知星龍", subject: "math",    line: "boss", stage: 1, evolvesTo: null, sprite: "b11", archetype: "全能", base: B(135, 125, 110, 110), types: ["thunder", "wind"], evYield: { hp: 10, atk: 10, def: 10, spd: 10 }, desc: "終幕隱藏大魔王！需通關第三幕、五科頂級進化，並收集火焰精英鑰匙。" }
  };

  var STARTERS = ["m1", "c1", "e1", "s1", "o1"];

  /*
   * 每層設定
   * waves: 連續戰鬥隻數（初階 1、中階 3、高階 4–5、中段頭目 4、大魔王 6）
   */
  var FLOORS = [
    { floor: 1,  name: "苔蘚入口",   tier: 1, level: 3,  waves: 1, pool: ["ws1", "wo1", "wc1"] },
    { floor: 2,  name: "滴水長廊",   tier: 1, level: 4,  waves: 1, pool: ["wc1", "we1", "ws1"] },
    { floor: 3,  name: "微光石室",   tier: 1, level: 5,  waves: 1, pool: ["wm1", "we1", "wo1"] },
    { floor: 4,  name: "回音洞穴",   tier: 2, level: 7,  waves: 3, pool: ["wm1", "wc2", "ws2", "we1"] },
    { floor: 5,  name: "熔岩之門",   tier: 2, level: 10, waves: 4, boss: "b5",  pool: ["wo2", "wm2", "ws2"] },
    { floor: 6,  name: "晶簇地道",   tier: 2, level: 10, waves: 3, pool: ["wm2", "ws2", "we2"] },
    { floor: 7,  name: "地下水脈",   tier: 2, level: 11, waves: 3, pool: ["wc2", "we2", "wo2"] },
    { floor: 8,  name: "古文明遺跡", tier: 3, level: 13, waves: 4, pool: ["wo2", "ws2", "wm2", "wc2"] },
    { floor: 9,  name: "風暴迴廊",   tier: 3, level: 14, waves: 5, pool: ["we2", "wm2", "wc2", "ws2"] },
    { floor: 10, name: "深淵王座",   tier: 3, level: 17, waves: 6, boss: "b10", pool: ["we2", "wo2", "wm2", "ws2", "wc2"] },
    { floor: 11, name: "隱藏終極殿堂", tier: 3, level: 20, waves: 6, boss: "b11", hidden: true, fixedWaves: ["m3", "c3", "e3", "s3", "o3", "b11"], pool: ["m3", "c3", "e3", "s3", "o3"] }
  ];

  var TIER_NAMES = { 1: "初階", 2: "中階", 3: "高階" };

  var SHOP = [
    { id: "ball_poke",  name: "精靈球",     price: 5,  cat: "ball",  desc: "最基本的捕捉球（×1.0）。沒有球時會免費送 1 顆防卡關。" },
    { id: "ball_great", name: "超級球",     price: 15,  cat: "ball",  desc: "捕捉率較高（×1.5）。" },
    { id: "ball_ultra", name: "高級球",     price: 30, cat: "ball",  desc: "高級捕捉球（×2.2）。" },
    { id: "potion",     name: "回復藥水",   price: 10,  cat: "heal",  desc: "戰鬥中免答題，回復最大 HP 的 28%。" },
    { id: "fullcure",   name: "萬能解藥",   price: 8,  cat: "heal",  desc: "解除灼傷、麻痺、中毒、睡眠。" },
    { id: "cutcard",    name: "刪去卡",     price: 12,  cat: "quiz",  desc: "答題時刪去 2 個錯誤選項（每題限用一次）。" },
    { id: "hintcard",   name: "解題提示卡", price: 10,  cat: "quiz",  desc: "答題時顯示關鍵提示（不直接講答案字母）。" },
    { id: "vit_hp",     name: "體力增強劑", price: 20,  cat: "ev",    stat: "hp",  desc: "選一隻夥伴，HP 努力值 ＋20（受上限限制）。" },
    { id: "vit_atk",    name: "攻擊增強劑", price: 20,  cat: "ev",    stat: "atk", desc: "選一隻夥伴，攻擊努力值 ＋20。" },
    { id: "vit_def",    name: "防禦增強劑", price: 20,  cat: "ev",    stat: "def", desc: "選一隻夥伴，防禦努力值 ＋20。" },
    { id: "vit_spd",    name: "速度增強劑", price: 20,  cat: "ev",    stat: "spd", desc: "選一隻夥伴，速度努力值 ＋20。" },
    { id: "evo_stone",  name: "進化結晶",   price: 50, cat: "evo",   desc: "讓尚未滿階的精靈該科答對進度 ＋5（可能觸發進化）。" },
    { id: "retrain",    name: "再訓練服務", price: 20,  cat: "service", desc: "選一隻夥伴：重置努力值並重抽性格（每次使用價格會上升）。" }
  ];

  var TACTICS = [
    { id: "quick",   name: "先制攻擊", priority: 1, kind: "attack", power: 0.78, desc: "優先度＋1，必定先出手，威力略低。" },
    { id: "guard",   name: "快速防禦", priority: 1, kind: "guard",  desc: "優先度＋1，先升起防禦屏障。" },
    { id: "burn",    name: "灼熱火花", priority: 0, kind: "status", status: "burn",  desc: "讓對手灼傷：每回合扣血，物理攻擊變弱。" },
    { id: "para",    name: "麻痺電流", priority: 0, kind: "status", status: "para",  desc: "讓對手麻痺：速度減半，有時無法行動。" },
    { id: "poison",  name: "毒霧孢子", priority: 0, kind: "status", status: "poison", desc: "讓對手中毒：每回合扣血。" },
    { id: "sleep",   name: "催眠曲",   priority: 0, kind: "status", status: "sleep", desc: "讓對手睡眠 1～2 回合。" },
    { id: "atkup",   name: "集氣",     priority: 0, kind: "buff",   stage: { atk: 1 }, desc: "攻擊階級 ＋1。" },
    { id: "defup",   name: "鐵壁",     priority: 0, kind: "buff",   stage: { def: 1 }, desc: "防禦階級 ＋1。" },
    { id: "spdup",   name: "順風",     priority: 0, kind: "buff",   stage: { spd: 1 }, desc: "速度階級 ＋1。" }
  ];

  window.GAME_CONFIG = CONFIG;
  window.GAME_DATA = {
    SUBJECTS: SUBJECTS,
    SUBJECT_ORDER: SUBJECT_ORDER,
    ELEMENT_BEATS: ELEMENT_BEATS,
    ELEMENT_BEATS_EXTRA: ELEMENT_BEATS_EXTRA,
    ELEMENT_SUBJECT: ELEMENT_SUBJECT,
    SPECIES: SPECIES,
    STARTERS: STARTERS,
    FLOORS: FLOORS,
    TIER_NAMES: TIER_NAMES,
    NATURES: NATURES,
    SHOP: SHOP,
    TACTICS: TACTICS
  };
})();
