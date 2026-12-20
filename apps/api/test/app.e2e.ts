import 'reflect-metadata';
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { InvitationStatus, OtpPurpose, PrismaClient, Role, UserStatus } from '@prisma/client';
import Stripe from 'stripe';
import request from 'supertest';
import { hashPassword, verifyPassword } from '../src/auth/password';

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
let noorId = '';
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
    post: (url: string) => request(server()).post(url).set('Cookie', cookie),
    put: (url: string) => request(server()).put(url).set('Cookie', cookie),
    patch: (url: string) => request(server()).patch(url).set('Cookie', cookie),
    delete: (url: string) => request(server()).delete(url).set('Cookie', cookie)
  };
}

/* ------------------------- provider stand-ins for tests ------------------------- */

interface FakeStripeSession {
  id: string;
  status: 'open' | 'complete' | 'expired';
  payment_status: 'paid' | 'unpaid';
  amount_total: number;
  currency: string;
  contributionId: string | null;
  piId: string;
  piStatus: string;
  url: string;
  expires_at: number;
  /** What the balance transaction shows once paid: settlement amount, currency and Stripe's conversion rate. */
  settlement: { amount: number; currency: string; exchangeRate: number | null } | null;
}

/**
 * A tiny stand-in for api.stripe.com: it speaks the same JSON the Stripe SDK
 * expects for Checkout Sessions, so the real SDK, the real webhook signature
 * check and the real reconciliation code all run untouched.
 */
async function startFakeStripe() {
  let seq = 0;
  let port = 0;
  const sessions = new Map<string, FakeStripeSession>();

  const serialize = (s: FakeStripeSession, expand: boolean) => {
    const pi = {
      id: s.piId,
      object: 'payment_intent',
      status: s.piStatus,
      amount: s.amount_total,
      currency: s.currency,
      latest_charge: s.settlement
        ? {
            id: `ch_${s.id}`,
            object: 'charge',
            balance_transaction: {
              id: `txn_${s.id}`,
              object: 'balance_transaction',
              amount: s.settlement.amount,
              currency: s.settlement.currency,
              exchange_rate: s.settlement.exchangeRate
            }
          }
        : null
    };
    return {
      id: s.id,
      object: 'checkout.session',
      mode: 'payment',
      status: s.status,
      payment_status: s.payment_status,
      amount_total: s.amount_total,
      currency: s.currency,
      client_reference_id: s.contributionId,
      metadata: s.contributionId ? { contributionId: s.contributionId } : {},
      url: s.status === 'open' ? s.url : null,
      expires_at: s.expires_at,
      payment_intent: expand ? pi : s.piId,
      created: Math.floor(Date.now() / 1000),
      livemode: false
    };
  };

  const server = http.createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1');
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => chunks.push(chunk));
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      const json = (status: number, body: unknown) => {
        res.writeHead(status, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(body));
      };
      if (req.method === 'POST' && url.pathname === '/v1/checkout/sessions') {
        const form = new URLSearchParams(raw);
        let unitAmount = '';
        let currency = 'kes';
        for (const [key, value] of form.entries()) {
          if (key.endsWith('[price_data][unit_amount]')) unitAmount = value;
          if (key.endsWith('[price_data][currency]')) currency = value;
        }
        seq += 1;
        const id = `cs_test_${seq}`;
        const contributionId = form.get('client_reference_id') ?? form.get('metadata[contributionId]');
        const session: FakeStripeSession = {
          id,
          status: 'open',
          payment_status: 'unpaid',
          amount_total: Number(unitAmount || 0),
          currency,
          contributionId,
          piId: `pi_test_${seq}`,
          piStatus: 'requires_payment_method',
          url: `http://127.0.0.1:${port}/checkout/${id}`,
          expires_at: Number(form.get('expires_at') ?? Math.floor(Date.now() / 1000) + 3600),
          settlement: null
        };
        sessions.set(id, session);
        json(200, serialize(session, false));
        return;
      }
      if (req.method === 'GET' && url.pathname.startsWith('/v1/checkout/sessions/')) {
        const session = sessions.get(url.pathname.split('/').pop() ?? '');
        if (!session) return json(404, { error: { type: 'invalid_request_error', message: 'No such checkout session' } });
        return json(200, serialize(session, url.search.includes('expand')));
      }
      if (req.method === 'GET' && url.pathname === '/v1/account') {
        return json(200, { id: 'acct_test_suite', object: 'account', country: 'GB', default_currency: 'gbp' });
      }
      if (req.method === 'GET' && url.pathname.startsWith('/v1/country_specs/')) {
        return json(200, {
          id: url.pathname.split('/').pop(),
          object: 'country_spec',
          default_currency: 'gbp',
          supported_payment_currencies: ['kes', 'gbp', 'usd', 'eur', 'aed', 'cad', 'aud', 'zar', 'sar', 'qar']
        });
      }
      json(404, { error: { type: 'invalid_request_error', message: 'Not found' } });
    });
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  port = (server.address() as AddressInfo).port;

  return {
    port,
    sessions,
    server,
    createSession(input: { contributionId: string; amountMinor: number; currency?: string }) {
      seq += 1;
      const id = `cs_test_${seq}`;
      const session: FakeStripeSession = {
        id,
        status: 'open',
        payment_status: 'unpaid',
        amount_total: input.amountMinor,
        currency: input.currency ?? 'kes',
        contributionId: input.contributionId,
        piId: `pi_test_${seq}`,
        piStatus: 'requires_payment_method',
        url: `http://127.0.0.1:${port}/checkout/${id}`,
        expires_at: Math.floor(Date.now() / 1000) + 3600,
        settlement: null
      };
      sessions.set(id, session);
      return session;
    },
    pay(
      sessionId: string,
      overrides: {
        amountTotal?: number;
        currency?: string;
        amountMinor?: number;
        settlement?: { amount: number; currency: string; exchangeRate?: number | null };
      } = {}
    ) {
      const session = sessions.get(sessionId);
      if (!session) throw new Error(`No fake Stripe session ${sessionId}`);
      session.status = 'complete';
      session.payment_status = 'paid';
      session.piStatus = 'succeeded';
      if (overrides.amountTotal !== undefined) session.amount_total = overrides.amountTotal;
      if (overrides.amountMinor !== undefined) session.amount_total = overrides.amountMinor;
      if (overrides.currency) session.currency = overrides.currency;
      // By default the balance settles in the charge currency (no conversion);
      // a test can say Stripe converted into KES and at what rate.
      session.settlement = overrides.settlement
        ? { amount: overrides.settlement.amount, currency: overrides.settlement.currency, exchangeRate: overrides.settlement.exchangeRate ?? null }
        : { amount: session.amount_total, currency: session.currency, exchangeRate: null };
      return session;
    }
  };
}

type FakeStripe = Awaited<ReturnType<typeof startFakeStripe>>;

let stripeSeq = 0;
/** A signed Stripe webhook delivery, computed the way Stripe signs its own. */
function signedStripeWebhook(event: Record<string, unknown>) {
  const payload = JSON.stringify(event);
  const header = Stripe.webhooks.generateTestHeaderString({ payload, secret: process.env.STRIPE_WEBHOOK_SECRET ?? '' });
  return { payload, header };
}

function stripeEvent(type: string, session: { id: string; payment_status?: string }) {
  stripeSeq += 1;
  return {
    id: `evt_test_${stripeSeq}`,
    object: 'event',
    type,
    data: { object: { id: session.id, object: 'checkout.session', payment_status: session.payment_status ?? 'paid' } }
  };
}

interface FakeDarajaPush {
  body: Record<string, unknown>;
  callbackUrl: string;
  checkoutRequestId: string;
}

/** A tiny stand-in for Safaricom's Daraja API: OAuth, STK push and STK query. */
async function startFakeDaraja() {
  let seq = 0;
  let port = 0;
  const pushes: FakeDarajaPush[] = [];
  const queryStates = new Map<string, 'success' | 'pending' | 'cancelled'>();
  let tokenRequests = 0;

  const server = http.createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1');
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => chunks.push(chunk));
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      const body = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
      const json = (status: number, payload: unknown) => {
        res.writeHead(status, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(payload));
      };

      if (req.method === 'GET' && url.pathname === '/oauth/v1/generate') {
        tokenRequests += 1;
        if (!req.headers.authorization?.startsWith('Basic ')) {
          return json(401, { errorMessage: 'Invalid credentials' });
        }
        return json(200, { access_token: 'fake-access-token', expires_in: '3599' });
      }

      if (req.method === 'POST' && url.pathname === '/mpesa/stkpush/v1/processrequest') {
        if (req.headers.authorization !== 'Bearer fake-access-token') return json(401, { errorMessage: 'Invalid token' });
        seq += 1;
        const checkoutRequestId = `ws_CO_${seq}`;
        const callbackUrl = String(body.CallBackURL ?? '');
        pushes.push({ body, callbackUrl, checkoutRequestId });
        return json(200, {
          MerchantRequestID: `mr-${seq}`,
          CheckoutRequestID: checkoutRequestId,
          ResponseCode: '0',
          ResponseDescription: 'Success. Request accepted for processing',
          CustomerMessage: 'Success. Request accepted for processing'
        });
      }

      if (req.method === 'POST' && url.pathname === '/mpesa/stkpushquery/v1/query') {
        if (req.headers.authorization !== 'Bearer fake-access-token') return json(401, { errorMessage: 'Invalid token' });
        const id = String(body.CheckoutRequestID ?? '');
        const state = queryStates.get(id) ?? 'success';
        if (state === 'pending') {
          return json(500, { requestId: 'req', errorCode: '500.001.1001', errorMessage: 'transaction is being processed' });
        }
        if (state === 'cancelled') {
          return json(200, {
            ResponseCode: '0',
            ResponseDescription: 'The service request has been accepted successfully',
            MerchantRequestID: 'mr',
            CheckoutRequestID: id,
            ResultCode: '1032',
            ResultDesc: 'Request cancelled by user'
          });
        }
        return json(200, {
          ResponseCode: '0',
          ResponseDescription: 'The service request has been accepted successfully',
          MerchantRequestID: 'mr',
          CheckoutRequestID: id,
          ResultCode: '0',
          ResultDesc: 'The service request is processed successfully.'
        });
      }

      json(404, { errorMessage: 'Not found' });
    });
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  port = (server.address() as AddressInfo).port;

  return {
    port,
    server,
    pushes,
    queryStates,
    tokenRequests: () => tokenRequests,
    /** The token at the end of a callback URL, so a test can deliver a callback to the right attempt. */
    callbackPath(push: FakeDarajaPush) {
      return new URL(push.callbackUrl).pathname;
    }
  };
}

type FakeDaraja = Awaited<ReturnType<typeof startFakeDaraja>>;

function stkCallback(input: {
  checkoutRequestId: string;
  resultCode: number;
  resultDesc?: string;
  amountMinor?: number;
  receipt?: string;
  phone?: string;
}) {
  const items: { Name: string; Value: string | number }[] = [];
  if (input.resultCode === 0) {
    if (input.amountMinor !== undefined) items.push({ Name: 'Amount', Value: input.amountMinor / 100 });
    if (input.receipt !== undefined) items.push({ Name: 'MpesaReceiptNumber', Value: input.receipt });
    items.push({ Name: 'TransactionDate', Value: 20261219093000 });
    items.push({ Name: 'PhoneNumber', Value: Number(input.phone ?? '254712345678') });
  }
  return {
    Body: {
      stkCallback: {
        MerchantRequestID: 'mr-1',
        CheckoutRequestID: input.checkoutRequestId,
        ResultCode: input.resultCode,
        ResultDesc: input.resultDesc ?? (input.resultCode === 0 ? 'The process has been successfully completed.' : 'Request cancelled by user'),
        ...(items.length > 0 ? { CallbackMetadata: { Item: items } } : {})
      }
    }
  };
}

/**
 * A tiny stand-in for the daily market feeds: Frankfurter's CBK rates (quoted
 * per KES) and gold-api.com spot XAU/XAG. Tests never touch the real network.
 */
async function startFakeMarket() {
  const kesPerUnit: Record<string, number> = {
    AED: 40.5,
    AUD: 90,
    CAD: 105,
    EUR: 158.25,
    GBP: 188.6,
    INR: 1.75,
    SAR: 39.5,
    TZS: 0.05,
    UGX: 0.03,
    USD: 145,
    ZAR: 7.5
  };
  const flags = {
    failFx: false,
    failSpotGold: false,
    failSpotSilver: false,
    failGold: false,
    failSilver: false,
    xau: 3657.75,
    xag: 42.906502
  };
  let requests = 0;
  let fxDate = '2026-12-20';
  const server = http.createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1');
    const json = (status: number, payload: unknown) => {
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(payload));
    };
    if (req.method === 'GET' && url.pathname === '/v2/rates') {
      requests += 1;
      if (flags.failFx) return json(503, { error: 'feed down' });
      if (url.searchParams.get('base') !== 'KES' || url.searchParams.get('providers') !== 'cbk') {
        return json(400, { error: 'unexpected request' });
      }
      const quotes = (url.searchParams.get('quotes') ?? '').split(',').filter(Boolean);
      const rows = quotes
        .filter((quote) => quote in kesPerUnit)
        .map((quote) => ({
          date: fxDate,
          base: 'KES',
          quote,
          // Frankfurter publishes quote-per-KES; keep full precision so 1/rate round-trips to the exact KES rate.
          rate: 1 / kesPerUnit[quote]!
        }));
      return json(200, rows);
    }
    if (req.method === 'GET' && (url.pathname === '/v1/spot/XAU-USD-SPOT' || url.pathname === '/v1/spot/XAG-USD-SPOT')) {
      requests += 1;
      const gold = url.pathname.includes('XAU');
      if (gold && flags.failSpotGold) return json(503, { error: 'primary feed down' });
      if (!gold && flags.failSpotSilver) return json(503, { error: 'primary feed down' });
      return json(200, {
        symbol: gold ? 'XAU' : 'XAG',
        quote_currency: 'USD',
        unit: 'troy_ounce',
        contract_type: 'spot',
        price: String(gold ? flags.xau : flags.xag),
        is_stale: false,
        computed_at: '2026-12-20T06:40:00.000Z',
        delayed_minutes: 15
      });
    }
    if (req.method === 'GET' && (url.pathname === '/price/XAU' || url.pathname === '/price/XAG')) {
      requests += 1;
      const gold = url.pathname === '/price/XAU';
      if (gold && flags.failGold) return json(503, { error: 'fallback feed down' });
      if (!gold && flags.failSilver) return json(503, { error: 'fallback feed down' });
      return json(200, {
        currency: 'USD',
        name: gold ? 'Gold' : 'Silver',
        price: gold ? flags.xau : flags.xag,
        symbol: gold ? 'XAU' : 'XAG',
        updatedAt: '2026-12-20T06:40:00.000Z'
      });
    }
    return json(404, { error: 'not found' });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return {
    port: (server.address() as AddressInfo).port,
    server,
    flags,
    kesPerUnit,
    requests: () => requests,
    setFxDate: (value: string) => {
      fxDate = value;
    }
  };
}

type FakeMarket = Awaited<ReturnType<typeof startFakeMarket>>;

