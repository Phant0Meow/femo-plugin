"""
bridges/ContextExample.py — 默认上下文提取实现
===============================================
从数据库提取当前 session 的对话上下文，排除当前 prompt。
代码原则：所有代码不许写try静默兜底不报错，有错必须报错。

上下文拼接三种模式（2026-09-11 增量上下文立项；2026-09-17 起点改交付游标）：
  full                        — 本条之前所有可见内容（原有行为）
  incremental                 — 上次交付给本角色之后新增的可见内容；
                                起点=交付游标（随 checkpoint 落盘、续跑回填，
                                2026-09-28），游标缺失才回落查库
                                （react_steps 按 soul_id 取 MAX(turn_id)），
                                无既往发言=「之间」为开场到现在=等价全量
  first_full_then_incremental — 首轮全量、之后增量（与 incremental
                                同体；独立成 def 作为 harness 侧稳定接口名）
路由入口 build_session_context(session, actor_info, mode)。
harness 接口决定 mode（DSH 宿主后端钉 first_full_then_incremental），
FEMO脚本无感；直连模式等不钉的调用方吃默认 full。
"""

import json
import sys
import os
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from femoCompiler.db_utils import _get_conn
from femoCompiler.FEMO_scope_resolver import parse_scope_field, ids_match_scope
from typing import List, Optional, Dict, Any, Tuple

# ── 上下文可见性开关（2026-08-29 转写分离配套）────────────────────────
# 拼接上下文时各类内容的可见性：self=发言者本人（行 soul_id == 提问者），
# other=同房间其他角色。改这里的 0/1 即全局生效，无需动拼装逻辑。
# 配套：react_steps 按 step 分行存储（cot/tool_call/tool_result 各归各位），
# 上游节点的思考不再混在 response 里泄漏给下游。
VISIBILITY = {
    "self":  {"cot": 1, "response": 1, "tool": 1},
    "other": {"cot": 0, "response": 1, "tool": 0},
}

# ── 拼接模式常量（harness 接口按此钉 runner._context_mode）──────────────
MODE_FULL = 'full'
MODE_INCREMENTAL = 'incremental'
MODE_FIRST_FULL_THEN_INCREMENTAL = 'first_full_then_incremental'
_KNOWN_MODES = (MODE_FULL, MODE_INCREMENTAL, MODE_FIRST_FULL_THEN_INCREMENTAL)


# ── 演员双名制显示（2026-09-11 拍板，2026-09-12 三修定稿）────────────────
# 上下文里每个发言行显示「@角色名（括号名）」：角色名=@角色名（@ 保留，
# 不去重——@Eve（Eve）照写）。括号名按发言行身份取（2026-09-12 拍板）：
#   行带 soul_id          → Soul name（角色卡 soul_name）
#   无 soul_id 的人类发言 → user id 对应的 user name（查无此人退 uid 原样）
#   无 soul_id 的 AI 发言 → model id，仅 source:main（伪 soul 'main'）显示
#                           'main'；其余无 soul AI 行无法认领，维持 "AI" 兜底
# 台账行只存 soul_id/user_id，角色名必须由调用方把FEMO脚本 actors 定义穿线进来；
# 缺席（旧调用方/自定义 context）=空映射，渲染退回单名（原行为）。
def _actor_role_maps(actors_def) -> tuple:
    """从FEMO脚本 actors 定义提取「角色名」映射（@ 保留）。

    返回 (ai_soul_map, human_user_map, human_soul_map)：
      ai_soul_map     soul_id → @角色名（AI 角色，行按 soul_id 认领）；
                      source:main 裸角色额外记 'main' 键（伪 soul，行上
                      soul_id='main'）；
      human_user_map  source(user_id) → @角色名（人类角色，行按 user_id 认领）；
      human_soul_map  soul_id → @角色名（人类角色兜底——无 source 回退 owner 的
                      行 user_id 是真实 uid，与角色名对不上号，只能按行上的
                      soul_id 认亲，如 `human @玩家 = soul:human` 的玩家行）。
    同键多角色取先声明者。"""
    ai_soul, human_user, human_soul = {}, {}, {}
    if not actors_def:
        return ai_soul, human_user, human_soul
    for actor_name, adef in actors_def.items():
        role = str(actor_name).strip()
        if not role:
            continue
        if not role.startswith('@'):
            role = f'@{role}'
        atype = getattr(adef, 'type', None)
        atype = getattr(atype, 'value', atype)
        soul = getattr(adef, 'soul', None)
        source = getattr(adef, 'source', None)
        if atype == 'ai':
            if soul is not None:
                ai_soul.setdefault(str(soul), role)
            if str(source or '').strip() == 'main':
                ai_soul.setdefault('main', role)
        elif atype == 'human':
            if source is not None:
                human_user.setdefault(str(source), role)
            if soul is not None:
                human_soul.setdefault(str(soul), role)
    return ai_soul, human_user, human_soul


