import { useCurrentOrganisation } from '@bchatsign/lib/client-only/providers/organisation';
import { NEXT_PUBLIC_WEBAPP_URL } from '@bchatsign/lib/constants/app';
import {
  BRANDING_LOGO_ALLOWED_TYPES,
  BRANDING_LOGO_MAX_SIZE_BYTES,
  BRANDING_LOGO_MAX_SIZE_MB,
} from '@bchatsign/lib/constants/branding';
import { DEFAULT_BRAND_COLORS, DEFAULT_BRAND_RADIUS } from '@bchatsign/lib/constants/theme';
import { ZCssVarsSchema } from '@bchatsign/lib/types/css-vars';
import { normalizeBrandingColors } from '@bchatsign/lib/utils/normalize-branding-colors';
import { cn } from '@bchatsign/ui/lib/utils';
import { Button } from '@bchatsign/ui/primitives/button';
import { CollapsibleCard } from '@bchatsign/ui/primitives/collapsible-card';
import { ColorPicker } from '@bchatsign/ui/primitives/color-picker';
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
import { Textarea } from '@bchatsign/ui/primitives/textarea';
import { zodResolver } from '@hookform/resolvers/zod';
import { msg } from '@lingui/core/macro';
import { Trans, useLingui } from '@lingui/react/macro';
import type { TeamGlobalSettings } from '@prisma/client';
import { Loader } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';

import { BrandingPreferencesResetDialog } from '~/components/dialogs/branding-preferences-reset-dialog';
import { useOptionalCurrentTeam } from '~/providers/team';
import { useCspNonce } from '~/utils/nonce';

import { FormStickySaveBar } from './form-sticky-save-bar';
import { InheritableField } from './inheritable-field';

const ZBrandingPreferencesFormSchema = z.object({
  brandingEnabled: z.boolean().nullable(),
  brandingLogo: z
    .instanceof(File)
    .refine(
      (file) => file.size <= BRANDING_LOGO_MAX_SIZE_BYTES,
      msg`File size must be less than ${BRANDING_LOGO_MAX_SIZE_MB}MB`,
    )
    .refine(
      (file) => BRANDING_LOGO_ALLOWED_TYPES.includes(file.type),
      msg`Only .jpg, .png, and .webp files are accepted`,
    )
    .nullish(),
  brandingUrl: z.string().url(msg`Please enter a valid URL`).optional().or(z.literal('')),
  brandingCompanyDetails: z.string().max(500, msg`Brand details must be less than 500 characters`).optional(),
  brandingColors: ZCssVarsSchema.default({}),
  brandingCss: z.string().max(10_000, msg`Custom CSS must be less than 10,000 characters`).default(''),
});

export type TBrandingPreferencesFormSchema = z.infer<typeof ZBrandingPreferencesFormSchema>;

type SettingsSubset = Pick<
  TeamGlobalSettings,
  'brandingEnabled' | 'brandingLogo' | 'brandingUrl' | 'brandingCompanyDetails' | 'brandingColors' | 'brandingCss'
>;

export type BrandingPreferencesFormProps = {
  canInherit?: boolean;
  hasAdvancedBranding: boolean;
  settings: SettingsSubset;
  onFormSubmit: (data: TBrandingPreferencesFormSchema) => Promise<void>;
  context: 'Team' | 'Organisation';
};

