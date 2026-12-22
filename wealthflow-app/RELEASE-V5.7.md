# WealthFlow V5.7

No database or SQL changes. Deploy the folder as usual, then reload the app on **every** device, so an old copy does not keep saving settings the old way.

## Fixes
- **Payments are no longer counted twice.** A phone notification that matches a bill, Pay Later payment or manual entry already in your transactions is marked "Already recorded?" and left out of "Add all". If the phone entry came first, an automatic bill links to it instead of logging again when the account and amount match and the note names the bill. Recording a bill or Pay Later payment by hand warns you if the phone already recorded it.
- **Opening the app offline keeps you signed in.** With "Stay signed in" on, WealthFlow opens with the copy saved on the device and syncs when the connection returns. Only a session the server rejects signs you out.
- **Changing a bill's date does not repeat past payments.** The form shows the next due date before saving. To choose it yourself, enter that exact date as "First / next due date".
- **Settings from two devices are merged.** Bills, budget, Pay Later providers, categories and skipped dates changed on different devices are all kept. If both devices change the same value, the last one to sync wins.
- **Notifications are read more carefully.** Failed or declined payments and adverts are never ready to add. "Payment received" counts as money in.

## Data
- Bills can have `coveredUntil` (due dates up to it count as handled). A phone entry linked to a bill has `billId`, `billDue` and `autoMatched`.
- Queued settings changes keep the version they started from (`base`) until they sync.
- Duplicates recorded before this version are not removed; delete them on the Transactions page.
