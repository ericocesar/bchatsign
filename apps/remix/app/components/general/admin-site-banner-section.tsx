import {
  SITE_SETTINGS_BANNER_ID,
  type TSiteSettingsBannerSchema,
  ZSiteSettingsBannerSchema,
} from '@bchatsign/lib/server-only/site-settings/schemas/banner';
import { trpc as trpcReact } from '@bchatsign/trpc/react';
import { Button } from '@bchatsign/ui/primitives/button';
import { CollapsibleCard } from '@bchatsign/ui/primitives/collapsible-card';
import { ColorPicker } from '@bchatsign/ui/primitives/color-picker';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@bchatsign/ui/primitives/form/form';
import { FieldLabelWithTooltip, FormGrid } from '@bchatsign/ui/primitives/form/form-grid';
import { Switch } from '@bchatsign/ui/primitives/switch';
import { Textarea } from '@bchatsign/ui/primitives/textarea';
import { useToast } from '@bchatsign/ui/primitives/use-toast';
import { zodResolver } from '@hookform/resolvers/zod';
import { msg } from '@lingui/core/macro';
import { useLingui } from '@lingui/react';
import { Trans } from '@lingui/react/macro';
import { useForm } from 'react-hook-form';
import { useRevalidator } from 'react-router';
import type { z } from 'zod';

import { useCspNonce } from '~/utils/nonce';

const ZBannerFormSchema = ZSiteSettingsBannerSchema;

type TBannerFormSchema = z.infer<typeof ZBannerFormSchema>;

type AdminSiteBannerSectionProps = {
  banner: TSiteSettingsBannerSchema | undefined;
};

export const AdminSiteBannerSection = ({ banner }: AdminSiteBannerSectionProps) => {
  const nonce = useCspNonce();

  const { toast } = useToast();
  const { _ } = useLingui();
  const { revalidate } = useRevalidator();

  const form = useForm<TBannerFormSchema>({
    resolver: zodResolver(ZBannerFormSchema),
    defaultValues: {
      id: SITE_SETTINGS_BANNER_ID,
      enabled: banner?.enabled ?? false,
      data: {
        content: banner?.data?.content ?? '',
        bgColor: banner?.data?.bgColor ?? '#000000',
        textColor: banner?.data?.textColor ?? '#FFFFFF',
      },
    },
  });

  const enabled = form.watch('enabled');

  const { mutateAsync: updateSiteSetting, isPending: isUpdateSiteSettingLoading } =
    trpcReact.admin.updateSiteSetting.useMutation();

  const onBannerUpdate = async ({ id, enabled, data }: TBannerFormSchema) => {
    try {
      await updateSiteSetting({
        id,
        enabled,
        data,
      });

      toast({
        title: _(msg`Banner Updated`),
        description: _(msg`Your banner has been updated successfully.`),
        duration: 5000,
      });

      await revalidate();
    } catch (err) {
      toast({
        title: _(msg`An unknown error occurred`),
        variant: 'destructive',
        description: _(
          msg`We encountered an unknown error while attempting to update the banner. Please try again later.`,
        ),
      });
    }
  };

  return (
    <CollapsibleCard
      title={<Trans>Site Banner</Trans>}
      description={
        <Trans>
          The site banner is a message that is shown at the top of the site. It can be used to display important
          information to your users.
        </Trans>
      }
      collapsedSummary={enabled ? _(msg`Enabled`) : _(msg`Disabled`)}
      storageKey="bchatsign-admin-site-banner-open"
      testId="admin-site-banner-card"
    >
      <Form {...form}>
        <form className="flex flex-col gap-3" onSubmit={form.handleSubmit(onBannerUpdate)}>
          <FormGrid cols={3} className="items-end">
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

            <FormField
              control={form.control}
              name="data.bgColor"
              render={({ field }) => (
                <FormItem className="space-y-1">
                  <FormLabel>
                    <Trans>Background Color</Trans>
                  </FormLabel>

                  <FormControl>
                    <div className={!enabled ? 'pointer-events-none opacity-60' : undefined}>
                      <ColorPicker {...field} nonce={nonce} />
                    </div>
                  </FormControl>

                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="data.textColor"
              render={({ field }) => (
                <FormItem className="space-y-1">
                  <FormLabel>
                    <Trans>Text Color</Trans>
                  </FormLabel>

                  <FormControl>
                    <div className={!enabled ? 'pointer-events-none opacity-60' : undefined}>
                      <ColorPicker {...field} nonce={nonce} />
                    </div>
                  </FormControl>

                  <FormMessage />
                </FormItem>
              )}
            />
          </FormGrid>

          <fieldset disabled={!enabled} aria-disabled={!enabled}>
            <FormField
              control={form.control}
              name="data.content"
              render={({ field }) => (
                <FormItem className="space-y-1.5">
                  <FormLabel>
                    <FieldLabelWithTooltip
                      label={<Trans>Content</Trans>}
                      tooltip={<Trans>The content to show in the banner, HTML is allowed</Trans>}
                    />
                  </FormLabel>

                  <FormControl>
                    <Textarea className="h-28 resize-y" {...field} />
                  </FormControl>

                  <FormMessage />
                </FormItem>
              )}
            />
          </fieldset>

          <Button type="submit" size="sm" loading={isUpdateSiteSettingLoading} className="self-end">
            <Trans>Update Banner</Trans>
          </Button>
        </form>
      </Form>
    </CollapsibleCard>
  );
};
