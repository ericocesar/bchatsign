import { useCurrentOrganisation } from '@bchatsign/lib/client-only/providers/organisation';
import { IS_BCHATSIGN_CLOUD } from '@bchatsign/lib/constants/app';
import { ORGANISATION_MEMBER_ROLE_HIERARCHY } from '@bchatsign/lib/constants/organisations';
import { ORGANISATION_MEMBER_ROLE_MAP } from '@bchatsign/lib/constants/organisations-translations';
import {
  formatOrganisationCallbackUrl,
  formatOrganisationLoginUrl,
} from '@bchatsign/lib/utils/organisation-authentication-portal';
import { OrganisationMemberRole } from '@bchatsign/prisma/generated/types';
import { trpc } from '@bchatsign/trpc/react';
import { domainRegex } from '@bchatsign/trpc/server/enterprise-router/create-organisation-email-domain.types';
import type { TGetOrganisationAuthenticationPortalResponse } from '@bchatsign/trpc/server/enterprise-router/get-organisation-authentication-portal.types';
import { ZUpdateOrganisationAuthenticationPortalRequestSchema } from '@bchatsign/trpc/server/enterprise-router/update-organisation-authentication-portal.types';
import { CopyTextButton } from '@bchatsign/ui/components/common/copy-text-button';
import { Alert, AlertDescription } from '@bchatsign/ui/primitives/alert';
import { Button } from '@bchatsign/ui/primitives/button';
import { CollapsibleCard } from '@bchatsign/ui/primitives/collapsible-card';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@bchatsign/ui/primitives/form/form';
import { FieldLabelWithTooltip, FormGrid } from '@bchatsign/ui/primitives/form/form-grid';
import { Input } from '@bchatsign/ui/primitives/input';
import { Label } from '@bchatsign/ui/primitives/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@bchatsign/ui/primitives/select';
import { SpinnerBox } from '@bchatsign/ui/primitives/spinner';
import { Switch } from '@bchatsign/ui/primitives/switch';
import { Textarea } from '@bchatsign/ui/primitives/textarea';
import { useToast } from '@bchatsign/ui/primitives/use-toast';
import { zodResolver } from '@hookform/resolvers/zod';
import { msg } from '@lingui/core/macro';
import { Trans, useLingui } from '@lingui/react/macro';
import { useForm } from 'react-hook-form';
import { z } from 'zod';

import { SettingsHeader } from '~/components/general/settings-header';
import { SsoPortalUpsell } from '~/components/general/settings-upsell/sso-portal-upsell';
import { appMetaTags } from '~/utils/meta';

const ZProviderFormSchema = ZUpdateOrganisationAuthenticationPortalRequestSchema.shape.data
  .pick({
    enabled: true,
    wellKnownUrl: true,
    clientId: true,
    autoProvisionUsers: true,
    defaultOrganisationRole: true,
    allowPersonalOrganisations: true,
  })
  .extend({
    clientSecret: z.string().nullable(),
    allowedDomains: z.string().refine(
      (value) => {
        const domains = value.split(' ').filter(Boolean);

        return domains.every((domain) => domainRegex.test(domain));
      },
      {
        message: msg`Invalid domains`.id,
      },
    ),
  });

type TProviderFormSchema = z.infer<typeof ZProviderFormSchema>;

export function meta() {
  return appMetaTags(msg`Organisation SSO Portal`);
}

export default function OrganisationSettingSSOLoginPage() {
  const { t } = useLingui();
  const organisation = useCurrentOrganisation();

  const isAuthenticationPortalEnabled = organisation.organisationClaim.flags.authenticationPortal === true;

  const { data: authenticationPortal, isLoading: isLoadingAuthenticationPortal } =
    trpc.enterprise.organisation.authenticationPortal.get.useQuery(
      {
        organisationId: organisation.id,
      },
      {
        // The endpoint rejects orgs without the claim flag, so don't fire
        // requests that are guaranteed to error.
        enabled: isAuthenticationPortalEnabled,
      },
    );

  if (!isAuthenticationPortalEnabled && IS_BCHATSIGN_CLOUD()) {
    return (
      <div>
        <SettingsHeader
          hideDivider
          title={t`Organisation SSO Portal`}
          subtitle={t`Manage a custom SSO login portal for your organisation.`}
        />

        <SsoPortalUpsell />
      </div>
    );
  }

  if (isLoadingAuthenticationPortal || !authenticationPortal) {
    return <SpinnerBox className="py-32" />;
  }

  return (
    <div>
      <SettingsHeader
        hideDivider
        title={t`Organisation SSO Portal`}
        subtitle={t`Manage a custom SSO login portal for your organisation.`}
      />

      <SSOProviderForm authenticationPortal={authenticationPortal} />
    </div>
  );
}

