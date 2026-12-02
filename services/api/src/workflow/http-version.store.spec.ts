// SPDX-License-Identifier: Apache-2.0
import type { CoreClientService } from '../core-client/core-client.service';
import { HttpWorkflowVersionStore } from './http-version.store';

describe('HttpWorkflowVersionStore', () => {
  it('đọc/ghi active version qua CoreClient', async () => {
    const core = {
      listWorkflowVersions: jest.fn(async () => ({ 'order-flow': 'v2' })),
      setWorkflowVersion: jest.fn(async () => undefined),
    };
    const store = new HttpWorkflowVersionStore(
      core as unknown as CoreClientService,
    );
    const active = await store.listActiveVersions();
    expect(active.get('order-flow')).toBe('v2');
    await store.setActiveVersion('order-flow', 'v3', 'demo.admin');
    expect(core.setWorkflowVersion).toHaveBeenCalledWith(
      'order-flow',
      'v3',
      'demo.admin',
    );
  });
});
