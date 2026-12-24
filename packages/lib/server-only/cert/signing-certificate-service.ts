import crypto, { X509Certificate } from 'node:crypto';
import { prisma } from '@bchatsign/prisma';
import { invalidateSignerCache, type LocalSigningCredentials } from '@bchatsign/signing';
import {
  createLocalSigner,
  createLocalSignerFromBytes,
  hasLocalEnvCertificate,
} from '@bchatsign/signing/transports/local';
import type { P12Signer } from '@libpdf/core';
import { PDF } from '@libpdf/core';
import { type SigningCertificateChainStatus, UserSecurityAuditLogType } from '@prisma/client';
import { NEXT_PRIVATE_SIGNING_TRANSPORT } from '../../constants/app';
import { AppError, AppErrorCode } from '../../errors/app-error';
import type { RequestMetadata } from '../../universal/extract-request-metadata';
import { generateDatabaseId } from '../../universal/id';
import { env } from '../../utils/env';
import { buildSigningCertificateAad, decryptSigningSecret, encryptSigningSecret } from './signing-certificate-crypto';
import {
  getCertificateHealthStatus,
  type SigningCertificateChainStatusValue,
  type SigningCertificateHealthStatus,
  validateSigningCertificate,
} from './validate-signing-certificate';

export type ActiveCertificateSource = 'database_org' | 'database_global' | 'env' | 'external_transport' | 'none';

export type PublicSigningCertificateView = {
  id: string;
  organisationId: string | null;
  source: 'database_org' | 'database_global' | 'env';
  label: string | null;
  fileName: string;
  subject: string;
  issuer: string;
  serialNumber: string;
  fingerprintSha256: string;
  validFrom: Date;
  validTo: Date;
  chainStatus: SigningCertificateChainStatusValue;
  chainLength: number;
  status: SigningCertificateHealthStatus;
  daysUntilExpiry: number;
  activatedAt: Date | null;
  uploadedBy: {
    id: number;
    name: string | null;
    email: string;
  } | null;
};

export type SigningCertificateHistoryItem = {
  id: string;
  label: string | null;
  fileName: string;
  subject: string;
  serialNumber: string;
  fingerprintSha256: string;
  validFrom: Date;
  validTo: Date;
  chainStatus: SigningCertificateChainStatusValue;
  isActive: boolean;
  activatedAt: Date | null;
  deactivatedAt: Date | null;
  uploadedBy: {
    id: number;
    name: string | null;
    email: string;
  } | null;
  deactivatedBy: {
    id: number;
    name: string | null;
    email: string;
  } | null;
};

export const isSigningCertificateUiDisabled = (): boolean => {
  return env('NEXT_PRIVATE_DISABLE_UI_SIGNING_CERTIFICATE') === 'true';
};

export const getSigningCertificateScopeKey = (organisationId: string | null): string => {
  return organisationId ? `org:${organisationId}` : 'global';
};

const decryptCertificateRecord = (record: {
  id: string;
  organisationId: string | null;
  fingerprintSha256: string;
  encryptedP12: Uint8Array | null;
  encryptedPassphrase: Uint8Array | null;
}): { p12: Uint8Array; passphrase: string } => {
  if (!record.encryptedP12 || !record.encryptedPassphrase) {
    throw new AppError(AppErrorCode.NOT_FOUND, {
      message: 'Signing certificate payload is missing.',
    });
  }

  const p12 = decryptSigningSecret({
    ciphertext: record.encryptedP12,
    aad: buildSigningCertificateAad({
      certificateId: record.id,
      organisationId: record.organisationId,
      fingerprintSha256: record.fingerprintSha256,
      field: 'p12',
    }),
  });

  const passphraseBytes = decryptSigningSecret({
    ciphertext: record.encryptedPassphrase,
    aad: buildSigningCertificateAad({
      certificateId: record.id,
      organisationId: record.organisationId,
      fingerprintSha256: record.fingerprintSha256,
      field: 'passphrase',
    }),
  });

  return {
    p12,
    passphrase: Buffer.from(passphraseBytes).toString('utf-8'),
  };
};

const buildLazyCredentialsFromRecord = (record: {
  id: string;
  organisationId: string | null;
  updatedAt: Date;
}): LocalSigningCredentials => {
  const scopeKey = getSigningCertificateScopeKey(record.organisationId);
  const cacheKey = `${record.id}:${record.updatedAt.getTime()}`;

  return {
    scopeKey,
    cacheKey,
    load: async () => {
      const fullRecord = await prisma.signingCertificate.findUnique({
        where: { id: record.id },
        select: {
          id: true,
          organisationId: true,
          fingerprintSha256: true,
          encryptedP12: true,
          encryptedPassphrase: true,
        },
      });

      if (!fullRecord) {
        throw new AppError(AppErrorCode.NOT_FOUND, {
          message: 'Active signing certificate not found.',
        });
      }

      return decryptCertificateRecord(fullRecord);
    },
  };
};

