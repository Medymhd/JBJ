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

/** Only a super admin can invite a super admin; committee and super admins can invite every other role. */
export function canInviteRole(actorRole: Role | null | undefined, invitedRole: Role): boolean {
  if (!canManageMembers(actorRole)) return false;
  return invitedRole !== 'SUPER_ADMIN' || actorRole === 'SUPER_ADMIN';
}

/** Committee roles above MEMBER need a second person to approve the invitation. */
export function invitationNeedsDifferentApprover(role: Role): boolean {
  return role === 'COMMITTEE' || role === 'TREASURER' || role === 'SUPER_ADMIN';
}

/* ----------------------------- Members & roles ----------------------------- */

export const ROLE_CHANGE_REASON_MAX = 280;
export const ROLE_MOTION_REASON_MAX = 500;
/** A committee role motion stays open for three days. */
export const ROLE_MOTION_DAYS = 3;

export const ROLE_MOTION_TYPES = ['APPOINT_COMMITTEE', 'DEMOTE_COMMITTEE'] as const;
export type RoleMotionType = (typeof ROLE_MOTION_TYPES)[number];

export const ROLE_MOTION_TYPE_LABELS: Record<RoleMotionType, string> = {
  APPOINT_COMMITTEE: 'Appoint to committee',
  DEMOTE_COMMITTEE: 'Demote from committee'
};

export const ROLE_MOTION_STATUSES = ['OPEN', 'APPLIED', 'REJECTED', 'EXPIRED'] as const;
export type RoleMotionStatus = (typeof ROLE_MOTION_STATUSES)[number];

export const ROLE_MOTION_STATUS_LABELS: Record<RoleMotionStatus, string> = {
  OPEN: 'Open',
  APPLIED: 'Applied',
  REJECTED: 'Rejected',
  EXPIRED: 'Expired'
};

export const MOTION_VOTE_CHOICES = ['APPROVE', 'REJECT'] as const;
export type MotionVoteChoice = (typeof MOTION_VOTE_CHOICES)[number];

export const ROLE_CHANGE_REQUEST_STATUSES = ['PENDING', 'APPLIED', 'DECLINED', 'CANCELLED'] as const;
export type RoleChangeRequestStatus = (typeof ROLE_CHANGE_REQUEST_STATUSES)[number];

/** Simple majority of all active committee members: floor(n / 2) + 1. */
export function committeeMajorityThreshold(committeeSize: number): number {
  return Math.floor(committeeSize / 2) + 1;
}

/** Two-thirds of eligible active committee members (the subject excluded), at least one. */
export function committeeDemotionThreshold(eligibleVoters: number): number {
  return Math.max(1, Math.ceil((eligibleVoters * 2) / 3));
}
