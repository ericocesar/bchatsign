import { AppError } from '@bchatsign/lib/errors/app-error';
import type {
  TPublicSigningCertificateView,
  TSigningCertificateOverviewResponse,
  TTestSigningCertificateResponse,
  TUploadSigningCertificateResponse,
} from '@bchatsign/trpc/server/signing-certificate.types';
import { Alert, AlertDescription, AlertTitle } from '@bchatsign/ui/primitives/alert';
import { Badge } from '@bchatsign/ui/primitives/badge';
import { Button } from '@bchatsign/ui/primitives/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@bchatsign/ui/primitives/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@bchatsign/ui/primitives/table';
import { useToast } from '@bchatsign/ui/primitives/use-toast';
import { Trans, useLingui } from '@lingui/react/macro';
import {
  AlertTriangleIcon,
  CheckIcon,
  CopyIcon,
  FileKey2Icon,
  InfoIcon,
  PlayIcon,
  ShieldAlertIcon,
  ShieldCheckIcon,
} from 'lucide-react';
import { useState } from 'react';

import { SigningCertificateDeleteDialog } from '~/components/dialogs/signing-certificate-delete-dialog';
import {
  SigningCertificateUploadDialog,
  type SigningCertificateUploadInput,
} from '~/components/dialogs/signing-certificate-upload-dialog';

export type SigningCertificateManagerProps = {
  scope: 'global' | 'organisation';
  scopeLabel: string;
  data: TSigningCertificateOverviewResponse;
  onUpload: (input: SigningCertificateUploadInput) => Promise<TUploadSigningCertificateResponse>;
  onDelete: () => Promise<void>;
  onTest: () => Promise<TTestSigningCertificateResponse>;
  onRefresh: () => Promise<void>;
};

