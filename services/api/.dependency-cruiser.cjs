// SPDX-License-Identifier: Apache-2.0
// Ranh giới Tier 1/Tier 3: core không được import module OMS.
module.exports = {
  forbidden: [
    {
      name: 'core-no-oms',
      severity: 'error',
      comment:
        'Tier 1 core không được import OMS; OMS chỉ được gọi core qua CoreClient/outbox.',
      from: {
        path: '^src/(core|libs/core|auth|tenant|workflow|approvals|audit|storage|notifications|outbox|admin-users|observability|db|core-client)/',
      },
      to: {
        path: '^src/(oms|libs/oms|orders|inventory|shipments|drivers|vehicles|channels|customers|returns|tickets|assignments|ai-assignments|delivery-events|archive|assistant|automation|bi|catalog|public-tracking|restricted-flags|seed|telemetry)/',
      },
    },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    tsPreCompilationDeps: true,
    tsConfig: { fileName: 'tsconfig.json' },
    exclude: { path: '\\.spec\\.ts$' },
  },
};
