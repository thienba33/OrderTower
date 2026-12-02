// SPDX-License-Identifier: Apache-2.0
import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { DbModule } from '../db/db.module';
import { DbService } from '../db/db.service';
import { OrdersModule } from '../orders/orders.module';
import { ShipmentsModule } from '../shipments/shipment.module';
import { TicketsController } from './tickets.controller';
import { TicketsService } from './tickets.service';
import { PostgresTicketStore, TICKET_STORE } from './tickets.store';

// Ticket CSKH: bảng ticket, 4 KPI đầu màn CSKH, đổi trạng thái xuôi từng
// bước. Mã đơn là chuỗi tự do, không kiểm tra đơn có thật, nên tạo và
// đổi trạng thái thường không cần OrdersModule; chỉ đường áp ticket
// hủy/hoàn đã duyệt mới nhập OrdersModule + ShipmentsModule để áp
// trạng thái lên đơn và hủy shipment đang chạy (xem TicketsService).
// Không vòng: OrdersModule và ShipmentsModule đều không nhập
// TicketsModule.
@Module({
  imports: [AuditModule, DbModule, OrdersModule, ShipmentsModule],
  controllers: [TicketsController],
  providers: [
    TicketsService,
    {
      provide: TICKET_STORE,
      useFactory: (db: DbService) => new PostgresTicketStore(db),
      inject: [DbService],
    },
  ],
  exports: [TicketsService],
})
export class TicketsModule {}
