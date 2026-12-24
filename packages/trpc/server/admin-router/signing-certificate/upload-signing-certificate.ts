import { uploadSigningCertificate } from '@bchatsign/lib/server-only/cert/signing-certificate-service';
import { assertRateLimit } from '@bchatsign/lib/server-only/rate-limit/rate-limit-middleware';
import { signingCertificateRateLimit } from '@bchatsign/lib/server-only/rate-limit/rate-limits';

import {
  ZUploadSigningCertificatePayloadSchema,
  ZUploadSigningCertificateResponseSchema,
} from '../../signing-certificate.types';
import { adminProcedure } from '../../trpc';

export const uploadAdminSigningCertificateRoute = adminProcedure
  .input(ZUploadSigningCertificatePayloadSchema)
  .output(ZUploadSigningCertificateResponseSchema)
  .mutation(async ({ ctx, input }) => {
    const { fileName, p12Base64, passphrase, label } = input;

    const rateLimitResult = await signingCertificateRateLimit.check({
      ip: ctx.metadata.requestMetadata.ipAddress || 'unknown',
      identifier: `admin:${ctx.user.id}`,
    });
    assertRateLimit(rateLimitResult);

    ctx.logger.info({
      event: 'admin.signing_certificate.upload',
      fileName,
      userId: ctx.user.id,
    });

    return await uploadSigningCertificate({
      organisationId: null,
      userId: ctx.user.id,
      fileName,
      p12Base64,
      passphrase,
      label,
      requestMetadata: ctx.metadata.requestMetadata,
    });
  });
