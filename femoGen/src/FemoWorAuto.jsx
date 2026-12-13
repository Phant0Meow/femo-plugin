// ═══════════════════════════════════════════════════════════════
// ═══ FemoWorAuto.jsx ═══
// ═══════════════════════════════════════════════════════════════


import React, { useState, useEffect, useRef, useCallback, useMemo, forwardRef, useImperativeHandle } from 'react';
import {
  ErrorBoundary, FontStyle, SINK_ONLY,
  nid, eid, mid, SPW, SPH,
  getNodeSize, getSmartPorts, smartBezier,
  computeEdgeGeometry,
  findBackEdges, findAllCycleEdges, inp, btnS, Field,
  PR, makeDefaultNodes, applyForLinkage,
  SNAP_PX, snapAndLink,
  // 已注释死导入（观察期 2026-09-26 死代码排查，全仓零引用）：TYPES, ti, SPECIAL_COLORS,
  // NW, NH, MW, MH, PSW, PSH, PortCircle, btnP, getControlPoints, bezierMidpoint, getAllNames
} from './common';
import { parseFEMO } from './femoParser';
import { warningsFromThrowable } from './femoDiagnostics';
import { buildFEMO } from './femoGenerator';
import { parsedToGraph } from './graphBuilder';
import { ActionNodeView, PositionNodeView, SpecialNodeView, ForOutNodeView, ParOutNodeView, SnapGuides } from './canvasNodes';
import { LibPanel } from './libPanel';
import { ProjPanel } from './projectPanel';
import { ActionModal } from './actionModal';
import { SoulModal } from './soulModal';
import { FemoFileList } from './femoFileList';
import { FemoDirBrowse } from './femoDirBrowse';
import { FemoSaveReminder } from './femoSaveReminder';
import { BubbleOverlay } from './bubbleOverlay';
import { DebugPanel } from './debugPanel';
import { installFemoLogCapture, subscribeFemoLog, femoLogTail, clearFemoLog } from './femoLog';
import { FemoPreview } from './femoPreview';
import { MobileLayout, useMobile } from './mobileView';
import { FEMO_THEMES } from './themes';
import { FaPalette, FaUserPlus, FaTerminal, FaPlay, FaStop, FaForward, FaFolderOpen, FaFloppyDisk, FaSpinner } from './faIcons';
// 【画布直连引擎·刀2（2026-10-05）】引擎直连客户端（公共层浏览器版）、观演
// 镜像（纯计算件）与观演视图组件——画布成为常驻引擎一等客户端的三件套。
import { createEngineClient, discoverEngine, pickFollowJob, pickJob, sameScriptText } from '../../femo2host/femoGenConnector/engine-client.mjs';
import { createWatchState, applyWatchEvent } from './watchMirror';
import { WatchView, ViewSwitcher, buildWatchGraph, STATUS_COLOR, STATUS_TEXT } from './engineWatch';
import { createPortal } from 'react-dom';

// 前端日志采集（2026-09-11）：模块加载即装钩子——femoGen 两种入口（插件内嵌经
// editor-page 引入本模块 / 独立 vite 经 main.jsx）都会走到这里，等于"页面一加载
// 就开始收"，启动阶段的 log 也不会漏。收来的行进调试面板『FEMOGen』页。
installFemoLogCapture();

// ═══ 工具栏芯片（2026-09-11 统一重造）═══
// 桌面右上角（运行控制 + 文件读写）一组成员的唯一施工图：同一高度/内边距/圆角/
// 字号/图标尺寸 + 短文案，**每枚都带 FA 图标**，只靠色调分语义——
//   绿=从头跑 / 红=暂停 / 琥珀=续跑 / 中性=文件读写（导入·导出）。
//   三个运行控制语义色（success/danger/warning）一律实心彩底 + on-accent 白字
//   （2026-09-21：warning 原为浅底描边幽灵款，与实心的运行/暂停同排不同款——
//   归一；neutral 浅底描边只留给文件读写族）。
// 配方与底部三键（.femo-setting-btn 家族）同源：minHeight 30 芯片家族高度、
// gap 6、FA 图标 size 12、按压回缩反馈（hover 规则会被内联底色盖掉，同底部三键）。
// 与手机端 32×32 图标芯片同族（同图标、同语义色），桌面端多带文字标签。
const TOOL_CHIP_TONES = {
  // 底色走 --femo-btn-* 按钮专用口（2026-09-21）：浅色=主语义色原值；
  // 深色主题下由 themes.js 覆盖为「更深更灰」版（主语义色留给状态点/文字保持亮）。
  // 字色走 --femo-btn-fg-* 专用口（2026-09-28）：默认同 on-accent；
  // 按钮底改中性深芯片的主题（web）覆盖为亮字——实心彩底主题零变化。
  success: { bg: 'var(--femo-btn-success)', fg: 'var(--femo-btn-fg-success)', border: 'var(--femo-btn-success)' },
  // danger/warning 边框走带回退的专用口：主题给 --femo-btn-*-border 就用（翡翠=绿描边），
  // 没给回退同底色 token（DSH 深/浅=边框同色无描边观感，零变化）
  danger: { bg: 'var(--femo-btn-danger)', fg: 'var(--femo-btn-fg-danger)', border: 'var(--femo-btn-danger-border, var(--femo-btn-danger))' },
  warning: { bg: 'var(--femo-btn-warning)', fg: 'var(--femo-btn-fg-warning)', border: 'var(--femo-btn-warning-border, var(--femo-btn-warning))' },
  neutral: { bg: 'var(--femo-surface)', fg: 'var(--femo-text-2)', border: 'var(--femo-border-strong)' },
};
function ToolChip({ icon: Icon, children, onClick, tone = 'neutral', title, disabled = false }) {
  const t = TOOL_CHIP_TONES[tone] || TOOL_CHIP_TONES.neutral;
  return (
    <button
      onClick={disabled ? undefined : onClick}
      disabled={disabled}
      title={title}
      className="femo-setting-btn"
      style={{
        display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6,
        height: 30, boxSizing: 'border-box',
        padding: '0 12px',
        borderRadius: 'var(--femo-radius-md)',
        border: `var(--femo-border-w-strong) solid ${t.border}`,
        background: t.bg,
        color: t.fg,
        fontSize: 11.5, fontWeight: 600,
        fontFamily: 'var(--femo-font-sans)',
        cursor: disabled ? 'wait' : 'pointer',
        opacity: disabled ? 0.55 : 1,
        whiteSpace: 'nowrap',
        transition: 'filter 0.12s, opacity 0.12s',
      }}
    >
      {Icon ? <Icon size={12} style={{ flexShrink: 0 }} /> : null}
      <span>{children}</span>
    </button>
  );
}

// ═══ 金线流光 v9（2026-08-24 彗星形态修正：强光在前、尾巴向后渐去）═══
// v8（round35 多层 dash 回撤）构造不变：流光=同一条路径的描边，六层长度递增(16→76px)、
// 透明度递减(1→0.04)、层叠圆帽抹平台阶。仅修正相位对齐方向——
// v8 负 delay 让长层【超前】(len-16)/2px → 亮核在后、淡尾伸向前方，与行进方向相反（猫猫报告）；
// v9 改为长层【滞后】len-16px（前端对齐）→ 亮核在前如彗头，尾巴向后渐淡。
// 滞后用相位环回表达（滞后 D ≡ 超前 288-D，cycle 均 288、速度 90px/s=femoEdgeSweep 288px/3.2s，
// 仍写负 delay 避免正 delay 的首帧空窗）：delay_i = -(288-(len_i-16))/90 s。
// 主题门控=.femo-edge-comet-layer CSS 不变（默认 opacity:0，dsh-dark/dsh 点亮）；语义边（红/琥珀）不调用本组件。
const SHIMMER_LAYERS = [
  { len: 16, op: 1,    delay: 0 },
  { len: 28, op: 0.5,  delay: -3.0667 },
  { len: 40, op: 0.28, delay: -2.9333 },
  { len: 52, op: 0.16, delay: -2.8 },
  { len: 64, op: 0.08, delay: -2.6667 },
  { len: 76, op: 0.04, delay: -2.5333 },
];
function EdgeShimmer({ d, w }) {
  return (
    <g className="femo-edge-comet" style={{ pointerEvents: 'none' }}>
      {SHIMMER_LAYERS.map((L, i) => (
        <path
          key={i}
          d={d}
          fill="none"
          stroke="var(--femo-edge-sheen)"
          strokeLinecap="round"
          strokeOpacity={L.op}
          strokeWidth={w || 1}
          className="femo-edge-comet-layer"
          style={{ strokeDasharray: `${L.len} ${288 - L.len}`, animationDelay: `${L.delay}s` }}
        />
      ))}
    </g>
  );
}

// ═══ MAIN APP ═══
// ── 后端地址工具函数 ──
function getBackendHost() {
  try { return sessionStorage.getItem('femo_backend_host') || localStorage.getItem('femo_backend_host') || 'http://localhost'; } catch { return 'http://localhost'; }
}
function getBackendPort() {
  try { return sessionStorage.getItem('femo_backend_port') || '8000'; } catch { return '8000'; }
}
function getBackendBaseUrl() {
  const host = getBackendHost().replace(/\/+$/, '');
  const port = getBackendPort();
  return `${host}:${port}`;
}

// ── 独立模式的文件面调用约定（2026-09-30）──
// 与 /api/run 同一姿势：fetch 对非 2xx 不抛错，错误无人看就被静默吞——统一
// 翻成 throw（!ok、ok:false、error 三种失败形状都接住）。插件模式不走这里，
// 导入导出归宿主回调（editor-page 的五回调）。
async function apiPost(pathname, body) {
  const resp = await fetch(getBackendBaseUrl() + pathname, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body ?? {}),
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok || data.ok === false || data.error) throw new Error(data.error || `HTTP ${resp.status}`);
  return data;
}

// ── 零 token 调试干跑（2026-09-08）：DebugLogBus 记录 → 调试窗一行文本 ──
// Print 效果的格式化层：每条结构化记录渲染成一条可读流水；返回 null 的
// kind 不上屏（edge 高频噪音、flow_outcome 与 run_end 重复、正常收尾哨兵）。
function debugRecToLine(rec) {
  switch (rec.kind) {
    case 'run_start':
      return { level: 'info', kind: '调试', text: `▶ 第 ${rec.run ?? '-'} 轮干跑开始：${rec.script || '（未命名）'}${rec.module ? `（module ${rec.module}）` : ''}（seed=${rec.seed ?? '-'}）` };
    case 'node_start':
      return { level: 'info', kind: '调试', text: `→ ${rec.node}${rec.node_type ? `（${rec.node_type}）` : ''}` };
    case 'action_outs': {
      const exprs = (rec.exprs || []).join('，');
      if (!exprs) return null;
      return rec.node_type === 'func'
        ? { level: 'info', kind: '调试', text: `🔧 ${rec.node} 写回：${exprs}` }
        : { level: 'info', kind: '调试', text: `📝 ${rec.node} 赋值：${exprs}` };
    }
    case 'func_result': {
      const out = rec.output === null || rec.output === undefined ? ''
        : typeof rec.output === 'object' ? JSON.stringify(rec.output) : String(rec.output);
      if (!out) return null;
      let ins = '';
      try {
        const keys = Object.keys(rec.func_input || {});
        if (keys.length > 0) ins = `（入参 ${keys.map((k) => `${k}=${JSON.stringify(rec.func_input[k])}`).join('，')}）`;
      } catch { /* 入参渲染失败不拦结果行 */ }
      return { level: 'info', kind: '调试', text: `🔧 ${rec.node} 函数返回：${out.slice(0, 300)}${ins}` };
    }
    case 'assign':
      return { level: 'info', kind: '调试', text: `${rec.node}  ${rec.var}: ${rec.old} → ${rec.new}` };
    case 'ai_reply': {
      const entries = Object.entries(rec.values || {});
      if (entries.length === 0) return null;
      return { level: 'info', kind: '调试', text: `🤖 ${rec.node} 合成赋值：${entries.map(([k, v]) => `${k}=${v?.value}（${v?.source}）`).join('，')}` };
    }
    case 'human_input': {
      const parts = Object.entries(rec.variables || {}).map(([k, v]) => `${k}=${v}`);
      if (parts.length === 0) return null;
      return { level: 'info', kind: '调试', text: `👤 ${rec.node} 合成输入：${parts.join('，')}` };
    }
    case 'retry':
      return { level: 'warn', kind: '调试', text: `🔁 ${rec.node} 重试换值：${String(rec.feedback || '').slice(0, 160)}` };
    case 'silence':
      return { level: 'warn', kind: '调试', text: `🎲 ${rec.node} 概率沉默（不赋值 ${rec.var}）` };
    case 'flaky':
      return { level: 'warn', kind: '调试', text: `💥 ${rec.node} 注入无效赋值（测重试链路）` };
    case 'warning':
      return { level: 'warn', kind: '调试', text: `⚠ ${rec.msg || ''}` };
    case 'flow_outcome':
      return null;   // run_end 已带结局，不重复
    case 'run_end':
      return {
        // max_steps=跑满步数预算未停——可能是无限循环/持续循环型，非错误
        // （2026-09-12 口径）：warn 级不上红，模块单测里这是常见预期结局。
        level: rec.outcome === 'completed' ? 'info'
          : rec.outcome === 'max_steps' ? 'warn' : 'error',
        kind: '调试',
        text: `■ 第 ${rec.run ?? '-'} 轮结束：${rec.outcome}`
          + `${rec.outcome === 'max_steps' ? '（可能是无限循环，非错误）' : ''}`
          + `${rec.error ? ` — ${String(rec.error).slice(0, 200)}` : ''}（${rec.elapsed ?? '?'}s）`,
      };
    case 'debug_done':
      return null;   // 退出码语义=「是否全部轮 completed」，run_end 已如实呈现；
                     // 真崩溃（无任何 run_end）由 handleDebugRun 流内补报
    case 'debug_error':
      return { level: 'error', kind: '调试', text: String(rec.error || '') };
    default:
      return null;
  }
}

// 结构签名：只取拓扑相关字段做比较，忽略坐标 (x/y) 与瞬时态 (selected/dragging)——
// 用于判定「图是否被结构性修改」；拖动节点只改坐标不算修改。
function structuralSignature(nodes, edges, actions) {
  const ns = (nodes || []).map((n) => {
    const c = { ...n };
    delete c.x; delete c.y; delete c.selected; delete c.dragging; delete c.width; delete c.height;
    return JSON.stringify(c);
  }).sort();
  const es = (edges || []).map((e) => {
    const c = { ...e };
    delete c.selected; delete c.dragging;
    return JSON.stringify(c);
  }).sort();
  // 动作内容（prompt/showprompt 等，住 actionStore）也是图数据的一半：
  // 内联编辑/编辑弹窗改了文本而结构没动，run 守卫同样要能看见（2026-09-30）
  const as = (actions || []).map((a) => JSON.stringify(a)).sort();
  return JSON.stringify({ ns, es, as });
}

// ── SSE 事件 → 调试窗口日志条目摘要（模块级纯函数）──
// 级别：error=FEMO脚本/引擎报错；warn=重试、警告等值得知情；info=常规运行信息。
// 返回单条 { level, text }、多条数组（compile_warnings 逐条一条目），
// 或 null（内部同步信号不喂日志，见尾部 skip 名单）。
function summarizeDebugEvent(type, data) {
  const d = data || {};
  const node = d.node_name ? `[${d.node_name}] ` : '';
  switch (type) {
    case 'flow_start':        return { level: 'info',  text: `${node}FEMO脚本开始运行` };
    case 'flow_done':         return { level: 'info',  text: 'FEMO 运行完成' };
    case 'flow_paused':      return { level: 'info',  text: 'FEMO 已暂停' };
    case 'flow_error':        return { level: 'error', text: `${node}${d.error || '未知错误'}` };
    case 'notify_author': {
      // 后端字段=severity（'fatal' | 'agent_error' | 'agent_giveup' | 'warning'）。
      // 旧代码读 d.level 永远落不中 → 作者通知（含真错误）全被降级 info，
      // 错误红标从不亮（2026-09-07 修正；d.level 留作兼容兜底）。
      const sev = d.severity || d.level;
      const lv = (sev === 'fatal' || sev === 'agent_error' || sev === 'agent_giveup') ? 'error'
        : (sev === 'warning' || sev === 'warn') ? 'warn' : 'info';
      return { level: lv, text: `${node}${d.message || '（作者通知）'}` };
    }
    case 'compile_warnings': {
      // 宿主在 job_start/job_resume 回执后广播的编译期警告（warning 桶）——
      // 编译放行了但作者应当知情，逐条一条目。
      const ws = Array.isArray(d.warnings) ? d.warnings : [];
      if (ws.length === 0) return null;
      return ws.map((w) => ({
        level: 'warn',
        text: `编译警告${w?.where ? `（${w.where}）` : ''}：${w?.message ?? ''}`,
      }));
    }
    case 'ai_retry':
      return {
        level: 'warn',
        text: `${node}AI 输出未过校验，第 ${d.attempt ?? '?'} 次重试：${
          Array.isArray(d.errors) ? d.errors.join('; ') : (d.errors || '')}`,
      };
    case 'bridge_run_ended':
      return d?.ok === false
        ? { level: 'error', text: '整场运行异常终止（ok=false）' }
        : { level: 'info',  text: '整场运行终止' };
    case 'node_start':        return { level: 'info',  text: `${node}节点开始` };
    case 'ai_done':           return { level: 'info',  text: `${node}AI 回答完成` };
    case 'human_wait':        return { level: 'info',  text: `${node}等待人类输入` };
    case 'human_done':        return { level: 'info',  text: `${node}人类输入已提交` };
    case 'node_retry':        return { level: 'warn',  text: `${node}${d.message || d.error || '节点重试'}` };
    case 'context_ready':     return { level: 'info',  text: `${node}上下文就绪` };
    case 'func_result':       return { level: 'info',  text: `${node}@func 返回` };
    case 'assign_result': {
      // 赋值完成条目带 out 变量最终值（引擎 assign_result.output = {变量: 赋值后值}）——
      // 值截断防长字符串刷屏；output 缺失（旧引擎帧）回落原文案。
      const outs = (d.output && typeof d.output === 'object' && !Array.isArray(d.output))
        ? Object.entries(d.output) : [];
      const fmtVal = (v) => (typeof v === 'string' ? v : JSON.stringify(v));
      const tail = outs.length > 0
        ? `：${outs.map(([k, v]) => `${k} = ${String(fmtVal(v)).slice(0, 120)}`).join('；')}`
        : '';
      return { level: 'info', text: `${node}赋值完成${tail}` };
    }
    case 'notice_done':       return { level: 'info',  text: `${node}公告已注入` };
    case 'module_enter':      return { level: 'info',  text: `进入模块 ${d.module_name || '?'}` };
    case 'module_exit':       return { level: 'info',  text: `退出模块 ${d.module_name || '?'}` };
    case 'run_state':         return { level: d.state === 'failed' ? 'warn' : 'info', text: `运行状态 → ${d.state || '?'}` };
    case 'done':              return { level: 'info',  text: 'SSE 流结束' };
    // 引擎内部信号/状态同步帧：高频且无叙事价值，喂进日志只会刷屏淹没报错
    // （checkpoint 每节点一帧全量变量世界、projection_state 每次状态变化、
    // node_settled 停靠经纪人信号、script_changed 存稿同步）——不喂。
    // 2026-09-24 追加两处画布假 warn 源（用户点名「到底是标错了还是真错误」
    // ——是标错了）：ai_request 料包自 mailbox 化后走宿主 mailbox-push 单通
    // 道、事件只剩记账价值；femo_actor_usage=宿主角色占用圆环的旁路帧。
    // 画布对两者零消费者，喂日志也只是 JSON 刷屏——一并静音。
    case 'checkpoint':
    case 'node_settled':
    case 'projection_state':
    case 'script_changed':
    case 'ai_request':
    case 'femo_actor_usage':
      return null;
    default:
      return {
        level: 'info',
        text: node + (d.error || d.message || JSON.stringify(d).slice(0, 200)),
      };
  }
}

// 【追平帧判定（2026-09-11 v9）】两种"历史帧"标记同等对待：
//  - evt.replay：宿主 /femo-plugin/events 新连接重放环帧（信封顶层标记）；
//  - evt._replayed：画布尚未恢复时前端自己缓冲的补放帧。
// 追平帧只恢复状态（节点/断点/运行态），**绝不弹浮层**——浮层只由"此刻的
// 活事件"或 /session-state 权威快照触发。
const isCatchUpFrame = (evt) => evt?._replayed === true || evt?.replay === true;

// 引擎 checkpoint（{task_id: label}）→ 前端要高的那个节点的 label：
// 主流程 task 优先（__main__），否则任一分支（与 editor-page 的断点高亮同口径）。
const mainCheckpointLabel = (checkpoint) => {
  if (!checkpoint || typeof checkpoint !== 'object') return null;
  const main = checkpoint['__main__'];
  if (typeof main === 'string' && main.length > 0) return main;
  const first = Object.values(checkpoint)[0];
  return typeof first === 'string' && first.length > 0 ? first : null;
};

/**
 * 焦点是否落在「人在打字」的地方（输入框 / 选择器 / 任何 contenteditable 宿主）。
 *
 * 为什么必须有它（2026-12-13 用户报障）：dsh 0.2.x 的聊天输入框是 Lexical 的
 * contenteditable `<div>`（app.asar 里 ComposerContentEditable 的写法：tagName=DIV、
 * role="textbox"、data-composer-input），不再是 textarea。旧判据只比
 * `tagName !== 'INPUT' && tagName !== 'TEXTAREA'`，遇到它一律当成「不在输入」，
 * 于是画布的空格平移把聊天输入框里的空格 preventDefault 吃掉了——用户一个空格
 * 都打不出来。宿主往 contenteditable 迁移是趋势，所以判据按「这里能不能打字」
 * 写，不按标签名单写，才不会被子控件形态再咬一次。
 */
function isEditableTarget(target) {
  if (!(target instanceof Element)) return false;
  if (target.isContentEditable) return true;
  return target.closest(
    'input, textarea, select, [contenteditable=""], [contenteditable="true"], [contenteditable="plaintext-only"], [role="textbox"], [role="combobox"]',
  ) !== null;
}

/**
 * 画布此刻是不是可见的当前视图。
 *
 * dsh 侧编辑器页是 body 级常驻隐藏容器（tab 切走也不卸载，见
 * hostAdapter/dshAdapter/client/client-ui/editor-page.tsx 头注），所以
 * 「组件还挂着」不等于「画布在用户眼前」。隐藏的画布不许吃全局按键：否则用户在
 * 聊天页按空格/退格，会被一张看不见的画布抢走。visibility 会沿祖先继承，
 * 量本元素的计算值即可覆盖「包在隐藏容器里」的形态。
 */
function isCanvasVisible(el) {
  if (el === null || el === undefined || !el.isConnected) return false;
  return getComputedStyle(el).visibility !== 'hidden';
}

