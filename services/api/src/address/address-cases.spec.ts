// SPDX-License-Identifier: Apache-2.0
// Ma trận ca địa chỉ thực tế có thể xảy ra (Sơn dặn 02/12/2026: thử các
// trường hợp địa chỉ có thể xảy ra để test). Mỗi ca là 1 test với chuỗi
// địa chỉ thật + kỳ vọng rõ ràng (tách đúng phường/tỉnh/tin cậy, hoặc
// đúng mã lỗi). Kỳ vọng đã kiểm chứng bằng cách chạy thuật toán trên dữ
// liệu thật (danh mục 2025 + bảng ánh xạ cũ -> mới), không phải số tự
// nghĩ ra. Ca P = chuỗi thô qua luật (suggest), X = ca biên phát hiện
// khi dò, Y = phường chỉ khác nhau ở dấu, S = mức dịch vụ + LLM mock
// (AddressProposalService).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { NotFoundException } from '@nestjs/common';
import type { Caller } from '../auth/auth.types';
import { AddressService } from './address.service';
import { AddressProposalService } from './address-proposal.service';
import { InMemoryAddressProposalStore } from './address-proposal.store';
import { AddressInput } from './address.types';
import {
  AddressParts,
  GazetteerProvince,
  LegacyWardMapping,
} from './address.types';
import {
  scoreAddress,
  splitRawAddress,
  suggest,
} from './address.suggest';

const gazetteer = (
  JSON.parse(
    readFileSync(join(__dirname, 'data', 'address-gazetteer.json'), 'utf8'),
  ) as { provinces: GazetteerProvince[] }
).provinces;
const legacyMap = (
  JSON.parse(
    readFileSync(join(__dirname, 'data', 'address-legacy-map.json'), 'utf8'),
  ) as { mappings: LegacyWardMapping[] }
).mappings;

interface RunOutcome {
  province: string;
  ward: string;
  street: string;
  trust: number;
  fuzzy: boolean;
  choicesLength: number;
  splitError?: string;
}

function runRaw(raw: string): RunOutcome {
  const { parts } = splitRawAddress(raw, gazetteer, legacyMap);
  return runParts(parts);
}

function runParts(parts: AddressParts): RunOutcome {
  const suggestion = suggest(parts, gazetteer, legacyMap);
  const trust = scoreAddress(
    suggestion.province || undefined,
    suggestion.ward || undefined,
    suggestion.street || undefined,
    gazetteer,
  ).trust;
  return {
    province: suggestion.province,
    ward: suggestion.ward,
    street: suggestion.street,
    trust,
    fuzzy: suggestion.fuzzy,
    choicesLength: suggestion.choices ? suggestion.choices.wards.length : 0,
    splitError: suggestion.splitError?.code,
  };
}

// --- Harness mức dịch vụ (copy từ address-proposal.service.spec.ts) ---

interface StubOrder {
  id: string;
  state: string;
  address: AddressInput;
}

const CALLER: Caller = {
  userId: 'user-1',
  username: 'dispatcher1',
  roles: ['Điều phối viên'],
};

function buildOrders(): {
  orders: Map<string, StubOrder>;
  findOne: jest.Mock;
  update: jest.Mock;
} {
  const orders = new Map<string, StubOrder>([
    [
      'DH-1001',
      {
        id: 'DH-1001',
        state: 'Mới tạo',
        address: {
          province: 'Hà Nội',
          ward: 'Phường Trần Hưng Đạo',
          district: 'Hoàn Kiếm',
          street: 'Số 12 ngõ 34 phố Hàng Bè',
        },
      },
    ],
  ]);
  const findOne = jest.fn(async (id: string) => {
    const order = orders.get(id);
    if (!order) throw new NotFoundException(`Không tìm thấy đơn ${id}.`);
    return order;
  });
  const update = jest.fn(async (id: string, input: { address?: AddressInput }) => {
    const order = orders.get(id);
    if (!order) throw new NotFoundException(`Không tìm thấy đơn ${id}.`);
    if (input.address) order.address = input.address;
    return order;
  });
  return { orders, findOne, update };
}

