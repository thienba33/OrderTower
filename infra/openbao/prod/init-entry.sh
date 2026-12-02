#!/bin/sh
# SPDX-License-Identifier: Apache-2.0
# Chown volume trước khi chạy init dưới user openbao.
set -eu
mkdir -p /bao/data /bao/approle
chown -R openbao:openbao /bao/data /bao/approle
exec su-exec openbao:openbao /bin/sh /bao/config/init.sh
