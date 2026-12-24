import { testActiveSigningCertificate } from '@bchatsign/lib/server-only/cert/signing-certificate-service';
import { assertRateLimit } from '@bchatsign/lib/server-only/rate-limit/rate-limit-middleware';
import { signingCertificateRateLimit } from '@bchatsign/lib/server-only/rate-limit/rate-limits';

import { ZTestSigningCertificateResponseSchema } from '../../signing-certificate.types';
import { adminProcedure } from '../../trpc';

export const testAdminSigningCertificateRoute = adminProcedure
  .output(ZTestSigningCertificateResponseSchema)
  .mutation(async ({ ctx }) => {
    const rateLimitResult = await signingCertificateRateLimit.check({
      ip: ctx.metadata.requestMetadata.ipAddress || 'unknown',
      identifier: `admin:${ctx.user.id}`,
    });
    assertRateLimit(rateLimitResult);

    return await testActiveSigningCertificate({
      organisationId: null,
    });
  });
