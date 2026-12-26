/**
 * 定时快照：把"关注的主播里谁正在播"抓成 data/live.json。
 *
 * 全部使用公开接口，不需要任何登录凭证：
 *   - 房间状态 https://api.live.bilibili.com/room/v1/Room/getRoomInfoOld?mid=<uid>
 *   - 房间详情 https://api.live.bilibili.com/room/v1/Room/get_info?room_id=<roomid>
 *   - 设备指纹   https://api.bilibili.com/x/frontend/finger/spi （拿 buvid3/buvid4，降低风控概率）
 *
 * 3039 个关注没法每 5 分钟全查一遍，所以分两档：
 *   1. 热名单（曾经开播过的）每轮全查 —— 保证正在播的人及时出现/消失；
 *   2. 剩下的人按 SLICE 切片轮询，几轮扫完一遍。
 *
 * 环境变量：SLICE(默认 300) / CONC(默认 3) / DELAY(默认 160ms)
 */

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const FOLLOWS = path.join(ROOT, 'data', 'follows.json');
const WATCH = path.join(ROOT, 'data', 'watch.json');
const STATE = path.join(ROOT, 'data', 'state.json');
const OUT = path.join(ROOT, 'data', 'live.json');
const PINS = path.join(ROOT, 'data', 'pins.json');

const SLICE = Number(process.env.SLICE || 300);
const CONC = Number(process.env.CONC || 3);
const DELAY = Number(process.env.DELAY || 160);
const WATCH_TTL = 7 * 24 * 60 * 60 * 1000;   // 热名单保留 7 天
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let COOKIE = '';

function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { return fallback; }
}

function normFace(url) {
  if (typeof url !== 'string' || !url) return '';
  return url.replace(/^http:/, 'https:');
}

/** 取设备指纹，失败也不影响主流程 */
async function getBuvid() {
  try {
    const res = await fetch('https://api.bilibili.com/x/frontend/finger/spi', {
      headers: { 'User-Agent': UA, Referer: 'https://www.bilibili.com/' }
    });
    const json = await res.json();
    const d = (json && json.data) || {};
    const parts = [];
    // 本机调试时可用 BILI_SESSDATA 提高额度；GitHub Actions 上不设该变量，保持匿名
    if (process.env.BILI_SESSDATA) parts.push('SESSDATA=' + process.env.BILI_SESSDATA);
    if (d.b_3) parts.push('buvid3=' + d.b_3);
    if (d.b_4) parts.push('buvid4=' + d.b_4);
    COOKIE = parts.join('; ');
    console.error('[info] 设备指纹 ' + (COOKIE ? '已获取' : '未获取'));
  } catch (e) {
    console.error('[warn] 取指纹失败：' + e.message);
  }
}

const STAT = { ok: 0, fail: 0, blocked: 0 };

async function getJson(url, referer) {
  const headers = {
    'User-Agent': UA,
    Referer: referer || 'https://live.bilibili.com/',
    Origin: 'https://live.bilibili.com',
    'Accept': 'application/json, text/plain, */*'
  };
  if (COOKIE) headers.Cookie = COOKIE;
  const res = await fetch(url, { headers });
  if (res.status === 412) throw new Error('HTTP 412 风控');
  if (!res.ok) throw new Error('HTTP ' + res.status);
  const json = await res.json();
  if (json.code !== 0) throw new Error('code=' + json.code + ' ' + (json.message || json.msg || ''));
  return json.data;
}

/** 带退避重试：撞 412 就歇一会儿再来 */
async function getJsonRetry(url, referer, tries) {
  const max = tries || 3;
  for (let i = 0; i < max; i++) {
    try {
      return await getJson(url, referer);
    } catch (e) {
      const blocked = /412/.test(e.message);
      if (blocked) STAT.blocked++;
      if (i === max - 1) throw e;
      await sleep(blocked ? 8000 + i * 6000 : 900 + i * 700);
    }
  }
  return null;
}

async function pool(items, n, handler) {
  const queue = items.slice();
  const workers = [];
  for (let i = 0; i < Math.min(n, queue.length); i++) {
    workers.push((async () => {
      while (queue.length) {
        const item = queue.shift();
        await handler(item);
        if (DELAY > 0) await sleep(DELAY);
      }
    })());
  }
  await Promise.all(workers);
}

