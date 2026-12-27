import { FieldError } from "@/components/feedback/FieldError"
import { cn } from "@/lib/utils"

/**
 * A field of a form with its label above it, and below it a hint, or what is
 * wrong instead. `children` gets the props that connect them, for the input:
 *
 *   <Field id="name" label="Full name" error={errors.name?.message}>
 *     {(props) => <Input {...props} {...register('name')} />}
 *   </Field>
 *
 * `labelClassName` is for a label that only screen readers need.
 */
function Field({ id, label, labelClassName, hint, error, children }) {
  const below = `${id}-note`

  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className={cn("block text-sm font-semibold", labelClassName)}>{label}</label>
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
