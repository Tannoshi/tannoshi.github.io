/**
 * 抓取雪绘Yukie 的 B 站直播数据，写入 live.json（供 GitHub Actions 定时调用）
 *
 * 设计要点：
 *   - 先拿 buvid 指纹再带 Cookie 请求，降低被 B 站风控挡的概率
 *   - 撞上 412/403 换一枚新指纹重试一次
 *   - 抓取失败时保留上一次的 live.json（不写坏文件），只让 Actions 标红
 *
 * 用法：node scripts/fetch-live.js
 */

'use strict';

const fs = require('fs');
const path = require('path');

const ROOM_ID = '21756924';
const MID = '56748733';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

const ROOM_API = `https://api.live.bilibili.com/room/v1/Room/get_info?room_id=${ROOM_ID}`;
const CARD_API = `https://api.bilibili.com/x/web-interface/card?mid=${MID}`;
const SPI_API = 'https://api.bilibili.com/x/frontend/finger/spi';

const OUT_FILE = path.join(__dirname, '..', 'live.json');

async function getBuvid() {
  try {
    const res = await fetch(SPI_API, {
      headers: {
        'User-Agent': UA,
        'Accept': 'application/json, text/plain, */*',
        'Accept-Language': 'zh-CN,zh;q=0.9',
        'Referer': 'https://www.bilibili.com/',
        'Origin': 'https://www.bilibili.com'
      }
    });
    const json = await res.json();
    const b3 = json && json.data && json.data.b_3;
    const b4 = json && json.data && json.data.b_4;
    if (b3) return 'buvid3=' + b3 + (b4 ? '; buvid4=' + b4 : '');
  } catch (err) {
    console.warn('[warn] 取指纹失败：', err.message);
  }
  return null;
}

async function getJson(url, referer, cookie) {
  const headers = {
    'User-Agent': UA,
    'Accept': 'application/json, text/plain, */*',
    'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
    'Referer': referer,
    'Origin': new URL(referer).origin,
    'X-Requested-With': 'XMLHttpRequest'
  };
  if (cookie) headers['Cookie'] = cookie;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  try {
    const res = await fetch(url, { headers, signal: controller.signal });
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch (e) { /* 非 JSON 就是被拦了 */ }
    return { status: res.status, text, json };
  } finally {
    clearTimeout(timer);
  }
}

async function withRetry(url, referer, cookieRef) {
  let result = await getJson(url, referer, cookieRef.value);
  if (result.status === 412 || result.status === 403) {
    console.warn(`[warn] ${result.status} 命中风控，换指纹重试`);
    cookieRef.value = await getBuvid();
    result = await getJson(url, referer, cookieRef.value);
  }
  return result;
}

(async () => {
  const cookieRef = { value: await getBuvid() };

  const room = await withRetry(ROOM_API, `https://live.bilibili.com/${ROOM_ID}`, cookieRef);
  if (!room.json || room.json.code !== 0 || !room.json.data) {
    console.error(`[fail] 房间接口失败 status=${room.status} body=${String(room.text).slice(0, 160)}`);
    process.exit(1);
  }

  let card = null;
  try {
    const c = await withRetry(CARD_API, `https://space.bilibili.com/${MID}`, cookieRef);
    if (c.json && c.json.code === 0) card = c.json;
  } catch (err) {
    console.warn('[warn] 粉丝接口失败：', err.message);
  }

  /* 只留页面真正用得到的字段，把 live.json 压到几百字节，提交历史也干净 */
  const rd = room.json.data;
  const cd = card && card.data ? card.data : null;
  const payload = {
    room: {
      code: 0,
      data: {
        uid: rd.uid,
        room_id: rd.room_id,
        live_status: rd.live_status,
        title: rd.title,
        live_time: rd.live_time,
        parent_area_name: rd.parent_area_name,
        area_name: rd.area_name,
        tags: rd.tags,
        online: rd.online,
        attention: rd.attention,
        user_cover: rd.user_cover,
        keyframe: rd.keyframe
      }
    },
    card: cd ? { code: 0, data: { follower: cd.follower } } : null,
    serverTime: new Date().toISOString(),
    source: 'github-actions'
  };

  const body = JSON.stringify(payload, null, 2) + '\n';

  /* 内容没变就不写，省得仓库历史被刷屏 */
  let previous = '';
  try { previous = fs.readFileSync(OUT_FILE, 'utf8'); } catch (e) { /* 首次没有文件 */ }

  const prevJson = previous ? JSON.parse(previous) : null;
  const same = prevJson
    && prevJson.room && prevJson.room.data
    && JSON.stringify(prevJson.room.data) === JSON.stringify(payload.room.data)
    && JSON.stringify(prevJson.card && prevJson.card.data) === JSON.stringify(payload.card && payload.card.data);

  if (same) {
    console.log('[skip] 数据没有变化，不写文件');
    return;
  }

  fs.writeFileSync(OUT_FILE, body, 'utf8');
  console.log(`[ok] live_status=${payload.room.data.live_status} title=${payload.room.data.title}`);
})();
