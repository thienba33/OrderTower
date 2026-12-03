// SPDX-License-Identifier: Apache-2.0
import { BadRequestException, Injectable } from '@nestjs/common';
import { XMLParser } from 'fast-xml-parser';
import type {
  WorkflowDefinition,
  WorkflowTransition,
} from './workflow.types';

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function asArray<T>(value: T | T[] | undefined): T[] {
  if (value === undefined || value === null) {
    return [];
  }
  return Array.isArray(value) ? value : [value];
}

function textOf(value: unknown): string {
  if (typeof value === 'string') {
    return value;
  }
  if (value && typeof value === 'object' && '#text' in value) {
    return String((value as { '#text': unknown })['#text']);
  }
  return '';
}

// Chuyển đổi giữa definition JSON nội bộ và BPMN 2.0 đơn giản.
// Mỗi trạng thái là startEvent/userTask/endEvent; mỗi transition là
// sequenceFlow. Vai trò và guard nằm trong documentation để giữ tương thích
// với các công cụ BPMN cơ bản, không phụ thuộc extension riêng của engine.
@Injectable()
export class BpmnService {
  toXml(definition: WorkflowDefinition): string {
    const outgoing = new Set(definition.transitions.map((item) => item.from));
    const nodeIds = new Map<string, string>();
    const lines: string[] = [];
    let taskIndex = 0;
    let endIndex = 0;
    definition.states.forEach((state, index) => {
      if (index === 0) {
        nodeIds.set(state, 'StartEvent_1');
        lines.push(
          `    <bpmn:startEvent id="StartEvent_1" name="${escapeXml(state)}" />`,
        );
        return;
      }
      if (!outgoing.has(state)) {
        endIndex += 1;
        const id = `EndEvent_${endIndex}`;
        nodeIds.set(state, id);
        lines.push(
          `    <bpmn:endEvent id="${id}" name="${escapeXml(state)}" />`,
        );
        return;
      }
      taskIndex += 1;
      const id = `Task_${taskIndex}`;
      nodeIds.set(state, id);
      lines.push(
        `    <bpmn:userTask id="${id}" name="${escapeXml(state)}" />`,
      );
    });

    const flows = definition.transitions.map((transition, index) => {
      const id = `Flow_${index + 1}`;
      const source = nodeIds.get(transition.from);
      const target = nodeIds.get(transition.to);
      if (!source || !target) {
        throw new BadRequestException(
          `Transition ${transition.from} → ${transition.to} tham chiếu trạng thái không tồn tại.`,
        );
      }
      const detail = `role=${transition.role}; guard=${transition.guard}`;
      return (
        `    <bpmn:sequenceFlow id="${id}" sourceRef="${source}" targetRef="${target}" ` +
        `name="${escapeXml(`${transition.from} → ${transition.to}`)}">\n` +
        `      <bpmn:documentation>${escapeXml(detail)}</bpmn:documentation>\n` +
        `    </bpmn:sequenceFlow>`
      );
    });

    const guards = definition.guards
      .map((guard) => `      <ordertower:guard>${escapeXml(guard)}</ordertower:guard>`)
      .join('\n');
    const approvals = definition.approvals
      .map(
        (approval) =>
          `      <ordertower:approval>${escapeXml(approval)}</ordertower:approval>`,
      )
      .join('\n');

    return (
      '<?xml version="1.0" encoding="UTF-8"?>\n' +
      '<bpmn:definitions ' +
      'xmlns:bpmn="http://www.omg.org/spec/BPMN/20100524/MODEL" ' +
      'xmlns:ordertower="https://ordertower.local/bpmn" ' +
      `id="Definitions_${escapeXml(definition.definitionId)}" ` +
      'targetNamespace="https://ordertower.local/bpmn">\n' +
      `  <bpmn:process id="${escapeXml(definition.definitionId)}" ` +
      `name="${escapeXml(definition.definitionId)}" isExecutable="true">\n` +
      '    <bpmn:extensionElements>\n' +
      `      <ordertower:definitionId>${escapeXml(definition.definitionId)}</ordertower:definitionId>\n` +
      `      <ordertower:version>${escapeXml(definition.version)}</ordertower:version>\n` +
      (guards ? `${guards}\n` : '') +
      (approvals ? `${approvals}\n` : '') +
      '    </bpmn:extensionElements>\n' +
      lines.join('\n') +
      (lines.length > 0 ? '\n' : '') +
      flows.join('\n') +
      (flows.length > 0 ? '\n' : '') +
      '  </bpmn:process>\n' +
      '</bpmn:definitions>\n'
    );
  }

