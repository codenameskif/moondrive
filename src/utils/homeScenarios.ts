import type { HomeLayoutPreset, WidgetId } from '../types/launcher';

export type HomeScenarioId = 'city' | 'highway' | 'parking';

export interface HomeScenarioDefinition {
  id: HomeScenarioId;
  label: string;
  preset: HomeLayoutPreset;
  widgets: [WidgetId, WidgetId, WidgetId];
}

export const HOME_SCENARIOS: readonly HomeScenarioDefinition[] = [
  {
    id: 'city',
    label: 'Город',
    preset: 'bottom-row',
    widgets: ['media', 'clock_weather', 'map'],
  },
  {
    id: 'highway',
    label: 'Трасса',
    preset: 'bottom-row',
    widgets: ['speed_trip', 'vehicle_health', 'map'],
  },
  {
    id: 'parking',
    label: 'Парковка',
    preset: 'bottom-row',
    widgets: ['parking', 'weather', 'apps'],
  },
] as const;

export function detectActiveHomeScenario(
  preset: HomeLayoutPreset,
  widgets: readonly WidgetId[],
): HomeScenarioId | null {
  for (const scenario of HOME_SCENARIOS) {
    if (scenario.preset !== preset) continue;
    if (widgets.length !== scenario.widgets.length) continue;
    const matches = scenario.widgets.every((id, idx) => widgets[idx] === id);
    if (matches) return scenario.id;
  }
  return null;
}