def _dual_name(role: str, display: str) -> str:
    """双名拼装：`@角色名（Soul name）`；缺一退单名（不去重，2026-09-11
    二次拍板——同名双写 @Eve（Eve）正是用户要的结构统一）。"""
    display = str(display or '').strip()
    role = str(role or '').strip()
    if role and display:
        return f"{role}（{display}）"
    return display or role


def _get_records_visible_to(
    user_ids: List[str] = None,
    soul_ids: List[str] = None,
    session_id: int = None,
    include_ai: bool = True,
    max_turns: int = 20,
    offset: int = 0,
    after_turn: Optional[int] = None,
    actor_ids: List[str] = None,
) -> List[Dict[str, Any]]:
    """获取指定 user 或 soul 可见的对话记录（仅当前 session）。

    after_turn：只取 turn_id > after_turn 的行（增量窗口；None=不过滤）。

    【actor_scope 第三通道（2026-10-11 双user 刀A）】作者拍板可见性三本账：
    戏内可见性归 actor_scope 和 soul_scope（scope 写了谁就存谁）；user_scope
    是参与权存证（哪个人类用户拥有或参与了这段记录），不参与戏内可见性判定。
    行分两代：
      · 旧行（actor_scope 列为空串，列补列前的存量）——完全走旧口径（提问者
        全裸=全可见；user/soul 两通道），行为零变化；
      · 新行（actor_scope 恒为 JSON 数组，'[]' 也是）——三 scope 全空=全员
        可见（作者拍板）；否则按 soul/actor 两通道判（提问者 soul ∈ 行
        soul_scope，或提问者 @ 名 ∈ 行 actor_scope）。
    """
    user_ids = user_ids or []
    soul_ids = soul_ids or []
    actor_ids = actor_ids or []
    conn = _get_conn()
    results = []

    query = """
        SELECT session_id, turn_id, oratio_idx, user_prompt AS content,
               timestamp, user_id, soul_id, user_scope, soul_scope, actor_scope,
               actor,
               'human' AS source
        FROM dialog
    """
    conditions = []
    params = []

    if session_id is not None:
        conditions.append("session_id = ?")
        params.append(session_id)

    if conditions:
        query += " WHERE " + " AND ".join(conditions)
    query += " ORDER BY session_id, turn_id, oratio_idx DESC"

    def _visible(row) -> bool:
        """行可见性判定（dialog / react 两表共用一份，防两处漂移）。"""
        row_user = parse_scope_field(row["user_scope"] or "[]")
        row_soul = parse_scope_field(row["soul_scope"] or "[]")
        row_actor_raw = row["actor_scope"] if "actor_scope" in row.keys() else ''
        row_actor = parse_scope_field(row_actor_raw or "[]")
        if not row_actor_raw:
            # 旧行（补列前落库）：旧口径原样——提问者全裸=全可见；user/soul 匹配。
            no_filter = not user_ids and not soul_ids
            match_user = user_ids and ids_match_scope(row_user, user_ids)
            match_soul = soul_ids and ids_match_scope(row_soul, soul_ids)
            return no_filter or bool(match_user) or bool(match_soul)
        # 新行：三 scope 全空=全员可见；否则 soul/actor 两通道（user 维度是
        # 参与权存证，不判戏内可见性——作者拍板「戏内可见性归 Actor 和 Soul」）。
        if not row_user and not row_soul and not row_actor:
            return True
        match_soul = soul_ids and ids_match_scope(row_soul, soul_ids)
        match_actor = actor_ids and ids_match_scope(row_actor, actor_ids)
        return bool(match_soul) or bool(match_actor)

    cursor = conn.execute(query, params)
    for row in cursor:
        if _visible(row):
            results.append(dict(row))

    if include_ai:
        query2 = """
            SELECT session_id, turn_id, step_idx, response AS content,
                   timestamp, soul_id, user_scope, soul_scope, actor_scope,
                   actor,
                   cot, tool_call, tool_result,
                   'ai' AS source
            FROM react_steps
        """
        if conditions:
            query2 += " WHERE " + " AND ".join(conditions)
        query2 += " ORDER BY session_id, turn_id, step_idx DESC"

        cursor2 = conn.execute(query2, params)
        for row in cursor2:
            if _visible(row):
                results.append(dict(row))

    conn.close()

    # 增量窗口：只保留「上次发言」之后的行（dialog/react 同一 turn 域）
    if after_turn is not None:
        results = [r for r in results if (r.get("turn_id", 0) or 0) > after_turn]

    # 按时间戳或 turn_id + idx 降序排列（最近的在前）
    results.sort(key=lambda r: (
        r.get("turn_id", 0),
        r.get("oratio_idx", 0) if r.get("source") == "human" else r.get("step_idx", 0)
    ), reverse=True)
    # 去重（2026-08-28 加固）：键加入 soul_id + user_id——不同角色/不同行种类的
    # 同号行不再互吃（旧键曾把出题与甲思考的 react 行 (turn1,step0) 判为重复，
    # 静默吞掉甲思考，导致甲亮答上下文丢前文）。撞键时不再静默丢行：全部保留
    # 并高声告警——历史台账存在旧竞态写入的同键行，硬报错会炸老场次回放，故
    # 选择"全保留+告警"；新引擎 turn 号由 _alloc_turn 独占分配，正常不会再撞。
    seen = set()
    unique = []
    for r in results:
        key = (r["session_id"], r["turn_id"],
               r.get("oratio_idx", -1) if r["source"] == "human" else r.get("step_idx", -1),
               r["source"], str(r.get("soul_id") or ""), str(r.get("user_id") or ""))
        if key in seen:
            print(f"[ctx-dbg] ⚠️ 台账同键重复行（保留不丢）: key={key} "
                  f"content={str(r.get('content', ''))[:60]!r}")
        else:
            seen.add(key)
        unique.append(r)
    # 截断到 max_turns
    return unique


