import { z } from 'zod/v4';
import { ERROR_CODES } from '@/utils/apiError';
import { CATEGORY_OPTIONS } from '@/utils/filters';
import { DRIVE, getNeedsOfType, getTypeOfNeeds, NEEDS } from '@/utils/needs';
import { getTagsError, withTyped } from '@/utils/tags';
import { UNITS } from '@/utils/units';

/**
 * What has to be filled in for a campaign, and how it is sent. The server
 * checks the same, see backend/models/campaignModel.js.
 *
 * A new campaign has a schema for each step of its form, because "Next" checks
 * one step only. The edit page checks everything at once.
 */

export const CATEGORIES = CATEGORY_OPTIONS.filter(({ value }) => value !== '');

// ── What both have ─────────────────────────────────────────────

const storyFields = {
  title: z
    .string()
    .trim()
    .min(10, 'Title must be at least 10 characters')
    .max(100, 'Title cannot exceed 100 characters'),
  description: z
    .string()
    .trim()
    .min(50, 'Description must be at least 50 characters')
    .max(1000, 'Description cannot exceed 1000 characters'),
  category: z.enum(
    CATEGORIES.map(({ value }) => value),
    { message: 'Please select a category' },
  ),
  // A tag that was typed but not added yet counts too
  tags: z.preprocess(
    ({ list, text }) => withTyped(list, text),
    z.array(z.string()).superRefine((tags, ctx) => {
      const message = getTagsError(tags);
      if (message) ctx.addIssue({ code: 'custom', message });
    }),
  ),
};

const itemSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Item name is required')
    .max(100, 'Item name cannot exceed 100 characters'),
  needed: z.coerce.number().min(1, 'Enter at least 1'),
  // Older campaigns have none, and their items can't be changed
  unit: z.enum(UNITS).optional(),
});

const locationSchema = z.object({
  type: z.literal('Point'),
  coordinates: z
    .array(z.number())
    .length(2, 'Search for the address and choose a result, or click the map')
    .refine(
      ([lng, lat]) =>
        lng >= -180 && lng <= 180 && lat >= -90 && lat <= 90,
      'Invalid coordinates',
    ),
  address: z
    .string()
    .trim()
    .min(1, 'Address is required')
    .max(500, 'Address cannot exceed 500 characters'),
});

const payoutDetailsSchema = z
  .object({
    method: z.enum(['upi', 'bank']),
    upiId: z.string().trim().optional(),
    accountHolderName: z.string().trim().optional(),
    accountNumber: z.string().trim().optional(),
    ifsc: z.string().trim().toUpperCase().optional(),
  })
  .superRefine((details, ctx) => {
    const check = (isValid, field, message) => {
      if (!isValid) ctx.addIssue({ code: 'custom', path: [field], message });
    };

    if (details.method === 'upi') {
      check(
        /^[a-zA-Z0-9._-]+@[a-zA-Z0-9]+$/.test(details.upiId ?? ''),
        'upiId',
        'Enter a valid UPI ID (e.g. name@bank)',
      );
      return;
    }
    check(
      details.accountHolderName,
      'accountHolderName',
      'Account holder name is required',
    );
    check(
      (details.accountHolderName ?? '').length <= 100,
      'accountHolderName',
      'Account holder name cannot exceed 100 characters',
    );
    check(
      /^\d{9,18}$/.test(details.accountNumber ?? ''),
      'accountNumber',
      'Account number must be 9-18 digits',
    );
    check(
      /^[A-Z]{4}0[A-Z0-9]{6}$/.test(details.ifsc ?? ''),
      'ifsc',
      'Invalid IFSC code (e.g. HDFC0001234)',
    );
  });

export const EMPTY_PAYOUT = {
  method: 'upi',
  upiId: '',
  accountHolderName: '',
  accountNumber: '',
  ifsc: '',
};

// ── A new campaign, step by step ───────────────────────────────

export const storySchema = z.object(storyFields);

/** Goals can't be changed afterwards, so they are checked more strictly here. */
const wholeNumber = (schema) =>
  schema.refine(Number.isInteger, { message: 'Enter a whole number' });

const newItemsSchema = z
  .array(itemSchema.extend({ needed: wholeNumber(itemSchema.shape.needed) }))
  .superRefine((items, ctx) => {
    const seen = new Set();
    items.forEach(({ name }, index) => {
      const key = name.toLowerCase();
      if (seen.has(key)) {
        ctx.addIssue({
          code: 'custom',
          path: [index, 'name'],
          message: 'This item is already listed',
        });
      }
      seen.add(key);
    });
  });

/** What isn't asked for is neither checked nor sent, also when it is filled in. */
export const needsSchema = z.preprocess(
  ({ needs, amountNeeded, payoutDetails, items, participantGoal }) => ({
    needs,
    ...(needs.includes('money') && { amountNeeded, payoutDetails }),
    ...(needs.includes('goods') && { items }),
    ...(needs.includes('people') && { participantGoal }),
  }),
  z.object({
    needs: z.array(z.enum(NEEDS)).min(1, 'Choose at least one'),
    amountNeeded: wholeNumber(
      z.coerce.number().min(1, 'Amount needed must be at least 1'),
    ).optional(),
    payoutDetails: payoutDetailsSchema.optional(),
    items: newItemsSchema.optional(),
    participantGoal: wholeNumber(
      z.coerce.number().min(1, 'You need at least 1 person'),
    ).optional(),
  }),
);

