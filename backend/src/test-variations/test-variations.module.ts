import { forwardRef, Module } from '@nestjs/common';
import { TestVariationsService } from './test-variations.service';
import { BaselineTransferService } from './baseline-transfer.service';
import { TestVariationsController } from './test-variations.controller';
import { TestRunsModule } from '../test-runs/test-runs.module';
import { BuildsModule } from '../builds/builds.module';
import { StaticModule } from '../static/static.module';
import { UiTreeModule } from '../ui-tree/ui-tree.module';

@Module({
  imports: [forwardRef(() => TestRunsModule), forwardRef(() => BuildsModule), StaticModule, UiTreeModule],
  providers: [TestVariationsService, BaselineTransferService],
  controllers: [TestVariationsController],
  exports: [TestVariationsService],
})
export class TestVariationsModule {}
