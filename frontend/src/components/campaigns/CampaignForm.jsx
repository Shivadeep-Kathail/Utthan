import { lazy, Suspense, useState } from 'react';
import { useForm, useFieldArray, Controller } from 'react-hook-form';
import { z } from 'zod/v4';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  DollarSign,
  HeartHandshake,
  Users,
  Package,
  Plus,
  Trash2,
} from 'lucide-react';

import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from '@/components/ui/select';
import { Spinner } from '@/components/ui/spinner';
import { CampaignSuggestions } from '@/components/campaigns/CampaignSuggestions';
import { GalleryUpload } from '@/components/campaigns/GalleryUpload';
import { ImageUpload } from '@/components/campaigns/ImageUpload';
import { TagInput } from '@/components/campaigns/TagInput';
import { getTagsError, withTyped } from '@/utils/tags';
import { DRIVE, getNeedsOfType, listNeeds, NEEDS } from '@/utils/needs';
import { UNITS } from '@/utils/units';

// The map is large, so the rest of the form doesn't wait for it
const LocationPicker = lazy(async () => {
  const module = await import('@/components/campaigns/LocationPicker');
  return { default: module.LocationPicker };
});

// ── Enums (verified from backend Campaign model) ─────────────────

const CATEGORIES = [
  { value: 'medical', label: 'Medical' },
  { value: 'education', label: 'Education' },
  { value: 'social', label: 'Social' },
  { value: 'animal-welfare', label: 'Animal Welfare' },
  { value: 'disaster-relief', label: 'Disaster Relief' },
  { value: 'women-empowerment', label: 'Women Empowerment' },
  { value: 'child-welfare', label: 'Child Welfare' },
  { value: 'environment', label: 'Environment' },
  { value: 'community-development', label: 'Community Development' },
  { value: 'other', label: 'Other' },
];

const TYPES = [
  { value: 'fundraising', label: 'Fundraising', icon: DollarSign },
  { value: 'participation', label: 'Participation', icon: Users },
  { value: 'goods-donation', label: 'Goods Donation', icon: Package },
  { value: DRIVE, label: 'Community Drive', icon: HeartHandshake },
];

/** What a community drive can ask for. */
const NEED_OPTIONS = {
  money: { label: 'Money', hint: 'People donate online', icon: DollarSign },
  goods: { label: 'Goods', hint: 'People pledge items', icon: Package },
  people: { label: 'Volunteers', hint: 'People join and help', icon: Users },
};

const UNIT_OPTIONS = UNITS.map((unit) => ({ value: unit, label: unit }));

// ── Zod schema (mirrors backend Mongoose validation) ─────────────

const itemSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Item name is required')
    .max(100, 'Item name cannot exceed 100 characters'),
  needed: z.coerce.number().min(1, 'Must need at least 1'),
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

/** Used when only the payout details of a campaign can be edited. */
const payoutOnlySchema = z.object({ payoutDetails: payoutDetailsSchema });

/** Does the campaign in the form ask for this? */
const asks = ({ type, needs }, need) => getNeedsOfType(type, needs).includes(need);

