import { claimInput, createTestApp, organisation, signIn, type TestApp } from './support/test-app';

type Agent = Awaited<ReturnType<typeof signIn>>;

describe('expense claims (integration, real PostgreSQL)', () => {
  let t: TestApp;
  let org: Awaited<ReturnType<typeof organisation>>;
  let as: Record<'erin' | 'eli' | 'maya' | 'omar' | 'farah' | 'alex', Agent>;

  beforeAll(async () => {
    t = await createTestApp();
    org = await organisation(t);
    as = {
      erin: await signIn(t, org.erin.email),
      eli: await signIn(t, org.eli.email),
      maya: await signIn(t, org.maya.email),
      omar: await signIn(t, org.omar.email),
      farah: await signIn(t, org.farah.email),
      alex: await signIn(t, org.alex.email),
    };
  });
  afterAll(async () => {
    await t.close();
  });

  async function draft(over: Record<string, unknown> = {}) {
    const res = await as.erin.post('/api/claims').send(claimInput(over)).expect(201);
    return res.body as { id: string; version: number };
  }

  it('runs the whole approval flow and records every step', async () => {
    const claim = await draft();
    const submitted = await as.erin
      .post(`/api/claims/${claim.id}/submit`)
      .send({ version: 1 })
      .expect(200);
    expect(submitted.body).toMatchObject({ status: 'SUBMITTED', version: 2, actions: [] });

    const asManager = await as.maya.get(`/api/claims/${claim.id}`).expect(200);
    expect(asManager.body.actions).toEqual(['approve', 'reject']);

    await as.maya.post(`/api/claims/${claim.id}/approve`).send({ version: 2 }).expect(200);
    const paid = await as.farah
      .post(`/api/claims/${claim.id}/pay`)
      .send({ version: 3 })
      .expect(200);
    expect(paid.body).toMatchObject({ status: 'PAID', version: 4 });

    const events = await as.erin.get(`/api/claims/${claim.id}/events`).expect(200);
    expect(
      events.body.map(
        (e: { toStatus: string; actor: { name: string } }) => `${e.toStatus}:${e.actor.name}`,
      ),
    ).toEqual(['DRAFT:Erin', 'SUBMITTED:Erin', 'APPROVED:Maya', 'PAID:Farah']);
  });

  it('hides claims from people who may not see them (404, not 403)', async () => {
    const claim = await draft();
    await as.eli.get(`/api/claims/${claim.id}`).expect(404);
    await as.omar.get(`/api/claims/${claim.id}`).expect(404);
    await as.farah.get(`/api/claims/${claim.id}`).expect(200);
    await as.alex.get(`/api/claims/${claim.id}`).expect(200);
  });

  it('enforces separation of duties', async () => {
    const claim = await draft();
    await as.erin.post(`/api/claims/${claim.id}/submit`).send({ version: 1 }).expect(200);
    await as.erin.post(`/api/claims/${claim.id}/approve`).send({ version: 2 }).expect(403);
    await as.farah.post(`/api/claims/${claim.id}/approve`).send({ version: 2 }).expect(403);
    await as.alex.post(`/api/claims/${claim.id}/approve`).send({ version: 2 }).expect(403);
    await as.farah.post(`/api/claims/${claim.id}/pay`).send({ version: 2 }).expect(409); // not approved yet
  });

  it('rejects stale versions, and lets exactly one of two racing approvals win', async () => {
    const claim = await draft();
    await as.erin.post(`/api/claims/${claim.id}/submit`).send({ version: 1 }).expect(200);
    await as.maya.post(`/api/claims/${claim.id}/approve`).send({ version: 1 }).expect(409);

    const [a, b] = await Promise.all([
      as.maya.post(`/api/claims/${claim.id}/approve`).send({ version: 2 }),
      as.maya.post(`/api/claims/${claim.id}/reject`).send({ version: 2, note: 'Duplicate' }),
    ]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
    const events = await as.erin.get(`/api/claims/${claim.id}/events`).expect(200);
    expect(events.body).toHaveLength(3); // created, submitted, and only one decision
  });

  it('requires a reason to reject; the owner fixes and resubmits', async () => {
    const claim = await draft();
    await as.erin.post(`/api/claims/${claim.id}/submit`).send({ version: 1 }).expect(200);
    const noNote = await as.maya
      .post(`/api/claims/${claim.id}/reject`)
      .send({ version: 2, note: '  ' })
      .expect(422);
    expect(noNote.body.detail).toBe('Say why the claim is rejected.');
    await as.maya
      .post(`/api/claims/${claim.id}/reject`)
      .send({ version: 2, note: 'Add the receipt' })
      .expect(200);

    const edited = await as.erin
      .patch(`/api/claims/${claim.id}`)
      .send({ version: 3, amountCents: 4000 })
      .expect(200);
    expect(edited.body).toMatchObject({ status: 'REJECTED', amountCents: 4000, version: 4 });
    await as.erin.post(`/api/claims/${claim.id}/submit`).send({ version: 4 }).expect(200);
    await as.erin.patch(`/api/claims/${claim.id}`).send({ version: 5, amountCents: 1 }).expect(403);
  });

  it('validates input and returns problem details', async () => {
    const bad = await as.erin
      .post('/api/claims')
      .send(claimInput({ amountCents: 0, currency: 'usd', role: 'ADMIN' }))
      .expect(400);
    expect(bad.headers['content-type']).toMatch(/application\/problem\+json/);
    expect(bad.body.errors).toEqual(
      expect.arrayContaining([
        'property role should not exist',
        'amountCents must not be less than 1',
        expect.stringContaining('currency must match'),
      ]),
    );
    await as.erin
      .post('/api/claims')
      .send(claimInput({ expenseDate: '2999-01-01' }))
      .expect(422);
    await as.erin.get('/api/claims/not-a-uuid').expect(400);
  });

  it('scopes listings by role', async () => {
    const mine = await as.eli.get('/api/claims?scope=mine').expect(200);
    expect(mine.body.total).toBe(0);
    await as.eli.get('/api/claims?scope=team').expect(403);
    await as.eli.get('/api/claims?scope=all').expect(403);
    const team = await as.maya.get('/api/claims?scope=team&status=SUBMITTED').expect(200);
    expect(
      team.body.items.every(
        (c: { owner: { name: string }; status: string }) =>
          c.owner.name === 'Erin' && c.status === 'SUBMITTED',
      ),
    ).toBe(true);
    const all = await as.farah.get('/api/claims?scope=all&pageSize=2').expect(200);
    expect(all.body.items).toHaveLength(2);
    expect(all.body.total).toBeGreaterThan(2);
    await as.omar
      .get('/api/claims?scope=team')
      .expect(200)
      .expect((res) => expect(res.body.total).toBe(0));
  });

  it('deletes drafts (with their events) but nothing else', async () => {
    const claim = await draft();
    await as.erin.delete(`/api/claims/${claim.id}`).send({ version: 1 }).expect(204);
    await as.erin.get(`/api/claims/${claim.id}`).expect(404);
    expect(await t.prisma.claimEvent.count({ where: { claimId: claim.id } })).toBe(0);

    const other = await draft();
    await as.erin.post(`/api/claims/${other.id}/submit`).send({ version: 1 }).expect(200);
    await as.erin.delete(`/api/claims/${other.id}`).send({ version: 2 }).expect(403);
  });

  it('refuses state-changing requests from another origin', async () => {
    await as.erin
      .post('/api/claims')
      .set('Origin', 'https://evil.example')
      .send(claimInput())
      .expect(403);
    await as.erin
      .post('/api/claims')
      .set('Origin', 'http://localhost:4200')
      .send(claimInput())
      .expect(201);
  });

  it('the database itself keeps the audit trail append-only and amounts positive', async () => {
    const claim = await draft();
    await expect(
      t.prisma.claimEvent.updateMany({ where: { claimId: claim.id }, data: { note: 'edited' } }),
    ).rejects.toThrow(/append-only/);
    await expect(t.prisma.claimEvent.deleteMany({ where: { claimId: claim.id } })).rejects.toThrow(
      /deleted only with their claim/,
    );
    await expect(
      t.prisma.claim.update({ where: { id: claim.id }, data: { amountCents: -1 } }),
    ).rejects.toThrow();
  });
});
