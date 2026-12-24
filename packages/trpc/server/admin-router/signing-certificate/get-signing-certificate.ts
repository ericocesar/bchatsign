import { getSigningCertificateOverview } from '@bchatsign/lib/server-only/cert/signing-certificate-service';

import { ZSigningCertificateOverviewResponseSchema } from '../../signing-certificate.types';
import { adminProcedure } from '../../trpc';

export const getAdminSigningCertificateRoute = adminProcedure
  .output(ZSigningCertificateOverviewResponseSchema)
  .query(async () => {
    return await getSigningCertificateOverview({
      organisationId: null,
    });
  });
