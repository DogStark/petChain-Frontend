import { useCallback, useEffect, useState } from 'react';

export interface OnboardingStep {
  id: string;
  title: string;
  description: string;
  target: string;
  optional?: boolean;
}

export const ONBOARDING_STEPS: OnboardingStep[] = [
  {
    id: 'add-pet',
    title: 'Add your first pet',
    description: 'Create a profile for your pet so you can track its health and records.',
    target: '[data-tour="add-pet"]',
  },
  {
    id: 'upload-photo',
    title: 'Upload a photo',
    description: 'Add a photo to your pet profile to make it easy to identify.',
    target: '[data-tour="upload-photo"]',
  },
  {
    id: 'add-vaccination',
    title: 'Add a vaccination',
    description: 'Record your pet\'s first vaccination to keep its health history up to date.',
    target: '[data-tour="add-vaccination"]',
  },
  {
    id: 'setup-qr-tag',
    title: 'Set up a QR tag',
    description: 'Generate a QR tag so anyone who finds your pet can contact you.',
    target: '[data-tour="setup-qr-tag"]',
  },
  {
    id: 'link-wallet',
    title: 'Link your wallet',
    description: 'Optionally connect a wallet to store your pet\'s records securely.',
    target: '[data-tour="link-wallet"]',
    optional: true,
  },
];

const STORAGE_KEY = 'pawchain:onboarding';

interface OnboardingState {
  completed: boolean;
  skipped: boolean;
  currentStep: number;
}

const DEFAULT_STATE: OnboardingState = {
  completed: false,
  skipped: false,
  currentStep: 0,
};

function readState(): OnboardingState {
  if (typeof window === 'undefined') return DEFAULT_STATE;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_STATE;
    const parsed = JSON.parse(raw) as Partial<OnboardingState>;
    return {
      completed: Boolean(parsed.completed),
      skipped: Boolean(parsed.skipped),
      currentStep: typeof parsed.currentStep === 'number' ? parsed.currentStep : 0,
    };
  } catch {
    return DEFAULT_STATE;
  }
}

function writeState(state: OnboardingState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage failures (private mode, quota, etc.)
  }
}

export interface UseOnboardingResult {
  isActive: boolean;
  isCompleted: boolean;
  currentStep: OnboardingStep | null;
  currentStepIndex: number;
  totalSteps: number;
  start: () => void;
  next: () => void;
  previous: () => void;
  skip: () => void;
  complete: () => void;
  reset: () => void;
}

export function useOnboarding(isFirstLogin = false): UseOnboardingResult {
  const [state, setState] = useState<OnboardingState>(() => readState());
  const [isActive, setIsActive] = useState(false);

  // Trigger automatically on first login for newly registered users.
  useEffect(() => {
    if (isFirstLogin && !state.completed && !state.skipped) {
      setIsActive(true);
    }
  }, [isFirstLogin, state.completed, state.skipped]);

  const persist = useCallback((next: OnboardingState) => {
    setState(next);
    writeState(next);
  }, []);

  const start = useCallback(() => {
    setIsActive(true);
  }, []);

  const next = useCallback(() => {
    setState((prev) => {
      const nextIndex = prev.currentStep + 1;
      if (nextIndex >= ONBOARDING_STEPS.length) {
        const done: OnboardingState = { completed: true, skipped: false, currentStep: 0 };
        writeState(done);
        setIsActive(false);
        return done;
      }
      const updated: OnboardingState = { ...prev, currentStep: nextIndex };
      writeState(updated);
      return updated;
    });
  }, []);

  const previous = useCallback(() => {
    setState((prev) => {
      const prevIndex = Math.max(0, prev.currentStep - 1);
      const updated: OnboardingState = { ...prev, currentStep: prevIndex };
      writeState(updated);
      return updated;
    });
  }, []);

  const skip = useCallback(() => {
    setIsActive(false);
    persist({ ...state, skipped: true });
  }, [persist, state]);

  const complete = useCallback(() => {
    setIsActive(false);
    persist({ completed: true, skipped: false, currentStep: 0 });
  }, [persist]);

  const reset = useCallback(() => {
    persist(DEFAULT_STATE);
    setIsActive(true);
  }, [persist]);

  const currentStep =
    isActive && state.currentStep < ONBOARDING_STEPS.length
      ? ONBOARDING_STEPS[state.currentStep]
      : null;

  return {
    isActive,
    isCompleted: state.completed,
    currentStep,
    currentStepIndex: state.currentStep,
    totalSteps: ONBOARDING_STEPS.length,
    start,
    next,
    previous,
    skip,
    complete,
    reset,
  };
}

export default useOnboarding;
