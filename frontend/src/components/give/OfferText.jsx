import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';

const MAX_LENGTH = 300;
const EXAMPLES = [
  '10 blankets and 5 school bags',
  'mere paas 5 kilo chawal hai',
  'I can give ₹500',
  'I have time to help',
];

/**
 * The field for the sentence that says what somebody can give, with examples.
 * Enter sends the form it is in.
 *
 * - describedBy: the ids of its notes
 * - action:      the button of a short form. On a computer it is next to the
 *                field, which is then one line high and grows with the text
 * - examples:    others than the usual ones
 */
function OfferText({ text, isInvalid, describedBy, onText, action, examples }) {
  const handleKeyDown = (event) => {
    // Enter sends it, as in a search. While a Hindi word is being composed, it
    // only confirms that word
    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    event.currentTarget.form.requestSubmit();
  };

  return (
    <div className="form-field">
      <label htmlFor="give-text" className="give-label">What do you have?</label>
      <div className="flex flex-col gap-3 min-[60rem]:flex-row">
        <Textarea
          id="give-text"
          className={cn(
            'min-h-20 text-base md:text-base',
            action && 'field-sizing-content resize-none min-[60rem]:min-h-12 min-[60rem]:py-2.5',
          )}
          placeholder="Write it as you would say it, in Hindi or English"
          maxLength={MAX_LENGTH}
          value={text}
          onChange={(event) => onText(event.target.value)}
          onKeyDown={handleKeyDown}
          aria-describedby={describedBy}
          aria-invalid={isInvalid}
        />
        {action}
      </div>
      {examples ?? (
        <div className="give-examples mt-1" role="group" aria-label="Examples">
          {EXAMPLES.map((example) => (
            <Button
              key={example}
              type="button"
              variant="outline"
              size="sm"
              onClick={() => onText(example)}
            >
              {example}
            </Button>
          ))}
        </div>
      )}
    </div>
  );
}

export { OfferText };
