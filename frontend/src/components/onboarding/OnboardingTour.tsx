import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';

export interface OnboardingTourProps {
  /** Whether the tour should be shown. Typically true on first login. */
  open: boolean;
  /** Called when the tour is closed (completed or skipped). */
  onClose: (completed: boolean) => void;
  /** Optional: called when the user advances to a step, for persistence/resume. */
  onStepChange?: (stepIndex: number) => void;
  /** Optional: starting step index when resuming from the Help menu. */
  initialStep?: number;
}

interface TourStep {
  id: string;
  title: string;
  description: string;
  /** CSS selector for the element to spotlight. If absent, step is centered. */
  target?: string;
  optional?: boolean;
}

const STORAGE_KEY = 'onboarding_tour_state';

const STEPS: TourStep[] = [
  {
    id: 'add-pet',
    title: 'Add your first pet',
    description: 'Start by creating a profile for your pet so we can keep their records in one place.',
    target: '[data-tour="add-pet"]',
  },
  {
    id: 'upload-photo',
    title: 'Upload a photo',
    description: 'Add a photo to your pet profile so they are easy to recognize.',
    target: '[data-tour="upload-photo"]',
  },
  {
    id: 'add-vaccination',
    title: 'Add a vaccination',
    description: 'Record your pet\'s first vaccination to keep their health history up to date.',
    target: '[data-tour="add-vaccination"]',
  },
  {
    id: 'qr-tag',
    title: 'Set up a QR tag',
    description: 'Generate a QR tag so anyone who finds your pet can contact you quickly.',
    target: '[data-tour="qr-tag"]',
  },
  {
    id: 'link-wallet',
    title: 'Link your wallet (optional)',
    description: 'Connect a wallet to unlock on-chain pet identity features. You can skip this for now.',
    target: '[data-tour="link-wallet"]',
    optional: true,
  },
];

interface StoredTourState {
  completed: boolean;
  lastStep: number;
}

function readStoredState(): StoredTourState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { completed: false, lastStep: 0 };
    const parsed = JSON.parse(raw) as Partial<StoredTourState>;
    return {
      completed: Boolean(parsed.completed),
      lastStep: typeof parsed.lastStep === 'number' ? parsed.lastStep : 0,
    };
  } catch {
    return { completed: false, lastStep: 0 };
  }
}

function writeStoredState(state: StoredTourState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage failures (e.g. private mode).
  }
}

/**
 * Returns whether the onboarding tour should auto-trigger for this user.
 * Tour is shown once and not again after completion.
 */
export function shouldShowOnboardingTour(): boolean {
  return !readStoredState().completed;
}

/**
 * Returns the last step the user reached, for resuming from the Help menu.
 */
export function getOnboardingResumeStep(): number {
  return readStoredState().lastStep;
}

interface Rect {
  top: number;
  left: number;
  width: number;
  height: number;
}

