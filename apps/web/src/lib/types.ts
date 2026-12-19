import type { components } from '@jbj/shared';

// Contract types come straight from the generated OpenAPI document, so a
// renamed field in the API is a type error here, not a blank screen.
export type Profile = components['schemas']['ProfileDto'];
export type Branch = components['schemas']['BranchDto'];
export type Invitation = components['schemas']['InvitationDto'];
export type CreatedInvitation = components['schemas']['InvitationCreatedDto'];
export type InviteInfo = components['schemas']['InviteInfoDto'];
export type AuditEntry = components['schemas']['AuditEntryDto'];
export type Role = Profile['role'];

// Directory and community feed contracts, generated from the API document.
export type DirectoryMember = components['schemas']['DirectoryMemberDto'];
export type DirectoryPage = components['schemas']['DirectoryPageDto'];
export type Post = components['schemas']['PostDto'];
export type PostPage = components['schemas']['PostPageDto'];
export type PostComment = components['schemas']['CommentDto'];
export type CommunityReport = components['schemas']['ReportDto'];
