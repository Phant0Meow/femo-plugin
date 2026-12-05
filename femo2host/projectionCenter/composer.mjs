/**
 * composer.mjs — 人类席交卷侧（自单文件页拆出，2026-09-26；2026-10-02 席位
 * 清单化）。人类输入只有一口：停靠席的席位输入卡（2026-10-12 换轴：等待=席位
 * 不是段——输入卡由 render.mjs 按等待席位直画 seatCardHtml/doingSeatHtml，
 * 不再依赖段行；人类段=交卷那一刻的普通新段）。par 并发多条线各自等到人类时
 * 多席并存：每席一份草稿与
 * 提交锁（S.ihumanDrafts[wait_key]，本件是唯一写口）；交卷按席的 wait_key
 * 寄信，回执也按 wait_key 落回原席。等待帧与交卷回执的分派入口收在这里
 * （applyWaiting / applyInputResult），WS 分发器只转调。
 */
import { S } from './state.mjs';
import { render, seatForSeg } from './render.mjs';
import { fitTextarea, loadDraftStore, saveDraftStore, pruneDraftStore } from './util.mjs';
import { myUserId, myDeviceId } from './identity.mjs';
import { dbgLocal } from './debug-panel.mjs';
import * as HRC from '/host/hub-render-core.mjs';

const elTl = document.getElementById('tl');   // 主轨（节点更新/流式增量在这里重绘）
const elDock = document.getElementById('dock');   // 停靠席（人类输入席住这里，2026-10-03 起与主轨分容器，见 render.mjs elDock 注）

// 草稿的 sessionStorage 镜像（抗刷新，2026-10-08 用户拍板）：正身仍是内存里的
// S.ihumanDrafts，镜像只存 {wait_key → {text, vars}}，刷新后新页面按它接回。
// busy 不进镜像：刷新即解锁可重发，重复信引擎侧死信无害（hub 既有裁决）。
const draftStore = loadDraftStore(sessionStorage);
function persistDrafts() { saveDraftStore(sessionStorage, draftStore); }