/**
 * Resolves the effective local signing certificate for an envelope or health check.
 * Precedence:
 * 1. Active organisation certificate in DB (when organisationId is provided)
 * 2. Active global certificate in DB
 * 3. Returns `null` so `@bchatsign/signing` falls back to env/file configuration.
 */
export const resolveLocalSigningCredentials = async (
  organisationId?: string | null,
): Promise<LocalSigningCredentials | null> => {
  if (NEXT_PRIVATE_SIGNING_TRANSPORT() !== 'local') {
    return null;
  }

  if (organisationId) {
    const orgCert = await prisma.signingCertificate.findFirst({
      where: {
        organisationId,
        isActive: true,
      },
      select: {
        id: true,
        organisationId: true,
        updatedAt: true,
      },
    });

    if (orgCert) {
      return buildLazyCredentialsFromRecord(orgCert);
    }
  }

  const globalCert = await prisma.signingCertificate.findFirst({
    where: {
      organisationId: null,
      isActive: true,
    },
    select: {
      id: true,
      organisationId: true,
      updatedAt: true,
    },
  });

  if (globalCert) {
    return buildLazyCredentialsFromRecord(globalCert);
  }

  return null;
};

const inspectEnvFallbackCertificate = async (): Promise<PublicSigningCertificateView | null> => {
  if (NEXT_PRIVATE_SIGNING_TRANSPORT() !== 'local' || !hasLocalEnvCertificate()) {
    return null;
  }

  try {
    const signer = await createLocalSigner({ buildChain: false });
    const leafDer = Buffer.from(signer.certificate);
    const leafCert = new X509Certificate(leafDer);
    const validFrom = new Date(leafCert.validFrom);
    const validTo = new Date(leafCert.validTo);
    const { status, daysUntilExpiry } = getCertificateHealthStatus({ validFrom, validTo });
    const chainLength = signer.certificateChain?.length ?? 0;

    return {
      id: 'env',
      organisationId: null,
      source: 'env',
      label: 'Server file / environment fallback',
      fileName: env('NEXT_PRIVATE_SIGNING_LOCAL_FILE_CONTENTS')
        ? 'NEXT_PRIVATE_SIGNING_LOCAL_FILE_CONTENTS'
        : env('NEXT_PRIVATE_SIGNING_LOCAL_FILE_PATH') || '/opt/bchatsign/cert.p12',
      subject: leafCert.subject.replace(/\n/g, ', '),
      issuer: leafCert.issuer.replace(/\n/g, ', '),
      serialNumber: leafCert.serialNumber,
      fingerprintSha256: crypto.createHash('sha256').update(leafDer).digest('hex'),
      validFrom,
      validTo,
      chainStatus: chainLength > 0 ? 'COMPLETE' : 'NOT_PROVIDED',
      chainLength,
      status,
      daysUntilExpiry,
      activatedAt: null,
      uploadedBy: null,
    };
  } catch {
    return null;
  }
};

const mapRecordToPublicView = (
  record: {
    id: string;
    organisationId: string | null;
    label: string | null;
    fileName: string;
    subject: string;
    issuer: string;
    serialNumber: string;
    fingerprintSha256: string;
    validFrom: Date;
    validTo: Date;
    chainStatus: SigningCertificateChainStatus;
    chainLength: number;
    activatedAt: Date | null;
    uploadedByUser: {
      id: number;
      name: string | null;
      email: string;
    } | null;
  },
  source: 'database_org' | 'database_global',
): PublicSigningCertificateView => {
  const { status, daysUntilExpiry } = getCertificateHealthStatus({
    validFrom: record.validFrom,
    validTo: record.validTo,
  });

  return {
    id: record.id,
    organisationId: record.organisationId,
    source,
    label: record.label,
    fileName: record.fileName,
    subject: record.subject,
    issuer: record.issuer,
    serialNumber: record.serialNumber,
    fingerprintSha256: record.fingerprintSha256,
    validFrom: record.validFrom,
    validTo: record.validTo,
    chainStatus: record.chainStatus,
    chainLength: record.chainLength,
    status,
    daysUntilExpiry,
    activatedAt: record.activatedAt,
    uploadedBy: record.uploadedByUser,
  };
};

