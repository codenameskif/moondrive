import React, { useId } from 'react';

interface SolidIconProps {
  className?: string;
}

/** Solid map pin with a crisp transparent inner hole (evenodd). */
export const MapPinSolid: React.FC<SolidIconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
    <path
      fillRule="evenodd"
      clipRule="evenodd"
      d="M12 2a7 7 0 0 0-7 7c0 4.82 5.7 10.65 6.37 11.31a.9.9 0 0 0 1.26 0C13.3 19.65 19 13.82 19 9a7 7 0 0 0-7-7Zm0 9.6a2.6 2.6 0 1 1 0-5.2 2.6 2.6 0 0 1 0 5.2Z"
    />
  </svg>
);

/** Solid home silhouette matching the launcher dock icon style. */
export const HomeSolid: React.FC<SolidIconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
    <path d="M12.68 3.24a1 1 0 0 0-1.36 0l-8 7.4A1 1 0 0 0 4 12.38h1.5V19.5a1.5 1.5 0 0 0 1.5 1.5h3v-5a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1v5h3a1.5 1.5 0 0 0 1.5-1.5v-7.12H20a1 1 0 0 0 .68-1.74l-8-7.4Z" />
  </svg>
);

/** Solid briefcase silhouette with crisp handle cutout. */
export const BriefcaseSolid: React.FC<SolidIconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
    <path
      fillRule="evenodd"
      clipRule="evenodd"
      d="M9 3.75A2.25 2.25 0 0 0 6.75 6v1.25H4.5A2.5 2.5 0 0 0 2 9.75v8A2.5 2.5 0 0 0 4.5 20.25h15a2.5 2.5 0 0 0 2.5-2.5v-8a2.5 2.5 0 0 0-2.5-2.5h-2.25V6A2.25 2.25 0 0 0 15 3.75H9Zm6 3.5V6a.75.75 0 0 0-.75-.75h-4.5A.75.75 0 0 0 9 6v1.25h6Z"
    />
  </svg>
);

/** Solid fuel pump with transparent display window and crisp nozzle hose. */
export const FuelSolid: React.FC<SolidIconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
    <path
      fillRule="evenodd"
      clipRule="evenodd"
      d="M5 3a2 2 0 0 0-2 2v15H2.5a.9.9 0 1 0 0 1.8h12a.9.9 0 1 0 0-1.8H14v-6h1a1 1 0 0 1 1 1v2.25a2.75 2.75 0 1 0 5.5 0V9.5c0-.66-.26-1.3-.73-1.77L17.9 4.86a.9.9 0 1 0-1.27 1.27l1.82 1.82a1.75 1.75 0 0 0-.2 2.25c.3.42.78.67 1.3.67h.15v6.38a.95.95 0 1 1-1.9 0V15a2.8 2.8 0 0 0-2.8-2.8H14V5a2 2 0 0 0-2-2H5Zm0 2h7v4H5V5Z"
    />
  </svg>
);

/** Solid rain cloud with crisp rounded raindrop strokes. */
export const CloudRainSolid: React.FC<SolidIconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path
      d="M6.5 14.5h11a3.75 3.75 0 0 0 .54-7.46 5.25 5.25 0 0 0-10.17-.92A4.25 4.25 0 0 0 6.5 14.5Z"
      fill="currentColor"
    />
    <path
      d="M8.5 17.2v3M12 18.2v3M15.5 17.2v3"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
    />
  </svg>
);

/** Solid music note matching the dock media icon. */
export const MusicNoteSolid: React.FC<SolidIconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
    <path d="M12 3v10.55a4 4 0 1 0 2 3.45V7h4V3h-6Z" />
  </svg>
);

