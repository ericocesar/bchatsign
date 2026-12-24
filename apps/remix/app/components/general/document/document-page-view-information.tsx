import { useIsMounted } from '@bchatsign/lib/client-only/hooks/use-is-mounted';
import type { TEnvelope } from '@bchatsign/lib/types/envelope';
import { mapSecondaryIdToDocumentId } from '@bchatsign/lib/utils/envelope';
import { CollapsibleCard } from '@bchatsign/ui/primitives/collapsible-card';
import { msg } from '@lingui/core/macro';
import { useLingui } from '@lingui/react';
import { Trans } from '@lingui/react/macro';
import { DateTime } from 'luxon';
import { useMemo } from 'react';

export type DocumentPageViewInformationProps = {
  userId: number;
  envelope: TEnvelope;
  defaultOpen?: boolean;
};

export const DocumentPageViewInformation = ({
  envelope,
  userId,
  defaultOpen = true,
}: DocumentPageViewInformationProps) => {
  const isMounted = useIsMounted();

  const { _, i18n } = useLingui();

  const documentId = mapSecondaryIdToDocumentId(envelope.secondaryId);

  const documentInformation = useMemo(() => {
    return [
      {
        description: msg`Uploaded by`,
        value: userId === envelope.userId ? _(msg`You`) : (envelope.user.name ?? envelope.user.email),
      },
      {
        description: msg`Created`,
        value: DateTime.fromJSDate(envelope.createdAt)
          .setLocale(i18n.locales?.[0] || i18n.locale)
          .toFormat('MMMM d, yyyy'),
      },
      {
        description: msg`Last modified`,
        value: DateTime.fromJSDate(envelope.updatedAt)
          .setLocale(i18n.locales?.[0] || i18n.locale)
          .toRelative(),
      },
      {
        description: msg`Document ID (Legacy)`,
        value: documentId,
      },
    ];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isMounted, envelope, userId]);

  return (
    <CollapsibleCard
      title={<Trans>Information</Trans>}
      collapsedSummary={`ID #${documentId}`}
      defaultOpen={defaultOpen}
      testId="document-info-card"
    >
      <dl className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {documentInformation.map((item, i) => (
          <div key={i} className="rounded-lg border border-border/70 bg-background/70 px-2.5 py-2">
            <dt className="text-[10.5px] text-muted-foreground">{_(item.description)}</dt>
            <dd className="mt-0.5 truncate font-medium text-foreground text-xs tabular-nums">{item.value}</dd>
          </div>
        ))}
      </dl>
    </CollapsibleCard>
  );
};
