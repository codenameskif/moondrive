import React from 'react';
import {
  Car,
  Circle,
  Grid,
  Home,
  Minus,
  Music2,
  Pause,
  Phone,
  Play,
  Plus,
  Settings,
  Thermometer,
  Wifi,
} from 'lucide-react';
import { DOCK_CATALOG } from '../data/defaults';
import type { ActiveScreen, DockItemId, MediaTrack } from '../types/launcher';

interface BottomDockProps {
  activeScreen: ActiveScreen;
  dockApps: DockItemId[];
  volume: number;
  isPlaying: boolean;
  currentTrack: MediaTrack;
  onNavigate: (screen: ActiveScreen) => void;
  onBackHome: () => void;
  onVolumeDelta: (delta: number) => void;
  onTogglePlay: () => void;
  onOpenControlCenter: () => void;
}

function renderDockIcon(id: DockItemId) {
  switch (id) {
    case 'home':
      return <Home className="w-5 h-5" />;
    case 'media':
      return <Music2 className="w-5 h-5" />;
    case 'vehicle':
      return <Car className="w-5 h-5" />;
    case 'phone':
      return <Phone className="w-5 h-5" />;
    case 'apps':
      return <Grid className="w-5 h-5" />;
    case 'settings':
      return <Settings className="w-5 h-5" />;
    case 'climate':
      return <Thermometer className="w-5 h-5" />;
    case 'connectivity':
      return <Wifi className="w-5 h-5" />;
  }
}

export const BottomDock: React.FC<BottomDockProps> = ({
  activeScreen,
  dockApps,
  volume,
  isPlaying,
  currentTrack,
  onNavigate,
  onBackHome,
  onVolumeDelta,
  onTogglePlay,
  onOpenControlCenter,
}) => {
  const handleDockPress = (id: DockItemId) => {
    if (id === 'climate') {
      onNavigate('vehicle');
    } else if (id === 'connectivity') {
      onOpenControlCenter();
    } else {
      onNavigate(id);
    }
  };

  const isDockItemActive = (id: DockItemId) => {
    if (id === 'climate') return activeScreen === 'vehicle';
    if (id === 'connectivity') return false;
    return activeScreen === id;
  };

  const visibleDockApps = dockApps.filter((item) => item !== 'home').slice(0, 6);

  return (
    <footer className="h-13 shrink-0 px-2 sm:px-3 flex items-center justify-between gap-2 bg-white/95 dark:bg-[#141417]/95 border-t border-zinc-200 dark:border-zinc-800 select-none z-20">
      {/* Left: Home (Circle) + Volume Touch Controls */}
      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={onBackHome}
          title="Домой"
          aria-label="Домой"
          className={`min-w-[44px] min-h-[42px] rounded-xl flex items-center justify-center car-transition cursor-pointer ${
            activeScreen === 'home'
              ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-900'
              : 'text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800'
          }`}
        >
          <Circle className="w-5 h-5" />
        </button>

        <span
          aria-hidden="true"
          className="hidden sm:block h-6 w-px bg-zinc-200 dark:bg-zinc-800 shrink-0"
        />

        <div className="hidden sm:flex items-center">
          <button
            type="button"
            onClick={() => onVolumeDelta(-5)}
            aria-label="Уменьшить громкость"
            className="min-w-[38px] min-h-[40px] rounded-lg flex items-center justify-center text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 car-transition cursor-pointer"
          >
            <Minus className="w-4 h-4" />
          </button>
          <span className="font-mono-tabular text-xs font-semibold w-8 text-center text-zinc-800 dark:text-zinc-200">
            {volume}
          </span>
          <button
            type="button"
            onClick={() => onVolumeDelta(5)}
            aria-label="Увеличить громкость"
            className="min-w-[38px] min-h-[40px] rounded-lg flex items-center justify-center text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 car-transition cursor-pointer"
          >
            <Plus className="w-4 h-4" />
          </button>
        </div>
      </div>

      <span
        aria-hidden="true"
        className="hidden md:block h-6 w-px bg-zinc-200 dark:bg-zinc-800 shrink-0"
      />

      {/* Center: Persistent Mini Media Bar (no background/border, separated by dividers) */}
      <div className="flex items-center gap-2 min-w-0 max-w-[260px] md:max-w-[300px] px-1">
        <button
          type="button"
          onClick={() => onNavigate('media')}
          className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer min-h-[38px]"
        >
          <span
            className="w-8 h-8 rounded-lg shrink-0 flex items-center justify-center text-white text-xs font-bold"
            style={{ backgroundColor: currentTrack.coverTint }}
          >
            <Music2 className="w-4 h-4" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-xs font-semibold text-zinc-900 dark:text-zinc-100 truncate">
              {currentTrack.title}
            </span>
            <span className="block text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
              {currentTrack.artist}
            </span>
          </span>
        </button>

        <button
          type="button"
          onClick={onTogglePlay}
          aria-label={isPlaying ? 'Пауза' : 'Воспроизвести'}
          className="min-w-[40px] min-h-[40px] rounded-lg flex items-center justify-center text-zinc-900 dark:text-white hover:bg-zinc-100 dark:hover:bg-zinc-800 car-transition cursor-pointer shrink-0"
        >
          {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
        </button>
      </div>

      <span
        aria-hidden="true"
        className="hidden md:block h-6 w-px bg-zinc-200 dark:bg-zinc-800 shrink-0"
      />

      {/* Right: Primary Navigation Dock (without duplicate Home icon and without red dot) */}
      <nav aria-label="Нижняя панель лаунчера" className="flex items-center gap-1 sm:gap-1.5 shrink-0">
        {visibleDockApps.map((item) => {
          const active = isDockItemActive(item);
          return (
            <button
              key={item}
              type="button"
              onClick={() => handleDockPress(item)}
              title={DOCK_CATALOG[item].label}
              aria-label={DOCK_CATALOG[item].label}
              className={`min-w-[44px] sm:min-w-[50px] min-h-[42px] px-2 rounded-xl flex items-center justify-center car-transition cursor-pointer whitespace-nowrap shrink-0 ${
                active
                  ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-900'
                  : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800'
              }`}
            >
              {renderDockIcon(item)}
            </button>
          );
        })}
      </nav>
    </footer>
  );
};
