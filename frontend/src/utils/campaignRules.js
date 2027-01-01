import { z } from 'zod/v4';
import { ERROR_CODES } from '@/utils/apiError';
import { CONTACT_FIELDS, isPhone, readPhone } from '@/utils/contact';
import {
  EMPTY_EVENT, findEventProblems, fromEventFields, isSameEvent, toEventFields,
} from '@/utils/eventTime';
import { CATEGORY_OPTIONS } from '@/utils/filters';
import { getTypeOfNeeds, NEEDS } from '@/utils/needs';
import { getTagsError, withTyped } from '@/utils/tags';
import { UNITS } from '@/utils/units';

/**
 * What has to be filled in for a campaign, and how it is sent. The server
 * checks the same, see backend/models/campaignModel.js.
 *
 * A new campaign has a schema for each step of its form, because "Next" checks
 * one step only. The edit page checks everything at once, see getEditSchema.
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

/** Both can stay empty. The phone number becomes its 10 digits. */
const contactFields = {
  contactPhone: z
    .string()
    .transform(readPhone)
    .refine((digits) => !digits || isPhone(digits), {
      message: 'Enter an Indian mobile number: 10 digits, starting with 6 to 9',
    }),
  contactEmail: z
    .string()
    .trim()
    .toLowerCase()
    .max(254, 'Email address cannot exceed 254 characters')
    .refine((address) => !address || z.email().safeParse(address).success, {
      message: 'Enter a valid email address',
    }),
};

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

/** The fields of an event. The answer is what is sent: { eventStart, eventEnd }. */
const eventSchema = z
  .object({
    isLonger: z.boolean(),
    day: z.string(),
    lastDay: z.string(),
    from: z.string(),
    to: z.string(),
  })
  .superRefine((fields, ctx) => {
    Object.entries(findEventProblems(fields)).forEach(([field, message]) => {
      ctx.addIssue({ code: 'custom', path: [field], message });
    });
  })
  .transform(fromEventFields);

const EMPTY_PAYOUT = {
  method: 'upi',
  upiId: '',
  accountHolderName: '',
  accountNumber: '',
  ifsc: '',
};

// ── A new campaign, step by step ───────────────────────────────

export const storySchema = z.object({ ...storyFields, ...contactFields });

const wholeNumber = (schema) =>
  schema.refine(Number.isInteger, { message: 'Enter a whole number' });

