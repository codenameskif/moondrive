import { useAdaptive } from '../../contexts/AdaptiveContext';
import { Navigation } from 'lucide-react';
import type { MapViewProps } from '../views/MapView';
import { launchExternalNavigator } from '../../utils/navigation';
import { t, useLang } from '../../utils/i18n';

export function MapRuntimeFallback({ gps, quickMapApp, contentInset }: MapViewProps) {
  useLang();
  const adaptive=useAdaptive();
  return (
    <div className="h-full flex items-center justify-center p-4" style={{
      paddingLeft: (contentInset?.left ?? 0) + 16,
      paddingRight: (contentInset?.right ?? 0) + 16,
      paddingBottom: (contentInset?.bottom ?? 0) + 16,
    }}>
      <section role="status" className="md-card max-w-lg w-full p-6 flex flex-col items-center text-center gap-4">
        <Navigation className="w-10 h-10 text-[var(--accent-color)]" aria-hidden="true" />
        <h2 className="text-xl font-bold">{t('Встроенная карта недоступна')}</h2>
        <p className="text-sm text-zinc-600 dark:text-zinc-300">
          {adaptive?.effective==='lite'?t('В Lite используется облегчённая карта на главном экране. Откройте внешний навигатор для маршрутов.'):t('Обновите Android System WebView или используйте внешний навигатор')}
        </p>
        <button type="button" className="min-h-[52px] px-6 rounded-xl bg-[var(--accent-color)] text-[var(--accent-contrast)] font-semibold"
          onClick={() => launchExternalNavigator(quickMapApp, gps.available ? gps.latitude : null, gps.available ? gps.longitude : null)}>
          {t('Внешний навигатор')}
        </button>
      </section>
    </div>
  );
}
