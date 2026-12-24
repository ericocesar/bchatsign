import { X509Certificate } from 'node:crypto';

import { createLocalSigner } from '@bchatsign/signing/transports/local';

import { NEXT_PRIVATE_SIGNING_TRANSPORT } from '../../constants/app';
import { resolveLocalSigningCredentials } from './signing-certificate-service';

/**
 * Whether the active local P12 (database global cert or env/file fallback) opens
 * with the configured passphrase and is in date.
 * Skips AIA so this stays offline. gcloud-hsm and csc always report available.
 */
export const getCertificateStatus = async () => {
  const transport = NEXT_PRIVATE_SIGNING_TRANSPORT();

  // Cannot inspect a remote HSM or CSC provider from this process.
  if (transport === 'gcloud-hsm' || transport === 'csc') {
    return { isAvailable: true };
  }

  // Anything else (typo, leftover `http`) would throw at seal time.
  if (transport !== 'local') {
    return { isAvailable: false };
  }

  try {
    const dbCredentials = await resolveLocalSigningCredentials(null);
    const loaded = dbCredentials?.load ? await dbCredentials.load() : undefined;

    try {
      const signer = await createLocalSigner({
        buildChain: false,
        ...(loaded ? { p12: loaded.p12, passphrase: loaded.passphrase } : {}),
      });

      const certificate = new X509Certificate(Buffer.from(signer.certificate));

      const now = new Date();

      const isWithinValidityPeriod = new Date(certificate.validFrom) <= now && now <= new Date(certificate.validTo);

      return { isAvailable: isWithinValidityPeriod };
    } finally {
      if (loaded) {
        loaded.p12.fill(0);
      }
    }
  } catch {
    return { isAvailable: false };
  }
};
