import { useEffect, useRef, useState } from 'react';

export interface UseIntersectionObserverOptions {
  /** Root margin passed to the IntersectionObserver (e.g. '200px' to preload before entering viewport). */
  rootMargin?: string;
  /** Visibility threshold(s) at which the callback should fire. */
  threshold?: number | number[];
  /** When true, the observer disconnects after the element first becomes visible. */
  triggerOnce?: boolean;
  /** Optional root element for the observer. */
  root?: Element | null;
}

export interface UseIntersectionObserverResult<T extends Element> {
  /** Ref to attach to the element that should be observed. */
  ref: React.RefObject<T>;
  /** Whether the observed element is currently intersecting the viewport. */
  isIntersecting: boolean;
}

/**
 * Observes an element and reports when it enters the viewport.
 *
 * Used by the analytics dashboard to defer loading chart sections that are
 * below the fold until they scroll into view, keeping the initial bundle small.
 */
export function useIntersectionObserver<T extends Element = HTMLDivElement>(
  options: UseIntersectionObserverOptions = {}
): UseIntersectionObserverResult<T> {
  const { rootMargin = '0px', threshold = 0, triggerOnce = false, root = null } = options;

  const ref = useRef<T>(null);
  const [isIntersecting, setIsIntersecting] = useState(false);

  useEffect(() => {
    const element = ref.current;

    if (!element) {
      return;
    }

    // Fall back to visible when IntersectionObserver is unavailable (e.g. SSR or old browsers)
    // so charts still render instead of staying hidden forever.
    if (typeof IntersectionObserver === 'undefined') {
      setIsIntersecting(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];

        if (!entry) {
          return;
        }

        if (entry.isIntersecting) {
          setIsIntersecting(true);

          if (triggerOnce) {
            observer.disconnect();
          }
        } else if (!triggerOnce) {
          setIsIntersecting(false);
        }
      },
      { root, rootMargin, threshold }
    );

    observer.observe(element);

    return () => {
      observer.disconnect();
    };
  }, [root, rootMargin, threshold, triggerOnce]);

  return { ref, isIntersecting };
}

export default useIntersectionObserver;
