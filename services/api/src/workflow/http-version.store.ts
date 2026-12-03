// SPDX-License-Identifier: Apache-2.0
import { Injectable } from '@nestjs/common';
import { CoreClientService } from '../core-client/core-client.service';
import type { WorkflowVersionStore } from './version.store';

// OMS đọc/ghi active version qua core; không truy cập core.workflow_active_versions.
@Injectable()
export class HttpWorkflowVersionStore implements WorkflowVersionStore {
  constructor(private readonly core: CoreClientService) {}

  async listActiveVersions(): Promise<Map<string, string>> {
    const active = await this.core.listWorkflowVersions();
    return new Map(Object.entries(active));
  }

  async setActiveVersion(
    definitionId: string,
    version: string,
    updatedBy: string,
  ): Promise<void> {
    await this.core.setWorkflowVersion(definitionId, version, updatedBy);
  }
}
