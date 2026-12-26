import { useState } from 'react';
import { toast } from 'sonner';
import { useAuth } from '@/context/AuthContext';
import * as paymentsApi from '@/api/payments.api';
import { loadRazorpay } from '@/lib/razorpay';
import { getAmountError, getAmountRemaining } from '@/utils/donations';
import { formatCurrency } from '@/utils/format';
import { waitForDialog } from '@/utils/motion';
import { getTrackName } from '@/utils/ownGifts';

// The main button of Razorpay's window, in our berry. It is always light
const CHECKOUT_COLOR = '#93204F';

/**
 * Donating money to a campaign, from choosing an amount to the confirmation.
 *
 *   editing → creating → checkout → verifying → editing, with a thank-you
 *                           │           └→ unconfirmed: paid, but we couldn't
 *                           │              confirm it (yet)
 *                           └→ editing, when the donor closes checkout
 *
 * During "checkout" Razorpay's own window is open. Don't open anything else
 * that takes the keyboard, so the two never compete for it.
 *
 *   phase           one of the words above
 *   amount          what is in the field, a string. Change it with setAmount
 *   remaining       what the campaign still needs
 *   amountError     why this amount can't be donated, or ''
 *   error           why it couldn't be started, or ''
 *   payment         what Razorpay accepted, once it did
 *   prepare         get Razorpay ready. Not before somebody chooses an amount
 *   donate          open checkout. Only without an amountError
 *   confirmPayment  ask again whether `payment` arrived
 *   leavePayment    go on without the confirmation
 *
 * `gift` comes from useGift. `onDonated` gets the confirmed donation, and
 * `onDismissed` is called when the donor closed checkout.
 */
export function useDonation({ campaign, gift, onDonated, onDismissed }) {
  const { user } = useAuth();
  const [amount, setAmount] = useState('');
  const [phase, setPhase] = useState('editing');
  const [payment, setPayment] = useState(null);
  const [error, setError] = useState('');

  const remaining = getAmountRemaining(campaign);
  const amountError = getAmountError(amount, remaining);

  const changeAmount = (value) => {
    setAmount(value);
    setError('');
    gift.forgetThanks();
  };

  // If this fails, the Donate button tries again and shows the error
  const prepare = () => { loadRazorpay().catch(() => {}); };

  const confirmPayment = async (paid) => {
    setPayment(paid);
    setPhase('verifying');
    let donation;
    try {
      const res = await paymentsApi.verifyPayment(paid);
      donation = res.data.donation;
    } catch {
      // The money has left the donor's account, so this is not a failed
      // payment. Razorpay also reports it to our server directly.
      setPhase('unconfirmed');
      return;
    }
    await gift.confirm();
    setPhase('editing');
    await waitForDialog(); // so that the stitches can be seen
    onDonated(donation);
    setAmount('');
    gift.thank(
      `Thank you! Your donation of ${formatCurrency(donation.amount)} has been verified.`,
    );
  };

  const leavePayment = () => {
    setPhase('editing');
    setAmount('');
    gift.stop({ isPaid: true });
  };

  const openCheckout = (Razorpay, order) => {
    let isPaid = false;
    const checkout = new Razorpay({
      key: import.meta.env.VITE_RAZORPAY_KEY_ID,
      amount: order.amount, // in paise
      currency: order.currency,
      name: 'Utthan',
      description: `Donation to "${campaign.title}"`,
      order_id: order.id,
      prefill: { name: user?.name ?? '', email: user?.email ?? '' },
      theme: { color: CHECKOUT_COLOR },
      handler: (response) => {
        isPaid = true;
        confirmPayment({
          order_id: response.razorpay_order_id,
          payment_id: response.razorpay_payment_id,
          signature: response.razorpay_signature,
        });
      },
      modal: {
        // The donor closed the window. That is not an error.
        ondismiss: () => {
          if (isPaid) return;
          setPhase('editing');
          gift.stop();
          onDismissed();
        },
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

  const donate = async () => {
    setError('');
    setPhase('creating');
    gift.start({ [getTrackName(campaign, 'money')]: Number(amount) });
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
      setError(
        err?.message ?? 'Could not start the donation. Please try again.',
      );
      // Others may have donated meanwhile, or the campaign may have closed
      gift.stop();
    }
  };

  return {
    phase, amount, setAmount: changeAmount, remaining, amountError, error, payment,
    prepare, donate, confirmPayment, leavePayment,
  };
}
