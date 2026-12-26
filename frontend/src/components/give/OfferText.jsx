import { ExampleLine } from '@/components/give/ExampleLine';
import { LinkedTextarea } from '@/components/give/LinkedTextarea';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
import { MAX_TEXT } from '@/utils/offers';

/**
 * The field for the sentence that says what somebody can give, with examples.
 * Enter sends the form it is in.
 *
 * - describedBy:  the ids of its notes
 * - hasExamples:  they replace the text, so not once it has been understood
 * - action:       the button of a short form. On a computer it is next to the
 *                 field, which is then one line high and grows with the text
 * - links:        what LinkedTextarea needs, to show what was understood
 */
function OfferText({
  text, isInvalid, describedBy, onText, hasExamples = true, action, links,
}) {
  const handleKeyDown = (event) => {
    // Enter sends it, as in a search. While a Hindi word is being composed, it
    // only confirms that word
    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    event.currentTarget.form.requestSubmit();
  };

  const Field = links ? LinkedTextarea : Textarea;

  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor="give-text" className="text-lg font-semibold">What do you have?</label>
      <div className="flex flex-col gap-3 min-[60rem]:flex-row">
        <Field
          id="give-text"
          className={cn(
            'min-h-20 text-base md:text-base',
            action && 'field-sizing-content resize-none min-[60rem]:min-h-12 min-[60rem]:py-2.5',
          )}
          placeholder="Write it as you would say it, in Hindi or English"
          maxLength={MAX_TEXT}
          value={text}
          onChange={(event) => onText(event.target.value)}
          onKeyDown={handleKeyDown}
          aria-describedby={describedBy}
          aria-invalid={isInvalid}
          {...links}
        />
        {action}
      </div>
      {hasExamples && <ExampleLine onChoose={onText} />}
    </div>
  );
}

export { OfferText };
