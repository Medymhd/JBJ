/**
 * Seeds the complete fictional demo family for the SHOWROOM ONLY.
 *
 * Requirements:
 *   SHOWCASE_MODE=true
 *   SHOWCASE_SEED_CONFIRM=jbj-showcase
 *
 * It truncates every application table in the target database first, so it
 * refuses to run unless both guards are set. Run it only against the dedicated
 * showcase database, never against jbj-live.
 */
import { randomBytes } from 'node:crypto';
import { Prisma, PrismaClient } from '@prisma/client';
import { SHOWCASE_PERSONAS } from '../src/showcase/personas';

const prisma = new PrismaClient();
const now = new Date();
const HOUR = 3_600_000;
const DAY = 86_400_000;

const hoursAgo = (hours: number) => new Date(now.getTime() - hours * HOUR);
const daysAgo = (days: number, hours = 0) => new Date(now.getTime() - days * DAY - hours * HOUR);
const inDays = (days: number) => new Date(now.getTime() + days * DAY);
const kes = (shillings: number) => Math.round(shillings * 100);

/** A Nairobi-time (UTC+3) moment `daysOffset` from today at hour:minute. */
function nairobiDay(daysOffset: number, hour: number, minute = 0) {
  const nairobi = new Date(now.getTime() + 3 * HOUR);
  return new Date(
    Date.UTC(nairobi.getUTCFullYear(), nairobi.getUTCMonth(), nairobi.getUTCDate() + daysOffset, hour - 3, minute)
  );
}

const slug = (name: string) =>
  name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '.')
    .replace(/^\.+|\.+$/g, '');

