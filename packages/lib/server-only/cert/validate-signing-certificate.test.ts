import { describe, expect, it } from 'vitest';

import { computeCertificateDaysRemaining, getCertificateHealthStatus } from './validate-signing-certificate';

describe('validate-signing-certificate health helpers', () => {
  const now = new Date('2026-06-01T12:00:00Z');

  it('reports valid when certificate has more than 30 days left', () => {
    const validFrom = new Date('2026-01-01T00:00:00Z');
    const validTo = new Date('2027-01-01T00:00:00Z');

    const result = getCertificateHealthStatus({ validFrom, validTo, now });

    expect(result.status).toBe('valid');
    expect(result.daysUntilExpiry).toBe(computeCertificateDaysRemaining(validTo, now));
    expect(result.daysUntilExpiry).toBeGreaterThan(30);
  });

  it('reports expiring_soon within 30 days of expiration', () => {
    const validFrom = new Date('2025-06-15T00:00:00Z');
    const validTo = new Date('2026-06-15T12:00:00Z');

    const result = getCertificateHealthStatus({ validFrom, validTo, now });

    expect(result.status).toBe('expiring_soon');
    expect(result.daysUntilExpiry).toBe(14);
  });

  it('reports expired when validTo is in the past', () => {
    const validFrom = new Date('2025-01-01T00:00:00Z');
    const validTo = new Date('2026-05-31T23:59:59Z');

    const result = getCertificateHealthStatus({ validFrom, validTo, now });

    expect(result.status).toBe('expired');
    expect(result.daysUntilExpiry).toBeLessThanOrEqual(0);
  });

  it('reports not_yet_valid when validFrom is in the future', () => {
    const validFrom = new Date('2026-06-10T00:00:00Z');
    const validTo = new Date('2027-06-10T00:00:00Z');

    const result = getCertificateHealthStatus({ validFrom, validTo, now });

    expect(result.status).toBe('not_yet_valid');
  });
});
