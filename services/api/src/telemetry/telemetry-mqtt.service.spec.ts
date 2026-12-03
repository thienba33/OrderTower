// SPDX-License-Identifier: Apache-2.0
import { parseMqttTelemetry } from './telemetry-mqtt.service';

describe('parseMqttTelemetry', () => {
  it('lấy vehicleId từ topic khi payload không có', () => {
    const input = parseMqttTelemetry(
      'ordertower/telemetry/XE-1001',
      Buffer.from(JSON.stringify({ lat: 21.0278, lng: 105.8342 })),
    );
    expect(input.vehicleId).toBe('XE-1001');
    expect(input.lat).toBe(21.0278);
  });

  it('ưu tiên vehicleId trong payload và giữ các trường khác', () => {
    const input = parseMqttTelemetry(
      'ordertower/telemetry/XE-1001',
      JSON.stringify({
        vehicleId: 'XE-2002',
        deviceId: 'IOT-XE-2002',
        lat: 10.7,
        lng: 106.7,
        temperatureC: 4,
      }),
    );
    expect(input.vehicleId).toBe('XE-2002');
    expect(input.temperatureC).toBe(4);
  });

  it('từ chối payload không phải JSON object', () => {
    expect(() => parseMqttTelemetry('ordertower/telemetry/X', '[]')).toThrow(
      'JSON object',
    );
  });
});
