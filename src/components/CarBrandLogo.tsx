import React from 'react';
import { Ban } from 'lucide-react';
import type { CarBrandLogoId } from '../types/launcher';
import { t } from '../utils/i18n';

export interface CarBrandLogoMeta {
  id: CarBrandLogoId;
  label: string;
}

export const CAR_BRAND_LOGOS: ReadonlyArray<CarBrandLogoMeta> = [
  { id: 'none', label: '' },
  { id: 'toyota', label: 'Toyota' },
  { id: 'lexus', label: 'Lexus' },
  { id: 'bmw', label: 'BMW' },
  { id: 'mercedes', label: 'Mercedes' },
  { id: 'audi', label: 'Audi' },
  { id: 'vw', label: 'Volkswagen' },
  { id: 'skoda', label: 'Škoda' },
  { id: 'kia', label: 'Kia' },
  { id: 'hyundai', label: 'Hyundai' },
  { id: 'lada', label: 'Lada' },
  { id: 'honda', label: 'Honda' },
  { id: 'mazda', label: 'Mazda' },
  { id: 'nissan', label: 'Nissan' },
  { id: 'mitsubishi', label: 'Mitsubishi' },
  { id: 'subaru', label: 'Subaru' },
  { id: 'chevrolet', label: 'Chevrolet' },
  { id: 'renault', label: 'Renault' },
  { id: 'opel', label: 'Opel' },
  { id: 'volvo', label: 'Volvo' },
  { id: 'tesla', label: 'Tesla' },
  { id: 'geely', label: 'Geely' },
  { id: 'chery', label: 'Chery' },
  { id: 'haval', label: 'Haval' },
];

export const VALID_CAR_BRAND_LOGOS: ReadonlyArray<CarBrandLogoId> = CAR_BRAND_LOGOS.map(
  (b) => b.id,
);

export function getCarBrandLabel(id: CarBrandLogoId | undefined): string {
  if (!id || id === 'none') return t('Без логотипа');
  const found = CAR_BRAND_LOGOS.find((b) => b.id === id);
  return found ? found.label : t('Без логотипа');
}

interface CarBrandLogoProps {
  brand: CarBrandLogoId | undefined;
  className?: string;
}

