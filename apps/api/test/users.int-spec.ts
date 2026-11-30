import { createTestApp, organisation, signIn, type TestApp } from './support/test-app';

describe('user administration (integration, real PostgreSQL)', () => {
  let t: TestApp;
  let org: Awaited<ReturnType<typeof organisation>>;
  beforeAll(async () => {
    t = await createTestApp();
    org = await organisation(t);
  });
  afterAll(async () => {
    await t.close();
  });

  it('only admins manage users', async () => {
    const maya = await signIn(t, org.maya.email);
    await maya.get('/api/users').expect(403);
    const reports = await maya.get('/api/users/reports').expect(200);
    expect(reports.body.map((u: { name: string }) => u.name).sort()).toEqual(['Eli', 'Erin']);
    const erin = await signIn(t, org.erin.email);
    await erin.get('/api/users/reports').expect(403);
  });

  it('creates users with hashed passwords and validates the manager', async () => {
    const alex = await signIn(t, org.alex.email);
    const created = await alex
      .post('/api/users')
      .send({
        email: 'Nia@Example.com',
        name: 'Nia',
        password: 'long-enough-password',
        role: 'EMPLOYEE',
        managerId: org.maya.id,
      })
      .expect(201);
    expect(created.body).toMatchObject({ email: 'nia@example.com', managerId: org.maya.id });
    expect(created.body).not.toHaveProperty('passwordHash');

    await alex
      .post('/api/users')
      .send({
        email: 'x@example.com',
        name: 'X',
        password: 'long-enough-password',
        role: 'EMPLOYEE',
        managerId: org.erin.id,
      })
      .expect(400); // an employee cannot be a manager
    await alex
      .post('/api/users')
      .send({
        email: 'nia@example.com',
        name: 'Nia 2',
        password: 'long-enough-password',
        role: 'EMPLOYEE',
      })
      .expect(409); // email taken
  });

  it('prevents reporting loops and admins locking themselves out', async () => {
    const alex = await signIn(t, org.alex.email);
    // Maya reports to Alex; making Alex report to Maya would close a loop.
    await alex.patch(`/api/users/${org.alex.id}`).send({ managerId: org.maya.id }).expect(400);
    await alex.patch(`/api/users/${org.alex.id}`).send({ role: 'EMPLOYEE' }).expect(400);
    await alex.patch(`/api/users/${org.eli.id}`).send({ managerId: org.omar.id }).expect(200);
  });
});
