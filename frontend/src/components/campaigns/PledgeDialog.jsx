import { useState } from 'react';
import { toast } from 'sonner';
import { AlertCircle, Package, Plus, Trash2 } from 'lucide-react';
import { pledgeGoods } from '@/api/goodsDonations.api';
import { getAvailable } from '@/utils/campaigns';
import { getCollectionDays, listItems } from '@/utils/donations';
import { formatDate } from '@/utils/format';
import { describeTotal, getCommonUnit, withUnit } from '@/utils/units';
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

/**
 * Pledge one or more items to a goods campaign. `initialItems` are the rows it
 * opens with, as { item, quantity }.
 *
 * `onChange` is called when the campaign and the pledges should be loaded
 * again: after a pledge, and after one was refused because someone else was
 * faster.
 */
function PledgeDialog({ campaign, initialItems = [], open, onOpenChange, onChange }) {
  const [isSending, setIsSending] = useState(false);

  return (
    <Dialog open={open} onOpenChange={onOpenChange} isBusy={isSending}>
      <DialogContent className="max-w-lg sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Pledge Goods</DialogTitle>
          <DialogDescription>
            Pledge items for <strong>{campaign.title}</strong>. You will be contacted for collection.
          </DialogDescription>
        </DialogHeader>
        {/* Removed when the dialog closes, so it always starts afresh */}
        <PledgeForm
          campaign={campaign}
          initialItems={initialItems}
          isSending={isSending}
          setIsSending={setIsSending}
          onClose={() => onOpenChange(false)}
          onChange={onChange}
        />
      </DialogContent>
    </Dialog>
  );
}

