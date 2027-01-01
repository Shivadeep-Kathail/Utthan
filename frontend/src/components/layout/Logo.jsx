import { cn } from '@/lib/utils';

/**
 * The logo: the Hindi letter उ, from उत्थान, and the name. The line on top of the
 * letter is a row of stitches. The last one is in berry, like somebody's own gift
 * on the progress bars.
 *
 * Give it the size of the text, and the symbol follows. It is taller than the
 * word, but the line doesn't get higher, and the baseline is that of the word.
 * With very large text on a phone there is only room for the name.
 */
function Logo({ className }) {
  return (
    <span
      className={cn('flex items-baseline gap-[0.25em] font-wordmark font-semibold', className)}
    >
      {/* The shapes of the final drawing. Only their colours come from the theme */}
      <svg
        viewBox="0 0 40 40"
        fill="currentColor"
        aria-hidden="true"
        className="logo-mark -mt-[0.5em] size-[1.25em] shrink-0 translate-y-[0.25em] max-[15rem]:hidden"
      >
        <g transform="translate(4.654 39.478) scale(1.3286)">
          <path d="M15.52 -22.6Q17.16 -20.4 17.16 -17.92Q17.16 -15.44 15.52 -13.72Q18.24 -10.68 18.24 -7.52Q18.24 -5.08 16.58 -3.5Q14.92 -1.92 12.32 -1.92Q9.72 -1.92 7.54 -3.06Q5.36 -4.2 3.96 -5.74Q2.56 -7.28 1.7 -8.78Q0.84 -10.28 0.84 -11.16Q0.84 -12.4 2.2 -12.76Q3.6 -9.88 5.76 -7.86Q7.92 -5.84 10.64 -5.84Q12.32 -5.84 13.46 -6.78Q14.6 -7.72 14.6 -9.4Q14.6 -11.08 13.4 -12.28Q11.96 -11.72 10.38 -11.72Q8.8 -11.72 7.56 -12.52Q6.32 -13.32 6.32 -14.54Q6.32 -15.76 7.22 -16.4Q8.12 -17.04 9.36 -17.04Q10.6 -17.04 12 -16.4Q13.76 -17.64 13.76 -19.54Q13.76 -21.44 12.44 -22.6L11.6 -25.099999999999998H15.9Z" />
          <rect x="-2.6" y="-27.4" width="7.6" height="4.6" rx="2.3" />
          <rect x="7.3" y="-27.4" width="10.2" height="4.6" rx="2.3" />
          <rect x="19.8" y="-27.4" width="5.9" height="4.6" rx="2.3" className="fill-primary" />
        </g>
      </svg>
      Utthan
    </span>
  );
}

export { Logo };