def _actor_scope_ids(actor_info: dict) -> tuple:
    """从 actor_info 提取 (user_ids, soul_ids, actor_ids) 提问者身份。

    actor_ids（2026-10-11 双user 刀A）：@ 全名（actor_info['actor']，引擎拼
    actor_info 时随行）——读侧 actor_scope 匹配的钥匙，AI 人类都有。"""
    user_ids = []
    soul_ids = []
    actor_ids = []
    info = actor_info or {}
    if "user" in info:
        user_ids.append(str(info["user"]))
    if "soul" in info:
        soul_ids.append(str(info["soul"]))
    if info.get("actor"):
        actor_ids.append(str(info["actor"]))
    return user_ids, soul_ids, actor_ids


def _last_speech_turn(session_id: int, soul_id: str) -> Optional[int]:
    """查库：该 soul 在本 session 的最后一次 AI 发言所在 turn（无发言→None）。

    增量模式的唯一起点事实源——不经参数、不查内存，谁拼增量谁查询。
    注意：裸角色 soul_id 落库为 ''，共享命名空间（另案处理）。"""
    conn = _get_conn()
    try:
        row = conn.execute(
            "SELECT MAX(turn_id) AS t FROM react_steps WHERE session_id = ? AND soul_id = ?",
            (session_id, str(soul_id or '')),
        ).fetchone()
        t = row["t"] if row else None
        return int(t) if t is not None else None
    finally:
        conn.close()


