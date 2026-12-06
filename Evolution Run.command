#!/bin/bash
# Starts a small local web server in this folder and opens the game in the browser.
# Close this window (or press Ctrl+C) to stop it.
cd "$(dirname "$0")" || exit 1
python3 -m http.server 8098 &
SERVER=$!
trap 'kill $SERVER 2>/dev/null' EXIT
sleep 1
open "http://localhost:8098/"
wait $SERVER