/** Solid palette with transparent paint wells. */
export const PaletteSolid: React.FC<SolidIconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
    <path
      fillRule="evenodd"
      clipRule="evenodd"
      d="M12 2.25c-5.38 0-9.75 4.03-9.75 9 0 4.97 4.37 9 9.75 9 .95 0 1.75-.74 1.75-1.66 0-.42-.16-.8-.42-1.1-.26-.28-.41-.65-.41-1.05 0-.89.73-1.6 1.63-1.6h1.96c2.89 0 5.24-2.19 5.24-4.9 0-4.25-4.37-7.69-9.75-7.69ZM7.25 11.5a1.35 1.35 0 1 0 0-2.7 1.35 1.35 0 0 0 0 2.7Zm3.2-3.4a1.35 1.35 0 1 0 0-2.7 1.35 1.35 0 0 0 0 2.7Zm4.3.2a1.35 1.35 0 1 0 0-2.7 1.35 1.35 0 0 0 0 2.7Zm3 3.2a1.35 1.35 0 1 0 0-2.7 1.35 1.35 0 0 0 0 2.7Z"
    />
  </svg>
);

/** Solid screen frame highlighting a filled top status bar. */
export const PanelTopSolid: React.FC<SolidIconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
    <path
      fillRule="evenodd"
      clipRule="evenodd"
      d="M4.5 3.5A2.5 2.5 0 0 0 2 6v12a2.5 2.5 0 0 0 2.5 2.5h15A2.5 2.5 0 0 0 22 18V6a2.5 2.5 0 0 0-2.5-2.5h-15Zm-.25 6.25h15.5V18a.25.25 0 0 1-.25.25h-15a.25.25 0 0 1-.25-.25V9.75Z"
    />
  </svg>
);

/** Solid sun and cloud silhouette. */
export const CloudSunSolid: React.FC<SolidIconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
    <path d="M15.6 3.5a.9.9 0 0 1 .9.9v1.1a.9.9 0 1 1-1.8 0V4.4a.9.9 0 0 1 .9-.9Zm4.9 2.03a.9.9 0 0 1 0 1.27l-.78.78a.9.9 0 1 1-1.27-1.27l.78-.78a.9.9 0 0 1 1.27 0ZM22 10.9a.9.9 0 0 1-.9.9h-1.1a.9.9 0 1 1 0-1.8h1.1a.9.9 0 0 1 .9.9ZM11.88 8.37a3.9 3.9 0 0 1 6.84 3.59 4.55 4.55 0 0 0-2.92-1.06 4.6 4.6 0 0 0-3.92-2.53Z" />
    <path d="M6.4 19.5h10.2a3.4 3.4 0 0 0 .38-6.78 4.85 4.85 0 0 0-9.36-1.02A3.95 3.95 0 0 0 6.4 19.5Z" />
  </svg>
);

/** Solid open hand silhouette for touch gestures. */
export const HandSolid: React.FC<SolidIconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
    <path d="M10.5 2.75a1.25 1.25 0 0 1 2.5 0V10h.75V4.25a1.25 1.25 0 0 1 2.5 0V10h.75V6.75a1.25 1.25 0 0 1 2.5 0V14a7 7 0 0 1-7 7h-1.1a7 7 0 0 1-5.4-2.54l-2.67-3.2a1.35 1.35 0 0 1 2.02-1.78L7 14.95V5.25a1.25 1.25 0 0 1 2.5 0V10h1V2.75Z" />
  </svg>
);

/** Solid lightning bolt for automation scenarios. */
export const ZapSolid: React.FC<SolidIconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
    <path d="M13.68 2.24a.9.9 0 0 1 .76.98l-.7 5.78h5.36a.9.9 0 0 1 .72 1.44l-8.4 11.2a.9.9 0 0 1-1.61-.66l.7-5.98H4.9a.9.9 0 0 1-.73-1.42l8.1-11a.9.9 0 0 1 1.41-.34Z" />
  </svg>
);

/** Solid front-view car silhouette with cutout windshield and headlights. */
export const CarSolid: React.FC<SolidIconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
    <path
      fillRule="evenodd"
      clipRule="evenodd"
      d="M7.15 4.25A2.75 2.75 0 0 0 4.6 5.98L3.1 9.75A3 3 0 0 0 2 12.08v5.17c0 .69.56 1.25 1.25 1.25h.5v1a1.5 1.5 0 0 0 3 0v-1h10.5v1a1.5 1.5 0 0 0 3 0v-1h.5c.69 0 1.25-.56 1.25-1.25v-5.17a3 3 0 0 0-1.1-2.33l-1.5-3.77a2.75 2.75 0 0 0-2.55-1.73H7.15Zm-.85 2.47A1 1 0 0 1 7.23 6h9.54a1 1 0 0 1 .93.63l1.2 3.12H5.1l1.2-3.03ZM6.75 15a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3Zm10.5 0a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3Z"
    />
  </svg>
);

