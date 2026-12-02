// SPDX-License-Identifier: Apache-2.0
import { bootstrapApi } from './bootstrap';

// Tier 1 - core platform headless. Không nạp OMS module/seed.
void bootstrapApi('core');
