# SPDX-License-Identifier: Apache-2.0
# API chỉ được đọc đúng secret của OrderTower.
path "secret/data/ordertower" {
  capabilities = ["read"]
}

path "secret/metadata/ordertower" {
  capabilities = ["read"]
}
