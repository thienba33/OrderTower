// SPDX-License-Identifier: Apache-2.0
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
  Optional,
} from '@nestjs/common';
import type {
  CreateInventoryInput,
  InventoryItem,
  InventorySeedItem,
  RestockInput,
  StockCheck,
  UpdatePriceInput,
} from './inventory.types';
import type { OrderItem } from '../orders/orders.types';
import type { Queryable } from '../db/db.types';
import { INVENTORY_STORE, InMemoryInventoryStore } from './inventory.store';
import type { InventoryStore } from './inventory.store';
import { AuditService } from '../audit/audit.service';
import type { Caller } from '../auth/auth.types';

// Tên tệp seed mặc định. Đổi tệp seed rồi khởi động lại thì kho mới có hiệu lực.
const DEFAULT_SEED_FILE = 'inventory.seed.json';

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

// Tồn kho theo SKU, nạp từ tệp seed. Kho mặc định là Postgres (xem
// inventory.module.ts); bộ nhớ chỉ dùng khi khởi tạo thủ công trong kiểm thử.
// Tệp seed là nguồn sự thật: khi bảng inventory còn trống thì nạp seed vào,
// khi đã có dữ liệu thì giữ nguyên, khởi động lại không đặt lại số lượng.
@Injectable()
export class InventoryService implements OnModuleInit {
  private readonly logger = new Logger(InventoryService.name);

  // Store là tham số tùy chọn, mặc định bộ nhớ: kiểm thử đơn vị cũ không cần
  // truyền gì thêm. Khi chạy trong NestJS, mô-đun tiêm kho Postgres.
  // Audit cũng tùy chọn vì cùng lý do: kiểm thử cũ tạo service không cần
  // audit; khi chạy thật, mô-đun tiêm AuditService để ghi lại mỗi lần nhập.
  constructor(
    @Optional()
    @Inject(INVENTORY_STORE)
    private readonly store: InventoryStore = new InMemoryInventoryStore(),
    @Optional()
    private readonly audit?: AuditService,
  ) {}

  async onModuleInit(): Promise<void> {
    // Đọc và kiểm tra seed trước: tệp seed sai vẫn chặn khởi động, dù kho
    // đã có dữ liệu.
    const seed = this.loadSeed();
    const existing = await this.store.list();
    if (existing.length > 0) {
      this.logger.log(
        `Kho đã có ${existing.length} SKU trong DB, giữ nguyên dữ liệu.`,
      );
      return;
    }
    for (const item of seed) {
      await this.store.save({
        ...item,
        unitPrice: item.unitPrice ?? null,
        reserved: 0,
      });
    }
    this.logger.log(`Đã nạp tồn kho ${seed.length} SKU từ tệp seed.`);
  }

  resolveSeedPath(): string {
    if (process.env.INVENTORY_SEED_PATH) {
      return process.env.INVENTORY_SEED_PATH;
    }
    return join(__dirname, 'data', DEFAULT_SEED_FILE);
  }

  async list(): Promise<InventoryItem[]> {
    return this.store.list();
  }

  async get(sku: string): Promise<InventoryItem | null> {
    return this.store.get(sku);
  }

  // Mô hình giữ hàng (từ lúc tạo đơn):
  // - stock: hàng còn trong kho chưa đóng gói (chưa xuất khỏi kệ). Chỉ
  //   giảm lúc đóng gói, tăng lúc nhập hàng hoặc trả hàng về kho.
  // - reserved: hàng đã giữ chỗ cho đơn từ lúc tạo nhưng chưa đóng gói.
  //   Tăng lúc tạo đơn, giảm lúc đóng gói (chuyển thành xuất kho) hoặc
  //   lúc hủy đơn (trả lại). Hàng đã đóng gói không còn nằm trong
  //   reserved nữa nên sau đóng gói reserved chỉ còn phần giữ của đơn
  //   chưa đóng gói.
  // - Khả dụng cho đơn mới = stock - reserved. Số tồn cuối sau seed và
  //   các số đóng băng không đổi vì stock vẫn chỉ trừ lúc đóng gói như
  //   trước, chỉ thời điểm tính giữ dời sớm lên lúc tạo đơn.
  async checkSufficient(
    items: OrderItem[],
    client?: Queryable,
  ): Promise<StockCheck> {
    const lacking: StockCheck['lacking'] = [];
    for (const item of items) {
      const held = await this.store.get(item.sku, client);
      if (!held) {
        lacking.push({
          sku: item.sku,
          needed: item.quantity,
          available: null,
          reason: `SKU ${item.sku} không có trong kho.`,
        });
      } else if (item.quantity > held.stock - held.reserved) {
        lacking.push({
          sku: item.sku,
          needed: item.quantity,
          available: held.stock - held.reserved,
          reason: `SKU ${item.sku} cần ${item.quantity} ${held.unit}, kho chỉ còn ${held.stock - held.reserved} ${held.unit}.`,
        });
      }
    }
    return { sufficient: lacking.length === 0, lacking };
  }

