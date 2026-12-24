import crypto, { X509Certificate } from 'node:crypto';
import { createLocalSignerFromBytes } from '@bchatsign/signing/transports/local';
import { PDF } from '@libpdf/core';

import { AppError, AppErrorCode } from '../../errors/app-error';

export const SIGNING_CERTIFICATE_MAX_BYTES = 256 * 1024;
export const SIGNING_CERTIFICATE_EXPIRING_SOON_DAYS = 30;

export type SigningCertificateChainStatusValue = 'COMPLETE' | 'INCOMPLETE' | 'NOT_PROVIDED' | 'UNKNOWN';
export type SigningCertificateHealthStatus = 'valid' | 'expiring_soon' | 'expired' | 'not_yet_valid';

export type ValidatedSigningCertificate = {
  subject: string;
  issuer: string;
  serialNumber: string;
  fingerprintSha256: string;
  validFrom: Date;
  validTo: Date;
  chainStatus: SigningCertificateChainStatusValue;
  chainLength: number;
  warnings: string[];
  testSignDurationMs: number;
};

export const computeCertificateDaysRemaining = (validTo: Date, now: Date = new Date()): number => {
  return Math.ceil((validTo.getTime() - now.getTime()) / (24 * 60 * 60 * 1000));
};

export const getCertificateHealthStatus = ({
  validFrom,
  validTo,
  now = new Date(),
}: {
  validFrom: Date;
  validTo: Date;
  now?: Date;
}): {
  status: SigningCertificateHealthStatus;
  daysUntilExpiry: number;
} => {
  const daysUntilExpiry = computeCertificateDaysRemaining(validTo, now);

  if (validTo.getTime() < now.getTime()) {
    return { status: 'expired', daysUntilExpiry };
  }

  if (validFrom.getTime() > now.getTime()) {
    return { status: 'not_yet_valid', daysUntilExpiry };
  }

  if (daysUntilExpiry <= SIGNING_CERTIFICATE_EXPIRING_SOON_DAYS) {
    return { status: 'expiring_soon', daysUntilExpiry };
  }

  return { status: 'valid', daysUntilExpiry };
};

