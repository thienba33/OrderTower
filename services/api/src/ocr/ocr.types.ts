// SPDX-License-Identifier: Apache-2.0
export interface OcrResult {
  text: string;
  language: string;
  pages: number;
  durationMs: number;
}
