import { AppError, AppErrorCode } from '@bchatsign/lib/errors/app-error';
import type { TUploadSigningCertificateResponse } from '@bchatsign/trpc/server/signing-certificate.types';
import { Alert, AlertDescription, AlertTitle } from '@bchatsign/ui/primitives/alert';
import { Button } from '@bchatsign/ui/primitives/button';
import { Checkbox } from '@bchatsign/ui/primitives/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@bchatsign/ui/primitives/dialog';
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@bchatsign/ui/primitives/form/form';
import { Input } from '@bchatsign/ui/primitives/input';
import { PasswordInput } from '@bchatsign/ui/primitives/password-input';
import { zodResolver } from '@hookform/resolvers/zod';
import { Trans, useLingui } from '@lingui/react/macro';
import { AlertTriangleIcon, UploadIcon } from 'lucide-react';
import { type ChangeEvent, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';

const MAX_CERT_BYTES = 256 * 1024;

const ZUploadCertificateFormSchema = z.object({
  label: z.string().max(120).optional(),
  passphrase: z.string().max(512),
  confirm: z.boolean().refine((value) => value === true, {
    message: 'You must confirm before uploading.',
  }),
});

type TUploadCertificateFormValues = z.infer<typeof ZUploadCertificateFormSchema>;

export type SigningCertificateUploadInput = {
  fileName: string;
  p12Base64: string;
  passphrase: string;
  label?: string;
  confirm: true;
};

export type SigningCertificateUploadDialogProps = {
  scopeLabel: string;
  isReplacing: boolean;
  disabled?: boolean;
  onUpload: (input: SigningCertificateUploadInput) => Promise<TUploadSigningCertificateResponse>;
  trigger?: React.ReactNode;
};

const readFileAsBase64 = (file: File): Promise<string> => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();

    reader.onload = () => {
      const result = reader.result;

      if (typeof result !== 'string') {
        reject(new Error('Failed to read certificate file.'));
        return;
      }

      const base64Index = result.indexOf(',');
      resolve(base64Index >= 0 ? result.slice(base64Index + 1) : result);
    };

    reader.onerror = () => {
      reject(new Error('Failed to read certificate file.'));
    };

    reader.readAsDataURL(file);
  });
};

