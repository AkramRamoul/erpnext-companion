# ID scan: phone and PC checklist

Only what the automated tests can't cover: the camera, the PC form and real accounts.
Use the dev site and your own cards, never a real patient's.

**Setup:** ERPNext open on the PC and the app on the phone, both signed in with the same account.
Make one test patient with your name and birth date and **no** ID number. Delete your test patients at the end.

| # | Do this | Expected | OK |
|---|---|---|---|
| **Camera** | | | |
| 1 | Scan the back of a biometric ID card | Reads in a few seconds; name, birth date and number match the card | |
| 2 | Scan a passport photo page | Same | |
| 3 | Scan the back of a biometric driving licence | Same | |
| 4 | Scan an old card with no `<<<` lines | Keeps searching and never shows a wrong result | |
| 5 | Refuse camera access | Says access was denied; Close works | |
| **What opens on the PC** (the phone only scans) | | | |
| 6 | Scan your ID card, with the test patient in ERPNext | New Rendez-vous opens with them filled in; PC offers to add the ID number | |
| 7 | Accept | Number saved, with a comment on the patient record | |
| 8 | Scan the same card again | Rendez-vous opens; no question about the number | |
| 9 | Scan a different document of yours | Still opens the Rendez-vous, matched by name and birth date | |
| 10 | Finish and book that rendez-vous | Books normally, with the usual price and payment checks | |
| 11 | Scan someone who isn't in ERPNext | New Patient opens with names, birth date, sex, ID type and number | |
| 12 | Make a second test patient with the same birth date and a similar name, then scan a document whose number isn't saved | PC asks which patient it is; choosing one opens their Rendez-vous | |
| 13 | Scan with an unsaved form open on the PC | Asks before leaving it | |
| 14 | Scan with two ERPNext tabs open | Only one tab reacts | |
| 15 | Scan with ERPNext closed on the PC | Phone says no PC answered; **Try again** works once it's open | |
| **Accounts** | | | |
| 16 | Do 6, 7, 10 and 11 with a real reception account | All allowed (Administrator skips permission checks) | |
| 17 | Sign the phone in with a different account from the PC | Nothing opens on the PC | |
