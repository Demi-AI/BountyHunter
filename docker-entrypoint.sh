#!/bin/sh
set -eu
account_directory=$(dirname "${ACCOUNT_FILE:-/app/server/data/accounts.json}")
mkdir -p "$account_directory"
chown node:node "$account_directory"
exec gosu node:node node server/index.mjs
