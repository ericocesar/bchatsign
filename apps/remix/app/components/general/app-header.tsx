import { authClient } from '@bchatsign/auth/client';
import { ReadStatus } from '@bchatsign/prisma/generated/types';
import { trpc } from '@bchatsign/trpc/react';
import { cn } from '@bchatsign/ui/lib/utils';
import { Trans } from '@lingui/react/macro';
import {
  FileTextIcon,
  InboxIcon,
  LayoutDashboardIcon,
  LayoutTemplateIcon,
  LogOutIcon,
  MenuIcon,
  SettingsIcon,
  UserIcon,
} from 'lucide-react';
import { type HTMLAttributes, useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router';
import { BrandingLogo } from '~/components/general/branding-logo';

export type HeaderProps = HTMLAttributes<HTMLDivElement> & {
  teamUrl?: string | null;
  fullWidth?: boolean;
};

export const Header = ({ teamUrl, className, fullWidth = false, ...props }: HeaderProps) => {
  const [scrollY, setScrollY] = useState(0);
  const { pathname } = useLocation();

  const { data: unreadCountData } = trpc.document.inbox.getCount.useQuery({
    readStatus: ReadStatus.NOT_OPENED,
  });

  useEffect(() => {
    const onScroll = () => {
      setScrollY(window.scrollY);
    };

    window.addEventListener('scroll', onScroll);

    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const teamBaseUrl = teamUrl ? `/t/${teamUrl}` : '/dashboard';
  const navigationLinks = [
    { href: '/dashboard', label: <Trans>Dashboard</Trans>, icon: LayoutDashboardIcon },
    ...(teamUrl
      ? [
          { href: `${teamBaseUrl}/documents`, label: <Trans>Documents</Trans>, icon: FileTextIcon },
          { href: `${teamBaseUrl}/templates`, label: <Trans>Templates</Trans>, icon: LayoutTemplateIcon },
        ]
      : []),
  ];

  const isActive = (href: string) => {
    if (href === '/dashboard') {
      return pathname === '/dashboard' || pathname === '/';
    }

    return pathname?.startsWith(href);
  };

  return (
    <header
      className={cn(
        'app-topbar border-border/70 border-b transition-colors duration-150',
        (scrollY > 5 || fullWidth) && 'shadow-soft-sm',
        className,
      )}
      {...props}
    >
      <div className="flex w-full items-center gap-2 px-3 md:px-4">
        <details className="group/mnav md:hidden">
          <summary className="-ml-1 flex h-8 w-8 cursor-pointer list-none items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted/70 hover:text-foreground [&::-webkit-details-marker]:hidden">
            <MenuIcon className="h-4 w-4" />
          </summary>

          <div className="absolute top-full right-0 left-0 z-50 border-border/80 border-b bg-card p-2 shadow-soft-md">
            <nav className="flex flex-col gap-0.5">
              {navigationLinks.map((link) => {
                const Icon = link.icon;

                return (
                  <Link
                    key={link.href}
                    to={link.href}
                    className={cn(
                      'flex items-center gap-2.5 rounded-md px-3 py-2 font-medium text-foreground text-sm transition-colors hover:bg-muted/70',
                      isActive(link.href) && 'bg-[hsl(var(--brand-soft))] font-semibold text-[hsl(var(--primary))]',
                    )}
                  >
                    <Icon className="h-4 w-4" strokeWidth={1.75} />
                    {link.label}
                  </Link>
                );
              })}
            </nav>

            <hr className="my-1.5 border-border/70" />

            <Link
              to="/settings/profile"
              className="flex items-center gap-2.5 rounded-md px-3 py-2 font-medium text-foreground text-sm transition-colors hover:bg-muted/70"
            >
              <UserIcon className="h-4 w-4" strokeWidth={1.75} />
              <Trans>Account</Trans>
            </Link>

            <button
              type="button"
              onClick={() => void authClient.signOut()}
              className="flex w-full items-center gap-2.5 rounded-md px-3 py-2 font-medium text-muted-foreground text-sm transition-colors hover:bg-muted/70 hover:text-foreground"
            >
              <LogOutIcon className="h-4 w-4" strokeWidth={1.75} />
              <Trans>Sign Out</Trans>
            </button>
          </div>
        </details>

        <Link
          to="/dashboard"
          className="flex shrink-0 items-center gap-2 ring-offset-background transition-opacity hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
        >
          <BrandingLogo className="h-5 w-auto" />
        </Link>

        <div className="mx-1 hidden h-4 w-px bg-border/80 md:block" />

        <nav className="hidden items-center gap-1 md:flex">
          {navigationLinks.map((link) => {
            const Icon = link.icon;
            const active = isActive(link.href);

            return (
              <Link
                key={link.href}
                to={link.href}
                className={cn(
                  'inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 font-medium text-[13px] transition-colors',
                  active
                    ? 'bg-[hsl(var(--brand-soft))] font-semibold text-[hsl(var(--primary))] ring-1 ring-[hsl(var(--primary)/0.18)] ring-inset'
                    : 'text-muted-foreground hover:bg-muted/70 hover:text-foreground',
                )}
              >
                <Icon className="h-3.5 w-3.5" strokeWidth={active ? 2 : 1.75} />
                {link.label}
              </Link>
            );
          })}
        </nav>

        <div className="ml-auto flex items-center gap-1">
          <Link
            to="/inbox"
            aria-label="Caixa de entrada"
            className={cn(
              'relative hidden h-8 w-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted/70 hover:text-foreground md:inline-flex',
              pathname === '/inbox' && 'bg-[hsl(var(--brand-soft))] text-[hsl(var(--primary))]',
            )}
          >
            <InboxIcon className="h-4 w-4" strokeWidth={1.75} />

            {unreadCountData && unreadCountData.count > 0 && (
              <span className="absolute top-0.5 right-0.5 flex h-3.5 min-w-[14px] items-center justify-center rounded-full bg-[hsl(var(--primary))] px-1 font-mono font-semibold text-[9px] text-primary-foreground tabular-nums ring-2 ring-card">
                {unreadCountData.count > 99 ? '99+' : unreadCountData.count}
              </span>
            )}
          </Link>

          <Link
            to="/settings/profile"
            className={cn(
              'hidden h-8 items-center gap-1.5 rounded-md px-2.5 font-medium text-[13px] text-muted-foreground transition-colors hover:bg-muted/70 hover:text-foreground md:inline-flex',
              pathname?.startsWith('/settings') &&
                'bg-[hsl(var(--brand-soft))] font-semibold text-[hsl(var(--primary))]',
            )}
          >
            <SettingsIcon className="h-3.5 w-3.5" strokeWidth={1.75} />
            <span>
              <Trans>Account</Trans>
            </span>
          </Link>

          <button
            type="button"
            aria-label="Sair"
            className="hidden h-8 w-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted/70 hover:text-foreground md:inline-flex"
            onClick={() => void authClient.signOut()}
          >
            <LogOutIcon className="h-4 w-4" strokeWidth={1.75} />
          </button>
        </div>
      </div>
    </header>
  );
};
