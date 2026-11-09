-- CreateTable
CREATE TABLE "DonorProfile" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "personId" TEXT NOT NULL,
    "donorCode" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'active',
    "isAnonymousPublic" BOOLEAN NOT NULL DEFAULT false,
    "communicationPrefsJson" TEXT NOT NULL DEFAULT '{}',
    "givingNotes" TEXT,
    "createdById" TEXT,
    "deletedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "DonorProfile_personId_fkey" FOREIGN KEY ("personId") REFERENCES "Person" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "DonorSegment" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "nameFa" TEXT NOT NULL,
    "description" TEXT,
    "createdById" TEXT,
    "deletedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "DonorSegmentMember" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "segmentId" TEXT NOT NULL,
    "donorProfileId" TEXT NOT NULL,
    "addedById" TEXT,
    "addedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "DonorSegmentMember_segmentId_fkey" FOREIGN KEY ("segmentId") REFERENCES "DonorSegment" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "DonorSegmentMember_donorProfileId_fkey" FOREIGN KEY ("donorProfileId") REFERENCES "DonorProfile" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "CorporateSponsor" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "sponsorCode" TEXT NOT NULL,
    "nameFa" TEXT NOT NULL,
    "nameEn" TEXT,
    "legalType" TEXT,
    "registrationNo" TEXT,
    "economicCode" TEXT,
    "legalNationalId" TEXT,
    "website" TEXT,
    "phone" TEXT,
    "email" TEXT,
    "address" TEXT,
    "status" TEXT NOT NULL DEFAULT 'active',
    "notes" TEXT,
    "createdById" TEXT,
    "deletedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "SponsorRepresentative" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "sponsorId" TEXT NOT NULL,
    "personId" TEXT NOT NULL,
    "userId" TEXT,
    "titleFa" TEXT,
    "isPrimary" BOOLEAN NOT NULL DEFAULT false,
    "status" TEXT NOT NULL DEFAULT 'active',
    "invitedAt" DATETIME,
    "revokedAt" DATETIME,
    "revokedById" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "SponsorRepresentative_sponsorId_fkey" FOREIGN KEY ("sponsorId") REFERENCES "CorporateSponsor" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "SponsorRepresentative_personId_fkey" FOREIGN KEY ("personId") REFERENCES "Person" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "SponsorContract" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "contractNo" TEXT NOT NULL,
    "sponsorId" TEXT NOT NULL,
    "titleFa" TEXT NOT NULL,
    "description" TEXT,
    "totalCommittedToman" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "signedAt" DATETIME,
    "startsOn" DATETIME,
    "endsOn" DATETIME,
    "createdById" TEXT,
    "approvedById" TEXT,
    "approvedAt" DATETIME,
    "terminatedReason" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "SponsorContract_sponsorId_fkey" FOREIGN KEY ("sponsorId") REFERENCES "CorporateSponsor" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "SponsorContractCase" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "contractId" TEXT NOT NULL,
    "caseId" TEXT NOT NULL,
    "addedById" TEXT,
    "addedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "SponsorContractCase_contractId_fkey" FOREIGN KEY ("contractId") REFERENCES "SponsorContract" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "SponsorInstallment" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "contractId" TEXT NOT NULL,
    "seq" INTEGER NOT NULL,
    "dueOn" DATETIME NOT NULL,
    "amountToman" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "paidAt" DATETIME,
    "donationId" TEXT,
    "note" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "SponsorInstallment_contractId_fkey" FOREIGN KEY ("contractId") REFERENCES "SponsorContract" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "SponsorDocument" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "sponsorId" TEXT NOT NULL,
    "contractId" TEXT,
    "kind" TEXT NOT NULL,
    "storagePath" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "checksum" TEXT NOT NULL,
    "uploadedById" TEXT,
    "deletedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "SponsorDocument_sponsorId_fkey" FOREIGN KEY ("sponsorId") REFERENCES "CorporateSponsor" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "SponsorDocument_contractId_fkey" FOREIGN KEY ("contractId") REFERENCES "SponsorContract" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Campaign" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "campaignNo" TEXT NOT NULL,
    "titleFa" TEXT NOT NULL,
    "descriptionFa" TEXT NOT NULL,
    "coverImagePath" TEXT,
    "goalAmountToman" INTEGER NOT NULL,
    "startAt" DATETIME NOT NULL,
    "endAt" DATETIME NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "visibility" TEXT NOT NULL DEFAULT 'public',
    "targetAudience" TEXT,
    "donationOptionsJson" TEXT,
    "termsFa" TEXT,
    "ownerUserId" TEXT NOT NULL,
    "submittedAt" DATETIME,
    "approvalNote" TEXT,
    "approvedByUserId" TEXT,
    "approvedAt" DATETIME,
    "publishedAt" DATETIME,
    "completedAt" DATETIME,
    "createdById" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "deletedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "CampaignCase" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "campaignId" TEXT NOT NULL,
    "caseId" TEXT NOT NULL,
    "addedById" TEXT,
    "addedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "CampaignCase_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Donation" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "donationNo" TEXT NOT NULL,
    "donorProfileId" TEXT,
    "sponsorId" TEXT,
    "userId" TEXT,
    "type" TEXT NOT NULL,
    "restriction" TEXT NOT NULL DEFAULT 'unrestricted',
    "caseId" TEXT,
    "campaignId" TEXT,
    "programId" TEXT,
    "recurringPlanId" TEXT,
    "isMonetary" BOOLEAN NOT NULL DEFAULT true,
    "amountToman" INTEGER NOT NULL DEFAULT 0,
    "inKindDescription" TEXT,
    "inKindValueToman" INTEGER,
    "channel" TEXT NOT NULL,
    "isAnonymous" BOOLEAN NOT NULL DEFAULT false,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "gatewayName" TEXT,
    "donorNameSnapshot" TEXT,
    "donorPhoneSnapshot" TEXT,
    "note" TEXT,
    "metadataJson" TEXT,
    "donatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "verifiedAt" DATETIME,
    "verifiedById" TEXT,
    "refundedToman" INTEGER NOT NULL DEFAULT 0,
    "createdById" TEXT,
    "deletedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Donation_donorProfileId_fkey" FOREIGN KEY ("donorProfileId") REFERENCES "DonorProfile" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Donation_sponsorId_fkey" FOREIGN KEY ("sponsorId") REFERENCES "CorporateSponsor" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Donation_recurringPlanId_fkey" FOREIGN KEY ("recurringPlanId") REFERENCES "RecurringDonationPlan" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Donation_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "PaymentTransaction" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "donationId" TEXT NOT NULL,
    "gateway" TEXT NOT NULL DEFAULT 'nec_sandbox',
    "authority" TEXT NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "amountToman" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'initiated',
    "referenceNo" TEXT,
    "failureReason" TEXT,
    "callbackPayloadJson" TEXT,
    "initiatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" DATETIME NOT NULL,
    "completedAt" DATETIME,
    "verifiedAt" DATETIME,
    CONSTRAINT "PaymentTransaction_donationId_fkey" FOREIGN KEY ("donationId") REFERENCES "Donation" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Refund" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "donationId" TEXT NOT NULL,
    "amountToman" INTEGER NOT NULL,
    "reason" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'proposed',
    "proposedById" TEXT NOT NULL,
    "proposedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "approvedById" TEXT,
    "approvedAt" DATETIME,
    "rejectedReason" TEXT,
    "processedAt" DATETIME,
    "gatewayReference" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Refund_donationId_fkey" FOREIGN KEY ("donationId") REFERENCES "Donation" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "DonationReceipt" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "receiptNo" TEXT NOT NULL,
    "donationId" TEXT NOT NULL,
    "amountToman" INTEGER NOT NULL,
    "donorLabelFa" TEXT NOT NULL,
    "issuedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "issuedById" TEXT,
    CONSTRAINT "DonationReceipt_donationId_fkey" FOREIGN KEY ("donationId") REFERENCES "Donation" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "DonationAllocation" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "donationId" TEXT NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'allocation',
    "targetType" TEXT NOT NULL,
    "caseId" TEXT,
    "campaignId" TEXT,
    "programId" TEXT,
    "amountToman" INTEGER NOT NULL,
    "note" TEXT,
    "createdById" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "DonationAllocation_donationId_fkey" FOREIGN KEY ("donationId") REFERENCES "Donation" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "DonationAllocation_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "RecurringDonationPlan" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "planNo" TEXT NOT NULL,
    "donorProfileId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "amountToman" INTEGER NOT NULL,
    "frequency" TEXT NOT NULL,
    "dayOfMonth" INTEGER,
    "dayOfWeek" INTEGER,
    "restriction" TEXT NOT NULL DEFAULT 'unrestricted',
    "caseId" TEXT,
    "campaignId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'active',
    "startOn" DATETIME NOT NULL,
    "endOn" DATETIME,
    "nextChargeAt" DATETIME,
    "lastChargeAt" DATETIME,
    "failureCount" INTEGER NOT NULL DEFAULT 0,
    "providerRef" TEXT,
    "sandboxNextOutcome" TEXT,
    "cancelReason" TEXT,
    "cancelledAt" DATETIME,
    "createdById" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "RecurringDonationPlan_donorProfileId_fkey" FOREIGN KEY ("donorProfileId") REFERENCES "DonorProfile" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "OutboundMessage" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "channel" TEXT NOT NULL,
    "recipient" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "subjectFa" TEXT,
    "bodyFa" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'queued',
    "error" TEXT,
    "sentAt" DATETIME,
    "userId" TEXT,
    "relatedType" TEXT,
    "relatedId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "DonorNotificationPreference" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "prefsJson" TEXT NOT NULL,
    "updatedAt" DATETIME NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "ReconciliationBatch" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "batchNo" TEXT NOT NULL,
    "gateway" TEXT NOT NULL DEFAULT 'nec_sandbox',
    "periodStart" DATETIME NOT NULL,
    "periodEnd" DATETIME NOT NULL,
    "transactionCount" INTEGER NOT NULL,
    "verifiedCount" INTEGER NOT NULL,
    "failedCount" INTEGER NOT NULL,
    "orphanCount" INTEGER NOT NULL,
    "verifiedAmountToman" INTEGER NOT NULL,
    "initiatedAmountToman" INTEGER NOT NULL,
    "mismatchesJson" TEXT,
    "status" TEXT NOT NULL DEFAULT 'closed',
    "note" TEXT,
    "runById" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateIndex
