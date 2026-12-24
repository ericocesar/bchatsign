import { EnvelopeRenderProvider } from '@bchatsign/lib/client-only/providers/envelope-render-provider';
import { useSession } from '@bchatsign/lib/client-only/providers/session';
import { PDF_VIEWER_ERROR_MESSAGES } from '@bchatsign/lib/constants/pdf-viewer-i18n';
import { DO_NOT_INVALIDATE_QUERY_ON_MUTATION } from '@bchatsign/lib/constants/trpc';
import { mapSecondaryIdToDocumentId } from '@bchatsign/lib/utils/envelope';
import { getDocumentDataUrlForPdfViewer } from '@bchatsign/lib/utils/envelope-download';
import { formatDocumentsPath } from '@bchatsign/lib/utils/teams';
import { DocumentStatus } from '@bchatsign/prisma/generated/types';
import { trpc } from '@bchatsign/trpc/react';
import {
  DocumentReadOnlyFields,
  mapFieldsWithRecipients,
} from '@bchatsign/ui/components/document/document-read-only-fields';
import { Badge } from '@bchatsign/ui/primitives/badge';
import { Button } from '@bchatsign/ui/primitives/button';
import { CollapsibleCard } from '@bchatsign/ui/primitives/collapsible-card';
import { PageToolbar, PageWorkspace, PageWorkspaceBody } from '@bchatsign/ui/primitives/page-workspace';
import { Spinner } from '@bchatsign/ui/primitives/spinner';
import { msg } from '@lingui/core/macro';
import { Plural, Trans, useLingui } from '@lingui/react/macro';
import { ChevronLeftIcon, UsersIcon } from 'lucide-react';
import { useRef } from 'react';
import { Link } from 'react-router';
import { match } from 'ts-pattern';

import { DocumentPageViewButton } from '~/components/general/document/document-page-view-button';
import { DocumentPageViewDropdown } from '~/components/general/document/document-page-view-dropdown';
import { DocumentPageViewInformation } from '~/components/general/document/document-page-view-information';
import { DocumentPageViewRecentActivity } from '~/components/general/document/document-page-view-recent-activity';
import { DocumentPageViewRecipients } from '~/components/general/document/document-page-view-recipients';
import { DocumentRecipientLinkCopyDialog } from '~/components/general/document/document-recipient-link-copy-dialog';
import {
  DocumentStatus as DocumentStatusComponent,
  FRIENDLY_STATUS_MAP,
} from '~/components/general/document/document-status';
import { EnvelopeRendererFileSelector } from '~/components/general/envelope-editor/envelope-file-selector';
import { EnvelopeGenericPageRenderer } from '~/components/general/envelope-editor/envelope-generic-page-renderer';
import { GenericErrorLayout } from '~/components/general/generic-error-layout';
import { EnvelopePdfViewer } from '~/components/general/pdf-viewer/envelope-pdf-viewer';
import PDFViewerLazy from '~/components/general/pdf-viewer/pdf-viewer-lazy';
import { StackAvatarsWithTooltip } from '~/components/general/stack-avatars-with-tooltip';
import { useCurrentTeam } from '~/providers/team';

import type { Route } from './+types/documents.$id._index';

