import { Clock, Heart, IndianRupee } from 'lucide-react';
import { useDonation } from '@/hooks/useDonation';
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
 * Donate money to a campaign. What happens in which order is in useDonation.
 *
 * This dialog is hidden during "checkout", while Razorpay's own window is
 * open, so the two never compete for the keyboard.
 *
 * `onChange` is called when the campaign should be loaded again.
 */
function DonateDialog({ campaign, open, onOpenChange, onChange }) {
  const {
    phase, isBusy, amount, setAmount, remaining, amountError, payment,
    donate, confirmPayment, close,
  } = useDonation({
    campaign, isOpen: open, onClose: () => onOpenChange(false), onChange,
  });
  const isPaid = phase === 'verifying' || phase === 'unconfirmed';

  return (
    <Dialog
      open={open && phase !== 'checkout'}
      onOpenChange={(next) => {
        if (!next) close();
      }}
      isBusy={isBusy}
    >
      <DialogContent>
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
          <form onSubmit={donate} className="grid grid-cols-1 gap-4">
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
