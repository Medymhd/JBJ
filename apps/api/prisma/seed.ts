import { PrismaClient, Role, UserStatus } from '@prisma/client';
import { PHONE_PATTERN, normalizePhone, passwordProblem } from '@jbj/shared';
import { hashPassword } from '../src/auth/password';

const prisma = new PrismaClient();

const branches = [
  { name: 'Mombasa', location: 'Kenya' },
  { name: 'Lamu', location: 'Kenya' },
  { name: 'Malindi', location: 'Kenya' },
  { name: 'Nairobi', location: 'Kenya' },
  { name: 'Mtwapa', location: 'Kenya' },
  { name: 'Jamnagar House', location: 'Mombasa' },
  { name: 'Diaspora - UK', location: 'United Kingdom' },
  { name: 'Diaspora - Gulf', location: 'Gulf' }
];

async function main() {
  for (const branch of branches) {
    await prisma.branch.upsert({
      where: { name: branch.name },
      update: { location: branch.location },
      create: branch
    });
  }

  const rawPhone = process.env.SEED_ADMIN_PHONE;
  const password = process.env.SEED_ADMIN_PASSWORD;
  if (!rawPhone || !password) {
    console.log('Branches are ready. Set SEED_ADMIN_PHONE and SEED_ADMIN_PASSWORD to seed a super admin.');
    return;
  }

  const phone = normalizePhone(rawPhone);
  if (!PHONE_PATTERN.test(phone)) {
    throw new Error('SEED_ADMIN_PHONE must be a valid phone number, for example +254712345678.');
  }
  const weakPassword = passwordProblem(password);
  if (weakPassword) {
    throw new Error(`SEED_ADMIN_PASSWORD: ${weakPassword}`);
  }

  const fullName = process.env.SEED_ADMIN_NAME?.trim() || 'JBJ Super Admin';
  const existing = await prisma.user.findUnique({ where: { phone }, select: { phoneVerifiedAt: true } });
  const passwordHash = await hashPassword(password);

  const admin = await prisma.user.upsert({
    where: { phone },
    update: {
      fullName,
      passwordHash,
      role: Role.SUPER_ADMIN,
      status: UserStatus.ACTIVE,
      phoneVerifiedAt: existing?.phoneVerifiedAt ?? new Date()
    },
    create: {
      phone,
      fullName,
      passwordHash,
      role: Role.SUPER_ADMIN,
      status: UserStatus.ACTIVE,
      phoneVerifiedAt: new Date(),
      location: 'Mombasa'
    }
  });

  console.log(`Super admin ready: ${admin.fullName} (${admin.phone}).`);
}

main()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
