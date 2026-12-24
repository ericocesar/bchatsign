import { useCurrentOrganisation } from '@bchatsign/lib/client-only/providers/organisation';
import { canExecuteOrganisationAction } from '@bchatsign/lib/utils/organisations';
import { Alert, AlertDescription, AlertTitle } from '@bchatsign/ui/primitives/alert';
import { CollapsibleCard } from '@bchatsign/ui/primitives/collapsible-card';
import { msg } from '@lingui/core/macro';
import { useLingui } from '@lingui/react';
import { Trans } from '@lingui/react/macro';

import { OrganisationDeleteDialog } from '~/components/dialogs/organisation-delete-dialog';
import { AvatarImageForm } from '~/components/forms/avatar-image';
import { OrganisationUpdateForm } from '~/components/forms/organisation-update-form';
import { SettingsHeader } from '~/components/general/settings-header';
import { appMetaTags } from '~/utils/meta';

export function meta() {
  return appMetaTags(msg`Settings`);
}

export default function OrganisationSettingsGeneral() {
  const { _ } = useLingui();

  const organisation = useCurrentOrganisation();
  const canDelete = canExecuteOrganisationAction('DELETE_ORGANISATION', organisation.currentOrganisationRole);

  return (
    <div className="space-y-3">
      <SettingsHeader title={_(msg`General`)} subtitle={_(msg`Here you can edit your organisation details.`)} />

      <div className={canDelete ? 'grid grid-cols-1 gap-3 xl:grid-cols-2' : 'space-y-3'}>
        <CollapsibleCard title={<Trans>Organisation Identity</Trans>} storageKey="bchatsign-org-general-identity-open">
          <div className="space-y-4">
            <AvatarImageForm organisation={organisation} />
            <OrganisationUpdateForm />
          </div>
        </CollapsibleCard>

        {canDelete && (
          <CollapsibleCard
            title={<Trans>Danger Zone</Trans>}
            defaultOpen={false}
            collapsedSummary={_(msg`Delete organisation`)}
            storageKey="bchatsign-org-general-danger-open"
          >
            <Alert className="flex flex-col justify-between p-4 sm:flex-row sm:items-center" variant="neutral">
              <div className="mb-3 sm:mb-0">
                <AlertTitle>
                  <Trans>Delete organisation</Trans>
                </AlertTitle>

                <AlertDescription className="mr-2 text-xs">
                  <Trans>This organisation, and any associated data will be permanently deleted.</Trans>
                </AlertDescription>
              </div>

              <OrganisationDeleteDialog />
            </Alert>
          </CollapsibleCard>
        )}
      </div>
    </div>
  );
}