def _render_context(records: List[Dict[str, Any]], soul_ids: List[str],
                    actors_def: Optional[dict] = None,
                    as_json: bool = False) -> str:
    """把可见记录行渲染成上下文（原 get_session_context 后半段）。

    scope 过滤已由 _get_records_visible_to 完成；这里负责名字解析、react 行
    按 (turn_id, soul_id) 分组、VISIBILITY 拼装（cot/tool 剥离在此）、排序。

    as_json=False（缺省）：文本形态——「[名字]：\\n内容」按序拼接（原行为）。
    名字走双名制「@角色名（Soul name）」（不去重），actors_def 缺席时退回
    单名（原行为）。

    as_json=True：结构化形态——发言条目列表的 JSON 串（ensure_ascii=False）。
    每条 {"actor", "soul_name", "steps": [...]}（2026-10-11 刀H 定稿：第一格=
    剧本 actor 名，第二格=soul_name 位——AI 的 soul 名 / 人类的绑定 user 显示
    名；soul id 不再进上下文）；steps = 该发言的逐轮轨迹：
      - dialog 行（旁白/提醒/人类输入）天然单轮 → steps 只有一个
        {"response": 内容}；
      - AI 发言按 react 轮逐轮展开，每轮 {"cot"?, "tool_call"?, "tool_result"?,
        "response"?}——键是否存在 = VISIBILITY 常量裁决（别人的轮次根本不
        带 cot/tool 键），键在 = 允许显示且非空。
    消费口径：台词 = 最后一个非空 response；要全轨迹展示直接遍历 steps。
    节点提醒行（femoshow-*）另带条目级 "showprompt": true。"""
    if not records:
        return "[]" if as_json else ""

    # 排序主键（2026-08-29 换 turn 主序）：turn_id 在 _alloc_turn 后=节点因果
    # 序，par 慢分支的发言按自己节拍归位（910 实证），不再被墙钟完成时间打乱；
    # 节点内按 timestamp、idx 兜底（兼管 legacy 撞号行）。react 行按
    # (turn_id, soul_id) 分组、step_idx 升序拼轮，可见性由文件顶部 VISIBILITY
    # 控制：自己=cot/response/tool 全量，别人=只拼 response（tool 可开关）。
    # legacy 全量转写行（cot/tool 列为空）按 response 原样渲染，不做正则剥除。
    from femoCompiler.db_utils import get_soul_by_id, get_user_by_id
    import json
    name_cache = {}
    ai_soul_map, human_user_map, human_soul_map = _actor_role_maps(actors_def)

    def _parse_first_id(raw):
        """从可能是 JSON 数组的字段中提取第一个 ID 字符串"""
        if not raw:
            return ""
        if isinstance(raw, list):
            return str(raw[0]) if raw else ""
        if isinstance(raw, str):
            # 尝试 JSON 解析
            s = raw.strip()
            if s.startswith('[') and s.endswith(']'):
                try:
                    arr = json.loads(s)
                    if isinstance(arr, list) and arr:
                        return str(arr[0])
                except Exception:
                    pass
            return s
        return str(raw)

    def get_names(record):
        """条目双名拆分（2026-10-11 用户拍板，刀H）：返回 (actor, soul_name)。
        actor=剧本里的 actor 名（Chronica actor 列直读；旧行/列空回退 actors_def
        的角色映射；没有就是空串）。soul_name 位：AI=soul 的 soul_name（无绑定
        soul 或 soul 无名=空）；人类=绑定 user 的 user_name（无绑定/无名=空）。
        soul id 不再进上下文（用户拍板「不显示 soul id」）。返回 None=整条不进
        （引擎内部行：femo-/femoshow- 前缀之外的 femo- 系）。"""
        row_actor = ""
        try:
            if "actor" in record.keys():
                row_actor = str(record.get("actor") or "").strip()
        except AttributeError:
            row_actor = str(record.get("actor") or "").strip()
        source = record.get("source")
        if source == "human":
            uid = _parse_first_id(record.get("user_id"))
            row_soul = _parse_first_id(record.get("soul_id", ""))
            if uid and uid.startswith('femoshow-'):
                return ("[节点提醒]", "")
            if uid and uid.startswith('femo-'):
                return None
            # actor：Chronica 列直读优先；旧行回退 actors_def 认领（先按行
            # user_id，再按行 soul_id——无 source 回退 owner 的行两种键都可能带）
            role = (human_user_map.get(uid) if uid else None) \
                or (human_soul_map.get(row_soul) if row_soul else None)
            actor = row_actor or role or ""
            # 第二个显示位：人类读绑定 user 的 user_name（用户拍板「有绑定 user
            # 就显示 user name，没绑定或没写 name 就留空」）
            soul_disp = ""
            if uid:
                if uid not in name_cache:
                    user = get_user_by_id(uid)
                    name_cache[uid] = str((user or {}).get("user_name") or "").strip()
                soul_disp = name_cache[uid]
            return (actor, soul_disp)
        else:  # ai
            sid = _parse_first_id(record.get("soul_id"))
            if not sid:
                # 裸角色行（无 soul）：无键可认领，actor 尽量给（列上有就上）
                return (row_actor, "")
            # actor：Chronica 列直读优先（台词行记执行者角色名）；旧行回退
            # actors_def 的 soul→角色 映射（source:main 裸天使走 'main' 键）
            actor = row_actor or str(ai_soul_map.get(sid) or "")
            # 第二个显示位：soul 的 soul_name（用户拍板「有绑定 soul 就显示
            # soul name，没绑定或这个 soul 没有 name 就留空」）——source:main
            # 伪 soul 无角色卡，旧版强显 'main' 的兜底退役，留空。
            soul_disp = ""
            if sid not in name_cache:
                soul = get_soul_by_id(sid)
                name_cache[sid] = str((soul or {}).get("soul_name") or "").strip()
            soul_disp = name_cache[sid]
            return (actor, soul_disp)

    def _is_self(row):
        row_soul = str(row.get("soul_id") or "")
        return bool(soul_ids) and row_soul in {str(s) for s in soul_ids}

    # react 行按 (turn_id, soul_id) 分组成一个发言块；dialog 行（旁白/提醒/
    # 人类输入）保持逐行。items 元素=(turn_id, timestamp, idx, seq, entry, rounds)：
    # entry 是结构化发言条目（soul_id/soul_name/response[+cot/tool_results]），
    # rounds 仅 AI 发言块带（每轮一条拼好的文本，文本形态用）。
    ai_groups = {}
    items = []
    seq = 0
    for r in records:
        names = get_names(r)
        if names is None:
            continue
        ts = r.get("timestamp", 0) or 0
        turn = r.get("turn_id", 0) or 0
        if r.get("source") == "ai":
            key = (turn, str(r.get("soul_id") or ""))
            g = ai_groups.setdefault(key, {"rows": [], "ts": ts, "names": names, "self": _is_self(r)})
            g["rows"].append(r)
            g["ts"] = min(g["ts"], ts)
        else:
            entry = {
                # 刀H 条目形状（2026-10-11 用户拍板）：第一格=actor name（剧本
                # 角色名），第二格=soul_name 位（人类=user 显示名）——soul id
                # 不再进上下文。
                "actor": names[0],
                "soul_name": names[1],
                # 统一条目形状（2026-09-13 v2）：一切发言都是 steps——dialog 行
                # （旁白/提醒/人类输入）天然单轮，AI 行见下方逐 react 轮展开。
                "steps": [{"response": r.get("content", "")}],
            }
            # femoshow-* 行 = 节点提醒（showprompt 的落库形态）——文本形态渲染成
            # [节点提醒] 前缀（get_names 已返回），JSON 形态加标记位供消费方识别。
            if str(r.get("user_id") or "").startswith("femoshow-"):
                entry["showprompt"] = True
            items.append((turn, ts, r.get("oratio_idx", 0) or 0, seq, entry, None))
            seq += 1
    for key in sorted(ai_groups.keys()):
        g = ai_groups[key]
        vis = VISIBILITY.get("self" if g["self"] else "other", VISIBILITY["other"])
        rounds = []
        steps = []
        for row in sorted(g["rows"], key=lambda x: (x.get("step_idx", 0) or 0)):
            parts = []
            step = {}
            cot_s = str(row.get("cot") or "").strip()
            tool_result = str(row.get("tool_result") or "").strip()
            tool_call = str(row.get("tool_call") or "").strip()
            # 注意：SELECT 里 response AS content——ai 行的发言在 content 键，
            # 读 response 键会永远拿到空（915 场实测：Eve 谜面整块消失）。
            resp_text = str(row.get("content") or row.get("response") or "").strip()
            # 可见性语义（2026-09-13 v2）：VISIBILITY 决定「键是否存在」——
            # 别人的轮次根本不带 cot/tool 键；键在 = 允许显示且非空。
            # 每行一个 step（react 轮），逐轮全量保留，消费方自行取舍
            # （现状：台词 = 最后一个非空 response；将来要全轨迹展示直接遍历）。
            if vis.get("cot") and cot_s:
                parts.append(f"[思考] {cot_s}")
                step["cot"] = cot_s
            if vis.get("tool"):
                if tool_result:
                    parts.append(tool_result)
                    step["tool_result"] = tool_result
                elif tool_call:
                    parts.append(f"[工具调用] {tool_call}")
                if tool_call:
                    # 轨迹完整性（2026-09-13 v2）：call 与 result 都独立留键——
                    # 文本形态保持 result 优先的旧排版，JSON 不丢调用原文。
                    step.setdefault("tool_call", tool_call)
            if vis.get("response") and resp_text:
                parts.append(resp_text)
                step["response"] = resp_text
            if parts:
                rounds.append("\n".join(parts))
            if step:
                steps.append(step)
        if not rounds:
            continue
        entry = {"actor": g["names"][0], "soul_name": g["names"][1], "steps": steps}
        # idx 取大数：同一 turn 内 react 块永远排在 prompt/show/人类输入之后
        items.append((key[0], g["ts"], 10 ** 9, seq, entry, rounds))
        seq += 1
    items.sort(key=lambda it: (it[0], it[1], it[2], it[3]))
    if as_json:
        return json.dumps([it[4] for it in items], ensure_ascii=False)
    lines = []
    for _, _, _, _, entry, rounds in items:
        # 文本形态双名拼装沿用旧观感（刀H：条目改存 actor/soul_name 两格，
        # 双名 = '@角色（显示名）'；两格全空才退简洁兜底——兼容壳路径用）
        nm = _dual_name(entry.get('actor', ''), entry.get('soul_name', '')) or '未署名'
        if rounds is None:
            lines.append(f"[{nm}]：\n{entry['steps'][0]['response']}")
        else:
            lines.append(f"[{nm}]：\n" + "\n\n".join(rounds))
    return "\n\n".join(lines)