type LlmStub = {
  enabled: boolean;
  parseAddress: jest.Mock;
};

function buildLlmStub(
  parse: (raw: string) => unknown,
  enabled = true,
): LlmStub {
  return {
    enabled,
    parseAddress: jest.fn(async (raw: string) => parse(raw)),
  };
}

async function buildService(llm?: LlmStub): Promise<{
  service: AddressProposalService;
  store: InMemoryAddressProposalStore;
  orders: Map<string, StubOrder>;
  auditAppend: jest.Mock;
  llm?: LlmStub;
}> {
  const addressService = new AddressService();
  await addressService.onModuleInit();
  const store = new InMemoryAddressProposalStore();
  const { orders, findOne, update } = buildOrders();
  const auditAppend = jest.fn(async () => undefined);
  const service = new AddressProposalService(
    store,
    addressService,
    { findOne, update } as never,
    { append: auditAppend } as never,
    llm as never,
  );
  await service.onModuleInit();
  return { service, store, orders, auditAppend, llm };
}

describe('ma trận ca: phường mới nhập thẳng (không qua ánh xạ)', () => {
  it('P1: Phường Sài Gòn, TP HCM -> 100', () => {
    const out = runRaw('Số 12 đường Lê Lợi, Phường Sài Gòn, Thành phố Hồ Chí Minh');
    expect(out).toMatchObject({
      province: 'Hồ Chí Minh',
      ward: 'Phường Sài Gòn',
      street: 'Số 12 đường Lê Lợi',
      trust: 100,
      fuzzy: false,
    });
  });

  it('P2: Phường Hải Châu, Đà Nẵng -> 100', () => {
    const out = runRaw('Số 12 đường Bạch Đằng, Phường Hải Châu, Đà Nẵng');
    expect(out).toMatchObject({
      province: 'Đà Nẵng',
      ward: 'Phường Hải Châu',
      trust: 100,
    });
  });

  it('P3: Phường Ninh Kiều, Cần Thơ -> 100', () => {
    const out = runRaw('Số 12 đường 3/2, Phường Ninh Kiều, Cần Thơ');
    expect(out).toMatchObject({
      province: 'Cần Thơ',
      ward: 'Phường Ninh Kiều',
      trust: 100,
    });
  });

  it('P4: Phường Phú Xuân, Huế -> 100', () => {
    const out = runRaw('Số 12 đường Hùng Vương, Phường Phú Xuân, Huế');
    expect(out).toMatchObject({
      province: 'Huế',
      ward: 'Phường Phú Xuân',
      trust: 100,
    });
  });
});

