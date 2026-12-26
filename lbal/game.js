/* 幸运房东 · 网页复刻版 v4
   · 牌库抽 20 格、每转 3 选 1 符号、12 段固定租金（原作机制）
   · 符号效果 + 113 件物品效果（items.js，按游戏内官方描述实现）
   · 背包无上限，点按钮打开；物品可「使用 / 消除」
   · 点左侧符号或背包物品，右侧图鉴自动定位到该条目
   数据与素材全部来自游戏本体 pck
*/
(() => {
'use strict';

const D = window.LBAL;
const W = window.WIKI_DATA;
const IFX = window.IFX;
const SX = window.SYMX;

const SYM = {}, ITEM = {}, ESSN = {}, SDESC = {}, IDESC = {};
D.symbols.forEach(s => { SYM[s.k] = s; });
D.items.forEach(s => { ITEM[s.k] = s; });
D.essences.forEach(s => { ESSN[s.k] = s; });
if (W) {
  W.entities.forEach(e => {
    if (e.type === 'symbol') {
      if (!SYM[e.id]) SYM[e.id] = { k: e.id, n: e.name, v: 0, r: e.rarity };
      else SYM[e.id].n = e.name;
      SDESC[e.id] = e.desc || '';
      if (e.values && e.values.length) SYM[e.id].v = SYM[e.id].v || e.values[0];
    } else if (e.type === 'item') {
      if (!ITEM[e.id]) ITEM[e.id] = { k: e.id, n: e.name, v: 0, r: e.rarity };
      ITEM[e.id].n = e.name;
      if (!ITEM[e.id].r) ITEM[e.id].r = e.rarity;
      IDESC[e.id] = e.desc || '';
    } else if (e.type === 'essence') {
      ESSN[e.id] = { k: e.id, n: e.name, r: 'essence', v: 0 };
      IDESC[e.id] = e.desc || '';
    }
  });
}

const GR = (W && W.groups) || {};
const inG = (k, g) => (GR[g] || []).indexOf(k) >= 0;
const RZ = D.rarityZh || {};
const COLS = 5, ROWS = 4, SLOTS = COLS * ROWS;
const RENTS = [[25,5],[50,5],[100,6],[150,6],[225,7],[275,7],[375,8],[450,8],[575,9],[650,9],[700,10],[777,10]];
const START_DECK = ['coin','coin','coin','coin','coin'];
const RARW = { common:100, uncommon:45, rare:18, very_rare:7, legendary:2 };
const SYMPOOL = D.symbols.filter(s => s.k && s.k !== 'empty' && s.k !== 'missing' && s.n && !/^(dice\d|d3_\d)$/.test(s.k));
const ITEMPOOL = D.items.filter(it => it.k && it.k !== 'item_missing' && it.n);

const icon = k => (window.ICONS && window.ICONS[k]) || `assets/icons/${k}.png`;
const $ = id => document.getElementById(id);

/* 组的中文名（用于描述里 <group_xxx> 的显示） */
const GZ = {
  gem:'宝石', scaler:'随回合变值', poslikes:'位置类喜欢的东西', piratelikes:'海盗喜欢的东西', plant:'植物',
  food:'食物', fruit:'水果', witchlikes:'女巫喜欢的东西', farmerlikes:'农夫喜欢的东西', robinhates:'罗宾讨厌的东西',
  organism:'生物', human:'人类', doglikes:'狗喜欢的东西', monkeylikes:'猴子喜欢的东西', fruitlikes:'水果喜欢的东西',
  funny:'搞怪符号', spawner0:'生成类', darkhumor:'黑色幽默', triggerchance:'触发几率类', animal:'动物',
  beelikes:'蜜蜂喜欢的东西', booze:'酒', dwarflikes:'矮人喜欢的东西', anvillikes:'铁砧喜欢的东西', minerlikes:'矿工喜欢的东西',
  archlikes:'考古学家喜欢的东西', ore:'矿石', kyle:'凯尔', spiritbox:'灵异箱', box:'箱子类', arrow:'箭',
  robinlikes:'罗宾喜欢的东西', toddlerlikes:'小孩喜欢的东西', capsule:'胶囊类', halloween:'万圣节', counted:'计数类',
  raritymod:'稀有度修正', omelettestuff:'煎蛋材料', richlikes:'富豪喜欢的东西', bird:'鸟', chickenstuff:'鸡相关',
  spawner1:'生成类', suit:'花色牌', time_machine:'时光机类', fossillikes:'化石喜欢的东西', eachother:'互相影响',
  time_machine3:'时光机三类', destroyable_matryoshka:'可拆套娃', hex:'诅咒', triggerhex:'诅咒触发', chest:'箱子',
  slow:'慢性子', night:'夜晚', time_capsule_effects:'时间胶囊', void:'虚空', passed:'见过的', taken:'拿走的',
  essence:'精华', pepper:'辣椒',
};

const el = {
  reels:$('reels'), coins:$('coins'), dueText:$('dueText'), dueSub:$('dueSub'), pays:$('pays'),
  deckSize:$('deckSize'), spin:$('spinBtn'), bagBtn:$('bagBtn'), bagCount:$('bagCount'),
  pick:$('pick'), pickTitle:$('pickTitle'), pickSub:$('pickSub'), offers:$('offers'), skip:$('skipBtn'),
  bag:$('bag'), bagGrid:$('bagGrid'), bagClose:$('bagClose'),
  over:$('over'), overTitle:$('overTitle'), overStats:$('overStats'), again:$('againBtn'),
  log:$('log'), tip:$('tip'), swapHint:$('swapHint'),
  cxList:$('cxList'), cxSearch:$('cxSearch'), cxCount:$('cxCount'), cxDetail:$('cxDetail'),
};

let S = null, busy = false, reelNodes = [], offers = [], queue = 0;

const shuffle = a => {
  const r = a.slice();
  for (let i = r.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [r[i], r[j]] = [r[j], r[i]]; }
  return r;
};
const rand = n => Math.floor(Math.random() * n);
const pickOne = a => a[rand(a.length)];
const mkInst = k => ({ id: ++instId, k, mod: 0, age: 0, gave: 0, q: 0, dirs: null, zero: false, i: -1 });
let instId = 0;

/* 物品数量 */
const cnt = id => S.invent.reduce((a, o) => a + (o.key === id ? 1 : 0), 0);
const anyOf = ids => ids.some(id => cnt(id) > 0);
const deckCnt = k => S.deck.reduce((a, o) => a + (o.k === k ? 1 : 0), 0);

/* 周围 / 位置 */
function neighbours(i) {
  const c = Math.floor(i / ROWS), r = i % ROWS, out = [];
  for (let dc = -1; dc <= 1; dc++) for (let dr = -1; dr <= 1; dr++) {
    if (!dc && !dr) continue;
    const cc = c + dc, rr = r + dr;
    if (cc >= 0 && cc < COLS && rr >= 0 && rr < ROWS) out.push(cc * ROWS + rr);
  }
  return out;
}
const isCorner = i => {
  const c = Math.floor(i / ROWS), r = i % ROWS;
  return (c === 0 || c === COLS - 1) && (r === 0 || r === ROWS - 1);
};

/* ---------------- 符号相邻效果（原作分组） ---------------- */

const ADD = {
  dog:{ g:'doglikes', add:2 }, pirate:{ g:'piratelikes', add:1 }, witch:{ g:'witchlikes', add:2 },
  farmer:{ g:'farmerlikes', add:2 }, bee:{ g:'beelikes', add:2 }, dwarf:{ g:'dwarflikes', add:10 },
  toddler:{ g:'toddlerlikes', add:6 }, archaeologist:{ g:'archlikes', add:1 },
  frozen_fossil:{ g:'fossillikes', add:1 }, milionaire:{ g:'richlikes', add:2 },
};
const MUL = {
  sun:{ g:'flower', mul:5 }, rain:{ g:'flower', mul:2 }, joker:{ g:'suit', mul:2 },
  comedian:{ g:'funny', mul:3 }, chef:{ g:'food', mul:2 }, billionaire:{ g:'richlikes', mul:2 },
  bee:{ g:'beelikes', mul:2 },
};

/* 物品对符号的加值 / 倍率 */
function itemMods(k) {
  let a = 0, m = 1;
  for (const o of S.invent) {
    const A = IFX.add[o.key];
    if (A && (A.sym ? A.sym.includes(k) : inG(k, A.group))) a += A.v;
    const M = IFX.mul[o.key];
    if (M && (M.sym ? M.sym.includes(k) : inG(k, M.group))) m *= M.v;
  }
  return [a, m];
}

/* ---------------- API（供 items.js 的规则使用） ---------------- */

const API = {
  get S() { return S; },
  deck: () => S.deck,
  board: i => S.board[i],
  boardInsts: () => { S.board.forEach((o, i) => { if (o) o.i = i; }); return S.board.filter(Boolean); },
  idxOf: inst => S.board.indexOf(inst),
  nbInsts: i => neighbours(i).map(j => S.board[j]).filter(Boolean),
  nbHas: (i, k) => neighbours(i).some(j => S.board[j] && S.board[j].k === k),
  nbSameMax: i => {
    const m = {};
    let best = 0;
    for (const j of neighbours(i)) {
      const o = S.board[j];
      if (!o || o.k === 'empty') continue;
      m[o.k] = (m[o.k] || 0) + 1;
      if (m[o.k] > best) best = m[o.k];
    }
    return best;
  },
  maxSame: () => {
    const m = {};
    let best = 0;
    for (const o of S.board) {
      if (!o || o.k === 'empty') continue;
      m[o.k] = (m[o.k] || 0) + 1;
      if (m[o.k] > best) best = m[o.k];
    }
    return best;
  },
  allDistinct: () => {
    const seen = new Set();
    for (const o of S.board) {
      if (!o || o.k === 'empty') continue;
      if (seen.has(o.k)) return false;
      seen.add(o.k);
    }
    return true;
  },
  nEmpty: () => S.board.filter(o => !o).length,
  boardHasAdjacentTo: k => S.board.some(o => o && o.k === k),
  col: i => Math.floor(i / ROWS),
  row: i => i % ROWS,
  lastCol: () => COLS - 1,
  addCoins: n => { if (n) { S.coins += n; S.earned += Math.max(0, n); if (n > 0) S.spinGain += n; } },
  spinCoins: () => S.spinGain,
  killed: () => S.killed,
  count: id => cnt(id),
  countGroup: list => S.invent.reduce((a, o) => a + (list.some(g => inG(o.key, g)) ? 1 : 0), 0),
  name: k => (SYM[k] && SYM[k].n) || (ITEM[k] && ITEM[k].n) || k,
  log: s => logLine(s),
  kill: inst => killInst(inst),
  killMatching: pred => {
    let n = 0;
    for (const o of S.board.slice()) if (o && pred(o.k)) { killInst(o); n++; }
    return n;
  },
  takeMatching: pred => {
    let n = 0;
    for (let i = 0; i < SLOTS; i++) {
      const o = S.board[i];
      if (o && pred(o.k)) { S.board[i] = null; const d = S.deck.indexOf(o); if (d >= 0) S.deck.splice(d, 1); n++; }
    }
    return n;
  },
  spawnDeck: k => { S.deck.push(mkInst(k)); },
  drop1: id => { const i = S.invent.findIndex(o => o.key === id); if (i >= 0) S.invent.splice(i, 1); },
  dropAll: id => { S.invent = S.invent.filter(o => o.key !== id); },
  giftSymbols: n => {
    for (let i = 0; i < n; i++) S.deck.push(mkInst(mkPoolPick(SYMPOOL).k));
    logLine(`获得 ${n} 个符号`);
  },
  giftRarity: (r, n) => {
    const pool = SYMPOOL.filter(s => (s.r || 'common') === r);
    for (let i = 0; i < n; i++) if (pool.length) S.deck.push(mkInst(pickOne(pool).k));
  },
  giftGroup: (g, n) => {
    const pool = SYMPOOL.filter(s => inG(s.k, g));
    for (let i = 0; i < n; i++) if (pool.length) S.deck.push(mkInst(pickOne(pool).k));
  },
  giftPool: (g, n) => {
    const pool = g === 'symbol' ? SYMPOOL : SYMPOOL.filter(s => inG(s.k, g));
    for (let i = 0; i < (n || 1); i++) if (pool.length) S.deck.push(mkInst(pickOne(pool).k));
  },
  giftSeen: n => {
    const list = Array.from(S.seen).filter(k => SYM[k]);
    for (let i = 0; i < (n || 1); i++) if (list.length) S.deck.push(mkInst(pickOne(list)));
    logLine(`获得 ${Math.min(n, list.length)} 个见过的符号`);
  },
  pigAdd: n => { S.jarP += n; },
  pigGet: () => S.jarP,
  swAdd: n => { S.jarS += n; },
  swGet: () => S.jarS,
  eggGet: () => S.jarE,
  eggSet: n => { S.jarE = n; },
  fishGet: () => S.jarF,
  fishSet: n => { S.jarF = n; },
  rentSkip: () => { S.rentSkip = true; },
  coffeeBonus: () => { S.spinsLeft += 1; },
  pillowSkip: () => { S.pillow = true; S.spinsLeft = 1; },
  canNotPay: () => S.coins < RENTS[Math.min(S.pays, RENTS.length - 1)][0],
  spins: () => S.spins,
  spinsLeft: () => S.spinsLeft,
  enterSwap: () => { S.swapMode = 2; S.swapFree = 0; paintHint(); },
  swapAvailable: () => (S.swapFree || 0) > 0,
};
IFX.bind(API);

/* ---------------- 符号引擎环境（symbols.js 用） ---------------- */

const DIRS = [[-1,-1],[-1,0],[-1,1],[0,-1],[0,1],[1,-1],[1,0],[1,1]];
const RARORD = ['common','uncommon','rare','very_rare','legendary'];
const poolBy = (g) => SYMPOOL.filter(s => inG(s.k, g));
const poolRar = (minR) => SYMPOOL.filter(s => RARORD.indexOf(s.r || 'common') >= RARORD.indexOf(minR));
const randOf = (arr, fb) => (arr.length ? pickOne(arr).k : fb);

function rayOf(i, dir) {
  const out = [];
  let c = Math.floor(i / ROWS) + dir[0], r = (i % ROWS) + dir[1];
  while (c >= 0 && c < COLS && r >= 0 && r < ROWS) { out.push(c * ROWS + r); c += dir[0]; r += dir[1]; }
  return out;
}

const G = {
  groups: GR,
  board: () => S.board,
  deck: () => S.deck,
  invent: () => S.invent,
  at: i => S.board[i],
  allSlots: () => { const a = []; for (let i = 0; i < SLOTS; i++) a.push(i); return a; },
  adj: i => adjSet(i),
  isAdj: (i, j) => adjSet(i).indexOf(j) >= 0,
  rowOf: i => { const r = i % ROWS, out = []; for (let c = 0; c < COLS; c++) out.push(c * ROWS + r); return out; },
  corner: i => isCorner(i),
  kill: inst => killInst(inst),
  remove: inst => removeInst(inst),
  killMatching: pred => { let n = 0; for (const o of S.board.slice()) if (o && pred(o.k)) { killInst(o); n++; } return n; },
  removeMatching: pred => { let n = 0; for (const o of S.board.slice()) if (o && pred(o.k)) { removeInst(o); n++; } return n; },
  coins: n => API.addCoins(n),
  spawn: (k, n) => { for (let i = 0; i < (n || 1); i++) S.deck.push(mkInst(k)); },
  spawnItem: id => { S.invent.push({ key: id, name: API.name(id) }); logLine(`背包放入「${API.name(id)}」`); },
  giftItem: () => { const p = poolRar('common'); if (p.length) G.spawnItem(pickOne(p).k); },
  spawnFromKilled: () => {
    const list = Array.from(S.killTypes).filter(k => k !== 'time_capsule' && SYM[k]);
    if (list.length) G.spawn(pickOne(list));
  },
  killedTypes: () => Array.from(S.killTypes),
  killed: () => S.killed,
  hasItem: id => cnt(id) > 0,
  inGroup: (k, g) => inG(k, g),
  killCash: k => KILLCASH[k] || 0,
  cntItem: id => cnt(id),
  TM: () => cnt('time_machine'),
  cool: (n, cf) => Math.max(1, n - (cf && cnt('checkered_flag') ? 1 : 0)),
  spawnMul: () => (anyOf(['conveyor_belt']) ? 2 : 1),
  growthMul: () => 1 + (anyOf(['watering_can']) ? 1 : 0) + (anyOf(['fertilizer']) ? 0.5 : 0) + (cnt('sun') ? 0 : 0),
  coinMul: () => 1,
  addPick: n => { S.pickTemp += n; },
  skipPick: () => { S.skipPickFlag = true; },
  pendingRare: n => { S.pendingRare += n; },
  pendingCommon: n => { S.pendingCommon += n; },
  token: (type, n) => {
    if (type === 'removal') S.removals += n;
    else if (type === 'reroll') S.rerolls += n;
    else S.essences += n;
  },
  log: s => logLine(s),
  dice: (inst, n) => {
    if (inst.roll == null) inst.roll = anyOf(['lucky_dice']) ? n : 1 + rand(n);
    return inst.roll;
  },
  diceMin: () => S.board.some(o => o && (o.k === 'd3' || o.k === 'd5') && o.roll === 1),
  instValue: inst => {
    if (!inst) return 0;
    const i = S.board.indexOf(inst);
    if (i < 0) return (SYM[inst.k] && SYM[inst.k].v) || 0;
    return slotDetail(i).total;
  },
  ray: rayOf,
  plantPick: () => randOf(poolBy('plant'), 'flower'),
  gemPick: () => randOf(poolBy('gem'), 'pearl'),
  boozePick: () => randOf(poolBy('booze'), 'beer'),
  rarityPick: minR => randOf(poolRar(minR), 'flower'),
};
SX.bind(G);

const mkPoolPick = pool => {
  const total = pool.reduce((a, b) => a + (RARW[b.r] || 30), 0);
  let t = 1 + Math.random() * (total - 1);
  for (const s of pool) { t -= (RARW[s.r] || 30); if (t <= 0) return s; }
  return pool[0];
};

/* ---------------- 状态 ---------------- */

function newGame() {
  instId = 0;
  S = {
    pays:0, coins:1, deck:START_DECK.map(mkInst), board:null,
    spinsLeft:RENTS[0][1], invent:[], spins:0, earned:0, over:false,
    jarP:0, jarS:0, jarE:0, jarF:0, killed:0, spinGain:0,
    killTypes:new Set(), seen:new Set(),
    pickN:3, pickTemp:0, rerolls:0, removals:0, essences:0,
    pendingRare:0, pendingCommon:0, skipPickFlag:false,
    globalAdj:false, cornerGlobal:false, swapMode:0, rentSkip:false, pillow:false,
    rescrollReady:false, rescrollNext:false, rescrollCol:0, swapFree:1,
  };
  busy = false;
  el.log.innerHTML = '';
  el.pick.hidden = true; el.over.hidden = true; el.bag.hidden = true;
  S.board = drawBoard();
  buildReels();
  paintBoard();
  render();
  logLine('开局：牌库 5 个符号，交清 12 次租金就通关。');
}

function drawBoard() {
  const picked = shuffle(S.deck).slice(0, SLOTS);
  const b = new Array(SLOTS).fill(null);
  const slots = shuffle(Array.from({ length: SLOTS }, (_, i) => i)).slice(0, picked.length);
  picked.forEach((inst, n) => { b[slots[n]] = inst; });
  for (let i = 0; i < SLOTS; i++) if (b[i]) b[i].i = i;
  return b;
}

/* ---------------- 转盘 DOM ---------------- */

function buildReels() {
  el.reels.innerHTML = '';
  reelNodes = [];
  for (let c = 0; c < COLS; c++) {
    const reel = document.createElement('div'); reel.className = 'reel';
    const strip = document.createElement('div'); strip.className = 'strip';
    reel.appendChild(strip); el.reels.appendChild(reel);
    reelNodes.push({ reel, strip });
  }
}

function slotNode(inst, idx) {
  const slot = document.createElement('div');
  slot.className = 'slot';
  const img = document.createElement('img');
  img.className = 'ico';
  const k = inst && SYM[inst.k] ? inst.k : 'empty';
  img.src = icon(k);
  img.dataset.k = k;
  if (inst && SYM[inst.k]) bindTip(img, 'symbol', inst.k);
  slot.appendChild(img);
  if (typeof idx === 'number') slot.addEventListener('click', () => onSlotClick(idx));
  return slot;
}

const colInsts = c => { const o = []; for (let r = 0; r < ROWS; r++) o.push(S.board[c * ROWS + r]); return o; };

function paintBoard() {
  reelNodes.forEach((n, c) => {
    n.strip.style.transition = 'none';
    n.strip.style.transform = 'translateY(0)';
    n.strip.innerHTML = '';
    colInsts(c).forEach((inst, r) => n.strip.appendChild(slotNode(inst, c * ROWS + r)));
  });
}
const slotH = () => (reelNodes[0] ? reelNodes[0].reel.clientHeight / 4 : 48);

/* ---------------- 渲染 ---------------- */

function render() {
  el.coins.textContent = S.coins;
  el.pays.textContent = S.pays;
  const seg = RENTS[Math.min(S.pays, RENTS.length - 1)];
  el.dueText.innerHTML = `需在 <b>${Math.max(0, S.spinsLeft)}</b> 次旋转后支付 <b>$${seg[0]}</b>`;
  el.dueSub.textContent = S.coins >= seg[0] ? '已经够付租金，继续攒' : `还差 $${seg[0] - S.coins}`;
  el.deckSize.textContent = S.deck.length;
  el.bagCount.textContent = S.invent.length;
  el.bagCount.className = S.invent.length ? '' : 'zero';
  el.spin.disabled = busy || S.over;
  if (!el.bag.hidden) paintBag();
}

function paintHint() {
  if (!el.swapHint) return;
  if (S.swapMode > 0) {
    el.swapHint.textContent = `交换装置：再点 ${S.swapMode} 个转盘上的符号互换位置`;
    el.swapHint.hidden = false;
  } else el.swapHint.hidden = true;
}

/* ---------------- 背包 ---------------- */

function paintBag() {
  el.bagGrid.innerHTML = '';
  if (!S.invent.length) {
    const p = document.createElement('div');
    p.className = 'empty-note';
    p.textContent = '背包是空的。每次付完租金可以拿走一件物品。';
    el.bagGrid.appendChild(p);
    return;
  }
  S.invent.forEach(o => {
    const cell = document.createElement('div');
    cell.className = 'bagcell';
    const im = document.createElement('img');
    im.src = icon(o.key); im.alt = o.name;
    cell.appendChild(im);
    cell.addEventListener('mouseenter', e => showTip(e, 'item', o.key));
    cell.addEventListener('mousemove', moveTip);
    cell.addEventListener('mouseleave', hideTip);
    cell.addEventListener('click', () => {
      locate('item', o.key);
      const u = IFX.usable[o.key];
      if (u) { useItem(o.key); return; }
    });
    const u = IFX.usable[o.key];
    if (u && (!u.cond || u.cond(API))) {
      const b = document.createElement('button');
      b.className = 'usebtn';
      b.textContent = u.label;
      b.addEventListener('click', ev => { ev.stopPropagation(); useItem(o.key); });
      cell.appendChild(b);
    }
    el.bagGrid.appendChild(cell);
  });
}

function useItem(id) {
  const u = IFX.usable[id];
  if (!u) return;
  if (u.cond && !u.cond(API)) { logLine(`「${API.name(id)}」现在还不能用`); return; }
  u.fn(API);
  if (S.invent.some(o => o.key === id)) { /* 未消耗 */ }
  el.bag.hidden = true;
  hideTip();
  repaint();
  render();
}

el.bagBtn.addEventListener('click', () => { el.bag.hidden = false; paintBag(); });
el.bagClose.addEventListener('click', () => { el.bag.hidden = true; hideTip(); });

/* ---------------- 悬停介绍 ---------------- */

function renderDesc(d, values) {
  if (!d) return '';
  return d
    .replace(/<icon_([A-Za-z0-9_]+)>/g, (m, k) => `<img class="inl px" src="${icon(k)}" alt="${k}">`)
    .replace(/<group_([A-Za-z0-9_]+)>/g, (m, g) => `<span class="gp">${GZ[g] || g}</span>`)
    .replace(/<value_([0-9]+)>/g, (m, n) => {
      const v = values && values[+n - 1];
      return v === undefined || v === null ? '—' : String(v);
    })
    .replace(/<color_[0-9A-Fa-f]+>/g, '').replace(/<text_color_[a-z_]+>/g, '').replace(/<end>/g, '')
    .replace(/<all_and_[a-z]+>/g, '全部').replace(/<last_([A-Za-z0-9_]+)>/g, (m, g) => (GZ[g] ? '<span class="gp">' + GZ[g] + '</span>' : '最后添加的'))
    .replace(/\n/g, '<br>');
}

function tipContent(type, k) {
  if (type === 'symbol') {
    const s = SYM[k]; if (!s) return null;
    const val = s.v ? `<b class="cd">给予 ${s.v} 枚</b>` : '';
    const vals = (W && (W.entities.find(e => e.id === k) || {}).values) || null;
    const body = SDESC[k] ? renderDesc(SDESC[k], vals) : '没有额外效果。';
    return { title: s.n, rar: RZ[s.r] || s.r || '', body: `${val}<div class="tx">${body}</div>` };
  }
  const it = ITEM[k] || ESSN[k];
  if (!it) return null;
  const vals = (W && (W.entities.find(e => e.id === k) || {}).values) || null;
  const body = IDESC[k] ? renderDesc(IDESC[k], vals) : '这件物品没有额外说明。';
  return { title: it.n || k, rar: RZ[it.r] || (k.endsWith('_essence') ? '精华' : ''), body: `<div class="tx">${body}</div>` };
}

function showTip(e, type, k, pinned) {
  const data = tipContent(type, k);
  if (!data) return;
  el.tip.innerHTML = `<h4>${data.title}</h4><div class="r">${data.rar}</div><div class="e">${data.body}</div>`;
  el.tip.classList.add('on');
  moveTip(e);
  if (pinned) { clearTimeout(el.tip._t); el.tip._t = setTimeout(hideTip, 3200); }
}
function moveTip(e) {
  if (!el.tip.classList.contains('on')) return;
  const x = (e.clientX || 0) + 14, y = (e.clientY || 0) + 16;
  const w = el.tip.offsetWidth, h = el.tip.offsetHeight;
  el.tip.style.left = Math.min(x, window.innerWidth - w - 8) + 'px';
  el.tip.style.top = Math.min(y, window.innerHeight - h - 8) + 'px';
}
function hideTip() { el.tip.classList.remove('on'); }

function bindTip(node, type, k) {
  node.addEventListener('mouseenter', e => showTip(e, type, k));
  node.addEventListener('mousemove', moveTip);
  node.addEventListener('mouseleave', hideTip);
  node.addEventListener('click', e => {
    showTip(e, type, k, true);
    if (S.swapMode > 0) return;
    locate(type, k);
  });
  node.addEventListener('touchstart', e => {
    const t = e.touches[0];
    showTip(t, type, k, true);
    locate(type, k);
  }, { passive: true });
}

/* ---------------- 价值计算 ---------------- */

function emptyVal() {
  const lemon = cnt('lemon');
  return lemon ? lemon * 1 : 0;
}

/* 某一格的可视相邻范围（望远镜 / 量角器会扩大） */
function adjSet(i) {
  if (S.globalAdj || (S.cornerGlobal && isCorner(i))) {
    const all = [];
    for (let j = 0; j < SLOTS; j++) if (j !== i) all.push(j);
    return all;
  }
  return neighbours(i);
}

/* 单格明细（不含野card二级计算） */
function detailOne(i) {
  const inst = S.board[i];
  const blank = { i, base: 0, adds: [], muls: [], iadd: 0, imul: 1, vadd: 0, vmul: 1, total: 0, wc: false };
  if (!inst || inst.k === 'empty' || !SYM[inst.k]) {
    const e = emptyVal();
    let va = 0;
    for (const it of S.invent) {
      const f = IFX.value[it.key];
      if (!f) continue;
      const r = f(API, i, 'empty');
      if (typeof r === 'number') va += r;
      else if (r && r.coin) va += r.coin;
    }
    return Object.assign({}, blank, { base: e, vadd: va, total: Math.max(0, e + va) });
  }
  const s = SYM[inst.k];
  if (inst.zero) return Object.assign({}, blank, { base: s.v || 0, total: 0 });

  const base = (s.v || 0) + (inst.mod || 0);
  const adds = [], muls = [];

  /* 自受益（狗 / 蜜蜂 / 蛋卷 / 骰子 / 周期类 / 花色 / 虚空 ...） */
  const fv = SX.VAL[inst.k];
  if (fv && inst.k !== 'wildcard') {
    const r = fv(i, inst) || {};
    if (r.add) adds.push({ from: i, v: r.add, self: true });
    if (r.mul) muls.push({ from: i, v: r.mul, self: true });
  }

  /* 邻居施与（太阳 / 厨师 / 女巫 / 国王 ...） */
  for (const x of SX.incoming(i, inst.k)) {
    if (x.mul) muls.push({ from: x.from, v: x.mul });
    if (x.add) adds.push({ from: x.from, v: x.add });
  }

  /* 箭头射线上 */
  for (let j = 0; j < SLOTS; j++) {
    const o = S.board[j];
    if (!o) continue;
    const mv = o.k === 'golden_arrow' ? 4 : o.k === 'silver_arrow' ? 3 : o.k === 'bronze_arrow' ? 2 : 0;
    if (!mv) continue;
    if ((o.dirs || []).some(d => rayOf(j, d).indexOf(i) >= 0)) muls.push({ from: j, v: mv });
  }

  /* 物品对符号的加值 / 倍率 */
  let iadd = 0, imul = 1;
  for (const o of S.invent) {
    if (!IFX.add[o.key] && !IFX.mul[o.key]) continue;
    const A = IFX.add[o.key];
    if (A && (A.sym ? A.sym.includes(inst.k) : inG(inst.k, A.group))) iadd += A.v;
    const MM = IFX.mul[o.key];
    if (MM && (MM.sym ? MM.sym.includes(inst.k) : inG(inst.k, MM.group))) imul *= MM.v;
  }

  /* 物品的动态规则 */
  let vadd = 0, vmul = 1;
  for (const o of S.invent) {
    const f = IFX.value[o.key];
    if (!f) continue;
    const r = f(API, i, inst.k);
    if (typeof r === 'number') vadd += r;
    else if (r) { if (r.mul) vmul *= r.mul; if (r.coin) vadd += r.coin; }
  }

  const addSum = adds.reduce((t, x) => t + x.v, 0);
  const mulTot = muls.reduce((t, x) => t * x.v, 1);

  let v = (base + addSum) * mulTot;
  v = v * imul + iadd;
  v = v * vmul + vadd;
  if (S.rescrollReady && S.rescrollCol === Math.floor(i / ROWS)) v *= 2;

  return { i, base, adds, muls, iadd, imul, vadd, vmul, total: Math.max(0, Math.round(v)), wc: false };
}

let DETAIL = null;

function computeAllDetails() {
  const det = [];
  for (let i = 0; i < SLOTS; i++) det.push(detailOne(i));
  const hasCS = anyOf(['card_shark']);
  const hasCopy = anyOf(['copycat']);
  for (let i = 0; i < SLOTS; i++) {
    const inst = S.board[i];
    if (!inst) continue;
    const isWC = inst.k === 'wildcard' ||
      (hasCopy && inst.k === 'cat') ||
      (hasCS && inG(inst.k, 'suit') && neighbours(i).some(j => S.board[j] && S.board[j].k === 'card_shark'));
    if (!isWC) continue;
    let best = 0, bestJ = -1;
    for (const j of neighbours(i)) { const d = det[j]; if (d && d.total > best) { best = d.total; bestJ = j; } }
    if (best > 0) {
      det[i] = Object.assign({}, det[i], {
        adds: [{ from: bestJ, v: best, self: true }],
        total: Math.max(0, Math.round(best * (det[i].imul || 1))), wc: true,
      });
    }
  }
  return det;
}

function slotDetail(i) {
  if (!DETAIL) DETAIL = computeAllDetails();
  return DETAIL[i];
}
function valueOf(i) { return slotDetail(i).total; }

/* ---------------- 旋转 ---------------- */

function runPre() {
  for (const o of S.invent.slice()) {
    const f = IFX.pre[o.key];
    if (f) f(API, o);
  }
}

function spin() {
  if (busy || S.over || !el.pick.hidden) return;
  if (S.swapMode > 0) return;
  if (S.coins < 1) { gameOver('连一枚金币都没有了，转不动'); return; }

  busy = true;
  el.spin.disabled = true;
  S.coins -= 1;
  S.spinGain = 0;
  el.coins.textContent = S.coins;

  runPre();

  const next = drawBoard();
  const H = slotH();
  let done = 0;
  reelNodes.forEach((n, c) => {
    const oldList = colInsts(c), newList = colInstsFrom(next, c);
    n.strip.style.transition = 'none';
    n.strip.style.transform = 'translateY(0)';
    n.strip.innerHTML = '';
    oldList.forEach((o, r) => n.strip.appendChild(slotNode(o, c * ROWS + r)));
    newList.forEach((o, r) => n.strip.appendChild(slotNode(o, c * ROWS + r)));
    setTimeout(() => {
      n.strip.style.transition = 'transform .34s cubic-bezier(.3,.9,.4,1)';
      n.strip.style.transform = `translateY(-${ROWS * H}px)`;
      setTimeout(() => {
        n.strip.style.transition = 'none';
        n.strip.style.transform = 'translateY(0)';
        n.strip.innerHTML = '';
        newList.forEach((o, r) => n.strip.appendChild(slotNode(o, c * ROWS + r)));
        if (++done === COLS) { S.board = next; settle(); }
      }, 350);
    }, c * 60);
  });
}
function colInstsFrom(board, c) { const o = []; for (let r = 0; r < ROWS; r++) o.push(board[c * ROWS + r]); return o; }

/* ---------------- 结算 ---------------- */

/* 结算动画速度 / 合计飘字开关（可在设置里改） */
let animSpeed = Number(localStorage.getItem('lbal.speed') || 175);
let showSum = localStorage.getItem('lbal.sum') !== '0';
const animMs = () => (Number.isFinite(animSpeed) && animSpeed > 0 ? animSpeed : 175);

function settle() {
  S.spins++;
  S.rescrollReady = S.rescrollNext; S.rescrollNext = false;
  S.globalAdj = anyOf(['telescope']) && S.spins % 3 === 0;
  S.cornerGlobal = anyOf(['protractor']) && S.spins % 3 === 0;
  S.pickTemp = 0;

  /* 本转临时状态清零；箭头选方向 */
  for (let i = 0; i < SLOTS; i++) {
    const o = S.board[i];
    if (!o) continue;
    o.i = i; o.roll = null; o.zero = false;
    if (o.k === 'golden_arrow' || o.k === 'silver_arrow' || o.k === 'bronze_arrow') {
      const n = anyOf(['quiver']) ? 2 : 1;
      o.dirs = [];
      for (let t = 0; t < n; t++) o.dirs.push(DIRS[rand(DIRS.length)]);
    } else o.dirs = null;
  }

  DETAIL = computeAllDetails();
  const seq = buildSeq();
  if (!seq.length) { bumpGave(); runEffects(); return; }
  let k = 0;
  const step = () => {
    if (k >= seq.length) { bumpGave(); runEffects(); return; }
    const st = seq[k++];
    if (st.gain) {
      S.coins += st.gain; S.earned += st.gain; S.spinGain += st.gain;
      el.coins.textContent = S.coins;
    }
    if (st.hud) floatHud(st.txt, st.cls);
    else if (st.i >= 0) floatSlot(st.i, st.txt, st.cls);
    setTimeout(step, animMs());
  };
  step();
}

/* 结算完：给"本转有过产出"的符号计 +1 次给予，并处理永久累积 */
function bumpGave() {
  for (let i = 0; i < SLOTS; i++) {
    const inst = S.board[i];
    if (!inst) continue;
    const d = DETAIL[i];
    SX.afterCalc(i, inst, d);
    const g = SX.gaveCount(i, inst, d.total);
    if (g) inst.gave += g;
  }
}

/* 把每个符号的收益拆成一串动画步骤：基础 → 相邻加成 → 倍率 → 合计 */
function buildSeq() {
  const det = [];
  for (let i = 0; i < SLOTS; i++) det.push(slotDetail(i));
  const seq = [];

  const itemAdd = det.reduce((t, d) => t + d.iadd, 0);
  if (itemAdd) seq.push({ hud: true, txt: (itemAdd > 0 ? '物品 +' : '物品 ') + itemAdd, cls: 'fl-item', gain: itemAdd });

  let bestMul = 1;
  det.forEach(d => { if (d.imul > bestMul) bestMul = d.imul; });
  if (bestMul > 1) seq.push({ hud: true, txt: '物品 ×' + bestMul, cls: 'fl-item', gain: 0 });

  det.forEach(d => {
    if (!d.total && !d.adds.length && !d.muls.length) return;
    if (d.base) seq.push({ i: d.i, txt: '+' + d.base, cls: '', gain: d.base });
    d.adds.forEach(a => seq.push({ i: a.from, txt: '+' + a.v, cls: 'fl-add', gain: a.v }));
    d.muls.forEach(m => seq.push({ i: m.from, txt: '×' + m.v, cls: 'fl-mul', gain: 0 }));
    const rest = d.total - d.base - d.adds.reduce((t, x) => t + x.v, 0) - d.iadd;
    const hasExtra = d.adds.length || d.muls.length || d.iadd || d.imul !== 1 || d.vadd || d.vmul !== 1;
    if (rest > 0 || (showSum && hasExtra)) seq.push({ i: d.i, txt: '+' + d.total, cls: 'fl-sum', gain: Math.max(0, rest) });
  });
  return seq;
}

function floatSlot(i, txt, cls) {
  const c = Math.floor(i / ROWS), r = i % ROWS;
  const reel = reelNodes[c];
  if (!reel) return;
  const slot = reel.strip.children[r];
  if (slot) { slot.classList.add('hit'); setTimeout(() => slot.classList.remove('hit'), 140); }
  const fl = document.createElement('div');
  fl.className = 'float ' + (cls || '');
  fl.textContent = txt;
  fl.style.top = (r * slotH() + slotH() * 0.42) + 'px';
  reel.reel.appendChild(fl);
  setTimeout(() => fl.remove(), 950);
}

function floatHud(txt, cls) {
  const r = el.coins.getBoundingClientRect();
  const fl = document.createElement('div');
  fl.className = 'float hudfloat ' + (cls || '');
  fl.textContent = txt;
  fl.style.left = (r.left + r.width / 2) + 'px';
  fl.style.top = (r.top + r.height + 2) + 'px';
  document.body.appendChild(fl);
  setTimeout(() => fl.remove(), 1000);
}

function runEffects() {
  const gain = S.spinGain;

  /* 符号每转效果（生成 / 消除 / 自毁判定） */
  for (let i = 0; i < SLOTS; i++) {
    const inst = S.board[i];
    if (!inst) continue;
    const fn = SX.SPIN[inst.k];
    if (fn) fn(i, inst);
  }

  /* 物品每 n 转固定收益 */
  for (const o of S.invent.slice()) {
    const e = IFX.every[o.key];
    if (!e) continue;
    if (e.needRemoval && S.removals < e.needRemoval) continue;
    if (S.spins % e.n !== 0) continue;
    if (e.coin) { API.addCoins(e.coin); logLine(`「${API.name(o.key)}」+${e.coin}`); }
    if (e.reroll) S.rerolls += e.reroll;
    if (e.removal) S.removals += e.removal;
    if (e.essence) { const k = e.essence * (1 + cnt('popsicle')); S.essences += k; logLine(`洗碗机产出 ${k} 枚精华`); }
    if (e.pick) { S.pickN = Math.max(1, S.pickN + e.pick); logLine(`「${API.name(o.key)}」：可选择的符号 +${e.pick}`); }
    if (e.pickFlat) { S.pickN = Math.max(1, S.pickN + e.pickFlat); logLine(`「${API.name(o.key)}」：可选择的符号 ${e.pickFlat}`); }
    if (e.pickTemp) S.pickTemp += e.pickTemp;
    if (e.save) S.jarP += e.save;
    if (e.spawn) API.spawnDeck(e.spawn);
    if (e.rescroll) { S.rescrollNext = true; S.rescrollCol = rand(COLS); logLine('油罐：这次有一列符号加倍'); }
  }

  /* 物品每转规则 */
  for (const o of S.invent.slice()) {
    const f = IFX.spin[o.key];
    if (f) f(API, o);
  }

  /* 代币消费：有了移除/重掷代币就顺手清废品，触发灰辣椒 / 青绿辣椒 */
  spendTokens();

  /* 老化 */
  for (const inst of S.board) if (inst) inst.age++;
  S.swapFree = 1;
  repaint();
  afterSettle(gain);
}

function spendTokens() {
  if (S.removals > 0) {
    const idx = S.board.findIndex(o => o && (o.k === 'dud' || o.k === 'missing'));
    if (idx >= 0) {
      S.removals--;
      killInst(S.board[idx]);
      if (cnt('gray_pepper')) API.addCoins(6 * cnt('gray_pepper'));
      logLine('用掉一枚移除代币，清走一个废品');
    }
  }
  if (S.rerolls > 0) {
    if (S.board.some(o => o && (o.k === 'd3' || o.k === 'd5'))) {
      S.rerolls--;
      if (cnt('lime_pepper')) API.addCoins(6 * cnt('lime_pepper'));
      logLine('用掉一枚重掷代币，重新掷了骰子');
    }
  }
}

function repaint() {
  for (let i = 0; i < SLOTS; i++) { const o = S.board[i]; if (o) o.i = i; }
  reelNodes.forEach((n, c) => {
    n.strip.style.transition = 'none';
    n.strip.style.transform = 'translateY(0)';
    n.strip.innerHTML = '';
    colInsts(c).forEach((inst, r) => n.strip.appendChild(slotNode(inst, c * ROWS + r)));
  });
  S.spinGain = 0;
}

function afterSettle(gain) {
  busy = false;
  S.spinsLeft--;
  logLine(`旋转 <b>+$${gain}</b> · 还剩 ${Math.max(0, S.spinsLeft)} 次`);
  render();

  if (S.spinsLeft <= 0) { payRent(); return; }
  openPick('symbol');
}

/* ---------------- 符号每转效果 ---------------- */

function ctxSet(inst, i) {
  return {
    inst, i,
    addCoins(n) { API.addCoins(n); },
    nbs() { return neighbours(i).map(j => ({ j, inst: S.board[j] })).filter(o => o.inst); },
    nbsWith(g) { return this.nbs().filter(o => inG(o.inst.k, g)); },
    destroy(o) { killInst(o.inst); },
    destroySelf() { killInst(inst); },
    spawn(k) { S.deck.push(mkInst(k)); },
    perm(n) { inst.mod += n; },
  };
}

/* 生成/变形概率受物品影响 */
const pmul = () => (anyOf(['conveyor_belt']) ? 2 : 1);
const coopMul = () => (anyOf(['chicken_coop']) ? 3 : 1);
const growthMul = () => 1 + (anyOf(['watering_can']) ? 1 : 0) + (anyOf(['fertilizer']) ? 0.5 : 0);
const TM = () => cnt('time_machine');
const CF = () => cnt('checkered_flag');

const ON_SPIN = {
  cat: c => { for (const o of c.nbsWith('food')) { c.addCoins(9); c.perm(1); c.destroy(o); } },
  monkey: c => { for (const o of c.nbsWith('monkeylikes')) { c.addCoins(6); c.destroy(o); } },
  miner: c => { for (const o of c.nbs().filter(o => o.inst.k === 'ore' || o.inst.k === 'big_ore')) { c.addCoins(20); c.destroy(o); } },
  dwarf: c => { for (const o of c.nbs().filter(o => o.inst.k === 'ore' || o.inst.k === 'big_ore')) { c.addCoins(10); c.destroy(o); } },
  goldfish: c => { for (const o of c.nbsWith('toddlerlikes')) { c.addCoins(15); c.destroy(o); } },
  bounty_hunter: c => { for (const o of c.nbs().filter(o => o.inst.k === 'thief')) { c.addCoins(20); c.destroy(o); } },
  general_zaroff: c => { for (const o of c.nbsWith('human')) { c.addCoins(25); c.destroy(o); } },
  mouse: c => { for (const o of c.nbs().filter(o => o.inst.k === 'cheese')) { c.addCoins(20); c.destroy(o); } },
  bear: c => { for (const o of c.nbs().filter(o => o.inst.k === 'honey')) { c.addCoins(40); c.destroy(o); } },
  key: c => { for (const o of c.nbs().filter(o => inG(o.inst.k, 'chest'))) o.inst.age += 99; },
  treasure_chest: c => { if (c.nbs().some(o => o.inst.k === 'key' || o.inst.k === 'magic_key')) c.destroySelf(); },
  lockbox: c => { if (c.nbs().some(o => o.inst.k === 'key' || o.inst.k === 'magic_key')) c.destroySelf(); },
  safe: c => { if (c.nbs().some(o => o.inst.k === 'key' || o.inst.k === 'magic_key')) c.destroySelf(); },
  mega_chest: c => { if (c.nbs().some(o => o.inst.k === 'key' || o.inst.k === 'magic_key')) c.destroySelf(); },
  magpie: c => { if (c.inst.age % 4 === 0) c.addCoins(9); },
  snail: c => { if (c.inst.age % 4 === 0) c.addCoins(5); },
  sloth: c => { if (c.inst.age % 2 === 0) c.addCoins(4); },
  king_midas: c => c.addCoins(3),
  midas_bomb: c => { const n = c.nbs(); if (n.length) { c.addCoins(7); c.destroy(n[rand(n.length)]); } },
  d5: c => c.addCoins(anyOf(['lucky_dice']) ? 5 : 1 + rand(5)),
  d3: c => c.addCoins(anyOf(['lucky_dice']) ? 3 : 1 + rand(3)),
  anchor: c => { if (isCorner(c.i)) c.addCoins(4); },
  ninja: c => { const n = c.nbs().filter(o => o.inst.k === 'ninja').length; if (n) c.addCoins(-n); },
  cultist: c => { const n = c.nbs().filter(o => o.inst.k === 'cultist').length; if (n) c.addCoins(n + (deckCnt('cultist') >= 3 ? 1 : 0)); },
  diamond: c => { const n = c.nbs().filter(o => o.inst.k === 'diamond').length; if (n) c.addCoins(n); },
  beehive: c => { if (Math.random() < (1 / 3) * pmul()) c.spawn('bee'); },
  chicken: c => { const n = 4 - Math.min(3, CF() + 0); if (c.inst.age % Math.max(1, n) === 0) c.spawn('egg'); },
  cow: c => { if (c.inst.age % 5 === 0) c.spawn('milk'); },
  tomb: c => { if (c.inst.age % 6 === 0) c.spawn('spirit'); },
  oyster: c => { if (c.inst.age % 5 === 0) c.spawn('pearl'); },
  mine: c => { const n = Math.max(1, 2 - CF()); if (c.inst.age % n === 0) c.spawn('ore'); },
  bartender: c => { if (Math.random() < 0.12 * pmul()) c.spawn(rand(2) ? 'beer' : 'wine'); },
  seed: c => {
    if (Math.random() < 0.3 * growthMul() * pmul()) {
      let target = 'flower';
      if (anyOf(['fertilizer'])) target = pickOne(SYMPOOL.filter(s => ['rare','very_rare','legendary'].includes(s.r)))?.k || 'flower';
      c.destroySelf(); c.spawn(target);
    }
  },
  egg: c => { if (Math.random() < 0.1 * coopMul() * pmul()) { c.destroySelf(); c.spawn('chick'); } },
  chick: c => { if (Math.random() < 0.12 * pmul()) { c.destroySelf(); c.spawn('chicken'); } },
  goose: c => { if (Math.random() < 0.02 * pmul()) c.spawn('golden_egg'); },
  rabbit: c => { if (Math.random() < 0.1 * pmul()) c.spawn('rabbit'); },
  coal: c => { if (c.inst.age >= Math.max(1, 20 - 5 * TM())) { c.destroySelf(); c.spawn('diamond'); } },
  present: c => { if (c.inst.age >= 12) c.destroySelf(); },
  bubble: c => { if (c.inst.age >= 3) c.destroySelf(); },
  spirit: c => { if (c.inst.age >= 4) c.destroySelf(); },
  bar_of_soap: c => { c.spawn('bubble'); if (c.inst.age >= 3) c.destroySelf(); },
  matryoshka_doll_1: c => { if (c.inst.age >= Math.max(1, 3 - 2 * TM())) { c.destroySelf(); c.spawn('matryoshka_doll_2'); } },
  matryoshka_doll_2: c => { if (c.inst.age >= Math.max(1, 5 - 2 * TM())) { c.destroySelf(); c.spawn('matryoshka_doll_3'); } },
  matryoshka_doll_3: c => { if (c.inst.age >= Math.max(1, 7 - 2 * TM())) { c.destroySelf(); c.spawn('matryoshka_doll_4'); } },
  matryoshka_doll_4: c => { if (c.inst.age >= Math.max(1, 9 - 2 * TM())) { c.destroySelf(); c.spawn('matryoshka_doll_5'); } },
  void_creature: c => { const e = neighbours(c.i).filter(j => !S.board[j]).length; if (e === 0) { c.addCoins(8); c.destroySelf(); } else c.addCoins(e); },
};

/* 被摧毁时的效果 */
const KILLCASH = {
  chemical_seven: 7, billionaire: 39, safe: 30, lockbox: 15, treasure_chest: 50, mega_chest: 100,
  target: 10, present: 10, tedium_capsule: 5,
  void_stone: 8, void_fruit: 8, void_creature: 8,
};

function killInst(inst) {
  if (!inst) return;
  if (inst.k === 'spirit' && anyOf(['undertaker'])) { logLine('殡仪员护住了幽灵'); return; }
  const pos = S.board.indexOf(inst);
  if (pos >= 0) {
    const doveIdx = S.board.findIndex((o, j) => o && o.k === 'dove' && neighbours(j).indexOf(pos) >= 0);
    if (doveIdx >= 0) { S.board[doveIdx].mod += 1; logLine(`鸽子护住了「${API.name(inst.k)}」`); return; }
  }
  const d = S.deck.indexOf(inst); if (d >= 0) S.deck.splice(d, 1);
  if (pos >= 0) S.board[pos] = null;
  S.killTypes.add(inst.k);
  onDestroy(inst);
}

/* 被移除（移除代币 / 潜水员等）：不计入"消除"，但计入"已被消除或移除" */
function removeInst(inst) {
  if (!inst) return;
  if (inst.k === 'dud') { logLine('无用之物无法被移除'); return; }
  const d = S.deck.indexOf(inst); if (d >= 0) S.deck.splice(d, 1);
  const pos = S.board.indexOf(inst); if (pos >= 0) S.board[pos] = null;
  S.killTypes.add(inst.k);
  S.killed++;
  const r = SX.RMV[inst.k];
  if (r) r(inst);
  if (inst.k === 'ore') S.deck.push(mkInst('gem'));
  if (cnt('black_pepper')) API.addCoins(cnt('black_pepper'));
}

function onDestroy(inst) {
  S.killed++;
  let cash = KILLCASH[inst.k] || 0;
  if (cash && (inG(inst.k, 'box') || inst.k === 'chemical_seven') && anyOf(['looting_glove'])) {
    cash = Math.round(cash * 1.5);
  }
  if (cash) API.addCoins(cash);
  if (inG(inst.k, 'minerlikes') && cnt('mining_pick')) API.addCoins(10 * cnt('mining_pick'));
  if (cnt('black_pepper')) API.addCoins(cnt('black_pepper'));
  const kf = SX.KILL[inst.k];
  if (kf) kf(inst, G);
  if (inG(inst.k, 'box') && anyOf(['mobius_strip']) && Math.random() < 0.5) S.deck.push(mkInst(inst.k));
  if (inG(inst.k, 'void') && anyOf(['void_party']) && Math.random() < 0.5) S.deck.push(mkInst(inst.k));
  if (cnt('compost_heap') && S.killed % 3 === 0) {
    S.deck.push(mkInst('seed'));
    logLine('堆肥堆：埋下一个种子');
  }
}
function countRarity(minR) {
  const order = ['common','uncommon','rare','very_rare','legendary'];
  const from = order.indexOf(minR);
  const pool = SYMPOOL.filter(s => order.indexOf(s.r || 'common') >= from);
  return pickOne(pool || SYMPOOL).k;
}

/* ---------------- 交租 ---------------- */

function payRent() {
  const rent = RENTS[Math.min(S.pays, RENTS.length - 1)][0];
  if (S.rentSkip) {
    S.rentSkip = false; S.pays++;
    logLine(`恶魔的交易：跳过第 ${S.pays} 次租金`);
    if (S.pays >= 12) { victory(); return; }
    S.spinsLeft = RENTS[S.pays][1]; render(); openPick('item', anyOf(['bag_of_holding']) ? 1 : 0); return;
  }
  if (S.coins < rent) {
    if (anyOf(['coffee'])) { logLine('还差一点——背包里的咖啡可以救你一次'); }
    gameOver(`付不起 $${rent} 的租金`);
    return;
  }
  S.coins -= rent;
  S.pays++;
  logLine(`支付租金 <b>$${rent}</b>（第 ${S.pays}/12 次）`);

  if (S.pays >= 12) { victory(); return; }
  S.spinsLeft = RENTS[S.pays][1];
  render();
  openPick('item', anyOf(['bag_of_holding']) ? 1 : 0);
}

/* ---------------- 三选一 ---------------- */

function pickFrom(list, n, weightOf) {
  const out = [], used = new Set();
  let guard = 0;
  while (out.length < n && guard++ < 600) {
    const total = list.reduce((a, b) => a + weightOf(b), 0);
    if (total <= 0) break;
    let t = Math.random() * total;
    for (const it of list) {
      t -= weightOf(it);
      if (t <= 0) {
        const key = it.k || it.id;
        if (!used.has(key)) { used.add(key); out.push(it); }
        break;
      }
    }
  }
  return out;
}

function rarBoost() {
  let b = 1;
  b *= Math.pow(3, cnt('lucky_carrot'));
  b *= Math.pow(5, cnt('golden_carrot'));
  b *= Math.pow(1.3, deckCnt('cat') * cnt('lucky_cat'));
  /* 符号本身的稀有度修正 */
  b *= Math.pow(1.2, deckCnt('rabbit_fluff'));
  b *= Math.pow(1.1, deckCnt('shiny_pebble'));
  if (!anyOf(['holy_water'])) b /= Math.pow(1.3, deckCnt('hex_of_tedium'));
  return b;
}

/* 稀有度覆盖（同花让花色变普通 / 雨云让雨变普通 / 虚空派对 / 黑色幽默） */
function rarOf(k) {
  if (anyOf(['flush']) && inG(k, 'suit')) return 'common';
  if (anyOf(['rain_cloud']) && k === 'rain') return 'common';
  if (anyOf(['void_party']) && inG(k, 'void')) return 'common';
  if (anyOf(['dark_humor']) && k === 'comedian') return 'uncommon';
  return (SYM[k] && SYM[k].r) || 'common';
}

function openPick(mode, extraN) {
  if (S.over) return;
  realPick(mode, extraN || 0);
}

function realPick(mode, extraN) {
  const n = Math.max(1, S.pickN + S.pickTemp + extraN);
  if (mode === 'symbol') {
    if (S.skipPickFlag) {
      S.skipPickFlag = false;
      el.pick.hidden = true;
      logLine('空虚魔法：被迫跳过这次添加');
      repaint(); render();
      return;
    }
    const b = rarBoost();
    let c = pickFrom(SYMPOOL, n, s => {
      const r = rarOf(s.k);
      let w = RARW[r] || 30;
      if (r === 'rare') w *= b;
      if (r === 'very_rare') w *= b * 1.6;
      if (r === 'legendary') w *= b * 2.2;
      return w;
    });
    /* X光机：矿工喜欢的符号只给稀有+ */
    if (anyOf(['x_ray_machine'])) {
      const good = SYMPOOL.filter(s => ['rare','very_rare','legendary'].includes(rarOf(s.k)));
      c = c.map(s => (inG(s.k, 'minerlikes') && !['rare','very_rare','legendary'].includes(rarOf(s.k))) ? pickOne(good) : s);
    }
    /* 扭蛋的稀有度承诺 */
    if (S.pendingRare > 0 && c.length) {
      const good = SYMPOOL.filter(s => RARORD.indexOf(rarOf(s.k)) >= 2);
      for (let t = 0; t < S.pendingRare; t++) if (good.length) c[t % c.length] = pickOne(good);
      S.pendingRare = 0;
      logLine('扭蛋：这次至少给一个稀有以上的符号');
    }
    if (S.pendingCommon > 0 && c.length) {
      const low = SYMPOOL.filter(s => rarOf(s.k) === 'common');
      for (let t = 0; t < S.pendingCommon; t++) if (low.length) c[t % c.length] = pickOne(low);
      S.pendingCommon = 0;
    }
    c.forEach(s => S.seen.add(s.k));
    offers = c.map(s => ({ type:'symbol', key:s.k, name:s.n, rar:rarOf(s.k), give:s.v || 0 }));
    el.pickTitle.textContent = '添加符号！';
    el.pickSub.textContent = '选一个加入符号库，它会随机出现在转盘里。';
  } else {
    const owned = new Set(S.invent.map(o => o.key));
    const pool = ITEMPOOL.filter(it => !owned.has(it.k));
    let c = pickFrom(pool, n, it => (RARW[it.r] || 30));
    /* 舒适枕头：至少一个稀有+ */
    if (S.pillow && mode === 'item' && c.length >= 1) {
      S.pillow = false;
      const rare = pool.filter(it => ['rare','very_rare','legendary'].includes(it.r) || it.r === 'uncommon');
      if (rare.length) c[0] = pickOne(rare);
    }
    if (!c.length) { el.pick.hidden = true; return; }
    offers = c.map(it => ({ type:'item', key:it.k, name:it.n, rar:it.r, desc: IDESC[it.k] || '' }));
    el.pickTitle.textContent = '拿到一件物品';
    el.pickSub.textContent = `物品进背包，没有上限。也可以跳过。`;
  }
  paintOffers();
  el.pick.hidden = false;
}

function paintOffers() {
  el.offers.innerHTML = '';
  offers.forEach(o => {
    const card = document.createElement('div');
    card.className = 'offer';
    card.dataset.key = o.key;
    const giveHtml = o.type === 'symbol'
      ? `<span class="give"><img class="inl px" src="${icon('coin')}" alt="">${o.give} 枚</span>`
      : `<span class="give">物品</span>`;
    const vals = (W && (W.entities.find(e => e.id === o.key) || {}).values) || null;
    const ds = o.type === 'symbol'
      ? renderDesc(SDESC[o.key] || '', vals)
      : renderDesc(IDESC[o.key] || '', vals);
    card.innerHTML = `
      <span class="nm">${o.name}</span>
      <span class="rar">${RZ[o.rar] || o.rar}</span>
      <img class="big px" src="${icon(o.key)}" alt="">
      ${giveHtml}
      <span class="ds">${ds}</span>`;
    card.addEventListener('click', () => take(o));
    el.offers.appendChild(card);
  });
}

function take(o) {
  if (o.type === 'symbol') {
    S.deck.push(mkInst(o.key));
    logLine(`符号库加入「${o.name}」（共 ${S.deck.length} 个）`);
    if (cnt('brown_pepper')) { API.addCoins(cnt('brown_pepper')); logLine(`棕辣椒 +${cnt('brown_pepper')}`); }
  } else {
    S.invent.push({ key:o.key, name:o.name });
    logLine(`背包放入「${o.name}」`);
  }
  el.pick.hidden = true;
  repaint();
  render();
}

el.skip.addEventListener('click', () => {
  el.pick.hidden = true;
  if (cnt('pink_pepper')) { API.addCoins(2 * cnt('pink_pepper')); logLine(`粉红辣椒 +${2 * cnt('pink_pepper')}`); }
  render();
});

/* ---------------- 结束 / 通关 ---------------- */

function gameOver(reason) {
  S.over = true; busy = false; el.pick.hidden = true;
  el.overTitle.textContent = '你被赶出去了';
  el.overStats.innerHTML = `${reason || ''}<br>撑过 <b>${S.pays}</b>/12 次租金 · 共赚 $${S.earned}<br>符号库 ${S.deck.length} 个 · 背包 ${S.invent.length} 件 · 旋转 ${S.spins} 次`;
  el.over.hidden = false;
  render();
}
function victory() {
  S.over = true; busy = false; el.pick.hidden = true;
  el.overTitle.textContent = '通关！12 次租金全部付清';
  el.overStats.innerHTML = `共赚 $${S.earned}<br>符号库 ${S.deck.length} 个 · 背包 ${S.invent.length} 件 · 旋转 ${S.spins} 次`;
  el.over.hidden = false;
  render();
}
el.again.addEventListener('click', () => { el.over.hidden = true; hideTip(); newGame(); });

/* ---------------- 日志 ---------------- */

function logLine(html) {
  const d = document.createElement('div');
  d.innerHTML = html;
  el.log.appendChild(d);
  el.log.scrollTop = el.log.scrollHeight;
  while (el.log.children.length > 60) el.log.removeChild(el.log.firstChild);
}

/* ---------------- 图鉴 ---------------- */

let cxTab = 'all', cxQuery = '', cxFlash = '';

function cxSource() {
  if (!W) return [];
  const ents = W.entities;
  if (cxTab === 'all') return ents;
  return ents.filter(e => e.type === cxTab);
}

function matchEnt(e, q) {
  if (!q) return true;
  const s = q.toLowerCase();
  if ((e.name || '').toLowerCase().includes(s)) return true;
  if ((e.id || '').toLowerCase().includes(s)) return true;
  if ((e.init || '').includes(s)) return true;
  if ((e.py || '').toLowerCase().includes(s)) return true;
  const plain = (e.desc || '').replace(/<[^>]*>/g, ' ');
  if (plain.toLowerCase().includes(s)) return true;
  return false;
}

function buildCodex() {
  const src = cxSource();
  const list = src.filter(e => matchEnt(e, cxQuery));
  el.cxCount.textContent = `${list.length} / ${src.length}`;
  el.cxList.innerHTML = '';
  if (!list.length) {
    const p = document.createElement('div');
    p.className = 'cx-empty'; p.textContent = '没有匹配的条目';
    el.cxList.appendChild(p);
    return;
  }
  list.forEach(e => {
    const row = document.createElement('div');
    row.className = 'cx-item' + (cxFlash === e.id ? ' flash' : '');
    row.dataset.id = e.id;
    const im = document.createElement('img');
    im.src = icon(e.id);
    const t = document.createElement('div');
    t.className = 't';
    const sub = e.type === 'symbol'
      ? `${RZ[e.rarity] || e.rarity}${e.values && e.values.length ? ' · 给 ' + e.values[0] + ' 枚' : ''}`
      : (e.type === 'item' ? (RZ[e.rarity] || e.rarity) : '精华');
    t.innerHTML = `<b>${e.name}</b><i>${sub}</i>`;
    row.appendChild(im); row.appendChild(t);
    row.addEventListener('mouseenter', ev => showTip(ev, e.type === 'essence' ? 'essence' : e.type, e.id));
    row.addEventListener('mousemove', moveTip);
    row.addEventListener('mouseleave', hideTip);
    row.addEventListener('click', () => expandRow(e, row));
    el.cxList.appendChild(row);
  });
}

function expandRow(e, row) {
  const ex = row.nextElementSibling;
  if (ex && ex.classList.contains('cx-desc')) { ex.remove(); return; }
  const d = document.createElement('div');
  d.className = 'cx-desc';
  d.innerHTML = `<div class="cd-n">${e.name} <span>${RZ[e.rarity] || (e.type === 'essence' ? '精华' : '')}</span></div>${renderDesc(e.desc || '（没有额外说明）', e.values)}`;
  if (e.type === 'symbol' && e.values && e.values.length) {
    d.innerHTML += `<div class="cd-v">基础给予 ${e.values[0]} 枚</div>`;
  }
  row.parentNode.insertBefore(d, row.nextSibling);
}

function locate(type, id) {
  if (!W) return;
  const panel = document.querySelector('.codex');
  if (!panel || getComputedStyle(panel).display === 'none') return; /* 手机端没有图鉴 */
  const tabOf = t => (t === 'essence' ? 'essence' : t === 'item' ? 'item' : 'symbol');
  const want = tabOf(type);
  if (cxTab !== 'all' && cxTab !== want) cxTab = want;
  if (cxTab === 'all') cxTab = want;
  document.querySelectorAll('.cx-tab').forEach(b => b.classList.toggle('on', b.dataset.t === cxTab));
  const ent = W.entities.find(e => e.id === id);
  cxQuery = ent ? (ent.name || id) : id;
  el.cxSearch.value = cxQuery;
  cxFlash = id;
  buildCodex();
  const row = el.cxList.querySelector(`.cx-item[data-id="${id}"]`);
  if (row) {
    row.scrollIntoView({ block: 'center', behavior: 'smooth' });
    setTimeout(() => { row.classList.remove('flash'); cxFlash = ''; }, 1600);
  }
}

document.querySelectorAll('.cx-tab').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.cx-tab').forEach(b => b.classList.remove('on'));
    btn.classList.add('on');
    cxTab = btn.dataset.t;
    buildCodex();
  });
});
el.cxSearch.addEventListener('input', () => { cxQuery = el.cxSearch.value.trim(); buildCodex(); });

