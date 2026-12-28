import { Link } from 'react-router-dom';
import { Lock } from 'lucide-react';
import { PageMessage } from '@/components/feedback/PageMessage';
import { buttonVariants } from '@/components/ui/button';
import { usePageTitle } from '@/hooks/usePageChange';

/** For somebody who is logged in, but whose role can't open this page. */
function NotAuthorizedPage() {
  usePageTitle('Not authorized');

  return (
    <PageMessage
      icon={Lock}
      title="Not authorized"
      action={<Link to="/" className={buttonVariants()}>Go to the home page</Link>}
    >
      Your account can&apos;t open this page. If it should, please ask an admin of Utthan.
    </PageMessage>
  );
}

export { NotAuthorizedPage };
