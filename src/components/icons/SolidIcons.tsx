import React from 'react';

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