export const getSigningCertificateOverview = async ({
  organisationId,
}: {
  organisationId: string | null;
}): Promise<{
  transport: string;
  uiManagementEnabled: boolean;
  uiDisabledByEnv: boolean;
  activeSource: ActiveCertificateSource;
  activeCertificate: PublicSigningCertificateView | null;
  inheritedCertificate: PublicSigningCertificateView | null;
  hasFallbackConfigured: boolean;
  history: SigningCertificateHistoryItem[];
}> => {
  const transport = NEXT_PRIVATE_SIGNING_TRANSPORT();
  const uiDisabledByEnv = isSigningCertificateUiDisabled();
  const uiManagementEnabled = transport === 'local' && !uiDisabledByEnv;

  const historyRecords = await prisma.signingCertificate.findMany({
    where: {
      organisationId,
    },
    orderBy: {
      createdAt: 'desc',
    },
    take: 15,
    select: {
      id: true,
      organisationId: true,
      label: true,
      fileName: true,
      subject: true,
      issuer: true,
      serialNumber: true,
      fingerprintSha256: true,
      validFrom: true,
      validTo: true,
      chainStatus: true,
      chainLength: true,
      isActive: true,
      activatedAt: true,
      deactivatedAt: true,
      uploadedByUser: {
        select: { id: true, name: true, email: true },
      },
      deactivatedByUser: {
        select: { id: true, name: true, email: true },
      },
    },
  });

  const activeRecord = historyRecords.find((record) => record.isActive) ?? null;
  const envFallback = transport === 'local' ? await inspectEnvFallbackCertificate() : null;

  let globalDbCert: PublicSigningCertificateView | null = null;

  if (organisationId && transport === 'local') {
    const record = await prisma.signingCertificate.findFirst({
      where: {
        organisationId: null,
        isActive: true,
      },
      select: {
        id: true,
        organisationId: true,
        label: true,
        fileName: true,
        subject: true,
        issuer: true,
        serialNumber: true,
        fingerprintSha256: true,
        validFrom: true,
        validTo: true,
        chainStatus: true,
        chainLength: true,
        activatedAt: true,
        uploadedByUser: {
          select: { id: true, name: true, email: true },
        },
      },
    });

    if (record) {
      globalDbCert = mapRecordToPublicView(record, 'database_global');
    }
  }

  let activeSource: ActiveCertificateSource = 'none';
  let activeCertificate: PublicSigningCertificateView | null = null;
  let inheritedCertificate: PublicSigningCertificateView | null = null;

  if (transport !== 'local') {
    activeSource = 'external_transport';
  } else if (organisationId) {
    inheritedCertificate = globalDbCert ?? envFallback;

    if (activeRecord) {
      activeSource = 'database_org';
      activeCertificate = mapRecordToPublicView(activeRecord, 'database_org');
    } else if (inheritedCertificate) {
      activeSource = inheritedCertificate.source;
    }
  } else if (activeRecord) {
    activeSource = 'database_global';
    activeCertificate = mapRecordToPublicView(activeRecord, 'database_global');
  } else if (envFallback) {
    activeSource = 'env';
    activeCertificate = envFallback;
  }

  const hasFallbackConfigured = organisationId ? Boolean(inheritedCertificate) : hasLocalEnvCertificate();

  return {
    transport,
    uiManagementEnabled,
    uiDisabledByEnv,
    activeSource,
    activeCertificate,
    inheritedCertificate,
    hasFallbackConfigured,
    history: historyRecords.map((record) => ({
      id: record.id,
      label: record.label,
      fileName: record.fileName,
      subject: record.subject,
      serialNumber: record.serialNumber,
      fingerprintSha256: record.fingerprintSha256,
      validFrom: record.validFrom,
      validTo: record.validTo,
      chainStatus: record.chainStatus,
      isActive: record.isActive,
      activatedAt: record.activatedAt,
      deactivatedAt: record.deactivatedAt,
      uploadedBy: record.uploadedByUser,
      deactivatedBy: record.deactivatedByUser,
    })),
  };
};

