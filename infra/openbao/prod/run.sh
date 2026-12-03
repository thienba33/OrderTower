#!/bin/sh
# SPDX-License-Identifier: Apache-2.0
# Chown volume trước khi hạ quyền xuống user openbao.
set -eu
mkdir -p /bao/data
chown -R openbao:openbao /bao/data
exec su-exec openbao:openbao bao server -config=/bao/config/config.hcl