describe('ma trận ca: phường cũ -> mới', () => {
  it('P5: phường cũ, không ghi quận -> Mão Điền 100', () => {
    const out = runRaw('Số 1 đường làng, Xã An Bình, Bắc Ninh');
    expect(out).toMatchObject({
      province: 'Bắc Ninh',
      ward: 'Phường Mão Điền',
      trust: 100,
    });
  });

  it('P6: phường cũ, quận ghi sai loại (Quận Thuận Thành) -> Mão Điền 100', () => {
    const out = runRaw('Số 1 đường làng, Xã An Bình, Quận Thuận Thành, Bắc Ninh');
    expect(out).toMatchObject({
      province: 'Bắc Ninh',
      ward: 'Phường Mão Điền',
      trust: 100,
    });
  });

  it('P7: phường cũ, quận viết tắt (q. Thuận Thành) -> Mão Điền 100', () => {
    const out = runRaw('Số 1 đường làng, Xã An Bình, q. Thuận Thành, Bắc Ninh');
    expect(out).toMatchObject({
      province: 'Bắc Ninh',
      ward: 'Phường Mão Điền',
      trust: 100,
    });
  });

  it('P8: phường cũ, không ghi tỉnh (chỉ ghi quận) -> mơ hồ, không đoán tỉnh', () => {
    // Phường An Bình có ở cả Bắc Ninh (Mão Điền) và Đắk Lắk, nên thiếu
    // tỉnh thì phải báo mơ hồ; quận không được dùng để đoán tỉnh.
    const out = runRaw('Số 1 đường làng, Xã An Bình, Huyện Thuận Thành');
    expect(out).toMatchObject({
      ward: '',
      trust: 40,
      splitError: 'ambiguous-ward',
    });
  });

  it('P11: phường cũ tách nhiều phường mới, không có phần chủ yếu -> mơ hồ, không khớp mờ sang phường khác', () => {
    // Xã Phú Cường cũ tách thành Cổ Đô + Nội Bài, không có phần chủ
    // yếu. Trước đây luật khớp mờ tên cũ sang "Phường Phú Lương" tin
    // cậy 100 là sai; giờ phải báo mơ hồ.
    const out = runRaw('Số 1 đường làng, Xã Phú Cường, Hà Nội');
    expect(out).toMatchObject({
      province: 'Hà Nội',
      ward: '',
      trust: 70,
      fuzzy: false,
      choicesLength: 126,
      splitError: 'ambiguous-ward',
    });
  });

  it('X1: phường cũ trùng tên sau khi bỏ dấu (Đông Xuân / Đồng Xuân) -> mơ hồ, không lấy phần chủ yếu của tên khác', () => {
    // "Xã Đông Xuân" (Quốc Oai/Sóc Sơn) khác "Phường Đồng Xuân" (Hoàn
    // Kiếm), chỉ giống nhau sau khi bỏ dấu + bỏ tiền tố. Trước đây
    // khớp chuẩn hóa gộp hai tên này, lấy phần chủ yếu của Đồng Xuân
    // (Hoàn Kiếm) cho đơn ghi Đông Xuân là sai. Đông Xuân một mình đã
    // tách thành Yên Xuân + Sóc Sơn, không có phần chủ yếu, nên mơ hồ.
    const out = runRaw('Số 1 đường làng, Xã Đông Xuân, Hà Nội');
    expect(out).toMatchObject({
      province: 'Hà Nội',
      ward: '',
      trust: 70,
      splitError: 'ambiguous-ward',
    });
  });

  it('P12: phường cũ tách nhiều, có phần chủ yếu -> đề xuất phần chủ yếu, fuzzy', () => {
    const out = runRaw('Số 1 đường làng, Thị trấn Trường Sơn, Hải Phòng');
    expect(out).toMatchObject({
      province: 'Hải Phòng',
      ward: 'Xã An Lão',
      trust: 100,
      fuzzy: true,
    });
  });

  it('P13: phường cũ Láng Thượng -> Phường Láng, giữ mã 00199', () => {
    const out = runRaw('Số 1 đường Láng, Phường Láng Thượng, Hà Nội');
    expect(out).toMatchObject({
      province: 'Hà Nội',
      ward: 'Phường Láng',
      trust: 100,
    });
  });

  it('X7: phường cũ Láng Hạ, phần chủ yếu về Láng -> Phường Láng, fuzzy', () => {
    const out = runRaw('Số 1 đường Láng, Phường Láng Hạ, Hà Nội');
    expect(out).toMatchObject({
      province: 'Hà Nội',
      ward: 'Phường Láng',
      trust: 100,
      fuzzy: true,
    });
  });

  it('P14: phường cũ, ghi tỉnh mới (Hải Phòng) -> Xã Kẻ Sặt 100', () => {
    const out = runRaw('Số 1 đường làng, Thị trấn Kẻ Sặt, Hải Phòng');
    expect(out).toMatchObject({
      province: 'Hải Phòng',
      ward: 'Xã Kẻ Sặt',
      trust: 100,
    });
  });

  it('P15: phường cũ, ghi tỉnh cũ Hải Dương (đã sáp nhập vào Hải Phòng) -> Xã Kẻ Sặt 100, fuzzy', () => {
    // Quirk đã biết, ngoài phạm vi v0.2.0: "Hải Dương" khớp mờ thành
    // "Hải Phòng" (cách nhau 2 ký tự) nên vẫn ra đúng, vì Hải Dương
    // sáp nhập toàn bộ vào Hải Phòng. Tỉnh cũ khác không có may mắn
    // này sẽ rơi về lỗi tỉnh, cần tính năng ánh xạ tỉnh cũ -> mới.
    const out = runRaw('Số 1 đường làng, Thị trấn Kẻ Sặt, Tỉnh Hải Dương');
    expect(out).toMatchObject({
      province: 'Hải Phòng',
      ward: 'Xã Kẻ Sặt',
      trust: 100,
      fuzzy: true,
    });
  });
});

