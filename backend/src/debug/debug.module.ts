import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { UiTreeModule } from '../ui-tree/ui-tree.module';
import { DebugController } from './debug.controller';
import { DebugService } from './debug.service';

@Module({
  // the mixed guard: signed in or with the API key the CLI sends
  imports: [AuthModule, UiTreeModule],
  providers: [DebugService],
  controllers: [DebugController],
})
export class DebugModule {}