/* ---------------- 交换模式（交换装置） ---------------- */

let swapPick = [];

function onSlotClick(i) {
  if (S.swapMode <= 0) return false;
  const inst = S.board[i];
  if (!inst) { logLine('这里没有符号'); return true; }
  swapPick.push(i);
  if (swapPick.length === 2) {
    const [a, b] = swapPick;
    const ia = S.board[a], ib = S.board[b];
    S.board[a] = ib; S.board[b] = ia;
    if (ia) ia.i = b; if (ib) ib.i = a;
    swapPick = [];
    S.swapMode = 0;
    paintHint(); repaint(); render();
    logLine(`交换了 ${API.name(ia && ia.k)} 与 ${API.name(ib && ib.k)}`);
  }
  return true;
}

/* ---------------- 设置（动画速度 / 合计飘字） ---------------- */

const setModal = $('set'), setBtn = $('setBtn'), setClose = $('setClose');
const spdNote = $('spdNote'), chkSum = $('chkSum');

function refreshSet() {
  document.querySelectorAll('.spdo').forEach(b => {
    b.classList.toggle('on', Number(b.dataset.v) === animSpeed);
  });
  const label = animSpeed >= 240 ? '慢' : (animSpeed <= 120 ? '快' : '标准');
  if (spdNote) spdNote.textContent = `当前：${label} · 每一步约 ${animSpeed} 毫秒`;
  if (chkSum) chkSum.checked = showSum;
}

