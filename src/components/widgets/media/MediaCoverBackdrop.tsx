import React from 'react';
import { Music, Radio } from 'lucide-react';
import type { MediaSource } from '../../../types/launcher';
import type { RgbTuple } from './mediaHelpers';

interface MediaCoverBackdropProps {
  orientation: 'horizontal' | 'vertical' | 'full-left';
  tint: RgbTuple;
  artworkUrl?: string;
  showArtwork: boolean;
  activeSource: MediaSource;
  onArtworkError: () => void;
}

export const MediaCoverBackdrop = React.memo<MediaCoverBackdropProps>(({
  orientation,
  tint,
  artworkUrl,
  showArtwork,
  activeSource,
  onArtworkError,
}) => {
  const [tintR, tintG, tintB] = tint;
  const solidTint = `rgb(${tintR}, ${tintG}, ${tintB})`;
  const gradient =
    orientation === 'horizontal'
      ? `linear-gradient(90deg, rgb(${tintR}, ${tintG}, ${tintB}) 0%, rgb(${tintR}, ${tintG}, ${tintB}) 36%, rgba(${tintR}, ${tintG}, ${tintB}, 0.90) 54%, rgba(${tintR}, ${tintG}, ${tintB}, 0.46) 76%, rgba(${tintR}, ${tintG}, ${tintB}, 0.16) 100%)`
      : orientation === 'full-left'
        ? `linear-gradient(180deg, rgba(${tintR}, ${tintG}, ${tintB}, 0.78) 0%, rgba(${tintR}, ${tintG}, ${tintB}, 0.44) 38%, rgba(${tintR}, ${tintG}, ${tintB}, 0.80) 72%, rgb(${tintR}, ${tintG}, ${tintB}) 100%)`
        : `linear-gradient(180deg, rgba(${tintR}, ${tintG}, ${tintB}, 0.80) 0%, rgba(${tintR}, ${tintG}, ${tintB}, 0.44) 36%, rgba(${tintR}, ${tintG}, ${tintB}, 0.76) 68%, rgb(${tintR}, ${tintG}, ${tintB}) 100%)`;

  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
      <div className="absolute inset-0" style={{ backgroundColor: solidTint }} />
      {showArtwork ? (
        <img
          src={artworkUrl}
          alt=""
          onError={onArtworkError}
          className={
            orientation === 'horizontal'
              ? 'absolute inset-y-0 right-0 h-full w-[72%] object-cover object-center'
              : 'absolute inset-0 w-full h-full object-cover object-center'
          }
        />
      ) : (
        <div className="absolute inset-0">
          <div
            className="absolute inset-0 opacity-40"
            style={{
              background:
                orientation === 'horizontal'
                  ? 'radial-gradient(circle at 82% 50%, rgba(255,255,255,0.22) 0%, rgba(255,255,255,0.06) 32%, transparent 64%)'
                  : 'radial-gradient(circle at 50% 34%, rgba(255,255,255,0.22) 0%, rgba(255,255,255,0.05) 40%, transparent 72%)',
            }}
          />
          {orientation === 'horizontal' && (
            <div className="absolute right-2 top-1/2 -translate-y-1/2 opacity-[0.14] text-white">
              {activeSource === 'fm' ? (
                <Radio className="w-28 h-28" />
              ) : (
                <Music aria-hidden="true" strokeWidth={1.75} className="w-28 h-28" />
              )}
            </div>
          )}
        </div>
      )}
      <div className="absolute inset-0" style={{ background: gradient }} />
    </div>
  );
});
