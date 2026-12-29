import { Controller, useWatch } from 'react-hook-form';
import { CampaignSuggestions } from '@/components/campaigns/CampaignSuggestions';
import { TagInput } from '@/components/campaigns/TagInput';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { CATEGORIES } from '@/utils/campaignRules';

const MAX_DESCRIPTION = 1000;

/**
 * Title, description, category and tags. `form` is from react-hook-form. The
 * children come below them.
 */
function StoryFields({ form, children }) {
  const { control, register, getFieldState, getValues, setValue, formState: { errors } } = form;
  const [title, description, category, tags] = useWatch({
    control, name: ['title', 'description', 'category', 'tags'],
  });

  /** Fill in a field, and check it again if it already shows an error. */
  const choose = (name, value) =>
    setValue(name, value, { shouldDirty: true, shouldValidate: getFieldState(name).invalid });

  /**
   * The AI needs a moment, so this looks at what is in the form by then, not at
   * what was there when it was asked.
   */
  const fillCategory = (suggested) => {
    if (getValues('category')) return false;
    choose('category', suggested);
    return true;
  };

  return (
    <div className="space-y-6">
      <Field id="campaign-title" label="Title" hint="10 to 100 characters" error={errors.title?.message}>
        {(props) => <Input {...props} {...register('title')} />}
      </Field>

      <Field
        id="campaign-description"
        label="Description"
        hint={`${description.length} of ${MAX_DESCRIPTION} characters, at least 50`}
        error={errors.description?.message}
      >
        {(props) => (
          <>
            <Textarea
              // As high as its text, but not higher than 400px
              className="field-sizing-content max-h-100 min-h-40"
              {...props}
              // The example stays when there is an error, so it is read as well
              aria-describedby={`campaign-example ${props['aria-describedby']}`}
              {...register('description')}
            />
            <p id="campaign-example" className="text-sm text-muted-foreground">
              Example: The flood damaged 40 homes in our village. The families need blankets and
              rice. We will hand them out at the school on Sunday.
            </p>
          </>
        )}
      </Field>

      <CampaignSuggestions
        title={title}
        description={description}
        category={category}
        tags={tags.list}
        onCategory={(value) => choose('category', value)}
        onTags={(list) => choose('tags', { ...getValues('tags'), list })}
        fillCategory={fillCategory}
      />

      <Field id="campaign-category" label="Category" error={errors.category?.message}>
        {(props) => (
          <Controller
            name="category"
            control={control}
            render={({ field }) => (
              <Select items={CATEGORIES} value={field.value} onValueChange={field.onChange}>
                <SelectTrigger className="w-full" {...props}>
                  <SelectValue placeholder="Select a category" />
                </SelectTrigger>
                <SelectContent>
                  {CATEGORIES.map(({ value, label }) => (
                    <SelectItem key={value} value={value}>{label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          />
        )}
      </Field>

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
      {children}
    </div>
  );
}

export { StoryFields };
