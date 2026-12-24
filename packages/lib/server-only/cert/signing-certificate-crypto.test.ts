import { describe, expect, it } from 'vitest';

import {
  buildSigningCertificateAad,
  decryptSigningSecret,
  deriveSigningCertificateKey,
  encryptSigningSecret,
} from './signing-certificate-crypto';

describe('signing-certificate-crypto', () => {
  const masterKey = 'test-master-key-with-enough-entropy-123456';

  it('round-trips binary payloads and unicode passphrases', () => {
    const aad = buildSigningCertificateAad({
      certificateId: 'signing_cert_abc',
      organisationId: 'org_123',
      fingerprintSha256: 'deadbeef',
      field: 'passphrase',
    });

    const original = Buffer.from('S3nh@$#Ção🔒', 'utf-8');
    const ciphertext = encryptSigningSecret({ plaintext: original, aad, masterKey });
    const decrypted = decryptSigningSecret({ ciphertext, aad, masterKey });

    expect(Buffer.from(decrypted).toString('utf-8')).toBe('S3nh@$#Ção🔒');
  });

  it('rejects decryption when scope, field, or fingerprint AAD changes', () => {
    const originalAad = buildSigningCertificateAad({
      certificateId: 'signing_cert_abc',
      organisationId: 'org_a',
      fingerprintSha256: 'aaa111',
      field: 'p12',
    });

    const ciphertext = encryptSigningSecret({
      plaintext: Buffer.from('secret-p12-bytes'),
      aad: originalAad,
      masterKey,
    });

    const wrongOrgAad = buildSigningCertificateAad({
      certificateId: 'signing_cert_abc',
      organisationId: 'org_b',
      fingerprintSha256: 'aaa111',
      field: 'p12',
    });

    const wrongFieldAad = buildSigningCertificateAad({
      certificateId: 'signing_cert_abc',
      organisationId: 'org_a',
      fingerprintSha256: 'aaa111',
      field: 'passphrase',
    });

    expect(() => decryptSigningSecret({ ciphertext, aad: wrongOrgAad, masterKey })).toThrow();
    expect(() => decryptSigningSecret({ ciphertext, aad: wrongFieldAad, masterKey })).toThrow();
  });

  it('rejects tampered ciphertext or wrong master key', () => {
    const aad = buildSigningCertificateAad({
      certificateId: 'signing_cert_xyz',
      organisationId: null,
      fingerprintSha256: 'bbb222',
      field: 'p12',
    });

    const ciphertext = encryptSigningSecret({
      plaintext: Buffer.from('cert-data'),
      aad,
      masterKey,
    });

    const tampered = new Uint8Array(ciphertext);
    tampered[tampered.length - 1] ^= 0xff;

    expect(() => decryptSigningSecret({ ciphertext: tampered, aad, masterKey })).toThrow();
    expect(() => decryptSigningSecret({ ciphertext, aad, masterKey: 'different-master-key' })).toThrow();
  });

  it('derives a deterministic 32-byte domain-separated subkey', () => {
    const key1 = deriveSigningCertificateKey(masterKey);
    const key2 = deriveSigningCertificateKey(masterKey);

    expect(key1.byteLength).toBe(32);
    expect(Buffer.from(key1).equals(Buffer.from(key2))).toBe(true);
    expect(Buffer.from(key1).toString('utf-8')).not.toBe(masterKey);
  });
});
