export const ROLES = ['MEMBER', 'COMMITTEE', 'TREASURER', 'SUPER_ADMIN'] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_LABELS: Record<Role, string> = {
  MEMBER: 'Member',
  COMMITTEE: 'Committee',
  TREASURER: 'Treasurer',
  SUPER_ADMIN: 'Super admin'
};

export const INVITATION_STATUSES = ['PENDING', 'ACCEPTED', 'REVOKED'] as const;
export type InvitationStatus = (typeof INVITATION_STATUSES)[number];

/** Mirrors the server rule: committee members and super admins run the member desk. */
export function canManageMembers(role: Role | null | undefined): boolean {
  return role === 'COMMITTEE' || role === 'SUPER_ADMIN';
}
