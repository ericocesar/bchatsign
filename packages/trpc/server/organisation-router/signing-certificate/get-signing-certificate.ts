import { ORGANISATION_MEMBER_ROLE_PERMISSIONS_MAP } from '@bchatsign/lib/constants/organisations';
import { AppError, AppErrorCode } from '@bchatsign/lib/errors/app-error';
import { getSigningCertificateOverview } from '@bchatsign/lib/server-only/cert/signing-certificate-service';
import { buildOrganisationWhereQuery } from '@bchatsign/lib/utils/organisations';
import { prisma } from '@bchatsign/prisma';
import { z } from 'zod';

import { ZSigningCertificateOverviewResponseSchema } from '../../signing-certificate.types';
import { authenticatedProcedure } from '../../trpc';

export const ZGetOrganisationSigningCertificateRequestSchema = z.object({
  organisationId: z.string(),
});

export const getOrganisationSigningCertificateRoute = authenticatedProcedure
  .input(ZGetOrganisationSigningCertificateRequestSchema)
  .output(ZSigningCertificateOverviewResponseSchema)
  .query(async ({ ctx, input }) => {
    const { organisationId } = input;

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

    return await getSigningCertificateOverview({
      organisationId: organisation.id,
    });
  });
