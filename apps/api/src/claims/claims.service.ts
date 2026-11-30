import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import type { AuthUser } from '../auth/auth.types';
import type { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import {
  availableActions,
  canDelete,
  canEdit,
  canView,
  decide,
  TRANSITIONS,
  type ClaimAction,
  type ClaimFacts,
} from './claim-policy';
import type {
  ClaimEventView,
  ClaimPage,
  ClaimView,
  CreateClaimDto,
  ListClaimsQuery,
  TransitionDto,
  UpdateClaimDto,
} from './claims.dto';

const withOwner = { owner: { select: { id: true, name: true, managerId: true } } } as const;
type ClaimRow = Prisma.ClaimGetPayload<{ include: typeof withOwner }>;

function facts(row: ClaimRow): ClaimFacts {
  return { ownerId: row.ownerId, ownerManagerId: row.owner.managerId, status: row.status };
}

function toView(row: ClaimRow, user: AuthUser): ClaimView {
  const f = facts(row);
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    category: row.category,
    amountCents: row.amountCents,
    currency: row.currency,
    expenseDate: row.expenseDate.toISOString().slice(0, 10),
    status: row.status,
    version: row.version,
    owner: { id: row.owner.id, name: row.owner.name },
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    actions: availableActions(user, f),
    canEdit: canEdit(user, f),
    canDelete: canDelete(user, f),
  };
}

function assertNotFuture(date: string): void {
  const today = new Date().toISOString().slice(0, 10);
  if (date > today)
    throw new UnprocessableEntityException('The expense date cannot be in the future.');
}

@Injectable()
export class ClaimsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(user: AuthUser, query: ListClaimsQuery): Promise<ClaimPage> {
    let where: Prisma.ClaimWhereInput;
    switch (query.scope) {
      case 'mine':
        where = { ownerId: user.id };
        break;
      case 'team':
        if (user.role !== 'MANAGER' && user.role !== 'ADMIN') {
          throw new ForbiddenException('Only managers can list team claims');
        }
        where = { owner: { managerId: user.id } };
        break;
      case 'all':
        if (user.role !== 'FINANCE' && user.role !== 'ADMIN') {
          throw new ForbiddenException('Only finance and admins can list all claims');
        }
        where = {};
        break;
    }
    if (query.status) where = { ...where, status: query.status };

    const [rows, total] = await this.prisma.$transaction([
      this.prisma.claim.findMany({
        where,
        include: withOwner,
        orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      this.prisma.claim.count({ where }),
    ]);
    return {
      items: rows.map((r) => toView(r, user)),
      total,
      page: query.page,
      pageSize: query.pageSize,
    };
  }

  /** A claim the user may see; otherwise 404 (existence is not revealed). */
  private async visible(user: AuthUser, id: string): Promise<ClaimRow> {
    const row = await this.prisma.claim.findUnique({ where: { id }, include: withOwner });
    if (!row || !canView(user, facts(row))) throw new NotFoundException('Claim not found');
    return row;
  }

  async get(user: AuthUser, id: string): Promise<ClaimView> {
    return toView(await this.visible(user, id), user);
  }

  async create(user: AuthUser, dto: CreateClaimDto): Promise<ClaimView> {
    assertNotFuture(dto.expenseDate);
    const row = await this.prisma.$transaction(async (tx) => {
      const claim = await tx.claim.create({
        data: {
          ownerId: user.id,
          title: dto.title.trim(),
          description: dto.description?.trim() ?? '',
          category: dto.category,
          amountCents: dto.amountCents,
          currency: dto.currency ?? 'USD',
          expenseDate: new Date(`${dto.expenseDate}T00:00:00Z`),
        },
        include: withOwner,
      });
      await tx.claimEvent.create({
        data: { claimId: claim.id, actorId: user.id, fromStatus: null, toStatus: 'DRAFT' },
      });
      return claim;
    });
    return toView(row, user);
  }

  async update(user: AuthUser, id: string, dto: UpdateClaimDto): Promise<ClaimView> {
    const current = await this.visible(user, id);
    if (!canEdit(user, facts(current))) {
      throw new ForbiddenException('Only the owner can edit a draft or rejected claim.');
    }
    if (dto.expenseDate) assertNotFuture(dto.expenseDate);
    const { version, ...fields } = dto;
    const result = await this.prisma.claim.updateMany({
      where: { id, version, status: { in: ['DRAFT', 'REJECTED'] } },
      data: {
        ...(fields.title !== undefined ? { title: fields.title.trim() } : {}),
        ...(fields.description !== undefined ? { description: fields.description.trim() } : {}),
        ...(fields.category ? { category: fields.category } : {}),
        ...(fields.amountCents !== undefined ? { amountCents: fields.amountCents } : {}),
        ...(fields.currency ? { currency: fields.currency } : {}),
        ...(fields.expenseDate ? { expenseDate: new Date(`${fields.expenseDate}T00:00:00Z`) } : {}),
        version: { increment: 1 },
      },
    });
    if (result.count === 0) throw this.staleError();
    return this.get(user, id);
  }

  async remove(user: AuthUser, id: string, version: number): Promise<void> {
    const current = await this.visible(user, id);
    if (!canDelete(user, facts(current))) {
      throw new ForbiddenException('Only the owner can delete a draft claim.');
    }
    const result = await this.prisma.claim.deleteMany({ where: { id, version, status: 'DRAFT' } });
    if (result.count === 0) throw this.staleError();
  }

  async transition(
    user: AuthUser,
    id: string,
    action: ClaimAction,
    dto: TransitionDto,
  ): Promise<ClaimView> {
    const current = await this.visible(user, id);
    const decision = decide(action, user, facts(current));
    if (!decision.allowed) {
      if (decision.reason === 'forbidden') throw new ForbiddenException(decision.message);
      throw new ConflictException(decision.message);
    }
    const note = dto.note?.trim() ?? '';
    if (action === 'reject' && note.length === 0) {
      throw new UnprocessableEntityException('Say why the claim is rejected.');
    }

    await this.prisma.$transaction(async (tx) => {
      // The status condition makes the transition atomic: two approvers racing,
      // or a stale page, cannot both succeed.
      const updated = await tx.claim.updateMany({
        where: { id, version: dto.version, status: { in: TRANSITIONS[action].from } },
        data: { status: decision.to, version: { increment: 1 } },
      });
      if (updated.count === 0) throw this.staleError();
      await tx.claimEvent.create({
        data: {
          claimId: id,
          actorId: user.id,
          fromStatus: current.status,
          toStatus: decision.to,
          note,
        },
      });
    });
    return this.get(user, id);
  }

  async events(user: AuthUser, id: string): Promise<ClaimEventView[]> {
    await this.visible(user, id);
    const rows = await this.prisma.claimEvent.findMany({
      where: { claimId: id },
      include: { actor: { select: { id: true, name: true } } },
      orderBy: [{ at: 'asc' }, { id: 'asc' }],
    });
    return rows.map((e) => ({
      id: e.id,
      at: e.at.toISOString(),
      actor: e.actor,
      fromStatus: e.fromStatus,
      toStatus: e.toStatus,
      note: e.note,
    }));
  }

  private staleError(): ConflictException {
    return new ConflictException('The claim changed since you loaded it. Reload and try again.');
  }
}
