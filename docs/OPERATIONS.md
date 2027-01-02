# Running the live site

How to look after <https://utthan-app.onrender.com>: deploy, go back, back up, change keys, and find out what is wrong.

This file never contains a secret, only the names of settings. Their values are on Render under **Environment**, and in the password manager. `<user>` and `<cluster>` are on Atlas under **Connect**.

| Service | What it does |
| --- | --- |
| [Render](https://dashboard.render.com) | Runs the website and the API as one free web service |
| [MongoDB Atlas](https://cloud.mongodb.com) | The database, called `utthan` |
| [Cloudinary](https://console.cloudinary.com) | The photos |
| [Brevo](https://app.brevo.com) | Emails for a new password |
| [Razorpay](https://dashboard.razorpay.com) | Payments, in **test mode** only |
| [Google Cloud](https://console.cloud.google.com/auth/clients), [AI Studio](https://aistudio.google.com/apikey) | Login with Google, and the key for Gemini |

## What has been tried

Written on 2 January 2027. Change this table after trying something for the first time.

| Step | Tried? |
| --- | --- |
| Deploying from `main` | Yes |
| A deploy whose start fails, on the free plan | **Not yet** |
| Finding `TRUST_PROXY` | Yes |
| The demo script on the live site | Yes, once, on 2 January 2027 |
| Going back to an older version, and turning automatic deploys on again | **Not yet** |
| A backup of the live database | **Not yet.** The command worked with a temporary database on a Mac |
| Restoring a backup | **Not yet.** The command worked there too: all records and indexes came back |
| Changing a key or password | **Not yet**, none of them |

The steps that haven't been tried come from the help pages of each service, read on the same day. Buttons may have other names by now.

## Deploying

1. Merge into `main` and push.
2. GitHub runs all [checks](../.github/workflows/checks.yml), which takes about 14 minutes. Render waits for them (**Settings → Auto-Deploy → After CI Checks Pass**), and doesn't deploy when one fails.
3. Render builds the new version, starts it, and sends visitors to it once `/api/health` answers. On the free plan, the site may be away for a short time during this step. See [below](#during-a-deploy-on-the-free-plan).
4. Look at **Deploys** on Render, and then open `/api/health` and the site.

- **Without a new commit:** **Manual Deploy → Deploy latest commit**.
- **Only documents changed:** with `[skip render]` in the commit message, Render doesn't deploy.

These belong to the service on Render:

```text
Build command:      npm ci --prefix frontend --include=dev && npm run build --prefix frontend && npm ci --prefix backend --omit=dev
Start command:      node backend/server.js
Health check path:  /api/health
```

### During a deploy on the free plan

Render says two different things about this:

- **The form for a new service** names "Zero Downtime" only for paid plans.
- **[The documentation](https://render.com/docs/deploys#zero-downtime-deploys)** describes the same for every web service without a disk: the old version keeps answering until the new one is ready. When the build fails, or the new version doesn't start within 15 minutes, the deploy is cancelled and the old version stays online. [What free services lack](https://render.com/docs/free#other-limitations) is a list of its own, and zero downtime isn't on it. But it isn't promised for free services by name either.

So don't count on it: deploy when a short interruption doesn't matter. After a failed deploy, open `/api/health` to see whether the old version still answers. If it doesn't, [go back](#going-back-to-an-older-version) to it, or repair the problem in `main`.

## Going back to an older version

**Not tried yet.**

1. On Render, open **Deploys** and find the last version that worked.
2. Click **Rollback** next to it, and then **Rollback to this deploy**. It takes the finished build, so it is faster than a deploy.
3. Open `/api/health` and the site.

Good to know before you click:

- **Only recent versions have the button:** the last five builds, and none older than 7 days. For an older one, use **Manual Deploy → Deploy a specific commit**. That builds it again, with today's settings.
- **It runs with the settings of that time,** also the old start command and the old keys. So don't go back to a version from before a key was changed, or to one of the first deploys. Those may still have `TRUST_PROXY=0`, `SHOW_VISITOR_ADDRESS`, or the start command of the demo script.
- **The settings that you see under Environment stay as they are,** and the next normal deploy uses them. If a wrong setting was the problem, correct it there too.
- **The database doesn't go back.** What people did in the meantime stays.

### Turning automatic deploys on again

**Not tried yet.** Render switches them off after a rollback, and also after deploying a specific commit. Until they are on again, nothing that you push goes online.

1. Repair the problem in `main`, for example with `git revert <commit>`, and wait for the checks.
2. On Render, open **Settings → Auto-Deploy** and choose **After CI Checks Pass** again.
3. Click **Manual Deploy → Deploy latest commit**.

## Backup

**Not tried yet.** Free Atlas databases have no regular backups, so they are made by hand, for example before a change to the data.

**A backup contains personal data:** names, email addresses, phone numbers and pickup addresses, also of people who delete their account later. So:

- Keep it on an encrypted disk, never in this folder, on GitHub or in a chat.
- Decide when it will be deleted, and delete it then.
- The [privacy page](../frontend/src/pages/PrivacyPage.jsx) says nothing about backups yet. **Before keeping one, add a sentence:** what is in it, where it is and when it is deleted.

1. On Atlas, open **Database & Network Access → IP Access List**, add your current address, and choose that it is removed after 6 hours.
2. Run this on your Mac. It asks for the password (`DATABASE_PWD`), so that it doesn't end up in the history of the terminal:

```bash
mkdir -p ~/utthan-backups && mongodump --uri 'mongodb+srv://<user>@<cluster>.mongodb.net/utthan' --gzip --archive="$HOME/utthan-backups/utthan-$(date +%F).gz"
```

3. It lists every collection with its number of documents. Write down the sum.

Photos aren't in it. They stay in Cloudinary.

## Restoring a backup

**Not tried yet.** This puts the backup into a second database next to the real one, so nothing is overwritten and you can look at it first.

1. Make a fresh backup of the database as it is now, even when it is damaged.
2. Let your address in on Atlas, as above.
3. Restore into a new database called `utthan_restored`. It must not exist yet, and `<user>` needs the right to read and write **any** database, not only `utthan`:

```bash
mongorestore --uri 'mongodb+srv://<user>@<cluster>.mongodb.net/' --gzip --archive="$HOME/utthan-backups/<file>.gz" --nsFrom='utthan.*' --nsTo='utthan_restored.*'
```

4. The last line must say `0 document(s) failed to restore`, and the number before it must be the sum from the backup.
5. **Erase again who has been erased since.** Their data is in the backup. On Atlas, look at `users` in the old database with the filter `{ erasedAt: { $gt: ISODate("<day of the backup>") } }` and note each `_id`. In the restored one, the same `_id` has their email address. Right after the next step, find them with it at **Admin → Users**, deactivate them and choose **Delete permanently**.
6. On Render, change the name of the database in `DATABASE` from `utthan` to `utthan_restored`, and choose **Save and deploy**.
7. Open `/api/health`, log in and look at a few campaigns. To go back, change the name again.
8. Delete the old database on Atlas when you are sure.

Everything after the backup is missing: new accounts, campaigns and gifts. Passwords that were changed since are the old ones again.

Never run `cleanImages.js --fix` with an old copy of the database. It would delete photos that only the real one uses.

## Changing a key or password

**Not tried yet, none of them.** The order is always the same:

1. Make the new one, without deleting the old one.
2. Put it into Render under **Environment**. **Save and deploy** is enough, except for settings that start with `VITE_`: they become part of the website, so they need **Save, rebuild, and deploy**.
3. Test it, as in the table.
4. Delete the old one at the service, and save the new one in the password manager.

When a key has leaked, do all of this at once, and look at the service for anything that wasn't you. Afterwards, never roll back to a version from before the change, because it would start with the old key.

| Setting | The new one | Good to know | Test |
| --- | --- | --- | --- |
| `JWT_SECRET_KEY` | The command below | Everybody is logged out | Log in |
| `DATABASE_PWD`, and `<user>` in `DATABASE` | Atlas: **Database & Network Access → Database Users**. Add a second user with the same rights, and a password from the command below | Changing the password of the existing user instead would lock out the running site until the deploy. `<PASSWORD>` in `DATABASE` stays exactly like that | `/api/health` says `connected` |
| `RAZORPAY_KEY_SECRET` | Razorpay, in test mode: **Account & Settings → API Keys**, rotate. With **In 24 hours**, the old one works for another day | `RAZORPAY_KEY_ID` stays the same | A test donation |
| `RAZORPAY_WEBHOOK_SECRET` | The command below. First in Razorpay under **Webhooks**, then at once on Render | In between, our server refuses reports. Razorpay sends them again for 24 hours, and then switches the webhook off | After a test donation, the log has `/api/webhooks/razorpay` with status 200 |
| `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | Cloudinary: **Settings → API Keys**, always both together | Leave `CLOUDINARY_CLOUD_NAME` and `CLOUDINARY_FOLDER` alone. They are part of the address of every photo | Upload a photo |
| `BREVO_API_KEY` | Brevo: [API keys](https://app.brevo.com/settings/keys/api) | | "Forgot password" with your own account |
| `GEMINI_API_KEY` | [AI Studio](https://aistudio.google.com/apikey) | Without it, "What can you give?" only shows a list | "What can you give?" with a sentence |
| `ADDRESS_SEARCH_URL` | At that service | Only when it is set and contains a key | Search for a place |

This makes a new secret and copies it without showing it:

```bash
openssl rand -hex 24 | tr -d '\n' | pbcopy
```

- **Your own account:** change the password in your profile. That logs out every other device.
- **Demo accounts:** log in as each and change it in the profile. They get no emails to reset it, and running the demo script again changes nothing. One of them is a moderator, so start with that.
- **Not secret:** `RAZORPAY_KEY_ID` and `VITE_RAZORPAY_KEY_ID` must always be the same. A new `GOOGLE_CLIENT_ID` needs the address of the site as an authorised JavaScript origin.
- **A new address for the site:** change `FRONTEND_URL`, the webhook in Razorpay and the origin in Google Cloud.

## The demo script

It has created the 18 campaigns of the live site, and never creates them twice. So it is only needed again with a new, empty database. [Its guide](../backend/scripts/demo-photos/README.md) has the details, and how to use it on your own computer.

Free services on Render have no terminal, so it runs once before the server starts:

1. Under **Environment**, add `DEMO_PASSWORD` with at least 16 characters, and choose **Save only**.
2. Under **Settings**, change the start command, and deploy:

```text
node backend/scripts/checkAddressSearch.js && node backend/scripts/demoCampaigns.js --live && node backend/server.js
```

3. Read the log. First it says whether OpenStreetMap accepts our address searches, then it has a line for each campaign, and at the end "All 18 demo campaigns are there."
4. Set the normal start command again: `node backend/server.js`
5. When that is deployed, delete `DEMO_PASSWORD` on Render. Keep it in the password manager.

If it stops halfway, deploy again with the same start command and the same password. It goes on where it stopped.

## How the `TRUST_PROXY` number was found

It says how many proxies are between visitors and our server. Render doesn't document that, so it was measured. The number is on Render under **Environment**, and the steps are in the README under [Behind a proxy](../README.md#behind-a-proxy). In short: with `SHOW_VISITOR_ADDRESS=true`, `/api/health/address` lists all addresses that a request came through, starting at our side. The position of your own address, counted from 0, is the number. Afterwards the setting was deleted, and that page is a `404` again.

Measure it again when Render changes something about its network, or when one of these checks fails. Neither needs that setting. The first one worked with a server on a Mac. **Neither has been tried on the live site yet.**

**Too high?** Then visitors could get past the limits with a made-up address. This sends three:

```bash
for i in 1 2 3; do curl -s -o /dev/null -D - -H "X-Forwarded-For: 1.2.3.$i" https://utthan-app.onrender.com/api/stats | grep -i ratelimit-remaining; done
```

The number has to fall each time. If it is the same three times, `TRUST_PROXY` is too high.

**Too low?** Then all visitors share one limit. Run the command on Wi-Fi, and at once again with mobile data. The second time, the number has to start near `RATE_LIMIT_MAX` again, and not go on from the first.

## When something is broken

Look in this order:

1. **Wait a minute.** After 15 minutes without visitors the server sleeps, and needs about a minute to wake up.
2. **Open [/api/health](https://utthan-app.onrender.com/api/health).** It says whether the server runs, and whether the database is `connected`.
3. **Open Deploys on Render.** If it began with a deploy, [go back](#going-back-to-an-older-version) first and look for the reason afterwards.
4. **Open Logs on Render.** They go back 7 days. An unexpected error has `"level":"error"`. Every answer of the API has an `X-Request-Id`, and the lines about that request have the same one.
5. **Is it only us?** See the status of [Render](https://status.render.com), [Atlas](https://status.mongodb.com), [Cloudinary](https://status.cloudinary.com), [Brevo](https://status.brevo.com) and [Razorpay](https://status.razorpay.com).

| What you see | What to look at |
| --- | --- |
| The site doesn't come back after a few minutes | The log after `The server can't start.` It names every setting that is missing or wrong |
| `/api/health` says `disconnected` | Atlas: is the database paused? That happens after 30 days without use, and **Resume** ends it. Are Render's addresses (**Connect → Outbound**) still on the IP Access List? Is the password right? |
| "Too many requests" for many people at once | `TRUST_PROXY` may be [too low](#how-the-trust_proxy-number-was-found), or `RATE_LIMIT_MAX` too small |
| A donation can't be started | `Razorpay order failed` in the log. With 401, the key is wrong |
| A payment was made, but isn't counted | Razorpay, in test mode: is the webhook still on? In the log, `/api/webhooks/razorpay` with another status than 200 was refused, often because of a wrong `RAZORPAY_WEBHOOK_SECRET`. Or `does not match its donation` |
| Totals look wrong | Use this start command for one deploy: `node backend/scripts/reconcile.js && node backend/server.js`. It only compares, and writes the result into the log. Not tried there yet |
| No email for a new password | The spam folder first. Then `A password reset email failed` in the log, which says what to check, and the log of Brevo. Each account gets one email a minute and five a day, and demo accounts get none |
| Photos can't be uploaded | The log has Cloudinary's answer. In Cloudinary, look at the usage of the free plan |
| The Google button is missing, or refuses | `GOOGLE_CLIENT_ID`, and the address of the site in Google Cloud. In the log: `Google login` |
| "What can you give?" shows only a list, or can't read the sentence | `GEMINI_API_KEY`. In the log: `Offers: Gemini` and the reason |
| The address search isn't available | `Address search: refused with` in the log. After a refusal it pauses for a minute. If that stays, `ADDRESS_SEARCH_URL` can name [another service](../README.md#address-search) |
| Progress only changes after a reload | `Live update failed` in the log, or more than `LIVE_CONNECTIONS_MAX` pages open from one internet address |

To free goods that a visitor has pledged and won't bring, log in as the organiser of that campaign and release the pledge.
