import { Button } from '@/components/ui/button';
import { isUploading } from '@/hooks/usePhotos';
import { formatCurrency, formatLabel, formatNumber } from '@/utils/format';
import { getTypeOfNeeds } from '@/utils/needs';
import { describeItem } from '@/utils/units';

/** The answers of one step, with a button to change them. `status` can change by itself. */
function Answers({ title, note, status, isBusy, onChange, children }) {
  return (
    <section className="border-t border-border py-5 first:border-t-0 first:pt-0 last:pb-0">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-lg font-semibold">{title}</h3>
          {note && <p className="text-sm text-muted-foreground">{note}</p>}
        </div>
        <Button variant="outline" size="sm" disabled={isBusy} onClick={onChange}>
          Change<span className="sr-only"> {title.toLowerCase()}</span>
        </Button>
      </div>
      <dl className="mt-3 space-y-3">{children}</dl>
      {status !== undefined && (
        <p role="status" className={status ? 'mt-3 text-sm' : 'sr-only'}>{status}</p>
      )}
    </section>
  );
}

function Answer({ label, children }) {
  return (
    <div className="grid gap-x-4 sm:grid-cols-[10rem_minmax(0,1fr)]">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="min-w-0 [overflow-wrap:anywhere]">{children}</dd>
    </div>
  );
}

/** Never the whole account number, also not where only a screen reader finds it. */
function Payout({ details }) {
  if (details.method === 'upi') return details.upiId;
  return (
    <>
      <p>{details.accountHolderName}</p>
      <p>Account ending in {details.accountNumber.slice(-4)}</p>
      <p>IFSC code {details.ifsc}</p>
    </>
  );
}

function Photos({ photos, isCover = false }) {
  return (
    <ul className="flex flex-wrap gap-2">
      {photos.map((photo, index) => (
        <li key={photo.id}>
          <img
            src={photo.preview}
            alt={isCover ? 'Cover photo' : `Photo ${index + 1}`}
            className="h-20 rounded-lg border border-border object-cover"
            style={{ aspectRatio: isCover ? '16 / 9' : '4 / 3' }}
          />
        </li>
      ))}
    </ul>
  );
}

/** What is still going on with the photos, said below them. */
function describeUploads(photos) {
  if (photos.some(({ error }) => error)) return "A photo wasn't uploaded. Try it again, or remove it.";
  const count = photos.filter(isUploading).length;
  if (count === 0) return '';
  return count === 1 ? '1 photo is still being uploaded.' : `${count} photos are still being uploaded.`;
}

/**
 * Everything that will be sent. `answers` are the checked ones, see
 * useCampaignSteps, and the photos come as they are right now. `onChange`
 * gets the number of the step to open.
 */
function CheckAnswers({ answers, cover, images, isBusy, onChange }) {
  const { story, needs: { needs, amountNeeded, payoutDetails, items, participantGoal }, place } = answers;
  const uploads = describeUploads([...cover, ...images]);

  return (
    <div className="rounded-xl border border-border bg-card p-4 sm:p-5">
      <Answers title="Your story" isBusy={isBusy} onChange={() => onChange(0)}>
        <Answer label="Title">{story.title}</Answer>
        <Answer label="Description"><p className="whitespace-pre-line">{story.description}</p></Answer>
        <Answer label="Category">{formatLabel(story.category)}</Answer>
        <Answer label="Tags">
          {story.tags.length > 0 ? (
            <ul className="tag-list">
              {story.tags.map((tag) => <li key={tag} className="tag">#{tag}</li>)}
            </ul>
          ) : 'None'}
        </Answer>
      </Answers>

      <Answers
        title="What you need"
        note="You can't change this after sending."
        isBusy={isBusy}
        onChange={() => onChange(1)}
      >
        <Answer label="Type">{formatLabel(getTypeOfNeeds(needs))}</Answer>
        {amountNeeded && <Answer label="Money">{formatCurrency(amountNeeded)}</Answer>}
        {items && (
          <Answer label="Goods">
            <ul>
              {items.map(({ name, needed, unit }) => (
                <li key={name}>{describeItem({ item: name, quantity: needed, unit })}</li>
              ))}
            </ul>
          </Answer>
        )}
        {participantGoal && (
          <Answer label="Volunteers">
            {formatNumber(participantGoal)} {participantGoal === 1 ? 'person' : 'people'}
          </Answer>
        )}
        {payoutDetails && (
          <Answer label={payoutDetails.method === 'upi' ? 'Money goes to UPI ID' : 'Money goes to'}>
            <Payout details={payoutDetails} />
            <p className="text-sm text-muted-foreground">You can change this later.</p>
          </Answer>
        )}
      </Answers>

      <Answers
        title="Place and photos"
        status={uploads}
        isBusy={isBusy}
        onChange={() => onChange(2)}
      >
        <Answer label="Address">{place.location.address}</Answer>
        <Answer label="Cover photo"><Photos photos={cover} isCover /></Answer>
        <Answer label="More photos">
          {images.length > 0 ? <Photos photos={images} /> : 'None'}
        </Answer>
      </Answers>
    </div>
  );
}

export { CheckAnswers };
