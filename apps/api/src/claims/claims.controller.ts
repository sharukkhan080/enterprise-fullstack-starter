import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { AuthUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators';
import {
  ClaimEventView,
  ClaimPage,
  ClaimView,
  CreateClaimDto,
  DeleteClaimDto,
  ListClaimsQuery,
  TransitionDto,
  UpdateClaimDto,
} from './claims.dto';
import { ClaimsService } from './claims.service';

const uuid = new ParseUUIDPipe({ version: '4' });

/**
 * Expense claims. Who may do what is decided by claim-policy.ts; a claim the
 * caller may not see answers 404, an action they may not take answers 403, and
 * an action the claim's status or version does not allow answers 409.
 */
@ApiTags('claims')
@Controller('claims')
export class ClaimsController {
  constructor(private readonly claims: ClaimsService) {}

  @Get()
  list(@CurrentUser() user: AuthUser, @Query() query: ListClaimsQuery): Promise<ClaimPage> {
    return this.claims.list(user, query);
  }

  /** Creates a draft claim owned by the caller. */
  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateClaimDto): Promise<ClaimView> {
    return this.claims.create(user, dto);
  }

  @Get(':id')
  get(@CurrentUser() user: AuthUser, @Param('id', uuid) id: string): Promise<ClaimView> {
    return this.claims.get(user, id);
  }

  /** Edits a draft or rejected claim (owner only). */
  @Patch(':id')
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', uuid) id: string,
    @Body() dto: UpdateClaimDto,
  ): Promise<ClaimView> {
    return this.claims.update(user, id, dto);
  }

  /** Deletes a draft (owner only). */
  @Delete(':id')
  @HttpCode(204)
  remove(
    @CurrentUser() user: AuthUser,
    @Param('id', uuid) id: string,
    @Body() dto: DeleteClaimDto,
  ): Promise<void> {
    return this.claims.remove(user, id, dto.version);
  }

  /** Owner sends a draft (or a rejected claim, after fixing it) for approval. */
  @Post(':id/submit')
  @HttpCode(200)
  submit(@CurrentUser() user: AuthUser, @Param('id', uuid) id: string, @Body() dto: TransitionDto) {
    return this.claims.transition(user, id, 'submit', dto);
  }

  /** The owner's manager approves a submitted claim. */
  @Post(':id/approve')
  @HttpCode(200)
  approve(
    @CurrentUser() user: AuthUser,
    @Param('id', uuid) id: string,
    @Body() dto: TransitionDto,
  ) {
    return this.claims.transition(user, id, 'approve', dto);
  }

  /** The owner's manager rejects a submitted claim; a note is required. */
  @Post(':id/reject')
  @HttpCode(200)
  reject(@CurrentUser() user: AuthUser, @Param('id', uuid) id: string, @Body() dto: TransitionDto) {
    return this.claims.transition(user, id, 'reject', dto);
  }

  /** Finance marks an approved claim as paid. */
  @Post(':id/pay')
  @HttpCode(200)
  pay(@CurrentUser() user: AuthUser, @Param('id', uuid) id: string, @Body() dto: TransitionDto) {
    return this.claims.transition(user, id, 'pay', dto);
  }

  /** The claim's audit trail, oldest first. */
  @Get(':id/events')
  events(@CurrentUser() user: AuthUser, @Param('id', uuid) id: string): Promise<ClaimEventView[]> {
    return this.claims.events(user, id);
  }
}