  // Giữ hàng cho 1 đơn lúc tạo đơn: chỉ tăng reserved, KHÔNG trừ stock
  // (stock chỉ trừ lúc đóng gói, để số tồn cuối sau seed và các số đóng
  // băng không đổi). Kiểm tra khả dụng dưới khóa hàng (get với forUpdate)
  // nên 2 lần tạo song song cho cùng số hàng cuối không thể cùng qua:
  // lần sau thấy reserved đã tăng thì lỗi. Chỉ gọi trong transaction tạo
  // đơn (client) để tạo đơn lỗi thì không để lại hàng đã giữ.
  async reserve(items: OrderItem[], client?: Queryable): Promise<void> {
    for (const item of items) {
      const held = await this.store.get(item.sku, client, true);
      if (!held) {
        throw new Error(`Không giữ được hàng: SKU ${item.sku} không có trong kho.`);
      }
      const available = held.stock - held.reserved;
      if (item.quantity > available) {
        throw new Error(
          `Không giữ được hàng: SKU ${item.sku} cần ${item.quantity} ${held.unit}, kho chỉ còn ${available} ${held.unit}.`,
        );
      }
      held.reserved += item.quantity;
      await this.store.save(held, client);
    }
  }

  // Chuyển hàng đã giữ thành hàng đã xuất khỏi kệ lúc đóng gói (chỉ đơn
  // đã giữ lúc tạo mới gọi): stock -= số lượng, reserved -= số lượng.
  // Hàng giữ chuyển thành xuất kho đúng 1 lần ở đây nên không giữ trùng;
  // đơn cũ (tạo trước khi có giữ lúc tạo) đóng gói chỉ trừ stock
  // (deductForPacking), không qua đây. 2 kiểm tra dưới không nên xảy ra
  // với dữ liệu đúng (hàng đã giữ thì kho phải đủ và reserved phải chứa
  // phần giữ của đơn này), giữ lại để dữ liệu lệch không âm thầm làm sai kho.
  async consumeReserved(
    items: OrderItem[],
    client?: Queryable,
  ): Promise<void> {
    for (const item of items) {
      const held = await this.store.get(item.sku, client, true);
      if (!held) {
        throw new Error(
          `Không xuất được hàng đã giữ: SKU ${item.sku} không có trong kho.`,
        );
      }
      if (item.quantity > held.stock) {
        throw new Error(
          `Không xuất được hàng đã giữ: SKU ${item.sku} cần ${item.quantity} ${held.unit}, kho chỉ còn ${held.stock} ${held.unit}.`,
        );
      }
      if (item.quantity > held.reserved) {
        throw new Error(
          `Không xuất được hàng đã giữ: SKU ${item.sku} cần ${item.quantity} ${held.unit} nhưng chỉ còn giữ ${held.reserved} ${held.unit}.`,
        );
      }
      held.stock -= item.quantity;
      held.reserved -= item.quantity;
      await this.store.save(held, client);
    }
  }

