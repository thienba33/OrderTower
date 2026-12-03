// SPDX-License-Identifier: Apache-2.0
import { bootstrapApi } from './bootstrap';

// Tier 3 - OMS. Có thể chạy độc lập với core-api; giai đoạn chuyển tiếp
// dùng shared kernel cho transaction, Phase 2 tách HTTP client/outbox.
void bootstrapApi('oms');
