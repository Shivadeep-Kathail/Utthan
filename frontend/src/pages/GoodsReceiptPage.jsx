import { useParams } from 'react-router-dom';
import { getGoodsReceipt } from '@/api/goodsDonations.api';
import { GivenBy, Items, NoTaxReceipt, Stitches } from '@/components/print/Gift';
import { Fact, Facts, PrintPage } from '@/components/print/PrintPage';
import { describeLongDay } from '@/utils/eventTime';

/**
 * What a donor can print for goods that were collected, with the day in India.
 * For older ones that day isn't known. Then it says when they were pledged, and
 * that they were collected.
 */
function GoodsReceiptPage() {
  const { id } = useParams();

  return (
    <PrintPage
      key={id}
      title="Goods acknowledgement"
      load={getGoodsReceipt}
      id={id}
      back={{ to: '/dashboard?tab=donations', label: 'My donations' }}
      getCampaign={({ receipt }) => receipt.campaign}
      renderNotes={() => <NoTaxReceipt />}
    >
      {({ receipt }) => (
        <>
          <Stitches />
          <Items items={receipt.items} />
          <GivenBy donor={receipt.donor} campaign={receipt.campaign} />
          {receipt.collectedAt ? (
            <Facts isStacked>
              <Fact name="Collected on">{describeLongDay(receipt.collectedAt)}</Fact>
              <Fact name="Pledged on" isQuiet>{describeLongDay(receipt.pledgedAt)}</Fact>
            </Facts>
          ) : (
            <Facts>
              <Fact name="Pledged on">{describeLongDay(receipt.pledgedAt)}</Fact>
              {/* The server only sends it when they are */}
              <Fact name="Status">Collected by the organiser</Fact>
            </Facts>
          )}
        </>
      )}
    </PrintPage>
  );
}

export default GoodsReceiptPage;
