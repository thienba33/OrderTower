// SPDX-License-Identifier: Apache-2.0

export type BpmnRuntimeStatus = 'running' | 'completed' | 'error';

export interface BpmnRuntimeTask {
  id: string;
  name: string;
  type: string;
}

export interface BpmnRuntimeInstance {
  id: string;
  definitionId: string;
  version: string;
  businessKey: string;
  status: BpmnRuntimeStatus;
  tasks: BpmnRuntimeTask[];
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface BpmnRuntimeRecord extends BpmnRuntimeInstance {
  state: unknown;
}

export interface NewBpmnRuntimeInstance {
  id: string;
  definitionId: string;
  version: string;
  businessKey: string;
  status: BpmnRuntimeStatus;
  state: unknown;
  tasks: BpmnRuntimeTask[];
  createdBy: string;
}
