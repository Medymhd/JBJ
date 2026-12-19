-- CreateEnum
CREATE TYPE "ProjectStatus" AS ENUM ('FUNDRAISING', 'IN_PROGRESS', 'UPCOMING', 'PROPOSED', 'COMPLETED');

-- CreateEnum
CREATE TYPE "EventStatus" AS ENUM ('PROPOSED', 'PUBLISHED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "RsvpStatus" AS ENUM ('ATTENDING', 'MAYBE', 'UNABLE');

-- CreateEnum
CREATE TYPE "FundKind" AS ENUM ('ZAKAT', 'SADAQAH', 'PROJECT');

-- CreateEnum
CREATE TYPE "ContributionFrequency" AS ENUM ('ONE_OFF', 'WEEKLY', 'MONTHLY');

-- CreateEnum
CREATE TYPE "PaymentMethod" AS ENUM ('MPESA', 'BANK');

-- CreateEnum
CREATE TYPE "ContributionStatus" AS ENUM ('AWAITING_PAYMENT', 'AWAITING_CONFIRMATION', 'CONFIRMED', 'DECLINED');

-- CreateEnum
CREATE TYPE "LedgerEntryType" AS ENUM ('CONTRIBUTION', 'REFUND');

-- CreateEnum
CREATE TYPE "NotificationKind" AS ENUM ('MEMBERSHIP', 'COMMUNITY', 'GIVING', 'EVENTS', 'PROJECTS', 'MESSAGES');

-- CreateTable
CREATE TABLE "Project" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "status" "ProjectStatus" NOT NULL DEFAULT 'PROPOSED',
    "description" TEXT NOT NULL,
    "purpose" TEXT NOT NULL,
    "objectives" TEXT[],
    "targetMinor" INTEGER NOT NULL,
    "budgetMinor" INTEGER NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'GBP',
    "imageUrl" TEXT,
    "startAt" TIMESTAMP(3),
    "endAt" TIMESTAMP(3),
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Project_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProjectBudgetItem" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "amountMinor" INTEGER NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "ProjectBudgetItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProjectUpdate" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "authorId" TEXT,
    "kind" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProjectUpdate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Event" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "venue" TEXT NOT NULL,
    "tag" TEXT NOT NULL,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3),
    "allDay" BOOLEAN NOT NULL DEFAULT false,
    "capacity" INTEGER,
    "status" "EventStatus" NOT NULL DEFAULT 'PUBLISHED',
    "createdById" TEXT,
    "publishedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Event_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EventRsvp" (
    "eventId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "status" "RsvpStatus" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EventRsvp_pkey" PRIMARY KEY ("eventId","userId")
);

-- CreateTable
CREATE TABLE "Cause" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Cause_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Contribution" (
    "id" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "fundKind" "FundKind" NOT NULL,
    "causeId" TEXT,
    "projectId" TEXT,
    "amountMinor" INTEGER NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'GBP',
    "frequency" "ContributionFrequency" NOT NULL DEFAULT 'ONE_OFF',
    "method" "PaymentMethod" NOT NULL,
    "status" "ContributionStatus" NOT NULL DEFAULT 'AWAITING_PAYMENT',
    "paymentReference" TEXT,
    "note" TEXT,
    "paidAt" TIMESTAMP(3),
    "confirmedAt" TIMESTAMP(3),
    "confirmedById" TEXT,
    "declinedAt" TIMESTAMP(3),
    "declineReason" TEXT,
    "receiptNumber" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Contribution_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LedgerEntry" (
    "id" TEXT NOT NULL,
    "contributionId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "fundKind" "FundKind" NOT NULL,
    "causeId" TEXT,
    "projectId" TEXT,
    "type" "LedgerEntryType" NOT NULL DEFAULT 'CONTRIBUTION',
    "amountMinor" INTEGER NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'GBP',
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LedgerEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Conversation" (
    "id" TEXT NOT NULL,
    "directKey" TEXT,
    "createdById" TEXT,
    "lastMessageAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Conversation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ConversationParticipant" (
    "conversationId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "lastReadAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ConversationParticipant_pkey" PRIMARY KEY ("conversationId","userId")
);

