import 'reflect-metadata';
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { after, before, test } from 'node:test';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { InvitationStatus, OtpPurpose, PrismaClient, Role, UserStatus } from '@prisma/client';
import request from 'supertest';
import { hashPassword } from '../src/auth/password';

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
if (!TEST_DATABASE_URL) {
  throw new Error('Set TEST_DATABASE_URL to a disposable PostgreSQL database before running the e2e suite.');
}

const ALLOWED_ORIGIN = 'http://127.0.0.1:5173';
const ADMIN_PHONE = '+254700000001';
const ADMIN_PASSWORD = 'Admin-pass-2026';
const MEMBER_PHONE = '+254712345678';
const MEMBER_PASSWORD = 'Amina-pass-2026';

type Agent = ReturnType<typeof request.agent>;

let app: NestExpressApplication;
let prisma: PrismaClient;
let admin: Agent;
let mumbaiBranchId: string;
let adminId: string;
let aminaId: string;
let committeeId: string;
let committeeAgent: Agent;
let halimaId: string;
let aminaInvite: Record<string, unknown>;

function server() {
  return app.getHttpServer();
}

async function inviteAndRegister(
  inviter: Agent,
  input: { phone: string; fullName: string; role?: Role; password: string; email?: string }
) {
  const inviteRes = await inviter
    .post('/api/admin/invitations')
    .set('Origin', ALLOWED_ORIGIN)
    .send({
      phone: input.phone,
      fullName: input.fullName,
      role: input.role,
      branchId: mumbaiBranchId
    })
    .expect(201);
  const invite = inviteRes.body as { id: string; inviteToken: string; inviteUrl: string };

  const lookup = await request(server()).get(`/api/auth/invitations/${invite.inviteToken}`).expect(200);
  const started = await request(server())
    .post('/api/auth/register/start')
    .send({ inviteToken: invite.inviteToken })
    .expect(200);
  const verified = await request(server())
    .post('/api/auth/register/verify')
    .send({ inviteToken: invite.inviteToken, code: started.body.devCode })
    .expect(200);
  const completed = await request(server())
    .post('/api/auth/register/complete')
    .send({
      ticket: verified.body.ticket,
      password: input.password,
      email: input.email
    })
    .expect(200);

  return { invite, lookup: lookup.body, started: started.body, verify: verified.body, user: completed.body };
}

/** A signed-in request agent without spending the login rate limit: a real Session row and cookie. */
async function sessionCookieFor(userId: string) {
  const token = randomBytes(24).toString('base64url');
  await prisma.session.create({
    data: {
      userId,
      tokenHash: createHash('sha256').update(token).digest('hex'),
      expiresAt: new Date(Date.now() + 86_400_000)
    }
  });
  return `jbj_session=${token}`;
}

/** A signed-in caller for use in tests that should not spend the login rate limit. */
async function cookieClient(userId: string) {
  const cookie = await sessionCookieFor(userId);
  return {
    get: (url: string) => request(server()).get(url).set('Cookie', cookie),
    post: (url: string) => request(server()).post(url).set('Cookie', cookie)
  };
}

before(async () => {
  process.env.NODE_ENV = 'test';
  process.env.DATABASE_URL = TEST_DATABASE_URL;
  process.env.WEB_ORIGIN = ALLOWED_ORIGIN;
  process.env.AUTH_SECRET = 'test-secret-that-is-long-enough-0123456789abcdef';
  process.env.SESSION_TTL_DAYS = '30';
  process.env.INVITE_TTL_DAYS = '14';
  process.env.OTP_TTL_MINUTES = '10';
  process.env.SMS_DRIVER = 'console';
  process.env.JOBS_DRIVER = 'inline';
  process.env.TRUST_PROXY = '1';
  process.env.SWAGGER_ENABLED = 'true';
  delete process.env.REDIS_URL;
  delete process.env.COOKIE_DOMAIN;

  const { Test } = await import('@nestjs/testing');
  const { AppModule } = await import('../src/app.module');
  const { configureApp } = await import('../src/app.setup');

  prisma = new PrismaClient({ datasources: { db: { url: TEST_DATABASE_URL } } });
  await prisma.auditLog.deleteMany();
  await prisma.notification.deleteMany();
  await prisma.message.deleteMany();
  await prisma.conversationParticipant.deleteMany();
  await prisma.conversation.deleteMany();
  await prisma.ledgerEntry.deleteMany();
  await prisma.contribution.deleteMany();
  await prisma.eventRsvp.deleteMany();
  await prisma.event.deleteMany({ where: { createdById: { not: null } } });
  await prisma.projectUpdate.deleteMany({ where: { authorId: { not: null } } });
  await prisma.project.deleteMany({ where: { createdById: { not: null } } });
  await prisma.postReport.deleteMany();
  await prisma.reaction.deleteMany();
  await prisma.comment.deleteMany();
  await prisma.post.deleteMany();
  await prisma.session.deleteMany();
  await prisma.otpChallenge.deleteMany();
  await prisma.invitation.deleteMany();
  await prisma.user.deleteMany();
  await prisma.branch.deleteMany();

  const branch = await prisma.branch.create({ data: { name: 'Mombasa', location: 'Kenya' } });
  mumbaiBranchId = branch.id;

  const superAdmin = await prisma.user.create({
    data: {
      phone: ADMIN_PHONE,
      fullName: 'Yusuf Mohamed',
      passwordHash: await hashPassword(ADMIN_PASSWORD),
      role: Role.SUPER_ADMIN,
      status: UserStatus.ACTIVE,
      phoneVerifiedAt: new Date()
    }
  });
  adminId = superAdmin.id;

  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = moduleRef.createNestApplication<NestExpressApplication>({ logger: ['error'], bodyParser: false });
  configureApp(app);
  await app.init();

  admin = request.agent(server());
});

after(async () => {
  await app?.close();
  await prisma?.$disconnect();
});

