# Finish review: Medicine Box (src-app)

Date: 2026-11-20. Verdict: **fix**. Nothing fixed yet.
Evidence: 28 device captures in `device/` (Galaxy A14, debug APK built 19:18 from current source).
After fixing: rebuild, recapture the same screens, get a verdict pass, then write DESIGN.md.

## Material fixes

1. **Warehouse bars:** each row's track has a different length, so the bars aren't on one scale. Give `.wh-qty` a fixed width or put the bar on its own full-width row. `src/app/pages/item-detail/item-detail.page.ts:230-250`, `share()` at 357-360.
2. **Inactive greyscale:**
   - A disabled item's band stays teal. Bind `--tab-band` to `var(--band-grey)`: `item-detail.page.ts:52`. Same for cancelled orders (docstatus 2): `sales-order-detail.page.ts:61`.
   - The CANCELLED tag is illegible (about 3.3:1, and under `opacity: .7`): `src/theme/variables.scss:27,113`, `src/global.scss:251-254`.
3. **State by form:**
   - An order line with stock 0 shows the low dots ("ONLY 0 IN STOCK"). It should use the OUT form: `src/app/pages/new-order/new-order.page.ts:127-129`.
   - Overdue on order detail is shown by red only. Add an OVERDUE mark: `sales-order-detail.page.ts:106`.
   - Today's "Orders to act on" shows 18K / 18K. Print exact counts: `src/app/pages/home/home.page.ts:442-444`.
4. **Stock row facts line:** it should read "category · warehouse" (or "· N warehouses"). Only the category prints: `src/app/pages/items/items.page.ts:146`.
5. **Patients:**
   - Magenta initials tiles on every row, which breaks "colour only in bands". Use ink-outlined monograms or drop them: `customers.page.ts:136-146`, `components/customer-picker.modal.ts:116`. The blue tile in `settings.page.ts:137` has the same problem.
   - The button reads "New order for" with no name: `customer-detail.page.ts:143`, 335-337.
6. **Scanner modal is off-world:**
   - 16px/12px radii; should be 3px: `components/scanner.modal.ts:112,125`.
   - The manual-code input has no visible field. It should be a 2px `.ruled-field`.
   - The Ionic-grey disabled button.
   - The WebView play glyph shows before the stream starts. Hide `<video>` until `playing`, or set a transparent `poster`: `scanner.modal.ts:66`.
   - There's no band on the top edge.
7. **Copy:**
   - Remove the "Demo Clinic" kicker above the login h1: `pages/login/login.page.ts:47`, `.owner` at 159-164.
   - Settings footer shows "· release". Use a version number or remove it: `settings.page.ts:117,227`.
8. **Insets:**
   - About 60dp of dead space under footers that sit above the tab bar. Drop `var(--ion-safe-area-bottom)`: `item-detail.page.ts:271`, `new-order.page.ts:310`, `sales-order-detail.page.ts:282`.
   - The customer picker scrolls under the 3-button nav bar. Add bottom safe-area padding: `components/customer-picker.modal.ts`.

## Optional (ceiling, not required)

- A lot / expiry / barcode strip on the item face.
- Today chart bars printed in the tab band colour instead of ink.
- A die-cut or perforation device between the carton face and its details.
- One authored motion: the band printing across when a detail page opens.
- Tab-root titles at poster scale.

## Keep while fixing

One 6px band per row, face and screen top; the 2px ink-ruled search with SCAN inside; 900 tabular counts; the struck OUT and three-dot LOW marks.

## Other notes from capture

- PERFALGAN (PERF) gave "Not found" when opened by a pushed URL with literal parentheses. Tapping into a code with parentheses works. Probably my navigation helper, not the app.
- The phone app's saved server is now `http://localhost:8000` and needs `adb reverse tcp:8000 tcp:8000`.