// 席位清单变更：按 wait_key 对账草稿——新席立新草稿（镜像里有半截话就原样
// 接回）、离席草稿作废（含收麦/暂停清场，镜像同步撤不留僵尸）、在席重推不
// 重置（同键原位更新：续跑世代键修正的重推不得把「已寄出」锁误开）。render
// 全量重绘不丢草稿不丢焦点（状态全在内存）。
function syncDrafts() {
  const live = new Set();
  for (const seat of S.waitingSeats) {
    const wk = String(seat.wait_key || '');
    if (!wk) continue;
    live.add(wk);
  }
  // 【手机端抢救 2026-10-20】席位消失（引擎 3600s 超时放行/收麦/清场/重启）
  // 时，有内容的草稿不再静默销毁——按节点名暂存（j2740 _47 实锤：手机半死
  // 链路 65 分钟送不出去，席位超时关闭，92 个字人间蒸发）。同节点新席位
  // 出现时自动搬回（预填不自动寄出，人确认后再寄）。
  if (!S.draftSalvage) S.draftSalvage = {};
  const salvageOne = (wk, text, vars, from) => {
    const hasText = !!(text && text.trim());
    const hasVars = !!(vars && Object.keys(vars).some(k => String(vars[k] || '').trim()));
    if (!hasText && !hasVars) return;
    const m = String(wk).match(/human_(.*)_\d+$/);
    const node = m ? m[1] : String(wk);
    if (S.draftSalvage[node]) return;   // 已有更新的暂存不覆盖
    S.draftSalvage[node] = { text: text || '', vars: { ...(vars || {}) },
                             at: Date.now(), wk };
    dbgLocal('抢救未送达草稿 ← ' + node + '（' + (text || '').length + ' 字，' + from + '）');
  };
  for (const wk of Object.keys(S.ihumanDrafts)) {
    if (live.has(wk)) continue;
    const d = S.ihumanDrafts[wk];
    salvageOne(wk, d.text, d.vars, '内存');
  }
  for (const wk of Object.keys(draftStore)) {   // 刷新后的新页面：内存空，孤儿稿只在镜像里
    if (live.has(wk)) continue;
    const s = draftStore[wk];
    if (s) salvageOne(wk, s.text, s.vars, '镜像');
  }
  for (const seat of S.waitingSeats) {
    const wk = String(seat.wait_key || '');
    if (!wk) continue;
    if (!S.ihumanDrafts[wk]) {
      S.ihumanDrafts[wk] = { wk, expanded: false, text: '', varsOpen: false,
                             vars: {}, err: '', busy: false, _focus: false,
                             _tries: 0, _ackAt: 0 };
      const saved = draftStore[wk];
      if (saved) {
        S.ihumanDrafts[wk].text = String(saved.text || '');
        if (saved.vars && typeof saved.vars === 'object' && !Array.isArray(saved.vars)) {
          S.ihumanDrafts[wk].vars = { ...saved.vars };
        }
      }
      // 抢救回填：同节点上一席的未送达草稿
      const salv = S.draftSalvage[String(seat.node || '')];
      if (salv && ((salv.text && salv.text.trim()) ||
                   Object.keys(salv.vars || {}).some(k => String(salv.vars[k] || '').trim()))) {
        S.ihumanDrafts[wk].text = salv.text;
        S.ihumanDrafts[wk].vars = { ...(salv.vars || {}) };
        S.ihumanDrafts[wk].expanded = true;
        S.ihumanDrafts[wk].err = '上一席的发言没送出去（席位已关），文字搬来了——确认后重新寄出';
        if (draftStore[wk]) {
          draftStore[wk].text = salv.text;
          draftStore[wk].vars = { ...(salv.vars || {}) };
        }
        delete S.draftSalvage[String(seat.node || '')];
        dbgLocal('未送达草稿搬回新席位 ← ' + wk);
        persistDrafts();
      }
    }
  }
  for (const wk of Object.keys(S.ihumanDrafts)) {
    if (!live.has(wk)) delete S.ihumanDrafts[wk];
  }
  const pruned = pruneDraftStore(draftStore, live);
  let changed = false;
  for (const k of Object.keys(draftStore)) {
    if (!pruned[k]) { delete draftStore[k]; changed = true; }
  }
  if (changed) persistDrafts();
}
// 等待态变化（新一轮/收麦/快照/换视角）的同步入口。输入席本身的显隐与画法
// 归 render（doingHtml 每轮按席位+视角现判，停靠也归它），本函数只管对账
// 草稿；main/panels 的既有调用点原样保留。
export function updateComposer() {
  syncDrafts();
}
// 事件目标 → 就地草稿：段内输入区的控件各带 data-seg，先对席位再取草稿。
function draftOf(target) {
  const host = target.closest ? target.closest('[data-seg]') : null;
  if (!host) return null;
  const seg = host.getAttribute('data-seg');
  let seat = seatForSeg(seg);
  if (!seat) seat = S.waitingSeats.find(x => String(x.seg || '') === seg) || null;   // 席位直画的卡（无段行可对）
  return seat ? (S.ihumanDrafts[seat.wait_key] || null) : null;
}

// ── 寄出帧重发（2026-10-08）────────────────────────────────────────────
// 页面→hub 一跳此前零冗余：帧在 hub 慢活（心跳全城扫描等）后面排队、或连接
// 被静默拆掉时，信不进柜、席位永久卡「已寄出」。现按回执判据重发：发出后
// 按指数退避序列重发同一帧（2s/4s/8s/15s/30s/45s 共 6 次，总窗 ~104s），
// 线没开就等下一拍——重连后 flushBusy() 当场补发（main onopen 调用）。
// 2026-10-20 放宽：旧 2s×5 共 12s 在手机半死链路上几乎必还稿（帧进了浏览器
// 内核缓冲没出门，send() 不报错），用户感知「引擎不收」；退避给链路自愈留
// 时间。重发的安全性由 hub 幂等闸兜底（同 wait_key 在柜未捞的信不叠第二封，
// mailbox.pending_out_by_ref）。到顶仍无回执=响亮解锁还稿可手发。
const SEND_ACK_MS = 2000;
const SEND_BACKOFF = [2000, 4000, 8000, 15000, 30000, 45000];
const SEND_RETRY_MAX = SEND_BACKOFF.length;   // 6 次，总窗约 104s（2026-10-20 放宽，原 2s×5 共 12s）
let sendWatch = null;

