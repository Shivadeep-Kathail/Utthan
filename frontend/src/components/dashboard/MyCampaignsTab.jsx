import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import {
  Ellipsis, Eye, Megaphone, Package, Pencil, Plus, SlidersHorizontal, Trash2, TriangleAlert,
} from 'lucide-react';
import { deleteCampaign } from '@/api/campaigns.api';
import { ConfirmDialog } from '@/components/admin/ConfirmDialog';
import { CampaignImage } from '@/components/campaigns/CampaignImage';
import { CardNeed } from '@/components/campaigns/CardNeed';
import { Loaded, ROWS } from '@/components/dashboard/Rows';
import { EmptyState } from '@/components/feedback/EmptyState';
import { Button, buttonVariants } from '@/components/ui/button';
import { Menu, MenuContent, MenuItem, MenuLinkItem, MenuTrigger } from '@/components/ui/menu';
import { Skeleton } from '@/components/ui/skeleton';
import { StatusTag } from '@/components/ui/status-tag';
import { useQuestion } from '@/hooks/useQuestion';
import { CAMPAIGN_STATUS } from '@/utils/campaigns';
import { focusNextTo } from '@/utils/focus';
import { formatDate, formatLabel } from '@/utils/format';
import { waitForDialog } from '@/utils/motion';
import { asksFor } from '@/utils/needs';
import { countPledges } from '@/utils/tasks';

/**
 * While a campaign is flagged or closed, its creator can only change its
 * payout details, which only campaigns that raise money have.
 */
const canEdit = (campaign) =>
  !['flagged', 'closed'].includes(campaign.status) || asksFor(campaign, 'money');

/** As wide as there is room on phones, and in its own column from 960px on. */
const MAIN_ACTION = 'min-w-0 flex-1 max-[20rem]:basis-full sm:max-w-52';

const toRowId = ({ _id }) => `campaign-${_id}`;
const editPageOf = ({ slug }) => `/campaigns/${slug}/edit`;

/**
 * Somebody's own campaigns, with every status. `campaigns` comes from useList,
 * because the overview needs them too. `onManage` gets the campaign, and which
 * of its needs to show first.
 */
function MyCampaignsTab({ campaigns, onManage }) {
  const question = useQuestion(); // whether to delete one
  const [isDeleting, setIsDeleting] = useState(false);

  const handleDelete = async () => {
    const deleted = question.about;
    setIsDeleting(true);
    try {
      await deleteCampaign(deleted.slug).catch((err) => {
        // Already deleted, in another tab for example
        if (err.code !== 'NOT_FOUND') throw err;
      });
      toast.success(`"${deleted.title}" has been deleted.`);
      // The question closes first
      waitForDialog().then(() => {
        const row = document.getElementById(toRowId(deleted));
        if (row) focusNextTo(row);
        campaigns.change((list) => list.filter(({ _id }) => _id !== deleted._id));
      });
      return true;
    } catch (err) {
      toast.error(err.message || 'Failed to delete campaign.');
      return false;
    } finally {
      setIsDeleting(false);
      question.close();
    }
  };

  return (
    <>
      <Loaded
        source={campaigns}
        failed="Your campaigns couldn't be loaded"
        skeleton={<CampaignsSkeleton />}
      >
        {(list) => (list.length === 0 ? (
          <EmptyState
            icon={Megaphone}
            title="You haven't created any campaigns yet"
            action={<Link to="/create-campaign" className={buttonVariants()}>Start a campaign</Link>}
          >
            Ask for money, goods or volunteers. A moderator looks at it before everyone can see it.
          </EmptyState>
        ) : (
          <>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
              <p className="text-sm text-muted-foreground">
                {list.length} {list.length === 1 ? 'campaign' : 'campaigns'}
              </p>
              <Link to="/create-campaign" className={buttonVariants({ variant: 'outline', size: 'sm' })}>
                <Plus aria-hidden="true" />
                Start another campaign
              </Link>
            </div>
            <ul className={ROWS}>
              {list.map((campaign) => (
                <Campaign
                  key={campaign._id}
                  campaign={campaign}
                  onManage={onManage}
                  onDelete={() => question.ask(campaign)}
                />
              ))}
            </ul>
          </>
        ))}
      </Loaded>

      <ConfirmDialog
        open={question.isOpen}
        onOpenChange={(open) => { if (!open) question.close(); }}
        title="Delete this campaign?"
        description="Nobody can see it any more, and you can't get it back. Records of donations and pledges are kept."
        subject={{ label: 'Campaign', name: question.about?.title }}
        confirmLabel="Yes, delete campaign"
        look="destructive"
        loading={isDeleting}
        onConfirm={handleDelete}
      />
    </>
  );
}

