/* 幸运房东 · 网页复刻版 —— 符号效果引擎
   数据来源：游戏本体 pck 导出的官方中文描述（WIKI_DATA.entities.desc，含真实 values）
   由 game.js 通过 SYMX.bind(G) 注入环境
   分四层：VAL 本格收益（含自受益 / 邻居施与）、SPIN 每转动作、PRE 旋转前、KILL 被消除时、RMV 被移除时
*/
window.SYMX = (function () {
  'use strict';

  let G = null;
  let GR = {};
  const bind = (g) => { G = g; GR = (G && G.groups) || {}; };
  const inG = (k, g) => (GR[g] || []).indexOf(k) >= 0;

  /* ---------- 小工具 ---------- */
  const NB = (i) => G.adj(i);
  const nbWhere = (i, fn) => NB(i).filter(j => { const o = G.at(j); return o && fn(o.k, j, o); });
  const nbAny = (i, fn) => nbWhere(i, fn).length > 0;
  const nbGroup = (i, g) => nbWhere(i, k => inG(k, g));
  const nbK = (i, k) => nbWhere(i, x => x === k);
  const bCount = (k) => G.board().filter(o => o && o.k === k).length;
  const rowCount = (i, k) => { let n = 0; for (const j of G.rowOf(i)) { const o = G.at(j); if (o && o.k === k) n++; } return n; };
  const suitCount = () => G.board().filter(o => o && inG(o.k, 'suit')).length;
  const killedOf = (g) => G.killedTypes().filter(k => inG(k, g)).length;

  /* ---------- 每格收益 ----------
     VAL[k] = (i, inst) => {add, mul}   本符号自己的条件加成（自受益）
     BUF[k] = {g|k, v}                  本符号施与相邻符号的倍率
  */
  const VAL = {};
  const BUF = {};

  /* 施与邻（官方：相邻的 X 给予 N 倍） */
  BUF.sun = { k: 'flower', v: 5, wide: true };
  BUF.rain = { k: 'flower', v: 2, wide: true };
  BUF.joker = { g: 'suit', v: 2 };
  BUF.comedian = { g: 'funny', v: 3 };
  BUF.chef = { g: 'food', v: 2 };
  BUF.billionaire = { g: 'richlikes', v: 2 };
  BUF.witch = { g: 'witchlikes', v: 2 };
  BUF.farmer = { g: 'farmerlikes', v: 2 };
  BUF.beastmaster = { g: 'animal', v: 2 };
  BUF.moon = { g: 'night', v: 3, wide: true };
  BUF.bee = { g: 'beelikes', v: 2 };
  BUF.light_bulb = { g: 'gem', v: 2 };
  BUF.king_midas = { k: 'hover_coin', v: 3 };
  BUF.dame = { g: 'gem', v: 2 };
  BUF.buffing_powder = { all: true, v: 2 };
  const BUFADD = {};
  BUFADD.robin_hood = { g: 'robinlikes', v: 3 };

  /* 自受益 */
  VAL.dog = (i) => ({ add: nbGroup(i, 'doglikes').length ? 2 : 0 });
  VAL.bee = (i) => ({ add: nbGroup(i, 'beelikes').length ? 1 : 0 });
  VAL.omelette = (i) => ({ add: nbGroup(i, 'omelettestuff').length ? 2 : 0 });
  VAL.anchor = (i) => ({ add: G.corner(i) ? 4 : 0 });
  VAL.crab = (i) => ({ add: Math.max(0, rowCount(i, 'crab') - 1) * 3 });
  VAL.watermelon = (i) => ({ add: Math.max(0, bCount('watermelon') - 1) });
  VAL.diamond = (i) => ({ add: Math.max(0, bCount('diamond') - 1) });
  VAL.ninja = (i) => ({ add: -(Math.max(0, bCount('ninja') - 1)) });
  VAL.cultist = (i) => {
    const others = Math.max(0, bCount('cultist') - 1);
    return { add: others + (bCount('cultist') >= 3 ? 1 : 0) };
  };
  VAL.ruby = () => ({ add: bCount('ruby') >= 2 ? 1 : 0 });
  VAL.emerald = () => ({ add: bCount('emerald') >= 2 ? 1 : 0 });
  VAL.strawberry = () => ({ add: bCount('strawberry') >= 2 ? 1 : 0 });
  /* 花色牌：相邻同组 +1；且场上有 ≥3 张花色牌再 +1 */
  const suitVal = (pair) => (i) => {
    const nb = nbWhere(i, k => inG(k, 'suit') && pair.indexOf(k) >= 0).length;
    return { add: nb + (suitCount() >= 3 ? 1 : 0) };
  };
  VAL.diamonds = suitVal(['diamonds', 'hearts']);
  VAL.hearts = suitVal(['diamonds', 'hearts']);
  VAL.clubs = suitVal(['clubs', 'spades']);
  VAL.spades = suitVal(['clubs', 'spades']);
  /* 虚空三件套：相邻每个空格 +1 */
  const voidVal = (i) => ({ add: NB(i).filter(j => !G.at(j)).length });
  VAL.void_stone = voidVal;
  VAL.void_fruit = voidVal;
  VAL.void_creature = voidVal;
  /* 骰子 */
  VAL.d3 = (i, inst) => ({ add: G.dice(inst, 3) });
  VAL.d5 = (i, inst) => ({ add: G.dice(inst, 5) });
  /* 周期给钱类（每 N 次旋转） */
  const everyN = (n, coin) => (i, inst) => ({ add: ((inst.age + 1) % G.cool(n, true) === 0) ? coin : 0 });
  VAL.magpie = everyN(4, 9);
  VAL.sloth = everyN(2, 4);
  VAL.snail = everyN(4, 5);
  VAL.owl = everyN(3, 1);
  VAL.turtle = everyN(3, 4);
  VAL.crow = everyN(4, -3);
  VAL.robin_hood = everyN(4, 25);
  /* 箭头射线上被覆盖的符号倍率 */
  VAL.__arrow = null;
  /* 野card：相邻最高值 */
  VAL.wildcard = (i) => ({ wild: true });
  VAL.eldritch_beast = () => ({ add: killedOf('fossillikes') });
  /* 光明灯泡 / 梨 / 紫水晶在结算后单独处理永久加成 */

  /* ---------- 依赖"谁在施与"的全局加成 ----------
     返回对格 i 的外来加成列表：{from, add, mul}
  */
  function incoming(i, k) {
    const out = [];
    const wideOn = G.hasItem('clear_sky');
    for (const j of G.allSlots()) {
      if (j === i) continue;
      const o = G.at(j);
      if (!o) continue;
      const b = BUF[o.k], ba = BUFADD[o.k];
      if (!b && !ba) continue;
      const near = G.isAdj(i, j);
      const inRange = near || (wideOn && ((b && b.wide) || (ba && ba.wide)));
      if (!inRange) continue;
      if (b) {
        const hit = b.all ? true : (b.k ? (k === b.k) : inG(k, b.g));
        if (hit) out.push({ from: j, mul: b.v });
      }
      if (ba && inG(k, ba.g)) out.push({ from: j, add: ba.v });
    }
    return out;
  }

  /* ---------- 每转动作（结算后执行，影响下一转） ---------- */
  const SPIN = {};

  SPIN.mine = (i, inst) => { G.spawn('ore'); if (inst.gave >= 4) { G.kill(inst); G.spawnItem('mining_pick'); G.log('矿井给够了钱，塌了（得到矿镐）'); } };
  SPIN.spirit = (i, inst) => { if (inst.gave >= 4) { G.kill(inst); G.log('幽灵散去了'); } };
  SPIN.bubble = (i, inst) => { if (inst.gave >= 3) G.kill(inst); };
  SPIN.bar_of_soap = (i, inst) => { G.spawn('bubble'); if (inst.gave >= 3) G.kill(inst); };
  SPIN.rabbit = (i, inst) => { if (inst.gave >= 10) { inst.gave = 0; inst.mod += 2; G.log('兔子永久 +2'); } };
  SPIN.wine = (i, inst) => { if (inst.gave >= 8) { inst.gave = 0; inst.mod += 1; G.log('葡萄酒永久 +1'); } };
  SPIN.light_bulb = (i, inst) => { if (inst.age >= 5) G.kill(inst); };

  SPIN.chemical_seven = (i, inst) => { G.kill(inst); };
  SPIN.buffing_powder = (i, inst) => { G.kill(inst); };

  /* 胶囊类：消除自身，效果发生（扭蛋机让它发生两次） */
  const capSpin = (give) => (i, inst) => {
    G.kill(inst);
    give();
    if (G.hasItem('capsule_machine')) give();
  };
  SPIN.rarity_capsule = capSpin(() => G.pendingRare(1));
  SPIN.tedium_capsule = capSpin(() => G.pendingCommon(1));
  SPIN.essence_capsule = capSpin(() => G.token('essence', 1));
  SPIN.removal_capsule = capSpin(() => G.token('removal', 1));
  SPIN.reroll_capsule = capSpin(() => G.token('reroll', 1));
  SPIN.lucky_capsule = capSpin(() => G.coins(10));
  SPIN.hustler = capSpin(() => G.spawnItem('pool_ball'));
  SPIN.item_capsule = capSpin(() => G.giftItem());
  SPIN.time_capsule = capSpin(() => G.spawnFromKilled());

  SPIN.cat = (i) => { for (const j of nbK(i, 'milk')) { G.kill(G.at(j)); G.coins(9); } };
  SPIN.bear = (i) => { for (const j of nbK(i, 'honey')) { G.kill(G.at(j)); G.coins(40); } };
  SPIN.mouse = (i) => { for (const j of nbK(i, 'cheese')) { G.kill(G.at(j)); G.coins(20); } };
  SPIN.goldfish = (i) => { for (const j of nbK(i, 'bubble')) { G.kill(G.at(j)); G.coins(15); } };
  SPIN.monkey = (i) => { for (const j of nbGroup(i, 'monkeylikes')) { const o = G.at(j); const v = G.instValue(o); G.kill(o); G.coins(v * 6); } };
  SPIN.dwarf = (i) => { for (const j of nbGroup(i, 'dwarflikes')) { const v = G.instValue(G.at(j)); G.kill(G.at(j)); G.coins(v * 10); } };
  SPIN.miner = (i) => { for (const j of nbGroup(i, 'minerlikes')) { G.kill(G.at(j)); G.coins(20); } };
  SPIN.archaeologist = (i, inst) => { for (const j of nbGroup(i, 'archlikes')) { G.kill(G.at(j)); inst.mod += 1; } };
  SPIN.eldritch_beast = (i) => { for (const j of nbGroup(i, 'fossillikes')) G.kill(G.at(j)); };
  SPIN.mrs_fruit = (i, inst) => { for (const j of nbGroup(i, 'fruitlikes')) { G.kill(G.at(j)); inst.mod += 1; } };
  SPIN.pirate = (i, inst) => { for (const j of nbGroup(i, 'piratelikes')) { G.kill(G.at(j)); inst.mod += 1; } };
  SPIN.diver = (i, inst) => { for (const j of nbGroup(i, 'poslikes')) { G.remove(G.at(j)); inst.mod += 1; } };
  SPIN.general_zaroff = (i) => { for (const j of nbGroup(i, 'human')) { G.kill(G.at(j)); G.coins(25); } };
  SPIN.bounty_hunter = (i) => { for (const j of nbK(i, 'thief')) { G.kill(G.at(j)); G.coins(20); } };
  SPIN.toddler = (i) => { for (const j of nbGroup(i, 'toddlerlikes')) { G.kill(G.at(j)); G.coins(6); } };
  SPIN.hooligan = (i) => { for (const j of nbGroup(i, 'spiritbox')) { G.kill(G.at(j)); G.coins(6); } };
  SPIN.robin_hood = (i) => { for (const j of nbGroup(i, 'robinhates')) { G.kill(G.at(j)); G.coins(15); } };
  SPIN.dame = (i) => { for (const j of nbK(i, 'martini')) { G.kill(G.at(j)); G.coins(40); } };
  SPIN.banana_peel = (i, inst) => { const t = nbK(i, 'thief'); if (t.length) { for (const j of t) G.kill(G.at(j)); G.kill(inst); } };
  SPIN.midas_bomb = (i, inst) => {
    const targets = [i].concat(NB(i));
    const vals = targets.map(j => (G.at(j) ? G.instValue(G.at(j)) : 0));
    targets.forEach((j, n) => { const o = G.at(j); if (o && o !== inst) G.kill(o); });
    G.kill(inst);
    G.coins(vals.reduce((a, v) => a + v * 7, 0));
    G.log('迈达斯炸弹引爆全场');
  };
  SPIN.seed = (i, inst) => {
    const boost = nbAny(i, k => k === 'sun' || k === 'rain' || k === 'farmer') ? 0.5 : 0;
    if (Math.random() < (0.25 + boost) * G.growthMul() * G.spawnMul()) {
      let target;
      if (G.hasItem('fertilizer')) target = G.rarityPick('rare');
      else if (G.hasItem('compost_heap')) target = G.rarityPick('uncommon');
      else target = G.plantPick();
      G.kill(inst); G.spawn(target);
    }
  };
  SPIN.egg = (i, inst) => { if (Math.random() < 0.10 * G.spawnMul()) { G.kill(inst); G.spawn('chick'); } };
  SPIN.chick = (i, inst) => { if (Math.random() < 0.10 * G.spawnMul()) { G.kill(inst); G.spawn('chicken'); } };
  SPIN.coal = (i, inst) => { if (inst.age >= G.cool(20 - 5 * G.TM(), false)) { G.kill(inst); G.spawn('diamond'); } };
  SPIN.present = (i, inst) => { if (inst.age >= G.cool(12 - 5 * G.TM(), false)) G.kill(inst); };
  SPIN.golem = (i, inst) => { if (inst.age >= G.cool(5 - 2 * G.TM(), false)) { G.kill(inst); for (let n = 0; n < 5; n++) G.spawn('ore'); } };
  SPIN.frozen_fossil = (i, inst) => {
    const need = G.cool(20 - 5 * killedOf('fossillikes'), false);
    if (inst.age >= need) { G.kill(inst); G.spawn('eldritch_beast'); }
  };
  const matry = (need, next) => (i, inst) => { if (inst.age >= G.cool(need - 2 * G.TM(), false)) { G.kill(inst); G.spawn(next); } };
  SPIN.matryoshka_doll_1 = matry(3, 'matryoshka_doll_2');
  SPIN.matryoshka_doll_2 = matry(5, 'matryoshka_doll_3');
  SPIN.matryoshka_doll_3 = matry(7, 'matryoshka_doll_4');
  SPIN.matryoshka_doll_4 = matry(9, 'matryoshka_doll_5');
  SPIN.dud = (i, inst) => { if (inst.age >= 33) G.kill(inst); };
  SPIN.void_stone = voidSpin;
  SPIN.void_fruit = voidSpin;
  SPIN.void_creature = voidSpin;
  function voidSpin(i, inst) {
    const empt = NB(i).filter(j => !G.at(j)).length;
    if (empt === 0) G.kill(inst);
  }
  SPIN.gambler = (i, inst) => {
    inst.q += 2;
    if (G.diceMin()) G.kill(inst);
  };
  SPIN.thief = (i, inst) => { inst.q += 4; };
  SPIN.hex_of_hoarding = () => { if (G.hasItem('holy_water')) return; if (Math.random() < 0.30) G.addPick(1); };
  SPIN.hex_of_thievery = () => { if (G.hasItem('holy_water')) return; if (Math.random() < 0.30) G.coins(-6); };
  SPIN.hex_of_midas = () => { if (G.hasItem('holy_water')) return; if (Math.random() < 0.30) G.spawn('hover_coin'); };
  SPIN.hex_of_emptiness = () => { if (G.hasItem('holy_water')) return; if (Math.random() < 0.30) G.skipPick(); };
  SPIN.hex_of_destruction = (i) => {
    if (G.hasItem('holy_water')) return;
    if (Math.random() < 0.30) {
      const list = NB(i).filter(j => G.at(j));
      if (list.length) G.kill(G.at(list[Math.floor(Math.random() * list.length)]));
    }
  };
  SPIN.hex_of_draining = (i) => {
    if (G.hasItem('holy_water')) return;
    if (Math.random() < 0.30) {
      const list = NB(i).filter(j => G.at(j));
      if (list.length) G.at(list[Math.floor(Math.random() * list.length)]).zero = true, G.log('抽吸魔法：一个符号这转不给钱');
    }
  };
  SPIN.chicken = (i) => { if (Math.random() < 0.05 * G.spawnMul()) G.spawn('egg'); if (Math.random() < 0.01 * G.spawnMul()) G.spawn('golden_egg'); };
  SPIN.cow = () => { if (Math.random() < 0.15 * G.spawnMul()) G.spawn('milk'); };
  SPIN.tomb = () => { if (Math.random() < 0.06 * G.spawnMul()) G.spawn('spirit'); };
  SPIN.oyster = () => { if (Math.random() < 0.20 * G.spawnMul()) G.spawn('pearl'); };
  SPIN.beehive = () => { if (Math.random() < 0.10 * G.spawnMul()) G.spawn('honey'); };
  SPIN.goose = () => { if (Math.random() < 0.01 * G.spawnMul()) G.spawn('golden_egg'); };
  SPIN.bartender = () => { if (Math.random() < 0.10 * G.spawnMul()) G.spawn(G.boozePick()); };
  SPIN.king_midas = () => { G.spawn('hover_coin'); };
  SPIN.key = (i, inst) => { const c = nbGroup(i, 'chest'); if (c.length) { for (const j of c) G.kill(G.at(j)); G.kill(inst); } };
  SPIN.magic_key = (i, inst) => {
    const c = nbGroup(i, 'chest');
    if (c.length) { for (const j of c) { const o = G.at(j); const cash = G.killCash(o.k) || G.instValue(o); G.kill(o); G.coins(cash * 2); } G.kill(inst); }
  };
  SPIN.arrows = (i, inst) => {
    const dirs = inst.dirs || [];
    for (const d of dirs) {
      for (const j of G.ray(i, d)) {
        const o = G.at(j);
        if (o && o.k === 'target') G.kill(o);
      }
    }
  };
  SPIN.golden_arrow = SPIN.arrows;
  SPIN.silver_arrow = SPIN.arrows;
  SPIN.bronze_arrow = SPIN.arrows;

  /* ---------- 旋转前 ---------- */
  const PRE = {};
  PRE.flush = () => { const n = G.removeMatching(k => inG(k, 'suit')); if (n) { G.coins(12 * n); G.log(`同花清掉 ${n} 张花色牌`); } };
  PRE.lint_roller = () => { const n = G.removeMatching(k => k === 'rabbit_fluff'); if (n) { G.coins(12 * n); G.log(`粘毛滚筒清掉 ${n} 团兔毛`); } };
  PRE.coin_on_a_string = () => { const n = G.removeMatching(k => k === 'hover_coin'); if (n) { G.coins(3 * n); G.log(`系绳硬币吊走 ${n} 枚悬浮硬币`); } };

  /* ---------- 被消除 / 被移除 ---------- */
  const KILL = {};
  KILL.chemical_seven = () => { G.spawnItem('lucky_seven'); };
  KILL.urn = () => { G.spawn('spirit'); };
  KILL.big_urn = () => { G.spawn('spirit'); G.spawn('spirit'); };
  KILL.tomb = () => { for (let n = 0; n < 4; n++) G.spawn('spirit'); };
  KILL.pinata = () => { for (let n = 0; n < 7; n++) G.spawn('candy'); };
  KILL.coconut = () => { G.spawn('coconut_half'); G.spawn('coconut_half'); };
  KILL.banana = () => G.spawn('banana_peel');
  KILL.moon = () => { for (let n = 0; n < 3; n++) G.spawn('cheese'); };
  KILL.ore = () => G.spawn(G.gemPick());
  KILL.big_ore = () => { for (let n = 0; n < 2; n++) G.spawn(G.gemPick()); };
  KILL.thief = (inst) => G.coins(inst.q || 0);
  KILL.gambler = (inst) => G.coins(inst.q || 0);

  const RMV = {};
  RMV.jellyfish = () => G.token('removal', 1);
  RMV.pufferfish = () => G.token('reroll', 1);
  RMV.sand_dollar = () => G.coins(10);
  RMV.oyster = () => G.spawn('pearl');

  /* ---------- 供 game.js 使用的判定 ---------- */
  function gaveCount(i, inst, total) {
    /* 本转该格产出金币 → 计数 +1；矿井这类"每转必定产出的"单独处理 */
    if (inst.k === 'mine') return 1;
    return total > 0 ? 1 : 0;
  }

  /* 结算后的永久累积（梨 / 紫水晶 / 鸽子 / 蜡烛类） */
  function afterCalc(i, inst, det) {
    if (inst.k === 'pear' || inst.k === 'amethyst') {
      const outer = det.adds.some(a => !a.self) || det.muls.some(m => !m.self) || det.iadd > 0 || det.imul > 1;
      if (outer) inst.mod += 1;
    }
    if (inst.k === 'dove') {
      /* 保护相邻：由 game.js 在 kill 时询问，这里只记状态 */
    }
  }

  return {
    bind,
    VAL, BUF, BUFADD, SPIN, PRE, KILL, RMV,
    incoming, nbWhere, nbK, nbGroup, nbAny, bCount, inG,
    gaveCount, afterCalc,
    hasSpin: k => !!SPIN[k],
    hasVal: k => !!VAL[k],
  };
})();




