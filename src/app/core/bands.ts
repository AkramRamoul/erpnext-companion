import { site } from '../../environments/site';

import type { SalesOrderStatus } from './erpnext.service';

/**
 * The printed band: one colour that names what a thing is.
 * Values are CSS custom properties from theme/variables.scss, so they follow
 * the light/dark theme.
 */
export type Band = 'green' | 'blue' | 'orange' | 'magenta' | 'teal' | 'violet' | 'grey' | 'ink';

export function bandVar(band: Band): string {
  return band === 'ink' ? 'var(--ink)' : `var(--band-${band})`;
}

const FALLBACK: Band[] = ['teal', 'violet', 'orange', 'blue', 'magenta', 'green'];

/** Uppercase, no accents: "Matériel médical" -> "MATERIEL MEDICAL". */
function norm(s: string): string {
  return s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toUpperCase();
}

/**
 * Band for an Item Group. The clinic's real groups map to fixed bands so
 * medicines are always green, lab reagents always blue, and so on; anything
 * else gets a stable colour from its name.
 */
export function categoryBand(group: string | null | undefined): Band {
  const g = norm(group ?? '');
  if (!g) return 'grey';
  if (/MEDICAMENT|PHARMACIE|STUPEFIANT/.test(g)) return 'green';
  if (/REACTIF|LABO|BIOCHIMIE|HEMATO|IMMUNO|MICROBIO|CYTO|TOXICO|SEROLOG/.test(g)) return 'blue';
  if (/PMA|FERTIL/.test(g)) return 'magenta';
  if (/MATERIEL|CONSOMMABLE|INSTRUMENT|LINGERIE|ENTRETIEN|MOYEN/.test(g)) return 'orange';
  if (/RADIO|IMAGERIE/.test(g)) return 'violet';
  if (/SERVICE|INTERVENTION|LIT|CONSULT|ACTE/.test(g)) return 'teal';
  let h = 0;
  for (const ch of g) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return FALLBACK[h % FALLBACK.length];
}

const COMPANY_SUFFIX = site.companySuffixes.length
  ? new RegExp(`\\s*-\\s*(${site.companySuffixes.join('|')})$`, 'i')
  : /$^/;

/** Short, title-cased label for a group, for chips and band text. */
export function categoryLabel(group: string | null | undefined): string {
  const g = (group ?? '').replace(COMPANY_SUFFIX, '').trim();
  return g ? g.charAt(0).toUpperCase() + g.slice(1).toLowerCase() : 'Uncategorised';
}

/** Band and form for a Sales Order status. Form carries the meaning with the colour. */
export function statusBand(status: SalesOrderStatus): { band: Band; form: 'solid' | 'hollow' | 'struck' } {
  switch (status) {
    case 'Draft':
      return { band: 'ink', form: 'hollow' };
    case 'To Deliver and Bill':
    case 'To Deliver':
      return { band: 'orange', form: 'solid' };
    case 'To Bill':
      return { band: 'blue', form: 'solid' };
    case 'Completed':
      return { band: 'green', form: 'solid' };
    case 'On Hold':
      return { band: 'magenta', form: 'solid' };
    case 'Cancelled':
    case 'Closed':
      return { band: 'grey', form: 'struck' };
    default:
      return { band: 'ink', form: 'hollow' };
  }
}

/** Short status text for tight spaces; the full status shows on the detail face. */
export function statusShort(status: SalesOrderStatus): string {
  switch (status) {
    case 'To Deliver and Bill':
      return 'Deliver & bill';
    case 'To Deliver':
      return 'To deliver';
    case 'To Bill':
      return 'To bill';
    default:
      return status;
  }
}
