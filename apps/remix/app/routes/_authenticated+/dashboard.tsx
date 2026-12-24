import { useSession } from '@bchatsign/lib/client-only/providers/session';
import { SKIP_QUERY_BATCH_META } from '@bchatsign/lib/constants/trpc';
import { DocumentStatus } from '@bchatsign/prisma/generated/types';
import { ExtendedDocumentStatus } from '@bchatsign/prisma/types/extended-document-status';
import { trpc } from '@bchatsign/trpc/react';
import type { TFindDocumentsInternalResponse } from '@bchatsign/trpc/server/document-router/find-documents-internal.types';
import { cn } from '@bchatsign/ui/lib/utils';
import { Button } from '@bchatsign/ui/primitives/button';
import { CollapsibleCard } from '@bchatsign/ui/primitives/collapsible-card';
import { PageToolbar, PageWorkspace, PageWorkspaceBody } from '@bchatsign/ui/primitives/page-workspace';
import { Skeleton } from '@bchatsign/ui/primitives/skeleton';
import { msg } from '@lingui/core/macro';
import { Trans, useLingui } from '@lingui/react/macro';
import {
  ArrowUpRightIcon,
  Building2Icon,
  Clock3Icon,
  FileTextIcon,
  LayoutTemplateIcon,
  ShieldCheckIcon,
  UsersIcon,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router';

import { OrganisationInvitations } from '~/components/general/organisations/organisation-invitations';
import { useOptionalCurrentTeam } from '~/providers/team';
import { appMetaTags } from '~/utils/meta';

export function meta() {
  return appMetaTags(msg`Dashboard`);
}

type RecentDocumentItem = TFindDocumentsInternalResponse['data'][number];

export default function DashboardPage() {
  const { t: _ } = useLingui();

  const { user, organisations } = useSession();
  const currentTeam = useOptionalCurrentTeam();
  const params = useParams();
  const [selectedDocId, setSelectedDocId] = useState<string | null>(null);

  const teamId = useMemo(() => {
    if (currentTeam?.id) {
      return currentTeam.id;
    }

    if (params.teamUrl) {
      const team = organisations.flatMap((org) => org.teams).find((team) => team.url === params.teamUrl);

      if (team) {
        return team.id;
      }
    }

    return organisations[0]?.teams[0]?.id ?? null;
  }, [currentTeam, params.teamUrl, organisations]);

  const documentsHref = currentTeam?.url
    ? `/t/${currentTeam.url}/documents`
    : organisations[0]?.teams[0]?.url
      ? `/t/${organisations[0].teams[0].url}/documents`
      : '/dashboard';

  const templatesHref = currentTeam?.url
    ? `/t/${currentTeam.url}/templates`
    : organisations[0]?.teams[0]?.url
      ? `/t/${organisations[0].teams[0].url}/templates`
      : '/dashboard';

  const { data: stats, isLoading } = trpc.dashboard.getStats.useQuery(
    { teamId: teamId ?? 0 },
    {
      enabled: teamId !== null,
      retry: false,
    },
  );

  const { data: recentDocumentsData, isLoading: isLoadingRecent } = trpc.document.findDocumentsInternal.useQuery(
    { perPage: 12, status: ExtendedDocumentStatus.ALL, page: 1, teamId },
    {
      enabled: teamId !== null && teamId > 0,
      ...SKIP_QUERY_BATCH_META,
    },
  );

  const recentDocuments = recentDocumentsData?.data ?? [];

  const selectedDocument = useMemo(() => {
    if (!recentDocuments.length) {
      return null;
    }

    return recentDocuments.find((doc) => doc.envelopeId === selectedDocId) ?? recentDocuments[0];
  }, [recentDocuments, selectedDocId]);

  const greeting = (() => {
    if (!user?.name) {
      return _(msg`Welcome back`);
    }

    const first = user.name.split(' ')[0];

    return first ? `${_(msg`Welcome back`)}, ${first}` : _(msg`Welcome back`);
  })();

  const draftCount = isLoading || !stats ? '—' : stats.documents.draft.toLocaleString('pt-BR');
  const pendingCount = isLoading || !stats ? '—' : stats.documents.pending.toLocaleString('pt-BR');
  const completedCount = isLoading || !stats ? '—' : stats.documents.completed.toLocaleString('pt-BR');

  return (
    <PageWorkspace>
      <PageToolbar
        title={_(msg`Dashboard`)}
        subtitle={greeting}
        actions={
          <>
            <Button asChild variant="outline" size="sm" className="h-8 gap-1.5 text-xs">
              <Link to={templatesHref}>
                <LayoutTemplateIcon className="h-3.5 w-3.5" strokeWidth={1.75} />
                <Trans>Templates</Trans>
              </Link>
            </Button>
            <Button asChild size="sm" className="h-8 gap-1.5 text-xs">
              <Link to={documentsHref}>
                <FileTextIcon className="h-3.5 w-3.5" strokeWidth={1.75} />
                <Trans>Open documents</Trans>
              </Link>
            </Button>
          </>
        }
      />

      <PageWorkspaceBody>
        <OrganisationInvitations />

        {organisations.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center rounded-xl border border-border/80 border-dashed bg-card px-6 py-16 text-center">
            <div className="icon-tile icon-tile-brand mb-3 h-12 w-12">
              <Building2Icon className="h-5 w-5" strokeWidth={1.75} />
            </div>
            <p className="font-display font-semibold text-base">
              <Trans>No organisations found</Trans>
            </p>
            <p className="mt-1 max-w-sm text-muted-foreground text-sm">
              <Trans>Create an organisation to start signing and managing documents.</Trans>
            </p>
            <Button asChild size="sm" className="mt-4">
              <Link to="/settings/organisations?action=add-organisation">
                <Trans>Create organisation</Trans>
              </Link>
            </Button>
          </div>
        ) : (
          teamId !== null && (
            <>
              <CollapsibleCard
                title={<Trans>Status summary</Trans>}
                collapsedSummary={`${_(msg`Drafts`)}: ${draftCount} • ${_(msg`Pending`)}: ${pendingCount} • ${_(msg`Completed`)}: ${completedCount}`}
                storageKey="bchatsign-dashboard-kpis-open"
                testId="dashboard-kpis-card"
              >
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                  <StatTile
                    title={_(msg`Rascunhos`)}
                    value={draftCount}
                    tone="neutral"
                    icon={FileTextIcon}
                    isLoading={isLoading}
                  />
                  <StatTile
                    title={_(msg`Pendentes`)}
                    value={pendingCount}
                    tone="warning"
                    icon={Clock3Icon}
                    isLoading={isLoading}
                  />
                  <StatTile
                    title={_(msg`Concluídos`)}
                    value={completedCount}
                    tone="success"
                    icon={ShieldCheckIcon}
                    isLoading={isLoading}
                  />
                </div>
              </CollapsibleCard>

              <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 xl:grid-cols-[minmax(0,1fr)_340px]">
                <CollapsibleCard
                  title={<Trans>Documentos Recentes</Trans>}
                  badge={recentDocuments.length > 0 ? `${recentDocuments.length}` : undefined}
                  collapsedSummary={`${recentDocuments.length} ${_(msg`documents`)}`}
                  fillWhenOpen
                  contentClassName="p-0"
                  headerActions={
                    <Link
                      to={documentsHref}
                      className="inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium text-primary text-xs transition-colors hover:bg-[hsl(var(--brand-soft))]"
                    >
                      <Trans>Ver todos</Trans>
                      <ArrowUpRightIcon className="h-3.5 w-3.5" />
                    </Link>
                  }
                  testId="dashboard-recent-card"
                >
                  <RecentDocumentsList
                    documents={recentDocuments}
                    documentsHref={documentsHref}
                    isLoading={isLoadingRecent}
                    selectedDocId={selectedDocument?.envelopeId ?? null}
                    onSelectDocument={(id) => setSelectedDocId(id)}
                  />
                </CollapsibleCard>

                <div className="flex min-h-0 flex-col gap-3">
                  <CollapsibleCard
                    title={<Trans>Quick inspector</Trans>}
                    collapsedSummary={selectedDocument ? selectedDocument.title : _(msg`No document selected`)}
                    fillWhenOpen
                    testId="dashboard-inspector-card"
                  >
                    <DocumentQuickInspector document={selectedDocument} documentsHref={documentsHref} />
                  </CollapsibleCard>

                  <CollapsibleCard
                    title={<Trans>Workspace tips</Trans>}
                    defaultOpen={false}
                    collapsedSummary="⌘K • Drag & drop PDF"
                    storageKey="bchatsign-dashboard-tips-open"
                    testId="dashboard-tips-card"
                  >
                    <div className="grid grid-cols-1 gap-2 text-muted-foreground text-xs">
                      <div className="flex items-center justify-between rounded-md border border-border/70 bg-background px-2.5 py-1.5">
                        <span>
                          <Trans>Quick search &amp; actions</Trans>
                        </span>
                        <kbd className="rounded border bg-muted px-1.5 py-0.5 font-mono text-[10px]">⌘K</kbd>
                      </div>
                      <div className="rounded-md border border-border/70 bg-background px-2.5 py-1.5">
                        <Trans>Drop PDF files anywhere on Documents or Templates to start a new envelope.</Trans>
                      </div>
                    </div>
                  </CollapsibleCard>
                </div>
              </div>
            </>
          )
        )}
      </PageWorkspaceBody>
    </PageWorkspace>
  );
}

