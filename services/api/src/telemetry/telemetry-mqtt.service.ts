// SPDX-License-Identifier: Apache-2.0
import {
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { connect, type MqttClient } from 'mqtt';
import { TelemetryService } from './telemetry.service';
import type { IngestTelemetryInput } from './telemetry.types';

export const MQTT_TOPIC_PREFIX = 'ordertower/telemetry/';

// Payload JSON có thể thiếu vehicleId; khi đó lấy segment cuối của topic.
export function parseMqttTelemetry(
  topic: string,
  payload: Buffer | string,
): IngestTelemetryInput {
  const raw: unknown = JSON.parse(payload.toString());
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('MQTT telemetry payload phải là JSON object.');
  }
  const data = raw as Record<string, unknown>;
  const topicVehicleId = topic.split('/').filter(Boolean).pop();
  return {
    ...data,
    ...(data.vehicleId === undefined && topicVehicleId
      ? { vehicleId: topicVehicleId }
      : {}),
  } as IngestTelemetryInput;
}

@Injectable()
export class TelemetryMqttService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(TelemetryMqttService.name);
  private client?: MqttClient;

  constructor(private readonly telemetry: TelemetryService) {}

  onModuleInit(): void {
    const url = process.env.MQTT_URL?.trim();
    if (!url) {
      return;
    }
    this.client = connect(url, {
      clientId: `ordertower-oms-${process.pid}`,
      reconnectPeriod: 5000,
      connectTimeout: 5000,
      clean: true,
    });
    this.client.on('connect', () => {
      this.client?.subscribe(`${MQTT_TOPIC_PREFIX}#`, (error) => {
        if (error) {
          this.logger.warn(`MQTT subscribe lỗi: ${error.message}`);
          return;
        }
        this.logger.log(`MQTT telemetry đã kết nối ${url}.`);
      });
    });
    this.client.on('message', (topic, payload) => {
      void this.ingest(topic, payload);
    });
    this.client.on('error', (error) => {
      this.logger.warn(`MQTT lỗi: ${error.message}`);
    });
  }

  async onModuleDestroy(): Promise<void> {
    await this.client?.endAsync();
  }

  private async ingest(topic: string, payload: Buffer): Promise<void> {
    if (!topic.startsWith(MQTT_TOPIC_PREFIX)) {
      return;
    }
    try {
      await this.telemetry.ingest(parseMqttTelemetry(topic, payload));
    } catch (error) {
      this.logger.warn(
        `MQTT telemetry ${topic} bị bỏ: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }
}
