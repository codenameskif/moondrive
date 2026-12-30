import type { ObdDtcGroups } from '../types/launcher';

/** Legacy bridges may omit verification; explicit failed reads are never a clean bill of health. */
export function isDtcReadIncomplete(dtc: ObdDtcGroups | null | undefined): boolean {
  const v = dtc?.verified;
  return Boolean(v && !(v.st && v.pe && v.pm));
}
