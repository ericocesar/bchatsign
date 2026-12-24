import { getOptionalSession } from '@bchatsign/auth/server/lib/utils/get-session';
import { LicenseClient } from '@bchatsign/lib/server-only/license/license-client';
import { isAdmin } from '@bchatsign/lib/utils/is-admin';
import { cn } from '@bchatsign/ui/lib/utils';
import { Button } from '@bchatsign/ui/primitives/button';
import { PageToolbar, PageWorkspace } from '@bchatsign/ui/primitives/page-workspace';
import { msg } from '@lingui/core/macro';
import { Trans } from '@lingui/react/macro';
import {
  AlertTriangleIcon,
  BarChart3Icon,
  Building2Icon,
  FileStackIcon,
  LineChartIcon,
  MailIcon,
  SettingsIcon,
  ShieldCheckIcon,
  TrophyIcon,
  UsersIcon,
  Wallet2Icon,
} from 'lucide-react';
import { Link, Outlet, redirect, useLocation } from 'react-router';

import { AdminLicenseStatusBanner } from '~/components/general/admin-license-status-banner';
import { adminMiddleware } from '~/middleware/admin';
import { appMetaTags } from '~/utils/meta';
import type { Route } from './+types/_layout';

export function meta() {
  return appMetaTags(msg`Admin`);
}

export const middleware = [adminMiddleware];

export async function loader({ request }: Route.LoaderArgs) {
  const { user } = await getOptionalSession(request);

  const license = await LicenseClient.getInstance()?.getCachedLicense();

  if (!user || !isAdmin(user)) {
    throw redirect('/');
  }

  return {
    license: license || null,
  };
}

const ADMIN_NAV_ITEMS = [
  { to: '/admin/stats', label: <Trans>Stats</Trans>, icon: BarChart3Icon },
  { to: '/admin/organisations', label: <Trans>Organisations</Trans>, icon: Building2Icon },
  { to: '/admin/claims', label: <Trans>Claims</Trans>, icon: Wallet2Icon },
  { to: '/admin/users', label: <Trans>Users</Trans>, icon: UsersIcon },
  { to: '/admin/documents', label: <Trans>Documents</Trans>, icon: FileStackIcon },
  { to: '/admin/unsealed-documents', label: <Trans>Unsealed Documents</Trans>, icon: AlertTriangleIcon },
  { to: '/admin/email-transports', label: <Trans>Email Transports</Trans>, icon: MailIcon },
  { to: '/admin/email-domains', label: <Trans>Email Domains</Trans>, icon: MailIcon },
  { to: '/admin/organisation-insights', label: <Trans>Organisation Insights</Trans>, icon: TrophyIcon },
  { to: '/admin/organisation-stats', label: <Trans>Organisation Stats</Trans>, icon: LineChartIcon },
  { to: '/admin/signing-certificate', label: <Trans>Signing Certificate</Trans>, icon: ShieldCheckIcon },
  { to: '/admin/site-settings', label: <Trans>Site Settings</Trans>, icon: SettingsIcon },
];

export default function AdminLayout({ loaderData }: Route.ComponentProps) {
  const { license } = loaderData;
  const { pathname } = useLocation();

  return (
    <PageWorkspace>
      <AdminLicenseStatusBanner license={license} />

      <PageToolbar leading={<ShieldCheckIcon className="h-4 w-4 text-primary" />} title={<Trans>Admin Panel</Trans>} />

      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        <aside className="hover-scrollbar flex w-full shrink-0 gap-1 overflow-x-auto border-border/70 border-b bg-card/50 p-2 md:w-56 md:flex-col md:overflow-y-auto md:border-r md:border-b-0">
          {ADMIN_NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = pathname?.startsWith(item.to);

            return (
              <Button
                key={item.to}
                variant="ghost"
                size="sm"
                className={cn(
                  'h-8 shrink-0 justify-start gap-2 px-2.5 text-[13px] md:w-full',
                  isActive
                    ? 'bg-[hsl(var(--brand-soft))] font-semibold text-[hsl(var(--primary))] hover:bg-[hsl(var(--brand-soft))] hover:text-[hsl(var(--primary))]'
                    : 'text-muted-foreground hover:text-foreground',
                )}
                asChild
              >
                <Link to={item.to}>
                  <Icon className="h-4 w-4 shrink-0" strokeWidth={isActive ? 2 : 1.75} />
                  <span className="truncate">{item.label}</span>
                </Link>
              </Button>
            );
          })}
        </aside>

        <div className="hover-scrollbar min-h-0 flex-1 overflow-y-auto p-3 md:p-4">
          <Outlet />
        </div>
      </div>
    </PageWorkspace>
  );
}