/** Solid settings sliders icon. */
export const SlidersSolid: React.FC<SolidIconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
    <path d="M3 6.25a1 1 0 0 1 1-1h4.18a3 3 0 0 1 5.64 0H20a1 1 0 1 1 0 2h-6.18a3 3 0 0 1-5.64 0H4a1 1 0 0 1-1-1Zm0 5.75a1 1 0 0 1 1-1h10.18a3 3 0 0 1 5.64 0H20a1 1 0 1 1 0 2h-.18a3 3 0 0 1-5.64 0H4a1 1 0 0 1-1-1Zm0 5.75a1 1 0 0 1 1-1h1.18a3 3 0 0 1 5.64 0H20a1 1 0 1 1 0 2h-9.18a3 3 0 0 1-5.64 0H4a1 1 0 0 1-1-1Z" />
  </svg>
);

/** Solid Wi-Fi signal icon with bold arcs and dot. */
export const WifiSolid: React.FC<SolidIconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
    <path d="M12 4.5C7.9 4.5 4.2 6.13 1.48 8.78a1.1 1.1 0 1 0 1.54 1.57A12.95 12.95 0 0 1 12 6.7c3.52 0 6.71 1.4 9.05 3.66a1.1 1.1 0 1 0 1.52-1.58A15.14 15.14 0 0 0 12 4.5Zm0 4.8a10.4 10.4 0 0 0-7.2 2.89 1.1 1.1 0 1 0 1.53 1.58A8.2 8.2 0 0 1 12 11.5c2.22 0 4.23.88 5.7 2.31a1.1 1.1 0 1 0 1.52-1.58A10.35 10.35 0 0 0 12 9.3Zm0 4.8a5.65 5.65 0 0 0-3.85 1.51 1.1 1.1 0 1 0 1.5 1.6A3.46 3.46 0 0 1 12 16.3c.91 0 1.74.35 2.36.93a1.1 1.1 0 0 0 1.5-1.6A5.64 5.64 0 0 0 12 14.1Zm0 4.1a1.85 1.85 0 1 0 0 3.7 1.85 1.85 0 0 0 0-3.7Z" />
  </svg>
);

/** Solid archive box icon for backup and restore. */
export const ArchiveSolid: React.FC<SolidIconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
    <path d="M4 3.5A1.5 1.5 0 0 0 2.5 5v2A1.5 1.5 0 0 0 4 8.5h16A1.5 1.5 0 0 0 21.5 7V5A1.5 1.5 0 0 0 20 3.5H4Z" />
    <path
      fillRule="evenodd"
      clipRule="evenodd"
      d="M4 10h16v8.5a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V10Zm5.5 3a.9.9 0 0 0 0 1.8h5a.9.9 0 1 0 0-1.8h-5Z"
    />
  </svg>
);

/** Solid processor chip icon for system and APK updates. */
export const CpuSolid: React.FC<SolidIconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
    <path
      fillRule="evenodd"
      clipRule="evenodd"
      d="M9 2.5a.9.9 0 0 1 .9.9V5h1.2V3.4a.9.9 0 0 1 1.8 0V5h1.2V3.4a.9.9 0 0 1 1.8 0V5h.1A3 3 0 0 1 19 8v.1h1.6a.9.9 0 1 1 0 1.8H19v1.2h1.6a.9.9 0 1 1 0 1.8H19v1.2h1.6a.9.9 0 1 1 0 1.8H19v.1a3 3 0 0 1-3 3h-.1v1.6a.9.9 0 1 1-1.8 0V19h-1.2v1.6a.9.9 0 1 1-1.8 0V19H9.9v1.6a.9.9 0 1 1-1.8 0V19H8a3 3 0 0 1-3-3v-.1H3.4a.9.9 0 1 1 0-1.8H5v-1.2H3.4a.9.9 0 1 1 0-1.8H5V9.9H3.4a.9.9 0 1 1 0-1.8H5V8a3 3 0 0 1 3-3h.1V3.4a.9.9 0 0 1 .9-.9Zm.5 6.5a.5.5 0 0 0-.5.5v5a.5.5 0 0 0 .5.5h5a.5.5 0 0 0 .5-.5v-5a.5.5 0 0 0-.5-.5h-5Z"
    />
  </svg>
);

