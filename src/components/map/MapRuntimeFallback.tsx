import { MapWidget } from '../widgets/MapWidget';
import { ExternalLink } from 'lucide-react';
import type { MapViewProps } from '../views/MapView';
import { launchExternalNavigator } from '../../utils/navigation';
import { t, useLang } from '../../utils/i18n';

/** Real saved route/track geometry, no WebGL or fictitious road basemap. */
export function MapRuntimeFallback({ gps, telemetry, quickMapApp, contentInset, isDark, mapColorMode, speedUnit, osmRoadInfo }: MapViewProps) {
  useLang();
  return (
    <section aria-label={t('Схема маршрута')} className="h-full w-full min-h-0 flex flex-col gap-2 overflow-y-auto p-2.5" style={{
      paddingLeft: (contentInset?.left ?? 0) + 10,
      paddingRight: (contentInset?.right ?? 0) + 10,
      paddingBottom: (contentInset?.bottom ?? 0) + 10,
    }}>
      <div className="flex-1 min-h-[160px]">
        <MapWidget size="compact" schematicOnly gps={gps} telemetrySpeedKmh={telemetry.speedKmh}
          speedUnit={speedUnit} osmRoadInfo={gps.available ? osmRoadInfo : undefined}
          isDark={mapColorMode && mapColorMode !== 'auto' ? mapColorMode === 'dark' : isDark} />
      </div>
      <div className="md-card shrink-0 flex flex-wrap items-center gap-2 p-3">
        <div role="status" className="flex-1 min-w-[160px] text-sm">
          <strong>{t('Схема маршрута')}</strong>
          <p className="opacity-70">{t('Векторная карта недоступна. Показаны только сохранённый маршрут и GPS-трек.')}</p>
        </div>
        <button type="button" className="min-h-[48px] px-4 rounded-xl bg-[var(--accent-color)] text-[var(--accent-contrast)] font-semibold flex items-center gap-2"
          onClick={() => launchExternalNavigator(quickMapApp, gps.available ? gps.latitude : null, gps.available ? gps.longitude : null)}>
          <ExternalLink size={18} aria-hidden="true" />{t('Внешний навигатор')}
        </button>
      </div>
    </section>
  );
}
