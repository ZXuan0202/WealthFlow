# WealthFlow V5.6

No database or SQL changes. Deploy the folder as usual.

## Pay Later works like Shopee SPayLater
- **Providers with a credit limit.** Add each Pay Later provider (Shopee SPayLater, Atome, Grab PayLater…) with its credit limit and the day its bill is due (default the 10th). The page shows available credit, used credit and % used.
- **One bill a month.** Each provider's bill adds up the instalment of every purchase due that month, plus anything still unpaid from earlier months (shown as overdue). Once a bill is paid, the card moves on to the next one.
- **Coming bills.** The next five months' bills are shown, so you can see what you will owe.
- **Pay bill.** One button records a single expense from the account you choose. The amount is split across your purchases: first what is due on that bill, oldest first; anything extra pays purchases off early. "Pay this" on one purchase still pays only that purchase.
- **Add purchase.** Choose the provider (or add a new one), what you bought, purchase date, total to repay (incl. fees) and 1–24 months. The first due date is filled in from the provider's due day, and the form shows the monthly amount and the credit left.
- Overview shows each provider's next bill.

## Data
- Providers are saved in settings (`payLaterProviders`); purchases are still `debts` records with `merchant` = provider name, plus a new `purchaseDate`.
- A bill payment is one `expense` transaction with `debtSplits: {purchaseId: amount}` and `payLaterProvider`.
- Older records keep working: a provider only found on purchases is shown with no limit and the due day of its first plan.
- A bill payment's amount can't be edited (delete it and pay again), and a purchase with payments linked can't be deleted.