# ═══ 三种拼接模式（只写拼接过程，工具全走上面的公共函数）════════════════

# ── 交付游标（2026-09-17 宿主补课/统一增量锚点）────────────────────────
# 「上下文发到哪一条了」：(session_id, soul_id) → 已交付的最大 turn_id。
# 规则全员统一（普通 AI/main/人类一视同仁，无单独链路）：
#   ①增量锚点=游标（缺键惰性查库初始化=自己最近发言——仅剩档案也无游标的
#     极端回落；正常续跑由 checkpoint 回填 restore_delivery_cursors 接续，
#     2026-09-28：游标不落盘时进程重启即回落旧行为，收卷一拍后回落锚点=
#     收卷号，会吞掉「收到节点提醒→说完落账」之间别人的发言）；
#   ②窗口一律剔除自己（自己说过的话不算「发给他」：两窗之间那一轮自己的发言
#     不重发；main 的暗聊补课同理不重发自己登台词）；
#   ③增量交付后推游标=max(本次发到的最后一行, 原游标)。full 模式保持原有
#     行为（从头全量、不含游标语义）。
# 红利（并发正确性）：兄弟节点在自己拼装之后、落库之前发言的行，旧查库锚点
# （跳到本人 MAX(turn)）会把它永久吞掉；游标语义下下一窗自动补上。
_DELIVERY_CURSORS: Dict[Tuple[int, str], int] = {}


