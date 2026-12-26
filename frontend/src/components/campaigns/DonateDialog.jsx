import { useHeld } from '@/hooks/useHeld';
import { Notice } from '@/components/feedback/Notice';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

const TEXTS = {
  verifying: {
    title: 'Confirming your payment',
    text: 'This only takes a moment. Please keep this page open.',
  },
  unconfirmed: {
    title: 'Payment received, confirmation pending',
    text: 'Razorpay accepted your payment, but we could not confirm it yet. Please don’t pay again.',
  },
};

/**
 * What happens to a payment that Razorpay accepted: it is being confirmed, or
 * couldn't be yet. Can't be closed while it is being confirmed.
 *
 * `donation` comes from useDonation. The focus goes to `returnTo`, a ref, when
 * it closes.
 */
function DonateDialog({ donation, returnTo }) {
  const { phase, payment, confirmPayment, leavePayment } = donation;
  const isOpen = phase in TEXTS;
  // Its text stays while it fades out
  const shown = useHeld(phase, !isOpen);
  const isVerifying = shown === 'verifying';

  return (
    <Dialog
      open={isOpen}
      onOpenChange={(open) => { if (!open) leavePayment(); }}
      isBusy={phase === 'verifying'}
    >
      <DialogContent finalFocus={returnTo}>
        <DialogHeader>
          <DialogTitle>{TEXTS[shown]?.title}</DialogTitle>
          <DialogDescription>{TEXTS[shown]?.text}</DialogDescription>
        </DialogHeader>

        {shown === 'unconfirmed' && (
          <Notice look="warning" title="What happens now">
            <p>
              Your donation will show as captured under My Donations once it is
              confirmed. Keep this payment ID in case you need help:
            </p>
            <p className="mt-1 font-semibold break-all">{payment.payment_id}</p>
          </Notice>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={leavePayment} disabled={isVerifying}>
            Close
          </Button>
          <Button
            state={isVerifying ? 'sending' : 'idle'}
            sendingLabel="Checking…"
            onClick={() => confirmPayment(payment)}
          >
            Check again
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export { DonateDialog };
