import { useCallback, useEffect, useState } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import { toast } from 'sonner';
import { Eye } from 'lucide-react';

import { useAuth } from '@/context/AuthContext';
import * as adminApi from '@/api/admin.api';
import { useQuestion } from '@/hooks/useQuestion';

import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { StatusTag } from '@/components/ui/status-tag';
import {
  Table, TableHeader, TableBody, TableHead, TableRow, TableCell,
} from '@/components/ui/table';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { Skeleton } from '@/components/ui/skeleton';
import { PageError } from '@/components/feedback/PageError';
import { ACTIONS, getValidActions } from '@/components/admin/campaignActions';
import { ConfirmDialog } from '@/components/admin/ConfirmDialog';
import { Pager } from '@/components/admin/Pager';
import { CampaignReviewDialog } from '@/components/admin/CampaignReviewDialog';
import { CAMPAIGN_STATUS, getProgress } from '@/utils/campaigns';
import { formatCurrency, formatDate, formatLabel } from '@/utils/format';
import { DRIVE, listNeeds } from '@/utils/needs';
import { describeTotal } from '@/utils/units';

const TABS = [
  { value: 'pending', label: 'Pending' },
  { value: 'active', label: 'Active' },
  { value: 'flagged', label: 'Flagged' },
  { value: 'rejected', label: 'Rejected' },
  { value: 'closed', label: 'Closed' },
  { value: 'deleted', label: 'Deleted' },
  { value: 'all', label: 'All' },
];

const COLUMNS = ['Title', 'Type', 'Creator', 'Status', 'Created', 'Progress'];
const PAGE_LIMIT = 25;

// The table scrolls sideways on narrow screens. The actions stay in view.
const ACTIONS_CELL = 'sticky right-0 border-l border-border bg-background lg:border-l-0';

/** How far a campaign is with one of the things it asks for */
function getProgressText(campaign, need) {
  const { done, goal } = getProgress(campaign, need);
  if (need === 'money') return `${formatCurrency(done)} / ${formatCurrency(goal)}`;
  if (need === 'goods') return `${done} / ${describeTotal(goal, campaign.items)}`;
  // Next to other numbers, it has to say what it counts
  return campaign.type === DRIVE ? `${done} / ${goal} people` : `${done} / ${goal}`;
}

/**
 * Admin Campaign Moderation page.
 */
function AdminCampaignsPage() {
  const { user } = useAuth();
  const refreshStats = useOutletContext();

  const [tab, setTab] = useState('pending');
  const [page, setPage] = useState(1);
  const [refreshKey, setRefreshKey] = useState(0);

  const [list, setList] = useState({ campaigns: [], total: 0, totalPages: 0 });
  const [counts, setCounts] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // The action being confirmed: { name, campaign }
  const question = useQuestion();
  const confirming = question.about;
  const [actionLoading, setActionLoading] = useState(false);

  const [reviewId, setReviewId] = useState(null);

  const refresh = useCallback(() => {
    setRefreshKey((key) => key + 1);
    refreshStats();
  }, [refreshStats]);

  // Load the open tab. When the tab or page changes before a response
  // arrives, that response is ignored so it can't overwrite newer rows.
  useEffect(() => {
    let ignore = false;
    setLoading(true);
    setError(null);

    adminApi
      .getAdminCampaigns(tab, { page, limit: PAGE_LIMIT })
      .then(({ data, total, totalPages }) => {
        if (ignore) return;
        if (page > 1 && page > totalPages) {
          // The last row of this page was just moved elsewhere
          setPage(Math.max(totalPages, 1));
          return;
        }
        setList({ campaigns: data.campaigns, total, totalPages });
        setLoading(false);
      })
      .catch((err) => {
        if (ignore) return;
        setError(err);
        setLoading(false);
      });

    return () => { ignore = true; };
  }, [tab, page, refreshKey]);

  // The numbers on the tabs. They are only a hint, so failures stay quiet.
  useEffect(() => {
    let ignore = false;
    adminApi
      .getCampaignCounts()
      .then(({ data }) => { if (!ignore) setCounts(data.counts); })
      .catch(() => {});
    return () => { ignore = true; };
  }, [tab, refreshKey]);

  const handleTabChange = (newTab) => {
    setTab(newTab);
    setPage(1);
  };

  const askToConfirm = (campaign, name) => {
    setReviewId(null);
    question.ask({ campaign, name });
  };

  const runAction = async (reason) => {
    const { campaign, name } = confirming;
    setActionLoading(true);
    try {
      await ACTIONS[name].run(campaign, reason);
      toast.success(ACTIONS[name].done);
      question.close();
      refresh();
      return true;
    } catch (err) {
      toast.error(err.message || 'Action failed.');
      // Someone else changed or removed it, so the list is out of date.
      // After any other error the dialog stays open to try again.
      if (err.status === 409 || err.status === 404) {
        question.close();
        refresh();
      }
      return false;
    } finally {
      setActionLoading(false);
    }
  };

  const action = confirming && ACTIONS[confirming.name];

  return (
    <div className="space-y-4">
      <Tabs value={tab} onValueChange={handleTabChange}>
        {/* Seven tabs don't fit on a phone, so the row scrolls sideways */}
        <div className="-mx-1 overflow-x-auto p-1">
          <TabsList>
            {TABS.map(({ value, label }) => (
              <TabsTrigger key={value} value={value} className="px-2.5">
                {label}
                <Count value={counts[value]} />
              </TabsTrigger>
            ))}
          </TabsList>
        </div>

        <TabsContent value={tab} aria-busy={loading}>
          {error ? (
            <PageError error={error} onRetry={refresh} />
          ) : loading ? (
            <CampaignTable>
              <SkeletonRows />
            </CampaignTable>
          ) : list.campaigns.length === 0 ? (
            <EmptyState tab={tab} />
          ) : (
            <>
              <CampaignTable>
                {list.campaigns.map((campaign) => (
                  <CampaignRow
                    key={campaign._id}
                    campaign={campaign}
                    user={user}
                    onAction={askToConfirm}
                    onReview={() => setReviewId(campaign._id)}
                  />
                ))}
              </CampaignTable>

              <Pager
                page={page}
                totalPages={list.totalPages}
                total={list.total}
                noun="campaign"
                onChange={setPage}
              />
            </>
          )}
        </TabsContent>
      </Tabs>

      {confirming && (
        <ConfirmDialog
          key={`${confirming.campaign._id}-${confirming.name}`}
          open={question.isOpen}
          onOpenChange={(open) => {
            if (!open && !actionLoading) question.close();
          }}
          title={`${action.label} campaign`}
          description={action.description}
          subject={{ label: 'Campaign', name: confirming.campaign.title }}
          confirmLabel={action.confirmLabel ?? action.label}
          look={action.look}
          needsReason={action.needsReason}
          typeToConfirm={action.typeToConfirm}
          loading={actionLoading}
          onConfirm={runAction}
        />
      )}

      {reviewId && (
        <CampaignReviewDialog
          campaignId={reviewId}
          user={user}
          onClose={() => setReviewId(null)}
          onAction={askToConfirm}
        />
      )}
    </div>
  );
}

