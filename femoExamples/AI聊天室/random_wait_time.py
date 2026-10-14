"""群聊室配套：随机发言节奏 + 挑选下一位发言人（模拟真人群聊节奏）。

v1.7 分工：pick_next_speaker 只管 AI 的账（轮替 + 保底 + 节奏）；
人类的沉默账由独立的瞬时函数 account_human_silence 记（每抽一卡调用一次：
任何人类开口即清零，全体沉默才 +1，并顺手消费发言旗）。

v1.9 增补：人类「刚说话」标记带超时识别——引擎对人类席位等待有 3600 秒
超时放行（超时后以空输入放行节点，FEMO_runtime._exec_human「空输入（超时
放行）」分支），人类离场后这个放行按 1 小时周期反复发生，绝不是「人类说
话」。标记函数（mark_human1/2_spoke）按「该席位上次完成距今 ≈ 3600 秒」
识别超时放行，判为超时则不计入人类发言——沉默账不再被周期清零。
"""

import random
import threading
import time

# 发言节奏参数（秒）：等待区间 [WAIT_MIN, WAIT_MAX] 与偏斜强度 WAIT_SKEW。
# WAIT_SKEW 越大，样本越往最短处挤：3 ≈ 约四分之三落在 60~120 秒，
# 剩下的越接近 300 秒越稀，拖成低概率长尾——像真人偶尔冷场。
WAIT_MIN = 100.0
WAIT_MAX = 300.0
WAIT_SKEW = 3.0


def random_interval():
    """每轮 AI 发言前随机等待 15~120 秒。（旧节奏：可退场版/group-chat 仍在用）"""
    time.sleep(random.uniform(15, 120))
    return 0


def pick_wait_seconds():
    """偏斜采样：把均匀随机数 u 取 WAIT_SKEW 次幂压向低端——等待时长在
    20 秒处密度最高、向 70 秒单调衰减。"""
    return WAIT_MIN + (WAIT_MAX - WAIT_MIN) * (random.random() ** WAIT_SKEW)


def random_wait_and_pick(ais):
    """随机睡 20~70 秒（偏斜分布），再从 ais 里随机挑下一位发言人。

    ais 是 femo 传进来的在线 AI 名单（如 ["@DeepSeek", "@GLM", "@豆包"]）。
    返回谁，剧本里 @speaker 就是谁，下一个节点就由谁发言。
    名单空了（全员下线）就返回空字符串，由剧本的流程边守卫跳过发言，
    空转等人类把人拉回来。
    """
    time.sleep(pick_wait_seconds())
    if not ais:
        return ""
    return random.choice(ais)


# 轮替保底参数：某 AI 连续 (在线人数 + FAIR_FLOOR_EXTRA) 轮没发言，
# 下一轮必须是他。2 = 比「其他在线的人各说一轮再多一轮」还多一拍余量。
FAIR_FLOOR_EXTRA = 2


def pick_next_speaker(ais, last_speaker="", silence=None):
    """随机睡一段（偏斜分布），按「轮替 + 保底」规则选出下一位发言人。

    规则：
    - 不与上一位发言人重复（在线只剩他一人时豁免，否则会死空转）；
    - 保底：某位在线 AI 连续 n+2 轮没发言（n=当前在线人数），下一轮必须是他；
      多人同时触发保底时，选沉默最久的那位；
    - 每轮给没被选中的在线 AI 沉默计数 +1，被选中者清零；
      不在线的人不参与计数（不在桌上就不算沉默）。

    ais: 在线名单（femo 传来的 @actor 名列表）
    last_speaker: 上一位发言人（@speaker 原值，空串=开场）
    silence: AI 沉默计数表（femo 的 @actor 键字典直传；可能带人类聚合键
             "@Humans"，本函数原样带走不动它——人类沉默账归
             account_human_silence 管，v1.7 起两本账分家）
    返回 {"@speaker": 人选, "沉默轮数": 更新后的计数表}——out 两项按字典键映射。
    """
    time.sleep(pick_wait_seconds())
    ais = list(ais or [])
    counts = dict(silence) if silence else {}
    if not ais:
        return {"@speaker": "", "沉默轮数": counts}

    threshold = len(ais) + FAIR_FLOOR_EXTRA
    # 保底池：沉默到阈值的在线 AI 必须优先——保底豁免「不与上次重复」
    floor_pool = [a for a in ais if counts.get(a, 0) >= threshold]
    if floor_pool:
        longest = max(counts.get(a, 0) for a in floor_pool)
        speaker = random.choice([a for a in floor_pool
                                 if counts.get(a, 0) == longest])
    else:
        # 常规轮替：先剔掉上一位，只剩他一人时豁免
        pool = [a for a in ais if a != last_speaker] or ais
        speaker = random.choice(pool)

    for a in ais:
        counts[a] = 0 if a == speaker else counts.get(a, 0) + 1
    return {"@speaker": speaker, "沉默轮数": counts}


