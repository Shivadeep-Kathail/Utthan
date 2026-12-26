import { HandHeart } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { FieldError } from '@/components/feedback/FieldError';
import { OfferText } from '@/components/give/OfferText';

/**
 * The sentence that says what somebody can give. The children are the place,
 * which is also needed before the AI can be asked.
 */
function OfferForm({ text, error, isReading, onText, onSubmit, children }) {
  const submit = (event) => {
    event.preventDefault();
    if (!isReading) onSubmit();
  };

  return (
    <form className="give-form" onSubmit={submit} noValidate>
      <OfferText
        text={text}
        isInvalid={Boolean(error)}
        describedBy="give-note give-error"
        onText={onText}
      />

      {children}

      <div className="give-submit">
        <Button type="submit" size="lg" loading={isReading}>
          <HandHeart className="size-4" aria-hidden="true" />
          Find who needs it
        </Button>
        <p id="give-note" className="text-xs text-muted-foreground">
          Google Gemini, an AI service, reads your text, but not where you are. Please leave out
          names, phone numbers and addresses.
        </p>
      </div>
      <FieldError id="give-error">{error}</FieldError>
    </form>
  );
}

export { OfferForm };
