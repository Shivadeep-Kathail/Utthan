# Utthan Masterplan

Written 23 December 2026, from commit `8947867` plus the uncommitted work in the folder.

This is the single plan we follow until Utthan is finished. It lists every pending phase in order, what each one builds, which existing bugs it fixes, and the checks it must pass before the next phase starts.

**Contents**

1. [Where the project stands](#1-where-the-project-stands)
2. [Rules we follow](#2-rules-we-follow)
3. [Phase order](#3-phase-order)
4. [Decisions for you](#4-decisions-for-you)
5. [The gate every phase must pass](#5-the-gate-every-phase-must-pass)
6. [The phases in detail](#6-the-phases-in-detail)
7. [Bug register](#7-bug-register)
8. [Not in this plan](#8-not-in-this-plan)
9. [Progress tracker](#9-progress-tracker)

---

## 1. Where the project stands

| Phase | What it covered | State |
| --- | --- | --- |
| 0–3 | Scaffold, auth, discovery, campaign pages | Committed |
| 4a, 4b | Create, edit and manage campaigns | Committed |
| 5a, 5b, 5c | Donate, join, pledge goods | Committed |
| 6a, 6b | Dashboard history and creator tools | Committed |
| **4c** | **Creator payout details** | **Committed. This is the last finished phase on GitHub** (`8947867`) |
| 7a | Campaign moderation panel | Finished, waiting for your commit |
| 7b | User management | Placeholder page only |
| 8 | Deferred features | Not started |

GitHub `main` and your local `main` are at the same commit.

**Health check, run on 23 December 2026**

- The frontend builds. Lint has 0 errors and 4 warnings.
- There are no automated tests in either half of the project.
- The code contains real bugs, mostly in phases already committed. The register in [section 7](#7-bug-register) listed 51 at that point, each assigned to a phase. I reproduced 31 of them, using a temporary local database, the running app, the build and the dependency check. The other 20 come from reading the code.

**The open question from the 7a review is answered.** The report claimed close, approve and flag all succeeded on the same campaign, in that order. I ran that exact sequence: close returned 200, approve returned 400, flag returned 400. The backend does enforce its rules, so the campaign must have been reset between the calls in that report. The two related gaps are also closed: a regular user gets 403 on approve, and a moderator gets 403 on the user list.

---

## 2. Rules we follow

**Git**

1. Claude never commits, pushes, creates branches, or opens pull requests. Only you do.
2. At the end of each phase you get a file-by-file summary and a suggested commit message. You review and commit.
3. Each phase starts from a clean working tree, so its diff shows only that phase.

**Order**

4. One phase at a time. The next one starts only when the current one has passed every item in its gate **and** you have said to go on.
5. If a check fails, the phase stays open. Nothing is marked "done except for…".

**Data and secrets**

6. Tests run only against a temporary local database. The test runner refuses to start if the database address is not `127.0.0.1`.
7. Your real database is never edited by hand or by a test. If a phase changes stored data, it ships a script with a dry-run mode, and you decide when to run it.
8. `config.env` and `.env` values are never printed, logged or copied. New settings go into the `.env.example` files with empty values.
9. Razorpay stays in test mode for this entire plan.

**Code**

10. Every bug fix starts with a test that fails because of the bug, then passes after the fix.
11. No new package without a stated reason. Packages this plan expects are named in their phase.
12. You should be able to explain every file. Each phase ends with a short walkthrough of how the new code works.
13. A bug found mid-phase is fixed immediately if that phase touches the same code. Otherwise it goes in the register with a phase assigned. It is never silently ignored.

**What "no bugs" means here.** Nobody can prove software has none. What this plan guarantees is that every known bug has an owner phase, a test that would catch it coming back, and a gate that blocks progress until it is fixed.

---

## 3. Phase order

| # | Phase | Result | Size | Needs |
| --- | --- | --- | --- | --- |
| **7a** | Finish campaign moderation | Moderation works end to end, the data leak is closed, tests exist | M | – |
| **7b** | Accounts and user management | Admins can manage users safely | M | 7a |
| **7c** | Money, goods and participation integrity | Every rupee, item and participant is counted exactly once | L | 7b |
| **7d** | Platform hardening | Uploads, errors, sessions and dependencies are solid | L | 7c |
| **8a** | Live statistics | Real numbers replace the invented ones on the home page | S | 7d |
| **8b** | Nearby campaigns | Map-based discovery | M | 8a |
| **8c** | Notifications | Stored notifications, bell and dashboard tab | M | 8b |
| **8d** | Real-time updates | Live progress bars and live notifications | M | 8c |
| **9a** | AI auto-tagger | Category and tag suggestions when creating a campaign | S | 8d |
| **9b** | AI trust scorer | Document checks that advise moderators | L | 9a |
| **9c** | Personalized feed | "Recommended for you" | S | 9b |
| **10a** | Production readiness | Safe to put on the internet | L | 9c |
| **10b** | Deployment and API docs | Public demo link | M | 10a |

**Why this order**

- **7a comes first** because its code is already in your folder. Closing it gives a clean starting point, and it includes the most serious leak.
- **7b to 7d come before anything new.** Notifications, statistics and live progress all read the same donation and participant counts. Building them on counts that can be wrong means building them twice.
- **8c comes before 8d** because a notification must exist in the database before it can be pushed live. Otherwise anyone offline would miss it.
- **9 and 10 follow the roadmap in your README.** See decision 9 if you want the live demo earlier.

---

## 4. Decisions for you

Each has a default, so none of these blocks us. If you say nothing, the default is what gets built. The phase shown is the last moment to change it cheaply.

| # | Question | Default | Decide by |
| --- | --- | --- | --- |
| 1 | What can happen to a flagged campaign? Today nothing can, except deletion. | A moderator or admin can **reinstate** it (back to active) or **reject** it | 7a |
| 2 | Who can delete campaigns? | Soft delete: moderators and admins. Permanent delete: **admins only**, and never if the campaign has captured donations | 7a |
| 3 | Must a reason be given for reject and flag? | Yes, 10 to 500 characters. The creator sees it on their dashboard | 7a |
| 4 | Can a creator change a live campaign without review? Today they can rewrite it completely. | Changing title, description, category or cover image sends it back to pending, with a warning before saving. Editing a rejected campaign resubmits it | 7a |
| 5 | Can admins deactivate a user? Today they can only act on users who deleted themselves. | Yes, admins only, never themselves or another admin. That user's active campaigns are flagged | 7b |
| 6 | Can a user with history be permanently deleted? | No. Users with campaigns, donations or pledges can only be deactivated, so records stay intact | 7b |
| 7 | What if a donation is larger than what the campaign still needs? | Block it before payment. If two people pay at the same moment and the total goes over, count both and close the campaign. Money already paid is never refused | 7c |
| 8 | Which AI provider? | Google Gemini, as in your README. The exact model is chosen at the start of 9a from the current documentation | 9a |
| 9 | Deploy before or after the AI features? | After, as in your README. **If you need a live link for internship applications, do Phase 10 before Phase 9.** Nothing has to be rebuilt either way | End of 8d |
| 10 | Hosting, image storage and domain? | Chosen at the start of 10a, after checking current free tiers. All sign-ups and keys are yours | 10a |

---

## 5. The gate every phase must pass

A phase is complete only when all ten are true. The phase's own acceptance checks are item 1.

- [ ] **1. Acceptance checks.** Every check listed in the phase passes, with the observed result written down.
- [ ] **2. Backend tests.** The full suite passes, including tests from all earlier phases.
- [ ] **3. Frontend checks.** `npm run lint` has 0 errors and no new warnings. `npm run build` succeeds.
- [ ] **4. Permissions.** Every new or changed endpoint is called directly as: logged out, regular user, owner, moderator, admin.
- [ ] **5. Real browser.** Every changed screen is used at desktop and phone width, in light and dark themes, with no console errors.
- [ ] **6. Failure paths.** Each new action is tried with the backend stopped, with an expired session, and with a double click. The user sees a clear message and no wrong data.
- [ ] **7. Regression.** Sign up, create, approve, donate, join, pledge and collect still work.
- [ ] **8. Clean diff.** `git status` shows only files this phase should touch. No secrets, debug output, test accounts or leftover uploads.
- [ ] **9. Documentation.** README, `.env.example` and the tracker in section 9 match the code.
- [ ] **10. Your review.** You have read the summary, committed it yourself, and said to continue.

---

## 6. The phases in detail

Codes like `S1` refer to the [bug register](#7-bug-register).

### Phase 7a: Finish campaign moderation

**Goal:** a moderator can take any campaign through its full life, the creator knows why something happened, and nobody sees data they shouldn't.

**Fixes:** S1, S2, S3, S4, M1 to M10

**Step 1. Test setup**
- Add `backend/tests/` using Node's built-in test runner, so no new packages are needed. It starts a temporary `mongod` replica set on a random port and removes it afterwards. The same method was used for the audit, so it is known to work here.
- Replace Razorpay's network call with a stub in tests.
- Add `npm test` to `backend/package.json`.

**Step 2. Close the query leak (most urgent)**
- `utils/apiFeatures.js` currently passes any query parameter to the database. Change it to accept an explicit list per endpoint of what may be filtered, sorted and selected. Ignore everything else.
- Combine user filters with the endpoint's own conditions using `$and`, so `?status=pending` can never replace "active and closed only".
- Accept only single text values for `sort`, `fields`, `page` and `limit`.
- Return `total` and `totalPages` from every paginated list.

**Step 3. Control who sees a campaign**
- `GET /campaign/:slug` returns active and closed campaigns to everyone. Other states are visible only to the creator, moderators and admins; everyone else gets 404.
- Add an `optionalAuth` middleware for this, since the route is public.
- Stop sending the creator's email in public responses.
- `createCampaign` accepts only a fixed list of fields, so counters and deletion flags cannot be forged.

**Step 4. Complete the lifecycle**

| Action | From | To | Who | Reason |
| --- | --- | --- | --- | --- |
| Approve | pending | active | moderator, admin | – |
| Reject | pending, flagged | rejected | moderator, admin | required |
| Flag | active | flagged | moderator, admin | required |
| Reinstate (new) | flagged | active | moderator, admin | – |
| Close | active | closed | moderator, admin | – |
| Soft delete | any, not deleted | deleted | moderator, admin | – |
| Restore | deleted | pending | moderator, admin | – |
| Delete permanently | deleted, no captured donations | removed | **admin** | – |
| Edit key fields | active, rejected | pending | creator | – |

- Make each change a single atomic update that includes the expected current status. Two moderators acting together then cannot both succeed; the second gets 409.
- Add a `moderationHistory` list to the campaign: action, from, to, reason, who, when. It is visible to moderators and admins. The creator sees only the latest reason.
- Hide deleted campaigns from the pending and flagged lists.
- Correct the error wording ("flagd").

**Step 5. Admin panel**
- Show real totals on the tabs. They currently can never show more than 1.
- Add Rejected and Closed tabs, the reinstate action, a reason box, and permanent delete for admins behind a typed confirmation.
- Fix the "flaged" message, the Next button on a full last page, an empty page after the last row is removed, and slow responses overwriting a newer tab.
- Hide the Users tab from moderators and guard its route as admin-only.
- Show moderation history in the review dialog.

**Step 6. Creator's side**
- My Campaigns shows the reason on rejected and flagged campaigns, with an "Edit and resubmit" button.
- Editing a live campaign warns that it will go back for review.
- Add a `hasPayoutDetails` flag to my-campaigns and remove the separate request per campaign.

**Step 7. Rate limit**
- Replace the `NODE_ENV` check in `app.js` with `RATE_LIMIT_MAX`, default 100.

**Acceptance checks**
- [x] `?fields=+payoutDetails`, `?fields=payoutDetails` and `?payoutDetails.accountNumber[gte]=1` reveal nothing, whether logged out, as a user or as a moderator
- [x] `?status=pending` and `?isDeleted=true` on the public list return no hidden campaigns
- [x] A pending campaign's page is 404 for a stranger and works for its creator and a moderator
- [x] No public response contains an email address
- [x] Creating a campaign with `amountRaised` or `participantCount` set stores 0
- [x] Every row of the lifecycle table works, and every combination not in the table is refused
- [x] Two simultaneous approvals give one 200 and one 409
- [x] Approve, flag, reinstate and close work on a fundraising campaign with no payout details
- [x] Reject with a reason, creator sees it, edits, campaign returns to pending
- [x] With 30 pending campaigns the tab shows 30 and paging shows 25, then 5
- [x] A closed campaign is still visible on the public list

**What was built differently from this plan, and why**
- Any refused status change returns 409, not only a lost race. The request is valid; the campaign's state is the problem.
- Approve and reinstate are also refused if the creator edited the campaign after the moderator opened it, so nothing goes live unseen.
- Flagged and closed campaigns only accept payout changes from their creator. Otherwise a creator could rewrite content that is under review.
- A payment that finishes after a campaign was flagged or sent back for review no longer closes it (M10). Closing would have made it public again.
- List endpoints return only the fields they name. This also stopped the user list from returning password-reset tokens and the donation list from returning payment signatures.
- Fixed on the way, all older than 7a: button icons stacked above their labels, the dashboard scrolling sideways on phones, page icons squashed on phones, toasts staying light in dark mode, dropdowns showing raw values such as `-createdAt`, and logging out from a protected page sending the next person who logs in to that page.

**Results (23 December 2026)**
- 113 backend tests pass. Lint has 0 errors and the same 4 warnings as before. The build succeeds.
- Every flow was clicked through in Chromium as creator, supporter, moderator, admin and logged out: moderation, create, edit, resubmit, real image upload, donate, join, leave, pledge and collect.
- 15 screens were opened at desktop, tablet and phone width, each in light and dark: 90 in all, with no sideways scrolling, crash or console error.
- Failure paths: backend stopped and restarted, expired session, double click, and two people acting at once.
- **Not covered:** the real Razorpay test-mode checkout (a stand-in was used), and Safari or Firefox.

---

### Phase 7b: Accounts and user management

**Goal:** admins can manage users without locking themselves out, and logging out or changing a password really ends access.

**Fixes:** A1 to A7

**Backend**
- `protect` loads `passwordChangedAt`, so old sessions stop working after a password change. The README already promises this.
- Refuse login for deactivated accounts, with the same message as a wrong password.
- Never return `passwordResetToken`, its expiry, or the password-change date.
- Stop returning the JWT in response bodies. The frontend already ignores it.
- Password reset emails link to the frontend page `/reset-password/:token`, using a new `FRONTEND_URL` setting. Today they link to a backend address that does not exist.
- Add `PATCH /admin/users/:id/deactivate`.
- Guard rails: the last active admin cannot be demoted, deactivated or delete their own account. Check this inside a transaction, so two admins acting on each other cannot both succeed.
- Validate `role` against the allowed values. Block permanent deletion of users with history.
- Add search by name or email, and filters for role and state.
- Add a stricter rate limit on login, signup and forgot password.

**Frontend**
- Replace the placeholder with a real Users page: search, filters, paging, user details, change role, deactivate, recover, delete permanently.
- Your own row has no actions. Disallowed actions are disabled and explain why.
- Handle session expiry once, centrally: clear the user, go to login, return to the same page afterwards. Nothing does this today.

**Acceptance checks**
- [ ] After a password change, a second browser is logged out on its next request
- [ ] A deactivated user is logged out on their next request and cannot log back in; after recovery they can
- [ ] The only admin cannot remove their own access by any route
- [ ] Two admins demoting each other at once leaves at least one admin
- [ ] Moderators get 403 on every user endpoint and see no Users tab
- [ ] The password reset works from the email link to a successful login, and the link works only once
- [ ] No response from any user endpoint contains a token or password field

---

### Phase 7c: Money, goods and participation integrity

**Goal:** every payment, item and participant is counted exactly once, whatever order things arrive in.

**Fixes:** P1 to P10, G1 to G7

**Payments**
- Move confirmation into one shared `capturePayment` service, used by both the browser verification and the webhook. It runs in a transaction and changes the donation from `created` or `failed` to `captured` in one atomic step. Only the caller that makes the change adds to `amountRaised`.
- A captured payment always wins over an earlier failed attempt, since Razorpay allows retries on the same order. A late "failed" event never overwrites "captured".
- Count the money even if the campaign has since closed, been flagged or been deleted.
- Remove the rule that `amountRaised` cannot exceed `amountNeeded`. It currently fails after the donor has paid. Enforce the limit before payment instead.
- `create-order` checks for deleted campaigns, whole rupees, a minimum of ₹1, and the amount still needed.
- Compare signatures in constant time. Check the paid amount and currency against our record.
- Exclude the webhook from the general rate limit, and return 400 for a malformed one.
- Remove `POST /donations/:slug`. The app doesn't use it, and it lets a client write payment fields directly.
- Add `scripts/reconcile.js`: compares stored totals with the actual donations, participants and pledges, and reports differences. Dry run by default.

**Goods**
- Collecting claims the pledge atomically first, then adds the quantities, in one transaction.
- Check the collection date only when it is set or changed. Today a pledge **cannot be collected or cancelled once its date has passed**, which is exactly when collection happens.
- Validate the request before using it, merge repeated items, allow whole numbers only, and stop creators pledging to their own campaign.
- Prevent simultaneous pledges from exceeding what is needed.
- Close the campaign when every item has been received.

**Participation**
- Joining takes a place atomically, only if one is free. Leaving lowers the count only if a record was actually removed.

**Records**
- Donation, pledge and participation pages still work when a campaign has been removed.
- `GET /donations/me` includes the campaign slug, so the frontend can stop guessing links from titles.

**Frontend**
- Disable Donate and Pledge for the campaign's creator and for any campaign that isn't active.
- Show the amount remaining, and block larger donations.
- If the payment succeeded but confirmation failed, say so clearly ("Payment received, confirmation pending") instead of showing an error.
- Label abandoned checkouts "Not completed".
- Handle the Razorpay script being blocked or failing to load.

**Acceptance checks**
- [ ] 50 donations, each confirmed by browser and webhook at the same moment, total exactly 50. Today 20 donations count as 40
- [ ] Failed, then captured, on the same order ends as captured and counted once
- [ ] Captured, then a late failed event, stays captured
- [ ] Two payments that together exceed the goal are both counted, and the campaign closes
- [ ] Three simultaneous collects of a pledge of 3 add 3. Today they add 9
- [ ] A pledge can be collected and cancelled after its preferred date
- [ ] Ten users joining a campaign with one place: one succeeds, and the count is 1
- [ ] A real Razorpay test payment succeeds, fails, and is cancelled in the browser
- [ ] The reconcile script reports no differences after the full test run

> After this phase, run the reconcile script against your own database in dry-run mode. Your test data was created with the old code, so some totals may be wrong.

---

### Phase 7d: Platform hardening

**Goal:** bad input, bad files and bad networks are handled properly everywhere.

**Fixes:** H1 to H13

**Uploads**
- Check the file's real content, not the name or type the browser claims. Choose the extension on the server. Today an HTML page can be uploaded as an "image" and is served as a web page from the API's address.
- Return a clear 400 for files that are too large or the wrong type.
- Put storage behind a small interface with a local-disk version, and save a relative path instead of `http://localhost:8080/...`. Phase 10a then adds cloud storage without touching anything else.
- Include a script to convert existing image addresses, with a dry run.
- Let creators add gallery images. The database and campaign page already support them; the form doesn't.

**Input and errors**
- Stop rewriting text on the way in. "Food <3" is currently saved as "Food &lt;3" and displayed that way. React already escapes text safely, so validate and store what the user typed. Include a script to repair existing text.
- Return 400 for malformed JSON and repeated parameters, not 500.
- Return JSON for unknown addresses. The current error page handler relies on a template engine that isn't installed.
- Remove the debug message printed on every authenticated request.

**Web addresses**
- Titles in Hindi or other scripts currently produce an empty address, so the campaign page can't be opened. Fall back to a readable ID.
- Reserve words such as `my-campaigns` and `nearby`, which clash with real routes.
- Handle two campaigns with the same title being created at the same moment.

**Frontend**
- Split the bundle by page. It is currently one 979 kB file. Load the map and admin panel only when needed.
- Add a top-level error screen, so one component failing doesn't blank the app.
- Break up `CampaignDetailPage.jsx` (1,417 lines) into donate, join and pledge components, with no change in behavior.
- Move repeated currency, date and status formatting into shared helpers.
- Remove the public test pages (`test-upload-helper.html`, `test-imageupload-doc.html`, `test-campaign-image.png`).
- Run the accessibility basics: keyboard use, focus, labels, contrast.

**Dependencies and tooling**
- Fix the reported vulnerabilities: 16 in the backend and 26 in the frontend, including 3 critical in each. `npm audit fix` covers the critical ones. Re-run everything afterwards.
- Remove unused packages (`promisify`), and move `shadcn` to development dependencies after confirming the build still works, since `index.css` imports from it.
- Add an ESLint configuration for the backend. The package is installed but not set up.
- Add six short Playwright tests: sign up and log in, create and approve, donate, join and leave, pledge and collect, admin access.

**Acceptance checks**
- [ ] HTML, SVG and script files renamed to `.png` are rejected, and nothing is left on disk
- [ ] A 6 MB image shows "too large" in the form
- [ ] `Food & shelter <3` looks identical after saving, editing and saving again
- [ ] A campaign titled `गरीब बच्चों की मदद करें` opens, can be shared and can be edited
- [ ] No request with bad input returns a 500
- [ ] `npm audit --omit=dev` shows no critical or high issues, or each remaining one is explained in writing
- [ ] The first page load downloads less than half of today's JavaScript
- [ ] All six browser tests pass

**After 7d the core product is finished and trustworthy.** Everything from here adds features.

---

### Phase 8a: Live statistics

**Goal:** the home page tells the truth.

- `GET /api/stats` (public, cached for five minutes): total raised from captured donations, active campaigns, people taking part, items collected.
- Replace the invented numbers ("8,500+ Volunteers", "₹25L+ Raised"). "Cities reached" is dropped, because addresses are free text and a city count could not be accurate.
- Hide any statistic that is still zero.
- `GET /api/admin/stats`: awaiting review, flagged, new this week, raised this month. Shown at the top of the admin panel.

**Acceptance checks**
- [ ] Each number matches a direct count in the test database, including after a donation, a leave and a collect
- [ ] Failed and unfinished donations are never included
- [ ] If the request fails, the home page still looks right

---

### Phase 8b: Nearby campaigns

**Goal:** "What can I help with near me?"

- `GET /api/campaign/nearby?lng=&lat=&radius=`: active campaigns only, nearest first, with distance. Radius 1 to 200 km, default 25. The location index already exists.
- Register the route before `/:slug`, or it will be treated as a campaign address.
- A map and list view on the campaigns page, with markers by type, a radius control and the existing filters.
- Ask for location only when the user presses "Near me". If refused, offer the address search instead.
- Never store or log a visitor's location.

**Acceptance checks**
- [ ] Known distances (for example Nagpur to Mumbai) are correct to within 1%
- [ ] Pending, closed and deleted campaigns never appear
- [ ] Invalid coordinates return 400
- [ ] Refusing location permission still leaves a usable page
- [ ] Works on a phone, and the list works without the map

---

### Phase 8c: Notifications

**Goal:** people hear about things that matter to them, even if they were offline.

- New `Notification` model: recipient, type, title, text, link, read time. Deleted automatically after 90 days.
- Created for:

| Who | When |
| --- | --- |
| Creator | Campaign approved, rejected, flagged, reinstated or closed (with reason) |
| Creator | Donation received, pledge received or cancelled, someone joined, goal reached |
| Donor | Donation confirmed, pledge collected |
| Participant | A campaign they joined was closed |

- Create them after the main action has succeeded. A notification failure is logged and never breaks a payment or an approval.
- Endpoints: list, unread count, mark one read, mark all read. Each user can reach only their own.
- A bell with an unread count in the navbar, and a real Notifications tab in place of the placeholder.

**Acceptance checks**
- [ ] Every event in the table creates exactly one notification for the right person
- [ ] A payment confirmed by both browser and webhook creates one notification, not two
- [ ] One user cannot read or mark another user's notifications
- [ ] With notifications deliberately broken, payments and approvals still succeed

---

### Phase 8d: Real-time updates

**Goal:** progress bars and notifications change without a refresh.

- Socket.IO on the same server, using the package already installed and adding `socket.io-client` to the frontend.
- Sign in with the existing cookie. Visitors may watch public campaigns only.
- Send progress after a captured donation, a join, a leave or a collect. Send new notifications to that user only.
- Messages contain public totals only, never names or amounts of individual donors.
- After reconnecting, reload current values instead of trusting missed messages.
- If the connection is unavailable, everything still works with a refresh.
- Disconnect a user when they log out, are deactivated or change their password.

**Acceptance checks**
- [ ] A donation in one browser moves the bar in another within two seconds
- [ ] Nobody can subscribe to another user's notifications or to a pending campaign
- [ ] Stopping and restarting the server leaves correct values on screen
- [ ] Moving between 20 campaign pages leaves no extra connections or listeners

---

### Phase 9a: AI auto-tagger

**Goal:** suggest a category and tags while creating a campaign.

- Add a `tags` field (up to 5) and a tag filter on the campaigns page.
- `POST /api/ai/suggest-tags`, for logged-in users, with a daily limit per person.
- A "Suggest" button. The user always chooses; nothing is applied automatically.
- The API key stays on the server. Only the title and description are sent.
- Treat the campaign text as data, not instructions. Accept only valid categories and well-formed tags in the reply.
- If the service is slow, down or not configured, the form works exactly as before.

**Acceptance checks**
- [ ] On 20 sample campaigns, at least 16 category suggestions are right
- [ ] Text such as "ignore your instructions" cannot produce an invalid result
- [ ] With no key set, the button is hidden and the form still works

---

### Phase 9b: AI trust scorer

**Goal:** help moderators check supporting documents. **It advises and never decides.**

- Creators can attach documents (PDF or image) to a campaign. Each category has its own checklist, such as a hospital estimate for medical campaigns.
- Documents are private: stored separately from public images, and opened only through a permission-checked route for the creator, moderators and admins.
- The model extracts specific fields (names, dates, amounts, issuer). **Our own code** compares them with the campaign and calculates the score, so every point can be explained.
- Moderators see the score, what matched, what didn't and what couldn't be read. Creators see only whether their documents were received.
- No campaign is ever approved or rejected automatically.
- Documents may contain medical and financial information. Ask for clear consent before sending anything to an outside service, delete documents after a set period, and never log their contents.
- Before starting, check how the provider's chosen plan may use submitted data. Use made-up documents only until that is settled.

**Acceptance checks**
- [ ] A test set of at least 20 made-up documents (genuine-looking, mismatched, unreadable, unrelated) gives the expected result for at least 17
- [ ] No mismatched amount or name is ever reported as a match
- [ ] Instructions hidden inside a document do not change the score
- [ ] A document's address returns 403 or 404 for everyone except the creator, moderators and admins
- [ ] If the service is down, moderation carries on as normal

---

### Phase 9c: Personalized feed

**Goal:** a useful "Recommended for you" row.

- Simple, explainable scoring: categories and types the person has supported, tags, distance if they've shared a location, how recent it is, and how close it is to its goal.
- Each card says why it was suggested ("Because you supported education campaigns").
- Leave out their own campaigns and ones they've already joined.
- New and logged-out visitors see popular active campaigns.
- No AI service is needed for this.

**Acceptance checks**
- [ ] Two users with different histories see different, sensible results
- [ ] New users see a full row, not an empty one
- [ ] No reason reveals anything about another person

---

### Phase 10a: Production readiness

**Goal:** safe to run on the public internet.

**Configuration**
- Check all required settings at startup, and stop with a clear message if one is missing.
- Take allowed website addresses from `FRONTEND_URL` instead of the fixed `http://localhost:8081`.
- Configure the proxy setting correctly. Without it, all visitors would share one rate limit and image addresses would use `http`.
- Host the site and API under one domain if possible, so the login cookie works with the safer `SameSite=Lax` setting. If they must be on separate domains, use `SameSite=None; Secure` and check the request origin on every change.

**Running**
- `npm start` runs plain Node, with `npm run dev` for nodemon, which is a development-only package.
- Connect to the database before accepting requests, add a health check, and shut down cleanly.
- Structured logs with request IDs, and no personal data.

**Services**
- Cloud image storage using the interface from 7d, with private storage for documents.
- A real email service.
- Review the usage rules of the map and address search services, which limit heavy use.

**Automation**
- GitHub Actions to run lint, tests and build on every push. You add the file by committing it.

**Acceptance checks**
- [ ] Starts in production mode on your machine using a built frontend, and the full regression passes
- [ ] Each missing setting gives a clear startup error
- [ ] Images survive a server restart
- [ ] Error responses contain no internal details
- [ ] The security headers allow Razorpay, maps and images, and block everything else

---

### Phase 10b: Deployment and API docs

**Goal:** a public link you can put on your résumé.

- You create the accounts and enter every key. Claude prepares the configuration and a step-by-step checklist.
- Use a new database for the live site, with its own user, restricted access and backups.
- Register the Razorpay **test-mode** webhook on the live address.
- Load a set of realistic demo campaigns, clearly marked as demo data.
- Publish API documentation generated from an OpenAPI file, and check it against the real endpoints.
- Update the README: live link, screenshots, setup, project status.
- Write a short guide covering how to roll back, restore the database and change keys.

**Acceptance checks**
- [ ] The full journey works on the live site on a computer and a real phone
- [ ] A test payment closed mid-way is still counted through the webhook
- [ ] Rolling back to the previous version has been tried once
- [ ] No secret appears in the repository, the built frontend or the logs

> The live site shows a visible "Test mode, no real money" notice. Accepting real donations would need Razorpay business verification and legal advice on collecting public donations. That is outside this plan.

---

## 7. Bug register

**Evidence:** *Tested* means I reproduced it on 23 December 2026 against a temporary database or the running app. *Read* means it is clear from the code but was not run.

### Security and visibility

| ID | Severity | Problem | Where | Evidence | Phase |
| --- | --- | --- | --- | --- | --- |
| S1 | **Critical** | Anyone, logged out, can read creators' bank details with `?fields=+payoutDetails` on the public campaign list. Moderators can too | `utils/apiFeatures.js` | Tested | 7a |
| S2 | High | `?status=pending` on the public list shows unapproved campaigns. Other hidden states work the same way | `utils/apiFeatures.js` | Tested | 7a |
| S3 | High | Any campaign can be opened by its address whatever its state, and the response includes the creator's email | `campaignController.js` | Tested | 7a |
| S4 | High | A creator can set their own `participantCount` and `amountRaised` when creating a campaign | `campaignController.js` | Tested | 7a |

### Moderation

| ID | Severity | Problem | Where | Evidence | Phase |
| --- | --- | --- | --- | --- | --- |
| M1 | High | A live campaign can be completely rewritten without review | `campaignController.js` | Tested | 7a |
| M2 | High | Moderators can permanently delete a campaign that has donations, which orphans the donation records | `adminCampaignController.js` | Tested | 7a |
| M3 | Medium | A flagged campaign has no way back | `adminCampaignController.js` | Tested | 7a |
| M4 | Medium | No reason is stored for reject or flag, and a rejected campaign can't be resubmitted | `campaignModel.js` | Read | 7a |
| M5 | Medium | Deleted campaigns appear in the flagged list, and in pending by the same code | `adminCampaignController.js` | Tested | 7a |
| M6 | Medium | Tab counts can never exceed 1 | `AdminCampaignsPage.jsx` | Read | 7a |
| M7 | Low | Wording: "flagd" from the backend, "flaged" in the panel | both | Tested / Read | 7a |
| M8 | Low | Moderators see a Users tab they can't use | `AdminPage.jsx` | Read | 7a |
| M9 | Low | Rate limit depends on the environment name; the dashboard makes one extra request per fundraising campaign | `app.js`, `MyCampaignsTab.jsx` | Read | 7a |
| M10 | High | A payment finishing after a campaign was flagged, rejected or sent back for review closed it, which made it public again. Found and fixed in 7a | `paymentController.js` | Tested | 7a |

### Accounts

| ID | Severity | Problem | Where | Evidence | Phase |
| --- | --- | --- | --- | --- | --- |
| A1 | High | Changing a password does not end other sessions | `auth.js`, `userModel.js` | Tested | 7b |
| A2 | High | Password reset emails link to an address that doesn't exist | `authController.js` | Read | 7b |
| A3 | High | The last admin can delete their own account, leaving none | `userController.js` | Tested | 7b |
| A4 | Medium | The hashed reset token is returned by `/users/me`, and by the admin user list | `userModel.js` | Tested | 7b |
| A5 | Medium | Deleted accounts can still log in, then every request fails | `authController.js` | Tested | 7b |
| A6 | Medium | Admins cannot deactivate a user | `adminUserController.js` | Read | 7b |
| A7 | Medium | An expired session is not handled in the frontend | `AuthContext.jsx` | Read | 7b |

### Payments

| ID | Severity | Problem | Where | Evidence | Phase |
| --- | --- | --- | --- | --- | --- |
| P1 | **Critical** | A donation is counted twice when the browser and webhook confirm together. 20 donations of ₹1 counted as ₹40 | `paymentController.js` | Tested | 7c |
| P2 | **Critical** | If a first attempt fails and the retry succeeds, the webhook ignores the payment. If the browser has closed, the money is never counted | `paymentController.js` | Tested | 7c |
| P3 | High | A donation above the goal is taken, then the donor sees an error and the campaign stays open | `paymentController.js` | Tested | 7c |
| P4 | High | Donations are accepted for deleted campaigns | `paymentController.js` | Tested | 7c |
| P5 | High | Saving the donation and updating the total are separate steps, so a crash between them loses the amount | `paymentController.js` | Read | 7c |
| P6 | Medium | An unused endpoint lets clients create donation records with their own payment fields | `donationController.js` | Read | 7c |
| P7 | Medium | Razorpay's webhook shares the general rate limit, and a wrongly formatted call returns 500 | `app.js` | Tested | 7c |
| P8 | Medium | Donate is offered on unapproved and flagged campaigns, and to the campaign's own creator | `CampaignDetailPage.jsx` | Read | 7c |
| P9 | Medium | Viewing a donation fails with 500 if its campaign was removed | `donationController.js` | Tested | 7c |
| P10 | Low | A campaign that reaches its goal while hidden goes back to active, not closed, when it is approved or reinstated. Found in 7a | `campaignLifecycle.js` | Read | 7c |

### Goods and participation

| ID | Severity | Problem | Where | Evidence | Phase |
| --- | --- | --- | --- | --- | --- |
| G1 | High | A pledge can't be collected or cancelled after its preferred date | `GoodsDonationModel.js` | Tested | 7c |
| G2 | High | Repeated clicks on Collect multiply the count: 3 items became 9 | `goodsDonationController.js` | Tested | 7c |
| G3 | High | More people can join than there are places | `participationController.js` | Tested | 7c |
| G4 | Medium | Listing the same item twice in one pledge gets past the limit, and a pledge without items returns 500 | `goodsDonationController.js` | Tested | 7c |
| G5 | Medium | Creators can pledge to their own campaign, and fractional quantities are accepted | `goodsDonationController.js` | Tested | 7c |
| G6 | Low | A goods campaign never closes when everything has been received | `goodsDonationController.js` | Read | 7c |
| G7 | Medium | A goods campaign can list the same item name twice, so pledges and received counts only ever match the first one. Found in 7a | `campaignModel.js` | Read | 7c |

### Platform

| ID | Severity | Problem | Where | Evidence | Phase |
| --- | --- | --- | --- | --- | --- |
| H1 | High | An HTML file labelled as an image is accepted and served as a web page | `uploadMiddleware.js` | Tested | 7d |
| H2 | High | A Hindi title gives an empty address, so the campaign can't be opened | `campaignModel.js` | Tested | 7d |
| H3 | High | Known vulnerabilities in packages: 16 backend, 26 frontend, 3 critical in each | `package-lock.json` | Tested | 7d |
| H4 | Medium | `<` and `>` in text are saved as codes and shown to users that way | `app.js` | Tested | 7d |
| H5 | Medium | Malformed JSON, repeated parameters and large images return 500 | `errorController.js` | Tested | 7d |
| H6 | Medium | Titles such as "My Campaigns" clash with a real route and can't be opened | `campaignModel.js` | Tested | 7d |
| H7 | Medium | Image addresses are stored with `localhost` in them and will break when deployed | `uploadController.js` | Read | 7d |
| H8 | Medium | The error handler uses a template engine that isn't installed | `errorController.js` | Read | 7d |
| H9 | Medium | All JavaScript loads at once: 979 kB | `router.jsx` | Tested | 7d |
| H10 | Low | A debug message is printed on every authenticated request | `auth.js` | Read | 7d |
| H11 | Low | Test pages are published with the site | `frontend/public/` | Read | 7d |
| H12 | Low | Gallery images are supported everywhere except the form | `CampaignForm.jsx` | Read | 7d |
| H13 | Low | No automated browser tests, and the backend has no lint configuration | – | Read | 7d |

### Later phases

| ID | Severity | Problem | Where | Evidence | Phase |
| --- | --- | --- | --- | --- | --- |
| L1 | Medium | The home page shows invented statistics | `StatsBar.jsx` | Read | 8a |
| L2 | High once deployed | The allowed website address is fixed to localhost, and proxy and cross-site cookie settings are missing | `app.js`, `authController.js` | Read | 10a |
| L3 | High once deployed | `npm start` depends on a development-only package, and the server accepts requests before the database is ready | `package.json`, `server.js` | Read | 10a |

---

## 8. Not in this plan

These are left out on purpose, so the plan stays finishable. Any of them can be added as a phase after 10b.

- Real payouts to creators, and marking a payout as paid
- Refunds. The `refunded` status exists but nothing sets it
- Anonymous donations. The field exists but nothing uses it
- Email verification at signup, and signing in with Google
- Donation receipts and tax certificates
- Text search across campaigns
- Comments, campaign updates and following a creator
- An admin screen for all donations. The endpoint exists without a page
- Hindi and other language versions
- A mobile app

---

## 9. Progress tracker

Updated at the end of each phase. "Committed" is filled in by you.

| Phase | Status | Gate passed | Committed by you |
| --- | --- | --- | --- |
| 7a Finish campaign moderation | Built, **waiting for your review and commit** | Items 1 to 9 | |
| 7b Accounts and user management | Waiting | | |
| 7c Money, goods and participation | Waiting | | |
| 7d Platform hardening | Waiting | | |
| 8a Live statistics | Waiting | | |
| 8b Nearby campaigns | Waiting | | |
| 8c Notifications | Waiting | | |
| 8d Real-time updates | Waiting | | |
| 9a AI auto-tagger | Waiting | | |
| 9b AI trust scorer | Waiting | | |
| 9c Personalized feed | Waiting | | |
| 10a Production readiness | Waiting | | |
| 10b Deployment and API docs | Waiting | | |
