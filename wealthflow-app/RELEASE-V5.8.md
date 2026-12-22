# WealthFlow V5.8

No database or SQL changes. Deploy the folder as usual, then reload the app on every device.

## Pay Later bills are in "Bills to pay"
- A Pay Later bill shows at the top of Overview from 3 days before it is due, or when anything is overdue, with a **Pay bill** button.
- If bill notifications are on for the device, Pay Later bills are included. As before, a closed app is not woken.

## Money You Can Use subtracts coming bills
- Bills due before your next payday are subtracted from the estimate. Open "bills still to pay" to see each one.
- Choose your payday (day of the month) in the same panel. Until you do, it is the 1st, so bills to the end of this month count. "Don't subtract bills" brings back the old number.
- Pay Later is never subtracted twice: normally only its bills due before payday count; with "Subtract outstanding PayLater" on, the whole debt is subtracted instead.
- Not subtracted: paid, skipped or paused bills, bills your phone already recorded, bills due on payday itself, and bills paid from an account you left out of usable money.
- A bill with several missed dates counts one of them. Record or skip old dates to clear them.

## Data
- New setting `payday` (1–31, or 0 for off).
