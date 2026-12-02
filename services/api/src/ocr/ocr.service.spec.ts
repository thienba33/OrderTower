// SPDX-License-Identifier: Apache-2.0
import {
  BadRequestException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { OcrService } from './ocr.service';

describe('OcrService', () => {
  const service = new OcrService();
  const previous = process.env.OCR_ENABLED;

  afterEach(() => {
    if (previous === undefined) {
      delete process.env.OCR_ENABLED;
    } else {
      process.env.OCR_ENABLED = previous;
    }
  });

  it('từ chối file rỗng, quá lớn hoặc sai MIME', async () => {
    await expect(service.scan(Buffer.alloc(0), 'image/png', 'a.png')).rejects.toThrow(
      BadRequestException,
    );
    await expect(
      service.scan(Buffer.alloc(11 * 1024 * 1024), 'image/png', 'a.png'),
    ).rejects.toThrow('10MB');
    await expect(
      service.scan(Buffer.from('x'), 'application/zip', 'a.zip'),
    ).rejects.toThrow('JPEG/PNG/WebP');
  });

  it('trả 503 khi OCR bị tắt', async () => {
    process.env.OCR_ENABLED = 'false';
    await expect(
      service.scan(Buffer.from('x'), 'image/png', 'a.png'),
    ).rejects.toThrow(ServiceUnavailableException);
  });
});
