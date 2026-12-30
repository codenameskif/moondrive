import type { InterfaceTheme } from '../types/launcher';

/** A visual skin is independent of the day/night schedule and the home layout. */
export function normalizeInterfaceTheme(value: unknown): InterfaceTheme {
  return value === 'signature' || value === 'obsidian' ? value : 'vision';
}