/**
 * One campaign. From 960px on, everything is beside each other: photo, what it
 * is, how far it is, and what can be done. Below that, the photo is beside the
 * title, and the rest comes under them. With very large text on a phone, all of
 * it is one below the other.
 */
function Campaign({ campaign, onManage, onDelete }) {
  const { slug, title, status, category, createdAt, coverImage } = campaign;
  const { label, tone } = CAMPAIGN_STATUS[status] ?? CAMPAIGN_STATUS.pending;
  const isRejected = status === 'rejected';

  return (
    <li
      id={toRowId(campaign)}
      tabIndex={-1}
      className="grid grid-cols-[5.5rem_minmax(0,1fr)] gap-x-4 gap-y-3 p-4 max-[20rem]:grid-cols-1 focus-visible:-outline-offset-2 min-[60rem]:grid-cols-[8.5rem_minmax(0,1fr)_16rem_12.5rem] min-[60rem]:gap-x-6"
    >
      <CampaignImage
        address={coverImage}
        alt=""
        loading="lazy"
        className="aspect-4/3 w-full rounded-lg object-cover min-[60rem]:row-span-2 min-[60rem]:aspect-16/10"
        fallback={
          <div className="flex aspect-4/3 w-full items-center justify-center rounded-lg bg-muted min-[60rem]:row-span-2 min-[60rem]:aspect-16/10">
            <Megaphone className="size-5 text-muted-foreground" aria-hidden="true" />
          </div>
        }
      />
      <div className="min-w-0">
        <StatusTag tone={tone}>{label}</StatusTag>
        <h3 className="mt-1 font-semibold [overflow-wrap:anywhere]">
          <Link
            to={`/campaigns/${slug}`}
            className="line-clamp-2 underline-offset-4 hover:underline"
          >
            {title}
          </Link>
        </h3>
        <p className="mt-0.5 text-xs text-muted-foreground">
          {formatLabel(category)} · {formatDate(createdAt)}
        </p>
      </div>
      <div className="col-span-full min-w-0 min-[60rem]:col-span-1">
        <CardNeed campaign={campaign} />
      </div>
      <Attention campaign={campaign} onManage={onManage} />
      <div className="col-span-full flex items-start gap-2 max-[20rem]:flex-wrap min-[60rem]:col-span-1 min-[60rem]:col-start-4 min-[60rem]:row-start-1">
        {isRejected ? (
          <Link
            to={editPageOf(campaign)}
            className={buttonVariants({ variant: 'outline', size: 'sm', className: MAIN_ACTION })}
          >
            Edit and resubmit
            <span className="sr-only">: {title}</span>
          </Link>
        ) : (
          <Button
            variant="outline"
            size="sm"
            className={MAIN_ACTION}
            onClick={() => onManage(campaign)}
          >
            <SlidersHorizontal aria-hidden="true" />
            Manage
            <span className="sr-only"> {title}</span>
          </Button>
        )}
        <MoreMenu campaign={campaign} isRejected={isRejected} onManage={onManage} onDelete={onDelete} />
      </div>
    </li>
  );
}