export const SigningCertificateUploadDialog = ({
  scopeLabel,
  isReplacing,
  disabled = false,
  onUpload,
  trigger,
}: SigningCertificateUploadDialogProps) => {
  const { t } = useLingui();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [open, setOpen] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const form = useForm<TUploadCertificateFormValues>({
    resolver: zodResolver(ZUploadCertificateFormSchema),
    defaultValues: {
      label: '',
      passphrase: '',
      confirm: false,
    },
  });

  const resetDialogState = () => {
    form.reset({
      label: '',
      passphrase: '',
      confirm: false,
    });
    setSelectedFile(null);
    setFileError(null);
    setSubmitError(null);

    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const onFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    setSubmitError(null);
    setFileError(null);

    const file = event.target.files?.[0] ?? null;

    if (!file) {
      setSelectedFile(null);
      return;
    }

    const lowerName = file.name.toLowerCase();

    if (!lowerName.endsWith('.p12') && !lowerName.endsWith('.pfx')) {
      setSelectedFile(null);
      setFileError(t`Please select a .p12 or .pfx certificate file.`);
      return;
    }

    if (file.size === 0) {
      setSelectedFile(null);
      setFileError(t`The selected file is empty.`);
      return;
    }

    if (file.size > MAX_CERT_BYTES) {
      setSelectedFile(null);
      setFileError(t`Certificate file exceeds the 256 KB limit.`);
      return;
    }

    setSelectedFile(file);
  };

  const mapUploadErrorMessage = (err: unknown): string => {
    const appError = AppError.parseError(err);

    if (appError.code === AppErrorCode.INVALID_CERTIFICATE_PASSPHRASE) {
      return t`Incorrect certificate passphrase. Check the password and try again.`;
    }

    if (appError.code === AppErrorCode.CERTIFICATE_EXPIRED) {
      return t`This certificate has already expired and cannot be uploaded.`;
    }

    if (appError.code === AppErrorCode.CERTIFICATE_NOT_YET_VALID) {
      return t`This certificate is not yet valid. Check the start date or server clock.`;
    }

    if (appError.code === AppErrorCode.CERTIFICATE_KEY_MISMATCH) {
      return t`The primary certificate does not match the private key (inverted chain order). Re-export the .p12/.pfx with the signing certificate first.`;
    }

    if (appError.code === AppErrorCode.CERTIFICATE_TOO_LARGE) {
      return t`Certificate file exceeds the 256 KB limit.`;
    }

    if (appError.code === AppErrorCode.TOO_MANY_REQUESTS) {
      return t`Too many attempts. Please wait a few minutes and try again.`;
    }

    if (appError.code === AppErrorCode.SIGNING_CERTIFICATE_UI_DISABLED) {
      return t`Uploading signing certificates via the UI is disabled in this environment.`;
    }

    return (
      appError.userMessage || t`Unable to validate or save this certificate. Verify the file format and try again.`
    );
  };

  const onFormSubmit = async (values: TUploadCertificateFormValues) => {
    if (!selectedFile) {
      setFileError(t`Select a .p12 or .pfx certificate file.`);
      return;
    }

    setIsSubmitting(true);
    setSubmitError(null);

    try {
      const p12Base64 = await readFileAsBase64(selectedFile);

      await onUpload({
        fileName: selectedFile.name,
        p12Base64,
        passphrase: values.passphrase,
        label: values.label?.trim() || undefined,
        confirm: true,
      });

      resetDialogState();
      setOpen(false);
    } catch (err) {
      setSubmitError(mapUploadErrorMessage(err));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (isSubmitting) {
          return;
        }

        setOpen(nextOpen);

        if (!nextOpen) {
          resetDialogState();
        }
      }}
    >
      <DialogTrigger asChild>
        {trigger ?? (
          <Button disabled={disabled}>
            <UploadIcon className="mr-2 h-4 w-4" />
            {isReplacing ? <Trans>Replace certificate</Trans> : <Trans>Upload certificate</Trans>}
          </Button>
        )}
      </DialogTrigger>

      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {isReplacing ? <Trans>Replace signing certificate</Trans> : <Trans>Upload signing certificate</Trans>}
          </DialogTitle>
          <DialogDescription>
            <Trans>
              Upload a PKCS#12 (.p12 or .pfx) certificate for {scopeLabel}. The file and passphrase are encrypted before
              storage and validated with a test PDF signature before activation.
            </Trans>
          </DialogDescription>
        </DialogHeader>

        <Form {...form}>
          <form onSubmit={form.handleSubmit(onFormSubmit)} className="space-y-4">
            <fieldset disabled={isSubmitting} className="space-y-4">
              {submitError && (
                <Alert variant="destructive">
                  <AlertTriangleIcon className="h-4 w-4" />
                  <AlertTitle>
                    <Trans>Validation failed</Trans>
                  </AlertTitle>
                  <AlertDescription>{submitError}</AlertDescription>
                </Alert>
              )}

              <FormItem>
                <FormLabel>
                  <Trans>Certificate file (.p12 / .pfx)</Trans>
                </FormLabel>
                <FormControl>
                  <Input
                    ref={fileInputRef}
                    type="file"
                    accept=".p12,.pfx,application/x-pkcs12"
                    onChange={onFileChange}
                  />
                </FormControl>
                <FormDescription>
                  {selectedFile ? (
                    <Trans>
                      Selected: {selectedFile.name} ({Math.ceil(selectedFile.size / 1024)} KB)
                    </Trans>
                  ) : (
                    <Trans>Maximum size: 256 KB. Expired certificates are rejected automatically.</Trans>
                  )}
                </FormDescription>
                {fileError && <p className="font-medium text-destructive text-sm">{fileError}</p>}
              </FormItem>

              <FormField
                control={form.control}
                name="passphrase"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>
                      <Trans>Certificate passphrase</Trans>
                    </FormLabel>
                    <FormControl>
                      <PasswordInput
                        {...field}
                        autoComplete="new-password"
                        placeholder={t`Enter certificate password`}
                      />
                    </FormControl>
                    <FormDescription>
                      <Trans>Never returned to the browser or written to logs.</Trans>
                    </FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="label"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>
                      <Trans>Label (optional)</Trans>
                    </FormLabel>
                    <FormControl>
                      <Input {...field} placeholder={t`e.g. e-CNPJ A1 2026-2027`} maxLength={120} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="confirm"
                render={({ field }) => (
                  <FormItem className="flex flex-row items-start space-x-3 space-y-0 rounded-md border p-3">
                    <FormControl>
                      <Checkbox checked={field.value} onCheckedChange={(checked) => field.onChange(checked === true)} />
                    </FormControl>
                    <div className="space-y-1 leading-none">
                      <FormLabel className="font-normal">
                        {isReplacing ? (
                          <Trans>
                            I confirm that this certificate will immediately replace the active one for newly sealed
                            documents.
                          </Trans>
                        ) : (
                          <Trans>
                            I confirm that this certificate will immediately be used to seal newly completed documents.
                          </Trans>
                        )}
                      </FormLabel>
                      <FormMessage />
                    </div>
                  </FormItem>
                )}
              />
            </fieldset>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)} disabled={isSubmitting}>
                <Trans>Cancel</Trans>
              </Button>
              <Button type="submit" loading={isSubmitting} disabled={isSubmitting}>
                {isReplacing ? <Trans>Validate & replace</Trans> : <Trans>Validate & save</Trans>}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
};