const campaignSchema = z.preprocess(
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
    // A tag that was typed but not added yet counts too
    d.tags = withTyped(d.tags.list, d.tags.text);
    return d;
  },
  z
    .object({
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
        CATEGORIES.map((c) => c.value),
        { message: 'Please select a category' },
      ),
      tags: z.array(z.string()).superRefine((tags, ctx) => {
        const message = getTagsError(tags);
        if (message) ctx.addIssue({ code: 'custom', message });
      }),
      type: z.enum(
        TYPES.map((t) => t.value),
        { message: 'Please select a campaign type' },
      ),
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
const keepUnknownPayoutSchema = z.preprocess((values) => {
  const { method: _, ...fields } = values.payoutDetails;
  return Object.values(fields).some((text) => text?.trim())
    ? values
    : { ...values, payoutDetails: undefined };
}, campaignSchema);

/**
 * Extra rules for a new campaign. The goal can't be changed afterwards, so
 * they don't apply when editing: an older campaign could never be fixed.
 */
const newCampaignSchema = campaignSchema.superRefine((data, ctx) => {
  const requireWhole = (value, path) => {
    if (value !== undefined && !Number.isInteger(value)) {
      ctx.addIssue({ code: 'custom', path, message: 'Enter a whole number' });
    }
  };
  requireWhole(data.amountNeeded, ['amountNeeded']);
  requireWhole(data.participantGoal, ['participantGoal']);

  const seen = new Set();
  data.items?.forEach(({ name, needed }, index) => {
    requireWhole(needed, ['items', index, 'needed']);
    const key = name.toLowerCase();
    if (seen.has(key)) {
      ctx.addIssue({
        code: 'custom',
        path: ['items', index, 'name'],
        message: 'This item is already listed',
      });
    }
    seen.add(key);
  });
});

/**
 * Recursively flatten react-hook-form's nested errors object into a
 * flat array of { path, message } for the error summary display.
 */
function flattenErrors(errors, prefix = '') {
  const result = [];
  for (const key of Object.keys(errors)) {
    if (key === 'ref') continue; // skip RHF internal ref
    const err = errors[key];
    const path = prefix ? `${prefix}.${key}` : key;
    if (err?.message) {
      result.push({ path, message: err.message });
    } else if (typeof err === 'object' && err !== null) {
      result.push(...flattenErrors(err, path));
    }
  }
  return result;
}

const EMPTY_ITEM = { name: '', needed: '', unit: 'pieces' };

/**
 * Build default form values, optionally merging with existing campaign
 * data for edit mode.
 */
function buildDefaults(initialData) {
  const defaultPayout = {
    method: 'upi',
    upiId: '',
    accountHolderName: '',
    accountNumber: '',
    ifsc: '',
  };

  const base = {
    title: '',
    description: '',
    category: '',
    tags: { list: [], text: '' },
    type: 'fundraising',
    needs: [],
    amountNeeded: '',
    participantGoal: '',
    items: [EMPTY_ITEM],
    coverImage: '',
    images: [],
    location: {
      type: 'Point',
      coordinates: [],
      address: '',
    },
    payoutDetails: defaultPayout,
  };

  if (!initialData) return base;

  return {
    title: initialData.title || '',
    description: initialData.description || '',
    category: initialData.category || '',
    tags: { list: initialData.tags ?? [], text: '' },
    type: initialData.type || 'fundraising',
    needs: listNeeds(initialData),
    amountNeeded: initialData.amountNeeded ?? '',
    participantGoal: initialData.participantGoal ?? '',
    items:
      initialData.items && initialData.items.length > 0
        ? initialData.items.map(({ name, needed, unit }) => ({ name, needed, unit }))
        : [EMPTY_ITEM],
    coverImage: initialData.coverImage || '',
    images: initialData.images ?? [],
    location: initialData.location
      ? {
          type: 'Point',
          coordinates: initialData.location.coordinates || [],
          address: initialData.location.address || '',
        }
      : base.location,
    payoutDetails: initialData.payoutDetails
      ? {
          method: initialData.payoutDetails.method || 'upi',
          upiId: initialData.payoutDetails.upiId || '',
          accountHolderName: initialData.payoutDetails.accountHolderName || '',
          accountNumber: initialData.payoutDetails.accountNumber || '',
          ifsc: initialData.payoutDetails.ifsc || '',
        }
      : defaultPayout,
  };
}

/**
 * CampaignForm — shared form component for create and edit.
 *
 * Props:
 * - mode:        'create' | 'edit'
 * - initialData: campaign data for pre-filling (edit mode)
 * - onSubmit:    async (validatedData) => void
 * - isSubmitting: boolean
 * - payoutOnly:  show and submit only the payout details (edit mode)
 * - payoutUnknown: the saved payout details could not be loaded (edit mode)
 * - note:        text under the submit button
 */
function CampaignForm({
  mode = 'create',
  initialData,
  onSubmit,
  isSubmitting,
  payoutOnly = false,
  payoutUnknown = false,
  note,
}) {
  const isEdit = mode === 'edit';
  const editSchema = payoutUnknown ? keepUnknownPayoutSchema : campaignSchema;
  const schema = isEdit ? editSchema : newCampaignSchema;

  const {
    register,
    handleSubmit,
    control,
    watch,
    getFieldState,
    getValues,
    setValue,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(payoutOnly ? payoutOnlySchema : schema),
    defaultValues: buildDefaults(initialData),
  });

  const { fields, append, remove } = useFieldArray({
    control,
    name: 'items',
  });

  const selectedType = watch('type');
  const needs = getNeedsOfType(selectedType, watch('needs'));

  /** Fill in a field, and check it again if it already shows an error. */
  const choose = (name, value) =>
    setValue(name, value, { shouldDirty: true, shouldValidate: getFieldState(name).invalid });

  /**
   * The AI needs a moment, so this looks at what is in the form by then, not at
   * what was there when it was asked.
   */
  const fillCategory = (category) => {
    if (getValues('category')) return false;
    choose('category', category);
    return true;
  };

  // Saving now would leave out the images that are still on their way
  const [isCoverUploading, setIsCoverUploading] = useState(false);
  const [isGalleryUploading, setIsGalleryUploading] = useState(false);
  const isUploading = isCoverUploading || isGalleryUploading;

  const handleFormSubmit = async (data) => {
    if (payoutOnly) {
      await onSubmit(data);
      return;
    }

    // Clean up type-conditional fields before sending
    const { needs: _, ...payload } = data;
    if (!asks(data, 'money')) {
      delete payload.amountNeeded;
      delete payload.payoutDetails;
    }
    if (!asks(data, 'people')) delete payload.participantGoal;
    if (!asks(data, 'goods')) delete payload.items;

    // In edit mode, the backend only accepts: title, description, category, tags,
    // coverImage, images, location, payoutDetails. Strip type-related fields.
    if (isEdit) {
      delete payload.type;
      delete payload.amountNeeded;
      delete payload.participantGoal;
      delete payload.items;
      // payoutDetails is kept when money is raised — it's in the PATCH whitelist
    }

    await onSubmit(payload);
  };

  return (
    <form
      onSubmit={handleSubmit(handleFormSubmit)}
      noValidate
      className="create-campaign-form"
    >
      {/* ── Basic Info ──────────────────────────────────── */}
      {!payoutOnly && (
        <fieldset className="create-campaign-section">
          <legend className="create-campaign-section-title">
            Basic Information
          </legend>

          <div className="form-field">
            <label htmlFor="campaign-title" className="form-label">
              Campaign Title
            </label>
            <Input
              id="campaign-title"
              placeholder="Give your campaign a compelling title (10-100 chars)"
              aria-invalid={!!errors.title}
              {...register('title')}
            />
            {errors.title && (
              <p className="form-error" role="alert">
                {errors.title.message}
              </p>
            )}
          </div>

          <div className="form-field">
            <label htmlFor="campaign-description" className="form-label">
              Description
            </label>
            <textarea
              id="campaign-description"
              className="create-campaign-textarea"
              placeholder="Describe what your campaign is about and why it matters (50-1000 chars)"
              rows={5}
              aria-invalid={!!errors.description}
              {...register('description')}
            />
            <div className="create-campaign-char-count">
              {watch('description')?.length || 0} / 1000
            </div>
            {errors.description && (
              <p className="form-error" role="alert">
                {errors.description.message}
              </p>
            )}
          </div>

          <CampaignSuggestions
            title={watch('title')}
            description={watch('description')}
            category={watch('category')}
            tags={watch('tags').list}
            onCategory={(category) => choose('category', category)}
            onTags={(list) => choose('tags', { ...getValues('tags'), list })}
            fillCategory={fillCategory}
          />

          <div className="create-campaign-row">
            {/* Category */}
            <div className="form-field">
              <label htmlFor="campaign-category" className="form-label">Category</label>
              <Controller
                name="category"
                control={control}
                render={({ field }) => (
                  <Select
                  items={CATEGORIES}
                    value={field.value}
                    onValueChange={field.onChange}
                  >
                    <SelectTrigger
                      id="campaign-category"
                      className="w-full"
                      aria-invalid={!!errors.category}
                    >
                      <SelectValue placeholder="Select a category" />
                    </SelectTrigger>
                    <SelectContent>
                      {CATEGORIES.map((cat) => (
                        <SelectItem key={cat.value} value={cat.value}>
                          {cat.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
              {errors.category && (
                <p className="form-error" role="alert">
                  {errors.category.message}
                </p>
              )}
            </div>

            {/* Type — disabled in edit mode since backend doesn't allow changing it */}
            <div className="form-field">
              <label htmlFor="campaign-type" className="form-label">Campaign Type</label>
              <Controller
                name="type"
                control={control}
                render={({ field }) => (
                  <Select
                  items={TYPES}
                    value={field.value}
                    onValueChange={(val) => {
                      field.onChange(val);
                    }}
                    disabled={isEdit}
                  >
                    <SelectTrigger
                      id="campaign-type"
                      className="w-full"
                      aria-invalid={!!errors.type}
                    >
                      <SelectValue placeholder="Select type" />
                    </SelectTrigger>
                    <SelectContent>
                      {TYPES.map((t) => (
                        <SelectItem key={t.value} value={t.value}>
                          <t.icon className="size-4 mr-1.5 inline" aria-hidden="true" />
                          {t.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
              {isEdit && (
                <p className="text-xs text-muted-foreground mt-1">
                  Campaign type cannot be changed after creation.
                </p>
              )}
              {errors.type && (
                <p className="form-error" role="alert">
                  {errors.type.message}
                </p>
              )}
            </div>
          </div>

          <Controller
            name="tags"
            control={control}
            render={({ field }) => (
              <TagInput
                value={field.value}
                onChange={field.onChange}
                inputRef={field.ref}
                error={errors.tags?.message}
              />
            )}
          />
        </fieldset>
      )}

      {/* ── Type-Conditional Fields ─────────────────────── */}
      {selectedType === DRIVE && !payoutOnly && (
        <Controller
          name="needs"
          control={control}
          render={({ field }) => (
            <NeedsField
              value={field.value}
              onChange={(value) => choose('needs', value)}
              inputRef={field.ref}
              disabled={isEdit}
              error={errors.needs?.message}
            />
          )}
        />
      )}

      {needs.includes('money') && !payoutOnly && (
        <fieldset className="create-campaign-section create-campaign-conditional">
          <legend className="create-campaign-section-title">
            <DollarSign className="inline size-4 mr-1" aria-hidden="true" />
            Fundraising Goal
          </legend>
          <div className="form-field">
            <label htmlFor="campaign-amount" className="form-label">
              Amount Needed (₹)
            </label>
            <Input
              id="campaign-amount"
              type="number"
              min="1"
              step="1"
              placeholder="Enter the target amount"
              aria-invalid={!!errors.amountNeeded}
              disabled={isEdit}
              {...register('amountNeeded')}
            />
            {isEdit && (
              <p className="text-xs text-muted-foreground mt-1">
                Fundraising goal cannot be changed after creation.
              </p>
            )}
            {errors.amountNeeded && (
              <p className="form-error" role="alert">
                {errors.amountNeeded.message}
              </p>
            )}
          </div>
        </fieldset>
      )}

      {/* ── Payout Details (only when money is raised) ───── */}
      {needs.includes('money') && (
        <fieldset className="create-campaign-section create-campaign-conditional">
          <legend className="create-campaign-section-title">
            Payout Details
          </legend>
          <p className="text-xs text-muted-foreground mb-4">
            Only you and Utthan admins can see this. It&apos;s used to send you the funds raised.
          </p>

          {/* Method toggle */}
          <div className="form-field">
            <span id="payout-method-label" className="form-label">Payout Method</span>
            <Controller
              name="payoutDetails.method"
              control={control}
              render={({ field }) => (
                <div className="flex gap-2" role="group" aria-labelledby="payout-method-label">
                  <Button
                    type="button"
                    aria-pressed={field.value === 'upi'}
                    variant={field.value === 'upi' ? 'default' : 'outline'}
                    size="sm"
                    onClick={() => field.onChange('upi')}
                  >
                    UPI
                  </Button>
                  <Button
                    type="button"
                    aria-pressed={field.value === 'bank'}
                    variant={field.value === 'bank' ? 'default' : 'outline'}
                    size="sm"
                    onClick={() => field.onChange('bank')}
                  >
                    Bank Account
                  </Button>
                </div>
              )}
            />
          </div>

          {/* UPI fields */}
          {watch('payoutDetails.method') === 'upi' && (
            <div className="form-field">
              <label htmlFor="payout-upi" className="form-label">UPI ID</label>
              <Input
                id="payout-upi"
                placeholder="e.g. name@bank"
                aria-invalid={!!errors.payoutDetails?.upiId}
                {...register('payoutDetails.upiId')}
              />
              {errors.payoutDetails?.upiId && (
                <p className="form-error" role="alert">{errors.payoutDetails.upiId.message}</p>
              )}
            </div>
          )}

          {/* Bank fields */}
          {watch('payoutDetails.method') === 'bank' && (
            <>
              <div className="form-field">
                <label htmlFor="payout-holder" className="form-label">Account Holder Name</label>
                <Input
                  id="payout-holder"
                  placeholder="Full name as on bank account"
                  aria-invalid={!!errors.payoutDetails?.accountHolderName}
                  {...register('payoutDetails.accountHolderName')}
                />
                {errors.payoutDetails?.accountHolderName && (
                  <p className="form-error" role="alert">{errors.payoutDetails.accountHolderName.message}</p>
                )}
              </div>
              <div className="form-field">
                <label htmlFor="payout-account" className="form-label">Account Number</label>
                <Input
                  id="payout-account"
                  placeholder="9-18 digit account number"
                  aria-invalid={!!errors.payoutDetails?.accountNumber}
                  {...register('payoutDetails.accountNumber')}
                />
                {errors.payoutDetails?.accountNumber && (
                  <p className="form-error" role="alert">{errors.payoutDetails.accountNumber.message}</p>
                )}
              </div>
              <div className="form-field">
                <label htmlFor="payout-ifsc" className="form-label">IFSC Code</label>
                <Input
                  id="payout-ifsc"
                  placeholder="e.g. HDFC0001234"
                  aria-invalid={!!errors.payoutDetails?.ifsc}
                  {...register('payoutDetails.ifsc')}
                />
                {errors.payoutDetails?.ifsc && (
                  <p className="form-error" role="alert">{errors.payoutDetails.ifsc.message}</p>
                )}
              </div>
            </>
          )}

          {/* Root payoutDetails error */}
          {errors.payoutDetails?.message && (
            <p className="form-error" role="alert">{errors.payoutDetails.message}</p>
          )}
        </fieldset>
      )}

      {needs.includes('people') && !payoutOnly && (
        <fieldset className="create-campaign-section create-campaign-conditional">
          <legend className="create-campaign-section-title">
            <Users className="inline size-4 mr-1" aria-hidden="true" />
            Participation Goal
          </legend>
          <div className="form-field">
            <label htmlFor="campaign-participants" className="form-label">
              Participant Goal
            </label>
            <Input
              id="campaign-participants"
              type="number"
              min="1"
              step="1"
              placeholder="How many participants do you need?"
              aria-invalid={!!errors.participantGoal}
              disabled={isEdit}
              {...register('participantGoal')}
            />
            {isEdit && (
              <p className="text-xs text-muted-foreground mt-1">
                Participant goal cannot be changed after creation.
              </p>
            )}
            {errors.participantGoal && (
              <p className="form-error" role="alert">
                {errors.participantGoal.message}
              </p>
            )}
          </div>
        </fieldset>
      )}

      {needs.includes('goods') && !payoutOnly && (
        <fieldset className="create-campaign-section create-campaign-conditional">
          <legend className="create-campaign-section-title">
            <Package className="inline size-4 mr-1" aria-hidden="true" />
            Items Needed
          </legend>

          <div className="create-campaign-items">
            {fields.map((field, index) => (
              <div key={field.id} className="create-campaign-item-row">
                <div className="form-field create-campaign-item-name">
                  <label
                    htmlFor={`item-name-${index}`}
                    className="form-label"
                  >
                    Item Name
                  </label>
                  <Input
                    id={`item-name-${index}`}
                    placeholder="e.g. Blankets"
                    aria-invalid={!!errors.items?.[index]?.name}
                    disabled={isEdit}
                    {...register(`items.${index}.name`)}
                  />
                  {errors.items?.[index]?.name && (
                    <p className="form-error" role="alert">
                      {errors.items[index].name.message}
                    </p>
                  )}
                </div>

                <div className="form-field create-campaign-item-amount">
                  <label
                    htmlFor={`item-needed-${index}`}
                    className="form-label"
                  >
                    Qty Needed
                  </label>
                  <Input
                    id={`item-needed-${index}`}
                    type="number"
                    min="1"
                    step="1"
                    placeholder="1"
                    aria-invalid={!!errors.items?.[index]?.needed}
                    disabled={isEdit}
                    {...register(`items.${index}.needed`)}
                  />
                  {errors.items?.[index]?.needed && (
                    <p className="form-error" role="alert">
                      {errors.items[index].needed.message}
                    </p>
                  )}
                </div>

                <div className="form-field create-campaign-item-amount">
                  <label htmlFor={`item-unit-${index}`} className="form-label">
                    Unit
                  </label>
                  <Controller
                    name={`items.${index}.unit`}
                    control={control}
                    render={({ field: unit }) => (
                      <Select
                        items={UNIT_OPTIONS}
                        value={unit.value ?? null}
                        onValueChange={unit.onChange}
                        disabled={isEdit}
                      >
                        <SelectTrigger id={`item-unit-${index}`} className="w-full">
                          <SelectValue placeholder="Not given" />
                        </SelectTrigger>
                        <SelectContent>
                          {UNIT_OPTIONS.map(({ value, label }) => (
                            <SelectItem key={value} value={value}>{label}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    )}
                  />
                </div>

                {!isEdit && (
                  <Button
                    type="button"
                    variant="destructive"
                    size="icon"
                    className="create-campaign-item-remove"
                    onClick={() => remove(index)}
                    disabled={fields.length <= 1}
                    aria-label={`Remove item ${index + 1}`}
                  >
                    <Trash2 className="size-4" />
                  </Button>
                )}
              </div>
            ))}

            {!isEdit && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => append(EMPTY_ITEM)}
              >
                <Plus className="size-4 mr-1" aria-hidden="true" />
                Add Item
              </Button>
            )}
          </div>

          {isEdit && (
            <p className="text-xs text-muted-foreground mt-2">
              Item list cannot be changed after creation.
            </p>
          )}

          {errors.items?.root && (
            <p className="form-error" role="alert">
              {errors.items.root.message}
            </p>
          )}
          {typeof errors.items?.message === 'string' && (
            <p className="form-error" role="alert">
              {errors.items.message}
            </p>
          )}
        </fieldset>
      )}

      {/* ── Cover Image ─────────────────────────────────── */}
      {!payoutOnly && (
        <fieldset className="create-campaign-section">
          <legend className="create-campaign-section-title">Media</legend>
          <Controller
            name="coverImage"
            control={control}
            render={({ field }) => (
              <ImageUpload
                value={field.value}
                onChange={field.onChange}
                onUploadingChange={setIsCoverUploading}
                error={errors.coverImage?.message}
              />
            )}
          />
          <Controller
            name="images"
            control={control}
            render={({ field }) => (
              <GalleryUpload
                value={field.value}
                onChange={field.onChange}
                onUploadingChange={setIsGalleryUploading}
              />
            )}
          />
        </fieldset>
      )}

      {/* ── Location ────────────────────────────────────── */}
      {!payoutOnly && (
        <fieldset className="create-campaign-section">
          <legend className="create-campaign-section-title">Location</legend>
          <Controller
            name="location"
            control={control}
            render={({ field }) => (
              <Suspense
                fallback={
                  <div className="flex min-h-96 items-center justify-center">
                    <Spinner size="lg" />
                  </div>
                }
              >
                <LocationPicker
                  value={field.value}
                  onChange={field.onChange}
                  error={
                    errors.location?.coordinates?.message ||
                    errors.location?.address?.message ||
                    errors.location?.message
                  }
                />
              </Suspense>
            )}
          />
        </fieldset>
      )}

      {/* ── Submit ──────────────────────────────────────── */}
      <div className="create-campaign-footer">
        {/* Show a summary of all validation errors so the user always
            knows what's blocking submission — even for fields whose
            error display is inside a conditionally-rendered section. */}
        {Object.keys(errors).length > 0 && (
          <div className="form-error-summary" role="alert">
            <p className="form-error-summary-title">
              Please fix the following errors:
            </p>
            <ul className="form-error-summary-list">
              {flattenErrors(errors).map(({ path, message }) => (
                <li key={path}>{message}</li>
              ))}
            </ul>
          </div>
        )}
        <Button
          type="submit"
          size="lg"
          className="create-campaign-submit"
          loading={isSubmitting}
          disabled={isUploading}
        >
          {isUploading && 'Uploading images…'}
          {!isUploading && (isEdit ? 'Save Changes' : 'Create Campaign')}
        </Button>
        <p className="text-xs text-muted-foreground text-center">
          {note ?? 'Your campaign will be reviewed before going live.'}
        </p>
      </div>
    </form>
  );
}

/** What a community drive asks for. Only the fields of these are shown. */
function NeedsField({ value, onChange, inputRef, disabled, error }) {
  const toggle = (need) =>
    onChange(NEEDS.filter((one) => (one === need) !== value.includes(one)));

  return (
    <fieldset className="create-campaign-section create-campaign-conditional">
      <legend className="create-campaign-section-title">
        <HeartHandshake className="inline size-4 mr-1" aria-hidden="true" />
        What do you need?
      </legend>
      <p id="needs-hint" className="text-xs text-muted-foreground mb-4">
        {disabled
          ? 'What a drive asks for cannot be changed after creation.'
          : 'Ask for money, goods and volunteers in one campaign. Choose at least two.'}
      </p>
      <div className="needs-options">
        {NEEDS.map((need, i) => {
          const { label, hint, icon: Icon } = NEED_OPTIONS[need];
          return (
            <label key={need} className="needs-option">
              <input
                ref={i === 0 ? inputRef : undefined}
                type="checkbox"
                checked={value.includes(need)}
                onChange={() => toggle(need)}
                disabled={disabled}
                aria-describedby="needs-hint needs-error"
                aria-invalid={Boolean(error)}
              />
              <Icon className="size-4 shrink-0" aria-hidden="true" />
              <span className="min-w-0">
                <span className="needs-option-label">{label}</span>
                <span className="needs-option-hint">{hint}</span>
              </span>
            </label>
          );
        })}
      </div>
      {error && <p id="needs-error" className="form-error" role="alert">{error}</p>}
    </fieldset>
  );
}

export { CampaignForm };
