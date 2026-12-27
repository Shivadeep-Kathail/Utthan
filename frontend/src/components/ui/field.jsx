import { FieldError } from "@/components/feedback/FieldError"

/**
 * A field of a form with its label above it, and below it a hint, or what is
 * wrong instead. `children` gets the props that connect them, for the input:
 *
 *   <Field id="name" label="Full name" error={errors.name?.message}>
 *     {(props) => <Input {...props} {...register('name')} />}
 *   </Field>
 */
function Field({ id, label, hint, error, children }) {
  const below = `${id}-note`

  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-sm font-semibold">{label}</label>
      {children({
        id,
        "aria-invalid": Boolean(error),
        "aria-describedby": error || hint ? below : undefined,
      })}
      {hint && !error && <p id={below} className="text-xs text-muted-foreground">{hint}</p>}
      <FieldError id={below}>{error}</FieldError>
    </div>
  );
}

export { Field }
