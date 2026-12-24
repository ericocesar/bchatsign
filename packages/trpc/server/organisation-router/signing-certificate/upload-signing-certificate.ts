import { ORGANISATION_MEMBER_ROLE_PERMISSIONS_MAP } from '@bchatsign/lib/constants/organisations';
import { AppError, AppErrorCode } from '@bchatsign/lib/errors/app-error';
import { uploadSigningCertificate } from '@bchatsign/lib/server-only/cert/signing-certificate-service';
import { assertRateLimit } from '@bchatsign/lib/server-only/rate-limit/rate-limit-middleware';
import { signingCertificateRateLimit } from '@bchatsign/lib/server-only/rate-limit/rate-limits';
import { buildOrganisationWhereQuery } from '@bchatsign/lib/utils/organisations';
import { prisma } from '@bchatsign/prisma';
import { z } from 'zod';

import {
  ZUploadSigningCertificatePayloadSchema,
  ZUploadSigningCertificateResponseSchema,
} from '../../signing-certificate.types';
import { authenticatedProcedure } from '../../trpc';

export const ZUploadOrganisationSigningCertificateRequestSchema = z.object({
  organisationId: z.string(),
  data: ZUploadSigningCertificatePayloadSchema,
});

export const uploadOrganisationSigningCertificateRoute = authenticatedProcedure
  .input(ZUploadOrganisationSigningCertificateRequestSchema)
  .output(ZUploadSigningCertificateResponseSchema)
  .mutation(async ({ ctx, input }) => {
    const { organisationId, data } = input;
    const { fileName, p12Base64, passphrase, label } = data;

    const rateLimitResult = await signingCertificateRateLimit.check({
      ip: ctx.metadata.requestMetadata.ipAddress || 'unknown',
      identifier: `org:${organisationId}:user:${ctx.user.id}`,
    });
    assertRateLimit(rateLimitResult);

    const organisation = await prisma.organisation.findFirst({
      where: buildOrganisationWhereQuery({
        organisationId,
        userId: ctx.user.id,
        roles: ORGANISATION_MEMBER_ROLE_PERMISSIONS_MAP.MANAGE_SIGNING_CERTIFICATE,
      }),
      select: { id: true },
    });

    if (!organisation) {
      throw new AppError(AppErrorCode.UNAUTHORIZED, {
        message: 'Only organisation admins can manage signing certificates.',
      });
    }

    ctx.logger.info({
      event: 'organisation.signing_certificate.upload',
      organisationId: organisation.id,
      fileName,
      userId: ctx.user.id,
    });

    return await uploadSigningCertificate({
      organisationId: organisation.id,
      userId: ctx.user.id,
      fileName,
      p12Base64,
      passphrase,
      label,
      requestMetadata: ctx.metadata.requestMetadata,
    });
  });
