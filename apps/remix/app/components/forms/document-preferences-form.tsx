import { useCurrentOrganisation } from '@bchatsign/lib/client-only/providers/organisation';
import { useSession } from '@bchatsign/lib/client-only/providers/session';
import { IS_AI_FEATURES_CONFIGURED } from '@bchatsign/lib/constants/app';
import { DATE_FORMATS } from '@bchatsign/lib/constants/date-formats';
import { DOCUMENT_SIGNATURE_TYPES, DocumentSignatureType } from '@bchatsign/lib/constants/document';
import { isValidLanguageCode, SUPPORTED_LANGUAGE_CODES, SUPPORTED_LANGUAGES } from '@bchatsign/lib/constants/i18n';
import { TIME_ZONES } from '@bchatsign/lib/constants/time-zones';
import type { TDefaultRecipients } from '@bchatsign/lib/types/default-recipients';
import { ZDefaultRecipientsSchema } from '@bchatsign/lib/types/default-recipients';
import { type TDocumentMetaDateFormat, ZDocumentMetaDateFormatSchema } from '@bchatsign/lib/types/document-meta';
import { generateDefaultOrganisationSettings, isPersonalLayout } from '@bchatsign/lib/utils/organisations';
import { recipientAbbreviation } from '@bchatsign/lib/utils/recipient-formatter';
import { extractTeamSignatureSettings, generateDefaultTeamSettings } from '@bchatsign/lib/utils/teams';
import { DocumentVisibility } from '@bchatsign/prisma/generated/types';
import { DocumentSignatureSettingsTooltip } from '@bchatsign/ui/components/document/document-signature-settings-tooltip';
import { RecipientRoleSelect } from '@bchatsign/ui/components/recipient/recipient-role-select';
import { AvatarWithText } from '@bchatsign/ui/primitives/avatar';
import { CollapsibleCard } from '@bchatsign/ui/primitives/collapsible-card';
import { Combobox } from '@bchatsign/ui/primitives/combobox';
import { Form, FormControl, FormDescription, FormField, FormMessage } from '@bchatsign/ui/primitives/form/form';
import { FieldLabelWithTooltip, FormGrid } from '@bchatsign/ui/primitives/form/form-grid';
import { MultiSelectCombobox } from '@bchatsign/ui/primitives/multi-select-combobox';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@bchatsign/ui/primitives/select';
import { zodResolver } from '@hookform/resolvers/zod';
import { msg, t } from '@lingui/core/macro';
import { useLingui } from '@lingui/react';
import { Trans } from '@lingui/react/macro';
import type { RecipientRole, TeamGlobalSettings } from '@prisma/client';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { DocumentPreferencesResetDialog } from '~/components/dialogs/document-preferences-reset-dialog';
import { useOptionalCurrentTeam } from '~/providers/team';
import { DefaultRecipientsMultiSelectCombobox } from '../general/default-recipients-multiselect-combobox';
import { FormStickySaveBar } from './form-sticky-save-bar';
import { InheritableField } from './inheritable-field';

/**
 * Can't infer this from the schema since we need to keep the schema inside the component to allow
 * it to be dynamic.
 */
export type TDocumentPreferencesFormSchema = {
  documentVisibility: DocumentVisibility | null;
  documentLanguage: (typeof SUPPORTED_LANGUAGE_CODES)[number] | null;
  documentTimezone: string | null;
  documentDateFormat: TDocumentMetaDateFormat | null;
  signatureTypes: DocumentSignatureType[];
  defaultRecipients: TDefaultRecipients | null;
  delegateDocumentOwnership: boolean | null;
  aiFeaturesEnabled: boolean | null;
};

type SettingsSubset = Pick<
  TeamGlobalSettings,
  | 'documentVisibility'
  | 'documentLanguage'
  | 'documentTimezone'
  | 'documentDateFormat'
  | 'typedSignatureEnabled'
  | 'uploadSignatureEnabled'
  | 'drawSignatureEnabled'
  | 'defaultRecipients'
  | 'delegateDocumentOwnership'
  | 'aiFeaturesEnabled'
>;