CREATE UNIQUE INDEX "DonorProfile_personId_key" ON "DonorProfile"("personId");

-- CreateIndex
CREATE UNIQUE INDEX "DonorProfile_donorCode_key" ON "DonorProfile"("donorCode");

-- CreateIndex
CREATE INDEX "DonorProfile_status_idx" ON "DonorProfile"("status");

-- CreateIndex
CREATE UNIQUE INDEX "DonorSegment_nameFa_key" ON "DonorSegment"("nameFa");

-- CreateIndex
CREATE INDEX "DonorSegmentMember_donorProfileId_idx" ON "DonorSegmentMember"("donorProfileId");

-- CreateIndex
CREATE UNIQUE INDEX "DonorSegmentMember_segmentId_donorProfileId_key" ON "DonorSegmentMember"("segmentId", "donorProfileId");

-- CreateIndex
CREATE UNIQUE INDEX "CorporateSponsor_sponsorCode_key" ON "CorporateSponsor"("sponsorCode");

-- CreateIndex
CREATE INDEX "CorporateSponsor_status_idx" ON "CorporateSponsor"("status");

-- CreateIndex
CREATE UNIQUE INDEX "SponsorRepresentative_userId_key" ON "SponsorRepresentative"("userId");

-- CreateIndex
CREATE INDEX "SponsorRepresentative_userId_idx" ON "SponsorRepresentative"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "SponsorRepresentative_sponsorId_personId_key" ON "SponsorRepresentative"("sponsorId", "personId");

