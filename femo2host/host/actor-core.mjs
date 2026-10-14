/**
 * actor-core.mjs — 演员绑定账·宿主侧客户端（femo2host 公共层，2026-10-10）。
 *
 * 与 cast-core.mjs（会话↔soul 选角账）平行的第二本账的宿主半场：账本正身住
 * hub（actor-preferences.json，裁决与落盘契约见 projection_hub.py 演员绑定段），
 * 本件是各宿主消费它的唯一读写口：
 *
 *   actorPreferenceSet(femoRoot, host, sid, actor|null, {type?, userId?}) → {ok, error?}
 *   actorPreferencesView(femoRoot)   → {bindings: {actor: {sid, host, type?, user_id?}}, hosts}
 *
 * 键纪律：actor 恒带 @ 全名（@ 是演员名的一部分，语法文档铁律「任何地方不得
 * 去掉」——本件不添不删，照抄）。type='ai'（绑定指向某宿主某会话）| 'human'
 * （绑定指向人，user_id 字段先立框架——待补充 user id 存储逻辑）| 缺省=只提名
 * 未定性（@actor 只带名字、开演前再定性的预备格）。hub 地址走 hub-client 唯一
 * 解析口（与 cast-core 同款）。
 */

import { hubBaseUrl } from './hub-client.mjs';

/** hub GET。失败抛错——调用方按各自语义处置，不静默。 */
async function actorGet(femoRoot, path, timeoutMs = 8000) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const resp = await fetch(`${hubBaseUrl(femoRoot)}${path}`, { signal: ctl.signal });
    return await resp.json();
  } finally {
    clearTimeout(timer);
  }
}

/** hub POST。返回解析后的 JSON（{ok, error?}）。失败抛错。 */
async function actorPost(femoRoot, path, body, timeoutMs = 8000) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const resp = await fetch(`${hubBaseUrl(femoRoot)}${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: ctl.signal,
    });
    return await resp.json();
  } finally {
    clearTimeout(timer);
  }
}

/** 提名/退票（actor=null 退票=按席删格）。type：'ai'（绑会话）/ 'human'（绑人，
 *  userId 可选先留空）/ ''（只提名未定性）。失败抛错。 */
export async function actorPreferenceSet(femoRoot, host, sid, actor, { type = '', userId = '' } = {}) {
  const out = await actorPost(femoRoot, '/sessions/actor-preference', {
    host, sid, ...(actor ? { actor } : {}), type, user_id: userId,
  });
  if (out === null || typeof out !== 'object' || out.ok !== true) {
    throw new Error(`actor preference put failed (sid=${sid}, actor=${actor ?? '(退票)'}): ${out?.error ?? 'unknown'}`);
  }
  return out;
}

/** 演员绑定账视图：{bindings: {actor: {sid, host, type?, user_id?}}, hosts}。
 *  hub 不可达按空视图（读失败不误伤交互，与 cast-core.preferencesView 同款）。 */
export async function actorPreferencesView(femoRoot) {
  try {
    const data = await actorGet(femoRoot, '/sessions/actor-preferences');
    return (data !== null && typeof data === 'object' && typeof data.bindings === 'object' && data.bindings !== null)
      ? data
      : { bindings: {}, hosts: {} };
  } catch {
    return { bindings: {}, hosts: {} };
  }
}
