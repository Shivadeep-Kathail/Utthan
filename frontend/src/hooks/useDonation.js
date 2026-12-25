import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { useAuth } from '@/context/AuthContext';
import * as paymentsApi from '@/api/payments.api';
import { loadRazorpay } from '@/lib/razorpay';
import { getAmountError, getAmountRemaining } from '@/utils/donations';
import { formatCurrency } from '@/utils/format';

/**
 * Donating money to a campaign, from choosing an amount to the confirmation.
 *
 *   editing → creating → checkout → verifying → closed, with a thank-you
 *                           │           └→ unconfirmed: paid, but we couldn't
 *                           │              confirm it (yet)
 *                           └→ editing, when the donor closes checkout
 *
 * During "checkout" Razorpay's own window is open. Hide everything else that
 * takes the keyboard, so the two never compete for it.
 *
 *   phase           one of the words above
 *   isBusy          nothing may be changed or closed now
 *   amount          what is in the field, a string. Change it with setAmount
 *   remaining       what the campaign still needs
 *   amountError     why this amount can't be donated, or ''
 *   payment         what Razorpay accepted, once it did
 *   donate          for the form's onSubmit
 *   confirmPayment  ask again whether `payment` arrived
 *   close           start afresh and call `onClose`
 *
 * Razorpay is prepared as soon as `isOpen` is true. `onChange` is called when
 * the campaign should be loaded again.
 */
export function useDonation({ campaign, isOpen, onClose, onChange }) {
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
    if (isOpen) loadRazorpay().catch(() => {});
  }, [isOpen]);

  const close = () => {
    onClose();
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

  const donate = async (event) => {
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

  return {
    phase, isBusy, amount, setAmount, remaining, amountError, payment,
    donate, confirmPayment, close,
  };
}
