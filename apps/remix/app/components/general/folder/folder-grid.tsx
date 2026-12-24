import { formatDocumentsPath, formatTemplatesPath } from '@bchatsign/lib/utils/teams';
import { trpc } from '@bchatsign/trpc/react';
import type { TFolderWithSubfolders } from '@bchatsign/trpc/server/folder-router/schema';
import { CollapsibleCard } from '@bchatsign/ui/primitives/collapsible-card';
import { Skeleton } from '@bchatsign/ui/primitives/skeleton';
import { Trans } from '@lingui/react/macro';
import { FolderType } from '@prisma/client';
import { FolderIcon, HomeIcon } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';

import { FolderCreateDialog } from '~/components/dialogs/folder-create-dialog';
import { FolderDeleteDialog } from '~/components/dialogs/folder-delete-dialog';
import { FolderMoveDialog } from '~/components/dialogs/folder-move-dialog';
import { FolderUpdateDialog } from '~/components/dialogs/folder-update-dialog';
import { FolderCard } from '~/components/general/folder/folder-card';
import { FolderSortDropdown, useFolderSort } from '~/components/general/folder/folder-sort-dropdown';
import { useCurrentTeam } from '~/providers/team';

import { EnvelopeUploadButton } from '../envelope/envelope-upload-button';

export type FolderGridProps = {
  type: FolderType;
  parentId: string | null;
  collapsible?: boolean;
  defaultOpen?: boolean;
  hideTopBar?: boolean;
  storageKey?: string;
};

