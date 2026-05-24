#!/bin/bash
cd /home/melkan/yaani-mail-app
./node_modules/.bin/electron . --no-sandbox "$@" > debug.log 2>&1