if (setBtn) setBtn.addEventListener('click', () => { setModal.hidden = false; refreshSet(); });
if (setClose) setClose.addEventListener('click', () => { setModal.hidden = true; });
if (setModal) setModal.addEventListener('click', e => { if (e.target === setModal) setModal.hidden = true; });
document.querySelectorAll('.spdo').forEach(b => b.addEventListener('click', () => {
  animSpeed = Number(b.dataset.v);
  localStorage.setItem('lbal.speed', String(animSpeed));
  refreshSet();
}));
if (chkSum) chkSum.addEventListener('change', () => {
  showSum = chkSum.checked;
  localStorage.setItem('lbal.sum', showSum ? '1' : '0');
  refreshSet();
});
refreshSet();

/* ---------------- 调试接口（供本地自动化测试，不影响玩法） ---------------- */
window.__LBAL = {
  get S() { return S; },
  API, IFX, SYM, ITEM, ESSN, GR, inG, RENTS,
  newGame, spin, settle, runEffects, drawBoard, paintBoard, repaint, render,
  slotDetail, buildSeq, killInst, onDestroy, useItem, paintBag, openPick,
  cnt, anyOf, deckCnt, mkInst, take, realPick, spendTokens, payRent,
  ON_SPIN, ctxSet, emptyVal, ADD, MUL, neighbours,
  SX, G, bumpGave, computeAllDetails, detailOne, tipContent, renderDesc,
  get DETAIL() { return DETAIL; }, set DETAIL(v) { DETAIL = v; },
  get busy() { return busy; },
};

/* ---------------- 启动 ---------------- */

/* 内联图标：把静态占位（data-ic）填成 data URI，站点无需再放 PNG 文件 */
function paintInlineIcons() {
  document.querySelectorAll('img[data-ic]').forEach(img => { img.src = icon(img.getAttribute('data-ic')); });
  const fv = document.getElementById('favicon');
  if (fv) fv.href = icon('coin');
}

el.spin.addEventListener('click', spin);
newGame();
buildCodex();
paintInlineIcons();
})();