describe('ma trận ca: phường trùng tên ở nhiều tỉnh', () => {
  it('P9: Hoàng Mai, ghi tỉnh Hà Nội -> 100', () => {
    const out = runRaw('Số 1 đường làng, Phường Hoàng Mai, Hà Nội');
    expect(out).toMatchObject({
      province: 'Hà Nội',
      ward: 'Phường Hoàng Mai',
      trust: 100,
    });
  });

  it('P10: Hoàng Mai, ghi tỉnh Nghệ An -> 100', () => {
    const out = runRaw('Số 1 đường làng, Phường Hoàng Mai, Nghệ An');
    expect(out).toMatchObject({
      province: 'Nghệ An',
      ward: 'Phường Hoàng Mai',
      trust: 100,
    });
  });

  it('P8b: Hoàng Mai, không ghi tỉnh -> mơ hồ, không đoán', () => {
    const out = runRaw('Số 1 đường làng, Phường Hoàng Mai');
    expect(out).toMatchObject({
      ward: '',
      trust: 40,
      splitError: 'ambiguous-ward',
    });
  });
});

describe('ma trận ca: thiếu phần / điểm / mã lỗi', () => {
  it('P16: chỉ ghi tỉnh -> tỉnh 30', () => {
    const out = runRaw('Hà Nội');
    expect(out).toMatchObject({
      province: 'Hà Nội',
      ward: '',
      street: '',
      trust: 30,
      choicesLength: 126,
    });
    expect(out.splitError).toBeUndefined();
  });

  it('P17: chỉ ghi phường duy nhất 1 tỉnh -> suy ra tỉnh, 60', () => {
    const out = runRaw('Phường Cửa Nam');
    expect(out).toMatchObject({
      province: 'Hà Nội',
      ward: 'Phường Cửa Nam',
      trust: 60,
    });
  });

  it('P18: chuỗi rỗng -> 0', () => {
    expect(runRaw('').trust).toBe(0);
  });

  it('P29: chỉ khoảng trắng -> 0', () => {
    expect(runRaw('   ').trust).toBe(0);
  });

  it('P19: chỉ ghi đường có số nhà -> 40', () => {
    const out = runRaw('123/45 đường Lê Lợi');
    expect(out).toMatchObject({ street: '123/45 đường Lê Lợi', trust: 40 });
  });

  it('P30: chỉ ghi tên đường, không có số nhà -> 40', () => {
    const out = runRaw('đường Lê Lợi');
    expect(out).toMatchObject({ street: 'đường Lê Lợi', trust: 40 });
  });

  it('P20: thiếu đường -> 60, không lỗi phân tách ở mức luật', () => {
    const out = runRaw('Phường Cửa Nam, Hà Nội');
    expect(out).toMatchObject({ province: 'Hà Nội', ward: 'Phường Cửa Nam', trust: 60 });
    expect(out.splitError).toBeUndefined();
  });

  it('P23: phường không có trong tỉnh đã ghi -> ward-not-in-province 70', () => {
    const out = runRaw('Số 12 đường làng, Phường Hà Nam, Hà Nội');
    expect(out).toMatchObject({
      province: 'Hà Nội',
      ward: '',
      trust: 70,
      choicesLength: 126,
      splitError: 'ward-not-in-province',
    });
  });

  it('P27: phường cũ gõ sai dấu (an bìn), ghi tỉnh Bắc Ninh -> ward-not-in-province 30', () => {
    // "An Bình" là phường cũ ở Bắc Ninh, nhưng bảng ánh xạ chỉ nhận
    // tên cũ khớp CHÍNH XÁC sau chuẩn hóa; gõ sai dấu thì rơi về nhập
    // tay, không đoán mờ sang phường khác. Hà Nội không có phường An
    // Bình nên ca này phải ghi tỉnh Bắc Ninh (99 phường).
    const out = runRaw('phường an bìn, Bắc Ninh');
    expect(out).toMatchObject({
      province: 'Bắc Ninh',
      ward: '',
      trust: 30,
      choicesLength: 99,
      splitError: 'ward-not-in-province',
    });
  });

  it('P28: tỉnh chỉ khác dấu (Hà Nôi) -> khớp chính xác, không fuzzy', () => {
    const out = runRaw('Số 12 đường làng, Phường Cửa Nam, Hà Nôi');
    expect(out).toMatchObject({
      province: 'Hà Nội',
      ward: 'Phường Cửa Nam',
      trust: 100,
      fuzzy: false,
    });
  });

  it('P22: tỉnh gõ sai (Ha Noj) -> khớp mờ 100', () => {
    const out = runRaw('Số 12 đường làng, Phường Cửa Nam, Ha Noj');
    expect(out).toMatchObject({
      province: 'Hà Nội',
      ward: 'Phường Cửa Nam',
      trust: 100,
      fuzzy: true,
    });
  });

  it('X3: viết tắt "p. HK" một mình -> ward-not-found 0', () => {
    const out = runRaw('p. HK');
    expect(out).toMatchObject({
      province: '',
      ward: '',
      trust: 0,
      splitError: 'ward-not-found',
    });
  });

  it('X4: tên phường không ghi tỉnh, trùng nhiều tỉnh -> giữ nguyên làm đường, 40', () => {
    // "Trần Hưng Đạo" một mình không xác định được tỉnh nên ở mức
    // tách chuỗi vẫn giữ làm phần đường, không báo lỗi.
    const out = runRaw('Trần Hưng Đạo');
    expect(out).toMatchObject({
      province: '',
      ward: '',
      street: 'Trần Hưng Đạo',
      trust: 40,
    });
    expect(out.splitError).toBeUndefined();
  });

  it('X5: quận viết tắt + tỉnh, không ghi phường -> 70, gợi ý đủ phường của tỉnh', () => {
    const out = runRaw('số 12 phố hàng bè q. hoàn kiếm hà nội');
    expect(out).toMatchObject({
      province: 'Hà Nội',
      ward: '',
      street: 'số 12 phố hàng bè',
      trust: 70,
      choicesLength: 126,
    });
  });

  it('X2: phường trùng tên, ghi tỉnh cũ Hải Dương -> suy ra Hải Phòng, 60', () => {
    const out = runRaw('Phường Trần Hưng Đạo, Tỉnh Hải Dương');
    expect(out).toMatchObject({
      province: 'Hải Phòng',
      ward: 'Phường Trần Hưng Đạo',
      trust: 60,
      fuzzy: true,
    });
  });
});

