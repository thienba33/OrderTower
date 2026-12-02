// SPDX-License-Identifier: Apache-2.0
import { DbService } from '../db/db.service';
import type {
  CskhAgentStatus,
  CskhAgentStatusStore,
} from './cskh-agent-status.types';

export const CSKH_AGENT_STATUS_STORE = Symbol('CSKH_AGENT_STATUS_STORE');

// Kho lưu trong bộ nhớ, dùng cho test đơn vị.
export class InMemoryCskhAgentStatusStore implements CskhAgentStatusStore {
  private statuses = new Map<string, CskhAgentStatus>();

  async save(status: CskhAgentStatus): Promise<void> {
    this.statuses.set(
      status.username,
      JSON.parse(JSON.stringify(status)) as CskhAgentStatus,
    );
  }

  async findByUsername(username: string): Promise<CskhAgentStatus | null> {
    const found = this.statuses.get(username);
    return found ? JSON.parse(JSON.stringify(found)) : null;
  }
}

// Kho Postgres, lưu bền. Mỗi nhân viên 1 dòng, username là khóa chính.
export class PostgresCskhAgentStatusStore implements CskhAgentStatusStore {
  constructor(private readonly db: DbService) {}

  private toStatus(row: Record<string, unknown>): CskhAgentStatus {
    return {
      username: row.username as string,
      status: row.status as CskhAgentStatus['status'],
      updatedAt: (row.updated_at as Date).toISOString(),
    };
  }

  async save(status: CskhAgentStatus): Promise<void> {
    await this.db.query(
      `INSERT INTO cskh_agent_status (username, status, updated_at)
       VALUES ($1, $2, $3)
       ON CONFLICT (username) DO UPDATE SET
         status = EXCLUDED.status,
         updated_at = EXCLUDED.updated_at`,
      [status.username, status.status, status.updatedAt],
    );
  }

  async findByUsername(username: string): Promise<CskhAgentStatus | null> {
    const found = await this.db.query(
      'SELECT * FROM cskh_agent_status WHERE username = $1',
      [username],
    );
    const rows = found.rows as Array<Record<string, unknown>>;
    return rows.length > 0 ? this.toStatus(rows[0]) : null;
  }
}
