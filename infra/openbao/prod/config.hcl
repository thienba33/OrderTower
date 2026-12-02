# SPDX-License-Identifier: Apache-2.0
# OpenBao production-like: file storage, TLS, audit device bật ở init.
# Compose dev mặc định vẫn dùng `server -dev`; file này dùng qua compose.tls.yaml.
ui = false

storage "raft" {
  path    = "/bao/data"
  node_id = "openbao-1"
}

listener "tcp" {
  address         = "0.0.0.0:8200"
  tls_disable     = 0
  tls_cert_file   = "/bao/tls/openbao.crt"
  tls_key_file    = "/bao/tls/openbao.key"
  tls_min_version = "tls12"

  # Bật 2 dòng dưới để yêu cầu mTLS từ client (API/CI) khi đã có client cert.
  # tls_client_ca_file                = "/bao/tls/ca.crt"
  # tls_require_and_verify_client_cert = true
}

api_addr     = "https://openbao:8200"
cluster_addr = "https://openbao:8201"

# OpenBao 2.7 quản lý audit device khai báo trong config, không qua API.
audit "file" "file" {
  options {
    file_path = "/bao/data/audit.log"
  }
}