/** Solid info badge icon with crisp inner cutout. */
export const InfoSolid: React.FC<SolidIconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
    <path
      fillRule="evenodd"
      clipRule="evenodd"
      d="M12 2.25a9.75 9.75 0 1 0 0 19.5 9.75 9.75 0 0 0 0-19.5Zm0 4.5a1.15 1.15 0 1 0 0 2.3 1.15 1.15 0 0 0 0-2.3Zm-1 4.25a1 1 0 0 1 2 0v5.25a1 1 0 1 1-2 0V11Z"
    />
  </svg>
);

/** Solid sun silhouette for day theme triggers. */
export const SunSolid: React.FC<SolidIconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
    <circle cx="12" cy="12" r="4.6" />
    <path d="M12 1.9a1 1 0 0 1 1 1v1.45a1 1 0 1 1-2 0V2.9a1 1 0 0 1 1-1Zm0 17.75a1 1 0 0 1 1 1v1.45a1 1 0 1 1-2 0v-1.45a1 1 0 0 1 1-1ZM1.9 12a1 1 0 0 1 1-1h1.45a1 1 0 1 1 0 2H2.9a1 1 0 0 1-1-1Zm17.75 0a1 1 0 0 1 1-1h1.45a1 1 0 1 1 0 2h-1.45a1 1 0 0 1-1-1ZM4.86 4.86a1 1 0 0 1 1.41 0l1.03 1.03a1 1 0 1 1-1.42 1.41L4.86 6.27a1 1 0 0 1 0-1.41Zm12.84 12.84a1 1 0 0 1 1.42 0l1.02 1.03a1 1 0 0 1-1.41 1.41l-1.03-1.02a1 1 0 0 1 0-1.42ZM19.14 4.86a1 1 0 0 1 0 1.41l-1.02 1.03a1 1 0 1 1-1.42-1.41l1.03-1.03a1 1 0 0 1 1.41 0ZM6.3 17.7a1 1 0 0 1 0 1.42l-1.03 1.02a1 1 0 1 1-1.41-1.41l1.02-1.03a1 1 0 0 1 1.42 0Z" />
  </svg>
);

/** Solid crescent moon silhouette for night theme triggers. */
export const MoonSolid: React.FC<SolidIconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
    <path d="M12.2 2.5a.9.9 0 0 1 .93 1.15A7.25 7.25 0 0 0 20.35 12.9a.9.9 0 0 1 1.12 1.12A9.75 9.75 0 1 1 11.15 2.54c.36-.05.7-.05 1.05-.04Z" />
  </svg>
);

/** Solid gear silhouette for settings actions. */
export const SettingsSolid: React.FC<SolidIconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
    <path
      fillRule="evenodd"
      clipRule="evenodd"
      d="M19.14 12.94c.04-.31.06-.63.06-.94s-.02-.63-.06-.94l2.03-1.58a.49.49 0 0 0 .12-.61l-1.92-3.32a.49.49 0 0 0-.59-.22l-2.39.96a7.02 7.02 0 0 0-1.62-.94l-.36-2.54a.484.484 0 0 0-.48-.41h-3.84c-.24 0-.43.17-.47.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96a.49.49 0 0 0-.59.22L2.74 8.87c-.12.21-.08.47.12.61l2.03 1.58c-.04.31-.06.63-.06.94s.02.63.06.94l-2.03 1.58a.49.49 0 0 0-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32c.12-.22.07-.47-.12-.61l-2.01-1.58ZM12 15.6a3.6 3.6 0 1 1 0-7.2 3.6 3.6 0 0 1 0 7.2Z"
    />
  </svg>
);

