import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';
import { hashPassword } from '../../src/auth/password';
import type { Role } from '../../src/generated/prisma/client';
import { SESSION_COOKIE } from '../../src/auth/auth.types';
import { SessionService } from '../../src/auth/session.service';
import { PrismaService } from '../../src/prisma/prisma.service';

export const PASSWORD = 'integration-password';

export interface TestApp {
  app: INestApplication;
  prisma: PrismaService;
  close(): Promise<void>;
}

/** The real app (same module, guards, pipes and filters as production) on the test database. */
export async function createTestApp(): Promise<TestApp> {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = moduleRef.createNestApplication({ logger: false });
  configureApp(app);
  await app.init();
  const prisma = app.get(PrismaService);
  // Every file starts from empty tables. CASCADE covers claims and their events.
  await prisma.$executeRawUnsafe('TRUNCATE users, claims, claim_events CASCADE');
  return { app, prisma, close: () => app.close() };
}

let hash: string | undefined;

export async function createUser(
  t: TestApp,
  name: string,
  role: Role,
  managerId: string | null = null,
): Promise<{ id: string; email: string }> {
  hash ??= await hashPassword(PASSWORD);
  return t.prisma.user.create({
    data: { email: `${name.toLowerCase()}@example.com`, name, role, managerId, passwordHash: hash },
    select: { id: true, email: true },
  });
}

/**
 * A supertest agent holding a session for the user. The cookie is minted with
 * the app's own SessionService rather than through POST /auth/login, so test
 * setup does not trip the login rate limit (auth.int-spec.ts tests login itself).
 */
export async function signIn(t: TestApp, email: string) {
  const user = await t.prisma.user.findUniqueOrThrow({ where: { email } });
  const token = await t.app.get(SessionService).sign(user.id, user.sessionVersion);
  const agent = request.agent(t.app.getHttpServer());
  agent.set('Cookie', `${SESSION_COOKIE}=${token}`);
  return agent;
}

/** A standard organisation: Maya manages Erin and Eli; Farah is finance; Alex is admin. */
export async function organisation(t: TestApp) {
  const alex = await createUser(t, 'Alex', 'ADMIN');
  const maya = await createUser(t, 'Maya', 'MANAGER', alex.id);
  const omar = await createUser(t, 'Omar', 'MANAGER', alex.id);
  const farah = await createUser(t, 'Farah', 'FINANCE', alex.id);
  const erin = await createUser(t, 'Erin', 'EMPLOYEE', maya.id);
  const eli = await createUser(t, 'Eli', 'EMPLOYEE', maya.id);
  return { alex, maya, omar, farah, erin, eli };
}

export const claimInput = (over: Record<string, unknown> = {}) => ({
  title: 'Train to the client workshop',
  category: 'TRAVEL',
  amountCents: 4250,
  expenseDate: '2026-11-20',
  ...over,
});