export default function DocumentPage({ params }: Route.ComponentProps) {
  const { t } = useLingui();
  const { user } = useSession();

  const team = useCurrentTeam();
  const pdfScrollRef = useRef<HTMLDivElement>(null);

  const {
    data: envelope,
    isLoading: isLoadingEnvelope,
    isError: isErrorEnvelope,
  } = trpc.envelope.get.useQuery(
    {
      envelopeId: params.id,
    },
    {
      ...DO_NOT_INVALIDATE_QUERY_ON_MUTATION,
    },
  );

  const { data: fieldSignatures } = trpc.envelope.field.getSignatures.useQuery(
    {
      envelopeId: params.id,
    },
    {
      ...DO_NOT_INVALIDATE_QUERY_ON_MUTATION,
      enabled: envelope && envelope.internalVersion === 2 && envelope.status === DocumentStatus.PENDING,
    },
  );

  if (isLoadingEnvelope) {
    return (
      <div className="flex h-full min-h-96 w-full flex-col items-center justify-center gap-2 text-foreground">
        <Spinner />
        <Trans>Loading</Trans>
      </div>
    );
  }

  if (isErrorEnvelope || !envelope) {
    return (
      <GenericErrorLayout
        errorCode={404}
        errorCodeMap={{
          404: {
            heading: msg`Not found`,
            subHeading: msg`404 Not found`,
            message: msg`The document you are looking for may have been removed, renamed or may have never existed.`,
          },
        }}
        primaryButton={
          <Button asChild>
            <Link to={`/t/${team.url}/documents`}>
              <Trans>Go back</Trans>
            </Link>
          </Button>
        }
      />
    );
  }

  const documentRootPath = formatDocumentsPath(team.url);

  const isMultiEnvelopeItem = envelope.envelopeItems.length > 1 && envelope.internalVersion === 2;

  return (
    <PageWorkspace>
      {envelope.status === DocumentStatus.PENDING && (
        <DocumentRecipientLinkCopyDialog recipients={envelope.recipients} />
      )}

      <PageToolbar
        leading={
          <Link
            to={documentRootPath}
            className="inline-flex h-8 shrink-0 items-center gap-1 rounded-md border border-border/70 bg-background px-2 font-medium text-muted-foreground text-xs transition-colors hover:bg-muted/70 hover:text-foreground"
          >
            <ChevronLeftIcon className="h-3.5 w-3.5" />
            <Trans>Documents</Trans>
          </Link>
        }
        title={envelope.title}
        actions={
          <>
            <DocumentStatusComponent inheritColor status={envelope.status} className="text-muted-foreground text-xs" />

            {envelope.recipients.length > 0 && (
              <div className="hidden items-center gap-1.5 text-muted-foreground text-xs sm:flex">
                <UsersIcon className="h-3.5 w-3.5" />
                <StackAvatarsWithTooltip
                  recipients={envelope.recipients}
                  documentStatus={envelope.status}
                  position="bottom"
                >
                  <span>
                    <Plural value={envelope.recipients.length} one="# Recipient" other="# Recipients" />
                  </span>
                </StackAvatarsWithTooltip>
              </div>
            )}

            {envelope.deletedAt && (
              <Badge variant="destructive">
                <Trans>Document deleted</Trans>
              </Badge>
            )}

            <DocumentPageViewDropdown envelope={envelope} />
          </>
        }
      />

      <PageWorkspaceBody>
        <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 lg:grid-cols-[minmax(0,1.45fr)_minmax(340px,1fr)] xl:grid-cols-[minmax(0,1.65fr)_minmax(380px,1fr)]">
          <div className="flex min-h-[420px] flex-col overflow-hidden rounded-xl border border-border/80 bg-muted/35 lg:min-h-0">
            {envelope.internalVersion === 2 ? (
              <EnvelopeRenderProvider
                version="current"
                envelope={envelope}
                envelopeItems={envelope.envelopeItems}
                token={undefined}
                fields={envelope.fields}
                contents={envelope.contents}
                signatures={fieldSignatures}
                recipients={envelope.recipients}
                overrideSettings={{
                  showRecipientSigningStatus: true,
                  showRecipientTooltip: true,
                }}
              >
                {isMultiEnvelopeItem && (
                  <div className="shrink-0 border-border/70 border-b bg-card/70 px-3 py-1.5">
                    <EnvelopeRendererFileSelector fields={envelope.fields} className="p-0" />
                  </div>
                )}

                <div ref={pdfScrollRef} className="hover-scrollbar min-h-0 flex-1 overflow-y-auto p-3">
                  <EnvelopePdfViewer
                    customPageRenderer={EnvelopeGenericPageRenderer}
                    scrollParentRef={pdfScrollRef}
                    errorMessage={PDF_VIEWER_ERROR_MESSAGES.preview}
                  />
                </div>
              </EnvelopeRenderProvider>
            ) : (
              <div ref={pdfScrollRef} className="hover-scrollbar relative min-h-0 flex-1 overflow-y-auto p-3">
                {envelope.status !== DocumentStatus.COMPLETED && (
                  <DocumentReadOnlyFields
                    fields={mapFieldsWithRecipients(envelope.fields, envelope.recipients)}
                    documentMeta={envelope.documentMeta || undefined}
                    showRecipientTooltip={true}
                    showRecipientColors={true}
                    recipientIds={envelope.recipients.map((recipient) => recipient.id)}
                  />
                )}

                <PDFViewerLazy
                  data={getDocumentDataUrlForPdfViewer({
                    envelopeId: envelope.id,
                    envelopeItemId: envelope.envelopeItems[0]?.id,
                    documentDataId: envelope.envelopeItems[0]?.documentDataId,
                    version: 'current',
                    token: undefined,
                    presignToken: undefined,
                  })}
                  key={envelope.envelopeItems[0]?.id}
                  scrollParentRef={pdfScrollRef}
                />
              </div>
            )}
          </div>

          <div className="hover-scrollbar flex min-h-0 flex-col gap-3 lg:overflow-y-auto">
            <CollapsibleCard
              title={t(FRIENDLY_STATUS_MAP[envelope.status].labelExtended)}
              testId="document-status-card"
            >
              <p className="text-muted-foreground text-xs">
                {match(envelope.status)
                  .with(DocumentStatus.COMPLETED, () => <Trans>This document has been signed by all recipients</Trans>)
                  .with(DocumentStatus.REJECTED, () => <Trans>This document has been rejected by a recipient</Trans>)
                  .with(DocumentStatus.CANCELLED, () => <Trans>This document has been cancelled</Trans>)
                  .with(DocumentStatus.DRAFT, () => (
                    <Trans>This document is currently a draft and has not been sent</Trans>
                  ))
                  .with(DocumentStatus.PENDING, () => {
                    const pendingRecipients = envelope.recipients.filter(
                      (recipient) => recipient.signingStatus === 'NOT_SIGNED',
                    );

                    return (
                      <Plural
                        value={pendingRecipients.length}
                        one="Waiting on 1 recipient"
                        other="Waiting on # recipients"
                      />
                    );
                  })
                  .exhaustive()}
              </p>

              <div className="mt-3 border-border/70 border-t pt-3">
                <DocumentPageViewButton envelope={envelope} />
              </div>
            </CollapsibleCard>

            <DocumentPageViewInformation envelope={envelope} userId={user.id} />

            <DocumentPageViewRecipients envelope={envelope} documentRootPath={documentRootPath} />

            <DocumentPageViewRecentActivity
              documentId={mapSecondaryIdToDocumentId(envelope.secondaryId)}
              userId={user.id}
              defaultOpen={false}
            />
          </div>
        </div>
      </PageWorkspaceBody>
    </PageWorkspace>
  );
}
