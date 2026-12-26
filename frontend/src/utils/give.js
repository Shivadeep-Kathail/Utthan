/** Links that open a campaign with the items or the money already filled in. */

import { getAvailable } from '@/utils/campaigns';
import { describeItem } from '@/utils/units';

/** /campaigns/warm-winter?give=Blankets:10. Without a quantity, "Blankets:" */
export function toGiveLink(slug, items) {
  const params = new URLSearchParams(
    items.map(({ name, quantity }) => ['give', `${name}:${quantity ?? ''}`]),
  );
  return `/campaigns/${slug}?${params}`;
}

/**
 * The items in the page's address as rows for the pledge form, with their unit.
 * Anybody can write such a link, so only what this campaign still needs gets
 * through.
 */
export function readGive(params, campaign) {
  const rows = [];
  for (const text of params.getAll('give')) {
    const end = text.lastIndexOf(':');
    const name = text.slice(0, end).trim().toLowerCase();
    const item = campaign.items?.find((one) => one.name.trim().toLowerCase() === name);
    const available = item ? getAvailable(item) : 0;
    if (available === 0 || rows.some((row) => row.item === item.name)) continue;

    const quantity = Number(text.slice(end + 1));
    const isUsable = Number.isInteger(quantity) && quantity > 0;
    rows.push({
      item: item.name,
      quantity: isUsable ? String(Math.min(quantity, available)) : '',
      unit: item.unit,
    });
  }
  return rows;
}

/** /campaigns/new-roof?donate=500. Without an amount, "donate=" */
export const toDonateLink = (slug, amount) =>
  `/campaigns/${slug}?${new URLSearchParams({ donate: amount || '' })}`;

/**
 * The amount in the page's address as text for the money field, or ''. How much
 * the campaign still needs is checked there, as when somebody types it.
 */
export function readDonate(params) {
  const amount = Number(params.get('donate'));
  return Number.isSafeInteger(amount) && amount > 0 ? String(amount) : '';
}

/** 10 × Blankets, Rice — without the quantity when it isn't known */
export const describeRows = (rows) =>
  rows
    .map(({ item, quantity, unit }) =>
      quantity ? describeItem({ item, quantity: Number(quantity), unit }) : item)
    .join(', ');
