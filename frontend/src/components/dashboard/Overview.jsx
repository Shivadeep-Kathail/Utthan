import { useRef } from 'react';
import { Link } from 'react-router-dom';
import { Bell, Check, CircleX, Flag, Landmark, Package } from 'lucide-react';
import { ListError, Row, Rows, RowsSkeleton } from '@/components/dashboard/Rows';
import { Button, buttonVariants } from '@/components/ui/button';
import { useLostFocus } from '@/hooks/useLostFocus';
import { listItems } from '@/utils/donations';
import { formatDate } from '@/utils/format';
import { countPledges, listCampaignTasks, listOwnPromises } from '@/utils/tasks';

/**
 * One thing that needs somebody. `children` says more about it, and `action`
 * is the link or button that takes care of it.
 */
function Task({ icon: Icon, title, action, children }) {
  return (
    // On phones the button is below the text, and starts where the text does
    <Row
      end={<div className="max-sm:ml-8 max-[12rem]:ml-0">{action}</div>}
      className={children && 'sm:items-start'}
    >
      <div className="flex items-start gap-3">
        <Icon className="mt-0.75 size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
        <div className="min-w-0 [overflow-wrap:anywhere]">
          <h4 className="font-semibold">{title}</h4>
          {children && <div className="text-sm text-muted-foreground">{children}</div>}
        </div>
      </div>
    </Row>
  );
}

/** `about` is only read out, because several of them look the same. */
function TaskLink({ to, about, children }) {
  return (
    <Link to={to} className={buttonVariants({ variant: 'outline', size: 'sm' })}>
      {children}
      {about && <span className="sr-only">: {about}</span>}
    </Link>
  );
}

function Reason({ children }) {
  if (!children) return null;
  return (
    <p className="whitespace-pre-line text-foreground">
      <span className="font-semibold">Reason: </span>
      {children}
    </p>
  );
}

/** What one of their campaigns needs, see listCampaignTasks. */
function CampaignTask({ type, campaign, onManage }) {
  const { title, slug, moderationReason, openPledges } = campaign;
  const editPage = `/campaigns/${slug}/edit`;

  switch (type) {
    case 'rejected':
      return (
        <Task
          icon={CircleX}
          title="Your campaign was rejected"
          action={<TaskLink to={editPage} about={title}>Edit and resubmit</TaskLink>}
        >
          <p>{title}</p>
          <Reason>{moderationReason}</Reason>
        </Task>
      );
    case 'flagged':
      return (
        <Task
          icon={Flag}
          title="Your campaign is under review"
          action={<TaskLink to={`/campaigns/${slug}`} about={title}>View campaign</TaskLink>}
        >
          <p>{title}</p>
          <p>Hidden from the public while our moderators review it.</p>
          <Reason>{moderationReason}</Reason>
        </Task>
      );
    case 'collect':
      return (
        <Task
          icon={Package}
          title={`${countPledges(openPledges)} to collect`}
          action={
            <Button variant="outline" size="sm" onClick={() => onManage(campaign, 'goods')}>
              See pledges
              <span className="sr-only"> for {title}</span>
            </Button>
          }
        >
          {title}
        </Task>
      );
    default:
      return (
        <Task
          icon={Landmark}
          title="Payout details missing"
          action={<TaskLink to={editPage} about={title}>Add payout details</TaskLink>}
        >
          <p>{title}</p>
          <p>We need them to send you the funds raised.</p>
        </Task>
      );
  }
}

const MY_DONATIONS = '/dashboard?tab=donations';
const LINK = 'underline underline-offset-3 hover:text-foreground';

/**
 * Only what needs somebody now: for their campaigns, what they promised, and
 * what they haven't read. `campaigns` and `pledges` come from useList. `unread`
 * is null while it isn't known yet.
 */
function Overview({ campaigns, pledges, unread, onManage }) {
  const box = useRef(null);
  // "Try again" goes when it has worked
  useLostFocus(box, !campaigns.error);
  useLostFocus(box, !pledges.error);

  // All at once, so nothing moves down when another answer comes
  const isLoading =
    [campaigns, pledges].some(({ list, error }) => !list && !error) || unread === null;
  const tasks = listCampaignTasks(campaigns.list ?? []);
  const { shown, more } = listOwnPromises(pledges.list ?? []);
  const hasFailed = campaigns.error !== null || pledges.error !== null;
  const isEmpty = tasks.length === 0 && shown.length === 0 && unread === 0;

  const getContent = () => {
    if (isLoading) return <RowsSkeleton />;
    return (
      <div className="space-y-3">
        {campaigns.error && (
          <ListError title="Your campaigns couldn't be loaded" source={campaigns} />
        )}
        {pledges.error && <ListError title="Your pledges couldn't be loaded" source={pledges} />}

        {isEmpty && !hasFailed && (
          <div>
            <p className="flex items-center gap-2">
              <Check className="size-5 shrink-0" aria-hidden="true" />
              You&apos;re all caught up.
            </p>
            {/* It starts where the text above does */}
            <p className="mt-1 ml-7 text-muted-foreground">
              <Link to="/campaigns" className={LINK}>Find a campaign to help</Link>
              , or <Link to="/create-campaign" className={LINK}>start your own</Link>.
            </p>
          </div>
        )}
        {!isEmpty && (
          <Rows>
            {tasks.map(({ type, campaign }) => (
              <CampaignTask
                key={`${type}-${campaign._id}`}
                type={type}
                campaign={campaign}
                onManage={onManage}
              />
            ))}
            {shown.map(({ _id, items, campaign, preferredCollectionDate }) => (
              <Task
                key={_id}
                icon={Package}
                title={`You promised ${listItems(items)}`}
                action={<TaskLink to={MY_DONATIONS} about={listItems(items)}>See pledge</TaskLink>}
              >
                <p>{campaign?.title ?? 'Campaign unavailable'}</p>
                <p>Not collected yet. Preferred day {formatDate(preferredCollectionDate)}</p>
              </Task>
            ))}
            {more > 0 && (
              <Task
                icon={Package}
                title={`${more} more ${more === 1 ? 'pledge' : 'pledges'} not collected yet`}
                action={<TaskLink to={MY_DONATIONS}>See all pledges</TaskLink>}
              />
            )}
            {unread > 0 && (
              <Task
                icon={Bell}
                title={`${unread} unread ${unread === 1 ? 'notification' : 'notifications'}`}
                action={<TaskLink to="/dashboard?tab=notifications">Read notifications</TaskLink>}
              />
            )}
          </Rows>
        )}
      </div>
    );
  };

  return (
    <section ref={box} tabIndex={-1} aria-labelledby="needs-attention" className="rounded-xl">
      <h3 id="needs-attention" className="mb-3 text-xl font-semibold">Needs your attention</h3>
      {getContent()}
    </section>
  );
}

export { Overview };
