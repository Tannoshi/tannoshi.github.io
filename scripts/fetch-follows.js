/**
 * 一次性抓取某个账号的关注列表（需要登录态，只在本地跑）。
 *
 * 用法（PowerShell）:
 *   $env:BILI_SESSDATA = "<你的 SESSDATA>"; node scripts/fetch-follows.js
 *
 * 说明：
 *   - 关注列表接口需要登录，所以这一步必须带 SESSDATA，只在本机跑一次；
 *   - SESSDATA 只从环境变量读，绝不写进仓库或输出到日志；
 *   - 产物 data/follows.json 之后由 snapshot-live.js 用公开接口定时查开播状态。
 */

const fs = require('fs');
const path = require('path');

const MID = Number(process.env.BILI_MID || 38482867);
const PS = 50;
const OUT = path.join(__dirname, '..', 'data', 'follows.json');
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

const SESSDATA = process.env.BILI_SESSDATA;
if (!SESSDATA) {
  console.error('[fail] 缺少环境变量 BILI_SESSDATA（关注列表接口必须带登录态）');
  process.exit(1);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function fetchFollowPage(pn) {
  const url = `https://api.bilibili.com/x/relation/followings?vmid=${MID}&pn=${pn}&ps=${PS}&order=desc`;
  const res = await fetch(url, {
    headers: {
      'User-Agent': UA,
      Referer: `https://space.bilibili.com/${MID}`,
      Origin: 'https://www.bilibili.com',
      Cookie: `SESSDATA=${SESSDATA}`
    }
  });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  const json = await res.json();
  if (json.code !== 0) {
    const err = new Error('接口返回 code=' + json.code + ' ' + (json.message || ''));
    err.code = json.code;
    throw err;
  }
  return json.data;
}

(async () => {
  const all = [];
  let total = 0;
  for (let pn = 1; pn <= 200; pn++) {
    let data = null;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        data = await fetchFollowPage(pn);
        break;
      } catch (e) {
        if (e.code === -101) {
          console.error('[fail] 登录态失效（-101），请重新取 SESSDATA');
          process.exit(1);
        }
        console.error(`[warn] 第 ${pn} 页失败(${attempt + 1}/3): ${e.message}`);
        await sleep(1200 + attempt * 800);
      }
    }
    if (!data) {
      console.error(`[fail] 第 ${pn} 页多次失败，中止`);
      process.exit(1);
    }

    const list = Array.isArray(data.list) ? data.list : [];
    total = data.total || total;
    if (!list.length) break;

    for (const it of list) {
      if (typeof it.mid !== 'number') continue;
      all.push({
        uid: it.mid,
        uname: it.uname || ('UID ' + it.mid),
        face: typeof it.face === 'string' ? it.face.replace(/^http:/, 'https:') : ''
      });
    }

    console.error(`[page] ${pn} 累计 ${all.length}/${total}`);
    if (total && all.length >= total) break;
    await sleep(320);
  }

  const dedup = [];
  const seen = new Set();
  for (const it of all) {
    if (seen.has(it.uid)) continue;
    seen.add(it.uid);
    dedup.push(it);
  }

  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify({
    account: { mid: MID, following: total || dedup.length },
    fetchedAt: new Date().toISOString(),
    count: dedup.length,
    list: dedup
  }), 'utf8');

  console.error(`[done] 写入 ${OUT}，${dedup.length} 个关注（接口声明 ${total || '-'}）`);
})();