function toEpochMs(v) {
  if (!v) return 0;
  if (typeof v === 'number') return v > 1e11 ? v : v * 1000;
  const t = Date.parse(String(v).replace(/\//g, '-').replace('T', ' ') + '+08:00');
  return Number.isNaN(t) ? 0 : t;
}

(async () => {
  const follows = readJson(FOLLOWS, null);
  if (!follows || !Array.isArray(follows.list) || !follows.list.length) {
    console.error('[fail] 缺少 data/follows.json，先在本机用 scripts/fetch-follows.js 生成一次');
    process.exit(1);
  }

  const meta = new Map();
  for (const it of follows.list) {
    if (it && typeof it.uid === 'number') meta.set(it.uid, it);
  }

  const watch = readJson(WATCH, { uids: [], seen: {} });
  const state = readJson(STATE, { sweepIndex: 0, runs: 0 });
  const pinFile = readJson(PINS, { pins: [] });
  const pinUids = (Array.isArray(pinFile.pins) ? pinFile.pins : [])
    .map((p) => Number(p && p.uid))
    .filter((uid) => uid && meta.has(uid));

  const now = Date.now();
  const watchUids = (watch.uids || []).filter((uid) => meta.has(uid) && now - ((watch.seen || {})[uid] || 0) < WATCH_TTL);

  const watchSet = new Set(watchUids.concat(pinUids));
  const rest = [];
  for (const uid of meta.keys()) {
    if (!watchSet.has(uid)) rest.push(uid);
  }

  const totalSlices = Math.max(1, Math.ceil(rest.length / SLICE));
  const sweepIndex = (state.sweepIndex || 0) % totalSlices;
  const slice = rest.slice(sweepIndex * SLICE, (sweepIndex + 1) * SLICE);

  const targets = Array.from(new Set(pinUids.concat(watchUids, slice)));
  console.error(`[info] 收藏 ${pinUids.length} + 热名单 ${watchUids.length} + 切片 ${sweepIndex + 1}/${totalSlices} 组 ${slice.length} 人 = 共查 ${targets.length} 个`);

  await getBuvid();

  const liveItems = [];
  let fatal = false;

  await pool(targets, CONC, async (uid) => {
    if (fatal) return;
    let info;
    try {
      info = await getJsonRetry('https://api.live.bilibili.com/room/v1/Room/getRoomInfoOld?mid=' + uid, 'https://live.bilibili.com/');
      STAT.ok++;
    } catch (e) {
      STAT.fail++;
      if (/412/.test(e.message)) {
        // 连续撞墙说明这一段被限流了，直接收工，别把整轮拖死
        fatal = true;
        console.error('[fail] 连续 412，本轮中止');
      }
      return;
    }
    if (!info || Number(info.liveStatus) !== 1 || !info.roomid) return;

    const person = meta.get(uid) || { uname: 'UID ' + uid, face: '' };
    const item = {
      uid,
      uname: person.uname,
      face: normFace(person.face),
      roomid: info.roomid,
      title: info.title || '',
      cover: normFace(info.cover || ''),
      online: Number(info.online) || 0,
      url: info.url || ('https://live.bilibili.com/' + info.roomid),
      area: '',
      areaSub: '',
      liveTime: 0
    };

    try {
      const detail = await getJsonRetry('https://api.live.bilibili.com/room/v1/Room/get_info?room_id=' + info.roomid, 'https://live.bilibili.com/' + info.roomid, 2);
      if (detail) {
        item.area = detail.parent_area_name || '';
        item.areaSub = detail.area_name || '';
        item.liveTime = toEpochMs(detail.live_time);
        item.online = Number(detail.online) || item.online;
        item.title = detail.title || item.title;
        item.cover = normFace(detail.user_cover || detail.keyframe || item.cover);
        if (detail.uid) item.uid = detail.uid;
      }
    } catch (e) {
      // 详情失败不影响"在播"这个事实
    }

    liveItems.push(item);
  });

  if (liveItems.length === 0 && STAT.ok === 0) {
    console.error(`[fail] 一个都没查成功（失败 ${STAT.fail}，412 ${STAT.blocked}），保留旧快照`);
    process.exit(1);
  }
  if (fatal && liveItems.length === 0) {
    console.error('[fail] 全轮被风控，保留旧快照');
    process.exit(1);
  }

  const seenMap = Object.assign({}, watch.seen || {});
  for (const item of liveItems) seenMap[item.uid] = now;
  const nextWatch = Array.from(new Set(watchUids.concat(liveItems.map((i) => i.uid))));
  const nextWatchFiltered = nextWatch.filter((uid) => meta.has(uid) && now - (seenMap[uid] || 0) < WATCH_TTL);

  const sorted = liveItems.slice().sort((a, b) => (b.online || 0) - (a.online || 0));

  const payload = {
    updatedAt: new Date(now).toISOString(),
    source: 'bilibili-public',
    account: {
      mid: (follows.account && follows.account.mid) || 38482867,
      following: (follows.account && follows.account.following) || meta.size
    },
    coverage: {
      watch: nextWatchFiltered.length,
      pins: pinUids.length,
      slice: slice.length,
      sweep: { index: sweepIndex + 1, total: totalSlices },
      polled: STAT.ok,
      failed: STAT.fail,
      blocked: STAT.blocked,
      partial: fatal
    },
    live: sorted
  };

  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify(payload), 'utf8');
  fs.writeFileSync(WATCH, JSON.stringify({ uids: nextWatchFiltered, seen: seenMap }), 'utf8');
  fs.writeFileSync(STATE, JSON.stringify({ sweepIndex: (sweepIndex + 1) % totalSlices, runs: (state.runs || 0) + 1 }), 'utf8');

  console.error(`[done] 在播 ${sorted.length} 人（成功 ${STAT.ok} / 失败 ${STAT.fail} / 412 ${STAT.blocked}${fatal ? ' · 本轮部分中止' : ''}）`);
})().catch((e) => {
  console.error('[fail] ' + ((e && e.stack) || e));
  process.exit(1);
});