  // Xuất kho lúc đóng gói cho đơn cũ (tạo trước khi có giữ lúc tạo):
  // chỉ trừ stock, KHÔNG tăng reserved. reserved chỉ đếm phần giữ của
  // đơn chưa đóng gói (hàng còn trên kệ); đơn cũ chưa từng giữ nên
  // reserved không chứa phần của đơn này — tăng reserved ở đây sẽ đếm
  // trùng hàng đã rời kệ (vừa trừ stock vừa cộng reserved) và làm khả
  // dụng stock - reserved tụt oan cho đơn sau.
  async deductForPacking(
    items: OrderItem[],
    client?: Queryable,
  ): Promise<void> {
    for (const item of items) {
      const held = await this.store.get(item.sku, client, true);
      if (!held) {
        throw new Error(`Không giữ được hàng: SKU ${item.sku} không có trong kho.`);
      }
      const available = held.stock - held.reserved;
      if (item.quantity > available) {
        throw new Error(
          `Không giữ được hàng: SKU ${item.sku} cần ${item.quantity} ${held.unit}, kho chỉ còn ${available} ${held.unit}.`,
        );
      }
      held.stock -= item.quantity;
      await this.store.save(held, client);
    }
  }

  // Trả lại hàng đã giữ khi hủy đơn chưa đóng gói: hàng giữ vẫn nằm
  // trong reserved, kho chưa trừ nên chỉ trừ reserved, không động stock.
  // Hủy sau đóng gói không qua đây (hàng đã trừ khỏi kệ, xem
  // restockReturned).
  // SKU không còn trong kho thì bỏ qua để không chặn hủy đơn vì dữ liệu
  // kho lệch; reserved kẹp tối thiểu 0.
  async release(items: OrderItem[], client?: Queryable): Promise<void> {
    for (const item of items) {
      const held = await this.store.get(item.sku, client, true);
      if (!held) {
        continue;
      }
      if (held.reserved < item.quantity) {
        this.logger.warn(
          `Trả hàng giữ cho SKU ${item.sku}: reserved ${held.reserved} nhỏ hơn ${item.quantity}, kẹp về 0.`,
        );
      }
      held.reserved = Math.max(0, held.reserved - item.quantity);
      await this.store.save(held, client);
    }
  }

  // Cộng lại stock khi hàng vật lý trả về kho: hoàn hàng (Đã giao ->
  // Hoàn) và hủy đơn sau khi đã đóng gói (hàng đã trừ khỏi kệ lúc đóng
  // gói). Chỉ cộng stock, không động reserved (phần giữ của đơn đã về 0
  // lúc đóng gói). SKU không còn trong kho thì bỏ qua để không chặn đóng
  // đơn vì dữ liệu kho lệch, giống release().
  async restockReturned(items: OrderItem[], client?: Queryable): Promise<void> {
    for (const item of items) {
      const held = await this.store.get(item.sku, client, true);
      if (!held) {
        continue;
      }
      held.stock += item.quantity;
      await this.store.save(held, client);
    }
  }

  // Tạo sản phẩm mới trong kho: mã SKU chưa tồn tại, tên và đơn vị bắt
  // buộc, tồn đầu kỳ là số nguyên không âm, đơn giá vắng hoặc null nghĩa
  // là chưa biết giá (giống seed). Sản phẩm mới chưa giữ hàng cho đơn nào
  // nên reserved = 0. Mã trùng thì 409; mỗi lần tạo đều ghi audit
  // (inventory.created) để truy vết ai tạo, tạo SKU nào, tồn đầu kỳ bao nhiêu.
  async create(
    input: CreateInventoryInput,
    caller: Caller,
  ): Promise<InventoryItem> {
    if (!input || !isNonEmptyString(input.sku)) {
      throw new BadRequestException('Mã SKU không được để trống.');
    }
    if (!isNonEmptyString(input.name)) {
      throw new BadRequestException('Tên sản phẩm không được để trống.');
    }
    if (!isNonEmptyString(input.unit)) {
      throw new BadRequestException('Đơn vị không được để trống.');
    }
    if (!Number.isInteger(input.stock) || input.stock < 0) {
      throw new BadRequestException(
        'Tồn kho đầu kỳ phải là số nguyên không âm.',
      );
    }
    if (
      input.unitPrice !== undefined &&
      input.unitPrice !== null &&
      (!Number.isInteger(input.unitPrice) || input.unitPrice < 0)
    ) {
      throw new BadRequestException(
        'Đơn giá phải là số nguyên không âm hoặc để trống.',
      );
    }
    const sku = input.sku.trim();
    const existing = await this.store.get(sku);
    if (existing) {
      throw new ConflictException(`SKU ${sku} đã tồn tại trong kho.`);
    }
    const item: InventoryItem = {
      sku,
      name: input.name.trim(),
      unit: input.unit.trim(),
      unitPrice: input.unitPrice ?? null,
      stock: input.stock,
      reserved: 0,
    };
    await this.store.save(item);
    if (this.audit) {
      await this.audit.append({
        actor: caller.username,
        role: caller.roles[0] ?? '',
        action: 'inventory.created',
        orderId: '',
        detail:
          `Tạo sản phẩm mới SKU ${item.sku} (${item.name})` +
          ` - tồn đầu kỳ ${item.stock} ${item.unit}` +
          (item.unitPrice === null
            ? ', chưa có đơn giá.'
            : `, đơn giá ${item.unitPrice} đồng.`),
      });
    }
    return item;
  }

