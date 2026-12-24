import { getDocumentStats } from '@bchatsign/lib/server-only/admin/get-documents-stats';
import { getRecipientsStats } from '@bchatsign/lib/server-only/admin/get-recipients-stats';
import {
  getMonthlyActiveUsers,
  getOrganisationsWithSubscriptionsCount,
  getUsersCount,
  getUserWithSignedDocumentMonthlyGrowth,
} from '@bchatsign/lib/server-only/admin/get-users-stats';
import { LicenseClient } from '@bchatsign/lib/server-only/license/license-client';
import { getSignerConversionMonthly } from '@bchatsign/lib/server-only/user/get-signer-conversion';
import { CollapsibleCard } from '@bchatsign/ui/primitives/collapsible-card';
import { FormGrid } from '@bchatsign/ui/primitives/form/form-grid';
import { msg } from '@lingui/core/macro';
import { useLingui } from '@lingui/react';
import { Trans } from '@lingui/react/macro';
import {
  File,
  FileCheck,
  FileClock,
  FileCog,
  FileEdit,
  Mail,
  MailOpen,
  PenTool,
  UserPlus,
  UserSquare2,
  Users,
} from 'lucide-react';

import { AdminLicenseCard } from '~/components/general/admin-license-card';
import { MonthlyActiveUsersChart } from '~/components/general/admin-monthly-active-user-charts';
import { AdminStatsSignerConversionChart } from '~/components/general/admin-stats-signer-conversion-chart';
import { AdminStatsUsersWithDocumentsChart } from '~/components/general/admin-stats-users-with-documents';
import { CardMetric } from '~/components/general/metric-card';

import { version } from '../../../../package.json';
import type { Route } from './+types/stats';

export async function loader() {
  const [
    usersCount,
    organisationsWithSubscriptionsCount,
    docStats,
    recipientStats,
    signerConversionMonthly,
    monthlyUsersWithDocuments,
    monthlyActiveUsers,
    licenseData,
  ] = await Promise.all([
    getUsersCount(),
    getOrganisationsWithSubscriptionsCount(),
    getDocumentStats(),
    getRecipientsStats(),
    getSignerConversionMonthly(),
    getUserWithSignedDocumentMonthlyGrowth(),
    getMonthlyActiveUsers(),
    LicenseClient.getInstance()?.getCachedLicense(),
  ]);

  return {
    usersCount,
    organisationsWithSubscriptionsCount,
    docStats,
    recipientStats,
    signerConversionMonthly,
    monthlyUsersWithDocuments,
    monthlyActiveUsers,
    licenseData: licenseData || null,
  };
}

export default function AdminStatsPage({ loaderData }: Route.ComponentProps) {
  const { _ } = useLingui();

  const {
    usersCount,
    organisationsWithSubscriptionsCount,
    docStats,
    recipientStats,
    signerConversionMonthly,
    monthlyUsersWithDocuments,
    monthlyActiveUsers,
    licenseData,
  } = loaderData;

  return (
    <div className="space-y-3">
      <CollapsibleCard
        title={<Trans>Instance Stats</Trans>}
        badge={`v${version}`}
        collapsedSummary={`${usersCount} users • ${docStats.ALL} docs`}
        storageKey="bchatsign-admin-instance-stats-open"
        testId="admin-instance-stats-card"
      >
        <div className="space-y-3">
          <FormGrid cols={4}>
            <CardMetric icon={Users} title={_(msg`Total Users`)} value={usersCount} />
            <CardMetric icon={File} title={_(msg`Total Documents`)} value={docStats.ALL} />
            <CardMetric
              icon={UserPlus}
              title={_(msg`Active Subscriptions`)}
              value={organisationsWithSubscriptionsCount}
            />
            <CardMetric icon={FileCog} title={_(msg`App Version`)} value={`v${version}`} />
          </FormGrid>

          <AdminLicenseCard licenseData={licenseData} />
        </div>
      </CollapsibleCard>

      <FormGrid cols={2} className="items-start">
        <CollapsibleCard
          title={<Trans>Document metrics</Trans>}
          collapsedSummary={`${docStats.DRAFT} / ${docStats.PENDING} / ${docStats.COMPLETED}`}
          storageKey="bchatsign-admin-doc-metrics-open"
          testId="admin-doc-metrics-card"
        >
          <FormGrid cols={2}>
            <CardMetric icon={FileEdit} title={_(msg`Drafted Documents`)} value={docStats.DRAFT} />
            <CardMetric icon={FileClock} title={_(msg`Pending Documents`)} value={docStats.PENDING} />
            <CardMetric icon={FileCheck} title={_(msg`Completed Documents`)} value={docStats.COMPLETED} />
          </FormGrid>
        </CollapsibleCard>

        <CollapsibleCard
          title={<Trans>Recipients metrics</Trans>}
          collapsedSummary={`${recipientStats.TOTAL_RECIPIENTS} total • ${recipientStats.SIGNED} signed`}
          storageKey="bchatsign-admin-recipient-metrics-open"
          testId="admin-recipient-metrics-card"
        >
          <FormGrid cols={2}>
            <CardMetric icon={UserSquare2} title={_(msg`Total Recipients`)} value={recipientStats.TOTAL_RECIPIENTS} />
            <CardMetric icon={Mail} title={_(msg`Documents Received`)} value={recipientStats.SENT} />
            <CardMetric icon={MailOpen} title={_(msg`Documents Viewed`)} value={recipientStats.OPENED} />
            <CardMetric icon={PenTool} title={_(msg`Signatures Collected`)} value={recipientStats.SIGNED} />
          </FormGrid>
        </CollapsibleCard>
      </FormGrid>

      <CollapsibleCard
        title={<Trans>Charts</Trans>}
        defaultOpen={false}
        collapsedSummary={_(msg`MAU & Signer conversion`)}
        storageKey="bchatsign-admin-charts-open"
        testId="admin-charts-card"
      >
        <FormGrid cols={2}>
          <MonthlyActiveUsersChart title={_(msg`MAU (signed in)`)} data={monthlyActiveUsers} />

          <AdminStatsUsersWithDocumentsChart
            data={monthlyUsersWithDocuments}
            title={_(msg`MAU (created document)`)}
            tooltip={_(msg`Monthly Active Users: Users that created at least one Document`)}
          />
          <AdminStatsUsersWithDocumentsChart
            data={monthlyUsersWithDocuments}
            completed
            title={_(msg`MAU (had document completed)`)}
            tooltip={_(msg`Monthly Active Users: Users that had at least one of their documents completed`)}
          />
          <AdminStatsSignerConversionChart title={_(msg`Signers that Signed Up`)} data={signerConversionMonthly} />
          <AdminStatsSignerConversionChart
            title={_(msg`Total Signers that Signed Up`)}
            data={signerConversionMonthly}
            cummulative
          />
        </FormGrid>
      </CollapsibleCard>
    </div>
  );
}
