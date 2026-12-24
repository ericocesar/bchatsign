import { useCurrentOrganisation } from '@bchatsign/lib/client-only/providers/organisation';
import { canExecuteOrganisationAction } from '@bchatsign/lib/utils/organisations';
import { trpc } from '@bchatsign/trpc/react';
import { CollapsibleCard } from '@bchatsign/ui/primitives/collapsible-card';
import { useToast } from '@bchatsign/ui/primitives/use-toast';
import { useLingui } from '@lingui/react/macro';
import { Loader } from 'lucide-react';

import {
  CertificatePreferencesForm,
  type TCertificatePreferencesFormSchema,
} from '~/components/forms/certificate-preferences-form';
import { SettingsHeader } from '~/components/general/settings-header';
import { SigningCertificateManager } from '~/components/general/signing-certificate-manager';

export default function OrganisationSettingsCertificatesPage() {
  const organisation = useCurrentOrganisation();

  const { t } = useLingui();
  const { toast } = useToast();

  const canManageSigningCertificate = canExecuteOrganisationAction(
    'MANAGE_SIGNING_CERTIFICATE',
    organisation.currentOrganisationRole,
  );

  const { data: organisationWithSettings, isLoading: isLoadingOrganisation } = trpc.organisation.get.useQuery({
    organisationReference: organisation.url,
  });

  const {
    data: signingCertificateData,
    isLoading: isLoadingSigningCertificate,
    refetch: refetchSigningCertificate,
  } = trpc.organisation.signingCertificate.get.useQuery(
    {
      organisationId: organisation.id,
    },
    {
      enabled: canManageSigningCertificate,
    },
  );

  const { mutateAsync: updateOrganisationSettings } = trpc.organisation.settings.update.useMutation();
  const { mutateAsync: uploadSigningCertificate } = trpc.organisation.signingCertificate.upload.useMutation();
  const { mutateAsync: deleteSigningCertificate } = trpc.organisation.signingCertificate.delete.useMutation();
  const { mutateAsync: testSigningCertificate } = trpc.organisation.signingCertificate.test.useMutation();

  const onCertificatePreferencesFormSubmit = async (data: TCertificatePreferencesFormSchema) => {
    try {
      const { includeSigningCertificate, includeAuditLog } = data;

      if (includeSigningCertificate === null || includeAuditLog === null) {
        throw new Error('Should not be possible.');
      }

      await updateOrganisationSettings({
        organisationId: organisation.id,
        data: {
          includeSigningCertificate,
          includeAuditLog,
        },
      });

      toast({
        title: t`Certificate preferences updated`,
        description: t`Your certificate preferences have been updated`,
      });
    } catch (err) {
      toast({
        title: t`Something went wrong!`,
        description: t`We were unable to update your certificate preferences at this time, please try again later`,
        variant: 'destructive',
      });

      throw err;
    }
  };

  if (isLoadingOrganisation || !organisationWithSettings) {
    return (
      <div className="flex items-center justify-center rounded-lg py-32">
        <Loader className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div>
      <SettingsHeader
        title={t`Certificates`}
        subtitle={t`Here you can set certificate and audit log preferences for your organisation. Teams will inherit these settings by default.`}
      />

      <section>
        <CertificatePreferencesForm
          canInherit={false}
          settings={organisationWithSettings.organisationGlobalSettings}
          onFormSubmit={onCertificatePreferencesFormSubmit}
        />
      </section>

      {canManageSigningCertificate && (
        <div className="mt-3">
          <CollapsibleCard
            title={t`Sealing certificate`}
            description={t`Optionally provide a dedicated .p12/.pfx certificate to seal documents owned by this organisation.`}
            storageKey="bchatsign-org-sealing-cert-open"
            testId="org-sealing-cert-card"
          >
            {isLoadingSigningCertificate || !signingCertificateData ? (
              <div className="flex items-center justify-center rounded-lg py-12">
                <Loader className="h-5 w-5 animate-spin text-muted-foreground" />
              </div>
            ) : (
              <SigningCertificateManager
                scope="organisation"
                scopeLabel={organisation.name}
                data={signingCertificateData}
                onUpload={async (input) =>
                  await uploadSigningCertificate({
                    organisationId: organisation.id,
                    data: input,
                  })
                }
                onDelete={async () => {
                  await deleteSigningCertificate({
                    organisationId: organisation.id,
                    data: { confirm: true },
                  });
                }}
                onTest={async () =>
                  await testSigningCertificate({
                    organisationId: organisation.id,
                  })
                }
                onRefresh={async () => {
                  await refetchSigningCertificate();
                }}
              />
            )}
          </CollapsibleCard>
        </div>
      )}
    </div>
  );
}
