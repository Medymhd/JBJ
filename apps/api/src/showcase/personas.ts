import { Role } from '@prisma/client';

/**
 * The four demo personas in the showroom. Their phone numbers are placeholders
 * used only for identity in the showcase database: one-tap login never sends an
 * SMS or OTP, and these accounts must never exist in the production database.
 */
export const SHOWCASE_PERSONAS = [
  {
    key: 'member',
    label: 'Member',
    fullName: 'Amira Salim',
    phone: '+254799000101',
    role: Role.MEMBER,
    description: 'Family feed, projects, events, messages and personal giving'
  },
  {
    key: 'committee',
    label: 'Committee',
    fullName: 'Yusuf Mohamed',
    phone: '+254799000102',
    role: Role.COMMITTEE,
    description: 'Notices, event proposals, reports and member approvals'
  },
  {
    key: 'treasurer',
    label: 'Treasurer',
    fullName: 'Halima Abdalla',
    phone: '+254799000103',
    role: Role.TREASURER,
    description: 'Giving queue, flagged payments and exchange rates'
  },
  {
    key: 'admin',
    label: 'Super admin',
    fullName: 'Idris Baloch',
    phone: '+254799000104',
    role: Role.SUPER_ADMIN,
    description: 'Invitations, roles and the audit trail'
  }
] as const;

export type ShowcasePersonaKey = (typeof SHOWCASE_PERSONAS)[number]['key'];

export const SHOWCASE_PERSONA_KEYS = SHOWCASE_PERSONAS.map((persona) => persona.key) as [
  ShowcasePersonaKey,
  ...ShowcasePersonaKey[]
];
