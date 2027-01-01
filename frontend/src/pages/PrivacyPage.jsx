import { useId } from 'react';
import { BANK_NOTE, isDemo } from '@/utils/demo';
import { getSupport } from '@/utils/support';

const INTRO = isDemo
  ? `Utthan is a demo made by a student, for people aged 18 or older. Campaigns are examples, payments are in test mode, and no real money is taken. ${BANK_NOTE}`
  : 'Utthan is made by a student, for people aged 18 or older.';

/** A part, below a line. From 768px on, its heading is on the left of its content. */
function Part({ title, children }) {
  const id = useId();
  return (
    <section
      aria-labelledby={id}
      className="mt-10 border-t border-border pt-10 md:grid md:grid-cols-[13.75rem_minmax(0,1fr)] md:items-baseline md:gap-x-12"
    >
      <h2 id={id} className="text-xl font-semibold">{title}</h2>
      <div className="max-w-[34rem] space-y-4 text-pretty text-muted-foreground max-md:mt-4">{children}</div>
    </section>
  );
}

// Safari doesn't take a list without bullets for a list
const List = ({ children }) => <ul role="list" className="space-y-4">{children}</ul>;

/** What it is about, and below that what there is to say. */
function Item({ name, children }) {
  return (
    <li>
      <p className="font-semibold text-foreground">{name}</p>
      <p>{children}</p>
    </li>
  );
}

/**
 * What Utthan saves, who sees it, and what stays after an account is deleted.
 *
 * Everything here describes what the code and the settings of the live site do.
 * Change it together with them, and then the date at the end too:
 *
 *   what is saved, and for how long   backend/models
 *   deleting an account               backend/services/personalData.js
 *                                     (the details are in the README)
 *   the log                           backend/middleware/requestLog.js
 *   30 days                           JWT_EXPIRY and JWT_COOKIE_EXPIRY
 *   the log of Brevo, and of Render   set or fixed on their websites
 */
function PrivacyPage() {
  const support = getSupport();

  return (
    <div className="max-w-[51rem] pt-2 [overflow-wrap:anywhere]">
      <h1 className="text-3xl font-semibold outline-none md:text-4xl">Privacy</h1>
      <p className="mt-4 max-w-[38rem] text-lg leading-7 text-pretty">{INTRO}</p>

      <Part title="What we save">
        <List>
          <Item name="Your account">
            Your name, your email address, and your phone number if you add it. Your password is
            saved in a form that nobody can read. If you use Google, we save Google&apos;s number
            for you, but not your picture.
          </Item>
          <Item name="Your campaigns">
            What you write, your photos, and the contact and payout details you add.
          </Item>
          <Item name="What you give">
            The amount and Razorpay&apos;s payment numbers, but never your card or UPI details. For
            goods, also the pickup address and day.
          </Item>
          <Item name="Campaigns you join">Which ones, and when you joined.</Item>
          <Item name="Notifications">
            News about what you started, gave or joined. Deleted after 90 days.
          </Item>
        </List>
        <p>We don&apos;t save your location. We have no ads and no tracking of our own.</p>
      </Part>

      <Part title="Who can see it">
        <List>
          <Item name="Everyone">Your campaigns once they are approved, with your name.</Item>
          <Item name="People who are logged in">The contact details on your campaigns.</Item>
          <Item name="Organisers">
            Your name and what you give to them, with the pickup address. Also that you joined.
          </Item>
          <Item name="Moderators">Also the email address of organisers.</Item>
          <Item name="Admins">Everything except your password.</Item>
        </List>
      </Part>

      <Part title="Other services">
        <List>
          <Item name="Render and MongoDB Atlas">Run the website and its database.</Item>
          <Item name="Cloudinary">Keeps the photos.</Item>
          <Item name="Razorpay">
            Gets your name, your email address and the amount when you donate.
          </Item>
          <Item name="Google">
            Provides a login button. It loads when you open the login or sign-up page.
          </Item>
          <Item name="Google Gemini">
            An AI that reads what you write in “What can you give?”. It reads your campaign&apos;s
            title and description only if you ask for suggestions. Google may use these texts to
            improve its products, and people may read them. So leave out names and phone numbers.
          </Item>
          <Item name="OpenStreetMap">
            Provides the maps. It sees your internet address and the part of the map you look at.
            Your address searches go through our server, without your name.
          </Item>
          <Item name="Brevo">
            Sends the email for a new password, so it gets your email address. Its log is deleted
            after a month.
          </Item>
        </List>
      </Part>

      <Part title="In your browser">
        <p>
          One cookie keeps you logged in, for up to 30 days. Your browser also remembers if you
          chose light or dark, and how far you scrolled. Google and Razorpay may set cookies of
          their own.
        </p>
      </Part>

      <Part title="Our log">
        <p>
          For each request, we write down the time, what kind it was and whether it worked. Your
          name, email address and internet address are not in it. It is deleted after 7 days.
        </p>
      </Part>

      <Part title="Deleting your account">
        <p>
          Open Profile and choose “Delete account”. This can&apos;t be undone, so print your
          receipts first.
        </p>
        <p>
          We erase your name, email address, phone number and login details, your pickup addresses,
          your notifications, and the contact and payout details of your campaigns. Your live
          campaigns are hidden, and your open pledges are cancelled.
        </p>
        {/* The line shows where the list ends. The sentence below it is something else */}
        <div className="space-y-3 border-l-2 border-foreground pl-4">
          <h3 className="text-lg font-semibold text-foreground">This stays</h3>
          <List>
            <li>
              Records of what you gave, pledged and started, and of closed campaigns you joined, as
              “Deleted user” and with no end date.
            </li>
            <li>
              The texts and photos of your campaigns, also photos you replaced. Closed campaigns
              stay public.
            </li>
            <li>Your name in notifications that others already have, for up to 90 days.</li>
            <li>What Razorpay saves about your payments.</li>
          </List>
        </div>
        {support && (
          <p>If we deactivated your account, write to us, and we can delete it for you.</p>
        )}
      </Part>

      {support && (
        <Part title="Questions">
          <p>
            Write to{' '}
            <a
              href={support.href}
              className="rounded-sm py-3 text-foreground underline underline-offset-4 hover:decoration-2"
            >
              {support.address}
            </a>
            .
          </p>
        </Part>
      )}

      <p className="mt-10 text-sm text-muted-foreground">Last changed: 2 January 2027</p>
    </div>
  );
}

export default PrivacyPage;
