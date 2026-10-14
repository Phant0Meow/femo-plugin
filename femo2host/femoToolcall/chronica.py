# -*- coding: utf-8 -*-
"""
chronica.py — 直查活体 Chronica.wor（femo 运行台账 SQLite）。宿主无关剧场应急工具（原与 femo-chat.mjs 同族；femo-chat 读 DSH 会话 zstd，2026-09-22 已移回 dshAdapter）。

设计理念（2026-08-26 用户口述）：prompt 是教 AI 怎么说话，不属于对话流；
showprompt 属于FEMO脚本正经旁白，属于正经对话流的一部分。
因此本工具把台账拆成两幕呈现：
  【对话流】= showprompt 旁白 + AI 发言 + 人类输入（按时间线交织）；
  【幕后指令】= 节点 prompt（附录，非对话流）。
判别依据（dialog.user_id JSON）：femoshow-* = 旁白；femo-* = 指令；其余 = 真人输入。

用法：
  python chronica.py                 # 最新场次的对话流 + 幕后指令附录
  python chronica.py 869             # 指定场次
  python chronica.py --list 5        # 最近 5 个场次一览（标题+调用数）
  python chronica.py 869 --scope     # 每行附带可见性信息（排查视野问题用）
  python chronica.py 869 --full      # 发言全文不截断（默认对话流行截 110 字、指令 90 字）
  python chronica.py 869 --user u001 # 只看该 user 参与的行，自己的发言标注「(我)」
                                     # （2026-10-11 双user 刀E：user_scope=参与权，
                                     #  多 user 共库时各翻各的；user_scope 空=全员可翻）

WAL 只读连接（mode=ro），与运行中的引擎互不干扰；
无需复制副本（复制法是旧文件沙箱时代的绕路，已废弃）。
2026-08-28 两处加固（用户拍板）：
  1. 路径要活的：库位置相对脚本自身解析（<脚本目录>/user_data/memory/Chronica.wor），
     不再写死盘符——整个插件目录搬家/改名照常工作；
  2. immutable 回退：引擎收尾清掉 wal/shm 边车后 mode=ro 会报
     "unable to open database file"（只读连接建不了 shm），此时降级
     immutable=1 快照读（引擎不在写库时安全；引擎运行中边车在场，
     第一分支即可连上，不受影响）。
  3. 同日再补一刀（实测踩坑）：immutable 降级原本只 try connect()，但 WAL 库
     是惰性打开——connect 成功、第一次查询才报错，降级分支永远接不住。
     现 _connect() 连上后先做一次探针读（sqlite_master 计数）再判定。
"""
import os, sqlite3, sys, json

_BASE = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))  # 插件根（本脚本在 femo2host/femoToolcall/ 下，2026-09-13 迁入）
DB = os.path.join(_BASE, "user_data", "memory", "Chronica.wor")
_URI_BASE = "file:" + DB.replace(chr(92), "/")


def _connect():
    """只读连接；mode=ro 连不上（边车被清）时降级 immutable=1 快照读。

    注意：WAL 库是惰性打开——connect() 往往能成功，第一次真读才报
    "unable to open database file"（2026-08-28 实测报错点在 execute 处）。
    所以降级判定必须连上后先做一次探针读，只 try connect() 是接不住的。
    """
    con = None
    try:
        con = sqlite3.connect(f"{_URI_BASE}?mode=ro", uri=True, timeout=3)
        con.execute("SELECT count(*) FROM sqlite_master").fetchone()  # 探针：强制真读一次
        return con
    except sqlite3.OperationalError:
        if con is not None:
            try:
                con.close()
            except Exception:
                pass
    return sqlite3.connect(f"{_URI_BASE}?mode=ro&immutable=1", uri=True, timeout=3)


def _scopes(raw):
    if not raw:
        return ""
    try:
        arr = json.loads(raw)
        return ",".join(str(x) for x in arr) if isinstance(arr, list) else str(raw)
    except Exception:
        return str(raw)


