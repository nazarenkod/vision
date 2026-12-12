import { Controller, Get, Param, ParseUUIDPipe, Query, UseGuards, BadRequestException } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiQuery, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { User } from '@prisma/client';
import { MixedGuard } from '../auth/guards/mixed.guard';
import { NoProjectData, ProjectFrom, inParam } from '../projects/project-access';
import { CurrentUser } from '../shared/current-user.decorator';
import { DebugService } from './debug.service';
import { TreeQuery } from './tree-view';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function treeQuery(nodes?: string, full?: string): TreeQuery {
  return {
    // names are separated by new lines: a selector or a text may hold commas
    nodes: nodes ? nodes.split('\n').filter((name) => name.trim()) : undefined,
    full: full === '1' || full === 'true',
  };
}

/**
 * Read-only routes for debugging a check through the CLI's MCP server (084).
 * Signed in or with an API key, like the comparison's own reads (REQ-084-15);
 * only GET: nothing here approves, rejects or changes anything (REQ-084-17).
 */
@ApiTags('debug')
@Controller('debug')
@ApiBearerAuth()
@ApiSecurity('api_key')
@UseGuards(MixedGuard)
export class DebugController {
  constructor(private readonly debug: DebugService) {}

  @NoProjectData()
  @Get('find')
  @ApiOkResponse({ description: "Checks by part of the name in the person's projects, first 50 (REQ-084-11)" })
  @ApiQuery({ name: 'name', required: true })
  find(
    @CurrentUser() user: User,
    @Query('name') name: string,
    @Query('device') device?: string,
    @Query('os') os?: string,
    @Query('branch') branch?: string,
    @Query('tags') tags?: string,
    @Query('project') project?: string
  ) {
    if (!name?.trim()) throw new BadRequestException('Give a part of the check name');
    return this.debug.find({ name, device, os, branch, tags, project }, user);
  }

  @ProjectFrom(inParam('id', 'testRun'))
  @Get('runs/:id')
  @ApiOkResponse({ description: 'What came to the comparison and what Vision made of it (REQ-084-01, 02)' })
  run(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.debug.run(id);
  }

  @ProjectFrom(inParam('id', 'testRun'))
  @Get('runs/:id/tree')
  @ApiOkResponse({ description: "The run's or its baseline's UI tree: changes by default, named nodes, or all" })
  @ApiQuery({ name: 'side', required: false, enum: ['current', 'baseline'] })
  runTree(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Query('side') side?: string,
    @Query('nodes') nodes?: string,
    @Query('full') full?: string
  ) {
    if (side && side !== 'current' && side !== 'baseline') throw new BadRequestException('side is current or baseline');
    return this.debug.runTree(id, side === 'baseline' ? 'baseline' : 'current', treeQuery(nodes, full));
  }

  @ProjectFrom(inParam('id', 'variation'))
  @Get('variations/:id/baseline')
  @ApiOkResponse({ description: 'What the baseline holds now (REQ-084-06, 07)' })
  baseline(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.debug.baseline(id);
  }

  @ProjectFrom(inParam('id', 'variation'))
  @Get('variations/:id/history')
  @ApiOkResponse({ description: 'The baseline history newest first, undone approvals included (REQ-084-08, 10)' })
  history(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.debug.history(id);
  }

  @ProjectFrom(inParam('id', 'variation'))
  @Get('variations/:id/baselines/:baselineId/tree')
  @ApiOkResponse({ description: "One version's UI tree: changes from another version by default (REQ-084-09)" })
  versionTree(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Param('baselineId', new ParseUUIDPipe()) baselineId: string,
    @Query('against') against?: string,
    @Query('nodes') nodes?: string,
    @Query('full') full?: string
  ) {
    if (against && !UUID.test(against)) throw new BadRequestException('against is a version id');
    return this.debug.versionTree(id, baselineId, against, treeQuery(nodes, full));
  }
}