const FEMOEditor = forwardRef(function FEMOEditor({ plugin = false, onRun, onPause, initialScript, initialCheckpoint, initialRunning = false, sessionStateLoaded = false, onExport, onImport, onListFemoFiles, onPickFemoFile, onForgetFemoFile, savedPath, onBackToShell, onRestoreError, onPersistScript, getRecordScript, sessionId = '', enginePending = false, onEngineRetry, initialJobId, jobIds, initialWaitingHuman, initialLastError } = {}, ref) {
// 插件模式：由 femo-plugin 注入（plugin=true）——运行/暂停走插件回调，
// SSE 连插件广播路由；独立模式保留原后端调用（getBackendBaseUrl）。
// initialScript/initialCheckpoint/initialRunning：会话恢复（刷新/重启/运行中打开）。
// sessionStateLoaded：宿主会话态（session-state）是否已取回——未取回前恢复
// effect 不裁决有/无FEMO脚本（2026-09-24 补帧撞空画布修复，见恢复 effect 处注释）。
// initialJobId/jobIds：宿主会话记录的 currentJobId + 激活过的全部 Job（2026-09-06
// job 快照改造）——暂停/继续显式带号（镜像滞后也能停），jobIds 供历史场次 UI。
// initialLastError：上一个 failed Job 的存档错误（2026-09-10）——只进调试窗
// 日志（刷新/重开复见），不拦画布、不弹横幅。
// 【2026-09-07 B1 拆除】宿主侧 jobScriptMatches 预判退役：跑前草稿定版
// 由本组件 runGuard（未落盘修改弹窗）负责；改稿后续跑被拒由引擎指纹关
// 原话上浮——比对职责不再经过宿主。
// onPersistScript(femo)：定稿按钮（图生文本/文本生图）显式落盘会话记录；
// 2026-08-22 起不再有画布防抖自动回写，原文以用户输入为准。
// savedPath：会话脚本文件地址（导出/导入产生）——空=未保存（提示+绝对寻址）。
// onExport(femo, name)：导出（三态行为在 host 侧 editor-page 实现，返回 undefined=用户选了返回画布）；
// onImport()：导入=host 弹系统文件选择器→{path, content}（引用原始位置，2026-08-30），null=用户取消。
// onBackToShell：插件模式手机端返回键回调（femo-plugin 传 ctx.layout.toggleSidebar）。
// sessionId：本编辑器所属会话（Job 模型 §11.1：SSE 信封按 sid 过滤）。
// enginePending：引擎冷启动（bridge 未就绪）——运行键换「引擎启动中…」；
//   2026-09-19 起不再死等：宿主侧自动轮询补拉 + 芯片可点立即重探（onEngineRetry）。
//console.log('✅ FEMOEditor 已进入渲染');
  // ── 主题：auto=跟随 dsh 本体（body[data-ds-dark-theme] 白天→dsh / 黑夜→dsh-dark），
  //    或手动固定 dsh / dsh-dark。localStorage 'femo_theme' 持久化，默认 auto。──
  const [themeSel, setThemeSel] = useState(() => {
    try {
      const saved = localStorage.getItem('femo_theme');
      return FEMO_THEMES.some((t) => t.id === saved) ? saved : 'auto';
    } catch { return 'auto'; }
  });
  // dsh 本体黑夜标记（布尔属性，必须 hasAttribute 检测；组件挂载时 body 必已存在）
  const [dsDark, setDsDark] = useState(() =>
    document.body?.hasAttribute('data-ds-dark-theme') ?? false
  );
  // 实时跟随：dsh 切白天/黑夜时 MutationObserver 感知 body 属性变化
  useEffect(() => {
    const obs = new MutationObserver(() => {
      setDsDark(document.body?.hasAttribute('data-ds-dark-theme') ?? false);
    });
    obs.observe(document.body, { attributes: true, attributeFilter: ['data-ds-dark-theme'] });
    return () => obs.disconnect();
  }, []);
  const theme = themeSel === 'auto' ? (dsDark ? 'dsh-dark' : 'dsh') : themeSel;
  const cycleTheme = () => {
    const idx = FEMO_THEMES.findIndex((t) => t.id === themeSel);
    const next = FEMO_THEMES[(idx + 1) % FEMO_THEMES.length].id;
    setThemeSel(next);
    try { localStorage.setItem('femo_theme', next); } catch { /* ignore */ }
  };

  const [locationPath, setLocationPath] = useState(['mainflow']);
  const mode =
    locationPath.length === 1 && locationPath[0] === 'mainflow'
      ? 'mainflow'
      : 'module';
  const currentModuleName =
    locationPath.length > 1 ? locationPath[locationPath.length - 1] : null;

  const [nodes, setNodes] = useState(makeDefaultNodes('mainflow'));
  const nodesRef = useRef(nodes);
  nodesRef.current = nodes;
  const [edges, setEdges] = useState([]);
  const edgesRef = useRef(edges);
  // 渲染期同步（2026-08-24 连接线丢失 bug 根因修复）：原 useEffect 异步同步使
  // edgesRef 落后一帧——恢复画布后 SSE flow_done 立即触发 saveAndNavigate 时，
  // nodesRef 已是新值而 edgesRef 还是 []，flowStore 被写入 {nodes:7, edges:[]}
  // 撕裂条目，E915 重载即丢全部连线。与上方 nodesRef 对称后，所有「保存当前
  // 画布」读点恒拿到同一渲染帧的一致快照。
  edgesRef.current = edges;

  // ---- 统一存储 ----
  const [actionStore, setActionStore] = useState([]); // { id, path, name, executorType, ... }
  const [moduleStore, setModuleStore] = useState([]); // { id, path, name, meta, code, nodes, edges }
  const [flowStore, setFlowStore] = useState([]); // { path, nodes, edges }

  const [sel, setSel] = useState(null);
  const [drag, setDrag] = useState(null);
  const [conn, setConn] = useState(null);
  const [modal, setModal] = useState(null);
  const [tab, setTab] = useState('library');
  const [proj, setProj] = useState({
    name: '新篇章-Neon',
    version: '1.0',
    owner: '1',
    database: 'chronica.wor',
    session: 'new',
    system_safety: '',
    output_style: '',
    code: [],
    actors: [],
  });

  // Canvas panning & zoom
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [scale, setScale] = useState(1);
  const [rightPanelWidth, setRightPanelWidth] = useState(274);
  const [isResizingRight, setIsResizingRight] = useState(false);

  const [spaceHeld, setSpaceHeld] = useState(false);
  const [isPanning, setIsPanning] = useState(false);
  const mouseDownPos = useRef({ x: 0, y: 0 });
  const mouseDownPosRef = useRef({ x: 0, y: 0 });
  const isMouseDownRef = useRef(false);
  const isDraggingRef = useRef(false);
  const [panStart, setPanStart] = useState({ x: 0, y: 0, px: 0, py: 0 });


  // ── 全局强制取消拖拽/连线/平移（单击任意位置时触发） ──
  const dragRef = useRef(drag);
  const connRef = useRef(conn);
  const isPanningRef = useRef(isPanning);
  useEffect(() => { dragRef.current = drag; }, [drag]);
  useEffect(() => { connRef.current = conn; }, [conn]);
  useEffect(() => { isPanningRef.current = isPanning; }, [isPanning]);

  useEffect(() => {
    const handler = (e) => {
      // buttons===0 的 mousedown 不是真实按键按下（触控/远程桌面等合成事件），
      // 放过它避免误清在途手势；真实点击取消手势的语义保持不变。2026-09-20
      if (e.buttons === 0) return;
      if (dragRef.current || connRef.current || isPanningRef.current) {
        setDrag(null);
        setConn(null);
        setIsPanning(false);
        e.preventDefault();
        e.stopPropagation();
      }
    };
    window.addEventListener('mousedown', handler, true);
    return () => window.removeEventListener('mousedown', handler, true);
  }, []);

  // 移除 savedMainflow，改用 flowStore

  // FEMO preview editing
  const [femoText, setFemoText] = useState('');
  const [femoDirty, setFemoDirty] = useState(false);
  // 「图被修改」标记：只有结构性变更（增删节点/连线/改标签等）才算；
  // 拖动节点只改坐标不算。坐标由下次「图生文本」落进 #sketch。
  const [graphDirty, setGraphDirty] = useState(false);
  // 上次统一点（文本生图/图生文本/restore）的结构签名基线。
  const lastSyncedGraphRef = useRef('');
  // 运行守卫：存在未落盘修改时，先弹窗让用户选择定稿版本再运行。
  const [runGuard, setRunGuard] = useState(null);
  // 「放弃修改直接跑」的旁路开关（ref 同步生效，绕过旧闭包里尚未刷新的脏标志）。
  const skipRunGuardRef = useRef(false);
  const [lastValidFemo, setLastValidFemo] = useState('');
  const [femoError, setFemoError] = useState(null);
  // 非阻断警告（统一报错链路 warning 级）：可运行，黄条提醒。
  const [FEMOrnings, setFEMOrnings] = useState([]);

  // ═══ 调试窗口（2026-09-07 正式化）═══
  // 后端运行信息/报错的常驻日志流：新条目插最前，旧的被刷下去，上限 200 条
  // 自动淘汰最老——清空时机不用人操心。喂食点：SSE 事件（handleWorkflowEvent
  // 统一入口）、运行/暂停/导出等本地生命周期、语法检查报错。
  const [debugOpen, setDebugOpen] = useState(false);
  const [debugLog, setDebugLog] = useState([]);   // [{ id, ts, level, kind, text }]，新在前
  const debugSeqRef = useRef(0);
  const pushDebug = useCallback((level, kind, text) => {
    setDebugLog((prev) => {
      const entry = {
        id: ++debugSeqRef.current,
        ts: Date.now(),
        level,
        kind,
        text: String(text ?? '').slice(0, 600),
      };
      const next = [entry, ...prev];
      return next.length > 200 ? next.slice(0, 200) : next;
    });
  }, []);

  // ── 调试窗口『编译器』页（2026-09-11 用户点名）──────────────────────────
  // 后端编译器/引擎运行时 print 的原文。数据源：宿主 bridge 把引擎 stdout 的
  // 非 JSON 行逐行 pushDiag('engine', ...) 进 diag-feed → SSE femo_diag 实时
  // 广播；开面板时另拉 /femo-plugin/diag-tail 补历史（页面刷新后也有内容）。
  // 与『FEMO脚本』页完全分账：那边是画布事件/干跑流水（level 三态），这边是原样
  // 打印文本（无级别，故不上色）。
  const [compilerLog, setCompilerLog] = useState([]);   // [{ id, ts, text }]，新在前
  const compilerSeqRef = useRef(0);
  // 『Host』页同源同构（2026-09-11 用户点名）：宿主侧本插件代码的 console 输出，
  // 由 src/host-log.ts 钩 console 后进 diag feed 的 tag 'host'。两条流只是标签
  // 不同，入账逻辑共用一段，免得两处各写一份漂移。
  const [hostLog, setHostLog] = useState([]);
  const hostSeqRef = useRef(0);
  const appendDiagLine = useCallback((setList, seqRef, msg, ts) => {
    setList((prev) => {
      const entry = {
        id: ++seqRef.current,
        ts: Number.isFinite(ts) ? ts : Date.now(),
        text: String(msg ?? '').slice(0, 400),   // 与宿主侧截断口径一致
      };
      const next = [entry, ...prev];
      return next.length > 300 ? next.slice(0, 300) : next;
    });
  }, []);
  const pushCompilerLine = useCallback(
    (msg, ts) => appendDiagLine(setCompilerLog, compilerSeqRef, msg, ts),
    [appendDiagLine]
  );
  const pushHostLine = useCallback(
    (msg, ts) => appendDiagLine(setHostLog, hostSeqRef, msg, ts),
    [appendDiagLine]
  );
  // diag feed 里有 bridge/ev-in/human_wait… 多种标签：engine→『编译器』，
  // host→『Host』，其余（宿主排障面）不上这两页签。
  const handleDiagFeed = useCallback((d) => {
    if (!d) return;
    const ts = Date.parse(d.ts);
    if (d.tag === 'engine') pushCompilerLine(d.msg, ts);
    else if (d.tag === 'host') pushHostLine(d.msg, ts);
  }, [pushCompilerLine, pushHostLine]);
  // 开面板时补历史：SSE 只给"打开之后"的行，刷新页面/晚开面板会看着空。
  // 历史在前（倒序后与实时流同向：新在前），按 ts+文本去重后拼接。一次请求
  // 同时喂两条流（同一份 diag-tail 数据）。
  useEffect(() => {
    if (!debugOpen || !plugin) return undefined;   // 独立模式无宿主 diag 路由
    let cancelled = false;
    (async () => {
      try {
        const resp = await fetch('/femo-plugin/diag-tail?n=400');
        const data = await resp.json().catch(() => null);
        if (cancelled || !data || data.ok !== true || !Array.isArray(data.lines)) return;
        const seed = (setList, seqRef, tag) => {
          const rows = data.lines.filter((l) => l && l.tag === tag);
          if (rows.length === 0) return;
          setList((prev) => {
            const seen = new Set(prev.map((e) => `${e.ts}|${e.text}`));
            const hist = rows
              .map((l) => ({
                ts: Date.parse(l.ts) || Date.now(),
                text: String(l.msg ?? '').slice(0, 400),
              }))
              .filter((h) => !seen.has(`${h.ts}|${h.text}`));
            if (hist.length === 0) return prev;
            hist.reverse();   // 环内是时间正序 → 翻转成"新在前"，与实时流同向
            const next = [...hist.map((h) => ({ id: ++seqRef.current, ...h })), ...prev];
            return next.length > 300 ? next.slice(0, 300) : next;
          });
        };
        seed(setCompilerLog, compilerSeqRef, 'engine');
        seed(setHostLog, hostSeqRef, 'host');
      } catch { /* 拉不到历史不影响实时流（观测面绝不反噬主路） */ }
    })();
    return () => { cancelled = true; };
  }, [debugOpen, plugin]);

  // ── 调试窗口『FEMOGen』页（2026-09-11 用户点名）：前端 femoGen 自己的日志 ──
  // 采集在 femoLog.js（钩 console，模块级已 install），这里只订阅 + 首屏补历史。
  // 上限 400 与 femoLog 的环形缓冲一致；新行在前（batch 是时间正序，翻一下）。
  const [femogenLog, setFemogenLog] = useState(() => femoLogTail(200).slice().reverse());
  useEffect(() => subscribeFemoLog((batch) => {
    setFemogenLog((prev) => {
      const next = [...batch.slice().reverse(), ...prev];
      return next.length > 400 ? next.slice(0, 400) : next;
    });
  }), []);
  const clearFemogenLog = useCallback(() => {
    clearFemoLog();          // 连缓冲一起清，否则重开面板会把旧行补回来
    setFemogenLog([]);
  }, []);
  const [bubbleOverlay, setBubbleOverlay] = useState(null); // { nodeId }
  // 渲染期同步（与 nodesRef 同款）：事件处理里要读"浮层此刻开着没"来决定是否
  // 跟随运行（B 规则），不能用闭包里的旧值。
  const bubbleOverlayRef = useRef(bubbleOverlay);
  bubbleOverlayRef.current = bubbleOverlay;
  // par 并发下的人类等待（2026-09-07）：同一 mind 画布节点被 par 多实例并行
  // （AI+人类混合），所有实例事件同名 → 全写进同一个 nodeStates[nodeId]，
  // AI 实例的 node_start/ai_token 会把人类实例的 human_wait 状态整个冲掉，
  // 输入框「闪一下就被 AI 气泡取代」。humanWaits 是 AI 事件碰不到的独立账本
  // （nodeId → {wait_key,context,memory,showprompt,prompt,outVars,inputError}），
  // 人类输入面板由它驱动，常驻气泡顶端直到提交/本次结束。
  const [humanWaits, setHumanWaits] = useState({});
  const humanWaitsRef = useRef({});
  const setHumanWaitsBoth = useCallback((updater) => {
    setHumanWaits((prev) => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      humanWaitsRef.current = next;
      return next;
    });
  }, []);
  const [libSel, setLibSel] = useState(null); // { type: 'action'|'module', id }

  // 导出保存反馈（2026-09-06）：exportBusy=保存流程进行中（按钮禁用防重复
  // 提交）；exportToast={text, id}——保存成功的可见回执，显示落盘地址
  // （此前成功只有 console.log，用户无从判断是否保存成功）。
  const [exportBusy, setExportBusy] = useState(false);
  const [exportToast, setExportToast] = useState(null);
  const exportToastTimerRef = useRef(null);
  const showExportToast = useCallback((text) => {
    if (exportToastTimerRef.current) clearTimeout(exportToastTimerRef.current);
    setExportToast({ text, id: Date.now() });
    // 调试窗口留档：toast 4s 就消失，日志里常驻可查
    pushDebug('info', '保存', text);
    exportToastTimerRef.current = setTimeout(() => {
      setExportToast(null);
      exportToastTimerRef.current = null;
    }, 4000);
  }, [pushDebug]);

  // 暂停反馈条（2026-09-07 214 事故收尾——暂停链路静默吞错修复）：
  // pauseNotice={level:'error'|'warning', text, id}——error=请求本身失败
  // （HTTP 错/超时/异常，动作被拒）；warning=请求受理但引擎未确认（8s 无
  // flow_paused，或回执 state 已非 running=幂等无操作）。锚在工具栏右下方
  // （exportToast 上方一行），8s 自动消失。
  const [pauseNotice, setStopNotice] = useState(null);
  const pauseNoticeTimerRef = useRef(null);
  const pauseConfirmTimerRef = useRef(null);   // 暂停受理后的引擎确认计时器
  const showPauseNotice = useCallback((level, text) => {
    if (pauseNoticeTimerRef.current) clearTimeout(pauseNoticeTimerRef.current);
    setStopNotice({ level, text, id: Date.now() });
    // 调试窗口留档：黄/红条 8s 就消失，日志里常驻可查
    pushDebug(level === 'error' ? 'error' : 'warn', '暂停', text);
    pauseNoticeTimerRef.current = setTimeout(() => {
      setStopNotice(null);
      pauseNoticeTimerRef.current = null;
    }, 8000);
  }, [pushDebug]);
  // 引擎确认（flow_paused / run_state 终态）到达即撤计时器——确认了就不提示。
  const clearPauseConfirmTimer = useCallback(() => {
    if (pauseConfirmTimerRef.current) {
      clearTimeout(pauseConfirmTimerRef.current);
      pauseConfirmTimerRef.current = null;
    }
  }, []);

  // Right panel resize logic
  useEffect(() => {
    const handleMouseMove = (e) => {
      if (!isResizingRight) return;
      // 2026-08-26 容器感知：右面板宽度=【编辑器容器右边缘】- 鼠标X。
      // 以前用 window.innerWidth 当"以为的屏幕"——内嵌在 dsh tab 里时
      // 容器右边缘 < 窗口右边缘，面板会被算宽、拖出容器右缘。
      const rootR = editorRootRef.current?.getBoundingClientRect();
      // 视口 px → 布局 px：面板 width 生活在 zoom 前的坐标系，不除 zoom 会
      // 以 75% 速度跟随拖拽（同类根因 2026-08-30 修正）
      const rz = effectiveZoom(editorRootRef.current, rootR || undefined);
      const newWidth = ((rootR ? rootR.right : window.innerWidth) - e.clientX) / rz;
      if (newWidth >= 200 && newWidth <= 500) {
        setRightPanelWidth(newWidth);
      }
    };
    const handleMouseUp = () => setIsResizingRight(false);

    if (isResizingRight) {
      window.addEventListener('mousemove', handleMouseMove);
      window.addEventListener('mouseup', handleMouseUp);
    }
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isResizingRight]);


  // ── 后端地址/连接状态 ──

  // ── 工作流运行状态 ──
  const [flowStatus, setFlowStatus] = useState('idle'); // idle | running | paused
  // 渲染期同步（与 nodesRef 同款）：SSE 帧处理/恢复补放等回调读它拿当帧值，
  // 不受闭包滞后影响（浮层弹出门卫 canPopOverlay 的依据）。
  const flowStatusRef = useRef(flowStatus);
  flowStatusRef.current = flowStatus;
  const [activeNodeIds, setActiveNodeIds] = useState(new Set()); // 当前正在运行的节点ID，用于呼吸灯效果
  const [errorNodeIds, setErrorNodeIds] = useState(new Set());

  // ── API Key 状态 ──
  const [userApiKey, setUserApiKey] = useState(() => {
    try { return localStorage.getItem('femo_user_api_key') || ''; } catch { return ''; }
  });
  const [userApiProvider, setUserApiProvider] = useState(() => {
    try { return localStorage.getItem('femo_user_api_provider') || 'mimo'; } catch { return 'mimo'; }
  });
const [userApiUrl, setUserApiUrl] = useState(() => {
  try { return localStorage.getItem('femo_user_api_url') || ''; } catch { return ''; }
});
const [userApiModel, setUserApiModel] = useState(() => {
  try { return localStorage.getItem('femo_user_api_model') || ''; } catch { return ''; }
});
  const [apiModelInput, setApiModelInput] = useState(userApiModel);
  const [runId, setRunId] = useState(null);
  // 插件模式当前 Job 号（2026-09-06 job 快照改造）：初值=宿主会话记录的
  // currentJobId，之后跟随 SSE 事件信封的 job_id 实时刷新（开跑/续跑/暂停
  // 全覆盖）。暂停/继续按钮显式带号——宿主内存镜像滞后/丢失（146 事故）
  // 也能正确暂停。
  const [pluginJobId, setPluginJobId] = useState(initialJobId ?? null);
  useEffect(() => {
    // session-state 重载（script_changed/切换回来）带来宿主侧最新指针；
    // 本地已在跑新 Job 时事件路径会再覆盖，两路最终一致。
    if (initialJobId !== undefined && initialJobId !== null) setPluginJobId(initialJobId);
  }, [initialJobId]);
  const [nodeStates, setNodeStates] = useState({}); // { [nodeId]: { status, streamingText, output, prompt, history } }
  const eventSourceRef = useRef(null);
  const humanInputResolveRef = useRef(null); // 用于人类输入的 Promise resolve
  // 本地最近一次运行控制操作（运行/暂停/继续）时刻：SSE 接通时的快照校准
  // 在此窗口内跳过，防止校准把用户刚点出来的按钮态闪回去（见 connectSse）。
  const lastActionAtRef = useRef(0);


  // ── 新建 SOUL ID 浮层状态 ──
  const [soulModalOpen, setSoulModalOpen] = useState(false);
  const [soulForm, setSoulForm] = useState({ soul_id: '', soul_name: '', description: '' });
  const [soulFormError, setSoulFormError] = useState('');
  const [soulFormSubmitting, setSoulFormSubmitting] = useState(false);


  // Import file ref
  const fileInputRef = useRef(null);

  // ── 导入清单（导入的第一级，2026-09-11）──
  // 导入过/导出过的 .femo 历史，点「导入」先出这份清单；电脑端清单右上角
  // 另有「浏览…」走系统文件对话框（第二级）。手机端只有这一级——对话框开在
  // 电脑屏幕上，手机够不着。账本权威在 host 侧 src/femo-files.ts。
  const [femoFileOpen, setFemoFileOpen] = useState(false);
  const [femoFileList, setFemoFileList] = useState([]);
  const [femoFileLoading, setFemoFileLoading] = useState(false);
  const [femoFileError, setFemoFileError] = useState('');
  /** 正在打开的那条路径（行内「打开中…」+ 全表禁用防连点）。 */
  const [femoFileBusyPath, setFemoFileBusyPath] = useState(null);
  /** 正在移出清单（2026-09-13）：移除请求在途时全表 ⊖ 键防连点。 */
  const [femoFileForgetBusy, setFemoFileForgetBusy] = useState(false);

  // ── 独立模式的文档锚与文件面（2026-09-30）──
  // 插件模式 savedPath 归宿主会话账（props，dsh 的 scriptPath）；独立模式没有
  // 会话账，「当前文件」记在服务端数据根 femogen_canvas.json（公共层
  // femogen-canvas-state），开页拉来播种。undefined=还没拉到（不当未保存亮
  // 警示条），null=确认没保存过，string=当前文件的绝对路径。
  const [standaloneSavedPath, setStandaloneSavedPath] = useState(undefined);
  const effectiveSavedPath = plugin ? savedPath : standaloneSavedPath;

  // 开页播种（独立模式专属）：读服务端 path 槽。拉不到（纯 vite dev 无服务）
  // 按 null 落定——回到「未保存」状态，警示条与首存流程照常工作。
  useEffect(() => {
    if (plugin) return undefined;
    let gone = false;
    fetch(`${getBackendBaseUrl()}/api/canvas/path`)
      .then((r) => r.json())
      .then((d) => { if (!gone) setStandaloneSavedPath(typeof d?.path === 'string' ? d.path : null); })
      .catch(() => { if (!gone) setStandaloneSavedPath(null); });
    return () => { gone = true; };
  }, [plugin]);

  // 工程目录浮层（手机端选路径的一腿，组件=femoDirBrowse；数据面=/api/projects/*，
  // 服务端有 projects/ 围栏）+「未改动」提醒挂起（导出三态的中拍）。
  const [dirBrowseOpen, setDirBrowseOpen] = useState(false);
  const [dirBrowseMode, setDirBrowseMode] = useState('save');
  const [dirBrowseDir, setDirBrowseDir] = useState('');
  const [dirBrowseDirs, setDirBrowseDirs] = useState([]);
  const [dirBrowseFiles, setDirBrowseFiles] = useState([]);
  const [dirBrowseLoading, setDirBrowseLoading] = useState(false);
  const [dirBrowseError, setDirBrowseError] = useState('');
  const [dirBrowseBusy, setDirBrowseBusy] = useState(false);
  const [saveReminder, setSaveReminder] = useState(null); // {path, resolve}

  const cvRef = useRef(null);

  // ── window 级 mouseup/mousemove 兜底（2026-09-20，修"松手后节点粘鼠标"）──
  // 手势收尾此前完全依赖画布 div 的 onMouseUp，三种情形收不到 mouseup：
  // ① 松手点在选中节点自己的端口圈上（PortCircle 对合成事件 stopPropagation，
  //    canvas onMU 被跳过）；② 鼠标已滑出画布（弹窗/侧栏/画布外）；③ 在浏览器
  // 窗口外松手（浏览器不派发 mouseup）。收不到 → drag/conn 清不掉 → 节点粘鼠标。
  // 方案：window 上兜底补送 onMU/onMM。拖拽/平移的收尾放捕获阶段（先于
  // React——端口圈对合成事件 stopPropagation 会拦断冒泡链，bubble 阶段的
  // window 监听收不到 mouseup）；连线的收尾留在 bubble 阶段（React 端口/
  // 节点体的落点建边要先跑完，捕获阶段清 conn 会吞掉建边）。onMU 幂等：
  // 入口归零有一次性闩 entryRezeroDoneRef，其余清态天然幂等；画布内
  // mousemove 兜底不干预，只补画布外的跟手。
  const onMURef = useRef(null);
  const onMMRef = useRef(null);
  // （onMU/onMM 的同步 effect 移至下方两声明之后——2026-09-21 TDZ 修复：
  //   依赖数组 [onMU]/[onMM] 在渲染期立即求值，写在声明前会
  //   ReferenceError: Cannot access 'onMU' before initialization，
  //   FEMOEditor 整树崩、femogen 不渲染。）

  useEffect(() => {
    const active = () => !!(dragRef.current || connRef.current || isPanningRef.current);
    const finish = () => { if (active()) onMURef.current?.(); };
    const follow = (e) => {
      if (!active()) return;
      if (e.buttons === 0) { finish(); return; } // 按键已全松 = 漏掉的 mouseup，补收尾
      // 画布内的移动 canvas onMM 已处理，兜底只负责画布外（弹窗/侧栏/页面其它区域）
      if (cvRef.current && e.target instanceof Node && cvRef.current.contains(e.target)) return;
      onMMRef.current?.(e);
    };
    const onKey = (e) => { if (e.key === 'Escape') finish(); };
    // 捕获阶段收尾：只管 drag/pan（conn 必须留给 bubble——端口/节点体的
    // 落点建边在 React 里要先跑完，捕获阶段清 conn 会吞掉建边）。
    const finishCapture = () => {
      if (!connRef.current && (dragRef.current || isPanningRef.current)) onMURef.current?.();
    };
    window.addEventListener('mouseup', finishCapture, true);
    window.addEventListener('mouseup', finish);
    window.addEventListener('mousemove', follow);
    window.addEventListener('dragend', finish); // HTML5 拖拽抢占鼠标的异常出口
    window.addEventListener('blur', finish);    // Alt+Tab / 切窗丢 mouseup 的出口
    window.addEventListener('keydown', onKey);  // Esc 手动收尾
    return () => {
      window.removeEventListener('mouseup', finishCapture, true);
      window.removeEventListener('mouseup', finish);
      window.removeEventListener('mousemove', follow);
      window.removeEventListener('dragend', finish);
      window.removeEventListener('blur', finish);
      window.removeEventListener('keydown', onKey);
    };
  }, []);

  // START/IN 入口归零的"每次手势只跑一次"闩：window 兜底会对同一次松手补一次
  // onMU，而归零的 dx/dy 取自 nodesRef 快照 + 函数式 setNodes——不设闩双跑会把
  // 其余节点平移两次。drag 清空后闩自动复位（下一次拖拽重新可用）。
  const entryRezeroDoneRef = useRef(false);
  useEffect(() => { if (!drag) entryRezeroDoneRef.current = false; }, [drag]);
  // 拖拽吸附的"中心连线"（{x1,y1,x2,y2} 画布坐标，null=无吸附）：桌面端 onMM 与
  // 手机端 nodeDrag 算完吸附后写这里，两端各自在画布坐标系里渲染。松手时清空。
  const [snapGuides, setSnapGuides] = useState(null);
  // 连线未变就不 setState——避免拖拽中每帧触发整树重渲染
  const updateGuides = useCallback((d) => {
    const n = d || null;
    setSnapGuides((prev) => {
      if (prev === n) return prev;
      if (!prev || !n) return n;
      return (
        prev.x1 === n.x1 && prev.y1 === n.y1 && prev.x2 === n.x2 && prev.y2 === n.y2
          ? prev
          : n
      );
    });
  }, []);
  // 编辑器根容器（桌面分支外层 div）：内嵌 dsh tab 时「编辑器以为的屏幕」
  // 以它为准（2026-08-26 容器感知，右面板 resize 等）。
  const editorRootRef = useRef(null);

  // ═══ 运行时模块自动切换 ═══
  const moduleStackRef = useRef([]);            // 运行时模块栈
  const moduleStoreRef = useRef(moduleStore);   // 绕闭包，持有最新 moduleStore
  const locationPathRef = useRef(locationPath); // 绕闭包，持有最新 locationPath
  // 【刷新恢复（2026-09-06）】restoreDoneRef=画布已从会话快照恢复完（applyFEMOText
  // 跑过/确认无FEMO脚本）；恢复完成前 SSE 重放的节点事件在空画布上全部匹配不上会被
  // 丢弃——先入 pendingReplayRef 缓冲，恢复完成后按序补放，运行中小气泡才
  // 能在刷新后重建。2026-09-24 起「恢复完」还要求宿主会话态已取回
  // （sessionStateLoaded）——否则挂载首拍就误开闸，补发帧撞空画布报错。
  const restoreDoneRef = useRef(false);
  const pendingReplayRef = useRef([]);
  const [canvasOpacity, setCanvasOpacity] = useState(1); // 淡入动效

  // 同步 ref
  useEffect(() => { moduleStoreRef.current = moduleStore; }, [moduleStore]);
  useEffect(() => { locationPathRef.current = locationPath; }, [locationPath]);

  // 辅助：根据路径查找模块（从 moduleStore）
  const findModuleByPath = useCallback(
    (path) => {
      if (path.length <= 1) return null;
      return moduleStore.find(
        (m) =>
          m.path &&
          m.path.length === path.length &&
          m.path.every((seg, i) => seg === path[i])
      );
    },
    [moduleStore]
  );

  // 辅助：从 actionStore 获取当前 locationPath 前缀匹配的 action 列表（祖先+自己）
  const visibleActions = useMemo(() => {
    return actionStore.filter((a) => {
      const ap = a.path || [];
      // 只显示当前层级及祖先层级的 Action（路径是 locationPath 的前缀，包括相等）
      if (ap.length > locationPath.length) return false;
      return ap.every((seg, i) => seg === locationPath[i]);
    });
  }, [actionStore, locationPath]);

  // 辅助：从 moduleStore 获取可见模块（祖先、自己、子模块、姊妹模块）
  const visibleModules = useMemo(() => {
    const anc = moduleStore.filter((m) => {
      const mp = m.path || [];
      return (
        mp.length < locationPath.length &&
        locationPath.every((seg, i) => seg === mp[i])
      );
    });
    const daughters = moduleStore.filter((m) => {
      const mp = m.path || [];
      return (
        mp.length === locationPath.length + 1 &&
        locationPath.every((seg, i) => seg === mp[i])
      );
    });
    const sisters = moduleStore.filter((m) => {
      const mp = m.path || [];
      if (mp.length !== locationPath.length) return false;
      if (mp.length === 0) return false;
      const motherSame = mp
        .slice(0, -1)
        .every((seg, i) => locationPath[i] === seg);
      const notSelf = !(
        mp.length === locationPath.length &&
        mp.every((seg, i) => seg === locationPath[i])
      );
      return motherSame && notSelf;
    });
    // 去重（理论上无重复）
    return [...new Set([...anc, ...daughters, ...sisters])];
  }, [moduleStore, locationPath]);

  // 兼容性 lib 对象，供现有代码使用（后续可逐步移除）
  const lib = useMemo(
    () => ({
      actions: visibleActions,
      modules: visibleModules,
    }),
    [visibleActions, visibleModules]
  );

  // 当前 flow 快照（用于生成 FEMO 或加载时）
  const currentFlow = useMemo(() => {
    return flowStore.find((f) => {
      const fp = f.path || [];
      return (
        fp.length === locationPath.length &&
        fp.every((seg, i) => seg === locationPath[i])
      );
    });
  }, [flowStore, locationPath]);

  // 旧的注释掉的 effect 已无必要，因为画布加载和保存将统一处理

  const flowStoreRef = useRef(flowStore);
  useEffect(() => { flowStoreRef.current = flowStore; }, [flowStore]);

  // 运行时模块切换：先保存当前画布，再切换 path，触发淡入
  const saveAndNavigateRef = useRef(null);
  saveAndNavigateRef.current = (targetPath) => {
    const currentPath = locationPathRef.current;
    const currentNodes = nodesRef.current;
    const currentEdges = edgesRef.current;
    setFlowStore(prev => {
      const idx = prev.findIndex(
        f => f.path?.length === currentPath.length &&
             f.path?.every((s, i) => s === currentPath[i])
      );
      const entry = { path: [...currentPath], nodes: currentNodes, edges: currentEdges };
      if (idx >= 0) {
        const updated = [...prev];
        updated[idx] = entry;
        return updated;
      }
      return [...prev, entry];
    });
    // 同值短路（2026-08-24 连接线丢失 bug 放大器修复）：flow_done/done/flow_paused
    // 在主流程时 targetPath 与当前同值，但原写法每次传新数组实例 → locationPath
    // 引用必变 → E915 无谓重载画布（竞态窗口内会加载到坏条目）。同值时保持引用，
    // React bail out；路径真变时行为逐字节不变。
    setLocationPath((prev) =>
      prev.length === targetPath.length && prev.every((s, i) => s === targetPath[i])
        ? prev
        : targetPath
    );
    setCanvasOpacity(0);
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        setCanvasOpacity(1);
      });
    });
  };

  const nm = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes]);

  const backEdges = useMemo(() => {
    // console.log('[backEdges] useMemo 重算, nodes:', nodes.length, 'edges:', edges.length);
    return findBackEdges(nodes, edges);
  }, [nodes, edges]);

  const actionMap = useMemo(() => {
    const map = new Map();
    actionStore.forEach(a => map.set(a.id, a));
    return map;
  }, [actionStore]);

  const sortedEdges = useMemo(() => {
    const forOutNodeIds = new Set(
      nodes.filter(n => n.type === 'for_out' || n.type === 'par_out').map(n => n.id)
    );
    const hasForOut = (edge) => forOutNodeIds.has(edge.src) || forOutNodeIds.has(edge.tgt);
    const normal = [];
    const forOutEdges = [];
    for (const e of edges) {
      if (hasForOut(e)) {
        forOutEdges.push(e);
      } else {
        normal.push(e);
      }
    }
    return [...normal, ...forOutEdges];
  }, [edges, nodes]);

  // [femo-diag] 渲染期端点缺失计数：>0 = 有边因 nm 查不到节点被静默 return null
  const diagMissingEdgeCount = useMemo(
    () => sortedEdges.reduce((acc, e) => (nm.get(e.src) && nm.get(e.tgt) ? acc : acc + 1), 0),
    [sortedEdges, nm]
  );
  useEffect(() => {
    if (diagMissingEdgeCount > 0) {
      console.log('[femo-diag] RENDER-DROP edges-with-missing-endpoints=' + diagMissingEdgeCount + ' / total=' + sortedEdges.length + ' nodes=' + nodes.length);
    }
  }, [diagMissingEdgeCount, sortedEdges.length, nodes.length]);


  // 按 FOR 节点分组的环边映射
  const cycleEdgesMap = useMemo(() => findAllCycleEdges(nodes, edges), [nodes, edges]);

  // 所有环边的全局集合（包含 FOR 和 PAR）
  const allCycleEdges = useMemo(() => {
    const all = new Set();
    for (const edgeSet of cycleEdgesMap.values()) {
      for (const eid of edgeSet) all.add(eid);
    }
    return all;
  }, [cycleEdgesMap]);
 

  // 检测从 FOR 节点出发但未形成回环的边（红色虚线）
  const forBrokenEdges = useMemo(() => {
    const broken = new Set();
    const adj = new Map();
    edges.forEach((e) => {
      if (!adj.has(e.src)) adj.set(e.src, []);
      adj.get(e.src).push(e);
    });
    const forNodeIds = new Set(
      nodes.filter(n => n.specialType === 'FOR').map(n => n.id)
    );
    const outNodeIds = new Set(
      nodes.filter(n => n.type === 'for_out' || n.type === 'par_out').map(n => n.id)
    );
    for (const startId of forNodeIds) {
      const stack = [startId];
      const localVisited = new Set();
      while (stack.length) {
        const cur = stack.pop();
        for (const e of adj.get(cur) || []) {
          if (localVisited.has(e.id)) continue;
          localVisited.add(e.id);
          if (outNodeIds.has(e.src) || outNodeIds.has(e.tgt)) continue;
          if (allCycleEdges.has(e.id)) continue;
          if (forNodeIds.has(e.tgt)) continue;
          broken.add(e.id);
          stack.push(e.tgt);
        }
      }
    }
    return broken;
  }, [nodes, edges, allCycleEdges]);


  // ── PAR 相关计算 ──
  const parNodeIds = useMemo(() => 
    new Set(nodes.filter(n => n.specialType === 'PAR').map(n => n.id)), 
    [nodes]
  );

