// SPDX-License-Identifier: Apache-2.0
import { Logger } from '@nestjs/common';
import { DbService } from './db.service';

// Lệnh migration một lần cho từng database vật lý. Compose chạy file này với
// DB_MIGRATION_SCOPE=core rồi DB_MIGRATION_SCOPE=oms trước khi bật API.
async function main(): Promise<void> {
  const logger = new Logger('DbMigrate');
  const db = new DbService();
  try {
    await db.onModuleInit();
    logger.log(
      `Migration xong (scope=${process.env.DB_MIGRATION_SCOPE ?? 'all'}).`,
    );
  } finally {
    await db.onModuleDestroy();
  }
}

void main().catch((error: unknown) => {
  const message = error instanceof Error ? error.stack ?? error.message : String(error);
  process.stderr.write(`${message}\n`);
  process.exitCode = 1;
});