export type DocumentPreferencesFormProps = {
  settings: SettingsSubset;
  canInherit: boolean;
  onFormSubmit: (data: TDocumentPreferencesFormSchema) => Promise<void>;
};

const getDocumentPreferencesFormValues = (settings: SettingsSubset): TDocumentPreferencesFormSchema => {
  const parsedDocumentDateFormat = ZDocumentMetaDateFormatSchema.safeParse(settings.documentDateFormat);

  return {
    documentVisibility: settings.documentVisibility,
    documentLanguage: isValidLanguageCode(settings.documentLanguage) ? settings.documentLanguage : null,
    documentTimezone: settings.documentTimezone,
    documentDateFormat: parsedDocumentDateFormat.success ? parsedDocumentDateFormat.data : null,
    signatureTypes: extractTeamSignatureSettings({ ...settings }),
    defaultRecipients: settings.defaultRecipients ? ZDefaultRecipientsSchema.parse(settings.defaultRecipients) : null,
    delegateDocumentOwnership: settings.delegateDocumentOwnership,
    aiFeaturesEnabled: settings.aiFeaturesEnabled,
  };
};

export const DocumentPreferencesForm = ({ settings, onFormSubmit, canInherit }: DocumentPreferencesFormProps) => {
  const { _ } = useLingui();
  const { organisations } = useSession();
  const currentOrganisation = useCurrentOrganisation();
  const optionalTeam = useOptionalCurrentTeam();

  const isAiFeaturesConfigured = IS_AI_FEATURES_CONFIGURED();

  const isPersonalLayoutMode = isPersonalLayout(organisations);

  const ZDocumentPreferencesFormSchema = z.object({
    documentVisibility: z.nativeEnum(DocumentVisibility).nullable(),
    documentLanguage: z.enum(SUPPORTED_LANGUAGE_CODES).nullable(),
    documentTimezone: z.string().nullable(),
    documentDateFormat: ZDocumentMetaDateFormatSchema.nullable(),
    signatureTypes: z.array(z.nativeEnum(DocumentSignatureType)).min(canInherit ? 0 : 1, {
      message: msg`At least one signature type must be enabled`.id,
    }),
    defaultRecipients: ZDefaultRecipientsSchema.nullable(),
    delegateDocumentOwnership: z.boolean().nullable(),
    aiFeaturesEnabled: z.boolean().nullable(),
  });

  const defaultValues = getDocumentPreferencesFormValues(settings);
  const defaultSettings = canInherit ? generateDefaultTeamSettings() : generateDefaultOrganisationSettings();
  const baseResetValues = getDocumentPreferencesFormValues(defaultSettings);
  const resetValues = {
    ...baseResetValues,
    aiFeaturesEnabled: isAiFeaturesConfigured ? baseResetValues.aiFeaturesEnabled : defaultValues.aiFeaturesEnabled,
  };

  const form = useForm<TDocumentPreferencesFormSchema>({
    defaultValues,
    resolver: zodResolver(ZDocumentPreferencesFormSchema),
  });

  // Parse both sides through the schema so we compare canonical representations
  const parsedCurrentValues = ZDocumentPreferencesFormSchema.safeParse(defaultValues);
  const parsedResetValues = ZDocumentPreferencesFormSchema.safeParse(resetValues);

  const isResetToDefaultsVisible =
    !parsedCurrentValues.success ||
    !parsedResetValues.success ||
    JSON.stringify(parsedCurrentValues.data) !== JSON.stringify(parsedResetValues.data);

  const handleResetToDefaults = async () => {
    await onFormSubmit(resetValues);
    form.reset(resetValues);
  };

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
              title={<Trans>Regionalization &amp; Visibility</Trans>}
              storageKey={canInherit ? 'bchatsign-team-doc-region-open' : 'bchatsign-org-doc-region-open'}
              testId="doc-pref-region-card"
            >
              <FormGrid cols={2}>
                {!isPersonalLayoutMode && (
                  <FormField
                    control={form.control}
                    name="documentVisibility"
                    render={({ field }) => (
                      <InheritableField
                        className="flex-1"
                        canInherit={canInherit}
                        isInherited={field.value === null}
                        label={
                          <FieldLabelWithTooltip
                            label={<Trans>Default Document Visibility</Trans>}
                            tooltip={<Trans>Controls the default visibility of an uploaded document.</Trans>}
                          />
                        }
                        testId="document-visibility"
                      >
                        <FormControl>
                          <Select
                            {...field}
                            value={field.value === null ? '-1' : field.value}
                            onValueChange={(value) => field.onChange(value === '-1' ? null : value)}
                          >
                            <SelectTrigger
                              className="bg-background text-muted-foreground"
                              data-testid="document-visibility-trigger"
                            >
                              <SelectValue />
                            </SelectTrigger>

                            <SelectContent>
                              <SelectItem value={DocumentVisibility.EVERYONE}>
                                <Trans>Everyone can access and view the document</Trans>
                              </SelectItem>
                              <SelectItem value={DocumentVisibility.MANAGER_AND_ABOVE}>
                                <Trans>Only managers and above can access and view the document</Trans>
                              </SelectItem>
                              <SelectItem value={DocumentVisibility.ADMIN}>
                                <Trans>Only admins can access and view the document</Trans>
                              </SelectItem>

                              {canInherit && (
                                <SelectItem value={'-1'}>
                                  <Trans>Inherit from organisation</Trans>
                                </SelectItem>
                              )}
                            </SelectContent>
                          </Select>
                        </FormControl>
                      </InheritableField>
                    )}
                  />
                )}

                <FormField
                  control={form.control}
                  name="documentLanguage"
                  render={({ field }) => (
                    <InheritableField
                      className="flex-1"
                      canInherit={canInherit}
                      isInherited={field.value === null}
                      label={
                        <FieldLabelWithTooltip
                          label={<Trans>Default Document Language</Trans>}
                          tooltip={
                            <Trans>
                              Controls the default language of an uploaded document. This will be used as the language
                              in email communications with the recipients.
                            </Trans>
                          }
                        />
                      }
                      testId="document-language"
                    >
                      <FormControl>
                        <Select
                          {...field}
                          value={field.value === null ? '-1' : field.value}
                          onValueChange={(value) => field.onChange(value === '-1' ? null : value)}
                        >
                          <SelectTrigger
                            className="bg-background text-muted-foreground"
                            data-testid="document-language-trigger"
                          >
                            <SelectValue />
                          </SelectTrigger>

                          <SelectContent>
                            {Object.entries(SUPPORTED_LANGUAGES).map(([code, language]) => (
                              <SelectItem key={code} value={code}>
                                {_(language.full)}
                              </SelectItem>
                            ))}

                            <SelectItem value={'-1'}>
                              <Trans>Inherit from organisation</Trans>
                            </SelectItem>
                          </SelectContent>
                        </Select>
                      </FormControl>
                    </InheritableField>
                  )}
                />

                <FormField
                  control={form.control}
                  name="documentDateFormat"
                  render={({ field }) => (
                    <InheritableField
                      canInherit={canInherit}
                      isInherited={field.value === null}
                      label={<Trans>Default Date Format</Trans>}
                      testId="document-date-format"
                    >
                      <FormControl>
                        <Select
                          value={field.value === null ? '-1' : field.value}
                          onValueChange={(value) => field.onChange(value === '-1' ? null : value)}
                        >
                          <SelectTrigger data-testid="document-date-format-trigger">
                            <SelectValue />
                          </SelectTrigger>

                          <SelectContent>
                            {DATE_FORMATS.map((format) => (
                              <SelectItem key={format.key} value={format.value}>
                                {format.label}
                              </SelectItem>
                            ))}

                            {canInherit && (
                              <SelectItem value={'-1'}>
                                <Trans>Inherit from organisation</Trans>
                              </SelectItem>
                            )}
                          </SelectContent>
                        </Select>
                      </FormControl>

                      <FormMessage />
                    </InheritableField>
                  )}
                />

                <FormField
                  control={form.control}
                  name="documentTimezone"
                  render={({ field }) => (
                    <InheritableField
                      canInherit={canInherit}
                      isInherited={field.value === null}
                      label={<Trans>Default Time Zone</Trans>}
                      testId="document-timezone"
                    >
                      <FormControl>
                        <Combobox
                          triggerPlaceholder={canInherit ? t`Inherit from organisation` : t`Local timezone`}
                          placeholder={t`Select a time zone`}
                          options={TIME_ZONES}
                          value={field.value}
                          onChange={(value) => field.onChange(value)}
                          testId="document-timezone-trigger"
                        />
                      </FormControl>

                      <FormMessage />
                    </InheritableField>
                  )}
                />
              </FormGrid>
            </CollapsibleCard>

            <CollapsibleCard
              title={<Trans>Signature, API &amp; AI</Trans>}
              storageKey={canInherit ? 'bchatsign-team-doc-sig-open' : 'bchatsign-org-doc-sig-open'}
              testId="doc-pref-signature-card"
            >
              <FormGrid cols={2}>
                <FormField
                  control={form.control}
                  name="signatureTypes"
                  render={({ field }) => (
                    <InheritableField
                      className="flex-1 md:col-span-2"
                      canInherit={canInherit}
                      isInherited={canInherit && (field.value === null || field.value.length === 0)}
                      label={
                        <FieldLabelWithTooltip
                          label={
                            <span className="flex flex-row items-center">
                              <Trans>Default Signature Settings</Trans>
                              <DocumentSignatureSettingsTooltip />
                            </span>
                          }
                          tooltip={
                            <Trans>Controls which signatures are allowed to be used when signing a document.</Trans>
                          }
                        />
                      }
                      testId="signature-types"
                    >
                      <FormControl>
                        <MultiSelectCombobox
                          options={Object.values(DOCUMENT_SIGNATURE_TYPES).map((option) => ({
                            label: _(option.label),
                            value: option.value,
                          }))}
                          selectedValues={field.value}
                          onChange={field.onChange}
                          className="w-full bg-background"
                          enableSearch={false}
                          emptySelectionPlaceholder={
                            canInherit ? t`Inherit from organisation` : t`Select signature types`
                          }
                          testId="signature-types-trigger"
                        />
                      </FormControl>

                      {form.formState.errors.signatureTypes && <FormMessage />}
                    </InheritableField>
                  )}
                />

                <FormField
                  control={form.control}
                  name="delegateDocumentOwnership"
                  render={({ field }) => (
                    <InheritableField
                      className="flex-1"
                      canInherit={canInherit}
                      isInherited={field.value === null}
                      label={
                        <FieldLabelWithTooltip
                          label={<Trans>Delegate Document Ownership</Trans>}
                          tooltip={
                            <Trans>Enable team API tokens to delegate document ownership to another team member.</Trans>
                          }
                        />
                      }
                      testId="delegate-document-ownership"
                    >
                      <Select
                        {...field}
                        value={field.value === null ? '-1' : field.value.toString()}
                        onValueChange={(value) =>
                          field.onChange(value === 'true' ? true : value === 'false' ? false : null)
                        }
                      >
                        <SelectTrigger className="bg-background text-muted-foreground">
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
                    </InheritableField>
                  )}
                />

                {isAiFeaturesConfigured && (
                  <FormField
                    control={form.control}
                    name="aiFeaturesEnabled"
                    render={({ field }) => (
                      <InheritableField
                        className="flex-1"
                        canInherit={canInherit}
                        isInherited={field.value === null}
                        label={
                          <FieldLabelWithTooltip
                            label={<Trans>AI Features</Trans>}
                            tooltip={
                              <Trans>
                                Enable AI-powered features such as automatic recipient detection. When enabled, document
                                content will be sent to AI providers. We only use providers that do not retain data for
                                training and prefer European regions where available.
                              </Trans>
                            }
                          />
                        }
                        testId="ai-features-enabled"
                      >
                        <FormControl>
                          <Select
                            {...field}
                            value={field.value === null ? '-1' : field.value.toString()}
                            onValueChange={(value) =>
                              field.onChange(value === 'true' ? true : value === 'false' ? false : null)
                            }
                          >
                            <SelectTrigger className="bg-background text-muted-foreground">
                              <SelectValue />
                            </SelectTrigger>

                            <SelectContent>
                              <SelectItem value="true">
                                <Trans>Enabled</Trans>
                              </SelectItem>

                              <SelectItem value="false">
                                <Trans>Disabled</Trans>
                              </SelectItem>

                              {canInherit && (
                                <SelectItem value={'-1'}>
                                  <Trans>Inherit from organisation</Trans>
                                </SelectItem>
                              )}
                            </SelectContent>
                          </Select>
                        </FormControl>
                      </InheritableField>
                    )}
                  />
                )}
              </FormGrid>
            </CollapsibleCard>
          </div>

          <CollapsibleCard
            title={<Trans>Default Recipients</Trans>}
            storageKey={canInherit ? 'bchatsign-team-doc-recipients-open' : 'bchatsign-org-doc-recipients-open'}
            testId="doc-pref-recipients-card"
          >
            <FormField
              control={form.control}
              name="defaultRecipients"
              render={({ field }) => {
                const recipients = field.value ?? [];

                return (
                  <InheritableField
                    className="flex-1"
                    canInherit={canInherit}
                    isInherited={field.value === null}
                    label={<Trans>Default Recipients</Trans>}
                    testId="default-recipients"
                  >
                    <FormGrid cols={canInherit ? 2 : 1}>
                      {canInherit && (
                        <Select
                          value={field.value === null ? '-1' : '0'}
                          onValueChange={(value) => field.onChange(value === '-1' ? null : [])}
                        >
                          <SelectTrigger>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value={'-1'}>
                              <Trans>Inherit from organisation</Trans>
                            </SelectItem>
                            <SelectItem value={'0'}>
                              <Trans>Override organisation settings</Trans>
                            </SelectItem>
                          </SelectContent>
                        </Select>
                      )}

                      {(field.value !== null || !canInherit) && (
                        <DefaultRecipientsMultiSelectCombobox
                          listValues={recipients}
                          onChange={field.onChange}
                          organisationId={!canInherit ? currentOrganisation.id : undefined}
                          teamId={canInherit ? optionalTeam?.id : undefined}
                        />
                      )}
                    </FormGrid>

                    {(field.value !== null || !canInherit) && recipients.length > 0 && (
                      <div className="mt-2 grid grid-cols-1 gap-2 md:grid-cols-2">
                        {recipients.map((recipient, index) => (
                          <div
                            key={recipient.email}
                            className="flex items-center justify-between gap-3 rounded-lg border border-border/80 bg-background/60 p-2.5"
                          >
                            <AvatarWithText
                              avatarFallback={recipientAbbreviation(recipient)}
                              primaryText={
                                <span className="font-medium text-sm">{recipient.name || recipient.email}</span>
                              }
                              secondaryText={
                                recipient.name ? (
                                  <span className="text-muted-foreground text-xs">{recipient.email}</span>
                                ) : undefined
                              }
                              className="min-w-0 flex-1"
                            />
                            <div className="flex shrink-0 items-center gap-2">
                              <RecipientRoleSelect
                                value={recipient.role}
                                onValueChange={(role: RecipientRole) => {
                                  field.onChange(
                                    recipients.map((recipient, idx) =>
                                      idx === index ? { ...recipient, role } : recipient,
                                    ),
                                  );
                                }}
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    <FormDescription className="text-xs">
                      <Trans>Recipients that will be automatically added to new documents.</Trans>
                    </FormDescription>
                  </InheritableField>
                );
              }}
            />
          </CollapsibleCard>

          <FormStickySaveBar
            isDirty={form.formState.isDirty}
            isSubmitting={form.formState.isSubmitting}
            onReset={() => form.reset()}
            resetToDefaults={
              isResetToDefaultsVisible ? (
                <DocumentPreferencesResetDialog
                  isSubmitting={form.formState.isSubmitting}
                  onReset={handleResetToDefaults}
                  showAiFeatures={isAiFeaturesConfigured}
                  showDocumentVisibility={!isPersonalLayoutMode}
                />
              ) : undefined
            }
          />
        </fieldset>
      </form>
    </Form>
  );
};
