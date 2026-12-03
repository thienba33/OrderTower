// SPDX-License-Identifier: Apache-2.0
import { Module } from '@nestjs/common';
import { OmsClientService } from './oms-client.service';

@Module({
  providers: [OmsClientService],
  exports: [OmsClientService],
})
export class OmsClientModule {}
