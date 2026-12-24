import { trpc } from '@bchatsign/trpc/react';
import { CollapsibleCard } from '@bchatsign/ui/primitives/collapsible-card';
import { useLingui } from '@lingui/react/macro';
import { LoaderIcon } from 'lucide-react';

import { AnalyticsQueryError } from '~/components/general/analytics/analytics-query-error';
import { SettingsHeader } from '~/components/general/settings-header';
import { SigningCertificateManager } from '~/components/general/signing-certificate-manager';

export default function AdminSigningCertificatePage() {
  const { t } = useLingui();

  const { data, isLoading, isError, refetch } = trpc.admin.signingCertificate.get.useQuery();

  const { mutateAsync: uploadCertificate } = trpc.admin.signingCertificate.upload.useMutation();
  const { mutateAsync: deleteCertificate } = trpc.admin.signingCertificate.delete.useMutation();
  const { mutateAsync: testCertificate } = trpc.admin.signingCertificate.test.useMutation();

  return (
    <div className="space-y-3">
      <SettingsHeader
        title={t`Signing Certificate`}
        subtitle={t`Manage the global digital certificate used to seal completed PDF documents.`}
      />

      <CollapsibleCard
        title={t`Global Digital Certificate`}
        storageKey="bchatsign-admin-signing-cert-open"
        testId="admin-signing-cert-card"
      >
        {isError ? (
          <AnalyticsQueryError onRetry={refetch} />
        ) : isLoading || !data ? (
          <div className="flex items-center justify-center rounded-lg py-16">
            <LoaderIcon className="h-6 w-6 animate-spin text-muted-foreground" />
          </div>
        ) : (
          <SigningCertificateManager
            scope="global"
            scopeLabel={t`all organisations (global default)`}
            data={data}
            onUpload={async (input) => await uploadCertificate(input)}
            onDelete={async () => {
              await deleteCertificate({ confirm: true });
            }}
            onTest={async () => await testCertificate()}
            onRefresh={async () => {
              await refetch();
            }}
          />
        )}
      </CollapsibleCard>
    </div>
  );
}
