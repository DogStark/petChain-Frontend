import React from 'react';
import { ReferenceRange } from '@/types/lab-results';

export type RangePosition = 'low' | 'normal' | 'high';

interface ReferenceRangeBarProps {
  value: number;
  referenceRange: ReferenceRange;
}

// Fixed visual proportions: low zone 0–25%, normal zone 25–75%, high zone 75–100%.
const LOW_ZONE_END = 25;
const NORMAL_ZONE_END = 75;

export function getRangePosition(value: number, range: Pick<ReferenceRange, 'min' | 'max'>): RangePosition {
  if (value < range.min) return 'low';
  if (value > range.max) return 'high';
  return 'normal';
}

/** Maps a value onto the bar (0–100%). Values outside the range are clamped to the bar edges. */
export function getMarkerPercent(value: number, range: Pick<ReferenceRange, 'min' | 'max'>): number {
  const span = range.max - range.min;
  const raw = LOW_ZONE_END + ((value - range.min) / span) * (NORMAL_ZONE_END - LOW_ZONE_END);
  return Math.min(100, Math.max(0, raw));
}

export function isRenderableRange(value: number, range?: ReferenceRange): range is ReferenceRange {
  return (
    !!range &&
    Number.isFinite(value) &&
    Number.isFinite(range.min) &&
    Number.isFinite(range.max) &&
    range.max > range.min
  );
}

const POSITION_TEXT: Record<RangePosition, string> = {
  low: 'below',
  normal: 'within',
  high: 'above',
};

export default function ReferenceRangeBar({ value, referenceRange }: ReferenceRangeBarProps) {
  const unit = referenceRange.unit?.trim() ?? '';
  const position = getRangePosition(value, referenceRange);
  const markerLeft = getMarkerPercent(value, referenceRange);
  const rangeText = `${referenceRange.min} to ${referenceRange.max}${unit ? ` ${unit}` : ''}`;
  const valueText = `${value}${unit ? ` ${unit}` : ''}`;

  return (
    <div
      className="mt-3"
      role="img"
      aria-label={`Value ${valueText} is ${POSITION_TEXT[position]} the reference range of ${rangeText}`}
    >
      <div className="relative h-2.5" aria-hidden="true">
        <div className="absolute inset-0 flex overflow-hidden rounded-full">
          <div className="h-full bg-blue-100" style={{ width: `${LOW_ZONE_END}%` }} />
          <div className="h-full bg-green-200" style={{ width: `${NORMAL_ZONE_END - LOW_ZONE_END}%` }} />
          <div className="h-full bg-red-100" style={{ width: `${100 - NORMAL_ZONE_END}%` }} />
        </div>
        <div
          className="absolute top-1/2 w-3.5 h-3.5 -translate-y-1/2 rounded-full bg-gray-900 ring-2 ring-white shadow"
          style={{ left: `calc(${markerLeft}% - 7px)` }}
        />
      </div>
      <div className="flex justify-between mt-1 text-[11px] text-gray-600" aria-hidden="true">
        <span>Low</span>
        <span>Normal {rangeText}</span>
        <span>High</span>
      </div>
    </div>
  );
}
