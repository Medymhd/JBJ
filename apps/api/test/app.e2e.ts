import 'reflect-metadata';
import assert from 'node:assert/strict';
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
});
