#!/bin/sh
# FEMO web seat - local service launcher for macOS（start-service.cmd 的 mac 同款）.
# Double-click in Finder (opens Terminal) or run from anywhere.
#
# Data root (2026-09-25 user decision): FEMO_DATA_DIR stays UNSET by default,
# so the bridge uses <femoRoot>/user_data - the SAME world as dsh/zcode hosts
# (one projection hub, one mailbox, one soul library, one cast ledger).
# WARNING: do NOT set FEMO_DATA_DIR=user_data; setting the var switches every
# path to the user_data/femo/ subtree - a parallel world cut off from prod.
# For isolated testing, uncomment the next line:
# export WEB_SANDBOX=1
cd "$(dirname "$0")" || exit 1
node server/service.mjs
# cmd 版 pause 的对应物：服务退出后停一拍，双击打开的 Terminal 窗口不闪退
printf '\n[本地服务已退出] 按回车键关闭本窗口…'
read -r _
