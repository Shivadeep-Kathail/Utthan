<div align="center">

# Utthan · उत्थान

**Crowdfunding and cause participation for India. Donate money, pledge goods, or show up.**

**▶ Live demo: [utthan-app.onrender.com](https://utthan-app.onrender.com)**

The free server sleeps when nobody visits, so the first page can take about a minute.<br>All campaigns are made up, and no real money is taken.

![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-8-646CFF?logo=vite&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js-Express_5-339933?logo=nodedotjs&logoColor=white)
![MongoDB](https://img.shields.io/badge/MongoDB-Mongoose_9-47A248?logo=mongodb&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-v4-06B6D4?logo=tailwindcss&logoColor=white)
![Socket.IO](https://img.shields.io/badge/Live_updates-Socket.IO-010101?logo=socketdotio&logoColor=white)
![Google Gemini](https://img.shields.io/badge/AI-Google_Gemini-8E75B2?logo=googlegemini&logoColor=white)
![Razorpay](https://img.shields.io/badge/Payments-Razorpay-0C2451)
![License](https://img.shields.io/badge/license-MIT-blue)
![Status](https://img.shields.io/badge/status-in_active_development-orange)

</div>

Utthan is a website where people in India start causes, and others nearby support them with money, goods or time. What is special:

- **What can you give?** Write "mere paas 10 kambal aur 5 school bags hain", in Hindi, English or a mix, and see who needs it near you. One click opens the pledge form with the items filled in.
- **Live progress:** each need of a campaign is a line of stitches, and it grows on the open page at the moment somebody else gives.

<table>
  <tr>
    <td width="50%" valign="top">
      <a href="docs/screenshots/give.webp"><img src="docs/screenshots/give.webp" alt="The page What can you give?, near Pune. The sentence mere paas 10 kambal aur 5 school bags hain was understood as 10 blankets and 5 school bags, and two campaigns that need them are shown with buttons to pledge."></a>
      <br><b>What can you give?</b> The sentence, what was understood, and who needs it
    </td>
    <td width="50%" valign="top">
      <a href="docs/screenshots/live-progress.webp"><img src="docs/screenshots/live-progress.webp" alt="What a campaign needs: money, story books, floor cushions and volunteers, each as a line of stitches. Next to the money it says that 2,500 rupees just arrived."></a>
      <br><b>Live progress.</b> ₹2,500 arrived while the page was open
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <a href="docs/screenshots/nearby.webp"><img src="docs/screenshots/nearby.webp" alt="Three campaigns near Pune as a list, next to a map with a circle of 200 km around the visitor."></a>
      <br><b>Near me,</b> as a list and on a map (© OpenStreetMap contributors)
    </td>
    <td width="50%" valign="top">
      <a href="docs/screenshots/home.webp"><img src="docs/screenshots/home.webp" alt="The home page: Someone nearby needs what you have. Below it are a field to say what you have, a campaign that is open, and the totals."></a>
      <br><b>Home page</b>
    </td>
  </tr>
</table>

More are under [Screenshots](#screenshots).

---

## About

*Utthan* (उत्थान) is Hindi for "upliftment". It is a full-stack MERN platform where people can start and support causes in three different ways, or all of them in one campaign:

| Campaign type | What supporters do | How progress is tracked |
| --- | --- | --- |
| **Fundraising** | Donate money through Razorpay | Amount raised vs. goal |
| **Participation** | Join an event such as "Run for a Cause" | Participant headcount vs. target |
| **Goods donation** | Pledge in-kind items (food, clothes, books, etc.) | Items received vs. items needed |
| **Community drive** | Donate, pledge or join: whatever suits them | A bar for each thing the drive asks for |

Every architectural decision in this project is deliberate and documented below, from the payment flow to the auth model. See [Key design decisions](#key-design-decisions).

> **Status:** actively under development. The backend API is feature-complete for the core flows, and the frontend now covers the full user journey: auth, discovery, creating and editing campaigns, donation checkout, joining, goods pledging, a personal dashboard, campaign moderation and user management. Two AI features are there: people can say what they have and see who needs it nearby, and creators get a category and tags suggested. It is online as a demo. See [Project status](#project-status).

**Live demo:** [utthan-app.onrender.com](https://utthan-app.onrender.com), with made-up campaigns and payments in test mode.

## Features

**Working today**

- **What can you give?** Somebody writes "mere paas 10 kambal aur 5 school bags hain", in Hindi, English or a mix, and sees the nearest campaigns that need these things. One click opens the pledge form with the items filled in. Money and time work too: they show fundraisers and events nearby. Google Gemini reads the sentence, and everything else is our own code: what was understood can be corrected, amounts never go above what is still needed, and 5 kg are never mistaken for 5 packets. Anyone can try it, and only pledging needs a login. Without the AI, people choose from the list of things campaigns need
- **Accounts:** signup, login, logout, forgot and reset password (emailed, 10-minute single-use link whose code never reaches a server's log, at most one email a minute and five a day for each account), profile update, password change and account deletion. Changing the password logs out every other device, and a session that ends sends you to login and back to the same page. When the server can't say who is logged in, pages offer to try again instead of asking for a login. "Forgot password" answers the same, and just as fast, with and without an account
- **Login with Google:** a button on the login and signup pages. Somebody new gets an account without choosing a password, and can set one later by email. Whoever already has an account with a password enters it once, and can then log in either way. Without a client ID the button is hidden, and when it is blocked the forms work as before
- **Roles:** `user`, `moderator` and `admin`, enforced with composable middleware
- **Community drives:** one campaign that asks for two or three of these: money, goods and volunteers. Each has its own progress bar and button, and stops by itself when it is full, while the others go on
- **Ending a campaign:** creators can end their own campaign, on its page or from the dashboard. Pledged goods can still be collected, and people who joined are told
- **Campaigns:** four types on one model, ten categories, cover image plus gallery, GeoJSON location with address, SEO-friendly slug URLs, soft delete with owner and admin permissions
- **Moderation:** new campaigns start as `pending` and go through an admin/moderator approval workflow (approve, reject, flag, reinstate, close, restore). Rejecting or flagging needs a reason, which the creator sees, and every change is recorded with who made it and when
- **Moderation panel:** pending, active, flagged, rejected, closed and deleted campaigns with live counts, each reviewed next to the list with its history. After a decision the next one opens, and J, K, A and R work as keys. Permanent deletion is for admins only
- **Live statistics:** the home page shows the total raised, active campaigns, people taking part and items collected, counted from the actual records and refreshed every five minutes. Each is shown from a minimum on, for example 10 active campaigns. Numbers that are still zero are left out. The campaign review page shows how many campaigns each tab holds, what is new this week and what was raised this month
- **User management:** admins can search and filter users, see their activity, change roles, deactivate and recover accounts, and permanently delete deactivated ones. At least one active admin always remains
- **Tags:** up to five per campaign, in any script. "School Books" and "#school_books" are the same tag. A click on one finds the other campaigns that have it
- **AI suggestions:** while creating or editing a campaign, a button asks Google Gemini for a category and tags that fit the title and description. An empty category is filled in; tags are only added with a click, and nothing the creator chose is replaced. Without an API key the button is hidden, and when Gemini is down the form works as before
- **Discovery:** filter by type, category and tag, sort, paginate, and limit fields; filters are synced to the URL on the frontend, where unknown filters are left out and a page number that is too high opens the last page
- **Payments:** Razorpay orders, HMAC signature verification and a signed webhook. Each payment is counted exactly once, whichever confirmation arrives first
- **Goods donations:** each item is counted in pieces, kg, litres, packets, sets or pairs. Pledge, edit, cancel and mark collected; pledges can never exceed the quantity still needed, even when made at the same moment, and a campaign closes once every item has been received. Creators can release a pledge that won't be handed over, so others can pledge the items
- **Participation:** join and leave with one entry per user, a participant cap, and a creator view of participants
- **Event dates:** a campaign that needs volunteers says when it starts and ends and where to come. People can join a one-day event until it starts, and a longer one until it ends. The creator can change the date until the start, without a new review, and everyone who joined is told once about a new date or place. All times are Indian time, wherever the visitor is. The date is also on the cards, in the Participation tab and in the review, where moderators see a notice when it has passed. The home page and the login page only show a campaign whose event is over when they find no open one. Campaigns from before there were dates keep working and show "Date to be announced"
- **Contact the organiser:** a campaign can have a phone number, an email, both or neither. The page only says whether there is something. What it is, is loaded when somebody who is logged in presses the button, with links to call or write and buttons to copy. The phone number and email of an account are never used by themselves: only when the creator presses "Use my profile details", they are copied into the form, where they can still be changed. The creator can change or remove both at any time, without a new review
- **Acknowledgements and event passes to print:** donors can print an acknowledgement for a donation that was paid or for goods that were collected, and people who joined a campaign can print a pass for its event, or save each as a PDF. Each is a white A4 sheet, also in dark mode, and only for the person it belongs to. An acknowledgement says that it is not a tax receipt, and when a donation was only a test payment. The one for goods says on which day they were collected; for goods collected before that was saved, only when they were pledged, until `scripts/addCollectedDates.js` was run. A pass can be outdated, so the organiser's list is the proof: both show the same short reference, and whoever leaves and joins again gets another one
- **Image uploads:** a cover image and up to eight gallery photos, JPEG, PNG, WebP or GIF up to 5 MB each. The server checks the file's real content, not its name. Photos are kept in a folder, or in [Cloudinary](#photos-in-cloudinary), which makes them smaller, removes the place where they were taken, and sends each browser a size that fits
- **Campaigns near me:** active campaigns around your location or an address, nearest first, as a list next to a map; on a phone you switch between them. The location is only asked for after a click, and it is never stored, logged or part of an address
- **Notifications:** creators hear about decisions on their campaigns (with the reason), donations, pledges and changes to them, new participants and reached goals; donors hear when a payment is confirmed, or a pledge collected or released; participants hear when a campaign they joined is closed, or gets a new date or place. A bell shows how many are unread, and the dashboard lists them. One about a pledge opens the campaign page at that pledge. People can delete one or clear all; the rest are deleted after 90 days
- **Progress as stitches:** each need of a campaign is a line of up to 40 stitches, and each stitch is a round amount. They show what was given, what is promised but not collected yet, what is still needed, and which part is yours
- **Live updates:** the progress on an open campaign page and the notification bell change by themselves, over a WebSocket. A short note says what just came in, but not from whom. After an interruption the page gets the current values again, and without a connection everything still works with a reload
- **Create and edit campaigns:** one type-specific form (react-hook-form + zod) used in both create and edit modes, with image upload and a Leaflet map picker with address search. When the search is slow or down, the form says so within a few seconds, and people can type the address and click the map
- **Donation checkout:** Razorpay Checkout opens from the campaign page with preset or custom amounts up to what is still needed. It is loaded only when someone chooses an amount, and a payment that was made but not yet confirmed is never shown as failed
- **Join and pledge from the campaign page:** one-click join and leave for participation campaigns, and quantities next to each item for goods pledges, with a collection address and preferred date. Your own donations and pledges are listed on the same page, and pledges can be cancelled there
- **Dashboard:** *Overview* (only what needs you now: pledges to collect, campaigns that were rejected or are under review, missing payout details, what you promised, unread notifications), *My campaigns* (status, progress, manage, edit, delete), *My donations* (what you gave, with receipts to print; payments that weren't completed and pledges that weren't collected only on request; pledges that wait to be collected with how far they are and a button to cancel), *Participation* (campaigns you joined, with the event pass and leave) and *Notifications*
- **Creator tools:** the manage panel shows a campaign's donations, participants or goods pledges depending on its type, and a tab for each in a community drive. Creators of goods campaigns also see the pledges on the campaign page, with the address and date, and mark them as collected or release them in either place. The dashboard says how many are waiting
- **Profile and settings:** a dedicated page for profile updates, password change and account deletion
- **Privacy page:** what is saved, who can see it, which other services get something, and what stays after an account is deleted, with the details [further down](#deleting-an-account). The footer and the sign-up page lead to it. Change it together with the code it describes
- **Role-aware navigation:** the navbar shows an Admin link to admins and moderators
- **Security layers:** a list of everything the browser may load, Helmet, credentialed CORS, rate limiting (stricter on login, also with Google, signup, password reset and deleting an account, on opening contact details and on searching for addresses), request size limits, a limit on live connections per address, centralized error handling, a log without personal data, maximum lengths, and an input check that refuses database operators, repeated parameters and endlessly nested lists. Text is stored exactly as typed, and React escapes it when it is shown
- **UI:** responsive, light and dark themes, keyboard use and readable contrast (WCAG AA), and an error screen instead of a blank page. Each page's code is downloaded only when it is opened

**In progress and planned**

- Contact between creators and their supporters
- Confirmed email addresses
- Uploading documents, in private storage

## Screenshots

With the demo campaigns in a temporary database. In the picture of "What can you give?", a stand-in answered in place of Gemini. The home page and the map are at the top.

<table>
  <tr>
    <td width="50%" valign="top">
      <a href="docs/screenshots/campaigns.webp"><img src="docs/screenshots/campaigns.webp" alt="The list of all 18 campaigns, with filters for type, category and tag."></a>
      <br><b>All campaigns,</b> with filters
    </td>
    <td width="50%" valign="top">
      <a href="docs/screenshots/campaign.webp"><img src="docs/screenshots/campaign.webp" alt="The page of the campaign A reading corner for the neighbourhood, with its date, place, story, photo and what it needs."></a>
      <br><b>A campaign</b> that asks for money, goods and volunteers
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <a href="docs/screenshots/dashboard.webp"><img src="docs/screenshots/dashboard.webp" alt="The dashboard of an organiser: two pledges to collect, blankets that were promised, and unread notifications."></a>
      <br><b>Dashboard:</b> only what needs you now
    </td>
    <td width="50%" valign="top">
      <a href="docs/screenshots/review.webp"><img src="docs/screenshots/review.webp" alt="The review for moderators: three pending campaigns on the left, and the first one with buttons to approve and reject on the right."></a>
      <br><b>Review</b> for moderators and admins
    </td>
  </tr>
</table>

On a phone:

<p>
  <a href="docs/screenshots/phone-home.webp"><img src="docs/screenshots/phone-home.webp" alt="The home page on a phone." width="260"></a>
  &nbsp;&nbsp;
  <a href="docs/screenshots/phone-give.webp"><img src="docs/screenshots/phone-give.webp" alt="The matches of What can you give? on a phone, with a button to pledge 5 school bags." width="260"></a>
</p>

## Tech stack

| Layer | Technologies |
| --- | --- |
| **Frontend** | React 19, Vite, JavaScript, Tailwind CSS v4, shadcn/ui (Base UI primitives, Nova preset, Mukta and Laila fonts), React Router, Axios, Socket.IO client, react-hook-form + zod, Leaflet / react-leaflet, date-fns, Sonner, Oxlint, Playwright |
| **Backend** | Node.js, Express 5, Socket.IO, MongoDB with Mongoose 9, JWT in httpOnly cookies, bcryptjs, multer, Brevo or Nodemailer for emails (Mailtrap in development), ESLint, Prettier |
| **Payments** | Razorpay (orders, HMAC verification, webhooks) |
| **AI** | Google Gemini over its REST API (`gemini-3.5-flash-lite` by default) |

## Campaign lifecycle

```mermaid
stateDiagram-v2
    [*] --> pending: Creator submits
    pending --> active: Admin or moderator approves
    pending --> rejected: Admin or moderator rejects
    active --> flagged: Flagged for review, or creator's account deactivated or deleted
    active --> closed: Goal reached, ended by its creator, or closed by admin or moderator
    active --> pending: Creator changes key details
    flagged --> active: Reinstated
    flagged --> rejected: Rejected
    rejected --> pending: Creator edits and resubmits
```

Only `active` campaigns accept donations, pledges and participants. The public can see `active` and `closed` campaigns. In any other state, a campaign is only visible to its creator, moderators and admins. Everyone else gets the same `404` as for a campaign that doesn't exist, except that people who joined it can still leave.

- Changing the title, description, category, tags or images of a live campaign sends it back to `pending`. Location, payout and contact details can change without a new review, but the pin has to stay within 10 km of where the campaign was first approved. An admin can move it anywhere, and the limit counts from there. The history that moderators and admins see says who changed which fields, but never shows payout or contact details.
- Saving a `rejected` campaign sends it for review again, except when only its contact details are changed.
- On a `flagged` or `closed` campaign, the creator can only change the payout and contact details.
- Contact details are only for people who are logged in and can see the campaign, and not while the creator's account is deactivated.
- Creators can end their own active campaign, and nobody can open it again. Open pledges can still be collected, and a payment that is on its way still counts. People who joined are told.
- A campaign that looks for people never closes by itself, because someone can always leave again.
- While a creator's account is deactivated, their campaigns can't be approved or reinstated. After it was deleted, they never can, so only closed ones stay public.
- When an account is deactivated or deleted, its open pledges are cancelled and its places in campaigns that haven't closed are free again. Recovering a deactivated account doesn't bring them back.
- Deleting an account can't be undone, see [Deleting an account](#deleting-an-account).
- Pledged goods can be collected from the next day up to 90 days ahead. Until they are, the donor can cancel the pledge and the creator can release it.
- People can leave a campaign they joined at any time, also after it was closed, hidden or deleted.
- Moderators and admins can't approve or reinstate their own campaigns. Someone else on the team has to.
- Any campaign can be soft-deleted, and a restored one returns to `pending`. Only an admin can delete one permanently, and never one that has received money, or for which a payment was started in the last two days.

### Deleting an account

The privacy page says this in short. These are the details:

- **Before:** people enter their password, or their email address when they only use Google. The server checks it. The demo accounts and the only admin can't be deleted.
- **No way back,** also not for an admin. Nobody can open the receipts of this person any more, so the page says to print them first. The same email address can sign up again, as somebody new.
- **Erased:** name, email address, phone number, password, Google's number for the person, pickup addresses, their notifications, and the payout and contact details of their campaigns.
- **Campaigns:** live ones are hidden for good, and those that wait for a review can't be approved any more. Closed ones stay public, by "Deleted user".
- **Pledges and places:** open pledges are cancelled. Places in campaigns that haven't closed are free again, and no record of them is left. Places in closed campaigns stay on record.
- **Records stay with no end date,** so that the totals stay right. A payment that arrives later still counts.
- **Texts and photos stay,** also when the person wrote their own name in a text. An admin can change such a text. Photos that were replaced stay until somebody runs `cleanImages.js`.
- **The name stays in notifications** that others already have, until these are deleted after 90 days.
- **At other services:** Razorpay keeps what it saves about payments, by its own rules. Brevo's log has the address of somebody who asked for a new password, for up to a month.
- **Deactivated accounts:** their owners can't log in, so they have to write to us. An admin deletes the account with "Delete permanently", which erases the same.

## How a donation works

The client-side verify call gives the donor instant feedback, and Razorpay's server-to-server webhook is the safety net if the browser never reports back. Both verify an HMAC signature and then call the same `capture` function ([services/payments.js](backend/services/payments.js)), which works in one MongoDB transaction:

- Only the first confirmation moves the donation to `captured` and adds its amount to the campaign. Later ones change nothing.
- A successful retry counts even after a failed attempt, and a late failure never undoes a payment.
- Money that was paid always counts, even if the campaign closed or was hidden in the meantime. The limit is checked before payment, so a total only passes the goal when two people pay at the same moment.

On the frontend, Checkout is opened with the public key from `VITE_RAZORPAY_KEY_ID`, and the campaign is refetched after a successful verification so the progress bar updates immediately.

```mermaid
sequenceDiagram
    participant D as Donor (React)
    participant API as Express API
    participant RP as Razorpay

    D->>API: POST /api/payments/create-order
    API->>API: Active campaign, not the donor's own, amount still needed
    API->>RP: Create order
    API-->>D: order + donationId (Donation status: created)
    D->>RP: Pay via Razorpay Checkout
    RP-->>D: order_id, payment_id, signature
    D->>API: POST /api/payments/verify-payment
    RP->>API: POST /api/webhooks/razorpay (payment.captured / payment.failed)
    Note over API: Each path verifies its HMAC signature. The first one captures the donation and increments amountRaised, in one transaction
    Note over API: Campaign closes automatically when amountRaised reaches amountNeeded
```

## Key design decisions

- **One User model for everyone.** Donors and campaign creators are the same account. Relationships live on `Campaign.creator` and `Donation.donor`, so someone is a "fundraiser" or a "donor" purely by activity, not by a stored label.
- **One Campaign model, four types.** A `type` field switches which goals are required: `amountNeeded` for `fundraising`, `participantGoal` for `participation`, `items` for `goods-donation`, and at least two of them for a `community-drive`. Every type that asks for people also has `eventStart` and `eventEnd`. Virtual fields expose the progress of each part. No code asks for the type to find out what a campaign needs. It asks [utils/needs.js](backend/utils/needs.js), so payments, pledges and joining follow the same rules in a drive as everywhere else.
- **The parts of a community drive don't stop each other.** When its money goal is reached, donations stop, but people can still pledge and join. It closes by itself only when it asks for money and goods and has all of both. Each of these changes writes to the campaign in its transaction, so when the last payment and the last item arrive at the same moment, it closes exactly once.
- **Idempotent, signature-verified payments.** Razorpay signatures are checked with HMAC on both confirmation paths, the webhook verifies the raw request body, and one atomic step per donation prevents double-counting.
- **Cookie-based auth.** The JWT is issued as an httpOnly cookie (`Secure` in production). It is also `SameSite=Lax`, so another website can link here, but can't change anything in the name of somebody who is logged in. The React client never reads, stores or forwards the token, which removes the usual XSS token-theft path. Signup ignores any client-supplied role, and changing a password invalidates older tokens. The token is never part of a response body.
- **Google says who someone is, not what they own here.** Google's button gives the browser a signed login, and [services/googleLogin.js](backend/services/googleLogin.js) checks on the server that Google made it, for this website, and that it isn't too old. People are recognised by Google's number for them, because their address can change. Signup doesn't check whose email address it is, so somebody could have made an account with the address of another person and be waiting for them. An account with a password is therefore never connected just because the address is the same: it takes the password, or a new one set by email, which ends all other sessions.
- **Composable RBAC.** `protect` and `requireRole(...)` middleware compose per route, so permissions are declared where the route is defined instead of being scattered through controllers.
- **Counters that match their records.** Payments, goods pledges, collections, joining and leaving each change the record and the campaign's total in one MongoDB transaction. Two people going for the last place or the last item conflict on the campaign, so MongoDB retries the second one and it is told that nothing is left.
- **One rule for how long people can join.** [utils/eventTime.js](backend/utils/eventTime.js) answers it for joining, offers and messages, and [the same file on the website](frontend/src/utils/eventTime.js) for buttons and texts. A day is always a day in India, so the answer doesn't depend on the server or the visitor. Requests must send dates with a time zone. The model checks a date only when it is new or changed, so older campaigns stay editable without a migration.
- **A date is only for people who may know it.** People who joined get the date and address with their participations while the campaign is live, closed, or back in review after an edit. When it was flagged, rejected or deleted, they only hear that something changed, not what.
- **A document belongs to one person.** The three routes in [documentController.js](backend/controllers/documentController.js) only answer with what is printed, and never from a cache. For everyone else, also for creators and admins, the document doesn't exist. An event pass follows the same rule as the date. Every donation stores whether it was paid with a test key, because the key can be another one later.
- **Guard rails on self-dealing.** Creators cannot donate to, pledge to or join their own campaigns, and participation is capped by `participantGoal` when one is set.
- **Razorpay as the sole gateway.** Chosen for INR-first support and UPI.
- **Slugs for public URLs, ObjectIds internally.** A slug is generated once at creation and never changes, so shared links survive title edits. Duplicate titles get a numeric suffix, and a title without Latin letters, such as one in Hindi, gets an address like `campaign-3f9a1c2e`.
- **One place for moderation rules.** Moderator and admin status changes go through `services/campaignLifecycle.js`, each as a single update that also checks the current status. If two moderators act at once, one succeeds and the other gets a `409`.
- **There is always an admin.** Role changes, deactivations and account deletions go through `services/userLifecycle.js` in a MongoDB transaction that first updates every active admin. Two of them can't overlap, so two admins demoting each other can't both succeed.
- **An approved campaign stays near its place.** The first approval saves the coordinates in the same update, and [services/campaignPlace.js](backend/services/campaignPlace.js) measures every later move from there, so many small moves don't add up to a big one. Only the creator and admins get these coordinates.
- **Allowlisted queries.** Each list endpoint names the fields that can be filtered, sorted and returned. Anything else in the query string is ignored, so private fields such as payout and contact details can't be requested.
- **Soft deletes for campaigns.** They are marked rather than removed, and admins can restore them. Permanent deletion is refused for campaigns that received money.
- **A deleted account leaves an empty record.** Donations and campaigns have to keep adding up, so the record stays, but everything personal is taken out of it, and out of the person's campaigns and pledges, in one transaction. [services/personalData.js](backend/services/personalData.js) is the one list of what that is: a new field with something personal belongs there. Everything that saves personal data checks in its own transaction that the account still exists, so a request on its way can't bring any back.
- **One address in production.** The backend also delivers the built website ([services/website.js](backend/services/website.js)), so pages, API and live connection share an address, and the cookie never travels between websites. Every address of a page gets the same file, while unknown ones under `/api` and `/uploads` stay a `404`.
- **The browser only loads what is listed.** [config/securityHeaders.js](backend/config/securityHeaders.js) names our own address, Razorpay, Google's login, the map images of OpenStreetMap and our own space in Cloudinary. Scripts written into a page never run. The browser tests use the same rules, so a page that needs anything else fails there.
- **Limits count the right person.** Behind a proxy, all visitors come from one address, and the header with the real one can be made up. [utils/visitorAddress.js](backend/utils/visitorAddress.js) counts the proxies from our side, so what a visitor adds never matters. The rate limits and the limit on live connections share it.
- **Only our own images.** An image on another website could be replaced after the review, and its owner would see who opens the page. Campaigns from before this rule keep theirs and can still be edited.
- **Images behind a small interface.** The app only knows [services/imageStorage.js](backend/services/imageStorage.js), which saves, serves, lists and deletes images. It uses a folder, or [services/cloudinary.js](backend/services/cloudinary.js) when that is set up. An image keeps the address it got when it was saved, so `/uploads/...` still works after a change to Cloudinary. A campaign only accepts addresses from our own folder there, exactly as an upload returned them.
- **Deleting photos needs proof.** Every computer with the keys can reach the photos of the live site, but may have another database, in which nobody uses them. So `cleanImages.js` only deletes in Cloudinary with the folder typed out, and when a campaign in this database uses a photo from it.
- **Nearby search without keeping locations.** Campaign locations are GeoJSON points with a `2dsphere` index, and MongoDB's `$geoNear` finds and measures the nearest ones ([services/nearbyCampaigns.js](backend/services/nearbyCampaigns.js)). A visitor's place is rounded to about 100 metres, and is never saved or logged. It is sent in the body of a `POST`, because addresses end up in the logs of servers and hosts.
- **One queue for all address searches.** OpenStreetMap's free search allows one search a second for the whole site, so the browser asks our server, and [services/addressSearch.js](backend/services/addressSearch.js) asks them: one after the other, and never twice for the same text in a day. Nobody waits longer than five seconds. When they refuse us, they aren't asked again for a minute. They get the text of the search and how to reach us, but not who is searching.
- **A reset link that is only in the open page.** The code comes after a `#`, which browsers never send to a server. The page takes it out of the address as soon as it has read it, so Back and Forward don't lead to it either, and forgets it when it is left or loaded again. A browser's own list of visited pages still has the link, which no website can change. That is why it works only once, for 10 minutes. The email is plain text and has nothing in it that a person typed: anybody can sign up with the address of somebody else and write a message into the name.
- **The log says what happened, not to whom.** One line for each request ([middleware/requestLog.js](backend/middleware/requestLog.js)) has its pattern, such as `/api/campaign/:slug`, but no address, name or internet address. Errors can repeat what somebody typed, so [utils/log.js](backend/utils/log.js) takes out quoted text, emails, phone numbers, places and long codes. A test sends all of these through the app and searches every line for them.
- **Notifications never get in the way.** They are written after a payment or decision has been saved, by [services/notifications.js](backend/services/notifications.js), which logs its errors instead of throwing them. Only the request that really made the change sends them, so a payment confirmed by both the browser and Razorpay notifies once. A MongoDB TTL index deletes them after 90 days.
- **Live messages say what is, not what changed.** [services/live.js](backend/services/live.js) always sends the current totals, never "₹500 more", so a message that gets lost does no harm. They contain public totals only, never names or single donations. The connection is opened with the login cookie, only from the website itself, and it is closed when the login ends. Visitors can only watch campaigns that are public.
- **AI answers are never trusted.** Campaign texts are written by visitors and can say "ignore your instructions". They are sent to Gemini as data, apart from our own instructions, and only our categories and well-formed tags get through ([services/campaignSuggestions.js](backend/services/campaignSuggestions.js)). Only the title and description are sent, and Google is asked not to store them. The key stays on the server. Each person has a daily limit, counted in the database, and a question that failed doesn't count.
- **The AI points, it doesn't write.** For "What can you give?", Gemini gets the visitor's sentence and a numbered list of the things campaigns need ([services/offers.js](backend/services/offers.js)). Both are written by strangers, and either could contain instructions. So Gemini can only answer with numbers from that list, and with words that are in the visitor's own sentence. Nothing else it writes reaches the page. It never learns where the visitor is: the place goes to our server in the body of the request, so it is in no address either.
- **One question to the AI, any number of searches.** Reading the sentence and finding campaigns are two endpoints. The sentence is compared with everything needed within 200 km, so correcting an amount or searching further away doesn't ask the AI again. Visitors without a login share a daily limit, so they can't use up the questions of people who have one.

## Project structure

```
Utthan/
├── backend/
│   ├── app.js                 # middleware stack and route mounting
│   ├── server.js              # settings, DB connection, server start, live connections, clean stop
│   ├── config/                # check of the settings for production, what the browser may load,
│   │                          # login cookie, Razorpay client, website address, .env.example
│   ├── controllers/           # auth, user, campaign, donation, goods donation, participation,
│   │                          # payment + webhook, notification, upload, AI, offers, address search,
│   │                          # admin, health, errors
│   ├── middleware/            # auth (protect, optionalAuth, requireRole), upload (multer),
│   │                          # input check, a log line for each request
│   ├── models/                # User, Campaign, Donation, GoodsDonation, Participation, Notification,
│   │                          # AiUse
│   ├── routes/
│   ├── scripts/               # approve campaigns, reconcile totals, repair older data, set original
│   │                          # places, delete unused images, check the AI, emails and address search
│   ├── services/              # campaign lifecycle, user lifecycle, payments, image storage, statistics,
│   │                          # nearby campaigns, notifications, campaign progress, live updates,
│   │                          # Gemini, suggestions, offers, daily AI limit, login with Google,
│   │                          # Cloudinary, Brevo, reset emails, address search, the built website
│   ├── tests/                 # API tests (npm test), stand-ins for Google, Cloudinary, Brevo and
│   │                          # OpenStreetMap, server for the browser tests
│   ├── uploads/               # locally stored images (git-ignored)
│   └── utils/                 # ApiFeatures, AppError, email, log, helpers
├── frontend/
│   ├── index.html
│   ├── dev/                   # all shared components on one page: /dev/components.html while
│   │                          # npm run dev is running. Not part of the built website
│   ├── .env.production        # the address of the API for npm run build
│   ├── tests/                 # browser tests (npm test)
│   └── src/
│       ├── api/               # Axios client and modules: auth, campaigns, donations,
│       │                      # goods donations, payments, notifications, stats, AI, offers,
│       │                      # addresses, admin, and the live connection
│       ├── components/
│       │   ├── admin/         # statistics, campaign review, user details, confirmations, actions
│       │   ├── auth/          # route guards, auth layout, login with Google
│       │   ├── campaigns/     # card, tags, AI suggestions, location picker, nearby list and map, the
│       │   │                  # needs of a campaign and their stitches, pledges, photos
│       │   ├── create/        # the form to create and edit a campaign, with image uploads
│       │   ├── dashboard/     # overview, my campaigns, my donations, participation,
│       │   │                  # notifications, manage panel, account settings forms
│       │   ├── give/          # "What can you give?": the sentence, what it says, who needs it
│       │   ├── home/          # start with a live campaign, totals, ways to help, newest campaigns
│       │   ├── layout/        # navbar, notification bell, footer, global layout
│       │   ├── feedback/      # spinners, skeletons, error states
│       │   ├── print/         # the sheet of an acknowledgement or event pass
│       │   └── ui/            # shadcn/ui primitives
│       ├── context/           # logged-in user, live connection, unread notifications
│       ├── pages/             # home, campaigns, campaign detail, give, create, edit,
│       │                      # dashboard, profile, admin, auth pages, documents to print, privacy
│       ├── hooks/             # a campaign with live totals, its pledges, donating, pledging,
│       │                      # joining and leaving, filters in the URL, the visitor's place
│       ├── lib/               # scripts of Razorpay and Google, loaded when needed
│       ├── utils/             # formatting, images, tags, theme, API errors
│       └── router.jsx
├── docs/                      # API documentation (OpenAPI), guide for the live site, screenshots
├── .github/                   # lint, build and all tests on every push, with GitHub Actions
├── LICENSE
└── README.md
```

## API documentation

[docs/openapi.json](docs/openapi.json) describes every address of the API in the OpenAPI format: who may use it, what it expects, what it answers, its errors and its limits. Open it with any program that reads OpenAPI, such as Swagger UI or Postman.

A test compares it with the real routes, and fails when one of them is missing in the other. After adding or removing a route, change the file too and run `npm test -- apiDocs` in `backend/`.

## API overview

All routes are prefixed with `/api`. Everything except the public routes needs a valid auth cookie.

| Area | Base path | Endpoints |
| --- | --- | --- |
| Users | `/users` | `POST /signup` `/login` `/google` `/logout` `/forgotPassword` · `GET /google` (public: the client ID, or `null`) · `PATCH /resetPassword` · `GET /me` · `PATCH /updateMe` `/updatePassword` · `DELETE /deleteMe` |
| Campaigns | `/campaign` | `GET /` (public) · `POST /nearby` (public) · `GET /tags` (public) · `POST /` · `GET /my-campaigns` · `GET /my-participations` · `GET /:slug` (public when active or closed) · `PATCH /:slug` · `PATCH /:slug/end` (creator) · `DELETE /:slug` |
| Campaign sub-resources | `/campaign/:slug` | `POST /join` · `DELETE /leave` · `GET /participation` (am I joined?) · `GET /pass` (only who has joined) · `GET /contact` (logged in) · `GET /participants` (creator or admin) · `GET /donations` (creator or admin) · `GET /payout-details` (creator or admin) |
| Donations | `/donations` | `GET /me` · `GET /:id` · `GET /:id/receipt` (only the donor) · `GET /admin` (admin only) |
| Payments | `/payments` | `POST /create-order` · `POST /verify-payment` |
| Webhook | `/webhooks/razorpay` | `POST` (signature-verified, raw body) |
| Goods donations | `/goods-donations` | `POST /campaigns/:slug` · `GET /my` · `GET /campaigns/:slug` · `GET /:id` · `GET /:id/receipt` (only the donor) · `PATCH /:id` · `PATCH /:id/cancel` · `PATCH /:id/collect` · `PATCH /:id/release` |
| Notifications | `/notifications` | `GET /` · `GET /unread-count` · `PATCH /read-all` · `PATCH /:id/read` · `DELETE /` (all, or with `?until=` those up to that time) · `DELETE /:id` (always only your own) |
| Uploads | `/upload` | `POST /` (multipart field `image`) |
| AI | `/ai` | `GET /status` (public: is it available?) · `POST /suggest-tags` (`title`, `description`) |
| Offers | `/offers` | `POST /read` (public) · `POST /matches` (public) |
| Places | `/places` | `POST /search` (public) |
| Health | `/health` | `GET /` (public, no rate limit): is the server running, and is the database `connected`? · `GET /address`: only with `SHOW_VISITOR_ADDRESS`, see [Behind a proxy](#behind-a-proxy) |
| Statistics | `/stats` | `GET /` (public, at most five minutes old) |
| Admin: statistics | `/admin/stats` | `GET /` (admin, moderator) |
| Admin: campaigns | `/admin/campaigns` | `GET /` `/counts` `/pending` `/active` `/flagged` `/rejected` `/closed` `/deleted` `/:id` · `PATCH /:id/approve` `/reject` `/flag` `/reinstate` `/close` `/soft-delete` `/restore` · `DELETE /:id` (admin only) |
| Admin: users | `/admin/users` | `GET /` `/deleted` `/:id` · `PATCH /:id/role` `/deactivate` `/recover` · `DELETE /:id` (admin only) |

Live updates use Socket.IO on the same server, over WebSocket only (`/socket.io`):

| Message | Direction | Content |
| --- | --- | --- |
| `watch` | to the server | The slug of the campaign on the screen, or `null`. Answers `{ watching }`, which is `false` when the campaign isn't public |
| `progress` | to everyone watching that campaign | `{ slug, status }` with `amountRaised`, `participantCount` or `items`, depending on the type |
| `notifications` | to that user only | `{ unread, total, newest }`: how many are unread, how many there are, and the ID of the newest one |

`POST /users/google` needs the `credential` that Google's button returned. It answers `409` when there is already an account with this address and a password. Send the same `credential` again with the `password`, once. It answers `401` when the login isn't from Google, isn't for this website or is too old, `403` for a wrong password or a deactivated account, and `503` when Google can't be used.

The campaign lists accept `type`, `category`, `tags` (one tag), `status`, `sort` (comma-separated, `-` for descending), `fields`, `page`, `limit` (max 100) and comparison operators such as `amountNeeded[gte]=5000`. `type` finds campaigns by what they need: `goods-donation` also finds the community drives that collect goods, and so on. `community-drive` finds only drives. Unsupported parameters are ignored. Paginated responses include `results`, `total`, `page` and `totalPages`.

`/users/deleteMe` needs the `password`, or the `email` of an account that only uses Google. It answers `403` when it is wrong, and `429` after 10 wrong answers in 15 minutes.

`/users/resetPassword` needs the `code` from the link in the email, `password` and `passwordConfirm`.

`/campaign/nearby` needs `lng` and `lat` in the body, and accepts `radius` in km (1 to 200, default 25), `type`, `category` and `tags`. It returns at most the 100 nearest active campaigns, each with its `distance` in km, and `total` counts all of them.

`/campaign/tags` lists the 50 most used tags of public campaigns, each with its number of `campaigns`.

`/ai/suggest-tags` returns `{ category, tags }`. The category is `null` when the answer was not usable. It answers `429` after 20 questions by one person in a day (Indian time), and `503` when Gemini can't be asked.

`/offers/read` needs `text` (3 to 300 characters), `lng` and `lat`. It returns the `offer`: `items`, each with the `words` for it, a `quantity`, a `unit` and the names on campaigns' lists it is `wanted` as, then `money` (`{ amount }` or `null`) and `time`. A quantity, unit or amount is `null` when it isn't clear. It answers `503` when Gemini can't be asked, and `429` after 5 questions in 15 minutes or 100 in a day by visitors without a login. People with a login have the same 20 a day as for `/ai/suggest-tags`, together.

`/offers/matches` needs `lng` and `lat`, and accepts `radius`, `items` (each with `wanted`, and a `quantity` and `unit` if they are known), `money` and `time`. It returns up to 30 `goods` campaigns with what to pledge to each, `total` and `totalEverywhere` (within 200 km), up to six `fundraisers` and `events`, and everything `wanted` within 200 km. A community drive is listed once, and `alsoTakes` says what else of the offer it can use: `money`, `people` or both. It never asks the AI.

`/places/search` needs `text` (3 to 500 characters). It returns up to five `places`, each with its full `address`, its `city` with the state, `lng` and `lat`. It answers `503` when the search isn't available, after five seconds at most, and `429` after 30 searches in 15 minutes by one visitor.

Every answer has a request ID in `X-Request-Id`. The lines about that request in the server's log have the same one.

The user list accepts `search` (part of a name or email), `role`, `state` (`active`, `deactivated` or `deleted`), `sort`, `page` and `limit`.

Each entry in the `items` of a goods campaign has a `name`, a whole number `needed` and optionally a `unit`: `pieces`, `kg`, `litres`, `packets`, `sets` or `pairs`. A pledge gets the unit of the campaign, whatever the request says.

`reject` and `flag` need a `reason` of 10 to 500 characters. A status change that isn't allowed, or that someone else made first, returns `409`.

## Getting started

### Prerequisites

- Node.js 22.12 or newer, as required by Vite 8 and Google's package. [.node-version](.node-version) has the version that this project is developed with
- A MongoDB database. Atlas works out of the box; a local MongoDB must run as a **replica set**, because payments, pledges, joining and managing users use transactions
- Razorpay **test-mode** API keys (the key ID is needed by both backend and frontend)
- A Mailtrap sandbox inbox for password-reset emails, or [Brevo](#emails-through-brevo)
- Optional: a [Google Gemini API key](https://aistudio.google.com/apikey) for the AI features
- Optional: a Google client ID for "Continue with Google" (see [Login with Google](#5-login-with-google-optional))

### 1. Clone

```bash
git clone https://github.com/Shivadeep-Kathail/Utthan.git
cd Utthan
```

### 2. Backend

```bash
cd backend
npm install
cp config/.env.example config.env    # the server reads backend/config.env (git-ignored)
npm run dev                          # starts again after every change
```

Fill in `config.env`:

```env
NODE_ENV=development
PORT=8080

# Requests allowed per visitor every 15 minutes (100 when empty). Raise it for development
RATE_LIMIT_MAX=5000

# Failed logins, signups, reset emails and failed attempts to delete an account allowed
# every 15 minutes (10 of each when empty)
AUTH_RATE_LIMIT_MAX=100

# Where the website runs: it may call the API, and emails link to it
FRONTEND_URL=http://localhost:8081

# Folder for uploaded images (backend/uploads when empty)
UPLOAD_DIR=

# Photos in Cloudinary instead (optional): all four, or none. See below
CLOUDINARY_CLOUD_NAME=
CLOUDINARY_API_KEY=
CLOUDINARY_API_SECRET=
CLOUDINARY_FOLDER=

# MongoDB: <PASSWORD> in the URL is replaced with DATABASE_PWD at startup
DATABASE=mongodb+srv://<user>:<PASSWORD>@<cluster>.mongodb.net/utthan
DATABASE_PWD=<your-db-password>

# JWT auth (JWT_COOKIE_EXPIRY is in days)
JWT_SECRET_KEY=<long-random-string>
JWT_EXPIRY=90d
JWT_COOKIE_EXPIRY=90

# Login with Google (optional). Without a client ID, the button is hidden
GOOGLE_CLIENT_ID=

# Emails through Brevo (optional): both, or neither. See below
BREVO_API_KEY=
EMAIL_FROM=

# Without Brevo: a Mailtrap sandbox
EMAIL_HOST=
EMAIL_PORT=
EMAIL_USERNAME=
EMAIL_PASSWORD=

# Razorpay (test mode)
RAZORPAY_KEY_ID=
RAZORPAY_KEY_SECRET=
RAZORPAY_WEBHOOK_SECRET=

# Google Gemini (optional). Without a key, the Suggest button is hidden, and
# people choose what they can give from a list
GEMINI_API_KEY=
# gemini-3.5-flash-lite when empty
GEMINI_MODEL=
# Questions each person can ask the AI in a day (20 when empty)
AI_DAILY_LIMIT=
# The same for all visitors together who aren't logged in (100 when empty)
AI_VISITOR_LIMIT=
# And for one of these visitors, every 15 minutes (5 when empty)
AI_RATE_LIMIT_MAX=

# How often one person can open the contact details of organisers in 15 minutes
# (30 when empty)
CONTACT_RATE_LIMIT_MAX=

# Address search (optional here, the contact is needed in production). See below
ADDRESS_SEARCH_CONTACT=
ADDRESS_SEARCH_URL=
# Searches each visitor has in 15 minutes (30 when empty)
ADDRESS_RATE_LIMIT_MAX=
```

> Google doesn't offer Gemini's free plan to every project. If yours is refused, the log says so, and the key needs billing. On the free plan, Google may use what is sent to improve its products, and people may read it. Campaign texts are written to be published, and the button for suggestions says where they go. "What can you give?" says that an AI reads the text, and asks people to leave out names and phone numbers. Anything private needs the paid plan.

### 3. Frontend

```bash
cd frontend
npm install
cp .env.example .env
npm run dev                          # http://localhost:8081
```

```env
VITE_API_BASE_URL=http://localhost:8080/api
VITE_RAZORPAY_KEY_ID=<your-razorpay-test-key-id>   # same key ID as the backend; public, never the secret
VITE_SUPPORT_EMAIL=supportutthan@gmail.com         # shown as "Need help?" in the footer
VITE_DEMO_NOTE=                                    # true: says on every page that this is a demo, and asks for made-up bank details
```

> Without `VITE_SUPPORT_EMAIL` the site has no "Need help?" link. With `VITE_DEMO_NOTE=true`, a line above the header says that campaigns are examples and no real money is taken, and the form to donate says it too. Anything else, or nothing, means no note. All four values become part of the website when it is built, so build it again after changing one.

> The frontend runs on port **8081**, and the backend only accepts browser requests from `FRONTEND_URL`, so change both together.

### 4. Try it out

1. Sign up through the UI, then create a campaign at `/create-campaign`. It starts as `pending`, and you can see it, edit it or delete it from *My campaigns* on your dashboard.
2. Make another account the first admin by editing its `role` field in MongoDB (signup deliberately ignores any role in the request). After that, admins can change roles at **Admin → Users**.
3. Sign in as that admin, open **Admin → Campaigns** and approve the campaign so it appears in the public listing. It has to belong to another account, because nobody can approve their own.
4. Sign in with a **second account** to try the supporter side: creators cannot donate to, pledge to or join their own campaigns. Donate through Razorpay test mode, join a participation campaign, or pledge goods, then watch the activity appear on the dashboards of both accounts.

### 5. Login with Google (optional)

1. Open the [Google Cloud console](https://console.cloud.google.com/auth/clients) and choose or create a project. The first time, Google asks for the name of the app and a contact address, and who can use it: choose **External**.
2. Create a client of the type **Web application**. Under **Authorized JavaScript origins**, add both `http://localhost` and `http://localhost:8081`. Leave the redirect URIs empty.
3. Copy the **client ID** into `GOOGLE_CLIENT_ID` in `backend/config.env`, and restart the backend. The client secret isn't needed.

It can take a few minutes until Google knows a new address. The website asks the backend for the client ID, so the frontend needs no setting. A live website needs its own address added in step 2.

### Photos in Cloudinary

Optional on your own computer, where photos otherwise go into `backend/uploads`. Many hosts empty such a folder at every restart, so a live site needs this.

1. Create a free account on [cloudinary.com](https://cloudinary.com).
2. Under **Settings → API Keys**, find the cloud name, the API key and the API secret, and put them into `backend/config.env`.
3. Choose a `CLOUDINARY_FOLDER`, such as `utthan-dev`. It has no default, and it must be **another one than on the live site**: whoever cleans up in a shared folder would delete the photos of the other site.
4. Restart the backend. If a setting is missing, it says which one and ends.

New photos go there from then on, and older ones stay where they are. Without the four settings, photos go into the folder again, but campaigns still show those in Cloudinary. Only a site that runs with `NODE_ENV=production` then refuses to show them.

### Emails through Brevo

Optional on your own computer, where a Mailtrap sandbox catches all emails. It sends real ones over HTTPS, which also works on hosts that block mail servers.

1. Create a free account on [brevo.com](https://www.brevo.com), and confirm the address that emails come from under [Senders](https://app.brevo.com/senders).
2. Create an [API key](https://app.brevo.com/settings/keys/api). Put it into `BREVO_API_KEY` in `backend/config.env`, and the confirmed address into `EMAIL_FROM`.
3. Run `node scripts/sendTestEmail.js <email>` in `backend/`. It sends an email like the one for a forgotten password, and says whether Brevo accepted it. If not, it says what to check: the key, the sender, or a blocked internet address.
4. Restart the backend.

Brevo puts another sender in place of an address at Gmail. It doesn't change the links in plain text, so the email has no HTML: there, Brevo would lead them through its own server to count clicks. Without the key, emails go to the mail server in `EMAIL_HOST` again.

The made-up accounts of `scripts/demoCampaigns.js` get no emails, because their addresses don't exist.

Visitors are never told that an email failed, because that would show who has an account. The log says it: `A password reset email failed`, with Brevo's status and error code, but never the address, the text or the link.

### Address search

Works without an account or key, with the free search of OpenStreetMap. Its [rules](https://operations.osmfoundation.org/policies/nominatim/) ask who is searching, so `ADDRESS_SEARCH_CONTACT` is an email address at which they can reach you. It is sent with every search, and needed in production.

`node scripts/checkAddressSearch.js` in `backend/` makes one search for a well-known town, exactly like the website, and says whether it was accepted, with which status, and how long it took.

`ADDRESS_SEARCH_URL` is for another service with the same format, for example `https://us1.locationiq.com/v1/search?key=<key>`, when OpenStreetMap refuses your server. Such a service may want a link of its own next to the results. "© OpenStreetMap" is in [AddressSearch.jsx](frontend/src/components/campaigns/AddressSearch.jsx) and has to stay there, because the places are theirs.

### Running the tests

```bash
cd backend
npm test                             # or one file: npm test -- lifecycle
npm run lint
```

The tests start their own temporary MongoDB and delete it afterwards. They never read `config.env`, so they can't touch your database, and they refuse every connection to another computer. Logins from Google are signed by a stand-in with its own key, and the real code checks them. Cloudinary, Brevo and the address search have stand-ins, too. They need the `mongod` program installed locally; if it isn't on your `PATH`, set `MONGOD_PATH`.

The website of the browser tests is built and delivered by the backend, like in production. It has the note of a demo, too. Four tests use two ports and a folder for photos instead, and no note, like `npm run dev`.

The tests and their servers run in UTC, like on Render and on GitHub, and the browser is in India. So tests take dates from `inIndia`, `writeDate` and `inDays` in [helpers.js](frontend/tests/helpers.js), and never from the clock of the computer: until 5:30 am in India, that is still on the day before. Not every computer draws a text equally wide either, so `widenLetters` checks places where one more line would move the page.

516 browser tests cover the main journeys: signing up and coming back to the page you wanted, logging in with Google with and without an older account, a server that fails while the site loads, logging out without a connection, editing a profile, creating and approving a campaign, also when the address search is down, refused, used too often or never answers, the creator's account is deactivated or the creator is a moderator, editing one while the server is slow or something can't be loaded, donating, joining, leaving a campaign that has ended, pledging, items in different units, a pledge that is refused, released or cancelled, admin access, the home page with its numbers, its live campaign and the four ways to help, finding campaigns nearby with and without sharing a location, turning the pages of a list, filters in the address, where a page starts and where Back returns to, writing and finding tags, suggestions by the AI and the form without them, saying what you can give and pledging it, with and without the AI, the four steps to create a campaign with photos that fail, amounts that only typing changes, errors of the server and the question before leaving, editing a campaign on one page with what is locked, what is wrong, the bar to save changes, how far an approved campaign can be moved and the question before a new review, community drives from the form to the last pledge, when an event takes place and how long people can join it, also in a browser outside India, reaching the organiser of a campaign, acknowledgements and event passes on the screen and on paper, ending a campaign, long words and links on a phone, a tablet and a computer, the account menu, the menu on phones, a browser that blocks stored data, notifications, the pledges they open and deleting them, a session that ends while someone reads a public page, live updates with and without interruptions, the colours and focus outline in the light and the dark theme, every need on the campaign page and how it moves, the header, titles and where the focus goes on another page, the filters and the map with the keyboard, what the dashboard says needs you, managing a campaign, the sections of the profile with what goes wrong in them, deleting an account with what others see afterwards, the pages for logging in, a new password and an address that does not exist, and the admin pages: the review queue with its keys, a campaign that somebody else has changed, a tab that is opened right after a decision, and managing users. They also check that a demo says so on every page, and that the browser keeps nothing that the privacy page doesn't name. Every page is also checked for accessibility with axe-core, in both themes, with the Tab key and with text of twice the size. They use the built website and the real API on their own ports with a temporary database, so your running site is not affected.

```bash
cd frontend
npx playwright install chromium      # once
npm test
npm run lint
```

#### On every push

GitHub Actions runs lint, the build and all tests for every push ([checks.yml](.github/workflows/checks.yml)). The browser tests run in four parts at the same time. It needs no keys, because nothing in the tests contacts another service, and it can only read the code. It tests with MongoDB 8.0, the version of Atlas' free databases. When a browser test fails, a picture of the page is kept for seven days, under "Artifacts" of that run.

### Running in production

How the live site is deployed, rolled back, backed up and repaired is in [docs/OPERATIONS.md](docs/OPERATIONS.md).

`npm start` runs the server with plain Node, without packages that are only for development. When `NODE_ENV=production` is set in the environment:

- The settings only come from the environment. `config.env` isn't read, so trying this out on your own computer can't reach your real database by accident.
- The server also delivers the website from `frontend/dist`, so build that first with `npm run build` in `frontend/`. Website and API then share one address, which `FRONTEND_URL` names.
- The server first checks its settings ([config/settings.js](backend/config/settings.js)). It names everything that is missing or can't work, without the values, and ends. `JWT_SECRET_KEY` needs at least 32 characters, `FRONTEND_URL` needs https unless it is `localhost`, `DATABASE` needs the name of the database, `TRUST_PROXY` must be a whole number, and `RAZORPAY_KEY_ID` must be a test key.
- Emails need `EMAIL_FROM`, and either `BREVO_API_KEY` or the four `EMAIL_` settings of a mail server.
- Photos need the four settings of [Cloudinary](#photos-in-cloudinary), or an `UPLOAD_DIR` that you chose because it survives a restart.
- The [address search](#address-search) needs `ADDRESS_SEARCH_CONTACT`.
- The log is JSON, one object on each line, so that a host can search it.

Everywhere, also on your own computer:

- Requests are accepted once the database is connected. If it can't be reached, the server says so and ends.
- `GET /api/health` answers `200` while the server runs, also when the database is gone, because restarting the server doesn't bring that back. While the server stops, it is a `503`.
- A connection may be idle for two minutes before the server closes it. Node's own 5 seconds are shorter than what the proxies of a host count on, and visitors would now and then get an error.
- After `SIGTERM` or Ctrl+C, the server accepts no new connections, finishes the requests it has, closes idle connections at once, and ends. Open pages connect again by themselves. After 20 seconds it ends anyway, and after a second Ctrl+C at once.
- Each request is one line in the log, with the time, its ID, method, route pattern, status and duration: `14:03:22  3f9c2a1b7d04  GET /api/campaign/:slug 200, 12 ms`. Health checks and files are left out. An unexpected error has a line with the same ID, its kind and where it happened, while the visitor only sees "Something went wrong!".
- One internet address can have 50 live connections (`LIVE_CONNECTIONS_MAX`), because a hostel or college often shares one. Pages without one still work, but only show new numbers after a reload.

#### Behind a proxy

On a host, visitors reach the server through one or more proxies. `TRUST_PROXY` says how many. Too low, and visitors share a rate limit. Too high, and they can get past it with a made-up address. To find the number on a new host:

1. Start with `TRUST_PROXY=0` and `SHOW_VISITOR_ADDRESS=true`, and look up your own internet address.
2. Send a made-up one along: `curl -H 'X-Forwarded-For: 1.2.3.4' https://<site>/api/health/address`
3. `TRUST_PROXY` is the position of **your** address in `addresses`, counted from 0.
4. Set it and try again a few times, also with mobile data. `counted` must always be your address, never `1.2.3.4`. If the position changes, no number is safe.
5. Remove `SHOW_VISITOR_ADDRESS`.

### Testing payments locally

- **Real webhooks:** expose the backend with a tunnel (for example `ngrok http 8080`), add `https://<tunnel>/api/webhooks/razorpay` in the Razorpay dashboard, subscribe to `payment.captured` and `payment.failed`, and copy the webhook secret into `RAZORPAY_WEBHOOK_SECRET`.

### Scripts for your own data

Run these in `backend/`. They use the database in `config.env`.

- **Approve campaigns:** `node scripts/approveCampaign.js <slug> <email>`, or `--all <email>` for every campaign that awaits review. `<email>` is the moderator or admin who approves. The rules are those of the website: nobody can approve their own campaign, it is recorded in the campaign's history, and the creator is notified.
- **Demo campaigns:** `node scripts/demoCampaigns.js` fills a database on your own computer with 18 made-up campaigns, and with `--live` the live site, once. [Its guide](backend/scripts/demo-photos/README.md) says how.
- **Check the totals:** `node scripts/reconcile.js` compares every campaign's totals with its actual donations, participants and pledges, and only reports. Add `--fix` to correct them.
- **Data from older versions:** `node scripts/repairData.js` finds full image addresses, text saved as `&lt;`, missing campaign addresses, and pledges and places still held by deactivated accounts, and only reports. Add `--fix` to correct them.
- **Original places, once:** `node scripts/setOriginalLocations.js` finds campaigns that were approved before the website kept their original place, also deleted ones and those that wait for another review. It only reports, and lists separately those whose place was changed since. Add `--fix` to save the places. Until then their creators can move them anywhere.
- **Days of collection, once:** `node scripts/addCollectedDates.js` finds goods that were collected before the website kept the day, and only reports. The day comes from the last change of the pledge, which is when the organiser marked it as collected, unless somebody changed the database by hand. Look at the days, and add `--fix` to save them. Pledges whose time can't be right are listed and left alone.
- **Event dates, only for test data:** `node scripts/addEventDates.js` finds active and pending campaigns that need volunteers and have no date, and only reports. Add `--fix` to give them made-up dates, the first one in 14 days, and `--except <slug>` to leave one out. Nobody is notified, and it refuses to run in production.
- **Unused images:** `node scripts/cleanImages.js` finds uploaded images that no campaign and no person uses, and only reports: the folder, the name of the database, how many photos there are and how many aren't used. Images of deleted campaigns and of the last 24 hours are kept. Add `--fix` to delete the unused ones for good. In Cloudinary that also needs the folder typed out, such as `--fix --folder=utthan-live`. It refuses when that isn't the folder in the settings, when the database is on this computer, and when no campaign in the database uses a photo from the folder. It can't recognise an old copy of the live database, so never run it with one.

`node scripts/checkSuggestions.js` asks Gemini about 20 made-up campaigns and counts how many categories are right. It needs your `GEMINI_API_KEY`, but no database. Run it after changing the model or the instructions.

`node scripts/checkOffers.js` does the same for "What can you give?": 30 sentences in Hindi, English and a mix, and three that try to give the AI orders.

## Project status

### Backend

- [x] Auth and account management (JWT cookies, password reset by email)
- [x] Login with Google, connected to an older account by its password
- [x] RBAC middleware (user, moderator, admin)
- [x] Campaign CRUD with slugs, ownership checks and soft delete
- [x] Admin moderation endpoints and admin user management
- [x] User lifecycle: roles, deactivate, recover, erase, and always one admin left
- [x] Campaign lifecycle with reasons, history and conflict handling
- [x] Automated API tests and linting
- [ ] Contact between creators and their supporters
- [ ] Confirmed email addresses
- [ ] Uploading documents, in private storage
- [x] Settings checked before a production start, health check and clean stop
- [x] Website and API on one address, with a list of what the browser may load
- [x] Address search through the server, and a log without personal data
- [x] Filtering, sorting, pagination and field limiting
- [x] Razorpay orders, payment verification and webhook
- [x] Payments, pledges and participants counted exactly once, with a script that checks the totals
- [x] Goods donation flow
- [x] Participation flow
- [x] Acknowledgements and event passes, only for the person they belong to
- [x] Image upload endpoint that checks the real file content
- [x] Security middleware and centralized error handling
- [x] Nearby / within-radius discovery endpoint
- [x] Stored notifications, deleted by their owner or after 90 days
- [x] Live progress and notifications with Socket.IO
- [x] Tags, and suggestions by Gemini with a daily limit
- [x] "What can you give?": reading an offer with Gemini, and finding who needs it nearby
- [x] Community drives, which ask for money, goods and volunteers in one campaign
- [x] Statistics for the home page and the admin panel
- [x] API documentation, compared with the real routes by a test

### Frontend

- [x] Vite + React scaffold, Tailwind v4, shadcn/ui, light and dark themes
- [x] Axios client with normalized error handling
- [x] Router with guest-only and protected route guards
- [x] Landing page
- [x] Login, signup, forgot and reset password
- [x] "Continue with Google", and setting a password later
- [x] Profile and account settings
- [x] Campaign discovery with URL-synced filters, sorting and pagination
- [x] Type-specific campaign detail pages
- [x] Create-campaign flow with image upload and map location picker
- [x] Edit-campaign flow (shared form in edit mode)
- [x] Donation checkout with Razorpay Checkout
- [x] Join, leave and goods-pledge actions
- [x] Dashboard: overview, my campaigns (with manage panel), my donations and pledges, participation
- [x] Profile and account settings page
- [x] Notification bell and dashboard tab
- [x] Live progress on the campaign page, live bell and notifications
- [x] Role-based route guard for `/admin`
- [x] Campaign moderation panel for admins and moderators
- [x] User management page for admins
- [x] Central session-expiry handling
- [x] Pages loaded on demand, error screen, accessibility basics
- [x] Browser tests for the main journeys
- [x] Nearby-campaign map discovery
- [x] Live stats on the landing page
- [x] Tags with a filter, and a Suggest button in the campaign form
- [x] "What can you give?" page, with links that fill in the pledge form
- [x] Community drives, and a button for creators to end a campaign
- [x] Acknowledgements and event passes to print or save as a PDF

### Deployment

- [x] Lint, build and all tests on every push
- [x] Host the frontend and backend
- [x] Demo campaigns on the live site
- [x] [Guide](docs/OPERATIONS.md) for the live site
- [ ] Try going back to an older version, and a backup with its restore
- [x] Make the CORS origin configurable through the environment
- [x] Move image storage off local disk to persistent cloud storage

## Roadmap

1. Let creators reach their supporters: a phone number for the pickup of goods, which only the creator sees while the pledge is open, and updates to volunteers and donors as notifications in the app, without sharing contact details.
2. Confirm email addresses. Logging in stays open to everyone, but creating a campaign, pledging, joining and seeing an organiser's contact details will need a confirmed one.
3. Let people upload documents, in private storage.

## Contributing

This is a personal project, but feedback, bug reports and suggestions are welcome. Feel free to open an issue.

## License

Distributed under the MIT License. See [`LICENSE`](./LICENSE) for details.

## Author

Built by **Shivadeep Kathail**, B.Tech ECE student at IIIT Nagpur.

[GitHub](https://github.com/Shivadeep-Kathail) · [LinkedIn](https://www.linkedin.com/in/shivadeep-kathail-234989332)
