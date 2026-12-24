-- CreateEnum
CREATE TYPE "SigningCertificateChainStatus" AS ENUM ('COMPLETE', 'INCOMPLETE', 'NOT_PROVIDED', 'UNKNOWN');

-- AlterEnum
ALTER TYPE "UserSecurityAuditLogType" ADD VALUE 'SIGNING_CERTIFICATE_UPLOADED';
ALTER TYPE "UserSecurityAuditLogType" ADD VALUE 'SIGNING_CERTIFICATE_REMOVED';

-- CreateTable
CREATE TABLE "SigningCertificate" (
    "id" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "organisationId" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT false,
    "activatedAt" TIMESTAMP(3),
    "deactivatedAt" TIMESTAMP(3),
    "label" TEXT,
    "fileName" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "issuer" TEXT NOT NULL,
    "serialNumber" TEXT NOT NULL,
    "fingerprintSha256" TEXT NOT NULL,
    "validFrom" TIMESTAMP(3) NOT NULL,
    "validTo" TIMESTAMP(3) NOT NULL,
    "chainStatus" "SigningCertificateChainStatus" NOT NULL DEFAULT 'UNKNOWN',
    "chainLength" INTEGER NOT NULL DEFAULT 0,
    "encryptedP12" BYTEA,
    "encryptedPassphrase" BYTEA,
    "encryptionVersion" INTEGER NOT NULL DEFAULT 1,
    "uploadedByUserId" INTEGER,
    "deactivatedByUserId" INTEGER,

    CONSTRAINT "SigningCertificate_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SigningCertificate_organisationId_isActive_idx" ON "SigningCertificate"("organisationId", "isActive");

-- CreateIndex
CREATE INDEX "SigningCertificate_isActive_idx" ON "SigningCertificate"("isActive");

-- CreateIndex
CREATE INDEX "SigningCertificate_createdAt_idx" ON "SigningCertificate"("createdAt");

-- Enforce at most one active global certificate and one active certificate per organisation.
CREATE UNIQUE INDEX "SigningCertificate_single_active_global_idx"
ON "SigningCertificate"("isActive")
WHERE "isActive" = true AND "organisationId" IS NULL;

CREATE UNIQUE INDEX "SigningCertificate_single_active_org_idx"
ON "SigningCertificate"("organisationId")
WHERE "isActive" = true AND "organisationId" IS NOT NULL;

-- AddForeignKey
ALTER TABLE "SigningCertificate" ADD CONSTRAINT "SigningCertificate_organisationId_fkey" FOREIGN KEY ("organisationId") REFERENCES "Organisation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SigningCertificate" ADD CONSTRAINT "SigningCertificate_uploadedByUserId_fkey" FOREIGN KEY ("uploadedByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SigningCertificate" ADD CONSTRAINT "SigningCertificate_deactivatedByUserId_fkey" FOREIGN KEY ("deactivatedByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
