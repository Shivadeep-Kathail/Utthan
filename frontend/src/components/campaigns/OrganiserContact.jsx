import { useId, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Copy, Mail, MessageCircle, Phone } from 'lucide-react';
import { getContact } from '@/api/campaigns.api';
import { FieldError } from '@/components/feedback/FieldError';
import { Button, buttonVariants } from '@/components/ui/button';
import { useAuth } from '@/context/AuthContext';
import { useSending } from '@/hooks/useSending';
import { formatPhone, getEmailLink, getPhoneLink } from '@/utils/contact';
import { toLogin } from '@/utils/login';

/** For the `ref` of what takes the place of the button that was pressed. */
function takeFocus(element) {
  if (!element) return;
  element.focus({ preventScroll: true });
  // It is higher than the button. A browser only scrolls when none of it is seen
  element.scrollIntoView({ block: 'nearest' });
}

/** As high as the button, so nothing below moves when one of them appears. */
const LINE = 'mt-4 flex min-h-11 items-center text-sm text-muted-foreground';

/**
 * One way to reach them: what it is, a link that uses it, and a button to copy
 * it. Without a `value` it says that there is none. `name` is what it is called
 * in a sentence, with its `article`.
 */
function Way({ icon: Icon, label, article, name, value, action, href }) {
  const { state, send } = useSending();
  const [hasFailed, setHasFailed] = useState(false);

  const copy = async () => {
    setHasFailed(false);
    try {
      // Some browsers don't have it at all, and others can refuse
      await send(() => navigator.clipboard.writeText(value));
    } catch {
      setHasFailed(true);
    }
  };

  return (
    <div className="py-3 first:pt-0 last:pb-0">
      <dt className="flex items-center gap-1.5 text-sm text-muted-foreground">
        <Icon className="size-4 shrink-0" aria-hidden="true" />
        {label}
      </dt>
      {value ? (
        <dd className="mt-0.5 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <span className="min-w-0 font-semibold [overflow-wrap:anywhere]">{value}</span>
          <span className="flex max-w-full flex-wrap gap-2">
            <a href={href} className={buttonVariants({ variant: 'outline', size: 'sm' })}>
              <Icon aria-hidden="true" />
              {action}
            </a>
            <Button
              variant="outline"
              size="sm"
              state={state}
              sendingLabel="Copying…"
              doneLabel="Copied"
              onClick={copy}
            >
              <Copy aria-hidden="true" />
              Copy<span className="sr-only"> {name}</span>
            </Button>
          </span>
          {hasFailed && (
            <FieldError className="basis-full">
              It couldn&apos;t be copied. Select it and copy it yourself.
            </FieldError>
          )}
        </dd>
      ) : (
        <dd className="mt-0.5 text-sm">The organiser hasn&apos;t added {article} {name}.</dd>
      )}
    </div>
  );
}

/** What the server has sent. It takes the place of the button. */
function Panel({ campaign: { title, creator }, contact: { contactPhone, contactEmail } }) {
  const titleId = useId();
  return (
    <section
      ref={takeFocus}
      tabIndex={-1}
      aria-labelledby={titleId}
      // On phones, "Ways to help" is in front of the end of the page
      className="mt-4 max-w-[68ch] scroll-mt-20 rounded-xl border border-border bg-card p-4 max-md:scroll-mb-24"
    >
      <h2 id={titleId} className="text-lg font-semibold [overflow-wrap:anywhere]">
        Contact {creator?.name ?? 'the organiser'}
      </h2>
      <dl className="mt-3 divide-y divide-border">
        <Way
          icon={Phone}
          label="Phone"
          article="a"
          name="phone number"
          value={contactPhone && formatPhone(contactPhone)}
          action="Call"
          href={contactPhone && getPhoneLink(contactPhone)}
        />
        <Way
          icon={Mail}
          label="Email"
          article="an"
          name="email address"
          value={contactEmail}
          action="Email"
          href={contactEmail && getEmailLink(contactEmail, title)}
        />
      </dl>
    </section>
  );
}

/** For everyone but the creator. */
function ForVisitors({ campaign, isAuthenticated }) {
  const navigate = useNavigate();
  const location = useLocation();
  const [isLoading, setIsLoading] = useState(false);
  const [contact, setContact] = useState(null);
  const [isGone, setIsGone] = useState(false); // since the page was opened
  const [error, setError] = useState('');

  const open = async () => {
    if (!isAuthenticated) {
      navigate('/login', toLogin(campaign, 'contact the organiser', location));
      return;
    }
    setError('');
    setIsLoading(true);
    try {
      const { data } = await getContact(campaign.slug);
      setContact(data);
    } catch (err) {
      if (err.status === 404) setIsGone(true);
      else setError(err.message);
    } finally {
      setIsLoading(false);
    }
  };

  if (contact) return <Panel campaign={campaign} contact={contact} />;
  if (isGone || !campaign.hasContact) {
    if (campaign.status === 'closed' && !isGone) return null;
    return (
      <p ref={isGone ? takeFocus : undefined} tabIndex={isGone ? -1 : undefined} className={LINE}>
        The organiser hasn&apos;t added contact details.
      </p>
    );
  }
  return (
    <div className="mt-4">
      <Button
        variant="outline"
        state={isLoading ? 'sending' : 'idle'}
        sendingLabel="Loading…"
        onClick={open}
      >
        <MessageCircle aria-hidden="true" />
        Contact the organiser
      </Button>
      <FieldError className="mt-2">{error}</FieldError>
    </div>
  );
}

/**
 * How to reach the organiser of a campaign. The page only knows whether there
 * is a phone number or an email. What they are is loaded when somebody who is
 * logged in asks for it, and is only in this component.
 */
function OrganiserContact({ campaign }) {
  const { user, isAuthenticated } = useAuth();
  const { slug, status, hasContact, creator } = campaign;

  // It comes from a card in a list until the page is loaded
  if (hasContact === undefined) return <div className="mt-4 h-11" />;

  if (user && user._id === creator?._id) {
    if (hasContact || !['active', 'pending'].includes(status)) return null;
    return (
      <p className={LINE}>
        <span>
          <Link
            to={`/campaigns/${slug}/edit`}
            className="text-foreground underline underline-offset-3 hover:decoration-2"
          >
            Add a phone number or email
          </Link>
          {' '}so people can ask questions.
        </span>
      </p>
    );
  }

  return (
    // Nothing stays on the screen when somebody logs out
    <ForVisitors
      key={user?._id ?? 'visitor'}
      campaign={campaign}
      isAuthenticated={isAuthenticated}
    />
  );
}

export { OrganiserContact };
