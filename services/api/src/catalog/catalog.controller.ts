// SPDX-License-Identifier: Apache-2.0
import { Controller, Get } from '@nestjs/common';
import { BI_READ_ROLES } from '../auth/permissions';
import { Roles } from '../auth/roles.decorator';
import { CatalogService } from './catalog.service';
import type { CatalogTable, QualityReport } from './catalog.types';

@Controller('catalog')
@Roles(...BI_READ_ROLES)
export class CatalogController {
  constructor(private readonly catalog: CatalogService) {}

  @Get('tables')
  tables(): Promise<CatalogTable[]> {
    return this.catalog.tables();
  }

  @Get('quality')
  quality(): Promise<QualityReport> {
    return this.catalog.quality();
  }
}