export const uploadSigningCertificate = async ({
  organisationId,
  userId,
  fileName,
  p12Base64,
  passphrase,
  label,
  requestMetadata,
}: {
  organisationId: string | null;
  userId: number;
  fileName: string;
  p12Base64: string;
  passphrase: string;
  label?: string;
  requestMetadata?: RequestMetadata;
}) => {
  if (NEXT_PRIVATE_SIGNING_TRANSPORT() !== 'local' || isSigningCertificateUiDisabled()) {
    throw new AppError(AppErrorCode.SIGNING_CERTIFICATE_UI_DISABLED, {
      message: 'Signing certificate upload via UI is disabled in this environment.',
      userMessage: 'Uploading signing certificates via the UI is disabled for this instance.',
    });
  }

  const cleanedBase64 = p12Base64.replace(/\s+/g, '');
  const p12Buffer = Buffer.from(cleanedBase64, 'base64');
  const passphraseBuffer = Buffer.from(passphrase, 'utf-8');

  try {
    const validated = await validateSigningCertificate({
      p12Bytes: p12Buffer,
      passphrase,
    });

    const certificateId = generateDatabaseId('signing_cert');

    const encryptedP12 = encryptSigningSecret({
      plaintext: p12Buffer,
      aad: buildSigningCertificateAad({
        certificateId,
        organisationId,
        fingerprintSha256: validated.fingerprintSha256,
        field: 'p12',
      }),
    });

    const encryptedPassphrase = encryptSigningSecret({
      plaintext: passphraseBuffer,
      aad: buildSigningCertificateAad({
        certificateId,
        organisationId,
        fingerprintSha256: validated.fingerprintSha256,
        field: 'passphrase',
      }),
    });

    const now = new Date();
    const safeFileName = fileName.replace(/[/\\]/g, '_').slice(0, 180) || 'certificate.p12';
    const trimmedLabel = label?.trim() ? label.trim().slice(0, 120) : null;

    await prisma.$transaction(async (tx) => {
      await tx.signingCertificate.updateMany({
        where: {
          organisationId,
          isActive: true,
        },
        data: {
          isActive: false,
          deactivatedAt: now,
          deactivatedByUserId: userId,
          encryptedP12: null,
          encryptedPassphrase: null,
        },
      });

      await tx.signingCertificate.create({
        data: {
          id: certificateId,
          organisationId,
          isActive: true,
          activatedAt: now,
          label: trimmedLabel,
          fileName: safeFileName,
          subject: validated.subject,
          issuer: validated.issuer,
          serialNumber: validated.serialNumber,
          fingerprintSha256: validated.fingerprintSha256,
          validFrom: validated.validFrom,
          validTo: validated.validTo,
          chainStatus: validated.chainStatus as SigningCertificateChainStatus,
          chainLength: validated.chainLength,
          encryptedP12,
          encryptedPassphrase,
          encryptionVersion: 1,
          uploadedByUserId: userId,
        },
      });

      await tx.userSecurityAuditLog.create({
        data: {
          userId,
          type: UserSecurityAuditLogType.SIGNING_CERTIFICATE_UPLOADED,
          userAgent: requestMetadata?.userAgent,
          ipAddress: requestMetadata?.ipAddress,
        },
      });
    });

    invalidateSignerCache(getSigningCertificateScopeKey(organisationId));

    return {
      id: certificateId,
      subject: validated.subject,
      issuer: validated.issuer,
      serialNumber: validated.serialNumber,
      fingerprintSha256: validated.fingerprintSha256,
      validFrom: validated.validFrom,
      validTo: validated.validTo,
      chainStatus: validated.chainStatus,
      chainLength: validated.chainLength,
      warnings: validated.warnings,
      testSignDurationMs: validated.testSignDurationMs,
    };
  } finally {
    p12Buffer.fill(0);
    passphraseBuffer.fill(0);
  }
};

