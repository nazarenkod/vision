import { GUARDS_METADATA, METHOD_METADATA } from '@nestjs/common/constants';
import { RequestMethod } from '@nestjs/common';
import { MixedGuard } from '../auth/guards/mixed.guard';
import { DebugController } from './debug.controller';

const handlers = Object.getOwnPropertyNames(DebugController.prototype)
  .filter((name) => name !== 'constructor')
  .map((name) => ({ name, handler: DebugController.prototype[name as keyof DebugController] }))
  .filter(({ handler }) => Reflect.getMetadata(METHOD_METADATA, handler) !== undefined);

describe('DebugController', () => {
  // REQ-084-17: debugging must never be able to change a baseline
  it('has only routes that read', () => {
    expect(handlers.length).toBeGreaterThanOrEqual(6);
    for (const { name, handler } of handlers) {
      expect([name, Reflect.getMetadata(METHOD_METADATA, handler)]).toEqual([name, RequestMethod.GET]);
    }
  });

  // REQ-084-15: the CLI and MCP have an API key, not a sign-in
  it('lets in with a sign-in or an API key', () => {
    expect(Reflect.getMetadata(GUARDS_METADATA, DebugController)).toEqual([MixedGuard]);
  });

  it('reads tree names one per line, so selectors may hold commas', async () => {
    const debug: any = { runTree: jest.fn() };
    await new DebugController(debug).runTree('run-1', 'baseline', 'text:/a, b/\nid:title', '1');
    expect(debug.runTree).toHaveBeenCalledWith('run-1', 'baseline', { nodes: ['text:/a, b/', 'id:title'], full: true });
  });
});
