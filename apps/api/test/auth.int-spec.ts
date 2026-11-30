import request from 'supertest';
import { createTestApp, createUser, PASSWORD, signIn, type TestApp } from './support/test-app';

describe('authentication (integration, real PostgreSQL)', () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(async () => {
    await t.close();
  });

  it('sets an httpOnly, SameSite=Strict session cookie and returns the user', async () => {
    await createUser(t, 'Erin', 'EMPLOYEE');
    const res = await request(t.app.getHttpServer())
      .post('/api/auth/login')
      .send({ email: 'ERIN@example.com', password: PASSWORD })
      .expect(200);
    expect(res.body).toMatchObject({ email: 'erin@example.com', role: 'EMPLOYEE' });
    expect(res.body).not.toHaveProperty('passwordHash');
    const cookie = String(res.headers['set-cookie']);
    expect(cookie).toMatch(/session=/);
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/SameSite=Strict/);
  });

  it('gives one answer for a wrong password and an unknown account', async () => {
    const server = t.app.getHttpServer();
    const wrong = await request(server)
      .post('/api/auth/login')
      .send({ email: 'erin@example.com', password: 'nope' });
    const unknown = await request(server)
      .post('/api/auth/login')
      .send({ email: 'ghost@example.com', password: 'nope' });
    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(wrong.body.detail).toBe(unknown.body.detail);
    expect(wrong.headers['content-type']).toMatch(/application\/problem\+json/);
  });

  it('requires a session everywhere except public routes', async () => {
    const server = t.app.getHttpServer();
    await request(server).get('/api/claims').expect(401);
    await request(server).get('/api/health').expect(200);
    await request(server)
      .get('/api/claims')
      .set('Cookie', 'session=forged.token.value')
      .expect(401);
  });

  it('a deactivated user is locked out at the next request, not when the token expires', async () => {
    const user = await createUser(t, 'Dana', 'EMPLOYEE');
    const agent = await signIn(t, user.email);
    await agent.get('/api/auth/me').expect(200);
    await t.prisma.user.update({ where: { id: user.id }, data: { active: false } });
    await agent.get('/api/auth/me').expect(401);
  });

  it('logout revokes the session itself, not just the cookie', async () => {
    const agent = request.agent(t.app.getHttpServer());
    const login = await agent
      .post('/api/auth/login')
      .send({ email: 'erin@example.com', password: PASSWORD })
      .expect(200);
    const copied = String(login.headers['set-cookie']).split(';')[0]!;
    await agent.post('/api/auth/logout').expect(204);
    await agent.get('/api/auth/me').expect(401);
    // A copy of the old token (another tab, a stolen cookie) no longer works either.
    await request(t.app.getHttpServer()).get('/api/auth/me').set('Cookie', copied).expect(401);
  });

  it('limits login attempts', async () => {
    const server = t.app.getHttpServer();
    const statuses: number[] = [];
    for (let i = 0; i < 7; i++) {
      const res = await request(server)
        .post('/api/auth/login')
        .send({ email: 'erin@example.com', password: 'nope' });
      statuses.push(res.status);
    }
    expect(statuses).toContain(429);
  });
});
