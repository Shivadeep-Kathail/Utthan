import { useParams } from 'react-router-dom';
import { getDonationReceipt } from '@/api/donations.api';
import { Amount, GivenBy, NoTaxReceipt, Stitches } from '@/components/print/Gift';
import { Fact, Facts, PrintPage } from '@/components/print/PrintPage';
import { describeDay } from '@/utils/eventTime';
import { formatCurrency } from '@/utils/format';

/** What a donor can print for a donation of theirs that was paid. */
function DonationReceiptPage() {
  const { id } = useParams();

  return (
    <PrintPage
      key={id}
      title="Donation acknowledgement"
      load={getDonationReceipt}
      id={id}
      back={{ to: '/dashboard?tab=donations', label: 'My donations' }}
      getCampaign={({ receipt }) => receipt.campaign}
      renderNotes={({ receipt }) => (
        <>
          {receipt.isTest && (
            <p className="font-semibold">Test payment. No real money was moved.</p>
          )}
          <NoTaxReceipt />
        </>
      )}
    >
      {({ receipt }) => (
        <>
          <Stitches />
          <Amount>{formatCurrency(receipt.amount)}</Amount>
          <GivenBy donor={receipt.donor} campaign={receipt.campaign} />
          <Facts>
            <Fact name="Paid on">{receipt.paidAt && describeDay(receipt.paidAt)}</Fact>
            <Fact name="Payment ID">{receipt.razorpayPaymentId}</Fact>
          </Facts>
        </>
      )}
    </PrintPage>
  );
}

export default DonationReceiptPage;