test('invite-only membership lifecycle', async (t) => {
  await t.test('health and OpenAPI docs are public', async () => {
    const health = await request(server()).get('/api/health').expect(200);
    assert.equal(health.body.status, 'ok');
    assert.equal(health.body.service, 'jbj-api');
    assert.deepEqual(health.body.checks, { database: 'up', redis: 'disabled', jobs: 'inline' });

    const docs = await request(server()).get('/api/docs/openapi.json').expect(200);
    assert.match(docs.body.openapi, /^3\./);
    assert.ok(docs.body.paths['/api/auth/login']);
    assert.ok(docs.body.paths['/api/admin/invitations']);
    assert.ok(docs.body.paths['/api/health']);
    assert.equal(docs.body.components.securitySchemes.cookie.in, 'cookie');
    assert.equal(docs.body.components.securitySchemes.cookie.name, 'jbj_session');
  });

  await t.test('protected routes refuse anonymous callers', async () => {
    await request(server()).get('/api/auth/me').expect(401);
    await request(server()).get('/api/admin/approvals').expect(401);
    await request(server()).get('/api/admin/audit').expect(401);
    await request(server()).post('/api/admin/invitations').send({}).expect(401);
  });

  await t.test('super admin signs in and gets an HttpOnly session cookie', async () => {
    await request(server())
      .post('/api/auth/login')
      .send({ phone: ADMIN_PHONE, password: 'not-the-password' })
      .expect(401);

    const login = await admin
      .post('/api/auth/login')
      .send({ phone: '0700000001', password: ADMIN_PASSWORD })
      .expect(200);

    assert.equal(login.body.user.role, 'SUPER_ADMIN');
    assert.equal(login.body.user.phone, ADMIN_PHONE);
    assert.equal(login.body.user.passwordHash, undefined);
    assert.equal(login.body.session, undefined);

    const cookies = login.headers['set-cookie'] as unknown as string[];
    assert.ok(Array.isArray(cookies) && cookies.length > 0);
    const sessionCookie = cookies.find((cookie) => cookie.startsWith('jbj_session='));
    assert.ok(sessionCookie);
    assert.match(sessionCookie, /HttpOnly/i);
    assert.match(sessionCookie, /SameSite=Lax/i);
    assert.match(sessionCookie, /Path=\//i);

    const me = await admin.get('/api/auth/me').expect(200);
    assert.equal(me.body.id, adminId);

    const stored = await prisma.session.findFirst({ where: { userId: adminId }, orderBy: { createdAt: 'desc' } });
    assert.ok(stored);
    const rawToken = sessionCookie.split(';')[0].slice('jbj_session='.length);
    assert.notEqual(stored.tokenHash, rawToken);
    assert.equal(stored.tokenHash.length, 64);
  });

  await t.test('state-changing requests from an unknown browser origin are rejected', async () => {
    await admin
      .post('/api/admin/invitations')
      .set('Origin', 'https://evil.example')
      .send({ phone: '+254799999999', fullName: 'Outside Origin' })
      .expect(403);

    const branches = await admin.get('/api/admin/branches').expect(200);
    assert.ok(branches.body.some((branch: { id: string }) => branch.id === mumbaiBranchId));
  });

  await t.test('super admin invites a member; the token is shown once and hashes stay private', async () => {
    const res = await admin
      .post('/api/admin/invitations')
      .set('Origin', ALLOWED_ORIGIN)
      .send({ phone: '0712345678', fullName: 'Amina Abdalla', branchId: mumbaiBranchId })
      .expect(201);

    aminaInvite = res.body;
    assert.equal(res.body.phone, MEMBER_PHONE);
    assert.equal(res.body.role, 'MEMBER');
    assert.equal(res.body.status, 'PENDING');
    assert.equal(res.body.branch.id, mumbaiBranchId);
    assert.equal(res.body.invitedBy.fullName, 'Yusuf Mohamed');
    assert.ok(typeof res.body.inviteToken === 'string' && res.body.inviteToken.length > 30);
    assert.ok(res.body.inviteUrl.startsWith('http://127.0.0.1:5173/join?invite='));
    assert.equal(res.body.tokenHash, undefined);
    assert.equal(res.body.ticketHash, undefined);

    const listed = await admin.get('/api/admin/invitations').expect(200);
    const found = listed.body.find((row: { id: string }) => row.id === res.body.id);
    assert.ok(found);
    assert.equal(found.inviteToken, undefined);
    assert.equal(found.tokenHash, undefined);
    assert.equal(found.ticketHash, undefined);

    await admin
      .post('/api/admin/invitations')
      .send({ phone: MEMBER_PHONE, fullName: 'Amina Again' })
      .expect(409);

    const lookup = await request(server()).get(`/api/auth/invitations/${res.body.inviteToken}`).expect(200);
    assert.equal(lookup.body.fullName, 'Amina Abdalla');
    assert.equal(lookup.body.branch, 'Mombasa');
    assert.equal(lookup.body.status, 'PENDING');
    assert.equal(lookup.body.expired, false);
    assert.ok(!lookup.body.phoneMasked.includes('12345678'));

    await request(server()).get('/api/auth/invitations/not-a-real-token').expect(404);
  });

  await t.test('registration verifies the phone by OTP and waits for approval', async () => {
    const inviteToken = aminaInvite.inviteToken as string;

    await request(server()).post('/api/auth/register/start').send({ inviteToken: 'nope' }).expect(404);

    const started = await request(server()).post('/api/auth/register/start').send({ inviteToken }).expect(200);
    assert.equal(started.body.sent, true);
    assert.equal(started.body.expiresInSeconds, 600);
    assert.match(started.body.devCode, /^\d{6}$/);

    const challenge = await prisma.otpChallenge.findFirst({
      where: { phone: MEMBER_PHONE, purpose: OtpPurpose.REGISTRATION },
      orderBy: { createdAt: 'desc' }
    });
    assert.ok(challenge);
    assert.notEqual(challenge.codeHash, started.body.devCode);
    assert.equal(challenge.codeHash.length, 64);

    const wrongCode = started.body.devCode === '000000' ? '111111' : '000000';
    await request(server())
      .post('/api/auth/register/verify')
      .send({ inviteToken, code: wrongCode })
      .expect(400);
    const afterWrong = await prisma.otpChallenge.findUniqueOrThrow({ where: { id: challenge.id } });
    assert.equal(afterWrong.attempts, 1);

    const verified = await request(server())
      .post('/api/auth/register/verify')
      .send({ inviteToken, code: started.body.devCode })
      .expect(200);
    assert.ok(verified.body.ticket.length > 30);
    assert.ok(new Date(verified.body.expiresAt).getTime() > Date.now());

    const pendingInvite = await prisma.invitation.findUniqueOrThrow({ where: { id: aminaInvite.id as string } });
    assert.ok(pendingInvite.verifiedAt);
    assert.ok(pendingInvite.ticketHash);
    assert.notEqual(pendingInvite.ticketHash, verified.body.ticket);

    // A weak password is rejected before the ticket is spent.
    await request(server())
      .post('/api/auth/register/complete')
      .send({ ticket: verified.body.ticket, password: 'short' })
      .expect(400);

    const completed = await request(server())
      .post('/api/auth/register/complete')
      .send({
        ticket: verified.body.ticket,
        password: MEMBER_PASSWORD,
        email: 'Amina@Example.com',
        household: 'Abdalla',
        location: 'Mombasa'
      })
      .expect(200);

    aminaId = completed.body.id;
    assert.equal(completed.body.status, 'PENDING_APPROVAL');
    assert.equal(completed.body.role, 'MEMBER');
    assert.equal(completed.body.initials, 'AA');
    assert.equal(completed.body.email, 'amina@example.com');
    assert.equal(completed.body.branch.name, 'Mombasa');
    assert.equal(completed.body.passwordHash, undefined);

    const stored = await prisma.user.findUniqueOrThrow({ where: { id: aminaId } });
    assert.match(stored.passwordHash ?? '', /^\$argon2id\$/);
    const accepted = await prisma.invitation.findUniqueOrThrow({ where: { id: aminaInvite.id as string } });
    assert.equal(accepted.status, InvitationStatus.ACCEPTED);
    assert.ok(accepted.acceptedAt);
    assert.equal(accepted.ticketHash, null);

    await request(server())
      .post('/api/auth/register/complete')
      .send({ ticket: verified.body.ticket, password: MEMBER_PASSWORD })
      .expect(400);
    await request(server()).post('/api/auth/register/start').send({ inviteToken }).expect(400);

    const pendingLogin = await request(server())
      .post('/api/auth/login')
      .send({ phone: MEMBER_PHONE, password: MEMBER_PASSWORD })
      .expect(403);
    assert.equal(pendingLogin.body.code, 'PENDING_APPROVAL');

    await request(server())
      .post('/api/auth/login')
      .send({ phone: MEMBER_PHONE, password: 'wrong-password-1' })
      .expect(401);

    await request(server()).post('/api/auth/login/otp').send({ phone: MEMBER_PHONE }).expect(403);
  });

  await t.test('committee approval activates the member; sessions work and logout revokes them', async () => {
    const pending = await admin.get('/api/admin/approvals').expect(200);
    assert.ok(pending.body.some((user: { id: string; status: string }) => user.id === aminaId && user.status === 'PENDING_APPROVAL'));

    const approved = await admin.post(`/api/admin/approvals/${aminaId}/approve`).expect(200);
    assert.equal(approved.body.status, 'ACTIVE');
    await admin.post(`/api/admin/approvals/${aminaId}/approve`).expect(409);

    const stored = await prisma.user.findUniqueOrThrow({ where: { id: aminaId } });
    assert.equal(stored.status, UserStatus.ACTIVE);
    assert.equal(stored.reviewedById, adminId);
    assert.ok(stored.reviewedAt);

    const auditRow = await prisma.auditLog.findFirst({ where: { action: 'member.approved', targetId: aminaId } });
    assert.ok(auditRow);
    assert.equal(auditRow.actorId, adminId);
    assert.deepEqual(auditRow.metadata, { role: 'MEMBER' });

    const member = request.agent(server());
    const login = await member.post('/api/auth/login').send({ phone: MEMBER_PHONE, password: MEMBER_PASSWORD }).expect(200);
    assert.equal(login.body.user.status, 'ACTIVE');
    assert.equal((await member.get('/api/auth/me').expect(200)).body.id, aminaId);

    await member.get('/api/admin/approvals').expect(403);
    await member.post('/api/admin/invitations').send({ phone: '+254799999998', fullName: 'Not Allowed' }).expect(403);
    await member.patch(`/api/admin/users/${aminaId}/role`).send({ role: Role.COMMITTEE }).expect(403);
    await member.get('/api/admin/audit').expect(403);

    // One-time-code sign-in as a second route into the same account.
    const otpStart = await request(server()).post('/api/auth/login/otp').send({ phone: MEMBER_PHONE }).expect(200);
    assert.match(otpStart.body.devCode, /^\d{6}$/);
    const otpAgent = request.agent(server());
    const otpLogin = await otpAgent
      .post('/api/auth/login/otp/verify')
      .send({ phone: MEMBER_PHONE, code: otpStart.body.devCode })
      .expect(200);
    assert.equal(otpLogin.body.user.id, aminaId);
    await otpAgent.get('/api/auth/me').expect(200);

    await request(server())
      .post('/api/auth/login/otp/verify')
      .send({ phone: MEMBER_PHONE, code: otpStart.body.devCode })
      .expect(400);

    const activeBefore = await prisma.session.count({ where: { userId: aminaId, revokedAt: null } });
    assert.equal(activeBefore, 2);

    await otpAgent.post('/api/auth/logout').expect(200);
    const activeAfter = await prisma.session.count({ where: { userId: aminaId, revokedAt: null } });
    assert.equal(activeAfter, 1);
    await otpAgent.get('/api/auth/me').expect(401);
    await member.get('/api/auth/me').expect(200);
  });

  await t.test('committee can approve members but cannot mint elevated roles, change roles or read audit', async () => {
    const invited = await inviteAndRegister(admin, {
      phone: '+254722000002',
      fullName: 'Yusuf Baloch',
      role: Role.COMMITTEE,
      password: 'Committee-pass-2026'
    });
    committeeId = invited.user.id;
    await admin.post(`/api/admin/approvals/${committeeId}/approve`).expect(200);

    committeeAgent = request.agent(server());
    await committeeAgent
      .post('/api/auth/login')
      .send({ phone: '+254722000002', password: 'Committee-pass-2026' })
      .expect(200);

    for (const role of [Role.COMMITTEE, Role.TREASURER, Role.SUPER_ADMIN]) {
      await committeeAgent
        .post('/api/admin/invitations')
        .send({ phone: '+254799999997', fullName: 'Elevated Ask', role })
        .expect(403);
    }

    await committeeAgent.get('/api/admin/audit').expect(403);
    await committeeAgent.patch(`/api/admin/users/${aminaId}/role`).send({ role: Role.COMMITTEE }).expect(403);

    const halima = await inviteAndRegister(committeeAgent, {
      phone: '+254733000003',
      fullName: 'Halima Salim',
      password: 'Halima-pass-2026'
    });
    halimaId = halima.user.id;
    assert.equal(halima.user.status, 'PENDING_APPROVAL');

    const approved = await committeeAgent.post(`/api/admin/approvals/${halimaId}/approve`).expect(200);
    assert.equal(approved.body.status, 'ACTIVE');
    const approvalAudit = await prisma.auditLog.findFirst({ where: { action: 'member.approved', targetId: halimaId } });
    assert.equal(approvalAudit?.actorId, committeeId);

    const said = await inviteAndRegister(committeeAgent, {
      phone: '+254744000004',
      fullName: 'Said Baloch',
      password: 'Said-pass-2026'
    });
    const rejected = await committeeAgent.post(`/api/admin/approvals/${said.user.id}/reject`).expect(200);
    assert.equal(rejected.body.status, 'REJECTED');
    await committeeAgent.post(`/api/admin/approvals/${said.user.id}/reject`).expect(409);

    const rejectedLogin = await request(server())
      .post('/api/auth/login')
      .send({ phone: '+254744000004', password: 'Said-pass-2026' })
      .expect(403);
    assert.equal(rejectedLogin.body.code, 'REJECTED');

    const rejectionAudit = await prisma.auditLog.findFirst({ where: { action: 'member.rejected', targetId: said.user.id } });
    assert.equal(rejectionAudit?.actorId, committeeId);
  });

  await t.test('super admin changes roles; changes apply on the next request and self-change is blocked', async () => {
    const halimaAgent = request.agent(server());
    await halimaAgent
      .post('/api/auth/login')
      .send({ phone: '+254733000003', password: 'Halima-pass-2026' })
      .expect(200);
    await halimaAgent.get('/api/admin/approvals').expect(403);

    const treasurer = await admin
      .patch(`/api/admin/users/${halimaId}/role`)
      .send({ role: Role.TREASURER })
      .expect(200);
    assert.equal(treasurer.body.role, 'TREASURER');
    // Treasurers own the ledger, not member approvals.
    await halimaAgent.get('/api/admin/approvals').expect(403);

    const committee = await admin
      .patch(`/api/admin/users/${halimaId}/role`)
      .send({ role: Role.COMMITTEE })
      .expect(200);
    assert.equal(committee.body.role, 'COMMITTEE');
    await halimaAgent.get('/api/admin/approvals').expect(200);

    // Repeating the same role is a quiet no-op and leaves no audit row.
    const beforeNoop = await prisma.auditLog.count({ where: { action: 'member.role_changed' } });
    await admin.patch(`/api/admin/users/${halimaId}/role`).send({ role: Role.COMMITTEE }).expect(200);
    const afterNoop = await prisma.auditLog.count({ where: { action: 'member.role_changed' } });
    assert.equal(afterNoop, beforeNoop);
    assert.equal(afterNoop, 2);

    await admin.patch(`/api/admin/users/${adminId}/role`).send({ role: Role.MEMBER }).expect(400);
    await admin.patch(`/api/admin/users/${halimaId}/role`).send({ role: 'OWNER' }).expect(400);
    await admin.patch('/api/admin/users/missing-user/role').send({ role: Role.MEMBER }).expect(404);
  });

  await t.test('a pending invitation can be withdrawn and then cannot be used', async () => {
    const created = await committeeAgent
      .post('/api/admin/invitations')
      .send({ phone: '+254755000005', fullName: 'Mariam Baloch' })
      .expect(201);
    const inviteToken = created.body.inviteToken as string;

    const revoked = await committeeAgent.post(`/api/admin/invitations/${created.body.id}/revoke`).expect(200);
    assert.equal(revoked.body.status, 'REVOKED');
    assert.equal(revoked.body.inviteToken, undefined);
    await committeeAgent.post(`/api/admin/invitations/${created.body.id}/revoke`).expect(409);

    const lookup = await request(server()).get(`/api/auth/invitations/${inviteToken}`).expect(200);
    assert.equal(lookup.body.status, 'REVOKED');
    await request(server()).post('/api/auth/register/start').send({ inviteToken }).expect(400);

    // The withdrawn phone is free to be invited again.
    await committeeAgent
      .post('/api/admin/invitations')
      .send({ phone: '+254755000005', fullName: 'Mariam Baloch' })
      .expect(201);
    await committeeAgent.post('/api/admin/invitations/missing-invite/revoke').expect(404);
  });

  await t.test('audit trail is newest-first, filterable and super-admin only', async () => {
    const all = await admin.get('/api/admin/audit?limit=200').expect(200);
    assert.ok(Array.isArray(all.body));
    const actions = new Set(all.body.map((entry: { action: string }) => entry.action));
    for (const action of [
      'auth.login',
      'auth.logout',
      'auth.registered',
      'invitation.created',
      'invitation.revoked',
      'member.approved',
      'member.rejected',
      'member.role_changed'
    ]) {
      assert.ok(actions.has(action), `missing audit action ${action}`);
    }

    const timestamps = all.body.map((entry: { createdAt: string }) => new Date(entry.createdAt).getTime());
    const sorted = [...timestamps].sort((a, b) => b - a);
    assert.deepEqual(timestamps, sorted);

    for (const entry of all.body) {
      assert.equal(entry.actorId, undefined);
      assert.equal('passwordHash' in entry, false);
    }

    const approvals = await admin.get('/api/admin/audit?action=member.approved').expect(200);
    assert.ok(approvals.body.length >= 3);
    assert.ok(approvals.body.every((entry: { action: string }) => entry.action === 'member.approved'));
    assert.ok(approvals.body.every((entry: { actor: { id: string } | null }) => entry.actor?.id === adminId || entry.actor?.id === committeeId));

    const byCommittee = await admin.get(`/api/admin/audit?actorId=${committeeId}`).expect(200);
    assert.ok(byCommittee.body.length >= 2);
    assert.ok(byCommittee.body.every((entry: { actor: { id: string } }) => entry.actor.id === committeeId));

    const roleChanges = await admin.get('/api/admin/audit?action=member.role_changed').expect(200);
    assert.equal(roleChanges.body.length, 2);
    assert.deepEqual(roleChanges.body[0].metadata, { from: 'TREASURER', to: 'COMMITTEE' });
    assert.deepEqual(roleChanges.body[1].metadata, { from: 'MEMBER', to: 'TREASURER' });

    await admin.get('/api/admin/audit?limit=500').expect(400);
    await committeeAgent.get('/api/admin/audit').expect(403);
  });

  await t.test('validation rejects malformed input and unknown fields', async () => {
    await request(server()).post('/api/auth/login').send({ phone: '12345', password: 'whatever-1' }).expect(400);
    await request(server())
      .post('/api/auth/login')
      .send({ phone: MEMBER_PHONE, password: 'whatever-1', isAdmin: true })
      .expect(400);
    await admin
      .post('/api/admin/invitations')
      .send({ phone: 'not-a-phone', fullName: 'Bad Phone' })
      .expect(400);
    await admin
      .post('/api/admin/invitations')
      .send({ phone: '+254711111111', fullName: 'X' })
      .expect(400);
    await admin
      .post('/api/admin/invitations')
      .send({ phone: '+254711111111', fullName: 'Extra Field', tokenHash: 'chosen-by-caller' })
      .expect(400);
  });

  await t.test('members edit their own profile and manage a profile photo', async () => {
    // committeeAgent (Yusuf Baloch) is the member editing; admin is another active member.
    // Both agents are already signed in, so this subtest spends none of the login rate limit.
    await request(server()).patch('/api/me').send({ fullName: 'No Session' }).expect(401);
    await request(server()).get(`/api/members/${committeeId}/avatar`).expect(401);
    await request(server()).get('/api/members/branches').expect(401);

    const branches = await committeeAgent.get('/api/members/branches').expect(200);
    assert.ok(
      branches.body.some(
        (b: { id: string; name: string; location: string }) =>
          b.id === mumbaiBranchId && b.name === 'Mombasa' && b.location === 'Kenya'
      )
    );

    const updated = await committeeAgent
      .patch('/api/me')
      .set('Origin', ALLOWED_ORIGIN)
      .send({
        fullName: 'Yusuf Said',
        email: 'Yusuf@Example.com ',
        household: 'Baloch household',
        location: 'Mombasa',
        bio: 'Coordinates the monthly welfare visits.',
        branchId: mumbaiBranchId
      })
      .expect(200);
    assert.equal(updated.body.fullName, 'Yusuf Said');
    assert.equal(updated.body.initials, 'YS');
    assert.equal(updated.body.email, 'yusuf@example.com');
    assert.equal(updated.body.household, 'Baloch household');
    assert.equal(updated.body.branch.id, mumbaiBranchId);
    assert.equal(updated.body.avatarUrl, null);
    assert.equal('passwordHash' in updated.body, false);

    const stored = await prisma.user.findUniqueOrThrow({ where: { id: committeeId } });
    assert.equal(stored.bio, 'Coordinates the monthly welfare visits.');
    assert.equal(stored.branchId, mumbaiBranchId);

    const updateAudit = await prisma.auditLog.findFirst({ where: { action: 'profile.updated', targetId: committeeId } });
    assert.equal(updateAudit?.actorId, committeeId);
    assert.deepEqual(updateAudit?.metadata, { fields: ['fullName', 'household', 'location', 'bio', 'email', 'branch'] });

    // Another member already owns that email; self-service cannot take it.
    await admin.patch('/api/me').send({ email: 'yusuf@example.com' }).expect(409);

    // Unknown fields, including privilege fields, are rejected rather than ignored.
    await admin.patch('/api/me').send({ role: Role.SUPER_ADMIN }).expect(400);
    await admin.patch('/api/me').send({ status: UserStatus.ACTIVE }).expect(400);
    await admin.patch('/api/me').send({ fullName: 'X' }).expect(400);
    await admin.patch('/api/me').send({ email: 'not-an-email' }).expect(400);
    await admin.patch('/api/me').send({ branchId: 'no-such-branch' }).expect(400);
    await admin.patch('/api/me').send({ bio: 'x'.repeat(501) }).expect(400);

    // Empty strings and null clear optional fields.
    const cleared = await admin.patch('/api/me').send({ household: '', email: null }).expect(200);
    assert.equal(cleared.body.household, null);
    assert.equal(cleared.body.email, null);

    // Avatars: only real JPEG/PNG/WebP bytes are stored.
    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]);
    await committeeAgent.put('/api/me/avatar').send({ image: 'https://example.com/me.jpg' }).expect(400);
    await committeeAgent.put('/api/me/avatar').send({ image: 'data:image/png;base64,aGVsbG8=' }).expect(400);
    await committeeAgent.put('/api/me/avatar').send({ text: 'not an image' }).expect(400);

    const withPhoto = await committeeAgent
      .put('/api/me/avatar')
      .send({ image: `data:image/jpeg;base64,${jpeg.toString('base64')}` })
      .expect(200);
    const avatarUrl = withPhoto.body.avatarUrl as string;
    assert.match(avatarUrl, new RegExp(`^/api/members/${committeeId}/avatar\\?v=\\d+$`));
    const photoRow = await prisma.userPhoto.findUnique({ where: { userId: committeeId } });
    assert.equal(photoRow?.mime, 'image/jpeg');
    assert.equal(photoRow?.data.length, jpeg.length);
    assert.ok(await prisma.auditLog.findFirst({ where: { action: 'profile.avatar_updated', targetId: committeeId } }));

    const ownPhoto = await committeeAgent.get(avatarUrl).expect(200);
    assert.equal(ownPhoto.headers['content-type'], 'image/jpeg');
    assert.equal(ownPhoto.headers['cache-control'], 'private, max-age=86400');
    assert.ok(Buffer.isBuffer(ownPhoto.body));
    assert.ok((ownPhoto.body as Buffer).equals(jpeg));

    // Active members can see each other's photo; the session profile carries the URL too.
    await admin.get(`/api/members/${committeeId}/avatar`).expect(200);
    const meWithPhoto = await committeeAgent.get('/api/auth/me').expect(200);
    assert.match(meWithPhoto.body.avatarUrl as string, new RegExp(`^/api/members/${committeeId}/avatar\\?v=\\d+$`));

    // Removing the photo clears the URL and the route.
    const withoutPhoto = await committeeAgent.delete('/api/me/avatar').expect(200);
    assert.equal(withoutPhoto.body.avatarUrl, null);
    await committeeAgent.get(avatarUrl).expect(404);
    await admin.get('/api/members/no-such-member/avatar').expect(404);
    const photoGone = await prisma.userPhoto.findUnique({ where: { userId: committeeId } });
    assert.equal(photoGone, null);
    assert.ok(await prisma.auditLog.findFirst({ where: { action: 'profile.avatar_removed', targetId: committeeId } }));

    // A request body above the JSON limit is refused instead of crashing the API.
    await committeeAgent.put('/api/me/avatar').send({ image: `data:image/jpeg;base64,${'A'.repeat(2_100_000)}` }).expect(413);
  });

  await t.test('the directory lists active members only and never their contact details', async () => {
    await request(server()).get('/api/members').expect(401);

    const cookie = await sessionCookieFor(aminaId);
    const asMember = (url: string) => request(server()).get(url).set('Cookie', cookie);

    const all = await asMember('/api/members').expect(200);
    assert.equal(all.body.total, 4);
    assert.equal(all.body.truncated, false);
    assert.deepEqual(
      all.body.members.map((member: { fullName: string }) => member.fullName),
      ['Amina Abdalla', 'Halima Salim', 'Yusuf Mohamed', 'Yusuf Said']
    );
    for (const member of all.body.members) {
      assert.equal(member.phone, undefined);
      assert.equal(member.email, undefined);
      assert.equal(member.status, undefined);
      assert.equal('passwordHash' in member, false);
    }

    const rejected = await prisma.user.findUniqueOrThrow({ where: { phone: '+254744000004' }, select: { id: true } });
    assert.ok(!all.body.members.some((member: { id: string }) => member.id === rejected.id));

    // Search spans name, household, town and branch; every word must match.
    const byName = await asMember('/api/members?q=yusuf').expect(200);
    assert.equal(byName.body.total, 2);
    const byHousehold = await asMember('/api/members?q=baloch').expect(200);
    assert.equal(byHousehold.body.total, 1);
    assert.equal(byHousehold.body.members[0].fullName, 'Yusuf Said');
    const byTown = await asMember('/api/members?q=mombasa').expect(200);
    assert.equal(byTown.body.total, 3);
    const twoWords = await asMember('/api/members?q=yusuf%20mombasa').expect(200);
    assert.equal(twoWords.body.total, 1);
    assert.equal(twoWords.body.members[0].fullName, 'Yusuf Said');
    const nobody = await asMember('/api/members?q=zzzznobody').expect(200);
    assert.deepEqual(nobody.body, { members: [], total: 0, truncated: false });

    const branchFiltered = await asMember(`/api/members?branchId=${mumbaiBranchId}`).expect(200);
    assert.equal(branchFiltered.body.total, 3);
    assert.ok(branchFiltered.body.members.every((member: { branch: { id: string } }) => member.branch.id === mumbaiBranchId));

    const capped = await asMember('/api/members?limit=2').expect(200);
    assert.equal(capped.body.members.length, 2);
    assert.equal(capped.body.total, 4);
    assert.equal(capped.body.truncated, true);

    await asMember('/api/members?limit=500').expect(400);
    await asMember('/api/members?q=' + 'x'.repeat(81)).expect(400);
  });

  await t.test('community feed: posts, notices, comments, reactions, reports and moderation', async () => {
    const docs = await request(server()).get('/api/docs/openapi.json').expect(200);
    assert.ok(docs.body.paths['/api/community/posts']);
    assert.ok(docs.body.paths['/api/members']);

    await request(server()).get('/api/community/posts').expect(401);
    await request(server()).post('/api/community/posts').send({ body: 'Anon' }).expect(401);

    const cookie = await sessionCookieFor(aminaId);
    const base = () => request(server());
    const mGet = (url: string) => base().get(url).set('Cookie', cookie);
    const mPost = (url: string, body: Record<string, unknown> = {}) =>
      base().post(url).set('Cookie', cookie).set('Origin', ALLOWED_ORIGIN).send(body);
    const mDelete = (url: string) => base().delete(url).set('Cookie', cookie).set('Origin', ALLOWED_ORIGIN);

    // A member shares a note; whitespace is trimmed and badges stay server-computed.
    const note = await mPost('/api/community/posts', { body: '  Alhamdulillah, the food drive is on Saturday.  ' }).expect(201);
    assert.equal(note.body.body, 'Alhamdulillah, the food drive is on Saturday.');
    assert.equal(note.body.kind, 'NOTE');
    assert.equal(note.body.author.id, aminaId);
    assert.equal(note.body.author.initials, 'AA');
    assert.equal(note.body.author.role, 'MEMBER');
    assert.equal(note.body.mine, true);
    assert.equal(note.body.canRemove, true);
    assert.deepEqual(
      { reactionCount: note.body.reactionCount, reacted: note.body.reacted, commentCount: note.body.commentCount, reported: note.body.reported },
      { reactionCount: 0, reacted: false, commentCount: 0, reported: false }
    );
    assert.deepEqual(note.body.comments, []);

    await mPost('/api/community/posts', { body: 'A notice from a member', kind: 'ANNOUNCEMENT' }).expect(403);
    await mPost('/api/community/posts', { body: '   ' }).expect(400);
    await mPost('/api/community/posts', { body: 'x'.repeat(2001) }).expect(400);
    await mPost('/api/community/posts', { body: 'Fine note', kind: 'POLL' }).expect(400);
    await mPost('/api/community/posts', { body: 'Fine note', pinned: true }).expect(400);

    const notice = await committeeAgent.post('/api/community/posts').send({ body: 'Monthly meeting after Asr on Sunday.', kind: 'ANNOUNCEMENT' }).expect(201);
    assert.equal(notice.body.kind, 'ANNOUNCEMENT');
    assert.equal(notice.body.author.role, 'COMMITTEE');
    const adminNote = await admin.post('/api/community/posts').send({ body: 'Please remember the food drive.' }).expect(201);

    const createdAudit = await prisma.auditLog.findFirst({ where: { action: 'community.post_created', targetId: notice.body.id } });
    assert.equal(createdAudit?.actorId, committeeId);
    // The audit row records the kind, never the text of the post.
    assert.deepEqual(createdAudit?.metadata, { kind: 'ANNOUNCEMENT' });

    // Newest first, two per page, walked with the cursor and no duplicates.
    const page1 = await mGet('/api/community/posts?limit=2').expect(200);
    assert.deepEqual(page1.body.posts.map((post: { id: string }) => post.id), [adminNote.body.id, notice.body.id]);
    assert.equal(page1.body.nextCursor, notice.body.id);
    const page2 = await mGet(`/api/community/posts?limit=2&cursor=${page1.body.nextCursor}`).expect(200);
    assert.deepEqual(page2.body.posts.map((post: { id: string }) => post.id), [note.body.id]);
    assert.equal(page2.body.nextCursor, null);
    await mGet('/api/community/posts?limit=31').expect(400);
    await mGet('/api/community/posts?filter=polls').expect(400);

    const noticesOnly = await mGet('/api/community/posts?filter=notices').expect(200);
    assert.deepEqual(noticesOnly.body.posts.map((post: { id: string }) => post.id), [notice.body.id]);

    // Comments: anyone signed in can comment; the returned flags are per viewer.
    const aminaComment = await mPost(`/api/community/posts/${notice.body.id}/comments`, { body: 'JazakAllah khair, I will be there.' }).expect(201);
    assert.equal(aminaComment.body.mine, true);
    assert.equal(aminaComment.body.canRemove, true);
    const committeeComment = await committeeAgent
      .post(`/api/community/posts/${note.body.id}/comments`)
      .send({ body: 'Well said, Amina.' })
      .expect(201);
    const adminComment = await admin.post(`/api/community/posts/${note.body.id}/comments`).send({ body: 'Alhamdulillah.' }).expect(201);
    await mPost(`/api/community/posts/${note.body.id}/comments`, { body: '   ' }).expect(400);
    await mPost(`/api/community/posts/${note.body.id}/comments`, { body: 'x'.repeat(1001) }).expect(400);
    await mPost('/api/community/posts/missing-post/comments', { body: 'Hello' }).expect(404);

    const withComments = await mGet('/api/community/posts?limit=5').expect(200);
    const aminPost = withComments.body.posts.find((post: { id: string }) => post.id === note.body.id);
    assert.equal(aminPost.commentCount, 2);
    assert.deepEqual(aminPost.comments.map((comment: { id: string }) => comment.id), [committeeComment.body.id, adminComment.body.id]);
    // Amina is not a moderator: she cannot remove other members' comments.
    assert.equal(aminPost.comments[0].canRemove, false);
    assert.equal(aminPost.comments[1].canRemove, false);
    assert.equal(aminPost.canRemove, true);

    // Moderation: committee removes someone else's comment; ownership is enforced.
    const removedComment = await committeeAgent
      .delete(`/api/community/comments/${aminaComment.body.id}`)
      .set('Origin', ALLOWED_ORIGIN)
      .expect(200);
    assert.equal(removedComment.body.id, aminaComment.body.id);
    await mDelete(`/api/community/comments/${committeeComment.body.id}`).expect(403);
    await committeeAgent.delete(`/api/community/comments/${aminaComment.body.id}`).expect(404);
    const noticeAfter = await mGet('/api/community/posts?filter=notices').expect(200);
    assert.equal(noticeAfter.body.posts[0].commentCount, 0);
    assert.deepEqual(noticeAfter.body.posts[0].comments, []);
    const commentAudit = await prisma.auditLog.findFirst({ where: { action: 'community.comment_removed', targetId: aminaComment.body.id } });
    assert.equal(commentAudit?.actorId, committeeId);
    assert.deepEqual(commentAudit?.metadata, { postId: notice.body.id, byAuthor: false });

    // Reactions toggle per member and the count is shared.
    assert.deepEqual((await mPost(`/api/community/posts/${notice.body.id}/reaction`).expect(200)).body, { reacted: true, count: 1 });
    assert.deepEqual((await mPost(`/api/community/posts/${notice.body.id}/reaction`).expect(200)).body, { reacted: false, count: 0 });
    assert.deepEqual((await admin.post(`/api/community/posts/${notice.body.id}/reaction`).expect(200)).body, { reacted: true, count: 1 });
    assert.deepEqual((await mPost(`/api/community/posts/${notice.body.id}/reaction`).expect(200)).body, { reacted: true, count: 2 });
    const reactedView = await mGet('/api/community/posts?filter=notices').expect(200);
    assert.equal(reactedView.body.posts[0].reactionCount, 2);
    assert.equal(reactedView.body.posts[0].reacted, true);
    const committeeView = await committeeAgent.get('/api/community/posts?filter=notices').expect(200);
    assert.equal(committeeView.body.posts[0].reactionCount, 2);
    assert.equal(committeeView.body.posts[0].reacted, false);
    await mPost('/api/community/posts/missing-post/reaction').expect(404);

    // Reports: one per member per post, never your own, committee-only inbox.
    const report = await mPost(`/api/community/posts/${adminNote.body.id}/report`, {
      reason: 'DISRESPECT',
      note: '  This post is unkind.  '
    }).expect(201);
    assert.equal(report.body.reason, 'DISRESPECT');
    await mPost(`/api/community/posts/${adminNote.body.id}/report`, { reason: 'SPAM' }).expect(409);
    await mPost(`/api/community/posts/${note.body.id}/report`, { reason: 'SPAM' }).expect(400);
    await mPost(`/api/community/posts/${adminNote.body.id}/report`, { reason: 'BORING' }).expect(400);
    await mPost(`/api/community/posts/${adminNote.body.id}/report`, { reason: 'SPAM', note: 'x'.repeat(401) }).expect(400);
    await mPost('/api/community/posts/missing-post/report', { reason: 'SPAM' }).expect(404);

    await mGet('/api/community/reports').expect(403);
    const openReports = await committeeAgent.get('/api/community/reports').expect(200);
    assert.equal(openReports.body.length, 1);
    assert.equal(openReports.body[0].postId, adminNote.body.id);
    assert.equal(openReports.body[0].postBody, 'Please remember the food drive.');
    assert.equal(openReports.body[0].postAuthor.fullName, 'Yusuf Mohamed');
    assert.equal(openReports.body[0].reporter.fullName, 'Amina Abdalla');
    assert.equal(openReports.body[0].reason, 'DISRESPECT');
    assert.equal(openReports.body[0].note, 'This post is unkind.');

    const filedAudit = await prisma.auditLog.findFirst({ where: { action: 'community.report_filed', targetId: adminNote.body.id } });
    assert.equal(filedAudit?.actorId, aminaId);
    // The note may hold personal details; the audit row keeps only the category.
    assert.deepEqual(filedAudit?.metadata, { reason: 'DISRESPECT' });

    const resolved = await committeeAgent
      .post(`/api/community/reports/${report.body.id}/resolve`)
      .send({ status: 'DISMISSED' })
      .expect(200);
    assert.equal(resolved.body.status, 'DISMISSED');
    assert.ok(resolved.body.reviewedAt);
    await committeeAgent.post(`/api/community/reports/${report.body.id}/resolve`).send({ status: 'RESOLVED' }).expect(409);
    await committeeAgent.post(`/api/community/reports/${report.body.id}/resolve`).send({ status: 'OPEN' }).expect(400);
    await committeeAgent.post('/api/community/reports/missing-report/resolve').send({ status: 'RESOLVED' }).expect(404);
    const resolveAudit = await prisma.auditLog.findFirst({ where: { action: 'community.report_resolved' } });
    assert.equal(resolveAudit?.actorId, committeeId);
    assert.deepEqual(resolveAudit?.metadata, { reportId: report.body.id, status: 'DISMISSED', reason: 'DISRESPECT' });

    assert.deepEqual((await committeeAgent.get('/api/community/reports').expect(200)).body, []);
    // The reporter keeps the "Reported" state even after the report is settled.
    const reportedView = await mGet('/api/community/posts?limit=5').expect(200);
    assert.equal(reportedView.body.posts.find((post: { id: string }) => post.id === adminNote.body.id).reported, true);

    // Removing posts: own only unless a moderator; open reports settle with the post.
    await mDelete(`/api/community/posts/${notice.body.id}`).expect(403);
    const removedOwn = await mDelete(`/api/community/posts/${note.body.id}`).expect(200);
    assert.equal(removedOwn.body.id, note.body.id);
    const storedNote = await prisma.post.findUniqueOrThrow({ where: { id: note.body.id } });
    assert.ok(storedNote.removedAt);
    assert.equal(storedNote.removedById, aminaId);
    await mDelete(`/api/community/posts/${note.body.id}`).expect(404);

    const reportedPost = await admin.post('/api/community/posts').send({ body: 'A post that will be reported.' }).expect(201);
    const openReport = await committeeAgent
      .post(`/api/community/posts/${reportedPost.body.id}/report`)
      .send({ reason: 'SPAM' })
      .expect(201);
    await committeeAgent.delete(`/api/community/posts/${reportedPost.body.id}`).set('Origin', ALLOWED_ORIGIN).expect(200);
    assert.deepEqual((await committeeAgent.get('/api/community/reports').expect(200)).body, []);
    const closedReport = await prisma.postReport.findUniqueOrThrow({ where: { id: openReport.body.id } });
    assert.equal(closedReport.status, 'RESOLVED');
    assert.equal(closedReport.reviewedById, committeeId);
    const removalAudit = await prisma.auditLog.findFirst({ where: { action: 'community.post_removed', targetId: reportedPost.body.id } });
    assert.equal(removalAudit?.actorId, committeeId);
    // A moderator removed someone else's post; the open report settled with it.
    assert.deepEqual(removalAudit?.metadata, { kind: 'NOTE', byAuthor: false, reportsClosed: 1 });

    const feed = await mGet('/api/community/posts?limit=10').expect(200);
    const feedIds = feed.body.posts.map((post: { id: string }) => post.id);
    assert.ok(!feedIds.includes(note.body.id));
    assert.ok(!feedIds.includes(reportedPost.body.id));
    assert.ok(feedIds.includes(adminNote.body.id));
    assert.ok(feedIds.includes(notice.body.id));
    await mDelete('/api/community/posts/missing-post').expect(404);

    const actions = new Set(
      (await admin.get('/api/admin/audit?limit=200').expect(200)).body.map((entry: { action: string }) => entry.action)
    );
    for (const action of [
      'community.post_created',
      'community.post_removed',
      'community.comment_removed',
      'community.report_filed',
      'community.report_resolved'
    ]) {
      assert.ok(actions.has(action), `missing audit action ${action}`);
    }
  });
});

