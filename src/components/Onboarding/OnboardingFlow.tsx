import React, { useState } from 'react';
import {
  CheckCircle,
  ArrowRight,
  ArrowLeft,
  X,
  Sparkles,
  User,
  PawPrint,
  Bell,
  Compass,
  BarChart2,
  Search,
  Shield,
} from 'lucide-react';
import {
  OnboardingStatus,
  OnboardingStepId,
  OnboardingAnalytics,
  ONBOARDING_STEP_IDS,
} from '../../lib/api/userAPI';
import styles from './OnboardingFlow.module.css';

interface OnboardingFlowProps {
  status: OnboardingStatus;
  analytics?: OnboardingAnalytics;
  onCompleteStep: (stepId: OnboardingStepId) => Promise<OnboardingStatus>;
  onSkip: () => Promise<void>;
  onFinish: () => void;
}

interface ChecklistItem {
  id: OnboardingStepId;
  label: string;
  description: string;
  completed: boolean;
}

interface ChecklistState {
  items: ChecklistItem[];
  dismissed: boolean;
  allComplete: boolean;
}

const STEP_LABELS: Record<OnboardingStepId, string> = {
  welcome: 'Welcome',
  profile_setup: 'Profile',
  add_pet: 'Your Pet',
  notifications: 'Alerts',
  explore: 'Explore',
};

const STEP_DESCRIPTIONS: Record<OnboardingStepId, string> = {
  welcome: 'Get oriented with PetChain',
  profile_setup: 'Complete your profile details',
  add_pet: 'Add your first pet',
  notifications: 'Set up wallet and alerts',
  explore: 'Explore the dashboard',
};

const STEPS: { id: OnboardingStepId; label: string }[] = ONBOARDING_STEP_IDS.map((id) => ({
  id,
  label: STEP_LABELS[id],
}));

/** Pulls a human-readable message out of an unknown error, falling back to a default. */
function getErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message) return err.message;
  if (typeof err === 'string' && err) return err;
  return fallback;
}

function buildChecklist(completedSteps: OnboardingStepId[]): ChecklistState {
  const items: ChecklistItem[] = ONBOARDING_STEP_IDS.map((id) => ({
    id,
    label: STEP_LABELS[id],
    description: STEP_DESCRIPTIONS[id],
    completed: completedSteps.includes(id),
  }));
  return {
    items,
    dismissed: false,
    allComplete: items.every((item) => item.completed),
  };
}

