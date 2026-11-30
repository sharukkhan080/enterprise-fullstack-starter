import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { PrismaPg } from '@prisma/adapter-pg';
import { hashPassword } from '../src/auth/password';
import { PrismaClient, type ClaimStatus } from '../src/generated/prisma/client';

/**
 * Synthetic demo data: a small organisation and claims in every status, so the
 * app is explorable right after `pnpm db:seed`. Every account uses the password
 * below. Local development only: the seed refuses to run in production.
 */
export const DEMO_PASSWORD = 'demo-password-123';

const rootEnv = resolve(__dirname, '../../../.env');
if (existsSync(rootEnv)) process.loadEnvFile(rootEnv);

async function main(): Promise<void> {
  if (process.env['NODE_ENV'] === 'production') throw new Error('Refusing to seed production');
  const url = process.env['DATABASE_URL'];
  if (!url) throw new Error('DATABASE_URL is not set');
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });

  const passwordHash = await hashPassword(DEMO_PASSWORD);
  const user = (
    email: string,
    name: string,
    role: 'EMPLOYEE' | 'MANAGER' | 'FINANCE' | 'ADMIN',
    managerId: string | null = null,
  ) =>
    prisma.user.upsert({
      where: { email },
      update: {},
      create: { email, name, role, managerId, passwordHash },
    });

  const admin = await user('alex.admin@example.com', 'Alex Admin', 'ADMIN');
  const maya = await user('maya.manager@example.com', 'Maya Manager', 'MANAGER', admin.id);
  await user('farah.finance@example.com', 'Farah Finance', 'FINANCE', admin.id);
  const erin = await user('erin.employee@example.com', 'Erin Employee', 'EMPLOYEE', maya.id);
  const eli = await user('eli.employee@example.com', 'Eli Employee', 'EMPLOYEE', maya.id);

  if ((await prisma.claim.count()) > 0) {
    console.log('Claims already seeded; users ensured.');
    await prisma.$disconnect();
    return;
  }

  // [owner, title, category, cents, daysAgo, path of statuses after DRAFT]
  const samples: [
    typeof erin,
    string,
    'TRAVEL' | 'MEALS' | 'LODGING' | 'SOFTWARE' | 'TRAINING',
    number,
    number,
    ClaimStatus[],
  ][] = [
    [
      erin,
      'Train to the Pune client workshop',
      'TRAVEL',
      4_250,
      12,
      ['SUBMITTED', 'APPROVED', 'PAID'],
    ],
    [erin, 'Team lunch after the release', 'MEALS', 6_800, 6, ['SUBMITTED', 'APPROVED']],
    [erin, 'Online course: PostgreSQL performance', 'TRAINING', 12_900, 3, ['SUBMITTED']],
    [erin, 'Hotel for the design review', 'LODGING', 18_400, 9, ['SUBMITTED', 'REJECTED']],
    [eli, 'Airport taxi', 'TRAVEL', 2_150, 2, ['SUBMITTED']],
    [eli, 'Diagramming tool licence', 'SOFTWARE', 1_500, 1, []],
  ];

  const actorFor = {
    SUBMITTED: 'owner',
    APPROVED: maya.id,
    REJECTED: maya.id,
    PAID: 'finance',
  } as const;
  const finance = await prisma.user.findUniqueOrThrow({
    where: { email: 'farah.finance@example.com' },
  });

  for (const [owner, title, category, amountCents, daysAgo, path] of samples) {
    const expenseDate = new Date(Date.now() - daysAgo * 86_400_000);
    expenseDate.setUTCHours(0, 0, 0, 0);
    const claim = await prisma.claim.create({
      data: {
        ownerId: owner.id,
        title,
        category,
        amountCents,
        expenseDate,
        status: path.at(-1) ?? 'DRAFT',
        version: path.length + 1,
        events: { create: { actorId: owner.id, fromStatus: null, toStatus: 'DRAFT' } },
      },
    });
    let from: ClaimStatus = 'DRAFT';
    for (const to of path) {
      const who = actorFor[to as keyof typeof actorFor];
      const actorId = who === 'owner' ? owner.id : who === 'finance' ? finance.id : who;
      await prisma.claimEvent.create({
        data: {
          claimId: claim.id,
          actorId,
          fromStatus: from,
          toStatus: to,
          note: to === 'REJECTED' ? 'Please attach the itemised hotel invoice.' : '',
        },
      });
      from = to;
    }
  }
  console.log(
    `Seeded 5 users and ${samples.length} claims. Password for every account: ${DEMO_PASSWORD}`,
  );
  await prisma.$disconnect();
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
