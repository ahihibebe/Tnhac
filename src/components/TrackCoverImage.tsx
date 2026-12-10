import { memo, useEffect, useMemo, useState, type CSSProperties } from 'react';
import simpleMinimalDefaultCover from '../assets/images/simple_minimal_cover_1796907660006.jpg';
import type { AppearanceSettings, Track } from '../types/music';
import { resolveApiUrl } from '../utils/api';

export const BUILTIN_DEFAULT_COVER = simpleMinimalDefaultCover;

function appendCoverSizeParam(url: string, variant: 'list' | 'player'): string {
  if (!url || !/\/cover(?:\?|$)/i.test(url) || /[?&]size=/i.test(url)) {
    return url;
  }
  const sep = url.includes('?') ? '&' : '?';
  return `${url}${sep}size=${variant}`;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function getDefaultCoverStyle(appearance?: Partial<AppearanceSettings>): CSSProperties {
  const scalePct =
    typeof appearance?.defaultCoverScale === 'number'
      ? clamp(appearance.defaultCoverScale, 50, 400)
      : 100;
  const offsetX =
    typeof appearance?.defaultCoverOffsetX === 'number'
      ? clamp(appearance.defaultCoverOffsetX, -60, 60)
      : 0;
  const offsetY =
    typeof appearance?.defaultCoverOffsetY === 'number'
      ? clamp(appearance.defaultCoverOffsetY, -60, 60)
      : 0;

  const scale = scalePct / 100;
  const posX = clamp(50 - offsetX * 1.25, 0, 100);
  const posY = clamp(50 - offsetY * 1.25, 0, 100);

  const maxPan = scale >= 1 ? ((scale - 1) / 2) * 100 : 50;
  const tx = clamp(offsetX, -maxPan, maxPan);
  const ty = clamp(offsetY, -maxPan, maxPan);

  return {
    objectFit: 'cover',
    objectPosition: `${posX}% ${posY}%`,
    transform:
      tx !== 0 || ty !== 0 || scale !== 1
        ? `translate3d(${tx}%, ${ty}%, 0) scale(${scale})`
        : undefined,
    transformOrigin: 'center center',
  };
}

interface TrackCoverImageProps {
  track?: Track | null;
  coverUrl?: string;
  appearance?: AppearanceSettings;
  alt: string;
  className?: string;
  defaultStyleEnabled?: boolean;
  fit?: 'cover' | 'contain';
  variant?: 'list' | 'player';
  suspended?: boolean;
}

export const TrackCoverImage = memo(function TrackCoverImage({
  track,
  coverUrl,
  appearance,
  alt,
  className = 'w-full h-full object-cover',
  defaultStyleEnabled = true,
  fit,
  variant = 'player',
  suspended = false,
}: TrackCoverImageProps) {
  const candidates = useMemo(() => {
    const list: string[] = [];
    const addUnique = (val?: string) => {
      if (!val || !val.trim()) return;
      const sized = appendCoverSizeParam(val, variant);
      if (!list.includes(sized)) list.push(sized);
    };

    if (coverUrl) {
      addUnique(resolveApiUrl(coverUrl));
    }

    if (track) {
      if (track.lanCoverUrl && track.hostClientId) {
        addUnique(track.lanCoverUrl);
      }
      if (track.coverUrl) {
        addUnique(resolveApiUrl(track.coverUrl));
      }
      if (track.source !== 'offline') {
        addUnique(resolveApiUrl(`/api/tracks/${encodeURIComponent(track.id)}/cover`));
      }
    }

    return list;
  }, [coverUrl, track, variant]);

  const candidatesKey = candidates.join('|');
  const [attemptIdx, setAttemptIdx] = useState(0);
  const [customDefaultFailed, setCustomDefaultFailed] = useState(false);

  useEffect(() => {
    setAttemptIdx(0);
  }, [candidatesKey]);

  useEffect(() => {
    setCustomDefaultFailed(false);
  }, [appearance?.defaultCoverUrl]);

  if (suspended) {
    return <span aria-hidden="true" className={`block bg-slate-200/40 ${className}`} />;
  }

  const isUsingDefault = attemptIdx >= candidates.length;
  const customDefaultUrl = !customDefaultFailed ? appearance?.defaultCoverUrl?.trim() : '';
  const activeSrc = isUsingDefault
    ? customDefaultUrl || BUILTIN_DEFAULT_COVER
    : candidates[attemptIdx];

  const isCustomTransform =
    (typeof appearance?.defaultCoverScale === 'number' && appearance.defaultCoverScale !== 100) ||
    (typeof appearance?.defaultCoverOffsetX === 'number' && appearance.defaultCoverOffsetX !== 0) ||
    (typeof appearance?.defaultCoverOffsetY === 'number' && appearance.defaultCoverOffsetY !== 0);

  const defaultStyle: CSSProperties | undefined =
    isUsingDefault && defaultStyleEnabled
      ? fit === 'contain' && !isCustomTransform
        ? { ...getDefaultCoverStyle(appearance), objectFit: 'contain' }
        : getDefaultCoverStyle(appearance)
      : fit
        ? { objectFit: fit }
        : undefined;

  return (
    <img
      src={activeSrc}
      alt={alt}
      loading="lazy"
      decoding="async"
      fetchPriority={variant === 'player' ? 'high' : 'low'}
      referrerPolicy="no-referrer"
      style={defaultStyle}
      onError={() => {
        if (!isUsingDefault) {
          setAttemptIdx((prev) => prev + 1);
        } else if (customDefaultUrl && !customDefaultFailed) {
          setCustomDefaultFailed(true);
        }
      }}
      className={className}
    />
  );
});
