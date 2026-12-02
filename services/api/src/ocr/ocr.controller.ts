// SPDX-License-Identifier: Apache-2.0
import {
  BadRequestException,
  Controller,
  Post,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { OCR_ROLES } from '../auth/permissions';
import { Roles } from '../auth/roles.decorator';
import { OcrService } from './ocr.service';
import type { OcrResult } from './ocr.types';

const MAX_FILE_SIZE = 10 * 1024 * 1024;

@Controller('ocr')
export class OcrController {
  constructor(private readonly ocr: OcrService) {}

  @Post()
  @Roles(...OCR_ROLES)
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: MAX_FILE_SIZE } }),
  )
  scan(
    @UploadedFile() file: Express.Multer.File | undefined,
  ): Promise<OcrResult> {
    if (!file) {
      throw new BadRequestException('Thiếu file OCR (field "file").');
    }
    return this.ocr.scan(file.buffer, file.mimetype, file.originalname);
  }
}
