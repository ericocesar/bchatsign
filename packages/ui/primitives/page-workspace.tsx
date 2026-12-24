import * as React from 'react';

import { cn } from '../lib/utils';

export type PageWorkspaceProps = React.HTMLAttributes<HTMLDivElement>;

export const PageWorkspace = React.forwardRef<HTMLDivElement, PageWorkspaceProps>(({ className, ...props }, ref) => (
  <div ref={ref} className={cn('flex h-full min-h-0 w-full flex-col overflow-hidden', className)} {...props} />
));

PageWorkspace.displayName = 'PageWorkspace';

export type PageToolbarProps = {
  title?: React.ReactNode;
  subtitle?: React.ReactNode;
  leading?: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
  children?: React.ReactNode;
};

export const PageToolbar = ({ title, subtitle, leading, actions, className, children }: PageToolbarProps) => (
  <div
    className={cn(
      'flex min-h-12 shrink-0 flex-wrap items-center justify-between gap-2 border-border/70 border-b bg-card/80 px-3 py-1.5 backdrop-blur-sm md:flex-nowrap md:px-4',
      className,
    )}
  >
    <div className="flex min-w-0 items-center gap-2.5">
      {leading}
      {(title || subtitle) && (
        <div className="flex min-w-0 items-baseline gap-2">
          {title && (
            <h1 className="truncate font-display font-semibold text-base text-foreground tracking-[-0.02em]">
              {title}
            </h1>
          )}
          {subtitle && <span className="hidden truncate text-muted-foreground text-xs sm:inline">{subtitle}</span>}
        </div>
      )}
      {children}
    </div>

    {actions && <div className="flex shrink-0 flex-wrap items-center gap-2 md:flex-nowrap">{actions}</div>}
  </div>
);

export type PageWorkspaceBodyProps = React.HTMLAttributes<HTMLDivElement>;

export const PageWorkspaceBody = React.forwardRef<HTMLDivElement, PageWorkspaceBodyProps>(
  ({ className, ...props }, ref) => (
    <div
      ref={ref}
      className={cn(
        'flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3 md:overflow-hidden md:px-4 md:py-3',
        className,
      )}
      {...props}
    />
  ),
);

PageWorkspaceBody.displayName = 'PageWorkspaceBody';
