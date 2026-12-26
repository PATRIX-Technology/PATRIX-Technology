import { Children, Fragment, type ReactNode } from 'react';
import Link from 'next/link';
import { Card } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';

/**
 * Pure presentational, server-rendered -- a static reference diagram (same
 * tier as /owner/pricing's static images, just built with HTML/CSS instead
 * of a JPEG, per the founder's ask for "no heavy external diagram
 * library"). No state, no Supabase read beyond the page's own owner+MFA
 * gate, so no client bundle cost.
 *
 * Deliberately a top-down VERTICAL tree (root -> two branch columns ->
 * stacked nodes), not a left-right flowchart with diagonal connector
 * lines: a vertical "down" connector reads identically in LTR and RTL (no
 * arrow-direction mirroring needed), and the two branch columns collapse
 * to a single stacked column on mobile for free via grid-cols-1, with no
 * JS layout measurement required either way.
 */

type Tone = 'acquisition' | 'channel' | 'conversion' | 'revenuePricing' | 'commission';

const TAG_TONE: Record<Tone, 'info' | 'neutral' | 'success' | 'warning'> = {
  acquisition: 'info',
  channel: 'neutral',
  conversion: 'success',
  revenuePricing: 'warning',
  commission: 'warning',
};

function Connector() {
  return (
    <div className="flex flex-col items-center" aria-hidden="true">
      <div className="h-5 w-px bg-[rgb(var(--color-border))]" />
      <div className="-mt-1 h-2 w-2 rotate-45 border-b border-e border-[rgb(var(--color-border))]" />
    </div>
  );
}

/** Interleaves a Connector between each child so callers don't repeat it. */
function NodeStack({ children }: { children: ReactNode }) {
  const items = Children.toArray(children);
  return (
    <div className="flex w-full flex-col items-center gap-0">
      {items.map((child, i) => (
        <Fragment key={i}>
          {i > 0 && <Connector />}
          {child}
        </Fragment>
      ))}
    </div>
  );
}

function GroupLabel({ children }: { children: ReactNode }) {
  return <p className="mb-2 text-center text-xs font-semibold uppercase tracking-wide text-ink-500">{children}</p>;
}

function BranchHeader({ children }: { children: ReactNode }) {
  return (
    <div className="w-full max-w-sm rounded-xl2 bg-lagoon-600 px-4 py-3 text-center">
      <p className="font-display text-lg text-white">{children}</p>
    </div>
  );
}

function FlowNode({
  tag,
  tagLabel,
  title,
  body,
  links,
  emphasized,
}: {
  tag: Tone;
  tagLabel: string;
  title: string;
  body: string;
  links?: { href: string; label: string }[];
  emphasized?: boolean;
}) {
  return (
    <Card
      className={`w-full max-w-sm p-4 text-start ${emphasized ? 'border-2 border-lagoon-500' : ''}`}
    >
      <Badge tone={TAG_TONE[tag]}>{tagLabel}</Badge>
      <p className="mt-2 font-display text-base text-ink-900">{title}</p>
      <p className="mt-1 text-sm text-ink-600">{body}</p>
      {links && links.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1">
          {links.map((link) => (
            <Link key={link.href} href={link.href} className="focus-ring rounded text-xs font-medium text-lagoon-600 hover:text-lagoon-500">
              {link.label} →
            </Link>
          ))}
        </div>
      )}
    </Card>
  );
}

