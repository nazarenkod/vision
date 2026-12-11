import { GUARDS_METADATA } from '@nestjs/common/constants';
import { Role } from '@prisma/client';
import { TestVariationsController } from './test-variations.controller';

describe('baseline transfer routes', () => {
  it('lets only admins and editors transfer', () => {
    const transfer = TestVariationsController.prototype.transfer;
    expect(Reflect.getMetadata('roles', transfer)).toEqual([Role.admin, Role.editor]);
    // signed in and the role checked
    expect(Reflect.getMetadata(GUARDS_METADATA, transfer)).toHaveLength(2);
  });

  it('shows branches and the preview to anyone signed in who reaches the project', () => {
    for (const handler of ['transferBranches', 'transferPreview'] as const) {
      expect(Reflect.getMetadata('roles', TestVariationsController.prototype[handler])).toBeUndefined();
      expect(Reflect.getMetadata(GUARDS_METADATA, TestVariationsController.prototype[handler])).toHaveLength(1);
    }
  });
});
