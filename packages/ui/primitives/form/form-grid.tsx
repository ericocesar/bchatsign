import { InfoIcon } from 'lucide-react';
import * as React from 'react';

import { cn } from '../../lib/utils';
import { Tooltip, TooltipContent, TooltipTrigger } from '../tooltip';

export type FormGridProps = React.HTMLAttributes<HTMLDivElement> & {
  cols?: 1 | 2 | 3 | 4;
};

const FORM_GRID_COLUMNS: Record<NonNullable<FormGridProps['cols']>, string> = {
  1: 'grid-cols-1',
  2: 'grid-cols-1 md:grid-cols-2',
  3: 'grid-cols-1 md:grid-cols-2 xl:grid-cols-3',
  4: 'grid-cols-1 sm:grid-cols-2 xl:grid-cols-4',
};

export const FormGrid = React.forwardRef<HTMLDivElement, FormGridProps>(({ cols = 2, className, ...props }, ref) => (
  <div ref={ref} className={cn('grid gap-x-4 gap-y-3', FORM_GRID_COLUMNS[cols], className)} {...props} />
));

FormGrid.displayName = 'FormGrid';

export type FieldLabelWithTooltipProps = {
  label: React.ReactNode;
  tooltip?: React.ReactNode;
  className?: string;
};

export const FieldLabelWithTooltip = ({ label, tooltip, className }: FieldLabelWithTooltipProps) => (
  <span className={cn('inline-flex items-center gap-1.5', className)}>
    <span>{label}</span>
    {tooltip && (
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type="button"
            aria-label="More information"
            className="inline-flex cursor-help text-muted-foreground transition-colors hover:text-foreground"
            onClick={(event) => event.preventDefault()}
          >
            <InfoIcon className="h-3.5 w-3.5" />
          </button>
        </TooltipTrigger>
        <TooltipContent className="max-w-xs text-xs leading-relaxed">{tooltip}</TooltipContent>
      </Tooltip>
    )}
  </span>
);