export const testActiveSigningCertificate = async ({
  organisationId,
}: {
  organisationId: string | null;
}): Promise<{
  success: boolean;
  source: ActiveCertificateSource;
  subject: string;
  validTo: Date;
  chainStatus: SigningCertificateChainStatusValue;
  chainLength: number;
  durationMs: number;
  warnings: string[];
}> => {
  if (NEXT_PRIVATE_SIGNING_TRANSPORT() !== 'local') {
    throw new AppError(AppErrorCode.SIGNING_CERTIFICATE_UI_DISABLED, {
      message: 'Cannot run local test signing on an external signing transport.',
    });
  }

  const startedAt = Date.now();
  const warnings: string[] = [];
  let source: ActiveCertificateSource = 'none';
  let p12ToTest: Uint8Array | null = null;
  let passphraseToTest = '';

  const targetRecord = await prisma.signingCertificate.findFirst({
    where: {
      organisationId,
      isActive: true,
    },
    select: {
      id: true,
      organisationId: true,
      fingerprintSha256: true,
      encryptedP12: true,
      encryptedPassphrase: true,
    },
  });

  if (targetRecord) {
    source = organisationId ? 'database_org' : 'database_global';
    const decrypted = decryptCertificateRecord(targetRecord);
    p12ToTest = decrypted.p12;
    passphraseToTest = decrypted.passphrase;
  } else if (organisationId) {
    const globalRecord = await prisma.signingCertificate.findFirst({
      where: {
        organisationId: null,
        isActive: true,
      },
      select: {
        id: true,
        organisationId: true,
        fingerprintSha256: true,
        encryptedP12: true,
        encryptedPassphrase: true,
      },
    });

    if (globalRecord) {
      source = 'database_global';
      const decrypted = decryptCertificateRecord(globalRecord);
      p12ToTest = decrypted.p12;
      passphraseToTest = decrypted.passphrase;
    }
  }

  let signer: P12Signer;
  let chainStatus: SigningCertificateChainStatusValue = 'NOT_PROVIDED';

  try {
    if (p12ToTest) {
      try {
        signer = await createLocalSignerFromBytes(p12ToTest, passphraseToTest, { buildChain: true });
      } catch {
        signer = await createLocalSignerFromBytes(p12ToTest, passphraseToTest, { buildChain: false });
        chainStatus = 'INCOMPLETE';
        warnings.push('Unable to complete the certificate chain via AIA.');
      }
    } else if (hasLocalEnvCertificate()) {
      source = 'env';
      try {
        signer = await createLocalSigner({ buildChain: true });
      } catch {
        signer = await createLocalSigner({ buildChain: false });
        chainStatus = 'INCOMPLETE';
        warnings.push('Unable to complete the certificate chain via AIA.');
      }
    } else {
      throw new AppError(AppErrorCode.NOT_FOUND, {
        message: 'No active signing certificate configured.',
        userMessage: 'No active signing certificate is configured.',
      });
    }

    const leafCert = new X509Certificate(Buffer.from(signer.certificate));
    const chainLength = signer.certificateChain?.length ?? 0;

    if (chainStatus !== 'INCOMPLETE') {
      chainStatus = chainLength > 0 ? 'COMPLETE' : 'NOT_PROVIDED';
    }

    const pdf = PDF.create();
    pdf.addPage();

    const { warnings: signWarnings } = await pdf.sign({
      signer,
      reason: 'Certificate diagnostic test',
      subFilter: 'ETSI.CAdES.detached',
    });

    for (const warning of signWarnings ?? []) {
      if (warning.code === 'CHAIN_INCOMPLETE') {
        chainStatus = 'INCOMPLETE';
      }

      warnings.push(warning.message);
    }

    const validTo = new Date(leafCert.validTo);
    const { status, daysUntilExpiry } = getCertificateHealthStatus({
      validFrom: new Date(leafCert.validFrom),
      validTo,
    });

    if (status === 'expired') {
      warnings.push('This certificate has expired!');
    } else if (status === 'expiring_soon') {
      warnings.push(`This certificate expires in ${daysUntilExpiry} day(s).`);
    }

    return {
      success: status !== 'expired' && status !== 'not_yet_valid',
      source,
      subject: leafCert.subject.replace(/\n/g, ', '),
      validTo,
      chainStatus,
      chainLength,
      durationMs: Date.now() - startedAt,
      warnings: Array.from(new Set(warnings)),
    };
  } finally {
    if (p12ToTest) {
      p12ToTest.fill(0);
    }
  }
};

export const deleteActiveSigningCertificate = async ({
  organisationId,
  userId,
  requestMetadata,
}: {
  organisationId: string | null;
  userId: number;
  requestMetadata?: RequestMetadata;
}) => {
  const now = new Date();

  const deletedCount = await prisma.$transaction(async (tx) => {
    const result = await tx.signingCertificate.updateMany({
      where: {
        organisationId,
        isActive: true,
      },
      data: {
        isActive: false,
        deactivatedAt: now,
        deactivatedByUserId: userId,
        encryptedP12: null,
        encryptedPassphrase: null,
      },
    });

    if (result.count > 0) {
      await tx.userSecurityAuditLog.create({
        data: {
          userId,
          type: UserSecurityAuditLogType.SIGNING_CERTIFICATE_REMOVED,
          userAgent: requestMetadata?.userAgent,
          ipAddress: requestMetadata?.ipAddress,
        },
      });
    }

    return result.count;
  });

  if (deletedCount === 0) {
    throw new AppError(AppErrorCode.NOT_FOUND, {
      message: 'No active database signing certificate found to remove.',
    });
  }

  invalidateSignerCache(getSigningCertificateScopeKey(organisationId));
};
