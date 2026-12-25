import { useState } from 'react';
import { AlertCircle, Package, Plus, Trash2 } from 'lucide-react';
import { usePledge } from '@/hooks/usePledge';
import { getAvailable } from '@/utils/campaigns';
import { describeTotal, withUnit } from '@/utils/units';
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
 * Pledge one or more items to a campaign. The checks and sending are in
 * usePledge. `initialItems` are the rows it opens with, as { item, quantity }.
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
  const {
    rows, changeItem, changeQuantity, addRow, removeRow, getRowError,
    canAddMoreItems, address, changeAddress, date, changeDate, first, last,
    chosenItems, total, error, isSubmitDisabled, pledge,
  } = usePledge({
    campaign, initialItems, isSending, setIsSending, onClose, onChange,
  });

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
              const rowError = getRowError(row);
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
                        onChange={(e) => changeItem(index, e.target.value)}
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
                        onChange={(e) => changeQuantity(index, e.target.value)}
                        disabled={isSending || !row.item}
                        className="pledge-dialog-input"
                        aria-label={`Quantity for row ${index + 1}`}
                      />
                    </div>

                    {/* Remove row button */}
                    <button
                      type="button"
                      className="pledge-item-row-remove"
                      onClick={() => removeRow(index)}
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
            onClick={addRow}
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
            onChange={(e) => changeAddress(e.target.value)}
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
            onChange={(e) => changeDate(e.target.value)}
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
          onClick={pledge}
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