function PledgeForm({ campaign, initialItems, isSending, setIsSending, onClose, onChange }) {
  const [rows, setRows] = useState(
    initialItems.length > 0 ? initialItems : [{ item: '', quantity: '' }],
  );
  const [address, setAddress] = useState('');
  const [date, setDate] = useState('');
  const [error, setError] = useState('');
  const { first, last } = getCollectionDays();

  const handleItemChange = (index, value) => {
    setRows((prev) =>
      prev.map((row, i) => (i === index ? { ...row, item: value, quantity: '' } : row)),
    );
    setError('');
  };

  const handleQuantityChange = (index, value) => {
    setRows((prev) =>
      prev.map((row, i) => (i === index ? { ...row, quantity: value } : row)),
    );
    setError('');
  };

  const handleAddRow = () => {
    setRows((prev) => [...prev, { item: '', quantity: '' }]);
    setError('');
  };

  const handleRemoveRow = (index) => {
    if (rows.length <= 1) return;
    setRows((prev) => prev.filter((_, i) => i !== index));
    setError('');
  };

  const getRowValidationError = (row) => {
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

  const handleSubmit = async () => {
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

  return (
    <>
      <div className="pledge-dialog-body">
        {/* Multi-item picker section */}
        <div className="pledge-dialog-field">
          <div className="pledge-dialog-section-header">
            <span className="pledge-dialog-label">Items to pledge</span>
            <span className="pledge-dialog-hint">
              {rows.length} {rows.length === 1 ? 'item' : 'items'}
            </span>
          </div>

          <div className="pledge-items-list">
            {rows.map((row, index) => {
              const rowError = getRowValidationError(row);
              const selectedCampaignItem = campaign.items?.find((i) => i.name === row.item);
              const remaining = selectedCampaignItem
                ? getAvailable(selectedCampaignItem)
                : 0;
              const itemPct =
                selectedCampaignItem && selectedCampaignItem.needed > 0
                  ? Math.min((selectedCampaignItem.received / selectedCampaignItem.needed) * 100, 100)
                  : 0;

              return (
                <div key={index} className="pledge-item-row" data-testid={`pledge-item-row-${index}`}>
                  <div className="pledge-item-row-controls">
                    {/* Item selector */}
                    <div className="pledge-item-row-select-wrapper">
                      <select
                        id={`pledge-item-${index}`}
                        className="pledge-dialog-select"
                        value={row.item}
                        onChange={(e) => handleItemChange(index, e.target.value)}
                        disabled={isSending}
                        aria-label={`Select item for row ${index + 1}`}
                      >
                        <option value="">Choose an item…</option>
                        {(campaign.items ?? []).map((item) => {
                          const itemRemaining = getAvailable(item);
                          const isFull = itemRemaining <= 0;
                          const isChosenElsewhere = rows.some(
                            (other, oIdx) => oIdx !== index && other.item === item.name,
                          );
                          const isDisabled = isFull || isChosenElsewhere;
                          let optLabel = item.name;
                          if (isFull) {
                            optLabel += (item.received ?? 0) >= item.needed ? ' (fulfilled)' : ' (fully pledged)';
                          } else if (isChosenElsewhere) {
                            optLabel += ' (already selected)';
                          } else {
                            optLabel += ` (${withUnit(itemRemaining, item.unit)} still needed)`;
                          }

                          return (
                            <option key={item.name} value={item.name} disabled={isDisabled}>
                              {optLabel}
                            </option>
                          );
                        })}
                      </select>
                    </div>

                    {/* Quantity */}
                    <div className="pledge-item-row-qty-wrapper">
                      <input
                        id={`pledge-quantity-${index}`}
                        type="number"
                        min="1"
                        step="1"
                        placeholder={withUnit('Qty', selectedCampaignItem?.unit)}
                        value={row.quantity}
                        onChange={(e) => handleQuantityChange(index, e.target.value)}
                        disabled={isSending || !row.item}
                        className="pledge-dialog-input"
                        aria-label={`Quantity for row ${index + 1}`}
                      />
                    </div>

                    {/* Remove row button */}
                    <button
                      type="button"
                      className="pledge-item-row-remove"
                      onClick={() => handleRemoveRow(index)}
                      disabled={isSending || rows.length <= 1}
                      title={rows.length <= 1 ? 'At least one item required' : 'Remove item'}
                      aria-label={`Remove row ${index + 1}`}
                    >
                      <Trash2 className="size-4" aria-hidden="true" />
                    </button>
                  </div>

                  {/* Item progress info */}
                  {row.item && selectedCampaignItem && (
                    <div className="pledge-dialog-item-info">
                      <div className="pledge-dialog-item-progress">
                        <span className="pledge-dialog-item-progress-text">
                          <strong>{selectedCampaignItem.received ?? 0}</strong> of <strong>{withUnit(selectedCampaignItem.needed, selectedCampaignItem.unit)}</strong> received
                        </span>
                        <div className="pledge-dialog-item-progress-track">
                          <div
                            className="pledge-dialog-item-progress-fill"
                            style={{ width: `${itemPct}%` }}
                          />
                        </div>
                      </div>
                      {remaining > 0 ? (
                        <span className="pledge-dialog-item-remaining">
                          {withUnit(remaining, selectedCampaignItem.unit)} still needed
                        </span>
                      ) : (
                        <span className="pledge-dialog-item-full">Fully pledged</span>
                      )}
                    </div>
                  )}

                  {/* Row validation error */}
                  {rowError && (
                    <div className="pledge-item-row-error" role="alert">
                      <AlertCircle className="size-3 flex-shrink-0" aria-hidden="true" />
                      <span>{rowError}</span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Add another item button */}
          <button
            type="button"
            className="pledge-add-row-btn"
            onClick={handleAddRow}
            disabled={isSending || !canAddMoreItems}
          >
            <Plus className="size-4" aria-hidden="true" />
            <span>
              {canAddMoreItems
                ? 'Add another item'
                : 'All available items selected'}
            </span>
          </button>
        </div>

        {/* Address */}
        <div className="pledge-dialog-field">
          <label className="pledge-dialog-label" htmlFor="pledge-address">
            Pickup address
          </label>
          <Input
            id="pledge-address"
            type="text"
            placeholder="Your address for collection"
            maxLength={500}
            value={address}
            onChange={(e) => {
              setAddress(e.target.value);
              setError('');
            }}
            disabled={isSending}
          />
        </div>

        {/* Collection date */}
        <div className="pledge-dialog-field">
          <label className="pledge-dialog-label" htmlFor="pledge-date">
            Preferred collection date
          </label>
          <Input
            id="pledge-date"
            type="date"
            min={first}
            max={last}
            value={date}
            onChange={(e) => {
              setDate(e.target.value);
              setError('');
            }}
            disabled={isSending}
          />
        </div>

        {/* General error banner */}
        {error && (
          <p className="pledge-dialog-error" role="alert">
            <AlertCircle className="size-3" style={{ display: 'inline', verticalAlign: 'middle', marginRight: '0.25rem' }} aria-hidden="true" />
            {error}
          </p>
        )}

        {/* Loading status */}
        {isSending && (
          <p className="pledge-dialog-status">Submitting pledge…</p>
        )}
      </div>

      <DialogFooter>
        <Button
          variant="outline"
          onClick={onClose}
          disabled={isSending}
        >
          Cancel
        </Button>
        <Button
          onClick={handleSubmit}
          loading={isSending}
          disabled={isSubmitDisabled}
          className="pledge-dialog-submit-btn"
        >
          <Package className="size-4" data-icon="inline-start" aria-hidden="true" />
          Pledge {total > 0 && describeTotal(total, chosenItems)}
        </Button>
      </DialogFooter>
    </>
  );
}

export { PledgeDialog };
