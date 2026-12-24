import { X509Certificate } from 'node:crypto';
import {
  NEXT_PRIVATE_SIGNING_REASON,
  NEXT_PRIVATE_SIGNING_TRANSPORT,
  NEXT_PRIVATE_USE_LEGACY_SIGNING_SUBFILTER,
  NEXT_PUBLIC_SIGNING_CONTACT_INFO,
  NEXT_PUBLIC_WEBAPP_URL,
} from '@bchatsign/lib/constants/app';
import type { PDF, Signer, SignWarning } from '@libpdf/core';
import { match } from 'ts-pattern';

import { getTimestampAuthority } from './helpers/tsa';
import { createGoogleCloudSigner } from './transports/google-cloud';
import { createLocalSigner } from './transports/local';

export type LocalSigningCredentials = {
  p12?: Uint8Array;
  passphrase?: string;
  load?: () => Promise<{ p12: Uint8Array; passphrase: string }>;
  scopeKey: string;
  cacheKey: string;
};

export type SignOptions = {
  pdf: PDF;
  localCredentials?: LocalSigningCredentials | null;
};

export type SealingCertificateMetadata = {
  subject: string | null;
  issuer: string | null;
  serialNumber: string | null;
  validFrom: Date | null;
  validTo: Date | null;
  signatureStatus: 'SIGNED' | 'SIGNED_WITH_WARNINGS';
  certificateChainStatus: 'COMPLETE' | 'INCOMPLETE' | 'NOT_PROVIDED' | 'UNKNOWN';
};

export type SignPdfResult = {
  bytes: Uint8Array;
  certificateMetadata: SealingCertificateMetadata;
};

type CachedSignerEntry = {
  cacheKey: string;
  signer: Signer;
};

const signerCache = new Map<string, CachedSignerEntry>();

export const invalidateSignerCache = (scopeKey?: string) => {
  if (scopeKey) {
    signerCache.delete(scopeKey);
    return;
  }

  signerCache.clear();
};

const parseCertificateDate = (value: string): Date | null => {
  const timestamp = Date.parse(value);

  if (Number.isNaN(timestamp)) {
    return null;
  }

  return new Date(timestamp);
};

const getCertificateChainStatus = (
  signer: Signer,
  warnings: SignWarning[],
): SealingCertificateMetadata['certificateChainStatus'] => {
  const hasChainWarning = warnings.some((warning) => warning.code === 'CHAIN_INCOMPLETE');

  if (hasChainWarning) {
    return 'INCOMPLETE';
  }

  if (signer.certificateChain && signer.certificateChain.length > 0) {
    return 'COMPLETE';
  }

  return 'NOT_PROVIDED';
};

const getSealingCertificateMetadata = (signer: Signer, warnings: SignWarning[]): SealingCertificateMetadata => {
  const signatureStatus = warnings.length > 0 ? 'SIGNED_WITH_WARNINGS' : 'SIGNED';

  try {
    const certificate = new X509Certificate(Buffer.from(signer.certificate));

    return {
      subject: certificate.subject,
      issuer: certificate.issuer,
      serialNumber: certificate.serialNumber,
      validFrom: parseCertificateDate(certificate.validFrom),
      validTo: parseCertificateDate(certificate.validTo),
      signatureStatus,
      certificateChainStatus: getCertificateChainStatus(signer, warnings),
    };
  } catch {
    return {
      subject: null,
      issuer: null,
      serialNumber: null,
      validFrom: null,
      validTo: null,
      signatureStatus,
      certificateChainStatus: 'UNKNOWN',
    };
  }
};

const getSigner = async (localCredentials?: LocalSigningCredentials | null) => {
  const transport = NEXT_PRIVATE_SIGNING_TRANSPORT();

  if (transport === 'local') {
    const scopeKey = localCredentials?.scopeKey ?? 'global';
    const cacheKey = localCredentials?.cacheKey ?? 'env';
    const cached = signerCache.get(scopeKey);

    if (cached && cached.cacheKey === cacheKey) {
      return cached.signer;
    }

    let resolvedOptions: Parameters<typeof createLocalSigner>[0] | undefined;

    if (localCredentials) {
      if (localCredentials.load) {
        const loaded = await localCredentials.load();
        resolvedOptions = { p12: loaded.p12, passphrase: loaded.passphrase };
      } else if (localCredentials.p12) {
        resolvedOptions = { p12: localCredentials.p12, passphrase: localCredentials.passphrase ?? '' };
      }
    }

    const createdSigner = await createLocalSigner(resolvedOptions);

    signerCache.set(scopeKey, { cacheKey, signer: createdSigner });

    return createdSigner;
  }

  const cached = signerCache.get(transport);

  if (cached) {
    return cached.signer;
  }

  const createdSigner = await match(transport)
    .with('gcloud-hsm', async () => await createGoogleCloudSigner())
    .otherwise(() => {
      throw new Error(`Unsupported signing transport: ${transport}`);
    });

  signerCache.set(transport, { cacheKey: transport, signer: createdSigner });

  return createdSigner;
};

export const signPdf = async ({ pdf, localCredentials }: SignOptions): Promise<SignPdfResult> => {
  const signer = await getSigner(localCredentials);

  const tsa = getTimestampAuthority();

  const { bytes, warnings } = await pdf.sign({
    signer,
    reason: NEXT_PRIVATE_SIGNING_REASON(),
    location: NEXT_PUBLIC_WEBAPP_URL(),
    contactInfo: NEXT_PUBLIC_SIGNING_CONTACT_INFO(),
    subFilter: NEXT_PRIVATE_USE_LEGACY_SIGNING_SUBFILTER() ? 'adbe.pkcs7.detached' : 'ETSI.CAdES.detached',
    timestampAuthority: tsa ?? undefined,
    longTermValidation: !!tsa,
    archivalTimestamp: !!tsa,
    // A B-LTA signature (signer chain + RFC 3161 timestamp token + LTV
    // revocation data) can exceed the 12288-byte default placeholder,
    // depending on the signing certificate chain and the TSA responder.
    // The unused portion is zero-padding, so over-reserving is cheap.
    estimatedSize: tsa ? 32768 : undefined,
  });

  return {
    bytes,
    certificateMetadata: getSealingCertificateMetadata(signer, warnings),
  };
};