export const validateSigningCertificate = async ({
  p12Bytes,
  passphrase,
  now = new Date(),
}: {
  p12Bytes: Uint8Array;
  passphrase: string;
  now?: Date;
}): Promise<ValidatedSigningCertificate> => {
  if (p12Bytes.byteLength === 0) {
    throw new AppError(AppErrorCode.INVALID_CERTIFICATE_FORMAT, {
      message: 'Certificate file is empty.',
      userMessage: 'The uploaded certificate file is empty.',
    });
  }

  if (p12Bytes.byteLength > SIGNING_CERTIFICATE_MAX_BYTES) {
    throw new AppError(AppErrorCode.CERTIFICATE_TOO_LARGE, {
      message: `Certificate exceeds ${SIGNING_CERTIFICATE_MAX_BYTES} bytes.`,
      userMessage: 'Certificate file exceeds the maximum allowed size (256 KB).',
    });
  }

  let offlineSigner: Awaited<ReturnType<typeof createLocalSignerFromBytes>>;

  try {
    offlineSigner = await createLocalSignerFromBytes(p12Bytes, passphrase, { buildChain: false });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);

    if (message.includes('Invalid password') || /integrity|mac verify/i.test(message)) {
      throw new AppError(AppErrorCode.INVALID_CERTIFICATE_PASSPHRASE, {
        message: 'Certificate passphrase verification failed.',
        userMessage: 'Incorrect certificate passphrase. Please double-check the password and try again.',
      });
    }

    throw new AppError(AppErrorCode.INVALID_CERTIFICATE_FORMAT, {
      message: 'Failed to parse PKCS#12 certificate.',
      userMessage: 'Unable to read this .p12/.pfx file. Verify the format or re-export it with OpenSSL (AES-256-CBC).',
    });
  }

  // Verify that certificate [0] matches the private key; libpdf signs with [0].
  const leafDer = Buffer.from(offlineSigner.certificate);
  const leafCert = new X509Certificate(leafDer);
  const privateKey: unknown = Reflect.get(offlineSigner, 'privateKey');

  if (privateKey instanceof CryptoKey) {
    const privateKeyDer = Buffer.from(await crypto.webcrypto.subtle.exportKey('pkcs8', privateKey));
    const privateKeyObject = crypto.createPrivateKey({ key: privateKeyDer, format: 'der', type: 'pkcs8' });

    if (!leafCert.checkPrivateKey(privateKeyObject)) {
      throw new AppError(AppErrorCode.CERTIFICATE_KEY_MISMATCH, {
        message: 'Leaf certificate at index 0 does not match the private key.',
        userMessage:
          'The primary certificate in this file does not match its private key (inverted chain order). Re-export the .p12/.pfx with the signing certificate first.',
      });
    }
  }

  const validFrom = new Date(leafCert.validFrom);
  const validTo = new Date(leafCert.validTo);

  if (Number.isNaN(validFrom.getTime()) || Number.isNaN(validTo.getTime())) {
    throw new AppError(AppErrorCode.INVALID_CERTIFICATE_FORMAT, {
      message: 'Certificate validity dates could not be parsed.',
      userMessage: 'Unable to read certificate validity dates.',
    });
  }

  if (validTo.getTime() < now.getTime()) {
    throw new AppError(AppErrorCode.CERTIFICATE_EXPIRED, {
      message: 'Signing certificate has expired.',
      userMessage: 'This certificate has already expired and cannot be uploaded.',
    });
  }

  if (validFrom.getTime() > now.getTime()) {
    throw new AppError(AppErrorCode.CERTIFICATE_NOT_YET_VALID, {
      message: 'Signing certificate is not yet valid.',
      userMessage: 'This certificate is not yet valid. Check the validity start date or server clock.',
    });
  }

  const fingerprintSha256 = crypto.createHash('sha256').update(leafDer).digest('hex');

  const warnings: string[] = [];
  let signerForTest = offlineSigner;
  let chainStatus: SigningCertificateChainStatusValue = 'NOT_PROVIDED';
  let chainLength = offlineSigner.certificateChain?.length ?? 0;

  try {
    const chainSigner = await createLocalSignerFromBytes(p12Bytes, passphrase, { buildChain: true });
    signerForTest = chainSigner;
    chainLength = chainSigner.certificateChain?.length ?? 0;
    chainStatus = chainLength > 0 ? 'COMPLETE' : 'NOT_PROVIDED';
  } catch {
    chainStatus = 'INCOMPLETE';
    warnings.push('Unable to complete the certificate chain via AIA. Ensure intermediate CAs are bundled if needed.');
  }

  const startedAt = Date.now();

  try {
    const pdf = PDF.create();
    pdf.addPage();

    const { warnings: signWarnings } = await pdf.sign({
      signer: signerForTest,
      reason: 'Certificate validation test',
      subFilter: 'ETSI.CAdES.detached',
    });

    for (const warning of signWarnings ?? []) {
      if (warning.code === 'CHAIN_INCOMPLETE') {
        chainStatus = 'INCOMPLETE';
      }

      warnings.push(warning.message);
    }
  } catch {
    throw new AppError(AppErrorCode.INVALID_CERTIFICATE_FORMAT, {
      message: 'Test PDF signing failed for the uploaded certificate.',
      userMessage: 'The certificate opened successfully, but test PDF signing failed.',
    });
  }

  const testSignDurationMs = Date.now() - startedAt;

  const { daysUntilExpiry } = getCertificateHealthStatus({ validFrom, validTo, now });

  if (daysUntilExpiry <= SIGNING_CERTIFICATE_EXPIRING_SOON_DAYS) {
    warnings.push(`This certificate expires in ${daysUntilExpiry} day(s). Plan renewal soon.`);
  }

  return {
    subject: leafCert.subject.replace(/\n/g, ', '),
    issuer: leafCert.issuer.replace(/\n/g, ', '),
    serialNumber: leafCert.serialNumber,
    fingerprintSha256,
    validFrom,
    validTo,
    chainStatus,
    chainLength,
    warnings: Array.from(new Set(warnings)),
    testSignDurationMs,
  };
};