/** Solid speaker silhouette for volume controls. */
export const VolumeSolid: React.FC<SolidIconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
    <path d="M3 9v6h4l5 5V4L7 9H3Zm13.5 3A4.5 4.5 0 0 0 14 7.97v8.05c1.48-.73 2.5-2.25 2.5-4.02ZM14 3.23v2.06c2.89.86 5 3.54 5 6.71s-2.11 5.85-5 6.71v2.06c4.01-.91 7-4.49 7-8.77s-2.99-7.86-7-8.77Z" />
  </svg>
);

/** Solid lightbulb silhouette for headlight triggers. */
export const LightbulbSolid: React.FC<SolidIconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
    <path d="M12 2.25A6.75 6.75 0 0 0 7.7 14.2c.68.58 1.15 1.38 1.24 2.27l.06.53h6l.06-.53c.09-.89.56-1.69 1.24-2.27A6.75 6.75 0 0 0 12 2.25ZM9 18.75a.9.9 0 0 1 .9-.9h4.2a.9.9 0 1 1 0 1.8H9.9a.9.9 0 0 1-.9-.9Zm1.35 2.65a.9.9 0 0 1 .9-.9h1.5a.9.9 0 1 1 0 1.8h-1.5a.9.9 0 0 1-.9-.9Z" />
  </svg>
);

/** Solid droplet icon for oil/fluid indicators. */
export const DropletSolid: React.FC<SolidIconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
    <path d="M12.7 2.64a.95.95 0 0 0-1.4 0C9.3 4.86 5.25 9.85 5.25 14a6.75 6.75 0 1 0 13.5 0c0-4.15-4.05-9.14-6.05-11.36Z" />
  </svg>
);

/** Solid flame icon for fuel consumption. */
export const FlameSolid: React.FC<SolidIconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
    <path d="M12.56 2.15a.8.8 0 0 1 .91.47c.86 2.02 2.38 3.63 3.74 5.13 1.4 1.54 2.54 3.24 2.54 5.75a7.75 7.75 0 1 1-15.5 0c0-2.6 1.24-4.7 2.93-6.17a.8.8 0 0 1 1.33.62c-.04.92.22 1.66.62 2.13.06-2.8 1.15-5.65 3.1-7.68a.8.8 0 0 1 .33-.25Z" />
  </svg>
);

/** Solid wrench silhouette for maintenance icons. */
export const WrenchSolid: React.FC<SolidIconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
    <path d="M15.4 2.5a6.1 6.1 0 0 0-5.73 8.18l-6.1 6.1a2.15 2.15 0 1 0 3.04 3.04l6.1-6.1A6.1 6.1 0 0 0 21.1 6.53a.75.75 0 0 0-1.25-.29l-2.75 2.75-2.09-.42-.42-2.09 2.75-2.75a.75.75 0 0 0-.29-1.25A6.1 6.1 0 0 0 15.4 2.5Z" />
  </svg>
);

/** Solid radio broadcast icon. */
export const RadioSolid: React.FC<SolidIconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
    <circle cx="12" cy="12" r="2.6" />
    <path d="M7.76 7.76a6 6 0 0 0 0 8.48l1.42-1.42a4 4 0 0 1 0-5.64L7.76 7.76Zm8.48 0-1.42 1.42a4 4 0 0 1 0 5.64l1.42 1.42a6 6 0 0 0 0-8.48Zm-11.31-2.83a10 10 0 0 0 0 14.14l1.41-1.41a8 8 0 0 1 0-11.32L4.93 4.93Zm14.14 0-1.41 1.41a8 8 0 0 1 0 11.32l1.41 1.41a10 10 0 0 0 0-14.14Z" />
  </svg>
);

/** Solid gauge icon for speed and RPM indicators. */
export const GaugeSolid: React.FC<SolidIconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
    <path
      fillRule="evenodd"
      clipRule="evenodd"
      d="M12 2.75a9.25 9.25 0 1 0 0 18.5 9.25 9.25 0 0 0 0-18.5Zm4.2 6.05a1 1 0 0 1 0 1.41l-2.54 2.55a2.1 2.1 0 1 1-1.42-1.42l2.55-2.54a1 1 0 0 1 1.41 0ZM7 13a1 1 0 1 0 0-2 1 1 0 0 0 0 2Zm10-2a1 1 0 1 1 0 2 1 1 0 0 1 0-2Zm-5-4a1 1 0 1 0 0-2 1 1 0 0 0 0 2Z"
    />
  </svg>
);

