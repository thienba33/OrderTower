// SPDX-License-Identifier: Apache-2.0
import { bootstrapApi } from './bootstrap';

// Entrypoint hợp nhất: APP_MODE=all|core|oms. Compose/K8s vẫn dùng
// main.core/main.oms để giữ command tường minh.
void bootstrapApi();
