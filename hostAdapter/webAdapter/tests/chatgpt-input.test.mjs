// chatgpt-input.test.mjs — chatgpt.com 输入框候选回归锁（2026-10-20 composer 改版实案）。
// 实案：上游 10-09 前后摘掉 #prompt-textarea id，三条旧候选全落空 → 席位被误判
// 休眠，每回合 30s 静默 reload（10-15 起 98 次）。本锁钉死三件事：
//   ① 候选链有 placeholder 属性锚且殿后顺序正确（textarea 兜底不抢跑）；
//   ② 骨架交卷清理挂旗标 clearHiddenTextareaOnReply、三个收口都调用；
//   ③ Canvas 编辑器（placeholder="开始写作"）结构性不进候选链。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const contentJs = readFileSync(join(ROOT, 'sites/chatgpt.com/content.js'), 'utf8');
const coreJs = readFileSync(join(ROOT, 'extension/seat-agent-core.js'), 'utf8');

test('chatgpt 候选链：placeholder 属性锚在 textarea 之前（2026-10-20 改版适配）', () => {
  const m = contentJs.match(/const INPUT_CANDIDATES = \[([\s\S]*?)\];/);
  assert.ok(m, 'INPUT_CANDIDATES 存在');
  const body = m[1];
  // 选择器本体断言前剥离注释行（注释里的 Canvas 占位符是取证对照素材，不参与）
  const codeOnly = body.split('\n').filter(l => !l.trim().startsWith('//')).join('\n');
  const idxPlaceholder = body.indexOf('div.ProseMirror[placeholder="询问 ChatGPT"]');
  const idxComposerForm = body.indexOf('form[class*="composer"]');
  const idxId = body.indexOf("'#prompt-textarea'");
  assert.ok(idxId >= 0, '保留 #prompt-textarea 旧锚（兼容未改版客户端）');
  assert.ok(idxComposerForm >= 0, '保留 form composer 兜底');
  assert.ok(idxPlaceholder > idxComposerForm, 'placeholder 锚在 form composer 之后');
  // 2026-10-21 17:5x 实案定谳：textarea 兜底除名（冷加载头 20s 抢先命中、写入
  // React 不认账、白写污染回合账；ProseMirror ~22s 可用由 inputWaitMs=45s 覆盖）。
  assert.ok(!/^\s*'textarea',/m.test(codeOnly), 'textarea 候选已除名（除名裁决入册）');
  assert.ok(!codeOnly.includes('开始写作'), '候选链选择器本体不许出现 Canvas 编辑器占位符');
  // paste 管线 + 冷加载等待（同案裁决）
  assert.ok(contentJs.includes("writeMode: 'paste'"), '写入管线=paste（execCommand 状态不认账实案）');
  assert.ok(contentJs.includes('inputWaitMs'), '冷加载等待上限站点可调（ProseMirror ~22s 可用）');
});

test('chatgpt 候选链：实案注释在册（改版日期与 Canvas 甄别入册）', () => {
  assert.ok(contentJs.includes('2026-10-20'), '注释带实案日期');
  assert.ok(contentJs.includes('开始写作'), '注释里点名 Canvas 占位符供下轮取证对照');
});

test('骨架：clearFallbackTextarea 存在且交卷收口都调用（旗标控制）', () => {
  assert.ok(coreJs.includes('function clearFallbackTextarea()'), '清理函数本体');
  assert.ok(coreJs.includes('site.clearHiddenTextareaOnReply'), '旗标读取（骨架零站点事实，站点包开关）');
  const defAt = coreJs.indexOf('function clearFallbackTextarea()');
  const calls = [...coreJs.matchAll(/clearFallbackTextarea\(\);/g)].map(m => m.index);
  assert.ok(calls.length >= 3, `交卷收口清理调用 ≥3 处，实际 ${calls.length}`);
  for (const at of calls) assert.ok(at > defAt, '调用在定义之后');
});

test('骨架边界：清理函数不写任何站名、无旗标直接放行（站点事实只在站点包）', () => {
  const fnStart = coreJs.indexOf('function clearFallbackTextarea()');
  const fnEnd = coreJs.indexOf('\n    }', fnStart);
  const body = coreJs.slice(fnStart, fnEnd);
  assert.ok(!/chatgpt|deepseek|doubao|kimi|grok|qianwen|chatglm|aistudio/i.test(body), '函数体零站名');
  assert.ok(body.includes('if (!site.clearHiddenTextareaOnReply) return;'), '无旗标直接放行');
});