export const OnboardingFlow: React.FC<OnboardingFlowProps> = ({
  status,
  analytics,
  onCompleteStep,
  onSkip,
  onFinish,
}) => {
  const initialIndex = Math.max(
    0,
    STEPS.findIndex((s) => s.id === status.currentStep)
  );
  const [currentIndex, setCurrentIndex] = useState(initialIndex);
  const [completedSteps, setCompletedSteps] = useState<OnboardingStepId[]>(status.completedSteps);
  const [completing, setCompleting] = useState(false);
  const [skipping, setSkipping] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [finished, setFinished] = useState(false);
  const [checklist, setChecklist] = useState<ChecklistState>(() =>
    buildChecklist(status.completedSteps)
  );

  const currentStep = STEPS[currentIndex];
  const isLastStep = currentIndex === STEPS.length - 1;
  const progressPercent = Math.round((completedSteps.length / STEPS.length) * 100);

  const handleNext = async () => {
    setError(null);
    setCompleting(true);
    try {
      const updated = await onCompleteStep(currentStep.id);
      setCompletedSteps(updated.completedSteps);
      setChecklist(buildChecklist(updated.completedSteps));
      if (isLastStep) {
        setFinished(true);
      } else {
        setCurrentIndex((i) => i + 1);
      }
    } catch (err) {
      setError(
        getErrorMessage(err, 'Failed to save progress. Please check your connection and try again.')
      );
    } finally {
      setCompleting(false);
    }
  };

  const handleBack = () => {
    if (currentIndex > 0) {
      setError(null);
      setCurrentIndex((i) => i - 1);
    }
  };

  const handleSkip = async () => {
    setSkipping(true);
    setError(null);
    try {
      await onSkip();
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to skip setup. Please try again.'));
      setSkipping(false);
    }
  };

  const handleDismissChecklist = () => {
    if (!checklist.allComplete) return;
    setChecklist((prev) => ({ ...prev, dismissed: true }));
  };

  if (finished) {
    return (
      <div className={styles.container}>
        <div className={styles.completionScreen}>
          <div className={styles.completionIcon}>
            <CheckCircle size={56} color="#10b981" />
          </div>
          <h2 className={styles.completionTitle}>You&apos;re all set!</h2>
          <p className={styles.completionSubtitle}>
            Welcome to PetChain. Your pet&apos;s health records are now secured on the blockchain.
          </p>

          {!checklist.dismissed && (
            <section
              className={styles.checklist}
              aria-label="Getting started checklist"
            >
              <div className={styles.checklistHeader}>
                <h3 className={styles.checklistTitle}>Getting started</h3>
                {checklist.allComplete && (
                  <button
                    className={styles.dismissBtn}
                    onClick={handleDismissChecklist}
                    aria-label="Dismiss getting started checklist"
                  >
                    <X size={14} /> Dismiss
                  </button>
                )}
              </div>
              <ul className={styles.checklistItems}>
                {checklist.items.map((item) => (
                  <li
                    key={item.id}
                    className={[
                      styles.checklistItem,
                      item.completed ? styles.checklistItemDone : '',
                    ]
                      .filter(Boolean)
                      .join(' ')}
                  >
                    <span
                      className={styles.checklistIcon}
                      aria-hidden="true"
                    >
                      {item.completed ? (
                        <CheckCircle size={16} color="#10b981" />
                      ) : (
                        <span className={styles.checklistPending} />
                      )}
                    </span>
                    <span className={styles.checklistText}>
                      <strong>{item.label}</strong>
                      <span className={styles.checklistDescription}>
                        {item.description}
                      </span>
                    </span>
                    <span className={styles.srOnly}>
                      {item.completed ? 'Completed' : 'Not completed'}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {analytics && (
            <div className={styles.analyticsPanel}>
              <h3 className={styles.analyticsPanelTitle}>
                <BarChart2 size={16} /> Onboarding Insights
              </h3>
              <div className={styles.analyticsGrid}>
                <div className={styles.analyticsStat}>
                  <span className={styles.analyticsValue}>{analytics.totalCompleted}</span>
                  <span className={styles.analyticsLabel}>Completed</span>
                </div>
                <div className={styles.analyticsStat}>
                  <span className={styles.analyticsValue}>
                    {Math.round(analytics.completionRate * 100)}%
                  </span>
                  <span className={styles.analyticsLabel}>Completion rate</span>
                </div>
                <div className={styles.analyticsStat}>
                  <span className={styles.analyticsValue}>
                    {Math.round(analytics.averageTimeToCompleteMs / 60000)}m
                  </span>
                  <span className={styles.analyticsLabel}>Avg. time</span>
                </div>
                <div className={styles.analyticsStat}>
                  <span className={styles.analyticsValue}>{analytics.totalSkipped}</span>
                  <span className={styles.analyticsLabel}>Skipped setup</span>
                </div>
              </div>
            </div>
          )}

          <button className={styles.finishBtn} onClick={onFinish}>
            Go to Dashboard <ArrowRight size={16} className="rtl-flip" />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className={styles.container}>
      <button
        className={styles.skipBtn}
        onClick={handleSkip}
        disabled={skipping || completing}
        aria-label="Skip onboarding setup"
      >
        <X size={14} />
        {skipping ? 'Skipping…' : 'Skip setup'}
      </button>

      {/* Step indicators */}
      <div className={styles.progressSection}>
        <div className={styles.stepIndicators}>
          {STEPS.map((step, idx) => {
            const isDone = completedSteps.includes(step.id);
            const isActive = idx === currentIndex;
            return (
              <React.Fragment key={step.id}>
                <div
                  className={[
                    styles.stepDot,
                    isActive ? styles.stepDotActive : '',
                    isDone ? styles.stepDotDone : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                  aria-label={`Step ${idx + 1}: ${step.label}`}
                >
                  {isDone ? <CheckCircle size={14} /> : idx + 1}
                </div>
                {idx < STEPS.length - 1 && (
                  <div
                    className={[
                      styles.stepConnector,
                      idx < currentIndex ? styles.stepConnectorDone : '',
                    ]
                      .filter(Boolean)
                      .join(' ')}
                  />
                )}
              </React.Fragment>
            );
          })}
        </div>
        <div className={styles.progressBar} role="progressbar" aria-valuenow={progressPercent}>
          <div className={styles.progressFill} style={{ width: `${progressPercent}%` }} />
        </div>
        <p className={styles.progressText}>
          Step {currentIndex + 1} of {STEPS.length} &mdash;{' '}
          <strong>{STEPS[currentIndex].label}</strong>
        </p>
      </div>

      {/* Step content */}
      <div className={styles.stepContent}>
        {currentStep.id === 'welcome' && <WelcomeStep />}
        {currentStep.id === 'profile_setup' && <ProfileSetupStep />}
        {currentStep.id === 'add_pet' && <AddPetStep />}
        {currentStep.id === 'notifications' && <NotificationsStep />}
        {currentStep.id === 'explore' && <ExploreStep />}
      </div>

      {error && (
        <div className={styles.error} role="alert">
          {error}
        </div>
      )}

      {/* Navigation */}
      <div className={styles.navigation}>
        <button
          className={styles.backBtn}
          onClick={handleBack}
          disabled={currentIndex === 0 || completing}
          aria-label="Go to previous step"
        >
          <ArrowLeft size={16} className="rtl-flip" /> Back
        </button>
        <button
          className={styles.nextBtn}
          onClick={handleNext}
          disabled={completing}
          aria-label={isLastStep ? 'Finish onboarding' : 'Continue to next step'}
        >
          {completing ? 'Saving…' : isLastStep ? 'Finish' : 'Continue'}
          <ArrowRight size={16} className="rtl-flip" />
        </button>
      </div>
    </div>
  );
};

const WelcomeStep: React.FC = () => (
  <div className={styles.stepBody}>
    <Sparkles size={32} className={styles.stepIcon} />
    <h2 className={styles.stepTitle}>Welcome to PetChain</h2>
    <p className={styles.stepDescription}>
      Let&apos;s get your account set up in a few quick steps.
    </p>
  </div>
);

const ProfileSetupStep: React.FC = () => (
  <div className={styles.stepBody}>
    <User size={32} className={styles.stepIcon} />
    <h2 className={styles.stepTitle}>Complete your profile</h2>
    <p className={styles.stepDescription}>
      Add your name and contact details so we can personalize your experience.
    </p>
  </div>
);

const AddPetStep: React.FC = () => (
  <div className={styles.stepBody}>
    <PawPrint size={32} className={styles.stepIcon} />
    <h2 className={styles.stepTitle}>Add your first pet</h2>
    <p className={styles.stepDescription}>
      Register your pet to start tracking health records on-chain.
    </p>
  </div>
);

const NotificationsStep: React.FC = () => (
  <div className={styles.stepBody}>
    <Bell size={32} className={styles.stepIcon} />
    <h2 className={styles.stepTitle}>Set up wallet &amp; alerts</h2>
    <p className={styles.stepDescription}>
      Connect your wallet and choose how you want to be notified.
    </p>
  </div>
);

const ExploreStep: React.FC = () => (
  <div className={styles.stepBody}>
    <Compass size={32} className={styles.stepIcon} />
    <h2 className={styles.stepTitle}>Explore PetChain</h2>
    <p className={styles.stepDescription}>
      Discover records, sharing, and insights from your dashboard.
    </p>
  </div>
);