/**
 * How many campaigns a tab holds. It is as wide for every number, and while
 * there is none yet, so the tabs never move under the pointer.
 */
function Count({ value }) {
  return (
    <span
      className={cn(
        'inline-flex h-5 w-10 items-center justify-center rounded-full text-xs tabular-nums',
        value > 0 && 'bg-foreground text-background',
        value === 0 && 'bg-foreground/10',
      )}
    >
      {value > 999 ? '999+' : value}
    </span>
  );
}

/** Table frame shared by the rows and the loading skeleton */
function CampaignTable({ children }) {
  return (
    <div className="rounded-lg border border-border">
      <Table>
        <TableHeader>
          <TableRow>
            {COLUMNS.map((column) => (
              <TableHead
                key={column}
                className={column === 'Title' ? 'min-w-[200px]' : undefined}
              >
                {column}
              </TableHead>
            ))}
            <TableHead className={cn(ACTIONS_CELL, 'text-right')}>Actions</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>{children}</TableBody>
      </Table>
    </div>
  );
}

/** Campaign table row */
function CampaignRow({ campaign, user, onAction, onReview }) {
  const badge = CAMPAIGN_STATUS[campaign.status] ?? CAMPAIGN_STATUS.pending;

  return (
    <TableRow>
      <TableCell className="font-medium">
        {campaign.isDeleted ? (
          campaign.title
        ) : (
          <Link
            to={`/campaigns/${campaign.slug}`}
            className="text-primary hover:underline"
            target="_blank"
            rel="noopener noreferrer"
          >
            {campaign.title}
          </Link>
        )}
      </TableCell>
      <TableCell className="whitespace-nowrap">{formatLabel(campaign.type)}</TableCell>
      <TableCell>
        <div className="text-sm">
          <p>{campaign.creator?.name || '—'}</p>
          <p className="text-xs text-muted-foreground">{campaign.creator?.email || ''}</p>
        </div>
      </TableCell>
      <TableCell>
        <div className="flex gap-1">
          <StatusTag tone={badge.tone}>{badge.label}</StatusTag>
          {campaign.isDeleted && <StatusTag tone="error">Deleted</StatusTag>}
        </div>
      </TableCell>
      <TableCell className="text-sm whitespace-nowrap text-muted-foreground">
        {formatDate(campaign.createdAt)}
      </TableCell>
      <TableCell className="text-sm whitespace-nowrap text-muted-foreground">
        {listNeeds(campaign).map((need) => (
          <p key={need}>{getProgressText(campaign, need)}</p>
        ))}
      </TableCell>
      <TableCell className={ACTIONS_CELL}>
        <div className="flex justify-end gap-1">
          <Button
            variant="ghost"
            size="icon-xs"
            onClick={onReview}
            title="Review"
            aria-label={`Review ${campaign.title}`}
          >
            <Eye className="size-4" />
          </Button>
          {getValidActions(campaign, user).map((name) => {
            const { icon: Icon, label } = ACTIONS[name];
            return (
              <Button
                key={name}
                variant="ghost"
                size="icon-xs"
                onClick={() => onAction(campaign, name)}
                title={label}
                aria-label={`${label} ${campaign.title}`}
              >
                <Icon className="size-4" />
              </Button>
            );
          })}
        </div>
      </TableCell>
    </TableRow>
  );
}

/** Rows shown while loading */
function SkeletonRows() {
  return Array.from({ length: 5 }, (_, row) => (
    <TableRow key={row}>
      {Array.from({ length: COLUMNS.length + 1 }, (_, cell) => (
        <TableCell key={cell}>
          <Skeleton className="h-4 w-full" />
        </TableCell>
      ))}
    </TableRow>
  ));
}

/** Empty state */
function EmptyState({ tab }) {
  return (
    <div className="flex min-h-[30vh] items-center justify-center rounded-lg border border-dashed border-border p-8">
      <p className="text-sm text-muted-foreground">
        {tab === 'all' ? 'No campaigns yet.' : `No ${tab} campaigns.`}
      </p>
    </div>
  );
}

export default AdminCampaignsPage;
