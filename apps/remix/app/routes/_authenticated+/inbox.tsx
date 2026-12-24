import { CollapsibleCard } from '@bchatsign/ui/primitives/collapsible-card';
import { PageToolbar, PageWorkspace, PageWorkspaceBody } from '@bchatsign/ui/primitives/page-workspace';
import { msg } from '@lingui/core/macro';
import { Trans } from '@lingui/react/macro';
import { InboxIcon } from 'lucide-react';

import { DocumentSearch } from '~/components/general/document/document-search';
import { OrganisationInvitations } from '~/components/general/organisations/organisation-invitations';
import { DocumentsTableStatusFilter } from '~/components/tables/documents-table-status-filter';
import { InboxTable } from '~/components/tables/inbox-table';
import { INBOX_SELECTABLE_STATUSES } from '~/utils/inbox-search-params';
import { appMetaTags } from '~/utils/meta';

export function meta() {
  return appMetaTags(msg`Personal Inbox`);
}

export default function InboxPage() {
  return (
    <PageWorkspace>
      <PageToolbar
        leading={<InboxIcon className="h-4 w-4 text-primary" />}
        title={<Trans>Personal Inbox</Trans>}
        subtitle={<Trans>Any documents that you have been invited to will appear here</Trans>}
        actions={
          <>
            <div className="w-44 md:w-52">
              <DocumentSearch />
            </div>

            <DocumentsTableStatusFilter statuses={INBOX_SELECTABLE_STATUSES} />
          </>
        }
      />

      <PageWorkspaceBody>
        <OrganisationInvitations />

        <CollapsibleCard
          title={<Trans>Inbox documents</Trans>}
          fillWhenOpen
          contentClassName="p-0"
          testId="inbox-table-card"
        >
          <InboxTable fitContainer />
        </CollapsibleCard>
      </PageWorkspaceBody>
    </PageWorkspace>
  );
}