def _classify(user_id_raw):
    """dialog.user_id 判别行性质：femoshow-*=旁白 / femo-*=指令 / 其余=真人输入。"""
    try:
        arr = json.loads(user_id_raw)
        first = str(arr[0]) if isinstance(arr, list) and arr else ""
    except Exception:
        first = str(user_id_raw)
    if first.startswith("femoshow"):
        return "narration"
    if first.startswith("femo"):
        return "directive"
    return "human"


def _clip(text, n):
    return str(text).replace("\n", " ")[:n]


def _first_id(raw):
    """JSON 数组字段的首个 id（user_id / actor 列共用读法；坏值回原样）。"""
    try:
        arr = json.loads(raw)
        return str(arr[0]) if isinstance(arr, list) and arr else ""
    except Exception:
        return str(raw or "")


def _json_has(raw, uid):
    """JSON 数组字段是否含 uid（user_scope 参与权过滤用；空=无门槛）。"""
    if not uid:
        return True
    if not raw:
        return True   # user_scope 空=全员可见（拍板：无参与权门槛不拦）
    try:
        arr = json.loads(raw)
        return uid in [str(x) for x in arr] if isinstance(arr, list) else uid == str(raw)
    except Exception:
        return uid == str(raw)


def _actor_of(actor_raw, uid_raw):
    """行上角色名显示（2026-10-11 双user 刀E）：actor 列正身（@ 全名，AI 人类
    同列）；旧行 actor 空=按 user_id 首个 id 兜着显示（老账无 actor 列时代）。"""
    a = str(actor_raw or '').strip()
    if a and a != 'femo':
        return a
    u = _first_id(uid_raw)
    return f'({u})' if u and not u.startswith(('femo', 'femoshow')) else ''