describe('ma trận ca: viết tắt / không dấu phẩy / lỗi gõ', () => {
  it('P24: "p." không có khoảng trắng, không dấu phẩy -> 100', () => {
    const out = runRaw('số 12 phố hàng bè p.cửa nam hà nội');
    expect(out).toMatchObject({
      province: 'Hà Nội',
      ward: 'Phường Cửa Nam',
      street: 'số 12 phố hàng bè',
      trust: 100,
    });
  });

  it('X6: "phường" đầy đủ + tỉnh trần, không dấu phẩy -> 100', () => {
    const out = runRaw('số 12 phố hàng bè phường cửa nam hà nội');
    expect(out).toMatchObject({
      province: 'Hà Nội',
      ward: 'Phường Cửa Nam',
      street: 'số 12 phố hàng bè',
      trust: 100,
    });
  });

  it('P25: tên đường chứa "Hà Nội" (Xa lộ Hà Nội) phải giữ nguyên, không tách làm tỉnh', () => {
    const out = runRaw('số 12 đường xa lộ hà nội, phường cửa nam');
    expect(out).toMatchObject({
      province: 'Hà Nội',
      ward: 'Phường Cửa Nam',
      street: 'số 12 đường xa lộ hà nội',
      trust: 100,
    });
  });

  it('P21: thừa khoảng trắng và dấu phẩy -> 100', () => {
    const out = runRaw('  Số 12   đường làng  ,  Phường Cửa Nam ,  Hà Nội  ');
    expect(out).toMatchObject({
      province: 'Hà Nội',
      ward: 'Phường Cửa Nam',
      street: 'Số 12 đường làng',
      trust: 100,
    });
  });

  it('P26: đường tách thành nhiều đoạn phẩy -> 100, giữ đủ đường', () => {
    const out = runRaw('Số 12 đường làng, ngõ 34, Phường Cửa Nam, Hà Nội');
    expect(out).toMatchObject({
      province: 'Hà Nội',
      ward: 'Phường Cửa Nam',
      trust: 100,
    });
    expect(out.street).toContain('Số 12 đường làng');
    expect(out.street).toContain('ngõ 34');
  });
});