// PAR 节点与其 par_out 节点的映射
const parOutNodeMap = useMemo(() => {
    const map = new Map();
    nodes.forEach(n => {
      if (n.type === 'par_out' && n.forNodeId) {
        map.set(n.forNodeId, n.id);
      }
    });
    return map;
  }, [nodes]);

  // PAR 有效边（蓝实线）：从 PAR 主节点出发，到达其对应 par_out 节点的路径上的边（不包括 par_out 出发的边）
  const parCycleEdges = useMemo(() => {
    const valid = new Set();
    const adj = new Map();
    edges.forEach(e => {
      if (!adj.has(e.src)) adj.set(e.src, []);
      adj.get(e.src).push(e);
    });
    const nmLocal = new Map(nodes.map(n => [n.id, n])); // O(1) 查找替代 nodes.find
    //console.log('[parCycleEdges] 开始计算, parNodeIds:', [...parNodeIds]);
    for (const parId of parNodeIds) {
      const targetOutId = parOutNodeMap.get(parId);
      if (!targetOutId) { console.warn('[parCycleEdges] PAR节点', parId, '无对应 par_out, 跳过'); continue; }
      const visitedEdges = new Set();
      const path = [];
      const recStack = new Set(); // 防止非目标子环无限递归
      function dfs(curId) {
        if (recStack.has(curId)) {
          //console.log('[parCycleEdges] recStack 命中入口, 节点:', curId, 'parId:', parId, '停止深入');
          return;
        }
        recStack.add(curId);
        if (curId === targetOutId) {
          path.forEach(eid => valid.add(eid));
          //console.log('[parCycleEdges] PAR', parId, '节点直接到达 par_out, 收集路径边数:', path.length);
          recStack.delete(curId);
          return;
        }
        // 不进入 par_out 节点
        if (nmLocal.get(curId)?.type === 'par_out') { recStack.delete(curId); return; }
        for (const e of (adj.get(curId) || [])) {
          if (visitedEdges.has(e.id)) continue;
          visitedEdges.add(e.id);
          path.push(e.id);
          if (e.tgt === targetOutId) {
            // 边直接到达 par_out
            path.forEach(eid => valid.add(eid));
            //console.log('[parCycleEdges] 边到达 par_out, parId:', parId, 'curId:', curId, 'e.id:', e.id, '收集路径边数:', path.length, '累计:', valid.size);
          } else if (recStack.has(e.tgt)) {
            // ★ 回指上游节点：收录当前路径所有边（含此回指边），不递归
            //console.log('[parCycleEdges] 回指边收录, parId:', parId, 'curId:', curId, 'e.id:', e.id, 'e.tgt:', e.tgt, 'path:', [...path], '累计:', valid.size);
            path.forEach(eid => valid.add(eid));
          } else {
            dfs(e.tgt);
          }
          path.pop();
          visitedEdges.delete(e.id);
        }
        recStack.delete(curId);
      }
      dfs(parId);
    }
    //console.log('[parCycleEdges] 计算完成, 有效边数:', valid.size);
    return valid;
  }, [nodes, edges, parNodeIds, parOutNodeMap]);

  // PAR 无效边（红虚线）：从 PAR 主节点出发，未到达 par_out 的边（同样不进入 par_out 继续）
  const parBrokenEdges = useMemo(() => {
    const broken = new Set();
    const adj = new Map();
    edges.forEach(e => {
      if (!adj.has(e.src)) adj.set(e.src, []);
      adj.get(e.src).push(e);
    });
    for (const parId of parNodeIds) {
      const targetOutId = parOutNodeMap.get(parId);
      if (!targetOutId) continue;
      const visited = new Set();
      const stack = [parId];
      while (stack.length) {
        const cur = stack.pop();
        // 遇到 par_out 节点不再继续
        if (nodes.find(n => n.id === cur)?.type === 'par_out') continue;
        for (const e of (adj.get(cur) || [])) {
          if (visited.has(e.id)) continue;
          visited.add(e.id);
          if (!parCycleEdges.has(e.id)) {
            broken.add(e.id);
          }
          stack.push(e.tgt);
        }
      }
    }
    return broken;
  }, [nodes, edges, parCycleEdges, parNodeIds, parOutNodeMap]);

  // 删除 parCycleEdgesMap，后续代码中如果有引用它的地方（如循环显示）请改为直接使用 parCycleEdges
  // 如果没有其他引用，可直接移除。

  // ── 连线端点偏移分组 ──
  const portEdgeGroupMap = useMemo(() => {
    // key: `${nodeId}:${dir}`, value: { edges: string[], indices: { [edgeId]: number } }
    const groups = {};
    edges.forEach(e => {
      const s = nm.get(e.src), t = nm.get(e.tgt);
      if (!s || !t) return;
      if (e.src === e.tgt) return; // 自环不参与
      // 2026-09-19：与 computeEdgeGeometry 同口径——环边也选最优端口（不再
      // preferDifferent），分组偏移才能作用在真实渲染端口上，对向同廊道边形成平行双车道。
      const { srcDir, tgtDir } = getSmartPorts(s, t);
      // 排除 for_out 节点
      const srcKey = (s.type === 'for_out' || s.type === 'par_out') ? null : `${e.src}:${srcDir}`;
      const tgtKey = (t.type === 'for_out' || t.type === 'par_out') ? null : `${e.tgt}:${tgtDir}`;
      if (srcKey) {
        if (!groups[srcKey]) groups[srcKey] = [];
        groups[srcKey].push(e.id);
      }
      if (tgtKey) {
        if (!groups[tgtKey]) groups[tgtKey] = [];
        groups[tgtKey].push(e.id);
      }
    });
    // 对每组排序，构建索引映射
    const result = {};
    for (const key in groups) {
      const edgeIds = groups[key].sort(); // 按 ID 稳定排序
      const indices = {};
      edgeIds.forEach((id, idx) => { indices[id] = idx; });
      result[key] = { edgeIds, indices, count: edgeIds.length };
    }
    return result;
  }, [edges, nodes, allCycleEdges, nm]);

  // 判断当前是否有真正在运行的节点（非完成/错误）
  const hasActiveRunningNodes = useMemo(() => {
    if (flowStatus !== 'running') return false;
    for (const id of activeNodeIds) {
      const status = nodeStates[id]?.status;
      if (status && !['ai_done', 'human_done', 'done', 'error'].includes(status)) {
        return true;
      }
    }
    return false;
  }, [flowStatus, activeNodeIds, nodeStates]);

  // All names for uniqueness check
  const allNames = useMemo(() => {
    const names = new Set();
    actionStore.forEach((a) => names.add(a.name));
    moduleStore.forEach((m) => names.add(m.name));
    (proj.actors || []).forEach((a) => {
      const n = a.name?.replace('@', '');
      if (n) names.add(n);
    });
    return names;
  }, [actionStore, moduleStore, proj]);

  // ═══ 已停用：autoFemo 实时计算 ═══
  // 原因：
  // 1. 每次 nodes/edges 变化（拖拽一像素）都触发 buildFEMO（含双DFS+全量序列化），性能灾难
  // 2. femoDirty 一旦被意外激活，后续所有画布操作都不刷新 FEMO 文本
  // 3. onSave 末尾的 setFemoDirty(false) 与 React 批量更新形成竞态
  // 改为：用户点 [图到文本] 按钮或运行/导出时，调用 handleGraphToFemo()
  //
  // const autoFemo = useMemo(() => {
  //   try {
  //     const flowMap = new Map();
  //     flowStore.forEach((f) => flowMap.set(f.path.join('/'), f));
  //     flowMap.set(locationPath.join('/'), { path: locationPath, nodes, edges });
  //     const mainFlow = flowMap.get('mainflow');
  //     const mainNodes = mainFlow ? mainFlow.nodes : makeDefaultNodes('mainflow');
  //     const mainEdges = mainFlow ? mainFlow.edges : [];
  //     const mergedModules = moduleStore.map((mod) => {
  //       const key = mod.path.join('/');
  //       const flow = flowMap.get(key);
  //       return flow ? { ...mod, nodes: flow.nodes, edges: flow.edges } : mod;
  //     });
  //     return buildFEMO(mainNodes, mainEdges, proj, mode, currentModuleName, mergedModules, actionStore);
  //   } catch (e) {
  //     console.error('autoFemo 生成失败:', e);
  //     return '# 生成 FEMO 时出错，请检查控制台';
  //   }
  // }, [nodes, edges, locationPath, proj, mode, currentModuleName, moduleStore, actionStore, flowStore]);
  //
  // useEffect(() => {
  //   if (!femoDirty) {
  //     setFemoText(autoFemo);
  //     setLastValidFemo(autoFemo);
  //     setFemoError(null);
  //   }
  // }, [autoFemo, femoDirty]);

  // 读取元素实际生效的 CSS zoom（插件模式编辑器根节点 zoom:0.75，L~2764）。
  // getBoundingClientRect 与 e.clientX 都是视口坐标（已含 zoom），而节点坐标、
  // pan、面板宽度都生活在 zoom 前的布局坐标系——鼠标换算前必须除掉该系数，
  // 否则所有交互都按 75% 偏移（连线终点不跟手、拖节点/平移变慢，2026-08-30
  // 猫猫截图实锤：终点恰好停在真实 offset 的 75% 处）。
  // currentCSSZoom（Chromium 128+）优先；rect.width/offsetWidth 比例兜底。
  function effectiveZoom(el, rect) {
    if (!el) return 1;
    const z = el.currentCSSZoom;
    if (typeof z === 'number' && isFinite(z) && z > 0) return z;
    const r = rect || el.getBoundingClientRect();
    return r.width && el.offsetWidth ? r.width / el.offsetWidth : 1;
  }

  // Coordinate conversion (accounting for pan + ancestor CSS zoom)
  const xy = useCallback(
    (e) => {
      const r = cvRef.current?.getBoundingClientRect();
      if (!r) return [0, 0];
      const z = effectiveZoom(cvRef.current, r);
      return [
        ((e.clientX - r.left) / z - pan.x) / scale,
        ((e.clientY - r.top) / z - pan.y) / scale,
      ];
    },
    [pan, scale]
  );

  // ── 画布状态持久化 ──
  const saveToLocalStorage = useCallback(() => {
    try {
      const updatedFlowStore = [...flowStore];
      const idx = updatedFlowStore.findIndex(
        (f) =>
          f.path?.length === locationPath.length &&
          f.path?.every((s, i) => s === locationPath[i])
      );
      const entry = {
        path: [...locationPath],
        nodes: nodesRef.current,
        edges: edgesRef.current,
      };
      if (idx >= 0) {
        updatedFlowStore[idx] = entry;
      } else {
        updatedFlowStore.push(entry);
      }
      const state = {
        nodes: nodesRef.current,
        edges: edgesRef.current,
        flowStore: updatedFlowStore,
        locationPath,
        actionStore,
        moduleStore,
        proj,
      };
      localStorage.setItem('femo_editor_state', JSON.stringify(state));
      const currentFlow = updatedFlowStore.find(f => f.path.join('/') === locationPath.join('/'));
      const entryNode = currentFlow?.nodes?.find(n => n.specialType === 'START' || n.specialType === 'IN');
      //console.log('[DEBUG] saveToLocalStorage 入口坐标:', entryNode?.x, entryNode?.y, '当前路径:', locationPath.join('/'));
    } catch (e) {
      console.warn('保存画布状态失败:', e);
    }
  }, [locationPath, actionStore, moduleStore, proj, flowStore]);

  // 当状态变化时自动保存（防抖延迟）
  useEffect(() => {
    const timer = setTimeout(() => {
      saveToLocalStorage();
    }, 10);
    return () => clearTimeout(timer);
  }, [saveToLocalStorage]);

  // 2026-08-22 架构重构：插件模式不再自动把画布回写成文本。
  // 原行为 = 任何画布变化 3s 后经 buildFEMO 全量重生成并覆盖 record，
  // 是「打开看一眼就污染原文」的元凶。现在统一只走两个定稿按钮：
  // 文本生图（handleApplyFemo）/ 图生文本（handleGraphToTextCommit）。

  // 图修改检测：与上次统一点的结构基线比较（忽略坐标），漂移即置脏。
  // 基线含动作内容（actionStore）——节点名说明框的内联编辑、编辑弹窗改
  // prompt 而不改名，都算「图被修改」（2026-09-30 起）。
  useEffect(() => {
    if (!plugin) return;
    if (!lastSyncedGraphRef.current) return; // 尚未 restore，无基线
    setGraphDirty(structuralSignature(nodes, edges, actionStore) !== lastSyncedGraphRef.current);
  }, [plugin, nodes, edges, actionStore]);

  // 初始化时加载状态（插件模式跳过：画布状态按会话快照恢复，不读 localStorage）
  useEffect(() => {
    if (plugin) return;
    try {
      const saved = localStorage.getItem('femo_editor_state');
      if (saved) {
        const parsed = JSON.parse(saved);
        //console.log('[DEBUG] 从 localStorage 恢复的数据：');
        const flow = parsed.flowStore?.find(f => f.path?.join?.('/') === parsed.locationPath?.join?.('/'));
        const entryNode = flow?.nodes?.find(n => n.specialType === 'START' || n.specialType === 'IN');
        //console.log('[DEBUG] 恢复的入口坐标:', entryNode?.x, entryNode?.y, '路径:', parsed.locationPath?.join?.('/'));

        if (parsed.nodes) setNodes(parsed.nodes);
        if (parsed.edges) setEdges(parsed.edges);
        if (parsed.flowStore) setFlowStore(parsed.flowStore);
        if (parsed.locationPath) setLocationPath(parsed.locationPath);
        if (parsed.actionStore) setActionStore(parsed.actionStore);
        if (parsed.moduleStore) setModuleStore(parsed.moduleStore);
        if (parsed.proj) setProj(parsed.proj);
      }
    } catch (e) {
      console.warn('加载画布状态失败:', e);
    }
  }, []); // 仅挂载时运行一次

  // 插件模式会话恢复：FEMO脚本快照 → 文本到图加载画布 + 代码框；断点 → 「继续」+ 高亮。
  // 依赖 props（session-state 异步返回后才会触发），且 props 稳定后只执行一次。
  useEffect(() => {
    if (!plugin) return;
    // [femo-diag] 恢复触发器：undefined=会话无FEMO脚本记录；空串=记录异常；loaded=false=session-state 未回（本轮跳过）
    try { console.log('[femo-diag] restore-effect loaded=' + String(sessionStateLoaded) + ' script=' + (initialScript === undefined ? 'undefined' : String(initialScript.length)) + 'ch running=' + String(initialRunning) + ' ckpt=' + String(initialCheckpoint ?? 'none')); } catch {}
    // 【2026-09-24 补帧撞空画布修复】session-state 没回来前不开闸：挂载首拍
    // initialScript 必然 undefined（editor-page 无挂载守卫，state 异步后到），
    // 旧代码在此时点就进「无FEMO脚本=恢复完成」分支把 restoreDoneRef 置真——而
    // SSE 连接 effect（声明在后、同批提交）已把宿主 /events 接上，宿主连接
    // 即补发重放环（replay:true），这几帧比 session-state 先到、穿过提前打开
    // 的闸撞上空画布：node_settled/ai_done 全数「无法匹配节点」报错丢弃
    // （j2476 散场闲聊收尾帧实锤）。现在等 sessionStateLoaded=true 才裁决
    // 有/无FEMO脚本；期间的节点事件照常入 pendingReplayRef，真恢复完成后由补放
    // effect 按序回放。
    if (!sessionStateLoaded) return;
    if (initialScript && initialScript.trim().length > 0) {
      try {
        applyFEMOText(initialScript);
        setFemoText(initialScript);
        console.log('[FEMOEditor] 已从会话快照恢复画布, 长度:', initialScript.length);
      } catch (e) {
        console.warn('[FEMOEditor] 会话快照恢复失败:', e);
        // 不再静默：画布面板可见 + 上抛给插件层（回传主模型）。
        // 2026-08-26：解析失败的坏FEMO脚本也把【原文】载入输入框（画布留空）——
        //  ①人类能就地改文本修复；②AI 触发 run 时 handleRunWorkflow 的
        //  parseFEMO 会拿真实错误回传（而不是「请先编写或打开 FEMO脚本」）。
        const msg = e instanceof Error ? e.message : String(e);
        setFemoText(initialScript);
        setFemoError(`会话快照恢复失败：${msg}`);
        setFEMOrnings(warningsFromThrowable(e));
        pushDebug('error', '恢复', `会话快照恢复失败：${msg}`);
        if (typeof onRestoreError === 'function') onRestoreError(msg);
      } finally {
        // 无论成败：恢复阶段结束，SSE 重放缓冲此后放行（不再入队）。
        restoreDoneRef.current = true;
      }
    } else {
      // 无FEMO脚本：无可恢复画布，恢复视为完成（缓冲事件直接放行）。
      restoreDoneRef.current = true;
      // 【刀2】恢复完成（空稿也算落定）：补做挂起的引擎校准。
      if (pendingCalibrateRef.current) {
        pendingCalibrateRef.current = false;
        void engineCalibrate();
      }
    }
    if (initialCheckpoint) {
      setFlowStatus('paused'); // 按钮显示「继续」= 断点续跑（host 代理的
      // checkpoint 已是引擎裁决产物——Job suspended 才有断点，B2 修复：
      // 前端不再给"必假继续"）
    }
    if (initialRunning) {
      // 会话已在运行（比如对话窗先启动的）：按钮显示运行态。【刀2】流连接
      // 已上移到挂载即连的引擎直连（connectEngine）——这里只校按钮态。
      setFlowStatus('running');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plugin, sessionStateLoaded, initialScript, initialCheckpoint, initialRunning]);

  // 【上次运行报错留档（2026-09-10）】存档里的 failed 错误只进调试窗日志：
  // 画布恢复不再被报错拦路（宿主侧已修），错误以一行日志形态可查——刷新/
  // 重开复见，宿主重启后 SSE 重放环清空时这里是唯一来源；开新一轮即被
  // 新场次的档案覆盖，不常驻。
  const lastErrorSeenRef = useRef(null);
  useEffect(() => {
    if (!plugin || !initialLastError) return;
    if (lastErrorSeenRef.current === initialLastError) return;
    lastErrorSeenRef.current = initialLastError;
    pushDebug('error', '恢复', `上次运行报错（Job ${initialJobId ?? '-'}）：${initialLastError}`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plugin, initialLastError]);

  // 断点高亮：画布恢复（applyFEMOText 异步 setState）完成后按 label 匹配节点。
  // 【D1 修复 §11.3】宿主 /session-state 已把引擎 checkpoint 翻译成 label 形态
  // （checkpoint_labels）；这里双形态兜底（label 相等 或 [label] 相等——
  // 存量记录兼容），不再恒 false。
  useEffect(() => {
    if (!plugin || !initialCheckpoint) return;
    const target = (nodes || []).find((n) =>
      n.label === initialCheckpoint || '[' + n.label + ']' === initialCheckpoint);
    if (target) setActiveNodeIds(new Set([target.id]));
  }, [plugin, initialCheckpoint, nodes]);

  // Space key for panning
  // 【2026-12-13 判据补课】空格是画布平移手势，但这条监听挂在 window 上、
  // 无条件生效；原来只排除 INPUT/TEXTAREA，而 dsh 0.2.x 的聊天输入框已是
  // contenteditable → 空格被 preventDefault 吃掉，聊天框里打不出空格（用户报障）。
  // 两道闸：①焦点在任何可编辑输入区 → 不接管；②画布不可见（编辑器页常驻隐藏）
  // → 不接管。判据出处见 isEditableTarget / isCanvasVisible 头注。
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.code !== 'Space' || e.isComposing) return;
      if (isEditableTarget(e.target)) return;
      if (!isCanvasVisible(cvRef.current)) return;
      e.preventDefault();
      setSpaceHeld(true);
    };
    const handleKeyUp = (e) => {
      if (e.code === 'Space') setSpaceHeld(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
    };
  }, []);

  // 全局禁止画布外的缩放（滚轮、手势、键盘）
  useEffect(() => {
    const handleGlobalWheel = (e) => {
      // 画布内的所有 wheel 事件：全面阻止浏览器默认行为（横向滑动、返回手势、缩放等）
      if (cvRef.current?.contains(e.target)) {
        // 节点名说明框例外（2026-09-30）：框体自身要滚——放行默认滚动；
        // 画布缩放由说明框自己的 onWheel stopPropagation 挡住
        if (e.target.closest?.('[data-femo-info-popup]')) return;
        e.preventDefault();
        return;
      }
      // 画布外：仅禁止 Ctrl / ⌘ 缩放
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
      }
    };
    document.addEventListener('wheel', handleGlobalWheel, { passive: false, capture: true });
    return () => document.removeEventListener('wheel', handleGlobalWheel, { capture: true });
  }, []);


  useEffect(() => {
    // 禁止移动端手势缩放（画布外）
    const handleGesture = (e) => {
      if (!cvRef.current?.contains(e.target)) {
        e.preventDefault();
      }
    };
    document.addEventListener('gesturestart', handleGesture);
    document.addEventListener('gesturechange', handleGesture);
    document.addEventListener('gestureend', handleGesture);
    return () => {
      document.removeEventListener('gesturestart', handleGesture);
      document.removeEventListener('gesturechange', handleGesture);
      document.removeEventListener('gestureend', handleGesture);
    };
  }, []);

  useEffect(() => {
    // 禁止 Ctrl/⌘ + 滚轮 及 Ctrl/⌘ + +/-/0 缩放（输入框内除外）
    const handleKeyZoom = (e) => {
      if (e.ctrlKey || e.metaKey) {
        const key = e.key;
        if (key === '-' || key === '+' || key === '=' || key === '0') {
          const tag = e.target.tagName;
          if (tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'SELECT' && !e.target.isContentEditable) {
            e.preventDefault();
          }
        }
      }
    };
    window.addEventListener('keydown', handleKeyZoom, { passive: false, capture: true });
    return () => window.removeEventListener('keydown', handleKeyZoom, { capture: true });
  }, []);

  // Delete key handler
  // 同一类判据补课（2026-12-13）：原来只排除 INPUT/TEXTAREA，聊天框改成
  // contenteditable 后，在聊天框里按退格会删掉画布上选中的节点（画布还常驻挂着）；
  // 画布不可见时同样不该动手。判据见 isEditableTarget / isCanvasVisible。
  useEffect(() => {
    const h = (e) => {
      if (e.key !== 'Delete' && e.key !== 'Backspace') return;
      if (isEditableTarget(e.target)) return;
      if (!isCanvasVisible(cvRef.current)) return;
      if (sel) {
        if (sel.type === 'node') {
          const node = nm.get(sel.id);
          if (node?.type === 'special') {
            const isMandatory = node.specialType === 'START' || node.specialType === 'IN';
            const sameTypeNodes = nodes.filter(n => n.type === 'special' && n.specialType === node.specialType);
            const isOnlyExit = (node.specialType === 'END' || node.specialType === 'OUT') && sameTypeNodes.length <= 1;
            if (isMandatory || isOnlyExit) return;
          }
          deleteNode(sel.id);
        } else {
          setEdges((p) => p.filter((e) => e.id !== sel.id));
          setSel(null);
        }
      }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [sel, nodes]);

  // 当 locationPath 变化时，加载新路径的画布（只依赖 locationPath）
  useEffect(() => {
    const currentFlowStore = flowStoreRef.current;
    const flow = currentFlowStore.find(
      (f) =>
        f.path?.length === locationPath.length &&
        f.path?.every((s, i) => s === locationPath[i])
    );
    if (flow) {
      // [femo-diag] 路径切换加载 flowStore：若此处 edges=0 而 applyFEMOText 曾给出 >0，
      // 即「恢复后被空/陈旧 flowStore 条目覆盖」的直接证据（连接线丢失调查）。
      try { console.log('[femo-diag] locpath-load path=' + locationPath.join('/') + ' nodes=' + (flow.nodes || []).length + ' edges=' + (flow.edges || []).length); } catch {}
      setNodes(flow.nodes || []);
      setEdges(flow.edges || []);
    } else {
      // 没有缓存，创建默认节点
      if (locationPath.length === 1 && locationPath[0] === 'mainflow') {
        setNodes(makeDefaultNodes('mainflow'));
        setEdges([]);
      } else {
        setNodes(makeDefaultNodes('module'));
        setEdges([]);
      }
    }
  }, [locationPath]); // 不再依赖 flowStore，避免实时同步覆盖用户操作

  // Add action node to canvas
  function addNode(action, x, y) {
    const n = nodes.length;
    const id = nid();
    // 生成唯一节点标签
    const base = action.name;
    const existingLabels = new Set(nodes.map((node) => node.label));
    let label = `[${base}]`;
    if (existingLabels.has(label)) {
      let cnt = 2;
      while (existingLabels.has(`[${base}_${cnt}]`)) cnt++;
      label = `[${base}_${cnt}]`;
    }
    setNodes((p) => [
      ...p,
      {
        id,
        type: 'action',
        actionId: action.id,
        x: x ?? 180 + (n % 3) * 240,
        y: y ?? 120 + Math.floor(n / 3) * 140,
        label,
      },
    ]);
  }

  // Add module node to canvas
  function addModuleNode(mod, x, y) {
    const n = nodes.length;
    const id = nid();
    // 生成唯一节点标签
    const base = mod.name;
    const existingLabels = new Set(nodes.map((node) => node.label));
    let label = `[${base}]`;
    if (existingLabels.has(label)) {
      let cnt = 2;
      while (existingLabels.has(`[${base}_${cnt}]`)) cnt++;
      label = `[${base}_${cnt}]`;
    }
    setNodes((p) => [
      ...p,
      {
        id,
        type: 'module',
        modRef: mod.name,
        modDef: mod,
        x: x ?? 180 + (n % 3) * 260,
        y: y ?? 120 + Math.floor(n / 3) * 150,
        label,
      },
    ]);
  }

  // Add special node to canvas
  function addSpecialNode(specialType, x, y) {
    if (specialType === 'START' || specialType === 'IN') {
      if (nodes.some((n) => n.type === 'special' && n.specialType === specialType)) return;
    }
    const n = nodes.filter((nd) => nd.type === 'special' && nd.specialType === specialType).length;
    const id = nid();
    const label = n > 0 ? `[${specialType}_${n + 1}]` : `[${specialType}]`;
    const nodeX = x ?? 600;
    const nodeY = y ?? 200 + n * 80;

if (specialType === 'FOR') {
  const outId = nid();
  const outLabel = `${label}_出`;
  const outX = nodeX + SPW - 22;
  const outY = nodeY + (SPH - 22) / 2;
  setNodes((p) => [
    ...p,
    {
      id,
      type: 'special',
      specialType,
      x: nodeX,
      y: nodeY,
      label,
      forOutNodeId: outId,
      forCondition: '',
    },
    {
      id: outId,
      type: 'for_out',
      specialType: 'FOR_OUT',
      x: outX,
      y: outY,
      label: outLabel,
      forNodeId: id,
    },
  ]);
  } else if (specialType === 'PAR') {
    // 保证 label 唯一（考虑画布上已存在各种 label 的情况）
    const existingLabels = new Set(nodes.map((n) => n.label));
    let baseLabel = `[PAR]`;
    let candidateLabel = baseLabel;
    let counter = 2;
    while (existingLabels.has(candidateLabel)) {
      candidateLabel = `[PAR_${counter}]`;
      counter++;
    }
    const finalLabel = candidateLabel; // 例： [PAR_2]
    const baseName = finalLabel.slice(1, -1); // 去掉 [] 得到 PAR_2
    const outId = nid();
    const outLabel = `[${baseName}_出]`;
    const outX = nodeX + 220;
    const outY = nodeY;
    setNodes((p) => [
      ...p,
      {
        id,
        type: 'special',
        specialType: 'PAR',
        x: nodeX,
        y: nodeY,
        label: finalLabel,
        forOutNodeId: outId,
        forCondition: '',
      },
      {
        id: outId,
        type: 'par_out',
        specialType: 'PAR_OUT',
        x: outX,
        y: outY,
        label: outLabel,
        forNodeId: id,
      },
    ]);
  } else {
      setNodes((p) => [
        ...p,
        {
          id,
          type: 'special',
          specialType,
          x: nodeX,
          y: nodeY,
          label,
        },
      ]);
    }
  }

  // Add position node to canvas
  function addPositionNode(x, y) {
    const existingLabels = new Set(nodes.map(n => n.label));
    let base = 'pos';
    let counter = 1;
    let label = `[${base}_${counter}]`;
    while (existingLabels.has(label)) {
      counter++;
      label = `[${base}_${counter}]`;
    }
    const id = nid();
    setNodes((p) => [
      ...p,
      {
        id,
        type: 'position',
        x: x ?? 300,
        y: y ?? 150,
        label,
      },
    ]);
  }

  const deleteNode = useCallback((nodeId) => {
    const node = nodesRef.current.find(n => n.id === nodeId);
    if (!node) return;
    const idsToDelete = new Set([nodeId]);
    if ((node.specialType === 'FOR' || node.specialType === 'PAR') && node.forOutNodeId) {
      idsToDelete.add(node.forOutNodeId);
} else if (node.type === 'for_out' && node.forNodeId) {
  idsToDelete.add(node.forNodeId);
} else if (node.type === 'par_out') {
  // par_out 节点不可单独删除，忽略
  return;
}
    setNodes(p => p.filter(n => !idsToDelete.has(n.id)));
    setEdges(p => p.filter(e => !idsToDelete.has(e.src) && !idsToDelete.has(e.tgt)));
    setSel(null);
  }, [nodesRef]);

  function handleSelectLib(type, id) {
    setLibSel({ type, id });
    setSel(null);
  }

  const handleBubbleClick = useCallback((nodeId) => {
    setBubbleOverlay({ nodeId });
  }, []);

  const handleBubbleClose = useCallback(() => {
    setBubbleOverlay(null);
  }, []);


/* ═══ 已退役（观察期起 2026-09-26 死代码排查，全仓零引用；观察无误后连块删除）：handleCreateSoul（死回调：两处 <SoulModal> 传的都是内联 lambda，创建逻辑在 SoulModal 内部自包含） ═══
  // ── 新建 SOUL ID ──
  const handleCreateSoul = useCallback(async () => {
    setSoulFormError('');
    const { soul_id, soul_name, description } = soulForm;

    // 前端基础校验
    if (!soul_id.trim()) { setSoulFormError('soul_id 不能为空'); return; }
    if (!/^[a-zA-Z0-9]+$/.test(soul_id.trim())) { setSoulFormError('soul_id 只允许英文字母和数字'); return; }

    setSoulFormSubmitting(true);
    try {
      const resp = await fetch(getBackendBaseUrl() + '/api/souls/create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          soul_id: soul_id.trim(),
          soul_name: soul_name.trim(),
          description: description.trim(),
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        setSoulFormError(data.error || '创建失败');
        return;
      }
      // 成功：关闭浮层，重置表单
      setSoulModalOpen(false);
      setSoulForm({ soul_id: '', soul_name: '', description: '' });
      setSoulFormError('');
      alert(`SOUL ID "${data.soul_id}" 创建成功！`);
    } catch (e) {
      setSoulFormError('网络错误，请检查后端是否启动');
    } finally {
      setSoulFormSubmitting(false);
    }
  }, [soulForm]);
═══ 已退役块结束 ═══ */

  // ── 工作流运行：启动运行 ──
  // 【run_request/run-result 链退役（§11.4）】isAi 特判与 onRunResult 回传整体
  // 拆除——AI 的 femo-run 直调 host job_start（B1 死于结构），本函数只服务
  // 人类按钮路径。
  const handleRunWorkflow = useCallback(async (femOverride, source = 'human', opts = {}) => {
    console.log('[handleRunWorkflow] ====== 准备启动 ======');
    console.log('[handleRunWorkflow] flowStatus:', flowStatus);
    // 【2026-09-10 拍板改】运行守卫不信本地 flowStatus——页面不可能知道剧本
    // 在没在跑（SSE 丢失会让本地 running 成为残影：暂停黄条+重跑无响应事故）。
    // 本地 running 只当作"该去问"的触发条件：拿会话/Job 问宿主（代理引擎
    // get_job_state，含懒对账），引擎档案说了算。说在跑才拦；说没在跑则本地
    // 状态是残影，放行并校正按钮。询问失败不拦——宿主 GUARD 409 仍兜底。
    if (flowStatus === 'running' && plugin && sessionId) {
      try {
        const qs = new URLSearchParams({ sessionId });
        if (pluginJobId !== null && pluginJobId !== undefined) qs.set('jobId', String(pluginJobId));
        const resp = await fetch(`/femo-plugin/session-state?${qs.toString()}`);
        const st = await resp.json().catch(() => ({}));
        if (st?.state === 'running' || st?.running === true) {
          pushDebug('warn', '运行', '引擎侧该 Job 仍在运行——先暂停或等它挂起再跑');
          return;
        }
        setFlowStatus('idle');
      } catch {
        /* 询问失败：放行，宿主 GUARD（assertRunAllowed 409）兜底 */
      }
    } else if (flowStatus === 'running') {
      return;
    }
    // 未落盘修改守卫：文本/图相对 record 有未应用的修改时不直接跑，
    // 弹窗说明分歧点，用户选「回去核查」或「放弃修改直接跑」（record 为准）。
    if (plugin && !skipRunGuardRef.current && (femoDirty || graphDirty)) {
      setRunGuard({ textDirty: femoDirty, graphDirty });
      return;
    }
    skipRunGuardRef.current = false;
    // ⚡ 跑原文（2026-08-22 重构）：人类=以输入框文本为准，不运行前经 buildFEMO 重生成；
    // femOverride 供「放弃修改直接跑」传入 record 原文。
    const femo = typeof femOverride === 'string' && femOverride.trim() ? femOverride : femoText;
    if (!femo || !femo.trim()) {
      alert('请先编写或打开 FEMO脚本');
      return;
    }
    // ★ 前端语法检查（各自闭环：femogen 不依赖后端也能检查语法）。
    // 统一报错链路：error 阻断运行（红条 + 行号高亮）；warning 不阻断
    // （黄条提醒，照常起跑）。parseFEMO 错误信息含行号/出错语句。
    try {
      const parsed = parseFEMO(femo);
      setFEMOrnings(parsed?.warnings || []);
      if (parsed?.warnings?.length > 0) {
        pushDebug('warn', '语法', `语法检查通过，带 ${parsed.warnings.length} 条警告`);
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setFemoError(msg);
      setFEMOrnings(warningsFromThrowable(e));
      pushDebug('error', '语法', `运行被阻止——${msg}`);
      return;
    }
    pushDebug('info', '运行', '语法检查通过，启动运行');
    console.log('[handleRunWorkflow] 发送到后端...');

    // ★ 运行开始前：初始化模块栈 + 保存当前画布
    moduleStackRef.current = [];
    {
      const cp = locationPathRef.current;
      const cn = nodesRef.current;
      const ce = edgesRef.current;
      setFlowStore(prev => {
        const idx = prev.findIndex(
          f => f.path?.length === cp.length && f.path?.every((s, i) => s === cp[i])
        );
        const entry = { path: [...cp], nodes: cn, edges: ce };
        if (idx >= 0) { const u = [...prev]; u[idx] = entry; return u; }
        return [...prev, entry];
      });
    }

    setFlowStatus('running');
    lastActionAtRef.current = Date.now();
    setNodeStates({});
    setActiveNodeIds(new Set());
    // 新跑/续跑开跑：挂起与重置都会作废旧等待（续跑重发新 wait_key 的
    // human_wait），先清常驻面板账本
    setHumanWaitsBoth({});

    try {
      if (plugin) {
        // 插件模式：交给 femo-plugin 运行（保存FEMO脚本 + 启动引擎，同一 run
        // 也驱动聊天窗角色气泡）；SSE 连插件广播路由（相对路径，同源）。
        // 按钮恒定（2026-09-11 定型）：三枚键各钉死一个动作，调用不再随状态漂移——
        // 绿「▶ 运行」= reset:true（fresh_start 从头运行，未开跑/挂起态同一句调用）；
        // 琥珀「继续」= handleResumeWorkflow（resume：reset:false + jobId 指名续跑）。
        // 显式 reset 优先；未显式给的调用方（AI 话术/人类触发/换稿重跑）沿用原判定
        // （paused 外=从头、paused=续跑）。resumeJobId：显式续跑目标 Job 号
        // （2026-09-06 job 快照改造——不依赖宿主 currentJobId 指针）。
        if (typeof onRun === 'function') {
          const runOpts = {
            reset: opts.reset !== undefined
              ? opts.reset === true
              : (opts.forceReset === true ? true : flowStatus !== 'paused'),
          };
          if (opts.resumeJobId !== undefined && opts.resumeJobId !== null) runOpts.jobId = opts.resumeJobId;
          await onRun(femo, runOpts);
        }
        setRunId(null);
        // 【刀2】connectSse 调用点已拔：引擎直连常驻（挂载即连），开跑后事件
        // 由观察者流送达；新场 flow_start 触发重新校准跟随。
        return;
      }
      // 1. 发送 FEMO脚本到后端，启动运行（独立模式）
      const resp = await fetch(getBackendBaseUrl() + '/api/run', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-API-Key': userApiKey,
          'X-API-Provider': userApiProvider,
          'X-API-Model': apiModelInput,
          'X-API-Url': userApiUrl,
        },
        body: JSON.stringify({ femo: femo }),
      });
      const data = await resp.json();
      // 启动失败要让弹窗说话（2026-09-28 web 接入补）：fetch 对 500 不抛错，
      // data.error 无人看就静默回闲、错误全吞。
      if (data.error) throw new Error(data.error);
      const newRunId = data.run_id;
      setRunId(newRunId);

      // 2. 连接 SSE 流 ——【已退役-观察期（刀2，2026-10-05）】按场事件流退役：
      // 画布开机即直连引擎（mount effect 的 connectEngine），自己的场与别家的
      // 场同走一条观察者流，run-scoped 流成了第二份（双吃禁止）。运行态由
      // 直连帧回填（flow_start 已在飞行路上）。
    } catch (err) {
      console.error('Failed to start workflow:', err);
      setFlowStatus('idle');
      setActiveNodeIds(new Set());
      pushDebug('error', '运行', `启动工作流失败：${err?.message ?? err}`);
      alert('启动工作流失败: ' + err.message);
    }
  }, [flowStatus, userApiKey, userApiProvider, userApiUrl, plugin, femoText, femoDirty, graphDirty, onRun, pushDebug, sessionId, pluginJobId]);

  // 【run_request 触发链退役（§11.4）】triggerRunRef/useImperativeHandle 拆除
  // ——AI 触发的唯一生产者 index.runEditorCommand 已死，命令式入口无消费者。

  // 「放弃修改，直接跑」：以 record 为定稿——拉取原文覆盖输入框与画布，
  // 清掉两侧脏标记（applyFEMOText 内部完成），然后带着 record 原文直接运行。
  async function discardChangesAndRun() {
    setRunGuard(null);
    let record = null;
    if (typeof getRecordScript === 'function') {
      try { record = await getRecordScript(); } catch (e) { record = null; }
    }
    if (!record || !record.trim()) {
      alert('无法从会话读取 record 原文，已取消运行');
      return;
    }
    setFemoText(record);
    applyFEMOText(record);
    // 旁路守卫：applyFEMOText 清标志是异步 setState，旧闭包里的脏标志还没刷新，
    // 用 ref 开关让下一次 handleRunWorkflow 直接放行（本次定稿=record，语义一致）。
    skipRunGuardRef.current = true;
    await handleRunWorkflow(record);
  }

  // ── 暂停工作流 ──
  // 【2026-09-07 214 事故收尾——静默吞错修复】三级反馈，杜绝"按了没反应"：
  //  ① 请求失败（HTTP 错/超时/异常）→ 红条 error（动作被拒）；
  //  ② paused:true 但回执 state 已非 running → 引擎侧没有活跃执行体被暂停
  //     （幂等无操作——214 实锤形态），按引擎回执校准按钮 + 黄条知情；
  //  ③ paused:true 且 state==='running' → 受理成功，8s 内没等到引擎确认
  //     （flow_paused/run_state 终态，计时器在此二处清理）→ 黄条警示。
const handlePauseWorkflow = useCallback(async () => {
    if (!runId && !plugin) return;
    lastActionAtRef.current = Date.now();
    clearPauseConfirmTimer();
    try {
      // 【刀2 直发引擎】停止=引擎命令直发（不再经宿主回调/宿主路由转手）。
      // 目标场次：插件模式跟当前 Job 号；独立模式 runId 即 Job 号。
      // 【观演原位版 2026-10-08】正在观看某场时，停止/继续的作用对象=当前
      // 观看的场（header 别变的另一半：按钮在原位，但服务于看到的场）。
      const client = engineClientRef.current;
      const watchedId = activeViewRef.current !== 'edit'
        ? Number(String(activeViewRef.current).slice(4)) : NaN;
      const target = (Number.isFinite(watchedId) && watchedId > 0) ? watchedId
        : (pluginJobId ?? runId);
      if (!client) throw new Error('引擎直连未就绪（引擎离线或伺候方未给地址）');
      if (!target) throw new Error('没有可暂停的 Job（未知场次号）');
      const body = await client.pause(target);
      if (!body?.ok) throw new Error(body?.detail || body?.error || '引擎拒绝暂停');
      const data = body.result ?? {};
      if (data && data.paused === false) {
        // 宿主说没有可暂停的活跃执行体：按引擎回执校准按钮（2026-09-20 挂起态
        // 暂停键常驻后，幂等按压的落点）——引擎说 suspended=保持挂起态（继续键
        // 还在，附知情提示）；其他态/没带态=回空闲（页面状态残留）。
        if (data.state === 'suspended') {
          setFlowStatus('paused');
          showPauseNotice('info', '该 Job 已处于挂起状态（断点保留，可点「继续」续跑）');
          return;
        }
        setFlowStatus('idle');
        // 2026-09-24 暂停键全状态常驻后的空闲按压落点：明确知情，不留「按了没反应」。
        showPauseNotice('info', '当前没有可暂停的运行（引擎侧无活跃执行体）');
        return;
      }
      const st = data && data.state;
      if (st && st !== 'running') {
        if (data.confirmed) {
          // 【2026-09-10 暂停确认竞态修复】confirmed=本次暂停真实停掉了运行中
          // 的 Job（引擎 join 后终态随回执到达）——当场确认收货：按钮回继续态、
          // 不依赖 SSE flow_paused（它先于回执广播，若按旧逻辑此刻才起 8s
          // 计时器，确认已过、计时器永远等不到 → 黄条误报实锤）。
          setFlowStatus(st === 'suspended' ? 'paused' : 'idle');
          showPauseNotice('info', '已暂停（断点保留，可继续）');
          return;
        }
        // 幂等无操作（引擎档案已非 running——被对账改写/已收尾，没有活跃
        // 执行体被暂停）：按钮按引擎回执校准，黄条知情（不冒充暂停成功）。
        setFlowStatus(st === 'suspended' ? 'paused' : 'idle');
        showPauseNotice('warning',
          `暂停已受理，但引擎侧该 Job 状态为 ${st}——没有活跃执行体被暂停（可能此前已被挂起/对账）`);
        return;
      }
      // 受理成功：等引擎确认（flow_paused → run_state suspended → 计时器清理）。
      if (pauseConfirmTimerRef.current) clearTimeout(pauseConfirmTimerRef.current);
      pauseConfirmTimerRef.current = setTimeout(() => {
        pauseConfirmTimerRef.current = null;
        showPauseNotice('warning',
          '暂停请求已发出 8 秒仍未收到引擎确认——引擎可能已僵死（取消令牌未送达），请重启宿主/引擎后对账恢复');
      }, 8000);
      // 状态将由 flow_paused 事件更新
    } catch (err) {
      console.error('暂停失败:', err);
      // 请求失败=动作被拒：红条可见报错（宿主侧同款已进错误面板），按钮不回退。
      showPauseNotice('error', `暂停失败：${err?.message ?? err}`);
    }
  }, [runId, plugin, pluginJobId, showPauseNotice, clearPauseConfirmTimer]);

  // ── 继续工作流 ──
  // 【刀2 直发引擎（2026-10-05）】继续=三步走直发引擎命令（投影中心继续钮
  // 同款）：档案取剧本原文快照 → job_resume（六关裁决全在引擎侧，改稿对不上
  // 指纹的错误按引擎原话上浮）。旧路（宿主 onRun 转手/独立模式 /api 路由）
  // 随直连退役。
  const handleResumeWorkflow = useCallback(async () => {
    lastActionAtRef.current = Date.now();
    const client = engineClientRef.current;
    // 【观演原位版 2026-10-08】继续同停止：正在观看某场时服务当前观看的场。
    const watchedIdR = activeViewRef.current !== 'edit'
      ? Number(String(activeViewRef.current).slice(4)) : NaN;
    const target = (Number.isFinite(watchedIdR) && watchedIdR > 0) ? watchedIdR
      : (pluginJobId ?? runId);
    if (!client) { pushDebug('error', '继续', '引擎直连未就绪（引擎离线或伺候方未给地址）'); return; }
    if (!target) { pushDebug('error', '继续', '没有可续跑的 Job（未知场次号）'); return; }
    try {
      const full = await client.getJobState(target);
      if (!full || !full.script_text) throw new Error('档案读不到剧本快照（该 Job 不存在？）');
      const body = await client.resume(target, full.script_text);
      if (!body?.ok) throw new Error(body?.detail || body?.error || '引擎拒绝续跑');
      setFlowStatus('running');
    } catch (err) {
      console.error('继续失败:', err);
      pushDebug('error', '继续', `续跑失败：${err?.message ?? err}`);
    }
  }, [runId, plugin, pluginJobId, pushDebug]);

  // ── 零 token 调试干跑（2026-09-08）：「🐞 调试」按钮 ──
  // femo_debugger FakeHost 替 AI/human 发言，引擎真实链路干跑FEMO脚本；
  // /femo-plugin/debug-run 以 NDJSON 流式回传 DebugLogBus 记录，这里逐行
  // 渲染进调试窗（Print 效果）。与正式运行状态机完全独立——任何 flowStatus
  // 下都可用，不碰 job/SSE 链路；仅插件模式提供（独立后端无此路由）。
  const debugRunAbortRef = useRef(null);
  const [debugRunning, setDebugRunning] = useState(false);
  const handleDebugRun = useCallback(async () => {
    if (debugRunAbortRef.current) {
      pushDebug('warn', '调试', '上一轮调试干跑仍在进行中');
      return;
    }
    if (!plugin) {
      alert('调试干跑目前仅在 dsh 插件模式可用');
      return;
    }
    const femo = femoText;
    if (!femo || !femo.trim()) {
      alert('请先编写或打开 FEMO脚本');
      return;
    }
    // 调试范围跟画布走（2026-09-12）：在哪个画布按「调试」就调试哪个范围——
    // 主画布=整个FEMO脚本；模块子画布（含嵌套层级）=只跑该模块。locationPath 形如
    // ['mainflow','外层','内层']，去掉首段拼点路径即调试器的模块参数。
    // 读 ref（locationPathRef）不进依赖：按下瞬间的画布位置即权威，且不重建回调。
    const lp = locationPathRef.current || ['mainflow'];
    const debugModule = lp.length > 1 ? lp.slice(1).join('.') : undefined;
    setDebugRunning(true);
    setDebugOpen(true);   // 按了就开调试窗，日志实时流入
    pushDebug('info', '调试', debugModule
      ? `零 token 干跑启动——只跑模块 ${debugModule}（当前在它的子画布；AI/人类节点由调试器替答）…`
      : '零 token 干跑启动——整个FEMO脚本（当前在主画布；AI/人类节点由调试器替答）…');
    const controller = new AbortController();
    debugRunAbortRef.current = controller;
    try {
      const resp = await fetch('/femo-plugin/debug-run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        // scriptPath=effectiveSavedPath（插件=会话账的 savedPath；独立=服务端
        // path 槽）：code: file:"xxx.py" 相对引用按原FEMO脚本目录解析（与正式
        // 运行同语义；未保存过的脚本回退沙盒目录）。
        // module：主画布=整个FEMO脚本；模块子画布=只跑该模块（嵌套点路径）。
        body: JSON.stringify({
          femo: femo,
          scriptPath: effectiveSavedPath || undefined,
          module: debugModule,
        }),
        signal: controller.signal,
      });
      if (!resp.ok || !resp.body) {
        const detail = await resp.json().catch(() => ({}));
        throw new Error(detail.error || `HTTP ${resp.status}`);
      }
      const reader = resp.body.getReader();
      const decoder = new TextDecoder();
      let buf = '';
      let sawRunOutcome = false;   // 是否见过任何轮次结局——区分「真崩溃」与
                                   // 「max_steps 等非 completed 结局」（CLI 退出码
                                   // 只表达后者，不能当异常报）
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        let idx;
        while ((idx = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, idx).trim();
          buf = buf.slice(idx + 1);
          if (!line) continue;
          let rec;
          try { rec = JSON.parse(line); } catch { continue; }
          if (rec.kind === 'run_end') sawRunOutcome = true;
          if (rec.kind === 'debug_done') {
            if (rec.exitCode !== 0 && !sawRunOutcome) {
              pushDebug('error', '调试', `调试进程异常退出（code=${rec.exitCode}），详见宿主控制台 [femo-debug:stderr]`);
            }
            continue;
          }
          const entry = debugRecToLine(rec);
          if (entry) pushDebug(entry.level, entry.kind, entry.text);
        }
      }
    } catch (err) {
      if (err?.name !== 'AbortError') {
        pushDebug('error', '调试', `调试干跑失败：${err?.message ?? err}`);
      }
    } finally {
      debugRunAbortRef.current = null;
      setDebugRunning(false);
    }
  }, [plugin, femoText, pushDebug]);

  // 【2026-08-30 状态实时化】只关 run-scoped 的独立模式流（/api/run/<id>/stream，
  // 运行结束=流终，不关会被 EventSource 当 404 反复重连）；插件模式
  // /femo-plugin/events 是页面级常驻广播——连接必须保留才能收到后续场次事件
  // （flow_start/flow_paused 等），关了就退回「外部启动运行看不见」的老坑。
  const closeRunScopedSse = useCallback(() => {
    const es = eventSourceRef.current;
    if (es && !String(es.url ?? '').includes('/femo-plugin/events')) {
      es.close();
      eventSourceRef.current = null;
    }
  }, []);

  // ═══ 浮层弹出裁决（2026-09-11 v9 · 刷新恢复浮层风暴修复）═══
  // 用户点名：①挂起态刷页面=什么都不弹（此前历史 human_wait 重放帧被当活事件，
  // 把整场弹过的输入浮层"走马灯"一遍）；②运行态刷页面=只弹"当前在跑的节点"，
  // 有人类输入则优先人类输入。三个门（缺一不可）：
  //  - 门一（帧源）：只有"活帧"能弹——replay/_replayed 追平帧一律只恢复状态；
  //  - 门二（场态）：只有本次真在跑才弹（挂起/空闲=零浮层，不再依赖宿主是否
  //    清了 waitingHuman）；
  //  - 门三（目标）：接通时的浮层由 /session-state 权威快照指定——人类等待
  //    快照优先，否则引擎 checkpoint（=进入节点前记录的位置，运行中即当前节点）。
  const waitingRestoreRef = useRef(null);    // 已恢复过的 waitKey（防重复弹人类气泡）
  const currentNodePopRef = useRef(null);    // 已自弹过的当前节点 label（防重复弹节点浮层）
  const canPopOverlay = useCallback(
    () => !plugin || flowStatusRef.current === 'running',
    [plugin],
  );

  /** 按 label 定位节点（可跨画布：命中子画布节点即切到该画布，与 module_enter
   *  同款导航）。画布与 flowStore 都还没灌到 → 返回 null，由调用方等下一次提交重试。
   *  label 双形态匹配（`[开场]` / `开场`）——与断点高亮 effect 同口径，兼容存量
   *  记录里不带方括号的 label。 */
  const findNodeByLabel = useCallback((label) => {
    if (!label) return null;
    const hit = (n) => n.label === label || '[' + label + ']' === n.label;
    let node = nodesRef.current.find(hit);
    if (!node) {
      const ownerFlow = flowStoreRef.current.find((f) => f.nodes?.some(hit));
      if (ownerFlow) {
        node = ownerFlow.nodes.find(hit);
        if (
          Array.isArray(ownerFlow.path) &&
          ownerFlow.path.join('/') !== locationPathRef.current.join('/')
        ) {
          console.log('[FEMO] 接通恢复：节点在其它画布，自动切换:', label, '→', ownerFlow.path.join('/'));
          saveAndNavigateRef.current(ownerFlow.path);
        }
      }
    }
    return node || null;
  }, []);

  /** 人类等待快照 → 画布恢复（nodeStates + 独立账本 + 高亮 + 弹输入气泡）。
   *  【2026-09-06 刷新恢复】宿主 session-state 的 waitingHuman 是权威源（SSE
   *  重放环可能已不含 human_wait）；waitKey 记账防重复弹（用户关掉后不再自弹，
   *  引擎重新等待会有新 waitKey 走活事件路径）。画布未灌好时不记账、静默返回，
   *  由调用方等 nodes/flowStore 下一次提交重试。 */
  const restoreHumanWait = useCallback((wh) => {
    if (!wh || !wh.nodeName || !wh.waitKey) return;
    if (waitingRestoreRef.current === wh.waitKey) return;   // 已恢复过：不重复弹
    const node = findNodeByLabel(wh.nodeName);
    if (!node) return; // 画布/flowStore 尚未灌好：等下一次依赖变化重试
    waitingRestoreRef.current = wh.waitKey;
    const nid = node.id;
    setNodeStates((prev) => ({
      ...prev,
      [nid]: {
        ...prev[nid],
        status: 'human_wait',
        type: 'human',
        wait_key: wh.waitKey || '',
        context: wh.context || '',
        memory: wh.memory || '',
        showprompt: wh.showprompt || null,
        prompt: wh.prompt || '',
        outVars: Array.isArray(wh.outVars) ? wh.outVars : [],
        inputError: null,
      },
    }));
    // 快照恢复同样写独立账本：否则随后任何 AI 实例事件都会把恢复出来的
    // human_wait 状态冲掉（与 SSE 正常路径同款常驻保障）
    setHumanWaitsBoth((prev) => ({
      ...prev,
      [nid]: {
        wait_key: wh.waitKey || '',
        context: wh.context || '',
        memory: wh.memory || '',
        showprompt: wh.showprompt || null,
        prompt: wh.prompt || '',
        outVars: Array.isArray(wh.outVars) ? wh.outVars : [],
        inputError: null,
      },
    }));
    setActiveNodeIds((prev) => new Set([...prev, nid]));
    setBubbleOverlay({ nodeId: nid });
    console.log('[FEMOEditor] waitingHuman 快照恢复:', wh.nodeName, wh.waitKey);
  }, [findNodeByLabel, setHumanWaitsBoth]);

  /** 接通时弹"当前在跑的节点"浮层（运行态刷页面/手机切回重连的唯一自动浮层）。
   *  label 记账：同一节点同一页只自弹一次——用户关掉后不再自弹；跑到下一个
   *  节点=新 label，下次接通才再弹。非 action 节点（网关/模块/特殊节点）不弹
   *  （浮层只渲染 action 节点，弹了也是空白框）。画布未就绪则不记账，由调用方
   *  等 nodes/flowStore 下一次提交重试。 */
  const popCurrentNode = useCallback((label) => {
    if (!label || currentNodePopRef.current === label) return;
    const node = findNodeByLabel(label);
    if (!node) return;                            // 画布未就绪：等下一次提交重试
    currentNodePopRef.current = label;            // 找到即记账（非 action 也不再重试）
    if (node.type !== 'action') return;
    setBubbleOverlay({ nodeId: node.id });
    console.log('[FEMOEditor] 接通恢复：弹出当前运行节点浮层:', label);
    pushDebug('info', '恢复', `接通：弹出当前运行节点「${label}」`);
  }, [findNodeByLabel, pushDebug]);

  /** 浮层跟随运行（B 规则，2026-09-11 用户点名）：
   *  **浮层已开着**时，运行进入下一个节点就切到那个节点；浮层关着则完全不动。
   *  唯一例外=人类等待：human_wait 一律自动弹开（即使原本关着，见 handleWorkflowEvent
   *  的弹泡点）——人类输入要花时间，不能等用户自己去点。
   *  人类等待挂起期间不让位：par 并发下 AI 分支照常推进，人类输入框优先（用户口径）。
   *  追平帧（replay/_replayed）与挂起/空闲态照旧不动作（沿用同一套门卫）。 */
  const followRunningNode = useCallback((label, nodeId) => {
    if (nodeId === undefined || nodeId === null) return;
    if (!canPopOverlay()) return;                                  // 门二：挂起/空闲不弹
    if (bubbleOverlayRef.current === null) return;                 // B：关着就不打扰
    if (Object.keys(humanWaitsRef.current).length > 0) return;     // par：人类输入优先，不让位
    if (bubbleOverlayRef.current.nodeId === nodeId) return;        // 已在该节点
    currentNodePopRef.current = label ?? currentNodePopRef.current; // 与接通弹点的记账同源
    setBubbleOverlay({ nodeId });
    console.log('[FEMOEditor] 浮层跟随运行:', label);
  }, [canPopOverlay]);

  // ── 处理工作流事件 ──
