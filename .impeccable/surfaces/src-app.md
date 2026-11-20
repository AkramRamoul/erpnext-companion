---
version: 1
slug: "src-app"
primary_target: "src/app"
related_targets: []
---

# Surface: ERPNext Companion app (all screens)

Mode: Operate. Android phones (Ionic + Capacitor). Redesign replacing the default Ionic look; nothing structural is sacred.

Audience and job: Demo Clinic staff on Android phones. Top task: look up an item's stock (do we have it, where, how much). Then: find and create patient sales orders, look up patients, check the day's numbers. Must not feel playful.

Constraints: real ERPNext v13 data (long uppercase French item names, DZD, patients as customers, two companies, slow lists). Writes to ERPNext stay explicit and confirmed. Material 3 structure: bottom navigation bar, top app bar, one FAB for one primary action, snackbars, dialogs only for decisions. Light and dark themes both first-class; System/Light/Dark setting stays.

Chosen direction: Medicine Box (user picked; Impeccable's pick card).

## Direction contract

THESIS: The app is set like the medicine cartons staff handle all day: white board, one saturated band that names what a thing is, and the number that matters printed big. It refuses the category default of a tinted Material list with small stock chips and a blue dashboard of cards.

OWN-WORLD: Coated white board (#FFFFFF) and carbon ink (#15181C) with 1.5px ink rules; colour lives only in flat printed bands: pharmacy green, lab blue, process orange, PMA magenta, plus teal and violet, one band per category or order state. Hanken Grotesk in two voices: 900 for counts and titles, 400–700 for facts. Square-ish 3px corners. Dark theme is the same carton printed on dark board. State by form as well as colour: low stock is a three-dot embossed mark, out is a red count with a struck label, inactive prints greyscale.

STORY: Staff open the app on Stock, type or scan, and read the on-hand count before anything else; tap through to a carton face that says where it is (warehouse bars whose length is the exact quantity) and what it costs, then add it to an order. Orders, Patients and Today use the same carton grammar for status, totals and the day's sales.

FIRST VIEWPORT: Stock tab. Top: page title "Stock" in 900 weight with the company beneath, a full-width search box drawn as a 2px ink-ruled field with a Scan action inside it. Below: a horizontal row of category filter chips (ink-outlined, selected filled ink, each with its band swatch). Then the list: each item a carton row, 6px category band across its top, uppercase name (2 lines max) and category · warehouse line on the left, on-hand count at 28px/900 tabular with unit on the right, low/out marks by form. Material bottom navigation bar: Stock, Orders, Patients, Today; active destination's indicator filled in that destination's band colour.

FORM: Medicine Box, position 1 on my ordered list (Impeccable's pick, chosen over the assigned Specimen Label). Signature move: the carton band, every screen, row and detail face carries exactly one band naming its category or state, and item detail is a carton face with the count as its largest type. Raises kept from declined challengers: exact-length warehouse bars (Labanotation), extent proportional (Acetate manual), state by form (Emission rail), inactive greyscale (Character catalog), answer at poster size (Metro). seed:1a5e17ded1ad93fd

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
