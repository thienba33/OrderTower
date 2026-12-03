-- SPDX-License-Identifier: Apache-2.0
-- Migration 050: PostGIS cho telemetry/WebGIS. Extension được tạo bởi
-- superuser trong init script; migration chỉ thêm cột/trigger/index.

ALTER TABLE oms.telemetry_readings
  ADD COLUMN IF NOT EXISTS geom geometry(Point, 4326);

UPDATE oms.telemetry_readings
   SET geom = ST_SetSRID(ST_MakePoint(lng, lat), 4326)
 WHERE geom IS NULL;

CREATE INDEX IF NOT EXISTS idx_telemetry_readings_geom
  ON oms.telemetry_readings USING GIST (geom);

CREATE OR REPLACE FUNCTION oms.set_telemetry_geom()
RETURNS trigger AS $$
BEGIN
  NEW.geom := ST_SetSRID(ST_MakePoint(NEW.lng, NEW.lat), 4326);
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_telemetry_geom ON oms.telemetry_readings;
CREATE TRIGGER trg_telemetry_geom
  BEFORE INSERT OR UPDATE OF lat, lng ON oms.telemetry_readings
  FOR EACH ROW EXECUTE FUNCTION oms.set_telemetry_geom();