const TOUCH = (navigator.maxTouchPoints || 0) > 0 || 'ontouchstart' in window;   // 【双通道 2026-10-21】
const restBase = () => (location.host ? location.protocol + '//' + location.host : 'http://127.0.0.1:8790');
function restAcked(wk) { return !!(S.restAcked && S.restAcked[wk]); }
function restAck(wk) { if (!S.restAcked) S.restAcked = {}; S.restAcked[wk] = Date.now(); }

// 【REST 兜底 2026-10-21 手机下行黑洞案】WS 下行半死时回执/席位帧收不到
// （hub SENT 铁证在案）。HTTP 一问一答每次新连接，不怕长连接黑洞：交卷并发
// 走 /api/human-input（hub 幂等闸同 ref 回 200 不叠信）；回执与 WS 共用
// applyInputResult（_restDone 幂等，先到先得）。触屏设备常开，桌面不走。──
async function restSubmit(seat, draft) {
  try {
    const c = HRC.composeHumanSubmission(draft.text, draft.vars);
    if (c.error) return;
    const t0 = Date.now();
    const r = await fetch(restBase() + '/api/human-input', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ wait_key: seat.wait_key, text: c.text,
                             variables: c.variables, device_id: myDeviceId() }),
      signal: AbortSignal.timeout(8000),
    });
    const out = await r.json().catch(() => null);
    dbgLocal('REST 回执 ← ' + seat.wait_key + ' http=' + r.status +
             ' rtt=' + (Date.now() - t0) + 'ms ' + (out ? ('ok=' + out.ok + (out.consumed ? ' consumed' : '') + (out.dedup ? ' dedup' : '')) : '（坏包）'));
    if (out && (out.ok || out.consumed)) {
      restAck(seat.wait_key);
      applyInputResult({ wait_key: seat.wait_key, ok: true,
                         consumed: !!out.consumed, dedup: !!out.dedup, via: 'rest' });
    } else if (out) {
      applyInputResult({ wait_key: seat.wait_key, ok: false,
                         error: out.error || ('http ' + r.status) });
    }
  } catch (e) {
    dbgLocal('REST 交卷失败 ← ' + seat.wait_key + '：' + (e && e.message ? e.message : e));
  }
}

// REST 席位同步（心跳拍调，main.mjs）：拉快照里的 waiting 与本地对账，差异才动。
export async function restSyncSeats() {
  if (!TOUCH) return;
  try {
    const r = await fetch(restBase() + '/view?view=god', { signal: AbortSignal.timeout(6000) });
    if (!r.ok) return;
    const j = await r.json().catch(() => null);
    if (!j || !Array.isArray(j.waiting)) return;
    const cur = S.waitingSeats.map(x => x.wait_key).join('|');
    const incoming = j.waiting.map(x => x.wait_key).join('|');
    if (cur !== incoming) {
      dbgLocal('REST 席位同步：' + (cur || '∅') + ' → ' + (incoming || '∅'));
      applyWaiting(j.waiting);
    }
  } catch { /* hub 不可达：下一拍再来 */ }
}