describe('ma trận ca: phường chỉ khác nhau ở dấu', () => {
  it('Y1: Xã Văn Lăng, Thái Nguyên -> Văn Lăng 60', () => {
    const out = runRaw('Xã Văn Lăng, Thái Nguyên');
    expect(out).toMatchObject({
      province: 'Thái Nguyên',
      ward: 'Xã Văn Lăng',
      trust: 60,
    });
  });

  it('Y2: Xã Văn Lang, Thái Nguyên -> Văn Lang 60 (không nhầm sang Văn Lăng)', () => {
    const out = runRaw('Xã Văn Lang, Thái Nguyên');
    expect(out).toMatchObject({
      province: 'Thái Nguyên',
      ward: 'Xã Văn Lang',
      trust: 60,
    });
  });

  it('Y3: Phường Đông Tiến, Thanh Hóa -> Đông Tiến 60', () => {
    const out = runRaw('Phường Đông Tiến, Thanh Hóa');
    expect(out).toMatchObject({
      province: 'Thanh Hóa',
      ward: 'Phường Đông Tiến',
      trust: 60,
    });
  });

  it('Y4: Xã Đồng Tiến, Thanh Hóa -> Đồng Tiến 60 (không nhầm sang Đông Tiến)', () => {
    const out = runRaw('Xã Đồng Tiến, Thanh Hóa');
    expect(out).toMatchObject({
      province: 'Thanh Hóa',
      ward: 'Xã Đồng Tiến',
      trust: 60,
    });
  });

  it('Y5: Xã Cẩm Giang, Hải Phòng -> Cẩm Giang 60', () => {
    const out = runRaw('Xã Cẩm Giang, Hải Phòng');
    expect(out).toMatchObject({
      province: 'Hải Phòng',
      ward: 'Xã Cẩm Giang',
      trust: 60,
    });
  });

  it('Y6: Xã Cẩm Giàng, Hải Phòng -> Cẩm Giàng 60 (không nhầm sang Cẩm Giang)', () => {
    const out = runRaw('Xã Cẩm Giàng, Hải Phòng');
    expect(out).toMatchObject({
      province: 'Hải Phòng',
      ward: 'Xã Cẩm Giàng',
      trust: 60,
    });
  });

  it('Y7: nhập không dấu, trùng hai phường (Văn Lăng / Văn Lang) -> mơ hồ, không đoán', () => {
    const out = runRaw('Xa Van Lang, Thai Nguyen');
    expect(out).toMatchObject({
      province: 'Thái Nguyên',
      ward: '',
      trust: 30,
      splitError: 'ambiguous-ward',
    });
  });

  it('Y8: Xã Văn Lang, không ghi tỉnh -> mơ hồ (phường này có ở 3 tỉnh)', () => {
    // "Xã Văn Lang" có ở Thái Nguyên, Lạng Sơn và Phú Thọ nên không
    // ghi tỉnh thì phải báo mơ hồ, không đoán. Khác Y2: ghi tỉnh Thái
    // Nguyên thì phân biệt được Văn Lang với Văn Lăng nhờ khớp giữ dấu.
    const out = runRaw('Xã Văn Lang');
    expect(out).toMatchObject({
      province: '',
      ward: '',
      trust: 0,
      splitError: 'ambiguous-ward',
    });
  });
});

