#!/usr/bin/env python3
# -*- coding: utf-8 -*-
# mirror_window.py — FEMO 引擎日志镜窗（macOS / tkinter 版，2026-10-10）。
#
# 背景：原打算用 JXA（osascript -l JavaScript）驱 AppKit 造原生小窗，但在
# macOS 26 上实测该路不再渲染窗口（CGWindowListCopyWindowInfo 实测 bounds=0x0、
# 不进 onscreen 列表；同一台机器上 Swift / tkinter 窗口均正常）。故改用 Python
# 标准库 tkinter——与引擎同语言、零第三方依赖（tkinter 随 Python 发行）。本件由
# femo_daemon._LogMirrorWindowMac 以子进程方式拉起，契约与 Windows 版逐条对齐：
#   · 200ms 跟随日志文件增量；单次灌入上限 CHUNK_MAX（防历史全量/日志爆发卡死），
#     窗内文本超 TRIM_CHARS 截头（镜像不是账本）；日志被清/轮转自动清窗重头；
#   · 显隐控制走 ctl 控制文件（daemon 写 'show'/'hide'，本件每拍读并应用；
#     程序隐藏绝不等于关窗——「关窗=杀引擎」只归真人点红 X）；
#   · 用户点红 X：本件在 ctl 写 'closed' 后自退，daemon 守视线程据此 os._exit(0)
#     （与 Win32 WM_DESTROY → os._exit 同一语义）；
#   · 引擎心跳：daemon 守视线程每秒往 .beat 追加一字节；本件每拍比文件长度，
#     超过 HEARTBEAT_MAX_TICKS 拍没变 = 引擎没了，孤儿窗安静自退（不陪死人）。
# 参数全部走环境变量（FEMO_MIRROR_LOG / FEMO_MIRROR_CTL / FEMO_MIRROR_PID），
# 无 argv 转义层；启动时 ctl='hide' 则不亮窗出生（闸的程序隐藏先于出生的竞态）。
import os
import sys

LOG_PATH = os.environ.get('FEMO_MIRROR_LOG', '')
CTL_PATH = os.environ.get('FEMO_MIRROR_CTL', '')
DAEMON_PID = os.environ.get('FEMO_MIRROR_PID', '?')
BEAT_PATH = CTL_PATH + '.beat'

POLL_MS = 200                   # 跟随节拍，与 Win 版 200ms 一致
HEARTBEAT_MAX_TICKS = 75        # .beat 长度连续这么多拍没变 = 引擎没了（约 15s）
TRIM_CHARS = 200 * 1024         # 窗内文本上限（字符），与 Win 版 TRIM_LINES 精神一致
CHUNK_MAX = 256 * 1024          # 单次灌入上限（字节）——Win 版同款防卡死


def read_text(path):
    try:
        with open(path, 'r', encoding='utf-8', errors='replace') as f:
            return f.read()
    except OSError:
        return ''


def write_text(path, text):
    try:
        with open(path, 'w', encoding='utf-8') as f:
            f.write(text)
    except OSError:
        pass


def file_size(path):
    try:
        return os.path.getsize(path)
    except OSError:
        return 0


# ── Dock 图标同步（2026-10-10）：tkinter 进程默认 Regular 型，Dock 里有 Python
# 图标。隐藏窗时顺带把图标藏掉、显示时再放回来（用户拍板）。用 stdlib 的 ctypes
# 调 Objective-C 运行时切 macOS 激活策略：Regular(0)=有 Dock 图标/菜单栏；
# Accessory(1)=无 Dock 图标（后台型，窗仍可显示）。不依赖 pyobjc。
_OBJC_LIB = None
_OBJC_TRIED = False


def _objc():
    """惰性加载 libobjc + 选好函数签名（只试一次）。不可用返回 None。"""
    global _OBJC_LIB, _OBJC_TRIED
    if _OBJC_TRIED:
        return _OBJC_LIB
    _OBJC_TRIED = True
    try:
        import ctypes
        import ctypes.util
        lib = ctypes.cdll.LoadLibrary(ctypes.util.find_library('objc'))
        lib.objc_getClass.restype = ctypes.c_void_p
        lib.objc_getClass.argtypes = [ctypes.c_char_p]
        lib.sel_registerName.restype = ctypes.c_void_p
        lib.sel_registerName.argtypes = [ctypes.c_char_p]
        _OBJC_LIB = lib
    except Exception:
        _OBJC_LIB = None
    return _OBJC_LIB


def set_dock_visible(visible):
    """切本进程激活策略：visible=True → Regular(0)（Dock 图标在）；False →
    Accessory(1)（Dock 图标隐）。必须主线程调用（Tk 主循环即主线程）。
    失败安静降级——Dock 图标是脸面不是命，不影响窗本体。返回是否成功。"""
    lib = _objc()
    if lib is None:
        return False
    try:
        import ctypes
        NSApp = lib.objc_getClass(b'NSApplication')
        lib.objc_msgSend.restype = ctypes.c_void_p
        lib.objc_msgSend.argtypes = [ctypes.c_void_p, ctypes.c_void_p]
        app = lib.objc_msgSend(NSApp, lib.sel_registerName(b'sharedApplication'))
        if not app:
            return False
        lib.objc_msgSend.restype = ctypes.c_bool
        lib.objc_msgSend.argtypes = [ctypes.c_void_p, ctypes.c_void_p, ctypes.c_long]
        return bool(lib.objc_msgSend(
            app, lib.sel_registerName(b'setActivationPolicy:'), 0 if visible else 1))
    except Exception:
        return False