function sendFrame(seat, draft) {
  if ((!S.ws || S.ws.readyState !== 1) && !TOUCH) {
    dbgLocal('寄出搁浅（线没开）← ' + seat.wait_key +
             ' readyState=' + (S.ws ? S.ws.readyState : 'null'));   // 【台账 2026-10-20】
    return false;
  }
  if (TOUCH) {
    // 【双通道 2026-10-21】触屏：REST 并发寄一份，hub 幂等闸兜底；WS 活着
    // 只是早到几毫秒（回执幂等先到先得），WS 死了 REST 独扛——两条路到一条即达。
    const wk = seat.wait_key;
    if (!restAcked(wk)) restSubmit(seat, draft);
    if (S.ws && S.ws.readyState === 1) {
      const c = HRC.composeHumanSubmission(draft.text, draft.vars);
      if (!c.error) {
        S.ws.send(JSON.stringify({ ctrl: 'human-input', wait_key: wk,
          text: c.text, variables: c.variables, device_id: myDeviceId() }));
        dbgLocal('寄出(WS+REST) → ' + wk + '（第 ' + (draft._tries + 1) + ' 拍）');
      }
    } else {
      dbgLocal('寄出(REST) → ' + wk + '（WS 线 ' + (S.ws ? S.ws.readyState : 'null') + '）');
    }
    return true;
  }
  const c = HRC.composeHumanSubmission(draft.text, draft.vars);
  if (c.error) return false;
  // 结构化 variables 仍随信走——引擎直取路径不变；text 里是拼好 SET VARIABLE
  // 行的完整发言（显示与文本解析双保险，拼装在公共层）。device_id 随行（刀F）：
  // hub 按「设备的登记 user」对席位主对号，不是席位主人响亮拒收。
  S.ws.send(JSON.stringify({ ctrl: 'human-input', wait_key: seat.wait_key, text: c.text, variables: c.variables, device_id: myDeviceId() }));
  dbgLocal('寄出 → ' + seat.wait_key + '（第 ' + (draft._tries + 1) + ' 次，ws=' + S.ws.readyState + '，t=' + new Date().toISOString().slice(11, 23) + '）');   // 2026-10-20 带时刻
  return true;
}

function ensureSendWatch() {
  if (sendWatch) return;
  sendWatch = setInterval(() => {
    const now = Date.now();
    let pending = false, dirty = false;
    for (const wk of Object.keys(S.ihumanDrafts)) {
      const d = S.ihumanDrafts[wk];
      if (!d.busy) continue;
      pending = true;
      const seat = S.waitingSeats.find(x => x.wait_key === wk);
      if (!seat) continue;                       // 席位已撤：对账清场，不替它发
      const _backoff = SEND_BACKOFF[Math.min(Math.max(d._tries, 1), SEND_BACKOFF.length) - 1] || SEND_ACK_MS;
      if (d._ackAt && now - d._ackAt < _backoff) continue;   // 回执未逾期（按次退避）
      if (d._tries >= SEND_RETRY_MAX) {          // 到顶：响亮还稿（正文保留可手发）
        d.busy = false;
        d._ackAt = 0;
        d.expanded = true;
        d.err = '链路不稳：重发 ' + SEND_RETRY_MAX + ' 次都没等到回执，先还给你。等几秒再点寄出（若刚刷新/重连过，多半一发就到）';
        dirty = true;
        continue;
      }
      if (sendFrame(seat, d)) {
        d._tries += 1;
        d._ackAt = now;
      }
    }
    if (dirty) render();
    if (!pending && sendWatch) { clearInterval(sendWatch); sendWatch = null; }
  }, 1000);
}

// 重连补发（2026-10-20）：main onopen 调用——凡 busy 未收账的稿子当场补发。
// 半死链路上「已寄出」的帧可能根本没出门（浏览器 send() 进内核缓冲即成功，
// 死管道上不报错）；重连=新线+新快照，此刻是唯一可靠的追赶拍，不等巡检拍
// 慢悠悠轮到。与巡检双保险、幂等（hub 闸兜底）；_tries 记账与巡检同款。
export function flushBusy() {
  let n = 0;
  for (const wk of Object.keys(S.ihumanDrafts)) {
    const d = S.ihumanDrafts[wk];
    if (!d.busy || d._tries >= SEND_RETRY_MAX) continue;
    const seat = S.waitingSeats.find(x => x.wait_key === wk);
    if (!seat) continue;                       // 席位已撤：对账清场，不替它发
    if (sendFrame(seat, d)) { d._tries += 1; d._ackAt = Date.now(); n++; }
  }
  if (n) { ensureSendWatch(); dbgLocal('重连补发：' + n + ' 席在途稿已重寄'); }
  return n;
}

