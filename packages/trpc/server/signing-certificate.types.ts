import { z } from 'zod';

export const ZSigningCertificateChainStatusSchema = z.enum(['COMPLETE', 'INCOMPLETE', 'NOT_PROVIDED', 'UNKNOWN']);

export const ZSigningCertificateHealthStatusSchema = z.enum(['valid', 'expiring_soon', 'expired', 'not_yet_valid']);

export const ZSigningCertificateSourceSchema = z.enum([
  'database_org',
  'database_global',
  'env',
  'external_transport',
  'none',
]);

export const ZSigningCertificateUserSummarySchema = z.object({
  id: z.number(),
  name: z.string().nullable(),
  email: z.string(),
});

export const ZPublicSigningCertificateViewSchema = z.object({
  id: z.string(),
  organisationId: z.string().nullable(),
  source: z.enum(['database_org', 'database_global', 'env']),
  label: z.string().nullable(),
  fileName: z.string(),
  subject: z.string(),
  issuer: z.string(),
  serialNumber: z.string(),
  fingerprintSha256: z.string(),
  validFrom: z.date(),
  validTo: z.date(),
  chainStatus: ZSigningCertificateChainStatusSchema,
  chainLength: z.number(),
  status: ZSigningCertificateHealthStatusSchema,
  daysUntilExpiry: z.number(),
  activatedAt: z.date().nullable(),
  uploadedBy: ZSigningCertificateUserSummarySchema.nullable(),
});

export const ZSigningCertificateHistoryItemSchema = z.object({
  id: z.string(),
  label: z.string().nullable(),
  fileName: z.string(),
  subject: z.string(),
  serialNumber: z.string(),
  fingerprintSha256: z.string(),
  validFrom: z.date(),
  validTo: z.date(),
  chainStatus: ZSigningCertificateChainStatusSchema,
  isActive: z.boolean(),
  activatedAt: z.date().nullable(),
  deactivatedAt: z.date().nullable(),
  uploadedBy: ZSigningCertificateUserSummarySchema.nullable(),
  deactivatedBy: ZSigningCertificateUserSummarySchema.nullable(),
});

export const ZSigningCertificateOverviewResponseSchema = z.object({
  transport: z.string(),
  uiManagementEnabled: z.boolean(),
  uiDisabledByEnv: z.boolean(),
  activeSource: ZSigningCertificateSourceSchema,
  activeCertificate: ZPublicSigningCertificateViewSchema.nullable(),
  inheritedCertificate: ZPublicSigningCertificateViewSchema.nullable(),
  hasFallbackConfigured: z.boolean(),
  history: z.array(ZSigningCertificateHistoryItemSchema),
});

export const ZUploadSigningCertificatePayloadSchema = z.object({
  fileName: z.string().min(1).max(180),
  p12Base64: z.string().min(1).max(500_000),
  passphrase: z.string().max(512),
  label: z.string().max(120).optional(),
  confirm: z.literal(true),
});

export const ZUploadSigningCertificateResponseSchema = z.object({
  id: z.string(),
  subject: z.string(),
  issuer: z.string(),
  serialNumber: z.string(),
  fingerprintSha256: z.string(),
  validFrom: z.date(),
  validTo: z.date(),
  chainStatus: ZSigningCertificateChainStatusSchema,
  chainLength: z.number(),
  warnings: z.array(z.string()),
  testSignDurationMs: z.number(),
});

export const ZTestSigningCertificateResponseSchema = z.object({
  success: z.boolean(),
  source: ZSigningCertificateSourceSchema,
  subject: z.string(),
  validTo: z.date(),
  chainStatus: ZSigningCertificateChainStatusSchema,
  chainLength: z.number(),
  durationMs: z.number(),
  warnings: z.array(z.string()),
});

export const ZDeleteSigningCertificatePayloadSchema = z.object({
  confirm: z.literal(true),
});

export const ZDeleteSigningCertificateResponseSchema = z.void();

export type TSigningCertificateOverviewResponse = z.infer<typeof ZSigningCertificateOverviewResponseSchema>;
export type TPublicSigningCertificateView = z.infer<typeof ZPublicSigningCertificateViewSchema>;
export type TSigningCertificateHistoryItem = z.infer<typeof ZSigningCertificateHistoryItemSchema>;
export type TUploadSigningCertificateResponse = z.infer<typeof ZUploadSigningCertificateResponseSchema>;
export type TTestSigningCertificateResponse = z.infer<typeof ZTestSigningCertificateResponseSchema>;
