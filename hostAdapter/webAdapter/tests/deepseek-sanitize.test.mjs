/**
 * deepseek-sanitize.test.mjs — DeepSeek 交卷净化（免责尾注）回归锁（2026-10-20）。
 *
 * 实证（j2740）：DeepSeek 服务端把「本回答由 AI 生成，内容仅供参考，请仔细甄别」
 * 直接追加在正文 SSE 流末尾——不剥就被当正式回答上墙、进引擎上下文（剧本 AI
 * 自己都在把它当 injection 噪声）。锁四件事：
 * ① 尾注只认「末尾锚定」：结尾的声明连前导空行一起剥；正文里讨论这句话、
 *    末尾不是它的场合一律不动；
 * ② 无空格变体容错（\s*）；纯尾注=空（走既有的空回复降级路径）；
 * ③ 函数与正则从 content.js 源码现抽（抄副本会漂移）——改名/删除即测试红；
 * ④ 座席骨架确实接了这只口（seat-agent-core.js 经 site.sanitizeReply 调用），
 *    且机器层不含尾注原文（网站事实不住站点包外，与 site-boundary 同向）。
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ADAPTER_ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const SRC = readFileSync(join(ADAPTER_ROOT, 'sites', 'chat.deepseek.com', 'content.js'), 'utf8');
const CORE = readFileSync(join(ADAPTER_ROOT, 'extension', 'seat-agent-core.js'), 'utf8');

const TRAILER = '本回答由 AI 生成，内容仅供参考，请仔细甄别';

/** 从源码里按名字抽函数定义（括号配对找收尾）——姿势照 doubao-parser.test.mjs。 */
function extractFn(src, name) {
  const start = src.indexOf(`function ${name}(`);
  assert.ok(start >= 0, `源码里找不到 function ${name}`);
  let i = src.indexOf('{', start);
  let depth = 0;
  for (let j = i; j < src.length; j++) {
    if (src[j] === '{') depth += 1;
    else if (src[j] === '}') { depth -= 1; if (depth === 0) { i = j; break; } }
  }
  return src.slice(start, i + 1);
}

const RE_LINE = SRC.match(/const REPLY_TRAILER_RE = (\/[\s\S]+?\/)\s*;/)?.[1];
assert.ok(RE_LINE, 'content.js 里找不到 REPLY_TRAILER_RE 正则字面量');
const { sanitizeReply } = new Function(
  `const REPLY_TRAILER_RE = ${RE_LINE};\n${extractFn(SRC, 'sanitizeReply')}\nreturn { sanitizeReply };`,
)();

test('尾注剥除：结尾的声明连前导空行一起剥', () => {
  assert.equal(sanitizeReply('正文完。\n\n' + TRAILER), '正文完。');
  assert.equal(sanitizeReply(TRAILER), '', '纯尾注=空');
  assert.equal(sanitizeReply('正文完。\n\n' + TRAILER + '\n'), '正文完。', '尾注后的尾随空白一起剥');
  assert.equal(sanitizeReply('本回答由AI生成，内容仅供参考，请仔细甄别'), '', '无空格变体也认（\\s* 容错）');
});

test('末尾锚定：末尾不是尾注的一律不动', () => {
  assert.equal(sanitizeReply('正常回答，没有尾注'), '正常回答，没有尾注');
  assert.equal(sanitizeReply(TRAILER + '是官网尾注'), TRAILER + '是官网尾注', '尾注后还有正文=不动');
  assert.equal(sanitizeReply('开头引用「' + TRAILER + '」这句尾注，后面还有话。'), '开头引用「' + TRAILER + '」这句尾注，后面还有话。');
  assert.equal(sanitizeReply(''), '');
  assert.equal(sanitizeReply(undefined), 'undefined 不该出现' && '', 'undefined 归一为空串');
});

test('装配接线：content.js 必须把 sanitizeReply 交给座席骨架', () => {
  assert.ok(/createSeatAgent\(\{[\s\S]*?\n\s*sanitizeReply,/.test(SRC), 'content.js 的 createSeatAgent 配置里要有 sanitizeReply');
});

test('机器层接线：座席骨架经 site.sanitizeReply 通用口调用，且不含尾注原文', () => {
  assert.ok(CORE.includes('site.sanitizeReply'), 'seat-agent-core.js 必须经 site.sanitizeReply 调用（零网站事实）');
  assert.ok(!CORE.includes('仔细甄别'), '尾注原文不许住进机器层（站点包外零网站事实）');
});