function submitHumanText(seat, draft, raw) {
  if (!seat || !draft || draft.busy) return;
  // 拼装判据唯一活在公共层 hub-render-core.composeHumanSubmission（2026-09-29
  // 收编：投影中心/dsh 投影窗/web 人类席三处各写的 SET VARIABLE 拼行与只收
  // 非空口径归一）。全空=静默不寄（召唤条不点开寄不了，这里只兜住展开席）。
  const c = HRC.composeHumanSubmission(raw, draft.vars);
  if (c.error) return;
  draft.busy = true;   // 该席提交锁：已寄出未收账禁双投（doingHtml 翻「已寄出」态）
  draft.err = '';
  draft._tries = 0;
  draft._ackAt = 0;    // 0=还没出门；线开着当场首发，没开就等巡检补发
  if (sendFrame(seat, draft)) { draft._tries = 1; draft._ackAt = Date.now(); }
  ensureSendWatch();
  render();   // 该席立即翻到「已寄出」态
}

// ── 变量赋值浮层（2026-09-24，DSH 投影窗 composer 同款逻辑）：节点声明 out
// 时输入框上方亮赋值钮，确认把非空行收成结构化 variables 随发言寄出。浮层
// 面板由 render 的 doingHtml 画（varPanelHtml），草稿值存该席 draft.vars。──
// 内联席确认（面板随 render 全量重绘，值从该席 draft.vars 收）。
function ihumanVarsConfirm(draft) {
  if (!draft || draft.busy) return;
  const seat = S.waitingSeats.find(x => x.wait_key === draft.wk);
  const vals = {};
  for (const n of Object.keys(draft.vars || {})) {
    const v = String(draft.vars[n] == null ? '' : draft.vars[n]).trim();
    if (v) vals[n] = v;
  }
  if (Object.keys(vals).length === 0) { draft.varsOpen = false; render(); return; }
  submitHumanText(seat, draft, draft.text);
}