  // Sửa đơn giá của 1 SKU: giá mới là số nguyên không âm, null nghĩa là
  // xóa giá về "chưa biết giá". Chỉ đổi giá trong kho, không chạm tới tồn
  // kho hay lượng đã giữ; tổng tiền các đơn đã tạo không đổi vì tổng tiền
  // được tính và lưu lúc tạo đơn (chỉ tính lại khi sửa mặt hàng của đơn).
  // SKU không có thì 404; mỗi lần sửa đều ghi audit
  // (inventory.price-updated) để truy vết giá cũ -> giá mới.
  async updatePrice(
    sku: string,
    input: UpdatePriceInput,
    caller: Caller,
  ): Promise<InventoryItem> {
    if (
      !input ||
      input.unitPrice === undefined ||
      (input.unitPrice !== null &&
        (!Number.isInteger(input.unitPrice) || input.unitPrice < 0))
    ) {
      throw new BadRequestException(
        'Đơn giá phải là số nguyên không âm hoặc null để xóa giá.',
      );
    }
    const held = await this.store.get(sku);
    if (!held) {
      throw new NotFoundException(`Không tìm thấy SKU ${sku} trong kho.`);
    }
    const before = held.unitPrice;
    held.unitPrice = input.unitPrice;
    await this.store.save(held);
    if (this.audit) {
      await this.audit.append({
        actor: caller.username,
        role: caller.roles[0] ?? '',
        action: 'inventory.price-updated',
        orderId: '',
        detail:
          `Sửa đơn giá SKU ${sku} (${held.name}): ` +
          `${before === null ? 'chưa có giá' : `${before} đồng`} -> ` +
          `${input.unitPrice === null ? 'chưa có giá' : `${input.unitPrice} đồng`}.`,
      });
    }
    return held;
  }

  // Nhập thêm hàng vào kho: tăng tồn kho khả dụng của 1 SKU. Đây là đầu
  // còn lại của vòng lặp BI: đề xuất "Nhập thêm X đơn vị" chỉ gợi ý, còn
  // việc nhập thật do nhân viên kho ghi nhận ở đây sau khi nhận hàng.
  // Số lượng phải là số nguyên dương; SKU không có trong kho thì 404.
  // Mỗi lần nhập đều ghi audit (inventory.restocked) để truy vết ai nhập,
  // nhập bao nhiêu, tồn kho trước/sau là bao nhiêu.
  async restock(
    sku: string,
    input: RestockInput,
    caller: Caller,
  ): Promise<InventoryItem> {
    if (
      !input ||
      !Number.isInteger(input.quantity) ||
      input.quantity <= 0
    ) {
      throw new BadRequestException(
        'Số lượng nhập phải là số nguyên dương.',
      );
    }
    const held = await this.store.get(sku);
    if (!held) {
      throw new NotFoundException(`Không tìm thấy SKU ${sku} trong kho.`);
    }
    const before = held.stock;
    held.stock += input.quantity;
    await this.store.save(held);
    if (this.audit) {
      await this.audit.append({
        actor: caller.username,
        role: caller.roles[0] ?? '',
        action: 'inventory.restocked',
        orderId: '',
        detail:
          `Nhập thêm ${input.quantity} ${held.unit} cho SKU ${sku}` +
          (input.reason ? ` (lý do: ${input.reason})` : '') +
          `. Tồn kho: ${before} -> ${held.stock} ${held.unit}.`,
      });
    }
    return held;
  }