const StatTile = ({
  title,
  value,
  tone,
  icon: Icon,
  isLoading,
}: {
  title: string;
  value: string;
  tone: 'neutral' | 'warning' | 'success';
  icon: typeof FileTextIcon;
  isLoading: boolean;
}) => {
  const toneClasses = {
    neutral: {
      border: 'border-l-border',
      icon: 'icon-tile-neutral',
      value: 'text-foreground',
    },
    warning: {
      border: 'border-l-[hsl(var(--warning))]',
      icon: 'icon-tile-warning',
      value: 'text-[hsl(var(--warning))]',
    },
    success: {
      border: 'border-l-[hsl(var(--success))]',
      icon: 'icon-tile-success',
      value: 'text-[hsl(var(--success))]',
    },
  };

  const styles = toneClasses[tone];

  return (
    <div
      className={cn(
        'flex items-center justify-between gap-3 rounded-lg border border-border/75 border-l-[3px] bg-background/80 px-3 py-2',
        styles.border,
      )}
    >
      <div className="flex items-center gap-2.5">
        <div className={cn('icon-tile h-8 w-8 rounded-lg', styles.icon)}>
          <Icon className="h-4 w-4" strokeWidth={1.75} />
        </div>
        <span className="font-medium text-muted-foreground text-xs">{title}</span>
      </div>

      {isLoading ? (
        <Skeleton className="h-6 w-12" />
      ) : (
        <span className={cn('font-display font-semibold text-2xl leading-none tabular-nums', styles.value)}>
          {value}
        </span>
      )}
    </div>
  );
};

