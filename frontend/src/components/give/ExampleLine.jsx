import { cn } from '@/lib/utils';

/** What the line says, and the sentence that a click writes. */
const EXAMPLES = [
  { text: '10 blankets', after: ',', sentence: 'I have 10 blankets' },
  { text: '5 kilo chawal', after: ',', sentence: 'mere paas 5 kilo chawal hai' },
  { text: '₹500', sentence: 'I can give ₹500' },
  { text: 'a free Sunday', before: 'or ', sentence: 'I am free to help on Sunday' },
];

// On phones each can be tapped 44px high, and at least as wide: a short one
// further to the right, where "or" leaves room. The lines are 44px high there
// too, so these areas touch and never overlap
const LOOK = cn(
  'relative cursor-pointer leading-5 underline decoration-input decoration-1 underline-offset-4',
  'transition-colors hover:decoration-foreground focus-visible:decoration-foreground',
  'max-md:after:absolute max-md:after:-inset-y-3 max-md:after:right-0 max-md:after:-left-1',
  'max-md:after:min-w-11',
);

/**
 * "For example: 10 blankets, 5 kilo chawal, ₹500 or a free Sunday". Each of them
 * can be clicked: `onChoose` gets its whole sentence. The line only wraps
 * between two of them.
 */
function ExampleLine({ onChoose }) {
  return (
    <div
      role="group"
      aria-label="Examples"
      // The text is 12px below the field, although its lines are higher on phones
      className="mt-1.5 text-xs text-muted-foreground max-md:-mt-1.5 max-md:-mb-3 max-md:leading-11"
    >
      For example:
      {EXAMPLES.map(({ text, before, after, sentence }) => (
        <span key={text}>
          {' '}
          <span className="whitespace-nowrap">
            {before}
            <button type="button" className={LOOK} onClick={() => onChoose(sentence)}>{text}</button>
            {after}
          </span>
        </span>
      ))}
    </div>
  );
}

export { ExampleLine };
