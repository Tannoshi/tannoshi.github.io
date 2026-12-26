/**
 * 雪绘Yukie 直播状态页 · B 站接口代理（Cloudflare Worker）· v3
 *
 * v3 针对「连取指纹的 spi 接口都被 412」的情况：
 *   1. 不再先问 api.bilibili.com，改为抓 https://www.bilibili.com/ 首页响应里的 Set-Cookie，
 *      首页走的 CDN 和 API 不同，很多机房 IP 是「首页能过、API 被拦」
 *   2. 首页也拿不到时，再退回 /x/frontend/finger/spi
 *   3. 拿到指纹后带着 Cookie 请求，412 时换新指纹重试一次
 *
 * 路由：
 *   GET /api/status   页面用：{ code: 0, data: { room, card, serverTime } }
 *   GET /api/debug    排障用：出口节点 / 国家 / 指纹是否拿到 / 上游状态
 */

const ROOM_ID = '21756924';
const MID = '56748733';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

const ROOM_API = `https://api.live.bilibili.com/room/v1/Room/get_info?room_id=${ROOM_ID}`;
const CARD_API = `https://api.bilibili.com/x/web-interface/card?mid=${MID}`;
const SPI_API = 'https://api.bilibili.com/x/frontend/finger/spi';
const HOME_URL = 'https://www.bilibili.com/';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Cache-Control': 'no-store'
};

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...CORS_HEADERS }
  });
}

let buvidCache = null;

function pickCookie(setCookie, name) {
  if (!setCookie) return null;
  const m = new RegExp(name + '=([^;,\\s]+)').exec(setCookie);
  return m ? m[1] : null;
}

async function getBuvid(forceRefresh) {
  if (buvidCache && !forceRefresh) return buvidCache;

  /* 方案 A：首页 Set-Cookie（首页 CDN 与 API 不同，更容易过） */
  try {
    const home = await fetch(HOME_URL, {
      headers: {
        'User-Agent': UA,
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
        'Upgrade-Insecure-Requests': '1'
      },
      cf: { cacheTtl: 60, cacheEverything: true }
    });
    const sc = home.headers.get('set-cookie');
    const b3 = pickCookie(sc, 'buvid3');
    const b4 = pickCookie(sc, 'buvid4');
    if (b3) {
      buvidCache = 'buvid3=' + b3 + (b4 ? '; buvid4=' + b4 : '');
      return buvidCache;
    }
  } catch (_) { /* 落到方案 B */ }

  /* 方案 B：指纹接口 */
  try {
    const res = await fetch(SPI_API, {
      headers: {
        'User-Agent': UA,
        'Accept': 'application/json, text/plain, */*',
        'Accept-Language': 'zh-CN,zh;q=0.9',
        'Referer': HOME_URL,
        'Origin': 'https://www.bilibili.com'
      },
      cf: { cacheTtl: 300, cacheEverything: true }
    });
    const json = await res.json();
    const b3 = json && json.data && json.data.b_3;
    const b4 = json && json.data && json.data.b_4;
    if (b3) buvidCache = 'buvid3=' + b3 + (b4 ? '; buvid4=' + b4 : '');
  } catch (_) { /* 拿不到就空手请求 */ }

  return buvidCache;
}

async function callBili(url, referer) {
  const cookie = await getBuvid();
  const headers = {
    'User-Agent': UA,
    'Accept': 'application/json, text/plain, */*',
    'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
    'Referer': referer,
    'Origin': new URL(referer).origin,
    'Sec-Fetch-Dest': 'empty',
    'Sec-Fetch-Mode': 'cors',
    'Sec-Fetch-Site': 'same-site',
    'X-Requested-With': 'XMLHttpRequest'
  };
  if (cookie) headers['Cookie'] = cookie;

  const res = await fetch(url, { headers, cf: { cacheTtl: 10, cacheEverything: true } });
  const text = await res.text();
  return { status: res.status, text };
}

async function callBiliJson(url, referer) {
  let first = await callBili(url, referer);
  if (first.status === 412 || first.status === 403) {
    buvidCache = null;
    await getBuvid(true);
    first = await callBili(url, referer);
  }
  let json = null;
  try { json = JSON.parse(first.text); } catch (_) { /* 非 JSON 即被拦 */ }
  return { status: first.status, text: first.text, json };
}

export default {
  async fetch(request) {
    if (request.method === 'OPTIONS') return new Response(null, { headers: CORS_HEADERS });

    const url = new URL(request.url);

    if (url.pathname === '/api/debug') {
      const cookie = await getBuvid();
      const room = await callBiliJson(ROOM_API, `https://live.bilibili.com/${ROOM_ID}`);
      return jsonResponse({
        code: 0,
        data: {
          colo: request.cf ? request.cf.colo : null,
          country: request.cf ? request.cf.country : null,
          asn: request.cf ? request.cf.asn : null,
          withBuvid: !!cookie,
          cookieHead: cookie ? cookie.slice(0, 24) + '…' : null,
          roomStatus: room.status,
          roomHead: String(room.text || '').slice(0, 160),
          roomCode: room.json ? room.json.code : null
        }
      });
    }

    if (url.pathname !== '/api/status') {
      return jsonResponse({ code: 404, message: 'Not found' }, 404);
    }

    try {
      const roomResult = await callBiliJson(ROOM_API, `https://live.bilibili.com/${ROOM_ID}`);
      if (roomResult.status === 412 || roomResult.status === 403) {
        throw new Error(`Bilibili HTTP ${roomResult.status}（B 站把 Cloudflare 的出口 IP 拉黑了，打开 /api/debug 确认）`);
      }
      if (!roomResult.json || roomResult.json.code !== 0 || !roomResult.json.data) {
        throw new Error((roomResult.json && roomResult.json.message) || `Bilibili HTTP ${roomResult.status}`);
      }

      let cardJson = null;
      try {
        const card = await callBiliJson(CARD_API, `https://space.bilibili.com/${MID}`);
        if (card.json && card.json.code === 0) cardJson = card.json;
      } catch (_) { /* 粉丝数拿不到不影响 */ }

      return jsonResponse({
        code: 0,
        data: { room: roomResult.json, card: cardJson, serverTime: new Date().toISOString() }
      });
    } catch (error) {
      return jsonResponse({ code: 502, message: (error && error.message) || 'upstream error' }, 502);
    }
  }
};