let fakeStripe: FakeStripe;
let fakeDaraja: FakeDaraja;
let fakeMarket: FakeMarket;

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

  // Automatic channels point at local stand-ins: the real Stripe SDK, webhook
  // signature check and Daraja HTTP calls are exercised without any network.
  fakeStripe = await startFakeStripe();
  fakeDaraja = await startFakeDaraja();
  fakeMarket = await startFakeMarket();
  process.env.MARKET_PRICES_AUTO = 'false';
  process.env.MARKET_FX_API_BASE = `http://127.0.0.1:${fakeMarket.port}`;
  process.env.MARKET_METALS_API_BASE = `http://127.0.0.1:${fakeMarket.port}`;
  process.env.MARKET_METALS_FALLBACK_API_BASE = `http://127.0.0.1:${fakeMarket.port}`;
  process.env.STRIPE_SECRET_KEY = 'sk_test_fake_for_suite';
  process.env.STRIPE_WEBHOOK_SECRET = 'whsec_fake_for_suite';
  process.env.STRIPE_API_BASE = `http://127.0.0.1:${fakeStripe.port}`;
  process.env.DARAJA_ENV = 'sandbox';
  process.env.DARAJA_CONSUMER_KEY = 'fake-consumer-key';
  process.env.DARAJA_CONSUMER_SECRET = 'fake-consumer-secret';
  process.env.DARAJA_SHORTCODE = '174379';
  process.env.DARAJA_PASSKEY = 'fake-passkey';
  process.env.DARAJA_STK_TYPE = 'paybill';
  process.env.DARAJA_API_BASE = `http://127.0.0.1:${fakeDaraja.port}`;
  process.env.DARAJA_CALLBACK_BASE = 'http://127.0.0.1:4000';
  delete process.env.GIVING_PAYBILL;
  delete process.env.GIVING_TILL;

  const { Test } = await import('@nestjs/testing');
  const { AppModule } = await import('../src/app.module');
  const { configureApp } = await import('../src/app.setup');

  prisma = new PrismaClient({ datasources: { db: { url: TEST_DATABASE_URL } } });
  await prisma.auditLog.deleteMany();
  await prisma.marketPriceOverride.deleteMany();
  await prisma.marketPriceSnapshot.deleteMany();
  await prisma.roleMotionVote.deleteMany();
  await prisma.roleMotion.deleteMany();
  await prisma.roleChangeRequest.deleteMany();
  await prisma.notification.deleteMany();
  await prisma.message.deleteMany();
  await prisma.conversationParticipant.deleteMany();
  await prisma.conversation.deleteMany();
  await prisma.webhookEvent.deleteMany();
  await prisma.exchangeRate.deleteMany();
  await prisma.ledgerEntry.deleteMany();
  await prisma.payment.deleteMany();
  await prisma.contribution.deleteMany();
  await prisma.eventRsvp.deleteMany();
  await prisma.event.deleteMany({ where: { createdById: { not: null } } });
  await prisma.projectProposalOverrideVote.deleteMany();
  await prisma.projectProposalVote.deleteMany();
  await prisma.projectProposalBudgetItem.deleteMany();
  await prisma.projectProposal.deleteMany();
  await prisma.projectUpdate.deleteMany({ where: { authorId: { not: null } } });
  await prisma.project.deleteMany({ where: { createdById: { not: null } } });
  await prisma.postReport.deleteMany();
  await prisma.pollSelection.deleteMany();
  await prisma.pollBallot.deleteMany();
  await prisma.pollOption.deleteMany();
  await prisma.poll.deleteMany();
  await prisma.postAcknowledgement.deleteMany();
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
  fakeStripe?.server.close();
  fakeDaraja?.server.close();
  fakeMarket?.server.close();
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
    // The production build never registers the showroom persona routes.
    await request(server()).get('/api/showcase/personas').expect(404);
    await request(server()).post('/api/showcase/login').send({ persona: 'member' }).expect(404);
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
    assert.equal(lookup.body.role, 'MEMBER');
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
    assert.deepEqual(auditRow.metadata, { role: 'MEMBER', invitedById: adminId });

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

  await t.test('committee members invite every role except super admin; elevated invitations need a second approver', async () => {
    const invited = await inviteAndRegister(admin, {
      phone: '+254722000002',
      fullName: 'Yusuf Baloch',
      role: Role.COMMITTEE,
      password: 'Committee-pass-2026'
    });
    committeeId = invited.user.id;

    // Bootstrap: when the inviter is the only active governor, they may approve the invitation.
    const bootstrapPending = await admin.get('/api/admin/approvals').expect(200);
    assert.equal(
      bootstrapPending.body.find((row: { id: string }) => row.id === committeeId).canDecide,
      true
    );
    await admin.post(`/api/admin/approvals/${committeeId}/approve`).expect(200);

    committeeAgent = request.agent(server());
    await committeeAgent
      .post('/api/auth/login')
      .send({ phone: '+254722000002', password: 'Committee-pass-2026' })
      .expect(200);

    await committeeAgent.get('/api/admin/audit').expect(403);
    await committeeAgent
      .patch(`/api/admin/users/${aminaId}/role`)
      .send({ role: Role.COMMITTEE, reason: 'No permission for this' })
      .expect(403);

    // Committee members may invite for MEMBER, COMMITTEE and TREASURER, but never SUPER_ADMIN.
    const allowedInvites: Array<[Role, string]> = [
      [Role.MEMBER, '+254711000091'],
      [Role.COMMITTEE, '+254711000092'],
      [Role.TREASURER, '+254711000093']
    ];
    for (const [role, phone] of allowedInvites) {
      const createdInvite = await committeeAgent
        .post('/api/admin/invitations')
        .send({ phone, fullName: `Invite ${role}`, role })
        .expect(201);
      assert.equal(createdInvite.body.role, role);
      await committeeAgent.post(`/api/admin/invitations/${createdInvite.body.id}/revoke`).expect(200);
    }
    await committeeAgent
      .post('/api/admin/invitations')
      .send({ phone: '+254711000094', fullName: 'Super Ask', role: Role.SUPER_ADMIN })
      .expect(403);

    // Committee invites Halima as TREASURER. The inviter cannot decide their own elevated invitation; admin can.
    const halima = await inviteAndRegister(committeeAgent, {
      phone: '+254733000003',
      fullName: 'Halima Salim',
      role: Role.TREASURER,
      password: 'Halima-pass-2026'
    });
    halimaId = halima.user.id;
    assert.equal(halima.lookup.role, 'TREASURER');
    assert.equal(halima.user.status, 'PENDING_APPROVAL');
    assert.equal(halima.user.role, 'TREASURER');

    const committeePending = await committeeAgent.get('/api/admin/approvals').expect(200);
    const selfSent = committeePending.body.find((row: { id: string }) => row.id === halimaId);
    assert.equal(selfSent.canDecide, false);
    assert.match(selfSent.decisionHint, /different committee member or super admin/i);
    await committeeAgent.post(`/api/admin/approvals/${halimaId}/approve`).expect(403);
    await committeeAgent.post(`/api/admin/approvals/${halimaId}/reject`).expect(403);

    const approvedByAdmin = await admin.post(`/api/admin/approvals/${halimaId}/approve`).expect(200);
    assert.equal(approvedByAdmin.body.status, 'ACTIVE');
    assert.equal(approvedByAdmin.body.role, 'TREASURER');
    const treasurerAudit = await prisma.auditLog.findFirst({
      where: { action: 'member.approved', targetId: halimaId },
      orderBy: { createdAt: 'desc' }
    });
    assert.equal(treasurerAudit?.actorId, adminId);
    assert.equal((treasurerAudit?.metadata as { role?: string }).role, 'TREASURER');

    // A treasurer cannot use the member or roles desk.
    const halimaTreasurer = await cookieClient(halimaId);
    await halimaTreasurer.get('/api/admin/approvals').expect(403);
    await halimaTreasurer.get('/api/admin/members').expect(403);
    await halimaTreasurer.get('/api/admin/role-motions').expect(403);

    // Ordinary member invitations can be decided by the committee member who sent them.
    const noor = await inviteAndRegister(committeeAgent, {
      phone: '+254745000015',
      fullName: 'Noor Member',
      password: 'Noor-pass-2026'
    });
    noorId = noor.user.id;
    assert.equal(noor.user.role, 'MEMBER');
    const approvedMember = await committeeAgent.post(`/api/admin/approvals/${noorId}/approve`).expect(200);
    assert.equal(approvedMember.body.status, 'ACTIVE');
    assert.equal(approvedMember.body.role, 'MEMBER');
    assert.equal(
      (await prisma.auditLog.findFirst({ where: { action: 'member.approved', targetId: noorId } }))?.actorId,
      committeeId
    );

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

  await t.test('super admin changes roles with a reason; self-change, invalid roles and missing reasons are blocked', async () => {
    const halimaAgent = request.agent(server());
    await halimaAgent
      .post('/api/auth/login')
      .send({ phone: '+254733000003', password: 'Halima-pass-2026' })
      .expect(200);
    await halimaAgent.get('/api/admin/approvals').expect(403);

    // The reason is required and validated before anything changes.
    await admin.patch(`/api/admin/users/${halimaId}/role`).send({ role: Role.COMMITTEE }).expect(400);
    await admin
      .patch(`/api/admin/users/${halimaId}/role`)
      .send({ role: Role.COMMITTEE, reason: '   ' })
      .expect(400);
    await admin
      .patch(`/api/admin/users/${halimaId}/role`)
      .send({ role: 'OWNER', reason: 'Not a real role' })
      .expect(400);

    // Repeating the same role is a quiet no-op and leaves no audit row.
    const beforeNoop = await prisma.auditLog.count({ where: { action: 'member.role_changed' } });
    const noop = await admin
      .patch(`/api/admin/users/${halimaId}/role`)
      .send({ role: Role.TREASURER, reason: 'Confirming the current role' })
      .expect(200);
    assert.equal(noop.body.applied, true);
    assert.equal(noop.body.profile.role, 'TREASURER');
    assert.equal(noop.body.request, null);
    assert.equal(await prisma.auditLog.count({ where: { action: 'member.role_changed' } }), beforeNoop);

    const committee = await admin
      .patch(`/api/admin/users/${halimaId}/role`)
      .send({ role: Role.COMMITTEE, reason: 'Elected to the committee at the AGM.' })
      .expect(200);
    assert.equal(committee.body.applied, true);
    assert.equal(committee.body.profile.role, 'COMMITTEE');
    assert.equal(committee.body.request, null);
    const changed = await prisma.auditLog.findFirst({
      where: { action: 'member.role_changed', targetId: halimaId },
      orderBy: { createdAt: 'desc' }
    });
    assert.equal(changed?.actorId, adminId);
    assert.equal((changed?.metadata as { from?: string }).from, 'TREASURER');
    assert.equal((changed?.metadata as { to?: string }).to, 'COMMITTEE');
    assert.equal((changed?.metadata as { reason?: string }).reason, 'Elected to the committee at the AGM.');
    assert.equal((changed?.metadata as { via?: string }).via, 'super_admin');
    assert.ok(await prisma.notification.findFirst({ where: { userId: halimaId, title: 'Your role in JBJ changed' } }));

    await halimaAgent.get('/api/admin/approvals').expect(200);

    await admin
      .patch(`/api/admin/users/${adminId}/role`)
      .send({ role: Role.MEMBER, reason: 'Trying to step down alone' })
      .expect(400);
    await admin
      .patch('/api/admin/users/missing-user/role')
      .send({ role: Role.MEMBER, reason: 'Nobody is here' })
      .expect(404);
  });

  await t.test('demoting a super admin needs another super admin when three exist, otherwise explicit confirmation', async () => {
    const makeActiveMember = async (phone: string, fullName: string, password: string) => {
      const record = await inviteAndRegister(admin, { phone, fullName, role: Role.MEMBER, password });
      const id = record.user.id as string;
      await admin.post(`/api/admin/approvals/${id}/approve`).expect(200);
      return id;
    };

    // With admin as the only active super admin, admin's own super-admin invitation is decidable.
    const second = await inviteAndRegister(admin, {
      phone: '+254746000021',
      fullName: 'Second Super',
      role: Role.SUPER_ADMIN,
      password: 'Second-super-2026'
    });
    const secondId = second.user.id as string;
    assert.equal(second.lookup.role, 'SUPER_ADMIN');
    const superPending = await admin.get('/api/admin/approvals').expect(200);
    assert.equal(superPending.body.find((row: { id: string }) => row.id === secondId).canDecide, true);
    await admin.post(`/api/admin/approvals/${secondId}/approve`).expect(200);

    // Two active super admins: demoting the other requires explicit confirmation, then applies directly.
    await admin
      .patch(`/api/admin/users/${secondId}/role`)
      .send({ role: Role.MEMBER, reason: 'Rotation ended' })
      .expect(400);
    const direct = await admin
      .patch(`/api/admin/users/${secondId}/role`)
      .send({ role: Role.MEMBER, reason: 'Rotation ended', confirmSuperAdmin: true })
      .expect(200);
    assert.equal(direct.body.applied, true);
    assert.equal(direct.body.profile.role, 'MEMBER');

    // Promote two more members: now admin + third + fourth are active super admins.
    const thirdId = await makeActiveMember('+254746000022', 'Third Super', 'Third-super-2026');
    const fourthId = await makeActiveMember('+254746000023', 'Fourth Super', 'Fourth-super-2026');
    for (const id of [thirdId, fourthId]) {
      const promoted = await admin
        .patch(`/api/admin/users/${id}/role`)
        .send({ role: Role.SUPER_ADMIN, reason: 'Added to the super admin team.' })
        .expect(200);
      assert.equal(promoted.body.applied, true);
      assert.equal(promoted.body.profile.role, 'SUPER_ADMIN');
    }

    // Three active super admins: demoting third waits for fourth; the requester cannot confirm it.
    const requested = await admin
      .patch(`/api/admin/users/${thirdId}/role`)
      .send({ role: Role.MEMBER, reason: 'Team rotation' })
      .expect(200);
    assert.equal(requested.body.applied, false);
    assert.equal(requested.body.profile, null);
    assert.ok(requested.body.request?.id);
    assert.equal(requested.body.request.canDecide, false);
    const requestId = requested.body.request.id as string;
    await admin.post(`/api/admin/role-change-requests/${requestId}/confirm`).expect(403);

    const fourthAgent = await cookieClient(fourthId);
    const requests = await fourthAgent.get('/api/admin/role-change-requests').expect(200);
    assert.ok(requests.body.some((row: { id: string; canDecide: boolean }) => row.id === requestId && row.canDecide));
    const confirmed = await fourthAgent.post(`/api/admin/role-change-requests/${requestId}/confirm`).expect(200);
    assert.equal(confirmed.body.applied, true);
    assert.equal(confirmed.body.profile.role, 'MEMBER');
    const confirmedAudit = await prisma.auditLog.findFirst({
      where: { action: 'member.role_changed', targetId: thirdId },
      orderBy: { createdAt: 'desc' }
    });
    assert.equal((confirmedAudit?.metadata as { via?: string }).via, 'super_admin_confirmed');
    assert.equal((confirmedAudit?.metadata as { requestedById?: string }).requestedById, adminId);

    // A second request that fourth declines leaves the member's role unchanged.
    await admin
      .patch(`/api/admin/users/${thirdId}/role`)
      .send({ role: Role.SUPER_ADMIN, reason: 'Returning to the team.' })
      .expect(200);
    const again = await admin
      .patch(`/api/admin/users/${thirdId}/role`)
      .send({ role: Role.MEMBER, reason: 'Second rotation' })
      .expect(200);
    assert.equal(again.body.applied, false);
    const declined = await fourthAgent.post(`/api/admin/role-change-requests/${again.body.request.id}/decline`).expect(200);
    assert.equal(declined.body.applied, false);
    assert.equal(declined.body.profile.role, 'SUPER_ADMIN');
    assert.ok(await prisma.auditLog.findFirst({ where: { action: 'member.role_change_declined', targetId: thirdId } }));

    // Clean up the extra test governors so later tests see the original sole super admin.
    await prisma.user.deleteMany({ where: { id: { in: [secondId, thirdId, fourthId] } } });
  });

  await t.test('committee motions appoint by simple majority and demote by two-thirds excluding the subject', async () => {
    // A third committee member (committee1 + Halima are already active).
    const secondCommittee = await inviteAndRegister(committeeAgent, {
      phone: '+254746000031',
      fullName: 'Umar Committee',
      role: Role.COMMITTEE,
      password: 'Umar-committee-2026'
    });
    const secondCommitteeId = secondCommittee.user.id as string;
    await committeeAgent.post(`/api/admin/approvals/${secondCommitteeId}/approve`).expect(403);
    await admin.post(`/api/admin/approvals/${secondCommitteeId}/approve`).expect(200);
    const secondCommitteeAgent = await cookieClient(secondCommitteeId);

    // Only committee members open motions; a super admin changes roles directly.
    await admin
      .post('/api/admin/role-motions')
      .send({ type: 'APPOINT_COMMITTEE', userId: noorId, reason: 'Admin cannot open motions' })
      .expect(403);

    // Appoint Noor (MEMBER): three active committee members, simple majority = 2.
    const appoint = await committeeAgent
      .post('/api/admin/role-motions')
      .send({ type: 'APPOINT_COMMITTEE', userId: noorId, reason: 'Noor coordinates the youth programme every week.' })
      .expect(201);
    const appointId = appoint.body.id as string;
    assert.equal(appoint.body.type, 'APPOINT_COMMITTEE');
    assert.equal(appoint.body.status, 'OPEN');
    assert.equal(appoint.body.eligibleVoters, 3);
    assert.equal(appoint.body.required, 2);
    assert.equal(appoint.body.target.id, noorId);
    assert.equal(appoint.body.openedBy.id, committeeId);
    assert.equal(appoint.body.canVote, true);

    // Duplicate open motion about the same member is refused.
    await secondCommitteeAgent
      .post('/api/admin/role-motions')
      .send({ type: 'APPOINT_COMMITTEE', userId: noorId, reason: 'A duplicate motion' })
      .expect(409);

    const firstVote = await committeeAgent
      .post(`/api/admin/role-motions/${appointId}/votes`)
      .send({ choice: 'APPROVE' })
      .expect(200);
    assert.equal(firstVote.body.status, 'OPEN');
    assert.equal(firstVote.body.approve, 1);
    assert.equal(firstVote.body.myVote, 'APPROVE');
    assert.equal((await prisma.user.findUniqueOrThrow({ where: { id: noorId } })).role, 'MEMBER');

    const secondVote = await secondCommitteeAgent
      .post(`/api/admin/role-motions/${appointId}/votes`)
      .send({ choice: 'APPROVE' })
      .expect(200);
    assert.equal(secondVote.body.status, 'APPLIED');
    assert.equal(secondVote.body.approve, 2);
    assert.equal(secondVote.body.target.role, 'COMMITTEE');
    assert.ok(secondVote.body.decidedAt);
    const appointed = await prisma.user.findUniqueOrThrow({ where: { id: noorId } });
    assert.equal(appointed.role, Role.COMMITTEE);
    const appointedAudit = await prisma.auditLog.findFirst({
      where: { action: 'member.role_changed', targetId: noorId },
      orderBy: { createdAt: 'desc' }
    });
    assert.equal((appointedAudit?.metadata as { via?: string }).via, 'committee_motion');
    assert.equal((appointedAudit?.metadata as { motionId?: string }).motionId, appointId);
    assert.ok(await prisma.notification.findFirst({ where: { userId: noorId, title: 'Your role in JBJ changed' } }));
    await prisma.roleMotionVote.deleteMany({ where: { motionId: appointId } });

    // Noor is a committee member now: the committee has four active members.
    // A demotion of Noor is decided by the other three; two-thirds of 3 = 2, and Noor cannot vote.
    const noorAgent = request.agent(server());
    await noorAgent.post('/api/auth/login').send({ phone: '+254745000015', password: 'Noor-pass-2026' }).expect(200);
    await noorAgent
      .post('/api/admin/role-motions')
      .send({ type: 'DEMOTE_COMMITTEE', userId: noorId, reason: 'Trying to open my own demotion' })
      .expect(400);

    const demote = await committeeAgent
      .post('/api/admin/role-motions')
      .send({ type: 'DEMOTE_COMMITTEE', userId: noorId, reason: 'Missed three consecutive monthly meetings without notice.' })
      .expect(201);
    assert.equal(demote.body.eligibleVoters, 3);
    assert.equal(demote.body.required, 2);
    assert.equal(demote.body.canVote, true);
    await noorAgent
      .post(`/api/admin/role-motions/${demote.body.id}/votes`)
      .send({ choice: 'APPROVE' })
      .expect(403);
    const demotionPending = await noorAgent.get('/api/admin/role-motions').expect(200);
    const viewedDemotion = demotionPending.body.motions.find((row: { id: string }) => row.id === demote.body.id);
    assert.equal(viewedDemotion.canVote, false);

    await committeeAgent.post(`/api/admin/role-motions/${demote.body.id}/votes`).send({ choice: 'APPROVE' }).expect(200);
    const halimaAgent = await cookieClient(halimaId);
    const demoted = await halimaAgent
      .post(`/api/admin/role-motions/${demote.body.id}/votes`)
      .send({ choice: 'APPROVE' })
      .expect(200);
    assert.equal(demoted.body.status, 'APPLIED');
    assert.equal(demoted.body.target.role, 'MEMBER');
    assert.equal((await prisma.user.findUniqueOrThrow({ where: { id: noorId } })).role, Role.MEMBER);
    await noorAgent.get('/api/admin/approvals').expect(403);
    await prisma.roleMotionVote.deleteMany({ where: { motionId: demote.body.id } });

    // Demoting Halima with three active committee members: other two are eligible, two-thirds = 2.
    // One rejection makes two approvals impossible, so the motion closes as REJECTED at once.
    const halimaDemotion = await committeeAgent
      .post('/api/admin/role-motions')
      .send({ type: 'DEMOTE_COMMITTEE', userId: halimaId, reason: 'A motion that will not find enough support.' })
      .expect(201);
    assert.equal(halimaDemotion.body.eligibleVoters, 2);
    assert.equal(halimaDemotion.body.required, 2);
    const rejected = await secondCommitteeAgent
      .post(`/api/admin/role-motions/${halimaDemotion.body.id}/votes`)
      .send({ choice: 'REJECT' })
      .expect(200);
    assert.equal(rejected.body.status, 'REJECTED');
    assert.equal((await prisma.user.findUniqueOrThrow({ where: { id: halimaId } })).role, Role.COMMITTEE);
    assert.ok(await prisma.auditLog.findFirst({ where: { action: 'role_motion.rejected', targetId: halimaDemotion.body.id } }));
    await prisma.roleMotionVote.deleteMany({ where: { motionId: halimaDemotion.body.id } });

    // The list is readable by committee members with their own voting flags.
    const list = await committeeAgent.get('/api/admin/role-motions').expect(200);
    assert.ok(list.body.motions.length >= 3);
    assert.equal(list.body.canOpen, true);
    assert.equal(list.body.motionDays, 3);
    await halimaAgent.get('/api/admin/approvals').expect(200);

    // Remove the two extra test members so later directory counts stay at the original four.
    await prisma.user.deleteMany({ where: { id: { in: [noorId, secondCommitteeId] } } });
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
      'member.role_changed',
      'role_motion.opened',
      'role_motion.vote_cast',
      'role_motion.applied'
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
    const changes = roleChanges.body.map((entry: { metadata: Record<string, unknown> }) => entry.metadata);
    assert.ok(
      changes.some((meta: Record<string, unknown>) => meta.from === 'TREASURER' && meta.to === 'COMMITTEE' && meta.via === 'super_admin'),
      'expected the treasurer-to-committee change with a reason'
    );
    assert.ok(changes.some((meta: Record<string, unknown>) => meta.via === 'committee_motion'));
    assert.ok(changes.some((meta: Record<string, unknown>) => meta.via === 'super_admin_confirmed'));
    assert.ok(changes.every((meta: Record<string, unknown>) => typeof meta.reason === 'string' && meta.reason.length >= 3));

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

    // Text search: case-insensitive over the post body; combines with the notices filter.
    const searchMeeting = await mGet('/api/community/posts?q=MEETING&filter=notices').expect(200);
    assert.deepEqual(searchMeeting.body.posts.map((post: { id: string }) => post.id), [notice.body.id]);
    const searchDrive = await mGet('/api/community/posts?q=food%20drive').expect(200);
    assert.deepEqual(searchDrive.body.posts.map((post: { id: string }) => post.id), [adminNote.body.id, note.body.id]);
    const searchNone = await mGet('/api/community/posts?q=zzzz-no-match').expect(200);
    assert.deepEqual(searchNone.body.posts, []);
    assert.equal(searchNone.body.nextCursor, null);
    const searchNoticesOnly = await mGet('/api/community/posts?q=food&filter=notices').expect(200);
    assert.deepEqual(searchNoticesOnly.body.posts, []);
    await mGet(`/api/community/posts?q=${'x'.repeat(81)}`).expect(400);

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
    const firstReaction = await mPost(`/api/community/posts/${notice.body.id}/reaction`).expect(200);
    assert.deepEqual(
      { reacted: firstReaction.body.reacted, count: firstReaction.body.count, myReaction: firstReaction.body.myReaction },
      { reacted: true, count: 1, myReaction: 'DUA' }
    );
    const removedReaction = await mPost(`/api/community/posts/${notice.body.id}/reaction`).expect(200);
    assert.deepEqual(
      { reacted: removedReaction.body.reacted, count: removedReaction.body.count, myReaction: removedReaction.body.myReaction },
      { reacted: false, count: 0, myReaction: null }
    );
    const adminReaction = await admin.post(`/api/community/posts/${notice.body.id}/reaction`).send({}).expect(200);
    assert.deepEqual(
      { reacted: adminReaction.body.reacted, count: adminReaction.body.count, myReaction: adminReaction.body.myReaction },
      { reacted: true, count: 1, myReaction: 'DUA' }
    );
    const secondReaction = await mPost(`/api/community/posts/${notice.body.id}/reaction`).expect(200);
    assert.deepEqual(
      { reacted: secondReaction.body.reacted, count: secondReaction.body.count, myReaction: secondReaction.body.myReaction },
      { reacted: true, count: 2, myReaction: 'DUA' }
    );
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
  const asAmina = (method: 'get' | 'post' | 'put' | 'patch', url: string, body?: Record<string, unknown>) => {
    const req = request(server())[method](url).set('Cookie', aminaCookie);
    return (method === 'get' ? req : req.set('Origin', ALLOWED_ORIGIN)).send(body);
  };
  const aminaGet = (url: string) => asAmina('get', url);
  const aminaPost = (url: string, body: Record<string, unknown> = {}) => asAmina('post', url, body);
  const aminaPut = (url: string, body: Record<string, unknown> = {}) => asAmina('put', url, body);
  const aminaPatch = (url: string, body: Record<string, unknown> = {}) => asAmina('patch', url, body);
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
    assert.equal(community.targetMinor, 150_000_000);
    assert.equal(community.currency, 'KES');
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
    assert.equal(water.body.budgetItems[0].amountMinor, 31_500_000);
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
    assert.equal(projectNotification.link, `/projects/prj-water?update=${update.body.id}`);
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
    const startsOn = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Africa/Nairobi',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).format(new Date(startsAt));
    assert.equal(eventNotice.link, `/events?event=${eventId}&date=${startsOn}`);
    assert.match(eventNotice.body, /Jamnagar House Masjid$/);

    // A second member, for capacity and visibility checks.
    const other = await inviteAndRegister(admin, {
      phone: '+254766000006',
      fullName: 'Treasurer Test',
      role: Role.TREASURER,
      password: 'Treasurer-pass-2026'
    });
    const otherId = other.user.id as string;
    // Admin sent this treasurer invitation; a different governor approves it.
    await committeeAgent.post(`/api/admin/approvals/${otherId}/approve`).expect(200);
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
    await aminaPost('/api/giving/contributions', { fundKind: 'ZAKAT', amountMinor: 50_000, method: 'MPESA', causeId: 'cause-welfare' }).expect(400);
    await aminaPost('/api/giving/contributions', { fundKind: 'ZAKAT', amountMinor: 50_000, method: 'MPESA', projectId: 'prj-water' }).expect(400);
    // Sadaqah needs an active cause; projects need an open project.
    await aminaPost('/api/giving/contributions', { fundKind: 'SADAQAH', amountMinor: 50_000, method: 'MPESA' }).expect(400);
    await aminaPost('/api/giving/contributions', { fundKind: 'SADAQAH', amountMinor: 50_000, method: 'MPESA', causeId: 'missing-cause' }).expect(400);
    await aminaPost('/api/giving/contributions', { fundKind: 'SADAQAH', amountMinor: 50_000, method: 'MPESA', causeId: 'cause-welfare', projectId: 'prj-water' }).expect(400);
    await aminaPost('/api/giving/contributions', { fundKind: 'PROJECT', amountMinor: 50_000, method: 'MPESA' }).expect(400);
    await aminaPost('/api/giving/contributions', { fundKind: 'PROJECT', amountMinor: 50_000, method: 'MPESA', projectId: 'missing-project' }).expect(400);
    await aminaPost('/api/giving/contributions', { fundKind: 'PROJECT', amountMinor: 50_000, method: 'MPESA', projectId: 'prj-masjid' }).expect(400);
    // Amount, method and vocabulary checks (KES 100 minimum, KES 1,000,000 maximum).
    await aminaPost('/api/giving/contributions', { fundKind: 'ZAKAT', amountMinor: 9999, method: 'MPESA' }).expect(400);
    await aminaPost('/api/giving/contributions', { fundKind: 'ZAKAT', amountMinor: 100_000_001, method: 'MPESA' }).expect(400);
    await aminaPost('/api/giving/contributions', { fundKind: 'ZAKAT', amountMinor: 500.5, method: 'MPESA' }).expect(400);
    await aminaPost('/api/giving/contributions', { fundKind: 'ZAKAT', amountMinor: '5000', method: 'MPESA' }).expect(400);
    await aminaPost('/api/giving/contributions', { fundKind: 'ZAKAT', amountMinor: 50_000, method: 'CASH' }).expect(400);
    await aminaPost('/api/giving/contributions', { fundKind: 'ZAKAT', amountMinor: 50_000, method: 'MPESA', frequency: 'DAILY' }).expect(400);
    await aminaPost('/api/giving/contributions', { fundKind: 'ZAKAT', amountMinor: 50_000, method: 'MPESA', currency: 'USD' }).expect(400);
    await aminaPost('/api/giving/contributions', { fundKind: 'ZAKAT', amountMinor: 50_000, method: 'MPESA', note: 'x'.repeat(281) }).expect(400);

    const channels = await aminaGet('/api/giving/channels').expect(200);
    assert.deepEqual(channels.body, { mpesa: 'sandbox', card: 'test' });

    const zakat = await aminaPost('/api/giving/contributions', { fundKind: 'ZAKAT', amountMinor: 50_000, method: 'MPESA', note: '  Ramadan zakat  ' }).expect(201);
    zakatId = zakat.body.id;
    zakatReference = zakat.body.reference;
    assert.match(zakatReference, /^JBJ-[0-9A-F]{10}$/);
    assert.match(zakat.body.paymentCode, /^JBJ[2-9A-HJ-NP-Z]{5}$/);
    assert.equal(zakat.body.status, 'AWAITING_PAYMENT');
    assert.equal(zakat.body.fundKind, 'ZAKAT');
    assert.equal(zakat.body.cause, null);
    assert.equal(zakat.body.project, null);
    assert.equal(zakat.body.amountMinor, 50_000);
    assert.equal(zakat.body.currency, 'KES');
    assert.equal(zakat.body.frequency, 'ONE_OFF');
    assert.equal(zakat.body.method, 'MPESA');
    assert.equal(zakat.body.channel, 'MANUAL');
    assert.equal(zakat.body.note, 'Ramadan zakat');
    assert.equal(zakat.body.receiptNumber, null);
    assert.equal(zakat.body.paymentReference, null);
    assert.equal(zakat.body.paymentCode.length, 8, 'M-Pesa AccountReference is capped at 12 characters');

    const sadaqah = await aminaPost('/api/giving/contributions', {
      fundKind: 'SADAQAH',
      causeId: 'cause-welfare',
      amountMinor: 25_000,
      method: 'MPESA',
      frequency: 'MONTHLY'
    }).expect(201);
    sadaqahId = sadaqah.body.id;
    assert.equal(sadaqah.body.fundKind, 'SADAQAH');
    assert.deepEqual(sadaqah.body.cause, { id: 'cause-welfare', name: 'Family welfare' });
    assert.equal(sadaqah.body.project, null);
    assert.equal(sadaqah.body.frequency, 'MONTHLY');
    assert.notEqual(sadaqah.body.reference, zakatReference);
    assert.notEqual(sadaqah.body.paymentCode, zakat.body.paymentCode);

    const projectGift = await aminaPost('/api/giving/contributions', {
      fundKind: 'PROJECT',
      projectId: 'prj-water',
      amountMinor: 30_000,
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
    // Admin sent this treasurer invitation, so a different governor (the committee member) approves it.
    await admin.post(`/api/admin/approvals/${treasurerId}/approve`).expect(403);
    await committeeAgent.post(`/api/admin/approvals/${treasurerId}/approve`).expect(200);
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
    assert.ok(queueNotices.some((notice) => /Amina Abdalla says they have paid Ksh\s500\.00 for the Family Zakat fund \(M-Pesa, ref TXN123456\)/.test(notice.body)));
    assert.deepEqual(
      new Set(queueNotices.map((notice) => notice.link)),
      new Set([`/give?queue=${projectGiftId}`, `/give?queue=${sadaqahId}`, `/give?queue=${zakatId}`])
    );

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
    assert.equal(zakatEntry.amountMinor, 50_000);
    assert.equal(zakatEntry.currency, 'KES');
    assert.equal(zakatEntry.channel, 'MANUAL');
    assert.equal(zakatEntry.providerRef, 'TXN123456');
    assert.equal(zakatEntry.userId, aminaId);
    assert.equal(zakatEntry.createdById, treasurerId);

    const zakatAudit = await prisma.auditLog.findFirst({ where: { action: 'giving.confirmed', targetId: zakatId } });
    assert.equal(zakatAudit?.actorId, treasurerId);
    assert.equal(zakatAudit?.metadata, null, 'a Zakat audit row must not reveal the fund or the amount');
    const confirmedNotice = await prisma.notification.findFirst({
      where: { userId: aminaId, kind: 'GIVING', title: `Gift confirmed · RCPT-${zakatReference}` }
    });
    assert.ok(confirmedNotice);
    assert.match(confirmedNotice.body, /Ksh\s500\.00 for the Family Zakat fund is confirmed and recorded\. Receipt RCPT-JBJ-[0-9A-F]{10}\./);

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
      amountMinor: 30_000,
      method: 'BANK'
    }).expect(201);
    await aminaPost(`/api/giving/contributions/${projectGift2.body.id}/paid`, { paymentReference: 'SJ99ZZ88YY' }).expect(200);
    const confirmedProject = await treasurer.post(`/api/giving/contributions/${projectGift2.body.id}/confirm`).send({}).expect(200);
    assert.equal(confirmedProject.body.status, 'CONFIRMED');
    const projectAudit = await prisma.auditLog.findFirst({ where: { action: 'giving.confirmed', targetId: projectGift2.body.id } });
    assert.deepEqual(projectAudit?.metadata, { fundKind: 'PROJECT' });
    const water = await aminaGet('/api/projects/prj-water').expect(200);
    assert.equal(water.body.raisedMinor, 30_000);
    assert.equal(water.body.currency, 'KES');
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

  await t.test('payments: Stripe Checkout confirms itself, safely', async () => {
    const waterBefore = (await aminaGet('/api/projects/prj-water').expect(200)).body.raisedMinor as number;

    // A card gift is its own channel and still carries a short M-Pesa-safe code.
    const gift = await aminaPost('/api/giving/contributions', {
      fundKind: 'PROJECT',
      projectId: 'prj-water',
      amountMinor: 50_000,
      method: 'CARD'
    }).expect(201);
    const giftId = gift.body.id as string;
    assert.equal(gift.body.channel, 'STRIPE');
    assert.equal(gift.body.method, 'CARD');
    assert.equal(gift.body.currency, 'KES');
    assert.match(gift.body.paymentCode, /^JBJ[2-9A-HJ-NP-Z]{5}$/);

    // A gift's detail is its owner's only: someone else gets 404, not 403.
    await treasurer.get(`/api/giving/contributions/${giftId}`).expect(404);
    await request(server()).get(`/api/giving/contributions/${giftId}`).expect(401);

    // Starting a payment opens one hosted Checkout Session and returns its URL.
    const sessionsBefore = fakeStripe.sessions.size;
    const started = await aminaPost(`/api/giving/contributions/${giftId}/payments`, { channel: 'STRIPE' }).expect(201);
    assert.equal(started.body.channel, 'STRIPE');
    assert.equal(started.body.status, 'PENDING');
    assert.match(started.body.redirectUrl, /^http:\/\/127\.0\.0\.1:\d+\/checkout\/cs_test_\d+$/);
    assert.equal(fakeStripe.sessions.size, sessionsBefore + 1);
    const sessionId = (started.body.redirectUrl as string).split('/').pop() as string;
    const session = fakeStripe.sessions.get(sessionId)!;
    assert.equal(session.amount_total, 50_000);
    assert.equal(session.currency, 'kes');
    assert.equal(session.contributionId, giftId);

    // A double tap reuses the open session instead of creating a second one.
    const again = await aminaPost(`/api/giving/contributions/${giftId}/payments`, { channel: 'STRIPE' }).expect(201);
    assert.equal(again.body.paymentId, started.body.paymentId);
    assert.equal(again.body.redirectUrl, started.body.redirectUrl);
    assert.equal(fakeStripe.sessions.size, sessionsBefore + 1);

    // Before paying, the gift is still awaiting payment - nothing is confirmed on trust.
    const pendingDetail = await aminaGet(`/api/giving/contributions/${giftId}`).expect(200);
    assert.equal(pendingDetail.body.contribution.status, 'AWAITING_PAYMENT');
    assert.equal(pendingDetail.body.payment.id, started.body.paymentId);
    assert.equal(pendingDetail.body.payment.status, 'PENDING');

    // A forged or missing signature is refused before anything is read or written.
    await request(server())
      .post('/api/webhooks/stripe')
      .set('Content-Type', 'application/json')
      .set('Stripe-Signature', 't=1,v1=deadbeef')
      .send('{}')
      .expect(400);
    await request(server()).post('/api/webhooks/stripe').set('Content-Type', 'application/json').send('{}').expect(400);

    // Stripe marks the session paid and delivers the signed webhook.
    fakeStripe.pay(sessionId);
    const paidEvent = stripeEvent('checkout.session.completed', { id: sessionId, payment_status: 'paid' });
    const signed = signedStripeWebhook(paidEvent);
    const delivered = await request(server())
      .post('/api/webhooks/stripe')
      .set('Content-Type', 'application/json')
      .set('Stripe-Signature', signed.header)
      .send(signed.payload)
      .expect(200);
    assert.equal(delivered.body.received, true);

    const done = await aminaGet(`/api/giving/contributions/${giftId}`).expect(200);
    assert.equal(done.body.contribution.status, 'CONFIRMED');
    assert.equal(done.body.contribution.channel, 'STRIPE');
    assert.equal(done.body.contribution.receiptNumber, `RCPT-${done.body.contribution.reference}`);
    assert.equal(done.body.payment.status, 'SUCCEEDED');
    const entry = await prisma.ledgerEntry.findUniqueOrThrow({ where: { contributionId: giftId } });
    assert.equal(entry.channel, 'STRIPE');
    assert.equal(entry.providerRef, session.piId);
    assert.equal(entry.amountMinor, 50_000);
    assert.equal(entry.currency, 'KES');
    assert.equal(entry.createdById, null);
    const autoAudit = await prisma.auditLog.findFirst({ where: { action: 'giving.confirmed', targetId: giftId } });
    assert.equal(autoAudit?.actorId, null);
    assert.deepEqual(autoAudit?.metadata, { fundKind: 'PROJECT', channel: 'STRIPE', automatic: true });
    assert.ok(
      await prisma.notification.findFirst({
        where: { userId: aminaId, kind: 'GIVING', title: `Gift confirmed · RCPT-${done.body.contribution.reference}` }
      })
    );
    assert.equal((await aminaGet('/api/projects/prj-water').expect(200)).body.raisedMinor, waterBefore + 50_000);
    // Confirmed automatically: the treasurer's manual queue never sees it.
    const queueAfter = await treasurer.get('/api/giving/queue').expect(200);
    assert.ok(!queueAfter.body.contributions.some((row: { id: string }) => row.id === giftId));
    // A card gift cannot also be claimed manually, and a confirmed gift cannot be paid again.
    await aminaPost(`/api/giving/contributions/${giftId}/paid`, { paymentReference: 'MPESA123' }).expect(400);
    await aminaPost(`/api/giving/contributions/${giftId}/payments`, { channel: 'STRIPE' }).expect(409);

    // Replaying the same delivery changes nothing and is acknowledged.
    const replayed = await request(server())
      .post('/api/webhooks/stripe')
      .set('Content-Type', 'application/json')
      .set('Stripe-Signature', signed.header)
      .send(signed.payload)
      .expect(200);
    assert.equal(replayed.body.duplicate, true);
    assert.equal(await prisma.ledgerEntry.count({ where: { contributionId: giftId } }), 1);

    // An unrelated event type is acknowledged and ignored.
    const noise = signedStripeWebhook({ id: 'evt_test_noise', type: 'customer.created', data: { object: {} } });
    await request(server())
      .post('/api/webhooks/stripe')
      .set('Content-Type', 'application/json')
      .set('Stripe-Signature', noise.header)
      .send(noise.payload)
      .expect(200);

    // A second successful payment for an already-confirmed gift is parked for the treasurer, never double-credited.
    const extra = fakeStripe.createSession({ contributionId: giftId, amountMinor: 50_000 });
    await prisma.payment.create({
      data: { contributionId: giftId, channel: 'STRIPE', status: 'PENDING', amountMinor: 50_000, currency: 'KES', providerTxnId: extra.id }
    });
    fakeStripe.pay(extra.id);
    const extraEvent = signedStripeWebhook(stripeEvent('checkout.session.completed', { id: extra.id }));
    await request(server())
      .post('/api/webhooks/stripe')
      .set('Content-Type', 'application/json')
      .set('Stripe-Signature', extraEvent.header)
      .send(extraEvent.payload)
      .expect(200);
    const extraRow = await prisma.payment.findFirstOrThrow({ where: { channel: 'STRIPE', providerTxnId: extra.id } });
    assert.equal(extraRow.status, 'NEEDS_REVIEW');
    assert.equal(extraRow.failureCode, 'duplicate_payment');
    assert.equal(await prisma.ledgerEntry.count({ where: { contributionId: giftId } }), 1);
    assert.ok(await prisma.notification.findFirst({ where: { userId: treasurerId, kind: 'GIVING', title: 'A second card payment arrived' } }));

    // An amount that does not match the gift is not confirmed; the treasurer is asked to check.
    const odd = await aminaPost('/api/giving/contributions', {
      fundKind: 'SADAQAH',
      causeId: 'cause-welfare',
      amountMinor: 20_000,
      method: 'CARD'
    }).expect(201);
    const oddStart = await aminaPost(`/api/giving/contributions/${odd.body.id}/payments`, { channel: 'STRIPE' }).expect(201);
    const oddSessionId = (oddStart.body.redirectUrl as string).split('/').pop() as string;
    fakeStripe.pay(oddSessionId, { amountTotal: 19_000 });
    const oddEvent = signedStripeWebhook(stripeEvent('checkout.session.completed', { id: oddSessionId }));
    await request(server())
      .post('/api/webhooks/stripe')
      .set('Content-Type', 'application/json')
      .set('Stripe-Signature', oddEvent.header)
      .send(oddEvent.payload)
      .expect(200);
    const oddDetail = await aminaGet(`/api/giving/contributions/${odd.body.id}`).expect(200);
    assert.equal(oddDetail.body.contribution.status, 'AWAITING_PAYMENT');
    assert.equal(oddDetail.body.payment.status, 'NEEDS_REVIEW');
    assert.equal(await prisma.ledgerEntry.findUnique({ where: { contributionId: odd.body.id } }), null);
    assert.ok(await prisma.notification.findFirst({ where: { userId: treasurerId, kind: 'GIVING', title: 'Card payment needs review' } }));

    // Expired sessions free the gift for a fresh attempt.
    const exp = await aminaPost('/api/giving/contributions', {
      fundKind: 'SADAQAH',
      causeId: 'cause-welfare',
      amountMinor: 20_000,
      method: 'CARD'
    }).expect(201);
    const expStart = await aminaPost(`/api/giving/contributions/${exp.body.id}/payments`, { channel: 'STRIPE' }).expect(201);
    const expSessionId = (expStart.body.redirectUrl as string).split('/').pop() as string;
    fakeStripe.sessions.get(expSessionId)!.status = 'expired';
    const expEvent = signedStripeWebhook(stripeEvent('checkout.session.expired', { id: expSessionId, payment_status: 'unpaid' }));
    await request(server())
      .post('/api/webhooks/stripe')
      .set('Content-Type', 'application/json')
      .set('Stripe-Signature', expEvent.header)
      .send(expEvent.payload)
      .expect(200);
    const expDetail = await aminaGet(`/api/giving/contributions/${exp.body.id}`).expect(200);
    assert.equal(expDetail.body.contribution.status, 'AWAITING_PAYMENT');
    assert.equal(expDetail.body.payment.status, 'EXPIRED');
    const retry = await aminaPost(`/api/giving/contributions/${exp.body.id}/payments`, { channel: 'STRIPE' }).expect(201);
    assert.notEqual(retry.body.paymentId, expStart.body.paymentId);
    assert.notEqual(retry.body.redirectUrl, expStart.body.redirectUrl);
    const retrySessionId = (retry.body.redirectUrl as string).split('/').pop() as string;
    fakeStripe.pay(retrySessionId);

    // Reconciliation on read: no webhook is delivered; opening the gift asks Stripe and confirms it.
    const reconciled = await aminaGet(`/api/giving/contributions/${exp.body.id}`).expect(200);
    assert.equal(reconciled.body.contribution.status, 'CONFIRMED');
    assert.equal(reconciled.body.contribution.channel, 'STRIPE');
    assert.equal(reconciled.body.payment.status, 'SUCCEEDED');
    assert.ok(await prisma.ledgerEntry.findUnique({ where: { contributionId: exp.body.id } }));

    // Zakat through Stripe confirms too, and its audit row still reveals nothing about the fund.
    const zakatCard = await aminaPost('/api/giving/contributions', { fundKind: 'ZAKAT', amountMinor: 40_000, method: 'CARD' }).expect(201);
    const zStart = await aminaPost(`/api/giving/contributions/${zakatCard.body.id}/payments`, { channel: 'STRIPE' }).expect(201);
    const zSessionId = (zStart.body.redirectUrl as string).split('/').pop() as string;
    fakeStripe.pay(zSessionId);
    const zEvent = signedStripeWebhook(stripeEvent('checkout.session.completed', { id: zSessionId }));
    await request(server())
      .post('/api/webhooks/stripe')
      .set('Content-Type', 'application/json')
      .set('Stripe-Signature', zEvent.header)
      .send(zEvent.payload)
      .expect(200);
    const zAudit = await prisma.auditLog.findFirst({ where: { action: 'giving.confirmed', targetId: zakatCard.body.id } });
    assert.equal(zAudit?.actorId, null);
    assert.equal(zAudit?.metadata, null, 'Zakat audit metadata stays empty for automatic confirmations too');
    assert.equal((await aminaGet(`/api/giving/contributions/${zakatCard.body.id}`).expect(200)).body.contribution.status, 'CONFIRMED');

    // Starting the wrong channel on a gift is refused cleanly.
    const bank = await aminaPost('/api/giving/contributions', { fundKind: 'ZAKAT', amountMinor: 20_000, method: 'BANK' }).expect(201);
    await aminaPost(`/api/giving/contributions/${bank.body.id}/payments`, { channel: 'STRIPE' }).expect(400);
    await aminaPost(`/api/giving/contributions/${bank.body.id}/payments`, { channel: 'DARAJA' }).expect(400);
  });

  await t.test('payments: Daraja M-Pesa prompts confirm automatically and never on trust', async () => {
    const waterBefore = (await aminaGet('/api/projects/prj-water').expect(200)).body.raisedMinor as number;

    const gift = await aminaPost('/api/giving/contributions', {
      fundKind: 'PROJECT',
      projectId: 'prj-water',
      amountMinor: 60_000,
      method: 'MPESA'
    }).expect(201);
    const giftId = gift.body.id as string;
    const pushesBefore = fakeDaraja.pushes.length;

    // Wrong channel for a bank gift is refused; cents cannot be sent by M-Pesa.
    const bank = await aminaPost('/api/giving/contributions', { fundKind: 'ZAKAT', amountMinor: 20_000, method: 'BANK' }).expect(201);
    await aminaPost(`/api/giving/contributions/${bank.body.id}/payments`, { channel: 'DARAJA' }).expect(400);
    const cents = await aminaPost('/api/giving/contributions', { fundKind: 'ZAKAT', amountMinor: 20_050, method: 'MPESA' }).expect(201);
    await aminaPost(`/api/giving/contributions/${cents.body.id}/payments`, { channel: 'DARAJA' }).expect(400);

    const started = await aminaPost(`/api/giving/contributions/${giftId}/payments`, { channel: 'DARAJA' }).expect(201);
    assert.equal(started.body.channel, 'DARAJA');
    assert.equal(started.body.status, 'PENDING');
    assert.equal(started.body.redirectUrl, null);
    assert.equal(fakeDaraja.pushes.length, pushesBefore + 1);
    const push = fakeDaraja.pushes[fakeDaraja.pushes.length - 1]!;
    assert.equal(push.body.BusinessShortCode, '174379');
    assert.equal(push.body.TransactionType, 'CustomerPayBillOnline');
    assert.equal(push.body.Amount, 600);
    assert.equal(push.body.PartyA, '254712345678');
    assert.equal(push.body.PhoneNumber, '254712345678');
    assert.equal(push.body.PartyB, '174379');
    assert.equal(push.body.AccountReference, gift.body.paymentCode);
    assert.match(push.callbackUrl, /^http:\/\/127\.0\.0\.1:4000\/api\/webhooks\/daraja\/stk\/[0-9a-f]{48}$/);

    // Double tap within the window reuses the prompt instead of ringing the phone twice.
    const again = await aminaPost(`/api/giving/contributions/${giftId}/payments`, { channel: 'DARAJA' }).expect(201);
    assert.equal(again.body.paymentId, started.body.paymentId);
    assert.equal(fakeDaraja.pushes.length, pushesBefore + 1);

    // A callback with a made-up token is acknowledged and ignored.
    const bogus = stkCallback({ checkoutRequestId: push.checkoutRequestId, resultCode: 0, amountMinor: 60_000, receipt: 'SJFAKE0001' });
    await request(server()).post('/api/webhooks/daraja/stk/0000deadbeef').send(bogus).expect(200);
    assert.equal(await prisma.ledgerEntry.findUnique({ where: { contributionId: giftId } }), null);

    // Safaricom still says "processing": the callback claims success but nothing is confirmed yet.
    fakeDaraja.queryStates.set(push.checkoutRequestId, 'pending');
    const callback = stkCallback({ checkoutRequestId: push.checkoutRequestId, resultCode: 0, amountMinor: 60_000, receipt: 'SJ11AB34CD' });
    await request(server()).post(fakeDaraja.callbackPath(push)).send(callback).expect(200);
    const stillPending = await aminaGet(`/api/giving/contributions/${giftId}`).expect(200);
    assert.equal(stillPending.body.contribution.status, 'AWAITING_PAYMENT');
    assert.equal(await prisma.ledgerEntry.findUnique({ where: { contributionId: giftId } }), null);

    // Now the status query confirms it. Delivering the callback again confirms the gift exactly once.
    fakeDaraja.queryStates.set(push.checkoutRequestId, 'success');
    await request(server()).post(fakeDaraja.callbackPath(push)).send(callback).expect(200);
    const confirmed = await aminaGet(`/api/giving/contributions/${giftId}`).expect(200);
    assert.equal(confirmed.body.contribution.status, 'CONFIRMED');
    assert.equal(confirmed.body.contribution.channel, 'DARAJA');
    assert.equal(confirmed.body.contribution.receiptNumber, `RCPT-${confirmed.body.contribution.reference}`);
    assert.equal(confirmed.body.payment.status, 'SUCCEEDED');
    const entry = await prisma.ledgerEntry.findUniqueOrThrow({ where: { contributionId: giftId } });
    assert.equal(entry.channel, 'DARAJA');
    assert.equal(entry.providerRef, 'SJ11AB34CD');
    assert.equal(entry.amountMinor, 60_000);
    assert.equal(entry.createdById, null);
    const audit = await prisma.auditLog.findFirst({ where: { action: 'giving.confirmed', targetId: giftId } });
    assert.equal(audit?.actorId, null);
    assert.deepEqual(audit?.metadata, { fundKind: 'PROJECT', channel: 'DARAJA', automatic: true });
    assert.ok(
      await prisma.notification.findFirst({
        where: { userId: aminaId, kind: 'GIVING', title: `Gift confirmed · RCPT-${confirmed.body.contribution.reference}` }
      })
    );
    assert.equal((await aminaGet('/api/projects/prj-water').expect(200)).body.raisedMinor, waterBefore + 60_000);

    // Replay changes nothing; a different M-Pesa receipt on the same confirmed gift is parked for the treasurer.
    await request(server()).post(fakeDaraja.callbackPath(push)).send(callback).expect(200);
    assert.equal(await prisma.ledgerEntry.count({ where: { contributionId: giftId } }), 1);
    const secondPay = await prisma.payment.create({
      data: {
        contributionId: giftId,
        channel: 'DARAJA',
        status: 'PENDING',
        amountMinor: 60_000,
        currency: 'KES',
        providerTxnId: 'ws_CO_dup',
        callbackToken: 'dup-token-000',
        payerPhone: MEMBER_PHONE
      }
    });
    const dupCallback = stkCallback({ checkoutRequestId: 'ws_CO_dup', resultCode: 0, amountMinor: 60_000, receipt: 'SJ22CD56EF' });
    await request(server()).post('/api/webhooks/daraja/stk/dup-token-000').send(dupCallback).expect(200);
    const dup = await prisma.payment.findUniqueOrThrow({ where: { id: secondPay.id } });
    assert.equal(dup.status, 'NEEDS_REVIEW');
    assert.equal(dup.failureCode, 'duplicate_payment');
    assert.equal(await prisma.ledgerEntry.count({ where: { contributionId: giftId } }), 1);
    assert.ok(
      await prisma.notification.findFirst({ where: { userId: treasurerId, kind: 'GIVING', title: 'A second M-Pesa payment arrived' } })
    );

    // A cancelled prompt fails with M-Pesa's own reason and leaves the gift payable.
    const cancelledGift = await aminaPost('/api/giving/contributions', {
      fundKind: 'SADAQAH',
      causeId: 'cause-welfare',
      amountMinor: 30_000,
      method: 'MPESA'
    }).expect(201);
    const cStart = await aminaPost(`/api/giving/contributions/${cancelledGift.body.id}/payments`, { channel: 'DARAJA' }).expect(201);
    const cPush = fakeDaraja.pushes[fakeDaraja.pushes.length - 1]!;
    await request(server())
      .post(fakeDaraja.callbackPath(cPush))
      .send(stkCallback({ checkoutRequestId: cPush.checkoutRequestId, resultCode: 1032 }))
      .expect(200);
    const cDetail = await aminaGet(`/api/giving/contributions/${cancelledGift.body.id}`).expect(200);
    assert.equal(cDetail.body.contribution.status, 'AWAITING_PAYMENT');
    assert.equal(cDetail.body.payment.status, 'FAILED');
    assert.equal(cDetail.body.payment.failureReason, 'You cancelled the M-Pesa prompt on your phone.');
    assert.equal(await prisma.ledgerEntry.findUnique({ where: { contributionId: cancelledGift.body.id } }), null);

    // Retrying sends a fresh prompt; when the status query says cancelled, the claim is refused.
    const cRetry = await aminaPost(`/api/giving/contributions/${cancelledGift.body.id}/payments`, { channel: 'DARAJA' }).expect(201);
    assert.notEqual(cRetry.body.paymentId, cStart.body.paymentId);
    assert.equal(fakeDaraja.pushes.length, pushesBefore + 3);
    const rPush = fakeDaraja.pushes[fakeDaraja.pushes.length - 1]!;
    assert.notEqual(rPush.checkoutRequestId, cPush.checkoutRequestId);
    fakeDaraja.queryStates.set(rPush.checkoutRequestId, 'cancelled');
    await request(server())
      .post(fakeDaraja.callbackPath(rPush))
      .send(stkCallback({ checkoutRequestId: rPush.checkoutRequestId, resultCode: 0, amountMinor: 30_000, receipt: 'SJ33EF78GH' }))
      .expect(200);
    const qDetail = await aminaGet(`/api/giving/contributions/${cancelledGift.body.id}`).expect(200);
    assert.equal(qDetail.body.contribution.status, 'AWAITING_PAYMENT');
    assert.equal(qDetail.body.payment.status, 'FAILED');
    assert.equal(qDetail.body.payment.failureReason, 'You cancelled the M-Pesa prompt on your phone.');

    // An amount that does not match the gift is parked for review, never confirmed.
    const mismatchGift = await aminaPost('/api/giving/contributions', { fundKind: 'ZAKAT', amountMinor: 45_000, method: 'MPESA' }).expect(201);
    await aminaPost(`/api/giving/contributions/${mismatchGift.body.id}/payments`, { channel: 'DARAJA' }).expect(201);
    const mPush = fakeDaraja.pushes[fakeDaraja.pushes.length - 1]!;
    fakeDaraja.queryStates.set(mPush.checkoutRequestId, 'success');
    await request(server())
      .post(fakeDaraja.callbackPath(mPush))
      .send(stkCallback({ checkoutRequestId: mPush.checkoutRequestId, resultCode: 0, amountMinor: 40_000, receipt: 'SJ44GH90IJ' }))
      .expect(200);
    const mDetail = await aminaGet(`/api/giving/contributions/${mismatchGift.body.id}`).expect(200);
    assert.equal(mDetail.body.contribution.status, 'AWAITING_PAYMENT');
    assert.equal(mDetail.body.payment.status, 'NEEDS_REVIEW');
    assert.equal(await prisma.ledgerEntry.findUnique({ where: { contributionId: mismatchGift.body.id } }), null);
    assert.ok(await prisma.notification.findFirst({ where: { userId: treasurerId, kind: 'GIVING', title: 'M-Pesa payment needs review' } }));

    // Reconciliation on read: the callback never arrives, but opening the gift asks Safaricom and confirms it.
    const quietGift = await aminaPost('/api/giving/contributions', {
      fundKind: 'PROJECT',
      projectId: 'prj-water',
      amountMinor: 25_000,
      method: 'MPESA'
    }).expect(201);
    const qStart = await aminaPost(`/api/giving/contributions/${quietGift.body.id}/payments`, { channel: 'DARAJA' }).expect(201);
    const qPush = fakeDaraja.pushes[fakeDaraja.pushes.length - 1]!;
    fakeDaraja.queryStates.set(qPush.checkoutRequestId, 'success');
    await prisma.payment.update({ where: { id: qStart.body.paymentId }, data: { createdAt: new Date(Date.now() - 30_000) } });
    const quiet = await aminaGet(`/api/giving/contributions/${quietGift.body.id}`).expect(200);
    assert.equal(quiet.body.contribution.status, 'CONFIRMED');
    assert.equal(quiet.body.contribution.channel, 'DARAJA');
    assert.equal(quiet.body.payment.status, 'SUCCEEDED');
    const quietEntry = await prisma.ledgerEntry.findUniqueOrThrow({ where: { contributionId: quietGift.body.id } });
    assert.equal(quietEntry.channel, 'DARAJA');
    assert.equal(quietEntry.providerRef, null, 'no receipt yet: it comes with the callback');
    // The callback arrives late: the receipt is attached to the same payment, still one ledger entry.
    const late = stkCallback({ checkoutRequestId: qPush.checkoutRequestId, resultCode: 0, amountMinor: 25_000, receipt: 'SJ55IJ12KL' });
    await request(server()).post(fakeDaraja.callbackPath(qPush)).send(late).expect(200);
    const latePayment = await prisma.payment.findUniqueOrThrow({ where: { id: qStart.body.paymentId } });
    assert.equal(latePayment.providerRef, 'SJ55IJ12KL');
    assert.equal(await prisma.ledgerEntry.count({ where: { contributionId: quietGift.body.id } }), 1);
    assert.equal((await aminaGet('/api/projects/prj-water').expect(200)).body.raisedMinor, waterBefore + 60_000 + 25_000);

    // The OAuth token was cached: many pushes and queries, one token request.
    assert.equal(fakeDaraja.tokenRequests(), 1);
  });

  await t.test('market prices: daily snapshots, treasurer override and safe fallbacks', async () => {
    // Before any snapshot, members see no prices and only KES is offered.
    const empty = await aminaGet('/api/market-prices').expect(200);
    assert.equal(empty.body.base, 'KES');
    assert.equal(empty.body.gold.available, false);
    assert.equal(empty.body.gold.value, null);
    assert.equal(empty.body.silver.available, false);
    assert.equal(empty.body.fx.length, 11);
    assert.ok(empty.body.fx.every((quote: { available: boolean; value: unknown; source: string }) => quote.available === false && quote.value === null && quote.source === 'NONE'));
    await request(server()).get('/api/market-prices').expect(401);
    const noCurrencies = await aminaGet('/api/giving/currencies').expect(200);
    assert.deepEqual(noCurrencies.body, { base: 'KES', preferred: 'KES', supported: ['KES'], rates: {} });

    // Only the treasurer may refresh, override or read the feed history.
    await aminaPost('/api/market-prices/refresh').expect(403);
    await committeeAgent.post('/api/market-prices/refresh').expect(403);
    await admin.post('/api/market-prices/refresh').expect(403);
    await aminaPut('/api/market-prices/overrides/GBP', { value: 190 }).expect(403);
    await aminaGet('/api/market-prices/history').expect(403);
    await committeeAgent.get('/api/market-prices/history').expect(403);
    await admin.get('/api/market-prices/history').expect(403);

    // The treasurer refreshes: FX once for all 11 currencies, metals twice.
    const requestsBefore = fakeMarket.requests();
    const refreshed = await treasurer.post('/api/market-prices/refresh').expect(200);
    assert.deepEqual(refreshed.body.warnings, []);
    const prices = refreshed.body.prices;
    assert.equal(prices.gold.available, true);
    assert.equal(prices.gold.source, 'FEED');
    assert.equal(prices.gold.unit, 'KES_PER_GRAM');
    assert.equal(prices.gold.provider, 'goldprice.dev (spot, 24k equivalent, 15-min delayed)');
    assert.equal(prices.silver.provider, 'goldprice.dev (spot, 24k equivalent, 15-min delayed)');
    // Gold and silver: USD per troy ounce → KES per gram using the effective USD/KES rate (145 in the fake feed).
    const expectedGold = Math.round((3657.75 / 31.1034768) * 145 * 1e6) / 1e6;
    const expectedSilver = Math.round((42.906502 / 31.1034768) * 145 * 1e6) / 1e6;
    assert.ok(Math.abs(prices.gold.value - expectedGold) < 0.001);
    assert.ok(Math.abs(prices.silver.value - expectedSilver) < 0.001);
    assert.ok(Number.isFinite(new Date(prices.gold.sourceDate).getTime()));
    assert.equal(prices.fx.length, 11);
    const usd = prices.fx.find((quote: { asset: string }) => quote.asset === 'USD');
    assert.equal(usd.value, 145);
    assert.equal(usd.source, 'FEED');
    assert.equal(usd.unit, 'KES_PER_UNIT');
    const gbp = prices.fx.find((quote: { asset: string }) => quote.asset === 'GBP');
    assert.equal(gbp.value, 188.6);
    assert.ok(fakeMarket.requests() >= requestsBefore + 3);
    assert.ok((await prisma.marketPriceSnapshot.count()) >= 13);
    assert.ok(await prisma.auditLog.findFirst({ where: { action: 'market_prices.refreshed', actorId: treasurerId } }));

    const history = await treasurer.get('/api/market-prices/history?asset=GOLD&limit=5').expect(200);
    assert.equal(history.body.length, 1);
    assert.equal(history.body[0].asset, 'GOLD');
    await treasurer.get('/api/market-prices/history?asset=NOPE').expect(400);

    // Member currencies now come from the feed: KES plus what the fake Stripe account can present.
    const offered = await aminaGet('/api/giving/currencies').expect(200);
    assert.deepEqual(offered.body.supported, ['KES', 'GBP', 'USD', 'EUR', 'AED', 'SAR', 'CAD', 'AUD', 'ZAR']);
    assert.equal(offered.body.rates.GBP, 188.6);
    assert.equal(offered.body.rates.USD, 145);

    // Retired currencies cannot be chosen, and a legacy rate row cannot sneak them back into the selector.
    await aminaPatch('/api/me', { preferredCurrency: 'QAR' }).expect(400);
    await aminaPatch('/api/me', { preferredCurrency: 'PKR' }).expect(400);
    await aminaPatch('/api/me', { preferredCurrency: 'NGN' }).expect(400);
    await prisma.exchangeRate.create({ data: { currency: 'QAR', kesPerUnit: 35.5 } });
    const stale = await aminaGet('/api/giving/currencies').expect(200);
    assert.ok(!stale.body.supported.includes('QAR'));
    assert.equal(stale.body.rates.QAR, undefined);
    assert.equal(stale.body.supported.includes('PKR'), false);
    assert.equal(stale.body.supported.includes('NGN'), false);
    await prisma.exchangeRate.deleteMany({ where: { currency: 'QAR' } });

    // Treasurer override validation and precedence.
    for (const bad of [
      { value: '188.6' },
      { value: -3 },
      { value: 0 },
      { value: 10_000_001 },
      { value: 188.6123456 },
      { value: 190, note: 'x'.repeat(201) }
    ]) {
      await treasurer.put('/api/market-prices/overrides/GBP').send(bad).expect(400);
    }
    await treasurer.put('/api/market-prices/overrides/QAR').send({ value: 35 }).expect(400);
    await treasurer.put('/api/market-prices/overrides/KES').send({ value: 1 }).expect(400);
    await treasurer.delete('/api/market-prices/overrides/GBP').expect(404);

    const overridden = await treasurer.put('/api/market-prices/overrides/GBP').send({ value: 190, note: '  Local dealer quote  ' }).expect(200);
    const overriddenGbp = overridden.body.fx.find((quote: { asset: string }) => quote.asset === 'GBP');
    assert.equal(overriddenGbp.value, 190);
    assert.equal(overriddenGbp.source, 'TREASURER');
    assert.equal(overriddenGbp.isOverride, true);
    assert.equal(overriddenGbp.note, 'Local dealer quote');
    assert.equal(overriddenGbp.provider, 'Treasurer override');
    assert.equal((await aminaGet('/api/giving/currencies').expect(200)).body.rates.GBP, 190);
    const setAudit = await prisma.auditLog.findFirst({ where: { action: 'market_prices.override_set', targetId: 'GBP' } });
    assert.equal(setAudit?.actorId, treasurerId);

    const metalOverride = await treasurer.put('/api/market-prices/overrides/GOLD').send({ value: 16000, note: 'Local 24k dealer price' }).expect(200);
    assert.equal(metalOverride.body.gold.value, 16000);
    assert.equal(metalOverride.body.gold.source, 'TREASURER');
    assert.equal(metalOverride.body.gold.isOverride, true);

    const cleared = await treasurer.delete('/api/market-prices/overrides/GBP').expect(200);
    assert.equal(cleared.body.fx.find((quote: { asset: string }) => quote.asset === 'GBP').value, 188.6);
    assert.equal(cleared.body.fx.find((quote: { asset: string }) => quote.asset === 'GBP').isOverride, false);
    assert.ok(await prisma.auditLog.findFirst({ where: { action: 'market_prices.override_cleared', targetId: 'GBP' } }));
    const clearedGold = await treasurer.delete('/api/market-prices/overrides/GOLD').expect(200);
    assert.ok(Math.abs(clearedGold.body.gold.value - expectedGold) < 0.001);

    // A primary-feed outage falls back to gold-api.com for that metal and says so.
    fakeMarket.flags.failSpotGold = true;
    const fallback = await treasurer.post('/api/market-prices/refresh').expect(200);
    assert.ok(fallback.body.warnings.some((warning: string) => /Gold used the fallback feed \(gold-api\.com\)/.test(warning)));
    assert.equal(fallback.body.prices.gold.provider, 'gold-api.com (international spot, 24k equivalent)');
    assert.ok(Math.abs(fallback.body.prices.gold.value - expectedGold) < 0.001);
    assert.equal(fallback.body.prices.silver.provider, 'goldprice.dev (spot, 24k equivalent, 15-min delayed)');
    fakeMarket.flags.failSpotGold = false;
    const primaryAgain = await treasurer.post('/api/market-prices/refresh').expect(200);
    assert.deepEqual(primaryAgain.body.warnings, []);
    assert.equal(primaryAgain.body.prices.gold.provider, 'goldprice.dev (spot, 24k equivalent, 15-min delayed)');

    // When both primary and fallback fail for a metal, the last snapshot stays and a warning is shown.
    fakeMarket.flags.failSpotGold = true;
    fakeMarket.flags.failGold = true;
    const partial = await treasurer.post('/api/market-prices/refresh').expect(200);
    assert.ok(partial.body.warnings.some((warning: string) => /Gold price could not be refreshed \(primary: .*fallback: /.test(warning)));
    assert.ok(Math.abs(partial.body.prices.gold.value - expectedGold) < 0.001);
    assert.equal(partial.body.prices.silver.available, true);
    fakeMarket.flags.failSpotGold = false;
    fakeMarket.flags.failGold = false;

    // A sudden 25% metal move is stored but flagged for the treasurer to check.
    const priorXau = fakeMarket.flags.xau;
    fakeMarket.flags.xau = priorXau * 1.25;
    const jump = await treasurer.post('/api/market-prices/refresh').expect(200);
    assert.ok(jump.body.warnings.some((warning: string) => /Gold is \+/.test(warning) && /previous snapshot/.test(warning)));
    fakeMarket.flags.xau = priorXau;
    const restored = await treasurer.post('/api/market-prices/refresh').expect(200);
    assert.ok(Math.abs(restored.body.prices.gold.value - expectedGold) < 0.001);
    assert.ok((await prisma.marketPriceSnapshot.count()) >= 17);
  });

  await t.test('currencies: member lens, effective rates and multi-currency card gifts', async () => {
    // Feed rates are already live from the market test; legacy rows never override a feed snapshot.
    await prisma.exchangeRate.create({ data: { currency: 'GBP', kesPerUnit: 999 } });
    const initial = await aminaGet('/api/giving/currencies').expect(200);
    assert.equal(initial.body.preferred, 'KES');
    assert.equal(initial.body.rates.GBP, 188.6);
    await prisma.exchangeRate.deleteMany();

    // A currency with no effective rate cannot be chosen.
    await aminaPatch('/api/me', { preferredCurrency: 'JPY' }).expect(400);
    // A feed currency Stripe cannot present in this test account may be saved, but the effective view falls back to KES.
    await aminaPatch('/api/me', { preferredCurrency: 'INR' }).expect(200);
    const inrView = await aminaGet('/api/giving/currencies').expect(200);
    assert.equal(inrView.body.preferred, 'KES');
    assert.ok(!inrView.body.supported.includes('INR'));

    // The member's preference persists on their profile and drives `/currencies`.
    const pref = await aminaPatch('/api/me', { preferredCurrency: 'GBP' }).expect(200);
    assert.equal(pref.body.preferredCurrency, 'GBP');
    const mine = await aminaGet('/api/auth/me').expect(200);
    assert.equal(mine.body.preferredCurrency, 'GBP');
    const view = await aminaGet('/api/giving/currencies').expect(200);
    assert.deepEqual(view.body, {
      base: 'KES',
      preferred: 'GBP',
      supported: ['KES', 'GBP', 'USD', 'EUR', 'AED', 'SAR', 'CAD', 'AUD', 'ZAR'],
      rates: { GBP: 188.6, USD: 145, EUR: 158.25, AED: 40.5, SAR: 39.5, CAD: 105, AUD: 90, ZAR: 7.5 }
    });

    // M-Pesa and bank claims stay in shillings; a foreign currency is for card gifts only.
    await aminaPost('/api/giving/contributions', { fundKind: 'ZAKAT', amountMinor: 50_000, method: 'MPESA', currency: 'GBP' }).expect(400);
    await aminaPost('/api/giving/contributions', { fundKind: 'ZAKAT', amountMinor: 5000, method: 'BANK', currency: 'USD' }).expect(400);
    // Card in a currency not offered is refused; per-currency minimums apply (100 cents foreign, KES 100 home).
    await aminaPost('/api/giving/contributions', { fundKind: 'ZAKAT', amountMinor: 5000, method: 'CARD', currency: 'JPY' }).expect(400);
    await aminaPost('/api/giving/contributions', { fundKind: 'ZAKAT', amountMinor: 5000, method: 'CARD', currency: 'QAR' }).expect(400);
    await aminaPost('/api/giving/contributions', { fundKind: 'ZAKAT', amountMinor: 50, method: 'CARD', currency: 'GBP' }).expect(400);
    await aminaPost('/api/giving/contributions', { fundKind: 'ZAKAT', amountMinor: 9999, method: 'CARD', currency: 'KES' }).expect(400);

    const waterBefore = (await aminaGet('/api/projects/prj-water').expect(200)).body.raisedMinor as number;

    // Card gift in pounds: Stripe charges GBP; the fake settles into KES at Stripe's own rate.
    const gbpGift = await aminaPost('/api/giving/contributions', {
      fundKind: 'PROJECT',
      projectId: 'prj-water',
      amountMinor: 4500,
      method: 'CARD',
      currency: 'GBP'
    }).expect(201);
    assert.equal(gbpGift.body.currency, 'GBP');
    assert.equal(gbpGift.body.amountMinor, 4500);
    const gbpStart = await aminaPost(`/api/giving/contributions/${gbpGift.body.id}/payments`, { channel: 'STRIPE' }).expect(201);
    const gbpSessionId = (gbpStart.body.redirectUrl as string).split('/').pop() as string;
    assert.equal(fakeStripe.sessions.get(gbpSessionId)!.amount_total, 4500);
    assert.equal(fakeStripe.sessions.get(gbpSessionId)!.currency, 'gbp');
    // The attempt remembers the effective rate (feed snapshot) as a fallback.
    const gbpPayment = await prisma.payment.findFirstOrThrow({ where: { channel: 'STRIPE', providerTxnId: gbpSessionId } });
    assert.equal(Number(gbpPayment.baseRateSnapshot), 188.6);

    // Stripe converts £45 into KES at 190.6667: KES 8,580.00 (858,000 cents) is what the books record.
    fakeStripe.pay(gbpSessionId, { settlement: { amount: 858_000, currency: 'kes', exchangeRate: 190.6667 } });
    const gbpEvent = signedStripeWebhook(stripeEvent('checkout.session.completed', { id: gbpSessionId }));
    await request(server())
      .post('/api/webhooks/stripe')
      .set('Content-Type', 'application/json')
      .set('Stripe-Signature', gbpEvent.header)
      .send(gbpEvent.payload)
      .expect(200);
    const gbpDone = await aminaGet(`/api/giving/contributions/${gbpGift.body.id}`).expect(200);
    assert.equal(gbpDone.body.contribution.status, 'CONFIRMED');
    assert.equal(gbpDone.body.contribution.currency, 'GBP');
    assert.equal(gbpDone.body.contribution.amountMinor, 4500);
    const gbpEntry = await prisma.ledgerEntry.findUniqueOrThrow({ where: { contributionId: gbpGift.body.id } });
    assert.equal(gbpEntry.amountMinor, 858_000);
    assert.equal(gbpEntry.currency, 'KES');
    assert.equal(gbpEntry.originalAmountMinor, 4500);
    assert.equal(gbpEntry.originalCurrency, 'GBP');
    assert.equal(Number(gbpEntry.fxRate), 190.6667);
    assert.equal(gbpEntry.fxRateSource, 'stripe');
    assert.equal((await aminaGet('/api/projects/prj-water').expect(200)).body.raisedMinor, waterBefore + 858_000);
    const gbpNotice = await prisma.notification.findFirst({
      where: { userId: aminaId, kind: 'GIVING', title: `Gift confirmed · RCPT-${gbpDone.body.contribution.reference}` }
    });
    assert.match(gbpNotice!.body, /£45\.00 for Clean Water for Mtwapa Households is confirmed/);

    // Where Stripe settles in the charge currency (no KES conversion), the books use the effective
    // rate captured when the attempt started — even if the treasurer sets an override before the webhook lands.
    const gbpGift2 = await aminaPost('/api/giving/contributions', {
      fundKind: 'PROJECT',
      projectId: 'prj-water',
      amountMinor: 4500,
      method: 'CARD',
      currency: 'GBP'
    }).expect(201);
    const gbpStart2 = await aminaPost(`/api/giving/contributions/${gbpGift2.body.id}/payments`, { channel: 'STRIPE' }).expect(201);
    const gbpSessionId2 = (gbpStart2.body.redirectUrl as string).split('/').pop() as string;
    await treasurer.put('/api/market-prices/overrides/GBP').send({ value: 200, note: 'Temporary override' }).expect(200);
    fakeStripe.pay(gbpSessionId2, { settlement: { amount: 4500, currency: 'gbp', exchangeRate: null } });
    const gbpEvent2 = signedStripeWebhook(stripeEvent('checkout.session.completed', { id: gbpSessionId2 }));
    await request(server())
      .post('/api/webhooks/stripe')
      .set('Content-Type', 'application/json')
      .set('Stripe-Signature', gbpEvent2.header)
      .send(gbpEvent2.payload)
      .expect(200);
    const gbpEntry2 = await prisma.ledgerEntry.findUniqueOrThrow({ where: { contributionId: gbpGift2.body.id } });
    assert.equal(gbpEntry2.amountMinor, Math.round(4500 * 188.6));
    assert.equal(Number(gbpEntry2.fxRate), 188.6);
    assert.equal(gbpEntry2.fxRateSource, 'treasurer_rate');
    assert.equal(gbpEntry2.originalAmountMinor, 4500);
    assert.equal(gbpEntry2.originalCurrency, 'GBP');

    // Reconciliation on read works for a foreign-currency gift too (no webhook delivered); Stripe settles in KES.
    const gbpGift3 = await aminaPost('/api/giving/contributions', {
      fundKind: 'SADAQAH',
      causeId: 'cause-welfare',
      amountMinor: 2000,
      method: 'CARD',
      currency: 'GBP'
    }).expect(201);
    const gbpStart3 = await aminaPost(`/api/giving/contributions/${gbpGift3.body.id}/payments`, { channel: 'STRIPE' }).expect(201);
    const gbpSessionId3 = (gbpStart3.body.redirectUrl as string).split('/').pop() as string;
    fakeStripe.pay(gbpSessionId3, { settlement: { amount: 400_000, currency: 'kes', exchangeRate: 200 } });
    const gbpDone3 = await aminaGet(`/api/giving/contributions/${gbpGift3.body.id}`).expect(200);
    assert.equal(gbpDone3.body.contribution.status, 'CONFIRMED');
    const gbpEntry3 = await prisma.ledgerEntry.findUniqueOrThrow({ where: { contributionId: gbpGift3.body.id } });
    assert.equal(gbpEntry3.amountMinor, 400_000);
    assert.equal(gbpEntry3.fxRateSource, 'stripe');

    // When a feed currency disappears with no override/legacy rate: it is withdrawn from the selector,
    // members who chose it fall back to KES for display, new card attempts in it are refused, while
    // an attempt that already started still settles at the rate captured when it began.
    await treasurer.delete('/api/market-prices/overrides/GBP').expect(200);
    await treasurer.put('/api/market-prices/overrides/USD').send({ value: 148, note: 'Temporary USD rate' }).expect(200);
    const gbp4 = await aminaPost('/api/giving/contributions', { fundKind: 'ZAKAT', amountMinor: 3000, method: 'CARD', currency: 'GBP' }).expect(201);
    const usdGift = await aminaPost('/api/giving/contributions', { fundKind: 'ZAKAT', amountMinor: 3000, method: 'CARD', currency: 'USD' }).expect(201);
    const usdStart = await aminaPost(`/api/giving/contributions/${usdGift.body.id}/payments`, { channel: 'STRIPE' }).expect(201);
    const usdSessionId = (usdStart.body.redirectUrl as string).split('/').pop() as string;
    await prisma.marketPriceSnapshot.deleteMany({ where: { asset: 'GBP', kind: 'FX' } });
    const afterWithdraw = await aminaGet('/api/giving/currencies').expect(200);
    assert.ok(!afterWithdraw.body.supported.includes('GBP'));
    assert.equal(afterWithdraw.body.preferred, 'KES');
    await aminaPost(`/api/giving/contributions/${gbp4.body.id}/payments`, { channel: 'STRIPE' }).expect(400);
    // Restore the feed from the fake provider; the USD override stays until cleared.
    await treasurer.post('/api/market-prices/refresh').expect(200);
    assert.ok((await aminaGet('/api/giving/currencies').expect(200)).body.supported.includes('GBP'));
    fakeStripe.pay(usdSessionId, { settlement: { amount: 3000, currency: 'usd', exchangeRate: null } });
    const usdEvent = signedStripeWebhook(stripeEvent('checkout.session.completed', { id: usdSessionId }));
    await request(server())
      .post('/api/webhooks/stripe')
      .set('Content-Type', 'application/json')
      .set('Stripe-Signature', usdEvent.header)
      .send(usdEvent.payload)
      .expect(200);
    const usdEntry = await prisma.ledgerEntry.findUniqueOrThrow({ where: { contributionId: usdGift.body.id } });
    assert.equal(usdEntry.amountMinor, Math.round(3000 * 148));
    assert.equal(Number(usdEntry.fxRate), 148);
    assert.equal(usdEntry.fxRateSource, 'treasurer_rate');
    // Leave the member back on KES and the USD rate back on the automatic feed for later tests.
    await treasurer.delete('/api/market-prices/overrides/USD').expect(200);
    await aminaPatch('/api/me', { preferredCurrency: 'KES' }).expect(200);
  });

  await t.test('daily: verse and hadith of the day come from the local canon, same for everyone', async () => {
    await request(server()).get('/api/daily').expect(401);
    const first = await aminaGet('/api/daily').expect(200);
    const day = first.body as {
      date: string;
      verse: { surah: number; ayah: number; surahName: string; surahNameArabic: string; reference: string; arabic: string; english: string; translation: string; source: string };
      hadith: { collection: string; number: number; book: string | null; reference: string; arabic: string; english: string; source: string };
    };

    // The day is the East Africa Time calendar date, and the same call is stable within it.
    const shifted = new Date(Date.now() + 3 * 3600_000);
    const expectedDate = `${shifted.getUTCFullYear()}-${String(shifted.getUTCMonth() + 1).padStart(2, '0')}-${String(shifted.getUTCDate()).padStart(2, '0')}`;
    assert.equal(day.date, expectedDate);
    const second = await aminaGet('/api/daily').expect(200);
    assert.deepEqual(second.body, first.body);

    // The choice is the day number into the local canon: nothing generated, nothing fetched.
    const { readFileSync } = await import('node:fs');
    const { join } = await import('node:path');
    const quran = JSON.parse(readFileSync(join(process.cwd(), 'content', 'quran.json'), 'utf8')) as {
      verses: [number, number, string, string][];
      chapters: [number, string, string, string][];
      translation: string;
    };
    const hadithFile = JSON.parse(readFileSync(join(process.cwd(), 'content', 'hadith.json'), 'utf8')) as {
      source: string;
      collections: { id: string; name: string; books: Record<string, string>; hadiths: [number, number, string, string][] }[];
    };
    const flatHadiths = hadithFile.collections.flatMap((c) => c.hadiths.map((h) => ({ ...h, collection: c.name, books: c.books })));
    assert.equal(quran.verses.length, 6236, 'the local Qur’an copy holds all 6,236 ayat');
    assert.equal(quran.chapters.length, 114);
    assert.ok(flatHadiths.length > 14_000, 'both Sahih collections are present in full');

    const dayNumber = Math.floor(Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(), shifted.getUTCDate()) / 86_400_000);
    const [surah, ayah, arabic, english] = quran.verses[dayNumber % quran.verses.length]!;
    assert.equal(day.verse.surah, surah);
    assert.equal(day.verse.ayah, ayah);
    assert.equal(day.verse.reference, `${surah}:${ayah}`);
    assert.equal(day.verse.surahName, quran.chapters[surah - 1]![1]);
    assert.equal(day.verse.arabic, arabic);
    assert.equal(day.verse.english, english);
    assert.equal(day.verse.translation, 'Saheeh International');
    assert.equal(day.verse.source, 'Quran.com');
    assert.match(day.verse.arabic, /[\u0600-\u06FF]/);
    assert.ok(!/[<>]|&quot;|&amp;/.test(day.verse.english), 'translation is plain text, without footnote markup');

    const expectedHadith = flatHadiths[dayNumber % flatHadiths.length]!;
    assert.equal(day.hadith.number, expectedHadith[0]);
    assert.equal(day.hadith.arabic, expectedHadith[2]);
    assert.equal(day.hadith.english, expectedHadith[3]);
    assert.ok(['Sahih al-Bukhari', 'Sahih Muslim'].includes(day.hadith.collection));
    assert.equal(day.hadith.reference, `${day.hadith.collection} ${day.hadith.number}`);
    assert.equal(day.hadith.source, 'sunnah.com');
    assert.match(day.hadith.arabic, /[\u0600-\u06FF]/);
    assert.ok(day.hadith.english.length > 20);
  });

  await t.test('review: the treasurer sees payments flagged for review, nobody else does', async () => {
    const review = await treasurer.get('/api/giving/review').expect(200);
    const flagged = review.body.payments as {
      id: string;
      channel: string;
      failureCode: string | null;
      failureReason: string | null;
      providerRef: string | null;
      contribution: { reference: string; giver: { fullName: string; phone: string }; fundKind: string };
    }[];
    assert.ok(flagged.length >= 4, 'the mismatch and duplicate payments from earlier tests are listed');
    assert.ok(flagged.every((p) => Boolean(p.failureReason) && Boolean(p.failureCode)));
    assert.ok(flagged.some((p) => p.failureCode === 'duplicate_payment' && p.channel === 'STRIPE'));
    assert.ok(flagged.some((p) => p.failureCode === 'duplicate_payment' && p.channel === 'DARAJA'));
    assert.ok(flagged.some((p) => p.failureCode === 'mismatch' && p.channel === 'STRIPE'));
    assert.ok(flagged.some((p) => p.failureCode === 'mismatch' && p.channel === 'DARAJA'));
    assert.ok(flagged.some((p) => p.contribution.giver.fullName === 'Amina Abdalla' && p.contribution.giver.phone === MEMBER_PHONE));
    // Only the treasurer: the same boundary as the queue, so Zakat stays private to giver and treasurer.
    await aminaGet('/api/giving/review').expect(403);
    await committeeAgent.get('/api/giving/review').expect(403);
    await admin.get('/api/giving/review').expect(403);
    await request(server()).get('/api/giving/review').expect(401);
  });

  await t.test('password: a signed-in member sets a new one, other sessions end and the old password stops working', async () => {
    const newPassword = 'NewAmina-pass-2027';
    await aminaPut('/api/me/password', {}).expect(400);
    await aminaPut('/api/me/password', { newPassword: 'Ab1' }).expect(400);
    await aminaPut('/api/me/password', { newPassword: 'lowercase-2026' }).expect(400);
    await aminaPut('/api/me/password', { newPassword: 'NoNumbersHere' }).expect(400);
    await aminaPut('/api/me/password', { newPassword, userId: 'someone-else' }).expect(400);
    await request(server()).put('/api/me/password').send({ newPassword }).expect(401);

    // A second live session for the same member, so revocation is observable.
    const otherSession = await sessionCookieFor(aminaId);
    assert.equal((await request(server()).get('/api/auth/me').set('Cookie', otherSession).expect(200)).body.id, aminaId);

    const changed = await aminaPut('/api/me/password', { newPassword }).expect(200);
    assert.equal(changed.body.changed, true);
    assert.ok(changed.body.otherSessionsSignedOut >= 1);

    // The session that set the password stays signed in; the other one is out.
    assert.equal((await aminaGet('/api/auth/me').expect(200)).body.id, aminaId);
    await request(server()).get('/api/auth/me').set('Cookie', otherSession).expect(401);

    // The stored hash verifies the new password and refuses the old one.
    const stored = await prisma.user.findUniqueOrThrow({ where: { id: aminaId }, select: { passwordHash: true } });
    assert.ok(stored.passwordHash && stored.passwordHash !== newPassword);
    assert.equal(await verifyPassword(stored.passwordHash!, newPassword), true);
    assert.equal(await verifyPassword(stored.passwordHash!, MEMBER_PASSWORD), false);

    // The audit trail records the change but never the password.
    const audit = await prisma.auditLog.findFirst({ where: { action: 'auth.password_changed', targetId: aminaId } });
    assert.equal(audit?.actorId, aminaId);
    assert.equal(typeof (audit?.metadata as { otherSessionsSignedOut?: number })?.otherSessionsSignedOut, 'number');
    assert.ok(!JSON.stringify(audit?.metadata).includes(newPassword));
  });
});

test('community feed v2: polls, reactions, acknowledgements, pinning, replies, mentions and undo', async (t) => {
  const aminaCookie = await sessionCookieFor(aminaId);
  const amina = {
    get: (url: string) => request(server()).get(url).set('Cookie', aminaCookie),
    post: (url: string, body: Record<string, unknown> = {}) =>
      request(server()).post(url).set('Cookie', aminaCookie).set('Origin', ALLOWED_ORIGIN).send(body),
    delete: (url: string) => request(server()).delete(url).set('Cookie', aminaCookie).set('Origin', ALLOWED_ORIGIN)
  };
  const plainUser = await prisma.user.create({
    data: {
      phone: '+254799555123',
      fullName: 'Safiya Suleiman',
      role: 'MEMBER',
      status: 'ACTIVE',
      phoneVerifiedAt: new Date()
    }
  });
  const plain = await cookieClient(plainUser.id);
  const plainPost = (url: string, body: Record<string, unknown> = {}) =>
    plain.post(url).set('Origin', ALLOWED_ORIGIN).send(body);
  const adminPost = (url: string, body: Record<string, unknown> = {}) =>
    admin.post(url).set('Origin', ALLOWED_ORIGIN).send(body);
  const committeePost = (url: string, body: Record<string, unknown> = {}) =>
    committeeAgent.post(url).set('Origin', ALLOWED_ORIGIN).send(body);

  const people = await prisma.user.findMany({
    where: { id: { in: [aminaId, adminId, committeeId, plainUser.id] } },
    select: { id: true, fullName: true }
  });
  const nameOf = (id: string) => people.find((person) => person.id === id)?.fullName ?? '';
  const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

  await t.test('polls: validation, secret ballot, change vote, multi-select, close and one reminder', async () => {
    const newPoll = (
      options: string[],
      extra: Record<string, unknown> = {},
      body = 'Which Saturday works best for the year-end gathering?'
    ) => amina.post('/api/community/posts', { kind: 'POLL', body, poll: { options, ...extra } });

    await amina.post('/api/community/posts', { kind: 'POLL', body: 'No options attached' }).expect(400);
    await amina.post('/api/community/posts', { kind: 'NOTE', body: 'Not a poll', poll: { options: ['A', 'B'] } }).expect(400);
    await newPoll(['Only one']).expect(400);
    await newPoll(['1', '2', '3', '4', '5', '6', '7']).expect(400);
    await newPoll(['Same', ' same ']).expect(400);
    await newPoll(['A', 'B'], { maxSelections: 2 }).expect(400);
    await newPoll(['A', 'B'], { allowMultiple: true, maxSelections: 3 }).expect(400);
    await newPoll(['A', 'B'], { durationDays: 5 }).expect(400);
    await newPoll(['A', 'B'], { surprise: true }).expect(400);

    const before = Date.now();
    const created = await newPoll(['Saturday 26 December', 'Saturday 2 January', 'Saturday 9 January'], { durationDays: 3 }).expect(201);
    assert.equal(created.body.kind, 'POLL');
    assert.equal(created.body.poll.options.length, 3);
    assert.equal(created.body.poll.allowMultiple, false);
    assert.equal(created.body.poll.voted, false);
    assert.equal(created.body.poll.resultsVisible, true); // the member who asked sees turnout
    assert.equal(created.body.poll.totalVotes, 0);
    assert.equal(created.body.poll.canClose, true);
    assert.equal(created.body.poll.canRemind, true);
    const closesAt = new Date(created.body.poll.closesAt).getTime();
    assert.ok(closesAt >= before + 3 * 86_400_000 - 5_000 && closesAt <= Date.now() + 3 * 86_400_000 + 5_000);
    const pollPostId = created.body.id as string;
    const [optA, optB, optC] = created.body.poll.options as Array<{ id: string; label: string }>;
    const pollAudit = await prisma.auditLog.findFirst({ where: { action: 'community.post_created', targetId: pollPostId } });
    assert.deepEqual(pollAudit?.metadata, { kind: 'POLL', options: 3, allowMultiple: false, durationDays: 3 });
    assert.ok(!JSON.stringify(pollAudit?.metadata).includes('Saturday'));

    // A member who has not voted cannot see counts or turnout. (Moderators can.)
    const beforeVote = (await plain.get(`/api/community/posts/${pollPostId}`).expect(200)).body.poll;
    assert.equal(beforeVote.resultsVisible, false);
    assert.equal(beforeVote.totalVotes, 0);
    assert.ok(beforeVote.options.every((option: { count: number; percent: number }) => option.count === 0 && option.percent === 0));

    // One answer per ballot in a single-choice poll; options must belong to this poll.
    await adminPost(`/api/community/posts/${pollPostId}/poll/vote`, { optionIds: [optA.id, optB.id] }).expect(400);
    await adminPost(`/api/community/posts/${pollPostId}/poll/vote`, { optionIds: ['not-an-option'] }).expect(400);
    await adminPost(`/api/community/posts/${pollPostId}/poll/vote`, { optionIds: [] }).expect(400);
    const adminVote = await adminPost(`/api/community/posts/${pollPostId}/poll/vote`, { optionIds: [optA.id] }).expect(200);
    assert.equal(adminVote.body.voted, true);
    assert.equal(adminVote.body.resultsVisible, true);
    assert.equal(adminVote.body.totalVotes, 1);
    assert.deepEqual(adminVote.body.yourOptionIds, [optA.id]);
    assert.deepEqual(
      adminVote.body.options.map((option: { count: number; percent: number; selected: boolean }) => [
        option.count,
        option.percent,
        option.selected
      ]),
      [
        [1, 100, true],
        [0, 0, false],
        [0, 0, false]
      ]
    );
    // Changing a vote replaces the ballot instead of adding a second one.
    const changed = await adminPost(`/api/community/posts/${pollPostId}/poll/vote`, { optionIds: [optB.id] }).expect(200);
    assert.equal(changed.body.totalVotes, 1);
    assert.deepEqual(changed.body.yourOptionIds, [optB.id]);
    assert.deepEqual(changed.body.options.map((option: { count: number }) => option.count), [0, 1, 0]);
    // Amina (the creator) votes too.
    await amina.post(`/api/community/posts/${pollPostId}/poll/vote`, { optionIds: [optB.id] }).expect(200);
    const twoVotes = (await amina.get(`/api/community/posts/${pollPostId}`).expect(200)).body.poll;
    assert.equal(twoVotes.totalVotes, 2);
    assert.deepEqual(twoVotes.options.map((option: { count: number; percent: number }) => [option.count, option.percent]), [
      [0, 0],
      [2, 100],
      [0, 0]
    ]);
    // The still-undecided member sees no counts, no turnout and no clues about other voters.
    const hiddenView = (await plain.get(`/api/community/posts/${pollPostId}`).expect(200)).body.poll;
    assert.equal(hiddenView.resultsVisible, false);
    assert.equal(hiddenView.totalVotes, 0);
    assert.ok(hiddenView.options.every((option: { count: number }) => option.count === 0));
    assert.ok(!JSON.stringify(hiddenView).includes(adminId));
    assert.ok(!JSON.stringify(twoVotes).includes(adminId));

    // Only the member who asked (or a moderator) may close it.
    await plainPost(`/api/community/posts/${pollPostId}/poll/close`).expect(403);
    const closed = await amina.post(`/api/community/posts/${pollPostId}/poll/close`).expect(200);
    assert.equal(closed.body.closed, true);
    assert.ok(closed.body.closedAt);
    assert.equal(closed.body.canClose, false);
    assert.equal(closed.body.canRemind, false);
    assert.equal(closed.body.totalVotes, 2);
    await adminPost(`/api/community/posts/${pollPostId}/poll/vote`, { optionIds: [optC.id] }).expect(409);
    await amina.post(`/api/community/posts/${pollPostId}/poll/close`).expect(409);
    const closedAudit = await prisma.auditLog.findFirst({ where: { action: 'community.poll_closed', targetId: pollPostId } });
    assert.deepEqual(closedAudit?.metadata, { votes: 2 });
    // Now everyone sees the result, and voting is no longer possible.
    const finalView = (await plain.get(`/api/community/posts/${pollPostId}`).expect(200)).body.poll;
    assert.equal(finalView.closed, true);
    assert.equal(finalView.resultsVisible, true);
    assert.deepEqual(finalView.options.map((option: { count: number }) => option.count), [0, 2, 0]);

    // Multiple answers with a limit; percentages are shares of voters.
    const multi = await newPoll(['A', 'B', 'C'], { allowMultiple: true, maxSelections: 2, durationDays: 7 }).expect(201);
    const multiId = multi.body.id as string;
    const [m1, m2, m3] = multi.body.poll.options as Array<{ id: string }>;
    await adminPost(`/api/community/posts/${multiId}/poll/vote`, { optionIds: [m1.id, m2.id, m3.id] }).expect(400);
    const multiVote = await adminPost(`/api/community/posts/${multiId}/poll/vote`, { optionIds: [m1.id, m2.id] }).expect(200);
    assert.equal(multiVote.body.totalVotes, 1);
    assert.deepEqual(multiVote.body.options.map((option: { count: number; percent: number }) => [option.count, option.percent]), [
      [1, 100],
      [1, 100],
      [0, 0]
    ]);
    await plainPost(`/api/community/posts/${multiId}/poll/vote`, { optionIds: [m2.id] }).expect(200);
    const twoMulti = (await admin.get(`/api/community/posts/${multiId}`).expect(200)).body.poll;
    assert.equal(twoMulti.totalVotes, 2);
    assert.deepEqual(twoMulti.options.map((option: { count: number }) => option.count), [1, 2, 0]);
    assert.deepEqual(twoMulti.options.map((option: { percent: number }) => option.percent), [50, 100, 0]);

    // One reminder, from the member who asked only, to members who have not voted.
    const open = await newPoll(['Tea', 'Coffee'], { durationDays: 1 }, 'Tea or coffee after the meeting?').expect(201);
    const openId = open.body.id as string;
    await plainPost(`/api/community/posts/${openId}/poll/remind`).expect(403);
    await amina.post(`/api/community/posts/${openId}/poll/vote`, { optionIds: [open.body.poll.options[0].id] }).expect(200);
    const activeCount = await prisma.user.count({ where: { status: 'ACTIVE' } });
    const reminderTitle = `${nameOf(aminaId)} asked you to vote`;
    const remindersBefore = await prisma.notification.count({ where: { title: reminderTitle } });
    const remind = await amina.post(`/api/community/posts/${openId}/poll/remind`).expect(200);
    assert.equal(remind.body.notified, activeCount - 1);
    assert.ok(remind.body.remindedAt);
    assert.equal(await prisma.notification.count({ where: { title: reminderTitle } }), remindersBefore + activeCount - 1);
    const reminder = await prisma.notification.findFirst({ where: { userId: plainUser.id, title: reminderTitle } });
    assert.equal(reminder?.link, `/community?post=${openId}`);
    assert.equal(reminder?.body, 'Tea or coffee after the meeting?');
    await amina.post(`/api/community/posts/${openId}/poll/remind`).expect(409);
    const remindAudit = await prisma.auditLog.findFirst({ where: { action: 'community.poll_reminded', targetId: openId } });
    assert.deepEqual(remindAudit?.metadata, { notified: activeCount - 1 });
    const openView = (await amina.get(`/api/community/posts/${openId}`).expect(200)).body.poll;
    assert.equal(openView.canRemind, false);
    assert.ok(openView.remindedAt);

    // A poll past its closing time refuses votes even if nobody pressed close.
    const openPollRow = await prisma.poll.findUniqueOrThrow({ where: { postId: openId } });
    await prisma.poll.update({ where: { id: openPollRow.id }, data: { closesAt: new Date(Date.now() - 1000) } });
    await adminPost(`/api/community/posts/${openId}/poll/vote`, { optionIds: [open.body.poll.options[1].id] }).expect(409);
    const lapsed = (await amina.get(`/api/community/posts/${openId}`).expect(200)).body.poll;
    assert.equal(lapsed.closed, true);
    assert.equal(lapsed.resultsVisible, true);

    // Poll endpoints reject posts that are not polls, and missing posts.
    const plainNote = await amina.post('/api/community/posts', { body: 'A plain note, not a poll.' }).expect(201);
    await adminPost(`/api/community/posts/${plainNote.body.id}/poll/vote`, { optionIds: [optA.id] }).expect(400);
    await adminPost(`/api/community/posts/${plainNote.body.id}/poll/close`).expect(400);
    await amina.post('/api/community/posts/missing-post/poll/close').expect(404);
  });

  await t.test('reactions: four warm choices, one per member, names behind them', async () => {
    const note = await amina.post('/api/community/posts', { body: 'Alhamdulillah, the new pump passed its test today.' }).expect(201);
    const id = note.body.id as string;
    assert.equal(note.body.myReaction, null);
    assert.deepEqual(note.body.reactions, []);
    await amina.post(`/api/community/posts/${id}/reaction`, { type: 'SAD' }).expect(400);

    const first = await amina.post(`/api/community/posts/${id}/reaction`, { type: 'MASHALLAH' }).expect(200);
    assert.deepEqual(
      { reacted: first.body.reacted, count: first.body.count, myReaction: first.body.myReaction },
      { reacted: true, count: 1, myReaction: 'MASHALLAH' }
    );
    assert.deepEqual(
      first.body.reactions.map((tally: { type: string; count: number; reactors: Array<{ fullName: string }> }) => [
        tally.type,
        tally.count,
        tally.reactors.map((reactor) => reactor.fullName)
      ]),
      [['MASHALLAH', 1, [nameOf(aminaId)]]]
    );

    // Picking another reaction swaps it; the total stays the same.
    const swapped = await amina.post(`/api/community/posts/${id}/reaction`, { type: 'JAZAKALLAH' }).expect(200);
    assert.equal(swapped.body.count, 1);
    assert.equal(swapped.body.myReaction, 'JAZAKALLAH');
    assert.deepEqual(swapped.body.reactions.map((tally: { type: string }) => tally.type), ['JAZAKALLAH']);

    // Someone else adds a different reaction; both tallies appear in vocabulary order.
    const second = await adminPost(`/api/community/posts/${id}/reaction`, { type: 'CONGRATULATE' }).expect(200);
    assert.deepEqual(second.body.reactions.map((tally: { type: string }) => tally.type), ['JAZAKALLAH', 'CONGRATULATE']);
    const listed = await admin.get(`/api/community/posts/${id}`).expect(200);
    assert.equal(listed.body.reactionCount, 2);
    assert.equal(listed.body.myReaction, 'CONGRATULATE');
    const jazak = listed.body.reactions.find((tally: { type: string }) => tally.type === 'JAZAKALLAH');
    assert.equal(jazak.reactors[0].id, aminaId);

    // Picking your current reaction again removes it, leaving the other member's.
    const removed = await adminPost(`/api/community/posts/${id}/reaction`, { type: 'CONGRATULATE' }).expect(200);
    assert.equal(removed.body.count, 1);
    assert.equal(removed.body.myReaction, null);
    assert.deepEqual(removed.body.reactions.map((tally: { type: string }) => tally.type), ['JAZAKALLAH']);
    const plainView = await plain.get(`/api/community/posts/${id}`).expect(200);
    assert.equal(plainView.body.reacted, false);
    assert.equal(plainView.body.reactionCount, 1);
    assert.equal(plainView.body.myReaction, null);
    await plainPost('/api/community/posts/missing-post/reaction', { type: 'DUA' }).expect(404);
  });

  await t.test('notices & recommendations: pin up to three, read acknowledgements, mark resolved', async () => {
    const noticeA = await committeePost('/api/community/posts', { kind: 'ANNOUNCEMENT', body: 'Eid prayer will be at 7:00am at the grounds.' }).expect(201);
    const noticeB = await committeePost('/api/community/posts', { kind: 'ANNOUNCEMENT', body: 'Road closure near Jamnagar House on Sunday.' }).expect(201);
    const noticeC = await committeePost('/api/community/posts', { kind: 'ANNOUNCEMENT', body: 'Zakat desk open after Jumu‘ah this week.' }).expect(201);
    const note = await amina.post('/api/community/posts', { body: 'A member note that cannot be pinned.' }).expect(201);
    const noticeIds = [noticeA.body.id, noticeB.body.id, noticeC.body.id] as string[];

    // The notice notification deep-links to the post itself.
    const noticeNotification = await prisma.notification.findFirst({
      where: { userId: aminaId, title: 'New notice from the committee', link: `/community?post=${noticeIds[2]}` }
    });
    assert.ok(noticeNotification);

    // Pin: moderators only, notices only.
    await plainPost(`/api/community/posts/${noticeIds[0]}/pin`, { pinned: true }).expect(403);
    await amina.post(`/api/community/posts/${noticeIds[0]}/pin`, { pinned: true }).expect(403);
    await committeePost(`/api/community/posts/${note.body.id}/pin`, { pinned: true }).expect(400);
    assert.equal(noticeA.body.canPin, true);
    assert.equal(note.body.canPin, false);
    const pinnedIds: string[] = [];
    for (const id of noticeIds) {
      const pinned = await committeePost(`/api/community/posts/${id}/pin`, { pinned: true }).expect(200);
      assert.equal(pinned.body.pinned, true);
      pinnedIds.push(id);
      await sleep(5);
    }
    // Pinned notices lead the feed, most recently pinned first; then everything else newest first.
    const feed = (await amina.get('/api/community/posts?limit=10').expect(200)).body;
    assert.deepEqual(feed.posts.slice(0, 3).map((post: { id: string }) => post.id), [...pinnedIds].reverse());
    assert.ok(feed.posts.slice(3).every((post: { pinned: boolean }) => !post.pinned));
    const pinAudit = await prisma.auditLog.findFirst({ where: { action: 'community.post_pinned', targetId: noticeIds[0] } });
    assert.equal(pinAudit?.actorId, committeeId);

    // A fourth pinned notice is refused until one is unpinned.
    const noticeD = await committeePost('/api/community/posts', { kind: 'ANNOUNCEMENT', body: 'Fourth notice waiting for a free pin.' }).expect(201);
    await committeePost(`/api/community/posts/${noticeD.body.id}/pin`, { pinned: true }).expect(409);
    const unpinned = await adminPost(`/api/community/posts/${noticeIds[0]}/pin`, { pinned: false }).expect(200);
    assert.equal(unpinned.body.pinned, false);
    assert.ok(await prisma.auditLog.findFirst({ where: { action: 'community.post_unpinned', targetId: noticeIds[0] } }));
    await committeePost(`/api/community/posts/${noticeD.body.id}/pin`, { pinned: true }).expect(200);
    const noticesFeed = (await plain.get('/api/community/posts?filter=notices&limit=5').expect(200)).body;
    assert.equal(noticesFeed.posts[0].id, noticeD.body.id);
    assert.ok(noticesFeed.posts.every((post: { kind: string }) => post.kind === 'ANNOUNCEMENT'));

    // Paged feed keeps pinned notices up top and still walks cleanly without duplicates.
    const page1 = (await plain.get('/api/community/posts?limit=4').expect(200)).body;
    assert.equal(page1.posts[0].id, noticeD.body.id);
    assert.ok(page1.nextCursor);
    const page2 = (await plain.get(`/api/community/posts?limit=4&cursor=${page1.nextCursor}`).expect(200)).body;
    const seen = new Set([...page1.posts, ...page2.posts].map((post: { id: string }) => post.id));
    assert.equal(seen.size, page1.posts.length + page2.posts.length);

    // Acknowledgements: notices only, toggled per member, counts shared.
    await amina.post(`/api/community/posts/${note.body.id}/acknowledgement`).expect(400);
    const acked = await amina.post(`/api/community/posts/${noticeB.body.id}/acknowledgement`, {}).expect(200);
    assert.deepEqual(acked.body, { acknowledged: true, count: 1 });
    assert.deepEqual(await committeePost(`/api/community/posts/${noticeB.body.id}/acknowledgement`, {}).expect(200).then((res) => res.body), {
      acknowledged: true,
      count: 2
    });
    const aminaNoticeView = (await amina.get(`/api/community/posts/${noticeB.body.id}`).expect(200)).body;
    assert.equal(aminaNoticeView.acknowledged, true);
    assert.equal(aminaNoticeView.acknowledgementCount, 2);
    assert.equal(aminaNoticeView.canAcknowledge, true);
    const plainNoticeView = (await plain.get(`/api/community/posts/${noticeB.body.id}`).expect(200)).body;
    assert.equal(plainNoticeView.acknowledged, false);
    assert.equal(plainNoticeView.acknowledgementCount, 2);
    const unacked = await amina.post(`/api/community/posts/${noticeB.body.id}/acknowledgement`, {}).expect(200);
    assert.deepEqual(unacked.body, { acknowledged: false, count: 1 });
    assert.equal((await amina.get(`/api/community/posts/${noticeB.body.id}`).expect(200)).body.acknowledged, false);
    await plainPost('/api/community/posts/missing-post/acknowledgement').expect(404);

    // Recommendations: author or moderator resolves; anyone else is refused.
    const rec = await amina.post('/api/community/posts', { kind: 'RECOMMENDATION', body: 'Can anyone recommend a reliable tailor in Mombasa?' }).expect(201);
    assert.equal(rec.body.canResolve, true);
    assert.equal(rec.body.resolved, false);
    await plainPost(`/api/community/posts/${rec.body.id}/resolve`, { resolved: true }).expect(403);
    await committeePost(`/api/community/posts/${note.body.id}/resolve`, { resolved: true }).expect(400);
    const resolved = await committeePost(`/api/community/posts/${rec.body.id}/resolve`, { resolved: true }).expect(200);
    assert.equal(resolved.body.resolved, true);
    assert.equal(resolved.body.canResolve, true);
    const resolvedView = (await plain.get(`/api/community/posts/${rec.body.id}`).expect(200)).body;
    assert.equal(resolvedView.resolved, true);
    assert.equal(resolvedView.canResolve, false);
    assert.ok(await prisma.auditLog.findFirst({ where: { action: 'community.post_resolved', targetId: rec.body.id } }));
    const reopened = await amina.post(`/api/community/posts/${rec.body.id}/resolve`, { resolved: false }).expect(200);
    assert.equal(reopened.body.resolved, false);
    assert.ok(await prisma.auditLog.findFirst({ where: { action: 'community.post_reopened', targetId: rec.body.id } }));
  });

  await t.test('replies, mentions, deep links and undo', async () => {
    const aminaName = nameOf(aminaId);
    const adminName = nameOf(adminId);
    const plainName = nameOf(plainUser.id);
    const post = await amina.post('/api/community/posts', { body: 'Who is coming to the cleanup on Saturday morning?' }).expect(201);
    const postId = post.body.id as string;

    // A top-level comment notifies the post author, with a deep link straight to the comment.
    const top = await adminPost(`/api/community/posts/${postId}/comments`, { body: 'I will be there with the pick-up, insha’Allah.' }).expect(201);
    assert.equal(top.body.parentId, null);
    const topNotice = await prisma.notification.findFirst({ where: { userId: aminaId, link: `/community?post=${postId}&comment=${top.body.id}` } });
    assert.equal(topNotice?.title, `${adminName} commented on your post`);
    assert.equal(topNotice?.kind, 'COMMUNITY');

    // Replying joins the thread under the top-level comment and notifies that comment's author.
    const reply = await amina
      .post(`/api/community/posts/${postId}/comments`, { body: 'JazakAllah khair, see you at 8.', parentId: top.body.id })
      .expect(201);
    assert.equal(reply.body.parentId, top.body.id);
    const replyNotice = await prisma.notification.findFirst({ where: { userId: adminId, link: `/community?post=${postId}&comment=${reply.body.id}` } });
    assert.equal(replyNotice?.title, `${aminaName} replied to your comment`);

    // Replying to a reply stays one level deep; the mention is the one notification sent (no duplicate).
    const nested = await plainPost(`/api/community/posts/${postId}/comments`, {
      body: `@${aminaName} should I bring gloves?`,
      parentId: reply.body.id
    }).expect(201);
    assert.equal(nested.body.parentId, top.body.id);
    const mentionNotice = await prisma.notification.findFirst({
      where: { userId: aminaId, link: `/community?post=${postId}&comment=${nested.body.id}` }
    });
    assert.equal(mentionNotice?.title, `${plainName} mentioned you in a comment`);
    assert.equal(
      await prisma.notification.count({ where: { userId: aminaId, link: `/community?post=${postId}&comment=${nested.body.id}` } }),
      1
    );

    // Mentioning another member notifies them, linked to the comment.
    const mentionAdmin = await amina
      .post(`/api/community/posts/${postId}/comments`, { body: `@${adminName} could you bring the ladder too?` })
      .expect(201);
    assert.equal(
      await prisma.notification.count({
        where: {
          userId: adminId,
          link: `/community?post=${postId}&comment=${mentionAdmin.body.id}`,
          title: `${aminaName} mentioned you in a comment`
        }
      }),
      1
    );

    // A parent must belong to this post and still be visible.
    const other = await amina.post('/api/community/posts', { body: 'Another note.' }).expect(201);
    const stranger = await adminPost(`/api/community/posts/${other.body.id}/comments`, { body: 'A comment on another post.' }).expect(201);
    await amina.post(`/api/community/posts/${postId}/comments`, { body: 'Cross-thread reply', parentId: stranger.body.id }).expect(400);
    await amina.post(`/api/community/posts/${postId}/comments`, { body: 'Missing parent', parentId: 'missing-comment' }).expect(400);
    await amina.post('/api/community/posts/missing-post/comments', { body: 'Hello', parentId: top.body.id }).expect(404);

    // The thread comes back flat, oldest first, replies flagged with their top-level parent.
    const full = (await plain.get(`/api/community/posts/${postId}`).expect(200)).body;
    assert.equal(full.commentCount, 4);
    assert.deepEqual(full.comments.map((comment: { id: string }) => comment.id), [top.body.id, reply.body.id, nested.body.id, mentionAdmin.body.id]);
    assert.deepEqual(full.comments.map((comment: { parentId: string | null }) => comment.parentId), [null, top.body.id, top.body.id, null]);
    assert.equal(full.comments[1].mine, false);
    assert.equal(full.comments[1].canRemove, false);
    assert.equal(full.comments[2].mine, true);
    assert.equal(full.comments[2].author.fullName, plainName);

    // Undo: only the member who removed the comment, only within the window, only while the post is up.
    const toUndo = await amina.post(`/api/community/posts/${postId}/comments`, { body: 'Oops, duplicate message.' }).expect(201);
    const undoId = toUndo.body.id as string;
    await amina.delete(`/api/community/comments/${undoId}`).expect(200);
    assert.equal((await plain.get(`/api/community/posts/${postId}`).expect(200)).body.commentCount, 4);
    await plainPost(`/api/community/comments/${undoId}/restore`).expect(403);
    const restored = await amina.post(`/api/community/comments/${undoId}/restore`, {}).expect(200);
    assert.equal(restored.body.id, undoId);
    assert.equal(restored.body.parentId, null);
    assert.equal(restored.body.mine, true);
    assert.equal((await plain.get(`/api/community/posts/${postId}`).expect(200)).body.commentCount, 5);
    await amina.post(`/api/community/comments/${undoId}/restore`, {}).expect(409);
    assert.ok(await prisma.auditLog.findFirst({ where: { action: 'community.comment_restored', targetId: undoId } }));

    // A moderator removing someone else's comment cannot be undone by its author…
    const moderated = await plainPost(`/api/community/posts/${postId}/comments`, { body: 'A comment a moderator will remove.' }).expect(201);
    await committeeAgent.delete(`/api/community/comments/${moderated.body.id}`).set('Origin', ALLOWED_ORIGIN).expect(200);
    await plainPost(`/api/community/comments/${moderated.body.id}/restore`).expect(403);
    // …while the moderator who removed it can undo.
    const moderatorUndo = await committeePost(`/api/community/comments/${moderated.body.id}/restore`, {}).expect(200);
    assert.equal(moderatorUndo.body.id, moderated.body.id);

    // Removing a top-level comment takes its replies with it; undo brings the whole thread back.
    await committeeAgent.delete(`/api/community/comments/${top.body.id}`).set('Origin', ALLOWED_ORIGIN).expect(200);
    const rootGone = (await plain.get(`/api/community/posts/${postId}`).expect(200)).body;
    assert.ok(!rootGone.comments.some((comment: { id: string }) => [top.body.id, reply.body.id, nested.body.id].includes(comment.id)));
    const rootRestored = await committeePost(`/api/community/comments/${top.body.id}/restore`, {}).expect(200);
    assert.equal(rootRestored.body.id, top.body.id);
    const threadBack = (await plain.get(`/api/community/posts/${postId}`).expect(200)).body;
    assert.deepEqual(threadBack.comments.slice(0, 3).map((comment: { id: string }) => comment.id), [top.body.id, reply.body.id, nested.body.id]);

    // Past the five-minute window the undo is refused.
    const stale = await amina.post(`/api/community/posts/${postId}/comments`, { body: 'A comment removed a while ago.' }).expect(201);
    await amina.delete(`/api/community/comments/${stale.body.id}`).expect(200);
    await prisma.comment.update({ where: { id: stale.body.id }, data: { removedAt: new Date(Date.now() - 6 * 60_000) } });
    await amina.post(`/api/community/comments/${stale.body.id}/restore`, {}).expect(409);

    // A removed post cannot get its comments back, and a removed post is 404 by id.
    const doomedPost = await amina.post('/api/community/posts', { body: 'A post about to be removed.' }).expect(201);
    const doomedComment = await amina.post(`/api/community/posts/${doomedPost.body.id}/comments`, { body: 'A comment on a post that will go.' }).expect(201);
    await amina.delete(`/api/community/comments/${doomedComment.body.id}`).expect(200);
    await amina.delete(`/api/community/posts/${doomedPost.body.id}`).expect(200);
    await amina.post(`/api/community/comments/${doomedComment.body.id}/restore`, {}).expect(400);
    await plain.get(`/api/community/posts/${doomedPost.body.id}`).expect(404);
    await amina.post('/api/community/comments/missing-comment/restore', {}).expect(404);

    const actions = new Set(
      (await admin.get('/api/admin/audit?limit=200').expect(200)).body.map((entry: { action: string }) => entry.action)
    );
    for (const action of [
      'community.post_pinned',
      'community.post_unpinned',
      'community.post_resolved',
      'community.post_reopened',
      'community.poll_closed',
      'community.poll_reminded',
      'community.comment_restored'
    ]) {
      assert.ok(actions.has(action), `missing audit action ${action}`);
    }
  });
});

test('project proposals: suggest, committee vote, treasurer budget, hold override and publish', async (t) => {
  const as = (agent: Awaited<ReturnType<typeof cookieClient>>) => ({
    get: (url: string) => agent.get(url),
    post: (url: string, body: Record<string, unknown> = {}) => agent.post(url).set('Origin', ALLOWED_ORIGIN).send(body)
  });
  const amina = as(await cookieClient(aminaId));
  const adminPost = (url: string, body: Record<string, unknown> = {}) =>
    admin.post(url).set('Origin', ALLOWED_ORIGIN).send(body);
  const extraCommittee = await prisma.user.create({
    data: { phone: '+254799555301', fullName: 'Maryam Committee', role: Role.COMMITTEE, status: UserStatus.ACTIVE, phoneVerifiedAt: new Date() }
  });
  const extraTreasurer = await prisma.user.create({
    data: { phone: '+254799555302', fullName: 'Zainab Treasurer', role: Role.TREASURER, status: UserStatus.ACTIVE, phoneVerifiedAt: new Date() }
  });
  const extraMember = await prisma.user.create({
    data: { phone: '+254799555303', fullName: 'Safiya Supporter', role: Role.MEMBER, status: UserStatus.ACTIVE, phoneVerifiedAt: new Date() }
  });
  const treasurer = as(await cookieClient(extraTreasurer.id));
  const plain = as(await cookieClient(extraMember.id));
  const committeeUsers = await prisma.user.findMany({
    where: { role: Role.COMMITTEE, status: UserStatus.ACTIVE },
    select: { id: true, fullName: true },
    orderBy: { createdAt: 'asc' }
  });
  const committeeClients = await Promise.all(committeeUsers.map(async (user) => ({ user, ...as(await cookieClient(user.id)) })));
  const committeeSize = committeeUsers.length;
  const majority = Math.floor(committeeSize / 2) + 1;
  const overrideRequired = Math.max(1, Math.ceil((committeeSize * 2) / 3));
  assert.ok(committeeSize >= 3, 'expected at least three active committee members');
  assert.ok(majority >= 2, 'expected a majority of at least two for these checks');

  const proposalInput = (title: string) => ({
    title,
    category: 'Water',
    summary: 'A solar pump and tank so the madrasa and nearby homes have clean water.',
    description:
      'The well is dug and the pump house is ready. This project fits a solar pump, panels, a raised tank and three water points for the madrasa and neighbouring homes.',
    targetMinor: 50_000_000,
    budgetItems: [
      { label: 'Solar pump and panels', amountMinor: 30_000_000 },
      { label: 'Tank, piping and water points', amountMinor: 15_000_000 }
    ]
  });
  const linkFor = (id: string) => `/projects?tab=proposals&proposal=${id}`;

  await t.test('submitting: validation, privacy of roles and first notifications', async () => {
    await request(server()).get('/api/project-proposals').expect(401);
    await plain.post('/api/project-proposals').set('Origin', ALLOWED_ORIGIN).send({}).expect(400);
    await amina.post('/api/project-proposals', proposalInput('   ')).expect(400);
    await amina.post('/api/project-proposals', { ...proposalInput('Small title'), title: 'abc' }).expect(400);
    await amina
      .post('/api/project-proposals', {
        ...proposalInput('Too much budget'),
        budgetItems: [{ label: 'Everything', amountMinor: 60_000_000 }]
      })
      .expect(400);
    await amina.post('/api/project-proposals', { ...proposalInput('No budget lines'), budgetItems: [] }).expect(400);
    await amina
      .post('/api/project-proposals', { ...proposalInput('Bad line'), budgetItems: [{ label: 'X', amountMinor: 0 }] })
      .expect(400);
    await amina.post('/api/project-proposals', { ...proposalInput('Target zero'), targetMinor: 0 }).expect(400);
    await amina
      .post('/api/project-proposals', { ...proposalInput('Sneaky field'), surprise: true })
      .expect(400);

    const created = await amina.post('/api/project-proposals', proposalInput('Solar water for the Mtwapa madrasa')).expect(201);
    const body = created.body;
    assert.equal(body.status, 'SUBMITTED');
    assert.equal(body.currency, 'KES');
    assert.equal(body.targetMinor, 50_000_000);
    assert.equal(body.budgetMinor, 45_000_000);
    assert.equal(body.mine, true);
    assert.equal(body.canWithdraw, true);
    assert.equal(body.canVote, false);
    assert.equal(body.canHold, false);
    assert.equal(body.canPublish, false);
    assert.equal(body.canDecideBudget, false);
    assert.equal(body.myVote, null);
    assert.deepEqual(body.budgetItems.map((item: { label: string; amountMinor: number; sortOrder: number }) => [item.label, item.amountMinor, item.sortOrder]), [
      ['Solar pump and panels', 30_000_000, 0],
      ['Tank, piping and water points', 15_000_000, 1]
    ]);
    assert.deepEqual(
      { committeeSize: body.votes.committeeSize, required: body.votes.required, approve: body.votes.approve, reject: body.votes.reject, cast: body.votes.cast },
      { committeeSize, required: majority, approve: 0, reject: 0, cast: [] }
    );
    assert.deepEqual(
      { committeeSize: body.override.committeeSize, required: body.override.required, count: body.override.count },
      { committeeSize, required: overrideRequired, count: 0 }
    );
    const proposalId = body.id as string;

    const submittedAudit = await prisma.auditLog.findFirst({ where: { action: 'project_proposal.submitted', targetId: proposalId } });
    assert.equal(submittedAudit?.actorId, aminaId);
    assert.deepEqual(submittedAudit?.metadata, { targetMinor: 50_000_000, budgetMinor: 45_000_000, lines: 2 });
    assert.ok(!JSON.stringify(submittedAudit?.metadata).includes('Solar water'));

    // Every committee member (except the proposer) is invited to consider it.
    for (const member of committeeUsers) {
      const notice = await prisma.notification.findFirst({ where: { userId: member.id, link: linkFor(proposalId) } });
      if (member.id === aminaId) continue;
      assert.ok(notice, `committee member ${member.fullName} was not notified`);
      assert.equal(notice?.title, 'New project proposal: Solar water for the Mtwapa madrasa');
      assert.equal(notice?.kind, 'PROJECTS');
    }
    assert.equal(await prisma.notification.count({ where: { userId: extraTreasurer.id, link: linkFor(proposalId) } }), 0);

    // Only the committee votes.
    await amina.post(`/api/project-proposals/${proposalId}/votes`, { choice: 'APPROVE' }).expect(403);
    await plain.post(`/api/project-proposals/${proposalId}/votes`, { choice: 'APPROVE' }).expect(403);
    await treasurer.post(`/api/project-proposals/${proposalId}/votes`, { choice: 'APPROVE' }).expect(403);
    await adminPost(`/api/project-proposals/${proposalId}/votes`, { choice: 'APPROVE' }).expect(403);
    await committeeClients[0]!.post(`/api/project-proposals/${proposalId}/votes`, { choice: 'MAYBE' }).expect(400);
    // Non-committee cannot perform the later steps either.
    await committeeClients[0]!.post(`/api/project-proposals/${proposalId}/budget/confirm`).expect(403);
    await committeeClients[0]!.post(`/api/project-proposals/${proposalId}/hold`, { reason: 'No reason to hold.' }).expect(403);
    await committeeClients[0]!.post(`/api/project-proposals/${proposalId}/publish`).expect(403);
    await plain.post(`/api/project-proposals/${proposalId}/withdraw`).expect(403);
  });

  await t.test('committee vote, hold, override, treasurer and super-admin steps on one proposal', async () => {
    const created = await amina.post('/api/project-proposals', proposalInput('Solar water for the Mtwapa madrasa')).expect(201);
    const proposalId = created.body.id as string;
    const first = committeeClients[0]!;

    // A vote can be changed while no majority has decided.
    const approve = await first.post(`/api/project-proposals/${proposalId}/votes`, { choice: 'APPROVE' }).expect(200);
    assert.equal(approve.body.status, 'SUBMITTED');
    assert.equal(approve.body.votes.approve, 1);
    assert.equal(approve.body.myVote, 'APPROVE');
    assert.equal(approve.body.canVote, true);
    const changed = await first.post(`/api/project-proposals/${proposalId}/votes`, { choice: 'REJECT' }).expect(200);
    assert.equal(changed.body.votes.approve, 0);
    assert.equal(changed.body.votes.reject, 1);
    assert.equal(changed.body.myVote, 'REJECT');
    const voteAudits = await prisma.auditLog.findMany({
      where: { action: 'project_proposal.voted', targetId: proposalId, actorId: first.user.id }
    });
    assert.ok(
      voteAudits.some((row) => JSON.stringify(row.metadata) === JSON.stringify({ choice: 'REJECT', changed: true })),
      'expected a changed REJECT vote in the audit trail'
    );
    assert.ok(
      voteAudits.some((row) => JSON.stringify(row.metadata) === JSON.stringify({ choice: 'APPROVE', changed: false })),
      'expected the first APPROVE vote in the audit trail'
    );
    const back = await first.post(`/api/project-proposals/${proposalId}/votes`, { choice: 'APPROVE' }).expect(200);
    assert.equal(back.body.votes.approve, 1);
    assert.equal(back.body.votes.reject, 0);

    // Reaching a majority of all active committee members moves it to the treasurer.
    let decided = back.body;
    for (const client of committeeClients.slice(1)) {
      if (decided.status === 'COMMITTEE_APPROVED') break;
      decided = (await client.post(`/api/project-proposals/${proposalId}/votes`, { choice: 'APPROVE' }).expect(200)).body;
    }
    assert.equal(decided.status, 'COMMITTEE_APPROVED');
    assert.ok(decided.committeeDecidedAt);
    assert.ok(decided.votes.approve >= majority);
    await first.post(`/api/project-proposals/${proposalId}/votes`, { choice: 'REJECT' }).expect(409);
    const approvedAudit = await prisma.auditLog.findFirst({ where: { action: 'project_proposal.committee_approved', targetId: proposalId } });
    assert.deepEqual(approvedAudit?.metadata, { approve: decided.votes.approve, reject: decided.votes.reject, committeeSize });
    const committeeNotice = await prisma.notification.findFirst({
      where: { userId: aminaId, title: 'Committee approved: Solar water for the Mtwapa madrasa', link: linkFor(proposalId) }
    });
    assert.ok(committeeNotice);
    assert.ok(await prisma.notification.findFirst({ where: { userId: extraTreasurer.id, title: 'Committee approved: Solar water for the Mtwapa madrasa' } }));

    const fromTreasurer = await treasurer.get(`/api/project-proposals/${proposalId}`).expect(200);
    assert.equal(fromTreasurer.body.canDecideBudget, true);
    assert.equal(fromTreasurer.body.canHold, false);
    const fromAdmin = await admin.get(`/api/project-proposals/${proposalId}`).expect(200);
    assert.equal(fromAdmin.body.canHold, true);
    assert.equal(fromAdmin.body.canPublish, false);
    assert.equal(fromAdmin.body.canRelease, false);

    // Super admin hold: reason is required, public and audited; everything pauses.
    await adminPost(`/api/project-proposals/${proposalId}/hold`, {}).expect(400);
    await adminPost(`/api/project-proposals/${proposalId}/hold`, { reason: '  no  ' }).expect(400);
    await treasurer.post(`/api/project-proposals/${proposalId}/hold`, { reason: 'Not yours to hold.' }).expect(403);
    const held = await adminPost(`/api/project-proposals/${proposalId}/hold`, {
      reason: '  Waiting for the treasurer’s written cash-flow note.  '
    }).expect(200);
    assert.equal(held.body.status, 'HELD');
    assert.equal(held.body.heldFromStatus, 'COMMITTEE_APPROVED');
    assert.equal(held.body.holdReason, 'Waiting for the treasurer’s written cash-flow note.');
    assert.equal(held.body.heldBy.id, adminId);
    assert.ok(held.body.heldAt);
    assert.equal(held.body.holdResolution, null);
    assert.equal(held.body.canRelease, true);
    assert.equal(held.body.canHold, false);
    assert.equal(held.body.canPublish, false);
    const holdAudit = await prisma.auditLog.findFirst({ where: { action: 'project_proposal.held', targetId: proposalId } });
    assert.equal(holdAudit?.actorId, adminId);
    assert.deepEqual(holdAudit?.metadata, { fromStatus: 'COMMITTEE_APPROVED' });
    assert.ok(await prisma.notification.findFirst({ where: { userId: aminaId, title: 'Project proposal put on hold: Solar water for the Mtwapa madrasa' } }));
    assert.ok(await prisma.notification.findFirst({ where: { userId: extraTreasurer.id, title: 'Project proposal put on hold: Solar water for the Mtwapa madrasa' } }));
    await treasurer.post(`/api/project-proposals/${proposalId}/budget/confirm`).expect(409);
    await adminPost(`/api/project-proposals/${proposalId}/publish`).expect(409);
    await committeeClients[0]!.post(`/api/project-proposals/${proposalId}/votes`, { choice: 'APPROVE' }).expect(409);
    await plain.post(`/api/project-proposals/${proposalId}/override`).expect(403);
    await treasurer.post(`/api/project-proposals/${proposalId}/override`).expect(403);

    // Committee override: two-thirds of active committee members restores the proposal.
    let afterOverride = held.body;
    let overrideVotes = 0;
    for (const client of committeeClients) {
      if (afterOverride.status !== 'HELD') break;
      const response = await client.post(`/api/project-proposals/${proposalId}/override`).expect(200);
      afterOverride = response.body;
      overrideVotes += 1;
      if (afterOverride.status === 'HELD') {
        assert.equal(afterOverride.override.count, overrideVotes);
        assert.equal(afterOverride.myOverride, true);
      }
    }
    assert.ok(overrideVotes >= overrideRequired);
    assert.equal(afterOverride.status, 'COMMITTEE_APPROVED');
    assert.equal(afterOverride.holdResolution, 'OVERRIDDEN');
    assert.ok(afterOverride.holdResolvedAt);
    assert.equal(afterOverride.holdReason, 'Waiting for the treasurer’s written cash-flow note.');
    assert.ok(await prisma.auditLog.findFirst({ where: { action: 'project_proposal.hold_overridden', targetId: proposalId } }));
    assert.ok(await prisma.notification.findFirst({ where: { userId: aminaId, title: 'Hold overridden by committee: Solar water for the Mtwapa madrasa' } }));
    assert.ok(await prisma.notification.findFirst({ where: { userId: adminId, title: 'Hold overridden by committee: Solar water for the Mtwapa madrasa' } }));
    // Another override vote after the hold is gone is a conflict, not a new hold.
    await committeeClients[0]!.post(`/api/project-proposals/${proposalId}/override`).expect(409);

    // Treasurer: reason required to decline; confirming moves it to the super admin.
    await amina.post(`/api/project-proposals/${proposalId}/budget/confirm`).expect(403);
    await committeeClients[0]!.post(`/api/project-proposals/${proposalId}/budget/confirm`).expect(403);
    await treasurer.post(`/api/project-proposals/${proposalId}/budget/confirm`).expect(200);
    const confirmedAudit = await prisma.auditLog.findFirst({ where: { action: 'project_proposal.budget_confirmed', targetId: proposalId } });
    assert.equal(confirmedAudit?.actorId, extraTreasurer.id);
    assert.deepEqual(confirmedAudit?.metadata, { fromStatus: 'COMMITTEE_APPROVED' });
    assert.ok(await prisma.notification.findFirst({ where: { userId: aminaId, title: 'Budget confirmed: Solar water for the Mtwapa madrasa' } }));
    const ready = await admin.get(`/api/project-proposals/${proposalId}`).expect(200);
    assert.equal(ready.body.status, 'TREASURER_APPROVED');
    assert.equal(ready.body.budgetDecidedBy.id, extraTreasurer.id);
    assert.ok(ready.body.budgetDecidedAt);
    assert.equal(ready.body.budgetNote, null);
    assert.equal(ready.body.canPublish, true);
    assert.equal(ready.body.canDecideBudget, false);
    await treasurer.post(`/api/project-proposals/${proposalId}/budget/confirm`).expect(409);

    // Publish: super admin only; creates one live project with the budget lines.
    await treasurer.post(`/api/project-proposals/${proposalId}/publish`).expect(403);
    await committeeClients[0]!.post(`/api/project-proposals/${proposalId}/publish`).expect(403);
    const published = await adminPost(`/api/project-proposals/${proposalId}/publish`).expect(200);
    assert.equal(published.body.status, 'PUBLISHED');
    assert.ok(published.body.publishedAt);
    const projectId = published.body.publishedProjectId as string;
    assert.ok(projectId);
    const project = await amina.get(`/api/projects/${projectId}`).expect(200);
    assert.equal(project.body.title, 'Solar water for the Mtwapa madrasa');
    assert.equal(project.body.category, 'Water');
    assert.equal(project.body.status, 'FUNDRAISING');
    assert.equal(project.body.description, proposalInput('x').description);
    assert.equal(project.body.purpose, proposalInput('x').summary);
    assert.deepEqual(project.body.objectives, []);
    assert.equal(project.body.targetMinor, 50_000_000);
    assert.equal(project.body.budgetMinor, 45_000_000);
    assert.equal(project.body.currency, 'KES');
    assert.equal(project.body.raisedMinor, 0);
    assert.equal(project.body.contributors, 0);
    assert.deepEqual(project.body.budgetItems.map((item: { label: string; amountMinor: number }) => [item.label, item.amountMinor]), [
      ['Solar pump and panels', 30_000_000],
      ['Tank, piping and water points', 15_000_000]
    ]);
    assert.ok((await amina.get('/api/projects').expect(200)).body.projects.some((p: { id: string }) => p.id === projectId));
    const publishAudit = await prisma.auditLog.findFirst({ where: { action: 'project_proposal.published', targetId: proposalId } });
    assert.equal(publishAudit?.actorId, adminId);
    assert.deepEqual(publishAudit?.metadata, { projectId });
    const newProjectNotice = await prisma.notification.findFirst({
      where: { userId: aminaId, title: 'New project: Solar water for the Mtwapa madrasa' }
    });
    assert.equal(newProjectNotice?.link, `/projects/${projectId}`);
    assert.ok(await prisma.notification.findFirst({ where: { userId: extraMember.id, title: 'New project: Solar water for the Mtwapa madrasa' } }));
    assert.equal(await prisma.notification.count({ where: { userId: adminId, title: 'New project: Solar water for the Mtwapa madrasa' } }), 0);

    // Published proposals are final, and nothing hard-deletes a project or its proposal.
    await adminPost(`/api/project-proposals/${proposalId}/publish`).expect(409);
    await amina.post(`/api/project-proposals/${proposalId}/withdraw`).expect(409);
    await adminPost(`/api/project-proposals/${proposalId}/hold`, { reason: 'Too late to hold.' }).expect(409);
    await request(server()).delete(`/api/project-proposals/${proposalId}`).set('Cookie', await sessionCookieFor(adminId)).expect(404);
    await request(server()).delete(`/api/projects/${projectId}`).set('Cookie', await sessionCookieFor(adminId)).expect(404);
    assert.equal(await prisma.project.count({ where: { id: projectId } }), 1);
  });

  await t.test('rejection, budget decline, withdrawal and releasing a hold', async () => {
    // 1. Committee rejects a proposal.
    const toReject = await amina.post('/api/project-proposals', proposalInput('Clinic waiting room benches')).expect(201);
    const rejectId = toReject.body.id as string;
    let rejected = toReject.body;
    for (const client of committeeClients) {
      if (rejected.status === 'REJECTED') break;
      rejected = (await client.post(`/api/project-proposals/${rejectId}/votes`, { choice: 'REJECT' }).expect(200)).body;
    }
    assert.equal(rejected.status, 'REJECTED');
    assert.ok(rejected.committeeDecidedAt);
    assert.ok(rejected.votes.reject >= majority);
    assert.equal(rejected.canWithdraw, false);
    await committeeClients[0]!.post(`/api/project-proposals/${rejectId}/votes`, { choice: 'APPROVE' }).expect(409);
    await amina.post(`/api/project-proposals/${rejectId}/withdraw`).expect(409);
    assert.ok(await prisma.auditLog.findFirst({ where: { action: 'project_proposal.rejected', targetId: rejectId } }));
    assert.ok(await prisma.notification.findFirst({ where: { userId: aminaId, title: 'Project proposal not approved: Clinic waiting room benches' } }));

    // 2. Committee approves, treasurer declines the budget with a reason.
    const toDecline = await amina.post('/api/project-proposals', proposalInput('Madrasa library shelves')).expect(201);
    const declineId = toDecline.body.id as string;
    let declined = toDecline.body;
    for (const client of committeeClients) {
      if (declined.status === 'COMMITTEE_APPROVED') break;
      declined = (await client.post(`/api/project-proposals/${declineId}/votes`, { choice: 'APPROVE' }).expect(200)).body;
    }
    assert.equal(declined.status, 'COMMITTEE_APPROVED');
    await treasurer.post(`/api/project-proposals/${declineId}/budget/decline`, {}).expect(400);
    await amina.post(`/api/project-proposals/${declineId}/budget/decline`, { reason: 'Not the treasurer.' }).expect(403);
    const budgetDeclined = await treasurer
      .post(`/api/project-proposals/${declineId}/budget/decline`, { reason: '  Please attach two written quotes first.  ' })
      .expect(200);
    assert.equal(budgetDeclined.body.status, 'BUDGET_DECLINED');
    assert.equal(budgetDeclined.body.budgetNote, 'Please attach two written quotes first.');
    assert.equal(budgetDeclined.body.budgetDecidedBy.id, extraTreasurer.id);
    assert.ok(budgetDeclined.body.budgetDecidedAt);
    assert.equal(budgetDeclined.body.canWithdraw, false);
    assert.equal(budgetDeclined.body.canDecideBudget, false);
    assert.equal(budgetDeclined.body.canHold, false);
    await treasurer.post(`/api/project-proposals/${declineId}/budget/confirm`).expect(409);
    await treasurer.post(`/api/project-proposals/${declineId}/budget/decline`, { reason: 'Again.' }).expect(409);
    assert.ok(await prisma.auditLog.findFirst({ where: { action: 'project_proposal.budget_declined', targetId: declineId } }));
    const declineNotice = await prisma.notification.findFirst({
      where: { userId: aminaId, title: 'Budget not confirmed: Madrasa library shelves' }
    });
    assert.match(declineNotice?.body ?? '', /Please attach two written quotes first\./);

    // 3. Proposer withdraws; nobody else can, and voting closes.
    const toWithdraw = await amina.post('/api/project-proposals', proposalInput('New ablution benches')).expect(201);
    const withdrawId = toWithdraw.body.id as string;
    await committeeClients[0]!.post(`/api/project-proposals/${withdrawId}/withdraw`).expect(403);
    const withdrawn = await amina.post(`/api/project-proposals/${withdrawId}/withdraw`).expect(200);
    assert.equal(withdrawn.body.status, 'WITHDRAWN');
    assert.ok(withdrawn.body.withdrawnAt);
    assert.equal(withdrawn.body.canWithdraw, false);
    await committeeClients[0]!.post(`/api/project-proposals/${withdrawId}/votes`, { choice: 'APPROVE' }).expect(409);
    const withdrawAudit = await prisma.auditLog.findFirst({ where: { action: 'project_proposal.withdrawn', targetId: withdrawId } });
    assert.deepEqual(withdrawAudit?.metadata, { fromStatus: 'SUBMITTED' });
    assert.ok(await prisma.notification.findFirst({ where: { userId: committeeUsers[0]!.id, title: 'Project proposal withdrawn: New ablution benches' } }));

    // 4. Super admin holds, then releases with a note; the proposal resumes where it was.
    const releasedId = (await amina.post('/api/project-proposals', proposalInput('Garden shade for the madrasa')).expect(201)).body.id as string;
    await adminPost(`/api/project-proposals/${releasedId}/hold`, { reason: 'Checking the land title first.' }).expect(200);
    await adminPost(`/api/project-proposals/${releasedId}/release`, { note: 'x' }).expect(400);
    const released = await adminPost(`/api/project-proposals/${releasedId}/release`, {
      note: '  Land title checked; the committee may vote.  '
    }).expect(200);
    assert.equal(released.body.status, 'SUBMITTED');
    assert.equal(released.body.holdResolution, 'RELEASED');
    assert.ok(released.body.holdResolvedAt);
    assert.equal(released.body.heldFromStatus, 'SUBMITTED');
    assert.equal(released.body.holdReason, 'Checking the land title first.');
    await adminPost(`/api/project-proposals/${releasedId}/release`, {}).expect(409);
    const releaseAudit = await prisma.auditLog.findFirst({ where: { action: 'project_proposal.hold_released', targetId: releasedId } });
    assert.deepEqual(releaseAudit?.metadata, { restoredStatus: 'SUBMITTED' });
    // Voting works again after the release.
    const afterReleaseVote = await committeeClients[0]!.post(`/api/project-proposals/${releasedId}/votes`, { choice: 'APPROVE' }).expect(200);
    assert.equal(afterReleaseVote.body.votes.approve, 1);

    // List returns everything visible to members, newest first, with viewer flags.
    const listed = await plain.get('/api/project-proposals').expect(200);
    assert.equal(listed.body.committeeSize, committeeSize);
    assert.ok(listed.body.proposals.length >= 6);
    const timestamps = listed.body.proposals.map((p: { createdAt: string }) => new Date(p.createdAt).getTime());
    assert.deepEqual(timestamps, [...timestamps].sort((a, b) => b - a));
    const plainItem = listed.body.proposals.find((p: { id: string }) => p.id === releasedId);
    assert.equal(plainItem.mine, false);
    assert.equal(plainItem.canVote, false);
    assert.equal(plainItem.canHold, false);
    await plain.get('/api/project-proposals/missing-proposal').expect(404);
    await amina.post(`/api/project-proposals/${releasedId}/votes`, { choice: 'APPROVE' }).expect(403);
  });
});

test('notification deep links, inbox paging and tomorrow reminders', async (t) => {
  const aminaCookie = await sessionCookieFor(aminaId);
  const amina = (method: 'get' | 'post', url: string, body?: Record<string, unknown>) => {
    const req = request(server())[method](url).set('Cookie', aminaCookie);
    return (method === 'get' ? req : req.set('Origin', ALLOWED_ORIGIN)).send(body);
  };
  const adminPost = (url: string, body: Record<string, unknown> = {}) =>
    admin.post(url).set('Origin', ALLOWED_ORIGIN).send(body);

  await t.test('inbox paging with limit and cursor, mark unread, own rows only', async () => {
    // A fresh member with a clean notification history.
    const reader = await prisma.user.create({
      data: { phone: '+254799555401', fullName: 'Inbox Reader', role: Role.MEMBER, status: UserStatus.ACTIVE, phoneVerifiedAt: new Date() }
    });
    const readerAgent = await cookieClient(reader.id);
    const now = Date.now();
    await prisma.notification.createMany({
      data: [0, 1, 2, 3, 4].map((index) => ({
        userId: reader.id,
        kind: 'COMMUNITY',
        title: `Inbox item ${index + 1}`,
        body: `Body ${index + 1}`,
        link: index === 0 ? '/community?post=example' : null,
        createdAt: new Date(now - index * 60_000)
      }))
    });

    const firstPage = await readerAgent.get('/api/notifications?limit=2').expect(200);
    assert.equal(firstPage.body.notifications.length, 2);
    assert.deepEqual(firstPage.body.notifications.map((n: { title: string }) => n.title), ['Inbox item 1', 'Inbox item 2']);
    assert.equal(firstPage.body.unreadCount, 5);
    assert.ok(firstPage.body.nextCursor);
    const secondPage = await readerAgent.get(`/api/notifications?limit=2&cursor=${firstPage.body.nextCursor}`).expect(200);
    assert.deepEqual(secondPage.body.notifications.map((n: { title: string }) => n.title), ['Inbox item 3', 'Inbox item 4']);
    const thirdPage = await readerAgent.get(`/api/notifications?limit=2&cursor=${secondPage.body.nextCursor}`).expect(200);
    assert.deepEqual(thirdPage.body.notifications.map((n: { title: string }) => n.title), ['Inbox item 5']);
    assert.equal(thirdPage.body.nextCursor, null);
    await readerAgent.get('/api/notifications?limit=51').expect(400);
    // A cursor that points at nothing simply has no older rows.
    const missingCursor = await readerAgent.get('/api/notifications?limit=5&cursor=missing-cursor').expect(200);
    assert.deepEqual(missingCursor.body.notifications, []);
    assert.equal(missingCursor.body.nextCursor, null);

    // Mark one read, then unread again with the own-row boundary.
    const first = firstPage.body.notifications[0];
    const read = await readerAgent.post(`/api/notifications/${first.id}/read`).set('Origin', ALLOWED_ORIGIN).expect(200);
    assert.equal(read.body.unread, false);
    assert.equal((await readerAgent.get('/api/notifications?limit=1').expect(200)).body.unreadCount, 4);
    const unread = await readerAgent.post(`/api/notifications/${first.id}/unread`).set('Origin', ALLOWED_ORIGIN).expect(200);
    assert.equal(unread.body.unread, true);
    assert.equal(unread.body.readAt, null);
    assert.equal((await readerAgent.get('/api/notifications?limit=1').expect(200)).body.unreadCount, 5);
    // Mark unread on an already-unread row is a quiet no-op.
    const again = await readerAgent.post(`/api/notifications/${first.id}/unread`).set('Origin', ALLOWED_ORIGIN).expect(200);
    assert.equal(again.body.unread, true);
    // Someone else's notification is a 404 for mark-read and mark-unread alike.
    await amina('post', `/api/notifications/${first.id}/unread`).expect(404);
    await amina('post', `/api/notifications/${first.id}/read`).expect(404);
    await readerAgent.post('/api/notifications/missing-notification/unread').set('Origin', ALLOWED_ORIGIN).expect(404);
    await request(server()).get('/api/notifications').expect(401);
  });

  await t.test('giver and treasurer notifications deep-link to the gift; events to the gathering', async () => {
    // A fresh manual Zakat claim confirmed by a treasurer: both sides get gift-specific links.
    const gift = await amina('post', '/api/giving/contributions', {
      fundKind: 'ZAKAT',
      amountMinor: 50_000,
      currency: 'KES',
      method: 'MPESA',
      frequency: 'ONE_OFF'
    }).expect(201);
    const giftId = gift.body.id as string;
    const treasurerUser = await prisma.user.create({
      data: { phone: '+254799555403', fullName: 'Link Treasurer', role: Role.TREASURER, status: UserStatus.ACTIVE, phoneVerifiedAt: new Date() }
    });
    const treasurerAgent = await cookieClient(treasurerUser.id);
    await amina('post', `/api/giving/contributions/${giftId}/paid`, { paymentReference: 'TEST123456' }).expect(200);
    const queueNotice = await prisma.notification.findFirst({
      where: { userId: treasurerUser.id, kind: 'GIVING', title: 'Gift waiting for confirmation', link: `/give?queue=${giftId}` }
    });
    assert.ok(queueNotice, 'treasurer claim should link straight to the queue item');
    await treasurerAgent.post(`/api/giving/contributions/${giftId}/confirm`).set('Origin', ALLOWED_ORIGIN).send({}).expect(200);
    const giverNotice = await prisma.notification.findFirst({
      where: { userId: aminaId, kind: 'GIVING', title: { startsWith: 'Gift confirmed' }, link: `/give?gift=${giftId}` }
    });
    assert.ok(giverNotice, 'giver confirmation should link straight to the gift');

    // A published gathering tomorrow: an RSVP member is reminded once, with a deep link; someone unable is not.
    const tomorrowKey = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Africa/Nairobi',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).format(new Date(Date.now() + 86_400_000));
    const event = await prisma.event.create({
      data: {
        title: 'Tomorrow test gathering',
        venue: 'Jamnagar House',
        tag: 'Family gathering',
        startsAt: new Date(`${tomorrowKey}T18:30:00+03:00`),
        allDay: false,
        status: 'PUBLISHED',
        publishedAt: new Date(),
        createdById: adminId
      }
    });
    await amina('post', `/api/events/${event.id}/rsvp`, { status: 'ATTENDING' }).expect(200);
    const unable = await prisma.user.create({
      data: { phone: '+254799555402', fullName: 'Unable Member', role: Role.MEMBER, status: UserStatus.ACTIVE, phoneVerifiedAt: new Date() }
    });
    const unableAgent = await cookieClient(unable.id);
    await unableAgent.post(`/api/events/${event.id}/rsvp`).set('Origin', ALLOWED_ORIGIN).send({ status: 'UNABLE' }).expect(200);

    await amina('get', '/api/events').expect(200);
    await amina('get', '/api/events').expect(200);
    const reminders = await prisma.notification.findMany({
      where: { userId: aminaId, kind: 'EVENTS', title: `Tomorrow: ${event.title}` }
    });
    assert.equal(reminders.length, 1);
    assert.equal(reminders[0]?.link, `/events?event=${event.id}&date=${tomorrowKey}`);
    assert.match(reminders[0]?.body ?? '', /Jamnagar House — you replied Going\.$/);
    assert.equal(await prisma.notification.count({ where: { userId: unable.id, title: `Tomorrow: ${event.title}` } }), 0);

    // Publishing notifications now link straight to the event and its day.
    const future = new Date(Date.now() + 11 * 86_400_000).toISOString();
    const created = await adminPost('/api/events', {
      title: 'Deep link gathering',
      venue: 'Lamu House',
      tag: 'Religious',
      startsAt: future,
      allDay: false
    }).expect(201);
    const futureKey = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Africa/Nairobi',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).format(new Date(future));
    const eventNotice = await prisma.notification.findFirst({
      where: { userId: aminaId, kind: 'EVENTS', title: 'New family event: Deep link gathering' }
    });
    assert.equal(eventNotice?.link, `/events?event=${created.body.id}&date=${futureKey}`);
  });
});