def _delivery_cursor(session_id: int, soul_id: str) -> Optional[int]:
    """读交付游标；缺键惰性初始化=自己最近发言（查库，与旧锚点同源同值）。
    正常续跑走 checkpoint 回填（restore_delivery_cursors），查库回落只剩
    「档案里也没有游标」的极端情形（旧档案/手动清档）。"""
    key = (session_id, str(soul_id or ''))
    cur = _DELIVERY_CURSORS.get(key)
    if cur is None:
        cur = _last_speech_turn(session_id, soul_id)
        if cur is not None:
            _DELIVERY_CURSORS[key] = cur
    return cur


def export_delivery_cursors(session_id: int) -> Dict[str, int]:
    """导出本场次全部交付游标（{soul_id: turn}）——checkpoint 落盘用。

    游标只活在内存，进程重启即丢；随断点存进 Job 档案、续跑回填，增量窗口
    才能从「上次交付处」接续，而不是回落到「自己最近发言 turn」（收卷一拍
    后=收卷号，会把「收到节点提醒→说完落账」之间别人的发言永久吞掉）。"""
    sid = int(session_id)
    return {str(soul): int(turn)
            for (s, soul), turn in _DELIVERY_CURSORS.items() if s == sid}


def restore_delivery_cursors(session_id: int, cursors: Dict[str, int]) -> None:
    """续跑回填：checkpoint 快照里的交付游标写回内存。同键只升不降（取 max）
    ——同进程续跑时现值可能比快照新（快照拍到上一个节点门口，之后兄弟分支
    又交付过），旧值盖新值=把窗口拨回去重发已交付内容。"""
    sid = int(session_id)
    for soul, turn in (cursors or {}).items():
        try:
            t = int(turn)
        except (TypeError, ValueError):
            continue
        key = (sid, str(soul))
        if t > _DELIVERY_CURSORS.get(key, -1):
            _DELIVERY_CURSORS[key] = t


def _row_uid(record: dict) -> str:
    """行上的第一个 user_id（只有 dialog 行带；react 行为空）。"""
    raw = record.get("user_id")
    if isinstance(raw, list):
        return str(raw[0]) if raw else ""
    s = str(raw or "").strip()
    if s.startswith("[") and s.endswith("]"):
        try:
            arr = json.loads(s)
        except Exception:
            return ""
        if isinstance(arr, list) and arr:
            return str(arr[0])
        return ""
    return s


def _is_node_trace(record: dict, prompt_turns: set) -> bool:
    """节点开场痕迹行——**不参与推交付游标**（2026-09-18 Job1778 漏台词修正）。

    起因：一个 turn 有两次落库时刻。节点开始时先落 prompt 行（oratio_idx=0,
    uid=femo-*，渲染时因认不出名字被丢），节点收尾才合写 showprompt 行 +
    全部 react step（save_ai_finish → _do_insert_group，单事务）。若让先到的
    prompt 行推游标，游标就被推到该 turn；随后落库的发言 turn_id == 游标，
    被 `turn_id > after_turn` 永久过滤——实测漏掉整条台词（看图梗 turn16、
    猫猫 turn17、老李 turn60）。

    showprompt 行（uid=femoshow-*）与同 turn 的发言是一整块、同事务落库，
    从不单独先到，同样不作为交付锚点。
    例外：@notice 节点的公告行也是 femoshow-*，但它**独占一个 turn**（没有
    prompt 行）——那是真正的交付内容，照常推游标，否则公告会在每个窗口重发。
    """
    if record.get("source") != "human":
        return False
    uid = _row_uid(record)
    if uid.startswith("femoshow-"):
        return (int(record.get("turn_id") or 0)) in prompt_turns
    return uid.startswith("femo-")


