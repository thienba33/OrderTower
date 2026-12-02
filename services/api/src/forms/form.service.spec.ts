// SPDX-License-Identifier: Apache-2.0
import { AuditService } from '../audit/audit.service';
import type { Caller } from '../auth/auth.types';
import { FormService } from './form.service';
import { InMemoryFormStore } from './form.store';
import type { CreateFormInput } from './form.types';

const CALLER: Caller = {
  userId: 'u1',
  username: 'demo.manager',
  roles: ['Quản lý'],
  tenantId: 'default',
};

const INPUT: CreateFormInput = {
  name: 'Đề nghị thanh toán',
  description: 'Form demo',
  fields: [
    { id: 'amount', label: 'Số tiền', type: 'number', required: true },
    { id: 'note', label: 'Ghi chú', type: 'textarea', required: false },
    {
      id: 'department',
      label: 'Bộ phận',
      type: 'select',
      required: true,
      options: ['Kho', 'CSKH'],
    },
  ],
};

function build(): { service: FormService; store: InMemoryFormStore } {
  const store = new InMemoryFormStore();
  return {
    store,
    service: new FormService(store, new AuditService()),
  };
}

describe('FormService', () => {
  it('tạo form draft, publish và gửi submission hợp lệ', async () => {
    const { service } = build();
    const form = await service.create(INPUT, CALLER);
    expect(form.id).toMatch(/^FORM-/);
    expect(form.status).toBe('draft');
    expect(form.version).toBe(1);

    const published = await service.publish(form.id, CALLER);
    expect(published.status).toBe('published');

    const submission = await service.submit(
      form.id,
      { amount: 1500000, note: 'tạm ứng', department: 'Kho' },
      CALLER,
    );
    expect(submission.formVersion).toBe(1);
    expect(submission.data.amount).toBe(1500000);

    const list = await service.listSubmissions(form.id);
    expect(list).toHaveLength(1);
  });

  it('cập nhật form tăng version và quay về draft', async () => {
    const { service } = build();
    const form = await service.create(INPUT, CALLER);
    await service.publish(form.id, CALLER);
    const updated = await service.update(
      form.id,
      { ...INPUT, name: 'Đề nghị thanh toán (v2)' },
      CALLER,
    );
    expect(updated.version).toBe(2);
    expect(updated.status).toBe('draft');
  });

  it('từ chối field thiếu, select sai và submit form chưa publish', async () => {
    const { service } = build();
    const form = await service.create(INPUT, CALLER);
    await expect(
      service.submit(form.id, { amount: 1, department: 'Kho' }, CALLER),
    ).rejects.toThrow('chưa publish');

    await service.publish(form.id, CALLER);
    await expect(service.submit(form.id, {}, CALLER)).rejects.toThrow(
      'Thiếu field bắt buộc',
    );
    await expect(
      service.submit(
        form.id,
        { amount: 1, department: 'Không tồn tại' },
        CALLER,
      ),
    ).rejects.toThrow('options');
    await expect(
      service.submit(
        form.id,
        { amount: 'mot', department: 'Kho' },
        CALLER,
      ),
    ).rejects.toThrow('phải là số');
  });

  it('từ chối form không field hoặc field trùng mã', async () => {
    const { service } = build();
    await expect(
      service.create({ name: 'Rỗng', fields: [] }, CALLER),
    ).rejects.toThrow('ít nhất một field');
    await expect(
      service.create(
        {
          name: 'Trùng',
          fields: [
            { id: 'a', label: 'A', type: 'text', required: false },
            { id: 'a', label: 'B', type: 'text', required: false },
          ],
        },
        CALLER,
      ),
    ).rejects.toThrow('duy nhất');
  });
});
