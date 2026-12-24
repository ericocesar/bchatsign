import { useCurrentOrganisation } from '@bchatsign/lib/client-only/providers/organisation';
import { useSession } from '@bchatsign/lib/client-only/providers/session';
import { FROM_ADDRESS } from '@bchatsign/lib/constants/email';
import { DEFAULT_DOCUMENT_EMAIL_SETTINGS, ZDocumentEmailSettingsSchema } from '@bchatsign/lib/types/document-email';
import { zEmail } from '@bchatsign/lib/utils/zod';
import { trpc } from '@bchatsign/trpc/react';
import { DocumentEmailCheckboxes } from '@bchatsign/ui/components/document/document-email-checkboxes';
import { Alert } from '@bchatsign/ui/primitives/alert';
import { CollapsibleCard } from '@bchatsign/ui/primitives/collapsible-card';
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@bchatsign/ui/primitives/form/form';
import { FieldLabelWithTooltip, FormGrid } from '@bchatsign/ui/primitives/form/form-grid';
import { Input } from '@bchatsign/ui/primitives/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@bchatsign/ui/primitives/select';
import { zodResolver } from '@hookform/resolvers/zod';
import { Trans } from '@lingui/react/macro';
import { OrganisationType, type TeamGlobalSettings } from '@prisma/client';
import { useForm } from 'react-hook-form';
import { z } from 'zod';

import { FormStickySaveBar } from './form-sticky-save-bar';
import { InheritableField } from './inheritable-field';

const ZEmailPreferencesFormSchema = z.object({
  emailId: z.string().nullable(),
  emailReplyTo: zEmail().nullable(),
  // emailReplyToName: z.string(),
  emailDocumentSettings: ZDocumentEmailSettingsSchema.nullable(),
  includeSenderDetails: z.boolean().nullable(),
});

export type TEmailPreferencesFormSchema = z.infer<typeof ZEmailPreferencesFormSchema>;

type SettingsSubset = Pick<
  TeamGlobalSettings,
  'emailId' | 'emailReplyTo' | 'emailDocumentSettings' | 'includeSenderDetails'
>;

export type EmailPreferencesFormProps = {
  settings: SettingsSubset;
  canInherit: boolean;
  onFormSubmit: (data: TEmailPreferencesFormSchema) => Promise<void>;
};