/** Everything that isn't the main action of a campaign. */
function MoreMenu({ campaign, isRejected, onManage, onDelete }) {
  // What is chosen may open a dialog, which takes the focus from here and gives
  // it back to this button. The panel gives it to what had it, and that must not
  // be a row of the menu, which is gone by then
  const button = useRef(null);
  const handleManage = () => {
    button.current.focus();
    onManage(campaign);
  };

  return (
    <Menu>
      <MenuTrigger
        ref={button}
        render={
          <Button variant="outline" size="icon-sm" aria-label={`More for ${campaign.title}`} />
        }
      >
        <Ellipsis aria-hidden="true" />
      </MenuTrigger>
      <MenuContent>
        <MenuLinkItem render={<Link to={`/campaigns/${campaign.slug}`} />}>
          <Eye aria-hidden="true" />
          View campaign page
        </MenuLinkItem>
        {isRejected && (
          <MenuItem onClick={handleManage}>
            <SlidersHorizontal aria-hidden="true" />
            Manage
          </MenuItem>
        )}
        {canEdit(campaign) && !isRejected && (
          <MenuLinkItem render={<Link to={editPageOf(campaign)} />}>
            <Pencil aria-hidden="true" />
            Edit campaign
          </MenuLinkItem>
        )}
        <MenuItem onClick={onDelete}>
          <Trash2 aria-hidden="true" />
          Delete campaign
        </MenuItem>
      </MenuContent>
    </Menu>
  );
}

const LINK = 'font-semibold underline underline-offset-3 hover:decoration-2';

/** What needs its creator now: the same as on the overview, in short. */
function Attention({ campaign, onManage }) {
  const { status, moderationReason, openPledges, hasPayoutDetails, title } = campaign;
  const isHeldBack = status === 'rejected' || status === 'flagged';
  if (!isHeldBack && !openPledges && hasPayoutDetails !== false) return null;

  return (
    <div className="col-span-full min-w-0 space-y-1.5 text-sm min-[60rem]:col-span-2 min-[60rem]:col-start-2">
      {isHeldBack && moderationReason && (
        <p className="whitespace-pre-line [overflow-wrap:anywhere]">
          <span className="font-semibold">Reason: </span>
          {moderationReason}
        </p>
      )}
      {status === 'flagged' && (
        <p className="text-muted-foreground">
          Hidden from the public while our moderators review it.
        </p>
      )}
      {openPledges > 0 && (
        <p className="flex items-start gap-2">
          <Package className="mt-0.75 size-4 shrink-0" aria-hidden="true" />
          <button
            type="button"
            className={`${LINK} cursor-pointer rounded-sm text-left`}
            onClick={() => onManage(campaign, 'goods')}
          >
            {countPledges(openPledges)} to collect
            <span className="sr-only"> for {title}</span>
          </button>
        </p>
      )}
      {hasPayoutDetails === false && (
        <p className="flex items-start gap-2">
          <TriangleAlert className="mt-0.75 size-4 shrink-0 text-warning" aria-hidden="true" />
          <span>
            Payout details missing.{' '}
            <Link to={editPageOf(campaign)} className={LINK}>Add payout details</Link>
          </span>
        </p>
      )}
    </div>
  );
}

function CampaignsSkeleton() {
  return (
    <div className={`${ROWS} appears-late`} aria-busy="true">
      {[1, 2, 3].map((row) => (
        <div key={row} className="flex gap-4 p-4">
          <Skeleton className="aspect-4/3 w-22 shrink-0 min-[60rem]:aspect-16/10 min-[60rem]:w-34" />
          <div className="min-w-0 flex-1 space-y-2">
            <Skeleton className="h-5 w-20" />
            <Skeleton className="h-5 w-3/5 max-w-80" />
            <Skeleton className="h-4 w-2/5 max-w-40" />
          </div>
        </div>
      ))}
    </div>
  );
}

export { MyCampaignsTab };
