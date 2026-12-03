import { memo, useEffect, useRef, useState } from 'react';

interface MarqueeTextProps {
  text: string;
  className?: string;
  center?: boolean;
}

const resizeSubscribers = new Set<() => void>();
let resizeListenerAttached = false;

function handleGlobalResize() {
  resizeSubscribers.forEach((cb) => cb());
}

function subscribeResize(cb: () => void): () => void {
  resizeSubscribers.add(cb);
  if (!resizeListenerAttached && typeof window !== 'undefined') {
    window.addEventListener('resize', handleGlobalResize);
    resizeListenerAttached = true;
  }
  return () => {
    resizeSubscribers.delete(cb);
    if (resizeSubscribers.size === 0 && resizeListenerAttached && typeof window !== 'undefined') {
      window.removeEventListener('resize', handleGlobalResize);
      resizeListenerAttached = false;
    }
  };
}

const visibilityCallbacks = new WeakMap<Element, (visible: boolean) => void>();
let sharedIntersectionObserver: IntersectionObserver | null = null;

function observeVisibility(el: Element, cb: (visible: boolean) => void): () => void {
  if (typeof IntersectionObserver === 'undefined') return () => {};
  if (!sharedIntersectionObserver) {
    sharedIntersectionObserver = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const handler = visibilityCallbacks.get(entry.target);
          if (handler) handler(entry.isIntersecting);
        }
      },
      { rootMargin: '80px 0px' }
    );
  }
  visibilityCallbacks.set(el, cb);
  sharedIntersectionObserver.observe(el);
  return () => {
    visibilityCallbacks.delete(el);
    sharedIntersectionObserver?.unobserve(el);
  };
}

export const MarqueeText = memo(function MarqueeText({
  text,
  className = '',
  center = false,
}: MarqueeTextProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const textRef = useRef<HTMLSpanElement | null>(null);
  const [isOverflowing, setIsOverflowing] = useState(false);
  const [inView, setInView] = useState(true);
  const [durationSec, setDurationSec] = useState(12);

  useEffect(() => {
    const containerEl = containerRef.current;
    if (!containerEl) return;
    return observeVisibility(containerEl, setInView);
  }, []);

  useEffect(() => {
    const measure = () => {
      const containerEl = containerRef.current;
      const textEl = textRef.current;
      if (!containerEl || !textEl) return;
      const available = containerEl.clientWidth;
      const needed = textEl.offsetWidth;
      const overflow = available > 0 && needed > available + 2;
      setIsOverflowing(overflow);
      if (overflow) {
        const nextDuration = Math.max(8, Math.min(26, needed / 32));
        setDurationSec(nextDuration);
      }
    };

    const raf = requestAnimationFrame(measure);
    const unsub = subscribeResize(measure);
    return () => {
      cancelAnimationFrame(raf);
      unsub();
    };
  }, [text]);

  if (!isOverflowing) {
    return (
      <div
        ref={containerRef}
        className={`overflow-hidden whitespace-nowrap min-w-0 ${center ? 'text-center' : ''} ${className}`}
      >
        <span ref={textRef} className="inline-block whitespace-nowrap">
          {text}
        </span>
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      className={`relative overflow-hidden whitespace-nowrap min-w-0 text-left ${className}`}
      style={{
        maskImage:
          'linear-gradient(to right, transparent 0%, black 5%, black 95%, transparent 100%)',
        WebkitMaskImage:
          'linear-gradient(to right, transparent 0%, black 5%, black 95%, transparent 100%)',
      }}
    >
      <div
        className={`inline-flex items-center whitespace-nowrap will-change-transform ${
          inView ? 'animate-tnhac-marquee' : ''
        }`}
        style={{ animationDuration: `${durationSec}s` }}
      >
        <span className="inline-block whitespace-nowrap pr-10">
          <span ref={textRef}>{text}</span>
        </span>
        <span aria-hidden="true" className="inline-block whitespace-nowrap pr-10">
          {text}
        </span>
      </div>
    </div>
  );
});