def _fetch_visible(session_id: int, actor_info: dict, mode: str):
    """按模式取本角色可见记录（full/incremental/JSON 形态共用的取数口）。

    full=从头全量（原有行为，不动游标不剔除自己）；incremental/FFTI=交付
    游标之后（缺键查库定起点，无既往发言=从头），窗口剔除自己、交付后推
    游标。返回 (records, soul_ids)。"""
    user_ids, soul_ids, actor_ids = _actor_scope_ids(actor_info)
    ask_soul = soul_ids[0] if soul_ids else ''
    track = mode in (MODE_INCREMENTAL, MODE_FIRST_FULL_THEN_INCREMENTAL)
    after_turn = _delivery_cursor(session_id, ask_soul) if track else None
    records = _get_records_visible_to(
        user_ids=user_ids if user_ids else None,
        soul_ids=soul_ids if soul_ids else None,
        session_id=session_id,
        include_ai=True,
        max_turns=999999,  # 足够大的数，取所有记录
        after_turn=after_turn,  # 增量窗口=交付游标（2026-09-16 修：算了没传=增量恒全量）
        actor_ids=actor_ids if actor_ids else None,
    )
    if not track:
        return records, soul_ids
    # 剔除自己（口径同渲染 _is_self：行 soul_id ∈ 提问者 soul_ids）——
    # 自己说过的话不需要再「发给他」，游标也不被自己的发言推着走。
    own = {str(s) for s in soul_ids}
    if own:
        records = [r for r in records if str(r.get("soul_id") or "") not in own]
    # 交付即推游标：**只由真正交付出去的行推进**（2026-09-18 Job1778 修正）。
    # 节点开场痕迹（prompt 行 / 同 turn 的 showprompt 行）不推——它们先于同
    # turn 的发言落库，推了游标就会把随后落库的发言永久过滤掉。判定见
    # _is_node_trace；@notice 公告行独占 turn，不受影响、照常推。
    if records:
        key = (session_id, str(ask_soul or ''))
        prompt_turns = {int(r.get("turn_id") or 0) for r in records
                        if r.get("source") == "human"
                        and _row_uid(r).startswith("femo-")
                        and not _row_uid(r).startswith("femoshow-")}
        deliverable = [r for r in records
                       if not _is_node_trace(r, prompt_turns)]
        if deliverable:
            newest = max(int(r.get("turn_id") or 0) for r in deliverable)
            if newest > _DELIVERY_CURSORS.get(key, -1):
                _DELIVERY_CURSORS[key] = newest
    return records, soul_ids


def full(session_id: int, actor_info: dict, actors_def: dict = None) -> str:
    """全量：本条之前所有可见内容（原有行为）。"""
    records, soul_ids = _fetch_visible(session_id, actor_info, MODE_FULL)
    print(f"[ctx-dbg] session={session_id} full 模式检索到 {len(records)} 条可见记录 "
          f"(ask_u={actor_info.get('user') if actor_info else None}, ask_s={soul_ids})")
    return _render_context(records, soul_ids, actors_def)


def incremental(session_id: int, actor_info: dict, actors_def: dict = None) -> str:
    """增量：上次交付给本角色之后新增的可见内容（AI 人类 showprompt）。

    起点=交付游标（上次给本角色拼料包那一刻已交付到的 turn；随 checkpoint
    落盘、续跑回填）；游标缺失才回落查库（本 soul 上次发言 turn）。
    无游标无既往发言时=开场到现在=等价全量。AI 发言不带 cot/tool（VISIBILITY）。"""
    records, soul_ids = _fetch_visible(session_id, actor_info, MODE_INCREMENTAL)
    ask_soul = soul_ids[0] if soul_ids else ''
    if not records:
        print(f"[ctx-dbg] session={session_id} incremental（soul={ask_soul!r}）无可见记录 → 空串")
        return ""
    print(f"[ctx-dbg] session={session_id} incremental（soul={ask_soul!r}）"
          f"检索到 {len(records)} 条可见记录")
    return _render_context(records, soul_ids, actors_def)


