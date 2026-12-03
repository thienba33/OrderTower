// SPDX-License-Identifier: Apache-2.0

export type CatalogDomain = 'core' | 'oms' | 'analytics' | 'ai' | 'system';

export interface CatalogTable {
  name: string;
  domain: CatalogDomain;
  rowEstimate: number;
}

export type QualityStatus = 'pass' | 'warn' | 'fail';

export interface QualityCheck {
  key: string;
  label: string;
  status: QualityStatus;
  value: number | string;
  detail: string;
}

export interface QualityReport {
  generatedAt: string;
  checks: QualityCheck[];
  passed: number;
  total: number;
  score: number;
}
