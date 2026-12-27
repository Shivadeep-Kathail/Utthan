import { Input } from "@/components/ui/input"

const leaveDigits = (text) => text.replace(/\D/g, "")

/** '₹1,00,000.50' → '100000'. Pasted paise go, or they would become rupees */
const toWhole = (text) => leaveDigits(text.replace(/(\d)\.\d*\D*$/, "$1"))

/**
 * A field for a whole number, such as an amount. Its value is a string of
 * digits, also after "1,00,000" was pasted.
 *
 * It isn't type="number": there the mouse wheel and the arrow keys change what
 * was typed, and nobody notices.
 */
function DigitsInput({ onChange, ...props }) {
  const handleChange = (event) => {
    const field = event.target
    const { value, selectionStart } = field
    // A single key can also be typed in the middle of the number, and a point
    // there must not cut off the rest
    const isOneKey = event.nativeEvent.data?.length === 1
    const digits = isOneKey ? leaveDigits(value) : toWhole(value)
    if (digits !== value) {
      const cursor = leaveDigits(value.slice(0, selectionStart)).length
      field.value = digits
      field.setSelectionRange(cursor, cursor)
    }
    onChange?.(event)
  }

  return <Input type="text" inputMode="numeric" {...props} onChange={handleChange} />;
}

export { DigitsInput }
