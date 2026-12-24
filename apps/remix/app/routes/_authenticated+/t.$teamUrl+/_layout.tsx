import { DEFAULT_MINIMUM_ENVELOPE_ITEM_COUNT, PAID_PLAN_LIMITS } from '@bchatsign/ee/server-only/limits/constants';
import { LimitsProvider } from '@bchatsign/ee/server-only/limits/provider/client';
import { useChildRouteFlags } from '@bchatsign/lib/client-only/hooks/use-child-route-flags';
import { useOptionalCurrentOrganisation } from '@bchatsign/lib/client-only/providers/organisation';
import { isOrganisationPendingPayment } from '@bchatsign/lib/utils/billing';
import { SubscriptionStatus } from '@bchatsign/prisma/generated/types';
import { TrpcProvider } from '@bchatsign/trpc/react';
import { cn } from '@bchatsign/ui/lib/utils';
import { Button } from '@bchatsign/ui/primitives/button';
import { msg } from '@lingui/core/macro';
import { Trans } from '@lingui/react/macro';
import { useMemo } from 'react';
import { Link, Outlet } from 'react-router';

import { GenericErrorLayout } from '~/components/general/generic-error-layout';
import { useOptionalCurrentTeam } from '~/providers/team';

export default function Layout() {
  const team = useOptionalCurrentTeam();
  const organisation = useOptionalCurrentOrganisation();

  const { layoutMode } = useChildRouteFlags();

  const limits = useMemo(() => {
    if (!organisation) {
      return undefined;
    }

    const isRestricted =
      (organisation.subscription && organisation.subscription.status === SubscriptionStatus.INACTIVE) ||
      isOrganisationPendingPayment(organisation);

    // The content allowances come straight from the organisation's claim, as
    // they are already known on the client.
    const contentLimits = {
      maximumEnvelopeContentCount: organisation.organisationClaim.envelopeContentCount,
      maximumEnvelopeContentImageCount: organisation.organisationClaim.envelopeContentImageCount,
    };

    if (isRestricted) {
      return {
        quota: {
          documents: 0,
          recipients: 0,
          directTemplates: 0,
        },
        remaining: {
          documents: 0,
          recipients: 0,
          directTemplates: 0,
        },
        maximumEnvelopeItemCount: 0,
        ...contentLimits,
      };
    }

    return {
      quota: PAID_PLAN_LIMITS,
      remaining: PAID_PLAN_LIMITS,
      maximumEnvelopeItemCount: DEFAULT_MINIMUM_ENVELOPE_ITEM_COUNT,
      ...contentLimits,
    };
  }, [organisation]);

  if (!team) {
    return (
      <GenericErrorLayout
        errorCode={404}
        errorCodeMap={{
          404: {
            heading: msg`Team not found`,
            subHeading: msg`404 Team not found`,
            message: msg`The team you are looking for may have been removed, renamed or may have never existed.`,
          },
        }}
        primaryButton={
          <Button asChild>
            <Link to="/settings/teams">
              <Trans>View teams</Trans>
            </Link>
          </Button>
        }
      ></GenericErrorLayout>
    );
  }

  const trpcHeaders = {
    'x-team-Id': team.id.toString(),
  };

  // Note: We use a key to force a re-render if the team context changes.
  // This is required otherwise you would see the wrong page content.
  return (
    <div
      key={team.url}
      className={cn('flex min-h-0 flex-1 flex-col', layoutMode === 'settings' && 'md:overflow-hidden')}
    >
      <TrpcProvider headers={trpcHeaders}>
        <LimitsProvider initialValue={limits} teamId={team.id}>
          <Outlet />
        </LimitsProvider>
      </TrpcProvider>
    </div>
  );
}
