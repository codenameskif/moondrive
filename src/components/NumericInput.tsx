import React, { useEffect, useRef, useState } from 'react';

interface NumericInputProps {
  value: number;
  onChange: (nextVal: number) => void;
  min?: number;
  max?: number;
  fallback?: number;
  integer?: boolean;
  className?: string;
  placeholder?: string;
  title?: string;
  ariaLabel?: string;
  disabled?: boolean;
}

export const NumericInput: React.FC<NumericInputProps> = ({
  value,
  onChange,
  min,
  max,
  fallback,
  integer = false,
  className = '',
  placeholder,
  title,
  ariaLabel,
  disabled = false,
}) => {
  const [draft, setDraft] = useState<string>(() => (Number.isFinite(value) ? String(value) : ''));
  const focusedRef = useRef<boolean>(false);

  useEffect(() => {
    if (!focusedRef.current) {
      setDraft(Number.isFinite(value) ? String(value) : '');
    }
  }, [value]);

  const clampFinal = (rawNum: number): number => {
    let result = integer ? Math.round(rawNum) : rawNum;
    if (min !== undefined) result = Math.max(min, result);
    if (max !== undefined) result = Math.min(max, result);
    return result;
  };

  const commitDraft = (rawText: string) => {
    const trimmed = rawText.trim().replace(',', '.');
    const parsed = trimmed === '' || trimmed === '-' ? NaN : Number(trimmed);
    const base = Number.isFinite(parsed)
      ? parsed
      : fallback !== undefined
        ? fallback
        : Number.isFinite(value)
          ? value
          : min ?? 0;
    const finalVal = clampFinal(base);
    setDraft(String(finalVal));
    if (finalVal !== value) {
      onChange(finalVal);
    }
  };

  return (
    <input
      type="text"
      inputMode={integer ? 'numeric' : 'decimal'}
      value={draft}
      placeholder={placeholder}
      title={title}
      aria-label={ariaLabel}
      disabled={disabled}
      onFocus={() => {
        focusedRef.current = true;
      }}
      onChange={(e) => {
        let next = e.target.value.replace(',', '.');
        const allowNegative = min !== undefined && min < 0;
        const pattern = integer
          ? allowNegative
            ? /^-?\d*$/
            : /^\d*$/
          : allowNegative
            ? /^-?\d*(?:\.\d*)?$/
            : /^\d*(?:\.\d*)?$/;

        if (!pattern.test(next)) return;

        if (/^-?0\d/.test(next)) {
          next = next.startsWith('-')
            ? `-${next.slice(1).replace(/^0+(?=\d)/, '')}`
            : next.replace(/^0+(?=\d)/, '');
        }

        setDraft(next);

        if (next === '' || next === '-' || next.endsWith('.') || next === '-.') {
          return;
        }
        const parsed = Number(next);
        if (!Number.isFinite(parsed)) return;
        const rounded = integer ? Math.round(parsed) : parsed;
        if (
          (min === undefined || rounded >= min) &&
          (max === undefined || rounded <= max)
        ) {
          onChange(rounded);
        }
      }}
      onBlur={() => {
        focusedRef.current = false;
        commitDraft(draft);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.currentTarget.blur();
        }
      }}
      className={className}
    />
  );
};
