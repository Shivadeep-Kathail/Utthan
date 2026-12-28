import { Link } from 'react-router-dom';
import { SearchX } from 'lucide-react';
import { PageMessage } from '@/components/feedback/PageMessage';
import { buttonVariants } from '@/components/ui/button';

/** For every address that has no page. */
function NotFoundPage() {
  return (
    <PageMessage
      icon={SearchX}
      title="Page not found"
      action={<Link to="/campaigns" className={buttonVariants()}>See all campaigns</Link>}
    >
      This address is wrong, or the page doesn&apos;t exist any more.
    </PageMessage>
  );
}

export default NotFoundPage;
