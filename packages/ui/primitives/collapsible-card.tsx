import { ChevronDownIcon } from 'lucide-react';
import * as React from 'react';

import { cn } from '../lib/utils';
import { Button } from './button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from './collapsible';

export type CollapsibleCardProps = {
  title: React.ReactNode;
  description?: React.ReactNode;
  badge?: React.ReactNode;
  collapsedSummary?: React.ReactNode;
  headerActions?: React.ReactNode;
  children: React.ReactNode;
  defaultOpen?: boolean;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  storageKey?: string;
  fillWhenOpen?: boolean;
  className?: string;
  headerClassName?: string;
  contentClassName?: string;
  toggleLabel?: string;
  testId?: string;
};

const readStoredOpen = (storageKey: string | undefined, fallback: boolean): boolean => {
  if (!storageKey || typeof window === 'undefined') {
    return fallback;
  }

  try {
    const raw = window.localStorage.getItem(storageKey);

    if (raw === 'true') {
      return true;
    }

    if (raw === 'false') {
      return false;
    }
  } catch {
    return fallback;
  }

  return fallback;
};

export const CollapsibleCard = ({
  title,
  description,
  badge,
  collapsedSummary,
  headerActions,
  children,
  defaultOpen = true,
  open: controlledOpen,
  onOpenChange,
  storageKey,
  fillWhenOpen = false,
  className,
  headerClassName,
  contentClassName,
  toggleLabel,
  testId,
}: CollapsibleCardProps) => {
  const [uncontrolledOpen, setUncontrolledOpen] = React.useState(defaultOpen);

  React.useEffect(() => {
    if (!storageKey || controlledOpen !== undefined) {
      return;
    }

    setUncontrolledOpen(readStoredOpen(storageKey, defaultOpen));
  }, [storageKey, defaultOpen, controlledOpen]);

  const isOpen = controlledOpen ?? uncontrolledOpen;

  const handleOpenChange = (nextOpen: boolean) => {
    if (controlledOpen === undefined) {
      setUncontrolledOpen(nextOpen);
    }

    if (storageKey && typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(storageKey, String(nextOpen));
      } catch {
        // Ignore storage quota or privacy-mode errors.
      }
    }

    onOpenChange?.(nextOpen);
  };

  return (
    <Collapsible
      open={isOpen}
      onOpenChange={handleOpenChange}
      data-testid={testId}
      data-collapsed={isOpen ? 'false' : 'true'}
      className={cn(
        'flex flex-col overflow-hidden rounded-xl border border-border/80 bg-card text-card-foreground shadow-soft-sm transition-[border-color,box-shadow] duration-150',
        fillWhenOpen && isOpen && 'min-h-0 flex-1',
        fillWhenOpen && !isOpen && 'shrink-0',
        className,
      )}
    >
      <div
        className={cn(
          'flex min-h-10 shrink-0 items-center justify-between gap-2 bg-muted/35 px-3 py-1.5',
          isOpen && 'border-border/70 border-b',
          headerClassName,
        )}
      >
        <div className="flex min-w-0 flex-1 items-center gap-2 overflow-hidden">
          <div className="flex min-w-0 flex-col">
            <div className="flex min-w-0 items-center gap-2">
              <h3 className="truncate font-display font-semibold text-[13px] text-foreground leading-tight tracking-[-0.015em]">
                {title}
              </h3>
              {badge && (
                <span className="inline-flex shrink-0 items-center rounded-full bg-[hsl(var(--brand-soft))] px-2 py-0.5 font-medium font-mono text-[10.5px] text-[hsl(var(--primary))] tabular-nums">
                  {badge}
                </span>
              )}
              {!isOpen && collapsedSummary && (
                <span className="inline-flex min-w-0 truncate rounded-full bg-muted px-2 py-0.5 font-mono text-[10.5px] text-muted-foreground tabular-nums">
                  {collapsedSummary}
                </span>
              )}
            </div>
            {isOpen && description && <p className="truncate text-[11px] text-muted-foreground">{description}</p>}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {isOpen && headerActions}
          <CollapsibleTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 w-7 shrink-0 rounded-md border border-border/70 bg-background/80 p-0 text-muted-foreground transition-colors hover:border-primary/40 hover:bg-[hsl(var(--brand-soft))] hover:text-primary"
              aria-label={toggleLabel ?? (isOpen ? 'Collapse section' : 'Expand section')}
              aria-expanded={isOpen}
              data-testid={testId ? `${testId}-toggle` : undefined}
            >
              <ChevronDownIcon
                className={cn('h-3.5 w-3.5 transition-transform duration-200', !isOpen && '-rotate-90')}
              />
            </Button>
          </CollapsibleTrigger>
        </div>
      </div>

      <CollapsibleContent className={cn('min-h-0 overflow-hidden', fillWhenOpen && isOpen && 'flex flex-1 flex-col')}>
        <div className={cn('p-3', fillWhenOpen && isOpen && 'flex min-h-0 flex-1 flex-col', contentClassName)}>
          {children}
        </div>
      </CollapsibleContent>
    </Collapsible>
  );
};
