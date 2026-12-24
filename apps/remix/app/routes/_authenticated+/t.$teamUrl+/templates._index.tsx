import { useSessionStorage } from '@bchatsign/lib/client-only/hooks/use-session-storage';
import { useCurrentOrganisation } from '@bchatsign/lib/client-only/providers/organisation';
import { FolderType } from '@bchatsign/lib/types/folder-type';
import { formatAvatarUrl } from '@bchatsign/lib/utils/avatars';
import { formatDocumentsPath, formatTemplatesPath } from '@bchatsign/lib/utils/teams';
import { EnvelopeType, OrganisationType } from '@bchatsign/prisma/generated/types';
import { trpc } from '@bchatsign/trpc/react';
import { Avatar, AvatarFallback, AvatarImage } from '@bchatsign/ui/primitives/avatar';
import { Button } from '@bchatsign/ui/primitives/button';
import { CollapsibleCard } from '@bchatsign/ui/primitives/collapsible-card';
import type { RowSelectionState } from '@bchatsign/ui/primitives/data-table';
import { PageToolbar, PageWorkspace, PageWorkspaceBody } from '@bchatsign/ui/primitives/page-workspace';
import { msg } from '@lingui/core/macro';
import { Trans } from '@lingui/react/macro';
import { Bird, XIcon } from 'lucide-react';
import { useQueryStates } from 'nuqs';
import { useMemo, useState } from 'react';
import { useParams } from 'react-router';

import { EnvelopesBulkDeleteDialog } from '~/components/dialogs/envelopes-bulk-delete-dialog';
import { EnvelopesBulkMoveDialog } from '~/components/dialogs/envelopes-bulk-move-dialog';
import { FolderCreateDialog } from '~/components/dialogs/folder-create-dialog';
import { EnvelopeDropZoneWrapper } from '~/components/general/envelope/envelope-drop-zone-wrapper';
import { EnvelopeUploadButton } from '~/components/general/envelope/envelope-upload-button';
import { FolderGrid } from '~/components/general/folder/folder-grid';
import { TemplateSearch } from '~/components/general/template/template-search';
import { EnvelopesTableBulkActionBar } from '~/components/tables/envelopes-table-bulk-action-bar';
import { TemplatesTable } from '~/components/tables/templates-table';
import { TemplatesTableOwnerFilter } from '~/components/tables/templates-table-owner-filter';
import { TemplatesTableViewFilter } from '~/components/tables/templates-table-view-filter';
import { useCurrentTeam } from '~/providers/team';
import { appMetaTags } from '~/utils/meta';
import { templatesSearchParams } from '~/utils/templates-search-params';

export function meta() {
  return appMetaTags(msg`Templates`);
}

// Stable initial value: `useSessionStorage` keeps its setter identity stable
// only while the initial value reference is stable.
const EMPTY_ROW_SELECTION: RowSelectionState = {};