export const EmailPreferencesForm = ({ settings, onFormSubmit, canInherit }: EmailPreferencesFormProps) => {
  const { user } = useSession();
  const organisation = useCurrentOrganisation();

  const isPersonalOrganisation = organisation.type === OrganisationType.PERSONAL;

  const placeholderEmail = user.email ?? 'user@example.com';

  const form = useForm<TEmailPreferencesFormSchema>({
    defaultValues: {
      emailId: settings.emailId,
      emailReplyTo: settings.emailReplyTo,
      // emailReplyToName: settings.emailReplyToName,
      emailDocumentSettings: settings.emailDocumentSettings,
      includeSenderDetails: settings.includeSenderDetails,
    },
    resolver: zodResolver(ZEmailPreferencesFormSchema),
  });

  const { data: emailData, isLoading: isLoadingEmails } = trpc.enterprise.organisation.email.find.useQuery({
    organisationId: organisation.id,
    perPage: 100,
  });

  const emails = emailData?.data || [];

  const handleFormSubmit = form.handleSubmit(async (data) => {
    try {
      await onFormSubmit(data);
    } catch {
      // The page handler surfaces its own error toast. Keep the form dirty so
      // the save bar stays visible and the user can retry.
      return;
    }

    form.reset(data);
  });

  return (
    <Form {...form}>
      <form onSubmit={handleFormSubmit}>
        <fieldset className="flex h-full flex-col gap-3" disabled={form.formState.isSubmitting}>
          <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
            <CollapsibleCard
              title={<Trans>Sender &amp; Reply Address</Trans>}
              storageKey={canInherit ? 'bchatsign-team-email-addr-open' : 'bchatsign-org-email-addr-open'}
            >
              <FormGrid cols={organisation.organisationClaim.flags.emailDomains ? 2 : 1}>
                {organisation.organisationClaim.flags.emailDomains && (
                  <FormField
                    control={form.control}
                    name="emailId"
                    render={({ field }) => (
                      <FormItem className="flex-1">
                        <FormLabel>
                          <FieldLabelWithTooltip
                            label={<Trans>Default Email</Trans>}
                            tooltip={<Trans>The default email to use when sending emails to recipients</Trans>}
                          />
                        </FormLabel>

                        <FormControl>
                          <Select
                            {...field}
                            value={field.value === null ? '-1' : field.value}
                            onValueChange={(value) => field.onChange(value === '-1' ? null : value)}
                          >
                            <SelectTrigger loading={isLoadingEmails}>
                              <SelectValue />
                            </SelectTrigger>

                            <SelectContent>
                              {emails.map((email) => (
                                <SelectItem key={email.id} value={email.id}>
                                  {email.email}
                                </SelectItem>
                              ))}

                              <SelectItem value={'-1'}>
                                {canInherit ? <Trans>Inherit from organisation</Trans> : FROM_ADDRESS}
                              </SelectItem>
                            </SelectContent>
                          </Select>
                        </FormControl>
                      </FormItem>
                    )}
                  />
                )}

                <FormField
                  control={form.control}
                  name="emailReplyTo"
                  render={({ field }) => (
                    <InheritableField
                      canInherit={canInherit}
                      isInherited={field.value === null}
                      label={
                        <FieldLabelWithTooltip
                          label={<Trans>Reply to email</Trans>}
                          tooltip={
                            <>
                              <Trans>The email address which will show up in the "Reply To" field in emails</Trans>
                              {canInherit && (
                                <span>
                                  {'. '}
                                  <Trans>Leave blank to inherit from the organisation.</Trans>
                                </span>
                              )}
                            </>
                          }
                        />
                      }
                      testId="email-reply-to"
                    >
                      <FormControl>
                        <Input
                          {...field}
                          value={field.value ?? ''}
                          onChange={(value) => field.onChange(value.target.value || null)}
                          placeholder="noreply@example.com"
                          type="email"
                        />
                      </FormControl>
                      <FormMessage />
                    </InheritableField>
                  )}
                />
              </FormGrid>

              {!isPersonalOrganisation && (
                <div className="mt-3">
                  <FormField
                    control={form.control}
                    name="includeSenderDetails"
                    render={({ field }) => (
                      <InheritableField
                        className="flex-1"
                        canInherit={canInherit}
                        isInherited={field.value === null}
                        label={
                          <FieldLabelWithTooltip
                            label={<Trans>Include Sender Details</Trans>}
                            tooltip={
                              <Trans>
                                Choose Yes to show the individual sender's name alongside the team name in signing
                                invitations. Choose No to show only the team name.
                              </Trans>
                            }
                          />
                        }
                        testId="include-sender-details"
                      >
                        <FormControl>
                          <Select
                            {...field}
                            value={field.value === null ? '-1' : field.value.toString()}
                            onValueChange={(value) =>
                              field.onChange(value === 'true' ? true : value === 'false' ? false : null)
                            }
                          >
                            <SelectTrigger
                              className="bg-background text-muted-foreground"
                              data-testid="include-sender-details-trigger"
                            >
                              <SelectValue />
                            </SelectTrigger>

                            <SelectContent>
                              <SelectItem value="true">
                                <Trans>Yes</Trans>
                              </SelectItem>

                              <SelectItem value="false">
                                <Trans>No</Trans>
                              </SelectItem>

                              {canInherit && (
                                <SelectItem value={'-1'}>
                                  <Trans>Inherit from organisation</Trans>
                                </SelectItem>
                              )}
                            </SelectContent>
                          </Select>
                        </FormControl>

                        <Alert variant="neutral" className="mt-2 px-2.5 py-1.5 text-xs">
                          {field.value ? (
                            <Trans>
                              "{placeholderEmail}" on behalf of "Team Name" has invited you to sign "example document".
                            </Trans>
                          ) : (
                            <Trans>"Team Name" has invited you to sign "example document".</Trans>
                          )}
                        </Alert>
                      </InheritableField>
                    )}
                  />
                </div>
              )}
            </CollapsibleCard>

            <CollapsibleCard
              title={<Trans>Default Email Settings</Trans>}
              storageKey={canInherit ? 'bchatsign-team-email-settings-open' : 'bchatsign-org-email-settings-open'}
            >
              <FormField
                control={form.control}
                name="emailDocumentSettings"
                render={({ field }) => (
                  <InheritableField
                    className="flex-1"
                    canInherit={canInherit}
                    isInherited={field.value === null}
                    label={<Trans>Default Email Settings</Trans>}
                    testId="email-document-settings"
                  >
                    {canInherit && (
                      <Select
                        value={field.value === null ? 'INHERIT' : 'CONTROLLED'}
                        onValueChange={(value) =>
                          field.onChange(value === 'CONTROLLED' ? DEFAULT_DOCUMENT_EMAIL_SETTINGS : null)
                        }
                      >
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>

                        <SelectContent>
                          <SelectItem value={'INHERIT'}>
                            <Trans>Inherit from organisation</Trans>
                          </SelectItem>

                          <SelectItem value={'CONTROLLED'}>
                            <Trans>Override organisation settings</Trans>
                          </SelectItem>
                        </SelectContent>
                      </Select>
                    )}

                    {field.value && (
                      <div className="space-y-2 rounded-md border border-border/80 bg-background/60 p-3">
                        <DocumentEmailCheckboxes
                          value={field.value ?? DEFAULT_DOCUMENT_EMAIL_SETTINGS}
                          onChange={(value) => field.onChange(value)}
                        />
                      </div>
                    )}

                    <FormDescription className="text-xs">
                      <Trans>
                        Controls the default email settings when new documents or templates are created. Updating these
                        settings will not affect existing documents or templates.
                      </Trans>
                    </FormDescription>
                  </InheritableField>
                )}
              />
            </CollapsibleCard>
          </div>

          <FormStickySaveBar
            isDirty={form.formState.isDirty}
            isSubmitting={form.formState.isSubmitting}
            onReset={() => form.reset()}
          />
        </fieldset>
      </form>
    </Form>
  );
};
