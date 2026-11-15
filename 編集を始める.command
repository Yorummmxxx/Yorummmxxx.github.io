#!/bin/bash
cd "$(dirname "$0")"
if ! command -v node >/dev/null 2>&1; then
  echo "Node.js が見つかりません。https://nodejs.org から「LTS」をインストールしてください。"
  read -p "Enterキーで閉じます" _
  exit 1
fi
node editor/server.js