export const FolderGrid = ({
  type,
  parentId,
  collapsible = false,
  defaultOpen = true,
  hideTopBar = false,
  storageKey,
}: FolderGridProps) => {
  const team = useCurrentTeam();

  const [isMovingFolder, setIsMovingFolder] = useState(false);
  const [folderToMove, setFolderToMove] = useState<TFolderWithSubfolders | null>(null);
  const [isDeletingFolder, setIsDeletingFolder] = useState(false);
  const [folderToDelete, setFolderToDelete] = useState<TFolderWithSubfolders | null>(null);
  const [isSettingsFolderOpen, setIsSettingsFolderOpen] = useState(false);
  const [folderToSettings, setFolderToSettings] = useState<TFolderWithSubfolders | null>(null);

  const { sortFolders } = useFolderSort();

  const { data: foldersData, isPending } = trpc.folder.getFolders.useQuery({
    type,
    parentId,
  });

  const formatBreadCrumbPath = (folderId: string) => {
    const rootPath = type === FolderType.DOCUMENT ? formatDocumentsPath(team.url) : formatTemplatesPath(team.url);

    return `${rootPath}/f/${folderId}`;
  };

  const formatViewAllFoldersPath = () => {
    const rootPath = type === FolderType.DOCUMENT ? formatDocumentsPath(team.url) : formatTemplatesPath(team.url);

    if (parentId) {
      return `${rootPath}/folders?parentId=${parentId}`;
    }

    return `${rootPath}/folders`;
  };

  const formatRootPath = () => {
    return type === FolderType.DOCUMENT ? formatDocumentsPath(team.url) : formatTemplatesPath(team.url);
  };

  const sortedFolders = sortFolders(foldersData?.folders ?? []);
  const pinnedFolders = sortedFolders.filter((folder) => folder.pinned);
  const unpinnedFolders = sortedFolders.filter((folder) => !folder.pinned);

  const folderContent = isPending ? (
    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
      {Array.from({ length: 4 }).map((_, index) => (
        <div key={index} className="h-full rounded-lg border border-border bg-card px-3 py-3">
          <div className="flex items-center gap-2.5">
            <Skeleton className="h-7 w-7 rounded" />
            <div className="flex w-full items-center justify-between">
              <div className="flex-1">
                <Skeleton className="mb-1.5 h-3.5 w-24" />
                <Skeleton className="h-3 w-16" />
              </div>
              <Skeleton className="h-6 w-2 rounded" />
            </div>
          </div>
        </div>
      ))}
    </div>
  ) : (
    foldersData && (
      <div key="content" className="space-y-2.5">
        {pinnedFolders.length > 0 && (
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
            {pinnedFolders.map((folder) => (
              <FolderCard
                key={folder.id}
                folder={folder}
                onMove={(folder) => {
                  setFolderToMove(folder);
                  setIsMovingFolder(true);
                }}
                onSettings={(folder) => {
                  setFolderToSettings(folder);
                  setIsSettingsFolderOpen(true);
                }}
                onDelete={(folder) => {
                  setFolderToDelete(folder);
                  setIsDeletingFolder(true);
                }}
              />
            ))}
          </div>
        )}

        {unpinnedFolders.length > 0 && (
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
            {unpinnedFolders.slice(0, 12).map((folder) => (
              <FolderCard
                key={folder.id}
                folder={folder}
                onMove={(folder) => {
                  setFolderToMove(folder);
                  setIsMovingFolder(true);
                }}
                onSettings={(folder) => {
                  setFolderToSettings(folder);
                  setIsSettingsFolderOpen(true);
                }}
                onDelete={(folder) => {
                  setFolderToDelete(folder);
                  setIsDeletingFolder(true);
                }}
              />
            ))}
          </div>
        )}

        {unpinnedFolders.length === 0 && pinnedFolders.length === 0 && (
          <div className="flex items-center justify-between rounded-lg border border-border/70 border-dashed px-3 py-2 text-muted-foreground text-xs">
            <Trans>No folders created yet.</Trans>
          </div>
        )}

        {unpinnedFolders.length > 12 && (
          <div className="mt-1 flex items-center justify-center">
            <Link
              className="font-medium text-muted-foreground text-xs hover:text-foreground"
              to={formatViewAllFoldersPath()}
            >
              <Trans>View all folders</Trans>
            </Link>
          </div>
        )}
      </div>
    )
  );

  const breadcrumbsNode = (
    <div
      className="flex min-w-0 flex-1 items-center font-medium text-muted-foreground text-xs hover:text-muted-foreground/80"
      data-testid="folder-grid-breadcrumbs"
    >
      <Link to={formatRootPath()} className="flex shrink-0 items-center">
        <HomeIcon className="mr-1.5 h-3.5 w-3.5" />
        <Trans>Home</Trans>
      </Link>

      {isPending && parentId ? (
        <div className="flex items-center">
          <Skeleton className="mx-2 h-3 w-1 rotate-12" />
          <Skeleton className="h-3.5 w-20" />
        </div>
      ) : (
        foldersData?.breadcrumbs.map((folder) => (
          <div key={folder.id} className="flex min-w-0 items-center">
            <span className="px-2">/</span>
            <Link to={formatBreadCrumbPath(folder.id)} className="flex min-w-0 items-center truncate">
              <FolderIcon className="mr-1.5 h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{folder.name}</span>
            </Link>
          </div>
        ))
      )}
    </div>
  );

  return (
    <div>
      {collapsible ? (
        <CollapsibleCard
          title={<Trans>Folders</Trans>}
          badge={sortedFolders.length > 0 ? `${sortedFolders.length}` : undefined}
          collapsedSummary={sortedFolders.length > 0 ? `${sortedFolders.length} pastas` : undefined}
          defaultOpen={defaultOpen || Boolean(parentId)}
          storageKey={parentId ? undefined : storageKey}
          headerActions={isPending ? <Skeleton className="h-6 w-16" /> : <FolderSortDropdown />}
          testId="folder-grid-card"
        >
          {(!hideTopBar || Boolean(foldersData?.breadcrumbs.length)) && (
            <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
              {breadcrumbsNode}
              {!hideTopBar && (
                <div className="flex items-center gap-2">
                  <EnvelopeUploadButton type={type} folderId={parentId || undefined} />
                  <FolderCreateDialog type={type} />
                </div>
              )}
            </div>
          )}
          {folderContent}
        </CollapsibleCard>
      ) : (
        <>
          {!hideTopBar && (
            <div className="mb-4 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
              {breadcrumbsNode}

              <div className="flex gap-4 sm:flex-row sm:justify-end">
                <EnvelopeUploadButton type={type} folderId={parentId || undefined} />
                <FolderCreateDialog type={type} />
              </div>
            </div>
          )}

          <div className="mt-6 mb-3 flex items-center justify-between gap-4">
            <h2 className="flex items-baseline gap-2 font-semibold text-base">
              <Trans>Folders</Trans>

              {isPending ? (
                <Skeleton className="h-4 w-2 self-center" />
              ) : sortedFolders.length > 0 ? (
                <span className="font-normal text-muted-foreground text-sm">{sortedFolders.length}</span>
              ) : null}
            </h2>

            {isPending ? <Skeleton className="h-4 w-16" /> : <FolderSortDropdown />}
          </div>

          {folderContent}
        </>
      )}

      <FolderMoveDialog
        foldersData={foldersData?.folders}
        folder={folderToMove}
        isOpen={isMovingFolder}
        onOpenChange={(open) => {
          setIsMovingFolder(open);

          if (!open) {
            setFolderToMove(null);
          }
        }}
      />

      <FolderUpdateDialog
        folder={folderToSettings}
        isOpen={isSettingsFolderOpen}
        onOpenChange={(open) => {
          setIsSettingsFolderOpen(open);

          if (!open) {
            setFolderToSettings(null);
          }
        }}
      />

      {folderToDelete && (
        <FolderDeleteDialog
          folder={folderToDelete}
          isOpen={isDeletingFolder}
          onOpenChange={(open) => {
            setIsDeletingFolder(open);

            if (!open) {
              setFolderToDelete(null);
            }
          }}
        />
      )}
    </div>
  );
};