export default function TemplatesPage() {
  const team = useCurrentTeam();
  const organisation = useCurrentOrganisation();

  const { folderId } = useParams();
  const [findTemplateSearchParams, setFindTemplateSearchParams] = useQueryStates(templatesSearchParams, {
    history: 'push',
  });
  const page = findTemplateSearchParams.page || undefined;
  const perPage = findTemplateSearchParams.perPage || undefined;
  const query = findTemplateSearchParams.query || undefined;
  const ownerIds = findTemplateSearchParams.ownerIds ?? undefined;

  const isOrgView = findTemplateSearchParams.view === 'organisation';
  const showOrgFilter = organisation.type !== OrganisationType.PERSONAL;

  const hasActiveFilters = Boolean(ownerIds?.length);
  const isSearchingOrFiltering = hasActiveFilters || Boolean(query);

  const onResetFilters = () => {
    void setFindTemplateSearchParams({
      ownerIds: null,
      page: null,
    });
  };

  // Scoped by team so selections made in one team never leak into another.
  const [rowSelection, setRowSelection] = useSessionStorage<RowSelectionState>(
    `templates-bulk-selection-${team.id}`,
    EMPTY_ROW_SELECTION,
  );
  const [isBulkMoveDialogOpen, setIsBulkMoveDialogOpen] = useState(false);
  const [isBulkDeleteDialogOpen, setIsBulkDeleteDialogOpen] = useState(false);

  const selectedEnvelopeIds = useMemo(() => {
    return Object.keys(rowSelection).filter((id) => rowSelection[id]);
  }, [rowSelection]);

  const documentRootPath = formatDocumentsPath(team.url);
  const templateRootPath = formatTemplatesPath(team.url);

  const teamTemplatesQuery = trpc.template.findTemplatesInternal.useQuery(
    {
      page,
      perPage,
      folderId,
      query,
      ownerIds,
    },
    {
      enabled: !isOrgView,
      placeholderData: (previousData) => previousData,
    },
  );

  const orgTemplatesQuery = trpc.template.findOrganisationTemplates.useQuery(
    {
      page,
      perPage,
      query,
    },
    {
      enabled: isOrgView,
      placeholderData: (previousData) => previousData,
    },
  );

  const activeQuery = isOrgView ? orgTemplatesQuery : teamTemplatesQuery;

  return (
    <EnvelopeDropZoneWrapper type={EnvelopeType.TEMPLATE} className="flex min-h-0 flex-1 flex-col">
      <PageWorkspace>
        <PageToolbar
          leading={
            <Avatar className="h-7 w-7 border border-border">
              {team.avatarImageId && <AvatarImage src={formatAvatarUrl(team.avatarImageId)} />}
              <AvatarFallback className="text-[11px] text-muted-foreground">{team.name.slice(0, 1)}</AvatarFallback>
            </Avatar>
          }
          title={<Trans>Templates</Trans>}
          subtitle={team.name}
          actions={
            <>
              <div className="w-44 md:w-52">
                <TemplateSearch />
              </div>

              {showOrgFilter && <TemplatesTableViewFilter />}

              {!isOrgView && <TemplatesTableOwnerFilter teamId={team.id} />}

              {hasActiveFilters && (
                <Button variant="ghost" size="sm" className="h-8 px-2 text-muted-foreground" onClick={onResetFilters}>
                  <Trans>Reset</Trans>
                  <XIcon className="ml-1 h-3.5 w-3.5" />
                </Button>
              )}

              {!isOrgView && <FolderCreateDialog type={FolderType.TEMPLATE} />}

              {!isOrgView && <EnvelopeUploadButton type={EnvelopeType.TEMPLATE} folderId={folderId || undefined} />}
            </>
          }
        />

        <PageWorkspaceBody>
          {!isOrgView && (
            <FolderGrid
              type={FolderType.TEMPLATE}
              parentId={folderId ?? null}
              collapsible
              defaultOpen={false}
              hideTopBar
              storageKey={`bchatsign-tpl-folders-open-${team.id}`}
            />
          )}

          <CollapsibleCard
            title={<Trans>Templates</Trans>}
            badge={activeQuery.data ? `${activeQuery.data.count}` : undefined}
            collapsedSummary={activeQuery.data ? `${activeQuery.data.count}` : undefined}
            fillWhenOpen
            contentClassName="p-0"
            testId="templates-table-card"
          >
            {activeQuery.data && activeQuery.data.count === 0 && !isSearchingOrFiltering ? (
              <div className="flex h-full min-h-64 flex-col items-center justify-center gap-y-3 p-6 text-muted-foreground/70">
                <Bird className="h-10 w-10" strokeWidth={1.5} />

                <div className="text-center">
                  <h3 className="font-semibold text-base">
                    <Trans>We're all empty</Trans>
                  </h3>

                  <p className="mt-1 max-w-[50ch] text-sm">
                    {isOrgView ? (
                      <Trans>No organisation templates are shared with your team yet.</Trans>
                    ) : (
                      <Trans>You have not yet created any templates. To create a template please upload one.</Trans>
                    )}
                  </p>
                </div>
              </div>
            ) : (
              <TemplatesTable
                data={activeQuery.data}
                isLoading={activeQuery.isLoading}
                isLoadingError={activeQuery.isLoadingError}
                documentRootPath={documentRootPath}
                templateRootPath={templateRootPath}
                enableSelection={!isOrgView}
                rowSelection={isOrgView ? {} : rowSelection}
                onRowSelectionChange={isOrgView ? undefined : setRowSelection}
                fitContainer
              />
            )}
          </CollapsibleCard>
        </PageWorkspaceBody>

        {!isOrgView && (
          <>
            <EnvelopesTableBulkActionBar
              selectedCount={selectedEnvelopeIds.length}
              onMoveClick={() => setIsBulkMoveDialogOpen(true)}
              onDeleteClick={() => setIsBulkDeleteDialogOpen(true)}
              onClearSelection={() => setRowSelection({})}
            />

            <EnvelopesBulkMoveDialog
              envelopeIds={selectedEnvelopeIds}
              envelopeType={EnvelopeType.TEMPLATE}
              open={isBulkMoveDialogOpen}
              currentFolderId={folderId}
              onOpenChange={setIsBulkMoveDialogOpen}
              onSuccess={() => setRowSelection({})}
            />

            <EnvelopesBulkDeleteDialog
              envelopeIds={selectedEnvelopeIds}
              envelopeType={EnvelopeType.TEMPLATE}
              open={isBulkDeleteDialogOpen}
              onOpenChange={setIsBulkDeleteDialogOpen}
              onSuccess={() => setRowSelection({})}
            />
          </>
        )}
      </PageWorkspace>
    </EnvelopeDropZoneWrapper>
  );
}