test('projects, events, giving, messages and notifications', async (t) => {
  const aminaCookie = await sessionCookieFor(aminaId);
  const asAmina = (method: 'get' | 'post', url: string, body?: Record<string, unknown>) => {
    const req = request(server())[method](url).set('Cookie', aminaCookie);
    return (method === 'post' ? req.set('Origin', ALLOWED_ORIGIN) : req).send(body);
  };
  const aminaGet = (url: string) => asAmina('get', url);
  const aminaPost = (url: string, body: Record<string, unknown> = {}) => asAmina('post', url, body);
  const inDays = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString();

  await t.test('projects: list, detail, committee updates and notifications', async () => {
    await request(server()).get('/api/projects').expect(401);

    const list = await aminaGet('/api/projects').expect(200);
    assert.equal(list.body.projects.length, 5);
    assert.deepEqual(
      list.body.projects.map((project: { id: string }) => project.id).sort(),
      ['prj-community', 'prj-education', 'prj-health', 'prj-masjid', 'prj-water']
    );
    const community = list.body.projects.find((project: { id: string }) => project.id === 'prj-community');
    assert.equal(community.title, 'Family Community Development Centre');
    assert.equal(community.raisedMinor, 0);
    assert.equal(community.contributors, 0);
    assert.equal(community.targetMinor, 1_000_000);
    assert.equal(community.budgetItems, undefined);

    const completed = await aminaGet('/api/projects?status=COMPLETED').expect(200);
    assert.deepEqual(completed.body.projects.map((project: { id: string }) => project.id), ['prj-masjid']);
    await aminaGet('/api/projects?status=PUBLISHED').expect(400);

    const water = await aminaGet('/api/projects/prj-water').expect(200);
    assert.equal(water.body.budgetItems.length, 3);
    assert.deepEqual(water.body.budgetItems.map((item: { label: string }) => item.label), [
      'Survey and drilling',
      'Solar pump and panels',
      'Tank, piping and water points'
    ]);
    assert.equal(water.body.budgetItems[0].amountMinor, 210_000);
    assert.equal(water.body.updates[0].title, 'Water flowing at the first point');
    assert.equal(water.body.updates[0].authorName, null);
    assert.equal(water.body.updates[0].authorRole, null);
    assert.equal(water.body.raisedMinor, 0);
    await aminaGet('/api/projects/missing-project').expect(404);

    // Only the committee and super admins post official updates.
    await aminaPost('/api/projects/prj-water/updates', { kind: 'Progress', title: 'Pump tested', body: 'Tested today.' }).expect(403);
    await committeeAgent
      .post('/api/projects/prj-water/updates')
      .send({ kind: 'Progress', title: '  ', body: 'Tested today.' })
      .expect(400);
    await committeeAgent
      .post('/api/projects/prj-water/updates')
      .send({ kind: 'Progress', title: 'Pump tested', body: 'ok' })
      .expect(400);
    await committeeAgent
      .post('/api/projects/prj-water/updates')
      .send({ kind: 'Progress', title: 'Pump tested', body: 'The pump was tested today.', pinned: true })
      .expect(400);
    await committeeAgent
      .post('/api/projects/missing-project/updates')
      .send({ kind: 'Progress', title: 'Pump tested', body: 'The pump was tested today.' })
      .expect(404);

    const update = await committeeAgent
      .post('/api/projects/prj-water/updates')
      .send({ kind: ' Progress ', title: '  Pump tested  ', body: '  The solar pump was tested today and is working.  ' })
      .expect(201);
    assert.equal(update.body.kind, 'Progress');
    assert.equal(update.body.title, 'Pump tested');
    assert.equal(update.body.body, 'The solar pump was tested today and is working.');
    assert.equal(update.body.authorName, 'Yusuf Said');
    assert.equal(update.body.authorRole, 'COMMITTEE');

    const detail = await aminaGet('/api/projects/prj-water').expect(200);
    assert.equal(detail.body.updates[0].title, 'Pump tested');
    assert.equal(detail.body.updates.length, 2);

    const projectNotification = await prisma.notification.findFirst({
      where: { userId: aminaId, kind: 'PROJECTS', title: 'Pump tested' }
    });
    assert.ok(projectNotification);
    assert.equal(projectNotification.link, '/projects/prj-water');
    assert.match(projectNotification.body, /^Clean Water for Mtwapa Households — The solar pump was tested/);
    const updateAudit = await prisma.auditLog.findFirst({ where: { action: 'project.update_posted', targetId: 'prj-water' } });
    assert.equal(updateAudit?.actorId, committeeId);
    assert.deepEqual(updateAudit?.metadata, { kind: 'Progress', role: 'COMMITTEE' });
  });

  await t.test('events: member suggestions, moderation, RSVPs, capacity and cancellation', async () => {
    await request(server()).get('/api/events').expect(401);

    const initial = await aminaGet('/api/events').expect(200);
    const seededIds = initial.body.events.map((event: { id: string }) => event.id);
    assert.ok(seededIds.includes('evt-gathering'));
    assert.ok(seededIds.includes('evt-ramadan'));
    const gathering = initial.body.events.find((event: { id: string }) => event.id === 'evt-gathering');
    assert.equal(gathering.allDay, false);
    assert.equal(gathering.myRsvp, null);
    assert.equal(gathering.canManage, false);
    assert.equal(gathering.mine, false);

    const startsAt = inDays(10);
    await aminaPost('/api/events', { title: 'X', venue: 'Masjid', tag: 'Religious', startsAt, allDay: false }).expect(400);
    await aminaPost('/api/events', { title: 'Test iftar', venue: 'Masjid', tag: 'Religious', startsAt, allDay: false, capacity: 0 }).expect(400);
    await aminaPost('/api/events', { title: 'Test iftar', venue: 'Masjid', tag: 'Religious', startsAt, allDay: false, reminder: true }).expect(400);
    await aminaPost('/api/events', { title: 'Test iftar', venue: 'Masjid', tag: 'Religious', startsAt, allDay: false, capacity: 2.5 }).expect(400);
    await aminaPost('/api/events', { title: 'Old iftar', venue: 'Masjid', tag: 'Religious', startsAt: new Date(Date.now() - 86_400_000).toISOString(), allDay: false }).expect(400);
    await aminaPost('/api/events', { title: 'Old iftar', venue: 'Masjid', tag: 'Religious', startsAt: 'not-a-date', allDay: false }).expect(400);

    const suggested = await aminaPost('/api/events', {
      title: '  Community iftar  ',
      venue: ' Jamnagar House Masjid ',
      tag: ' Religious ',
      startsAt,
      allDay: false,
      description: '  Bring a dish if you can.  ',
      capacity: 2
    }).expect(201);
    const eventId = suggested.body.id as string;
    assert.equal(suggested.body.title, 'Community iftar');
    assert.equal(suggested.body.venue, 'Jamnagar House Masjid');
    assert.equal(suggested.body.status, 'PROPOSED');
    assert.equal(suggested.body.publishedAt, null);
    assert.equal(suggested.body.description, 'Bring a dish if you can.');
    assert.equal(suggested.body.capacity, 2);
    assert.equal(suggested.body.mine, true);
    assert.equal(suggested.body.canManage, false);
    assert.equal(suggested.body.createdByName, 'Amina Abdalla');
    assert.deepEqual(
      [suggested.body.attending, suggested.body.maybe, suggested.body.unable, suggested.body.myRsvp],
      [0, 0, 0, null]
    );

    // Pending suggestions are visible to their author and to moderators only.
    assert.ok((await aminaGet('/api/events').expect(200)).body.events.some((event: { id: string }) => event.id === eventId));
    const fromCommittee = await committeeAgent.get('/api/events').expect(200);
    assert.ok(fromCommittee.body.events.some((event: { id: string }) => event.id === eventId));
    await aminaPost(`/api/events/${eventId}/rsvp`, { status: 'ATTENDING' }).expect(409);
    await aminaPost(`/api/events/${eventId}/publish`).expect(403);
    await aminaPost(`/api/events/${eventId}/rsvp`, { status: 'GOING' }).expect(400);
    await aminaPost('/api/events/missing-event/rsvp', { status: 'ATTENDING' }).expect(404);

    const beforePublishNotifications = await prisma.notification.count({ where: { title: { contains: 'Community iftar' } } });
    assert.equal(beforePublishNotifications, 0);

    const published = await committeeAgent.post(`/api/events/${eventId}/publish`).send({}).expect(200);
    assert.equal(published.body.status, 'PUBLISHED');
    assert.ok(published.body.publishedAt);
    assert.equal(published.body.canManage, true);
    await committeeAgent.post(`/api/events/${eventId}/publish`).send({}).expect(409);
    await committeeAgent.post('/api/events/missing-event/publish').send({}).expect(404);

    const publishAudit = await prisma.auditLog.findFirst({ where: { action: 'event.published', targetId: eventId } });
    assert.equal(publishAudit?.actorId, committeeId);
    assert.deepEqual(publishAudit?.metadata, { suggested: true });
    const eventNotice = await prisma.notification.findFirst({
      where: { userId: aminaId, kind: 'EVENTS', title: 'New family event: Community iftar' }
    });
    assert.ok(eventNotice);
    assert.equal(eventNotice.link, '/events');
    assert.match(eventNotice.body, /Jamnagar House Masjid$/);

    // A second member, for capacity and visibility checks.
    const other = await inviteAndRegister(admin, {
      phone: '+254766000006',
      fullName: 'Treasurer Test',
      role: Role.TREASURER,
      password: 'Treasurer-pass-2026'
    });
    const otherId = other.user.id as string;
    await admin.post(`/api/admin/approvals/${otherId}/approve`).expect(200);
    const otherAgent = await cookieClient(otherId);

    const attending1 = await aminaPost(`/api/events/${eventId}/rsvp`, { status: 'ATTENDING' }).expect(200);
    assert.deepEqual([attending1.body.attending, attending1.body.maybe, attending1.body.myRsvp], [1, 0, 'ATTENDING']);
    // Repeating the same answer is idempotent.
    const attendingAgain = await aminaPost(`/api/events/${eventId}/rsvp`, { status: 'ATTENDING' }).expect(200);
    assert.equal(attendingAgain.body.attending, 1);

    const attending2 = await otherAgent.post(`/api/events/${eventId}/rsvp`).send({ status: 'ATTENDING' }).expect(200);
    assert.equal(attending2.body.attending, 2);
    // The event is full for a new attendee, but not for a "maybe".
    await admin.post(`/api/events/${eventId}/rsvp`).send({ status: 'ATTENDING' }).expect(409);
    const maybeAdmin = await admin.post(`/api/events/${eventId}/rsvp`).send({ status: 'MAYBE' }).expect(200);
    assert.equal(maybeAdmin.body.maybe, 1);
    assert.equal(maybeAdmin.body.myRsvp, 'MAYBE');

    // Someone already attending can change their mind without losing their place.
    const aminaMaybe = await aminaPost(`/api/events/${eventId}/rsvp`, { status: 'MAYBE' }).expect(200);
    assert.deepEqual([aminaMaybe.body.attending, aminaMaybe.body.maybe], [1, 2]);
    const adminBack = await admin.post(`/api/events/${eventId}/rsvp`).send({ status: 'ATTENDING' }).expect(200);
    assert.deepEqual([adminBack.body.attending, adminBack.body.maybe], [2, 1]);
    assert.equal(adminBack.body.myRsvp, 'ATTENDING');

    // Only the committee, super admins or the author may cancel.
    await otherAgent.post(`/api/events/${eventId}/cancel`).send({}).expect(403);
    const cancelled = await committeeAgent.post(`/api/events/${eventId}/cancel`).send({}).expect(200);
    assert.equal(cancelled.body.status, 'CANCELLED');
    await committeeAgent.post(`/api/events/${eventId}/cancel`).send({}).expect(409);
    const cancelAudit = await prisma.auditLog.findFirst({ where: { action: 'event.cancelled', targetId: eventId } });
    assert.equal(cancelAudit?.actorId, committeeId);
    assert.deepEqual(cancelAudit?.metadata, { wasPublished: true });
    const cancelledNotice = await prisma.notification.findFirst({
      where: { userId: aminaId, kind: 'EVENTS', title: 'Cancelled: Community iftar' }
    });
    assert.ok(cancelledNotice, 'member who answered maybe is told about the cancellation');
    assert.ok(await prisma.notification.findFirst({ where: { userId: adminId, title: 'Cancelled: Community iftar' } }));
    assert.equal(await prisma.notification.findFirst({ where: { userId: committeeId, title: 'Cancelled: Community iftar' } }), null);
    await aminaPost(`/api/events/${eventId}/rsvp`, { status: 'ATTENDING' }).expect(409);

    // A member can withdraw their own pending suggestion quietly (no audit row).
    const second = await aminaPost('/api/events', {
      title: 'Iftar planning',
      venue: 'Committee room',
      tag: 'Committee',
      startsAt: inDays(12),
      allDay: true
    }).expect(201);
    assert.equal(second.body.allDay, true);
    assert.equal(second.body.capacity, null);
    const withdrawn = await aminaPost(`/api/events/${second.body.id}/cancel`).expect(200);
    assert.equal(withdrawn.body.status, 'CANCELLED');
    assert.equal(await prisma.auditLog.findFirst({ where: { action: 'event.cancelled', targetId: second.body.id } }), null);

    // Committee suggestions publish at once, with allDay accepted and no notification to the actor.
    const immediate = await committeeAgent
      .post('/api/events')
      .send({ title: 'Monthly Jammat meeting', venue: 'Committee room', tag: 'Committee', startsAt: inDays(14), allDay: false })
      .expect(201);
    assert.equal(immediate.body.status, 'PUBLISHED');
    assert.ok(immediate.body.publishedAt);
    assert.ok(await prisma.notification.findFirst({ where: { userId: aminaId, title: 'New family event: Monthly Jammat meeting' } }));
    assert.equal(await prisma.notification.findFirst({ where: { userId: committeeId, title: 'New family event: Monthly Jammat meeting' } }), null);
  });

  let treasurerId = '';
  let treasurer: Awaited<ReturnType<typeof cookieClient>>;
  let zakatId = '';
  let zakatReference = '';
  let sadaqahId = '';
  let projectGiftId = '';

  await t.test('giving: separate funds, manual "I have paid" flow and treasurer-only confirmation', async () => {
    await request(server()).get('/api/giving/causes').expect(401);

    const causes = await aminaGet('/api/giving/causes').expect(200);
    assert.equal(causes.body.causes.length, 7);
    assert.deepEqual(causes.body.causes[0], {
      id: 'cause-welfare',
      name: 'Family welfare',
      description: 'Direct support for Jamnagar families through illness, bereavement or hardship.'
    });
    for (const cause of causes.body.causes) {
      assert.equal(cause.raised, undefined);
      assert.equal(cause.contributors, undefined);
    }

    const instructions = await aminaGet('/api/giving/instructions').expect(200);
    assert.deepEqual(instructions.body, {
      paybill: null,
      till: null,
      bankName: null,
      bankAccountName: null,
      bankAccountNumber: null,
      bankBranch: null,
      bankSwift: null
    });

    // Zakat: its own fund, never assigned to a cause or project.
    await aminaPost('/api/giving/contributions', { fundKind: 'ZAKAT', amountMinor: 5000, method: 'MPESA', causeId: 'cause-welfare' }).expect(400);
    await aminaPost('/api/giving/contributions', { fundKind: 'ZAKAT', amountMinor: 5000, method: 'MPESA', projectId: 'prj-water' }).expect(400);
    // Sadaqah needs an active cause; projects need an open project.
    await aminaPost('/api/giving/contributions', { fundKind: 'SADAQAH', amountMinor: 5000, method: 'MPESA' }).expect(400);
    await aminaPost('/api/giving/contributions', { fundKind: 'SADAQAH', amountMinor: 5000, method: 'MPESA', causeId: 'missing-cause' }).expect(400);
    await aminaPost('/api/giving/contributions', { fundKind: 'SADAQAH', amountMinor: 5000, method: 'MPESA', causeId: 'cause-welfare', projectId: 'prj-water' }).expect(400);
    await aminaPost('/api/giving/contributions', { fundKind: 'PROJECT', amountMinor: 5000, method: 'MPESA' }).expect(400);
    await aminaPost('/api/giving/contributions', { fundKind: 'PROJECT', amountMinor: 5000, method: 'MPESA', projectId: 'missing-project' }).expect(400);
    await aminaPost('/api/giving/contributions', { fundKind: 'PROJECT', amountMinor: 5000, method: 'MPESA', projectId: 'prj-masjid' }).expect(400);
    // Amount, method and vocabulary checks.
    await aminaPost('/api/giving/contributions', { fundKind: 'ZAKAT', amountMinor: 99, method: 'MPESA' }).expect(400);
    await aminaPost('/api/giving/contributions', { fundKind: 'ZAKAT', amountMinor: 10_000_001, method: 'MPESA' }).expect(400);
    await aminaPost('/api/giving/contributions', { fundKind: 'ZAKAT', amountMinor: 500.5, method: 'MPESA' }).expect(400);
    await aminaPost('/api/giving/contributions', { fundKind: 'ZAKAT', amountMinor: '5000', method: 'MPESA' }).expect(400);
    await aminaPost('/api/giving/contributions', { fundKind: 'ZAKAT', amountMinor: 5000, method: 'CARD' }).expect(400);
    await aminaPost('/api/giving/contributions', { fundKind: 'ZAKAT', amountMinor: 5000, method: 'MPESA', frequency: 'DAILY' }).expect(400);
    await aminaPost('/api/giving/contributions', { fundKind: 'ZAKAT', amountMinor: 5000, method: 'MPESA', currency: 'USD' }).expect(400);
    await aminaPost('/api/giving/contributions', { fundKind: 'ZAKAT', amountMinor: 5000, method: 'MPESA', note: 'x'.repeat(281) }).expect(400);

    const zakat = await aminaPost('/api/giving/contributions', { fundKind: 'ZAKAT', amountMinor: 5000, method: 'MPESA', note: '  Ramadan zakat  ' }).expect(201);
    zakatId = zakat.body.id;
    zakatReference = zakat.body.reference;
    assert.match(zakatReference, /^JBJ-[0-9A-F]{10}$/);
    assert.equal(zakat.body.status, 'AWAITING_PAYMENT');
    assert.equal(zakat.body.fundKind, 'ZAKAT');
    assert.equal(zakat.body.cause, null);
    assert.equal(zakat.body.project, null);
    assert.equal(zakat.body.amountMinor, 5000);
    assert.equal(zakat.body.currency, 'GBP');
    assert.equal(zakat.body.frequency, 'ONE_OFF');
    assert.equal(zakat.body.method, 'MPESA');
    assert.equal(zakat.body.note, 'Ramadan zakat');
    assert.equal(zakat.body.receiptNumber, null);
    assert.equal(zakat.body.paymentReference, null);

    const sadaqah = await aminaPost('/api/giving/contributions', {
      fundKind: 'SADAQAH',
      causeId: 'cause-welfare',
      amountMinor: 2500,
      method: 'MPESA',
      frequency: 'MONTHLY'
    }).expect(201);
    sadaqahId = sadaqah.body.id;
    assert.equal(sadaqah.body.fundKind, 'SADAQAH');
    assert.deepEqual(sadaqah.body.cause, { id: 'cause-welfare', name: 'Family welfare' });
    assert.equal(sadaqah.body.project, null);
    assert.equal(sadaqah.body.frequency, 'MONTHLY');
    assert.notEqual(sadaqah.body.reference, zakatReference);

    const projectGift = await aminaPost('/api/giving/contributions', {
      fundKind: 'PROJECT',
      projectId: 'prj-water',
      amountMinor: 3000,
      method: 'BANK',
      note: 'For the solar pump'
    }).expect(201);
    projectGiftId = projectGift.body.id;
    assert.deepEqual(projectGift.body.project, { id: 'prj-water', title: 'Clean Water for Mtwapa Households' });
    assert.equal(projectGift.body.cause, null);

    const mine = await aminaGet('/api/giving/contributions/mine').expect(200);
    assert.deepEqual(
      mine.body.contributions.map((row: { id: string }) => row.id),
      [projectGiftId, sadaqahId, zakatId]
    );
    for (const row of mine.body.contributions) assert.equal(row.giver, undefined);

    // The queue is treasurer-only: not members, not committee, and not super admins
    // (Zakat must stay visible only to the giver and the treasurer).
    await aminaGet('/api/giving/queue').expect(403);
    await committeeAgent.get('/api/giving/queue').expect(403);
    await admin.get('/api/giving/queue').expect(403);

    const invitedTreasurer = await inviteAndRegister(admin, {
      phone: '+254777000007',
      fullName: 'Halima Treasurer',
      role: Role.TREASURER,
      password: 'Treasurer-pass-2026'
    });
    treasurerId = invitedTreasurer.user.id as string;
    await admin.post(`/api/admin/approvals/${treasurerId}/approve`).expect(200);
    treasurer = await cookieClient(treasurerId);

    const emptyQueue = await treasurer.get('/api/giving/queue').expect(200);
    assert.deepEqual(emptyQueue.body, { contributions: [] });
    await treasurer.get('/api/giving/contributions/mine').expect(200).expect((res) => {
      assert.deepEqual(res.body, { contributions: [] });
    });

    // "I have paid": owned gifts only, reference required, one claim at a time.
    await treasurer.post(`/api/giving/contributions/${zakatId}/paid`).send({ paymentReference: 'NOT-MINE-123' }).expect(404);
    await aminaPost(`/api/giving/contributions/${zakatId}/paid`, { paymentReference: 'ab' }).expect(400);
    await aminaPost(`/api/giving/contributions/${zakatId}/paid`, { paymentReference: 'TXN123456', amountMinor: 100 }).expect(400);
    await treasurer.post(`/api/giving/contributions/${sadaqahId}/confirm`).send({}).expect(409);

    const zakatPaid = await aminaPost(`/api/giving/contributions/${zakatId}/paid`, { paymentReference: '  TXN123456  ' }).expect(200);
    assert.equal(zakatPaid.body.status, 'AWAITING_CONFIRMATION');
    assert.equal(zakatPaid.body.paymentReference, 'TXN123456');
    assert.ok(zakatPaid.body.paidAt);
    assert.equal(zakatPaid.body.receiptNumber, null);
    await aminaPost(`/api/giving/contributions/${zakatId}/paid`, { paymentReference: 'TXN999999' }).expect(409);

    const sadaqahPaid = await aminaPost(`/api/giving/contributions/${sadaqahId}/paid`, { paymentReference: 'BANK-778899' }).expect(200);
    assert.equal(sadaqahPaid.body.status, 'AWAITING_CONFIRMATION');
    const projectPaid = await aminaPost(`/api/giving/contributions/${projectGiftId}/paid`, { paymentReference: 'SJ12AB34CD', note: 'Paid at the bank counter' }).expect(200);
    assert.equal(projectPaid.body.status, 'AWAITING_CONFIRMATION');
    assert.equal(projectPaid.body.note, 'Paid at the bank counter');

    // The treasurer is notified of each claim, with the details needed to match it.
    const queueNotices = await prisma.notification.findMany({
      where: { userId: treasurerId, kind: 'GIVING', title: 'Gift waiting for confirmation' }
    });
    assert.equal(queueNotices.length, 3);
    assert.ok(queueNotices.some((notice) => /Amina Abdalla says they have paid £50\.00 for the Family Zakat fund \(M-Pesa, ref TXN123456\)/.test(notice.body)));
    assert.ok(queueNotices.every((notice) => notice.link === '/give'));

    const queue = await treasurer.get('/api/giving/queue').expect(200);
    assert.equal(queue.body.contributions.length, 3);
    assert.deepEqual(
      queue.body.contributions.map((row: { id: string }) => row.id),
      [zakatId, sadaqahId, projectGiftId]
    );
    const queuedZakat = queue.body.contributions.find((row: { id: string }) => row.id === zakatId);
    assert.equal(queuedZakat.giver.fullName, 'Amina Abdalla');
    assert.equal(queuedZakat.giver.phone, MEMBER_PHONE);
    assert.equal(queuedZakat.giver.branch, 'Mombasa');
    assert.equal(queuedZakat.reference, zakatReference);

    // Zakat confirmation: receipt, one append-only ledger row, private audit row.
    const zakatConfirmed = await treasurer.post(`/api/giving/contributions/${zakatId}/confirm`).send({}).expect(200);
    assert.equal(zakatConfirmed.body.status, 'CONFIRMED');
    assert.equal(zakatConfirmed.body.receiptNumber, `RCPT-${zakatReference}`);
    assert.ok(zakatConfirmed.body.confirmedAt);
    assert.equal(zakatConfirmed.body.confirmedBy, undefined);
    await treasurer.post(`/api/giving/contributions/${zakatId}/confirm`).send({}).expect(409);
    await treasurer.post(`/api/giving/contributions/${zakatId}/decline`).send({}).expect(409);
    await aminaPost(`/api/giving/contributions/${zakatId}/paid`, { paymentReference: 'TXN123456' }).expect(409);

    const zakatEntry = await prisma.ledgerEntry.findUniqueOrThrow({ where: { contributionId: zakatId } });
    assert.equal(zakatEntry.fundKind, 'ZAKAT');
    assert.equal(zakatEntry.causeId, null);
    assert.equal(zakatEntry.projectId, null);
    assert.equal(zakatEntry.type, 'CONTRIBUTION');
    assert.equal(zakatEntry.amountMinor, 5000);
    assert.equal(zakatEntry.currency, 'GBP');
    assert.equal(zakatEntry.userId, aminaId);
    assert.equal(zakatEntry.createdById, treasurerId);

    const zakatAudit = await prisma.auditLog.findFirst({ where: { action: 'giving.confirmed', targetId: zakatId } });
    assert.equal(zakatAudit?.actorId, treasurerId);
    assert.equal(zakatAudit?.metadata, null, 'a Zakat audit row must not reveal the fund or the amount');
    const confirmedNotice = await prisma.notification.findFirst({
      where: { userId: aminaId, kind: 'GIVING', title: `Gift confirmed · RCPT-${zakatReference}` }
    });
    assert.ok(confirmedNotice);
    assert.match(confirmedNotice.body, /£50\.00 for the Family Zakat fund is confirmed and recorded\. Receipt RCPT-JBJ-[0-9A-F]{10}\./);

    // Project confirmation: the ledger row lands on prj-water and nowhere else.
    await treasurer.post(`/api/giving/contributions/${projectGiftId}/decline`).send({ reason: 'Wrong code' }).expect(200)
      .expect((res) => assert.equal(res.body.status, 'DECLINED'));
    // (Project gift above was declined; confirm a fresh project gift below to test project totals.)
    assert.equal((await aminaGet('/api/projects/prj-water').expect(200)).body.raisedMinor, 0);

    // Sadaqah decline, reason, notification and resubmission with a corrected reference.
    const declined = await treasurer.post(`/api/giving/contributions/${sadaqahId}/decline`).send({ reason: '  No transfer with that reference.  ' }).expect(200);
    assert.equal(declined.body.status, 'DECLINED');
    assert.equal(declined.body.declineReason, 'No transfer with that reference.');
    assert.ok(declined.body.declinedAt);
    assert.equal(declined.body.receiptNumber, null);
    assert.equal(await prisma.ledgerEntry.findUnique({ where: { contributionId: sadaqahId } }), null);
    const declineAudit = await prisma.auditLog.findFirst({ where: { action: 'giving.declined', targetId: sadaqahId } });
    assert.equal(declineAudit?.actorId, treasurerId);
    assert.deepEqual(declineAudit?.metadata, { fundKind: 'SADAQAH' });
    const declineNotice = await prisma.notification.findMany({
      where: { userId: aminaId, kind: 'GIVING', title: 'Gift payment could not be matched' }
    });
    assert.ok(declineNotice.some((notice) => /No transfer with that reference\./.test(notice.body)));
    await treasurer.post(`/api/giving/contributions/${sadaqahId}/decline`).send({}).expect(409);

    const resubmitted = await aminaPost(`/api/giving/contributions/${sadaqahId}/paid`, { paymentReference: 'BANK-778900', note: '  Corrected reference  ' }).expect(200);
    assert.equal(resubmitted.body.status, 'AWAITING_CONFIRMATION');
    assert.equal(resubmitted.body.paymentReference, 'BANK-778900');
    assert.equal(resubmitted.body.note, 'Corrected reference');
    assert.equal(resubmitted.body.declineReason, null);
    assert.equal(resubmitted.body.declinedAt, null);
    const confirmedSadaqah = await treasurer.post(`/api/giving/contributions/${sadaqahId}/confirm`).send({}).expect(200);
    assert.equal(confirmedSadaqah.body.status, 'CONFIRMED');
    assert.equal(confirmedSadaqah.body.receiptNumber, `RCPT-${confirmedSadaqah.body.reference}`);
    const sadaqahEntry = await prisma.ledgerEntry.findUniqueOrThrow({ where: { contributionId: sadaqahId } });
    assert.equal(sadaqahEntry.fundKind, 'SADAQAH');
    assert.equal(sadaqahEntry.causeId, 'cause-welfare');
    assert.equal(sadaqahEntry.projectId, null);

    // A fresh project gift confirms and counts on prj-water (Zakat and Sadaqah do not).
    const projectGift2 = await aminaPost('/api/giving/contributions', {
      fundKind: 'PROJECT',
      projectId: 'prj-water',
      amountMinor: 3000,
      method: 'BANK'
    }).expect(201);
    await aminaPost(`/api/giving/contributions/${projectGift2.body.id}/paid`, { paymentReference: 'SJ99ZZ88YY' }).expect(200);
    const confirmedProject = await treasurer.post(`/api/giving/contributions/${projectGift2.body.id}/confirm`).send({}).expect(200);
    assert.equal(confirmedProject.body.status, 'CONFIRMED');
    const projectAudit = await prisma.auditLog.findFirst({ where: { action: 'giving.confirmed', targetId: projectGift2.body.id } });
    assert.deepEqual(projectAudit?.metadata, { fundKind: 'PROJECT' });
    const water = await aminaGet('/api/projects/prj-water').expect(200);
    assert.equal(water.body.raisedMinor, 3000);
    assert.equal(water.body.contributors, 1);
    const otherProject = await aminaGet('/api/projects/prj-community').expect(200);
    assert.equal(otherProject.body.raisedMinor, 0);
    assert.equal(otherProject.body.contributors, 0);

    // A confirmed gift cannot be declined, and only one ledger row exists per gift.
    await treasurer.post(`/api/giving/contributions/${projectGift2.body.id}/decline`).send({}).expect(409);
    assert.equal(await prisma.ledgerEntry.count({ where: { contributionId: projectGift2.body.id } }), 1);

    const finalQueue = await treasurer.get('/api/giving/queue').expect(200);
    const queuedIds = finalQueue.body.contributions.map((row: { id: string }) => row.id);
    assert.ok(!queuedIds.includes(zakatId));
    assert.ok(!queuedIds.includes(sadaqahId));
    assert.equal(queuedIds.filter((id: string) => id === projectGift2.body.id).length, 0);

    // Super admin still cannot see the treasurer queue; audit rows for money carry no free text.
    await admin.get('/api/giving/queue').expect(403);
    const confirmedAudits = await prisma.auditLog.findMany({ where: { action: 'giving.confirmed' } });
    assert.ok(confirmedAudits.every((row) => !JSON.stringify(row.metadata ?? {}).includes('reason')));
  });

  let conversationId = '';
  let firstMessageBody = '';

  await t.test('messages: one thread per pair, unread counts, read state and notifications', async () => {
    await request(server()).get('/api/messages/conversations').expect(401);
    await request(server()).get('/api/messages/unread').expect(401);
    await aminaGet('/api/messages/conversations').expect(200).expect((res) => assert.deepEqual(res.body, { conversations: [] }));
    await aminaGet('/api/messages/unread').expect(200).expect((res) => assert.deepEqual(res.body, { unread: 0 }));

    await aminaPost('/api/messages/conversations', { memberId: aminaId }).expect(400);
    await aminaPost('/api/messages/conversations', { memberId: 'missing-member' }).expect(404);
    const rejected = await prisma.user.findUniqueOrThrow({ where: { phone: '+254744000004' }, select: { id: true } });
    await aminaPost('/api/messages/conversations', { memberId: rejected.id }).expect(404);
    await aminaPost('/api/messages/conversations', { memberId: committeeId, extra: true }).expect(400);

    const started = await aminaPost('/api/messages/conversations', { memberId: committeeId }).expect(201);
    conversationId = started.body.id;
    assert.equal(started.body.partner.id, committeeId);
    assert.equal(started.body.partner.fullName, 'Yusuf Said');
    assert.equal(started.body.partner.initials, 'YS');
    assert.equal(started.body.partner.branch, 'Mombasa');
    assert.equal(started.body.partner.phone, undefined);
    assert.equal(started.body.lastMessage, null);
    assert.equal(started.body.lastMessageAt, null);
    assert.equal(started.body.unread, 0);

    const again = await aminaPost('/api/messages/conversations', { memberId: committeeId }).expect(201);
    assert.equal(again.body.id, conversationId);
    const fromCommittee = await committeeAgent.post('/api/messages/conversations').send({ memberId: aminaId }).expect(201);
    assert.equal(fromCommittee.body.id, conversationId);

    // Someone outside the conversation cannot see it at all.
    await treasurer.get(`/api/messages/conversations/${conversationId}`).expect(404);
    await treasurer.post(`/api/messages/conversations/${conversationId}/messages`).send({ body: 'Sneaking in' }).expect(404);
    await treasurer.post(`/api/messages/conversations/${conversationId}/read`).send({}).expect(404);
    await aminaGet('/api/messages/conversations/missing-thread').expect(404);

    firstMessageBody = `Assalamu Alaikum, can you help with the water project? ${'Please advise. '.repeat(12)}`.trim();
    assert.ok(firstMessageBody.length > 120 && firstMessageBody.length <= 2000);
    await aminaPost(`/api/messages/conversations/${conversationId}/messages`, { body: '   ' }).expect(400);
    await aminaPost(`/api/messages/conversations/${conversationId}/messages`, { body: 'x'.repeat(2001) }).expect(400);
    await aminaPost(`/api/messages/conversations/${conversationId}/messages`, { body: 'Hi', attachment: 'nope' }).expect(400);
    const sent = await aminaPost(`/api/messages/conversations/${conversationId}/messages`, { body: `  ${firstMessageBody}  ` }).expect(201);
    assert.equal(sent.body.body, firstMessageBody);
    assert.equal(sent.body.mine, true);
    assert.equal(sent.body.senderId, aminaId);
    assert.equal(sent.body.conversationId, conversationId);

    // Sender has nothing unread; recipient has one and sees it in the list.
    await aminaGet('/api/messages/unread').expect(200).expect((res) => assert.deepEqual(res.body, { unread: 0 }));
    const committeeList = await committeeAgent.get('/api/messages/conversations').expect(200);
    assert.equal(committeeList.body.conversations.length, 1);
    const listed = committeeList.body.conversations[0];
    assert.equal(listed.id, conversationId);
    assert.equal(listed.partner.fullName, 'Amina Abdalla');
    assert.equal(listed.lastMessage.body, firstMessageBody);
    assert.equal(listed.lastMessage.mine, false);
    assert.equal(listed.unread, 1);
    await committeeAgent.get('/api/messages/unread').expect(200).expect((res) => assert.deepEqual(res.body, { unread: 1 }));

    const messageNotice = await prisma.notification.findFirst({
      where: { userId: committeeId, kind: 'MESSAGES', title: 'Amina Abdalla sent you a message' }
    });
    assert.ok(messageNotice);
    assert.equal(messageNotice.link, `/messages?c=${conversationId}`);
    assert.equal(messageNotice.body.length, 120);
    assert.ok(messageNotice.body.endsWith('…'));
    assert.equal(await prisma.notification.findFirst({ where: { userId: aminaId, kind: 'MESSAGES', title: 'Amina Abdalla sent you a message' } }), null);

    // Reading the thread does not happen on GET; it needs the explicit read call.
    const detail = await committeeAgent.get(`/api/messages/conversations/${conversationId}`).expect(200);
    assert.equal(detail.body.messages.length, 1);
    assert.equal(detail.body.messages[0].mine, false);
    assert.equal(detail.body.conversation.unread, 1);
    const read = await committeeAgent.post(`/api/messages/conversations/${conversationId}/read`).send({}).expect(200);
    assert.ok(read.body.readAt);
    await committeeAgent.get('/api/messages/unread').expect(200).expect((res) => assert.deepEqual(res.body, { unread: 0 }));
    const readDetail = await committeeAgent.get(`/api/messages/conversations/${conversationId}`).expect(200);
    assert.equal(readDetail.body.conversation.unread, 0);

    // Reply: roles reverse; messages stay oldest-first.
    const reply = await committeeAgent
      .post(`/api/messages/conversations/${conversationId}/messages`)
      .send({ body: '  In sha Allah, yes.  ' })
      .expect(201);
    assert.equal(reply.body.body, 'In sha Allah, yes.');
    assert.equal(reply.body.mine, true);
    await aminaGet('/api/messages/unread').expect(200).expect((res) => assert.deepEqual(res.body, { unread: 1 }));
    const aminaList = await aminaGet('/api/messages/conversations').expect(200);
    assert.equal(aminaList.body.conversations.length, 1);
    assert.equal(aminaList.body.conversations[0].partner.fullName, 'Yusuf Said');
    assert.equal(aminaList.body.conversations[0].unread, 1);
    assert.equal(aminaList.body.conversations[0].lastMessage.mine, false);
    const aminaDetail = await aminaGet(`/api/messages/conversations/${conversationId}`).expect(200);
    assert.deepEqual(aminaDetail.body.messages.map((m: { mine: boolean }) => m.mine), [true, false]);
    assert.deepEqual(aminaDetail.body.messages.map((m: { body: string }) => m.body), [firstMessageBody, 'In sha Allah, yes.']);
    assert.equal(aminaDetail.body.conversation.unread, 1);
    assert.ok(await prisma.notification.findFirst({ where: { userId: aminaId, kind: 'MESSAGES', title: 'Yusuf Said sent you a message' } }));

    await aminaPost(`/api/messages/conversations/${conversationId}/read`).expect(200);
    await aminaGet('/api/messages/unread').expect(200).expect((res) => assert.deepEqual(res.body, { unread: 0 }));
  });

  await t.test('notifications: own list, mark one, mark all, and privacy between members', async () => {
    await request(server()).get('/api/notifications').expect(401);
    await request(server()).post('/api/notifications/read-all').set('Origin', ALLOWED_ORIGIN).expect(401);

    const listed = await aminaGet('/api/notifications').expect(200);
    assert.ok(listed.body.notifications.length >= 8);
    const kinds = new Set(listed.body.notifications.map((n: { kind: string }) => n.kind));
    for (const kind of ['MEMBERSHIP', 'COMMUNITY', 'PROJECTS', 'EVENTS', 'GIVING', 'MESSAGES']) {
      assert.ok(kinds.has(kind), `missing notification kind ${kind}`);
    }
    const timestamps = listed.body.notifications.map((n: { createdAt: string }) => new Date(n.createdAt).getTime());
    assert.deepEqual(timestamps, [...timestamps].sort((a, b) => b - a));
    for (const notification of listed.body.notifications) {
      assert.equal(notification.userId, undefined);
      assert.equal(typeof notification.unread, 'boolean');
      assert.equal(notification.unread, notification.readAt === null);
    }
    const unreadBefore = listed.body.unreadCount as number;
    assert.ok(unreadBefore > 0);
    assert.equal(listed.body.notifications.filter((n: { unread: boolean }) => n.unread).length, unreadBefore);

    await aminaPost('/api/notifications/missing-notification/read').expect(404);
    const committeeNotice = await prisma.notification.findFirstOrThrow({ where: { userId: committeeId, readAt: null } });
    await aminaPost(`/api/notifications/${committeeNotice.id}/read`).expect(404);

    const target = listed.body.notifications.find((n: { unread: boolean }) => n.unread);
    const readOne = await aminaPost(`/api/notifications/${target.id}/read`).expect(200);
    assert.equal(readOne.body.unread, false);
    assert.ok(readOne.body.readAt);
    const repeatRead = await aminaPost(`/api/notifications/${target.id}/read`).expect(200);
    assert.equal(repeatRead.body.readAt, readOne.body.readAt);

    const afterOne = await aminaGet('/api/notifications').expect(200);
    assert.equal(afterOne.body.unreadCount, unreadBefore - 1);

    const readAll = await aminaPost('/api/notifications/read-all').expect(200);
    assert.equal(readAll.body.updated, unreadBefore - 1);
    await aminaPost('/api/notifications/read-all').expect(200).expect((res) => assert.deepEqual(res.body, { updated: 0 }));
    const afterAll = await aminaGet('/api/notifications').expect(200);
    assert.equal(afterAll.body.unreadCount, 0);
    assert.ok(afterAll.body.notifications.every((n: { unread: boolean; readAt: string | null }) => !n.unread && n.readAt));
    // Marking everything read for Amina left the committee member's notifications alone.
    const committeeUnread = await prisma.notification.count({ where: { userId: committeeId, readAt: null } });
    assert.ok(committeeUnread > 0);
  });
});
