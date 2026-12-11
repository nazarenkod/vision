import { Body, Controller, ParseUUIDPipe, Get, Post, UseGuards, Param, Query, Delete } from '@nestjs/common';
import { ApiTags, ApiParam, ApiBearerAuth, ApiQuery, ApiOkResponse } from '@nestjs/swagger';
import { TestVariationsService } from './test-variations.service';
import { Role, User } from '@prisma/client';
import { JwtAuthGuard } from '../auth/guards/auth.guard';
import { PrismaService } from '../prisma/prisma.service';
import { RoleGuard } from '../auth/guards/role.guard';
import { Roles } from '../shared/roles.decorator';
import { TransferDto, TransferPreviewParams } from './dto/baseline-transfer.dto';
import { BaselineTransferService } from './baseline-transfer.service';
import { CurrentUser } from '../shared/current-user.decorator';
import { BaseTestVariationDto } from './dto/base-test-variation.dto';
import { TestVariationDto } from './dto/test-variation.dto';
import { ProjectFrom, inBody, inParam, inQuery } from '../projects/project-access';

@ApiTags('test-variations')
@Controller('test-variations')
export class TestVariationsController {
  constructor(
    private testVariations: TestVariationsService,
    private baselineTransfer: BaselineTransferService,
    private prismaService: PrismaService
  ) {}

  @ProjectFrom(inQuery('projectId', 'project'))
  @Get()
  @ApiQuery({ name: 'projectId', required: true })
  @ApiOkResponse({ type: BaseTestVariationDto, isArray: true })
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  getList(@Query('projectId', new ParseUUIDPipe()) projectId: string): Promise<BaseTestVariationDto[]> {
    return this.prismaService.testVariation.findMany({
      where: { projectId },
    });
  }

  @ProjectFrom(inParam('id', 'variation'))
  @Get('details/:id')
  @ApiParam({ name: 'id', required: true })
  @ApiOkResponse({ type: TestVariationDto })
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  getDetails(@Param('id', new ParseUUIDPipe()) id: string): Promise<TestVariationDto> {
    return this.testVariations.getDetails(id);
  }

  @ProjectFrom(inParam('id', 'variation'))
  @Get(':id/baselines/:baselineId/ui-tree')
  @ApiOkResponse({ description: "One version's UI tree in the baseline history, node by node, or null (081)" })
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  getBaselineUiTree(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Param('baselineId', new ParseUUIDPipe()) baselineId: string
  ) {
    return this.testVariations.getBaselineUiTree(id, baselineId);
  }

  @ProjectFrom(inQuery('projectId', 'project'))
  @Get('transfer/branches')
  @ApiQuery({ name: 'projectId', required: true })
  @ApiOkResponse({ description: 'Branches to transfer baselines from and into (083)' })
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  transferBranches(@Query('projectId', new ParseUUIDPipe()) projectId: string) {
    return this.baselineTransfer.branches(projectId);
  }

  @ProjectFrom(inQuery('projectId', 'project'))
  @Get('transfer/preview')
  @ApiQuery({ name: 'projectId', required: true })
  @ApiQuery({ name: 'fromBranch', required: true })
  @ApiQuery({ name: 'toBranch', required: true })
  @ApiOkResponse({ description: 'Screens of the source branch and what a transfer would do to each (083)' })
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  transferPreview(@Query() params: TransferPreviewParams) {
    return this.baselineTransfer.preview(params.projectId, params.fromBranch, params.toBranch);
  }

  @ProjectFrom(inBody('projectId', 'project'))
  @Post('transfer')
  @ApiOkResponse({ description: 'Screens transferred, skipped as conflicts and failed (083)' })
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RoleGuard)
  @Roles(Role.admin, Role.editor)
  transfer(@CurrentUser() user: User, @Body() dto: TransferDto) {
    return this.baselineTransfer.transfer(dto.projectId, user?.id, dto);
  }

  @ProjectFrom(inParam('id', 'variation'))
  @Delete(':id')
  @ApiParam({ name: 'id', required: true })
  @ApiOkResponse({ type: BaseTestVariationDto })
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RoleGuard)
  @Roles(Role.admin, Role.editor)
  delete(@Param('id', new ParseUUIDPipe()) id: string): Promise<BaseTestVariationDto> {
    return this.testVariations.delete(id);
  }
}
