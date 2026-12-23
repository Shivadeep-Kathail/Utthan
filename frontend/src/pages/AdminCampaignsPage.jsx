import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { Eye, ChevronLeft, ChevronRight } from 'lucide-react';

import { useAuth } from '@/context/AuthContext';
import * as adminApi from '@/api/admin.api';

import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  Table, TableHeader, TableBody, TableHead, TableRow, TableCell,
} from '@/components/ui/table';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { Skeleton } from '@/components/ui/skeleton';
import { PageError } from '@/components/feedback/PageError';
import { ACTIONS, getValidActions } from '@/components/admin/campaignActions';
import { ConfirmDialog } from '@/components/admin/ConfirmDialog';
import { CampaignReviewDialog } from '@/components/admin/CampaignReviewDialog';
import {
  STATUS_BADGE, formatCurrency, formatDate, formatSlug,
} from '@/components/admin/campaignFormat';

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

/** Get progress text */
function getProgressText(c) {
  if (c.type === 'fundraising') {
    return `${formatCurrency(c.amountRaised ?? 0)} / ${formatCurrency(c.amountNeeded ?? 0)}`;
  }
  if (c.type === 'participation') {
    return `${c.participantCount ?? 0} / ${c.participantGoal ?? 0}`;
  }
  if (c.type === 'goods-donation' && c.items?.length > 0) {
    const needed = c.items.reduce((s, i) => s + i.needed, 0);
    const received = c.items.reduce((s, i) => s + (i.received ?? 0), 0);
    return `${received} / ${needed} items`;
  }
  return '—';
}

/**
 * Admin Campaign Moderation page.
 */
function AdminCampaignsPage() {
  const { user } = useAuth();

  const [tab, setTab] = useState('pending');
  const [page, setPage] = useState(1);
  const [refreshKey, setRefreshKey] = useState(0);

  const [list, setList] = useState({ campaigns: [], total: 0, totalPages: 0 });
  const [counts, setCounts] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // The action being confirmed: { name, campaign }
  const [confirming, setConfirming] = useState(null);
  const [actionLoading, setActionLoading] = useState(false);

  const [reviewId, setReviewId] = useState(null);

  const refresh = useCallback(() => setRefreshKey((key) => key + 1), []);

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
    setConfirming({ campaign, name });
  };

  const runAction = async (reason) => {
    const { campaign, name } = confirming;
    setActionLoading(true);
    try {
      await ACTIONS[name].run(campaign, reason);
      toast.success(ACTIONS[name].done);
      setConfirming(null);
      refresh();
    } catch (err) {
      toast.error(err.message || 'Action failed.');
      // Someone else changed or removed it, so the list is out of date.
      // After any other error the dialog stays open to try again.
      if (err.status === 409 || err.status === 404) {
        setConfirming(null);
        refresh();
      }
    } finally {
      setActionLoading(false);
    }
  };

  const action = confirming && ACTIONS[confirming.name];

  return (
    <div className="space-y-4">
      <Tabs value={tab} onValueChange={handleTabChange}>
        {/* Seven tabs don't fit on a phone, so the row scrolls sideways */}
        <div className="overflow-x-auto pb-1">
          <TabsList>
            {TABS.map(({ value, label }) => (
              <TabsTrigger key={value} value={value} className="px-2.5">
                {label}
                {counts[value] > 0 && (
                  <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-primary/10 px-1.5 text-[10px] font-semibold text-primary">
                    {counts[value]}
                  </span>
                )}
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
                    role={user?.role}
                    onAction={askToConfirm}
                    onReview={() => setReviewId(campaign._id)}
                  />
                ))}
              </CampaignTable>

              <div className="flex items-center justify-between pt-2">
                <p className="text-sm text-muted-foreground">
                  Page {page} of {list.totalPages} · {list.total} campaign
                  {list.total !== 1 ? 's' : ''}
                </p>
                <div className="flex gap-1">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={page <= 1}
                    onClick={() => setPage(page - 1)}
                  >
                    <ChevronLeft className="size-4" aria-hidden="true" />
                    Previous
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={page >= list.totalPages}
                    onClick={() => setPage(page + 1)}
                  >
                    Next
                    <ChevronRight className="size-4" aria-hidden="true" />
                  </Button>
                </div>
              </div>
            </>
          )}
        </TabsContent>
      </Tabs>

      {confirming && (
        <ConfirmDialog
          key={`${confirming.campaign._id}-${confirming.name}`}
          open
          onOpenChange={(open) => {
            if (!open && !actionLoading) setConfirming(null);
          }}
          title={`${action.label} campaign`}
          description={action.description}
          campaignTitle={confirming.campaign.title}
          confirmLabel={action.confirmLabel ?? action.label}
          destructive={action.destructive}
          needsReason={action.needsReason}
          typeToConfirm={action.typeToConfirm}
          loading={actionLoading}
          onConfirm={runAction}
        />
      )}

      {reviewId && (
        <CampaignReviewDialog
          campaignId={reviewId}
          role={user?.role}
          onClose={() => setReviewId(null)}
          onAction={askToConfirm}
        />
      )}
    </div>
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
function CampaignRow({ campaign, role, onAction, onReview }) {
  const badge = STATUS_BADGE[campaign.status] ?? STATUS_BADGE.pending;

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
      <TableCell className="whitespace-nowrap">{formatSlug(campaign.type)}</TableCell>
      <TableCell>
        <div className="text-sm">
          <p>{campaign.creator?.name || '—'}</p>
          <p className="text-xs text-muted-foreground">{campaign.creator?.email || ''}</p>
        </div>
      </TableCell>
      <TableCell>
        <div className="flex gap-1">
          <Badge variant={badge.variant}>{badge.label}</Badge>
          {campaign.isDeleted && <Badge variant="destructive">Deleted</Badge>}
        </div>
      </TableCell>
      <TableCell className="text-sm whitespace-nowrap text-muted-foreground">
        {formatDate(campaign.createdAt)}
      </TableCell>
      <TableCell className="text-sm whitespace-nowrap text-muted-foreground">
        {getProgressText(campaign)}
      </TableCell>
      <TableCell className={ACTIONS_CELL}>
        <div className="flex justify-end gap-1">
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={onReview}
            title="Review"
            aria-label={`Review ${campaign.title}`}
          >
            <Eye className="size-4" />
          </Button>
          {getValidActions(campaign, role).map((name) => {
            const { icon: Icon, label, destructive } = ACTIONS[name];
            return (
              <Button
                key={name}
                variant={destructive ? 'destructive' : 'ghost'}
                size="icon-sm"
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
