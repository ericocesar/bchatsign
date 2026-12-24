import {
  type TEnvelopeExpirationPeriod,
  ZEnvelopeExpirationPeriod,
} from '@bchatsign/lib/constants/envelope-expiration';
import { type TEnvelopeReminderSettings, ZEnvelopeReminderSettings } from '@bchatsign/lib/constants/envelope-reminder';
import { ExpirationPeriodPicker } from '@bchatsign/ui/components/document/expiration-period-picker';
import { ReminderSettingsPicker } from '@bchatsign/ui/components/document/reminder-settings-picker';
import { CollapsibleCard } from '@bchatsign/ui/primitives/collapsible-card';
import { Form, FormControl, FormField, FormMessage } from '@bchatsign/ui/primitives/form/form';
import { FieldLabelWithTooltip, FormGrid } from '@bchatsign/ui/primitives/form/form-grid';
import { zodResolver } from '@hookform/resolvers/zod';
import { Trans, useLingui } from '@lingui/react/macro';
import type { TeamGlobalSettings } from '@prisma/client';
import { useForm } from 'react-hook-form';
import { z } from 'zod';

import { FormStickySaveBar } from './form-sticky-save-bar';
import { InheritableField } from './inheritable-field';

const ZReminderPreferencesFormSchema = z.object({
  envelopeExpirationPeriod: ZEnvelopeExpirationPeriod.nullable(),
  reminderSettings: ZEnvelopeReminderSettings.nullable(),
});

export type TReminderPreferencesFormSchema = {
  envelopeExpirationPeriod: TEnvelopeExpirationPeriod | null;
  reminderSettings: TEnvelopeReminderSettings | null;
};

type SettingsSubset = Pick<TeamGlobalSettings, 'envelopeExpirationPeriod' | 'reminderSettings'>;

export type ReminderPreferencesFormProps = {
  settings: SettingsSubset;
  canInherit: boolean;
  onFormSubmit: (data: TReminderPreferencesFormSchema) => Promise<void>;
};

export const ReminderPreferencesForm = ({ settings, canInherit, onFormSubmit }: ReminderPreferencesFormProps) => {
  const { t } = useLingui();

  const form = useForm<TReminderPreferencesFormSchema>({
    defaultValues: {
      envelopeExpirationPeriod: settings.envelopeExpirationPeriod ?? null,
      reminderSettings: settings.reminderSettings ?? null,
    },
    resolver: zodResolver(ZReminderPreferencesFormSchema),
  });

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
          <FormGrid cols={2} className="items-start">
            <CollapsibleCard
              title={<Trans>Default Envelope Expiration</Trans>}
              storageKey={canInherit ? 'bchatsign-team-expiration-open' : 'bchatsign-org-expiration-open'}
            >
              <FormField
                control={form.control}
                name="envelopeExpirationPeriod"
                render={({ field }) => (
                  <InheritableField
                    className="flex-1"
                    canInherit={canInherit}
                    isInherited={field.value === null}
                    label={
                      <FieldLabelWithTooltip
                        label={<Trans>Default Envelope Expiration</Trans>}
                        tooltip={
                          <Trans>
                            Controls how long recipients have to complete signing before the document expires. After
                            expiration, recipients can no longer sign the document.
                          </Trans>
                        }
                      />
                    }
                    testId="envelope-expiration-period"
                  >
                    <FormControl>
                      <ExpirationPeriodPicker
                        value={field.value}
                        onChange={field.onChange}
                        inheritLabel={canInherit ? t`Inherit from organisation` : undefined}
                      />
                    </FormControl>

                    <FormMessage />
                  </InheritableField>
                )}
              />
            </CollapsibleCard>

            <CollapsibleCard
              title={<Trans>Default Signing Reminders</Trans>}
              storageKey={canInherit ? 'bchatsign-team-reminders-open' : 'bchatsign-org-reminders-open'}
            >
              <FormField
                control={form.control}
                name="reminderSettings"
                render={({ field }) => (
                  <InheritableField
                    className="flex-1"
                    canInherit={canInherit}
                    isInherited={field.value === null}
                    label={
                      <FieldLabelWithTooltip
                        label={<Trans>Default Signing Reminders</Trans>}
                        tooltip={
                          <Trans>
                            Controls when and how often reminder emails are sent to recipients who have not yet
                            completed signing.
                          </Trans>
                        }
                      />
                    }
                    testId="reminder-settings"
                  >
                    <FormControl>
                      <ReminderSettingsPicker
                        value={field.value}
                        onChange={field.onChange}
                        inheritLabel={canInherit ? t`Inherit from organisation` : undefined}
                      />
                    </FormControl>

                    <FormMessage />
                  </InheritableField>
                )}
              />
            </CollapsibleCard>
          </FormGrid>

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
