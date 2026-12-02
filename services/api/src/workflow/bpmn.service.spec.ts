// SPDX-License-Identifier: Apache-2.0
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { BpmnService } from './bpmn.service';
import type { WorkflowDefinition } from './workflow.types';

function orderFlow(): WorkflowDefinition {
  return JSON.parse(
    readFileSync(join(__dirname, 'definitions', 'order-flow.v1.json'), 'utf8'),
  ) as WorkflowDefinition;
}

describe('BpmnService', () => {
  const bpmn = new BpmnService();

  it('xuất BPMN 2.0 có start/task/end và sequenceFlow', () => {
    const xml = bpmn.toXml(orderFlow());
    expect(xml).toContain('<bpmn:definitions');
    expect(xml).toContain('<bpmn:startEvent id="StartEvent_1"');
    expect(xml).toContain('<bpmn:userTask');
    expect(xml).toContain('<bpmn:endEvent');
    expect(xml).toContain('<bpmn:sequenceFlow');
    expect(xml).toContain('<ordertower:definitionId>order-flow');
    expect(xml).toContain('<ordertower:version>1');
    expect(xml).toContain('role=Điều phối viên');
  });

  it('round-trip XML giữ trạng thái, chuyển, guard và approval', () => {
    const source = orderFlow();
    const parsed = bpmn.fromXml(bpmn.toXml(source));
    expect(parsed.definitionId).toBe(source.definitionId);
    expect(parsed.version).toBe(source.version);
    expect(parsed.states).toEqual(source.states);
    expect(parsed.transitions).toEqual(source.transitions);
    expect(parsed.guards).toEqual(source.guards);
    expect(parsed.approvals).toEqual(source.approvals);
  });

  it('từ chối XML rỗng hoặc thiếu process', () => {
    expect(() => bpmn.fromXml('')).toThrow('XML BPMN là bắt buộc');
    expect(() => bpmn.fromXml('<bpmn:definitions />')).toThrow(
      'thiếu phần tử process',
    );
  });
});
