# SPDX-License-Identifier: Apache-2.0
# Postgres 16 + PostGIS cho telemetry/WebGIS. Giữ image nền chính thức để
# tương thích volume hiện có; chỉ cài extension.
FROM postgres:16
RUN apt-get update \
  && apt-get install -y --no-install-recommends postgresql-16-postgis-3 \
  && rm -rf /var/lib/apt/lists/*
