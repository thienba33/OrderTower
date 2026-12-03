// SPDX-License-Identifier: Apache-2.0
import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { AuthenticatedRequest } from '../auth/auth.types';
import { RolesGuard } from '../auth/roles.guard';
import { InventoryController } from './inventory.controller';
import type { InventoryService } from './inventory.service';

// Vai trên endpoint tạo sản phẩm kiểm tra qua RolesGuard: vai ghi ở mức
// handler (quản lý, quản trị viên) thắng vai đọc ở mức controller, nên
// nhân viên kho, Điều phối viên và CSKH xem được màn kho vẫn bị chặn 403.
describe('InventoryController.create vai trò', () => {
  const guard = new RolesGuard(new Reflector());
  const controller = new InventoryController(
    {} as unknown as InventoryService,
  );

  function contextFor(
    user: AuthenticatedRequest['user'],
  ): ExecutionContext {
    return {
      getHandler: () => InventoryController.prototype.create,
      getClass: () => InventoryController,
      switchToHttp: () => ({
        getRequest: () => ({ user }),
      }),
    } as unknown as ExecutionContext;
  }

  it.each([
    ['Quản trị viên', 'demo.admin'],
    ['Quản lý', 'demo.manager'],
  ])('cho qua vai %s', (role, username) => {
    expect(
      guard.canActivate(
        contextFor({ userId: 'u1', username, roles: [role] }),
      ),
    ).toBe(true);
  });

  it.each([
    ['Nhân viên kho', 'demo.warehouse-staff'],
    ['Điều phối viên', 'demo.dispatcher'],
    ['Nhân viên CSKH', 'demo.customer-service'],
  ])('chặn 403 vai %s', (role, username) => {
    expect(() =>
      guard.canActivate(
        contextFor({ userId: 'u1', username, roles: [role] }),
      ),
    ).toThrow(ForbiddenException);
  });

  it('chuyển body tạo sản phẩm sang service và trả đúng item', async () => {
    const created = {
      sku: 'NM-99',
      name: 'Nước mắm 99 độ 500ml',
      unit: 'chai',
      unitPrice: 99000,
      stock: 10,
      reserved: 0,
    };
    const service = {
      create: jest.fn().mockResolvedValue(created),
    };
    const createController = new InventoryController(
      service as unknown as InventoryService,
    );
    const caller = {
      userId: 'u1',
      username: 'demo.warehouse-staff',
      roles: ['Nhân viên kho'],
    };
    const input = {
      sku: 'NM-99',
      name: 'Nước mắm 99 độ 500ml',
      unit: 'chai',
      unitPrice: 99000,
      stock: 10,
    };
    await expect(
      createController.create(input, { user: caller } as unknown as AuthenticatedRequest),
    ).resolves.toEqual(created);
    expect(service.create).toHaveBeenCalledWith(input, caller);
  });
});

// Vai trên endpoint sửa đơn giá kiểm tra qua RolesGuard giống endpoint tạo
// sản phẩm: cùng 2 vai ghi được qua, nhân viên kho, Điều phối viên và CSKH
// bị chặn 403.
describe('InventoryController.updatePrice vai trò', () => {
  const guard = new RolesGuard(new Reflector());
  const controller = new InventoryController(
    {} as unknown as InventoryService,
  );

  function contextFor(
    user: AuthenticatedRequest['user'],
  ): ExecutionContext {
    return {
      getHandler: () => InventoryController.prototype.updatePrice,
      getClass: () => InventoryController,
      switchToHttp: () => ({
        getRequest: () => ({ user }),
      }),
    } as unknown as ExecutionContext;
  }

  it.each([
    ['Quản trị viên', 'demo.admin'],
    ['Quản lý', 'demo.manager'],
  ])('cho qua vai %s', (role, username) => {
    expect(
      guard.canActivate(
        contextFor({ userId: 'u1', username, roles: [role] }),
      ),
    ).toBe(true);
  });

  it.each([
    ['Nhân viên kho', 'demo.warehouse-staff'],
    ['Điều phối viên', 'demo.dispatcher'],
    ['Nhân viên CSKH', 'demo.customer-service'],
  ])('chặn 403 vai %s', (role, username) => {
    expect(() =>
      guard.canActivate(
        contextFor({ userId: 'u1', username, roles: [role] }),
      ),
    ).toThrow(ForbiddenException);
  });

  it('chuyển sku và body sửa giá sang service và trả đúng item', async () => {
    const updated = {
      sku: 'NM-25',
      name: 'Nước mắm 25 độ 500ml',
      unit: 'chai',
      unitPrice: 100000,
      stock: 496,
      reserved: 0,
    };
    const service = {
      updatePrice: jest.fn().mockResolvedValue(updated),
    };
    const updateController = new InventoryController(
      service as unknown as InventoryService,
    );
    const caller = {
      userId: 'u1',
      username: 'demo.warehouse-staff',
      roles: ['Nhân viên kho'],
    };
    await expect(
      updateController.updatePrice(
        'NM-25',
        { unitPrice: 100000 },
        { user: caller } as unknown as AuthenticatedRequest,
      ),
    ).resolves.toEqual(updated);
    expect(service.updatePrice).toHaveBeenCalledWith(
      'NM-25',
      { unitPrice: 100000 },
      caller,
    );
  });
});
