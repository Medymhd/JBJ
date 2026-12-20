import type { components } from '@jbj/shared';

// Contract types come straight from the generated OpenAPI document, so a
// renamed field in the API is a type error here, not a blank screen.
export type Profile = components['schemas']['ProfileDto'];
export type Branch = components['schemas']['BranchDto'];
export type Invitation = components['schemas']['InvitationDto'];
export type CreatedInvitation = components['schemas']['InvitationCreatedDto'];
export type InviteInfo = components['schemas']['InviteInfoDto'];
export type AuditEntry = components['schemas']['AuditEntryDto'];
export type PendingApproval = components['schemas']['PendingApprovalDto'];
export type AdminMemberList = components['schemas']['AdminMemberListDto'];
export type RoleChangeRequest = components['schemas']['RoleChangeRequestDto'];
export type RoleChangeResult = components['schemas']['RoleChangeResultDto'];
export type RoleMotion = components['schemas']['RoleMotionDto'];
export type RoleMotionList = components['schemas']['RoleMotionListDto'];
export type Role = Profile['role'];

// Directory and community feed contracts, generated from the API document.
export type DirectoryMember = components['schemas']['DirectoryMemberDto'];
export type DirectoryPage = components['schemas']['DirectoryPageDto'];
export type Post = components['schemas']['PostDto'];
export type PostPage = components['schemas']['PostPageDto'];
export type PostComment = components['schemas']['CommentDto'];
export type CommunityReport = components['schemas']['ReportDto'];

// Projects and the giving ledger.
export type ProjectSummary = components['schemas']['ProjectSummaryDto'];
export type ProjectDetail = components['schemas']['ProjectDetailDto'];
export type ProjectBudgetItem = components['schemas']['ProjectBudgetItemDto'];
export type ProjectUpdate = components['schemas']['ProjectUpdateDto'];
export type ProjectProposal = components['schemas']['ProjectProposalDto'];
export type ProjectProposalList = components['schemas']['ProjectProposalListDto'];
export type Cause = components['schemas']['CauseDto'];
export type PaymentInstructions = components['schemas']['PaymentInstructionsDto'];
export type Contribution = components['schemas']['ContributionDto'];
export type TreasurerContribution = components['schemas']['TreasurerContributionDto'];
export type GivingChannels = components['schemas']['GivingChannelsDto'];
export type ContributionDetail = components['schemas']['ContributionDetailDto'];
export type PaymentSummary = components['schemas']['PaymentSummaryDto'];
export type StartedPayment = components['schemas']['StartedPaymentDto'];
export type Currencies = components['schemas']['CurrenciesDto'];
export type MarketPrices = components['schemas']['MarketPricesDto'];
export type MarketPriceQuote = components['schemas']['MarketPriceQuoteDto'];
export type MarketRefreshResult = components['schemas']['MarketRefreshResultDto'];
export type MarketPriceSnapshot = components['schemas']['MarketPriceSnapshotDto'];
export type Daily = components['schemas']['DailyDto'];
export type GivingReview = components['schemas']['GivingReviewDto'];

// Family calendar, direct messages and notifications.
export type FamilyEvent = components['schemas']['EventDto'];
export type MemberMini = components['schemas']['MemberMiniDto'];
export type Message = components['schemas']['MessageDto'];
export type Conversation = components['schemas']['ConversationDto'];
export type ConversationDetail = components['schemas']['ConversationDetailDto'];
export type NotificationItem = components['schemas']['NotificationDto'];
export type NotificationList = components['schemas']['NotificationListDto'];
