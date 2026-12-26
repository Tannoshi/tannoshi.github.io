#!/usr/bin/env node
/**
 * 由 GitHub Issue 更新 data/pins.json
 *
 * 页面点“收藏到仓库”时会打开一个预填的 Issue，体内包含一段标记块：
 *   <!-- pin:add uid=56748733 -->
 * 本脚本读取 Issue 标题 + 正文 + 事件动作，把对应 uid 加进/移出 pins.json。
 *
 * 环境变量：ISSUE_TITLE, ISSUE_BODY, ISSUE_NUMBER（由 workflow 注入）
 * 退出码 0 = 无变化或已处理；1 = 出错
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const PINS = path.join(ROOT, 'data', 'pins.json');
const FOLLOWS = path.join(ROOT, 'data', 'follows.json');

function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { return fallback; }
}

const title = process.env.ISSUE_TITLE || '';
const body = process.env.ISSUE_BODY || '';

const m = body.match(/<!--\s*pin:(add|remove)\s+uid=(\d+)\s*-->/i)
      || title.match(/^\s*\[pin:(add|remove)(?:\s+uid=(\d+))?\]/i);

if (!m) {
  console.error('[skip] 不是收藏指令的 Issue');
  process.exit(0);
}

const action = m[1].toLowerCase();
const uid = Number(m[2] || (body.match(/uid:\s*(\d+)/i) || [])[1] || (title.match(/uid[=:]\s*(\d+)/i) || [])[1]);

if (!uid) {
  console.error('[fail] 没能从 Issue 里解析出 uid');
  process.exit(1);
}

const pinsFile = readJson(PINS, { updatedAt: null, pins: [] });
const pins = Array.isArray(pinsFile.pins) ? pinsFile.pins : [];
const follows = readJson(FOLLOWS, { list: [] });
const list = Array.isArray(follows.list) ? follows.list : [];
const person = list.find((it) => it && Number(it.uid) === uid) || null;

const idx = pins.findIndex((p) => Number(p.uid) === uid);

if (action === 'add') {
  if (idx >= 0) {
    console.error('[skip] 已经在收藏里了：' + uid);
    process.exit(0);
  }
  pins.unshift({
    uid,
    uname: (person && person.uname) || (body.match(/name:\s*(.+)/i) || [])[1] || ('UID ' + uid),
    face: (person && person.face) || '',
    addedAt: new Date().toISOString()
  });
} else {
  if (idx < 0) {
    console.error('[skip] 不在收藏里：' + uid);
    process.exit(0);
  }
  pins.splice(idx, 1);
}

const out = { updatedAt: new Date().toISOString(), pins: pins.slice(0, 200) };
fs.writeFileSync(PINS, JSON.stringify(out, null, 2) + '\n', 'utf8');
console.error(`[done] ${action} uid=${uid}，现在收藏 ${out.pins.length} 人`);
