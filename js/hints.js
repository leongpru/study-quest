/*
 * hints.js — v3.7 婉轉提示（不直接說出答案）
 * =====================================================================
 * 依「科目＋題幹關鍵詞」判斷題型，給出解題方向／概念提示。
 * 不使用答案解析（explanation），也不抄選項內容。
 * 產生後會再檢查：提示裡不能出現正解選項文字、正解數字（含國字數字、注音拼出的數字），
 * 若會洩漏就改用較籠統、但仍指出思考方向的備援提示。
 * 對外：window.SoftHints.forQuestion(q) → 提示文字
 */
(function () {
  "use strict";

  /* ---------- 各題型候選提示（由較具體到較籠統） ---------- */
  var H = {
    // 數學
    m_add: ["把東西合起來、加在一起時要用加法。可以一個一個往上數，或用湊十法幫忙。", "想想看：數量變多了還是變少了？該用哪一種運算？"],
    m_sub: ["拿走、送出或用掉之後，求剩下多少要用減法。不夠減時記得向高位借位。", "想想看：數量變多了還是變少了？該用哪一種運算？"],
    m_mul: ["每份一樣多、有好幾份，求總數可以用乘法；也可以用九九乘法表幫忙。", "想想看：這是在求幾個相同的量合起來嗎？"],
    m_div: ["平分、每幾個一份時要用除法；可以用乘法來驗算答案。", "想想看：這是在平均分，還是在求有幾份？"],
    m_place: ["想想「十」「百」各代表多少，把每個位數的值加起來。", "回想位值的概念：同一個數字在不同位置代表的值不同。"],
    m_next: ["觀察前後兩個數相差多少，找出規律再往下推。", "找找看數字排列的規律。"],
    m_between: ["先找出題目給的範圍，再逐一檢查哪個選項同時符合兩個條件。", "把選項一個一個和題目的條件比對看看。"],
    m_money: ["先分別算出每種錢幣的總額，再把它們加起來。", "想想每種錢幣各有多少錢。"],
    m_box: ["每盒一樣多、有好幾盒，求總數可以用乘法。", "想想看：這是在求幾個相同的量合起來嗎？"],
    m_frac_part: ["分數的分母表示平分成幾份，分子表示取了其中幾份。", "回想分數的意義：分母和分子各代表什麼？"],
    m_frac_add: ["同分母分數相加，分母不變，只把分子相加；最後記得檢查能不能約分。", "回想同分母分數的加法規則。"],
    m_clock: ["短針指著哪個數字就是幾點；長針指著的數字要乘以每格代表的分鐘數。", "先分清楚哪一根是時針、哪一根是分針。"],
    m_shape_count: ["在心裡或紙上把圖形畫出來，數數看它的邊和角。", "回想這種圖形的基本特徵。"],
    m_calendar: ["回想日曆上的規律，例如一個星期、一年各怎麼分。", "想想日常生活中的時間單位。"],
    m_angle: ["回想直角、平角、周角和直線、轉圈的關係。", "想想這種角看起來像什麼形狀。"],
    m_bigadd: ["用直式計算，從個位開始對齊，滿十就要進位。", "用直式慢慢算，注意進位或借位。"],
    m_bigsub: ["用直式計算，從個位開始對齊，不夠減時要向高位借位。", "用直式慢慢算，注意進位或借位。"],
    m_mulbig: ["用直式乘法，先用個位乘，再用十位乘，最後把結果加起來。", "可以分步驟計算，再檢查一次。"],
    m_divbig: ["想想除數乘以多少會接近被除數，也可以用乘法驗算商。", "可以用乘法來驗算除法的答案。"],
    m_order: ["記住運算順序：有括號先算括號，先乘除後加減。", "檢查一下計算的先後順序對不對。"],
    m_area_rect: ["先看清楚題目問的是面積還是周長。面積是裡面的大小，想想長方形面積怎麼算。", "先分清楚題目問的是周長還是面積，再選對公式。"],
    m_peri_rect: ["先看清楚題目問的是周長還是面積。周長是繞外圍一圈的長度。", "先分清楚題目問的是周長還是面積，再選對公式。"],
    m_area_sq: ["正方形的每條邊都一樣長，面積就是邊長乘以邊長。", "回想正方形面積的公式。"],
    m_area_tri: ["三角形面積是底乘以高再除以二，別忘了最後要除以二。", "回想這種圖形面積的公式，注意它和長方形面積的差別。", "底乘以高之後，還要再除以二才是面積。", "回想這種圖形面積的公式。"],
    m_area_trap: ["梯形面積要把上底和下底先加起來，乘以高，再除以二。", "回想梯形面積的公式。"],
    m_vol_box: ["長方體體積＝長×寬×高，三個長度都要乘進去。", "回想體積公式要用到哪幾個長度。"],
    m_vol_cube: ["正方體的長、寬、高都等於邊長，體積就是邊長乘三次。", "回想正方體體積的公式。"],
    m_circle_peri: ["圓周長＝直徑×圓周率；題目給的是半徑的話，要先換成直徑。", "先分清楚題目給的是半徑還是直徑，再想想圓周長公式。"],
    m_circle_area: ["圓面積＝半徑×半徑×圓周率，注意要用半徑。", "回想圓面積的公式。"],
    m_tri_angle: ["三角形的內角和是固定的，用內角和減去已知的兩個角。", "回想三角形內角和的性質。"],
    m_decimal_add: ["小數加減要把小數點對齊，再從最低位開始算。", "計算小數時，先注意小數點的位置。"],
    m_decimal_mul: ["先不管小數點直接相乘，最後再看兩個數共有幾位小數，點回小數點。", "計算小數乘法時，注意小數點最後要放在哪裡。"],
    m_decimal_div: ["小數除以整數時，商的小數點要和被除數的小數點對齊。", "計算小數除法時，注意小數點的位置。"],
    m_unit: ["回想這兩個單位之間的換算關係，大單位換成小單位要乘以進率。", "先確認是大單位換小單位，還是小單位換大單位。"],
    m_time_unit: ["回想時間單位的換算：一小時等於多少分鐘？", "回想時間單位之間的關係。"],
    m_factor: ["把各數的因數都找出來，再找共同的因數中最大的那個。", "回想最大公因數的意思：各數共同的因數。"],
    m_multiple: ["分別列出兩個數的倍數，找共同倍數中最小的那個。", "回想最小公倍數的意思：兩個數共同的倍數。"],
    m_percent: ["百分率就是分母為一百的分數，可以先把百分率化成小數或分數再相乘。", "回想百分率的意義。", "先把這個比率化成小數或分數，再和原數相乘。", "先把比率化成小數或分數再計算。"],
    m_discount: ["「打折」表示售價是原價的幾成，先把折扣換成百分率或小數，再乘以原價。", "想想打折後的價錢和原價有什麼關係。"],
    m_ratio_value: ["比值＝前項÷後項，算完後記得化成最簡分數。", "回想比值的定義。"],
    m_ratio_share: ["先把比的份數加起來，求出每份是多少，再算甲占幾份。", "用比例分配的想法：先求一份是多少。"],
    m_times: ["「幾倍」是用大的數除以小的數，想想誰是誰的幾倍。", "回想倍數的意義。"],
    m_speed_d: ["距離＝速率×時間。先確認題目問的是哪一個量。", "回想速率、距離和時間的關係。"],
    m_speed_v: ["速率＝距離÷時間。先確認題目問的是哪一個量。", "回想速率、距離和時間的關係。"],
    m_generic: ["先看清楚題目問什麼，找出已知條件，再想想該用哪一種方法或公式。", "把題目再讀一次，找出關鍵字。"],

    // 國語
    c_zhuyin: ["把這個字放回詞語裡，慢慢念一遍，注意聲母、韻母和聲調。", "輕聲念念看，再比對每個選項的注音符號和聲調。"],
    c_radical: ["部首通常和字的意思有關。想想這個字和什麼事物有關，再看看它由哪些部分組成。", "想想這個字的意思和什麼有關，字典會把它歸在哪一類。"],
    c_idiom: ["想想這個成語的由來，或平常在什麼情況下會用到它，再找出意思最接近的解釋。", "把成語拆開來理解，再想想它常用在什麼情境。", "把成語拆開，想想每個字的意思，再合起來理解。"],
    c_measure: ["想想空格後面那樣東西的形狀、大小或種類，平常我們會用什麼單位來數它。", "把每個選項放進空格念念看，哪個聽起來最自然？"],
    c_syn: ["先想想題目裡那個詞的意思，再找意思最接近、可以互相替換的詞。", "把每個選項和題目裡的詞放在同一個句子裡比比看。"],
    c_ant: ["先想想題目裡那個詞的意思，再找意思剛好相反的詞。", "把每個選項和題目裡的詞比較，看哪個意思正好相反。"],
    c_rhetoric: ["看看句子有沒有把東西寫得像人、有沒有用「像」來比喻、是不是先問後答，或有沒有結構相似的句子排在一起。", "回想各種修辭法的特點，再看看這句話的寫法符合哪一種。"],
    c_punct: ["想想這句話讀起來是什麼語氣 再看看各選項的符號用法", "回想各種符號的用法再比較各選項", "想想這句話的語氣或用途是說完一件事、在發問、表達強烈情緒還是列出好幾樣東西，不同情況會用不同的符號", "先判斷句子的語氣，再回想各種標點符號的用法", "想想這句話讀起來是什麼語氣，再看看各選項的符號用法", "回想各種符號的用法，比較各選項", "想想這句話讀起來是什麼語氣，再看看各選項的符號用法", "回想各種符號的用法，比較各選項", "想想這句話的語氣或用途：是說完一件事、在發問、表達強烈情緒，還是列出好幾樣東西？不同情況會用不同的符號。", "先判斷句子的語氣，再回想各種標點符號的用法。"],
    c_char: ["把空格前後的字連起來念念看，想想組成的詞是什麼意思，再從同音字中選出字形和意思相符的字。", "把空格前後的字連起來念念看，從同音字中選出字形和意思相符的字。", "同音字很多，要看字形和詞語的意思來判斷。", "把空格前後的字連起來念念看，再從讀音相同的字裡挑出寫法正確的那個。", "把空格前後的字連起來念念看，再比較各選項的寫法。"],
    c_generic: ["先讀懂題目在問什麼，再比較各個選項。"],

    // 英語
    e_enzh: ["想想這個英文單字平常指的是什麼東西或動作，再比較哪個中文意思最接近。", "回想你在哪裡看過或聽過這個單字。", "回想這個英文單字的意思，再比較各選項。", "回想學過的單字，比較各選項。", "回想這個英文詞平常指什麼，再比較各選項的中文。", "回想這個英文詞的意思，再比較各選項。", "回想學過的英文，比較各選項。", "比較各選項，挑出最符合的那個。"],
    e_zhen: ["想想這個中文詞用英文怎麼說，注意拼字，小心拼法相近的單字。", "回想學過的英文單字，比對每個選項的拼法。"],
    e_dialog: ["先看懂對方說的話或問的問題，想想平常會怎麼回應，再檢查回答的內容有沒有對題。", "注意對話的情境，想想這句話是在問什麼。"],
    e_wh: ["注意空格後面問的是人、地方、時間、原因還是方式，不同的疑問詞問不同的事情。", "想想這句話想知道什麼資訊。"],
    e_be: ["先看主詞是誰、是單數還是複數，再決定要用哪個 be 動詞。", "注意主詞和動詞要一致。"],
    e_article: ["看空格後面那個字的「發音」是不是以母音開頭，注意有些字母不發音。", "注意後面那個字開頭的發音。"],
    e_plural: ["注意前面有沒有表示數量很多的字，再想想這個名詞的複數怎麼變，有些是不規則變化。", "想想名詞複數的變化規則。"],
    e_verb: ["先看主詞是誰、是不是第三人稱單數，再看句子的時間或前面有沒有 can、助動詞。", "注意主詞、時態和動詞形式的關係。"],
    e_prep: ["看看括號裡的中文提示，或想想前後文的意思，判斷東西在什麼位置。", "想想這個介系詞表示什麼位置關係。"],
    e_pronoun: ["看看空格後面有沒有接名詞，判斷要用主格、所有格還是名詞性所有格。", "想想代名詞在句子裡扮演什麼角色。"],
    e_generic: ["先讀懂句子的意思，注意主詞、時間和前後文，再比較各個選項。"],

    // 自然
    s_feature: ["回想這種生物或物品平常的樣子、住在哪裡、有什麼特別的構造或用途。", "想想你看過的這種東西是什麼樣子。"],
    s_class: ["想想這種動物的身體構造、 how 出生和怎麼養育下一代，再判斷它屬於哪一類。", "回想動物分類的依據。"],
    s_food: ["想想這種動物平常吃什麼：植物、其他動物，還是兩者都吃？", "回想動物依食物可以分成哪幾類。"],
    s_habitat: ["想想這種生物平常生活在哪裡，那裡有什麼環境特色。", "回想這種生物的生活環境。"],
    s_plant: ["回想植物各部位的功能，以及植物生長需要哪些條件。", "想想植物的根、莖、葉各有什麼用。"],
    s_body: ["回想身體各部位和器官的功能，以及保持健康的好習慣。", "想想人體是怎麼運作的。"],
    s_sky: ["回想太陽、月亮和星星的變化，以及地球怎麼自轉和公轉。", "想想天空中的現象和時間的關係。"],
    s_weather: ["回想天氣和水的變化，例如蒸發、凝結和降水。", "想想天氣變化時，身邊會看到什麼。"],
    s_magnet: ["回想磁鐵的性質：會吸引什麼？同極和異極靠近時會怎樣？", "想想磁鐵和平常哪些物品有關。"],
    s_light: ["想想光是怎麼前進的，遇到物體或鏡面時會怎樣。", "回想光的特性。"],
    s_electric: ["回想電路要怎麼連接才會通，以及電池的正負極。", "想想電流要怎麼流動。"],
    s_heat: ["想想物體受熱或遇冷時，形態或體積會怎麼改變。", "回想物質的變化和水的三態。"],
    s_eco: ["想想資源再利用、減少污染和保護環境的做法。", "想想怎樣做對環境比較好。"],
    s_force: ["想想力、運動和聲音的特性，以及生活中的例子。", "回想自然課學過的物理現象。"],
    s_earth: ["想想地形、岩石、地震和地球表面的變化是怎麼形成的。", "回想地球科學的概念。"],
    s_tool: ["想想每種工具是用來測量或觀察什麼的。", "回想各種工具的用途。"],
    s_not: ["注意題目問的是「不」符合的那一項，要把每個選項逐一檢查。", "仔細看清楚題目是要找對的還是錯的。"],
    s_generic: ["回想自然課學過的相關概念，先想清楚題目在問什麼，再逐一比較選項。", "想想這個主題在生活中的樣子。"],

    // 社會
    o_place: ["想想這個地方在臺灣的哪個區域、有什麼地理特色或著名產物。", "回想臺灣地圖上各地的位置和特色。"],
    o_history: ["回想這個事件或人物發生在哪個時代，前後發生過什麼事。", "想想臺灣歷史的先後順序。"],
    o_festival: ["想想這個節日或活動的由來，以及大家會做哪些習俗。", "回想傳統節日和平常的習俗。"],
    o_civic: ["想想政府的組織、法律和人民的權利義務。", "回想社會課學過的公民概念。"],
    o_econ: ["想想生產、消費、工作和資源分配的關係。", "回想經濟和生活的關係。"],
    o_safe: ["想想怎樣做才能保護自己和別人的安全，遇到危險時該怎麼做。", "回想安全教育學過的做法。"],
    o_manner: ["想想怎樣做才是尊重別人、有禮貌、負責任的表現。", "想想如果是你，怎樣做比較好。"],
    o_traffic: ["回想交通規則和號誌的意思，以及怎麼安全行走和搭車。", "想想在路上怎樣做比較安全。"],
    o_env: ["想想愛護環境、節約資源和垃圾分類的做法。", "想想怎樣做對環境比較好。"],
    o_family: ["想想家人、學校和社區裡，每個人的角色和互相幫忙的方式。", "回想自己身邊的人和生活。"],
    o_culture: ["想想不同族群、文化或信仰的特色，以及它們如何影響生活。", "回想臺灣多元的文化。"],
    o_generic: ["回想社會課學過的相關內容，先想清楚題目在問什麼，再逐一比較選項。", "想想這個主題和日常生活的關係。"]
  };
  H.s_class[0] = "想想這種動物的身體構造、出生方式和怎麼養育下一代，再判斷它屬於哪一類。";

  var GENERIC = [
    "先看清楚題目在問什麼，找出關鍵字，再回想學過的相關概念。",
    "把題目再讀一次，想想它考的是哪個觀念。",
    "慢慢讀題，想想可以用什麼方法來判斷。",
    "回想上課學過的內容，再比較每個選項。",
    "深呼吸，仔細想想題目的重點在哪裡。",
    "先看清楚題目在問什麼，找出關鍵字，再回想學過的相關概念",
    "慢慢讀題，找出關鍵字，再回想學過的相關概念",
    "回想學過的相關概念，比較各選項",
    "仔細讀題，比較各選項"
  ];

  function test(re, s) { return re.test(s || ""); }

  function mathKey(t) {
    if (/最大公因數/.test(t)) return "m_factor";
    if (/最小公倍數/.test(t)) return "m_multiple";
    if (/％/.test(t) && /折/.test(t)) return "m_discount";
    if (/折/.test(t)) return "m_discount";
    if (/％/.test(t)) return "m_percent";
    if (/比值/.test(t)) return "m_ratio_value";
    if (/兩數的比|比是/.test(t)) return "m_ratio_share";
    if (/幾倍/.test(t)) return "m_times";
    if (/長方體/.test(t)) return "m_vol_box";
    if (/正方體/.test(t)) return "m_vol_cube";
    if (/梯形/.test(t)) return "m_area_trap";
    if (/圓周長/.test(t)) return "m_circle_peri";
    if (/圓面積/.test(t)) return "m_circle_area";
    if (/三角形/.test(t) && /角/.test(t) && /度/.test(t) && !/面積/.test(t)) return "m_tri_angle";
    if (/三角形/.test(t) && /面積/.test(t)) return "m_area_tri";
    if (/正方形/.test(t) && /面積/.test(t)) return "m_area_sq";
    if (/周長/.test(t)) return "m_peri_rect";
    if (/面積/.test(t)) return "m_area_rect";
    if (/每小時|速率/.test(t)) return /平均每小時|速率是/.test(t) ? "m_speed_v" : "m_speed_d";
    if (/時鐘|長針|短針/.test(t)) return "m_clock";
    if (/小時.*分鐘.*幾分鐘/.test(t)) return "m_time_unit";
    if (/(公尺|公分|公里|公斤|公克|公升|毫升)/.test(t) && /＝\s*幾/.test(t)) return "m_unit";
    if (/幾個邊|幾個角|幾條邊/.test(t)) return "m_shape_count";
    if (/星期|一年有幾個月/.test(t)) return "m_calendar";
    if (/直角|平角|周角/.test(t)) return "m_angle";
    if (/個十|個百|個一/.test(t)) return "m_place";
    if (/下一個數|往後數/.test(t)) return "m_next";
    if (/比.*大.*比.*小|哪一個數比/.test(t)) return "m_between";
    if (/元/.test(t) && /個/.test(t)) return "m_money";
    if (/每盒/.test(t)) return "m_box";
    if (/幾分之幾/.test(t)) return "m_frac_part";
    if (/／.*＋.*／|／.*－.*／/.test(t)) return "m_frac_add";
    if (/平分/.test(t)) return "m_div";
    if (/小數點|\d+\.\d+/.test(t)) {
      if (/×/.test(t)) return "m_decimal_mul";
      if (/÷/.test(t)) return "m_decimal_div";
      return "m_decimal_add";
    }
    if (/括號|（/.test(t) || (/[＋－]/.test(t) && /[×÷]/.test(t))) return "m_order";
    if (/×/.test(t)) return "m_mul";
    if (/÷/.test(t)) return "m_div";
    if (/＋/.test(t)) return "m_add";
    if (/－/.test(t)) return "m_sub";
    if (/共有幾|一共|再給/.test(t)) return "m_add";
    if (/還剩|送給/.test(t)) return "m_sub";
    return "m_generic";
  }

  function chineseKey(t) {
    if (/讀什麼音|注音/.test(t)) return "c_zhuyin";
    if (/部首/.test(t)) return "c_radical";
    if (/成語/.test(t)) return "c_idiom";
    if (/量詞/.test(t)) return "c_measure";
    if (/最相近|近義/.test(t)) return "c_syn";
    if (/相反詞|反義/.test(t)) return "c_ant";
    if (/修辭/.test(t)) return "c_rhetoric";
    if (/標點|符號|刪節號/.test(t)) return "c_punct";
    if (/正確用字|___/.test(t)) return "c_char";
    return "c_generic";
  }

  function englishKey(t, q) {
    if (/英文單字.*中文意思/.test(t)) return "e_enzh";
    if (/的英文是/.test(t)) return "e_zhen";
    if (/^\s*A\s*[:：]/.test(t) || /\bB\s*[:：]\s*___/.test(t)) return "e_dialog";
    if (/___/.test(t)) {
      var opts = (q.options || []).map(function (o) { return String(o).trim().toLowerCase(); });
      var all = function (list) { return opts.every(function (o) { return list.indexOf(o) >= 0; }); };
      if (/^\s*(what|when|where|who|why|how)\s*___/i.test(t) || all(["what", "when", "where", "who", "why", "how", "which"])) return "e_wh";
      if (all(["a", "an", "the", "any", "two", "am"])) return "e_article";
      if (all(["i", "me", "my", "mine", "he", "him", "his", "she", "her", "hers", "they", "them", "their", "theirs", "you", "your", "yours", "we", "us", "our", "ours"])) return "e_pronoun";
      if (/（[^）]*）/.test(t) || all(["in", "on", "under", "behind", "between", "in front of", "above", "at", "near", "beside"])) return "e_prep";
      if (opts.some(function (o) { return /^(am|is|are|be|was|were)$/.test(o); }) && opts.every(function (o) { return /^(am|is|are|be|was|were|do|does|did)$/.test(o); })) return "e_be";
      if (opts.some(function (o) { return /(s|es|ies|ves)$/.test(o); }) && /(two|three|four|five|many|some|these|those)\s+___/i.test(t)) return "e_plural";
      return "e_verb";
    }
    return "e_generic";
  }

  function scienceKey(t) {
    if (/不包含|不是|不屬於|錯誤/.test(t)) return "s_not";
    if (/特徵/.test(t)) return "s_feature";
    if (/屬於.*類|哪一類動物|分為/.test(t)) return "s_class";
    if (/吃什麼|草食|肉食|雜食/.test(t)) return "s_food";
    if (/生活在什麼環境|棲息|生長在/.test(t)) return "s_habitat";
    if (/磁鐵|磁/.test(t)) return "s_magnet";
    if (/電路|電池|電流|燈泡|電磁/.test(t)) return "s_electric";
    if (/光|影子|鏡|彩虹/.test(t)) return "s_light";
    if (/受熱|遇冷|熱脹|溫度|沸騰|融化|結冰|蒸發/.test(t)) return "s_heat";
    if (/植物|根|莖|葉|種子|花|光合作用|樹/.test(t)) return "s_plant";
    if (/回收|垃圾|污染|環境保護|保育|環保|節能|廚餘/.test(t)) return "s_eco";
    if (/太陽|月亮|星|地球.*轉|日夜|四季/.test(t)) return "s_sky";
    if (/天氣|雨|雲|風|霜|雪|霧|露/.test(t)) return "s_weather";
    if (/地形|岩石|地震|板塊|河流|土壤|侵蝕|沉積|火山/.test(t)) return "s_earth";
    if (/力|摩擦|聲音|樂器|運動|速度|槓桿|滑輪/.test(t)) return "s_force";
    if (/工具|測量|放大鏡|溫度計|天平/.test(t)) return "s_tool";
    if (/呼吸|空氣中的.*氣體/.test(t) && /魚|鰓|動物|人/.test(t)) return "s_body";
    if (/身體|器官|牙齒|健康|食物|營養|呼吸|心臟|肌肉|骨骼|消化|洗手|疾病/.test(t)) return "s_body";
    return "s_generic";
  }

  function socialKey(t) {
    if (/條約|時期|朝代|事件|歷史|史前|統治|移民|割讓|清朝|荷蘭|西班牙|明鄭|鄭成功|日治|戰後|文化遺址|遺址|古城|王朝|政權|總統直選|解嚴/.test(t)) return "o_history";
    if (/節約|環保|垃圾|回收|水資源|環境|污染|節能|減碳|資源/.test(t)) return "o_env";
    if (/節日|節慶|過年|春節|端午|中秋|元宵|清明|民俗|習俗|慶典|廟會|冬至/.test(t) && !/節省|節奏/.test(t)) return "o_festival";
    if (/交通|號誌|紅燈|綠燈|馬路|捷運|公車|鐵路|安全帽|安全帶|穿越道|斑馬線/.test(t)) return "o_traffic";
    if (/專線|火災|地震|颱風|陌生人|迷路|危險|安全|瓦斯|用電|避難|災害/.test(t)) return "o_safe";
    if (/政府|法律|民主|選舉|權利|義務|憲法|總統|法院|公民|投票|立法院|行政院|縣市長/.test(t)) return "o_civic";
    if (/產業|經濟|消費|生產|貿易|貨幣|價格|工業|農業|漁業|服務業|出口|進口/.test(t)) return "o_econ";
    if (/位於|哪一個縣|哪個縣|縣市|地名|地形|河流|首都|國家公園|國家風景|離島|位置|經緯|方位|方向|北方|地圖/.test(t)) return "o_place";
    if (/文化|族群|語言|宗教|信仰|原住民|新住民|藝術|戲曲|戲劇|皮影戲|布袋戲|歌仔戲|客家|閩南/.test(t)) return "o_culture";
    if (/家人|爸爸|媽媽|爺爺|外婆|家庭|同學|老師|鄰居|社區|村里/.test(t)) return "o_family";
    if (/禮貌|排隊|借|道歉|感謝|遵守|責任|合作|尊重|爭執|誠實|說謊|分享/.test(t)) return "o_manner";
    return "o_generic";
  }

  function keyFor(q) {
    var t = String(q.question || "");
    switch (q.subject) {
      case "math": return mathKey(t);
      case "chinese": return chineseKey(t);
      case "english": return englishKey(t, q);
      case "science": return scienceKey(t);
      case "social": return socialKey(t);
    }
    return null;
  }

  /* ---------- 洩漏檢查 ---------- */
  var CN_DIGIT = { "零": 0, "〇": 0, "一": 1, "二": 2, "兩": 2, "三": 3, "四": 4, "五": 5, "六": 6, "七": 7, "八": 8, "九": 9 };
  var ZHUYIN_NUM = [
    [/ㄌㄧㄥˊ?/, 0], [/ㄧ(?![ㄢㄣㄤㄥㄝㄠㄡㄚㄛㄝ˙ˊˇˋ])/, 1], [/ㄦˋ/, 2], [/ㄌㄧㄤˇ/, 2], [/ㄙㄢ/, 3],
    [/ㄙˋ/, 4], [/ㄨˇ/, 5], [/ㄌㄧㄡˋ/, 6], [/ㄑㄧ(?![ㄢㄣㄤㄥㄝㄠㄡㄚㄛ])/, 7], [/ㄅㄚ(?![ㄢㄣㄤㄥㄞㄟㄠ])/, 8], [/ㄐㄧㄡˇ/, 9], [/ㄕˊ/, 10]
  ];
  function normDigits(s) {
    return String(s).replace(/[０-９]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 0xFEE0); });
  }
  function cnToNumber(s) {
    // 解析簡單國字數字（含十、百、千、萬）
    var total = 0, section = 0, num = null, any = false;
    for (var i = 0; i < s.length; i++) {
      var c = s[i];
      if (c in CN_DIGIT) { num = CN_DIGIT[c]; any = true; }
      else if (c === "十" || c === "百" || c === "千") {
        var unit = c === "十" ? 10 : c === "百" ? 100 : 1000;
        section += (num == null ? 1 : num) * unit; num = null; any = true;
      } else if (c === "萬") {
        section += num == null ? 0 : num; total += (section || 1) * 10000; section = 0; num = null; any = true;
      } else return null;
    }
    if (!any) return null;
    return total + section + (num == null ? 0 : num);
  }
  function numbersIn(text) {
    var s = normDigits(text), out = [];
    var m = s.match(/\d+(?:\.\d+)?/g) || [];
    m.forEach(function (x) { out.push(parseFloat(x)); });
    var runs = s.match(/[零〇一二兩兩三四五六七八九十百千萬]+/g) || [];
    runs.forEach(function (r) {
      // 連續寫法如「一二」也拆成個別數字
      var v = cnToNumber(r); if (v != null) out.push(v);
      for (var i = 0; i < r.length; i++) if (r[i] in CN_DIGIT) out.push(CN_DIGIT[r[i]]);
      if (r.indexOf("十") >= 0 && r.length === 1) out.push(10);
    });
    return out;
  }
  function cleanText(s) {
    return normDigits(s).toLowerCase().replace(/[\s，,。.、！!？?「」『』《》（）()：:；;“”"'’]/g, "");
  }
  function answerNumbers(ans) {
    var s = normDigits(ans).trim();
    var out = [];
    // 阿拉伯數字
    (s.match(/\d+(?:\.\d+)?/g) || []).forEach(function (x) { out.push(parseFloat(x)); });
    // 整個答案是國字數字（可帶單位）
    var core = s.replace(/(個|點|年|月|天|日|元|度|倍|條|顆|張|公分|公尺|公克|公斤|分鐘|小時|人|本|枝|片|隻|次|分之)/g, "");
    if (/^[零〇一二兩兩三四五六七八九十百千萬]+$/.test(core)) {
      var v = cnToNumber(core); if (v != null) out.push(v);
    }
    // 注音答案：看是不是在念數字
    if (/^[ㄅ-ㄩˊˇˋ˙]+$/.test(s)) {
      ZHUYIN_NUM.forEach(function (p) { if (p[0].test(s) && s.replace(/[ˊˇˋ˙]/g, "").length <= 3) out.push(p[1]); });
      if (/^ㄧ[ˊˇˋ]?$/.test(s)) out.push(1);
    }
    return out;
  }
  /** 回傳 true 表示提示洩漏了答案 */
  function leaks(hint, q) {
    var ans = String(q.options[q.answerIndex]);
    var h = String(hint);
    var a = cleanText(ans), hc = cleanText(h);
    if (a && hc.indexOf(a) >= 0) return true;
    // 標點符號類答案（如「。」）：直接比對原字元
    if (!a && ans.trim() && h.indexOf(ans.trim()) >= 0) return true;
    var nums = answerNumbers(ans);
    if (nums.length) {
      var hn = numbersIn(h);
      for (var i = 0; i < nums.length; i++) if (hn.indexOf(nums[i]) >= 0) return true;
    }
    // 正解若是注音，提示不能出現該注音
    if (/[ㄅ-ㄩ]/.test(ans) && h.indexOf(ans.trim()) >= 0) return true;
    return false;
  }

  function forQuestion(q) {
    if (!q || !q.options) return GENERIC[0];
    if (typeof q.hint === "string" && q.hint.trim() && !leaks(q.hint, q)) return q.hint.trim();
    var key = keyFor(q);
    var cands = (key && H[key] ? H[key].slice() : []).concat(GENERIC);
    for (var i = 0; i < cands.length; i++) if (!leaks(cands[i], q)) return cands[i];
    // 最後手段：逐字移除會洩漏的字元
    var ans = String(q.options[q.answerIndex]).trim();
    var bases = ["仔細讀題，比較各選項", "回想學過的內容", "慢慢讀題"];
    for (var b = 0; b < bases.length; b++) {
      var t = bases[b].split("").filter(function (c) { return ans.indexOf(c) < 0; }).join("");
      if (t.length >= 3 && !leaks(t, q)) return t;
    }
    return "……";
  }

  window.SoftHints = { forQuestion: forQuestion, leaks: leaks, keyFor: keyFor, _templates: H };
})();