// 席位输入区委托：主轨与停靠席两根容器都挂（挂点不随重绘生死；输入席控件只
// 出现在这两处）。
for (const elRoot of [elTl, elDock]) {
elRoot.addEventListener('click', (e) => {
  if (e.target.closest('.ihuman-hint')) {
    const d = draftOf(e.target);
    if (!d || d.busy) return;
    d.expanded = true;
    d._focus = true;   // 重绘后把焦点送进新 textarea
    render();
    return;
  }
  if (e.target.closest('[data-ihvar-toggle]')) {
    const d = draftOf(e.target);
    if (!d || d.busy) return;
    // 坐实（2026-10-11）：点赋值钮=输入席要开着、焦点要留在框里。焦点在按下那
    // 一下就先走了（见按落旗注），万一有哪条路把席误收，这里把它推翻——赋值
    // 这个动作本身就该让输入面原样亮着、列表开出来。
    d.expanded = true;
    d._focus = true;
    d.varsOpen = !d.varsOpen;
    render();
    return;
  }
  if (e.target.closest('.var-confirm')) { ihumanVarsConfirm(draftOf(e.target)); return; }
  if (e.target.closest('.ihuman-send')) ihumanSend(draftOf(e.target));
  if (e.target.closest('[data-claim]')) { ihumanClaim(e.target.closest('[data-claim]')); return; }
});
// ── 认领（2026-10-11 双user 刀E）：把未绑定的等待席认到自己名下 ──────────
// 写演员绑定账（human 型，user_id=登录 user——「人类 Actor 默认就这个 User」）。
// hub 侧受理后补定格 + 现席重标注重播（认领即刻有主，信上 user/席位点亮跟着
// 对）；引擎侧台账 user_id 归属随下一场开演收养（运行时登记制裁决）。
async function ihumanClaim(btn) {
  const seg = btn.getAttribute('data-claim');
  const seat = seatForSeg(seg);
  const uid = myUserId();
  if (!seat || !uid || !seat.actor) return;
  btn.disabled = true;
  try {
    const r = await fetch('/sessions/actor-preference', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ host: 'projection', sid: uid, actor: seat.actor,
                             type: 'human', user_id: uid, device_id: myDeviceId() }),
    });
    const out = await r.json().catch(() => null);
    if (!out || out.ok === false) {
      dbgLocal('认领失败：' + ((out && out.error) || r.status));
      btn.disabled = false;
      return;
    }
    dbgLocal('已认领 ' + seat.actor + '（user=' + uid + '）');
  } catch (err) {
    dbgLocal('认领请求失败：' + err);
    btn.disabled = false;
  }
}
elRoot.addEventListener('input', (e) => {
  const ta = e.target.closest('.ihuman-text');
  if (ta) {
    const d = draftOf(ta);
    if (!d) return;
    d.text = ta.value;   // 草稿进内存：render 重绘后原样接回
    d.err = '';
    if (draftStore[d.wk]) draftStore[d.wk].text = d.text;   // 镜像跟写（抗刷新）
    persistDrafts();
    fitTextarea(ta);     // 单行起步随内容长高（2026-10-02 人类席拍板）
    return;
  }
  const vi = e.target.closest('.var-input');   // 赋值草稿同款进内存（2026-09-24）
  if (vi) {
    const d = draftOf(vi);
    const n = vi.getAttribute('data-varname') || '';
    if (d && n) {
      d.vars[n] = vi.value;
      if (draftStore[d.wk]) draftStore[d.wk].vars = { ...d.vars };   // 镜像跟写
      persistDrafts();
    }
  }
});
// 失焦收起（2026-10-02 用户拍板，Esc 收起退役）：焦点离开输入框就收回召唤行；
// 草稿留在席不丢（收起面亮草稿首行），再点原地回到输入框继续。三种「不算离开」
// 的情形：①这一按落在本席里（赋值钮/寄出钮/赋值输入框/席内任何处）——焦点是
// 被这一按带走的，人还在席里干活（2026-10-11 修「点赋值钮整席折叠」）；②新焦点
// 落在同一段里（键盘 Tab 之类走过场）；③节点被程序拆除（重绘换壳）引发的
// focusout，那不是人点走的，流式重绘不得收起输入席（2026-10-03 用户拍板）。
//
// ①的由来（2026-10-11 真机取证）：焦点在现代浏览器里于 pointerdown 当拍就转移
// ——比 mousedown 早；触屏更是没有 mousedown，失焦帧的 relatedTarget 还是空。
// 于是「按赋值钮想开列表，结果整席折叠、按钮全没」在桌面与触屏同时复现（夹具
// 实证：pointerdown 在钮上、紧接 focusout(TEXTAREA, relatedTarget=null)）。
// relatedTarget 判不出这个情形（它是空的），改用按落旗：记下本席最近一次按落
// 落在谁身上，失焦帧据此判断「这一下是不是按在本席里」。
let lastPressEl = null;   // 本页最近一次 pointerdown 的目标（读一次即销账）
elRoot.addEventListener('pointerdown', (e) => { lastPressEl = e.target; }, true);
elRoot.addEventListener('focusout', (e) => {
  const pressEl = lastPressEl;
  lastPressEl = null;   // 按落旗只豁免紧随它的那一次失焦（下一次失焦重新起算）
  const ta = e.target.closest ? e.target.closest('.ihuman-text') : null;
  if (!ta || !ta.isConnected) return;
  const sec = ta.closest('.section');
  if (pressEl && pressEl.closest && pressEl.closest('.who-tools, .varpanel') && sec && sec.contains(pressEl)) return;
  const rt = e.relatedTarget;
  if (rt && rt.closest && rt.closest('.section')) return;
  const d = draftOf(ta);
  if (!d || !d.expanded) return;
  d.expanded = false;
  render();
});
// 名字行工具钮（寄出/变量赋值）的 mousedown 不抢焦点：Safari 点按钮不聚焦、
// relatedTarget 落空，会被上面的失焦收起抢先拆台（按钮还没点到就被重绘拆掉）。
// 压掉 mousedown 默认行为=焦点留在输入框，click 照常到达。桌面层保险——真正的
// 通用判据是按落旗（触屏与 pointer 系浏览器全靠它）。
elRoot.addEventListener('mousedown', (e) => {
  if (e.target.closest && e.target.closest('.who-tools')) e.preventDefault();
});
elRoot.addEventListener('keydown', (e) => {
  const vi = e.target.closest('.var-input');
  if (vi && e.key === 'Escape') {   // Esc 只收赋值浮层，不惊动整个输入席
    e.preventDefault();
    e.stopPropagation();
    const d = draftOf(vi);
    if (d) { d.varsOpen = false; render(); }
    return;
  }
  const ta = e.target.closest('.ihuman-text');
  if (!ta) return;
  if (e.isComposing || e.keyCode === 229) return;   // 中文 IME：选词回车不算寄出
  // Enter/Shift+Enter 都不拦——textarea 默认行为就是换行；只有 Ctrl+Enter 寄出
  // （2026-10-05 用户拍板）。手机没有 Ctrl，虚拟键盘回车（长短按=同一颗 Enter）
  // 一律换行，发送只认页面上的寄出钮。
  if (e.key === 'Enter' && e.ctrlKey) { e.preventDefault(); ihumanSend(draftOf(ta)); return; }
  // Esc 收起退役（2026-10-02 用户拍板）：失焦即收，Esc 不再管输入席。
});
}
function ihumanSend(draft) {
  if (!draft || draft.busy) return;
  const seat = S.waitingSeats.find(x => x.wait_key === draft.wk);
  submitHumanText(seat, draft, draft.text);
}