const handleWorkflowEvent = useCallback((evt) => {
  if (evt.type !== 'heartbeat') {
    console.log('[SSE event]', evt);
    console.log('[handleWorkflowEvent] 收到事件', evt);
  }
  // 【变量世界记录（2026-09-24）】宿主 Variable API 定向供给（引擎 func_result/
  // assign_result/checkpoint 在宿主侧改走 variable-api.mjs 归一分发、不再进
  // 通用代播，dsh engine-events 以 variable_record 补回画布供给）。翻译回引擎
  // 事件形状，复用下方既有分支（调试窗摘要、节点匹配、In/Out 气泡全部照旧）；
  // 独立模式直连引擎仍收原生 func_result/assign_result，两路并存。
  // 【checkpoint 活供给（2026-09-23 补全，用户令「画布上会显示断点」）】宿主
  // 以 brief 档上线 checkpoint（位置+label，变量世界整包 state 不外发）——
  // 画布此前对 checkpoint 事件零消费（断点显示只靠 /session-state 拉），现
  // 由 variable_record 实时驱动断点/当前节点高亮：运行中=当前节点、挂起后
  // 留在原地=断点标记。
  let { type, data } = evt;
  if (type === 'variable_record') {
    const r = (data && typeof data === 'object') ? data : {};
    if (r.kind === 'checkpoint') {
      const label = mainCheckpointLabel(r.checkpoints);
      if (label) {
        const node = findNodeByLabel(label);
        if (node) setActiveNodeIds(new Set([node.id]));
      }
      return;
    }
    if (r.kind !== 'func_result' && r.kind !== 'assign_result') return;
    type = r.kind;
    data = { ...r, node_name: r.node, job_id: r.job_id ?? r.jobId };
  }
    console.log('[SSE event]', evt);

    // 无需节点匹配的事件：直接处理或忽略
    if (type === 'heartbeat' || type === 'step') return;
    // femo_stream=聊天流/投影窗直播帧（stream-store 消费），画布不使用——
    // 全局 SSE 里帧量大且多无 node_name，不过滤会每帧刷告警（2026-08-28 降噪）。
    if (type === 'femo_stream') return;
    // 【A4 前端半场（§11.1）】插件模式按会话过滤：引擎事件信封带 sid
    // （bridge make_event_callback 注入 job_id，宿主补 sid）——非本会话的
    // 事件整条丢弃（跨会话不串台）。独立模式无 sid 恒接受。
    if (plugin && data && data.sid !== undefined && data.sid !== sessionId) return;
    // 当前 Job 号实时跟随（所有带 job_id 的事件统一在此捕获——run_state 快照、
    // flow_start/flow_paused 信封全都带；见 pluginJobId 声明处注释）。
    if (plugin && data && data.job_id !== undefined) {
      const jid = Number(data.job_id);
      if (Number.isFinite(jid) && jid > 0) setPluginJobId(jid);
    }

    // ═══ 调试窗口喂食（2026-09-07）═══
    // 放在会话过滤之后（别的会话的事件不进本窗口）、节点匹配关卡之前
    // （匹配不到节点的报错过去在这里被整条吞掉，日志流里至少留得住痕）。
    // summarizeDebugEvent 返回 null（内部信号）不喂；数组（compile_warnings）
    // 逐条喂。
    {
      const sum = summarizeDebugEvent(type, data);
      if (Array.isArray(sum)) sum.forEach((s) => pushDebug(s.level, type, s.text));
      else if (sum) pushDebug(sum.level, type, sum.text);
    }
    // ═══ 引擎直连·观演路由（刀2，2026-10-05）═══
    // 直连帧不带宿主章（sid），天然全局；按场分派：跟随场=编辑稿这一版 →
    // 既有链路原样走（return false 放行）；不是 → 喂观演镜像（编辑现场零
    // 触碰）；别家的场 → 只进过上面的调试窗，这里安静丢弃。引擎脸没接通时
    // 路由不接管（一切照旧——过渡期宿主转播帧继续走老路）。
    {
      const route = engineRouteRef.current;
      if (route && route(type, data, evt)) return;
    }
    // 直连原生 checkpoint 帧（不经宿主 Variable API 翻译的正身形状，与
    // variable_record brief 同名字段）：断点标签→编辑图亮点，运行中=当前
    // 节点、挂起后留在原地=断点。观演路线已在上面分派走。
    if (type === 'checkpoint') {
      const label = mainCheckpointLabel(data?.checkpoints);
      if (label) {
        const node = findNodeByLabel(label);
        if (node) setActiveNodeIds(new Set([node.id]));
      }
      return;
    }
    // 【2026-09-24 假 warn 消音（用户点名）】ai_request（料包走 mailbox 后只剩
    // 记账价值）与 femo_actor_usage（宿主角色占用圆环旁路帧）画布均无消费者
    // ——原本一个坠进「收到未知事件类型」、一个坠进「事件缺少 node_name」
    // 两处 console.warn，每场必响、淹没真错误。在节点匹配关卡前显式忽略
    // （调试窗一侧已由 summarize 的 skip 名单静音）。
    if (type === 'ai_request' || type === 'femo_actor_usage') return;
    if (type === 'run_state') {
      // 【flowStatus 快照驱动（§11.2）】状态判定以宿主广播的快照为准
      // （B7 死于结构：不再有本地兜底覆盖）。
      const s = data?.state;
      if (s !== 'running') clearPauseConfirmTimer();   // 引擎确认到达（或终态校正）——撤暂停确认计时器
      if (s === 'running') setFlowStatus('running');
      else if (s === 'suspended') setFlowStatus('paused');
      else if (s === 'finished' || s === 'failed') setFlowStatus('idle');
      return;
    }
    // 【刷新恢复缓冲（2026-09-06）】画布尚未从会话快照恢复（applyFEMOText
    // 未灌 nodes/flowStore）时，需要节点匹配的事件必然匹配失败被丢弃——
    // 刷新后运行中小气泡尽失的直接原因。入队（标记 _replayed：重放的
    // human_wait/node_retry 只恢复状态不自动弹气泡——已结束场次的残留
    // human_wait 在环里会被重放，无脑弹会鬼影），恢复完成后按序补放。
    if (plugin && !restoreDoneRef.current) {
      const nodeScoped = !['flow_start', 'flow_done', 'flow_paused', 'done', 'module_enter', 'module_exit', 'flow_error', 'notify_author'].includes(type);
      if (nodeScoped) {
        // 缓冲上限对齐宿主重放环（sse-core cap400）：恢复面长期不可得时缓冲不无界涨。
        if (pendingReplayRef.current.length >= 400) pendingReplayRef.current.shift();
        pendingReplayRef.current.push({ ...evt, _replayed: true });
        return;
      }
    }
    // 【D3 收尾（§十四.2）】flow_error/notify_author 不依赖节点匹配：
    // 错误类事件可能无 node_name（worker 构造期异常）或节点不在当前画布
    // （模块/网关），旧白名单会把它们在匹配关卡整条吞掉（连 alert 都到不了
    // ——错误静默消失）。信封化后（宿主 §6.2.12）这两类直接下行走展示面。
    const needsNodeMatch = !['flow_start', 'flow_done', 'flow_paused', 'done', 'module_enter', 'module_exit', 'flow_error', 'notify_author'].includes(type);

    let matchedNode = null;
    let nodeId = undefined;

    if (needsNodeMatch) {
      const actionName = data?.node_name;
      if (!actionName) {
        console.warn('[FEMO] 事件缺少 node_name:', type, data);
        return;
      }
      const currentNodes = nodesRef.current;
      matchedNode = currentNodes.find((n) => n.label === actionName);
      if (!matchedNode) {
        // 跨画布兜底（2026-09-06）：job_resume 恢复运行时引擎**不重发
        // module_enter**（模块栈引擎内部静默恢复）——画布还停在主流程，而
        // 事件节点（如 human_wait 的 [wolf_discuss]）在模块子画布里，旧逻辑
        // 在此直接丢弃整条事件：wait_key 不落、气泡不弹，人类输入凭空失效。
        // 按 label 从 flowStore 全局找节点；找到就切到它所在的画布（与
        // module_enter 同款导航）再应用事件，nodeId 在 flowStore 往返中稳定。
        const ownerFlow = flowStoreRef.current.find(
          (f) => f.nodes?.some((n) => n.label === actionName)
        );
        if (ownerFlow) {
          const ownerNode = ownerFlow.nodes.find((n) => n.label === actionName);
          nodeId = ownerNode.id;
          matchedNode = ownerNode;
          if (
            Array.isArray(ownerFlow.path) &&
            ownerFlow.path.join('/') !== locationPathRef.current.join('/')
          ) {
            console.log('[FEMO] 节点在其它画布，自动切换:', actionName, '→', ownerFlow.path.join('/'));
            saveAndNavigateRef.current(ownerFlow.path);
          }
        } else {
          console.error(
            `[FEMO Editor] 无法匹配节点 "${actionName}"\n` +
            `画布上的所有 action 节点如下：\n` +
            currentNodes
              .filter(n => n.type === 'action')
              .map(n => `  name="${actionStore.find(a => a.id === n.actionId)?.name || '?'}", label="${n.label}", id="${n.id}"`)
              .join('\n')
          );
          return;
        }
      }
      nodeId = matchedNode.id;
    }
    console.log('[handleWorkflowEvent] type:', type, 'nodeId:', nodeId, 'matchedNode:', matchedNode?.label);

    switch (type) {
      case 'module_enter': {
        const enterName = data.module_name;
        // [femo-diag] SSE 导航事件会切换画布路径——跨会话串扰时这里是第一现场
        try { console.log('[femo-diag] evt module_enter module=' + enterName + ' dataSid=' + (data?.sessionId ?? 'none')); } catch {}
        console.log('[module_enter] module_name:', enterName, 'moduleStack:', [...moduleStackRef.current]);
        moduleStackRef.current.push(enterName);
        const targetModule = moduleStoreRef.current.find(m => m.name === enterName);
        if (targetModule) {
          console.log('[module_enter] 切换到画布:', targetModule.path);
          saveAndNavigateRef.current(targetModule.path);
        } else {
          console.warn('[module_enter] 模块未找到:', enterName, 'moduleStore:', moduleStoreRef.current.map(m => m.name));
        }
        break;
      }

      case 'module_exit': {
        const exitName = data.module_name;
        console.log('[module_exit] module_name:', exitName, 'moduleStack:', [...moduleStackRef.current]);
        moduleStackRef.current.pop();
        const stackTop = moduleStackRef.current[moduleStackRef.current.length - 1];
        if (stackTop) {
          const parentMod = moduleStoreRef.current.find(m => m.name === stackTop);
          if (parentMod) {
            console.log('[module_exit] 回到栈顶模块:', parentMod.path);
            saveAndNavigateRef.current(parentMod.path);
          } else {
            console.warn('[module_exit] 栈顶模块未找到:', stackTop, '，回主流程');
            saveAndNavigateRef.current(['mainflow']);
          }
        } else {
          console.log('[module_exit] 栈空，回主流程');
          saveAndNavigateRef.current(['mainflow']);
        }
        break;
      }

      case 'node_start':
        // 节点开始运行
        setActiveNodeIds(prev => new Set([...prev, nodeId]));
        setNodeStates((prev) => ({
          ...prev,
          [nodeId]: {
            ...prev[nodeId],
            status:
              data.node_type === 'ai'
                ? 'ai_streaming'
                : data.node_type === 'human'
                ? 'human_wait'
                : 'running',
            type: data.node_type,
            prompt: data.prompt || prev[nodeId]?.prompt || '',
            streamingText: '',
            output: '',
            history: data.history || prev[nodeId]?.history || [],
          },
        }));
        // 【B 规则】浮层开着就跟到本节点；关着不动（人类等待那条例外在 human_wait
        // 弹泡点里，永远自动弹开）。追平帧不跟随——历史推进不许带动浮层。
        if (!isCatchUpFrame(evt)) followRunningNode(matchedNode?.label ?? data?.node_name, nodeId);
        break;

      case 'ai_token':
        // AI 流式输出 token
        setNodeStates((prev) => {
          const existing = prev[nodeId] || {};
          return {
            ...prev,
            [nodeId]: {
              ...existing,
              status: 'ai_streaming',
              streamingText: (existing.streamingText || '') + data.token,
            },
          };
        });
        break;

      case 'ai_done':
        // AI 输出完成
        setActiveNodeIds(prev => {
          const next = new Set(prev);
          next.delete(nodeId);
          return next;
        });
        // 清除该节点的错误标记（如果有）
        setErrorNodeIds(prev => {
          const next = new Set(prev);
          next.delete(nodeId);
          return next;
        });
        setNodeStates((prev) => {
          const existing = prev[nodeId] || {};
          return {
            ...prev,
            [nodeId]: {
              ...existing,
              status: 'ai_done',
              output: data.output || existing.streamingText,
              streamingText: '',
            },
          };
        });
        break;

case 'human_wait':
  console.log('[human_wait] 收到的 data:', data);
  console.log('[human_wait] out_vars:', data.out_vars);
  setActiveNodeIds(prev => new Set([...prev, nodeId]));
  setNodeStates((prev) => ({
    ...prev,
    [nodeId]: {
      ...prev[nodeId],
      status: 'human_wait',
      type: 'human',
      wait_key: data.wait_key || '',  // ← 这行必须有
      context: data.context || '',
      memory: data.memory || '',
      showprompt: data.showprompt || null,
      prompt: data.prompt || prev[nodeId]?.prompt || '',
      outVars: data.out_vars || [],
      inputError: null, // 新一轮等待：清掉上一轮的拒绝/失败红条
    },
  }));
  // 【浮层门卫（2026-09-11 v9）】活帧才弹、且本次在跑才弹——追平帧（宿主重放/
  // 前端补放）只恢复状态；挂起/空闲态零浮层（用户点名）。
  if (!isCatchUpFrame(evt) && canPopOverlay()) setBubbleOverlay({ nodeId });
  // 独立账本：par 并发时 AI 实例事件会覆盖 nodeStates[nodeId]（同 node_id），
  // 人类等待载荷存在 humanWaits 里不被冲掉（气泡常驻的依据）。
  setHumanWaitsBoth((prev) => ({
    ...prev,
    [nodeId]: {
      wait_key: data.wait_key || '',
      context: data.context || '',
      memory: data.memory || '',
      showprompt: data.showprompt || null,
      prompt: data.prompt || prev[nodeId]?.prompt || '',
      outVars: data.out_vars || [],
      inputError: null,
    },
  }));
  break;

case 'node_retry': {
  // 人类输入被引擎拒绝（target='human'，原 human_input_error 迁移，v4 §8.4）：
  // 重新打开输入框并显示错误信息。target='ai' 的重试显示由既有 ai_retry 承担，
  // 画布对它不依赖此事件（忽略，零回归）。
  if (data.target !== 'human') break;
  console.log('[node_retry] 收到的 data:', data);
  const retryError = Array.isArray(data.error) ? (data.error[0] || '') : (data.error || '');
  setActiveNodeIds(prev => new Set([...prev, nodeId]));
  setNodeStates((prev) => ({
    ...prev,
    [nodeId]: {
      ...prev[nodeId],
      status: 'human_wait',
      type: 'human',
      wait_key: data.wait_key || prev[nodeId]?.wait_key || '',
      inputError: retryError || data.feedback || '输入无效，请重新输入',
      outVars: prev[nodeId]?.outVars || [],
    },
  }));
  // 浮层门卫与 human_wait 同款：追平帧（历史 node_retry）不弹、挂起/空闲不弹。
  if (!isCatchUpFrame(evt) && canPopOverlay()) setBubbleOverlay({ nodeId });
  // node_retry（human）= 同一等待的重新打开：同步独立账本的 wait_key/错误条
  setHumanWaitsBoth((prev) => ({
    ...prev,
    [nodeId]: {
      ...(prev[nodeId] || {}),
      wait_key: data.wait_key || prev[nodeId]?.wait_key || '',
      inputError: retryError || data.feedback || '输入无效，请重新输入',
    },
  }));
  break;
}

      case 'context_ready':
        setNodeStates((prev) => {
          const existing = prev[nodeId] || {};
          return {
            ...prev,
            [nodeId]: {
              ...existing,
              context: data.context || '',
              showprompt: data.showprompt || null,
              actor_name: data.actor_name || 'AI',
            },
          };
        });
        break;

      case 'human_done':
        // 人类输入完成
        setActiveNodeIds(prev => {
          const next = new Set(prev);
          next.delete(nodeId);
          return next;
        });
        // 清除该节点的错误标记（如果有）
        setErrorNodeIds(prev => {
          const next = new Set(prev);
          next.delete(nodeId);
          return next;
        });
        setNodeStates((prev) => {
          const existing = prev[nodeId] || {};
          return {
            ...prev,
            [nodeId]: {
              ...existing,
              status: 'human_done',
              output: data.input || '',
            },
          };
        });
        // 人类实例已交卷：撤下常驻输入面板（par 并发时 AI 分支继续显示）
        setHumanWaitsBoth((prev) => {
          if (!(nodeId in prev)) return prev;
          const next = { ...prev };
          delete next[nodeId];
          return next;
        });
        break;

      case 'func_result':
        // 函数执行结果
        setActiveNodeIds(prev => {
          const next = new Set(prev);
          next.delete(nodeId);
          return next;
        });
        // 清除错误标记
        setErrorNodeIds(prev => {
          const next = new Set(prev);
          next.delete(nodeId);
          return next;
        });
        setNodeStates((prev) => {
          // in/out 结构化留存（气泡 In/Out 面板）；output 兜底转字符串防对象直渲染
          const ins = (data.input && typeof data.input === 'object' && !Array.isArray(data.input))
            ? data.input : null;
          const outs = (data.output && typeof data.output === 'object' && !Array.isArray(data.output))
            ? data.output : null;
          return {
            ...prev,
            [nodeId]: {
              ...prev[nodeId],
              status: 'done',
              type: 'func',
              output: typeof data.output === 'string'
                ? data.output
                : (data.output == null ? '' : JSON.stringify(data.output, null, 2)),
              ins,
              outs,
            },
          };
        });
        break;

      case 'assign_result':
        // 赋值结果
        setActiveNodeIds(prev => {
          const next = new Set(prev);
          next.delete(nodeId);
          return next;
        });
        // 清除错误标记
        setErrorNodeIds(prev => {
          const next = new Set(prev);
          next.delete(nodeId);
          return next;
        });
        setNodeStates((prev) => {
          // in（每条赋值实际喂入的值）/out（赋值后变量值）结构化留存——气泡 In/Out 面板
          const ins = (data.input && typeof data.input === 'object' && !Array.isArray(data.input))
            ? data.input : null;
          const outs = (data.output && typeof data.output === 'object' && !Array.isArray(data.output))
            ? data.output : null;
          return {
            ...prev,
            [nodeId]: {
              ...prev[nodeId],
              status: 'done',
              type: 'assign',
              output:
                typeof data.output === 'string'
                  ? data.output
                  : JSON.stringify(data.output, null, 2),
              ins,
              outs,
            },
          };
        });
        break;

      case 'notice_done':
        // 公告节点收尾（瞬时节点发完成事件，与 func/assign 同模式）——
        // 不发则画布呼吸灯卡「运行中」直到 flow_done
        setActiveNodeIds(prev => {
          const next = new Set(prev);
          next.delete(nodeId);
          return next;
        });
        // 清除错误标记
        setErrorNodeIds(prev => {
          const next = new Set(prev);
          next.delete(nodeId);
          return next;
        });
        setNodeStates((prev) => ({
          ...prev,
          [nodeId]: {
            ...prev[nodeId],
            status: 'done',
            type: 'notice',
            output: data.text || '',
          },
        }));
        break;


      case 'flow_start': {
        // 【2026-08-30 状态实时化】任何来源的启动运行（本页/电脑端/AI/断点续跑）
        // 都把按钮切进运行态——SSE 常驻后本页靠它跟上外部启动运行。
        // 【2026-09-11 v9】但**追平帧不驱动运行态**：历史 flow_start（挂起前
        // 那一次留下的重放帧）不代表"现在在跑"，旧写法会把挂起态的刷新页点成
        // 运行态（浮层门卫失守、按钮也跟着错）。运行态由权威源裁决：
        // /session-state 的 running、run_state 广播、本页的运行时回调。
        if (!isCatchUpFrame(evt)) setFlowStatus('running');
        setNodeStates({});
        setActiveNodeIds(new Set());
        // 新场次启动运行：上一次残留的人类等待一并清账（等待随引擎重启作废）
        setHumanWaitsBoth({});
        break;
      }

      case 'flow_paused':
        // 暂停=挂起（可续跑）：断点保留在引擎 runs 档案——按钮回「继续」态。
        // paused/pausedByUser 判定已退役（pause 语义 §11.2）。
        clearPauseConfirmTimer();   // 引擎确认到达——撤暂停确认计时器（2026-09-07）
        setFlowStatus('paused');
        setActiveNodeIds(new Set());
        closeRunScopedSse();
        // ★ 运行中断：清空模块栈，回主流程
        moduleStackRef.current = [];
        saveAndNavigateRef.current(['mainflow']);
        // 挂起时引擎清 waiting_human（等待作废，续跑会带新 wait_key 重发
        // human_wait）——撤下面板防用户往死等待里打字
        setHumanWaitsBoth({});
        break;

      case 'flow_done':
        // 工作流执行完成（host 已清 checkpoint → 回「运行」态）
        setFlowStatus('idle');
        // 找到 END 节点，呼吸灯停在 END
        const endNode = nodesRef.current.find(
          n => n.type === 'special' && n.specialType === 'END'
        );
        setActiveNodeIds(new Set(endNode ? [endNode.id] : []));
        closeRunScopedSse();
        // ★ 运行结束：清空模块栈，回主流程
        moduleStackRef.current = [];
        saveAndNavigateRef.current(['mainflow']);
        // 终态：不再有活着的引擎等待，撤下常驻人类输入面板
        setHumanWaitsBoth({});
        break;
        // break; // 已退役（观察期 2026-09-26 死代码排查）：不可达的第二个 break（笔误）

      case 'flow_error':
        // 工作流出错（Job failed 终态路径）：nodeId 匹配得到就标红节点
        // （其他分支继续运行）；匹配不到（构造期异常/跨画布）也必须把错误
        // 说出来——D3 之后本 case 不再被匹配关卡拦截。
        if (nodeId) {
          // 标记为错误节点（独立集合，确保变红）
          setErrorNodeIds(prev => new Set([...prev, nodeId]));
          // 同时更新节点状态
          setNodeStates(prev => ({
            ...prev,
            [nodeId]: { ...prev[nodeId], status: 'error' },
          }));
          // 确保该节点仍在活跃集合中（可能有并发分支还在跑）
          setActiveNodeIds(prev => new Set([...prev, nodeId]));
        }
        alert('❌ FEMO 运行出错: ' + (data.error || '未知错误'));
        // ★ 出错时清空模块栈（不切画布，让用户看错误）
        moduleStackRef.current = [];
        break;

      case 'notify_author':
        // 「通知作者」信号（错误链路 v4）：宿主已走三通道（femo-run 工具
        // 返回/聊天窗提醒/错误面板），画布只留痕不打扰（不 alert 不标红——
        // 重试类通知后节点可能自愈，标红会留假阳性）。
        console.log('[notify_author]', data?.level ?? '', data?.message ?? data);
        break;

      case 'bridge_run_ended':
        // 整场运行终止信号（引擎 worker 每场必发）：正常结束 ok=true 时
        // flow_done 已复位，这里不重复动（别清掉 flow_done 点亮的 END 呼吸灯）；
        // 异常崩溃 ok=false 时 flow_error 只标红节点不复位 flowStatus——
        // 前端会永远卡 running，后续「运行」全被本组件守卫拒绝
        // （2026-08-29 NameError 卡死事故：编辑器假死只能靠刷新解）。
        if (data?.ok === false) {
          setFlowStatus('idle');
          setActiveNodeIds(new Set());
          moduleStackRef.current = [];
        }
        // 整场终止：引擎等待全部作废，撤下常驻人类输入面板（正常结束路径
        // flow_done 已清，这里兜异常崩溃路径）
        setHumanWaitsBoth({});
        break;

      case 'done':
        // SSE 流结束标记（后端 event_generator 结束时发送）
        setFlowStatus('idle');
        // 清空所有活跃节点（done 事件不携带具体节点信息）
        setActiveNodeIds(new Set());
        // 流终了=本次收尾，等待账本不会还有活口（flow_done/bridge_run_ended
        // 已清）；再兜一次防鬼影输入框
        setHumanWaitsBoth({});
        if (eventSourceRef.current) {
          eventSourceRef.current.close();
          eventSourceRef.current = null;
        }
        // ★ 运行结束：清空模块栈，回主流程
        moduleStackRef.current = [];
        saveAndNavigateRef.current(['mainflow']);
        break;

      default:
        console.warn('[FEMO] 收到未知事件类型:', type, data);
        break;
    }
  }, [closeRunScopedSse, clearPauseConfirmTimer, pushDebug, findNodeByLabel]);

  // 连接插件 SSE 广播（运行中打开标签页也实时接入；已连接则先关闭重连）。
  // 【已退役-观察期（刀2，2026-10-05）】宿主 SSE 转播订阅退役——画布改直连
  // 引擎（connectEngine，观察者身份全收）；按会话裁剪的耳朵换成引擎全场。
  // 函数保留观察，调用点已拔；观察期无回归后随批次删除。
  const connectSse = useCallback(() => {
    if (eventSourceRef.current) {
      eventSourceRef.current.close();
      eventSourceRef.current = null;
    }
    const es = new EventSource('/femo-plugin/events');
    eventSourceRef.current = es;
    es.onopen = () => {
      // 【2026-09-06 多端状态统一】接通/重连即拉权威快照校准 flowStatus：
      // host /events 的重放缓冲只有 100 条，长跑FEMO脚本一开跑就把 run_state
      // 快照挤出去——手机/睡眠唤醒等后连设备靠重放学不到状态切换，按钮会
      // 卡在旧态（桌面端点了暂停→挂起，手机端不知道，右上角没有「从头」）。
      // 判定与恢复 effect 同源：running→运行；有断点→继续+从头；否则运行。
      // 【2026-09-11 v9】同一份快照兼作"接通浮层裁决"输入：重放帧一律不弹
      // （宿主 replay 标记），接通这一刻该弹什么由它说了算——运行中=人类等待
      // 优先、否则弹当前节点；挂起/空闲=零浮层。每次接通都记一条（seq 递增），
      // label/waitKey 记账保证同一目标不重复弹。
      if (Date.now() - lastActionAtRef.current < 8000) return; // 本地刚操作过：别闪回
      void (async () => {
        try {
          const resp = await fetch(`/femo-plugin/session-state?sessionId=${encodeURIComponent(sessionId)}`);
          const data = await resp.json().catch(() => null);
          if (!data || data.ok !== true) return;
          const hasCkpt = data.checkpoint && Object.keys(data.checkpoint).length > 0;
          setFlowStatus(data.running === true ? 'running' : (hasCkpt ? 'paused' : 'idle'));
          setAttachSnapshot({
            running: data.running === true,
            checkpoint: mainCheckpointLabel(data.checkpoint),
            waitingHuman: data.waitingHuman ?? null,
            seq: ++attachSeqRef.current,
          });
        } catch { /* 网络抖动：等下一次重连再校准 */ }
      })();
    };
    es.onmessage = (event) => {
      let evt;
      try {
        evt = JSON.parse(event.data);
      } catch (e) {
        console.error('SSE parse error:', e);
        return;
      }
      if (evt.type === 'heartbeat' || evt.type === 'connected') return;
      // 编译器页（2026-09-11）：diag feed 的引擎 print 行不进画布事件入口——
      // 那不是画布事件，进去只落 summarizeDebugEvent 的 default 分支。只认
      // tag='engine'（其余 diag 标签属宿主排障面，不该混进编译器页）。
      if (evt.type === 'femo_diag') { handleDiagFeed(evt.data); return; }
      handleWorkflowEvent(evt);
    };
    es.onerror = (event) => {
      // 【2026-08-30 状态实时化】出错不再自杀式关闭+重置 idle：EventSource
      // 浏览器自动重连，重连后 host /events 重放最近引擎事件自愈（运行中断连
      // 恢复后 flow_start 重放把按钮拉回运行态）——3081 重启窗口/网络抖动
      // 不再把运行态误判成 idle。
      console.error('[SSE] 连接出错，等待浏览器自动重连', event);
      pushDebug('warn', 'SSE', '连接出错，等待浏览器自动重连');
    };
  }, [handleWorkflowEvent, sessionId, pushDebug, handleDiagFeed]);

  // 卸载时关闭 SSE（切换标签页/关闭会话不残留连接）。
  useEffect(() => () => {
    if (eventSourceRef.current) {
      eventSourceRef.current.close();
      eventSourceRef.current = null;
    }
  }, []);

  // ═══ 引擎直连（画布直连引擎·刀2，2026-10-05）═══
  // 画布成为常驻引擎的一等客户端：事件流/开机校准/观演直连引擎 HTTP 面，
  // 宿主退回「告诉地址 + 远程时当透明管子」。显示面全走引擎；控制面边界
  // 不动——运行=宿主回调（守卫/record/挂载是宿主职责），停止/继续=引擎命令
  // 直发，人类输入=引擎命令直发（wait_key 引擎自己裁决）。
  const engineClientRef = useRef(null);
  const engineEventsRef = useRef(null);
  const engineWatchdogRef = useRef(null);
  const engineOfflineTimerRef = useRef(null);
  const engineFailRef = useRef(0);
  const pendingCalibrateRef = useRef(false);
  // 通路状态：直连（本机）| 转发（远程后备）| 重连中 | 离线——观演头与状态灯显示
  const [engineTransport, setEngineTransport] = useState('离线');
  const engineTransportRef = useRef('离线');
  engineTransportRef.current = engineTransport;
  const engineDirectRef = useRef(false);          // 引擎脸接通即 true（路由接管开关）
  // ── 视图登记制（多 job 下拉的铺垫）：当前视图 id + 登记表，切换机制只有一套 ──
  const [activeViewId, setActiveViewId] = useState('edit');   // 'edit' | 'job:<N>'
  const activeViewRef = useRef('edit');
  activeViewRef.current = activeViewId;
  const [watchJobId, setWatchJobId] = useState(null);          // 当前跟随的场
  const watchJobRef = useRef(null);   // 同步权威：engineCalibrate 直写（flush 同拍路由靠它，不等渲染）
  const [editMatchesJob, setEditMatchesJob] = useState(true);  // 跟随场=编辑稿这一版？
  const editMatchesJobRef = useRef(true);
  editMatchesJobRef.current = editMatchesJob;
  const [watchViews, setWatchViews] = useState({});            // 登记表 {'<jobId>': 观演条目}
  const watchViewsRef = useRef(watchViews);
  watchViewsRef.current = watchViews;
  const watchExitedRef = useRef(null);            // 用户手动退出的场：该场不自动再进（新场重置）
  const femoTextRef = useRef('');
  femoTextRef.current = femoText;
  const handleWorkflowEventRef = useRef(null);
  handleWorkflowEventRef.current = handleWorkflowEvent;
  const engineRouteRef = useRef(null);            // handleWorkflowEvent 的直连分派（渲染期赋值）
  // 校准竞态闸（2026-10-05 夹具实测抓到）：SSE 一开帧就到，而校准（清单→档案）
  // 要两个往返——这窗口里的帧既不能投编辑图（还没判「是不是同一版」）也没处投
  // 观演（登记表还没建）。照恢复期同款纪律：宁可排队，校准落定后按序重放。
  const engineCalibratedRef = useRef(false);
  const enginePendingRef = useRef([]);

  /** 观演视图登记（剧本与编辑稿不一致才建）：档案剧本→图解析一次，mirror 随事件涨。 */
  function ensureWatchView(job) {
    setWatchViews((prev) => {
      if (prev[job.job_id]) return prev;
      const next = { ...prev, [job.job_id]: {
        jobId: job.job_id,
        meta: { scriptName: job.script_name || '', hostRefs: job.host_refs || {} },
        graph: buildWatchGraph(job.script_text),
        mirror: { ...createWatchState(), status: job.state || 'idle' },
      } };
      // 登记表不封顶（2026-10-08 用户拍板「有多少收多少」）：runners 有几场
      // 登记几场；终局条目由用户手动切走（历史定格还在，不自动挤掉）。
      return next;
    });
  }

  /** 开机/重连校准：健康口(runners) → 清单 → 挑跟随场 → 档案。显示面的
   *  权威全在引擎内存真相——盘上台账的 running 会有大量僵尸（没人收尸的账），
   *  跟随只认 runners（2026-10-08 用户拍板「应该盯 runners，有多少收多少」）；
   *  老引擎/健康口没答=退回旧台账口径，零回归。 */
  async function engineCalibrate() {
    const client = engineClientRef.current;
    if (!client) return;
    const [jobs, h] = await Promise.all([
      client.listJobs().catch(() => []),
      client.health().catch(() => false),
    ]);
    const runners = (h && Array.isArray(h.runners)) ? h.runners : null;
    const target = runners ? pickFollowJob(runners, jobs, { hostGrid: '' })
                           : pickJob(jobs, { hostGrid: '' });
    if (!target) {
      // 引擎空闲：跟随目标摘除（观演登记表保留——历史定格还在）
      setWatchJobId(null);
      watchJobRef.current = null;
      setEditMatchesJob(true); editMatchesJobRef.current = true;
      engineDirectRef.current = true;
      if (activeViewRef.current !== 'edit') setActiveViewId('edit');
      engineCalibratedRef.current = true;
      const queued0 = enginePendingRef.current;
      enginePendingRef.current = [];
      for (const f of queued0) handleWorkflowEventRef.current?.({ type: f.type, data: f.data, replay: f.replay });
      return;
    }
    const full = await client.getJobState(target.job_id).catch(() => null);
    if (!full || full.state === undefined) {
      // 档案读不到（引擎刚散场/瞬时故障）：按未跟随放行（退化=旧行为），
      // 不让帧无限期压在缓冲里。
      watchJobRef.current = null;
      engineCalibratedRef.current = true;
      const queuedE = enginePendingRef.current;
      enginePendingRef.current = [];
      for (const f of queuedE) handleWorkflowEventRef.current?.({ type: f.type, data: f.data, replay: f.replay });
      return;
    }
    setWatchJobId(target.job_id);
    watchJobRef.current = target.job_id;   // 同步直写：flush 就在同一拍，路由立刻认场
    const matches = sameScriptText(full.script_text, femoTextRef.current);
    setEditMatchesJob(matches); editMatchesJobRef.current = matches;
    engineDirectRef.current = true;
    if (matches) {
      // 这场戏就是编辑稿这一版：校准编辑图按钮与断点亮点（与宿主快照校准同口径）
      setFlowStatus(full.state === 'running' ? 'running' : full.state === 'suspended' ? 'paused' : 'idle');
      const label = mainCheckpointLabel(full.checkpoint_labels || {});
      if (label) {
        const node = findNodeByLabel(label);
        if (node) setActiveNodeIds(new Set([node.id]));
      }
      if (activeViewRef.current !== 'edit') setActiveViewId('edit');
    } else {
      // 别家开的场/画的不是这一版：观演登记 + 自动进入（已拍板；手动退出过的场不扰）
      ensureWatchView(full);
      if (watchExitedRef.current !== target.job_id) setActiveViewId(`job:${target.job_id}`);
    }
    // runners 全量登记（2026-10-08「有多少收多少」）：除跟随目标外的每一场
    // 真在跑的戏都进观演下拉——只登记不抢屏；已登记的不重拉档案；拉不到的
    // 下轮校准（新场 flow_start 也触发）再来。老引擎无 runners 口=跳过。
    if (runners) {
      for (const rid of runners) {
        const ridN = Number(rid);
        if (!Number.isFinite(ridN) || ridN === Number(target.job_id)) continue;
        if (watchViewsRef.current[ridN]) continue;
        const f = await client.getJobState(ridN).catch(() => null);
        if (f && f.state !== undefined) ensureWatchView(f);
      }
    }
    // 校准落定：重放竞态窗里排队的帧（此刻「是不是同一版/登记表」都已就位，
    // 帧会按 routing 各归各家——观演进镜像，编辑稿的场走既有链路）
    engineCalibratedRef.current = true;
    const queued = enginePendingRef.current;
    enginePendingRef.current = [];
    for (const f of queued) handleWorkflowEventRef.current?.({ type: f.type, data: f.data, replay: f.replay });
  }

  /** 校准就绪闸：插件模式等画布从会话快照恢复完（编辑稿落定才判「是不是同一版」）。 */
  function engineCalibrateWhenReady() {
    if (!plugin || restoreDoneRef.current) { void engineCalibrate(); return; }
    pendingCalibrateRef.current = true;
  }

  /** 事件流接线（直连失败自动切伺候方透明转发——管子换人，协议还是引擎的）。 */
  function attachEngineEvents(client, disc, state) {
    return client.openEvents({
      onOpen: () => {
        state.opened = true;
        engineFailRef.current = 0;
        engineDirectRef.current = true;
        setEngineTransport(client.isRelay() ? '转发' : '直连');
        engineCalibrateWhenReady();
        // 兜底校准（恢复竞态双保险，幂等）
        setTimeout(() => engineCalibrateWhenReady(), 1500);
      },
      onFrame: (frame) => { handleWorkflowEventRef.current?.(frame); },
      onError: () => {
        // 浏览器自动重连管断线；「从没开过就一直错」=直连被拦（CSP/网络）——
        // 有转发路就切过去重连，语义不变（门0 的后备半场）。
        if (!state.opened && !client.isRelay() && disc.relay) {
          client.useRelay();
          engineEventsRef.current?.close();
          engineEventsRef.current = attachEngineEvents(client, disc, state);
        }
      },
    });
  }

  /** 连引擎：发现 → 客户端 → 观察者订阅 → 健康看门狗。显示面绝不代拉引擎。 */
  async function connectEngine() {
    clearTimeout(engineOfflineTimerRef.current);
    const disc = await discoverEngine();
    if (!disc) {
      engineDirectRef.current = false;
      setEngineTransport('离线');
      // 伺候方没给地址（引擎离线/无宿主伺候）：周期重问——任何宿主客户端的
      // 探活会顺手把引擎代拉回来，这里只等地址。
      engineOfflineTimerRef.current = setTimeout(() => { void connectEngine(); }, 15000);
      return;
    }
    const client = createEngineClient({
      base: disc.base, relay: disc.relay,
      onLog: (m) => pushDebug('info', '引擎', m),
    });
    engineClientRef.current = client;
    engineCalibratedRef.current = false;   // 新连接=重新校准（地址都可能换了）
    engineEventsRef.current?.close();
    const state = { opened: false };
    engineEventsRef.current = attachEngineEvents(client, disc, state);
    // 健康看门狗（投影页欠账判据的画布版）：问过没回×3=管道实死 → 重新发现
    // （引擎代拉重生可能换端口）+ 换新线。不用「多久没听到帧」——浏览器把
    // 后台页计时器冻到一分钟一拍，墙钟静默是假证据（投影页实测教训）。
    clearInterval(engineWatchdogRef.current);
    engineWatchdogRef.current = setInterval(async () => {
      const h = await client.health();
      if (!h) {
        engineFailRef.current += 1;
        if (engineFailRef.current >= 3) {
          engineFailRef.current = 0;
          engineDirectRef.current = false;
          setEngineTransport('重连中');
          engineEventsRef.current?.close();
          void connectEngine();
        }
        return;
      }
      engineFailRef.current = 0;
      if (engineTransportRef.current === '重连中') setEngineTransport(client.isRelay() ? '转发' : '直连');
      // 帧龄自愈（2026-10-08）：引擎心跳已是 JS 可见的 ping 数据帧（15s 一拍），
      // 健康口活着却长期无帧=直播线半死（TCP 无声断开，onerror 永不来）——
      // 关旧线原地重订（地址没变，不必重新发现）。判据是「同一条管子有没有
      // 帧」而非「多久没听到戏」：戏间歇本是常态，ping 不间歇；90s=连续六拍
      // 无帧，远超正常节拍又远短于「用户发现画布凉了」。老引擎心跳是注释行
      // （JS 看不见），健康口无 ssePing 标记就不启用，防误杀空转管道。
      if (h.ssePing && state.opened) {
        const lastAt = client.lastEventAt();
        if (lastAt > 0 && Date.now() - lastAt > 90000) {
          pushDebug('info', '引擎', '直播线 90 秒无帧（管道半死）——换新线重订');
          engineEventsRef.current?.close();
          engineEventsRef.current = attachEngineEvents(client, disc, state);
        }
      }
    }, 20000);
  }

  function engineTeardown() {
    clearInterval(engineWatchdogRef.current);
    clearTimeout(engineOfflineTimerRef.current);
    engineEventsRef.current?.close();
    engineEventsRef.current = null;
  }

  // 直连分派（handleWorkflowEvent 每帧问一次；返回 true=已接管）。规则：
  // 跟随场=编辑稿这一版 → 既有链路直走；不是 → 喂观演镜像（编辑现场零触碰）；
  // 别家的场 → 只进调试窗（喂食在分派之前），这里丢弃。新场 flow_start →
  // 重新校准（观演登记表自动长出/翻面）。
  engineRouteRef.current = (type, data, evt) => {
    if (!engineDirectRef.current) return false;   // 引擎脸没接通：一切照旧
    if (!engineCalibratedRef.current) {
      // 校准未落定：入缓冲（追平帧也照收——重放环可能正好在这窗口里补历史）
      if (enginePendingRef.current.length >= 400) enginePendingRef.current.shift();
      enginePendingRef.current.push({ type, data, replay: evt?.replay === true });
      return true;
    }
    const jid = Number(data?.job_id);
    const known = Number.isFinite(jid) && jid > 0;
    // 【观演原位版 2026-10-08】帧喂给登记表里对上号的观演条目（有登记才喂）：
    // 跟随场与其余 runners 的镜像都保持新鲜——切换视图零缺帧，不用等重连重放。
    const feedRegistered = () => {
      if (!known) return;
      setWatchViews((prev) => {
        const v = prev[jid];
        if (!v) return prev;
        return { ...prev, [jid]: { ...v, mirror: applyWatchEvent(v.mirror, type, data, { replay: evt?.replay === true }) } };
      });
    };
    if (editMatchesJobRef.current) {
      if (!known || jid === watchJobRef.current) return false;   // 编辑稿这一版 → 编辑图链路
      feedRegistered();
      return true;
    }
    if (watchJobRef.current == null) {
      feedRegistered();
      return known;
    }
    if (known && jid !== watchJobRef.current) {
      if (type === 'flow_start' && evt?.replay !== true) void engineCalibrate();
      feedRegistered();
      return true;
    }
    feedRegistered();
    return true;
  };

  // 【画布直连（刀2）】两种形态开机即连引擎。插件模式替换宿主 SSE 转播
  // （connectSse 退役观察——按会话裁剪的耳朵换成引擎全场观察者）；独立模式
  // 替换「点运行才连」的按场流（别处开的场从此也能看，刷新也没用的一抹黑
  // 就此了账）。
  useEffect(() => {
    void connectEngine();
    return () => engineTeardown();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 后台切回体检（2026-10-08）：后台页计时器被浏览器冻结（实测一分钟一拍），
  // 帧龄看门狗在后台跑不动；切回前台这一拍立即重新校准——后台期间错过的
  // 新场开演由 runners 全量登记补上，半死的直播线由看门狗帧龄判死换线。
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return;
      if (engineDirectRef.current) engineCalibrateWhenReady();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 【刷新恢复·补放（2026-09-06）】画布恢复完成后的首次 nodes/flowStore
  // 提交时，按序补放恢复期间缓冲的 SSE 节点事件——运行中的节点状态
  // （小气泡/上下文/等待输入）在刷新后得以重建。声明位置在 flowStoreRef
  // 同步 effect 之后：同一提交内 ref 先新鲜再补放。
  useEffect(() => {
    if (!plugin || !restoreDoneRef.current) return;
    if (pendingReplayRef.current.length === 0) return;
    const queued = pendingReplayRef.current;
    pendingReplayRef.current = [];
    console.log('[FEMOEditor] 恢复完成，补放缓冲事件:', queued.length);
    for (const evt of queued) handleWorkflowEvent(evt);
    // 【刀2】恢复完成=编辑稿落定：补做挂起的引擎校准（判「跟随场是不是这一版」）
    if (pendingCalibrateRef.current) {
      pendingCalibrateRef.current = false;
      void engineCalibrate();
    }
  }, [plugin, nodes, flowStore, handleWorkflowEvent]);

  // ═══ 接通快照 → 浮层（2026-09-11 v9）═══
  // 「刷新恢复弹什么」的唯一裁决面，两个来源合一（内容去重，避免无谓重弹）：
  //  - props：页面加载时的会话快照（editor-page 的 session-state 轮）；
  //  - es.onopen：SSE 每次接通/重连现拉的同一份快照（手机切回、断线重连）。
  // running=false（挂起/空闲）时快照只用于校准按钮态，浮层一个都不弹。
  const attachSeqRef = useRef(0);
  const [attachSnapshot, setAttachSnapshot] = useState(null);
  const sameAttach = (a, b) =>
    a !== null && b !== null &&
    a.running === b.running &&
    a.checkpoint === b.checkpoint &&
    (a.waitingHuman?.waitKey ?? '') === (b.waitingHuman?.waitKey ?? '');
  useEffect(() => {
    if (!plugin) return;
    const next = {
      running: initialRunning === true,
      checkpoint: initialCheckpoint ?? null,
      waitingHuman: initialWaitingHuman ?? null,
    };
    setAttachSnapshot((prev) => (sameAttach(prev, next) ? prev : { ...next, seq: ++attachSeqRef.current }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plugin, initialRunning, initialCheckpoint, initialWaitingHuman]);

  // 快照消费（画布恢复完成后执行；nodes/flowStore 变化会重试——画布还没灌好时
  // 两个 restore/pop 内部静默返回、不动记账，等下一次提交再来）：
  //  ① 挂起/空闲 → 什么都不弹（用户点名）；② 有等待人类输入 → 恢复输入气泡
  //  （人类输入优先，复用 2026-09-06 写的快照恢复）；③ 否则 → 弹当前在跑的节点。
  useEffect(() => {
    if (!plugin || attachSnapshot === null) return;
    if (!restoreDoneRef.current) return;
    if (attachSnapshot.running !== true) return;
    const wh = attachSnapshot.waitingHuman;
    // ① 有人类等待 → 恢复输入气泡（人类输入优先＝用户点名"可复用的写过逻辑"）
    if (wh && wh.nodeName && wh.waitKey) {
      restoreHumanWait(wh);
      return;
    }
    // ② 否则 → 弹当前在跑的节点（引擎 checkpoint＝进入节点前记录的位置）
    popCurrentNode(attachSnapshot.checkpoint);
  }, [plugin, attachSnapshot, nodes, flowStore, restoreHumanWait, popCurrentNode]);

  // ── 提交人类输入 ──
  // 返回 true=已提交（且 host 回执已送达引擎）/ false=失败（气泡 inputError
  // 显示原因）。此前三层静默（runId 守卫 / wait_key 缺失 / delivered:false
  // 被当成功）叠出「输入一点反应都没有」——2026-09-06 全部改可见回执。
const submitHumanInput = useCallback(
  async (nodeId, chatText, assignments) => {
    // 红条两处都写：气泡常驻卡读 humanWaits，nodeStates 兜底旧视图
    const setWaitError = (msg) => {
      setHumanWaitsBoth((prev) => (
        prev[nodeId] ? { ...prev, [nodeId]: { ...prev[nodeId], inputError: msg } } : prev
      ));
      setNodeStates((prev) => ({
        ...prev,
        [nodeId]: { ...prev[nodeId], inputError: msg },
      }));
    };
    const fail = (msg) => {
      console.error('[submitHumanInput]', nodeId, msg);
      setWaitError(msg);
      return false;
    };
    const hasChat = chatText && chatText.trim();
    const hasVars = assignments && Object.keys(assignments).length > 0;
    if (!hasChat && !hasVars) return false;

    // 直接从独立账本取（par 并发下 nodeStates[nodeId] 可能已被 AI 实例事件
    // 覆盖成 ai_streaming，wait_key 不再可靠）；账本没有再回退 nodeStates。
    const waitKey = humanWaitsRef.current[nodeId]?.wait_key || nodeStates[nodeId]?.wait_key;
    console.log('[submitHumanInput] nodeId:', nodeId, 'waitKey:', waitKey, 'chatText:', chatText);

    if (!waitKey) {
      return fail('提交失败：引擎等待状态未同步（缺 wait_key）。请回到对话窗口输入，或重新运行。');
    }

    // 【刀2 直发引擎（2026-10-05）】人类席交卷=引擎命令直发（信封词汇=公共层
    // speech-core 人类席形状 {chat_text, variables?}，wait_key 对不对得上由
    // 引擎裁决——不盲投）。旧路（宿主路由/独立模式 /api 转手）随直连退役。
    const client = engineClientRef.current;
    const targetJob = watchJobRef.current ?? pluginJobId ?? runId;
    if (!client) return fail('提交失败：引擎直连未就绪（引擎离线）。');
    if (!targetJob) return fail('提交失败：未知场次号（Job 未登记）。');
    try {
      const body = await client.humanInput(targetJob, waitKey, chatText || '', assignments || {});
      if (!body?.ok) {
        return fail(`提交未送达引擎（${body?.detail || body?.error || '未知拒绝'}）。可回对话窗口输入，或重试。`);
      }
    } catch (err) {
      return fail(`提交失败：${String(err?.message ?? err)}`);
    }

    setNodeStates((prev) => ({
      ...prev,
      [nodeId]: {
        ...prev[nodeId],
        status: 'human_done',
        output: chatText || '',
      },
    }));
    // 已送达：撤下常驻输入面板（后续 human_done 事件再兜底清一次）
    setHumanWaitsBoth((prev) => {
      if (!(nodeId in prev)) return prev;
      const next = { ...prev };
      delete next[nodeId];
      return next;
    });
    return true;
  },
  [runId, nodeStates, plugin, sessionId]  // nodeStates/sessionId 加入依赖
);

  // 保存当前画布到 flowStore（通用函数）
  const saveCurrentFlow = useCallback(() => {
    setFlowStore((prev) => {
      const exists = prev.findIndex(
        (f) =>
          f.path?.length === locationPath.length &&
          f.path?.every((s, i) => s === locationPath[i])
      );
      const entry = {
        path: [...locationPath],
        nodes: [...nodes],
        edges: [...edges],
      };
      if (exists >= 0) {
        const updated = [...prev];
        updated[exists] = entry;
        return updated;
      } else {
        return [...prev, entry];
      }
    });
  }, [locationPath, nodes, edges]);

  // 进入模块前保存当前画布
  function editModule(mod) {
    saveCurrentFlow();
    setLocationPath(mod.path);
  }

  // 当切换路径时，也应当保存当前画布（将在后续 effect 中处理）

  // Mouse handlers
  const onMM = useCallback(
    (e) => {
      // 节点拖拽、连线时，无需检查 isMouseDownRef
      if (drag) {
        const z = effectiveZoom(cvRef.current);
        // 缩放折算吸附阈值：屏幕上始终是 SNAP_PX 像素的手感
        const th = SNAP_PX / Math.max(0.05, scale * z);
        setNodes((p) => {
          const draggedNode = p.find(n => n.id === drag.id);
          if (!draggedNode) return p;
          const newX = drag.ox + (e.clientX - drag.sx) / (scale * z);
          const newY = drag.oy + (e.clientY - drag.sy) / (scale * z);
          // 先吸附对齐，再走 FOR↔for_out 联动（两件事都在 common/snap 里）
          const r = snapAndLink(p, draggedNode, newX, newY, th, applyForLinkage);
          updateGuides(r.guides);
          return r.nodes;
        });
        return;
      }
      if (conn) {
        const [cx, cy] = xy(e);
        setConn((p) => ({ ...p, mx: cx, my: cy }));
        return;
      }

      // 画布平移：必须按下鼠标才开始判断
      if (!isMouseDownRef.current) return;

      if (!isPanning) {
        const dx = e.clientX - mouseDownPosRef.current.x;
        const dy = e.clientY - mouseDownPosRef.current.y;
        if (Math.abs(dx) > 3 || Math.abs(dy) > 3) {
          setIsPanning(true);
          isDraggingRef.current = true;
        }
        return;
      }
      const pz = effectiveZoom(cvRef.current);
      setPan({
        x: panStart.px + (e.clientX - panStart.x) / pz,
        y: panStart.py + (e.clientY - panStart.y) / pz,
      });
    },
    [drag, conn, xy, isPanning, panStart, scale]
  );

  const handleWheel = useCallback(
    (e) => {
      //e.preventDefault();
      e.stopPropagation();
      // 阻止原生事件冒泡，避免全局 Ctrl+滚轮缩放干扰画布
      e.nativeEvent?.stopImmediatePropagation?.();

      // Ctrl / ⌘ + 滚轮 → 缩放
      if (e.ctrlKey || e.metaKey) {
        const rect = cvRef.current?.getBoundingClientRect();
        if (!rect) return;
        const wz = effectiveZoom(cvRef.current, rect);
        // 缩放支点按布局坐标系计算（pan 是布局 px），鼠标先除掉祖先 zoom
        const mouseX = (e.clientX - rect.left) / wz;
        const mouseY = (e.clientY - rect.top) / wz;
        const worldX = (mouseX - pan.x) / scale;
        const worldY = (mouseY - pan.y) / scale;
        const delta = e.deltaY > 0 ? 0.9 : 1.1;
        const newScale = Math.min(3, Math.max(0.2, scale * delta));
        const newPanX = mouseX - worldX * newScale;
        const newPanY = mouseY - worldY * newScale;
        setScale(newScale);
        setPan({ x: newPanX, y: newPanY });
      } else {
        // 普通滚轮 / 触控板双指 → 平移画布
        setPan((prev) => ({
          x: prev.x - e.deltaX,
          y: prev.y - e.deltaY,
        }));
      }
    },
    [scale, pan]
  );


  const onMU = useCallback(() => {
    if (drag) {
      const draggedNode = nodesRef.current.find(n => n.id === drag.id);
      if (draggedNode && (draggedNode.specialType === 'START' || draggedNode.specialType === 'IN') && !entryRezeroDoneRef.current) {
        entryRezeroDoneRef.current = true; // 本次手势只归零一次（window 兜底会补跑 onMU）
        const dx = draggedNode.x;
        const dy = draggedNode.y;
        //console.log('[DEBUG] 入口归零前坐标:', draggedNode.x, draggedNode.y);
        // 平移当前 flow 的所有节点，并将入口归零
        setNodes(prev => {
          const updated = prev.map(n => ({
            ...n,
            x: n.id === draggedNode.id ? 0 : n.x - dx,
            y: n.id === draggedNode.id ? 0 : n.y - dy,
          }));
          const entry = updated.find(n => n.id === draggedNode.id);
          //console.log('[DEBUG] 入口归零后坐标:', entry?.x, entry?.y);
          return updated;
        });
        // 立即同步到 flowStore（不等 saveCurrentFlow）
        setFlowStore(prev => {
          const idx = prev.findIndex(f => f.path?.length === locationPath.length && f.path?.every((s, i) => s === locationPath[i]));
          const entry = { path: [...locationPath], nodes: nodesRef.current.map(n => ({...n})) }; // 这里会拿到旧的 nodes，没关系，下一步会更新
          const updated = idx >= 0 ? [...prev] : [...prev, { path: [...locationPath], nodes: [], edges: [] }];
          if (idx >= 0) updated[idx] = { ...updated[idx], nodes: nodesRef.current.map(n => ({...n})) };
          else updated.push({ path: [...locationPath], nodes: nodesRef.current.map(n => ({...n})), edges: [] });
          //console.log('[DEBUG] flowStore 更新后当前 flow:', updated.find(f => f.path.join('/') === locationPath.join('/'))?.nodes?.find(n => n.specialType === 'START' || n.specialType === 'IN')?.x);
          return updated;
        });
      }
    }
    if (isMouseDownRef.current && !isDraggingRef.current) {
      setSel(null);
    }
    setDrag(null);
    setConn(null);
    setIsPanning(false);
    // 松手清吸附连线（手机端在 finishGesture 里清，这里覆盖桌面端）
    setSnapGuides(null);
    isDraggingRef.current = false;
    isMouseDownRef.current = false;
  }, [drag, nodesRef]);

  // onMU/onMM 的 ref 同步 effect（自上方 window 兜底块移来，必须在声明后，
  // 否则依赖数组渲染期求值触发 TDZ——2026-09-21 修复，见上）。
  // 注意：必须用无 deps 形式——deps 数组在 render 期求值，而 onMU/onMM 声明
  // 在组件体更后面，写 [onMU] 会在挂载时 TDZ ReferenceError 直接白屏。
  useEffect(() => { onMURef.current = onMU; });
  useEffect(() => { onMMRef.current = onMM; });

  // Canvas mouse down (for panning)
  const onCanvasDown = useCallback(
    (e) => {
      if (!e.target?.dataset?.canvasBg && e.target !== cvRef.current) return;
      if (drag || isPanning || conn) {
        setDrag(null);
        setIsPanning(false);
        setConn(null);
        isDraggingRef.current = false;
        isMouseDownRef.current = false;
        return;
      }
      if (e.button === 0 || e.button === 1) {
        isMouseDownRef.current = true;
        mouseDownPosRef.current = { x: e.clientX, y: e.clientY };
        setPanStart({ x: e.clientX, y: e.clientY, px: pan.x, py: pan.y });
        e.preventDefault();
      }
    },
    [pan, drag, isPanning, conn]
  );

  // Port handlers for a node
  function handlePortDown(e, nodeId, portDir, portX, portY) {
    // Sink-only nodes cannot start connections
    const node = nm.get(nodeId);
    if (node?.type === 'special' && SINK_ONLY.has(node.specialType) && portDir !== 'for_out') return;
    const [cx, cy] = xy(e);
    // 如果提供了实际端口坐标（FOR 出圆圈），使用它；否则从节点坐标计算
    let srcX = portX, srcY = portY;
    if (srcX === undefined || srcY === undefined) {
      // 没拿到端口坐标：按方向从节点矩形推算，别退回中心（中心会让连线起点错位）
      const size = getNodeSize(node);
      switch (portDir) {
        case 'top':    srcX = node.x + size.w / 2; srcY = node.y; break;
        case 'bottom': srcX = node.x + size.w / 2; srcY = node.y + size.h; break;
        case 'left':   srcX = node.x;              srcY = node.y + size.h / 2; break;
        case 'right':  srcX = node.x + size.w;     srcY = node.y + size.h / 2; break;
        default:       srcX = node.x + size.w / 2; srcY = node.y + size.h / 2;
      }
    }
    setConn({ srcId: nodeId, srcDir: portDir, mx: cx, my: cy, srcX, srcY });
  }

  function handlePortUp(e, nodeId, portDir) {
    if (!conn) return;
    // 禁止 for_out 节点连向自己
    const targetNode = nm.get(nodeId);
    if ((targetNode?.type === 'for_out' || targetNode?.type === 'par_out') && conn.srcId === nodeId) {
      setConn(null);
      return;
    }
    if (conn.srcId === nodeId) {
      // 自环边
      if (!edges.some((ed) => ed.src === nodeId && ed.tgt === nodeId)) {
        setEdges((p) => [
          ...p,
          { id: eid(), src: nodeId, tgt: nodeId, cond: '', isSelfLoop: true },
        ]);
      }
      setConn(null);
    } else {
      if (!edges.some((ed) => ed.src === conn.srcId && ed.tgt === nodeId)) {
        setEdges((p) => [
          ...p,
          { id: eid(), src: conn.srcId, tgt: nodeId, cond: '' },
        ]);
      }
      setConn(null);
    }
  }

  // Handle mouse up on node body (for connection drop)
  function handleBodyMouseUp(e, nodeId) {
    if (conn && conn.srcId !== nodeId) {
      if (!edges.some((ed) => ed.src === conn.srcId && ed.tgt === nodeId)) {
        setEdges((p) => [
          ...p,
          { id: eid(), src: conn.srcId, tgt: nodeId, cond: '' },
        ]);
      }
      setConn(null);
    }
  }

  // 节点名说明框的内联编辑落账口：改 actionStore（画布图的动作数据本体）。
  // 图守卫基线含 actionStore，落账后 run 守卫立刻能看见未同步的图修改。
  function patchAction(actionId, patch) {
    setActionStore((prev) => prev.map((a) => (a.id === actionId ? { ...a, ...patch } : a)));
  }

  // ═══ 仓库 → 面包屑拖拽：跨画布仓库挪 action（2026-10-05）═══
  // 模块子画布里把仓库的 action 卡拖到 header 的「主流程/上级模块」芯片上松手，
  // 该 action 定义就挪进那个画布的仓库。拖拽进行中的条目记在 ref 里：
  // dataTransfer 的数据在 dragover 阶段读不到（浏览器安全限制），类型判断只能
  // 靠 dragstart 记账；window 级 dragend/drop 清账——Esc 取消、落到无效区、
  // 正常投放都能归零，防陈旧账目让下一次无关拖拽误亮/误挪。
  const libDragItemRef = useRef(null);
  const [crumbDropHover, setCrumbDropHover] = useState(null); // 悬停中的投放目标 key（path.join('/')）
  useEffect(() => {
    const clear = () => {
      libDragItemRef.current = null;
      setCrumbDropHover(null);
    };
    window.addEventListener('dragend', clear);
    window.addEventListener('drop', clear);
    return () => {
      window.removeEventListener('dragend', clear);
      window.removeEventListener('drop', clear);
    };
  }, []);

  // Drag from library
  function handleLibDragStart(e, type, idOrType) {
    e.dataTransfer.setData(
      'application/femo-item',
      JSON.stringify({ type, id: idOrType })
    );
    // copyMove：画布投放=copy（复制节点实例），面包屑投放=move（挪仓库）。
    // effectAllowed 若锁死 'copy'，面包屑 dragover 里 dropEffect='move' 会被
    // 浏览器判成不可投放（拖过去直接显示禁止光标）。
    e.dataTransfer.effectAllowed = 'copyMove';
    libDragItemRef.current = { type, id: idOrType };
  }

  // 把 action 定义挪到另一个画布的仓库：改 path 一处，下游全自动跟随——
  // 生成端 emitAction 按 path 决定落脚本级还是模块内，planAutoVars 按新 path
  // 重新规划变量声明；结构签名含 actionStore，run 守卫照常看见「图被修改」。
  // 名字全域唯一（ActionModal 以 allNames 查重），挪动不产生重名；引用它的
  // 节点 label 不动。挪进更深的模块而外部画布仍有引用时，断引用交给语法
  // 检查/编译器报错（报错纪律：能跑的挪法不拦，断引用不兜底）。
  function moveActionToCanvas(action, targetPath) {
    if (!action || !Array.isArray(targetPath) || !targetPath.length) return;
    const ap = action.path || ['mainflow'];
    const same =
      ap.length === targetPath.length && ap.every((s, i) => s === targetPath[i]);
    if (same) return; // 已住这个画布，原地不动
    setActionStore((prev) =>
      prev.map((a) => (a.id === action.id ? { ...a, path: [...targetPath] } : a))
    );
    const toName =
      targetPath.length === 1
        ? '主流程'
        : `模块「${targetPath[targetPath.length - 1]}」`;
    showExportToast(`✓ 已把「${action.name}」挪到 ${toName}的仓库`);
  }

  // 面包屑芯片的投放接线（桌面 HTML5 拖放）：只有 action 卡能挪仓库，
  // module/特殊节点/POSITION 卡不接（dragover 不 preventDefault=浏览器
  // 原生禁止光标，drop 也不会来）。拖着的 action 已住在目标画布时也不亮
  // 不接——放下本来就是原地不动。落账前以 dataTransfer 载荷为准再验一遍，
  // ref 只管悬停高亮与放行判断。
  function crumbDropProps(targetPath) {
    const key = targetPath.join('/');
    const wouldMove = () => {
      const item = libDragItemRef.current;
      if (item?.type !== 'action') return false;
      const action = actionStore.find((a) => a.id === item.id);
      if (!action) return false;
      const ap = action.path || ['mainflow'];
      return !(ap.length === targetPath.length && ap.every((s, i) => s === targetPath[i]));
    };
    return {
      onDragOver: (e) => {
        if (libDragItemRef.current?.type !== 'action') return;
        if (!wouldMove()) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        setCrumbDropHover((prev) => (prev === key ? prev : key));
      },
      onDragLeave: () => {
        setCrumbDropHover((prev) => (prev === key ? null : prev));
      },
      onDrop: (e) => {
        e.preventDefault();
        e.stopPropagation();
        setCrumbDropHover(null);
        libDragItemRef.current = null;
        let data;
        try {
          data = JSON.parse(e.dataTransfer.getData('application/femo-item'));
        } catch {
          return;
        }
        if (data?.type !== 'action' || !data.id) return;
        const action = actionStore.find((a) => a.id === data.id);
        if (action) moveActionToCanvas(action, targetPath);
      },
    };
  }

  function handleCanvasDragOver(e) {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
  }

  function handleCanvasDrop(e) {
    e.preventDefault();
    let data;
    try {
      data = JSON.parse(e.dataTransfer.getData('application/femo-item'));
    } catch {
      return;
    }
    if (!data) return;

    const [cx, cy] = xy(e);
    const dropX = cx - 50;
    const dropY = cy - 20;

    if (data.type === 'action') {
      let action = lib.actions.find((a) => a.id === data.id);
      if (action && isFinite(dropX) && isFinite(dropY))
        addNode(action, dropX, dropY);
    } else if (data.type === 'module') {
      const mod = lib.modules.find((m) => m.id === data.id);
      if (mod) addModuleNode(mod, dropX, dropY);
    } else if (data.type === 'special') {
      addSpecialNode(data.id, dropX, dropY);
    } else if (data.type === 'position') {
      addPositionNode(dropX, dropY);
    }
  }

  // Import .femo file（独立模式专用：浏览器 input + FileReader 读入画布）。
  // 插件模式不走这里——导入按钮直调 onImport()（host 弹系统文件选择器，
  // 引用原始位置，2026-08-30）：浏览器 FileReader 拿不到完整路径。
  function handleImportFile(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        applyFEMOText(event.target.result);
      } catch (err) {
        setFemoError(err.message);
        setFEMOrnings(warningsFromThrowable(err));
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  }

  // 导入（2026-09-11 改两级）：一级=导入清单（导入过/导出过的 .femo 历史，
  // 权威=公共层 femogen-files 账本），二级=系统文件对话框（电脑端）。
  // 手机端只有一级+目录浮层：系统对话框开在电脑屏幕上，手机上够不着。
  // 2026-09-30 起独立模式也进两级流程——账本是公共层单源，web 服务
  // /api/femo-files 直接喂同一本（插件模式仍走宿主回调，行为零变化）。
  function handleToolbarImport() {
    if (plugin && typeof onListFemoFiles !== 'function') {
      handleBrowseImport();   // 插件模式却没接清单回调：维持旧直通（理论外形态）
      return;
    }
    setFemoFileOpen(true);
    setFemoFileError('');
    loadFemoFileList();
  }

  /** 拉清单数据（不动弹窗开关，也不清错误位——错误位由打开弹窗/成功动作管）。
   *  插件模式走宿主回调；独立模式打 web 服务（同一条公共层账本）。 */
  function loadFemoFileList() {
    setFemoFileLoading(true);
    const fetchList = (plugin && typeof onListFemoFiles === 'function')
      ? onListFemoFiles()
      : apiPost('/api/femo-files', {}).then((d) => d.files ?? []);
    return Promise.resolve()
      .then(() => fetchList)
      .then(
        (list) => { setFemoFileList(Array.isArray(list) ? list : []); },
        (err) => {
          console.warn('[导入清单] 读取失败:', err);
          setFemoFileList([]);
          setFemoFileError(String(err?.message ?? err));
        },
      )
      .finally(() => { setFemoFileLoading(false); });
  }

  /** 二级：系统文件选择器（电脑端专属）。插件模式走宿主 onImport；独立模式打
   *  服务端系统对话框（真路径入账本+path 槽）——2026-09-30 起不再用浏览器
   *  file input（FileReader 拿不到路径，引用式导入必须由 host 侧选；浏览器
   *  input 如今只剩 web 宿主自动挂载 ?mount=1 在用）。 */
  function handleBrowseImport() {
    if (plugin && typeof onImport === 'function') {
      onImport().then((picked) => {
        if (picked === null) return; // 用户取消
        setFemoFileOpen(false);
        applyFEMOText(picked.content);
      }).catch((err) => {
        console.warn('[导入 .femo] 失败:', err);
        alert(String(err?.message ?? err));
      });
      return;
    }
    apiPost('/api/pick-script', {})
      .then((d) => {
        if (d.path === null || d.path === undefined) return; // 用户取消
        setFemoFileOpen(false);
        setStandaloneSavedPath(d.path);
        applyFEMOText(d.content);
      })
      .catch((err) => {
        console.warn('[导入 .femo] 失败:', err);
        alert(String(err?.message ?? err));
      });
  }

  /** 从清单里挑一条：读盘取正文 → 载入画布。插件模式=宿主回调（宿主侧记账
   *  +会话记录）；独立模式=web 服务读盘（账本门禁+path 槽都在服务端完成）。
   *  两条入口落点一致：画布、editor 文本全部跟上。 */
  function handlePickFromList(path) {
    if (plugin && typeof onPickFemoFile !== 'function') return;
    setFemoFileBusyPath(path);
    Promise.resolve()
      .then(() => {
        if (plugin && typeof onPickFemoFile === 'function') return onPickFemoFile(path);
        return apiPost('/api/femo-files/open', { path }).then((d) => {
          setStandaloneSavedPath(d.path);
          return { path: d.path, content: d.content };
        });
      })
      .then((picked) => {
        setFemoFileOpen(false);
        setFemoFileError('');
        applyFEMOText(picked.content);
      })
      .catch((err) => {
        console.warn('[导入清单] 打开失败:', err);
        setFemoFileError(String(err?.message ?? err));
        // 顺手重拉清单：刚才那条多半是被移走/删了，重拉后它会变灰并标「不在原位置」
        loadFemoFileList();
      })
      .finally(() => { setFemoFileBusyPath(null); });
  }

  // ── 移出清单（2026-09-13）──
  // 只把这条记录从清单里划掉，**源文件零接触**（账本只删条目）。成功后本地
  // 同步剔除，不等重拉——清单是纯账本，本地删了服务端必然也删了；失败则亮
  // 错误条并重拉对账。插件/独立两模式同一个账本，只是走宿主回调还是直打服务。
  function handleForgetFromList(path) {
    if (typeof onForgetFemoFile !== 'function' && plugin) return;
    if (femoFileForgetBusy) return;
    setFemoFileForgetBusy(true);
    const forget = (plugin && typeof onForgetFemoFile === 'function')
      ? Promise.resolve(onForgetFemoFile(path))
      : apiPost('/api/femo-files/forget', { path });
    forget
      .then(() => {
        setFemoFileError('');
        setFemoFileList((list) => list.filter((f) => f.path !== path));
      })
      .catch((err) => {
        console.warn('[导入清单] 移除失败:', err);
        setFemoFileError(String(err?.message ?? err));
        loadFemoFileList();
      })
      .finally(() => { setFemoFileForgetBusy(false); });
  }

  // ── 工程目录浮层的动作面（2026-09-30，手机端选路径的一腿；桌面导出走系统
  //    对话框）。数据面=/api/projects/*，服务端有 projects/ 围栏；save 键直接
  //    落盘（三态/账本/path 槽都在服务端一处管齐），open 模式=读盘入账。──
  function loadDirBrowse(dir) {
    setDirBrowseLoading(true);
    setDirBrowseError('');
    return apiPost('/api/projects/browser', { dir })
      .then((d) => {
        setDirBrowseDir(d.dir ?? '');
        setDirBrowseDirs(d.dirs ?? []);
        setDirBrowseFiles(d.files ?? []);
      })
      .catch((err) => {
        setDirBrowseError(String(err?.message ?? err));
        setDirBrowseDirs([]);
        setDirBrowseFiles([]);
      })
      .finally(() => setDirBrowseLoading(false));
  }
  function openDirBrowse(mode) {
    setDirBrowseMode(mode);
    setDirBrowseOpen(true);
    loadDirBrowse('');
  }
  function handleDirEnter(name) {
    loadDirBrowse(dirBrowseDir ? `${dirBrowseDir}/${name}` : name);
  }
  function handleDirUp() {
    const segs = dirBrowseDir.split('/').filter(Boolean);
    segs.pop();
    loadDirBrowse(segs.join('/'));
  }
  function handleDirMkdir(name) {
    setDirBrowseBusy(true);
    apiPost('/api/projects/mkdir', { dir: dirBrowseDir, name })
      .then((d) => loadDirBrowse(d.dir ?? dirBrowseDir))
      .catch((err) => setDirBrowseError(String(err?.message ?? err)))
      .finally(() => setDirBrowseBusy(false));
  }
  function handleDirOpenFile(name) {
    setDirBrowseBusy(true);
    apiPost('/api/projects/open', { dir: dirBrowseDir, name })
      .then((d) => {
        setDirBrowseOpen(false);
        setStandaloneSavedPath(d.path);
        applyFEMOText(d.content);
      })
      .catch((err) => setDirBrowseError(String(err?.message ?? err)))
      .finally(() => setDirBrowseBusy(false));
  }
  function handleDirSave(name) {
    setDirBrowseBusy(true);
    // 保存时现取画布文本（浮层开着时画布被遮住改不了，取当下总没错）
    apiPost('/api/save-script', { dir: dirBrowseDir, name, femo: handleGraphToFemo() })
      .then((d) => {
        setDirBrowseOpen(false);
        setStandaloneSavedPath(d.path);
        showExportToast(`✓ 已保存到 ${d.path}${d.changed === false ? '（内容与文件一致）' : (d.existed ? '（覆盖原文件）' : '')}`);
      })
      .catch((err) => setDirBrowseError(String(err?.message ?? err)))
      .finally(() => setDirBrowseBusy(false));
  }
  /** 「未改动」提醒三选——resolve 回 handleToolbarExport 的挂起点。 */
  function resolveSaveReminder(choice) {
    const r = saveReminder;
    setSaveReminder(null);
    r?.resolve?.(choice);
  }

  async function handleToolbarExport() {
    if (exportBusy) return;
    console.log('[导出 .femo] 开始即时生成');
    const exportText = handleGraphToFemo();
    console.log('[导出 .femo] 生成完成, 长度:', exportText.length);
    if (plugin && typeof onExport === 'function') {
      // 插件模式：三态行为在宿主 editor-page（系统对话框+会话记录），画布零感知。
      setExportBusy(true);
      try {
        const path = await onExport(exportText, proj.name || 'flow');
        if (path !== undefined) {
          console.log('[导出 .femo] 已保存到:', path);
          showExportToast(`✓ 已保存到 ${path}`);
        }
        // path === undefined：用户在「未改动」弹窗选了返回画布，不提示。
      } catch (err) {
        console.warn('[导出 .femo] 保存失败:', err);
        alert(String(err?.message ?? err));
      } finally {
        setExportBusy(false);
      }
      return;
    }
    // 独立模式三态（2026-09-30，与 dsh 同语义；落盘/账本/path 槽都在服务端）：
    // 有 path → 直存（与盘上一致先提醒）；无 path → 首存（桌面=系统对话框、
    // 手机=工程目录浮层）。
    setExportBusy(true);
    try {
      if (standaloneSavedPath) {
        const d = await apiPost('/api/save-script', { path: standaloneSavedPath, femo: exportText });
        if (d.changed === false) {
          const choice = await new Promise((resolve) => setSaveReminder({ path: d.path, resolve }));
          if (choice === 'back') return;   // 返回画布：静默（与 dsh「返回编辑画布」同口径）
          if (choice === 'save') {
            const d2 = await apiPost('/api/save-script', { path: d.path, femo: exportText, force: true });
            setStandaloneSavedPath(d2.path);
            showExportToast(`✓ 已保存到 ${d2.path}`);
          } else {
            await startSaveAs(exportText); // 另存为：换地址，记录跟过去
          }
        } else {
          setStandaloneSavedPath(d.path);
          showExportToast(`✓ 已保存到 ${d.path}`);
        }
      } else {
        await startSaveAs(exportText);
      }
    } catch (err) {
      console.warn('[导出 .femo] 保存失败:', err);
      alert(String(err?.message ?? err));
    } finally {
      setExportBusy(false);
    }
  }

  /** 首存/另存为的选位置（独立模式）：桌面弹服务端系统保存对话框（起始目录
   *  =projects/，取消静默——与 dsh 同口径）；手机开工程目录浮层，保存键走
   *  handleDirSave 接手（开层即返回，exportBusy 已在 finally 里松开）。 */
  async function startSaveAs(exportText) {
    if (isMobile) {
      openDirBrowse('save');
      return;
    }
    const safe = (proj.name || 'flow').replace(/[\\/:*?"<>|]/g, '_');
    const d = await apiPost('/api/pick-save-path', { name: safe });
    if (d.path === null || d.path === undefined) return;   // 用户取消：静默
    const d2 = await apiPost('/api/save-script', { path: d.path, femo: exportText });
    setStandaloneSavedPath(d2.path);
    showExportToast(`✓ 已保存到 ${d2.path}`);
  }

  // ── 旧「浏览器 Blob 下载」路径（已退役，观察期 2026-09-30，连块删除）──
  // 独立模式导出改走服务端存盘三态（上文），下载不再可达；若观察期后无回退
  // 诉求，连同本注释一起删。
  // const blob = new Blob([exportText], { type: 'text/plain' });
  // const a = document.createElement('a');
  // a.href = URL.createObjectURL(blob);
  // a.download = `${proj.name || 'flow'}.femo`;
  // a.click();
  // console.log('[导出 .femo] 下载已触发');
  // showExportToast(`✓ 已开始下载 ${proj.name || 'flow'}.femo`);

  // Apply FEMO text (from preview or import)
  function applyFEMOText(text) {
    console.log('1. 开始解析');
    const parsed = parseFEMO(text);
    // 非阻断警告上屏（warning 不影响画布落地，只黄条提醒）
    setFEMOrnings(parsed?.warnings || []);
    console.log('2. 解析完成', parsed);
    console.log('3. 开始转换为图');
    const {
      proj: _proj,
      libActions,
      libModules,
      nodes: newNodes,
      edges: newEdges,
      mainflowNodes,
      mainflowEdges,
    } = parsedToGraph(parsed, mode, currentModuleName);
    let newProj = _proj;  // 允许后续修改
    console.log('4. 图转换完成', {
      libActions,
      libModules,
      nodes: newNodes,
      edges: newEdges,
    });
    console.log('5. 准备 setState');
    // 确保 delay 等 meta 字段从解析结果中传递过来（graphBuilder 可能遗漏）
    if (parsed.meta.delay != null) {
      newProj = { ...newProj, delay: parsed.meta.delay };
    }
    setProj(prev => ({ ...prev, ...newProj }));
    setActionStore(libActions); // libActions 已是扁平数组（含模块内部 action）
    setModuleStore(libModules);
    // 构建 flowStore：主流程 + 所有模块
    // 构建 flowStore
    const newFlowStore = (libModules || []).map((mod) => ({
      path: mod.path,
      nodes: mod.nodes || [],
      edges: mod.edges || [],
    }));
    // 根据当前路径更新或添加对应 flow
    const targetPath = locationPath;
    const existingIdx = newFlowStore.findIndex(
      (f) =>
        f.path.length === targetPath.length &&
        f.path.every((s, i) => s === targetPath[i])
    );
    if (existingIdx >= 0) {
      newFlowStore[existingIdx] = {
        path: targetPath,
        nodes: newNodes,
        edges: newEdges,
      };
    } else {
      newFlowStore.push({ path: targetPath, nodes: newNodes, edges: newEdges });
    }
    // 确保主流程存在（若当前不在主流程），使用解析出的真实 mainflow 图
    if (targetPath.length !== 1 || targetPath[0] !== 'mainflow') {
      const mainflowIdx = newFlowStore.findIndex(
        (f) => f.path.length === 1 && f.path[0] === 'mainflow'
      );
      if (mainflowIdx >= 0) {
        newFlowStore[mainflowIdx] = { path: ['mainflow'], nodes: mainflowNodes, edges: mainflowEdges };
      } else {
        newFlowStore.push({ path: ['mainflow'], nodes: mainflowNodes, edges: mainflowEdges });
      }
    }
    setFlowStore(newFlowStore);
    setNodes(newNodes);
    setEdges(newEdges);
    // [femo-diag] 恢复链路取证：文本生图落画布时的规模快照（连接线丢失调查）
    try { console.log('[femo-diag] applyFEMOText path=' + targetPath.join('/') + ' nodes=' + newNodes.length + ' edges=' + newEdges.length); } catch {}
    console.log('6. setState 完成');
    setFemoDirty(false);
    setGraphDirty(false);
    setFemoError(null);
    setLastValidFemo(text);
    setSel(null);
    // 建立结构基线：此刻画布与原文一致，之后的结构性变化才计为「图被修改」。
    lastSyncedGraphRef.current = structuralSignature(newNodes, newEdges, libActions);
    console.log('7. 全部完成');
  }

  // ═══ [图到文本]：当前画布 → .femo 文本 ═══
  // 同步 return text，因为 setState 是异步的，调用方（运行/导出）直接用返回值
  function handleGraphToFemo() {
    //console.log('[handleGraphToFemo] ====== 开始 ======');
    //console.log('[handleGraphToFemo] locationPath:', locationPath.join('/'));
    //console.log('[handleGraphToFemo] mode:', mode, ', nodes:', nodes.length, ', edges:', edges.length);
    //console.log('[handleGraphToFemo] flowStore 条目:', flowStore.length);
    //console.log('[handleGraphToFemo] moduleStore 条目:', moduleStore.length);
    //console.log('[handleGraphToFemo] actionStore 条目:', actionStore.length);
    //console.log('[handleGraphToFemo] proj.name:', proj.name, 'proj.id:', proj.id);

    // 1. 构建 flowMap
    const flowMap = new Map();
    flowStore.forEach((f) => flowMap.set(f.path.join('/'), f));
    flowMap.set(locationPath.join('/'), { path: locationPath, nodes, edges });
    //console.log('[handleGraphToFemo] flowMap 大小:', flowMap.size);

    // 2. 获取主流程节点/边
    const mainFlow = flowMap.get('mainflow');
    const mainNodes = mainFlow ? mainFlow.nodes : makeDefaultNodes('mainflow');
    const mainEdges = mainFlow ? mainFlow.edges : [];
    //console.log('[handleGraphToFemo] mainFlow 存在:', !!mainFlow);
    //console.log('[handleGraphToFemo] mainNodes:', mainNodes.length, ', mainEdges:', mainEdges.length);

    // 3. 合并 moduleStore 与 flowMap 的最新数据
    const mergedModules = moduleStore.map((mod) => {
      const key = mod.path.join('/');
      const flow = flowMap.get(key);
      return flow ? { ...mod, nodes: flow.nodes, edges: flow.edges } : mod;
    });
    //console.log('[handleGraphToFemo] mergedModules:', mergedModules.length);

    // 4. 调用 buildFEMO（这里是核心计算——含双DFS+全量序列化）
    //console.log('[handleGraphToFemo] 调用 buildFEMO...');
    const newFemo = buildFEMO(
      mainNodes,
      mainEdges,
      proj,
      mode,
      currentModuleName,
      mergedModules,
      actionStore
    );
    //console.log('[handleGraphToFemo] buildFEMO 完成, 长度:', newFemo.length);
    //console.log('[handleGraphToFemo] 前300字符:', newFemo.slice(0, 300));

    // 5. 纯生成，无副作用（2026-08-22 重构）：不再在这里改任何 state。
    //    副作用（更新输入框/落盘/清标志）由定稿按钮的包装函数负责，
    //    导出等只读场景直接拿返回值，不会误伤前端状态。

    // 6. 同步返回——调用方直接用，不依赖异步 state
    //console.log('[handleGraphToFemo] ====== 完成 ======');
    return newFemo;
  }

  // 图生文本定稿按钮：生成标准化文本 → 三处统一（输入框/画布/record）→ 清标志。
  function handleGraphToTextCommit() {
    const out = handleGraphToFemo();
    if (!out || !out.trim()) return;
    setFemoText(out);
    setLastValidFemo(out);
    setFemoError(null);
    setFEMOrnings([]);
    setFemoDirty(false);
    setGraphDirty(false);
    lastSyncedGraphRef.current = structuralSignature(nodes, edges, actionStore);
    // 链路②：把生成文本写入会话 record（带 baseRev，冲突走 409 弹窗）。
    if (typeof onPersistScript === 'function') onPersistScript(out);
  }

  // useRef 持有最新 handleGraphToFemo 引用
  // handleRunWorkflow 被 useCallback 缓存，闭包里的函数引用可能过时
  // 通过 ref.current() 总是调到本次 render 的最新版
  const handleGraphToFemoRef = useRef(handleGraphToFemo);
  handleGraphToFemoRef.current = handleGraphToFemo;
  //console.log('[ref] handleGraphToFemoRef.current 已更新');

  function handleApplyFemo() {
    console.log('[handleApplyFemo] 开始, femoText 长度:', femoText?.length);
    try {
      applyFEMOText(femoText);
      // 定稿链路①：把输入框原文原样写入会话 record（三处统一）。
      // applyFEMOText 内部已清双标志并刷新结构基线。
      if (typeof onPersistScript === 'function') onPersistScript(femoText);
    } catch (err) {
      console.error('[handleApplyFemo] 异常:', err.message);
      setFemoError(err.message);
      setFEMOrnings(warningsFromThrowable(err));
    }
  }

  function handleRestoreFemo() {
    setFemoText(lastValidFemo);
    setFemoDirty(false);
    setFemoError(null);
    setFEMOrnings([]);
  }

const selNode = sel?.type === 'node' ? nm.get(sel.id) : null;
  const selEdge =
    sel?.type === 'edge' ? edges.find((e) => e.id === sel.id) : null;
  const selAction = selNode?.type === 'action'
    ? actionStore.find((a) => a.id === selNode.actionId)
    : null;

  // ── 响应式布局检测 ──
  const isMobile = useMobile(768);
  // 插件模式手机端全屏态（2026-08-24 用户拍板）：默认「header 在上」的常规
  // 态——任何挂载（含视角跳转、手动开窗）都落在 header 下面，按全屏键才进
  // 沉浸、返回键退出。不再继承该窗口上次的全屏状态。
  const [mobileFs, setMobileFs] = useState(false);
  const themeName = FEMO_THEMES.find((t) => t.id === themeSel)?.name || themeSel;

  // actorNames（手机端 ProjPanel 需要）
  const actorNames = (proj.actors || []).map((a) => a.name.replace('@', ''));

  // Compute temporary connection line
  function getTempConnLine() {
    if (!conn) return null;
    const srcNode = nm.get(conn.srcId);
    if (!srcNode) return null;
    const ss = getNodeSize(srcNode);

    // 对于 FOR 出口，使用出圆圈的位置
    let srcPort;
    switch (conn.srcDir) {
      case 'top':
        srcPort = { x: srcNode.x + ss.w / 2, y: srcNode.y };
        break;
      case 'bottom':
        srcPort = { x: srcNode.x + ss.w / 2, y: srcNode.y + ss.h };
        break;
      case 'left':
        srcPort = { x: srcNode.x, y: srcNode.y + ss.h / 2 };
        break;
      case 'right':
        srcPort = { x: srcNode.x + ss.w, y: srcNode.y + ss.h / 2 };
        break;
      case 'center':
        // ForOut 节点是圆形，使用实际传入的 srcX, srcY
        srcPort = { x: conn.srcX || (srcNode.x + ss.w / 2), y: conn.srcY || (srcNode.y + ss.h / 2) };
        break;
      default:
        srcPort = { x: srcNode.x + ss.w, y: srcNode.y + ss.h / 2 };
    }
    // 【2026-08-30 跟手修复】出口/进入方向不再写死：旧逻辑固定按按下端口的
    // 方向出线 + 机械反向进线，拖动方向与端口方向稍有偏差（如按底部端口往
    // 右上拽），曲线就先反向扎出去再拐回来，画出诡异 S 弯"不跟手"。
    // 现在：按下的端口只决定出线锚点，出口与进入方向都按"鼠标相对端口的
    // 主轴"动态选择——曲线整体流向始终与手势一致。
    const dx = (conn.mx || 0) - srcPort.x;
    const dy = (conn.my || 0) - srcPort.y;
    const horizontal = Math.abs(dx) >= Math.abs(dy);
    // 出口方向：朝鼠标一侧流出
    const srcDir = horizontal ? (dx >= 0 ? 'right' : 'left') : (dy >= 0 ? 'bottom' : 'top');
    // 进入方向：抵达鼠标点时的行进方向 = 从源端口一侧进入（与出口同轴反向）
    const endDir = horizontal ? (dx >= 0 ? 'left' : 'right') : (dy >= 0 ? 'top' : 'bottom');
    return smartBezier(
      srcPort.x,
      srcPort.y,
      srcDir,
      conn.mx || srcPort.x,
      conn.my || srcPort.y,
      endDir
    );
  }

// ────────────────────────────────────────────────────────────
  // 手机端：构建 canvasContent（SVG + 节点层）传给 MobileLayout
  // 桌面端：内联渲染，结构不变
  // ────────────────────────────────────────────────────────────

  // 删除节点（供手机端 PropsPanel 调用）
  const handleDeleteSelNode = () => {
    if (!sel || sel.type !== 'node') return;
    const node = nm.get(sel.id);
    if (node?.type === 'special') {
      const isMandatory = node.specialType === 'START' || node.specialType === 'IN';
      const sameTypeNodes = nodes.filter(n => n.type === 'special' && n.specialType === node.specialType);
      const isOnlyExit = (node.specialType === 'END' || node.specialType === 'OUT') && sameTypeNodes.length <= 1;
      if (isMandatory || isOnlyExit) return;
    }
    deleteNode(sel.id);
  };
  // 删除边（供手机端 PropsPanel 调用）
  const handleDeleteSelEdge = () => {
    if (!sel || sel.type !== 'edge') return;
    setEdges((p) => p.filter((e) => e.id !== sel.id));
    setSel(null);
  };
  // 修改边条件（供手机端 PropsPanel 调用）
  const handleCondChange = (cond) => {
    if (!sel || sel.type !== 'edge') return;
    setEdges((p) => p.map((ed) => ed.id === sel.id ? { ...ed, cond } : ed));
  };
  // 编辑选中节点的 Action（供手机端 PropsPanel 调用）
  const handleEditSelAction = () => {
    if (!selNode || !selAction) return;
    setModal({ type: 'editNode', action: selAction, nodeId: selNode.id });
  };

  // 【刀2】视图登记制当前条目（activeViewId='job:<N>' → 登记表行）；观演
  // 覆盖层在桌面 CENTER 与手机树各挂一份，编辑现场原封不动地垫在下面。
  const activeWatchView = activeViewId !== 'edit'
    ? watchViews[Number(String(activeViewId).slice(4))]
    : null;
  // 【下拉版（2026-10-05 用户拍板提前落刀6 菜单）】视图清单：正在编辑 + 各场
  // 观演（新场次在前）；切到「编辑」=退出观演（该场不再自动抢屏，新场例外）。
  const switcherViews = [
    { id: 'edit', label: '正在编辑（未跑的稿）', status: null },
    ...Object.keys(watchViews).map(Number).sort((a, b) => b - a)
      .map((jid) => ({ id: `job:${jid}`, label: `Job ${jid}${watchViews[jid].meta?.scriptName ? ` · ${watchViews[jid].meta.scriptName}` : ''}`, status: watchViews[jid].mirror?.status || 'idle' })),
  ];
  function handleSwitchView(id) {
    if (id === 'edit') {
      watchExitedRef.current = watchJobRef.current;
      setActiveViewId('edit');
      return;
    }
    watchExitedRef.current = null;
    setActiveViewId(id);
  }

  if (isMobile) {
    // 窄视口（手机/平板竖屏）：提供移动端布局。
    // 插件模式同样支持——手机通过 tailscale 访问 dsh 时自动呈现手机版。
    return (
      <ErrorBoundary>
        <FontStyle scoped={plugin} />
        {/* 隐藏 file input——如今只剩 web 宿主自动挂载（?mount=1 的播种脚本按
            `input[type=file][accept=".femo"]` 唯一选择器找它注入）在用；人工
            导入 2026-09-30 起走系统对话框/目录浮层（FileReader 拿不到路径）。
            桌面工具栏那份在手机端不渲染，故此处补一份——与桌面共用同一个
            fileInputRef / handleImportFile，两条分支互斥挂载不冲突。 */}
        <input
          ref={fileInputRef}
          type="file"
          accept=".femo"
          style={{ display: 'none' }}
          onChange={handleImportFile}
        />
        {/* 运行守卫弹窗（移动端树）：zIndex 1000 > MobileLayout 的 900，确保可见 */}
        {runGuard !== null && (
          <div style={{ position: 'fixed', inset: 0, zIndex: 1000, background: 'rgba(0,0,0,0.35)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <div style={{
              maxWidth: 430, width: 'calc(100% - 48px)', padding: '18px 20px', borderRadius: 12,
              background: 'var(--femo-modal-bg, #fff)', border: '1px solid var(--femo-border, #e0e0e0)',
              boxShadow: '0 8px 28px rgba(0,0,0,0.22)', fontSize: 13, lineHeight: 1.6,
            }}>
              <div style={{ fontWeight: 700, marginBottom: 6 }}>⚠️ 有未落盘修改</div>
              <div style={{ color: 'var(--femo-text-secondary, #666)', marginBottom: 14 }}>
                {runGuard.textDirty && runGuard.graphDirty
                  ? '文本和画布图都被修改过，且互相不统一。'
                  : runGuard.textDirty
                    ? '文本被修改过，尚未应用到画布和 record。'
                    : '画布图被修改过，尚未应用到文本和 record。'}
                建议回去按对应的统一按钮（文本生图 / 图生文本）应用你要的版本；
                也可以放弃这些修改，以最后保存的 record 为准直接运行。
              </div>
              <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                <button
                  onClick={() => setRunGuard(null)}
                  style={{ padding: '6px 12px', borderRadius: 8, border: '1px solid var(--femo-border, #ccc)', background: 'transparent', cursor: 'pointer' }}
                >回去核查</button>
                <button
                  onClick={discardChangesAndRun}
                  style={{ padding: '6px 12px', borderRadius: 8, border: '1px solid #d96b2b', background: '#d96b2b', color: '#fff', cursor: 'pointer' }}
                >放弃修改，直接跑</button>
              </div>
            </div>
          </div>
        )}
        {/* Module 子画布导航（2026-09-06 手机端补齐）：onNodeDoubleTap=双击节点，
            与桌面 onDbl 同义（module 进子画布 / action 开编辑弹窗）；
            onNavigatePath=标题栏面包屑定位（2026-09-07 对齐桌面语义：点文件名
            回主画布、点模块名定位到该模块，桌面工具栏同款「保存当前画布 +
            切路径」）；onEnterModuleNode=属性面板「进入子画布」按钮。 */}
        <MobileLayout
          theme={theme}
          zIndex={plugin && mobileFs ? 900 : undefined}
          fixedMode={plugin ? mobileFs : true}
          onBack={plugin ? () => { setMobileFs(false); onBackToShell?.(); } : undefined}
          onExpand={plugin ? () => setMobileFs(true) : undefined}
          themeName={themeName}
          onCycleTheme={cycleTheme}
          proj={proj}
          actorNames={actorNames}
          onProjChange={setProj}
          cvRef={cvRef}
          pan={pan}
          setPan={setPan}
          scale={scale}
          setScale={setScale}
nodes={nodes}
          setNodes={setNodes}
          edges={edges}
          sel={sel}
          setSel={setSel}
          drag={drag}
          setDrag={setDrag}
          conn={conn}
          setConn={setConn}
          isPanning={isPanning}
          onMM={onMM}
          onMU={onMU}
          onCanvasDown={onCanvasDown}
          handleWheel={handleWheel}
          handlePortDown={handlePortDown}
          handlePortUp={handlePortUp}
          handleCanvasDragOver={handleCanvasDragOver}
          handleCanvasDrop={handleCanvasDrop}
          setGuides={updateGuides}
          canvasOpacity={canvasOpacity}
          canvasContent={
            <>
              <svg
                style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none', overflow: 'visible', zIndex: 24 }}
              >
                <defs>
                  {[['a','var(--femo-edge-flow)'],['as','var(--femo-edge-sel)'],['a_for','var(--femo-edge)'],['al','var(--femo-danger)'],['aj','var(--femo-warning)']].map(([id,col]) => (
                    <marker key={id} id={id} markerWidth="8" markerHeight="6" refX="7" refY="3" orient="auto">
                      <polygon points="0 0, 8 3, 0 6" fill={col} />
                    </marker>
                  ))}
                  {/* 流光渐变定义已于 round35 随 v8 多层 dash 方案移除（无引用） */}
                </defs>
                {sortedEdges.map((e) => {
                  const s = nm.get(e.src), t = nm.get(e.tgt);
                  if (!s || !t) return null;
                  const isCycleEdge = allCycleEdges.has(e.id);
                  const isParCycle = parCycleEdges.has(e.id);
                  const isParBroken = parBrokenEdges.has(e.id);
                  const isForBroken = forBrokenEdges.has(e.id) && !isCycleEdge; // && !isCycleEdge 对齐桌面端双保险（forBrokenEdges 计算时已排除环边）
                  const isSel = sel?.type === 'edge' && sel.id === e.id;
                  if (e.src === e.tgt) {
                    const ss = getNodeSize(s);
                    const cx = s.x + ss.w / 2, cy = s.y + ss.h / 2;
                    const pathD = `M${s.x+ss.w},${cy} C${cx+ss.w*0.8},${s.y-ss.h*0.4} ${cx+ss.w*0.8},${s.y-ss.h*0.4} ${cx},${s.y}`;
                    return (
                      <g key={e.id}>
                        <path d={pathD} fill="none" stroke="transparent" data-edge-id={e.id} strokeWidth={18} style={{cursor:'pointer',pointerEvents:'stroke'}} onClick={(ev) => { ev.stopPropagation(); setSel({ type: 'edge', id: e.id }); }} />
                        <path d={pathD} fill="none" stroke={isSel?'var(--femo-edge-sel)':'var(--femo-edge)'} strokeDasharray="5,3" markerEnd={`url(#${isSel?'as':'a_for'})`} style={{pointerEvents:'none', strokeWidth: isSel?'var(--femo-edge-w-sel)':'var(--femo-edge-w-thin)'}} />
                        {/* 流光：三层渐变光斑沿箭头方向流动（仅深色主题由 CSS 点亮） */}
                        <EdgeShimmer d={pathD} w={0.85} />
                      </g>
                    );
                  }
                  // 对齐桌面端的对象传参（2026-08-24 修复：旧版位置传参使 isCycleEdge/isParEdge/
                  // portEdgeGroupMap 全部退化为默认值——PAR 五线并一条、同端口多边不分流）
                  const geo = computeEdgeGeometry(e, s, t, {
                    isCycleEdge,
                    isParEdge: isParCycle || isParBroken,
                    parLineCount: 5,
                    parGap: 6,
                    portEdgeGroupMap,
                  });
                  if (!geo) return null;
                  const { pathDs, labelPos, srcDir, tgtDir } = geo;
                  const stroke = isSel ? 'var(--femo-edge-sel)' : isParBroken || isForBroken ? 'var(--femo-danger)' : isCycleEdge || isParCycle ? 'var(--femo-edge)' : 'var(--femo-edge-flow)';
                  // 虚线规则对齐桌面端（仅断裂边虚线）：环边实线——旧版 isCycleEdge?'7,3'
                  // 是手机端独有样式，把 FOR 循环回边错误画成虚线（2026-08-24 猫猫报告）
                  const dashed = isParBroken || isForBroken ? '5,3' : null;
                  const markerId = isSel ? 'as' : isParBroken || isForBroken ? 'al' : isCycleEdge || isParCycle ? 'a_for' : 'a';
                  return (
                    <g key={e.id}>
                      {pathDs.map((d, i) => (
                        <path key={i} d={d} fill="none" stroke="transparent" data-edge-id={e.id} strokeWidth={18} style={{cursor:'pointer',pointerEvents:'stroke'}} onClick={(ev) => { ev.stopPropagation(); setSel({ type: 'edge', id: e.id }); }} />
                      ))}
                      {pathDs.map((d, i) => (
                        <g key={`v${i}`}>
                          {/* 每条线都带箭头（对齐桌面端；单线边行为不变） */}
                          <path d={d} fill="none" stroke={stroke} strokeDasharray={dashed} markerEnd={`url(#${markerId})`} style={{pointerEvents:'none', strokeWidth: isSel?'var(--femo-edge-w-sel)':'var(--femo-edge-w-thin)'}} />
                          {/* 流光：仅金线（红色语义边不发光） */}
                          {!(isParBroken || isForBroken) && <EdgeShimmer d={d} w={0.85} />}
                        </g>
                      ))}
                      {/* 条件标签：与桌面端同款（2026-09-11 用户点名）——手机端此前是
                          rect 背景框 + 8 字截断（"done ==…"），现改为无框 + 全文显示，
                          字号/基线（9.5 / +4.5）与桌面端一致；手机端 SVG 整体
                          pointerEvents:none，文字不吃事件。 */}
                      {e.cond && labelPos && (
                        <text
                          x={labelPos.x}
                          y={labelPos.y + 4.5}
                          textAnchor="middle"
                          fontSize={9.5}
                          fontWeight={700}
                          fill={stroke}
                          fontFamily="var(--femo-font-mono)"
                          style={{ pointerEvents: 'none' }}
                        >
                          {e.cond}
                        </text>
                      )}
                    </g>
                  );
                })}
                {conn && (() => { const d = getTempConnLine(); return d ? <path d={d} fill="none" stroke="var(--femo-primary)" strokeWidth={2} strokeDasharray="6,3" style={{pointerEvents:'none'}} /> : null; })()}
              </svg>
              <SnapGuides guides={snapGuides} scale={scale} />
              {nodes.map((n) => {
                const enrichedNode = n.type === 'action' ? { ...n, action: actionMap.get(n.actionId) } : n;
                const commonProps = {
                  sel: sel?.type === 'node' && sel.id === enrichedNode.id,
                  onBody: (e) => {
                    e.stopPropagation();
                    if (drag || isPanning || conn) { setDrag(null); setIsPanning(false); setConn(null); return; }
                    setSel({ type: 'node', id: enrichedNode.id });
                    setDrag({ id: enrichedNode.id, sx: e.clientX, sy: e.clientY, ox: enrichedNode.x, oy: enrichedNode.y });
                  },
                  onPortDown: (e, dir, x, y) => handlePortDown(e, enrichedNode.id, dir, x, y),
                  onPortUp: (e, dir) => handlePortUp(e, enrichedNode.id, dir),
                  onBodyMouseUp: (e) => handleBodyMouseUp(e, enrichedNode.id),
                };
                if (enrichedNode.type === 'special') return <SpecialNodeView key={enrichedNode.id} node={enrichedNode} {...commonProps} isActive={activeNodeIds.has(enrichedNode.id)} />;
                if (enrichedNode.type === 'for_out') {
                  const motherNode = enrichedNode.forNodeId ? nm.get(enrichedNode.forNodeId) : null;
                  return <ForOutNodeView key={enrichedNode.id} node={enrichedNode} sel={sel?.type==='node'&&sel.id===enrichedNode.id} forSpecialType={motherNode?.specialType||'FOR'} onBodyMouseUp={(e) => handleBodyMouseUp(e, enrichedNode.id)} onBubbleClick={(nid) => { setDrag(null); setConn(null); setIsPanning(false); setSel({ type: 'node', id: nid }); }} onPortDown={(e, dir, x, y) => handlePortDown(e, enrichedNode.id, dir, x, y)} onPortUp={(e, dir) => handlePortUp(e, enrichedNode.id, dir)} />;
                }
                if (enrichedNode.type === 'par_out') return <ParOutNodeView key={enrichedNode.id} node={enrichedNode} sel={sel?.type==='node'&&sel.id===enrichedNode.id} onBody={(e) => { e.stopPropagation(); if (drag||isPanning||conn){setDrag(null);setIsPanning(false);setConn(null);return;} setSel({type:'node',id:enrichedNode.id}); setDrag({id:enrichedNode.id,sx:e.clientX,sy:e.clientY,ox:enrichedNode.x,oy:enrichedNode.y}); }} onPortDown={(e, dir, x, y) => handlePortDown(e, enrichedNode.id, dir, x, y)} onPortUp={(e, dir) => handlePortUp(e, enrichedNode.id, dir)} onBodyMouseUp={(e) => handleBodyMouseUp(e, enrichedNode.id)} />;
                if (enrichedNode.type === 'position') return <PositionNodeView key={enrichedNode.id} node={enrichedNode} {...commonProps} />;
                return <ActionNodeView key={enrichedNode.id} node={enrichedNode} {...commonProps} onBubbleClick={handleBubbleClick} onActionPatch={patchAction} nodeState={nodeStates[enrichedNode.id]} isActive={activeNodeIds.has(enrichedNode.id)} errorNodeIds={errorNodeIds} onDbl={() => { if (enrichedNode.type==='action'&&enrichedNode.action) setModal({type:'editNode',action:enrichedNode.action,nodeId:enrichedNode.id}); else if (enrichedNode.type==='module') { const mod=enrichedNode.modDef; if(mod) editModule(mod); } }} />;
              })}
            </>
          }
          lib={lib}
          mode={mode}
          locationPath={locationPath}
          allNames={allNames}
          onNew={() => setModal({ type: 'new' })}
          onAdd={addNode}
          onAddModule={addModuleNode}
          onAddSpecial={addSpecialNode}
          onAddPosition={addPositionNode}
          onEdit={(a) => setModal({ type: 'edit', action: a })}
          onEditModule={editModule}
          onNodeDoubleTap={(nodeId) => {
            const node = nm.get(nodeId);
            if (!node) return;
            if (node.type === 'module') { const mod = node.modDef; if (mod) editModule(mod); }
            else if (node.type === 'action') { const action = actionMap.get(node.actionId); if (action) setModal({ type: 'editNode', action, nodeId }); }
          }}
          onNavigatePath={(path) => { saveCurrentFlow(); setLocationPath(path); }}
          onEnterModuleNode={(nodeId) => { const mod = nm.get(nodeId)?.modDef; if (mod) editModule(mod); }}
          onMoveLibAction={moveActionToCanvas}
          onDragStart={handleLibDragStart}
          onSelectLib={handleSelectLib}
          onNewModule={(name) => {
            const newPath = [...locationPath, name];
            const newModule = { id: mid(), name, path: newPath, meta: {}, code: [], vars: [], nodes: makeDefaultNodes('module'), edges: [] };
            saveCurrentFlow();
            setModuleStore((prev) => [...prev, newModule]);
            setFlowStore((prev) => [...prev, { path: newPath, nodes: newModule.nodes, edges: newModule.edges }]);
            setLocationPath(newPath);
            setNodes(newModule.nodes);
            setEdges(newModule.edges);
            setFemoDirty(false);
          }}
          libSel={libSel}
          flowStatus={flowStatus}
          hasActiveRunningNodes={hasActiveRunningNodes}
          onRun={() => handleRunWorkflow(undefined, 'human', { reset: true })}
          onPause={handlePauseWorkflow}
          onResume={handleResumeWorkflow}
          nodeStates={nodeStates}
          actionStore={actionStore}
          activeNodeIds={activeNodeIds}
          errorNodeIds={errorNodeIds}
          bubbleOverlay={bubbleOverlay}
          onBubbleClose={handleBubbleClose}
          submitHumanInput={submitHumanInput}
          humanWaits={humanWaits}
          onBubbleClick={handleBubbleClick}
          femoText={femoText}
          onFemoChange={(v) => { setFemoText(v); setFemoDirty(true); }}
          femoError={femoError}
          FEMOrnings={FEMOrnings}
          femoDirty={femoDirty}
          debugLog={debugLog}
          onClearDebug={() => setDebugLog([])}
          compilerLog={compilerLog}
          onClearCompiler={() => setCompilerLog([])}
          femogenLog={femogenLog}
          onClearFemogen={clearFemogenLog}
          hostLog={hostLog}
          onClearHost={() => setHostLog([])}
          onCompileDebug={handleDebugRun}
          compilingDebug={debugRunning}
          onApplyFemo={handleApplyFemo}
          onRestoreFemo={handleRestoreFemo}
          onGraphToFemo={handleGraphToTextCommit}
          onImport={handleToolbarImport}
          onExport={handleToolbarExport}
          exportBusy={exportBusy}
          exportToast={exportToast}
          onOpenSoul={() => { setSoulForm({ soul_id: '', soul_name: '', description: '' }); setSoulFormError(''); setSoulModalOpen(true); }}
          backEdges={backEdges}
          onDeleteNode={handleDeleteSelNode}
          onDeleteEdge={handleDeleteSelEdge}
          onCondChange={handleCondChange}
          onEditAction={handleEditSelAction}
        />
        {/* ActionModalSoulModal 在手机端也需要 */}
        {modal && (
          <ActionModal
            init={modal.type !== 'new' ? modal.action : null}
            existingNames={[...allNames]}
            isModuleInternal={mode === 'module'}
            onSave={(action) => {
              const actionWithPath = { ...action, path: action.path || [...locationPath] };
              if (modal.type === 'editNode') {
                setNodes((p) => p.map((n) => n.id === modal.nodeId ? { ...n, label: `[${actionWithPath.name}]` } : n));
              } else if (modal.type === 'edit') {
                setNodes((p) => p.map((n) => n.actionId === actionWithPath.id ? { ...n, label: `[${actionWithPath.name}]` } : n));
              } else {
                addNode(actionWithPath);
              }
              setActionStore((prev) => {
                const idx = prev.findIndex((a) => a.id === actionWithPath.id);
                if (idx >= 0) { const updated = [...prev]; updated[idx] = actionWithPath; return updated; }
                return [...prev, actionWithPath];
              });
              setModal(null);
            }}
            onClose={() => setModal(null)}
          />
        )}
        <SoulModal
          open={soulModalOpen}
          onClose={() => setSoulModalOpen(false)}
          onCreated={() => setSoulModalOpen(false)}
          createUrl={plugin ? '/femo-plugin/souls' : getBackendBaseUrl() + '/api/souls/create'}
        />
        {/* 导入清单（第一级，2026-09-11）：**特意不传 onBrowse**——手机端的
            系统文件对话框开在电脑屏幕上，按了也够不着，留着只会让人以为按坏了。
            2026-09-30 起传 onBrowseDir：手机端自己的一腿=工程目录浮层（服务端
            projects/ 围栏内浏览/打开）。
            挂在这里而不是 MobileLayout 内部：zIndex 9999 的 fixed 浮层盖住
            移动端布局（900）与运行守卫（1000）即可，无需穿参数。 */}
        <FemoFileList
          open={femoFileOpen}
          files={femoFileList}
          loading={femoFileLoading}
          error={femoFileError}
          busyPath={femoFileBusyPath}
          onPick={handlePickFromList}
          onForget={handleForgetFromList}
          onBrowseDir={plugin ? undefined : () => openDirBrowse('open')}
          onClose={() => setFemoFileOpen(false)}
        />
        <FemoDirBrowse
          open={dirBrowseOpen}
          mode={dirBrowseMode}
          dir={dirBrowseDir}
          dirs={dirBrowseDirs}
          files={dirBrowseFiles}
          loading={dirBrowseLoading}
          error={dirBrowseError}
          busy={dirBrowseBusy}
          defaultName={proj.name || 'flow'}
          onEnterDir={handleDirEnter}
          onUpDir={handleDirUp}
          onCreateFolder={handleDirMkdir}
          onOpenFile={handleDirOpenFile}
          onSave={handleDirSave}
          onClose={() => setDirBrowseOpen(false)}
        />
        <FemoSaveReminder reminder={saveReminder} onChoice={resolveSaveReminder} />
        {/* 【刀2·下拉版】观演视图（手机端）：portal 到 body 顶层（z 3000）——
            dsh 聊天窗等 embedding 的层叠怪癖一概逃掉（用户实测旧 absolute/fixed
            被宿主皮顶穿）；编辑现场零触碰，退出即原样回来。 */}
        {activeWatchView && createPortal(
          <WatchView
            jobId={activeWatchView.jobId}
            meta={activeWatchView.meta}
            graph={activeWatchView.graph}
            mirror={activeWatchView.mirror}
            transport={engineTransport}
            fixed
            onExit={() => { watchExitedRef.current = activeWatchView.jobId; setActiveViewId('edit'); }}
            views={switcherViews}
            currentId={activeViewId}
            onSwitch={handleSwitchView}
            theme={theme}
          />,
          document.body,
        )}
        {/* 【刀2·下拉版】编辑态的观演入口（手机端）：浮游芯片（portal 顶层），
            点开下拉选场——标题栏是宿主/布局的，不往里塞东西。 */}
        {!activeWatchView && switcherViews.length > 1 && createPortal(
          <div
            data-femo-theme={theme}
            style={{ position: 'fixed', left: 10, bottom: 14, zIndex: 3000 }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '5px 8px', borderRadius: 999, background: 'var(--femo-panel-bg, #fff)', border: '1px solid var(--femo-border-strong, #ccc)', boxShadow: '0 4px 14px rgba(0,0,0,0.18)' }}>
              <span style={{ width: 8, height: 8, borderRadius: 99, flexShrink: 0, background: 'var(--femo-warning, #d99a2b)' }} />
              <ViewSwitcher views={switcherViews} currentId="edit" onSelect={handleSwitchView} fontSize={11.5} />
            </div>
          </div>,
          document.body,
        )}
      </ErrorBoundary>
    );
  }

  // ══════════════════════════════════════════
  // 桌面端原有渲染（保持完全不变）
  // ══════════════════════════════════════════
  return (
    <ErrorBoundary>
      <FontStyle scoped={plugin} />
      <div
        ref={editorRootRef}
        data-femo-theme={theme}
        style={{
          display: 'flex',
          // 插件模式整体缩放锁定 75%（zoom 连布局尺寸一起缩；
          // 弹窗 fixed 相对本容器定位，inset:0 跟随缩放）。
          width: '100%',
          height: plugin ? '100%' : '100vh',
          zoom: plugin ? 0.75 : 1,
          background: 'var(--femo-app-bg)',
          fontFamily: 'var(--femo-font-sans)',
          overflow: 'hidden',
        }}
      >
        {/* ── LEFT SIDEBAR（258 → 232 = 缩窄 10%）── */}
        <div
          style={{
            width: 232,
            background: 'var(--femo-panel-bg)',
            borderRight: 'var(--femo-border-w) solid var(--femo-border)',
            display: 'flex',
            flexDirection: 'column',
            flexShrink: 0,
            zIndex: 10,
            position: 'relative', // 调试窗口浮层的定位锚（absolute inset:0 盖住边栏）
          }}
        >
          <div
            style={{
              height: 50,
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'center',
              padding: '0 16px',
              borderBottom: 'var(--femo-border-w) solid var(--femo-border)',
              flexShrink: 0,
            }}
          >
            <div
              style={{
                fontWeight: 900,
                fontSize: 18,
                color: 'var(--femo-text-1)',
                letterSpacing: '-0.03em',
              }}
            >
              <span style={{ color: 'var(--femo-primary)' }}>FEMO</span> Generator
            </div>
            <div
              style={{
                fontSize: 10.5,
                color: 'var(--femo-neutral)',
                marginTop: 2,
                letterSpacing: '0.01em',
              }}
            >
              Flow Emerges Mag Opus.
            </div>
          </div>

          <div style={{ display: 'flex', borderBottom: 'var(--femo-border-w) solid var(--femo-border)' }}>
            {[
              ['library', '组件库'],
              ['project', '项目设置'],
            ].map(([k, v]) => (
              <button
                key={k}
                onClick={() => setTab(k)}
                style={{
                  flex: 1,
                  padding: '9px 0',
                  border: 'none',
                  background: 'none',
                  cursor: 'pointer',
                  fontSize: 11,
                  fontWeight: 700,
                  textTransform: 'uppercase',
                  letterSpacing: '0.07em',
                  color: tab === k ? 'var(--femo-primary)' : 'var(--femo-neutral)',
                  borderBottom: `var(--femo-border-w-selected) solid ${
                    tab === k ? 'var(--femo-primary)' : 'transparent'
                  }`,
                  fontFamily: 'var(--femo-font-sans)',
                  transition: 'all 0.12s',
                }}
              >
                {v}
              </button>
            ))}
          </div>

          <div style={{ flex: 1, overflow: 'auto', padding: '13px 13px' }}>
            {tab === 'library' ? (
              <LibPanel
                lib={lib}
                mode={mode}
                locationPath={locationPath}
                allNames={allNames}
                onNew={() => setModal({ type: 'new' })}
                onNewModule={(name) => {
                  const newPath = [...locationPath, name];
                  const newModule = {
                    id: mid(),
                    name,
                    path: newPath,
                    meta: {},
                    code: [],
                    vars: [],
                    nodes: makeDefaultNodes('module'),
                    edges: [],
                  };
                  // 保存当前画布到 flowStore
                  saveCurrentFlow();
                  // 添加新模块到 moduleStore
                  setModuleStore((prev) => [...prev, newModule]);
                  // 将新模块的默认 flow 加入 flowStore
                  setFlowStore((prev) => [
                    ...prev,
                    {
                      path: newPath,
                      nodes: newModule.nodes,
                      edges: newModule.edges,
                    },
                  ]);
                  // 切换路径
                  setLocationPath(newPath);
                  setNodes(newModule.nodes);
                  setEdges(newModule.edges);
                  setFemoDirty(false);
                  // 注意：autoFemo 会自动更新，无需手动 setFemoText
                }}
                onSelectLib={handleSelectLib}
                onAdd={addNode}
                onAddModule={addModuleNode}
                onAddSpecial={addSpecialNode}
                onAddPosition={addPositionNode}
                onEdit={(a) => setModal({ type: 'edit', action: a })}
                onEditModule={editModule}
                onDragStart={handleLibDragStart}
              />
              ) : mode === 'module' ? (
              (() => {
                const currentMod = moduleStore.find(
                  (m) =>
                    m.path.length === locationPath.length &&
                    m.path.every((s, i) => s === locationPath[i])
                );
                if (!currentMod) return <div style={{ color: 'var(--femo-text-4-weak)', fontSize: 12 }}>未找到模块</div>;
                const modAsProj = {
                  ...currentMod.meta,
                  name: currentMod.name,
                  vars: currentMod.vars || [],
                  code: currentMod.code || [],
                  actors: [],
                };
                return (
                  <ProjPanel
                    proj={modAsProj}
                    actorNames={[]}
                    onChange={(newData) => {
                      const { name, vars, code, actors, ...meta } = newData;
                      setModuleStore((prev) =>
                        prev.map((m) =>
                          m.path.length === locationPath.length &&
                          m.path.every((s, i) => s === locationPath[i])
                            ? { ...m, name: name || m.name, meta, vars: vars || [], code: code || [] }
                            : m
                        )
                      );
                    }}
                  />
                );
              })()
            ) : (
              <ProjPanel
                proj={proj}
                actorNames={(proj.actors || []).map((a) =>
                  a.name.replace('@', '')
                )}
                onChange={setProj}
              />
            )}
          </div>

          {/* ── 底部工具栏 ── */}
          <div style={{
            borderTop: 'var(--femo-border-w) solid var(--femo-border)',
            padding: '10px 13px',
            display: 'flex',
            gap: 8,
            flexShrink: 0,
          }}>
            {/* 底部三键（2026-09-08）：与手机端设置三键同套配方——等宽 flex:1 1 0 +
                FA 图标（FaPalette 主题 / FaUserPlus 新建SOUL / FaTerminal 调试）+
                minHeight 30 芯片家族高度；2026-09-29 文字去掉改纯图标，
                语义靠 title 悬停提示交代。桌面端有指针，反馈走
                hover 提亮 + 按压回缩（.femo-setting-btn，FontStyle 全局块）。
                顺序与手机端对齐：主题 → 新建 SOUL → 调试。红点内移防裁剪。 */}
            <button
              onClick={cycleTheme}
              title={`主题：${FEMO_THEMES.find((t) => t.id === themeSel)?.desc || themeSel}（点击切换）`}
              className="femo-setting-btn"
              style={{
                display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
                minHeight: 30, boxSizing: 'border-box',
                padding: '6px 8px', borderRadius: 'var(--femo-radius-md)',
                fontSize: 11, fontWeight: 600,
                fontFamily: 'var(--femo-font-sans)',
                cursor: 'pointer', transition: 'all 0.12s',
                border: 'var(--femo-border-w) solid var(--femo-border-strong)',
                background: 'var(--femo-bg)',
                color: 'var(--femo-text-2)',
                flex: '1 1 0', minWidth: 0,
                overflow: 'hidden',
              }}
            >
              <FaPalette size={12} style={{ flexShrink: 0 }} />
            </button>
            <button
              onClick={() => { setSoulForm({ soul_id: '', soul_name: '', description: '' }); setSoulFormError(''); setSoulModalOpen(true); }}
              title="新建 SOUL"
              className="femo-setting-btn"
              style={{
                display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
                minHeight: 30, boxSizing: 'border-box',
                padding: '6px 8px', borderRadius: 'var(--femo-radius-md)',
                fontSize: 11, fontWeight: 600,
                fontFamily: 'var(--femo-font-sans)',
                cursor: 'pointer', transition: 'all 0.12s',
                border: 'var(--femo-border-w) solid var(--femo-border-strong)',
                background: 'var(--femo-bg)',
                color: 'var(--femo-text-2)',
                flex: '1 1 0', minWidth: 0,
                overflow: 'hidden',
              }}
            >
              <FaUserPlus size={12} style={{ flexShrink: 0 }} />
            </button>
            <button
              onClick={() => setDebugOpen(true)}
              title="调试窗口：后端运行信息与报错的常驻日志流（新状态把旧记录刷下去）"
              className="femo-setting-btn"
              style={{
                display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
                minHeight: 30, boxSizing: 'border-box',
                padding: '6px 8px', borderRadius: 'var(--femo-radius-md)',
                fontSize: 11, fontWeight: 600,
                fontFamily: 'var(--femo-font-sans)',
                cursor: 'pointer', transition: 'all 0.12s',
                border: 'var(--femo-border-w) solid var(--femo-border-strong)',
                background: 'var(--femo-bg)',
                color: 'var(--femo-text-2)',
                flex: '1 1 0', minWidth: 0,
                overflow: 'hidden',
                position: 'relative',
              }}
            >
              <FaTerminal size={12} style={{ flexShrink: 0 }} />
              {debugLog.some((e) => e.level === 'error') && (
                <span
                  style={{
                    position: 'absolute',
                    top: 3,
                    right: 3,
                    width: 8,
                    height: 8,
                    borderRadius: 'var(--femo-radius-pill)',
                    background: 'var(--femo-danger)',
                    border: '1.5px solid var(--femo-bg)',
                  }}
                />
              )}
            </button>
          </div>

          {/* ── 调试窗口浮层：盖住整个边栏（不遮画布/编辑器）── */}
          {debugOpen && (
            <DebugPanel
              entries={debugLog}
              onClose={() => setDebugOpen(false)}
              onClear={() => setDebugLog([])}
              compilerEntries={compilerLog}
              onClearCompiler={() => setCompilerLog([])}
              femogenEntries={femogenLog}
              onClearFemogen={clearFemogenLog}
              hostEntries={hostLog}
              onClearHost={() => setHostLog([])}
              onCompile={handleDebugRun}
              compiling={debugRunning}
            />
          )}
        </div>

        {/* ── CENTER ── */}
        <div
          style={{
            flex: 1,
            display: 'flex',
            flexDirection: 'column',
            minWidth: 0,
            position: 'relative',   // 【刀2】观演覆盖层的定位锚
          }}
        >
          {/* 【刀2→下拉版】视图切换条（编辑态）：有观演条目且不在观演时，顶端
              常驻一条切换器——点开下拉选「正在编辑 / 各场戏」（2026-10-05 用户
              拍板：显示互斥、选择性的显示；自动进入只在新场开演时）。 */}
          {activeViewId === 'edit' && switcherViews.length > 1 && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '4px 14px', flexShrink: 0, borderBottom: '1px solid var(--femo-border)', background: 'var(--femo-warning-soft, rgba(217,154,43,0.12))' }}>
              <span style={{ width: 8, height: 8, borderRadius: 99, flexShrink: 0, background: 'var(--femo-warning, #d99a2b)' }} />
              <span style={{ fontSize: 11.5, color: 'var(--femo-text-2)' }}>
                {editMatchesJob ? '引擎有场次可看' : `引擎在跑 Job ${watchJobId}（与当前编辑稿不是同一版）`}——
              </span>
              <ViewSwitcher views={switcherViews} currentId="edit" onSelect={handleSwitchView} fontSize={11.5} />
            </div>
          )}
          {/* 【观演切换条·观演态同款（2026-10-08 用户拍板「header 别变」）】观演
              时这条也常驻：左侧黄点换绿点、文案换成观演知情（看的是哪场、与
              编辑稿是否同版），右侧同一个 ViewSwitcher 下拉——与编辑态唯一
              差异是文案，位置/形状/皮肤完全一致。 */}
          {activeViewId !== 'edit' && switcherViews.length > 1 && (() => {
            const watchedN = Number(String(activeViewId).slice(4));
            const watchedEntry = watchViews[watchedN];
            const wStatus = watchedEntry?.mirror?.status || 'idle';
            return (
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '4px 14px', flexShrink: 0, borderBottom: '1px solid var(--femo-border)', background: 'var(--femo-warning-soft, rgba(217,154,43,0.12))' }}>
              <span style={{ width: 8, height: 8, borderRadius: 99, flexShrink: 0, background: STATUS_COLOR[wStatus] || STATUS_COLOR.idle }} title={`观演状态：${STATUS_TEXT[wStatus] || wStatus}`} />
              <span style={{ fontSize: 11.5, color: 'var(--femo-text-2)' }}>
                正在观看 Job {watchedN}{watchedEntry?.meta?.scriptName ? ` · ${watchedEntry.meta.scriptName}` : ''}
                （状态：{STATUS_TEXT[wStatus] || wStatus}
                {editMatchesJob ? ' · 与当前编辑稿同一版' : ' · 与当前编辑稿不是同一版'}）——
              </span>
              <ViewSwitcher views={switcherViews} currentId={activeViewId} onSelect={handleSwitchView} fontSize={11.5} />
            </div>
            );
          })()}
          {/* 【刀2→原位版（2026-10-08 用户拍板「header 别变，只改画布内容」）】
              观演覆盖层退役——旧法 absolute 盖住整个 CENTER（连工具栏一起盖
              且自带一套观演 header），观演时 header 全乱、透明底让编辑画布
              透出来叠成两场。新法：观演内容只住画布那格（见下方 Canvas 容器
              处的三元渲染），编辑画布同拍收起——结构性杜绝两场叠画；工具栏
              恒在原位（运行/停止/打开/保存照常），观演时停止/继续的作用对象
              即当前观看的场。 */}
          {/* Toolbar（恒在——观演不隐藏，2026-10-08 拍板） */}
          <div
            style={{
              height: 50,
              position: 'relative', // 导出保存回执 toast 的定位锚点
              background: 'var(--femo-panel-bg)',
              borderBottom: 'var(--femo-border-w) solid var(--femo-border)',
              display: 'flex',
              alignItems: 'center',
              padding: '0 16px',
              gap: 10,
              flexShrink: 0,
            }}
          >
            <span style={{ fontSize: 11.5, color: 'var(--femo-text-3)', fontWeight: 600 }}>
              位置
            </span>
            <button
              {...crumbDropProps(['mainflow'])}
              onClick={() => {
                if (
                  locationPath.length !== 1 ||
                  locationPath[0] !== 'mainflow'
                ) {
                  saveCurrentFlow();
                  setLocationPath(['mainflow']);
                }
              }}
              disabled={
                locationPath.length === 1 && locationPath[0] === 'mainflow'
              }
              style={{
                padding: '4px 13px',
                borderRadius: 'var(--femo-radius-sm)',
                cursor: 'pointer',
                fontSize: 12,
                fontWeight: 700,
                fontFamily: 'var(--femo-font-sans)',
                border: `var(--femo-border-w-strong) solid ${
                  crumbDropHover === 'mainflow' || mode === 'mainflow'
                    ? 'var(--femo-primary)'
                    : 'var(--femo-border-strong)'
                }`,
                background:
                  crumbDropHover === 'mainflow' || mode === 'mainflow'
                    ? 'var(--femo-primary-soft-2)'
                    : 'var(--femo-surface)',
                color:
                  crumbDropHover === 'mainflow' || mode === 'mainflow'
                    ? 'var(--femo-primary)'
                    : 'var(--femo-text-3)',
                opacity: mode === 'mainflow' ? 0.7 : 1,
              }}
            >
              主流程
            </button>
            {locationPath.map((seg, idx) => {
              const segPath = locationPath.slice(0, idx + 1);
              const segKey = segPath.join('/');
              const crumbHot = crumbDropHover === segKey;
              return (
              <React.Fragment key={idx}>
                {idx > 0 && (
                  <span
                    style={{ color: 'var(--femo-text-4)', fontSize: 12, fontWeight: 600 }}
                  >
                    &gt;
                  </span>
                )}
                {idx === 0 ? null : (
                  <button
                    {...crumbDropProps(segPath)}
                    onClick={() => {
                      saveCurrentFlow();
                      const newPath = locationPath.slice(0, idx + 1);
                      setLocationPath(newPath);
                    }}
                    style={{
                      padding: '4px 10px',
                      borderRadius: 'var(--femo-radius-sm)',
                      cursor: 'pointer',
                      fontSize: 12,
                      fontWeight: 700,
                      border: `var(--femo-border-w-strong) solid ${
                        crumbHot
                          ? 'var(--femo-primary)'
                          : 'var(--femo-border-strong)'
                      }`,
                      background: crumbHot
                        ? 'var(--femo-primary-soft-2)'
                        : 'var(--femo-surface)',
                      color: crumbHot
                        ? 'var(--femo-primary)'
                        : 'var(--femo-text-3)',
                    }}
                  >
                    {seg}
                  </button>
                )}
              </React.Fragment>
              );
            })}
            {mode === 'module' && (
              <button
                onClick={() => {
                  saveCurrentFlow();
                  const newPath = locationPath.slice(0, -1);
                  setLocationPath(newPath);
                }}
                style={{
                  padding: '4px 12px',
                  fontSize: 11,
                  background: 'var(--femo-border-strong)',
                  border: 'none',
                  borderRadius: 'var(--femo-radius-md)',
                  cursor: 'pointer',
                }}
              >
                返回上级
              </button>
            )}{' '}
            <div style={{ flex: 1 }} />
            {/* 导出保存回执 toast：锚在工具栏右下方（保存按钮正下方），4s 自动消失。 */}
            {exportToast !== null && (
              <div
                key={exportToast.id}
                style={{
                  position: 'absolute',
                  top: 'calc(100% + 6px)',
                  right: 12,
                  zIndex: 90,
                  maxWidth: 'min(560px, 100%)',
                  padding: '7px 12px',
                  borderRadius: 8,
                  fontSize: 12,
                  lineHeight: 1.5,
                  fontWeight: 600,
                  wordBreak: 'break-all',
                  boxShadow: '0 4px 14px rgba(0,0,0,0.18)',
                  background: 'var(--femo-panel-bg)',
                  border: '1px solid var(--femo-success, #3ca050)',
                  color: 'var(--femo-success, #3ca050)',
                }}
              >
                {exportToast.text}
              </div>
            )}
            {/* 暂停反馈条（2026-09-07 静默吞错修复）：error=请求失败（红）；
                warning=受理未确认/幂等无操作（黄）。与 exportToast 同位——
                锚在工具栏右下方、保存按钮信息条的位置（2026-09-27 用户点名：
                原先上提 44px 会盖住运行/暂停等按钮，移下来让开按钮）。
                8s 自动消失（showPauseNotice 统一管理）。 */}
            {pauseNotice !== null && (
              <div
                key={pauseNotice.id}
                style={{
                  position: 'absolute',
                  top: 'calc(100% + 6px)',
                  right: 12,
                  zIndex: 91,
                  maxWidth: 'min(560px, 100%)',
                  padding: '7px 12px',
                  borderRadius: 8,
                  fontSize: 12,
                  lineHeight: 1.5,
                  fontWeight: 600,
                  wordBreak: 'break-all',
                  boxShadow: '0 4px 14px rgba(0,0,0,0.18)',
                  background: 'var(--femo-panel-bg)',
                  border: `1px solid ${pauseNotice.level === 'error' ? 'var(--femo-danger, #d24b4b)' : pauseNotice.level === 'info' ? 'var(--femo-ok, #4b9ad2)' : 'var(--femo-warn, #d29a4b)'}`,
                  color: pauseNotice.level === 'error' ? 'var(--femo-danger, #d24b4b)' : pauseNotice.level === 'info' ? 'var(--femo-ok, #4b9ad2)' : 'var(--femo-warn, #d29a4b)',
                }}
              >
                {pauseNotice.level === 'error' ? '⛔ ' : pauseNotice.level === 'info' ? '✅ ' : '⚠️ '}
                {pauseNotice.text}
              </div>
            )}
            {/* 运行控制（2026-09-11 定型：**按钮恒定，只变展示**）——三枚按钮各自
                钉死一个动作/一套样式/一句文案，从生到死不变；运行阶段只决定渲染
                哪几枚（三枚与「导入/导出」同为 ToolChip 家族：同高度/内边距/圆角/
                字号 + 各带一枚 FA 图标，只靠色调分语义）：
                  绿「运行」(FaPlay)      = fresh_start（reset:true 从头运行；未开跑与挂起态都出现）
                  红「停止」(FaStop)      = pause（running 与挂起态都出现；2026-09-12
                  用户点名 stop→pause 全链路改名，2026-09-30 再点名改回「停止」+fa-stop
                  方块——引擎语义不变，pause=suspended 挂起可续跑；
                  2026-09-20 拍板挂起态也保留此键——前后端状态混乱时的强停入口，
                  显式带 pluginJobId 走引擎档案裁决，重复按=幂等知情不误报）
                  琥珀「继续」(FaForward) = resume（从断点续跑；只在暂停之后的挂起态出现）
                挂起态顺序=常驻的运行键在前、挂起专属的继续键在后。（引擎无独立
                硬暂停语义——pause=suspended 可续跑）。状态实时化=run_state
                快照驱动。2026-09-24 用户点名暂停键全状态常驻（idle 也显示——
                没有可停执行体时按压=幂等知情回执，见 handlePauseWorkflow）。 */}
            {(flowStatus === 'idle' || flowStatus === 'paused') && (
              enginePending ? (
                // 【2026-09-19 冷启动补拉】芯片可点：宿主自动 2s 轮询为主，
                // 这里给用户一个立即重探的抓手（点了重拉 session-state，
                // 引擎就绪即换回运行/继续键，不再永远卡在加载态）。
                <ToolChip
                  icon={FaSpinner}
                  tone="neutral"
                  onClick={() => {
                    if (typeof onEngineRetry === 'function') {
                      pushDebug('info', '引擎', '手动重探引擎状态…');
                      onEngineRetry();
                    }
                  }}
                  title={typeof onEngineRetry === 'function'
                    ? '引擎冷启动中——就绪后自动恢复；点此立即重新探测'
                    : '引擎冷启动中（bridge 未就绪）——就绪后即可启动运行'}
                >
                  引擎启动中…
                </ToolChip>
              ) : (
                <ToolChip
                  icon={FaPlay}
                  tone="success"
                  onClick={() => handleRunWorkflow(undefined, 'human', { reset: true })}
                  title="从头运行整个FEMO脚本（fresh start；挂起的一次会自动存档）"
                >
                  运行
                </ToolChip>
              )
            )}
              {
                <ToolChip
                  icon={FaStop}
                  tone="danger"
                  onClick={handlePauseWorkflow}
                  title="停止（可续跑：断点保留，之后可点「继续」接着跑；挂起态重复按=幂等，状态混乱时可校正）"
                >
                  停止
                </ToolChip>
              }
            {flowStatus === 'paused' && (
              <ToolChip
                icon={FaForward}
                tone="warning"
                onClick={handleResumeWorkflow}
                title="继续（从断点续跑）"
              >
                继续
              </ToolChip>
            )}
            {/* 文件读写（2026-09-11 用户点名调序：从运行控制左侧移到右侧，与手机端
                标题栏同序；同日工具栏统一重造：与运行控制同款芯片、同带 FA 图标）。
                隐藏 file input 只服务 web 自动挂载（人工导入走对话框/目录浮层）；
                导出回执 toast 仍锚在工具栏右下方。 */}
            <input
              ref={fileInputRef}
              type="file"
              accept=".femo"
              style={{ display: 'none' }}
              onChange={handleImportFile}
            />
            <ToolChip
              icon={FaFolderOpen}
              tone="neutral"
              onClick={handleToolbarImport}
              title="打开 .femo（选择本地脚本文件）"
            >
              打开
            </ToolChip>
            <ToolChip
              icon={FaFloppyDisk}
              tone="neutral"
              onClick={handleToolbarExport}
              disabled={exportBusy}
              title={exportBusy ? '保存中…' : '保存 .femo（把当前FEMO脚本保存到本地）'}
            >
              {exportBusy ? '保存中…' : '保存'}
            </ToolChip>
            {/* 编译（零 token 干跑）入口 2026-09-08 迁入调试窗头部——
                工具栏位置退役：编译的日志就显示在调试窗，按钮放窗里语义更顺，
                工具栏只保留运行控制与文件读写。 */}
          </div>

          {/* Canvas（观演原位版：观演时编辑画布收起、观演画布顶上——同一格
              互斥渲染，绝不叠画。观演头不再单独占一条：场号/状态/通路知情
              由上方观演切换条交代，观演画布整体就是编辑画布的同格替身） */}
          {activeWatchView ? (
            <div style={{ flex: 1, position: 'relative', overflow: 'hidden', background: 'var(--femo-bg)' }}>
              <WatchView
                jobId={activeWatchView.jobId}
                meta={activeWatchView.meta}
                graph={activeWatchView.graph}
                mirror={activeWatchView.mirror}
                transport={engineTransport}
                embedded
                onExit={() => { watchExitedRef.current = activeWatchView.jobId; setActiveViewId('edit'); }}
                onToggleDebug={() => setDebugOpen(true)}
                theme={theme}
              />
            </div>
          ) : (
          <div
            ref={cvRef}
            style={{
              flex: 1,
              position: 'relative',
              overflow: 'hidden',

              overscrollBehaviorX: 'contain',
              overscrollBehaviorY: 'contain', /*禁止浏览器返回手势的冲突*/

              backgroundImage:
                'var(--femo-canvas-dots)',
              backgroundSize: '22px 22px',
              cursor: isPanning
                ? 'grabbing'
                : conn
                ? 'crosshair'
                : 'default',
            }}
            onMouseMove={onMM}
            onMouseUp={onMU}
            onMouseDown={onCanvasDown}
            onWheel={handleWheel}

            onMouseLeave={() => {
              setDrag(null);
              setConn(null);
              setIsPanning(false);
              isDraggingRef.current = false;
              isMouseDownRef.current = false;
            }}

            onDragOver={handleCanvasDragOver}
            onDrop={handleCanvasDrop}
          >
            {/* ★ 淡入动效容器 */}
            <div
              data-canvas-bg="true"
              style={{
                opacity: canvasOpacity,
                transition: 'opacity 0.2s ease',
                position: 'absolute',
                inset: 0,
              }}
            >
              {/* Transform wrapper for panning */}
              <div
                data-canvas-bg="true"
                style={{
                  transform: `translate(${pan.x}px, ${pan.y}px) scale(${scale})`,
                  transformOrigin: '0 0',
                  position: 'absolute',
                  inset: 0,
                }}
              >
              {/* SVG layer */}
<svg
  style={{
    position: 'absolute',
    inset: 0,
    width: '100%',
    height: '100%',
    pointerEvents: 'none',
    overflow: 'visible',
    zIndex: 24,
  }}
>
                <defs>
                  {[
                    ['a', 'var(--femo-edge-flow)'],
                    ['as', 'var(--femo-edge-sel)'],
                    ['a_for', 'var(--femo-edge)'],
                    ['al', 'var(--femo-danger)'],
                    ['aj', 'var(--femo-warning)'],
                  ].map(([id, col]) => (
                    <marker
                      key={id}
                      id={id}
                      markerWidth="8"
                      markerHeight="6"
                      refX="7"
                      refY="3"
                      orient="auto"
                    >
                      <polygon points="0 0, 8 3, 0 6" fill={col} />
                    </marker>
                  ))}
                  {/* 流光渐变定义已于 round35 随 v8 多层 dash 方案移除（无引用） */}
                </defs>

                {sortedEdges.map((e) => {
                  const s = nm.get(e.src),
                    t = nm.get(e.tgt);
                  if (!s || !t) return null;

                  const isBack = backEdges.has(e.id);
                  const isCycleEdge = allCycleEdges.has(e.id);
                  
                  // 自环边特殊处理（不走 computeEdgeGeometry）
                  if (e.src === e.tgt) {
                    const ss = getNodeSize(s);
                    const cx = s.x + ss.w / 2;
                    const cy = s.y + ss.h / 2;
                    const startX = s.x + ss.w;
                    const startY = cy;
                    const endX = cx;
                    const endY = s.y;
                    const midX = cx + ss.w * 0.8;
                    const midY = s.y - ss.h * 0.4;
                    const pathD = `M${startX},${startY} C${midX},${midY} ${midX},${midY} ${endX},${endY}`;
                    const isSel = sel?.type === 'edge' && sel.id === e.id;
                    console.log('[SVG self-loop] edge.id=', e.id, 'pathD=', pathD);
                    return (
                      <g key={e.id}>
                        <path
                          d={pathD}
                          fill="none"
                          stroke="transparent"
                          data-edge-id={e.id}
                          strokeWidth={18}
                          style={{ cursor: 'pointer', pointerEvents: 'stroke' }}
                          onMouseDown={(ev) => ev.stopPropagation()}
                          onClick={(ev) => {
                            ev.stopPropagation();
                            setSel({ type: 'edge', id: e.id });
                          }}
                        />
                        <path
                          d={pathD}
                          fill="none"
                          stroke={isSel ? 'var(--femo-edge-sel)' : 'var(--femo-edge)'}
                          markerEnd="url(#a)"
                          style={{ strokeWidth: isSel ? 'var(--femo-edge-w-sel)' : 'var(--femo-edge-w)' }}
                        />
                        {/* 流光：回边同为金线 */}
                        <EdgeShimmer d={pathD} w={1} />
                      </g>
                    );
                  }

                  // ── PAR 边判断 ──
                  const isParCycle = parCycleEdges.has(e.id);
                  const isParBroken = parBrokenEdges.has(e.id);
                  const isParEdge = isParCycle || isParBroken;

                  // ── 统一几何计算 ──
                  const geo = computeEdgeGeometry(e, s, t, {
                    isCycleEdge,
                    isParEdge,
                    parLineCount: 5,
                    parGap: 6,
                    portEdgeGroupMap,
                  });
                  if (!geo) return null;

                  // console.log('[SVG edge]', e.id, 'cond=', e.cond, 'isBack=', isBack,
                  //  'labelPos=', geo.labelPos, 'srcDir=', geo.srcDir, 'tgtDir=', geo.tgtDir,
                  //   'pathDs count=', geo.pathDs.length, 'midIdx=', geo.midIdx);

                  // ── 颜色与样式 ──
                  const isSel = sel?.type === 'edge' && sel.id === e.id;
                  const isForBroken = forBrokenEdges.has(e.id) && !isCycleEdge;
                  const isForOutEdge = nodes.some(n => (n.type === 'for_out' || n.type === 'par_out') && (n.id === e.src || n.id === e.tgt));
                  const isForBrokenFinal = isForBroken && !isForOutEdge;

                  const col = isParBroken ? 'var(--femo-danger)' :
                              isParCycle ? 'var(--femo-edge)' :
                              isForOutEdge ? 'var(--femo-edge)' :
                              isCycleEdge ? 'var(--femo-edge)' :
                              isForBrokenFinal ? 'var(--femo-danger)' :
                              isSel ? 'var(--femo-edge-sel)' :
                              'var(--femo-edge-flow)';
                  const mkr = isParBroken ? 'al' :
                              isParCycle ? 'a_for' :
                              isForBrokenFinal ? 'al' :
                              isSel ? 'as' :
                              (isForOutEdge || isCycleEdge) ? 'a_for' :
                              'a';
                  const dashArray = (isParBroken || isForBrokenFinal) ? '5,3' : 'none';

                  return (
                    <g key={e.id}>
                      {/* 透明点击区域：使用中间那条线 */}
                      <path
                        d={geo.pathDs[geo.midIdx]}
                        fill="none"
                        stroke="transparent"
                        data-edge-id={e.id}
                        strokeWidth={isParEdge ? 24 : 18}
                        style={{ cursor: 'pointer', pointerEvents: 'stroke' }}
                        onClick={(ev) => {
                          ev.stopPropagation();
                          setSel({ type: 'edge', id: e.id });
                        }}
                      />
                      {/* 可见线条：多条平行 */}
                      {geo.pathDs.map((pathD, i) => (
                        <g key={i}>
                          <path
                            d={pathD}
                            fill="none"
                            stroke={col}
                            strokeDasharray={dashArray}
                            markerEnd={`url(#${mkr})`}
                            style={{ pointerEvents: 'none', strokeWidth: isSel ? 'var(--femo-edge-w-sel)' : 'var(--femo-edge-w)' }}
                          />
                          {/* 流光：仅金线（红色语义边不发光） */}
                          {!isParBroken && !isForBrokenFinal && <EdgeShimmer d={pathD} w={1} />}
                        </g>
                      ))}
                      {/* 条件标签：所有边都显示（包括回边），无白色背景框，用贝塞尔中点 */}
                      {e.cond && (
                        <text
                          x={geo.labelPos.x}
                          y={geo.labelPos.y + 4.5}
                          textAnchor="middle"
                          fontSize={9.5}
                          fontWeight={700}
                          fill={col}
                          fontFamily="var(--femo-font-mono)"
                          style={{ pointerEvents: 'none' }}
                        >
                          {e.cond}
                        </text>
                      )}
                      {/* 源点圆点：多边同源时显示 */}
                      {!isBack &&
                        edges.filter((x) => x.src === e.src).length > 1 && (() => {
                          const sp = geo.srcPorts[geo.midIdx];
                          return sp ? (
                            <circle
                              cx={sp.x}
                              cy={sp.y}
                              r={4}
                              fill="var(--femo-primary)"
                              style={{ pointerEvents: 'none' }}
                            />
                          ) : null;
                        })()}
                    </g>
                  );
                })}

                {/* Temp connecting line */}
                {conn &&
                  (() => {
                    const pathD = getTempConnLine();
                    return pathD ? (
                      <path
                        d={pathD}
                        fill="none"
                        stroke="var(--femo-primary)"
                        strokeWidth={2}
                        strokeDasharray="6,3"
                        style={{ pointerEvents: 'none' }}
                      />
                    ) : null;
                  })()}
              </svg>
              <SnapGuides guides={snapGuides} scale={scale * effectiveZoom(cvRef.current)} />

              {/* Nodes */}
              {nodes.map((n) => {
                const enrichedNode = n.type === 'action'
                  ? { ...n, action: actionMap.get(n.actionId) }
                  : n;
                const commonProps = {
                  sel: sel?.type === 'node' && sel.id === enrichedNode.id,
                  onBody: (e) => {
                    e.stopPropagation();
                    // 如果鼠标上正粘着拖拽/连线/平移状态，单击任意节点直接清除
                    if (drag || isPanning || conn) {
                      setDrag(null);
                      setIsPanning(false);
                      setConn(null);
                      return;
                    }
                    setSel({ type: 'node', id: enrichedNode.id });
                    setDrag({
                      id: enrichedNode.id,
                      sx: e.clientX,
                      sy: e.clientY,
                      ox: enrichedNode.x,
                      oy: enrichedNode.y,
                    });
                  },
                  onPortDown: (e, dir, x, y) => handlePortDown(e, enrichedNode.id, dir, x, y),
                  onPortUp: (e, dir) => handlePortUp(e, enrichedNode.id, dir),
                  onBodyMouseUp: (e) => handleBodyMouseUp(e, enrichedNode.id),
                };

                if (enrichedNode.type === 'special') {
                  return (
                    <SpecialNodeView
                      key={enrichedNode.id}
                      node={enrichedNode}
                      {...commonProps}
                      isActive={activeNodeIds.has(enrichedNode.id)}
                    />
                  );
                }
// --- 原有 for_out 逻辑 ---
if (enrichedNode.type === 'for_out') {
  const isSel = sel?.type === 'node' && sel.id === enrichedNode.id;
  const motherNode = enrichedNode.forNodeId ? nm.get(enrichedNode.forNodeId) : null;
  return (
    <ForOutNodeView
      key={enrichedNode.id}
      node={enrichedNode}
      sel={isSel}
      forSpecialType={motherNode?.specialType || 'FOR'}
      onBodyMouseUp={(e) => handleBodyMouseUp(e, enrichedNode.id)}
      onBubbleClick={(nodeId) => {
        setDrag(null);
        setConn(null);
        setIsPanning(false);
        setSel({ type: 'node', id: nodeId });
      }}
      onPortDown={(e, dir, x, y) => handlePortDown(e, enrichedNode.id, dir, x, y)}
      onPortUp={(e, dir, x, y) => handlePortUp(e, enrichedNode.id, dir)}
    />
  );
}

// --- 新增 par_out 逻辑 ---
if (enrichedNode.type === 'par_out') {
  const isSel = sel?.type === 'node' && sel.id === enrichedNode.id;
  return (
    <ParOutNodeView
      key={enrichedNode.id}
      node={enrichedNode}
      sel={isSel}
      onBody={(e) => {
        e.stopPropagation();
        if (drag || isPanning || conn) {
          setDrag(null); setIsPanning(false); setConn(null);
          return;
        }
        setSel({ type: 'node', id: enrichedNode.id });
        setDrag({ id: enrichedNode.id, sx: e.clientX, sy: e.clientY, ox: enrichedNode.x, oy: enrichedNode.y });
      }}
      onPortDown={(e, dir, x, y) => handlePortDown(e, enrichedNode.id, dir, x, y)}
      onPortUp={(e, dir) => handlePortUp(e, enrichedNode.id, dir)}
      onBodyMouseUp={(e) => handleBodyMouseUp(e, enrichedNode.id)}
    />
  );
}
                if (enrichedNode.type === 'position') {
                  return (
                    <PositionNodeView key={enrichedNode.id} node={enrichedNode} {...commonProps} />
                  );
                }
                return (
                  <ActionNodeView
                    key={enrichedNode.id}
                    node={enrichedNode}
                    {...commonProps}
                    onBubbleClick={handleBubbleClick}
                    onActionPatch={patchAction}
                    nodeState={nodeStates[enrichedNode.id]}
                    isActive={activeNodeIds.has(enrichedNode.id)}
                    errorNodeIds={errorNodeIds}
                    onDbl={() => {
                      if (enrichedNode.type === 'action' && enrichedNode.action) {
                        setModal({
                          type: 'editNode',
                          action: enrichedNode.action,
                          nodeId: enrichedNode.id,
                        });
                      } else if (enrichedNode.type === 'module') {
                        const mod = enrichedNode.modDef;
                        if (mod) editModule(mod);
                      }
                    }}
                  />
                );
              })}

              {/* Empty state hint */}
              {nodes.filter((n) => n.type !== 'special').length === 0 &&
                !conn && (
                  <div
                    style={{
                      position: 'absolute',
                      inset: 0,
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: 'center',
                      pointerEvents: 'none',
                    }}
                  >
                    <div
                      style={{
                        fontSize: 14,
                        color: 'var(--femo-neutral)',
                        fontWeight: 600,
                      }}
                    >
                      从组件库添加 Action 到画布
                    </div>
                    <div
                      style={{ fontSize: 11.5, color: 'var(--femo-text-4-weak)', marginTop: 6 }}
                    >
                      点击节点端口连线 · 双击编辑 · Space+拖动平移画布 · Del
                      删除 · 拖拽组件到画布
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
          )}
        </div>

        {/* ── RIGHT PANEL ── */}
        <div
          style={{
            width: rightPanelWidth,
            background: 'var(--femo-panel-bg)',
            borderLeft: 'var(--femo-border-w) solid var(--femo-border)',
            display: 'flex',
            flexDirection: 'column',
            flexShrink: 0,
            position: 'relative',
          }}
        >
          {/* 拖拽手柄 */}
          <div
            onMouseDown={() => setIsResizingRight(true)}
            style={{
              position: 'absolute',
              left: -4,
              top: 0,
              bottom: 0,
              width: 8,
              cursor: 'col-resize',
              zIndex: 20,
            }}
          />
          <div
            style={{
              padding: '14px 16px',
              borderBottom: 'var(--femo-border-w) solid var(--femo-border)',
              minHeight: 160,
            }}
          >
            <div
              style={{
                fontSize: 9.5,
                fontWeight: 800,
                color: 'var(--femo-neutral)',
                textTransform: 'uppercase',
                letterSpacing: '0.1em',
                marginBottom: 13,
              }}
            >
              {selNode ? '节点属性' : selEdge ? '连线属性' : '属性面板'}
            </div>

            {selNode ? (
              <>
                <div
                  style={{
                    fontWeight: 700,
                    fontSize: 13,
                    color: 'var(--femo-text-1)',
                    marginBottom: 10,
                  }}
                >
                  {selNode.label}
                </div>
                {selNode.type === 'special' ? (
                  <>
                    <PR k="类型" v={selNode.specialType} />
                    <PR k="类别" v="特殊节点" />
                    {(selNode.specialType === 'FOR' || selNode.specialType === 'PAR') && (
                      <Field label="变化元素" hint={selNode.specialType === 'PAR' ? '并行遍历列表' : '列表全部循环一遍后走出口'}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                          <span style={{ fontSize: 12.5, color: 'var(--femo-text-2)', fontWeight: 600 }}>
                            {selNode.specialType === 'PAR' ? 'par' : 'for'}
                          </span>
                          <input
                            value={selNode.forCondition || ''}
                            onChange={(e) =>
                              setNodes((p) =>
                                p.map((n) =>
                                  n.id === selNode.id
                                    ? { ...n, forCondition: e.target.value }
                                    : n
                                )
                              )
                            }
                            placeholder={selNode.specialType === 'PAR' ? '@coder in coders' : '@wolf in allWolves'}
                            style={{ ...inp, flex: 1 }}
                          />
                        </div>
                      </Field>
                    )}
                    {(selNode.specialType === 'START' ||
                      selNode.specialType === 'IN') && (
                      <div
                        style={{
                          margin: '8px 0',
                          padding: '5px 8px',
                          background: 'var(--femo-success-soft)',
                          borderRadius: 'var(--femo-radius-sm)',
                          fontSize: 11,
                          color: 'var(--femo-success-strong)',
                          fontWeight: 700,
                        }}
                      >
                        入口节点（唯一）
                      </div>
                    )}
                    {SINK_ONLY.has(selNode.specialType) && (
                      <div
                        style={{
                          margin: '8px 0',
                          padding: '5px 8px',
                          background: 'var(--femo-danger-soft)',
                          borderRadius: 'var(--femo-radius-sm)',
                          fontSize: 11,
                          color: 'var(--femo-danger)',
                          fontWeight: 700,
                        }}
                      >
                        终端节点（仅入）
                      </div>
                    )}
                  </>
                ) : selNode.type === 'position' ? (
                  <>
                    <PR k="类别" v="空节点 (POSITION)" />
                    <div
                      style={{
                        margin: '8px 0',
                        padding: '5px 8px',
                        background: 'var(--femo-bg)',
                        borderRadius: 'var(--femo-radius-sm)',
                        fontSize: 11,
                        color: 'var(--femo-neutral)',
                        fontWeight: 700,
                      }}
                    >
                      仅占位，无内容
                    </div>
                  </>
                ) : (
                  <>
                    {selNode.action ? (
                      <>
                        {selNode.label && (
                          <PR k="节点名" v={selNode.label.replace(/[\[\]]/g, '')} />
                        )}
                        <PR k="Action 名" v={selNode.action.name || '?'} />
                        <PR
                          k="类型"
                          v={`@${selNode.action.executorType || 'ai'}`}
                        />
                        {selNode.action.executorActor && (
                          <PR k="执行者" v={selNode.action.executorActor} />
                        )}
                        {selNode.action.scope && (
                          <PR k="Scope" v={selNode.action.scope} />
                        )}
                        {selNode.action.outVars && (
                          <PR k="out" v={selNode.action.outVars} />
                        )}
                      </>
                    ) : null}
                    {selNode.type === 'module' && (
                      <PR k="引用" v={`&${selNode.modRef}`} />
                    )}
                  </>
                )}
                <div style={{ display: 'flex', gap: 6, marginTop: 12 }}>
                  {selNode.type === 'action' && selNode.action && (
                    <button
                      onClick={() =>
                        setModal({
                          type: 'editNode',
                          action: selNode.action,
                          nodeId: selNode.id,
                        })
                      }
                      style={{
                        ...btnS,
                        flex: 1,
                        padding: '5px 0',
                        fontSize: 11.5,
                      }}
                    >
                      编辑
                    </button>
                  )}
                  {!(
                    selNode.type === 'special' &&
                    (selNode.specialType === 'START' ||
                      selNode.specialType === 'IN')
                  ) && (
                    <button
                      onClick={() => {
                        if (
                          selNode.type === 'special' &&
                          (selNode.specialType === 'END' ||
                            selNode.specialType === 'OUT')
                        ) {
                          const sameType = nodes.filter(
                            (n) =>
                              n.type === 'special' &&
                              n.specialType === selNode.specialType
                          );
                          if (sameType.length <= 1) return;
                        }
                        deleteNode(selNode.id);
                      }}
                      style={{
                        ...btnS,
                        flex: 1,
                        padding: '5px 0',
                        fontSize: 11.5,
                        color:
                          selNode.type === 'special' &&
                          (selNode.specialType === 'START' ||
                            selNode.specialType === 'IN')
                            ? 'var(--femo-text-4-weak)'
                            : 'var(--femo-danger)',
                        borderColor:
                          selNode.type === 'special' &&
                          (selNode.specialType === 'START' ||
                            selNode.specialType === 'IN')
                            ? 'var(--femo-border)'
                            : 'var(--femo-danger-border)',
                      }}
                    >
                      删除
                    </button>
                  )}
                </div>
              </>
            ) : selEdge ? (
              <>
                <PR k="来源" v={nm.get(selEdge.src)?.label || '?'} />
                <PR k="目标" v={nm.get(selEdge.tgt)?.label || '?'} />
                {backEdges.has(selEdge.id) && (
                  <div
                    style={{
                      margin: '8px 0',
                      padding: '5px 8px',
                      background: 'var(--femo-danger-soft)',
                      borderRadius: 'var(--femo-radius-sm)',
                      fontSize: 11,
                      color: 'var(--femo-danger)',
                      fontWeight: 700,
                    }}
                  >
                    回环检测 -- while 循环
                  </div>
                )}
                {(() => {
                  const inEdges = edges.filter(
                    (e) => e.tgt === selEdge.tgt && !backEdges.has(e.id)
                  );
                  if (inEdges.length > 1) {
                    return (
                      <div
                        style={{
                          margin: '8px 0',
                          padding: '5px 8px',
                          background: 'var(--femo-warning-soft)',
                          borderRadius: 'var(--femo-radius-sm)',
                          fontSize: 11,
                          color: 'var(--femo-warning)',
                          fontWeight: 700,
                        }}
                      >
                        Join 节点 ({inEdges.length} 入口)
                      </div>
                    );
                  }
                  return null;
                })()}
                <Field label="if 条件" hint="如 game_over == false">
                  <input
                    value={selEdge.cond || ''}
                    onChange={(e) =>
                      setEdges((p) =>
                        p.map((ed) =>
                          ed.id === selEdge.id
                            ? { ...ed, cond: e.target.value }
                            : ed
                        )
                      )
                    }
                    placeholder="留空 = 无条件"
                    style={inp}
                  />
                </Field>
                <button
                  onClick={() => {
                    setEdges((p) => p.filter((e) => e.id !== selEdge.id));
                    setSel(null);
                  }}
                  style={{
                    ...btnS,
                    width: '100%',
                    color: 'var(--femo-danger)',
                    borderColor: 'var(--femo-danger-border)',
                    fontSize: 11.5,
                    padding: '5px 0',
                  }}
                >
                  删除连线
                </button>
              </>
            ) : libSel ? (
              (() => {
                let item = null;
                if (libSel.type === 'action') {
                  item =
                    lib.actions.find((a) => a.id === libSel.id) ||
                    lib.modules
                      .flatMap((m) => m.internalActions || [])
                      .find((a) => a.id === libSel.id);
                } else if (libSel.type === 'module') {
                  item = lib.modules.find((m) => m.id === libSel.id);
                }
                if (!item)
                  return <div style={{ color: 'var(--femo-text-4-weak)' }}>未找到项</div>;
                return (
                  <>
                    <div
                      style={{
                        fontWeight: 700,
                        fontSize: 13,
                        marginBottom: 10,
                        color: 'var(--femo-text-1)',
                      }}
                    >
                      {libSel.type === 'module' ? `&${item.name}` : item.name}
                    </div>
                    {libSel.type === 'action' ? (
                      <>
                        <PR k="类型" v={`@${item.executorType}`} />
                        {item.executorActor && (
                          <PR k="执行者" v={item.executorActor} />
                        )}
                        {item.scope && <PR k="Scope" v={item.scope} />}
                        {item.outVars && <PR k="out" v={item.outVars} />}
                      </>
                    ) : (
                      <PR k="模块" v={item.name} />
                    )}
                    <button
                      onClick={() => {
                        if (libSel.type === 'action')
                          setModal({ type: 'edit', action: item });
                        else editModule(item);
                      }}
                      style={{ ...btnS, marginTop: 8, width: '100%' }}
                    >
                      编辑
                    </button>
                  </>
                );
              })()
            ) : (
              <div
                style={{ color: 'var(--femo-text-4-weak)', fontSize: 11.5, lineHeight: 1.7 }}
              >
                点击节点或连线查看属性
                <br />
                <span style={{ fontSize: 10.5 }}>双击节点可编辑 Action</span>
              </div>
            )}
          </div>

      {/* FEMO Preview */}
      {/* 未保存警示条：插件=会话账里没有 scriptPath；独立=服务端 path 槽为空
          （undefined=槽还没拉到，不闪这条）。 */}
      {(plugin ? savedPath === undefined : standaloneSavedPath === null) && (
        <div style={{
          fontSize: 11,
          color: 'var(--femo-warning-strong)',
          background: 'var(--femo-warning-soft)',
          border: 'var(--femo-border-w) solid var(--femo-warning-border)',
          borderRadius: 'var(--femo-radius-sm)',
          padding: '4px 8px',
          marginBottom: 4,
          lineHeight: 1.4,
        }}>
          ⚠ 脚本未保存。外接依赖文件只支持绝对地址。
        </div>
      )}
      <FemoPreview
        value={femoText}
        onChange={(v) => { setFemoText(v); setFemoDirty(true); }}
        error={femoError}
        warnings={FEMOrnings}
        dirty={femoDirty}
        onApply={handleApplyFemo}
        onRestore={handleRestoreFemo}
        onGraphToFemo={handleGraphToTextCommit}
      />
      </div> {/* 闭合右侧面板 */}

      {/* ── MODAL ── */}
      {modal && (
        <ActionModal
          init={modal.type !== 'new' ? modal.action : null}
          existingNames={[...allNames]}
          isModuleInternal={mode === 'module'}
          onSave={(action) => {
            const actionWithPath = {
              ...action,
              path: action.path || [...locationPath],
            };
            if (modal.type === 'editNode') {
              setNodes((p) =>
                p.map((n) =>
                  n.id === modal.nodeId
                    ? { ...n, label: `[${actionWithPath.name}]` }
                    : n
                )
              );
            } else if (modal.type === 'edit') {
              setNodes((p) =>
                p.map((n) =>
                  n.actionId === actionWithPath.id
                    ? { ...n, label: `[${actionWithPath.name}]` }
                    : n
                )
              );
            } else {
              addNode(actionWithPath);
            }
            // 更新 actionStore
            setActionStore((prev) => {
              const idx = prev.findIndex((a) => a.id === actionWithPath.id);
              if (idx >= 0) {
                const updated = [...prev];
                updated[idx] = actionWithPath;
                return updated;
              } else {
                return [...prev, actionWithPath];
              }
            });
            // ⚡ 已删除 setFemoDirty(false)：原架构下这行是竞态触发点，
            //    现在不再有 autoFemo 自动同步机制，此处无需操作 dirty 状态。
            console.log('[ActionModal onSave] action 已更新, name:', actionWithPath.name);
            setModal(null);
          }}
          onClose={() => setModal(null)}
        />
      )}
      <BubbleOverlay
        bubbleOverlay={bubbleOverlay}
        nodes={nodes}
        nodeStates={nodeStates}
        humanWaits={humanWaits}
        actionStore={actionStore}
        onClose={handleBubbleClose}
        submitHumanInput={submitHumanInput}
      />


      {/* 运行守卫弹窗：存在未落盘修改时，运行按钮被拦截，让用户选定稿版本 */}
      {runGuard !== null && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 500, background: 'rgba(0,0,0,0.35)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div style={{
            maxWidth: 430, width: 'calc(100% - 48px)', padding: '18px 20px', borderRadius: 12,
            background: 'var(--femo-surface, #fff)', border: '1px solid var(--femo-border, #e0e0e0)',
            boxShadow: '0 8px 28px rgba(0,0,0,0.22)', fontSize: 13, lineHeight: 1.6,
          }}>
            <div style={{ fontWeight: 700, marginBottom: 6 }}>⚠️ 有未落盘修改</div>
            <div style={{ color: 'var(--femo-text-secondary, #666)', marginBottom: 14 }}>
              {runGuard.textDirty && runGuard.graphDirty
                ? '文本和画布图都被修改过，且互相不统一。'
                : runGuard.textDirty
                  ? '文本被修改过，尚未应用到画布和 record。'
                  : '画布图被修改过，尚未应用到文本和 record。'}
              建议回去按对应的统一按钮（文本生图 / 图生文本）应用你要的版本；
              也可以放弃这些修改，以最后保存的 record 为准直接运行。
            </div>
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
              <button
                onClick={() => setRunGuard(null)}
                style={{ padding: '6px 12px', borderRadius: 8, border: '1px solid var(--femo-border, #ccc)', background: 'transparent', cursor: 'pointer' }}
              >回去核查</button>
              <button
                onClick={discardChangesAndRun}
                style={{ padding: '6px 12px', borderRadius: 8, border: '1px solid #d96b2b', background: '#d96b2b', color: '#fff', cursor: 'pointer' }}
              >放弃修改，直接跑</button>
            </div>
          </div>
        </div>
      )}

      {/* SOUL modal: shared by plugin & standalone modes */}
      <SoulModal
        open={soulModalOpen}
        onClose={() => setSoulModalOpen(false)}
        onCreated={(data) => {
          setSoulModalOpen(false);
        }}
        createUrl={plugin ? '/femo-plugin/souls' : getBackendBaseUrl() + '/api/souls/create'}
      />

      {/* 导入清单（第一级，2026-09-11）：桌面端带右上角「浏览…」=二级系统文件
          对话框（插件=宿主 onImport；独立=服务端系统对话框，2026-09-30 起）。
          清单两模式都开：账本是公共层单源（插件走宿主回调、独立打 web 服务）。 */}
      <FemoFileList
        open={femoFileOpen}
        files={femoFileList}
        loading={femoFileLoading}
        error={femoFileError}
        busyPath={femoFileBusyPath}
        onPick={handlePickFromList}
        onForget={handleForgetFromList}
        onBrowse={handleBrowseImport}
        onClose={() => setFemoFileOpen(false)}
      />
      <FemoDirBrowse
        open={dirBrowseOpen}
        mode={dirBrowseMode}
        dir={dirBrowseDir}
        dirs={dirBrowseDirs}
        files={dirBrowseFiles}
        loading={dirBrowseLoading}
        error={dirBrowseError}
        busy={dirBrowseBusy}
        defaultName={proj.name || 'flow'}
        onEnterDir={handleDirEnter}
        onUpDir={handleDirUp}
        onCreateFolder={handleDirMkdir}
        onOpenFile={handleDirOpenFile}
        onSave={handleDirSave}
        onClose={() => setDirBrowseOpen(false)}
      />
      <FemoSaveReminder reminder={saveReminder} onChoice={resolveSaveReminder} />
    </div> {/* 闭合最外层 flex 容器 */}
    </ErrorBoundary>
  );
});
export default FEMOEditor;
