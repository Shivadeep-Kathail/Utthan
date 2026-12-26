import { useState } from 'react';
import { pledgeGoods } from '@/api/goodsDonations.api';
import { getAvailable } from '@/utils/campaigns';
import { getCollectionDays, listItems } from '@/utils/donations';
import { formatDate } from '@/utils/format';
import { getTrackName } from '@/utils/ownGifts';
import { withUnit } from '@/utils/units';

const NO_ERRORS = { items: '', address: '', date: '', server: '' };

/**
 * Pledging items to a campaign: what was chosen, its checks and sending it.
 *
 *   quantities        { [name]: number }. An item that was chosen keeps its
 *                     place here, also with 0
 *   setQuantity, setQuantities
 *   getItemError      why this quantity of an item can't be pledged, or ''
 *   chosen            the items with a quantity, as { item, quantity, unit }
 *   step              'items', then 'pickup' for the address and the day
 *   checkChosen       says what is wrong with the items. Returns whether they are fine
 *   goToPickup        the next step, once they are
 *   goBack
 *   address, date     with setAddress and setDate
 *   first, last       the days that can be chosen
 *   errors            { items, address, date, server }, or '' for each
 *   pledge            check everything and send it. Returns what is wrong
 *
 * `gift` comes from useGift, and `onPledged` gets the confirmed pledge. When
 * someone else was faster, the numbers change and what was entered stays.
 */
export function usePledge({ campaign, gift, onPledged }) {
  const [quantities, setQuantities] = useState({});
  const [step, setStep] = useState('items');
  const [address, setAddress] = useState('');
  const [date, setDate] = useState('');
  const [errors, setErrors] = useState(NO_ERRORS);
  const { first, last } = getCollectionDays();

  const items = campaign.items ?? [];
  const chosen = items
    .filter(({ name }) => quantities[name] > 0)
    .map(({ name, unit }) => ({ item: name, quantity: quantities[name], unit }));

  const clearError = (...names) =>
    setErrors((current) => ({
      ...current, server: '', ...Object.fromEntries(names.map((name) => [name, ''])),
    }));

  const setQuantity = (name, quantity) => {
    setQuantities((current) => ({ ...current, [name]: quantity }));
    clearError('items');
    gift.forgetThanks();
  };

  const getItemError = (item) => {
    const quantity = quantities[item.name] ?? 0;
    if (quantity === 0) return '';
    const available = getAvailable(item);
    if (available === 0) return `${item.name} is already fully pledged.`;
    if (!Number.isInteger(quantity) || quantity < 0) {
      return 'Quantity must be a whole number, at least 1.';
    }
    if (quantity > available) {
      return `Only ${withUnit(available, item.unit)} ${item.name} still needed.`;
    }
    return '';
  };

  const checkItems = () => {
    if (chosen.length === 0) return 'Choose at least one item first.';
    return items.map(getItemError).find(Boolean) ?? '';
  };

  const checkDate = () => {
    if (!date) return 'Please select a preferred collection date.';
    // The calendar doesn't offer others. But the page may be open since
    // yesterday, so today is asked for again
    const { first, last } = getCollectionDays();
    if (date < first || date > last || date.length !== last.length) {
      return `Please choose a collection date from ${formatDate(first)} to ${formatDate(last)}.`;
    }
    return '';
  };

  const checkChosen = () => {
    const problem = checkItems();
    setErrors({ ...NO_ERRORS, items: problem });
    return !problem;
  };

  const send = async () => {
    gift.start(
      Object.fromEntries(
        chosen.map(({ item, quantity }) => [getTrackName(campaign, 'goods', item), quantity]),
      ),
    );
    let pledge;
    try {
      const { data } = await pledgeGoods(campaign.slug, {
        address: address.trim(),
        items: chosen.map(({ item, quantity }) => ({ item, quantity })),
        // Noon, so that it is the same day for people in other time zones
        preferredCollectionDate: new Date(`${date}T12:00`).toISOString(),
      });
      pledge = data.donation;
    } catch (err) {
      setErrors({
        ...NO_ERRORS, server: err?.message ?? 'Failed to submit pledge. Please try again.',
      });
      gift.stop();
      return;
    }
    await gift.confirm();
    onPledged(pledge);
    setQuantities({});
    await gift.thank(`Pledged ${listItems(chosen)} — thank you!`);
    setStep('items');
    setAddress('');
    setDate('');
  };

  const pledge = () => {
    const problems = {
      items: checkItems(),
      address: address.trim() ? '' : 'Please enter a pickup address.',
      date: checkDate(),
      server: '',
    };
    setErrors(problems);
    if (!problems.items && !problems.address && !problems.date) send();
    return problems;
  };

  return {
    quantities, setQuantity, setQuantities, getItemError, chosen,
    step, checkChosen, goToPickup: () => setStep('pickup'), goBack: () => setStep('items'),
    address, setAddress: (value) => { setAddress(value); clearError('address'); },
    date, setDate: (value) => { setDate(value); clearError('date'); },
    first, last, errors, pledge,
  };
}