// ── WS 分派入口（分派器只转调，逻辑住这里）────────────────────────────
// 人类等待态（席位清单整发：SET 增改/收麦删/清场空表，hub 每拍推全量）。
export function applyWaiting(list) {
  S.waitingSeats = Array.isArray(list) ? list : [];
  // 【台账 2026-10-20】waiting 帧到达即留痕：hub 推没推、页面收没收，
  // 与 hub 侧 waiting-frame 行对时序（没这行=帧没到页面）。
  dbgLocal('等待席位 ← n=' + S.waitingSeats.length +
           (S.waitingSeats.length ? '：' + S.waitingSeats.map(x => x.wait_key).join(', ')
            : '（空表=收麦/清场）'));
  updateComposer(); return;
}
// 交卷回执（按 wait_key 落回原席）：受理=该席草稿功成身退、保持禁用等
// human_done 收麦；拒绝=解锁就地报错可重试。
export function applyInputResult(j) {
  const d = j && j.wait_key ? S.ihumanDrafts[String(j.wait_key)] : null;
  const _rtt = (d && d._ackAt) ? (Date.now() - d._ackAt) : -1;   // 2026-10-20 寄出→回执毫秒（-1=无账可对）
  dbgLocal('回执 ← ' + (j && j.wait_key) + (j && j.via === 'rest' ? '(REST)' : '(WS)') + ' ok=' + (j && j.ok) + ' rtt=' + _rtt + 'ms' + (j && j.consumed ? ' [consumed已收账]' : '') + (j && j.error ? (' ' + j.error) : '') + (d ? '' : '（无对应草稿席！）'));   // 2026-10-20 带耗时
  if (!d) return;
  if (d._restDone) { dbgLocal('回执迟到/重复（双通道先到先得），忽略'); return; }   // 已收过账：另一通道的迟到回执（含失败）一律静默，不许在已清的席上盖幽灵错
  if (j.ok) d._restDone = true;
  d._ackAt = 0;   // 回执到了（受理/拒绝都算）：重发巡检对这席收工
  d._tries = 0;
  if (j.ok) {
    if (j.consumed) { d.err = '已收账（迟到回执补到：内容早已上墙，这条重发没白点）'; } else { d.err = ''; }   // consumed 报喜；普通受理清掉可能先到的失败残字（迟到失败回执不许在已清席上挂幽灵错）
    d.text = '';   // 已受理：就地草稿与赋值浮层功成身退（失败才保留重试）
    d.varsOpen = false;
    d.vars = {};
    if (draftStore[d.wk]) {   // 镜像同清：已受理的半截话不该在刷新后还魂
      draftStore[d.wk].text = '';
      draftStore[d.wk].vars = {};
      persistDrafts();
    }
  } else {
    d.busy = false;   // 解锁可重试
    const _e = String(j.error || '未知');
    d.err = _e.indexOf('mismatch') >= 0
      ? '席位已关闭（引擎等太久已放行或剧情已推进）——这条没能送进去，文字已保留；新席位出现时会自动搬回'
      : '寄出失败：' + _e + '（可重试）';
    d.expanded = true;
  }
  render();
}
