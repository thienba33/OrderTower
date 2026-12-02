// SPDX-License-Identifier: Apache-2.0
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { AuditService } from '../audit/audit.service';
import type { Caller } from '../auth/auth.types';
import { BpmnService } from './bpmn.service';
import { WorkflowDefinitionService } from './workflow-definition.service';
import { InMemoryWorkflowDefinitionStore } from './workflow-definition.store';
import { WorkflowService } from './workflow.service';
import type { WorkflowDefinition } from './workflow.types';

const CALLER: Caller = {
  userId: 'u-admin',
  username: 'demo.admin',
  roles: ['Quản trị viên'],
};

function orderFlow(): WorkflowDefinition {
  return JSON.parse(
    readFileSync(join(__dirname, 'definitions', 'order-flow.v1.json'), 'utf8'),
  ) as WorkflowDefinition;
}

function buildService() {
  const workflow = new WorkflowService();
  workflow.onModuleInit();
  const bpmn = new BpmnService();
  const store = new InMemoryWorkflowDefinitionStore();
  const audit = new AuditService();
  const definitions = new WorkflowDefinitionService(
    bpmn,
    workflow,
    store,
    audit,
  );
  return { workflow, bpmn, store, audit, definitions };
}

describe('WorkflowDefinitionService', () => {
  it('import BPMN version draft thành version số kế tiếp và đăng ký runtime', async () => {
    const { workflow, bpmn, store, audit, definitions } = buildService();
    const xml = bpmn
      .toXml(orderFlow())
      .replace(
        '<ordertower:version>1</ordertower:version>',
        '<ordertower:version>draft</ordertower:version>',
      );
    const imported = await definitions.importBpmn(xml, 'test', CALLER);
    expect(imported.version).toBe('3');
    expect(imported.states).toEqual(orderFlow().states);
    expect(await store.find('order-flow', '3')).not.toBeNull();
    expect(workflow.listVersions('order-flow')).toContain('3');
    expect(
      (await audit.getAll()).some(
        (record) => record.action === 'workflow.definition.imported',
      ),
    ).toBe(true);
  });

  it('từ chối import trùng version đã có', async () => {
    const { bpmn, definitions } = buildService();
    await expect(
      definitions.importBpmn(bpmn.toXml(orderFlow()), 'trùng', CALLER),
    ).rejects.toThrow('đã tồn tại');
  });

  it('từ chối BPMN thiếu role/guard', async () => {
    const { bpmn, definitions } = buildService();
    const xml = bpmn
      .toXml(orderFlow())
      .replace(/<bpmn:documentation>[^<]*<\/bpmn:documentation>/g, '');
    await expect(
      definitions.importBpmn(xml, 'thiếu guard', CALLER),
    ).rejects.toThrow('cần role và guard');
  });

  it('WorkflowService nạp definition đã lưu từ DB khi bootstrap', async () => {
    const store = new InMemoryWorkflowDefinitionStore();
    await store.save(
      { ...orderFlow(), version: '9' },
      'bpmn',
      'demo.admin',
    );
    const workflow = new WorkflowService(undefined, store);
    workflow.onModuleInit();
    await workflow.onApplicationBootstrap();
    expect(workflow.listVersions('order-flow')).toContain('9');
  });
});
