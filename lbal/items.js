/* 幸运房东 · 网页复刻版 —— 物品效果表
   113 件物品，逐条按游戏本体 pck 导出的官方中文描述（含真实 values）实现
   由 game.js 通过 IFX.bind(API) 注入
*/
window.IFX = (function () {
  'use strict';

  let GR = {};
  const inG = (k, g) => (GR[g] || []).indexOf(k) >= 0;

  const add = {};      // {sym|group, v}
  const mul = {};      // {sym|group, v}
  const every = {};    // {n, coin|pick|pickTemp|pickFlat|reroll|removal|essence|save|spawn|rescroll|needRemoval}
  const spin = {};     // 每转执行
  const pre = {};      // 旋转前执行
  const usable = {};   // 背包可"消除 / 使用"
  const value = {};    // 依赖棋盘的动态加成

  const A = (id, sym, group, v) => { add[id] = { sym, group, v }; };
  const M = (id, sym, group, v) => { mul[id] = { sym, group, v }; };
  const E = (id, n, o) => { every[id] = Object.assign({ n }, o); };
  const U = (id, label, fn, cond) => { usable[id] = { label, fn, cond }; };

  /* ================= 加值 ================= */
  A('pizza_the_cat', ['cat'], null, 1);
  A('nori_the_rabbit', ['rabbit', 'rabbit_fluff'], null, 1);
  A('cleaning_rag', null, 'gem', 1);
  A('anthropology_degree', null, 'human', 1);
  A('ritual_candle', null, 'fossillikes', 1);
  A('fruit_basket', null, 'fruit', 1);
  A('happy_hour', null, 'booze', 1);
  A('birdhouse', null, 'bird', 1);
  A('kyle_the_kernite', null, 'kyle', 1);
  A('ricky_the_banana', ['banana', 'banana_peel'], null, 2);
  A('rain_cloud', ['rain'], null, 1);
  A('cursed_katana', ['ninja'], null, 2);
  A('watering_can', ['seed'], null, 12);
  A('holy_water', null, 'hex', 1);
  A('lemon', ['empty'], null, 1);
  A('quigley_the_wolf', ['wolf'], null, 1);
  A('chicken_coop', null, 'chickenstuff', 3);

  /* ================= 倍率 ================= */
  M('triple_coins', ['hover_coin'], null, 3);
  M('jackolantern', null, 'halloween', 2);
  M('oswald_the_monkey', ['monkey'], null, 2);
  M('maxwell_the_bear', ['bear'], null, 1.5);
  M('wanted_poster', ['thief'], null, 3.5);
  M('black_cat', ['cat'], null, 2);
  M('lucky_carrot', ['rabbit'], null, 3);
  M('golden_carrot', ['rabbit'], null, 5);
  M('dwarven_anvil', ['dwarf'], null, 2);

  /* ================= 每 N 转 ================= */
  E('bowling_ball', 1, { coin: 3 });
  E('pool_ball', 1, { coin: 1 });
  E('four_leaf_clover', 1, { coin: 4 });
  E('horseshoe', 1, { coin: 2 });
  E('coin_on_a_string', 1, { coin: 1 });
  E('recycling', 1, { reroll: 1 });
  E('sunglasses', 1, { needRemoval: 3, removal: 1 });
  E('piggy_bank', 1, { save: 2 });
  E('lefty_the_rabbit', 10, { spawn: 'rabbit_fluff' });
  E('cardboard_box', 10, { removal: 1 });
  E('dishwasher', 12, { essence: 1 });
  E('credit_card', 7, { pick: 17 });
  E('frozen_pizza', 2, { pickTemp: 1 });
  E('shattered_mirror', 7, { coin: 24, pickFlat: -1 });
  E('oil_can', 5, { rescroll: 1 });

  /* ================= 条件加成 ================= */

  /* 兔子莱福特：最左列 */
  value.lefty_the_rabbit = (G, i, k) => ((k === 'rabbit' || k === 'rabbit_fluff') && G.col(i) === 0 ? { mul: 2 } : 0);

  /* 忍者和老鼠：相邻时 ×6 */
  value.ninja_and_mouse = (G, i, k) => {
    if (k === 'ninja' && G.nbHas(i, 'mouse')) return { mul: 6 };
    if (k === 'mouse' && G.nbHas(i, 'ninja')) return { mul: 6 };
    return 0;
  };

  /* 古老蜥蜴之刃：每转给 9，每种数量 ≥2 的符号减 1，最少 0（整件物品一次，不是每格） */
  spin.ancient_lizard_blade = (G) => {
    const counts = {};
    for (const o of G.deck()) if (o.k !== 'empty') counts[o.k] = (counts[o.k] || 0) + 1;
    const v = Math.max(0, 9 - Object.keys(counts).filter(k => counts[k] >= 2).length);
    if (v > 0) { G.addCoins(v); G.log('古老蜥蜴之刃 +' + v); }
  };

  /* 辣椒家族 */
  value.red_pepper = (G, i, k) => (k === 'empty' ? 0 : (G.allDistinct() ? { coin: 5 } : 0));
  value.cyan_pepper = (G, i, k) => (k === 'empty' ? 0 : (G.maxSame() < 3 ? { coin: 3 } : 0));
  value.yellow_pepper = (G, i, k) => (k === 'empty' ? 0 : (G.nEmpty() === 0 ? { coin: 2 } : 0));
  value.blue_pepper = (G, i, k) => (k === 'empty' ? 0 : (G.nEmpty() >= 3 ? { coin: 3 } : 0));
  value.green_pepper = (G, i, k) => (k === 'empty' ? 0 : (G.nbSameMax(i) >= 3 ? { coin: 3 } : 0));
  value.purple_pepper = (G, i, k) => (k === 'empty' ? 0 : (G.nbSameMax(i) >= 3 ? { coin: 5 } : 0));

  /* 生锈齿轮：相邻 ≥3 个相同且非空 → ×2 */
  value.rusty_gear = (G, i, k) => (k === 'empty' ? 0 : (G.nbSameMax(i) >= 3 ? { mul: 2 } : 0));

  /* 第5张A：黑红互补 */
  value.fifth_ace = (G, i, k) => {
    const red = k === 'diamonds' || k === 'hearts';
    const black = k === 'clubs' || k === 'spades';
    if (!red && !black) return 0;
    const want = red ? ['clubs', 'spades'] : ['diamonds', 'hearts'];
    return want.some(w => G.nbHas(i, w)) ? { coin: 1 } : 0;
  };

  /* 黑色幽默：与喜剧演员相邻时 darkhumor ×3 */
  value.dark_humor = (G, i, k) => {
    if (!inG(k, 'darkhumor')) return 0;
    return G.boardInsts().some(o => o.k === 'comedian' && G.nbHas(i, 'comedian')) ? { mul: 3 } : 0;
  };

  /* 虚空传送门：每有 8 个已被消除的符号，每转给 1（整件物品一次） */
  spin.void_portal = (G) => { const v = Math.floor(G.killed() / 8); if (v > 0) { G.addCoins(v); G.log('虚空传送门 +' + v); } };

  /* ================= 每转动作 ================= */

  spin.white_pepper = (G) => { if (G.spinCoins() % 3 === 0 && G.spinCoins() > 0) G.addCoins(3), G.log('白辣椒 +3'); };
  spin.black_cat = (G) => { if (G.spinCoins() % 13 === 0 && G.spinCoins() > 0) G.addCoins(9), G.log('黑猫 +9'); };
  spin.chili_powder = (G) => { const n = G.countGroup(['pepper']); if (n) G.addCoins(2 * n), G.log(`辣椒粉 +${2 * n}`); };
  spin.swear_jar = (G) => { if (G.spinCoins() > 0 && G.spinCoins() < 36) G.swAdd(1); };
  spin.egg_carton = (G) => { if (G.eggGet()) G.addCoins(G.eggGet()); };
  spin.fish_bowl = (G) => { if (G.fishGet()) G.addCoins(G.fishGet()); };
  spin.tax_evasion = (G) => { G.addCoins(1); };

  /* 幸运七：拥有 3 个时一起消除 +77 */
  spin.lucky_seven = (G) => {
    if (G.count('lucky_seven') >= 3) {
      G.dropAll('lucky_seven'); G.addCoins(77); G.log('幸运七 ×3 一起消除 +77');
    }
  };

  /* 扎罗夫的合约：赏金猎人处决相邻人类 +25 */
  spin.zaroffs_contract = (G) => {
    for (const b of G.boardInsts().filter(o => o.k === 'bounty_hunter')) {
      for (const nb of G.nbInsts(b.i)) {
        if (inG(nb.k, 'human')) { G.kill(nb); G.addCoins(25); G.log('赏金猎人处决人类 +25'); }
      }
    }
  };

  /* 脱毛季节：兔子 15% 掉毛 */
  spin.shedding_season = (G) => {
    for (const o of G.boardInsts()) if (o.k === 'rabbit' && Math.random() < 0.15) { G.spawnDeck('rabbit_fluff'); G.log('兔子掉毛'); }
  };

  /* 矮人砧：消除相邻的矿工喜欢的东西 */
  spin.dwarven_anvil = (G) => {
    for (const o of G.boardInsts()) if (inG(o.k, 'minerlikes')) { G.kill(o); G.log('矮人砧砸碎了矿石'); }
  };

  /* 龟兔赛跑 */
  spin.turtle_and_rabbit = (G) => {
    const left = G.boardInsts().some(o => o.k === 'rabbit' && G.col(o.i) === 0);
    const right = G.boardInsts().some(o => o.k === 'turtle' && G.col(o.i) === G.lastCol());
    if (left && right) { G.drop1('turtle_and_rabbit'); G.addCoins(77); G.log('龟兔赛跑达成！+77'); }
  };

  /* 重掷：骰子点数低于 2 可重掷一次 */
  spin.reroll = (G) => {
    const low = G.boardInsts().filter(o => (o.k === 'd3' || o.k === 'd5') && o.roll === 1);
    if (low.length && !G.hasItem('lucky_dice')) {
      for (const o of low.slice(0, 1)) { o.roll = 1 + Math.floor(Math.random() * (o.k === 'd3' ? 3 : 5)); G.log('重掷：重新掷了一次骰子'); }
    }
  };

  /* ================= 旋转前 ================= */
  pre.flush = (G) => { const n = G.killMatching(k => inG(k, 'suit')); if (n) G.addCoins(12 * n), G.log(`同花清掉 ${n} 张花色牌 +${12 * n}`); };
  pre.lint_roller = (G) => { const n = G.killMatching(k => k === 'rabbit_fluff'); if (n) G.addCoins(12 * n), G.log(`粘毛滚筒清掉 ${n} 团兔毛 +${12 * n}`); };
  pre.coin_on_a_string = (G) => { const n = G.killMatching(k => k === 'hover_coin'); if (n) G.addCoins(3 * n), G.log(`系绳硬币吊走 ${n} 枚悬浮硬币 +${3 * n}`); };
  pre.lockpick = (G) => { for (const o of G.boardInsts()) if (inG(o.k, 'chest') && Math.random() < 0.35) { G.kill(o); G.log(`开锁器撬开 ${G.name(o.k)}`); } };
  pre.grave_robber = (G) => { for (const o of G.boardInsts()) if (inG(o.k, 'spiritbox') && Math.random() < 0.66) { G.kill(o); G.log(`盗墓人掘了 ${G.name(o.k)}`); } };
  pre.guillotine = (G) => { const n = G.killMatching(k => k === 'billionaire'); if (n) G.log('断头台处决了亿万富翁'); };
  pre.egg_carton = (G) => { const n = G.takeMatching(k => k === 'egg'); G.eggSet(Math.min(6, G.eggGet() + n)); if (n) G.log(`蛋盒收了 ${n} 个蛋`); };
  pre.fish_bowl = (G) => { const n = G.takeMatching(k => k === 'goldfish'); G.fishSet(G.fishGet() + n); if (n) G.log(`鱼缸收了 ${n} 条金鱼`); };
  pre.frying_pan = (G) => {
    for (const o of G.boardInsts()) {
      if (o.k !== 'egg') continue;
      if (G.nbInsts(o.i).some(nb => inG(nb.k, 'omelettestuff')) || G.nbHas(o.i, 'omelette')) {
        G.kill(o); G.spawnDeck('omelette'); G.log('煎锅煎了一个蛋');
      }
    }
  };
  pre.quigley_the_wolf = (G) => {
    let n = 0;
    for (const o of G.deck()) if (o.k === 'dog') { o.k = 'wolf'; n++; }
    if (n) G.log(`奎格利把 ${n} 只狗变成了狼`);
  };

  /* ================= 消除 / 使用类 ================= */

  const S = (id, label, n, pool, cond) => U(id, label, (G) => { G.drop1(id); G.giftPool(pool, n); G.log(`消除「${G.name(id)}」：添加 ${n} 个${pool}`); }, cond);

  U('barrel_o_dwarves', '消除（+7 矮人）', (G) => { G.drop1('barrel_o_dwarves'); for (let i = 0; i < 7; i++) G.spawnDeck('dwarf'); G.log('一桶矮人倒出 7 个矮人'); });
  U('symbol_bomb_small', '消除（+2 符号）', (G) => { G.drop1('symbol_bomb_small'); G.giftSymbols(2); });
  U('symbol_bomb_big', '消除（+4 符号）', (G) => { G.drop1('symbol_bomb_big'); G.giftSymbols(4); });
  U('symbol_bomb_very_big', '消除（+8 符号）', (G) => { G.drop1('symbol_bomb_very_big'); G.giftSymbols(8); });
  U('symbol_bomb_quantum', '消除（+9 见过的符号）', (G) => { G.drop1('symbol_bomb_quantum'); G.giftSeen(9); });
  U('booster_pack', '消除（4 普通 + 3 非凡 + 1 稀有）', (G) => { G.drop1('booster_pack'); G.giftRarity('common', 4); G.giftRarity('uncommon', 3); G.giftRarity('rare', 1); });
  U('adoption_papers', '消除（+3 动物）', (G) => { G.drop1('adoption_papers'); G.giftGroup('animal', 3); });
  U('lunchbox', '消除（+3 食物）', (G) => { G.drop1('lunchbox'); G.giftGroup('food', 3); });

  U('piggy_bank', '消除（取出 ×2.5）', (G) => { const v = Math.floor(G.pigGet() * 2.5); G.drop1('piggy_bank'); G.addCoins(v); G.log(`存钱罐取出 +${v}`); });
  U('swear_jar', '消除（取出 ×3）', (G) => { const v = G.swGet() * 3; G.drop1('swear_jar'); G.addCoins(v); G.log(`脏话罐取出 +${v}`); });
  U('devils_deal', '消除（跳过这次租金）', (G) => { G.drop1('devils_deal'); for (let i = 0; i < 6; i++) G.spawnDeck('dud'); G.rentSkip(); G.log('恶魔的交易：跳过这次租金，代价 6 个废品'); });

  U('red_suits', '消除（换成方块 + 红桃）', (G) => { G.drop1('red_suits'); G.spawnDeck('diamonds'); G.spawnDeck('hearts'); }, (G) => G.spins() >= 7);
  U('blue_suits', '消除（换成梅花 + 黑桃）', (G) => { G.drop1('blue_suits'); G.spawnDeck('clubs'); G.spawnDeck('spades'); }, (G) => G.spins() >= 7);
  U('treasure_map', '消除（换成钥匙 + 宝箱）', (G) => { G.drop1('treasure_map'); G.spawnDeck('key'); G.spawnDeck('treasure_chest'); }, (G) => G.spins() >= 20);
  U('goldilocks', '消除（+3 熊）', (G) => { G.drop1('goldilocks'); for (let i = 0; i < 3; i++) G.spawnDeck('bear'); });
  U('shrine', '消除（招来同类）', (G) => {
    G.drop1('shrine');
    const kinds = Array.from(new Set(G.deck().map(o => o.k))).filter(k => G.inGroup(k, 'organism'));
    if (kinds.length) { const k = kinds[Math.floor(Math.random() * kinds.length)]; G.spawnDeck(k); G.log('神龛被拆，招来了「' + G.name(k) + '」'); }
  });

  U('coffee', '消除（再转一次）', (G) => { G.drop1('coffee'); G.coffeeBonus(); G.log('咖啡：再转一次的机会'); }, (G) => G.canNotPay());
  U('comfy_pillow', '跳过这次旋转', (G) => { G.pillowSkip(); G.log('舒适枕头：跳过这次旋转，交租后必有稀有物品'); }, (G) => G.spinsLeft() === 1);
  U('swapping_device', '交换两个符号位置（每转一次）', (G) => { G.enterSwap(); }, (G) => G.swapAvailable());

  return {
    add, mul, every, spin, pre, usable, value,
    has: inG,
    bind() {
      GR = (window.WIKI_DATA && window.WIKI_DATA.groups) || {};
    },
    G: () => null,
  };
})();