-- CreateIndex
CREATE UNIQUE INDEX "SponsorContract_contractNo_key" ON "SponsorContract"("contractNo");

-- CreateIndex
CREATE INDEX "SponsorContract_sponsorId_status_idx" ON "SponsorContract"("sponsorId", "status");

-- CreateIndex
CREATE INDEX "SponsorContractCase_caseId_idx" ON "SponsorContractCase"("caseId");

-- CreateIndex
CREATE UNIQUE INDEX "SponsorContractCase_contractId_caseId_key" ON "SponsorContractCase"("contractId", "caseId");

-- CreateIndex
CREATE INDEX "SponsorInstallment_status_dueOn_idx" ON "SponsorInstallment"("status", "dueOn");

-- CreateIndex
CREATE UNIQUE INDEX "SponsorInstallment_contractId_seq_key" ON "SponsorInstallment"("contractId", "seq");

-- CreateIndex
CREATE INDEX "SponsorDocument_sponsorId_idx" ON "SponsorDocument"("sponsorId");

-- CreateIndex
CREATE INDEX "SponsorDocument_contractId_idx" ON "SponsorDocument"("contractId");

-- CreateIndex
CREATE UNIQUE INDEX "Campaign_campaignNo_key" ON "Campaign"("campaignNo");

-- CreateIndex
CREATE INDEX "Campaign_status_startAt_endAt_idx" ON "Campaign"("status", "startAt", "endAt");

