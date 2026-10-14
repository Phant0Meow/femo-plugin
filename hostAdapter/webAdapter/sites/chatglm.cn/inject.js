/**
 * inject.js — ChatGLM 网络闸（MAIN world，document_start）。
 *
 * 职责：把「这页 ChatGLM 说了什么」在网络上说得准——思考与正文分两路攒，
 * 生成开始/流收话各发一信。补全接口实证为 POST /chatglm/backend-api/assistant/
 * stream（2026-09-27 真页取证）；fetch 与 XHR 两道闸都架，共用同一套流解析器。
 *
 * 流格式（真页取证原话见 SITE.md）：SSE `data: <整条消息快照>`；parts[] 内容
 * 分型——type:think（思考，.think 字段）/ type:text（正文，.text 字段）/
 * type:tool_calls（内部信号，忽略）。中间帧是增量；part.status==='finish'
 * 的帧带该段全文（覆盖不叠加）。顶层 status==='finish' = 生成结束。
 *
 * api 探针保留（同 deepseek 包的理由）：上游换格式/换接口，一次下发就能取证。
 *
 * 2026-10-13 帧级取证仪表（纯记账不改收话）：j2735_44 账本文本=「多版结尾拼
 * 接 + tool call 语法（task_plan/proc_ranker）漏入正文」，而座席侧单流单交卷
 * 无异常痕迹——本解析器只按 logic_id 攒、text 段无条件全拼，若上游一轮发多个
 * 正文段（重写稿/工具段带 text 字段）就会被静默拼进话。仪表：流头/流尾原文、
 * 段登记（id/type/字数/finish/尾40字）、帧型直方图，收流终点一次性倒账。
 */
