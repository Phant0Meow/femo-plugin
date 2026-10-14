# femoCompiler/func_registry.py
"""func 接续登记簿 —— 「遗弃/接续」停止语义的 v1 内存实现（2026-10-13 拍板）。

背景（三病案同根：收尾链对函数线程的错误所有权，2734 场实锤）：暂停/停止时
@func 的线程按语言天条不可杀。遗弃模式（默认）= 不等它、结果作废；接续模式
（action 上写 ``mode: 接续``）= 让它在后台自然跑完，把返回值登记在这里，
续跑重放到该节点时不再重算、直接取用。

键 (session_id, task_id, node_id)：场次内每条任务在单个节点上的最新一次调用。
正常完成的调用在 await 返回后即被 discard() 清掉——只有被暂停遗弃的调用才
会留在这里，等续跑认领（take）。

生命周期与降级（拍板留档）：
- v1 纯内存，引擎进程重启即清空。重启后遗弃线程已随进程消亡，本就无结果
  可接——续跑侧 take 不到、降级为从头重算并响亮留痕，这是设计内行为。
  跨重启的结果持久化（存档字段 + merge 管道）留待将来需要时再做。
- 循环节点的多代调用靠「同键覆盖 + 用一次即清」防串代：mark_done 只认
  自己那一代的 future，新一次调用提交即覆盖旧登记。
- 场次真收场（flow_done）由运行时调 drop_session 清尾，防常驻进程缓涨；
  之后迟到的 mark_done 查无此键自然空转，不会复活登记。
"""
import threading

_lock = threading.Lock()
_entries = {}   # key -> {'cf': Future, 'result': Any, 'exc': Exception | None, 'done': bool}


def register(key, cf):
    """调用提交时登记（接续模式专用；同键覆盖旧代）。"""
    with _lock:
        _entries[key] = {'cf': cf, 'result': None, 'exc': None, 'done': False}


def mark_done(key, cf):
    """线程完成回调（concurrent future 的 done-callback，跑在 worker 线程）。
    只认自己那一代：键已被新一代覆盖（或已清）时静默退出。函数自身失败
    不算可接续的结果——留异常指纹，take 时按无结果降级重跑。"""
    with _lock:
        e = _entries.get(key)
        if e is None or e['cf'] is not cf:
            return
        e['done'] = True
        try:
            e['result'] = cf.result()
        except Exception as exc:
            e['result'] = None
            e['exc'] = exc


def take(key):
    """消费登记（续跑侧）：('pending', concurrent_future) / ('done', result) /
    None（无可接续——降级重跑）。take 即出账，一次性。"""
    with _lock:
        e = _entries.pop(key, None)
    if e is None:
        return None
    if not e['done']:
        return ('pending', e['cf'])
    if e['exc'] is not None:
        return None
    return ('done', e['result'])


def discard(key):
    """无条件清除（正常完成路径用：await 拿到结果后清登记，防陈旧）。"""
    with _lock:
        _entries.pop(key, None)


def drop_session(session_id):
    """场次真收场（flow_done）时清掉它名下全部登记，防常驻进程内存缓涨。"""
    with _lock:
        for k in [k for k in _entries if k[0] == session_id]:
            _entries.pop(k, None)
