/**
 * Measure an element's width so charts draw at real pixels (axis text stays 11px on phones).
 * const [ref, width] = useMeasuredWidth(); <div ref={ref}>{width > 0 && <svg width={width} …/>}</div>
 */

import { useCallback, useEffect, useRef, useState } from 'react';

export function useMeasuredWidth() {
  const [width, setWidth] = useState(0);
  const observer = useRef(null);

  const ref = useCallback((node) => {
    observer.current?.disconnect();
    if (!node) return;
    setWidth(Math.floor(node.getBoundingClientRect().width));
    if (typeof ResizeObserver === 'undefined') return;
    observer.current = new ResizeObserver(([entry]) => {
      setWidth(Math.floor(entry.contentRect.width));
    });
    observer.current.observe(node);
  }, []);

  useEffect(() => () => observer.current?.disconnect(), []);
  return [ref, width];
}