(() => {
  if (window.__webNetGate) return; // 脚本被重复注入时静默退出
  window.__webNetGate = true;

  const COMPLETION = '/chatglm/backend-api/assistant/stream';

  const emit = detail => {
    try { window.dispatchEvent(new CustomEvent('web-net', { detail })); } catch { /* 事件派发不可失败 */ }
  };

  // 逐字流（草稿轨）：解析器快照有变就发 delta——全量快照不带算子（finish 帧
  // 的整段覆盖天然被快照语义消化），content.js 节流后上报服务端喂 hub 草稿层。
  // start 时清长度指纹，防上轮残留压住本轮第一拍。
  let deltaLen = -1;
  const emitDelta = (thinking, content) => {
    const n = (thinking?.length ?? 0) + (content?.length ?? 0);
    if (n === deltaLen) return;
    deltaLen = n;
    emit({ phase: 'delta', thinking: String(thinking ?? ''), content: String(content ?? ''), ts: Date.now() });
  };

  /** 流解析器：按段（logic_id）攒，段完成帧覆盖为全文，顶层 finish 收卷。 */
  function makeParser() {
    const parts = new Map(); // logic_id → {type:'think'|'text', text, done}
    const order = [];
    let finished = false;
    // ── 取证仪表（纯记账）：gate-log 通道走座席日志进服务日志 ──
    const stats = { frames: 0, partFrames: 0, shapes: {}, samples: {} };
    let rawHead = '';
    let rawTail = '';
    let dumped = false;
    const log = (tag, text) => {
      const s = String(text ?? '');
      if (!s) return;
      for (let i = 0; i < s.length; i += 340) {
        emit({ phase: 'gate-log', line: tag + (i > 0 ? '…续' + (Math.floor(i / 340) + 1) : '') + ': ' + s.slice(i, i + 340), ts: Date.now() });
      }
    };
    function note(shape, obj) {
      stats.shapes[shape] = (stats.shapes[shape] ?? 0) + 1;
      if (!stats.samples[shape] && Object.keys(stats.samples).length < 12) {
        try { stats.samples[shape] = (JSON.stringify(obj) ?? 'null').slice(0, 240); } catch { stats.samples[shape] = '(不可序列化)'; }
      }
    }
    function dumpForensics() {
      if (dumped) return;
      dumped = true;
      log('流头取证', rawHead || '(空)');
      log('流尾取证', rawTail || '(空)');
      for (const [idx, key] of order.entries()) {
        const r = parts.get(key);
        log('段登记', '#' + (idx + 1) + ' id=' + key + ' type=' + r.type + ' 字数=' + r.text.length + ' finish=' + r.done + ' 尾40字=' + JSON.stringify(r.text.slice(-40)));
      }
      const hist = Object.entries(stats.shapes).sort((a, b) => b[1] - a[1]).map(([k, n]) => k + '×' + n).join('；');
      log('帧型直方图', '共 ' + stats.frames + ' 帧 / ' + stats.partFrames + ' 帧带 parts：' + (hist || '(无)'));
      for (const [shape, sample] of Object.entries(stats.samples)) log('样本[' + shape + ']', sample);
    }
    function handleObj(obj) {
      stats.frames += 1;
      const j = (() => { try { return JSON.stringify(obj) ?? ''; } catch { return ''; } })();
      if (j) {
        if (rawHead.length < 2500) rawHead += (rawHead ? '\n' : '') + j.slice(0, 2500 - rawHead.length);
        rawTail = (rawTail + '\n' + j).slice(-1500);
      }
      if (obj && Array.isArray(obj.parts)) {
        stats.partFrames += 1;
        for (const p of obj.parts) {
          const key = p?.logic_id || p?.id || '';
          if (!key) { note('part无id', p); continue; }
          if (!parts.has(key)) note('新段登记', { key, status: p?.status, contentTypes: (p?.content ?? []).map(c => c?.type) });
          if (!parts.has(key)) {
            parts.set(key, { type: 'think', text: '', done: false });
            order.push(key);
          }
          const rec = parts.get(key);
          const done = p?.status === 'finish';
          for (const c of (Array.isArray(p?.content) ? p.content : [])) {
            if (c?.type === 'think' && typeof c.think === 'string') {
              note(done ? 'think覆盖帧' : 'think增量帧', { key: key.slice(-8), len: c.think.length });
              rec.text = done ? c.think : rec.text + c.think;
            } else if (c?.type === 'text' && typeof c.text === 'string') {
              note(done ? 'text覆盖帧(id=' + key.slice(-8) + ')' : 'text增量帧(id=' + key.slice(-8) + ')', { key: key.slice(-8), len: c.text.length, 头60: c.text.slice(0, 60) });
              rec.type = 'text';
              rec.text = done ? c.text : rec.text + c.text;
            } else if (c?.type === 'tool_calls') {
              note('tool_calls帧', { key: key.slice(-8) });
            } else {
              note('未知内容型(' + (c?.type ?? '?') + ')(id=' + key.slice(-8) + ')', { key: key.slice(-8), c });
            }
          }
          if (done) rec.done = true;
        }
      } else {
        note(obj?.status === 'finish' ? '顶层finish帧' : '无parts帧', obj);
      }
      if (obj?.status === 'finish') finished = true;
    }
    const byType = type => order.filter(k => parts.get(k).type === type).map(k => parts.get(k).text).join('');
    return {
      get thinking() { return byType('think'); },
      get content() { return byType('text'); },
      get finished() { return finished; },
      get dumpForensics() { return dumpForensics; },
      feedRaw(raw) {
        // 原始 SSE 行头尾留痕（进 JSON.parse 之前的真原文）
        const s = String(raw ?? '');
        if (!s) return;
        const dl = s.split('\n').filter(l => l.startsWith('data:'));
        if (dl.length) {
          const one = dl.map(l => l.slice(0, 400)).join('\n');
          if (rawHead.length < 2500) rawHead += (rawHead ? '\n' : '') + one.slice(0, 2500 - rawHead.length);
          rawTail = (rawTail + '\n' + dl[dl.length - 1].slice(0, 400)).slice(-1500);
        }
      },
      feedLine(line) {
        const t = line.trim();
        if (!t.startsWith('data:')) return;
        const payload = t.slice(5).trim();
        if (!payload) return;
        try { handleObj(JSON.parse(payload)); } catch { /* 心跳等非 JSON 行忽略 */ }
      },
    };
  }

  // ── 会话名搭车（SPA 标题恒为「智谱清言」不随会话变——实测，会话名只能
  //    从页面自取的会话清单响应里收）：recent_list 等响应过闸时，树里任何
  //    同时带 conversation_id 与 title 的对象都收进清单，整包发一信。
  function emitTitles(text) {
    let json;
    try { json = JSON.parse(text); } catch { return; }
    const titles = {};
    (function walk(node, depth) {
      if (!node || typeof node !== 'object' || depth > 6) return;
      if (Array.isArray(node)) { for (const x of node) walk(x, depth + 1); return; }
      if (typeof node.conversation_id === 'string' && typeof node.title === 'string' && node.title.trim()) {
        titles[node.conversation_id] = node.title;
      }
      for (const v of Object.values(node)) walk(v, depth + 1);
    })(json, 0);
    if (Object.keys(titles).length) emit({ phase: 'titles', titles, ts: Date.now() });
  }

  // ── fetch 闸 ────────────────────────────────────────────────────────
  const origFetch = window.fetch;
  window.fetch = async function (...args) {
    const url = typeof args[0] === 'string' ? args[0] : (args[0]?.url ?? '');
    // 探针：页面调了哪些自家接口（按 URL 去重，只记一遍）——上游换接口一次下发就能取证。
    if (typeof url === 'string' && url.includes('-api/')) emit({ phase: 'api', url: String(url).slice(0, 140), ts: Date.now() });
    const res = await origFetch.apply(this, args);
    try {
      if (typeof url === 'string' && url.includes('/mainchat-api/conversation/')) {
        res.clone().text().then(t => emitTitles(t)).catch(() => { /* 搭车失败不干扰页面 */ });
      }
      if (typeof url === 'string' && url.includes(COMPLETION)) {
        emit({ phase: 'start', path: location.pathname, ts: Date.now() });
        deltaLen = -1;
        const ct = res.headers?.get?.('content-type') ?? '';
        if (ct.includes('text/event-stream') && res.body) {
          const [keep, probe] = res.body.tee();
          const parser = makeParser();
          let buf = '';
          probe
            .pipeThrough(new TextDecoderStream())
            .pipeTo(new WritableStream({
              write(chunk) {
                parser.feedRaw(chunk);
                buf += chunk;
                let idx;
                while ((idx = buf.indexOf('\n')) >= 0) { // 跨 chunk 缓冲：一行可能被拆在两片里
                  parser.feedLine(buf.slice(0, idx));
                  buf = buf.slice(idx + 1);
                }
                emitDelta(parser.thinking, parser.content);
              },
              close() {
                if (buf.trim()) parser.feedLine(buf);
                try { parser.dumpForensics(); } catch { /* 仪表不干扰收话 */ }
                emit({ phase: 'completed', thinking: parser.thinking, content: parser.content, finished: parser.finished, ts: Date.now() });
              },
            }))
            .catch(() => {
              try { parser.dumpForensics(); } catch { /* 仪表不干扰收话 */ }
              emit({ phase: 'completed', thinking: parser.thinking, content: parser.content, finished: parser.finished, ts: Date.now() });
            });
          // 把留给自己页面的那份原样还回去（status/headers 保真）
          return new Response(keep, { status: res.status, statusText: res.statusText, headers: res.headers });
        }
        emit({ phase: 'done', ts: Date.now() }); // 非 SSE 形态（JSON 报错等）= 即时结束
      }
    } catch { /* 网络闸绝不干扰页面本体：任何异常都放行原响应 */ }
    return res;
  };

  // ── XHR 闸（真站走哪条通道以页面为准，两道都架）────────────────────
  const origOpen = XMLHttpRequest.prototype.open;
  const origSend = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.open = function (method, url, ...rest) {
    try {
      const u = typeof url === 'string' ? url : String(url);
      this.__webUrl = u;
      if (u.includes('-api/')) emit({ phase: 'api', url: u.slice(0, 140), ts: Date.now() });
    } catch { /* 探针绝不干扰页面 */ }
    return origOpen.call(this, method, url, ...rest);
  };
  XMLHttpRequest.prototype.send = function (body) {
    const xhr = this;
    try {
      const u = String(xhr.__webUrl ?? '');
      if (u.includes('/mainchat-api/conversation/')) {
        xhr.addEventListener('loadend', () => {
          try { emitTitles(String(xhr.responseText ?? '')); } catch { /* 搭车失败不干扰页面 */ }
        });
      }
      if (u.includes(COMPLETION)) {
        emit({ phase: 'start', ts: Date.now() });
        deltaLen = -1;
        const parser = makeParser();
        let buf = '';
        let lastLen = 0;
        xhr.addEventListener('progress', () => {
          try {
            const text = xhr.responseText ?? '';
            if (text.length <= lastLen) return;
            const fresh = text.slice(lastLen);
            parser.feedRaw(fresh);
            buf += fresh;
            lastLen = text.length;
            let idx;
            while ((idx = buf.indexOf('\n')) >= 0) { parser.feedLine(buf.slice(0, idx)); buf = buf.slice(idx + 1); }
            emitDelta(parser.thinking, parser.content);
          } catch { /* responseType 非 text：解析不了就只在 loadend 报个空 */ }
        });
        xhr.addEventListener('loadend', () => {
          if (buf.trim()) parser.feedLine(buf);
          try { parser.dumpForensics(); } catch { /* 仪表不干扰收话 */ }
          emit({ phase: 'completed', thinking: parser.thinking, content: parser.content, finished: parser.finished, ts: Date.now() });
        });
      }
    } catch { /* 闸绝不干扰页面本体 */ }
    return origSend.call(this, body);
  };
})();
