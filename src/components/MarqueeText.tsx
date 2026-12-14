import { Bluetooth } from 'lucide-react';
import { memo, useEffect, useRef, useState } from 'react';

export interface MarqueeLineItem {
  prefixText?: string;
  icon?: 'bluetooth';
  text: string;
}

export type MarqueeLine = string | MarqueeLineItem;

interface MarqueeTextProps {
  text?: string;
  lines?: MarqueeLine[];
  alwaysScroll?: boolean;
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

function getLineSignature(line: MarqueeLine): string {
  if (typeof line === 'string') return line;
  return `${line.prefixText || ''}|${line.icon || ''}|${line.text}`;
}

function renderMarqueeItem(line: MarqueeLine) {
  if (typeof line === 'string') {
    return <span>{line}</span>;
  }
  return (
    <span className="inline-flex items-center gap-1 whitespace-nowrap">
      {line.prefixText ? <span>{line.prefixText}</span> : null}
      {line.icon === 'bluetooth' ? (
        <Bluetooth className="w-3.5 h-3.5 inline-block shrink-0" aria-hidden="true" />
      ) : null}
      <span>{line.text}</span>
    </span>
  );
}

export const MarqueeText = memo(function MarqueeText({
  text = '',
  lines,
  alwaysScroll = false,
  className = '',
  center = false,
}: MarqueeTextProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const textRef = useRef<HTMLSpanElement | null>(null);
  const [isOverflowing, setIsOverflowing] = useState(false);
  const [containerWidth, setContainerWidth] = useState(0);
  const [inView, setInView] = useState(true);
  const [durationSec, setDurationSec] = useState(12);
  const [lineIndex, setLineIndex] = useState(0);

  const normalizedLines: MarqueeLine[] = lines && lines.length > 0 ? lines : [text];
  const isMultiLine = normalizedLines.length > 1;
  const activeItem = normalizedLines[lineIndex % normalizedLines.length] ?? text;
  const activeSignature = getLineSignature(activeItem);
  const linesSignature = normalizedLines.map(getLineSignature).join('\n');

  useEffect(() => {
    setLineIndex(0);
  }, [linesSignature]);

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
      setContainerWidth(available);
      const overflow = available > 0 && needed > available + 2;
      setIsOverflowing(overflow);
      if (isMultiLine) {
        const totalTravel = Math.max(240, available + needed);
        setDurationSec(Math.max(6.5, Math.min(20, totalTravel / 42)));
      } else if (overflow || alwaysScroll) {
        const effectiveSpan = Math.max(needed + 40, available + 40);
        setDurationSec(Math.max(8, Math.min(26, effectiveSpan / 34)));
      }
    };

    const raf = requestAnimationFrame(measure);
    const unsub = subscribeResize(measure);
    const containerEl = containerRef.current;
    let ro: ResizeObserver | null = null;
    if (containerEl && typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(() => {
        measure();
      });
      ro.observe(containerEl);
    }
    return () => {
      cancelAnimationFrame(raf);
      unsub();
      ro?.disconnect();
    };
  }, [activeSignature, alwaysScroll, isMultiLine]);

  if (isMultiLine) {
    return (
      <div
        ref={containerRef}
        className={`relative overflow-hidden whitespace-nowrap min-w-0 text-left ${className}`}
        style={{
          maskImage:
            'linear-gradient(to right, transparent 0%, black 6%, black 94%, transparent 100%)',
          WebkitMaskImage:
            'linear-gradient(to right, transparent 0%, black 6%, black 94%, transparent 100%)',
        }}
      >
        <span
          key={`${lineIndex}-${activeSignature}`}
          onAnimationEnd={() => setLineIndex((prev) => (prev + 1) % normalizedLines.length)}
          className={`inline-block whitespace-nowrap pl-[100%] ${
            inView ? 'will-change-transform animate-tnhac-ticker-sweep' : ''
          }`}
          style={{ animationDuration: `${durationSec}s` }}
        >
          <span ref={textRef} className="inline-flex items-center">
            {renderMarqueeItem(activeItem)}
          </span>
        </span>
      </div>
    );
  }

  if (!alwaysScroll && !isOverflowing) {
    return (
      <div
        ref={containerRef}
        className={`overflow-hidden whitespace-nowrap min-w-0 max-w-full ${center ? 'text-center' : ''} ${className}`}
      >
        <span ref={textRef} className="inline-flex items-center whitespace-nowrap">
          {renderMarqueeItem(activeItem)}
        </span>
      </div>
    );
  }

  const slotMinWidth =
    alwaysScroll && !isOverflowing && containerWidth > 0 ? `${containerWidth + 32}px` : undefined;

  return (
    <div
      ref={containerRef}
      className={`relative overflow-hidden whitespace-nowrap min-w-0 max-w-full text-left ${className}`}
      style={{
        maskImage:
          'linear-gradient(to right, transparent 0%, black 5%, black 95%, transparent 100%)',
        WebkitMaskImage:
          'linear-gradient(to right, transparent 0%, black 5%, black 95%, transparent 100%)',
      }}
    >
      <div
        className={`inline-flex items-center whitespace-nowrap ${
          inView ? 'will-change-transform animate-tnhac-marquee' : ''
        }`}
        style={{ animationDuration: `${durationSec}s` }}
      >
        <span
          className="inline-block whitespace-nowrap pr-10"
          style={slotMinWidth ? { minWidth: slotMinWidth } : undefined}
        >
          <span ref={textRef} className="inline-flex items-center">
            {renderMarqueeItem(activeItem)}
          </span>
        </span>
        <span
          aria-hidden="true"
          className="inline-block whitespace-nowrap pr-10"
          style={slotMinWidth ? { minWidth: slotMinWidth } : undefined}
        >
          <span className="inline-flex items-center">{renderMarqueeItem(activeItem)}</span>
        </span>
      </div>
    </div>
  );
});
