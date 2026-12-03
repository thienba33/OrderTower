# SPDX-License-Identifier: Apache-2.0
# Postgres 16 + PostGIS cho telemetry/WebGIS. Giữ image nền chính thức để
# tương thích volume hiện có; cài cả server postgresql-16 từ apt để server
# và extension luôn cùng bản minor (từ bản vá CVE-2026-6460, PostGIS build
# theo 16.16 đòi server >= 16.16, base image 16.15 cũ lỗi undefined symbol).
FROM postgres:16
RUN apt-get update \
  && apt-get install -y --no-install-recommends postgresql-16 postgresql-16-postgis-3 \
  && rm -rf /var/lib/apt/lists/*
