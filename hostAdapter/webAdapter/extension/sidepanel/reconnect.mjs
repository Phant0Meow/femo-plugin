/**
 * reconnect.mjs — 状态点点击=手动重连（灵魂/演员两个席位页共吃一份）。
 *
 * 2026-10-10 演员页落地时自 seats.mjs 抽出：两页各有自己的席位容器，但圆点
 * 重连这条流程（当场探活+补注入绕过限流、结果 toast、喊总装刷新）一模一样——
 * 同样的流程写两份就必然漂移，收成这一份，两页各绑各的容器。
 */

import { bg, requestRefresh } from './conn.mjs';

/** 把「点状态点=重连」挂到某个席位容器上：容器内任何 [data-act=reconnect]
 *  被点就当场探一轮并回最新账。灰点（离线）是主用例；在线/运行中的点强探
 *  也无害（结果只是刷新账本）。 */
export function bindDotReconnect(container, toast) {
  container.addEventListener('click', async ev => {
    const dot = ev.target.closest('[data-act="reconnect"]');
    if (!dot) return;
    dot.style.pointerEvents = 'none';
    toast('重连中：正在重新探活所有会话页…');
    const r = await bg({ type: 'web-reconnect' }).catch(e => ({ ok: false, error: String(e) }));
    if (r?.ok) {
      const all = r.seats ?? [];
      const online = all.filter(x => x.online).length;
      const dormant = all.filter(x => x.present && !x.online).length;
      const total = all.length;
      toast(`重连完成：${online}/${total} 席在线${dormant ? `（另有 ${dormant} 席休眠——网页开着，轮到发言自动唤醒）` : ''}${online + dormant < total ? '——仍没开网页的席位请把对应会话页打开' : ''}`);
    } else {
      toast(`重连失败：${r?.error ?? '?'}`, true);
    }
    dot.style.pointerEvents = '';
    requestRefresh();
  });
}
