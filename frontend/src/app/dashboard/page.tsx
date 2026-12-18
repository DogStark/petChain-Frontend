'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';

const TOUR_STORAGE_KEY = 'pawchain_onboarding_tour_v1';

interface TourStep {
  id: string;
  title: string;
  description: string;
  href: string;
  optional?: boolean;
}

const TOUR_STEPS: TourStep[] = [
  {
    id: 'add-pet',
    title: 'Add your first pet',
    description: 'Create a profile for your pet so their health records stay in one place.',
    href: '/pets/new',
  },
  {
    id: 'upload-photo',
    title: 'Upload a photo',
    description: 'Add a clear photo so your pet is easy to recognize.',
    href: '/pets',
  },
  {
    id: 'add-vaccination',
    title: 'Add a vaccination',
    description: 'Record your pet’s vaccinations to keep their history up to date.',
    href: '/vaccinations/new',
  },
  {
    id: 'qr-tag',
    title: 'Set up a QR tag',
    description: 'Generate a QR tag so anyone who finds your pet can contact you.',
    href: '/qr-tags',
  },
  {
    id: 'link-wallet',
    title: 'Link your wallet',
    description: 'Optionally connect a wallet to store your pet’s records on-chain.',
    href: '/wallet',
    optional: true,
  },
];

interface TourState {
  completed: boolean;
  stepIndex: number;
}

function readTourState(): TourState {
  if (typeof window === 'undefined') {
    return { completed: false, stepIndex: 0 };
  }
  try {
    const raw = window.localStorage.getItem(TOUR_STORAGE_KEY);
    if (!raw) return { completed: false, stepIndex: 0 };
    const parsed = JSON.parse(raw) as Partial<TourState>;
    return {
      completed: Boolean(parsed.completed),
      stepIndex: typeof parsed.stepIndex === 'number' ? parsed.stepIndex : 0,
    };
  } catch {
    return { completed: false, stepIndex: 0 };
  }
}

function writeTourState(state: TourState) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(TOUR_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage failures (private mode, quota, etc.)
  }
}

export default function DashboardPage() {
  const [tourOpen, setTourOpen] = useState(false);
  const [stepIndex, setStepIndex] = useState(0);
  const [completed, setCompleted] = useState(false);
  const dialogRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const state = readTourState();
    setCompleted(state.completed);
    setStepIndex(Math.min(state.stepIndex, TOUR_STEPS.length - 1));
    if (!state.completed) {
      setTourOpen(true);
    }
  }, []);

  const currentStep = TOUR_STEPS[stepIndex];

  const persist = useCallback((next: TourState) => {
    writeTourState(next);
    setCompleted(next.completed);
    setStepIndex(next.stepIndex);
  }, []);

  const closeTour = useCallback(
    (markCompleted: boolean) => {
      setTourOpen(false);
      persist({ completed: markCompleted, stepIndex: markCompleted ? 0 : stepIndex });
    },
    [persist, stepIndex],
  );

  const goNext = useCallback(() => {
    if (stepIndex >= TOUR_STEPS.length - 1) {
      closeTour(true);
      return;
    }
    const nextIndex = stepIndex + 1;
    persist({ completed: false, stepIndex: nextIndex });
  }, [closeTour, persist, stepIndex]);

  const goBack = useCallback(() => {
    if (stepIndex <= 0) return;
    const prevIndex = stepIndex - 1;
    persist({ completed: false, stepIndex: prevIndex });
  }, [persist, stepIndex]);

  const resumeTour = useCallback(() => {
    const state = readTourState();
    const startIndex = state.completed ? 0 : Math.min(state.stepIndex, TOUR_STEPS.length - 1);
    setStepIndex(startIndex);
    setTourOpen(true);
  }, []);

  useEffect(() => {
    if (!tourOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeTour(false);
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        goNext();
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault();
        goBack();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    dialogRef.current?.focus();
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [tourOpen, closeTour, goNext, goBack]);

  const progressLabel = useMemo(
    () => `Step ${stepIndex + 1} of ${TOUR_STEPS.length}`,
    [stepIndex],
  );

  return (
    <main className="mx-auto max-w-5xl px-4 py-8">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Dashboard</h1>
        <details className="relative">
          <summary className="cursor-pointer rounded-md border px-3 py-1.5 text-sm">
            Help
          </summary>
          <div className="absolute right-0 z-20 mt-2 w-56 rounded-md border bg-white p-2 shadow-lg">
            <button
              type="button"
              onClick={resumeTour}
              className="w-full rounded px-3 py-2 text-left text-sm hover:bg-gray-100"
            >
              {completed ? 'Replay onboarding tour' : 'Resume onboarding tour'}
            </button>
          </div>
        </details>
      </div>

      <section className="mt-6 grid gap-4 sm:grid-cols-2">
        <Link href="/pets/new" className="rounded-lg border p-4 hover:bg-gray-50">
          <h2 className="font-medium">Add a pet</h2>
          <p className="text-sm text-gray-600">Create your first pet profile.</p>
        </Link>
        <Link href="/vaccinations/new" className="rounded-lg border p-4 hover:bg-gray-50">
          <h2 className="font-medium">Add a vaccination</h2>
          <p className="text-sm text-gray-600">Keep vaccination records current.</p>
        </Link>
        <Link href="/qr-tags" className="rounded-lg border p-4 hover:bg-gray-50">
          <h2 className="font-medium">QR tags</h2>
          <p className="text-sm text-gray-600">Set up a scannable tag for your pet.</p>
        </Link>
        <Link href="/wallet" className="rounded-lg border p-4 hover:bg-gray-50">
          <h2 className="font-medium">Wallet</h2>
          <p className="text-sm text-gray-600">Optionally link a wallet.</p>
        </Link>
      </section>

      {tourOpen && currentStep && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="presentation"
          onClick={(event) => {
            if (event.target === event.currentTarget) closeTour(false);
          }}
        >
          <div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="onboarding-tour-title"
            aria-describedby="onboarding-tour-description"
            tabIndex={-1}
            className="w-full max-w-md rounded-lg bg-white p-6 shadow-xl outline-none"
          >
            <p className="text-xs font-medium uppercase tracking-wide text-gray-500">
              {progressLabel}
              {currentStep.optional ? ' · Optional' : ''}
            </p>
            <h2 id="onboarding-tour-title" className="mt-2 text-lg font-semibold">
              {currentStep.title}
            </h2>
            <p id="onboarding-tour-description" className="mt-2 text-sm text-gray-600">
              {currentStep.description}
            </p>

            <div className="mt-4">
              <Link
                href={currentStep.href}
                className="text-sm font-medium text-blue-600 underline"
              >
                Go to this step
              </Link>
            </div>

            <div className="mt-6 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => closeTour(false)}
                className="text-sm text-gray-500 hover:text-gray-700"
              >
                Skip tour
              </button>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={goBack}
                  disabled={stepIndex === 0}
                  className="rounded-md border px-3 py-1.5 text-sm disabled:opacity-40"
                >
                  Back
                </button>
                <button
                  type="button"
                  onClick={goNext}
                  className="rounded-md bg-blue-600 px-3 py-1.5 text-sm text-white hover:bg-blue-700"
                >
                  {stepIndex === TOUR_STEPS.length - 1 ? 'Finish' : 'Next'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
