import { Link, useParams } from 'react-router-dom';
import { EditForm } from '@/components/create/EditForm';
import { Notice } from '@/components/feedback/Notice';
import { PageError } from '@/components/feedback/PageError';
import { buttonVariants } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useCampaignToEdit } from '@/hooks/useCampaignToEdit';
import { asksFor } from '@/utils/needs';

/**
 * Starts afresh for every campaign. The form only reads its values once, so
 * otherwise it could show one campaign and save it as another.
 */
function EditCampaignPage() {
  const { slug } = useParams();
  return <EditCampaign key={slug} slug={slug} />;
}

/**
 * Edit a campaign. What its creator can change depends on its status:
 *
 *   pending, rejected  everything but what it asks for
 *   active             the same, but most changes hide it until it was reviewed,
 *                      so the form asks first
 *   flagged, closed    only the payout details, when it raises money
 *
 * Admins can always change the campaigns of others, without a review.
 */
function EditCampaign({ slug }) {
  const {
    campaign, isOrganiser, mayEdit, isPayoutUnknown, error, reload,
  } = useCampaignToEdit(slug);
  if (error) return <PageError isPage error={error} onRetry={reload} />;

  if (!campaign) return <Page><FormSkeleton /></Page>;
  if (!mayEdit) {
    return <Page><NothingToEdit slug={slug}>You can only edit your own campaigns.</NothingToEdit></Page>;
  }

  const { title, status } = campaign;
  const isPayoutOnly = isOrganiser && ['flagged', 'closed'].includes(status);
  if (isPayoutOnly && !asksFor(campaign, 'money')) {
    return (
      <Page>
        <NothingToEdit slug={slug}>
          {status === 'flagged'
            ? 'This campaign is being reviewed by our moderators, so it cannot be edited right now.'
            : 'This campaign is closed, so it can no longer be edited.'}
        </NothingToEdit>
      </Page>
    );
  }

  return (
    <Page
      note={isPayoutOnly && (
        <>
          <strong>{title}</strong> is {status}, so only its payout details can be changed.
        </>
      )}
      isLive={isOrganiser && status === 'active'}
    >
      <EditForm
        campaign={campaign}
        isOrganiser={isOrganiser}
        isPayoutOnly={isPayoutOnly}
        isPayoutUnknown={isPayoutUnknown}
      />
    </Page>
  );
}

/** `isLive`: its creator should know what a change does to it. */
function Page({ note, isLive, children }) {
  return (
    <div className="pt-2">
      <h1 className="text-3xl font-semibold md:text-4xl">Edit campaign</h1>
      {note && <p className="mt-2 max-w-2xl [overflow-wrap:anywhere]">{note}</p>}
      {isLive && (
        <p className="mt-2 text-pretty text-muted-foreground">
          <strong className="font-semibold text-foreground">This campaign is live.</strong>
          {' '}
          Changing the story or photos hides it until a moderator approves it again.
        </p>
      )}
      <div className={isLive ? 'mt-10' : 'mt-8'}>{children}</div>
    </div>
  );
}

/** Instead of the form. */
function NothingToEdit({ slug, children }) {
  return (
    <Notice
      className="max-w-2xl"
      title={children}
      action={(
        <Link
          to={`/campaigns/${slug}`}
          // With very large text on a phone it needs two lines
          className={buttonVariants({
            variant: 'outline', className: 'h-auto min-h-11 max-w-full py-1.5 text-center whitespace-normal',
          })}
        >
          See the campaign
        </Link>
      )}
    />
  );
}

/** The shape of the first fields, where they will be. */
function FormSkeleton() {
  return (
    <div className="min-h-[60vh]" role="status">
      <span className="sr-only">Loading campaign…</span>
      <div className="appears-late" aria-hidden="true">
        <Skeleton className="h-8 w-40" />
        <div className="mt-6 max-w-2xl space-y-6 min-[60rem]:-mt-8 min-[60rem]:ml-[265px] min-[75rem]:ml-[369px]">
          <Skeleton className="h-18 w-full" />
          <Skeleton className="h-48 w-full" />
          <Skeleton className="h-18 w-full" />
        </div>
      </div>
    </div>
  );
}

export default EditCampaignPage;