export const CarBrandLogo: React.FC<CarBrandLogoProps> = ({
  brand = 'none',
  className = 'w-9 h-9',
}) => {
  switch (brand) {
    case 'none':
      return <Ban className={`${className} opacity-55`} strokeWidth={1.75} aria-hidden="true" />;

    case 'toyota':
      return (
        <svg viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
          <ellipse cx="24" cy="24" rx="20" ry="13.5" stroke="currentColor" strokeWidth="2.8" />
          <ellipse cx="24" cy="24" rx="6.2" ry="13.2" stroke="currentColor" strokeWidth="2.5" />
          <ellipse cx="24" cy="18.2" rx="14.2" ry="5.4" stroke="currentColor" strokeWidth="2.5" />
        </svg>
      );

    case 'lexus':
      return (
        <svg viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
          <ellipse cx="24" cy="24" rx="20" ry="14" stroke="currentColor" strokeWidth="2.8" />
          <path
            d="M27.5 11.5L15.5 29.2C14.7 30.4 15.6 32 17 32H37"
            stroke="currentColor"
            strokeWidth="3.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );

    case 'bmw':
      return (
        <svg viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
          <circle cx="24" cy="24" r="19" stroke="currentColor" strokeWidth="2.6" />
          <circle cx="24" cy="24" r="12.5" stroke="currentColor" strokeWidth="2.1" />
          <path d="M24 11.5A12.5 12.5 0 0 0 11.5 24H24V11.5Z" fill="currentColor" />
          <path d="M24 36.5A12.5 12.5 0 0 0 36.5 24H24V36.5Z" fill="currentColor" />
        </svg>
      );

    case 'mercedes':
      return (
        <svg viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
          <circle cx="24" cy="24" r="19" stroke="currentColor" strokeWidth="2.6" />
          <path
            d="M24 5.5L26.4 22.3L40 33.2L24 26.6L8 33.2L21.6 22.3L24 5.5Z"
            fill="currentColor"
          />
        </svg>
      );

    case 'audi':
      return (
        <svg viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
          <circle cx="10.5" cy="24" r="6.8" stroke="currentColor" strokeWidth="2.3" />
          <circle cx="19.5" cy="24" r="6.8" stroke="currentColor" strokeWidth="2.3" />
          <circle cx="28.5" cy="24" r="6.8" stroke="currentColor" strokeWidth="2.3" />
          <circle cx="37.5" cy="24" r="6.8" stroke="currentColor" strokeWidth="2.3" />
        </svg>
      );

    case 'vw':
      return (
        <svg viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
          <circle cx="24" cy="24" r="19" stroke="currentColor" strokeWidth="2.7" />
          <path
            d="M15.8 7.5L24 24.5L32.2 7.5"
            stroke="currentColor"
            strokeWidth="3.1"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M9.6 15.8L18.4 36.2L24 24.8L29.6 36.2L38.4 15.8"
            stroke="currentColor"
            strokeWidth="3.1"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );

    case 'skoda':
      return (
        <svg viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
          <circle cx="24" cy="24" r="19" stroke="currentColor" strokeWidth="2.6" />
          <path
            d="M12.5 28.5C15.5 21 21 16 28 14L24.5 19.5H36L28 24.2L34 26.8H21.5L19 31.8C16.2 31.6 14 30.4 12.5 28.5Z"
            fill="currentColor"
          />
          <circle cx="27.2" cy="22.8" r="1.4" fill="currentColor" opacity="0.2" />
        </svg>
      );

    case 'kia':
      return (
        <svg viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
          <path
            d="M4.5 18.5V29.5M4.5 24.5L13.5 18.5M8.5 22L14 29.5"
            stroke="currentColor"
            strokeWidth="2.9"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M21 18.5V29.5"
            stroke="currentColor"
            strokeWidth="2.9"
            strokeLinecap="round"
          />
          <path
            d="M28.5 29.5L35.8 18.5L43 29.5"
            stroke="currentColor"
            strokeWidth="2.9"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );

    case 'hyundai':
      return (
        <svg viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
          <ellipse cx="24" cy="24" rx="20" ry="12.5" stroke="currentColor" strokeWidth="2.8" />
          <path
            d="M16.5 34.5L22.5 13.5M31.5 13.5L25.5 34.5M14 27C18 22.8 30 25.2 34 21"
            stroke="currentColor"
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );

    case 'lada':
      return (
        <svg viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
          <ellipse cx="24" cy="24" rx="20" ry="12.5" stroke="currentColor" strokeWidth="2.8" />
          <path
            d="M15.5 29.5H32.5L29.2 33H18.5L15.5 29.5Z"
            fill="currentColor"
          />
          <path
            d="M27.5 14C22 15.8 18 21.5 17.5 27.5H27.2C26.2 22.5 26.8 17.5 27.5 14Z"
            fill="currentColor"
          />
          <path
            d="M29.5 18.5C31.2 21.5 31.8 24.5 31.6 27.5H28.8C29.4 24.5 29.6 21.5 29.5 18.5Z"
            fill="currentColor"
          />
        </svg>
      );

    case 'honda':
      return (
        <svg viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
          <path
            d="M11 10.5C11 8.5 12.6 7 14.6 7H33.4C35.4 7 37 8.5 37 10.5L35 37C34.8 39.2 33 41 30.8 41H17.2C15 41 13.2 39.2 13 37L11 10.5Z"
            stroke="currentColor"
            strokeWidth="2.7"
          />
          <path
            d="M16.5 11.5L18.8 36M31.5 11.5L29.2 36M17.8 24.8C21.5 24 26.5 24 30.2 24.8"
            stroke="currentColor"
            strokeWidth="3.2"
            strokeLinecap="round"
          />
        </svg>
      );

    case 'mazda':
      return (
        <svg viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
          <ellipse cx="24" cy="24" rx="20" ry="15" stroke="currentColor" strokeWidth="2.8" />
          <path
            d="M6.8 18.5C13.5 19.5 20.2 22.8 24 27.2C27.8 22.8 34.5 19.5 41.2 18.5"
            stroke="currentColor"
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M24 27.2V35.5"
            stroke="currentColor"
            strokeWidth="2.8"
            strokeLinecap="round"
          />
        </svg>
      );

    case 'nissan':
      return (
        <svg viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
          <path
            d="M10.5 17.2A16.2 16.2 0 0 1 37.5 17.2"
            stroke="currentColor"
            strokeWidth="3"
            strokeLinecap="round"
          />
          <path
            d="M37.5 30.8A16.2 16.2 0 0 1 10.5 30.8"
            stroke="currentColor"
            strokeWidth="3"
            strokeLinecap="round"
          />
          <line x1="4" y1="24" x2="7.5" y2="24" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
          <line x1="40.5" y1="24" x2="44" y2="24" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
          <text
            x="24"
            y="26.7"
            textAnchor="middle"
            fill="currentColor"
            fontSize="7.4"
            fontWeight="800"
            letterSpacing="0.9"
            fontFamily="system-ui, sans-serif"
          >
            NISSAN
          </text>
        </svg>
      );

    case 'mitsubishi':
      return (
        <svg viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
          <path d="M24 7L30.5 18.2L24 29.4L17.5 18.2L24 7Z" fill="currentColor" />
          <path d="M24 29.4L36.5 29.4L42.5 40L30 40L24 29.4Z" fill="currentColor" />
          <path d="M24 29.4L18 40L5.5 40L11.5 29.4L24 29.4Z" fill="currentColor" />
        </svg>
      );

    case 'subaru':
      return (
        <svg viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
          <ellipse cx="24" cy="24" rx="20" ry="13.5" stroke="currentColor" strokeWidth="2.7" />
          <path d="M16 16.2L17.4 20.6L21.8 22L17.4 23.4L16 27.8L14.6 23.4L10.2 22L14.6 20.6L16 16.2Z" fill="currentColor" />
          <path d="M26 15.5L26.8 18L29.3 18.8L26.8 19.6L26 22.1L25.2 19.6L22.7 18.8L25.2 18L26 15.5Z" fill="currentColor" />
          <path d="M33.2 17.5L33.9 19.6L36 20.3L33.9 21L33.2 23.1L32.5 21L30.4 20.3L32.5 19.6L33.2 17.5Z" fill="currentColor" />
          <path d="M24 25.5L24.7 27.7L26.9 28.4L24.7 29.1L24 31.3L23.3 29.1L21.1 28.4L23.3 27.7L24 25.5Z" fill="currentColor" />
          <path d="M31.2 24.5L31.9 26.6L34 27.3L31.9 28L31.2 30.1L30.5 28L28.4 27.3L30.5 26.6L31.2 24.5Z" fill="currentColor" />
          <path d="M36.5 21.8L37.1 23.6L38.9 24.2L37.1 24.8L36.5 26.6L35.9 24.8L34.1 24.2L35.9 23.6L36.5 21.8Z" fill="currentColor" />
        </svg>
      );

    case 'chevrolet':
      return (
        <svg viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
          <path
            d="M4 27.8L7.6 19.2H18.8V15.5H29.2V19.2H44L40.4 27.8H29.2V31.5H18.8V27.8H4Z"
            stroke="currentColor"
            strokeWidth="2.8"
            strokeLinejoin="round"
          />
        </svg>
      );

    case 'renault':
      return (
        <svg viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
          <path
            d="M24 5L38.5 24L24 43L9.5 24L24 5Z"
            stroke="currentColor"
            strokeWidth="2.8"
            strokeLinejoin="round"
          />
          <path
            d="M24 11.5L33 24L24 36.5L15 24L24 11.5Z"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinejoin="round"
          />
        </svg>
      );

    case 'opel':
      return (
        <svg viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
          <circle cx="24" cy="24" r="16.5" stroke="currentColor" strokeWidth="2.8" />
          <path
            d="M4 26L21.5 21L26.5 27L44 22"
            stroke="currentColor"
            strokeWidth="3.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );

    case 'volvo':
      return (
        <svg viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
          <circle cx="22" cy="26" r="15" stroke="currentColor" strokeWidth="2.8" />
          <path
            d="M32.5 15.5L40 8M40 8H33.2M40 8V14.8"
            stroke="currentColor"
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <line x1="8" y1="26" x2="36" y2="26" stroke="currentColor" strokeWidth="2.6" />
        </svg>
      );

    case 'tesla':
      return (
        <svg viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
          <path
            d="M8.5 12.2C18.5 8.8 29.5 8.8 39.5 12.2"
            stroke="currentColor"
            strokeWidth="2.7"
            strokeLinecap="round"
          />
          <path
            d="M11 16.5C15.8 14.8 19.8 14.8 24 19C28.2 14.8 32.2 14.8 37 16.5L34.5 19.6C31 18.8 28.5 19.2 26.8 20.8L24 41L21.2 20.8C19.5 19.2 17 18.8 13.5 19.6L11 16.5Z"
            fill="currentColor"
          />
        </svg>
      );

    case 'geely':
      return (
        <svg viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
          <path
            d="M9.5 9.5C19 6.5 29 6.5 38.5 9.5L37 26.5C36 33.8 31 39 24 42C17 39 12 33.8 11 26.5L9.5 9.5Z"
            stroke="currentColor"
            strokeWidth="2.7"
            strokeLinejoin="round"
          />
          <path
            d="M19.2 9.5V39M28.8 9.5V39M10.5 18.5H37.5M11.6 27.5H36.4"
            stroke="currentColor"
            strokeWidth="2"
          />
        </svg>
      );

    case 'chery':
      return (
        <svg viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
          <ellipse cx="24" cy="24" rx="20" ry="13.5" stroke="currentColor" strokeWidth="2.8" />
          <path
            d="M14.5 34.2L24 14L33.5 34.2"
            stroke="currentColor"
            strokeWidth="3.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M18.8 26.2H29.2"
            stroke="currentColor"
            strokeWidth="2.7"
            strokeLinecap="round"
          />
        </svg>
      );

    case 'haval':
      return (
        <svg viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
          <rect
            x="3.5"
            y="16"
            width="41"
            height="16"
            rx="3.5"
            stroke="currentColor"
            strokeWidth="2.4"
          />
          <text
            x="24"
            y="27.5"
            textAnchor="middle"
            fill="currentColor"
            fontSize="9.8"
            fontWeight="800"
            letterSpacing="0.9"
            fontFamily="system-ui, sans-serif"
          >
            HAVAL
          </text>
        </svg>
      );
  }
};