const StatusPill = ({ status }: { status: DocumentStatus | string }) => {
  const toneClassMap: Record<string, string> = {
    [DocumentStatus.DRAFT]: 'status-chip-neutral',
    [DocumentStatus.PENDING]: 'status-chip-warning',
    [DocumentStatus.COMPLETED]: 'status-chip-success',
    [DocumentStatus.REJECTED]: 'bg-[hsl(var(--danger-soft))] text-destructive ring-destructive/20',
  };

  const labelMap: Record<string, string> = {
    [DocumentStatus.DRAFT]: 'Rascunho',
    [DocumentStatus.PENDING]: 'Pendente',
    [DocumentStatus.COMPLETED]: 'Concluído',
    [DocumentStatus.REJECTED]: 'Rejeitado',
  };

  return (
    <span className={cn('status-chip whitespace-nowrap', toneClassMap[status] ?? 'status-chip-info')}>
      <span className="h-1.5 w-1.5 rounded-full bg-current" />
      {labelMap[status] ?? status}
    </span>
  );
};

const formatDocumentDate = (date: Date | string) => {
  const d = new Date(date);
  const now = new Date();
  const diff = now.getTime() - d.getTime();
  const days = Math.floor(diff / (1000 * 60 * 60 * 24));

  if (days === 0) {
    return `Hoje, ${d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`;
  }

  if (days === 1) {
    return `Ontem, ${d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`;
  }

  return d.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' });
};