/** See usePhotos. One that is still on its way has neither an address nor an error. */
const photosSchema = z
  .array(z.object({ url: z.string().optional(), error: z.string().optional() }))
  .refine((photos) => photos.every(({ error }) => !error), {
    message: "Try the photo that wasn't uploaded again, or remove it",
  });

export const placeSchema = z.object({
  location: locationSchema,
  coverImage: photosSchema.refine((photos) => photos.length > 0, {
    message: 'Cover photo is required',
  }),
  images: photosSchema,
});

export const EMPTY_ITEM = { name: '', needed: 0, unit: 'pieces' };

/** What the three steps start with. */
export const NEW_CAMPAIGN = {
  story: { title: '', description: '', category: '', tags: { list: [], text: '' } },
  needs: {
    needs: [],
    amountNeeded: '',
    payoutDetails: EMPTY_PAYOUT,
    items: [EMPTY_ITEM],
    participantGoal: 0,
  },
  place: {
    location: { type: 'Point', coordinates: [], address: '' },
    coverImage: [],
    images: [],
  },
};

/** The checked answers of the three steps, as createCampaign sends them. */
export function toCampaign({ story, needs: { needs, ...goals }, place }) {
  const { location, coverImage: [cover], images } = place;
  return {
    ...story,
    type: getTypeOfNeeds(needs),
    ...goals,
    location,
    coverImage: cover.url,
    images: images.map(({ url }) => url),
  };
}

/** What the messages of the server are about, in the order of the form. */
const REFUSED = [
  { words: /campaign (title|name)/i, step: 'story', field: 'title' },
  { words: /campaign description|have a description/i, step: 'story', field: 'description' },
  { words: /category/i, step: 'story', field: 'category' },
  { words: /\btags?\b/i, step: 'story', field: 'tags' },
  { words: /amount ?needed/i, step: 'needs', field: 'amountNeeded' },
  { words: /UPI/, step: 'needs', field: 'payoutDetails.upiId' },
  { words: /account holder/i, step: 'needs', field: 'payoutDetails.accountHolderName' },
  { words: /account number/i, step: 'needs', field: 'payoutDetails.accountNumber' },
  { words: /IFSC/, step: 'needs', field: 'payoutDetails.ifsc' },
  { words: /\bitems?\b/i, step: 'needs', field: 'items.0.name' },
  { words: /participant ?goal/i, step: 'needs', field: 'participantGoal' },
  { words: /address|coordinates|location/i, step: 'place', field: 'location.address' },
  { words: /cover image/i, step: 'place', field: 'coverImage' },
  { words: /gallery/i, step: 'place', field: 'images' },
];

/**
 * The step and field that an error of the server is about, and what it says.
 * This only happens when the server checks something that the form doesn't.
 */
export function findRefused({ code, message }) {
  const text = message.replace(/^Invalid input data, /, '');
  const found = code === ERROR_CODES.VALIDATION && REFUSED.find(({ words }) => words.test(text));
  return found ? { ...found, message: text } : null;
}

// ── The edit page ──────────────────────────────────────────────

/** Used when only the payout details of a campaign can be edited. */
export const payoutOnlySchema = z.object({ payoutDetails: payoutDetailsSchema });

/** Does the campaign in the form ask for this? */
export const asks = ({ type, needs }, need) => getNeedsOfType(type, needs).includes(need);

export const campaignSchema = z.preprocess(
  // Strip type-conditional fields BEFORE validation so that default
  // values for hidden fields (e.g. items: [{ name: '', needed: '' }])
  // don't cause silent validation failures.
  (val) => {
    const d = { ...val };
    const needs = getNeedsOfType(d.type, d.needs);
    if (!needs.includes('money')) d.amountNeeded = undefined;
    if (!needs.includes('money')) d.payoutDetails = undefined;
    if (!needs.includes('people')) d.participantGoal = undefined;
    if (!needs.includes('goods')) d.items = undefined;
    return d;
  },
  z
    .object({
      ...storyFields,
      type: z.string(),
      // Only for a community drive
      needs: z.array(z.enum(NEEDS)),
      amountNeeded: z.coerce.number().optional(),
      participantGoal: z.coerce.number().optional(),
      items: z.array(itemSchema).optional(),
      coverImage: z.string().min(1, 'Cover image is required'),
      images: z.array(z.string()),
      location: locationSchema,
      payoutDetails: payoutDetailsSchema.optional(),
    })
    .refine((data) => data.type !== DRIVE || data.needs.length >= 2, {
      message: 'Choose at least two. For only one, choose another campaign type',
      path: ['needs'],
    })
    .refine(
      (data) => !asks(data, 'money') || (data.amountNeeded ?? 0) >= 1,
      { message: 'Amount needed must be at least 1', path: ['amountNeeded'] },
    )
    .refine(
      (data) => !asks(data, 'people') || (data.participantGoal ?? 0) >= 1,
      {
        message: 'Participant goal must be at least 1',
        path: ['participantGoal'],
      },
    )
    .refine(
      (data) => !asks(data, 'goods') || data.items?.length >= 1,
      { message: 'At least one item is required', path: ['items'] },
    ),
);

/**
 * Used when the saved payout details could not be loaded. Fields that are
 * still empty then mean "keep them", so they are neither checked nor sent.
 */
export const keepUnknownPayoutSchema = z.preprocess((values) => {
  const { method: _, ...fields } = values.payoutDetails;
  return Object.values(fields).some((text) => text?.trim())
    ? values
    : { ...values, payoutDetails: undefined };
}, campaignSchema);