# ── 人类「刚说话」标记（v1.9：超时识别）────────────────────────
# 背景（2731 场实案）：引擎对人类席位等待设 3600 秒超时放行——超时后以
# 空输入把节点放行、流程照走（FEMO_runtime._exec_human「空输入（超时
# 放行）」分支）。人类不在场时这个放行按 3600 秒周期反复发生；若把「节点
# 完成」直接当「人类说话」，沉默计数会被周期清零，AI 永远停不下来
# （实案：人类 23:48 离场后，两个席位仍每小时各超时一次，AI 每小时被
# 唤醒再聊 4 轮）。
# 识别法：引擎超时是硬周期——该席位「上次完成 → 本次完成」的间隔 ≈ 3600
# 秒（实测链式偏差 ≤ 7 秒）；人类真发言的间隔几乎不可能精确落进这个窗。
# 手滑空发（间隔随机）照旧算「人在场」。首次（无上次记录）按说话算——
# 万一人类从开场就挂机，首次超时会误判一次，之后修正。
# 引擎若让超时可区分（或取消超时），本段可整体撤掉、标记节点退回置位。
ENGINE_HUMAN_TIMEOUT_SEC = 3600.0   # 引擎人类席位等待超时（FEMO_runtime）
TIMEOUT_WINDOW_SEC = 30.0           # 超时识别的容差窗（±30 秒）

_seat_last_done = {}                # 席位 → 上次「完成」时刻（单调钟）
_seat_lock = threading.Lock()


def _mark_spoke(seat):
    """该席位本次「完成」是否算人类说话（False=超时放行，不算）。"""
    now = time.monotonic()
    with _seat_lock:
        last = _seat_last_done.get(seat)
        _seat_last_done[seat] = now
    if last is not None and abs((now - last) - ENGINE_HUMAN_TIMEOUT_SEC) <= TIMEOUT_WINDOW_SEC:
        print(f"[群聊室] {seat} 席位超时放行（距上次完成 {now - last:.0f} 秒）"
              f"——不计入人类发言")
        return False
    return True


def mark_human1_spoke():
    """人类说话标记1（@人类1 席位完成时调用）——写共享旗 人类1刚说话。"""
    return {"人类1刚说话": _mark_spoke("@人类1")}


def mark_human2_spoke():
    """人类说话标记2（@人类2 席位完成时调用）——写共享旗 人类2刚说话。"""
    return {"人类2刚说话": _mark_spoke("@人类2")}


def account_human_silence(silence, human1_spoke=False, human2_spoke=False):
    """人类沉默账（v1.9）：每抽一卡调用一次，紧跟在选人函数之后执行。

    v1.9 改双旗（v1.7 的单旗 $人类刚说话 退役）：两席各自的「刚说话」标记
    由 mark_human1/2_spoke 在标记节点判定——**含超时识别**（引擎 1 小时
    超时放行不算人类说话，见上方超时识别段）。本函数只做合并与消费：
    任一为真 = 有人在场说话 → 聚合计数清零；两旗皆假 = 全体沉默 → +1；
    无论真假都把两旗消费回 false，下一轮重新累积。

    一个数字两个出口：沉默轮数账本里的 @Humans 聚合行（全员记账的展示
    面）+ 同值变量 人类沉默轮数（闸口条件用——条件位的 @名字 必须是声明
    过的 actor 或变量，@Humans 不是真人进不去条件，只能以普通变量出账）。
    两个出口出自同一次计算，不会漂。

    设计要点：本函数是瞬时函数（不睡觉）——读旗、记账、消费旗、写回
    全程毫秒级（v1.7 起如此：旧 v1.6 让选人函数顺手记人类账，它揣着
    变量快照睡 100~300 秒才整表写回，人类在它睡觉期间点亮的旗会被写回
    的 false 冲掉，真实节奏必然撞上）。

    silence: 完整沉默计数表（含 AI 各键与 @Humans 聚合行），原样带出
    返回 {"沉默轮数": 更新后的表, "人类沉默轮数": 聚合计数,
          "人类1刚说话": False, "人类2刚说话": False}——out 按字典键映射。
    """
    counts = dict(silence) if silence else {}
    if human1_spoke or human2_spoke:
        n = 0
    else:
        n = counts.get("@Humans", 0) + 1
    counts["@Humans"] = n
    return {"沉默轮数": counts, "人类沉默轮数": n,
            "人类1刚说话": False, "人类2刚说话": False}
