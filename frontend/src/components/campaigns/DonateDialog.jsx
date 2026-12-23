import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Clock, Heart, IndianRupee } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import * as paymentsApi from '@/api/payments.api';
import { loadRazorpay } from '@/lib/razorpay';
import { getAmountError, getAmountRemaining } from '@/utils/donations';
import { formatCurrency } from '@/utils/format';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

const PRESETS = [100, 500, 1000, 5000];

/**
 * Donate money to a fundraising campaign.
 *
 *   editing → creating → checkout → verifying → closed, with a thank-you
 *                           │           └→ unconfirmed: paid, but we couldn't
 *                           │              confirm it (yet)
 *                           └→ editing, when the donor closes checkout
 *
 * This dialog is hidden during "checkout", while Razorpay's own window is
 * open, so the two never compete for the keyboard.
 *
 * `onChange` is called when the campaign should be loaded again.
 */
function DonateDialog({ campaign, open, onOpenChange, onChange }) {
  const { user } = useAuth();
  const [amount, setAmount] = useState('');
  const [phase, setPhase] = useState('editing');
  const [payment, setPayment] = useState(null);

  const remaining = getAmountRemaining(campaign);
  const amountError = getAmountError(amount, remaining);
  const isBusy = ['creating', 'checkout', 'verifying'].includes(phase);

  // Get Razorpay ready while the donor picks an amount. If this fails, the
  // Donate button tries again and shows the error.
  useEffect(() => {
    if (open) loadRazorpay().catch(() => {});
  }, [open]);

  const close = () => {
    onOpenChange(false);
    setAmount('');
    setPhase('editing');
    setPayment(null);
  };

  const confirmPayment = async (paid) => {
    setPayment(paid);
    setPhase('verifying');
    try {
      const res = await paymentsApi.verifyPayment(paid);
      toast.success(
        `Thank you! Your donation of ${formatCurrency(res.data.donation.amount)} has been verified.`,
      );
      close();
      onChange();
    } catch {
      // The money has left the donor's account, so this is not a failed
      // payment. Razorpay also reports it to our server directly.
      setPhase('unconfirmed');
    }
  };

  const openCheckout = (Razorpay, order) => {
    const checkout = new Razorpay({
      key: import.meta.env.VITE_RAZORPAY_KEY_ID,
      amount: order.amount, // in paise
      currency: order.currency,
      name: 'Utthan',
      description: `Donation to "${campaign.title}"`,
      order_id: order.id,
      prefill: { name: user?.name ?? '', email: user?.email ?? '' },
      theme: { color: '#6d5dfc' },
      handler: (response) =>
        confirmPayment({
          order_id: response.razorpay_order_id,
          payment_id: response.razorpay_payment_id,
          signature: response.razorpay_signature,
        }),
      modal: {
        // The donor closed the window. That is not an error.
        ondismiss: () =>
          setPhase((now) => (now === 'checkout' ? 'editing' : now)),
        escape: true,
        confirm_close: true,
      },
    });
    // Checkout stays open after a failed attempt and offers to try again
    checkout.on('payment.failed', (response) => {
      toast.error(
        response?.error?.description ?? 'Payment failed. Please try again.',
      );
    });
    checkout.open();
  };

  const handleDonate = async (event) => {
    event.preventDefault();
    if (amountError || isBusy) return;

    setPhase('creating');
    try {
      if (!import.meta.env.VITE_RAZORPAY_KEY_ID) {
        throw new Error(
          'Payments are not set up on this site yet. Please try again later.',
        );
      }
      // Before the order, so a blocked script doesn't leave one behind
      const Razorpay = await loadRazorpay();
      const res = await paymentsApi.createOrder(campaign._id, Number(amount));
      setPhase('checkout');
      openCheckout(Razorpay, res.data.order);
    } catch (err) {
      setPhase('editing');
      toast.error(
        err?.message ?? 'Could not start the donation. Please try again.',
      );
      // Others may have donated meanwhile, or the campaign may have closed
      if (err?.status) onChange();
    }
  };

  const isPaid = phase === 'verifying' || phase === 'unconfirmed';

  return (
    <Dialog
      open={open && phase !== 'checkout'}
      onOpenChange={(next) => {
        if (!next && !isBusy) close();
      }}
    >
      <DialogContent showCloseButton={!isBusy}>
        {isPaid ? (
          <>
            <DialogHeader>
              <DialogTitle>
                {phase === 'verifying'
                  ? 'Confirming your payment'
                  : 'Payment received, confirmation pending'}
              </DialogTitle>
              <DialogDescription>
                {phase === 'verifying'
                  ? 'This only takes a moment. Please keep this page open.'
                  : 'Razorpay accepted your payment, but we could not confirm it yet. Please don’t pay again.'}
              </DialogDescription>
            </DialogHeader>

            {phase === 'unconfirmed' && (
              <div className="donate-dialog-pending">
                <Clock className="size-4 shrink-0" aria-hidden="true" />
                <div className="min-w-0">
                  <p>
                    Your donation will show as captured under My Donations once
                    it is confirmed. Keep this payment ID in case you need help:
                  </p>
                  <p className="donate-dialog-payment-id">
                    {payment.payment_id}
                  </p>
                </div>
              </div>
            )}

            <DialogFooter>
              <Button variant="outline" onClick={close} disabled={isBusy}>
                Close
              </Button>
              <Button
                onClick={() => confirmPayment(payment)}
                loading={isBusy}
                disabled={isBusy}
              >
                Check again
              </Button>
            </DialogFooter>
          </>
        ) : (
          <form onSubmit={handleDonate} className="grid grid-cols-1 gap-4">
            <DialogHeader>
              <DialogTitle>Make a Donation</DialogTitle>
              <DialogDescription>
                Support <strong>{campaign.title}</strong> with a monetary
                contribution.
              </DialogDescription>
            </DialogHeader>

            <div className="donate-dialog-body">
              <label className="donate-dialog-label" htmlFor="donate-amount">
                Amount (₹)
              </label>
              <div className="donate-dialog-input-wrapper">
                <IndianRupee
                  className="size-4 donate-dialog-input-icon"
                  aria-hidden="true"
                />
                <Input
                  id="donate-amount"
                  type="number"
                  inputMode="numeric"
                  min="1"
                  step="1"
                  placeholder="e.g. 500"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  disabled={isBusy}
                  className="donate-dialog-input"
                  aria-invalid={amount !== '' && !!amountError}
                  aria-describedby="donate-amount-hint"
                  autoFocus
                />
              </div>
              <p
                id="donate-amount-hint"
                className={
                  amount !== '' && amountError
                    ? 'form-error'
                    : 'donate-dialog-hint'
                }
                aria-live="polite"
              >
                {amount !== '' && amountError
                  ? amountError
                  : remaining === 0
                    ? 'This campaign has reached its goal.'
                    : `${formatCurrency(remaining)} still needed`}
              </p>

              <div className="donate-dialog-presets">
                {PRESETS.filter((preset) => preset <= remaining).map(
                  (preset) => (
                    <button
                      key={preset}
                      type="button"
                      className="donate-dialog-preset"
                      disabled={isBusy}
                      onClick={() => setAmount(String(preset))}
                    >
                      {formatCurrency(preset)}
                    </button>
                  ),
                )}
              </div>

              {phase === 'creating' && (
                <p className="donate-dialog-status">Opening checkout…</p>
              )}
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={close}
                disabled={isBusy}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                loading={isBusy}
                disabled={isBusy || !!amountError}
              >
                <Heart
                  className="size-4"
                  data-icon="inline-start"
                  aria-hidden="true"
                />
                Donate {amountError ? '' : formatCurrency(Number(amount))}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

export { DonateDialog };
