/**
 * unbound-actors.test.mjs — 剧本演员表解析（tools-core 单源）的回归锁。
 * scriptActorSouls 是 actors 区语法的唯一一份解析：开演校验（zcode/web 的
 * femo_run 准入）与 web 运行前点名（/seats/attendance 的 needed）共吃，
 * 解析一动两处同时变——这里锁行为。
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { scriptActorSouls, unboundActorSouls } from '../../../femo2host/host/tools-core.mjs';

// 写实形状：照 femoExamples 的真实写法（soul: 后可不带空格；human 行不匹配；
// source:main 是导演亲自出演）。
const SCRIPT = `meta:
  name: 连通测试
actors:
  ai @AI1 = soul:ai4
  ai @AI2 = soul: ai5
  ai @导演 = source:main
  human @人类 = soul:human
  ai @幽灵 =
vars:
  done = false
mainflow:
  - say @AI1: "hi"
`;

test('演员表解析：只收 actors 区的 ai 角色；soul 缺省 null；source:main 不算；出区即停', () => {
  assert.deepEqual(scriptActorSouls(SCRIPT), [
    { actor: 'AI1', soul: 'ai4' },
    { actor: 'AI2', soul: 'ai5' },
    { actor: '幽灵', soul: null },
  ]);
  assert.deepEqual(scriptActorSouls(undefined), []);
  assert.deepEqual(scriptActorSouls('meta:\n  name: x\n'), []);
});

test('开演校验：缺提名的列出来（原措辞），齐了过；裸 ai 角色算缺员', () => {
  assert.deepEqual(unboundActorSouls(SCRIPT, ['ai4', 'ai5']), [
    '角色@幽灵 在剧本里没有指定灵魂（soul），无法绑定窗口',
  ]);
  assert.deepEqual(unboundActorSouls(SCRIPT, []), [
    '灵魂：ai4 （他在femo剧本中的角色名为@AI1）',
    '灵魂：ai5 （他在femo剧本中的角色名为@AI2）',
    '角色@幽灵 在剧本里没有指定灵魂（soul），无法绑定窗口',
  ]);
});

// ── 演员绑定账 accompanying 解析（2026-10-10）────────────────────────────────
// scriptActors=全量演员表（ai/human 都收、actor 带 @ 全名）；actorBindingDeltas
// =多绑报错/少绑警告两桶（web 运行前点名消费；判据与 soul 那把尺不同）。

import { scriptActors, actorBindingDeltas } from '../../../femo2host/host/tools-core.mjs';

test('scriptActors：全量演员表带 @ 全名（ai/human 都收；source:main 也在内；blueprint 不收）', () => {
  assert.deepEqual(scriptActors(SCRIPT), [
    { actor: '@AI1', kind: 'ai' },
    { actor: '@AI2', kind: 'ai' },
    { actor: '@导演', kind: 'ai' },   // source:main 也算——他的戏份也要有人接
    { actor: '@人类', kind: 'human' },
    { actor: '@幽灵', kind: 'ai' },   // 裸执行者（无 soul）也是剧本角色，照样要绑
  ]);
  assert.deepEqual(scriptActors(undefined), []);
  assert.deepEqual(scriptActors('meta:\n  name: x\n'), []);
});

test('scriptActors：中文角色名与 @ 全名照抄（@ 是名字的一部分）', () => {
  const s = `actors:
  ai @1号 = soul:ai1
  human @玩家1 =
  ai @小猫咪 = soul:littlecat
mainflow:
  - say @1号: "hi"
`;
  assert.deepEqual(scriptActors(s), [
    { actor: '@1号', kind: 'ai' },
    { actor: '@玩家1', kind: 'human' },
    { actor: '@小猫咪', kind: 'ai' },
  ]);
});

test('actorBindingDeltas：多绑=errors（拦），少绑=warnings（不拦），齐绑=两空', () => {
  const actors = [{ actor: '@1号', kind: 'ai' }, { actor: '@玩家1', kind: 'human' }];
  // 少绑：账里只有 @1号
  assert.deepEqual(actorBindingDeltas(actors, ['@1号']), {
    errors: [],
    warnings: ['演员 @玩家1 还没绑定——轮到它时按缺员处置'],
  });
  // 多绑：账里多了剧本没有的 @幽灵
  const d = actorBindingDeltas(actors, ['@1号', '@玩家1', '@幽灵']);
  assert.deepEqual(d.errors, ['绑定的演员 @幽灵 不在剧本演员表里——检查名字（演员名带 @，照剧本里写的那样）']);
  assert.deepEqual(d.warnings, []);
  // 齐绑：两空
  assert.deepEqual(actorBindingDeltas(actors, ['@1号', '@玩家1']), { errors: [], warnings: [] });
  // 空表/空账不炸
  assert.deepEqual(actorBindingDeltas([], []), { errors: [], warnings: [] });
  assert.deepEqual(actorBindingDeltas(undefined, undefined), { errors: [], warnings: [] });
});
