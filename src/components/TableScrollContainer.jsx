import React, { useRef, useState, useEffect, useCallback } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

/**
 * Wraps wide data tables with:
 * 1. An interactive top Horizontal Slidebar whenever the table overflows horizontally
 * 2. A prominent bottom horizontal scrollbar (.table-x-scroll)
 */
export default function TableScrollContainer({ children, className = '' }) {
  const scrollRef = useRef(null);
  const [scrollState, setScrollState] = useState({
    canScroll: false,
    scrollLeft: 0,
    maxScroll: 0
  });

  const syncMetrics = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth);
    const canScroll = maxScroll > 2;
    setScrollState({
      canScroll,
      scrollLeft: Math.min(el.scrollLeft, maxScroll),
      maxScroll
    });
  }, []);

  useEffect(() => {
    syncMetrics();
    const el = scrollRef.current;
    if (!el) return;

    const ro = new ResizeObserver(() => {
      syncMetrics();
    });
    ro.observe(el);
    if (el.firstElementChild) {
      ro.observe(el.firstElementChild);
    }
    window.addEventListener('resize', syncMetrics);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', syncMetrics);
    };
  }, [syncMetrics, children]);

  const handleContainerScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth);
    setScrollState({
      canScroll: maxScroll > 2,
      scrollLeft: el.scrollLeft,
      maxScroll
    });
  };

  const handleSliderChange = (e) => {
    const val = Number(e.target.value) || 0;
    if (scrollRef.current) {
      scrollRef.current.scrollLeft = val;
    }
  };

  const nudgeScroll = (delta) => {
    if (scrollRef.current) {
      scrollRef.current.scrollBy({ left: delta, behavior: 'smooth' });
    }
  };

  return (
    <div className={`w-full max-w-full ${className}`}>
      {scrollState.canScroll && (
        <div className="flex items-center gap-2 border-b border-slate-200 bg-slate-50/90 px-3 py-1.5">
          <button
            type="button"
            onClick={() => nudgeScroll(-240)}
            disabled={scrollState.scrollLeft <= 1}
            className="rounded border border-slate-200 bg-white p-0.5 text-slate-600 hover:bg-slate-100 disabled:opacity-35"
            title="Scroll table left"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
          </button>
          <input
            type="range"
            min={0}
            max={scrollState.maxScroll}
            value={scrollState.scrollLeft}
            onChange={handleSliderChange}
            aria-label="Horizontal table scroll slider"
            className="table-top-slider flex-1"
          />
          <button
            type="button"
            onClick={() => nudgeScroll(240)}
            disabled={scrollState.scrollLeft >= scrollState.maxScroll - 1}
            className="rounded border border-slate-200 bg-white p-0.5 text-slate-600 hover:bg-slate-100 disabled:opacity-35"
            title="Scroll table right"
          >
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
          <span className="hidden sm:inline text-[10px] font-medium text-slate-400 shrink-0">
            Slide columns ↔
          </span>
        </div>
      )}

      <div
        ref={scrollRef}
        onScroll={handleContainerScroll}
        className="w-full overflow-x-auto table-x-scroll"
      >
        {children}
      </div>
    </div>
  );
}
