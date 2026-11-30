import { ApiProperty, PartialType, PickType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsDateString,
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { ClaimCategory, ClaimStatus } from '../generated/prisma/enums';
import type { ClaimAction } from './claim-policy';

export class CreateClaimDto {
  /** @example "Train to the Bangalore client workshop" */
  @IsString()
  @MinLength(3)
  @MaxLength(120)
  title!: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  description?: string;

  @ApiProperty({ enum: ClaimCategory })
  @IsEnum(ClaimCategory)
  category!: ClaimCategory;

  /** Amount in minor units (cents). @example 4250 */
  @IsInt()
  @Min(1)
  @Max(10_000_000)
  amountCents!: number;

  /** ISO 4217 currency code. @example "USD" */
  @IsOptional()
  @Matches(/^[A-Z]{3}$/)
  currency?: string;

  /** The day the expense happened (YYYY-MM-DD), not in the future. @example "2026-11-20" */
  @IsDateString({ strict: true })
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  expenseDate!: string;
}

/** Edit a draft or rejected claim. `version` is the one you read (optimistic concurrency). */
export class UpdateClaimDto extends PartialType(CreateClaimDto) {
  @IsInt()
  @Min(1)
  version!: number;
}

export class TransitionDto {
  @IsInt()
  @Min(1)
  version!: number;

  /** Required when rejecting: tells the employee what to fix. */
  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}

export class DeleteClaimDto extends PickType(TransitionDto, ['version']) {}

export const SCOPES = ['mine', 'team', 'all'] as const;
export type Scope = (typeof SCOPES)[number];

export class ListClaimsQuery {
  /** mine: your claims; team: your direct reports' (managers); all: everyone's (finance, admin). */
  @IsOptional()
  @IsIn(SCOPES)
  scope: Scope = 'mine';

  @ApiProperty({ enum: ClaimStatus, required: false })
  @IsOptional()
  @IsEnum(ClaimStatus)
  status?: ClaimStatus;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize = 20;
}

export class PersonView {
  id!: string;
  name!: string;
}

export class ClaimView {
  id!: string;
  title!: string;
  description!: string;
  @ApiProperty({ enum: ClaimCategory })
  category!: ClaimCategory;
  amountCents!: number;
  currency!: string;
  /** YYYY-MM-DD */
  expenseDate!: string;
  @ApiProperty({ enum: ClaimStatus })
  status!: ClaimStatus;
  version!: number;
  owner!: PersonView;
  createdAt!: string;
  updatedAt!: string;
  /** What the current user can do now. */
  @ApiProperty({ enum: ['submit', 'approve', 'reject', 'pay'], isArray: true })
  actions!: ClaimAction[];
  canEdit!: boolean;
  canDelete!: boolean;
}

export class ClaimPage {
  items!: ClaimView[];
  total!: number;
  page!: number;
  pageSize!: number;
}

export class ClaimEventView {
  id!: string;
  at!: string;
  actor!: PersonView;
  @ApiProperty({ enum: ClaimStatus, nullable: true })
  fromStatus!: ClaimStatus | null;
  @ApiProperty({ enum: ClaimStatus })
  toStatus!: ClaimStatus;
  note!: string;
}