-- CreateTable
CREATE TABLE "Message" (
    "id" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "senderId" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Message_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Notification" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "kind" "NotificationKind" NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "link" TEXT,
    "readAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Notification_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Project_status_idx" ON "Project"("status");

-- CreateIndex
CREATE INDEX "ProjectBudgetItem_projectId_sortOrder_idx" ON "ProjectBudgetItem"("projectId", "sortOrder");

-- CreateIndex
CREATE INDEX "ProjectUpdate_projectId_createdAt_idx" ON "ProjectUpdate"("projectId", "createdAt");

-- CreateIndex
CREATE INDEX "Event_startsAt_idx" ON "Event"("startsAt");

-- CreateIndex
CREATE INDEX "Event_status_idx" ON "Event"("status");

-- CreateIndex
CREATE INDEX "EventRsvp_userId_idx" ON "EventRsvp"("userId");

-- CreateIndex
CREATE INDEX "Cause_active_sortOrder_idx" ON "Cause"("active", "sortOrder");

-- CreateIndex
CREATE UNIQUE INDEX "Contribution_reference_key" ON "Contribution"("reference");

-- CreateIndex
CREATE UNIQUE INDEX "Contribution_receiptNumber_key" ON "Contribution"("receiptNumber");

-- CreateIndex
CREATE INDEX "Contribution_userId_createdAt_idx" ON "Contribution"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "Contribution_status_createdAt_idx" ON "Contribution"("status", "createdAt");

-- CreateIndex
CREATE INDEX "Contribution_projectId_idx" ON "Contribution"("projectId");

-- CreateIndex
CREATE INDEX "Contribution_causeId_idx" ON "Contribution"("causeId");

-- CreateIndex
CREATE UNIQUE INDEX "LedgerEntry_contributionId_key" ON "LedgerEntry"("contributionId");

-- CreateIndex
CREATE INDEX "LedgerEntry_fundKind_createdAt_idx" ON "LedgerEntry"("fundKind", "createdAt");

-- CreateIndex
CREATE INDEX "LedgerEntry_projectId_idx" ON "LedgerEntry"("projectId");

-- CreateIndex
CREATE INDEX "LedgerEntry_causeId_idx" ON "LedgerEntry"("causeId");

-- CreateIndex
CREATE INDEX "LedgerEntry_userId_idx" ON "LedgerEntry"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "Conversation_directKey_key" ON "Conversation"("directKey");

-- CreateIndex
CREATE INDEX "ConversationParticipant_userId_idx" ON "ConversationParticipant"("userId");

-- CreateIndex
CREATE INDEX "Message_conversationId_createdAt_idx" ON "Message"("conversationId", "createdAt");

-- CreateIndex
CREATE INDEX "Message_senderId_idx" ON "Message"("senderId");

-- CreateIndex
CREATE INDEX "Notification_userId_createdAt_idx" ON "Notification"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "Notification_userId_readAt_idx" ON "Notification"("userId", "readAt");

-- AddForeignKey
ALTER TABLE "Project" ADD CONSTRAINT "Project_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProjectBudgetItem" ADD CONSTRAINT "ProjectBudgetItem_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProjectUpdate" ADD CONSTRAINT "ProjectUpdate_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProjectUpdate" ADD CONSTRAINT "ProjectUpdate_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Event" ADD CONSTRAINT "Event_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventRsvp" ADD CONSTRAINT "EventRsvp_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventRsvp" ADD CONSTRAINT "EventRsvp_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Contribution" ADD CONSTRAINT "Contribution_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Contribution" ADD CONSTRAINT "Contribution_causeId_fkey" FOREIGN KEY ("causeId") REFERENCES "Cause"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Contribution" ADD CONSTRAINT "Contribution_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Contribution" ADD CONSTRAINT "Contribution_confirmedById_fkey" FOREIGN KEY ("confirmedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LedgerEntry" ADD CONSTRAINT "LedgerEntry_contributionId_fkey" FOREIGN KEY ("contributionId") REFERENCES "Contribution"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LedgerEntry" ADD CONSTRAINT "LedgerEntry_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LedgerEntry" ADD CONSTRAINT "LedgerEntry_causeId_fkey" FOREIGN KEY ("causeId") REFERENCES "Cause"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LedgerEntry" ADD CONSTRAINT "LedgerEntry_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LedgerEntry" ADD CONSTRAINT "LedgerEntry_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Conversation" ADD CONSTRAINT "Conversation_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConversationParticipant" ADD CONSTRAINT "ConversationParticipant_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "Conversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConversationParticipant" ADD CONSTRAINT "ConversationParticipant_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Message" ADD CONSTRAINT "Message_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "Conversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Message" ADD CONSTRAINT "Message_senderId_fkey" FOREIGN KEY ("senderId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Reference content for the concept: the same projects, causes and calendar
-- the screens showed before they had an API. Idempotent so it can sit safely
-- in the migration history; the committee can edit or archive these later.
INSERT INTO "Project" ("id", "title", "category", "status", "description", "purpose", "objectives", "targetMinor", "budgetMinor", "currency", "imageUrl", "startAt", "endAt", "createdAt", "updatedAt") VALUES
('prj-community', 'Family Community Development Centre', 'Community Development', 'FUNDRAISING',
 'A shared home for the Jammat in Mombasa: a hall for meetings and nikah ceremonies, a small library, and rooms for youth classes and family welfare visits.',
 'We currently borrow space for every gathering and store the family archives in three different houses. A permanent centre gives the Jammat a place of its own and a base for the welfare work across the coast.',
 ARRAY['Build and furnish a 120-seat multipurpose hall', 'Create a small family library and archive room', 'Provide two rooms for youth and education programmes', 'Make the ground floor accessible for elders']::TEXT[],
 1000000, 1400000, 'GBP', '/images/project-community.jpg', '2025-10-03 12:00:00', '2026-07-30 12:00:00', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
('prj-water', 'Clean Water for Mtwapa Households', 'Water & Welfare', 'IN_PROGRESS',
 'A borehole and solar pump serving eleven Jamnagar households and their neighbours in Mtwapa, ending the daily walk for water during the dry season.',
 'Mtwapa households currently walk daily for water in the dry season. A solar borehole at the first point ends that walk for eleven households and their neighbours.',
 ARRAY['Drill and commission the borehole and solar pump', 'Build the first water point and storage tank', 'Complete the second water point for neighbouring households']::TEXT[],
 400000, 520000, 'GBP', '/images/project-water.jpg', '2025-09-12 12:00:00', '2026-02-28 12:00:00', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
('prj-education', 'Madrasa Classrooms and School Kit Fund', 'Education', 'IN_PROGRESS',
 'Two new classrooms for the coastal madrasa and a termly kit of books and uniforms for every Jamnagar child who needs one.',
 'Classrooms are full and families carry the cost of kits alone each term. This fund builds the rooms and keeps every Jamnagar child equipped.',
 ARRAY['Build two classrooms at the coastal madrasa', 'Fund termly books, uniforms and exam materials']::TEXT[],
 600000, 720000, 'GBP', '/images/project-education.jpg', '2025-11-05 12:00:00', '2026-06-30 12:00:00', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
('prj-health', 'Coastal Family Health Clinic', 'Health', 'PROPOSED',
 'A proposal for a small clinic offering maternal health checks, vaccinations and a monthly doctor''s visit for the Jammat and neighbouring families.',
 'A small clinic room within the community centre would offer maternal checks, vaccinations and a monthly doctor''s visit for Jamnagar families and neighbours.',
 ARRAY['Agree the clinic room within the community centre', 'Staff a monthly doctor and nurse visit', 'Open maternal checks and vaccinations to the neighbourhood']::TEXT[],
 1200000, 1600000, 'GBP', '/images/project-water.jpg', NULL, NULL, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
('prj-masjid', 'Masjid Restoration - Jamnagar House', 'Mosque & Religious', 'COMPLETED',
 'Restoration of the family masjid: a new roof, restored coral walls, rewiring and a clean water supply for wudu.',
 'The family masjid needed a roof, rewiring and a reliable water supply. The restoration is complete.',
 ARRAY['New roof and restored coral walls', 'Full rewiring', 'Clean water supply for wudu']::TEXT[],
 800000, 800000, 'GBP', '/images/heritage.jpg', '2025-02-15 12:00:00', '2025-10-23 12:00:00', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
ON CONFLICT ("id") DO NOTHING;

INSERT INTO "ProjectBudgetItem" ("id", "projectId", "label", "amountMinor", "sortOrder") VALUES
('pbi-community-1', 'prj-community', 'Survey, drawings and approvals', 150000, 0),
('pbi-community-2', 'prj-community', 'Coral stone and blockwork', 480000, 1),
('pbi-community-3', 'prj-community', 'Roof, joinery and glazing', 380000, 2),
('pbi-community-4', 'prj-community', 'Electrical, water and sanitation', 240000, 3),
('pbi-community-5', 'prj-community', 'Furniture and archive cabinets', 150000, 4),
('pbi-water-1', 'prj-water', 'Survey and drilling', 210000, 0),
('pbi-water-2', 'prj-water', 'Solar pump and panels', 170000, 1),
('pbi-water-3', 'prj-water', 'Tank, piping and water points', 140000, 2),
('pbi-education-1', 'prj-education', 'Classroom construction', 520000, 0),
('pbi-education-2', 'prj-education', 'Termly school kits', 200000, 1),
('pbi-health-1', 'prj-health', 'Clinic room fit-out', 900000, 0),
('pbi-health-2', 'prj-health', 'First-year staffing', 700000, 1),
('pbi-masjid-1', 'prj-masjid', 'Roof and coral walls', 460000, 0),
('pbi-masjid-2', 'prj-masjid', 'Electrical and water', 340000, 1)
ON CONFLICT ("id") DO NOTHING;

INSERT INTO "ProjectUpdate" ("id", "projectId", "kind", "title", "body", "createdAt") VALUES
('pu-community-1', 'prj-community', 'Progress', 'Foundations complete and stone delivered',
 'The foundation strip is finished and the first delivery of coral stone is on site. The committee has approved the revised roof quotation, which came in under budget.',
 '2026-11-18 09:00:00'),
('pu-community-2', 'prj-community', 'Financial update', 'Financial update - phase one',
 'Phase one payments for survey, stone and labour have been settled in full. A full statement is available to the treasurer and can be requested by any member through the committee.',
 '2026-10-27 09:00:00'),
('pu-water-1', 'prj-water', 'Progress', 'Water flowing at the first point',
 'The pump was commissioned this week and the first water point is in use. A further GBP 880 completes the second point and the storage tank.',
 '2026-11-24 09:00:00'),
('pu-education-1', 'prj-education', 'Progress', 'Termly kits distributed',
 'Kits for the new term were handed out at the madrasa on Saturday. Thirty-one children were equipped this term.',
 '2026-11-21 09:00:00'),
('pu-health-1', 'prj-health', 'Consultation', 'Consultation opens with members',
 'The committee is consulting members on the clinic proposal before committing funds. Share your views with the committee or at the next meeting.',
 '2026-11-21 09:00:00'),
('pu-masjid-1', 'prj-masjid', 'Completion', 'Masjid reopened',
 'The restored masjid reopened with Friday prayer. JazakumAllahu Khairan to everyone who contributed.',
 '2025-10-23 09:00:00')
ON CONFLICT ("id") DO NOTHING;

INSERT INTO "Cause" ("id", "name", "description", "active", "sortOrder", "createdAt") VALUES
('cause-welfare', 'Family welfare', 'Direct support for Jamnagar families through illness, bereavement or hardship.', true, 1, CURRENT_TIMESTAMP),
('cause-need', 'Families in need', 'Food parcels, school fees and emergency relief for families in our coastal community.', true, 2, CURRENT_TIMESTAMP),
('cause-development', 'Community development', 'Building and maintaining shared spaces that bring the Jammat together.', true, 3, CURRENT_TIMESTAMP),
('cause-emergency', 'Emergency assistance', 'A standing fund for floods, fires and urgent medical evacuations.', true, 4, CURRENT_TIMESTAMP),
('cause-mosque', 'Mosque and religious initiatives', 'Upkeep of our mosque, Quran teaching and religious gatherings.', true, 5, CURRENT_TIMESTAMP),
('cause-education', 'Education', 'Scholarships, madrasa supplies and school equipment for our children.', true, 6, CURRENT_TIMESTAMP),
('cause-general', 'General charitable fund', 'Allocated by the treasurer where the need is greatest.', true, 7, CURRENT_TIMESTAMP)
ON CONFLICT ("id") DO NOTHING;

INSERT INTO "Event" ("id", "title", "description", "venue", "tag", "startsAt", "endsAt", "allDay", "capacity", "status", "publishedAt", "createdAt", "updatedAt") VALUES
('evt-gathering', 'Year-end family gathering', 'The year-end family lunch and gathering for the whole Jammat. Bring a dish if you can; RSVP so the committee can plan catering.',
 'Mombasa Family Hall, Jamnagar House', 'Family gathering', '2026-12-20 15:30:00', NULL, false, 220, 'PUBLISHED', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
('evt-isra', 'Isra'' and Mi''raj', NULL, 'Jamnagar House Masjid', 'Holy day', '2027-01-06 16:00:00', NULL, false, 120, 'PUBLISHED', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
('evt-meeting', 'Quarterly Jammat meeting', 'The quarterly family meeting: treasurer''s report, project updates and any business raised by members.',
 'Committee room, Mombasa', 'Committee', '2027-01-18 07:00:00', NULL, false, 40, 'PUBLISHED', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
('evt-ramadan', 'First day of Ramadan', 'Community iftar sign-up opens. The committee will share the daily roster here.',
 'Community iftar sign-up opens', 'Religious', '2027-02-08 06:00:00', NULL, true, NULL, 'PUBLISHED', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
ON CONFLICT ("id") DO NOTHING;