describe('ma trận ca: mức dịch vụ + LLM mock', () => {
  it('S1: DH-1009 không dấu phẩy, chỉ bằng luật -> tự áp dụng Mão Điền 100', async () => {
    const { service, orders } = await buildService();
    const response = await service.suggest(CALLER, {
      orderId: 'DH-1001',
      raw: 'yên ngô phường an bình huyện thuận thành tỉnh bắc ninh',
    });
    expect(response.source).toBe('rules');
    expect(response.applied).toBe(true);
    expect(response.after.address).toEqual({
      province: 'Bắc Ninh',
      ward: 'Phường Mão Điền',
      street: 'yên ngô',
    });
    expect(response.after.trust).toBe(100);
    expect(orders.get('DH-1001')!.address.ward).toBe('Phường Mão Điền');
  });

  it('S2: phường cũ không ghi quận, chỉ bằng luật -> tự áp dụng Mão Điền 100', async () => {
    const { service } = await buildService();
    const response = await service.suggest(CALLER, {
      orderId: 'DH-1001',
      raw: 'Số 1 đường làng, Xã An Bình, Bắc Ninh',
    });
    expect(response.source).toBe('rules');
    expect(response.applied).toBe(true);
    expect(response.after.address.ward).toBe('Phường Mão Điền');
    expect(response.after.trust).toBe(100);
  });

  it('S3: phường cũ ghi tỉnh cũ Hải Dương, chỉ bằng luật -> tự áp dụng Xã Kẻ Sặt, Hải Phòng 100', async () => {
    const { service } = await buildService();
    const response = await service.suggest(CALLER, {
      orderId: 'DH-1001',
      raw: 'Số 1 đường làng, Thị trấn Kẻ Sặt, Tỉnh Hải Dương',
    });
    expect(response.source).toBe('rules');
    expect(response.applied).toBe(true);
    expect(response.after.address).toEqual({
      province: 'Hải Phòng',
      ward: 'Xã Kẻ Sặt',
      street: 'Số 1 đường làng',
    });
    expect(response.after.trust).toBe(100);
  });

  it('S4: LLM trả sai tỉnh thì bị cổng an toàn loại, dùng luật', async () => {
    const llm = buildLlmStub(() => ({
      province: 'Hải Phòng',
      ward: 'Phường Trí Quả',
      street: 'số 5 đường làng',
    }));
    const { service } = await buildService(llm);
    const response = await service.suggest(CALLER, {
      orderId: 'DH-1001',
      raw: 'số 5 đường làng, xã đình tổ, thị xã thuận thành',
    });
    expect(llm.parseAddress).toHaveBeenCalledTimes(1);
    expect(response.source).toBe('rules');
    expect(response.applied).toBe(false);
    expect(response.after.trust).toBe(40);
    expect(response.splitError?.code).toBe('ward-not-found');
  });

  it('S5: LLM bịa phường không có trong tỉnh ghi trong chuỗi thì bị loại, dùng luật', async () => {
    const llm = buildLlmStub(() => ({
      province: 'Hà Nội',
      ward: 'Phường Bãi Cháy',
      street: 'Số 12 ngõ 34 phố Hàng Bè',
    }));
    const { service } = await buildService(llm);
    const response = await service.suggest(CALLER, {
      orderId: 'DH-1001',
      raw: 'Số 12 ngõ 34 phố Hàng Bè, Hà Nội',
    });
    expect(llm.parseAddress).toHaveBeenCalled();
    expect(response.source).toBe('rules');
    expect(response.applied).toBe(false);
    expect(response.after.trust).toBe(70);
    expect(response.splitError?.code).toBe('incomplete-address');
    expect(response.choices!.wards).toHaveLength(126);
  });

  it('S6: LLM trả tỉnh rỗng nhưng phường chỉ có ở đúng 1 tỉnh thì chấp nhận, tự áp dụng', async () => {
    const llm = buildLlmStub(() => ({
      province: '',
      ward: 'Phường Cửa Nam',
      street: 'Số 1 phố Hàng Bè',
    }));
    const { service } = await buildService(llm);
    const response = await service.suggest(CALLER, {
      orderId: 'DH-1001',
      raw: 'Số 1 phố Hàng Bè, Hà Nội',
    });
    expect(response.source).toBe('llm');
    expect(response.applied).toBe(true);
    expect(response.after.address).toEqual({
      province: 'Hà Nội',
      ward: 'Phường Cửa Nam',
      street: 'Số 1 phố Hàng Bè',
    });
    expect(response.after.trust).toBe(100);
  });

  it('S7: LLM chỉ trả đường thì bị loại, dùng luật', async () => {
    const llm = buildLlmStub(() => ({
      province: 'Hà Nội',
      ward: '',
      street: 'Số 12 ngõ 34 phố Hàng Bè',
    }));
    const { service } = await buildService(llm);
    const response = await service.suggest(CALLER, {
      orderId: 'DH-1001',
      raw: 'Số 12 ngõ 34 phố Hàng Bè, Hà Nội',
    });
    expect(response.source).toBe('rules');
    expect(response.applied).toBe(false);
    expect(response.after.trust).toBe(70);
    expect(response.splitError?.code).toBe('incomplete-address');
  });

  it('S9: LLM trả phường cũ (Láng Thượng) -> ánh xạ ra Láng/Hà Nội, tự áp dụng', async () => {
    // Chuỗi thô không ghi phường (luật chỉ được 70) nên LLM được gọi;
    // LLM trả tên cũ Láng Thượng, cổng đối chiếu vẫn nhận vì tỉnh LLM
    // khớp tỉnh ghi trong chuỗi, rồi suggestFromParts ánh xạ cũ -> mới.
    const llm = buildLlmStub(() => ({
      province: 'Hà Nội',
      ward: 'Phường Láng Thượng',
      street: 'Số 1 ngõ 34',
    }));
    const { service } = await buildService(llm);
    const response = await service.suggest(CALLER, {
      orderId: 'DH-1001',
      raw: 'Số 1 ngõ 34, Hà Nội',
    });
    expect(response.source).toBe('llm');
    expect(response.applied).toBe(true);
    expect(response.after.address).toEqual({
      province: 'Hà Nội',
      ward: 'Phường Láng',
      street: 'Số 1 ngõ 34',
    });
    expect(response.after.trust).toBe(100);
  });
});
