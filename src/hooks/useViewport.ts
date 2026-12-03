import { useCallback, useEffect, useRef, useState } from 'react';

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

export function useProgressiveSlice(
  totalCount: number,
  resetKey: string,
  initialCount = 40,
  stepCount = 40
) {
  const [visibleCount, setVisibleCount] = useState<number>(initialCount);
  const sentinelElRef = useRef<HTMLDivElement | null>(null);
  const observerRef = useRef<IntersectionObserver | null>(null);

  useEffect(() => {
    setVisibleCount(initialCount);
  }, [resetKey, initialCount]);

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
        { rootMargin: '260px 0px' }
      );
      observer.observe(node);
      observerRef.current = observer;
    },
    [totalCount, stepCount]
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
