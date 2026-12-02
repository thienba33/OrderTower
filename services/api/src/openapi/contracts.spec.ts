// SPDX-License-Identifier: Apache-2.0
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { resolve } from 'node:path';
import { buildCorePlatformOpenApi } from './core-platform.openapi';
import { buildOmsOpenApi } from './oms.openapi';

const contractRoot = resolve(__dirname, '../../../../packages/contracts');
const openApiDir = resolve(contractRoot, 'openapi');
const schemaDir = resolve(contractRoot, 'schemas');

function checkSnapshot(name: string, spec: Record<string, unknown>): void {
  const file = resolve(openApiDir, `${name}.openapi.json`);
  if (process.env.UPDATE_CONTRACTS === '1') {
    mkdirSync(openApiDir, { recursive: true });
    writeFileSync(file, `${JSON.stringify(spec, null, 2)}\n`);
    return;
  }
  expect(existsSync(file)).toBe(true);
  expect(spec).toEqual(JSON.parse(readFileSync(file, 'utf8')));
}

describe('Contract OpenAPI + JSON Schema', () => {
  it('snapshot OpenAPI Tier 1 khớp spec hiện tại', () => {
    checkSnapshot('core', buildCorePlatformOpenApi());
  });

  it('snapshot OpenAPI Tier 3 khớp spec hiện tại', () => {
    checkSnapshot('oms', buildOmsOpenApi());
  });

  it('JSON Schema trong packages/contracts hợp lệ và có required', () => {
    const files = readdirSync(schemaDir).filter((file) =>
      file.endsWith('.schema.json'),
    );
    expect(files.length).toBeGreaterThanOrEqual(4);
    for (const file of files) {
      const schema = JSON.parse(
        readFileSync(resolve(schemaDir, file), 'utf8'),
      ) as {
        $schema?: string;
        $id?: string;
        required?: string[];
      };
      expect(schema.$schema).toContain('2020-12');
      expect(schema.$id).toContain('ordertower.local/contracts');
      expect(schema.required?.length ?? 0).toBeGreaterThan(0);
    }
  });
});
