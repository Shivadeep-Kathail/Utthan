import { useState } from 'react';
import { toast } from 'sonner';
import { pledgeGoods } from '@/api/goodsDonations.api';
import { getAvailable } from '@/utils/campaigns';
import { getCollectionDays, listItems } from '@/utils/donations';
import { formatDate } from '@/utils/format';
import { getCommonUnit, withUnit } from '@/utils/units';

/**
 * Pledging items to a campaign: what is in the form, its checks and sending it.
 *
 *   rows              the chosen items, as { item, quantity }. Starts with
 *                     `initialItems`, or one empty row
 *   changeItem, changeQuantity, addRow, removeRow
 *   getRowError       why a row can't be pledged, or ''
 *   canAddMoreItems   there are items that no row has yet
 *   address, date     with changeAddress and changeDate
 *   first, last       the days that can be chosen
 *   chosenItems       the campaign's items that have a quantity
 *   total             how much that is together, or how many items when they
 *                     have different units
 *   error             why it couldn't be sent, or ''
 *   isSubmitDisabled  something is missing or wrong, or it is being sent
 *   pledge            check everything and send it
 *
 * Whoever uses this keeps `isSending`, because the dialog around the form must
 * stay open meanwhile. `onClose` is called after a pledge. `onChange` is called
 * when the campaign and the pledges should be loaded again: after a pledge, and
 * after one was refused because someone else was faster.
 */
export function usePledge({
  campaign, initialItems, isSending, setIsSending, onClose, onChange,
}) {
  const [rows, setRows] = useState(
    initialItems.length > 0 ? initialItems : [{ item: '', quantity: '' }],
  );
  const [address, setAddress] = useState('');
  const [date, setDate] = useState('');
  const [error, setError] = useState('');
  const { first, last } = getCollectionDays();

  const changeItem = (index, value) => {
    setRows((prev) =>
      prev.map((row, i) => (i === index ? { ...row, item: value, quantity: '' } : row)),
    );
    setError('');
  };

  const changeQuantity = (index, value) => {
    setRows((prev) =>
      prev.map((row, i) => (i === index ? { ...row, quantity: value } : row)),
    );
    setError('');
  };

  const addRow = () => {
    setRows((prev) => [...prev, { item: '', quantity: '' }]);
    setError('');
  };

  const removeRow = (index) => {
    if (rows.length <= 1) return;
    setRows((prev) => prev.filter((_, i) => i !== index));
    setError('');
  };

  const changeAddress = (value) => {
    setAddress(value);
    setError('');
  };

  const changeDate = (value) => {
    setDate(value);
    setError('');
  };

  const getRowError = (row) => {
    if (!row.item) return '';
    const selectedCampaignItem = campaign.items?.find((i) => i.name === row.item);
    if (!selectedCampaignItem) return 'Invalid item selected.';
    const remaining = getAvailable(selectedCampaignItem);
    if (remaining <= 0) return `${selectedCampaignItem.name} is already fully pledged.`;

    if (row.quantity !== '' && row.quantity !== undefined) {
      const qty = Number(row.quantity);
      if (!Number.isInteger(qty) || qty <= 0) {
        return 'Quantity must be a whole number, at least 1.';
      }
      if (qty > remaining) {
        return `Only ${withUnit(remaining, selectedCampaignItem.unit)} ${selectedCampaignItem.name} still needed.`;
      }
    }
    return '';
  };

  const pledge = async () => {
    // Validate each row
    const validatedItems = [];
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      if (!row.item) {
        setError(`Please select an item for row ${i + 1}.`);
        return;
      }
      const selectedCampaignItem = campaign.items?.find((item) => item.name === row.item);
      if (!selectedCampaignItem) {
        setError(`Item "${row.item}" is not valid for this campaign.`);
        return;
      }
      const qty = Number(row.quantity);
      const remaining = getAvailable(selectedCampaignItem);

      if (!Number.isInteger(qty) || qty <= 0) {
        setError(`Please enter a valid quantity for ${selectedCampaignItem.name}.`);
        return;
      }
      if (qty > remaining) {
        setError(`Only ${withUnit(remaining, selectedCampaignItem.unit)} ${selectedCampaignItem.name} still needed.`);
        return;
      }
      validatedItems.push({ item: row.item, quantity: qty, unit: selectedCampaignItem.unit });
    }

    // Check for duplicate items
    const names = validatedItems.map((v) => v.item);
    if (new Set(names).size !== names.length) {
      setError('Please ensure each item type is only selected once.');
      return;
    }

    if (!address.trim()) {
      setError('Please enter a pickup address.');
      return;
    }
    if (!date) {
      setError('Please select a preferred collection date.');
      return;
    }
    // Typed dates can be outside of what the calendar offers
    if (date < first || date > last || date.length !== last.length) {
      setError(`Please choose a collection date from ${formatDate(first)} to ${formatDate(last)}.`);
      return;
    }

    setError('');
    setIsSending(true);

    try {
      await pledgeGoods(campaign.slug, {
        address: address.trim(),
        items: validatedItems.map(({ item, quantity }) => ({ item, quantity })),
        // Noon, so that it is the same day for people in other time zones
        preferredCollectionDate: new Date(`${date}T12:00`).toISOString(),
      });

      toast.success(`Pledged ${listItems(validatedItems)} — thank you!`);
      onClose();
      onChange();
    } catch (err) {
      setError(err?.message ?? 'Failed to submit pledge. Please try again.');
      // Someone else may have pledged the last items in the meantime
      onChange();
    } finally {
      setIsSending(false);
    }
  };

  const totalQuantity = rows.reduce(
    (sum, row) => sum + (Number(row.quantity) > 0 ? Number(row.quantity) : 0),
    0,
  );

  // 5 kg and 2 pairs can't be added up, so then it only says how many items
  const chosenItems = (campaign.items ?? []).filter((item) =>
    rows.some((row) => row.item === item.name && Number(row.quantity) > 0),
  );
  const total = getCommonUnit(chosenItems) ? totalQuantity : chosenItems.length;

  const availableCampaignItems = (campaign.items ?? []).filter(
    (item) => getAvailable(item) > 0,
  );
  const canAddMoreItems = rows.length < availableCampaignItems.length;

  const hasRowErrors = rows.some((row) => {
    if (!row.item || !row.quantity) return true;
    const q = Number(row.quantity);
    if (!Number.isInteger(q) || q <= 0) return true;
    const item = campaign.items?.find((i) => i.name === row.item);
    if (!item) return true;
    return q > getAvailable(item);
  });

  const isSubmitDisabled =
    isSending || hasRowErrors || !address.trim() || !date;

  return {
    rows, changeItem, changeQuantity, addRow, removeRow, getRowError,
    canAddMoreItems, address, changeAddress, date, changeDate, first, last,
    chosenItems, total, error, isSubmitDisabled, pledge,
  };
}
