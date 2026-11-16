#!/bin/bash
cd "$(dirname "$0")"
if ! command -v node >/dev/null 2>&1; then
  echo "Node.js was not found. Install the LTS version from https://nodejs.org"
  read -p "Press Enter to close" _
  exit 1
fi
echo "Folder: $PWD"
node editor/server.js
