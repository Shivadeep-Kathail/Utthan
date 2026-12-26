import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { HandHeart } from 'lucide-react';
import { FieldError } from '@/components/feedback/FieldError';
import { OfferText } from '@/components/give/OfferText';
import { Button, buttonVariants } from '@/components/ui/button';
import { useIsAiOffered } from '@/hooks/useIsAiOffered';
import { useOffer } from '@/hooks/useOffer';
import { getTextError } from '@/utils/offers';

/**
 * The first step of "What can you give?". Nothing is sent from here: the
 * sentence goes along to that page, which asks for the place and says who reads
 * it. Without the AI there is nothing to write, only the way there.
 */
function HomeOffer() {
  const navigate = useNavigate();
  const isAiOffered = useIsAiOffered();
  const [{ text }, update] = useOffer();
  const [error, setError] = useState('');

  if (!isAiOffered) {
    return (
      <Link to="/give" className={buttonVariants({ size: 'lg' })}>
        <HandHeart className="size-4" aria-hidden="true" />
        What can you give?
      </Link>
    );
  }

  const submit = (event) => {
    event.preventDefault();
    const problem = getTextError(text);
    setError(problem);
    if (!problem) navigate('/give');
  };

  return (
    <form className="give-form" onSubmit={submit} noValidate>
      <OfferText
        text={text}
        isInvalid={Boolean(error)}
        describedBy="give-error"
        // What an older sentence said isn't the answer to this one
        onText={(value) => { setError(''); update({ text: value, offer: null }); }}
        action={
          <Button type="submit" size="lg" className="self-start">
            <HandHeart className="size-4" aria-hidden="true" />
            Find who needs it
          </Button>
        }
      />
      <FieldError id="give-error">{error}</FieldError>
    </form>
  );
}

export { HomeOffer };