type SSOProviderFormProps = {
  authenticationPortal: TGetOrganisationAuthenticationPortalResponse;
};

const SSOProviderForm = ({ authenticationPortal }: SSOProviderFormProps) => {
  const { t } = useLingui();
  const { toast } = useToast();

  const organisation = useCurrentOrganisation();

  const { mutateAsync: updateOrganisationAuthenticationPortal } =
    trpc.enterprise.organisation.authenticationPortal.update.useMutation();

  const form = useForm<TProviderFormSchema>({
    resolver: zodResolver(ZProviderFormSchema),
    defaultValues: {
      enabled: authenticationPortal.enabled,
      clientId: authenticationPortal.clientId,
      clientSecret: authenticationPortal.clientSecretProvided ? null : '',
      wellKnownUrl: authenticationPortal.wellKnownUrl,
      autoProvisionUsers: authenticationPortal.autoProvisionUsers,
      defaultOrganisationRole: authenticationPortal.defaultOrganisationRole,
      allowedDomains: authenticationPortal.allowedDomains.join(' '),
      allowPersonalOrganisations: authenticationPortal.allowPersonalOrganisations,
    },
  });

  const onSubmit = async (values: TProviderFormSchema) => {
    const { enabled, clientId, clientSecret, wellKnownUrl } = values;

    if (enabled && !clientId) {
      form.setError('clientId', {
        message: t`Client ID is required`,
      });

      return;
    }

    if (enabled && clientSecret === '') {
      form.setError('clientSecret', {
        message: t`Client secret is required`,
      });

      return;
    }

    if (enabled && !wellKnownUrl) {
      form.setError('wellKnownUrl', {
        message: t`Well-known URL is required`,
      });

      return;
    }

    try {
      await updateOrganisationAuthenticationPortal({
        organisationId: organisation.id,
        data: {
          enabled,
          clientId,
          clientSecret: values.clientSecret ?? undefined,
          wellKnownUrl,
          autoProvisionUsers: values.autoProvisionUsers,
          defaultOrganisationRole: values.defaultOrganisationRole,
          allowedDomains: values.allowedDomains.split(' ').filter(Boolean),
          allowPersonalOrganisations: values.allowPersonalOrganisations,
        },
      });

      toast({
        title: t`Success`,
        description: t`Provider has been updated successfully`,
        duration: 5000,
      });
    } catch (err) {
      console.error(err);

      toast({
        title: t`An error occurred`,
        description: t`We couldn't update the provider. Please try again.`,
        variant: 'destructive',
      });
    }
  };

  const isSsoEnabled = form.watch('enabled');

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)}>
        <fieldset disabled={form.formState.isSubmitting} className="space-y-3">
          <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
            <CollapsibleCard
              title={<Trans>Portal Endpoints &amp; Scopes</Trans>}
              storageKey="bchatsign-org-sso-endpoints-open"
              testId="sso-endpoints-card"
            >
              <FormGrid cols={1}>
                <div className="space-y-1.5">
                  <Label>
                    <FieldLabelWithTooltip
                      label={<Trans>Organisation authentication portal URL</Trans>}
                      tooltip={<Trans>This is the URL which users will use to sign in to your organisation.</Trans>}
                    />
                  </Label>

                  <div className="relative">
                    <Input
                      className="pr-12 font-mono text-xs"
                      disabled
                      value={formatOrganisationLoginUrl(organisation.url)}
                    />
                    <div className="absolute top-0 right-2 bottom-0 flex items-center justify-center">
                      <CopyTextButton
                        value={formatOrganisationLoginUrl(organisation.url)}
                        onCopySuccess={() => toast({ title: t`Copied to clipboard` })}
                      />
                    </div>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label>
                    <FieldLabelWithTooltip
                      label={<Trans>Redirect URI</Trans>}
                      tooltip={<Trans>Add this URL to your provider's allowed redirect URIs</Trans>}
                    />
                  </Label>

                  <div className="relative">
                    <Input
                      className="pr-12 font-mono text-xs"
                      disabled
                      value={formatOrganisationCallbackUrl(organisation.url)}
                    />
                    <div className="absolute top-0 right-2 bottom-0 flex items-center justify-center">
                      <CopyTextButton
                        value={formatOrganisationCallbackUrl(organisation.url)}
                        onCopySuccess={() => toast({ title: t`Copied to clipboard` })}
                      />
                    </div>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label>
                    <FieldLabelWithTooltip
                      label={<Trans>Required scopes</Trans>}
                      tooltip={<Trans>This is the required scopes you must set in your provider's settings</Trans>}
                    />
                  </Label>

                  <Input className="font-mono text-xs" disabled value={`openid profile email`} />
                </div>
              </FormGrid>
            </CollapsibleCard>

            <CollapsibleCard
              title={<Trans>OpenID Provider Credentials</Trans>}
              storageKey="bchatsign-org-sso-credentials-open"
              testId="sso-credentials-card"
            >
              <FormGrid cols={2}>
                <FormField
                  control={form.control}
                  name="wellKnownUrl"
                  render={({ field }) => (
                    <FormItem className="md:col-span-2">
                      <FormLabel required={isSsoEnabled}>
                        <FieldLabelWithTooltip
                          label={<Trans>Issuer URL</Trans>}
                          tooltip={<Trans>The OpenID discovery endpoint URL for your provider</Trans>}
                        />
                      </FormLabel>
                      <FormControl>
                        <Input placeholder={'https://your-provider.com/.well-known/openid-configuration'} {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="clientId"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel required={isSsoEnabled}>
                        <Trans>Client ID</Trans>
                      </FormLabel>
                      <FormControl>
                        <Input id="client-id" {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="clientSecret"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel required={isSsoEnabled}>
                        <Trans>Client Secret</Trans>
                      </FormLabel>
                      <FormControl>
                        <Input
                          id="client-secret"
                          type="password"
                          {...field}
                          value={field.value ?? ''}
                          placeholder="**********************"
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="defaultOrganisationRole"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>
                        <Trans>Default Organisation Role for New Users</Trans>
                      </FormLabel>
                      <FormControl>
                        <Select value={field.value} onValueChange={field.onChange}>
                          <SelectTrigger>
                            <SelectValue placeholder={t`Select default role`} />
                          </SelectTrigger>
                          <SelectContent>
                            {ORGANISATION_MEMBER_ROLE_HIERARCHY[OrganisationMemberRole.MANAGER].map((role) => (
                              <SelectItem key={role} value={role}>
                                {t(ORGANISATION_MEMBER_ROLE_MAP[role])}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="allowedDomains"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>
                        <FieldLabelWithTooltip
                          label={<Trans>Allowed Email Domains</Trans>}
                          tooltip={<Trans>Space-separated list of domains. Leave empty to allow all domains.</Trans>}
                        />
                      </FormLabel>
                      <FormControl>
                        <Textarea
                          {...field}
                          placeholder={t`your-domain.com another-domain.com`}
                          className="min-h-[38px] resize-y"
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </FormGrid>
            </CollapsibleCard>
          </div>

          <CollapsibleCard
            title={<Trans>SSO Status &amp; Behaviour</Trans>}
            collapsedSummary={isSsoEnabled ? t`Enabled` : t`Disabled`}
            storageKey="bchatsign-org-sso-status-open"
            testId="sso-status-card"
          >
            <FormGrid cols={2}>
              <FormField
                control={form.control}
                name="allowPersonalOrganisations"
                render={({ field }) => (
                  <FormItem className="flex items-center justify-between gap-3 rounded-lg border border-border/80 bg-background/60 px-3 py-2.5">
                    <div className="space-y-0.5">
                      <FormLabel>
                        <Trans>Allow Personal Organisations</Trans>
                      </FormLabel>
                      <p className="text-muted-foreground text-xs">
                        <Trans>
                          When enabled, users signing in via SSO for the first time will also receive their own personal
                          organisation.
                        </Trans>
                      </p>
                    </div>
                    <FormControl>
                      <Switch checked={field.value} onCheckedChange={field.onChange} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="enabled"
                render={({ field }) => (
                  <FormItem className="flex items-center justify-between gap-3 rounded-lg border border-border/80 bg-background/60 px-3 py-2.5">
                    <div className="space-y-0.5">
                      <FormLabel>
                        <Trans>Enable SSO portal</Trans>
                      </FormLabel>
                      <p className="text-muted-foreground text-xs">
                        <Trans>Whether to enable the SSO portal for your organisation</Trans>
                      </p>
                    </div>
                    <FormControl>
                      <Switch checked={field.value} onCheckedChange={field.onChange} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </FormGrid>

            <Alert variant="warning" className="mt-3">
              <AlertDescription className="text-xs">
                <Trans>
                  Please note that anyone who signs in through your portal will be added to your organisation as a
                  member.
                </Trans>
              </AlertDescription>
            </Alert>
          </CollapsibleCard>

          <div className="flex justify-end gap-2">
            <Button loading={form.formState.isSubmitting} type="submit" size="sm">
              <Trans>Update</Trans>
            </Button>
          </div>
        </fieldset>
      </form>
    </Form>
  );
};
