import {
  SITE_SETTINGS_EMAIL_BLOCKLIST_ID,
  type TSiteSettingsEmailBlocklistSchema,
} from '@bchatsign/lib/server-only/site-settings/schemas/email-blocklist';
import { trpc as trpcReact } from '@bchatsign/trpc/react';
import { Button } from '@bchatsign/ui/primitives/button';
import { CollapsibleCard } from '@bchatsign/ui/primitives/collapsible-card';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@bchatsign/ui/primitives/form/form';
import { FieldLabelWithTooltip } from '@bchatsign/ui/primitives/form/form-grid';
import { Switch } from '@bchatsign/ui/primitives/switch';
import { Textarea } from '@bchatsign/ui/primitives/textarea';
import { useToast } from '@bchatsign/ui/primitives/use-toast';
import { zodResolver } from '@hookform/resolvers/zod';
import { msg } from '@lingui/core/macro';
import { useLingui } from '@lingui/react';
import { Trans } from '@lingui/react/macro';
import { useForm } from 'react-hook-form';
import { useRevalidator } from 'react-router';
import { z } from 'zod';

const ZEmailBlocklistFormSchema = z.object({
  enabled: z.boolean(),
  domains: z.string(),
});

type TEmailBlocklistFormSchema = z.infer<typeof ZEmailBlocklistFormSchema>;

/**
 * Splits a comma-separated string into a normalised list of domains.
 * Normalisation (trim, lowercase, strip leading "@", dedupe) is applied
 * server-side by the schema as well — this is for display consistency.
 */
const parseDomainsInput = (value: string): string[] => {
  return Array.from(
    new Set(
      value
        .split(',')
        .map((entry) => entry.trim().toLowerCase().replace(/^@/, ''))
        .filter((entry) => entry.length > 0),
    ),
  );
};

type AdminEmailBlocklistSectionProps = {
  emailBlocklist: TSiteSettingsEmailBlocklistSchema | undefined;
};

export const AdminEmailBlocklistSection = ({ emailBlocklist }: AdminEmailBlocklistSectionProps) => {
  const { toast } = useToast();
  const { _ } = useLingui();
  const { revalidate } = useRevalidator();

  const form = useForm<TEmailBlocklistFormSchema>({
    resolver: zodResolver(ZEmailBlocklistFormSchema),
    defaultValues: {
      enabled: emailBlocklist?.enabled ?? false,
      domains: (emailBlocklist?.data?.domains ?? []).join(', '),
    },
  });

  const enabled = form.watch('enabled');

  const { mutateAsync: updateSiteSetting, isPending: isUpdateSiteSettingLoading } =
    trpcReact.admin.updateSiteSetting.useMutation();

  const onBlocklistUpdate = async ({ enabled, domains }: TEmailBlocklistFormSchema) => {
    try {
      const parsedDomains = parseDomainsInput(domains);

      await updateSiteSetting({
        id: SITE_SETTINGS_EMAIL_BLOCKLIST_ID,
        enabled,
        data: {
          domains: parsedDomains,
        },
      });

      // Reflect the normalised value back in the form.
      form.reset({
        enabled,
        domains: parsedDomains.join(', '),
      });

      toast({
        title: _(msg`Email Blocklist Updated`),
        description: _(msg`The email blocklist has been updated successfully.`),
        duration: 5000,
      });

      await revalidate();
    } catch (err) {
      toast({
        title: _(msg`An unknown error occurred`),
        variant: 'destructive',
        description: _(
          msg`We encountered an unknown error while attempting to update the email blocklist. Please try again later.`,
        ),
      });
    }
  };

  return (
    <CollapsibleCard
      title={<Trans>Email Blocklist</Trans>}
      description={
        <Trans>
          Block signups from additional email domains on top of the bundled disposable email list. Subdomains are
          matched automatically (e.g. blocking "bad.com" also blocks "foo.bad.com").
        </Trans>
      }
      collapsedSummary={enabled ? _(msg`Enabled`) : _(msg`Disabled`)}
      storageKey="bchatsign-admin-email-blocklist-open"
      testId="admin-email-blocklist-card"
    >
      <Form {...form}>
        <form className="flex flex-col gap-3" onSubmit={form.handleSubmit(onBlocklistUpdate)}>
          <FormField
            control={form.control}
            name="enabled"
            render={({ field }) => (
              <FormItem className="flex items-center justify-between gap-2 rounded-lg border border-border/80 bg-background/60 px-3 py-2">
                <FormLabel className="mb-0">
                  <Trans>Enabled</Trans>
                </FormLabel>

                <FormControl>
                  <Switch checked={field.value} onCheckedChange={field.onChange} />
                </FormControl>
              </FormItem>
            )}
          />

          <fieldset disabled={!enabled} aria-disabled={!enabled}>
            <FormField
              control={form.control}
              name="domains"
              render={({ field }) => (
                <FormItem className="space-y-1.5">
                  <FormLabel>
                    <FieldLabelWithTooltip
                      label={<Trans>Blocked Domains</Trans>}
                      tooltip={<Trans>Comma-separated list of email domains to block from signing up.</Trans>}
                    />
                  </FormLabel>

                  <FormControl>
                    <Textarea className="h-28 resize-y" placeholder="bad.com, spam.net, throwaway.io" {...field} />
                  </FormControl>

                  <FormMessage />
                </FormItem>
              )}
            />
          </fieldset>

          <Button type="submit" size="sm" loading={isUpdateSiteSettingLoading} className="self-end">
            <Trans>Update Blocklist</Trans>
          </Button>
        </form>
      </Form>
    </CollapsibleCard>
  );
};
