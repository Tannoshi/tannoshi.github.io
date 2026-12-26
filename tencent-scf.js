/**
 * 雪绘Yukie 直播状态页 · B 站接口代理（腾讯云函数 SCF · Node.js）
 *
 * 为什么用这个而不是 Cloudflare：B 站把 Cloudflare 的共享出口 IP 段拉黑了，
 * 从 Cloudflare 出去一律 -412（已实测）。腾讯云函数出口是国内 IP，B 站不拦。
 *
 * 部署（控制台，约 5 分钟）：
 *   1. 腾讯云控制台 → 云函数 SCF → 函数服务 → 新建函数
 *   2. 地域选「上海」或「广州」，运行环境选 Node.js 18（16 也行）
 *   3. 创建方式选「空白函数」，把本文件全部内容粘进在线编辑器里的 index.js
 *   4. 函数配置 → 触发方式：把「函数 URL」打开（有的账号叫「HTTP 触发器」），得到公网地址
 *   5. 浏览器打开 <函数URL>/api/status，看到 {"code":0,...} 就成了
 *
 * 返回结构与 Cloudflare 版完全一致，页面侧不用改：
 *   { code: 0, data: { room, card, serverTime } }
 */

'use strict';

const https = require('https');

const ROOM_ID = '21756924';
const MID = '56748733';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

const ROOM_API = 'https://api.live.bilibili.com/room/v1/Room/get_info?room_id=' + ROOM_ID;
const CARD_API = 'https://api.bilibili.com/x/web-interface/card?mid=' + MID;

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store'
};

/** 用 Node 原生 https 请求 B 站，返回 { status, body, json } */
function requestJson(url, referer) {
  return new Promise((resolve, reject) => {
    const req = https.get(url, {
      headers: {
        'User-Agent': UA,
        'Accept': 'application/json, text/plain, */*',
        'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
        'Referer': referer,
        'Origin': referer.replace(/\/[^/]*$/, '')
      },
      timeout: 8000
    }, (res) => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (chunk) => { body += chunk; });
      res.on('end', () => {
        let json = null;
        try { json = JSON.parse(body); } catch (e) { /* 非 JSON */ }
        resolve({ status: res.statusCode, body: body, json: json });
      });
    });
    req.on('timeout', () => { req.destroy(new Error('upstream timeout')); });
    req.on('error', reject);
  });
}

function reply(statusCode, payload) {
  return {
    statusCode: statusCode,
    headers: CORS_HEADERS,
    body: JSON.stringify(payload),
    isBase64Encoded: false
  };
}

exports.main_handler = async (event) => {
  const e = event || {};
  const method = (e.httpMethod || (e.requestContext && e.requestContext.httpMethod) || 'GET').toUpperCase();
  if (method === 'OPTIONS') {
    return { statusCode: 204, headers: CORS_HEADERS, body: '' };
  }

  const path = (e.path || '/api/status').replace(/\/$/, '');

  /* 排障入口：直接看 B 站回什么、出口是否被拦 */
  if (path === '/api/debug') {
    const room = await requestJson(ROOM_API, 'https://live.bilibili.com/' + ROOM_ID);
    return reply(200, {
      code: 0,
      data: {
        roomStatus: room.status,
        roomCode: room.json ? room.json.code : null,
        roomHead: String(room.body || '').slice(0, 160)
      }
    });
  }

  if (path !== '/api/status') {
    return reply(404, { code: 404, message: 'Not found' });
  }

  try {
    const room = await requestJson(ROOM_API, 'https://live.bilibili.com/' + ROOM_ID);
    if (!room.json || room.json.code !== 0 || !room.json.data) {
      return reply(502, {
        code: 502,
        message: (room.json && room.json.message) || ('Bilibili HTTP ' + room.status)
      });
    }

    let card = null;
    try {
      const c = await requestJson(CARD_API, 'https://space.bilibili.com/' + MID);
      if (c.json && c.json.code === 0) card = c.json;
    } catch (err) { /* 粉丝数拿不到不影响主体 */ }

    return reply(200, {
      code: 0,
      data: { room: room.json, card: card, serverTime: new Date().toISOString() }
    });
  } catch (error) {
    return reply(502, { code: 502, message: (error && error.message) || 'upstream error' });
  }
};