  fromXml(xml: string): WorkflowDefinition {
    if (typeof xml !== 'string' || xml.trim() === '') {
      throw new BadRequestException('XML BPMN là bắt buộc.');
    }
    let parsed: Record<string, unknown>;
    try {
      const parser = new XMLParser({
        ignoreAttributes: false,
        attributeNamePrefix: '@_',
        removeNSPrefix: true,
        trimValues: true,
        parseTagValue: false,
        textNodeName: '#text',
      });
      parsed = parser.parse(xml) as Record<string, unknown>;
    } catch {
      throw new BadRequestException('XML BPMN không hợp lệ.');
    }
    const definitions = parsed.definitions as Record<string, unknown> | undefined;
    const process = asArray<Record<string, unknown>>(
      definitions?.process as
        | Record<string, unknown>
        | Record<string, unknown>[]
        | undefined,
    )[0];
    if (!process) {
      throw new BadRequestException('BPMN thiếu phần tử process.');
    }
    const extension = (process.extensionElements ?? {}) as Record<
      string,
      unknown
    >;
    const processId =
      textOf(extension.definitionId) ||
      String(process['@_id'] ?? '').trim() ||
      'imported-flow';
    const version = textOf(extension.version) || 'draft';

    const startEvents = asArray<Record<string, unknown>>(
      process.startEvent as
        | Record<string, unknown>
        | Record<string, unknown>[]
        | undefined,
    );
    const tasks = [
      ...asArray<Record<string, unknown>>(
        process.userTask as
          | Record<string, unknown>
          | Record<string, unknown>[]
          | undefined,
      ),
      ...asArray<Record<string, unknown>>(
        process.task as
          | Record<string, unknown>
          | Record<string, unknown>[]
          | undefined,
      ),
    ];
    const endEvents = asArray<Record<string, unknown>>(
      process.endEvent as
        | Record<string, unknown>
        | Record<string, unknown>[]
        | undefined,
    );
    if (startEvents.length === 0) {
      throw new BadRequestException('BPMN thiếu startEvent.');
    }
    const states: string[] = [];
    const idToName = new Map<string, string>();
    const addNode = (node: Record<string, unknown>) => {
      const id = String(node['@_id'] ?? '').trim();
      const name = String(node['@_name'] ?? '').trim();
      if (!id || !name) {
        throw new BadRequestException(
          'Mỗi phần tử BPMN cần id và name không rỗng.',
        );
      }
      if (idToName.has(id)) {
        throw new BadRequestException(`Trùng id BPMN "${id}".`);
      }
      if (states.includes(name)) {
        throw new BadRequestException(`Trùng tên trạng thái "${name}".`);
      }
      idToName.set(id, name);
      states.push(name);
    };
    startEvents.forEach(addNode);
    tasks.forEach(addNode);
    endEvents.forEach(addNode);

    const flows = asArray<Record<string, unknown>>(
      process.sequenceFlow as
        | Record<string, unknown>
        | Record<string, unknown>[]
        | undefined,
    );
    if (flows.length === 0) {
      throw new BadRequestException('BPMN thiếu sequenceFlow.');
    }
    const transitions: WorkflowTransition[] = flows.map((flow) => {
      const source = idToName.get(String(flow['@_sourceRef'] ?? ''));
      const target = idToName.get(String(flow['@_targetRef'] ?? ''));
      if (!source || !target) {
        throw new BadRequestException(
          'sequenceFlow tham chiếu node không tồn tại.',
        );
      }
      const detail = textOf(flow.documentation);
      const role = /(?:^|;\s*)role=([^;]*)/.exec(detail)?.[1]?.trim();
      const guard = /(?:^|;\s*)guard=([^;]*)/.exec(detail)?.[1]?.trim();
      return {
        from: source,
        to: target,
        role: role || 'Điều phối viên',
        guard: guard || '',
      };
    });

    return {
      definitionId: processId,
      version,
      note: 'Nhập từ BPMN 2.0',
      states,
      transitions,
      guards: asArray(extension.guard as string | undefined).map(textOf),
      approvals: asArray(extension.approval as string | undefined).map(textOf),
    };
  }
}