  // Nhập kho trong transaction của caller (dùng cho confirmation gate của
  // assistant write). Không tự ghi audit; caller chịu trách nhiệm audit.
  async restockWithClient(
    sku: string,
    input: RestockInput,
    client: Queryable,
  ): Promise<{ before: number; after: number; item: InventoryItem }> {
    if (
      !input ||
      !Number.isInteger(input.quantity) ||
      input.quantity <= 0
    ) {
      throw new BadRequestException(
        'Số lượng nhập phải là số nguyên dương.',
      );
    }
    const held = await this.store.get(sku, client, true);
    if (!held) {
      throw new NotFoundException(`Không tìm thấy SKU ${sku} trong kho.`);
    }
    const before = held.stock;
    held.stock += input.quantity;
    await this.store.save(held, client);
    return { before, after: held.stock, item: held };
  }

  private loadSeed(): InventorySeedItem[] {
    const path = this.resolveSeedPath();
    let raw: string;
    try {
      raw = readFileSync(path, 'utf-8');
    } catch (error) {
      throw new Error(
        `Không đọc được tệp seed tồn kho tại ${path}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw) as unknown;
    } catch (error) {
      throw new Error(
        `Tệp seed tồn kho tại ${path} không phải JSON hợp lệ: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
    if (typeof parsed !== 'object' || parsed === null) {
      throw new Error(`Tệp seed tồn kho tại ${path} không hợp lệ: nội dung phải là 1 object JSON.`);
    }
    const items = (parsed as Record<string, unknown>).items;
    if (!Array.isArray(items) || items.length === 0) {
      throw new Error(`Tệp seed tồn kho tại ${path} không hợp lệ: items phải là mảng không rỗng.`);
    }
    const seen = new Set<string>();
    for (const item of items as unknown[]) {
      if (typeof item !== 'object' || item === null) {
        throw new Error(`Tệp seed tồn kho tại ${path} không hợp lệ: mỗi item phải là 1 object.`);
      }
      const entry = item as Record<string, unknown>;
      if (!isNonEmptyString(entry.sku)) {
        throw new Error(`Tệp seed tồn kho tại ${path} không hợp lệ: mỗi item cần sku dạng chuỗi.`);
      }
      if (!isNonEmptyString(entry.name)) {
        throw new Error(`Tệp seed tồn kho tại ${path} không hợp lệ: mỗi item cần name dạng chuỗi.`);
      }
      if (!isNonEmptyString(entry.unit)) {
        throw new Error(`Tệp seed tồn kho tại ${path} không hợp lệ: mỗi item cần unit dạng chuỗi.`);
      }
      if (!Number.isInteger(entry.stock) || (entry.stock as number) < 0) {
        throw new Error(`Tệp seed tồn kho tại ${path} không hợp lệ: stock của ${String(entry.sku)} phải là số nguyên không âm.`);
      }
      // unitPrice vắng hoặc null nghĩa là SKU chưa biết giá; nếu có thì
      // phải là số nguyên không âm.
      if (
        entry.unitPrice !== undefined &&
        entry.unitPrice !== null &&
        (!Number.isInteger(entry.unitPrice) ||
          (entry.unitPrice as number) < 0)
      ) {
        throw new Error(`Tệp seed tồn kho tại ${path} không hợp lệ: unitPrice của ${String(entry.sku)} phải là số nguyên không âm hoặc null.`);
      }
      if (seen.has(entry.sku as string)) {
        throw new Error(`Tệp seed tồn kho tại ${path} không hợp lệ: SKU ${String(entry.sku)} bị trùng.`);
      }
      seen.add(entry.sku as string);
    }
    return items as InventorySeedItem[];
  }
}