async function main() {
  if (process.env.SHOWCASE_MODE !== 'true' || process.env.SHOWCASE_SEED_CONFIRM !== 'jbj-showcase') {
    throw new Error(
      'Refusing to seed: set SHOWCASE_MODE=true and SHOWCASE_SEED_CONFIRM=jbj-showcase. Only run this against the dedicated showcase database.'
    );
  }

  console.log('Clearing the showcase database…');
  await prisma.$executeRawUnsafe(
    `TRUNCATE TABLE "Branch","Invitation","UserPhoto","User","Session","OtpChallenge","AuditLog","Post","PostAcknowledgement","Poll","PollOption","PollBallot","PollSelection","Comment","Reaction","PostReport","ProjectProposalOverrideVote","ProjectProposalVote","ProjectProposalBudgetItem","ProjectProposal","Project","ProjectBudgetItem","ProjectUpdate","Event","EventRsvp","Cause","Contribution","LedgerEntry","Payment","ExchangeRate","MarketPriceSnapshot","MarketPriceOverride","RoleMotionVote","RoleMotion","RoleChangeRequest","WebhookEvent","Conversation","ConversationParticipant","Message","Notification" RESTART IDENTITY CASCADE`
  );

  /* ------------------------------- branches ------------------------------- */
  const branchSeeds = [
    { name: 'Mombasa', location: 'Kenya' },
    { name: 'Lamu', location: 'Kenya' },
    { name: 'Malindi', location: 'Kenya' },
    { name: 'Nairobi', location: 'Kenya' },
    { name: 'Mtwapa', location: 'Kenya' },
    { name: 'Jamnagar House', location: 'Mombasa' },
    { name: 'Diaspora - UK', location: 'United Kingdom' },
    { name: 'Diaspora - Gulf', location: 'Gulf' }
  ];
  const branches = new Map<string, string>();
  for (const branch of branchSeeds) {
    const row = await prisma.branch.create({ data: branch });
    branches.set(row.name, row.id);
  }

  /* ------------------------------- people -------------------------------- */
  const personaDetails: Record<string, { household: string; branch: string; location: string; currency: string; bio: string }> = {
    member: {
      household: 'Salim',
      branch: 'Mombasa',
      location: 'Mombasa',
      currency: 'GBP',
      bio: 'Mother of three in Mombasa. Helps coordinate the madrasa school-kit drive and the Saturday family tea.'
    },
    committee: {
      household: 'Mohamed',
      branch: 'Mombasa',
      location: 'Mombasa',
      currency: 'KES',
      bio: 'Retired teacher and committee secretary. Keeps the Jammat calendar, notices and events in order.'
    },
    treasurer: {
      household: 'Abdalla',
      branch: 'Mombasa',
      location: 'Mombasa',
      currency: 'KES',
      bio: 'Chartered accountant and Jammat treasurer. Reconciles every gift against the bank and M-Pesa statements.'
    },
    admin: {
      household: 'Baloch',
      branch: 'Jamnagar House',
      location: 'Mombasa',
      currency: 'KES',
      bio: 'Chairman and super admin. Looks after invitations, roles and the family register.'
    }
  };

  const otherPeople = [
    ['fatma', 'Fatma Said', '+254799000105', 'Mombasa', 'Said', 'Mombasa', 'KES', 'Teaches at the madrasa and organises the Ramadan food parcels.'],
    ['omar', 'Omar Abdulrahman', '+254799000106', 'Lamu', 'Abdulrahman', 'Lamu', 'KES', 'Fisherman and youth football coach in Lamu.'],
    ['zainab', 'Zainab Ali', '+254799000107', 'Nairobi', 'Ali', 'Nairobi', 'KES', 'Nurse in Nairobi. Coordinates the medical emergency fund.'],
    ['suleiman', 'Suleiman Musa', '+254799000108', 'Malindi', 'Musa', 'Malindi', 'KES', 'Farmer and builder in Malindi.'],
    ['mariam', 'Mariam Hassan', '+254799000109', 'Mtwapa', 'Hassan', 'Mtwapa', 'KES', 'Runs the Mtwapa tailoring co-operative.'],
    ['ibrahim', 'Ibrahim Noor', '+254799000110', 'Diaspora - UK', 'Noor', 'London', 'GBP', 'Engineer in London. Leads the UK collection for family projects.'],
    ['aisha', 'Aisha Bakari', '+254799000111', 'Mombasa', 'Bakari', 'Mombasa', 'KES', 'Shopkeeper in Mombasa old town.'],
    ['hassan', 'Hassan Omar', '+254799000112', 'Diaspora - Gulf', 'Omar', 'Dubai', 'AED', 'Works in logistics in Dubai and visits Mombasa every December.'],
    ['laila', 'Laila Mohamed', '+254799000113', 'Nairobi', 'Mohamed', 'Nairobi', 'KES', 'Pharmacist in Nairobi.'],
    ['abdalla', 'Abdalla Salim', '+254799000114', 'Mombasa', 'Salim', 'Mombasa', 'KES', 'Retired seafarer. Keeps the Jamnagar House garden looking well.'],
    ['naima', 'Naima Juma', '+254799000115', 'Lamu', 'Juma', 'Lamu', 'KES', 'Primary school teacher in Lamu.'],
    ['tariq', 'Tariq Ismail', '+254799000116', 'Diaspora - UK', 'Ismail', 'London', 'GBP', 'Architect in London, helping with the clinic renovation drawings.'],
    ['safiya', 'Safiya Suleiman', '+254799000117', 'Mombasa', 'Suleiman', 'Mombasa', 'KES', 'Community health worker in Mombasa.'],
    ['rashid', 'Rashid Awadh', '+254799000118', 'Malindi', 'Awadh', 'Malindi', 'KES', 'Driver and volunteer for the food drive.'],
    ['hawa', 'Hawa Musa', '+254799000119', 'Mtwapa', 'Musa', 'Mtwapa', 'KES', 'Sewing teacher at the madrasa.'],
    ['salim', 'Salim Abdalla', '+254799000120', 'Jamnagar House', 'Abdalla', 'Mombasa', 'KES', 'Elder of Jamnagar House and long-time supporter of the masjid.'],
    ['khadija', 'Khadija Noor', '+254799000121', 'Diaspora - Gulf', 'Noor', 'Dubai', 'AED', 'Teacher in Dubai.'],
    ['musa', 'Musa Juma', '+254799000122', 'Mombasa', 'Juma', 'Mombasa', 'KES', 'Mechanic in Mombasa.'],
    ['asha', 'Asha Bakari', '+254799000123', 'Nairobi', 'Bakari', 'Nairobi', 'KES', 'Bank teller in Nairobi.'],
    ['yusufs', 'Yusuf Salim', '+254799000124', 'Diaspora - UK', 'Salim', 'Manchester', 'GBP', 'Studying in Manchester. Helps with the UK food drive.'],
    ['lukman', 'Lukman Omar', '+254799000125', 'Mombasa', 'Omar', 'Mombasa', 'KES', 'New member waiting for the committee to approve his profile.'],
    ['ruqayya', 'Ruqayya Ali', '+254799000126', 'Nairobi', 'Ali', 'Nairobi', 'KES', 'New member waiting for the committee to approve her profile.']
  ] as const;

  const users: Record<string, { id: string; phone: string; fullName: string }> = {};
  const makeEmail = (fullName: string) => `${slug(fullName)}@demo.jbj.example`;

  // Four showroom personas first; their phones match src/showcase/personas.ts.
  for (const persona of SHOWCASE_PERSONAS) {
    const detail = personaDetails[persona.key]!;
    const row = await prisma.user.create({
      data: {
        phone: persona.phone,
        email: makeEmail(persona.fullName),
        fullName: persona.fullName,
        role: persona.role,
        status: 'ACTIVE',
        phoneVerifiedAt: daysAgo(150),
        branchId: branches.get(detail.branch)!,
        household: detail.household,
        location: detail.location,
        bio: detail.bio,
        preferredCurrency: detail.currency,
        createdAt: daysAgo(150),
        lastLoginAt: daysAgo(1, 2)
      }
    });
    users[persona.key] = row;
  }
  // Friendly aliases used throughout the seed dataset.
  users.amira = users.member;
  users.yusuf = users.committee;
  users.halima = users.treasurer;
  users.idris = users.admin;
  const adminId = users.admin.id;
  const treasurerId = users.treasurer.id;
  const committeeId = users.committee.id;

  let personIndex = 0;
  for (const [key, fullName, phone, branch, household, location, currency, bio] of otherPeople) {
    personIndex += 1;
    const pending = key === 'lukman' || key === 'ruqayya';
    const row = await prisma.user.create({
      data: {
        phone,
        email: makeEmail(fullName),
        fullName,
        role: 'MEMBER',
        status: pending ? 'PENDING_APPROVAL' : 'ACTIVE',
        phoneVerifiedAt: pending ? daysAgo(2) : daysAgo(120 - personIndex),
        branchId: branches.get(branch)!,
        household,
        location,
        bio,
        preferredCurrency: currency,
        createdAt: pending ? daysAgo(key === 'lukman' ? 2 : 1, 3) : daysAgo(110 - personIndex),
        lastLoginAt: pending ? null : daysAgo(personIndex % 6, 4),
        invitedById: adminId,
        reviewedById: pending ? null : adminId,
        reviewedAt: pending ? null : daysAgo(95 - personIndex)
      }
    });
    users[key] = row;
  }

  /* ---------------------------- invitations ------------------------------ */
  await prisma.invitation.createMany({
    data: [
      {
        tokenHash: randomBytes(24).toString('hex'),
        phone: '+254799000127',
        fullName: 'Hassan Juma',
        role: 'MEMBER',
        status: 'PENDING',
        branchId: branches.get('Mombasa')!,
        invitedById: adminId,
        expiresAt: inDays(7),
        createdAt: daysAgo(1)
      },
      {
        tokenHash: randomBytes(24).toString('hex'),
        phone: '+254799000128',
        fullName: 'Sofia Noor',
        role: 'MEMBER',
        status: 'PENDING',
        branchId: branches.get('Nairobi')!,
        invitedById: committeeId,
        expiresAt: inDays(10),
        createdAt: daysAgo(2)
      }
    ]
  });

  /* ----------------------------- market prices --------------------------- */
  // Seeded snapshots mirror the daily CBK indicative rates (dated 18 Dec 2026,
  // the last business day) and the goldprice.dev spot close of the same day.
  const cbkDate = new Date('2026-12-18T00:00:00.000Z');
  const cbkRates: Array<[string, number]> = [
    ['AED', 35.520193],
    ['AUD', 83.731056],
    ['CAD', 90.236419],
    ['EUR', 139.610208],
    ['GBP', 166.129515],
    ['INR', 1.41],
    ['SAR', 34.780189],
    ['TZS', 0.047037],
    ['UGX', 0.029994],
    ['USD', 130.490383],
    ['ZAR', 7.350239]
  ];
  await prisma.marketPriceSnapshot.createMany({
    data: [
      ...cbkRates.map(([asset, value]) => ({
        asset,
        kind: 'FX' as const,
        value: new Prisma.Decimal(value),
        provider: 'CBK indicative via Frankfurter',
        sourceDate: cbkDate
      })),
      {
        asset: 'GOLD',
        kind: 'METAL' as const,
        value: new Prisma.Decimal(15346.135264),
        provider: 'goldprice.dev (spot, 24k equivalent, 15-min delayed)',
        sourceDate: new Date('2026-12-18T22:08:00.574Z')
      },
      {
        asset: 'SILVER',
        kind: 'METAL' as const,
        value: new Prisma.Decimal(179.981083),
        provider: 'goldprice.dev (spot, 24k equivalent, 15-min delayed)',
        sourceDate: new Date('2026-12-18T22:08:00.574Z')
      }
    ]
  });

  /* ------------------------------- projects ------------------------------ */
  const projectSeeds = [
    {
      id: 'prj-community',
      title: 'Family Community Development Centre',
      category: 'Community Development',
      status: 'FUNDRAISING',
      description:
        'A shared home for the Jammat in Mombasa: a hall for meetings and nikah ceremonies, a small library, and rooms for classes and family gatherings.',
      purpose: 'Build a permanent, welcoming centre where the family can gather, learn and support one another.',
      objectives: ['Complete the main hall and roof', 'Fit out the library and meeting rooms', 'Install solar water heating'],
      target: 1_500_000,
      imageUrl: '/images/project-community.jpg',
      startedDaysAgo: 30,
      endsInDays: 120,
      budgets: [
        ['Construction and roofing', 820_000],
        ['Library and furniture', 280_000],
        ['Solar and water', 200_000],
        ['Contingency', 200_000]
      ],
      updates: [
        ['Progress', 'Foundation and slab completed', 'The contractor finished the slab and the first walls are rising. Thank you to everyone who gave in the first phase.', 12],
        ['Milestone', 'Roof beams delivered', 'Timber and iron sheets have been delivered to the site. Work on the roof starts next week, insha’Allah.', 4]
      ]
    },
    {
      id: 'prj-water',
      title: 'Clean Water for Mtwapa Households',
      category: 'Water & Welfare',
      status: 'FUNDRAISING',
      description:
        'A borehole and solar pump serving eleven Jamnagar households and their neighbours in Mtwapa, ending the daily walk for water during the dry season.',
      purpose: 'Give every household in the Mtwapa cluster a safe, reliable water point within a short walk.',
      objectives: ['Drill and test the borehole', 'Install a solar pump and storage tank', 'Lay piping to four shared taps'],
      target: 600_000,
      imageUrl: '/images/project-water.jpg',
      startedDaysAgo: 40,
      endsInDays: 60,
      budgets: [
        ['Borehole drilling', 260_000],
        ['Solar pump and tank', 200_000],
        ['Piping and taps', 90_000],
        ['Survey and permits', 50_000]
      ],
      updates: [
        ['Progress', 'Borehole water struck', 'The driller reached clean water at 42 metres. The water will be tested before the pump is fitted.', 9],
        ['Milestone', 'Pump tested', 'The solar pump was tested today and filled the first tank in under an hour. Piping to the taps begins next.', 1]
      ]
    },
    {
      id: 'prj-madrasa',
      title: 'Madrasa Classrooms and School Kit Fund',
      category: 'Education',
      status: 'IN_PROGRESS',
      description:
        'Two new classrooms for the madrasa and a school kit — books, bag and uniform — for every child starting this year.',
      purpose: 'Make room for every child on the waiting list and make sure no child starts the year without the basics.',
      objectives: ['Finish two classrooms', 'Provide desks, boards and shelving', 'Give a school kit to 45 children'],
      target: 900_000,
      imageUrl: '/images/project-education.jpg',
      startedDaysAgo: 60,
      endsInDays: 21,
      budgets: [
        ['Two classrooms', 550_000],
        ['Desks and boards', 200_000],
        ['School kits', 150_000]
      ],
      updates: [
        ['Progress', 'Walls up, windows fitted', 'Both classrooms have windows and doors. Plastering starts on Monday, insha’Allah.', 8],
        ['Appeal', 'School kits for 45 children', 'Each kit costs KES 3,333 and includes books, a bag and a uniform. Please mark your gift “School kits”.', 2]
      ]
    },
    {
      id: 'prj-clinic',
      title: 'Jammat Clinic and Maternal Care Room',
      category: 'Health',
      status: 'IN_PROGRESS',
      description:
        'Renovating the ground-floor clinic room and equipping a clean, private maternal care space with an examination bed, cabinet and basic medical supplies.',
      purpose: 'Give mothers and young children a safe, dignified place to receive care close to home.',
      objectives: ['Renovate and paint the clinic room', 'Equip the maternal care room', 'Stock essential medicines'],
      target: 1_800_000,
      imageUrl: '/images/heritage.jpg',
      startedDaysAgo: 25,
      endsInDays: 90,
      budgets: [
        ['Medical equipment', 850_000],
        ['Renovation and plumbing', 600_000],
        ['Medicines and supplies', 350_000]
      ],
      updates: [
        ['Progress', 'Work begins on the clinic room', 'The old shelving has been removed and the plumbing for the new sink is going in this week.', 6],
        ['Update', 'Equipment list agreed', 'The committee approved the list for the maternal care room, including an examination bed and a steel cabinet.', 2]
      ]
    },
    {
      id: 'prj-masjid',
      title: 'Masjid Carpet and Wudu Area Renewal',
      category: 'Worship',
      status: 'COMPLETED',
      description:
        'Replacing the well-worn masjid carpet and renewing the wudu area with proper drainage and a new storage bench.',
      purpose: 'Keep the masjid clean, comfortable and ready for the growing congregation.',
      objectives: ['Renew the wudu area and drainage', 'Fit the new carpet', 'Upgrade the sound system'],
      target: 1_200_000,
      imageUrl: '/images/event-eid.jpg',
      startedDaysAgo: 150,
      endsInDays: -30,
      budgets: [
        ['Wudu area and drainage', 550_000],
        ['Masjid carpet', 450_000],
        ['Sound and lighting', 200_000]
      ],
      updates: [
        ['Completed', 'Masjid renewed for Ramadan', 'Alhamdulillah, the carpet, wudu area and sound system are all complete. The masjid is ready for the congregation.', 28]
      ]
    }
  ];

  for (const project of projectSeeds) {
    const budgetMinor = kes(project.target);
    await prisma.project.create({
      data: {
        id: project.id,
        title: project.title,
        category: project.category,
        status: project.status,
        description: project.description,
        purpose: project.purpose,
        objectives: project.objectives,
        targetMinor: kes(project.target),
        budgetMinor,
        currency: 'KES',
        imageUrl: project.imageUrl,
        startAt: daysAgo(project.startedDaysAgo),
        endAt: inDays(project.endsInDays),
        createdById: adminId,
        createdAt: daysAgo(project.startedDaysAgo),
        budgetItems: {
          create: project.budgets.map(([label, amount], index) => ({
            label: label as string,
            amountMinor: kes(amount as number),
            sortOrder: index
          }))
        },
        updates: {
          create: project.updates.map(([kind, title, body, ago]) => ({
            authorId: committeeId,
            kind: kind as string,
            title: title as string,
            body: body as string,
            createdAt: daysAgo(ago as number)
          }))
        }
      }
    });
  }

  /* -------------------------------- causes ------------------------------- */
  const causeSeeds = [
    ['Family Welfare Fund', 'Discreet support for households in difficulty: food, rent, school fees and transport.'],
    ['Orphan & Widow Support', 'Monthly support for widows and orphans in the Jammat.'],
    ['Medical Emergency Fund', 'Help with hospital bills, medicine and emergency treatment.'],
    ['Education Bursary', 'School and college bursaries for bright students whose families need help.'],
    ['Community Food Drive', 'Monthly dry-food parcels for vulnerable households in Mombasa, Lamu and Mtwapa.'],
    ['Funeral & Bereavement Support', 'Kafan, burial expenses and support for the family of a deceased member.'],
    ['Masjid & Madrasa Support', 'Upkeep, teachers and supplies for the masjids and madrasas the Jammat supports.']
  ];
  const causes = new Map<string, string>();
  for (const [index, [name, description]] of causeSeeds.entries()) {
    const row = await prisma.cause.create({ data: { name, description, active: true, sortOrder: index, createdAt: daysAgo(160) } });
    causes.set(name, row.id);
  }

  /* -------------------------------- giving ------------------------------- */
  let referenceSeq = 0;
  let providerSeq = 0;
  const nextRef = () => `JBJ-DEMO${String(++referenceSeq).padStart(4, '0')}`;
  const nextCode = () => `D${String(referenceSeq).padStart(7, '0')}`;
  const nextProvider = () => String(++providerSeq).padStart(4, '0');

  interface ManualGift {
    user: string;
    fundKind: 'PROJECT' | 'SADAQAH' | 'ZAKAT';
    projectId?: string;
    causeId?: string;
    shillings: number;
    method: 'MPESA' | 'BANK';
    daysAgo: number;
    note?: string;
  }

  async function confirmedManual(gift: ManualGift) {
    const owner = users[gift.user];
    if (!owner) throw new Error(`Unknown showcase user "${gift.user}" (known: ${Object.keys(users).join(', ')})`);
    const reference = nextRef();
    const paymentCode = nextCode();
    const amountMinor = kes(gift.shillings);
    const at = daysAgo(gift.daysAgo, 2);
    const confirmedAt = daysAgo(gift.daysAgo, 1);
    const paymentReference = `DEMO-${gift.method}-${String(1000 + referenceSeq)}`;
    return prisma.contribution.create({
      data: {
        reference,
        paymentCode,
        userId: users[gift.user]!.id,
        fundKind: gift.fundKind,
        causeId: gift.causeId ?? null,
        projectId: gift.projectId ?? null,
        amountMinor,
        currency: 'KES',
        baseAmountMinor: amountMinor,
        baseCurrency: 'KES',
        fxRateSource: 'same_currency',
        frequency: 'ONE_OFF',
        method: gift.method,
        channel: 'MANUAL',
        status: 'CONFIRMED',
        paymentReference,
        note: gift.note ?? null,
        paidAt: at,
        confirmedAt,
        confirmedById: treasurerId,
        receiptNumber: `RCPT-${reference}`,
        createdAt: at,
        ledgerEntry: {
          create: {
            userId: users[gift.user]!.id,
            fundKind: gift.fundKind,
            causeId: gift.causeId ?? null,
            projectId: gift.projectId ?? null,
            type: 'CONTRIBUTION',
            amountMinor,
            currency: 'KES',
            fxRateSource: 'same_currency',
            channel: 'MANUAL',
            providerRef: paymentReference,
            createdById: treasurerId,
            createdAt: confirmedAt
          }
        }
      }
    });
  }

  interface CardGift {
    user: string;
    fundKind: 'PROJECT' | 'SADAQAH' | 'ZAKAT';
    projectId?: string;
    causeId?: string;
    currency: 'GBP' | 'USD' | 'AED';
    amount: number;
    rate: number;
    daysAgo: number;
    note?: string;
  }

  async function confirmedCard(gift: CardGift) {
    const reference = nextRef();
    const paymentCode = nextCode();
    const amountMinor = Math.round(gift.amount * 100);
    const settledMinor = Math.round(gift.amount * gift.rate * 100);
    const at = daysAgo(gift.daysAgo, 3);
    const confirmedAt = daysAgo(gift.daysAgo, 2);
    const providerRef = `pi_demo_${nextProvider()}`;
    const providerTxnId = `cs_demo_${providerSeq}`;
    return prisma.contribution.create({
      data: {
        reference,
        paymentCode,
        userId: users[gift.user]!.id,
        fundKind: gift.fundKind,
        causeId: gift.causeId ?? null,
        projectId: gift.projectId ?? null,
        amountMinor,
        currency: gift.currency,
        baseAmountMinor: settledMinor,
        baseCurrency: 'KES',
        fxRate: new Prisma.Decimal(gift.rate),
        fxRateSource: 'treasurer_rate',
        frequency: 'ONE_OFF',
        method: 'CARD',
        channel: 'STRIPE',
        status: 'CONFIRMED',
        note: gift.note ?? null,
        paidAt: at,
        confirmedAt,
        receiptNumber: `RCPT-${reference}`,
        createdAt: at,
        ledgerEntry: {
          create: {
            userId: users[gift.user]!.id,
            fundKind: gift.fundKind,
            causeId: gift.causeId ?? null,
            projectId: gift.projectId ?? null,
            type: 'CONTRIBUTION',
            amountMinor: settledMinor,
            currency: 'KES',
            originalAmountMinor: amountMinor,
            originalCurrency: gift.currency,
            fxRate: new Prisma.Decimal(gift.rate),
            fxRateSource: 'treasurer_rate',
            channel: 'STRIPE',
            providerRef,
            createdAt: confirmedAt
          }
        },
        payments: {
          create: [
            {
              channel: 'STRIPE',
              status: 'SUCCEEDED',
              amountMinor,
              currency: gift.currency,
              providerRef,
              providerTxnId,
              succeededAt: confirmedAt,
              createdAt: at
            }
          ]
        }
      }
    });
  }

  async function confirmedDaraja(gift: Omit<ManualGift, 'method'>) {
    const reference = nextRef();
    const paymentCode = nextCode();
    const amountMinor = kes(gift.shillings);
    const at = daysAgo(gift.daysAgo, 2);
    const confirmedAt = daysAgo(gift.daysAgo, 1);
    const providerRef = `DEMOMP${nextProvider()}`;
    return prisma.contribution.create({
      data: {
        reference,
        paymentCode,
        userId: users[gift.user]!.id,
        fundKind: gift.fundKind,
        causeId: gift.causeId ?? null,
        projectId: gift.projectId ?? null,
        amountMinor,
        currency: 'KES',
        baseAmountMinor: amountMinor,
        baseCurrency: 'KES',
        fxRateSource: 'same_currency',
        frequency: 'ONE_OFF',
        method: 'MPESA',
        channel: 'DARAJA',
        status: 'CONFIRMED',
        note: gift.note ?? null,
        paidAt: at,
        confirmedAt,
        receiptNumber: `RCPT-${reference}`,
        createdAt: at,
        ledgerEntry: {
          create: {
            userId: users[gift.user]!.id,
            fundKind: gift.fundKind,
            causeId: gift.causeId ?? null,
            projectId: gift.projectId ?? null,
            type: 'CONTRIBUTION',
            amountMinor,
            currency: 'KES',
            fxRateSource: 'same_currency',
            channel: 'DARAJA',
            providerRef,
            createdAt: confirmedAt
          }
        },
        payments: {
          create: [
            {
              channel: 'DARAJA',
              status: 'SUCCEEDED',
              amountMinor,
              currency: 'KES',
              providerRef,
              providerTxnId: `ws_CO_DEMO${providerSeq}`,
              payerPhone: users[gift.user]!.phone,
              succeededAt: confirmedAt,
              createdAt: at
            }
          ]
        }
      }
    });
  }

  const project = (id: string) => ({ projectId: id });
  const cause = (name: string) => ({ causeId: causes.get(name)! });

  /* Projects — exact totals give a realistic spread of funding levels. */
  // Community: 1,125,000 of 1,500,000 (75%).
  for (const [user, shillings, method, days] of [
    ['salim', 300_000, 'BANK', 28],
    ['aisha', 150_000, 'BANK', 25],
    ['hawa', 100_000, 'MPESA', 19],
    ['amira', 10_000, 'MPESA', 18],
    ['omar', 80_000, 'MPESA', 16],
    ['safiya', 75_000, 'BANK', 14],
    ['hassan', 50_000, 'MPESA', 12],
    ['asha', 50_000, 'MPESA', 10],
    ['mariam', 25_000, 'MPESA', 8]
  ] as const) {
    await confirmedManual({ user, fundKind: 'PROJECT', ...project('prj-community'), shillings, method, daysAgo: days });
  }
  await confirmedCard({ user: 'ibrahim', fundKind: 'PROJECT', ...project('prj-community'), currency: 'GBP', amount: 1_000, rate: 190, daysAgo: 23 });
  await confirmedCard({ user: 'tariq', fundKind: 'PROJECT', ...project('prj-community'), currency: 'GBP', amount: 500, rate: 190, daysAgo: 21 });

  // Water: 288,000 of 600,000 (48%).
  for (const [user, shillings, method, days] of [
    ['amira', 5_000, 'MPESA', 16],
    ['salim', 80_000, 'BANK', 14],
    ['musa', 40_000, 'MPESA', 12],
    ['naima', 30_000, 'MPESA', 9],
    ['rashid', 25_000, 'MPESA', 8],
    ['laila', 20_000, 'MPESA', 7],
    ['fatma', 15_000, 'MPESA', 6],
    ['zainab', 15_000, 'BANK', 5],
    ['hawa', 10_000, 'MPESA', 4],
    ['omar', 7_500, 'MPESA', 3]
  ] as const) {
    await confirmedManual({ user, fundKind: 'PROJECT', ...project('prj-water'), shillings, method, daysAgo: days });
  }
  await confirmedCard({ user: 'khadija', fundKind: 'PROJECT', ...project('prj-water'), currency: 'AED', amount: 1_000, rate: 40.5, daysAgo: 11 });

  // Madrasa: 684,000 of 900,000 (76%).
  for (const [user, shillings, method, days] of [
    ['salim', 200_000, 'BANK', 20],
    ['fatma', 60_000, 'MPESA', 11],
    ['mariam', 50_000, 'MPESA', 9],
    ['aisha', 46_000, 'MPESA', 7]
  ] as const) {
    await confirmedManual({ user, fundKind: 'PROJECT', ...project('prj-madrasa'), shillings, method, daysAgo: days });
  }
  await confirmedCard({ user: 'tariq', fundKind: 'PROJECT', ...project('prj-madrasa'), currency: 'GBP', amount: 800, rate: 190, daysAgo: 18 });
  await confirmedCard({ user: 'hassan', fundKind: 'PROJECT', ...project('prj-madrasa'), currency: 'AED', amount: 2_000, rate: 40.5, daysAgo: 15 });
  await confirmedCard({ user: 'ibrahim', fundKind: 'PROJECT', ...project('prj-madrasa'), currency: 'GBP', amount: 500, rate: 190, daysAgo: 13 });

  // Clinic: 180,000 of 1,800,000 (10%).
  for (const [user, shillings, method, days] of [
    ['laila', 60_000, 'MPESA', 12],
    ['naima', 30_000, 'MPESA', 7],
    ['rashid', 20_000, 'MPESA', 5],
    ['safiya', 19_500, 'MPESA', 4],
    ['amira', 10_000, 'MPESA', 3]
  ] as const) {
    await confirmedManual({ user, fundKind: 'PROJECT', ...project('prj-clinic'), shillings, method, daysAgo: days });
  }
  await confirmedCard({ user: 'khadija', fundKind: 'PROJECT', ...project('prj-clinic'), currency: 'AED', amount: 1_000, rate: 40.5, daysAgo: 9 });

  // Masjid: fully funded, 1,200,000 of 1,200,000 (100%).
  for (const [user, shillings, method, days] of [
    ['salim', 300_000, 'BANK', 90],
    ['fatma', 120_000, 'MPESA', 55],
    ['aisha', 100_000, 'MPESA', 45],
    ['safiya', 90_000, 'MPESA', 35],
    ['musa', 80_000, 'MPESA', 25],
    ['asha', 50_000, 'MPESA', 20],
    ['hawa', 40_000, 'MPESA', 15],
    ['omar', 13_500, 'MPESA', 12]
  ] as const) {
    await confirmedManual({ user, fundKind: 'PROJECT', ...project('prj-masjid'), shillings, method, daysAgo: days });
  }
  await confirmedCard({ user: 'ibrahim', fundKind: 'PROJECT', ...project('prj-masjid'), currency: 'GBP', amount: 1_000, rate: 190, daysAgo: 85 });
  await confirmedCard({ user: 'tariq', fundKind: 'PROJECT', ...project('prj-masjid'), currency: 'GBP', amount: 500, rate: 190, daysAgo: 75 });
  await confirmedCard({ user: 'hassan', fundKind: 'PROJECT', ...project('prj-masjid'), currency: 'AED', amount: 3_000, rate: 40.5, daysAgo: 65 });

  /* Sadaqah causes. */
  await confirmedManual({ user: 'amira', fundKind: 'SADAQAH', ...cause('Family Welfare Fund'), shillings: 2_500, method: 'MPESA', daysAgo: 6, note: 'May Allah accept it.' });
  await confirmedManual({ user: 'fatma', fundKind: 'SADAQAH', ...cause('Family Welfare Fund'), shillings: 5_000, method: 'MPESA', daysAgo: 6 });
  await confirmedManual({ user: 'aisha', fundKind: 'SADAQAH', ...cause('Family Welfare Fund'), shillings: 2_000, method: 'MPESA', daysAgo: 5 });
  await confirmedManual({ user: 'salim', fundKind: 'SADAQAH', ...cause('Orphan & Widow Support'), shillings: 20_000, method: 'BANK', daysAgo: 15 });
  await confirmedManual({ user: 'mariam', fundKind: 'SADAQAH', ...cause('Orphan & Widow Support'), shillings: 5_000, method: 'MPESA', daysAgo: 10 });
  await confirmedCard({ user: 'tariq', fundKind: 'SADAQAH', ...cause('Orphan & Widow Support'), currency: 'GBP', amount: 50, rate: 190, daysAgo: 8 });
  await confirmedCard({ user: 'ibrahim', fundKind: 'SADAQAH', ...cause('Medical Emergency Fund'), currency: 'GBP', amount: 100, rate: 190, daysAgo: 9 });
  await confirmedManual({ user: 'laila', fundKind: 'SADAQAH', ...cause('Medical Emergency Fund'), shillings: 10_000, method: 'MPESA', daysAgo: 6 });
  await confirmedManual({ user: 'naima', fundKind: 'SADAQAH', ...cause('Medical Emergency Fund'), shillings: 5_000, method: 'MPESA', daysAgo: 4 });
  await confirmedManual({ user: 'asha', fundKind: 'SADAQAH', ...cause('Education Bursary'), shillings: 5_000, method: 'MPESA', daysAgo: 12 });
  await confirmedManual({ user: 'musa', fundKind: 'SADAQAH', ...cause('Education Bursary'), shillings: 4_000, method: 'MPESA', daysAgo: 6 });
  await confirmedManual({ user: 'zainab', fundKind: 'SADAQAH', ...cause('Community Food Drive'), shillings: 6_000, method: 'MPESA', daysAgo: 3 });
  await confirmedManual({ user: 'safiya', fundKind: 'SADAQAH', ...cause('Community Food Drive'), shillings: 4_000, method: 'MPESA', daysAgo: 2 });
  await confirmedCard({ user: 'hassan', fundKind: 'SADAQAH', ...cause('Funeral & Bereavement Support'), currency: 'AED', amount: 250, rate: 40.5, daysAgo: 18 });
  await confirmedManual({ user: 'omar', fundKind: 'SADAQAH', ...cause('Masjid & Madrasa Support'), shillings: 2_000, method: 'MPESA', daysAgo: 5 });

  /* Zakat — private to giver and treasurer. */
  const amiraZakat = await confirmedCard({
    user: 'amira',
    fundKind: 'ZAKAT',
    currency: 'GBP',
    amount: 50,
    rate: 190,
    daysAgo: 4,
    note: 'Zakat 1448'
  });
  await confirmedManual({ user: 'fatma', fundKind: 'ZAKAT', shillings: 20_000, method: 'MPESA', daysAgo: 9 });
  await confirmedManual({ user: 'salim', fundKind: 'ZAKAT', shillings: 100_000, method: 'BANK', daysAgo: 22 });

  /* Amira's open gifts: one manual claim in the treasurer queue, one declined. */
  await prisma.contribution.create({
    data: {
      reference: nextRef(),
      paymentCode: nextCode(),
      userId: users.amira.id,
      fundKind: 'PROJECT',
      projectId: 'prj-madrasa',
      amountMinor: kes(3_000),
      currency: 'KES',
      baseAmountMinor: kes(3_000),
      baseCurrency: 'KES',
      fxRateSource: 'same_currency',
      frequency: 'ONE_OFF',
      method: 'MPESA',
      channel: 'MANUAL',
      status: 'AWAITING_CONFIRMATION',
      paymentReference: 'DEMO-MPESA-7841',
      note: 'School kits for the madrasa',
      paidAt: hoursAgo(26),
      createdAt: hoursAgo(28)
    }
  });
  await prisma.contribution.create({
    data: {
      reference: nextRef(),
      paymentCode: nextCode(),
      userId: users.amira.id,
      fundKind: 'PROJECT',
      projectId: 'prj-clinic',
      amountMinor: kes(1_500),
      currency: 'KES',
      baseAmountMinor: kes(1_500),
      baseCurrency: 'KES',
      fxRateSource: 'same_currency',
      frequency: 'ONE_OFF',
      method: 'MPESA',
      channel: 'MANUAL',
      status: 'DECLINED',
      paymentReference: 'DEMO-MPESA-0199',
      declinedAt: daysAgo(2),
      declineReason: 'We could not match that reference on the statement. Please check the M-Pesa message and submit it again.',
      paidAt: daysAgo(3),
      createdAt: daysAgo(3, 2)
    }
  });

  /* Three payments flagged for the treasurer's "Needs attention" card. */
  const reviewedAt = daysAgo(1, 3);
  await prisma.contribution.create({
    data: {
      reference: nextRef(),
      paymentCode: nextCode(),
      userId: users.musa.id,
      fundKind: 'PROJECT',
      projectId: 'prj-community',
      amountMinor: kes(500),
      currency: 'KES',
      baseAmountMinor: kes(500),
      baseCurrency: 'KES',
      fxRateSource: 'same_currency',
      frequency: 'ONE_OFF',
      method: 'MPESA',
      channel: 'MANUAL',
      status: 'AWAITING_PAYMENT',
      createdAt: reviewedAt,
      payments: {
        create: [
          {
            channel: 'DARAJA',
            status: 'NEEDS_REVIEW',
            amountMinor: kes(450),
            currency: 'KES',
            providerRef: `DEMOMP${nextProvider()}`,
            providerTxnId: `ws_CO_REVIEW${providerSeq}`,
            payerPhone: users.musa.phone,
            failureCode: 'mismatch',
            failureReason: 'M-Pesa confirmed Ksh 450.00 but the gift is Ksh 500.00.',
            createdAt: reviewedAt
          }
        ]
      }
    }
  });

  // A confirmed M-Pesa prompt gift for Zainab, followed by a duplicate flagged payment.
  const zainabWater = await confirmedDaraja({
    user: 'zainab',
    fundKind: 'PROJECT',
    ...project('prj-water'),
    shillings: 600,
    daysAgo: 2
  });
  await prisma.payment.create({
    data: {
      contributionId: zainabWater.id,
      channel: 'DARAJA',
      status: 'NEEDS_REVIEW',
      amountMinor: kes(600),
      currency: 'KES',
      providerRef: `DEMOMP${nextProvider()}`,
      providerTxnId: `ws_CO_DUP${providerSeq}`,
      payerPhone: users.zainab.phone,
      failureCode: 'duplicate_payment',
      failureReason: 'A second M-Pesa payment arrived for a gift that is already confirmed.',
      createdAt: daysAgo(1, 4)
    }
  });

  // A duplicate card payment on Ibrahim's community-centre card gift.
  const ibrahimCommunity = await prisma.contribution.findFirstOrThrow({
    where: { userId: users.ibrahim.id, projectId: 'prj-community' }
  });
  await prisma.payment.create({
    data: {
      contributionId: ibrahimCommunity.id,
      channel: 'STRIPE',
      status: 'NEEDS_REVIEW',
      amountMinor: 100_000,
      currency: 'GBP',
      providerRef: `pi_demo_dup_${nextProvider()}`,
      providerTxnId: `cs_demo_dup_${providerSeq}`,
      failureCode: 'duplicate_payment',
      failureReason: 'A second card payment arrived for a gift that is already confirmed.',
      createdAt: daysAgo(1, 2)
    }
  });

  /* ------------------------------- community ----------------------------- */
  const noticeBoard = await prisma.post.create({
    data: {
      authorId: committeeId,
      kind: 'ANNOUNCEMENT',
      pinnedAt: daysAgo(2, 1),
      body: 'Monthly Jammat meeting — Sunday after Asr at Jamnagar House. We will review the water project, the madrasa classrooms and the Ramadan food drive. All members are welcome.',
      createdAt: daysAgo(2, 1)
    }
  });
  const ramadanNotice = await prisma.post.create({
    data: {
      authorId: adminId,
      kind: 'ANNOUNCEMENT',
      body: 'Ramadan food drive: this year we are preparing dry-food parcels for twelve households in Mtwapa and Lamu. Drop-off points are at Jamnagar House and the madrasa office until the end of next month.',
      createdAt: daysAgo(5, 2)
    }
  });
  const welcomeNotice = await prisma.post.create({
    data: {
      authorId: committeeId,
      kind: 'ANNOUNCEMENT',
      body: 'Welcome to the family room. Share a note, ask a question or congratulate a cousin — and keep what is shared here within the Jammat.',
      createdAt: daysAgo(12)
    }
  });
  const amiraNote = await prisma.post.create({
    data: {
      authorId: users.amira.id,
      kind: 'NOTE',
      body: 'Alhamdulillah, the new water pump in Mtwapa was tested today. Clean water was flowing within minutes — thank you to everyone who contributed so far.',
      createdAt: daysAgo(1, 5)
    }
  });
  const fatmaNote = await prisma.post.create({
    data: {
      authorId: users.fatma.id,
      kind: 'RECOMMENDATION',
      resolvedAt: daysAgo(1),
      resolvedById: committeeId,
      body: 'Does anyone have a recommendation for a reliable tailor in Mombasa? Preparing for a wedding next month.',
      createdAt: daysAgo(2, 4)
    }
  });
  const omarNote = await prisma.post.create({
    data: {
      authorId: users.omar.id,
      kind: 'NOTE',
      body: 'Just landed in Mombasa for the year-end gathering. Looking forward to seeing everyone on Saturday, insha’Allah.',
      createdAt: daysAgo(3, 1)
    }
  });
  const madrasaNote = await prisma.post.create({
    data: {
      authorId: users.safiya.id,
      kind: 'NOTE',
      body: 'Reminder for parents: madrasa classes resume on Monday at 4pm. Please remember to bring the new exercise books.',
      createdAt: daysAgo(4, 3)
    }
  });
  const clinicNote = await prisma.post.create({
    data: {
      authorId: users.ibrahim.id,
      kind: 'NOTE',
      body: 'The first photos from the clinic renovation are on the project page — the new maternal care room is taking shape, alhamdulillah.',
      createdAt: daysAgo(6, 2)
    }
  });
  const reportedNote = await prisma.post.create({
    data: {
      authorId: users.aisha.id,
      kind: 'NOTE',
      body: 'Check out this online shop for modest wear — they have a sale this week: demo-shop.example',
      createdAt: daysAgo(7, 1)
    }
  });
  const londonNote = await prisma.post.create({
    data: {
      authorId: users.tariq.id,
      kind: 'NOTE',
      body: 'Any brothers in London available to help with the UK collection for the Ramadan food drive? Drop me a message.',
      createdAt: daysAgo(8, 2)
    }
  });
  const treasurerNote = await prisma.post.create({
    data: {
      authorId: treasurerId,
      kind: 'NOTE',
      body: 'Giving receipts for this week are now in the app. If a reference does not match your statement yet, check the History section on Give and resubmit it.',
      createdAt: daysAgo(9, 3)
    }
  });

  // A secret-ballot poll with thirteen votes: the second option leads.
  const pollPost = await prisma.post.create({
    data: {
      authorId: users.amira.id,
      kind: 'POLL',
      body: 'Which Saturday works best for the year-end gathering?',
      createdAt: daysAgo(0, 6)
    }
  });
  const poll = await prisma.poll.create({
    data: {
      postId: pollPost.id,
      allowMultiple: false,
      closesAt: new Date(Date.now() + 3 * 86_400_000),
      createdAt: daysAgo(0, 6),
      options: {
        create: [
          { label: 'Saturday 26 December', sortOrder: 0 },
          { label: 'Saturday 2 January', sortOrder: 1 },
          { label: 'Saturday 9 January', sortOrder: 2 }
        ]
      }
    },
    include: { options: { orderBy: { sortOrder: 'asc' } } }
  });
  const pollBallots: Array<[string, number]> = [
    ['amira', 1],
    ['fatma', 0],
    ['ibrahim', 1],
    ['omar', 0],
    ['safiya', 1],
    ['hassan', 2],
    ['zainab', 1],
    ['mariam', 0],
    ['salim', 1],
    ['laila', 2],
    ['tariq', 0],
    ['hawa', 1],
    ['yusuf', 0]
  ];
  for (const [key, optionIndex] of pollBallots) {
    await prisma.pollBallot.create({
      data: {
        pollId: poll.id,
        userId: users[key]!.id,
        createdAt: daysAgo(0, 5),
        selections: { create: [{ optionId: poll.options[optionIndex]!.id }] }
      }
    });
  }
  const pollComment = await prisma.comment.create({
    data: {
      postId: pollPost.id,
      authorId: users.fatma.id,
      body: 'Either Saturday works for us. JazakAllah khair for organising.',
      createdAt: daysAgo(0, 5)
    }
  });
  const pollReplyOne = await prisma.comment.create({
    data: {
      postId: pollPost.id,
      authorId: users.amira.id,
      parentId: pollComment.id,
      body: `@${users.fatma.fullName} JazakAllah khair. I will note you for the 26th if that wins.`,
      createdAt: daysAgo(0, 4)
    }
  });
  await prisma.comment.create({
    data: {
      postId: pollPost.id,
      authorId: users.ibrahim.id,
      body: 'I can bring the projector on 2 January, insha’Allah.',
      createdAt: daysAgo(0, 3)
    }
  });
  await prisma.comment.create({
    data: {
      postId: pollPost.id,
      authorId: users.hassan.id,
      parentId: pollComment.id,
      body: 'The 2nd suits the Lamu families too.',
      createdAt: daysAgo(0, 2)
    }
  });

  const comments: { postId: string; authorId: string; body: string; createdAt: Date }[] = [
    { postId: noticeBoard.id, authorId: users.fatma.id, body: 'JazakAllah khair. I will bring the attendance sheet.', createdAt: daysAgo(2) },
    { postId: noticeBoard.id, authorId: users.omar.id, body: 'I will join from Lamu on the phone, insha’Allah.', createdAt: daysAgo(1, 20) },
    { postId: noticeBoard.id, authorId: users.safiya.id, body: 'Noted. Can we also review the clinic equipment list?', createdAt: daysAgo(1, 15) },
    { postId: ramadanNotice.id, authorId: users.mariam.id, body: 'The tailoring co-operative can pack the parcels on Saturday morning.', createdAt: daysAgo(5) },
    { postId: ramadanNotice.id, authorId: users.zainab.id, body: 'Nairobi members can send contributions through the treasurer — I will coordinate.', createdAt: daysAgo(4, 12) },
    { postId: amiraNote.id, authorId: users.fatma.id, body: 'SubhanAllah, what wonderful news!', createdAt: daysAgo(1, 4) },
    { postId: amiraNote.id, authorId: users.ibrahim.id, body: 'Alhamdulillah. Well done to the water team.', createdAt: daysAgo(1, 3) },
    { postId: amiraNote.id, authorId: users.hawa.id, body: 'The children are so happy — no more early morning walk.', createdAt: daysAgo(1, 2) },
    { postId: fatmaNote.id, authorId: users.mariam.id, body: 'I can recommend Amina on Luna Road — she made my daughter’s outfit. I will send you her number.', createdAt: daysAgo(2, 2) },
    { postId: fatmaNote.id, authorId: users.amira.id, body: 'Seconding that recommendation — excellent work.', createdAt: daysAgo(2, 1) },
    { postId: clinicNote.id, authorId: users.laila.id, body: 'It looks much brighter already. Thank you to the renovation team.', createdAt: daysAgo(6) },
    { postId: londonNote.id, authorId: users.yusufs.id, body: 'I can help on Saturday — send me the details.', createdAt: daysAgo(8) },
    { postId: welcomeNotice.id, authorId: users.omar.id, body: 'JazakAllah khair committee. Lovely to have one calm place for the family.', createdAt: daysAgo(11, 20) }
  ];
  await prisma.comment.createMany({ data: comments });

  await prisma.reaction.createMany({
    data: (
      [
        ['fatma', amiraNote.id, 'MASHALLAH'],
        ['ibrahim', amiraNote.id, 'JAZAKALLAH'],
        ['hawa', amiraNote.id, 'DUA'],
        ['safiya', amiraNote.id, 'DUA'],
        ['salim', amiraNote.id, 'CONGRATULATE'],
        ['yusuf', amiraNote.id, 'DUA'],
        ['omar', noticeBoard.id, 'DUA'],
        ['fatma', noticeBoard.id, 'DUA'],
        ['salim', noticeBoard.id, 'DUA'],
        ['aisha', ramadanNotice.id, 'DUA'],
        ['zainab', ramadanNotice.id, 'DUA'],
        ['tariq', ramadanNotice.id, 'DUA'],
        ['amira', welcomeNotice.id, 'JAZAKALLAH'],
        ['omar', welcomeNotice.id, 'JAZAKALLAH'],
        ['fatma', welcomeNotice.id, 'JAZAKALLAH'],
        ['mariam', fatmaNote.id, 'JAZAKALLAH'],
        ['amira', fatmaNote.id, 'JAZAKALLAH'],
        ['laila', clinicNote.id, 'MASHALLAH'],
        ['yusufs', londonNote.id, 'DUA'],
        ['tariq', amiraNote.id, 'DUA'],
        ['amira', noticeBoard.id, 'DUA'],
        ['hassan', noticeBoard.id, 'DUA']
      ] as Array<[string, string, 'DUA' | 'MASHALLAH' | 'JAZAKALLAH' | 'CONGRATULATE']>
    ).map(([key, postId, type]) => ({ postId, userId: users[key]!.id, type, createdAt: daysAgo(1, 2) }))
  });
  // Seven members have acknowledged the pinned notice; Amira has not yet.
  await prisma.postAcknowledgement.createMany({
    data: ['fatma', 'ibrahim', 'hawa', 'safiya', 'omar', 'mariam', 'salim'].map((key) => ({
      postId: noticeBoard.id,
      userId: users[key]!.id,
      createdAt: daysAgo(1, 22)
    }))
  });

  await prisma.postReport.create({
    data: {
      postId: reportedNote.id,
      reporterId: users.amira.id,
      reason: 'SPAM',
      note: 'Repeated link to an outside shop — can the committee take a look?',
      status: 'OPEN',
      createdAt: daysAgo(2, 6)
    }
  });

  /* --------------------------- project proposals -------------------------- */
  // Three proposals at different stages of the governance path: open for the committee's
  // vote, awaiting the treasurer's budget sign-off, and awaiting publication by the super admin.
  await prisma.projectProposal.create({
    data: {
      proposerId: users.amira.id,
      title: 'Solar water for the Mtwapa madrasa',
      category: 'Water',
      summary: 'A solar pump, raised tank and three water points so the madrasa and neighbouring homes have clean water.',
      description:
        'The well is already dug and the pump house is ready. This project fits a solar pump, panels, a raised tank and three water points serving the madrasa, the teachers’ houses and the nearest lane of family homes.',
      targetMinor: 50_000_000,
      createdAt: daysAgo(0, 9),
      budgetItems: {
        create: [
          { label: 'Solar pump and panels', amountMinor: 30_000_000, sortOrder: 0 },
          { label: 'Tank, piping and water points', amountMinor: 15_000_000, sortOrder: 1 }
        ]
      }
    }
  });
  await prisma.projectProposal.create({
    data: {
      proposerId: users.fatma.id,
      title: 'Madrasa library shelves',
      category: 'Education',
      summary: 'Strong shelves and a reading mat so the children can borrow books and study after class.',
      description:
        'The madrasa has collected more than four hundred books but nowhere safe to keep them. This proposal covers timber shelving, a lending register and a reading mat in the classroom at the back.',
      targetMinor: 12_000_000,
      status: 'COMMITTEE_APPROVED',
      committeeDecidedAt: daysAgo(3),
      createdAt: daysAgo(4),
      budgetItems: {
        create: [
          { label: 'Timber and shelves', amountMinor: 7_500_000, sortOrder: 0 },
          { label: 'Reading mat and register', amountMinor: 2_500_000, sortOrder: 1 }
        ]
      },
      votes: { create: [{ userId: committeeId, choice: 'APPROVE', createdAt: daysAgo(3) }] }
    }
  });
  await prisma.projectProposal.create({
    data: {
      proposerId: users.ibrahim.id,
      title: 'Clinic waiting-room benches',
      category: 'Health',
      summary: 'Six benches for the clinic waiting room so mothers and elders can sit while they wait.',
      description:
        'The clinic waiting room has been refurbished but has no seating. Six sturdy wooden benches along the corridor would make a real difference on clinic days.',
      targetMinor: 9_000_000,
      status: 'TREASURER_APPROVED',
      committeeDecidedAt: daysAgo(5),
      budgetDecidedAt: daysAgo(2),
      budgetDecidedById: treasurerId,
      createdAt: daysAgo(6),
      budgetItems: {
        create: [
          { label: 'Six wooden benches', amountMinor: 6_000_000, sortOrder: 0 },
          { label: 'Delivery and fixing', amountMinor: 1_000_000, sortOrder: 1 }
        ]
      },
      votes: { create: [{ userId: committeeId, choice: 'APPROVE', createdAt: daysAgo(5) }] }
    }
  });

  /* -------------------------------- events ------------------------------- */
  const yearEnd = await prisma.event.create({
    data: {
      title: 'Year-end family gathering',
      description: 'An evening of food, stories and du’a for the whole family. Children are welcome — there is a supervised play corner.',
      venue: 'Mombasa Family Hall, Jamnagar House',
      tag: 'Family gathering',
      startsAt: nairobiDay(9, 18, 30),
      endsAt: nairobiDay(9, 21, 30),
      capacity: 220,
      status: 'PUBLISHED',
      createdById: committeeId,
      publishedAt: daysAgo(2),
      createdAt: daysAgo(3)
    }
  });
  const jammatMeeting = await prisma.event.create({
    data: {
      title: 'Monthly Jammat meeting',
      description: 'Review of current projects, the Ramadan food drive and the treasurer’s report.',
      venue: 'Jamnagar House — main hall',
      tag: 'Committee',
      startsAt: nairobiDay(14, 16, 30),
      endsAt: nairobiDay(14, 18, 0),
      capacity: 80,
      status: 'PUBLISHED',
      createdById: committeeId,
      publishedAt: daysAgo(2),
      createdAt: daysAgo(3)
    }
  });
  const madrasaOpenDay = await prisma.event.create({
    data: {
      title: 'Madrasa open day',
      description: 'Visit the new classrooms, meet the teachers and see the children’s work.',
      venue: 'Jamnagar Madrasa',
      tag: 'Community',
      startsAt: nairobiDay(21, 10, 0),
      endsAt: nairobiDay(21, 13, 0),
      capacity: 150,
      status: 'PUBLISHED',
      createdById: committeeId,
      publishedAt: daysAgo(3),
      createdAt: daysAgo(4)
    }
  });
  const cleanUp = await prisma.event.create({
    data: {
      title: 'Mtwapa clean-up and tree planting',
      description: 'Morning clean-up around the new water point and a tree planting for the children.',
      venue: 'Mtwapa — meet at the water point',
      tag: 'Community',
      startsAt: nairobiDay(28, 7, 30),
      endsAt: nairobiDay(28, 11, 0),
      capacity: 60,
      status: 'PUBLISHED',
      createdById: committeeId,
      publishedAt: daysAgo(4),
      createdAt: daysAgo(5)
    }
  });
  const iftar = await prisma.event.create({
    data: {
      title: 'Community iftar',
      description: 'Breaking the fast together as a family — a simple iftar for everyone.',
      venue: 'Jamnagar House — courtyard',
      tag: 'Religious',
      startsAt: nairobiDay(56, 18, 15),
      endsAt: nairobiDay(56, 20, 0),
      capacity: 180,
      status: 'PUBLISHED',
      createdById: committeeId,
      publishedAt: daysAgo(1),
      createdAt: daysAgo(2)
    }
  });
  const cancelledPlanning = await prisma.event.create({
    data: {
      title: 'Iftar planning session',
      description: 'Planning the community iftar.',
      venue: 'Committee room',
      tag: 'Committee',
      startsAt: nairobiDay(5, 12, 0),
      endsAt: nairobiDay(5, 13, 0),
      status: 'CANCELLED',
      createdById: committeeId,
      publishedAt: daysAgo(10),
      createdAt: daysAgo(11)
    }
  });
  const pastDua = await prisma.event.create({
    data: {
      title: 'Family du’a and dinner',
      description: 'A short du’a and dinner after the maghrib prayer.',
      venue: 'Jamnagar House — main hall',
      tag: 'Family gathering',
      startsAt: nairobiDay(-12, 19, 0),
      endsAt: nairobiDay(-12, 21, 0),
      status: 'PUBLISHED',
      createdById: committeeId,
      publishedAt: daysAgo(20),
      createdAt: daysAgo(21)
    }
  });
  const proposedQuran = await prisma.event.create({
    data: {
      title: 'Youth Qur’an competition',
      description: 'A friendly competition and prize giving for the madrasa children.',
      venue: 'Jamnagar Madrasa',
      tag: 'Youth',
      startsAt: nairobiDay(35, 15, 0),
      endsAt: nairobiDay(35, 18, 0),
      capacity: 120,
      status: 'PROPOSED',
      createdById: users.omar.id,
      createdAt: daysAgo(1, 3)
    }
  });

  const rsvpRows: Record<string, 'ATTENDING' | 'MAYBE' | 'UNABLE'> = {
    amira: 'ATTENDING',
    fatma: 'ATTENDING',
    yusuf: 'ATTENDING',
    idris: 'ATTENDING',
    halima: 'ATTENDING',
    omar: 'MAYBE',
    zainab: 'MAYBE',
    hassan: 'UNABLE'
  };
  await prisma.eventRsvp.createMany({
    data: Object.entries(rsvpRows).map(([key, status]) => ({
      eventId: yearEnd.id,
      userId: users[key]!.id,
      status,
      createdAt: daysAgo(2)
    }))
  });
  await prisma.eventRsvp.createMany({
    data: [
      ['yusuf', 'ATTENDING'],
      ['idris', 'ATTENDING'],
      ['halima', 'ATTENDING'],
      ['fatma', 'ATTENDING'],
      ['salim', 'ATTENDING'],
      ['amira', 'MAYBE']
    ].map(([key, status]) => ({ eventId: jammatMeeting.id, userId: users[key]!.id, status: status as 'ATTENDING' | 'MAYBE' }))
  });
  await prisma.eventRsvp.createMany({
    data: [
      ['amira', 'ATTENDING'],
      ['fatma', 'ATTENDING'],
      ['hawa', 'ATTENDING'],
      ['mariam', 'ATTENDING'],
      ['salim', 'ATTENDING'],
      ['naima', 'MAYBE']
    ].map(([key, status]) => ({ eventId: madrasaOpenDay.id, userId: users[key]!.id, status: status as 'ATTENDING' | 'MAYBE' }))
  });
  await prisma.eventRsvp.createMany({
    data: [
      ['omar', 'ATTENDING'],
      ['rashid', 'ATTENDING'],
      ['musa', 'ATTENDING'],
      ['zainab', 'MAYBE']
    ].map(([key, status]) => ({ eventId: cleanUp.id, userId: users[key]!.id, status: status as 'ATTENDING' | 'MAYBE' }))
  });
  await prisma.eventRsvp.createMany({
    data: [
      ['amira', 'ATTENDING'],
      ['fatma', 'ATTENDING'],
      ['salim', 'ATTENDING'],
      ['halima', 'ATTENDING'],
      ['laila', 'MAYBE'],
      ['zainab', 'MAYBE'],
      ['ibrahim', 'UNABLE'],
      ['hassan', 'UNABLE']
    ].map(([key, status]) => ({ eventId: iftar.id, userId: users[key]!.id, status: status as 'ATTENDING' | 'MAYBE' | 'UNABLE' }))
  });
  await prisma.eventRsvp.createMany({
    data: [
      ['amira', 'ATTENDING'],
      ['fatma', 'ATTENDING'],
      ['salim', 'ATTENDING'],
      ['aisha', 'ATTENDING'],
      ['omar', 'ATTENDING'],
      ['hawa', 'ATTENDING'],
      ['mariam', 'ATTENDING'],
      ['musa', 'ATTENDING']
    ].map(([key, status]) => ({ eventId: pastDua.id, userId: users[key]!.id, status: status as 'ATTENDING' }))
  });

  /* ------------------------------- messages ------------------------------ */
  async function thread(
    a: string,
    b: string,
    messages: { from: string; body: string; hoursAgo: number }[],
    lastReadA: number,
    lastReadB: number
  ) {
    const ordered = [...messages].sort((x, y) => y.hoursAgo - x.hoursAgo);
    const firstAt = hoursAgo(ordered[0]!.hoursAgo);
    const lastAt = hoursAgo(ordered[ordered.length - 1]!.hoursAgo);
    const idA = users[a]!.id;
    const idB = users[b]!.id;
    return prisma.conversation.create({
      data: {
        directKey: [idA, idB].sort().join(':'),
        createdById: idA,
        lastMessageAt: lastAt,
        createdAt: firstAt,
        participants: {
          create: [
            { userId: idA, lastReadAt: hoursAgo(lastReadA), createdAt: firstAt },
            { userId: idB, lastReadAt: hoursAgo(lastReadB), createdAt: firstAt }
          ]
        },
        messages: {
          create: ordered.map((message) => ({
            senderId: users[message.from]!.id,
            body: message.body,
            createdAt: hoursAgo(message.hoursAgo)
          }))
        }
      }
    });
  }

  await thread(
    'amira',
    'yusuf',
    [
      { from: 'yusuf', body: 'Assalamu alaikum Amira. The Year-end family gathering is confirmed for Saturday at Jamnagar House.', hoursAgo: 26 },
      { from: 'amira', body: 'Wa alaikum assalam. JazakAllah khair — we will be there, insha’Allah.', hoursAgo: 25 },
      { from: 'yusuf', body: 'Wonderful. Could you bring the date packets for the tea table?', hoursAgo: 4 },
      { from: 'yusuf', body: 'No rush — just let me know by Thursday.', hoursAgo: 3.8 }
    ],
    24,
    1
  );
  await thread(
    'amira',
    'halima',
    [
      { from: 'halima', body: 'Assalamu alaikum Amira. Your Sadaqah receipt is in the app under Give.', hoursAgo: 70 },
      { from: 'amira', body: 'Received, thank you Halima. JazakAllah khair.', hoursAgo: 69 }
    ],
    68,
    0.5
  );
  await thread(
    'amira',
    'fatma',
    [
      { from: 'fatma', body: 'Are you going to the gathering on Saturday?', hoursAgo: 2 },
      { from: 'amira', body: 'Yes, insha’Allah! Are you?', hoursAgo: 1.5 },
      { from: 'fatma', body: 'Insha’Allah. Save me a seat!', hoursAgo: 1 }
    ],
    1.4,
    0.5
  );

  /* ----------------------------- notifications --------------------------- */
  await prisma.notification.createMany({
    data: [
      {
        userId: users.amira.id,
        kind: 'GIVING',
        title: 'Gift confirmed',
        body: 'Your Sadaqah gift of KES 2,500.00 to Family Welfare Fund is confirmed. The receipt is in Give.',
        link: '/give',
        createdAt: hoursAgo(20)
      },
      {
        userId: users.amira.id,
        kind: 'MESSAGES',
        title: 'New message from Yusuf Mohamed',
        body: 'No rush — just let me know by Thursday.',
        link: '/messages',
        createdAt: hoursAgo(3.8)
      },
      {
        userId: users.amira.id,
        kind: 'MESSAGES',
        title: 'New message from Fatma Said',
        body: 'Insha’Allah. Save me a seat!',
        link: '/messages',
        createdAt: hoursAgo(1)
      },
      {
        userId: users.amira.id,
        kind: 'EVENTS',
        title: 'Year-end family gathering',
        body: 'The committee published a new family event for Saturday at Jamnagar House.',
        link: '/events',
        createdAt: daysAgo(2),
        readAt: daysAgo(1)
      },
      {
        userId: users.amira.id,
        kind: 'COMMUNITY',
        title: 'Fatma Said commented on your note',
        body: 'SubhanAllah, what wonderful news!',
        link: '/community',
        createdAt: daysAgo(1, 4),
        readAt: daysAgo(1, 2)
      },
      {
        userId: users.amira.id,
        kind: 'PROJECTS',
        title: 'Clean Water for Mtwapa Households',
        body: 'New update: Pump tested.',
        link: '/projects/prj-water',
        createdAt: daysAgo(1, 1),
        readAt: daysAgo(1)
      },
      {
        userId: users.amira.id,
        kind: 'MEMBERSHIP',
        title: 'Welcome to the Jammat',
        body: 'Your membership is active. Assalamu alaikum and welcome to the family room.',
        link: '/',
        createdAt: daysAgo(45),
        readAt: daysAgo(44)
      },
      {
        userId: users.yusuf.id,
        kind: 'COMMUNITY',
        title: 'New report on a community note',
        body: 'A member flagged a note for review.',
        link: '/community',
        createdAt: daysAgo(2, 6)
      },
      {
        userId: users.yusuf.id,
        kind: 'EVENTS',
        title: 'New event suggestion',
        body: 'Omar Abdulrahman suggested “Youth Qur’an competition”.',
        link: '/events',
        createdAt: daysAgo(1, 3)
      },
      {
        userId: treasurerId,
        kind: 'GIVING',
        title: 'Payment flagged for review',
        body: 'Three payments from the showcase need attention.',
        link: '/give',
        createdAt: daysAgo(1, 2)
      },
      {
        userId: adminId,
        kind: 'MEMBERSHIP',
        title: 'Two members are waiting for approval',
        body: 'Lukman Omar and Ruqayya Ali are waiting for the committee to review their profiles.',
        link: '/admin',
        createdAt: daysAgo(2)
      }
    ]
  });

  /* ----------------------------- audit trail ----------------------------- */
  await prisma.auditLog.createMany({
    data: [
      { actorId: adminId, action: 'member.approved', targetType: 'user', targetId: users.fatma.id, metadata: { role: 'MEMBER' }, createdAt: daysAgo(95) },
      { actorId: adminId, action: 'member.approved', targetType: 'user', targetId: users.ibrahim.id, metadata: { role: 'MEMBER' }, createdAt: daysAgo(90) },
      { actorId: treasurerId, action: 'market_prices.refreshed', targetType: 'market_prices', metadata: { fx: true, metals: true, refreshedFx: true, refreshedMetals: true, warnings: [] }, createdAt: daysAgo(0, 2) },
      { actorId: treasurerId, action: 'giving.contribution_confirmed', targetType: 'contribution', targetId: amiraZakat.id, metadata: { channel: 'STRIPE' }, createdAt: daysAgo(4, 2) },
      { actorId: committeeId, action: 'project.update_posted', targetType: 'project', targetId: 'prj-water', metadata: { kind: 'Milestone' }, createdAt: daysAgo(1) },
      { actorId: committeeId, action: 'event.published', targetType: 'event', targetId: yearEnd.id, metadata: { title: 'Year-end family gathering' }, createdAt: daysAgo(2) },
      { actorId: committeeId, action: 'community.post_created', targetType: 'post', targetId: welcomeNotice.id, metadata: { kind: 'ANNOUNCEMENT' }, createdAt: daysAgo(12) },
      { actorId: adminId, action: 'auth.login', targetType: 'user', targetId: adminId, metadata: { method: 'password' }, createdAt: daysAgo(1, 2) }
    ]
  });

  /* ------------------------------- summary ------------------------------- */
  const [userCount, activeCount, pendingCount, postCount, ledgerCount, contributionCount] = await Promise.all([
    prisma.user.count(),
    prisma.user.count({ where: { status: 'ACTIVE' } }),
    prisma.user.count({ where: { status: 'PENDING_APPROVAL' } }),
    prisma.post.count(),
    prisma.ledgerEntry.count(),
    prisma.contribution.count()
  ]);
  console.log('Showcase data ready:');
  console.log(`  users: ${userCount} (${activeCount} active, ${pendingCount} pending approval)`);
  console.log(`  posts: ${postCount}, conversations: 3, events: ${await prisma.event.count()}`);
  console.log(`  contributions: ${contributionCount}, ledger entries: ${ledgerCount}`);
  console.log('  one-tap personas: member, committee, treasurer, admin');
}

main()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.stack ?? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
