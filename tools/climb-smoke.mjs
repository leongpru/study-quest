import http from 'http';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { spawn } from 'child_process';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const mime = { '.html':'text/html', '.js':'text/javascript', '.css':'text/css' };
const server = http.createServer((req,res)=>{
  let p = decodeURIComponent(req.url.split('?')[0]);
  if (p === '/') p = '/index.html';
  const fp = path.join(root, p);
  if (!fp.startsWith(root) || !fs.existsSync(fp)) { res.writeHead(404); res.end('no'); return; }
  res.writeHead(200, {'Content-Type': mime[path.extname(fp)] || 'text/plain'});
  fs.createReadStream(fp).pipe(res);
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const port = server.address().port;
const url = 'http://127.0.0.1:'+port+'/';
const outDir = '/tmp/sq-climb-smoke';
fs.mkdirSync(outDir,{recursive:true});

const html = [
'<!doctype html><html><body>',
'<script>',
'window.__logs=[];',
'window.addEventListener("error", e => window.__logs.push("ERR:"+e.message+" @"+e.filename+":"+e.lineno));',
'window.addEventListener("unhandledrejection", e => window.__logs.push("REJ:"+String(e.reason)));',
'<\/script>',
'<iframe id="g" src="'+url+'" style="width:1280px;height:860px"></iframe>',
'<script>',
'const sleep = ms => new Promise(r=>setTimeout(r,ms));',
'(async () => {',
'  await sleep(2800);',
'  const w = document.getElementById("g").contentWindow;',
'  const d = document.getElementById("g").contentDocument;',
'  const logs = window.__logs.slice();',
'  const result = { title: d.title, hasClimb: !!(w.Climb), relics: w.Climb && w.Climb.RELICS.length, speciesB7: !!(w.GAME_DATA && w.GAME_DATA.SPECIES && w.GAME_DATA.SPECIES.b7), saveVersion: w.GAME_CONFIG && w.GAME_CONFIG.SAVE_VERSION, mapValidation: [], logs };',
'  let bad = 0;',
'  for (let seed = 1; seed <= 25; seed++) {',
'    for (let act = 1; act <= 4; act++) {',
'      const m = w.Climb.generateAct(seed * 41 + act, act);',
'      const v = w.Climb.validateAct(m);',
'      if (!v.ok) { bad++; if (result.mapValidation.length < 5) result.mapValidation.push({seed, act, errors: v.errors.slice(0,4)}); }',
'    }',
'  }',
'  result.mapBad = bad;',
'  try { localStorage.removeItem(w.GAME_CONFIG.SAVE_KEY); } catch(e){}',
'  d.location.reload();',
'  await sleep(2500);',
'  const w2 = document.getElementById("g").contentWindow;',
'  const d2 = document.getElementById("g").contentDocument;',
'  result.hasClimb2 = !!(w2.Climb);',
'  const newBtn = Array.from(d2.querySelectorAll("button")).find(b => /新的冒險|開始|新遊戲/.test(b.textContent||""));',
'  if (newBtn) { newBtn.click(); await sleep(700); }',
'  const nameInput = d2.querySelector("input, .name-input");',
'  if (nameInput) { nameInput.value = "小宇"; nameInput.dispatchEvent(new Event("input",{bubbles:true})); const ok = Array.from(d2.querySelectorAll("button")).find(b => /決定|確認|出發|下一步/.test(b.textContent||"")); if (ok) ok.click(); await sleep(800); }',
'  const starter = d2.querySelector("#starter-m1, [id^=starter-]");',
'  if (starter) { starter.click(); await sleep(300); }',
'  const startOk = Array.from(d2.querySelectorAll("button")).find(b => /出發|決定|選定|開始冒險/.test(b.textContent||""));',
'  if (startOk) { startOk.click(); await sleep(1400); }',
'  result.view = w2.GameDebug && w2.GameDebug.getView();',
'  result.hubHasMap = !!d2.querySelector("#climb-map");',
'  result.nodeCount = d2.querySelectorAll(".climb-node").length;',
'  result.available = d2.querySelectorAll(".climb-node.available").length;',
'  const st = w2.GameDebug && w2.GameDebug.getState();',
'  result.climbAct = st && st.climbAct;',
'  result.gold = st && st.gold;',
'  result.buttons = Array.from(d2.querySelectorAll("button")).map(b=>b.textContent).slice(0,20);',
'  const avail = d2.querySelector(".climb-node.available");',
'  if (avail) { avail.click(); await sleep(250); }',
'  const enter = d2.querySelector("#enter-node");',
'  if (enter) { enter.click(); await sleep(1600); }',
'  result.viewAfterEnter = w2.GameDebug && w2.GameDebug.getView();',
'  result.inBattle = !!(w2.GameDebug && w2.GameDebug.getBattle());',
'  const bat = w2.GameDebug && w2.GameDebug.getBattle();',
'  result.battleTier = bat && bat.tier;',
'  result.climbType = bat && bat.climbType;',
'  try { const raw = localStorage.getItem(w2.GAME_CONFIG.SAVE_KEY); result.saved = !!raw; const parsed = raw ? JSON.parse(raw) : null; result.savedVersion = parsed && parsed.version; result.savedHasClimb = !!(parsed && parsed.climbMap); } catch(e) { result.saveErr = String(e); }',
'  // migrate test in isolation',
'  try {',
'    const v2 = { version:2, trainerName:"測", party:[{uid:1,sid:"m1",level:5,hp:20,iv:{hp:10,atk:10,def:10,spd:10},ev:{hp:0,atk:0,def:0,spd:0},nature:"hardy",status:null,sleepTurns:0}], box:[], dexSeen:{m1:true}, dexCaught:{m1:true}, subjectCorrect:{math:2,chinese:0,english:0,science:0,social:0}, unlockedFloor:3, clearedFloors:[1,2], wrongNotes:[], recentQuestions:[], settings:{sound:false}, nextUid:2, champion:false, legend:false, battlesWon:2, gold:100, bag:{ball_poke:2,potion:1,cutcard:0,hintcard:0}, savedBattle:null };',
'    localStorage.setItem(w2.GAME_CONFIG.SAVE_KEY, JSON.stringify(v2));',
'    d2.location.reload(); await sleep(2500);',
'    const w3 = document.getElementById("g").contentWindow; const d3 = document.getElementById("g").contentDocument;',
'    const cont = Array.from(d3.querySelectorAll("button")).find(b => /繼續|讀取|冒險/.test(b.textContent||""));',
'    if (cont) { cont.click(); await sleep(1200); }',
'    const st3 = w3.GameDebug && w3.GameDebug.getState();',
'    result.migrateVersion = st3 && st3.version;',
'    result.migrateHasMap = !!(st3 && st3.climbMap);',
'    result.migrateGold = st3 && st3.gold;',
'    result.migrateParty = st3 && st3.party && st3.party.length;',
'    result.migrateView = w3.GameDebug && w3.GameDebug.getView();',
'    result.migrateErrors = (w3.__logs||[]).concat(window.__logs||[]);',
'  } catch(e) { result.migrateErr = String(e); }',
'  document.body.setAttribute("data-result", JSON.stringify(result));',
'  console.log("CLIMB_SMOKE="+JSON.stringify(result));',
'})();',
'<\/script></body></html>'
].join('\\n');

fs.writeFileSync(outDir+'/harness.html', html);
const chrome = spawn('google-chrome', [
  '--headless=new','--disable-gpu','--no-sandbox','--allow-insecure-localhost',
  '--virtual-time-budget=30000',
  '--dump-dom', 'file://'+outDir+'/harness.html'
], {stdio:['ignore','pipe','pipe']});
let stdout='', stderr='';
chrome.stdout.on('data', d=> stdout+=d);
chrome.stderr.on('data', d=> stderr+=d);
const code = await new Promise(r=> chrome.on('close', r));
server.close();
const m = stdout.match(/CLIMB_SMOKE=(\{[\s\S]*?\})(?=<|\n|$)/);
if (m) {
  try { console.log(JSON.stringify(JSON.parse(m[1]), null, 2)); }
  catch(e) { console.log(m[1].slice(0,5000)); }
} else {
  const attr = stdout.match(/data-result="([^"]*)"/);
  if (attr) console.log(attr[1].replace(/&quot;/g,'"').slice(0,5000));
  else { console.log('no marker code', code); console.log(stdout.slice(-2500)); }
}
