import { isDemo } from '@/utils/demo';

/**
 * Above the header of every page, only on a demo. It scrolls away with the
 * page, while the header stays. The form to donate says it once more.
 */
function DemoNote() {
  if (!isDemo) return null;

  return (
    <section aria-label="About this website" className="bg-muted text-xs print:hidden">
      <p className="page-width py-2 text-center text-balance">
        Demo site: campaigns are examples, and no real money is taken.
      </p>
    </section>
  );
}

export { DemoNote };
