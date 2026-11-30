import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Injectable,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';
import { ApiProperty, ApiTags } from '@nestjs/swagger';
import {
  IsBoolean,
  IsEmail,
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
  ValidateIf,
} from 'class-validator';
import type { AuthUser } from '../auth/auth.types';
import { CurrentUser, Roles } from '../auth/decorators';
import { hashPassword } from '../auth/password';
import { Role } from '../generated/prisma/enums';
import { PrismaService } from '../prisma/prisma.service';

export class UserView {
  id!: string;
  email!: string;
  name!: string;
  @ApiProperty({ enum: Role })
  role!: Role;
  managerId!: string | null;
  active!: boolean;
}

export class CreateUserDto {
  @IsEmail()
  @MaxLength(254)
  email!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(100)
  name!: string;

  /** At least 12 characters. */
  @IsString()
  @MinLength(12)
  @MaxLength(200)
  password!: string;

  @ApiProperty({ enum: Role })
  @IsEnum(Role)
  role!: Role;

  @IsOptional()
  @IsUUID('4')
  managerId?: string;
}

export class UpdateUserDto {
  @ApiProperty({ enum: Role, required: false })
  @IsOptional()
  @IsEnum(Role)
  role?: Role;

  /** A user id, or null to clear the manager. */
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsUUID('4')
  managerId?: string | null;

  @IsOptional()
  @IsBoolean()
  active?: boolean;
}

const select = {
  id: true,
  email: true,
  name: true,
  role: true,
  managerId: true,
  active: true,
} as const;

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  list(): Promise<UserView[]> {
    return this.prisma.user.findMany({ select, orderBy: { name: 'asc' } });
  }

  reports(managerId: string): Promise<UserView[]> {
    return this.prisma.user.findMany({ where: { managerId }, select, orderBy: { name: 'asc' } });
  }

  async create(dto: CreateUserDto): Promise<UserView> {
    if (dto.managerId) await this.assertManager(dto.managerId, null);
    return this.prisma.user.create({
      data: {
        email: dto.email.toLowerCase(),
        name: dto.name.trim(),
        passwordHash: await hashPassword(dto.password),
        role: dto.role,
        managerId: dto.managerId ?? null,
      },
      select,
    });
  }

  async update(actor: AuthUser, id: string, dto: UpdateUserDto): Promise<UserView> {
    if (id === actor.id && (dto.role !== undefined || dto.active === false)) {
      throw new BadRequestException(
        'Admins cannot change their own role or deactivate themselves.',
      );
    }
    if (dto.managerId) await this.assertManager(dto.managerId, id);
    return this.prisma.user.update({
      where: { id },
      data: {
        ...(dto.role ? { role: dto.role } : {}),
        ...(dto.managerId !== undefined ? { managerId: dto.managerId } : {}),
        ...(dto.active !== undefined ? { active: dto.active } : {}),
      },
      select,
    });
  }

  /** A manager must be an active MANAGER or ADMIN, and not create a reporting loop. */
  private async assertManager(managerId: string, userId: string | null): Promise<void> {
    if (managerId === userId) throw new BadRequestException('Nobody can manage themselves.');
    const manager = await this.prisma.user.findUnique({ where: { id: managerId } });
    if (!manager?.active || (manager.role !== 'MANAGER' && manager.role !== 'ADMIN')) {
      throw new BadRequestException('The manager must be an active manager or admin.');
    }
    // Walk up the chain from the proposed manager; finding the user means a cycle.
    let cursor: string | null = manager.managerId;
    for (let depth = 0; cursor && depth < 50; depth++) {
      if (cursor === userId) throw new BadRequestException('That would create a reporting loop.');
      const next: { managerId: string | null } | null = await this.prisma.user.findUnique({
        where: { id: cursor },
        select: { managerId: true },
      });
      cursor = next?.managerId ?? null;
    }
  }
}

@ApiTags('users')
@Controller('users')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get()
  @Roles('ADMIN')
  list(): Promise<UserView[]> {
    return this.users.list();
  }

  /** The caller's direct reports (managers). */
  @Get('reports')
  @Roles('MANAGER', 'ADMIN')
  reports(@CurrentUser() user: AuthUser): Promise<UserView[]> {
    return this.users.reports(user.id);
  }

  @Post()
  @Roles('ADMIN')
  create(@Body() dto: CreateUserDto): Promise<UserView> {
    return this.users.create(dto);
  }

  @Patch(':id')
  @Roles('ADMIN')
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: UpdateUserDto,
  ): Promise<UserView> {
    return this.users.update(user, id, dto);
  }
}