-- CreateIndex
CREATE INDEX "Campaign_visibility_status_idx" ON "Campaign"("visibility", "status");

-- CreateIndex
CREATE INDEX "CampaignCase_caseId_idx" ON "CampaignCase"("caseId");

-- CreateIndex
CREATE UNIQUE INDEX "CampaignCase_campaignId_caseId_key" ON "CampaignCase"("campaignId", "caseId");

-- CreateIndex
CREATE UNIQUE INDEX "Donation_donationNo_key" ON "Donation"("donationNo");

-- CreateIndex
CREATE INDEX "Donation_status_donatedAt_idx" ON "Donation"("status", "donatedAt");

-- CreateIndex
CREATE INDEX "Donation_donorProfileId_donatedAt_idx" ON "Donation"("donorProfileId", "donatedAt");

-- CreateIndex
CREATE INDEX "Donation_campaignId_idx" ON "Donation"("campaignId");

-- CreateIndex
CREATE INDEX "Donation_caseId_idx" ON "Donation"("caseId");

-- CreateIndex
CREATE INDEX "Donation_sponsorId_idx" ON "Donation"("sponsorId");

-- CreateIndex
CREATE INDEX "Donation_type_channel_idx" ON "Donation"("type", "channel");

-- CreateIndex
CREATE UNIQUE INDEX "PaymentTransaction_authority_key" ON "PaymentTransaction"("authority");

-- CreateIndex
CREATE UNIQUE INDEX "PaymentTransaction_idempotencyKey_key" ON "PaymentTransaction"("idempotencyKey");

-- CreateIndex
CREATE INDEX "PaymentTransaction_donationId_idx" ON "PaymentTransaction"("donationId");

-- CreateIndex
CREATE INDEX "PaymentTransaction_status_initiatedAt_idx" ON "PaymentTransaction"("status", "initiatedAt");

-- CreateIndex
CREATE INDEX "Refund_donationId_status_idx" ON "Refund"("donationId", "status");

-- CreateIndex
CREATE INDEX "Refund_status_idx" ON "Refund"("status");

-- CreateIndex
CREATE UNIQUE INDEX "DonationReceipt_receiptNo_key" ON "DonationReceipt"("receiptNo");

-- CreateIndex
CREATE UNIQUE INDEX "DonationReceipt_donationId_key" ON "DonationReceipt"("donationId");

-- CreateIndex
CREATE INDEX "DonationReceipt_issuedAt_idx" ON "DonationReceipt"("issuedAt");

-- CreateIndex
CREATE INDEX "DonationAllocation_donationId_idx" ON "DonationAllocation"("donationId");

-- CreateIndex
CREATE INDEX "DonationAllocation_targetType_caseId_idx" ON "DonationAllocation"("targetType", "caseId");

-- CreateIndex
CREATE INDEX "DonationAllocation_campaignId_idx" ON "DonationAllocation"("campaignId");

-- CreateIndex
CREATE UNIQUE INDEX "RecurringDonationPlan_planNo_key" ON "RecurringDonationPlan"("planNo");

-- CreateIndex
CREATE INDEX "RecurringDonationPlan_status_nextChargeAt_idx" ON "RecurringDonationPlan"("status", "nextChargeAt");

-- CreateIndex
CREATE INDEX "RecurringDonationPlan_userId_idx" ON "RecurringDonationPlan"("userId");

-- CreateIndex
CREATE INDEX "OutboundMessage_kind_createdAt_idx" ON "OutboundMessage"("kind", "createdAt");

-- CreateIndex
CREATE INDEX "OutboundMessage_userId_idx" ON "OutboundMessage"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "DonorNotificationPreference_userId_key" ON "DonorNotificationPreference"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "ReconciliationBatch_batchNo_key" ON "ReconciliationBatch"("batchNo");

-- CreateIndex
CREATE INDEX "ReconciliationBatch_gateway_periodStart_idx" ON "ReconciliationBatch"("gateway", "periodStart");