export function OwnerStrategySection({
  locale,
  t,
}: {
  locale: string;
  /** next-intl's translator for the 'ownerStrategy' namespace, scoped by
   * the server-component page -- this component stays plain (no 'use
   * client') since nothing here is interactive. */
  t: (key: string) => string;
}) {
  const base = `/${locale}`;

  const summaryItems: { key: string }[] = [
    { key: 'b2cCommission' },
    { key: 'compliance' },
    { key: 'infraAi' },
    { key: 'paidAds' },
  ];

  return (
    <div className="flex flex-col items-center gap-6">
      <div className="grid w-full grid-cols-2 gap-3 sm:grid-cols-4">
        {summaryItems.map((item) => (
          <Card key={item.key} className="p-3 text-center">
            <p className="text-xs text-ink-500">{t(`summary.${item.key}.label`)}</p>
            <p className="mt-1 font-display text-sm text-ink-900 sm:text-base">{t(`summary.${item.key}.value`)}</p>
          </Card>
        ))}
      </div>

      <FlowNode
        tag="conversion"
        tagLabel={t('tags.conversion')}
        title={t('root.title')}
        body={t('root.subtitle')}
        links={[{ href: `${base}/owner/go-live`, label: t('root.linkLabel') }]}
        emphasized
      />
      <Connector />

      <div className="grid w-full grid-cols-1 gap-x-8 gap-y-8 md:grid-cols-2">
        {/* Branch A: Family B2C */}
        <div className="flex flex-col items-center gap-4">
          <BranchHeader>{t('branchA.title')}</BranchHeader>
          <Connector />
          <div className="w-full">
            <GroupLabel>{t('groups.a1')}</GroupLabel>
            <NodeStack>
              <FlowNode tag="channel" tagLabel={t('tags.channel')} title={t('nodes.a1ShortForm.title')} body={t('nodes.a1ShortForm.body')} />
              <FlowNode
                tag="revenuePricing"
                tagLabel={t('tags.revenuePricing')}
                title={t('nodes.a1PaidAds.title')}
                body={t('nodes.a1PaidAds.body')}
                links={[{ href: `${base}/owner/finance`, label: t('nodes.a1PaidAds.linkLabel') }]}
              />
              <FlowNode tag="channel" tagLabel={t('tags.channel')} title={t('nodes.a1Snapchat.title')} body={t('nodes.a1Snapchat.body')} />
            </NodeStack>
          </div>
          <Connector />
          <div className="w-full">
            <GroupLabel>{t('groups.a2')}</GroupLabel>
            <NodeStack>
              <FlowNode tag="acquisition" tagLabel={t('tags.acquisition')} title={t('nodes.a2Outreach.title')} body={t('nodes.a2Outreach.body')} />
              <FlowNode
                tag="channel"
                tagLabel={t('tags.channel')}
                title={t('nodes.a2Onboarding.title')}
                body={t('nodes.a2Onboarding.body')}
                links={[
                  { href: `${base}/partner/apply`, label: t('nodes.a2Onboarding.linkLabelApply') },
                  { href: `${base}/partner`, label: t('nodes.a2Onboarding.linkLabelPortal') },
                ]}
              />
              <FlowNode tag="commission" tagLabel={t('tags.commission')} title={t('nodes.a2Economics.title')} body={t('nodes.a2Economics.body')} />
            </NodeStack>
          </div>
          <Connector />
          <FlowNode tag="conversion" tagLabel={t('tags.conversion')} title={t('nodes.aConversion.title')} body={t('nodes.aConversion.body')} emphasized />
        </div>

        {/* Branch B: Nurseries B2B */}
        <div className="flex flex-col items-center gap-4">
          <BranchHeader>{t('branchB.title')}</BranchHeader>
          <Connector />
          <FlowNode
            tag="acquisition"
            tagLabel={t('tags.acquisition')}
            title={t('nodes.bEntry.title')}
            body={t('nodes.bEntry.body')}
            links={[{ href: `${base}/contact`, label: t('nodes.bEntry.linkLabel') }]}
          />
          <Connector />
          <div className="w-full">
            <GroupLabel>{t('groups.b1')}</GroupLabel>
            <NodeStack>
              <FlowNode tag="revenuePricing" tagLabel={t('tags.revenuePricing')} title={t('nodes.b1Standard.title')} body={t('nodes.b1Standard.body')} />
              <FlowNode tag="revenuePricing" tagLabel={t('tags.revenuePricing')} title={t('nodes.b1Founding.title')} body={t('nodes.b1Founding.body')} />
            </NodeStack>
          </div>
          <Connector />
          <div className="w-full">
            <GroupLabel>{t('groups.b2')}</GroupLabel>
            <FlowNode
              tag="commission"
              tagLabel={t('tags.commission')}
              title={t('nodes.b2Codes.title')}
              body={t('nodes.b2Codes.body')}
              links={[{ href: `${base}/partner`, label: t('nodes.b2Codes.linkLabel') }]}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
