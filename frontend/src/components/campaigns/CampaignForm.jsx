import { lazy, Suspense, useState } from 'react';
import { useForm, useFieldArray, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { DollarSign, HeartHandshake, Users, Package } from 'lucide-react';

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
import { FieldError } from '@/components/feedback/FieldError';
import {
  asks, campaignSchema, CATEGORIES, EMPTY_PAYOUT, keepUnknownPayoutSchema, payoutOnlySchema,
} from '@/utils/campaignRules';
import { DRIVE, getNeedsOfType, listNeeds, NEEDS } from '@/utils/needs';
import { UNITS } from '@/utils/units';

// The map is large, so the rest of the form doesn't wait for it
const LocationPicker = lazy(async () => {
  const module = await import('@/components/campaigns/LocationPicker');
  return { default: module.LocationPicker };
});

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

/** What is in the form at first: the campaign as it is saved. */
function buildDefaults(campaign) {
  const { location, payoutDetails } = campaign;
  return {
    title: campaign.title || '',
    description: campaign.description || '',
    category: campaign.category || '',
    tags: { list: campaign.tags ?? [], text: '' },
    type: campaign.type || 'fundraising',
    needs: listNeeds(campaign),
    amountNeeded: campaign.amountNeeded ?? '',
    participantGoal: campaign.participantGoal ?? '',
    items: (campaign.items ?? []).map(({ name, needed, unit }) => ({ name, needed, unit })),
    coverImage: campaign.coverImage || '',
    images: campaign.images ?? [],
    location: {
      type: 'Point',
      coordinates: location?.coordinates || [],
      address: location?.address || '',
    },
    payoutDetails: {
      method: payoutDetails?.method || EMPTY_PAYOUT.method,
      upiId: payoutDetails?.upiId || '',
      accountHolderName: payoutDetails?.accountHolderName || '',
      accountNumber: payoutDetails?.accountNumber || '',
      ifsc: payoutDetails?.ifsc || '',
    },
  };
}

/**
 * CampaignForm — the form to edit a campaign. A new one is made in steps, see
 * CreateCampaignPage.
 *
 * Props:
 * - initialData: the campaign
 * - onSubmit:    async (validatedData) => void
 * - isSubmitting: boolean
 * - payoutOnly:  show and submit only the payout details
 * - payoutUnknown: the saved payout details could not be loaded
 * - note:        text under the submit button
 */
function CampaignForm({
  initialData,
  onSubmit,
  isSubmitting,
  payoutOnly = false,
  payoutUnknown = false,
  note,
}) {
  const schema = payoutUnknown ? keepUnknownPayoutSchema : campaignSchema;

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

  const { fields } = useFieldArray({ control, name: 'items' });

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

    // The backend only accepts what can be edited
    const {
      title, description, category, tags, coverImage, images, location, payoutDetails,
    } = data;
    const payload = { title, description, category, tags, coverImage, images, location };
    if (asks(data, 'money')) payload.payoutDetails = payoutDetails;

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
              <FieldError>
                {errors.title.message}
              </FieldError>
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
              <FieldError>
                {errors.description.message}
              </FieldError>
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
                <FieldError>
                  {errors.category.message}
                </FieldError>
              )}
            </div>

            {/* The backend doesn't allow changing it */}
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
                    disabled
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
              <p className="text-xs text-muted-foreground mt-1">
                Campaign type cannot be changed after creation.
              </p>
              {errors.type && (
                <FieldError>
                  {errors.type.message}
                </FieldError>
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
      {selectedType === DRIVE && !payoutOnly && <NeedsField value={getValues('needs')} />}

      {needs.includes('money') && !payoutOnly && (
        <fieldset className="create-campaign-section">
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
              disabled
              {...register('amountNeeded')}
            />
            <p className="text-xs text-muted-foreground mt-1">
              Fundraising goal cannot be changed after creation.
            </p>
            {errors.amountNeeded && (
              <FieldError>
                {errors.amountNeeded.message}
              </FieldError>
            )}
          </div>
        </fieldset>
      )}

      {/* ── Payout Details (only when money is raised) ───── */}
      {needs.includes('money') && (
        <fieldset className="create-campaign-section">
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
                <FieldError>{errors.payoutDetails.upiId.message}</FieldError>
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
                  <FieldError>{errors.payoutDetails.accountHolderName.message}</FieldError>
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
                  <FieldError>{errors.payoutDetails.accountNumber.message}</FieldError>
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
                  <FieldError>{errors.payoutDetails.ifsc.message}</FieldError>
                )}
              </div>
            </>
          )}

          {/* Root payoutDetails error */}
          {errors.payoutDetails?.message && (
            <FieldError>{errors.payoutDetails.message}</FieldError>
          )}
        </fieldset>
      )}

      {needs.includes('people') && !payoutOnly && (
        <fieldset className="create-campaign-section">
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
              disabled
              {...register('participantGoal')}
            />
            <p className="text-xs text-muted-foreground mt-1">
              Participant goal cannot be changed after creation.
            </p>
            {errors.participantGoal && (
              <FieldError>
                {errors.participantGoal.message}
              </FieldError>
            )}
          </div>
        </fieldset>
      )}

      {needs.includes('goods') && !payoutOnly && (
        <fieldset className="create-campaign-section">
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
                    disabled
                    {...register(`items.${index}.name`)}
                  />
                  {errors.items?.[index]?.name && (
                    <FieldError>
                      {errors.items[index].name.message}
                    </FieldError>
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
                    disabled
                    {...register(`items.${index}.needed`)}
                  />
                  {errors.items?.[index]?.needed && (
                    <FieldError>
                      {errors.items[index].needed.message}
                    </FieldError>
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
                        disabled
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
              </div>
            ))}
          </div>

          <p className="text-xs text-muted-foreground mt-2">
            Item list cannot be changed after creation.
          </p>

          {errors.items?.root && (
            <FieldError>
              {errors.items.root.message}
            </FieldError>
          )}
          {typeof errors.items?.message === 'string' && (
            <FieldError>
              {errors.items.message}
            </FieldError>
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
          {!isUploading && 'Save Changes'}
        </Button>
        <p className="text-xs text-muted-foreground text-center">
          {note}
        </p>
      </div>
    </form>
  );
}

/** What a community drive asks for. It can't be changed. */
function NeedsField({ value }) {
  return (
    <fieldset className="create-campaign-section">
      <legend className="create-campaign-section-title">
        <HeartHandshake className="inline size-4 mr-1" aria-hidden="true" />
        What do you need?
      </legend>
      <p id="needs-hint" className="text-xs text-muted-foreground mb-4">
        What a drive asks for cannot be changed after creation.
      </p>
      <div className="needs-options">
        {NEEDS.map((need) => {
          const { label, hint, icon: Icon } = NEED_OPTIONS[need];
          return (
            <label key={need} className="needs-option">
              <input
                type="checkbox"
                checked={value.includes(need)}
                readOnly
                disabled
                aria-describedby="needs-hint"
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
    </fieldset>
  );
}

export { CampaignForm };