def main():
    try:
        import tkinter as tk
    except Exception as exc:            # 无 tkinter：响亮留痕并退出（窗是脸不是命）
        sys.stderr.write('mirror_window: 无 tkinter（%s）——镜窗弃。\n' % exc)
        return 2

    root = tk.Tk()
    root.title('FEMO 引擎常驻进程 pid=%s —— 关窗=杀引擎（会自动重生）' % DAEMON_PID)
    root.geometry('1000x600')
    root.minsize(360, 200)
    root.configure(bg='#14100A')        # 与 Win32 版同色系（深底暖白字）

    txt = tk.Text(
        root, bg='#14100A', fg='#E9DED8', font=('Menlo', 13),
        wrap='none', insertbackground='#E9DED8',
        highlightthickness=0, borderwidth=0, padx=8, pady=6)
    txt.pack(fill='both', expand=True)
    txt.configure(state='disabled')

    st = {
        'pos': 0, 'text_len': 0, 'applied': 'show',
        'last_cmd': (read_text(CTL_PATH) or '').strip(),
        'exiting': False, 'tick': 0,
        'last_beat_len': -1, 'last_beat_tick': 0,
    }

    def close_window():
        """真人点红 X（或 close-test 端口）的唯一出口：写 'closed' 帧自退。
        程序化隐藏走 withdraw()，完全不进这条路——天然区分「程序隐藏」与
        「真人关窗」。daemon 守视线程读到 'closed' 即 os._exit(0)（关窗=杀引擎）。"""
        if st['exiting']:
            return
        st['exiting'] = True
        write_text(CTL_PATH, 'closed')
        try:
            root.destroy()
        except Exception:
            pass

    root.protocol('WM_DELETE_WINDOW', close_window)

    def pump_log():
        try:
            sz = os.path.getsize(LOG_PATH)
        except OSError:
            return
        if sz < st['pos']:              # 日志被清/轮转：清窗重头
            st['pos'] = 0
            st['text_len'] = 0
            txt.configure(state='normal')
            txt.delete('1.0', 'end')
            txt.configure(state='disabled')
        if sz == st['pos']:
            return
        try:
            with open(LOG_PATH, 'rb') as f:
                f.seek(st['pos'])
                chunk = f.read(min(sz - st['pos'], CHUNK_MAX))
                st['pos'] = f.tell()
        except OSError:
            return
        if not chunk:
            return
        s = chunk.decode('utf-8', errors='replace')
        txt.configure(state='normal')
        txt.insert('end', s)
        st['text_len'] += len(s)
        if st['text_len'] > TRIM_CHARS:  # 截头：镜像不是账本
            excess = st['text_len'] - TRIM_CHARS
            txt.delete('1.0', '1.0 + %dc' % excess)
            st['text_len'] = TRIM_CHARS
        txt.see('end')
        txt.configure(state='disabled')

    def tick():
        if st['exiting']:
            return
        st['tick'] += 1
        try:
            cmd = (read_text(CTL_PATH) or '').strip()
            if cmd != st['last_cmd']:
                st['last_cmd'] = cmd
                if cmd == 'hide':
                    root.withdraw()
                    set_dock_visible(False)     # Dock 图标一并隐掉
                    st['applied'] = 'hide'
                elif cmd == 'show':
                    set_dock_visible(True)      # Dock 图标放回来
                    root.deiconify()
                    root.lift()
                    st['applied'] = 'show'
                elif cmd == 'close-test':
                    close_window()      # E2E：走真人红 X 完全相同的出口
                    return
            # 孤儿自退：心跳停跳（只比 .beat 长度，不碰日期桥接）
            bl = file_size(BEAT_PATH)
            if bl != st['last_beat_len']:
                st['last_beat_len'] = bl
                st['last_beat_tick'] = st['tick']
            if st['tick'] - st['last_beat_tick'] > HEARTBEAT_MAX_TICKS:
                st['exiting'] = True
                try:
                    root.destroy()
                except Exception:
                    pass
                return
            pump_log()
        except Exception:
            pass                        # 窗是脸不是命：单拍失败吞掉
        root.after(POLL_MS, tick)

    if st['last_cmd'] == 'hide':        # 出生即藏（闸已定隐藏）
        root.withdraw()
        set_dock_visible(False)         # Dock 图标同步藏起来
        st['applied'] = 'hide'
    else:                               # 出生即亮（闸只在愿显示时创建本窗）
        set_dock_visible(True)          # 出生有 Dock 图标
        st['applied'] = 'show'

    root.after(POLL_MS, tick)
    try:
        root.mainloop()
    except Exception:
        pass
    return 0


if __name__ == '__main__':
    sys.exit(main())
