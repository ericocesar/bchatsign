import { AppError } from '@bchatsign/lib/errors/app-error';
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
import { Trans, useLingui } from '@lingui/react/macro';
import { AlertTriangleIcon, Trash2Icon } from 'lucide-react';
import { useState } from 'react';

export type SigningCertificateDeleteDialogProps = {
  scope: 'global' | 'organisation';
  hasFallbackConfigured: boolean;
  onDelete: () => Promise<void>;
  disabled?: boolean;
};

export const SigningCertificateDeleteDialog = ({
  scope,
  hasFallbackConfigured,
  onDelete,
  disabled = false,
}: SigningCertificateDeleteDialogProps) => {
  const { t } = useLingui();

  const [open, setOpen] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const onConfirmDelete = async () => {
    if (!confirmed) {
      return;
    }

    setIsDeleting(true);
    setErrorMessage(null);

    try {
      await onDelete();
      setConfirmed(false);
      setOpen(false);
    } catch (err) {
      const appError = AppError.parseError(err);
      setErrorMessage(appError.userMessage || t`Unable to remove the signing certificate right now.`);
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (isDeleting) {
          return;
        }

        setOpen(nextOpen);

        if (!nextOpen) {
          setConfirmed(false);
          setErrorMessage(null);
        }
      }}
    >
      <DialogTrigger asChild>
        <Button variant="destructive" disabled={disabled}>
          <Trash2Icon className="mr-2 h-4 w-4" />
          <Trans>Remove certificate</Trans>
        </Button>
      </DialogTrigger>

      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            <Trans>Remove signing certificate</Trans>
          </DialogTitle>
          <DialogDescription>
            {scope === 'organisation' ? (
              hasFallbackConfigured ? (
                <Trans>
                  Removing this organisation certificate clears its encrypted private key from the database. New
                  documents will automatically fall back to the global instance certificate.
                </Trans>
              ) : (
                <Trans>
                  Removing this organisation certificate clears its encrypted private key from the database. No global
                  fallback certificate is configured, so document sealing will fail until another certificate is set.
                </Trans>
              )
            ) : hasFallbackConfigured ? (
              <Trans>
                Removing this global certificate clears its encrypted private key from the database. Sealing will fall
                back to the server file or environment variable.
              </Trans>
            ) : (
              <Trans>
                Removing this global certificate clears its encrypted private key from the database. No fallback file is
                configured, so document sealing will be unavailable until a new certificate is uploaded.
              </Trans>
            )}
          </DialogDescription>
        </DialogHeader>

        {errorMessage && (
          <Alert variant="destructive">
            <AlertTriangleIcon className="h-4 w-4" />
            <AlertTitle>
              <Trans>Removal failed</Trans>
            </AlertTitle>
            <AlertDescription>{errorMessage}</AlertDescription>
          </Alert>
        )}

        <label className="flex cursor-pointer items-start space-x-3 rounded-md border p-3">
          <Checkbox
            checked={confirmed}
            onCheckedChange={(checked) => setConfirmed(checked === true)}
            disabled={isDeleting}
          />
          <span className="text-sm leading-snug">
            <Trans>I confirm that I want to permanently remove the active certificate and its encrypted key.</Trans>
          </span>
        </label>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => setOpen(false)} disabled={isDeleting}>
            <Trans>Cancel</Trans>
          </Button>
          <Button
            type="button"
            variant="destructive"
            onClick={() => void onConfirmDelete()}
            disabled={!confirmed || isDeleting}
            loading={isDeleting}
          >
            <Trans>Remove certificate</Trans>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
