import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';

export interface OnboardingTourStep {
  id: string;
  title: string;
  description: string;
  targetSelector?: string;
  optional?: boolean;
}

export const ONBOARDING_TOUR_STEPS: OnboardingTourStep[] = [
  {
    id: 'add-pet',
    title: 'Add your first pet',
    description: 'Create a profile for your pet so we can keep their health records in one place.',
    targetSelector: '[data-tour="add-pet"]',
  },
  {
    id: 'upload-photo',
    title: 'Upload a photo',
    description: 'Add a photo to your pet profile so they are easy to recognize.',
    targetSelector: '[data-tour="upload-photo"]',
  },
  {
    id: 'add-vaccination',
    title: 'Add a vaccination',
    description: 'Record your pet’s first vaccination to start their health timeline.',
    targetSelector: '[data-tour="add-vaccination"]',
  },
  {
    id: 'setup-qr-tag',
    title: 'Set up a QR tag',
    description: 'Generate a QR tag so anyone who finds your pet can contact you.',
    targetSelector: '[data-tour="setup-qr-tag"]',
  },
  {
    id: 'link-wallet',
    title: 'Link your wallet (optional)',
    description: 'Connect a wallet to store your pet’s records securely. You can skip this for now.',
    targetSelector: '[data-tour="link-wallet"]',
    optional: true,
  },
];

const TOUR_STORAGE_KEY = 'petchain.onboardingTour';

type TourStatus = 'not_started' | 'in_progress' | 'completed' | 'skipped';

interface TourState {
  status: TourStatus;
  stepIndex: number;
}

function readTourState(): TourState {
  try {
    const raw = window.localStorage.getItem(TOUR_STORAGE_KEY);
    if (!raw) return { status: 'not_started', stepIndex: 0 };
    const parsed = JSON.parse(raw) as Partial<TourState>;
    const status: TourStatus =
      parsed.status === 'completed' ||
      parsed.status === 'skipped' ||
      parsed.status === 'in_progress'
        ? parsed.status
        : 'not_started';
    const stepIndex =
      typeof parsed.stepIndex === 'number' && parsed.stepIndex >= 0
        ? parsed.stepIndex
        : 0;
    return { status, stepIndex };
  } catch {
    return { status: 'not_started', stepIndex: 0 };
  }
}

