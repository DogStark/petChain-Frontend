"use client";

import { useEffect, useRef, useState, Suspense, lazy } from "react";

const RevenueChart = lazy(() => import("@/components/analytics/RevenueChart"));
const TrafficChart = lazy(() => import("@/components/analytics/TrafficChart"));
const ConversionChart = lazy(() => import("@/components/analytics/ConversionChart"));
const RetentionChart = lazy(() => import("@/components/analytics/RetentionChart"));

function ChartSkeleton({ height = 320 }: { height?: number }) {
  return (
    <div
      className="animate-pulse rounded-lg bg-gray-100"
      style={{ height }}
      aria-hidden="true"
    />
  );
}

function LazySection({
  children,
  minHeight = 320,
}: {
  children: React.ReactNode;
  minHeight?: number;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (visible) return;
    const node = ref.current;
    if (!node) return;

    if (typeof IntersectionObserver === "undefined") {
      setVisible(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setVisible(true);
            observer.disconnect();
            break;
          }
        }
      },
      { rootMargin: "200px 0px" }
    );

    observer.observe(node);
    return () => observer.disconnect();
  }, [visible]);

  return (
    <div ref={ref} style={{ minHeight }}>
      {visible ? (
        <Suspense fallback={<ChartSkeleton height={minHeight} />}>
          {children}
        </Suspense>
      ) : (
        <ChartSkeleton height={minHeight} />
      )}
    </div>
  );
}

export default function AnalyticsPage() {
  return (
    <main className="mx-auto max-w-6xl space-y-8 px-4 py-8">
      <header>
        <h1 className="text-2xl font-semibold">Analytics</h1>
      </header>

      <section aria-label="Revenue">
        <LazySection minHeight={360}>
          <RevenueChart />
        </LazySection>
      </section>

      <section aria-label="Traffic">
        <LazySection minHeight={360}>
          <TrafficChart />
        </LazySection>
      </section>

      <section aria-label="Conversions">
        <LazySection minHeight={360}>
          <ConversionChart />
        </LazySection>
      </section>

      <section aria-label="Retention">
        <LazySection minHeight={360}>
          <RetentionChart />
        </LazySection>
      </section>
    </main>
  );
}
