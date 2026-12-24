#!/bin/bash
# Runs a command on a screen that nobody sees, with something to manage the windows. For a Linux without a desktop:
# bash testing/tela.sh npm run e2e -- ai-compare
exec dbus-run-session -- xvfb-run -a -s '-screen 0 1920x1200x24' bash -c 'openbox 2>/dev/null & sleep 1; "$@"; code=$?; kill %1; exit $code' tela "$@"