const OnboardingTour: React.FC<OnboardingTourProps> = ({
  open,
  onClose,
  onStepChange,
  initialStep = 0,
}) => {
  const [stepIndex, setStepIndex] = useState<number>(initialStep);
  const [targetRect, setTargetRect] = useState<Rect | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);

  const step = STEPS[stepIndex];
  const isLast = stepIndex === STEPS.length - 1;

  useEffect(() => {
    if (open) {
      setStepIndex(Math.min(Math.max(initialStep, 0), STEPS.length - 1));
    }
  }, [open, initialStep]);

  const measureTarget = useCallback(() => {
    if (!step?.target) {
      setTargetRect(null);
      return;
    }
    const el = document.querySelector(step.target) as HTMLElement | null;
    if (!el) {
      setTargetRect(null);
      return;
    }
    const rect = el.getBoundingClientRect();
    setTargetRect({
      top: rect.top,
      left: rect.left,
      width: rect.width,
      height: rect.height,
    });
  }, [step]);

  useEffect(() => {
    if (!open) return;
    measureTarget();
    window.addEventListener('resize', measureTarget);
    window.addEventListener('scroll', measureTarget, true);
    return () => {
      window.removeEventListener('resize', measureTarget);
      window.removeEventListener('scroll', measureTarget, true);
    };
  }, [open, measureTarget]);

  useEffect(() => {
    if (!open) return;
    onStepChange?.(stepIndex);
    writeStoredState({ completed: false, lastStep: stepIndex });
  }, [open, stepIndex, onStepChange]);

  useEffect(() => {
    if (open) {
      dialogRef.current?.focus();
    }
  }, [open, stepIndex]);

  const handleNext = useCallback(() => {
    if (isLast) {
      writeStoredState({ completed: true, lastStep: STEPS.length - 1 });
      onClose(true);
      return;
    }
    setStepIndex((i) => Math.min(i + 1, STEPS.length - 1));
  }, [isLast, onClose]);

  const handleBack = useCallback(() => {
    setStepIndex((i) => Math.max(i - 1, 0));
  }, []);

  const handleSkip = useCallback(() => {
    writeStoredState({ completed: false, lastStep: stepIndex });
    onClose(false);
  }, [onClose, stepIndex]);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        handleSkip();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        handleNext();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        handleBack();
      }
    },
    [handleNext, handleBack, handleSkip],
  );

  const tooltipStyle = useMemo<React.CSSProperties>(() => {
    if (!targetRect) {
      return {
        position: 'fixed',
        top: '50%',
        left: '50%',
        transform: 'translate(-50%, -50%)',
      };
    }
    const tooltipWidth = 320;
    const margin = 12;
    const left = Math.min(
      Math.max(targetRect.left + targetRect.width / 2 - tooltipWidth / 2, margin),
      window.innerWidth - tooltipWidth - margin,
    );
    const belowTop = targetRect.top + targetRect.height + margin;
    const top = belowTop + 180 < window.innerHeight ? belowTop : Math.max(targetRect.top - 180, margin);
    return { position: 'fixed', top, left, width: tooltipWidth };
  }, [targetRect]);

  if (!open || !step) return null;

  return (
    <div
      className="onboarding-tour"
      role="dialog"
      aria-modal="true"
      aria-labelledby="onboarding-tour-title"
      aria-describedby="onboarding-tour-description"
      onKeyDown={handleKeyDown}
      style={{ position: 'fixed', inset: 0, zIndex: 1000 }}
    >
      {/* Backdrop */}
      <div
        className="onboarding-tour__backdrop"
        onClick={handleSkip}
        style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)' }}
      />

      {/* Spotlight */}
      {targetRect && (
        <div
          className="onboarding-tour__spotlight"
          aria-hidden="true"
          style={{
            position: 'fixed',
            top: targetRect.top - 6,
            left: targetRect.left - 6,
            width: targetRect.width + 12,
            height: targetRect.height + 12,
            borderRadius: 8,
            boxShadow: '0 0 0 9999px rgba(0,0,0,0.6)',
            pointerEvents: 'none',
            transition: 'all 0.2s ease',
          }}
        />
      )}

      {/* Tooltip */}
      <div
        ref={dialogRef}
        tabIndex={-1}
        className="onboarding-tour__tooltip"
        style={{
          ...tooltipStyle,
          background: '#fff',
          borderRadius: 8,
          padding: 16,
          boxShadow: '0 4px 24px rgba(0,0,0,0.2)',
          outline: 'none',
        }}
      >
        <div className="onboarding-tour__progress" aria-live="polite">
          Step {stepIndex + 1} of {STEPS.length}
        </div>
        <h2 id="onboarding-tour-title" style={{ margin: '8px 0' }}>
          {step.title}
        </h2>
        <p id="onboarding-tour-description" style={{ margin: '0 0 16px' }}>
          {step.description}
        </p>
        <div className="onboarding-tour__actions" style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
          <button type="button" onClick={handleSkip}>
            Skip tour
          </button>
          {stepIndex > 0 && (
            <button type="button" onClick={handleBack}>
              Back
            </button>
          )}
          <button type="button" onClick={handleNext}>
            {isLast ? 'Finish' : step.optional ? 'Skip step' : 'Next'}
          </button>
        </div>
      </div>
    </div>
  );
};

export default OnboardingTour;
