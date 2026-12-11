import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsIn, IsNotEmpty, IsOptional, IsString, IsUUID, ValidateNested } from 'class-validator';

/** The page sends the chosen screens in parts of 25, so a part is never longer than this. */
export const MAX_TRANSFER_ITEMS = 100;

export class TransferPreviewParams {
  @IsUUID()
  projectId: string;
  @IsNotEmpty()
  @IsString()
  fromBranch: string;
  @IsNotEmpty()
  @IsString()
  toBranch: string;
}

export class TransferItemDto {
  @ApiProperty()
  @IsUUID()
  readonly sourceVariationId: string;

  // as the preview gave it: a screen that changed since is not written (REQ-083-21)
  @ApiProperty()
  @IsString()
  readonly fingerprint: string;

  // a conflict moves only with "take the source" (REQ-083-17)
  @ApiPropertyOptional({ enum: ['source'] })
  @IsOptional()
  @IsIn(['source'])
  readonly decision?: 'source';
}

export class TransferDto {
  @ApiProperty()
  @IsUUID()
  readonly projectId: string;

  @ApiProperty()
  @IsNotEmpty()
  @IsString()
  readonly fromBranch: string;

  @ApiProperty()
  @IsNotEmpty()
  @IsString()
  readonly toBranch: string;

  @ApiProperty({ type: TransferItemDto, isArray: true })
  @IsArray()
  @ArrayMaxSize(MAX_TRANSFER_ITEMS)
  @Type(() => TransferItemDto)
  @ValidateNested({ each: true })
  readonly items: TransferItemDto[];
}
