// SPDX-License-Identifier: Apache-2.0
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import {
  BadRequestException,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { OcrResult } from './ocr.types';

const execFileAsync = promisify(execFile);
const MAX_BYTES = 10 * 1024 * 1024;
const IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const PDF_MIME = 'application/pdf';

@Injectable()
export class OcrService {
  private readonly logger = new Logger(OcrService.name);

  async scan(
    buffer: Buffer,
    mime: string,
    originalName: string,
  ): Promise<OcrResult> {
    if (process.env.OCR_ENABLED === 'false') {
      throw new ServiceUnavailableException('OCR đang tắt (OCR_ENABLED=false).');
    }
    if (!buffer || buffer.length === 0) {
      throw new BadRequestException('File rỗng.');
    }
    if (buffer.length > MAX_BYTES) {
      throw new BadRequestException('File OCR tối đa 10MB.');
    }
    if (!IMAGE_MIMES.has(mime) && mime !== PDF_MIME) {
      throw new BadRequestException(
        'OCR chỉ nhận JPEG/PNG/WebP hoặc PDF.',
      );
    }

    const started = Date.now();
    const dir = await mkdtemp(join(tmpdir(), 'ordertower-ocr-'));
    try {
      const input = join(dir, 'input');
      await writeFile(input, buffer);
      const images =
        mime === PDF_MIME
          ? await this.pdfToImages(input, dir)
          : [{ path: input, cleanup: false }];
      const texts: string[] = [];
      let language = '';
      for (const image of images) {
        const result = await this.tesseract(image.path);
        texts.push(result.text);
        language = result.language;
      }
      return {
        text: texts.join('\n\n').trim(),
        language,
        pages: images.length,
        durationMs: Date.now() - started,
      };
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }

  private async pdfToImages(
    input: string,
    dir: string,
  ): Promise<Array<{ path: string; cleanup: boolean }>> {
    const prefix = join(dir, 'page');
    try {
      await execFileAsync(
        'pdftoppm',
        ['-f', '1', '-l', '3', '-r', '200', '-png', input, prefix],
        { timeout: 30000, maxBuffer: 10 * 1024 * 1024 },
      );
    } catch (error) {
      this.logger.warn(
        `Không chuyển được PDF sang ảnh: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      throw new ServiceUnavailableException(
        'Thiếu pdftoppm/poppler để OCR PDF.',
      );
    }
    const files = [1, 2, 3]
      .map((page) => `${prefix}-${page}.png`)
      .filter((path) => path.length > 0);
    const existing: Array<{ path: string; cleanup: boolean }> = [];
    for (const path of files) {
      try {
        await readFile(path);
        existing.push({ path, cleanup: true });
      } catch {
        // Trang không tồn tại (PDF ít trang) — bỏ qua.
      }
    }
    if (existing.length === 0) {
      throw new ServiceUnavailableException(
        'Không đọc được trang PDF nào để OCR.',
      );
    }
    return existing;
  }

  private async tesseract(
    path: string,
  ): Promise<{ text: string; language: string }> {
    const configured = (process.env.OCR_LANGUAGES ?? 'vie+eng').trim();
    const candidates = [configured, 'eng'].filter(
      (value, index, all) => value !== '' && all.indexOf(value) === index,
    );
    let lastError: unknown;
    for (const language of candidates) {
      try {
        const { stdout } = await execFileAsync(
          'tesseract',
          [path, 'stdout', '-l', language, '--psm', '6'],
          { timeout: 30000, maxBuffer: 10 * 1024 * 1024 },
        );
        return { text: stdout, language };
      } catch (error) {
        lastError = error;
      }
    }
    this.logger.warn(
      `OCR thất bại: ${
        lastError instanceof Error ? lastError.message : String(lastError)
      }`,
    );
    throw new ServiceUnavailableException(
      'Không chạy được tesseract; kiểm tra OCR_LANGUAGES và gói tesseract-ocr.',
    );
  }
}