/** Solid Bluetooth glyph. */
export const BluetoothSolid: React.FC<SolidIconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
    <path d="M11.6 2.12a1 1 0 0 1 1.07.17l5 4.4a1 1 0 0 1 .02 1.48L13.5 12l4.2 3.83a1 1 0 0 1-.03 1.48l-5 4.4A1 1 0 0 1 11 21v-6.77l-3.32 3.03a1 1 0 1 1-1.36-1.48L10.48 12 6.32 8.22a1 1 0 0 1 1.36-1.48L11 9.77V3a1 1 0 0 1 .6-.88Zm1.4 3.08v4.52l2.48-2.26L13 5.2Zm0 9.08v4.52l2.48-2.26L13 14.28Z" />
  </svg>
);

/** Solid magnifying glass with crisp inner lens cutout. */
export const SearchSolid: React.FC<SolidIconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
    <path
      fillRule="evenodd"
      clipRule="evenodd"
      d="M10.75 3a7.75 7.75 0 1 0 4.65 13.96l3.92 3.92a1.25 1.25 0 0 0 1.77-1.77l-3.92-3.92A7.75 7.75 0 0 0 10.75 3Zm-5.15 7.75a5.15 5.15 0 1 1 10.3 0 5.15 5.15 0 0 1-10.3 0Z"
    />
  </svg>
);

/** Solid 2x2 grid icon matching the launcher dock apps button. */
export const LayoutGridSolid: React.FC<SolidIconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
    <rect x="3" y="3" width="8" height="8" rx="2.4" />
    <rect x="13" y="3" width="8" height="8" rx="2.4" />
    <rect x="3" y="13" width="8" height="8" rx="2.4" />
    <rect x="13" y="13" width="8" height="8" rx="2.4" />
  </svg>
);

/** Solid pushpin icon for pinned filters and items. */
export const PinSolid: React.FC<SolidIconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
    <path d="M15.7 3.25a1 1 0 0 1 .7.3l4.05 4.05a1 1 0 0 1-.27 1.6l-2.34 1.07-2.64 2.64.52 3.55a1 1 0 0 1-1.7.85l-3.03-3.03-5.13 5.13a1 1 0 0 1-1.42-1.42l5.13-5.13-3.03-3.03a1 1 0 0 1 .85-1.7l3.55.52 2.64-2.64 1.07-2.34a1 1 0 0 1 .85-.57Z" />
  </svg>
);

/** Solid crossed-out pushpin icon for unpin actions. */
export const PinOffSolid: React.FC<SolidIconProps> = ({ className = 'w-4 h-4' }) => {
  const maskId = useId();
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <mask id={maskId} maskUnits="userSpaceOnUse" x="0" y="0" width="24" height="24">
        <rect width="24" height="24" fill="#fff" />
        <path d="M2.2 2.2 21.8 21.8" stroke="#000" strokeWidth="4" strokeLinecap="round" />
      </mask>
      <path
        mask={`url(#${maskId})`}
        fill="currentColor"
        d="M15.7 3.25a1 1 0 0 1 .7.3l4.05 4.05a1 1 0 0 1-.27 1.6l-2.34 1.07-2.64 2.64.52 3.55a1 1 0 0 1-1.7.85l-3.03-3.03-5.13 5.13a1 1 0 0 1-1.42-1.42l5.13-5.13-3.03-3.03a1 1 0 0 1 .85-1.7l3.55.52 2.64-2.64 1.07-2.34a1 1 0 0 1 .85-.57Z"
      />
      <path d="M3.2 3.2 20.8 20.8" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" />
    </svg>
  );
};

/** Solid clock icon with crisp cutout hands. */
export const ClockSolid: React.FC<SolidIconProps> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
    <path
      fillRule="evenodd"
      clipRule="evenodd"
      d="M12 2.25a9.75 9.75 0 1 0 0 19.5 9.75 9.75 0 0 0 0-19.5Zm1 5.25a1 1 0 1 0-2 0v4.8c0 .32.15.62.4.8l3.2 2.4a1 1 0 1 0 1.2-1.6L13 11.8V7.5Z"
    />
  </svg>
);
