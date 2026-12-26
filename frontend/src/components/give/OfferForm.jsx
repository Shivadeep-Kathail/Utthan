import { HandHeart } from 'lucide-react';
import { FieldError } from '@/components/feedback/FieldError';
import { OfferText } from '@/components/give/OfferText';
import { Button } from '@/components/ui/button';

/**
 * Where somebody is, which are the children, and the sentence that says what
 * they can give. The AI can only be asked with both.
 *
 * - error:       { part, message }, where the part is 'text' or 'answer'. What
 *                is wrong with the place is said next to it
 * - isAnswered:  this very text has been read, so there is nothing to send. The
 *                button and its note come back when it changes
 * - hasExamples: see OfferText
 * - links:       see OfferText
 */
function OfferForm({
  text, error, isReading, isAnswered, hasExamples, links, onText, onSubmit, children,
}) {
  const submit = (event) => {
    event.preventDefault();
    if (!isReading && !isAnswered) onSubmit();
  };
  const isTextWrong = error?.part === 'text';

  return (
    <form className="flex flex-col gap-5" onSubmit={submit} noValidate>
      {children}

      <div>
        <OfferText
          text={text}
          isInvalid={isTextWrong}
          describedBy="give-note give-text-error"
          hasExamples={hasExamples}
          links={links}
          onText={onText}
        />
        {isTextWrong && (
          <FieldError id="give-text-error" className="mt-3">{error.message}</FieldError>
        )}
      </div>

      {!isAnswered && (
        <div className="flex flex-col gap-3">
          <Button
            type="submit"
            size="lg"
            className="w-full"
            state={isReading ? 'sending' : 'idle'}
            sendingLabel="Reading…"
          >
            <HandHeart className="size-4" aria-hidden="true" />
            Find who needs it
          </Button>
          {error?.part === 'answer' && <FieldError>{error.message}</FieldError>}
          <p id="give-note" className="text-xs text-muted-foreground">
            An AI reads your text, so leave out names and phone numbers. Your location isn&apos;t
            saved.
          </p>
        </div>
      )}
    </form>
  );
}

export { OfferForm };
