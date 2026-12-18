// Copied from MediPro (mobile/src/reader.ts). Fix reading bugs in both places.
// Turns a stream of ML Kit text reads from the live camera into one MRZ.
//
// Every frame is tried on its own (strip candidates, then free-text
// candidates). When no single frame gives every line, the loose lines of the
// last few frames are pooled by shape and voted (combineLinePools).
//
// Check digits protect the numbers and dates but not the names, so a result is
// accepted only when its name field also appears, read identically, in two
// different frames.
import {
  LAYOUT,
  cleanLine,
  combineLinePools,
  extractCandidates,
  parseLines,
  stripCandidates,
  type MrzFormat,
  type MrzResult,
} from './mrz';

const KEEP_FRAMES = 6;
const FORMATS: MrzFormat[] = ['TD1', 'TD3', 'TD2'];

export type FrameState = 'searching' | 'found' | 'confirming';

function readFrame(lines: string[]): MrzResult | null {
  const candidates = [...stripCandidates(lines), ...extractCandidates(lines.join('\n'))];
  for (const c of candidates) {
    const r = parseLines(c.format, c.lines);
    if (r.valid) return r;
  }
  return null;
}

/** The name field as printed on the card, without trailing fillers. */
function nameField(r: MrzResult): string {
  const line = r.format === 'TD1' ? r.lines[2] : r.lines[0].slice(5);
  return line.replace(/<+$/, '');
}

/**
 * Text recognition often returns a long run of '<' several characters short,
 * which makes an otherwise perfect line too short to use. Where the line shows
 * that only fillers are missing, put them back. Check digits still cover the
 * numbers; a name must show both its separator and the fillers after it, so a
 * name cut off half-way is never completed. Not in MediPro's copy yet.
 */
export function restoreFillers(lines: string[]): string[] {
  const passport = lines.some((l) => l.length >= 40 && /\d{6}/.test(l));
  return lines.map((l) => {
    if (passport) return /^P[A-Z<][A-Z]+<<[A-Z][A-Z<]*<<$/.test(l) ? l.padEnd(44, '<') : l;
    if (l.length >= 30) return l;
    const names = /^[A-Z][A-Z<]*[A-Z]<<[A-Z][A-Z<]*<<$/.test(l);
    const document = /^[IACD][A-Z<][A-Z]{3}[A-Z0-9]{9}\d<<+$/.test(l);
    if (names || document) return l.padEnd(30, '<');
    const dates = /^(\d{7}[MF<]\d{7}[A-Z]{3})<+(\d)$/.exec(l);
    return dates ? dates[1].padEnd(29, '<') + dates[2] : l;
  });
}

export class MrzReader {
  private frames: string[][] = [];
  state: FrameState = 'searching';

  reset(): void {
    this.frames = [];
    this.state = 'searching';
  }

  /** Feeds one frame's text lines. Returns a confirmed MRZ, or null to keep reading. */
  push(rawLines: string[]): MrzResult | null {
    const lines = restoreFillers(rawLines.map(cleanLine)).filter((l) => l.length >= 20);
    this.frames = [...this.frames.slice(-(KEEP_FRAMES - 1)), lines];

    const looksLikeMrz = lines.some((l) => (l.match(/</g)?.length ?? 0) >= 4);
    let result = readFrame(lines);
    if (!result) {
      const texts = this.frames.map((f) => f.join('\n'));
      for (const format of FORMATS) {
        const pooled = combineLinePools(format, texts);
        if (pooled?.valid) {
          result = pooled;
          break;
        }
      }
    }
    if (!result) {
      this.state = looksLikeMrz || this.state !== 'searching' ? 'found' : 'searching';
      return null;
    }

    const names = nameField(result);
    const len = LAYOUT[result.format].len;
    const seenIn = this.frames.filter((f) => f.some((l) => l.length >= len - 3 && l.includes(names))).length;
    if (names.length >= 2 && seenIn >= 2) return result;
    this.state = 'confirming';
    return null;
  }
}
