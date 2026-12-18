import { useMemo } from 'react';

export type PasswordStrengthLevel = 'weak' | 'fair' | 'strong' | 'very-strong';

export interface PasswordRequirement {
  id: string;
  label: string;
  met: boolean;
}

export interface PasswordStrengthResult {
  level: PasswordStrengthLevel;
  label: string;
  score: number;
  requirements: PasswordRequirement[];
}

export interface PasswordStrengthMeterProps {
  password: string;
  className?: string;
}

const LEVEL_LABELS: Record<PasswordStrengthLevel, string> = {
  weak: 'Weak',
  fair: 'Fair',
  strong: 'Strong',
  'very-strong': 'Very strong',
};

const LEVEL_COLORS: Record<PasswordStrengthLevel, string> = {
  weak: 'bg-red-500',
  fair: 'bg-amber-500',
  strong: 'bg-blue-500',
  'very-strong': 'bg-green-500',
};

const LEVEL_TEXT_COLORS: Record<PasswordStrengthLevel, string> = {
  weak: 'text-red-600',
  fair: 'text-amber-600',
  strong: 'text-blue-600',
  'very-strong': 'text-green-600',
};

export function evaluatePasswordStrength(password: string): PasswordStrengthResult {
  const requirements: PasswordRequirement[] = [
    { id: 'length', label: 'At least 8 characters', met: password.length >= 8 },
    { id: 'lowercase', label: 'One lowercase letter', met: /[a-z]/.test(password) },
    { id: 'uppercase', label: 'One uppercase letter', met: /[A-Z]/.test(password) },
    { id: 'number', label: 'One number', met: /\d/.test(password) },
    { id: 'symbol', label: 'One special character', met: /[^A-Za-z0-9]/.test(password) },
  ];

  const metCount = requirements.filter((r) => r.met).length;

  let level: PasswordStrengthLevel;
  if (metCount <= 2) level = 'weak';
  else if (metCount === 3) level = 'fair';
  else if (metCount === 4) level = 'strong';
  else level = 'very-strong';

  return {
    level,
    label: LEVEL_LABELS[level],
    score: metCount,
    requirements,
  };
}

export default function PasswordStrengthMeter({ password, className = '' }: PasswordStrengthMeterProps) {
  const result = useMemo(() => evaluatePasswordStrength(password), [password]);
  const total = result.requirements.length;
  const filled = password ? result.score : 0;

  return (
    <div className={`space-y-2 ${className}`}>
      <div className="flex items-center justify-between gap-2">
        <div className="flex flex-1 gap-1" aria-hidden="true">
          {Array.from({ length: total }).map((_, index) => (
            <span
              key={index}
              className={`h-1.5 flex-1 rounded-full transition-colors ${
                index < filled ? LEVEL_COLORS[result.level] : 'bg-gray-200'
              }`}
            />
          ))}
        </div>
        {password && (
          <span className={`text-xs font-semibold ${LEVEL_TEXT_COLORS[result.level]}`}>
            {result.label}
          </span>
        )}
      </div>

      <div role="status" aria-live="polite" className="sr-only">
        {password ? `Password strength: ${result.label}` : ''}
      </div>

      <ul className="space-y-1">
        {result.requirements.map((req) => (
          <li
            key={req.id}
            className={`flex items-center gap-1.5 text-xs ${
              req.met ? 'text-green-600' : 'text-gray-500'
            }`}
          >
            <span aria-hidden="true">{req.met ? '✓' : '○'}</span>
            <span>{req.label}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