function writeTourState(state: TourState): void {
  try {
    window.localStorage.setItem(TOUR_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Storage may be unavailable (private mode); tour still works for this session.
  }
}

interface OnboardingTourProps {
  open: boolean;
  initialStep?: number;
  onClose: (completed: boolean, stepIndex: number) => void;
}

export const OnboardingTour: React.FC<OnboardingTourProps> = ({
  open,
  initialStep = 0,
  onClose,
}) => {
  const [stepIndex, setStepIndex] = useState(initialStep);
  const dialogRef = useRef<HTMLDivElement>(null);
  const step = ONBOARDING_TOUR_STEPS[stepIndex];
  const isLast = stepIndex === ONBOARDING_TOUR_STEPS.length - 1;

  useEffect(() => {
    if (open) setStepIndex(initialStep);
  }, [open, initialStep]);

  useEffect(() => {
    if (!open) return;
    const target = step?.targetSelector
      ? document.querySelector<HTMLElement>(step.targetSelector)
      : null;
    if (target) {
      target.setAttribute('data-tour-active', 'true');
      target.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    dialogRef.current?.focus();
    return () => {
      target?.removeAttribute('data-tour-active');
    };
  }, [open, step]);

  const handleNext = useCallback(() => {
    if (isLast) {
      onClose(true, stepIndex);
    } else {
      setStepIndex((i) => i + 1);
    }
  }, [isLast, onClose, stepIndex]);

  const handleSkip = useCallback(() => {
    onClose(false, stepIndex);
  }, [onClose, stepIndex]);

  const handleKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLDivElement>) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        handleSkip();
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        handleNext();
      } else if (event.key === 'ArrowLeft' && stepIndex > 0) {
        event.preventDefault();
        setStepIndex((i) => i - 1);
      }
    },
    [handleNext, handleSkip, stepIndex],
  );

  if (!open || !step) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) handleSkip();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="onboarding-tour-title"
        aria-describedby="onboarding-tour-description"
        tabIndex={-1}
        onKeyDown={handleKeyDown}
        className="w-full max-w-md rounded-lg bg-white p-6 shadow-xl outline-none"
      >
        <div className="mb-2 text-xs font-medium uppercase tracking-wide text-gray-500">
          Step {stepIndex + 1} of {ONBOARDING_TOUR_STEPS.length}
        </div>
        <h2 id="onboarding-tour-title" className="text-lg font-semibold text-gray-900">
          {step.title}
        </h2>
        <p id="onboarding-tour-description" className="mt-2 text-sm text-gray-600">
          {step.description}
        </p>
        <div className="mt-6 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={handleSkip}
            className="text-sm text-gray-500 hover:text-gray-700"
          >
            Skip tour
          </button>
          <div className="flex gap-2">
            {stepIndex > 0 && (
              <button
                type="button"
                onClick={() => setStepIndex((i) => i - 1)}
                className="rounded border border-gray-300 px-3 py-1.5 text-sm text-gray-700 hover:bg-gray-50"
              >
                Back
              </button>
            )}
            <button
              type="button"
              onClick={handleNext}
              className="rounded bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-700"
            >
              {isLast ? 'Finish' : 'Next'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

interface HelpMenuProps {
  /** Whether the current user is a first-time user who should see the tour automatically. */
  isFirstLogin?: boolean;
}

const HelpMenu: React.FC<HelpMenuProps> = ({ isFirstLogin = false }) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const [tourOpen, setTourOpen] = useState(false);
  const [tourStartStep, setTourStartStep] = useState(0);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const state = readTourState();
    if (isFirstLogin && state.status === 'not_started') {
      setTourStartStep(0);
      setTourOpen(true);
      writeTourState({ status: 'in_progress', stepIndex: 0 });
    }
  }, [isFirstLogin]);

  useEffect(() => {
    if (!menuOpen) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [menuOpen]);

  const handleResumeTour = useCallback(() => {
    const state = readTourState();
    const startStep =
      state.status === 'completed'
        ? 0
        : Math.min(state.stepIndex, ONBOARDING_TOUR_STEPS.length - 1);
    setTourStartStep(startStep);
    setTourOpen(true);
    setMenuOpen(false);
    writeTourState({ status: 'in_progress', stepIndex: startStep });
  }, []);

  const handleTourClose = useCallback((completed: boolean, stepIndex: number) => {
    setTourOpen(false);
    if (completed) {
      writeTourState({ status: 'completed', stepIndex: ONBOARDING_TOUR_STEPS.length - 1 });
    } else {
      writeTourState({ status: 'skipped', stepIndex });
    }
  }, []);

  const tourLabel = useMemo(() => {
    const state = readTourState();
    if (state.status === 'completed') return 'Replay onboarding tour';
    if (state.status === 'in_progress' || state.status === 'skipped') {
      return 'Resume onboarding tour';
    }
    return 'Start onboarding tour';
  }, [menuOpen, tourOpen]);

  return (
    <div className="relative" ref={menuRef}>
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={menuOpen}
        onClick={() => setMenuOpen((open) => !open)}
        className="rounded-md px-3 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-100"
      >
        Help
      </button>
      {menuOpen && (
        <div
          role="menu"
          className="absolute right-0 z-40 mt-2 w-56 rounded-md border border-gray-200 bg-white py-1 shadow-lg"
        >
          <button
            type="button"
            role="menuitem"
            onClick={handleResumeTour}
            className="block w-full px-4 py-2 text-left text-sm text-gray-700 hover:bg-gray-100"
          >
            {tourLabel}
          </button>
        </div>
      )}
      <OnboardingTour
        open={tourOpen}
        initialStep={tourStartStep}
        onClose={handleTourClose}
      />
    </div>
  );
};

export default HelpMenu;
