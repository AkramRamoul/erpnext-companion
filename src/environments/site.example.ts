/**
 * Settings specific to one ERPNext site.
 *
 * `npm install` copies this file to `site.ts`, which git ignores. Put your real
 * values in `site.ts`.
 */
export const site = {
  /** Python module in your custom ERPNext app that handles ID scans. */
  idScanModule: 'custom_app.id_scan',
  /** Company abbreviations ERPNext adds to names ("Pharmacy - DC"); hidden in category labels. */
  companySuffixes: ['DC'],
};
