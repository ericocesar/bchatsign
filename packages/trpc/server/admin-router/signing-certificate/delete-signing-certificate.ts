import { deleteActiveSigningCertificate } from '@bchatsign/lib/server-only/cert/signing-certificate-service';
import { assertRateLimit } from '@bchatsign/lib/server-only/rate-limit/rate-limit-middleware';
import { signingCertificateRateLimit } from '@bchatsign/lib/server-only/rate-limit/rate-limits';

import {
  ZDeleteSigningCertificatePayloadSchema,
  ZDeleteSigningCertificateResponseSchema,
} from '../../signing-certificate.types';
import { adminProcedure } from '../../trpc';

export const deleteAdminSigningCertificateRoute = adminProcedure
  .input(ZDeleteSigningCertificatePayloadSchema)
  .output(ZDeleteSigningCertificateResponseSchema)
  .mutation(async ({ ctx }) => {
    const rateLimitResult = await signingCertificateRateLimit.check({
      ip: ctx.metadata.requestMetadata.ipAddress || 'unknown',
      identifier: `admin:${ctx.user.id}`,
    });
    assertRateLimit(rateLimitResult);

    ctx.logger.info({
      event: 'admin.signing_certificate.delete',
      userId: ctx.user.id,
    });

    await deleteActiveSigningCertificate({
      organisationId: null,
      userId: ctx.user.id,
      requestMetadata: ctx.metadata.requestMetadata,
    });
  });