def main():
    args = sys.argv[1:]
    show_scope = "--scope" in args
    args = [a for a in args if a != "--scope"]
    show_full = "--full" in args
    args = [a for a in args if a != "--full"]
    user = ""
    if "--user" in args:
        i = args.index("--user")
        user = str(args[i + 1]) if len(args) > i + 1 else ""
        args = args[:i] + args[i + 2:]
    clip_line = 10**9 if show_full else 110   # 对话流行宽（--full=不截断）
    clip_dir = 10**9 if show_full else 90     # 幕后指令行宽

    conn = _connect()
    cur = conn.cursor()

    if "--list" in args:
        n = int(args[args.index("--list") + 1]) if len(args) > args.index("--list") + 1 else 8
        rows = cur.execute(
            "SELECT s.session_id, s.title, "
            "(SELECT COUNT(*) FROM react_steps r WHERE r.session_id = s.session_id), "
            "(SELECT COUNT(*) FROM dialog d WHERE d.session_id = s.session_id) "
            "FROM sessions s ORDER BY s.session_id DESC LIMIT ?", (n,)
        ).fetchall()
        print(f"最近 {len(rows)} 场：")
        for sid, title, ai_n, dia_n in reversed(rows):
            print(f"  [{sid}] 《{title}》 AI发言={ai_n} 台账行={dia_n}")
        return

    sid = int(args[0]) if args and args[0].isdigit() else cur.execute("SELECT MAX(session_id) FROM sessions").fetchone()[0]
    row = cur.execute("SELECT title FROM sessions WHERE session_id=?", (sid,)).fetchone()
    if row is None:
        print(f"场次 {sid} 不存在"); return
    tag = "（含 scope）" if show_scope else ""
    print(f"=== 场次 {sid}《{row[0]}》{tag} ===")

    # ── 收集两表事件，统一按时间排序 ──
    # （2026-10-11 双user 刀E）：行带 actor（执行者角色名）与 actor_scope（角色
    # 可见性）。列在不在先问库：只读连接碰上尚未被新引擎迁移过的老账本
    # （actor_scope 列还没 ALTER 进去）降级读旧列，响亮留痕——应急工具不挡在
    # 库版本上，但不许假装读到了新列。
    def _cols_of(table):
        return {r[1] for r in cur.execute(f"PRAGMA table_info({table})").fetchall()}

    _d_cols = _cols_of("dialog")
    _r_cols = _cols_of("react_steps")
    _new_cols = ('actor' in _d_cols and 'actor_scope' in _d_cols
                 and 'actor' in _r_cols and 'actor_scope' in _r_cols)
    if not _new_cols:
        print("[chronica] ⚠️ 账本还是旧 schema（无 actor/actor_scope 列）——"
              "按旧列读，角色/角色范围两栏缺席。让引擎跑一次即自动迁移。")

    events = []  # dict: ts/kind/tid/text/us/ss/actor/uid/ascope
    for row in cur.execute(
        "SELECT timestamp, turn_id, user_id, user_prompt, user_scope, soul_scope"
        + (", actor, actor_scope" if _new_cols else "")
        + " FROM dialog WHERE session_id=? ORDER BY id", (sid,)
    ):
        ts, tid, uid, p, us, ss = row[0], row[1], row[2], row[3], row[4], row[5]
        ac = str(row[6] or '') if _new_cols else ''
        asc = str(row[7] or '[]') if _new_cols else '[]'
        if not _json_has(us, user):
            continue
        events.append({"ts": ts or 0, "kind": _classify(uid), "tid": tid,
                       "text": str(p), "us": us, "ss": ss,
                       "actor": ac, "uid": _first_id(uid), "ascope": asc})
    for row in cur.execute(
        "SELECT timestamp, turn_id, soul_id, response, user_scope, soul_scope, model_id"
        + (", actor, actor_scope" if _new_cols else "")
        + " FROM react_steps WHERE session_id=? ORDER BY id", (sid,)
    ):
        ts, tid, soul, resp, us, ss, model_id = row[0], row[1], row[2], row[3], row[4], row[5], row[6]
        ac = str(row[7] or '') if _new_cols else ''
        asc = str(row[8] or '[]') if _new_cols else '[]'
        if not _json_has(us, user):
            continue
        # model_id（2026-10-02 存储层贯通）：本轮实际响应出处——provider/model
        # 或 web:<站点名>（main=主模型下场渠道标记）；空=宿主未实现/未取到。
        via = f" [via {model_id}]" if str(model_id or '').strip() else ""
        events.append({"ts": ts or 0, "kind": "ai", "tid": tid,
                       "text": f"{soul}: {resp}{via}", "us": us, "ss": ss,
                       "actor": ac, "uid": "", "ascope": asc})
    events.sort(key=lambda e: e["ts"])

    def _who(kind, ev):
        base = {"narration": "旁白", "ai": "AI", "human": "人类"}[kind]
        a = _actor_of(ev["actor"], ev["uid"])
        tag = f"{base}·{a}" if a else base
        if user and ev["kind"] == "human" and ev["uid"] == user:
            tag += "(我)"
        return tag

    # ── 第一幕：对话流（旁白 / AI / 人类）──
    print("\n─── 对话流 ───")
    for ev in events:
        if ev["kind"] == "directive":
            continue
        line = f"  [{_who(ev['kind'], ev)}] {_clip(ev['text'], clip_line)}"
        if show_scope:
            line += (f"\n        可见用户={_scopes(ev['us'])} 可见角色={_scopes(ev['ss'])}"
                     f" 角色范围={_scopes(ev['ascope'])}")
        print(line)

    # ── 第二幕：幕后指令（prompt，非对话流）──
    directives = [e for e in events if e["kind"] == "directive"]
    print(f"\n─── 幕后指令（prompt × {len(directives)}，不属对话流）───")
    for ev in directives:
        line = f"  t{ev['tid']}: {_clip(ev['text'], clip_dir)}"
        if show_scope:
            line += (f"\n        可见用户={_scopes(ev['us'])} 可见角色={_scopes(ev['ss'])}"
                     f" 角色范围={_scopes(ev['ascope'])}")
        print(line)
    conn.close()

if __name__ == "__main__":
    main()
