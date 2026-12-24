import { hkdfSync } from 'node:crypto';
import { xchacha20poly1305 } from '@noble/ciphers/chacha';
import { utf8ToBytes } from '@noble/ciphers/utils';
import { managedNonce } from '@noble/ciphers/webcrypto';

import { env, requireEnv } from '../../utils/env';

const SIGNING_CERT_HKDF_SALT = 'bchatsign-signing-cert-salt-v1';
const SIGNING_CERT_HKDF_INFO = 'bchatsign:signing-certificate:v1';

export type SigningSecretField = 'p12' | 'passphrase';

export const resolveSigningMasterKey = (): string => {
  const dedicatedKey = env('NEXT_PRIVATE_SIGNING_ENCRYPTION_KEY');

  if (dedicatedKey) {
    return dedicatedKey;
  }

  return requireEnv('NEXT_PRIVATE_ENCRYPTION_KEY');
};

/**
 * Derives a dedicated 32-byte key from the master key using HKDF-SHA256
 * so signing certificate ciphertexts are domain-separated from other app secrets.
 */
export const deriveSigningCertificateKey = (masterKey: string): Uint8Array => {
  return new Uint8Array(hkdfSync('sha256', masterKey, SIGNING_CERT_HKDF_SALT, SIGNING_CERT_HKDF_INFO, 32));
};

export const buildSigningCertificateAad = ({
  certificateId,
  organisationId,
  fingerprintSha256,
  field,
}: {
  certificateId: string;
  organisationId: string | null;
  fingerprintSha256: string;
  field: SigningSecretField;
}): Uint8Array => {
  const scope = organisationId ?? 'global';
  return utf8ToBytes(`${certificateId}:${scope}:${fingerprintSha256}:${field}`);
};

export const encryptSigningSecret = ({
  plaintext,
  aad,
  masterKey,
}: {
  plaintext: Uint8Array;
  aad: Uint8Array;
  masterKey?: string;
}): Uint8Array => {
  const key = deriveSigningCertificateKey(masterKey ?? resolveSigningMasterKey());
  const cipher = managedNonce(xchacha20poly1305)(key, aad);

  return cipher.encrypt(plaintext);
};

export const decryptSigningSecret = ({
  ciphertext,
  aad,
  masterKey,
}: {
  ciphertext: Uint8Array;
  aad: Uint8Array;
  masterKey?: string;
}): Uint8Array => {
  const key = deriveSigningCertificateKey(masterKey ?? resolveSigningMasterKey());
  const cipher = managedNonce(xchacha20poly1305)(key, aad);

  return cipher.decrypt(ciphertext);
};
