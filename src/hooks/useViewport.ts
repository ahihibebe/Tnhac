import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';

export function useIsDesktop(minWidthPx = 640): boolean {
  const [isDesktop, setIsDesktop] = useState<boolean>(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return true;
    }
    return window.matchMedia(`(min-width: ${minWidthPx}px)`).matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia(`(min-width: ${minWidthPx}px)`);
    const update = () => setIsDesktop(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, [minWidthPx]);

  return isDesktop;
}

export function useIsLandscapeScroll(maxHeightPx = 760): boolean {
  const [isLandscapeScroll, setIsLandscapeScroll] = useState<boolean>(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return false;
    }
    return window.matchMedia(`(orientation: landscape) and (max-height: ${maxHeightPx}px)`).matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia(`(orientation: landscape) and (max-height: ${maxHeightPx}px)`);
    const update = () => setIsLandscapeScroll(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, [maxHeightPx]);

  return isLandscapeScroll;
}

export function useProgressiveSlice(
  totalCount: number,
  resetKey: string,
  initialCount = 40,
  stepCount = 40,
  minVisibleCount = 0,
  scrollRootRef?: RefObject<HTMLElement | null>
) {
  const [visibleCount, setVisibleCount] = useState<number>(() =>
    Math.max(initialCount, minVisibleCount)
  );
  const sentinelElRef = useRef<HTMLDivElement | null>(null);
  const observerRef = useRef<IntersectionObserver | null>(null);

  useEffect(() => {
    setVisibleCount(Math.max(initialCount, minVisibleCount));
  }, [resetKey, initialCount]);

  useEffect(() => {
    if (minVisibleCount > 0) {
      setVisibleCount((prev) => Math.max(prev, minVisibleCount));
    }
  }, [minVisibleCount]);

  const showMore = useCallback(() => {
    setVisibleCount((prev) => Math.min(totalCount, prev + stepCount));
  }, [totalCount, stepCount]);

  const sentinelRef = useCallback(
    (node: HTMLDivElement | null) => {
      if (observerRef.current) {
        observerRef.current.disconnect();
        observerRef.current = null;
      }
      sentinelElRef.current = node;
      if (!node || typeof IntersectionObserver === 'undefined') return;

      const observer = new IntersectionObserver(
        (entries) => {
          if (entries.some((entry) => entry.isIntersecting)) {
            setVisibleCount((prev) => Math.min(totalCount, prev + stepCount));
          }
        },
        {
          root: scrollRootRef?.current ?? null,
          rootMargin: '260px 0px',
        }
      );
      observer.observe(node);
      observerRef.current = observer;
    },
    [totalCount, stepCount, scrollRootRef]
  );

  useEffect(() => {
    return () => {
      observerRef.current?.disconnect();
      observerRef.current = null;
    };
  }, []);

  const clampedVisible = Math.min(totalCount, visibleCount);
  return {
    visibleCount: clampedVisible,
    hasMore: clampedVisible < totalCount,
    sentinelRef,
    showMore,
  };
}
