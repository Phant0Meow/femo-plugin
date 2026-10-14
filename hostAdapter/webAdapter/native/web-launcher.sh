#!/bin/sh
# web-launcher.sh — macOS 版 Native Messaging 宿主壳（web-launcher.exe 的 mac 对应物）。
#
# 链路：扩展 background 经 chrome.runtime.sendNativeMessage 发一帧 {"cmd":"start"}
# → Chrome 按 NativeMessagingHosts 目录登记的 host manifest 拉起本脚本
# → 本脚本定位 node 后用 exec 把自己替换成 `node web-launcher.mjs`：
#   exec 不开子进程、stdio（含 4 字节小端长度前缀帧）原样继承，帧零改写——
#   所以 mac 上不需要像 Windows 那样编译 exe 壳（Windows 是批处理壳起不来才编译的）。
# 全部真实逻辑在 web-launcher.mjs；本壳只负责找到 node（与 web-launcher.cs 同一套
# 查找顺序：PATH → 常见安装位 → node.path 提示文件。Chrome 拉起的进程 PATH 极简，
# 提示文件是主用例——register-core.mjs 在服务启动时写入本机 node 绝对路径）。
DIR="$(cd "$(dirname "$0")" && pwd)"

NODE_BIN=""
if command -v node >/dev/null 2>&1; then
  NODE_BIN="$(command -v node)"
else
  for c in /opt/homebrew/bin/node /usr/local/bin/node; do
    [ -x "$c" ] && NODE_BIN="$c" && break
  done
fi
if [ -z "$NODE_BIN" ] && [ -f "$DIR/node.path" ]; then
  HINT="$(tr -d '\r\n ' < "$DIR/node.path")"
  [ -x "$HINT" ] && NODE_BIN="$HINT"
fi

if [ -z "$NODE_BIN" ]; then
  # 找不到 node：按 Native Messaging 帧格式回一帧错误（4 字节小端长度 + JSON），
  # 与 web-launcher.cs 的 ReplyError 同款，别让扩展只见「host 无响应」。
  MSG='{"ok":false,"error":"node not found: install Node.js 18+, put node on PATH, or start the local service once so the node.path hint file gets written"}'
  LEN=$(printf '%s' "$MSG" | wc -c | tr -d ' ')
  # 长度按 4 字节小端写出（现实假设：LEN < 256，消息是固定短句）
  printf "$(printf '\\%03o\\000\\000\\000' "$LEN")%s" "$MSG"
  exit 1
fi

exec "$NODE_BIN" "$DIR/web-launcher.mjs" "$@"