export const SigningCertificateManager = ({
  scope,
  scopeLabel,
  data,
  onUpload,
  onDelete,
  onTest,
  onRefresh,
}: SigningCertificateManagerProps) => {
  const { t, i18n } = useLingui();
  const { toast } = useToast();

  const [isTesting, setIsTesting] = useState(false);
  const [testResult, setTestResult] = useState<TTestSigningCertificateResponse | null>(null);
  const [copiedFingerprint, setCopiedFingerprint] = useState(false);

  const isInsecureOrigin =
    typeof window !== 'undefined' &&
    window.location.protocol !== 'https:' &&
    !['localhost', '127.0.0.1'].includes(window.location.hostname);

  const displayedCertificate: TPublicSigningCertificateView | null =
    data.activeCertificate ?? (scope === 'organisation' ? data.inheritedCertificate : null);

  const isUsingOwnDbCertificate =
    scope === 'organisation' ? data.activeSource === 'database_org' : data.activeSource === 'database_global';

  const handleUpload = async (input: SigningCertificateUploadInput) => {
    const result = await onUpload(input);

    setTestResult(null);

    if (result.warnings.length > 0) {
      toast({
        title: t`Signing certificate saved with warnings`,
        description: result.warnings.join(' '),
      });
    } else {
      toast({
        title: t`Signing certificate saved`,
        description: t`Verified and activated immediately for new documents.`,
      });
    }

    await onRefresh();
    return result;
  };

  const handleDelete = async () => {
    await onDelete();
    setTestResult(null);

    toast({
      title: t`Signing certificate removed`,
      description: t`The encrypted private key has been cleared from the database.`,
    });

    await onRefresh();
  };

  const handleTest = async () => {
    setIsTesting(true);

    try {
      const result = await onTest();
      setTestResult(result);

      if (result.success) {
        toast({
          title: t`Test signing succeeded`,
          description: t`Signed a test PDF in ${result.durationMs} ms.`,
        });
      } else {
        toast({
          title: t`Test signing reported issues`,
          description: result.warnings.join(' '),
          variant: 'destructive',
        });
      }
    } catch (err) {
      const appError = AppError.parseError(err);

      toast({
        title: t`Test signing failed`,
        description: appError.userMessage || t`Unable to sign a test PDF with the active certificate.`,
        variant: 'destructive',
      });
    } finally {
      setIsTesting(false);
    }
  };

  const copyFingerprint = async (fingerprint: string) => {
    try {
      await navigator.clipboard.writeText(fingerprint);
      setCopiedFingerprint(true);
      setTimeout(() => setCopiedFingerprint(false), 2000);
    } catch {
      toast({
        title: t`Unable to copy fingerprint`,
        variant: 'destructive',
      });
    }
  };

  const renderSourceBadge = (source: TSigningCertificateOverviewResponse['activeSource']) => {
    if (source === 'database_org') {
      return (
        <Badge variant="secondary">
          <Trans>Organisation (Database)</Trans>
        </Badge>
      );
    }

    if (source === 'database_global') {
      return (
        <Badge variant="secondary">
          {scope === 'organisation' ? <Trans>Inherited global (Database)</Trans> : <Trans>Global (Database)</Trans>}
        </Badge>
      );
    }

    if (source === 'env') {
      return (
        <Badge variant="neutral">
          {scope === 'organisation' ? <Trans>Inherited server fallback</Trans> : <Trans>Server file / Env</Trans>}
        </Badge>
      );
    }

    if (source === 'external_transport') {
      return (
        <Badge variant="secondary">
          <Trans>External ({data.transport})</Trans>
        </Badge>
      );
    }

    return (
      <Badge variant="destructive">
        <Trans>Not configured</Trans>
      </Badge>
    );
  };

  const renderStatusBadge = (certificate: TPublicSigningCertificateView) => {
    if (certificate.status === 'expired') {
      return (
        <Badge variant="destructive">
          <Trans>Expired</Trans>
        </Badge>
      );
    }

    if (certificate.status === 'not_yet_valid') {
      return (
        <Badge variant="destructive">
          <Trans>Not yet valid</Trans>
        </Badge>
      );
    }

    if (certificate.status === 'expiring_soon') {
      return (
        <Badge variant="warning">
          <Trans>Expires in {certificate.daysUntilExpiry} day(s)</Trans>
        </Badge>
      );
    }

    return (
      <Badge variant="default">
        <Trans>Valid ({certificate.daysUntilExpiry} days left)</Trans>
      </Badge>
    );
  };

  const renderChainBadge = (chainStatus: TPublicSigningCertificateView['chainStatus']) => {
    if (chainStatus === 'COMPLETE') {
      return (
        <Badge variant="default">
          <Trans>Complete</Trans>
        </Badge>
      );
    }

    if (chainStatus === 'INCOMPLETE') {
      return (
        <Badge variant="warning">
          <Trans>Incomplete</Trans>
        </Badge>
      );
    }

    if (chainStatus === 'NOT_PROVIDED') {
      return (
        <Badge variant="neutral">
          <Trans>Not bundled</Trans>
        </Badge>
      );
    }

    return (
      <Badge variant="neutral">
        <Trans>Unknown</Trans>
      </Badge>
    );
  };

  return (
    <div className="space-y-6">
      {isInsecureOrigin && (
        <Alert variant="destructive">
          <ShieldAlertIcon className="h-4 w-4" />
          <AlertTitle>
            <Trans>Insecure connection detected</Trans>
          </AlertTitle>
          <AlertDescription>
            <Trans>
              Avoid uploading a private signing certificate over plain HTTP. Serve this application over HTTPS before
              uploading production credentials.
            </Trans>
          </AlertDescription>
        </Alert>
      )}

      {data.transport !== 'local' && (
        <Alert variant="secondary">
          <InfoIcon className="h-4 w-4" />
          <AlertTitle>
            <Trans>External signing transport active</Trans>
          </AlertTitle>
          <AlertDescription>
            <Trans>
              This instance is configured to use the &quot;{data.transport}&quot; signing transport. Local .p12/.pfx
              certificate uploads are disabled.
            </Trans>
          </AlertDescription>
        </Alert>
      )}

      {data.transport === 'local' && data.uiDisabledByEnv && (
        <Alert variant="warning">
          <AlertTriangleIcon className="h-4 w-4" />
          <AlertTitle>
            <Trans>Certificate management disabled by environment</Trans>
          </AlertTitle>
          <AlertDescription>
            <Trans>
              NEXT_PRIVATE_DISABLE_UI_SIGNING_CERTIFICATE is enabled on this server. Uploads and removals via the UI are
              disabled.
            </Trans>
          </AlertDescription>
        </Alert>
      )}

      {displayedCertificate?.status === 'expired' && (
        <Alert variant="destructive" className="border-2 border-red-400">
          <ShieldAlertIcon className="h-5 w-5" />
          <AlertTitle className="font-semibold">
            <Trans>Active signing certificate has EXPIRED</Trans>
          </AlertTitle>
          <AlertDescription>
            <Trans>
              The certificate expired on {i18n.date(displayedCertificate.validTo, { dateStyle: 'long' })}. Document
              sealing will fail until a valid certificate is uploaded.
            </Trans>
          </AlertDescription>
        </Alert>
      )}

      {displayedCertificate?.status === 'not_yet_valid' && (
        <Alert variant="destructive" className="border-2 border-red-400">
          <ShieldAlertIcon className="h-5 w-5" />
          <AlertTitle className="font-semibold">
            <Trans>Active signing certificate is not yet valid</Trans>
          </AlertTitle>
          <AlertDescription>
            <Trans>
              This certificate becomes valid on {i18n.date(displayedCertificate.validFrom, { dateStyle: 'long' })}.
              Check the certificate dates or server clock.
            </Trans>
          </AlertDescription>
        </Alert>
      )}

      {displayedCertificate?.status === 'expiring_soon' && (
        <Alert variant="warning" className="border-2 border-yellow-400">
          <AlertTriangleIcon className="h-5 w-5" />
          <AlertTitle className="font-semibold">
            <Trans>Signing certificate expires soon ({displayedCertificate.daysUntilExpiry} day(s) remaining)</Trans>
          </AlertTitle>
          <AlertDescription>
            <Trans>
              Expires on {i18n.date(displayedCertificate.validTo, { dateStyle: 'long' })}. Renew and upload a new
              certificate before it expires to avoid interrupting document sealing.
            </Trans>
          </AlertDescription>
        </Alert>
      )}

      {displayedCertificate?.chainStatus === 'INCOMPLETE' && (
        <Alert variant="warning">
          <AlertTriangleIcon className="h-4 w-4" />
          <AlertTitle>
            <Trans>Incomplete certificate chain</Trans>
          </AlertTitle>
          <AlertDescription>
            <Trans>
              The certificate chain could not be completed via AIA. Sealing still works, but external validators may
              report an incomplete chain until the intermediate CAs are bundled into the .p12/.pfx file.
            </Trans>
          </AlertDescription>
        </Alert>
      )}

      <Card>
        <CardHeader className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="space-y-1">
            <CardTitle className="flex items-center gap-2 text-xl">
              {displayedCertificate && displayedCertificate.status !== 'expired' ? (
                <ShieldCheckIcon className="h-5 w-5 text-green-600" />
              ) : (
                <FileKey2Icon className="h-5 w-5 text-muted-foreground" />
              )}
              {scope === 'organisation' ? (
                <Trans>Organisation sealing certificate</Trans>
              ) : (
                <Trans>Global sealing certificate</Trans>
              )}
            </CardTitle>
            <CardDescription>
              {scope === 'organisation' ? (
                <Trans>
                  Optionally upload a dedicated .p12/.pfx certificate for documents in this organisation. When not set,
                  documents inherit the global instance certificate.
                </Trans>
              ) : (
                <Trans>
                  Encrypted PKCS#12 certificate used to seal completed documents across the instance (unless an
                  organisation configures its own).
                </Trans>
              )}
            </CardDescription>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {renderSourceBadge(data.activeSource)}
            {displayedCertificate && renderStatusBadge(displayedCertificate)}
          </div>
        </CardHeader>

        <CardContent className="space-y-6">
          {displayedCertificate ? (
            <dl className="grid grid-cols-1 gap-4 rounded-lg border p-4 text-sm md:grid-cols-2">
              <div className="space-y-1 md:col-span-2">
                <dt className="font-medium text-muted-foreground">
                  <Trans>Subject</Trans>
                </dt>
                <dd className="break-all font-mono text-xs">{displayedCertificate.subject}</dd>
              </div>

              <div className="space-y-1 md:col-span-2">
                <dt className="font-medium text-muted-foreground">
                  <Trans>Issuer</Trans>
                </dt>
                <dd className="break-all font-mono text-xs">{displayedCertificate.issuer}</dd>
              </div>

              <div className="space-y-1">
                <dt className="font-medium text-muted-foreground">
                  <Trans>Serial number</Trans>
                </dt>
                <dd className="break-all font-mono text-xs">{displayedCertificate.serialNumber}</dd>
              </div>

              <div className="space-y-1">
                <dt className="font-medium text-muted-foreground">
                  <Trans>Certificate chain</Trans>
                </dt>
                <dd className="flex items-center gap-2">
                  {renderChainBadge(displayedCertificate.chainStatus)}
                  <span className="text-muted-foreground text-xs">
                    <Trans>{displayedCertificate.chainLength} cert(s)</Trans>
                  </span>
                </dd>
              </div>

              <div className="space-y-1">
                <dt className="font-medium text-muted-foreground">
                  <Trans>Valid from</Trans>
                </dt>
                <dd>{i18n.date(displayedCertificate.validFrom, { dateStyle: 'medium', timeStyle: 'short' })}</dd>
              </div>

              <div className="space-y-1">
                <dt className="font-medium text-muted-foreground">
                  <Trans>Valid until</Trans>
                </dt>
                <dd>{i18n.date(displayedCertificate.validTo, { dateStyle: 'medium', timeStyle: 'short' })}</dd>
              </div>

              <div className="space-y-1 md:col-span-2">
                <dt className="font-medium text-muted-foreground">
                  <Trans>Fingerprint (SHA-256)</Trans>
                </dt>
                <dd className="flex items-center gap-2">
                  <code className="break-all rounded bg-muted px-2 py-1 font-mono text-xs">
                    {displayedCertificate.fingerprintSha256}
                  </code>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => void copyFingerprint(displayedCertificate.fingerprintSha256)}
                  >
                    {copiedFingerprint ? (
                      <CheckIcon className="h-4 w-4 text-green-600" />
                    ) : (
                      <CopyIcon className="h-4 w-4" />
                    )}
                  </Button>
                </dd>
              </div>

              {displayedCertificate.label && (
                <div className="space-y-1">
                  <dt className="font-medium text-muted-foreground">
                    <Trans>Label</Trans>
                  </dt>
                  <dd>{displayedCertificate.label}</dd>
                </div>
              )}

              <div className="space-y-1">
                <dt className="font-medium text-muted-foreground">
                  <Trans>File</Trans>
                </dt>
                <dd className="break-all">{displayedCertificate.fileName}</dd>
              </div>

              {displayedCertificate.uploadedBy && (
                <div className="space-y-1">
                  <dt className="font-medium text-muted-foreground">
                    <Trans>Uploaded by</Trans>
                  </dt>
                  <dd>{displayedCertificate.uploadedBy.name || displayedCertificate.uploadedBy.email}</dd>
                </div>
              )}

              {displayedCertificate.activatedAt && (
                <div className="space-y-1">
                  <dt className="font-medium text-muted-foreground">
                    <Trans>Activated at</Trans>
                  </dt>
                  <dd>{i18n.date(displayedCertificate.activatedAt, { dateStyle: 'medium', timeStyle: 'short' })}</dd>
                </div>
              )}
            </dl>
          ) : (
            <Alert variant="warning">
              <AlertTriangleIcon className="h-4 w-4" />
              <AlertTitle>
                <Trans>No signing certificate configured</Trans>
              </AlertTitle>
              <AlertDescription>
                <Trans>Upload a valid .p12 or .pfx certificate to enable cryptographic PDF sealing.</Trans>
              </AlertDescription>
            </Alert>
          )}

          {testResult && (
            <Alert
              variant={testResult.success ? (testResult.warnings.length > 0 ? 'warning' : 'default') : 'destructive'}
            >
              {testResult.success ? <ShieldCheckIcon className="h-4 w-4" /> : <AlertTriangleIcon className="h-4 w-4" />}
              <AlertTitle>
                {testResult.success ? (
                  <Trans>Test signature succeeded ({testResult.durationMs} ms)</Trans>
                ) : (
                  <Trans>Test signature completed with errors</Trans>
                )}
              </AlertTitle>
              <AlertDescription className="space-y-1">
                <p>
                  <Trans>
                    Chain status: {testResult.chainStatus} ({testResult.chainLength} cert(s))
                  </Trans>
                </p>
                {testResult.warnings.map((warning) => (
                  <p key={warning} className="text-xs">
                    {warning}
                  </p>
                ))}
              </AlertDescription>
            </Alert>
          )}

          <div className="flex flex-wrap items-center gap-3">
            {data.uiManagementEnabled && (
              <SigningCertificateUploadDialog
                scopeLabel={scopeLabel}
                isReplacing={isUsingOwnDbCertificate}
                onUpload={handleUpload}
              />
            )}

            {displayedCertificate && data.transport === 'local' && (
              <Button type="button" variant="outline" onClick={() => void handleTest()} loading={isTesting}>
                <PlayIcon className="mr-2 h-4 w-4" />
                <Trans>Test signing</Trans>
              </Button>
            )}

            {data.uiManagementEnabled && isUsingOwnDbCertificate && (
              <SigningCertificateDeleteDialog
                scope={scope}
                hasFallbackConfigured={data.hasFallbackConfigured}
                onDelete={handleDelete}
              />
            )}
          </div>
        </CardContent>
      </Card>

      {data.history.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">
              <Trans>Certificate history</Trans>
            </CardTitle>
            <CardDescription>
              <Trans>
                Public metadata audit log. Encrypted private keys are cleared when a certificate is replaced or removed.
              </Trans>
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>
                    <Trans>Status</Trans>
                  </TableHead>
                  <TableHead>
                    <Trans>Subject / Label</Trans>
                  </TableHead>
                  <TableHead>
                    <Trans>Valid until</Trans>
                  </TableHead>
                  <TableHead>
                    <Trans>Activated</Trans>
                  </TableHead>
                  <TableHead>
                    <Trans>Uploaded by</Trans>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.history.map((item) => (
                  <TableRow key={item.id}>
                    <TableCell>
                      {item.isActive ? (
                        <Badge variant="default">
                          <Trans>Active</Trans>
                        </Badge>
                      ) : (
                        <Badge variant="neutral">
                          <Trans>Retired</Trans>
                        </Badge>
                      )}
                    </TableCell>
                    <TableCell>
                      <div className="max-w-xs truncate font-medium text-sm">{item.label || item.fileName}</div>
                      <div className="max-w-xs truncate font-mono text-muted-foreground text-xs">{item.subject}</div>
                    </TableCell>
                    <TableCell className="text-sm">{i18n.date(item.validTo, { dateStyle: 'medium' })}</TableCell>
                    <TableCell className="text-sm">
                      {item.activatedAt
                        ? i18n.date(item.activatedAt, { dateStyle: 'medium', timeStyle: 'short' })
                        : '-'}
                    </TableCell>
                    <TableCell className="text-sm">
                      {item.uploadedBy ? item.uploadedBy.name || item.uploadedBy.email : '-'}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}
    </div>
  );
};