const RecentDocumentsList = ({
  documents,
  documentsHref,
  isLoading,
  selectedDocId,
  onSelectDocument,
}: {
  documents: RecentDocumentItem[];
  documentsHref: string;
  isLoading: boolean;
  selectedDocId: string | null;
  onSelectDocument: (envelopeId: string) => void;
}) => {
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <div className="grid shrink-0 grid-cols-[minmax(0,1.8fr)_110px_108px_44px] items-center gap-3 border-border/70 border-b bg-muted/40 px-3 py-2 font-semibold text-[11px] text-muted-foreground uppercase tracking-wider">
        <div>
          <Trans>Nome do documento</Trans>
        </div>
        <div>
          <Trans>Status</Trans>
        </div>
        <div>
          <Trans>Data</Trans>
        </div>
        <div className="text-right">
          <Trans>Abrir</Trans>
        </div>
      </div>

      <div className="hover-scrollbar min-h-0 flex-1 overflow-y-auto divide-y divide-border/60">
        {isLoading ? (
          Array.from({ length: 5 }).map((_, index) => (
            <div
              key={index}
              className="grid grid-cols-[minmax(0,1.8fr)_110px_108px_44px] items-center gap-3 px-3 py-2.5"
            >
              <Skeleton className="h-4 w-3/4" />
              <Skeleton className="h-5 w-20 rounded-full" />
              <Skeleton className="h-4 w-20" />
              <Skeleton className="ml-auto h-6 w-6 rounded" />
            </div>
          ))
        ) : documents.length === 0 ? (
          <div className="flex h-full min-h-36 items-center justify-center px-4 py-8 text-center text-muted-foreground text-sm">
            <Trans>Nenhum documento encontrado</Trans>
          </div>
        ) : (
          documents.map((doc) => {
            const isSelected = doc.envelopeId === selectedDocId;

            return (
              <div
                key={doc.envelopeId}
                onClick={() => onSelectDocument(doc.envelopeId)}
                className={cn(
                  'grid cursor-pointer grid-cols-[minmax(0,1.8fr)_110px_108px_44px] items-center gap-3 px-3 py-2 transition-colors hover:bg-muted/50',
                  isSelected && 'bg-[hsl(var(--brand-soft)/0.55)]',
                )}
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <div className="icon-tile icon-tile-info h-7 w-7 shrink-0 rounded-md">
                    <FileTextIcon className="h-3.5 w-3.5" strokeWidth={1.75} />
                  </div>
                  <span className="truncate font-medium text-[13px] text-foreground">{doc.title}</span>
                </div>

                <div>
                  <StatusPill status={doc.status} />
                </div>

                <div className="font-mono text-muted-foreground text-xs tabular-nums">
                  {formatDocumentDate(doc.createdAt)}
                </div>

                <div className="flex justify-end">
                  <Link
                    to={`${documentsHref}/${doc.envelopeId}`}
                    aria-label={`Abrir ${doc.title}`}
                    onClick={(event) => event.stopPropagation()}
                    className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-background hover:text-primary"
                  >
                    <ArrowUpRightIcon className="h-4 w-4" strokeWidth={1.75} />
                  </Link>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};

const DocumentQuickInspector = ({
  document,
  documentsHref,
}: {
  document: RecentDocumentItem | null;
  documentsHref: string;
}) => {
  if (!document) {
    return (
      <div className="flex h-full min-h-32 flex-col items-center justify-center gap-1.5 text-center text-muted-foreground text-xs">
        <FileTextIcon className="h-5 w-5 opacity-60" />
        <Trans>Select a document to preview its summary.</Trans>
      </div>
    );
  }

  const signedCount = document.recipients.filter((recipient) => recipient.signingStatus === 'SIGNED').length;

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <div className="space-y-1">
        <p className="line-clamp-2 font-display font-semibold text-foreground text-sm leading-snug">{document.title}</p>
        <div className="flex items-center gap-2">
          <StatusPill status={document.status} />
          <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
            {formatDocumentDate(document.createdAt)}
          </span>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <div className="rounded-lg border border-border/70 bg-background px-2.5 py-2">
          <p className="text-[10.5px] text-muted-foreground">
            <Trans>Recipients</Trans>
          </p>
          <p className="mt-0.5 flex items-center gap-1 font-mono font-semibold text-foreground text-xs tabular-nums">
            <UsersIcon className="h-3.5 w-3.5 text-muted-foreground" />
            {signedCount}/{document.recipients.length}
          </p>
        </div>

        <div className="rounded-lg border border-border/70 bg-background px-2.5 py-2">
          <p className="text-[10.5px] text-muted-foreground">
            <Trans>Sender</Trans>
          </p>
          <p className="mt-0.5 truncate font-medium text-foreground text-xs">
            {document.user.name ?? document.user.email}
          </p>
        </div>
      </div>

      <div className="hover-scrollbar min-h-0 flex-1 space-y-1.5 overflow-y-auto">
        {document.recipients.map((recipient) => (
          <div
            key={recipient.id}
            className="flex items-center justify-between gap-2 rounded-md border border-border/60 bg-background/70 px-2.5 py-1.5 text-xs"
          >
            <span className="truncate font-medium text-foreground">{recipient.name || recipient.email}</span>
            <span
              className={cn(
                'shrink-0 font-mono text-[10.5px] font-medium',
                recipient.signingStatus === 'SIGNED' ? 'text-[hsl(var(--success))]' : 'text-muted-foreground',
              )}
            >
              {recipient.signingStatus === 'SIGNED' ? <Trans>Signed</Trans> : <Trans>Pending</Trans>}
            </span>
          </div>
        ))}
      </div>

      <Button asChild size="sm" className="mt-auto w-full gap-1.5">
        <Link to={`${documentsHref}/${document.envelopeId}`}>
          <Trans>Open document</Trans>
          <ArrowUpRightIcon className="h-3.5 w-3.5" />
        </Link>
      </Button>
    </div>
  );
};
