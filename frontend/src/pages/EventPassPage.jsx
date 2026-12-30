import { useParams } from 'react-router-dom';
import { getEventPass } from '@/api/campaigns.api';
import { Fact, Facts, PrintPage } from '@/components/print/PrintPage';
import { describeDays, describeHours, describeMoment, getFirstDay } from '@/utils/eventTime';
import { getReference } from '@/utils/reference';

/** The first day of an event, like a page of a calendar. It is read out as one date. */
function DateBox({ event }) {
  const { month, day, weekday, date } = getFirstDay(event);
  return (
    <div className="w-fit min-w-20 shrink-0 self-start rounded-lg border-[1.5px] border-foreground px-3 py-2 text-center min-[32rem]:min-w-28">
      <p className="sr-only">{date}</p>
      <div aria-hidden="true">
        <p className="text-sm font-semibold">{month}</p>
        <p className="text-4xl font-semibold min-[32rem]:text-5xl">{day}</p>
        <p className="text-sm">{weekday}</p>
      </div>
    </div>
  );
}

/**
 * What somebody who has joined can take to the event. A pass that was printed
 * can be outdated: they left, the date changed or the campaign ended. So the
 * organiser's list is the proof, and the pass says so. The reference is the
 * same in that list, see ManagePanel.
 */
function EventPassPage() {
  const { slug } = useParams();

  return (
    <PrintPage
      key={slug}
      title="Event pass"
      load={getEventPass}
      id={slug}
      back={{ to: '/dashboard?tab=participation', label: 'Participation' }}
      getCampaign={({ pass }) => pass.campaign}
      renderNotes={({ pass }) => (
        <>
          <p>
            Only valid while your name is on the organiser&apos;s list. Check Utthan for changes
            before you go.
          </p>
          <p>Created on {describeMoment(pass.createdAt)}</p>
        </>
      )}
    >
      {({ pass }) => (
        <>
          <div className="mt-10 flex gap-4 max-[20rem]:flex-col min-[32rem]:gap-6">
            <DateBox event={pass} />
            <div className="min-w-0 space-y-1 [overflow-wrap:anywhere]">
              <p className="text-xl font-semibold min-[32rem]:text-2xl">{pass.campaign}</p>
              {describeDays(pass) && <p>{describeDays(pass)}</p>}
              <p>{describeHours(pass)}</p>
              <p>{pass.address}</p>
            </div>
          </div>
          <Facts>
            <Fact name="Name">{pass.name}</Fact>
            <Fact name="Reference">
              <span className="whitespace-nowrap">{getReference(pass.participation)}</span>
            </Fact>
          </Facts>
        </>
      )}
    </PrintPage>
  );
}

export default EventPassPage;
