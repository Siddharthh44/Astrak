#!/bin/sh
set -eu

freshclam --daemon --foreground --checks=6 --datadir=/var/lib/clamav --stdout --pid=/tmp/freshclam.pid &
updater_pid=$!
node --import tsx scripts/run-attachment-scanner.ts &
worker_pid=$!

stop_children() {
  trap - INT TERM
  kill -TERM "$worker_pid" "$updater_pid" 2>/dev/null || true
  wait "$worker_pid" 2>/dev/null || true
  wait "$updater_pid" 2>/dev/null || true
}
trap stop_children INT TERM

if wait "$worker_pid"; then
  exit_code=0
else
  exit_code=$?
fi
kill -TERM "$updater_pid" 2>/dev/null || true
wait "$updater_pid" 2>/dev/null || true
exit "$exit_code"
