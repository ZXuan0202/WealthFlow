# Auto-log income and expenses from your Android phone (V5.3 Beta)

WealthFlow is a web app, so it cannot read your notifications by itself. A free
automation app on your phone does that part: when your bank or e-wallet shows a
payment notification, it sends the text to WealthFlow. The item then waits in a
**From your phone** list on the Transactions page. You check it and press **Add**
(or **Add all ready**). Nothing is counted until you confirm.

Tested setup: Samsung Galaxy (One UI) with MacroDroid. Tasker or Automate work the
same way if you prefer them.

## 1. One-time Supabase setup (on your computer)

1. Open Supabase > your WealthFlow project > **SQL Editor** > **New query**.
2. Paste the whole of `phone-capture.sql` and press **Run**. It is safe to run again.
3. Deploy the updated `wealthflow-app` folder to Netlify as usual.

This adds two tables and four small functions. It does not change `finance_records`.

## 2. Create your phone link key (in WealthFlow)

1. Open WealthFlow > **Settings** > **Auto-log from your phone**.
2. Press **Create phone link key**.
3. Keep that screen open. It shows four values with **Copy** buttons:
   the web address, `apikey`, `X-WealthFlow-Key` and `Content-Type`.
   The key is shown only once. If you lose it, press **Create new key**.

The key can only add items to *your* review list. It cannot read, change or delete
any of your records. **Turn off** or **Create new key** stops the old key at once.

## 3. Set up MacroDroid (on your Samsung)

1. Install **MacroDroid** from the Play Store and open it.
2. Tap **Add Macro**.
3. **Trigger** > *Notification* > **Notification Received**.
   - Choose **Select Application(s)** and tick only your bank and e-wallet apps
     (for example MAE, Touch 'n Go eWallet, Grab, CIMB OCTO, PB engage).
   - Text content: **Contains** `RM` (this skips chats and promotions).
   - Turn on *Ignore ongoing notifications* and *Prevent multiple triggers* if shown.
   - Allow **Notification access** for MacroDroid when Android asks.
4. **Action** > *Connectivity* > **HTTP Request**.
   - Method: **POST**
   - URL: the *Web address* from WealthFlow
     (`https://<your-project>.supabase.co/rest/v1/rpc/capture_phone_message`)
   - Headers (add three, or four):
     - `apikey`: the *apikey* value from WealthFlow (your public publishable key)
     - `X-WealthFlow-Key`: your phone link key (starts with `wfk_`)
     - `X-WealthFlow-App`: tap **…** (magic text) and pick the notification's
       *application name*. Optional, but it lets WealthFlow remember which account
       each app belongs to.
     - Content type: **text/plain** (MacroDroid may show this as its own field
       rather than a header)
   - Body: tap **…** and insert the notification **title**, a space, then the
     notification **text** (in MacroDroid these appear as `{not_title}` and
     `{notification}`). Use the **…** button instead of typing them.
5. Name the macro *WealthFlow auto-log* and save it.
6. Test: press the macro's **Test actions** (or make a small payment). Within about
   15 seconds the item appears on WealthFlow's Overview and Transactions pages.
   A response of `"saved"` means it worked. `"ignored: …"` means the message was
   skipped on purpose (see below). HTTP 403 means the key is wrong or turned off.

### Keep it running on a Samsung

One UI closes background apps aggressively. Without these steps, some
notifications will be missed:

- Settings > Apps > MacroDroid > Battery > **Unrestricted**.
- Settings > Battery > Background usage limits > **Never auto sleeping apps** >
  add MacroDroid.
- In MacroDroid's own settings, follow its "keep running" helper if it offers one.

### Bank SMS (optional)

If a bank still sends payment alerts by SMS, add a second trigger to the same
macro: *Trigger* > *SMS Received*, from that bank's sender, content contains `RM`.
In the body use the SMS text magic text instead of the notification text.

## What is kept, what is dropped

- Only messages containing an RM / MYR amount are stored.
- Messages that look like a one-time password, TAC, PIN, Secure2u request, login
  alert or password message are always dropped, even if the phone sends them.
- The same message within 10 minutes is ignored, and the inbox holds at most 300
  waiting items.
- Each item is deleted from the cloud inbox as soon as you add or dismiss it.
  The transaction you add keeps only the amount, account, category and your note.

## Reviewing items

- WealthFlow fills in a suggestion for each item: money in or out, amount,
  account, category and a note (usually the shop or the sender).
- Items it is not sure about show **Check details**. **Add all ready** adds only
  the confident ones and leaves possible duplicates for you to check.
- When you pick an account for an app, or a category for a shop, WealthFlow
  remembers it for next time (saved in your synced Settings).
- Transfers between your own accounts arrive as two items (money out of one,
  money in to the other). Dismiss both and record one **Transfer** instead.

## Known limits (Beta)

- Notification wording differs between banks and changes over time. The reader is
  a best guess built without real samples from every bank, so check amounts.
  Send the developer the wording of any notification it gets wrong (remove names
  and account numbers first) so the rules can be improved.
- Some bank apps only show a short notification ("You have a new transaction").
  These carry no amount and cannot be logged; check that bank's app settings for
  detailed transaction alerts.
- iPhone is not covered here. An Apple Shortcuts automation can call the same
  web address with the same headers.
