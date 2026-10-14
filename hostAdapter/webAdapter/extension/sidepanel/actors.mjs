/**
 * actors.mjs — 演员席位卡（「演员」标签页，2026-10-10 自 seats.mjs 复制而来）。
 *
 * 呈现口径与灵魂页同款（2026-09-26 用户拍板）：当前会话永远置顶（无论绑没绑），
 * 其余只显已绑的——没绑的过路会话不占版面。状态判断/重画护栏走 shared 判断层，
 * 点状态点重连两页共吃 reconnect.mjs，本文件只管画法与交互。
 *
 * 与灵魂页的差别：①文案「灵魂」一律「演员」；②绑定的账本是演员绑定账
 * （actor↔会话/人类，正身住 hub actor-preferences.json，公共层 actor-core），
 * 键=@actor 全名照抄（@ 是名字的一部分，语法文档铁律）；本宿主 AI 会话绑定
 * 一律 type='ai'（服务端 /seats/actor-bind 定）。绑定前校验「带 @」+ 服务端
 * 校验「在已挂载剧本的演员表里」（绑不存在=报错拦下；少绑的 warning 走
 * 运行前点名，不在这拦——用户拍板「以 femo 脚本为先」）。human 绑定与
 * user id 是别的入口的事，本页暂不涉及。
 */

import { $, escapeHtml, shortId, createToast } from '../../shared/dom.mjs';
import { createRepaintGuard } from '../../shared/guard.mjs';
import { seatState, actorBindRefusal } from '../../shared/seats-core.mjs';
import { bg, requestRefresh } from './conn.mjs';
import { bindDotReconnect } from './reconnect.mjs';

const seatsEl = $('#actorSeats');
const toast = createToast($('#toast'));
const guard = createRepaintGuard();

const EMPTY_SEATS_SVG = `<svg viewBox="0 0 24 24" fill="none"><rect x="2" y="4" width="20" height="13" rx="2.5" stroke="currentColor" stroke-width="1.5"/><path d="M8 21h8M12 17v4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>`;

/** 席位重画护栏（shared 判断层）：数据没变不重画；正在输入演员名时不重画。 */
export function renderActorSeats(seats, activeSessionId) {
  const active = String(activeSessionId ?? '');
  // 筛选/排序判据与灵魂页同刻，账键换成演员（actor=@全名，演员绑定账喂入）。
  const shown = seats.filter(x => x.sessionId === active || x.actor)
    .sort((a, b) => (b.sessionId === active) - (a.sessionId === active)); // 当前会话排最前，其余保序
  const sig = JSON.stringify([shown, active]);
  if (guard.skip(sig, seatsEl)) return;
  if (!shown.length) {
    // 文案分情况：有会话但都被过滤（=当前会话未绑定）和真没会话，对人话术不同。
    seatsEl.innerHTML = `<div class="empty">${EMPTY_SEATS_SVG}<br>${seats.length ? '当前会话还没绑定演员——先挂载FEMO脚本，再在下面输入演员名（带 @）绑定。' : '你还没有打开会话！<br>请打开任意会话。<br>打开会话指的是点进你和AI的任意历史会话，或者你新建一个会话也行<br>——但是必须有至少一条对话记录显示在屏幕上。'}</div>`;
    return;
  }
  seatsEl.innerHTML = '';
  for (const s of shown) {
    const div = document.createElement('div');
    div.className = 'seat' + (s.busy ? ' running' : '');
    const dormant = s.present && !s.online; // 页开着但被冻结（2026-10-01 按需唤醒）
    const dotCls = s.busy ? 'dot busy' : (s.online ? 'dot on' : (dormant ? 'dot dormant' : 'dot'));
    const dotTip = s.busy ? '运行中——点击也可强制重探'
      : (s.online ? '在线——点击强制重探'
        : (dormant ? '休眠中（网页开着，被浏览器冻结）——轮到它发言会自动唤醒；点击立即重连'
          : '网页未打开——点击立即重连（重新探活并补注入）'));
    const curBadge = s.sessionId === active ? '<span class="badge main">当前</span>' : '';
    const st = seatState(s);
    const state = `<span class="state-${st.key}">${st.label}</span>`;
    const pending = s.pending ? `<span class="chip">队列 ${s.pending}</span>` : '';
    const actorChip = s.actor
      ? `<span class="chip soul" title="${escapeHtml(s.actor)}">${escapeHtml(s.actor)}</span>`
      : '<span class="chip">未绑定</span>';
    div.innerHTML = `
      <div class="seat-top"><span class="${dotCls}" data-act="reconnect" title="${dotTip}"></span>${curBadge}<span class="seat-title">${escapeHtml(s.title || '(无标题会话)')}</span></div>
      <div class="seat-meta">
        ${s.siteLabel ? `<span class="chip" title="${escapeHtml(s.site ?? '')}">${escapeHtml(s.siteLabel)}</span>` : ''}
        <span class="chip">${escapeHtml(s.sidShort ?? shortId(s.sessionId))}</span>
        ${state}${pending}
        <span>演员 ${actorChip}</span>
      </div>
      <div class="seat-actions">
        <input type="text" placeholder="演员名（带 @，如 @玩家1）" value="${escapeHtml(s.actor ?? '')}" data-sid="${s.sessionId}" class="soul-input" />
        <button data-act="bind" data-sid="${s.sessionId}">绑定</button>
        <button data-act="unbind" data-sid="${s.sessionId}">解绑</button>
      </div>`;
    seatsEl.appendChild(div);
  }
}

// ── 状态点点击=手动重连（流程住 reconnect.mjs，与灵魂页共吃一份）──
bindDotReconnect(seatsEl, toast);

seatsEl.addEventListener('click', async ev => {
  const btn = ev.target.closest('button');
  if (!btn) return;
  btn.blur(); // 动作后焦点交还：防「焦点在按钮上」把重画护栏挡死（实测坑）
  const sid = btn.dataset.sid;
  const act = btn.dataset.act;
  if (act === 'bind') {
    const input = seatsEl.querySelector(`.soul-input[data-sid="${sid}"]`);
    const actor = input?.value?.trim();
    // 绑定前拦截（shared 判断层）：空名/不带 @ 都拦下（@ 是名字的一部分）。
    const refuse = actorBindRefusal(actor);
    if (refuse) { toast(refuse, true); return; }
    const r = await bg({ type: 'web-action', path: '/seats/actor-bind', body: { sessionId: sid, actor } });
    if (!r?.ok || r.result?.ok === false) toast(`绑定失败：${r?.result?.error ?? r?.error ?? '?'}`, true);
    else toast(`已绑定演员 ${actor}`);
  }
  if (act === 'unbind') {
    const r = await bg({ type: 'web-action', path: '/seats/actor-bind', body: { sessionId: sid, actor: '' } });
    if (!r?.ok || r.result?.ok === false) toast(`解绑失败：${r?.result?.error ?? r?.error ?? '?'}`, true);
    else toast('已解绑');
  }
  requestRefresh();
});