def first_full_then_incremental(session_id: int, actor_info: dict,
                                actors_def: dict = None) -> str:
    """首轮全量、之后增量（DSH harness 接口钉死的模式）。

    查库语义下与 incremental 同体（无既往发言时 incremental 本身就退化为
    全量）；独立成 def 保持 harness 接口名稳定，将来语义分化只改这里。"""
    return incremental(session_id, actor_info, actors_def)


def build_session_context(session_id: int, actor_info: dict,
                          mode: str = MODE_FULL,
                          actors_def: dict = None) -> str:
    """上下文拼接路由入口：按 mode 分发到三种拼接方案。

    mode 由调用方（harness 接口/直连）传入；未知 mode 硬报错。
    actors_def 可选（FEMO脚本 actors 定义，双名制显示用）——block_collector
    默认路由传入；不传=单名渲染（原行为），自定义 context 老调用方零感知。"""
    if mode == MODE_FULL:
        return full(session_id, actor_info, actors_def)
    if mode == MODE_INCREMENTAL:
        return incremental(session_id, actor_info, actors_def)
    if mode == MODE_FIRST_FULL_THEN_INCREMENTAL:
        return first_full_then_incremental(session_id, actor_info, actors_def)
    raise ValueError(
        f"未知 context mode: {mode!r}（可用：{', '.join(_KNOWN_MODES)}）")


def resolve_context_mode(session_id: int, actor_info: dict, mode: str) -> str:
    """FFTI 落地裁决：该角色查库无既往发言 = 本拍按 full（首次），否则
    incremental。其余 mode 原样返回。block_collector 用它决定 system 层
    blocks（basic_safety/basic_output/soul/user_info）是否随包——首次全量
    带 system 层，之后增量只带增量面（2026-09-13 上下文 JSON 化配套）。"""
    if mode != MODE_FIRST_FULL_THEN_INCREMENTAL:
        return mode
    _u, soul_ids, _a = _actor_scope_ids(actor_info or {})
    ask_soul = soul_ids[0] if soul_ids else ''
    return MODE_FULL if _last_speech_turn(session_id, ask_soul) is None else MODE_INCREMENTAL


def build_session_context_json(session_id: int, actor_info: dict,
                               mode: str = MODE_FULL,
                               actors_def: dict = None) -> str:
    """build_session_context 的 JSON 形态（2026-09-13 上下文 JSON 化；
    2026-10-11 刀H 条目改 {"actor", "soul_name", "steps"}）：返回发言条目列表
    的 JSON 串，actor=剧本角色名、soul_name 位=AI 的 soul 名 / 人类的绑定
    user 显示名（soul id 不再进上下文）——steps 为逐轮轨迹（dialog 行单轮；
    AI 行按 react 轮展开，每轮 cot / tool_call / tool_result / response 按键
    存在性表达 VISIBILITY）。
    mode 语义与 build_session_context 完全一致；未知 mode 同样硬报错。"""
    if mode not in _KNOWN_MODES:
        raise ValueError(
            f"未知 context mode: {mode!r}（可用：{', '.join(_KNOWN_MODES)}）")
    records, soul_ids = _fetch_visible(session_id, actor_info, mode)
    return _render_context(records, soul_ids, actors_def, as_json=True)


# ═══ 兼容薄壳（老调用方零感知）══════════════════════════════════════════

def get_session_context(
    session_id: int,
    user_ids: List[str] = None,
    soul_ids: List[str] = None,
    actors_def: dict = None,
) -> str:
    """获取当前 session 的完整对话上下文（兼容壳 = full 模式的 collect+render）"""
    records = _get_records_visible_to(
        user_ids=user_ids,
        soul_ids=soul_ids,
        session_id=session_id,
        include_ai=True,
        max_turns=999999,  # 足够大的数，取所有记录
    )
    print(f"[ctx-dbg] session={session_id} 检索到 {len(records)} 条可见记录 "
          f"(ask_u={user_ids}, ask_s={soul_ids})")
    return _render_context(records, soul_ids or [], actors_def)


# ━━━ 已退役·观察期（2026-09-26 起）━━━ findThisSession：全仓零引用（双窗口交叉扫描+逐项复核），
# 本体只是 build_session_context 的 full 模式兼容壳，从没有人来"兼容"。无报错数日后整段删除（含本注）。
# def findThisSession(
#     session: int,
#     actor_info: dict,
#     actors_def: dict = None,
# ) -> str:
#     """默认 context 提取入口（兼容壳 = full 模式）"""
#     context = build_session_context(session, actor_info, MODE_FULL, actors_def)
#     return context
# ━━━ 观察期退役段结束：findThisSession ━━━