export function BrandingPreferencesForm({
  canInherit = false,
  hasAdvancedBranding,
  settings,
  onFormSubmit,
  context,
}: BrandingPreferencesFormProps) {
  const { t } = useLingui();
  const nonce = useCspNonce();

  const team = useOptionalCurrentTeam();
  const organisation = useCurrentOrganisation();

  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [hasLoadedPreview, setHasLoadedPreview] = useState(false);
  const [colorPickerKey, setColorPickerKey] = useState(0);

  const parsedColors = ZCssVarsSchema.safeParse(settings.brandingColors);
  const initialColors = parsedColors.success ? parsedColors.data : {};

  // The saved state the form maps to. Used both as the reactive `values` source and as
  // the explicit target for a Reset (see handleReset).
  const savedValues: TBrandingPreferencesFormSchema = {
    brandingEnabled: settings.brandingEnabled ?? null,
    brandingUrl: settings.brandingUrl ?? '',
    brandingLogo: undefined,
    brandingCompanyDetails: settings.brandingCompanyDetails ?? '',
    brandingColors: initialColors,
    brandingCss: settings.brandingCss ?? '',
  };

  const form = useForm<TBrandingPreferencesFormSchema>({
    values: savedValues,
    resolver: zodResolver(ZBrandingPreferencesFormSchema),
  });

  const isBrandingEnabled = form.watch('brandingEnabled');

  const hasResetBrandingColors =
    settings.brandingColors === null ||
    settings.brandingColors === undefined ||
    (parsedColors.success && normalizeBrandingColors(parsedColors.data) === null);

  // Only show the reset action when the saved settings actually differ from the
  // defaults, so it never renders as a pointless disabled button.
  const isResetToDefaultsVisible =
    settings.brandingEnabled !== (canInherit ? null : false) ||
    !!settings.brandingLogo ||
    !!settings.brandingUrl ||
    !!settings.brandingCompanyDetails ||
    !!settings.brandingCss ||
    !hasResetBrandingColors;

  const handleResetToDefaults = async () => {
    const data: TBrandingPreferencesFormSchema = {
      brandingEnabled: canInherit ? null : false,
      brandingLogo: null,
      brandingUrl: '',
      brandingCompanyDetails: '',
      brandingColors: {},
      brandingCss: '',
    };

    await onFormSubmit(data);

    if (previewUrl.startsWith('blob:')) {
      URL.revokeObjectURL(previewUrl);
    }

    setPreviewUrl('');
    setColorPickerKey((key) => key + 1);
    form.reset(data);
  };

  const getSavedLogoPreviewUrl = () => {
    if (!settings.brandingLogo) {
      return '';
    }

    const file = JSON.parse(settings.brandingLogo);

    if (!('type' in file) || !('data' in file)) {
      return '';
    }

    const logoUrl =
      context === 'Team'
        ? `${NEXT_PUBLIC_WEBAPP_URL()}/api/branding/logo/team/${team?.id}`
        : `${NEXT_PUBLIC_WEBAPP_URL()}/api/branding/logo/organisation/${organisation?.id}`;

    return `${logoUrl}?v=${Date.now()}`;
  };

  useEffect(() => {
    const savedLogoPreviewUrl = getSavedLogoPreviewUrl();

    if (savedLogoPreviewUrl) {
      setPreviewUrl(savedLogoPreviewUrl);
    }

    setHasLoadedPreview(true);
  }, [settings.brandingLogo]);

  // Reset the form to the saved values. The form is driven by the `values` prop (no
  // `defaultValues`), so `reset()` with no argument doesn't re-baseline the dirty check;
  // passing the saved values clears the per-field dirty tracking (dirtyFields).
  const handleReset = () => {
    setPreviewUrl(getSavedLogoPreviewUrl());
    form.reset(savedValues);
  };

  // `formState.isDirty` is unreliable for a `values`-driven form: after a reset (or a
  // save + refetch) it can stay true even though every field already matches its saved
  // value and `dirtyFields` is empty. Derive the flag from `dirtyFields` instead so the
  // sticky save bar reliably disappears.
  const hasUnsavedChanges = Object.keys(form.formState.dirtyFields).length > 0;

  // Re-baseline the form to the just-saved state after a successful submit. The `values`
  // prop re-syncs most fields once the route refetches, but write-only fields (the logo
  // is a File that isn't reflected back into `values`) would otherwise stay dirty and
  // keep the save bar visible. Relies on the page handler rethrowing on error so we only
  // re-baseline on success.
  const handleFormSubmit = form.handleSubmit(async (data) => {
    try {
      await onFormSubmit(data);
    } catch {
      return;
    }

    form.reset(form.getValues());
  });

  // Cleanup ObjectURL on unmount or when previewUrl changes
  useEffect(() => {
    return () => {
      if (previewUrl.startsWith('blob:')) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [previewUrl]);

  return (
    <Form {...form}>
      <form onSubmit={handleFormSubmit}>
        <fieldset className="flex h-full flex-col gap-3" disabled={form.formState.isSubmitting}>
          <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
            <CollapsibleCard
              title={<Trans>Branding &amp; Identity</Trans>}
              storageKey={canInherit ? 'bchatsign-team-branding-id-open' : 'bchatsign-org-branding-id-open'}
              testId="branding-identity-card"
            >
              <FormGrid cols={2}>
                <FormField
                  control={form.control}
                  name="brandingEnabled"
                  render={({ field }) => (
                    <InheritableField
                      className="flex-1"
                      canInherit={canInherit}
                      isInherited={field.value === null}
                      label={
                        <FieldLabelWithTooltip
                          label={<Trans>Enable Custom Branding</Trans>}
                          tooltip={
                            context === 'Team' ? (
                              <Trans>Enable custom branding for all documents in this team</Trans>
                            ) : (
                              <Trans>Enable custom branding for all documents in this organisation</Trans>
                            )
                          }
                        />
                      }
                      testId="branding-enabled"
                    >
                      <FormControl>
                        <Select
                          {...field}
                          value={field.value === null ? '-1' : field.value.toString()}
                          onValueChange={(value) =>
                            field.onChange(value === 'true' ? true : value === 'false' ? false : null)
                          }
                        >
                          <SelectTrigger className="bg-background text-muted-foreground" data-testid="enable-branding">
                            <SelectValue />
                          </SelectTrigger>

                          <SelectContent className="z-[9999]">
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
                    </InheritableField>
                  )}
                />

                <FormField
                  control={form.control}
                  name="brandingUrl"
                  render={({ field }) => (
                    <InheritableField
                      className="flex-1"
                      canInherit={canInherit}
                      isInherited={!field.value}
                      label={
                        <FieldLabelWithTooltip
                          label={<Trans>Brand Website</Trans>}
                          tooltip={
                            <>
                              <Trans>Your brand website URL</Trans>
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
                      testId="branding-url"
                    >
                      <FormControl>
                        <Input type="url" placeholder="https://example.com" disabled={!isBrandingEnabled} {...field} />
                      </FormControl>

                      <FormMessage />
                    </InheritableField>
                  )}
                />

                <FormField
                  control={form.control}
                  name="brandingCompanyDetails"
                  render={({ field }) => (
                    <InheritableField
                      className="flex-1 md:col-span-2"
                      canInherit={canInherit}
                      isInherited={!field.value}
                      label={
                        <FieldLabelWithTooltip
                          label={<Trans>Brand Details</Trans>}
                          tooltip={
                            <>
                              <Trans>Additional brand information to display at the bottom of emails</Trans>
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
                      testId="branding-company-details"
                    >
                      <FormControl>
                        <Textarea
                          placeholder={t`Enter your brand details`}
                          className="min-h-[88px] resize-y"
                          disabled={!isBrandingEnabled}
                          {...field}
                        />
                      </FormControl>

                      <FormMessage />
                    </InheritableField>
                  )}
                />
              </FormGrid>
            </CollapsibleCard>

            <CollapsibleCard
              title={<Trans>Branding Logo</Trans>}
              storageKey={canInherit ? 'bchatsign-team-branding-logo-open' : 'bchatsign-org-branding-logo-open'}
              testId="branding-logo-card"
            >
              <div className="relative flex w-full flex-col gap-3">
                {!isBrandingEnabled && <div className="absolute inset-0 z-30 rounded-lg bg-background/60" />}

                <FormField
                  control={form.control}
                  name="brandingLogo"
                  render={({ field: { value: _value, onChange, ...field } }) => (
                    <InheritableField
                      className="flex-1"
                      canInherit={canInherit}
                      isInherited={!previewUrl}
                      label={
                        <FieldLabelWithTooltip
                          label={<Trans>Branding Logo</Trans>}
                          tooltip={
                            <>
                              <Trans>Upload your brand logo (max 5MB, JPG, PNG, or WebP)</Trans>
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
                      testId="branding-logo"
                    >
                      <div className="flex flex-col gap-3">
                        <div className="relative h-32 w-full overflow-hidden rounded-lg border border-border bg-background">
                          {previewUrl ? (
                            <img src={previewUrl} alt="Logo preview" className="h-full w-full object-contain p-3" />
                          ) : (
                            <div className="relative flex h-full w-full items-center justify-center bg-muted/20 text-muted-foreground text-sm dark:bg-muted">
                              <Trans>Please upload a logo</Trans>

                              {!hasLoadedPreview && (
                                <div className="absolute inset-0 z-[999] flex items-center justify-center bg-muted dark:bg-muted">
                                  <Loader className="h-6 w-6 animate-spin text-muted-foreground" />
                                </div>
                              )}
                            </div>
                          )}
                        </div>

                        <div className="relative">
                          <FormControl className="relative">
                            <Input
                              type="file"
                              accept={BRANDING_LOGO_ALLOWED_TYPES.join(',')}
                              disabled={!isBrandingEnabled}
                              onChange={(e) => {
                                const file = e.target.files?.[0];

                                if (file) {
                                  if (previewUrl.startsWith('blob:')) {
                                    URL.revokeObjectURL(previewUrl);
                                  }

                                  const objectUrl = URL.createObjectURL(file);

                                  setPreviewUrl(objectUrl);

                                  onChange(file);
                                }
                              }}
                              className={cn(
                                'h-auto p-1.5 text-xs',
                                'file:text-primary hover:file:bg-primary/90',
                                'file:mr-3 file:cursor-pointer file:rounded-md file:border-0',
                                'file:px-2.5 file:py-1.5 file:font-medium',
                                'file:bg-primary file:text-primary-foreground',
                                !isBrandingEnabled && 'cursor-not-allowed',
                              )}
                              {...field}
                            />
                          </FormControl>

                          <div className="absolute top-0 right-2 inline-flex h-full items-center justify-center">
                            <Button
                              type="button"
                              variant="link"
                              size="sm"
                              className="text-destructive text-xs"
                              onClick={() => {
                                setPreviewUrl('');
                                onChange(null);
                              }}
                            >
                              <Trans>Remove</Trans>
                            </Button>
                          </div>
                        </div>

                        <FormMessage />
                      </div>
                    </InheritableField>
                  )}
                />
              </div>
            </CollapsibleCard>
          </div>

          {hasAdvancedBranding && (
            <>
              <CollapsibleCard
                title={<Trans>Brand Colours</Trans>}
                description={<Trans>Customise the colours used on your signing pages.</Trans>}
                storageKey={canInherit ? 'bchatsign-team-branding-colors-open' : 'bchatsign-org-branding-colors-open'}
                testId="branding-colors-card"
              >
                <div className="relative">
                  {!isBrandingEnabled && <div className="absolute inset-0 z-30 rounded-lg bg-background/60" />}

                  <FormGrid cols={3}>
                    <FormField
                      control={form.control}
                      name="brandingColors.background"
                      render={({ field }) => (
                        <FormItem className="space-y-1.5">
                          <FormLabel>
                            <FieldLabelWithTooltip
                              label={<Trans>Background</Trans>}
                              tooltip={<Trans>Base background colour.</Trans>}
                            />
                          </FormLabel>
                          <FormControl>
                            <ColorPicker
                              key={`background-${colorPickerKey}`}
                              nonce={nonce}
                              value={field.value ?? ''}
                              defaultValue={DEFAULT_BRAND_COLORS.background}
                              onChange={(color) => field.onChange(color)}
                            />
                          </FormControl>
                        </FormItem>
                      )}
                    />

                    <FormField
                      control={form.control}
                      name="brandingColors.foreground"
                      render={({ field }) => (
                        <FormItem className="space-y-1.5">
                          <FormLabel>
                            <FieldLabelWithTooltip
                              label={<Trans>Foreground</Trans>}
                              tooltip={<Trans>Base text colour.</Trans>}
                            />
                          </FormLabel>
                          <FormControl>
                            <ColorPicker
                              key={`foreground-${colorPickerKey}`}
                              nonce={nonce}
                              value={field.value ?? ''}
                              defaultValue={DEFAULT_BRAND_COLORS.foreground}
                              onChange={(color) => field.onChange(color)}
                            />
                          </FormControl>
                        </FormItem>
                      )}
                    />

                    <FormField
                      control={form.control}
                      name="brandingColors.primary"
                      render={({ field }) => (
                        <FormItem className="space-y-1.5">
                          <FormLabel>
                            <FieldLabelWithTooltip
                              label={<Trans>Primary</Trans>}
                              tooltip={<Trans>Primary action colour.</Trans>}
                            />
                          </FormLabel>
                          <FormControl>
                            <ColorPicker
                              key={`primary-${colorPickerKey}`}
                              nonce={nonce}
                              value={field.value ?? ''}
                              defaultValue={DEFAULT_BRAND_COLORS.primary}
                              onChange={(color) => field.onChange(color)}
                            />
                          </FormControl>
                        </FormItem>
                      )}
                    />

                    <FormField
                      control={form.control}
                      name="brandingColors.primaryForeground"
                      render={({ field }) => (
                        <FormItem className="space-y-1.5">
                          <FormLabel>
                            <FieldLabelWithTooltip
                              label={<Trans>Primary Foreground</Trans>}
                              tooltip={<Trans>Text colour on primary buttons.</Trans>}
                            />
                          </FormLabel>
                          <FormControl>
                            <ColorPicker
                              key={`primary-foreground-${colorPickerKey}`}
                              nonce={nonce}
                              value={field.value ?? ''}
                              defaultValue={DEFAULT_BRAND_COLORS.primaryForeground}
                              onChange={(color) => field.onChange(color)}
                            />
                          </FormControl>
                        </FormItem>
                      )}
                    />

                    <FormField
                      control={form.control}
                      name="brandingColors.border"
                      render={({ field }) => (
                        <FormItem className="space-y-1.5">
                          <FormLabel>
                            <FieldLabelWithTooltip
                              label={<Trans>Border</Trans>}
                              tooltip={<Trans>Default border colour.</Trans>}
                            />
                          </FormLabel>
                          <FormControl>
                            <ColorPicker
                              key={`border-${colorPickerKey}`}
                              nonce={nonce}
                              value={field.value ?? ''}
                              defaultValue={DEFAULT_BRAND_COLORS.border}
                              onChange={(color) => field.onChange(color)}
                            />
                          </FormControl>
                        </FormItem>
                      )}
                    />

                    <FormField
                      control={form.control}
                      name="brandingColors.ring"
                      render={({ field }) => (
                        <FormItem className="space-y-1.5">
                          <FormLabel>
                            <FieldLabelWithTooltip
                              label={<Trans>Ring</Trans>}
                              tooltip={<Trans>Focus ring colour.</Trans>}
                            />
                          </FormLabel>
                          <FormControl>
                            <ColorPicker
                              key={`ring-${colorPickerKey}`}
                              nonce={nonce}
                              value={field.value ?? ''}
                              defaultValue={DEFAULT_BRAND_COLORS.ring}
                              onChange={(color) => field.onChange(color)}
                            />
                          </FormControl>
                        </FormItem>
                      )}
                    />

                    <FormField
                      control={form.control}
                      name="brandingColors.radius"
                      render={({ field }) => (
                        <FormItem className="space-y-1.5 md:col-span-2 xl:col-span-1">
                          <FormLabel>
                            <FieldLabelWithTooltip
                              label={<Trans>Border Radius</Trans>}
                              tooltip={<Trans>Border radius size in REM units (e.g. 0.5rem).</Trans>}
                            />
                          </FormLabel>
                          <FormControl>
                            <Input
                              type="text"
                              placeholder={DEFAULT_BRAND_RADIUS}
                              value={field.value ?? ''}
                              onChange={(e) => field.onChange(e.target.value)}
                            />
                          </FormControl>

                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  </FormGrid>
                </div>
              </CollapsibleCard>

              <CollapsibleCard
                title={<Trans>Advanced — Custom CSS</Trans>}
                defaultOpen={false}
                collapsedSummary={form.watch('brandingCss') ? 'CSS configurado' : 'Nenhum CSS'}
                storageKey={canInherit ? 'bchatsign-team-branding-css-open' : 'bchatsign-org-branding-css-open'}
                testId="branding-css-card"
              >
                <div className="relative">
                  {!isBrandingEnabled && <div className="absolute inset-0 z-30 rounded-lg bg-background/60" />}

                  <FormField
                    control={form.control}
                    name="brandingCss"
                    render={({ field }) => (
                      <FormItem className="flex-1">
                        <FormControl>
                          <Textarea
                            placeholder={`/* Write CSS targeting your signing pages. Selectors are scoped automatically. */
.my-button {
  background: red;
}`}
                            className="min-h-[180px] font-mono text-xs"
                            {...field}
                            value={field.value ?? ''}
                          />
                        </FormControl>

                        <FormDescription className="text-xs">
                          <Trans>
                            Custom CSS is sanitised on save. Layout-breaking properties, remote URLs, and
                            pseudo-elements are stripped automatically. Any rules dropped during sanitisation will be
                            shown after you save.
                          </Trans>
                        </FormDescription>

                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>
              </CollapsibleCard>
            </>
          )}

          <FormStickySaveBar
            isDirty={hasUnsavedChanges}
            isSubmitting={form.formState.isSubmitting}
            onReset={handleReset}
            resetToDefaults={
              isResetToDefaultsVisible ? (
                <BrandingPreferencesResetDialog
                  hasAdvancedBranding={hasAdvancedBranding}
                  isSubmitting={form.formState.isSubmitting}
                  onReset={handleResetToDefaults}
                />
              ) : undefined
            }
          />
        </fieldset>
      </form>
    </Form>
  );
}
