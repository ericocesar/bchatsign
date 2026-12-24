import { ORGANISATION_MEMBER_ROLE_PERMISSIONS_MAP } from '@bchatsign/lib/constants/organisations';
import { AppError, AppErrorCode } from '@bchatsign/lib/errors/app-error';
import { deleteActiveSigningCertificate } from '@bchatsign/lib/server-only/cert/signing-certificate-service';
import { assertRateLimit } from '@bchatsign/lib/server-only/rate-limit/rate-limit-middleware';
import { signingCertificateRateLimit } from '@bchatsign/lib/server-only/rate-limit/rate-limits';
import { buildOrganisationWhereQuery } from '@bchatsign/lib/utils/organisations';
import { prisma } from '@bchatsign/prisma';
import { z } from 'zod';

import {
  ZDeleteSigningCertificatePayloadSchema,
  ZDeleteSigningCertificateResponseSchema,
} from '../../signing-certificate.types';
import { authenticatedProcedure } from '../../trpc';

export const ZDeleteOrganisationSigningCertificateRequestSchema = z.object({
  organisationId: z.string(),
  data: ZDeleteSigningCertificatePayloadSchema,
});

export const deleteOrganisationSigningCertificateRoute = authenticatedProcedure
  .input(ZDeleteOrganisationSigningCertificateRequestSchema)
  .output(ZDeleteSigningCertificateResponseSchema)
  .mutation(async ({ ctx, input }) => {
    const { organisationId } = input;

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
      event: 'organisation.signing_certificate.delete',
      organisationId: organisation.id,
      userId: ctx.user.id,
    });

    await deleteActiveSigningCertificate({
      organisationId: organisation.id,
      userId: ctx.user.id,
      requestMetadata: ctx.metadata.requestMetadata,
    });
  });
