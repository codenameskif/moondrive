export interface MergedLogItem {
  id: string;
  timestamp: number;
  origin: 'app' | 'android';
  badge: string;
  badgeTone: 'ok' | 'warn' | 'err';
  meta: string;
  message: string;
  stack?: string;
  count?: number;
}