const itemsSchema = z
  .array(z.object({
    name: z
      .string()
      .trim()
      .min(1, 'Item name is required')
      .max(100, 'Item name cannot exceed 100 characters'),
    needed: wholeNumber(z.coerce.number().min(1, 'Enter at least 1')),
    unit: z.enum(UNITS),
  }))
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
  ({ needs, amountNeeded, payoutDetails, items, participantGoal, event }) => ({
    needs,
    ...(needs.includes('money') && { amountNeeded, payoutDetails }),
    ...(needs.includes('goods') && { items }),
    ...(needs.includes('people') && { participantGoal, event }),
  }),
  z.object({
    needs: z.array(z.enum(NEEDS)).min(1, 'Choose at least one'),
    amountNeeded: wholeNumber(
      z.coerce.number().min(1, 'Amount needed must be at least 1'),
    ).optional(),
    payoutDetails: payoutDetailsSchema.optional(),
    items: itemsSchema.optional(),
    participantGoal: wholeNumber(
      z.coerce.number().min(1, 'You need at least 1 person'),
    ).optional(),
    event: eventSchema.optional(),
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
  story: {
    title: '',
    description: '',
    category: '',
    tags: { list: [], text: '' },
    contactPhone: '',
    contactEmail: '',
  },
  needs: {
    needs: [],
    amountNeeded: '',
    payoutDetails: EMPTY_PAYOUT,
    items: [EMPTY_ITEM],
    participantGoal: 0,
    event: EMPTY_EVENT,
  },
  place: {
    location: { type: 'Point', coordinates: [], address: '' },
    coverImage: [],
    images: [],
  },
};

/** The server only gets the addresses of the photos. */
const toAddresses = ({ coverImage: [cover], images }) => ({
  coverImage: cover.url,
  images: images.map(({ url }) => url),
});

/** The checked answers of the three steps, as createCampaign sends them. */
export const toCampaign = ({
  story: { contactPhone, contactEmail, ...story }, needs: { needs, event, ...goals }, place,
}) => ({
  ...story,
  ...(contactPhone && { contactPhone }),
  ...(contactEmail && { contactEmail }),
  type: getTypeOfNeeds(needs),
  ...goals,
  ...event,
  location: place.location,
  ...toAddresses(place),
});

/** What the messages of the server are about, in the order of the form. */
const REFUSED = [
  { words: /campaign (title|name)/i, step: 'story', field: 'title' },
  { words: /campaign description|have a description/i, step: 'story', field: 'description' },
  { words: /category/i, step: 'story', field: 'category' },
  { words: /\btags?\b/i, step: 'story', field: 'tags' },
  { words: /contact phone/i, step: 'story', field: 'contactPhone' },
  { words: /contact email/i, step: 'story', field: 'contactEmail' },
  { words: /amount ?needed/i, step: 'needs', field: 'amountNeeded' },
  { words: /UPI/, step: 'needs', field: 'payoutDetails.upiId' },
  { words: /account holder/i, step: 'needs', field: 'payoutDetails.accountHolderName' },
  { words: /account number/i, step: 'needs', field: 'payoutDetails.accountNumber' },
  { words: /IFSC/, step: 'needs', field: 'payoutDetails.ifsc' },
  { words: /\bitems?\b/i, step: 'needs', field: 'items.0.name' },
  { words: /participant ?goal/i, step: 'needs', field: 'participantGoal' },
  { words: /event (must end|can last)/, step: 'needs', field: 'event.to' },
  { words: /\bevent\b/, step: 'needs', field: 'event.day' },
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

/** Fields that are still empty mean "keep the ones that are saved". */
const unknownPayoutSchema = z.preprocess(
  ({ method, ...fields }) =>
    (Object.values(fields).some((text) => text.trim()) ? { method, ...fields } : undefined),
  payoutDetailsSchema.optional(),
);

/**
 * The date as it is saved is always fine: it may have passed, and older
 * campaigns have none. It isn't sent again either, so nothing can be wrong with
 * it when the event starts while somebody changes the title.
 */
const getChangedEventSchema = (saved) =>
  z.preprocess(
    (fields) => (isSameEvent(fields, saved) ? undefined : fields),
    eventSchema.optional(),
  );

/**
 * What can be changed later: everything but what the campaign asks for.
 *
 *   hasPayout        it raises money, so it has payout details
 *   event            the fields of its saved date, when that can be changed
 *   isLimited        only the payout and contact details can be changed
 *   isPayoutUnknown  the payout details can stay empty: the saved ones couldn't
 *                    be loaded, or an admin sees that there are none
 */
export function getEditSchema({ hasPayout, event, isLimited, isPayoutUnknown }) {
  const details = {
    ...contactFields,
    ...(hasPayout && {
      payoutDetails: isPayoutUnknown ? unknownPayoutSchema : payoutDetailsSchema,
    }),
  };
  if (isLimited) return z.object(details);
  return z.object({
    ...storyFields,
    ...details,
    ...(event && { event: getChangedEventSchema(event) }),
    ...placeSchema.shape,
  });
}

/** What is in the form at first: the campaign as it is saved. */
export function toAnswers({
  title = '', description = '', category = '', tags = [], location, coverImage, images = [],
  payoutDetails, contactPhone = '', contactEmail = '', eventStart, eventEnd,
}) {
  // Like in usePhotos, but the server has them already
  const toPhoto = (url, index) => ({ id: `saved-${index}`, url, preview: url });
  return {
    title,
    description,
    category,
    tags: { list: tags, text: '' },
    contactPhone,
    contactEmail,
    location: {
      type: 'Point',
      coordinates: location?.coordinates ?? [],
      address: location?.address ?? '',
    },
    coverImage: coverImage ? [toPhoto(coverImage, 0)] : [],
    images: images.map(toPhoto),
    payoutDetails: Object.fromEntries(
      Object.entries(EMPTY_PAYOUT).map(([name, empty]) => [name, payoutDetails?.[name] || empty]),
    ),
    event: toEventFields({ eventStart, eventEnd }),
  };
}

/** Nothing but contact details was changed. `changed` are the names of the fields. */
export const isContactOnly = (changed) =>
  changed.length > 0 && changed.every((name) => CONTACT_FIELDS.includes(name));

/**
 * The checked answers, as updateCampaign sends them. `changed` are the names of
 * the fields that are different from what is saved.
 *
 * A contact detail is only sent when somebody changed it, because its field can
 * be empty although one is saved: it couldn't be loaded, or the account of the
 * creator is closed. When nothing else was changed they are sent alone, and
 * then no campaign has to be reviewed again.
 */
export function toChanges({ coverImage, images, event, ...answers }, changed) {
  const contact = {};
  CONTACT_FIELDS.forEach((name) => {
    if (changed.includes(name)) contact[name] = answers[name];
    delete answers[name];
  });
  if (isContactOnly(changed)) return contact;
  return {
    ...answers,
    ...event,
    ...contact,
    ...(coverImage && toAddresses({ coverImage, images })),
  };
}
