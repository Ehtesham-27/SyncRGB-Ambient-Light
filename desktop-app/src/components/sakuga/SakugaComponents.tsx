import React, {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
} from 'react';
import type {
  SakugaButtonElement,
  SakugaCheckboxElement,
  SakugaInputElement,
  SakugaProgressElement,
  SakugaRadioElement,
  SakugaRatingElement,
  SakugaSliderElement,
  SakugaTabsElement,
  SakugaToastElement,
  SakugaToggleElement,
  SakugaTooltipElement,
} from '../../types/sakuga';

export interface SakugaButtonHandle {
  done: (ms?: number) => void;
  impact: () => void;
}

export interface SakugaButtonProps {
  children: React.ReactNode;
  variant?: 'primary' | 'secondary';
  type?: 'button' | 'submit' | 'reset';
  disabled?: boolean;
  compact?: boolean;
  className?: string;
  onClick?: (e: MouseEvent) => void;
}

export const SakugaButton = forwardRef<SakugaButtonHandle, SakugaButtonProps>(
  ({ children, variant = 'primary', type = 'button', disabled = false, compact = false, className = '', onClick }, ref) => {
    const elRef = useRef<SakugaButtonElement | null>(null);

    useImperativeHandle(ref, () => ({
      done: (ms?: number) => elRef.current?.done?.(ms),
      impact: () => elRef.current?.impact?.(),
    }));

    useEffect(() => {
      const el = elRef.current;
      if (!el) return;
      el.disabled = disabled;
    }, [disabled]);

    useEffect(() => {
      const el = elRef.current;
      if (!el || !onClick) return;
      const handler = (e: Event) => {
        if (el.disabled) return;
        onClick(e as MouseEvent);
      };
      el.addEventListener('click', handler);
      return () => el.removeEventListener('click', handler);
    }, [onClick]);

    return (
      <span className={`${compact ? 'sakuga-btn-sm' : ''} inline-block ${className}`}>
        <sakuga-button
          ref={elRef}
          variant={variant}
          type={type}
          disabled={disabled ? true : undefined}
        >
          {children}
        </sakuga-button>
      </span>
    );
  }
);
SakugaButton.displayName = 'SakugaButton';

export interface SakugaToggleProps {
  checked: boolean;
  label: string;
  disabled?: boolean;
  compact?: boolean;
  name?: string;
  className?: string;
  onChange: (checked: boolean) => void;
}

export const SakugaToggle: React.FC<SakugaToggleProps> = ({
  checked,
  label,
  disabled = false,
  compact = true,
  name,
  className = '',
  onChange,
}) => {
  const elRef = useRef<SakugaToggleElement | null>(null);
  const latestOnChange = useRef(onChange);
  latestOnChange.current = onChange;

  useEffect(() => {
    const el = elRef.current;
    if (!el) return;
    if (el.checked !== checked) {
      el.checked = checked;
    }
    el.disabled = disabled;
  }, [checked, disabled]);

  useEffect(() => {
    const el = elRef.current;
    if (!el) return;
    const handler = () => {
      latestOnChange.current(Boolean(el.checked));
    };
    el.addEventListener('change', handler);
    return () => el.removeEventListener('change', handler);
  }, []);

  const node = (
    <sakuga-toggle
      ref={elRef}
      label={label}
      name={name}
      checked={checked ? true : undefined}
      disabled={disabled ? true : undefined}
    />
  );

  if (compact) {
    return <span className={`sakuga-toggle-compact ${className}`}>{node}</span>;
  }
  return <span className={`inline-block ${className}`}>{node}</span>;
};

export interface SakugaSliderProps {
  value: number;
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  label: string;
  disabled?: boolean;
  width?: string;
  className?: string;
  onInput?: (value: number) => void;
  onChange: (value: number) => void;
}

export const SakugaSlider: React.FC<SakugaSliderProps> = ({
  value,
  min = 0,
  max = 100,
  step = 1,
  unit = '',
  label,
  disabled = false,
  width = '100%',
  className = '',
  onInput,
  onChange,
}) => {
  const elRef = useRef<SakugaSliderElement | null>(null);
  const latestOnInput = useRef(onInput);
  const latestOnChange = useRef(onChange);
  latestOnInput.current = onInput;
  latestOnChange.current = onChange;

  useEffect(() => {
    const el = elRef.current;
    if (!el) return;
    if (Number(el.value) !== value) {
      el.value = String(value);
    }
    el.disabled = disabled;
  }, [value, disabled]);

  useEffect(() => {
    const el = elRef.current;
    if (!el) return;
    const handleInput = () => {
      const n = Number(el.value);
      if (Number.isFinite(n)) latestOnInput.current?.(n);
    };
    const handleChange = () => {
      const n = Number(el.value);
      if (Number.isFinite(n)) latestOnChange.current(n);
    };
    el.addEventListener('input', handleInput);
    el.addEventListener('change', handleChange);
    return () => {
      el.removeEventListener('input', handleInput);
      el.removeEventListener('change', handleChange);
    };
  }, []);

  return (
    <div
      className={`inline-block w-full ${className}`}
      style={{ '--sk-slider-width': width } as React.CSSProperties}
    >
      <sakuga-slider
        ref={elRef}
        label={label}
        min={String(min)}
        max={String(max)}
        step={String(step)}
        unit={unit}
        value={String(value)}
        disabled={disabled ? true : undefined}
      />
    </div>
  );
};

export interface SakugaCheckboxProps {
  checked: boolean;
  disabled?: boolean;
  children: React.ReactNode;
  className?: string;
  onChange: (checked: boolean) => void;
}

export const SakugaCheckbox: React.FC<SakugaCheckboxProps> = ({
  checked,
  disabled = false,
  children,
  className = '',
  onChange,
}) => {
  const elRef = useRef<SakugaCheckboxElement | null>(null);
  const latestOnChange = useRef(onChange);
  latestOnChange.current = onChange;

  useEffect(() => {
    const el = elRef.current;
    if (!el) return;
    if (el.checked !== checked) {
      el.checked = checked;
    }
    el.disabled = disabled;
  }, [checked, disabled]);

  useEffect(() => {
    const el = elRef.current;
    if (!el) return;
    const handler = () => latestOnChange.current(Boolean(el.checked));
    el.addEventListener('change', handler);
    return () => el.removeEventListener('change', handler);
  }, []);

  return (
    <span className={`inline-block ${className}`}>
      <sakuga-checkbox
        ref={elRef}
        checked={checked ? true : undefined}
        disabled={disabled ? true : undefined}
      >
        {children}
      </sakuga-checkbox>
    </span>
  );
};

export interface SakugaOption {
  value: string;
  label: string;
}

export interface SakugaRadioProps {
  label: string;
  value: string;
  options: SakugaOption[];
  disabled?: boolean;
  className?: string;
  onChange: (value: string) => void;
}

export const SakugaRadio: React.FC<SakugaRadioProps> = ({
  label,
  value,
  options,
  disabled = false,
  className = '',
  onChange,
}) => {
  const elRef = useRef<SakugaRadioElement | null>(null);
  const latestOnChange = useRef(onChange);
  latestOnChange.current = onChange;

  const optKey = options.map((o) => `${o.value}:${o.label}`).join('|');

  useEffect(() => {
    const el = elRef.current;
    if (!el) return;
    if (el.value !== value) {
      el.value = value;
    }
    el.disabled = disabled;
  }, [value, disabled, optKey]);

  useEffect(() => {
    const el = elRef.current;
    if (!el) return;
    const handler = () => latestOnChange.current(String(el.value));
    el.addEventListener('change', handler);
    return () => el.removeEventListener('change', handler);
  }, [optKey]);

  return (
    <div className={className} key={optKey}>
      <sakuga-radio
        ref={elRef}
        label={label}
        value={value}
        disabled={disabled ? true : undefined}
      >
        {options.map((opt) => (
          <option key={opt.value} value={opt.value} selected={opt.value === value}>
            {opt.label}
          </option>
        ))}
      </sakuga-radio>
    </div>
  );
};

export interface SakugaInputProps {
  label: string;
  value: string;
  placeholder?: string;
  type?: 'text' | 'email' | 'search' | 'url' | 'tel' | 'password';
  disabled?: boolean;
  width?: string;
  error?: string | null;
  className?: string;
  onInput?: (value: string) => void;
  onChange?: (value: string) => void;
}

export const SakugaInput: React.FC<SakugaInputProps> = ({
  label,
  value,
  placeholder = '',
  type = 'text',
  disabled = false,
  width = '100%',
  error = null,
  className = '',
  onInput,
  onChange,
}) => {
  const elRef = useRef<SakugaInputElement | null>(null);
  const latestInput = useRef(onInput);
  const latestChange = useRef(onChange);
  latestInput.current = onInput;
  latestChange.current = onChange;

  useEffect(() => {
    const el = elRef.current;
    if (!el) return;
    if (el.value !== value) {
      el.value = value;
    }
    el.disabled = disabled;
  }, [value, disabled]);

  useEffect(() => {
    const el = elRef.current;
    if (!el) return;
    const handleInput = () => latestInput.current?.(String(el.value ?? ''));
    const handleChange = () => latestChange.current?.(String(el.value ?? ''));
    el.addEventListener('input', handleInput);
    el.addEventListener('change', handleChange);
    return () => {
      el.removeEventListener('input', handleInput);
      el.removeEventListener('change', handleChange);
    };
  }, []);

  return (
    <div
      className={`flex flex-col gap-1.5 ${className}`}
      style={
        {
          '--sk-input-width': width,
          ...(error ? { '--sk-ink': '#fb7185' } : {}),
        } as React.CSSProperties
      }
    >
      <sakuga-input
        ref={elRef}
        label={label}
        placeholder={placeholder}
        type={type}
        value={value}
        disabled={disabled ? true : undefined}
      />
      {error && (
        <span className="text-xs font-medium text-rose-400" role="alert">
          {error}
        </span>
      )}
    </div>
  );
};

export interface SakugaTabsProps {
  label: string;
  options: SakugaOption[];
  value: string;
  className?: string;
  onChange: (value: string, index: number) => void;
}

export const SakugaTabs: React.FC<SakugaTabsProps> = ({
  label,
  options,
  value,
  className = '',
  onChange,
}) => {
  const elRef = useRef<SakugaTabsElement | null>(null);
  const latestOnChange = useRef(onChange);
  latestOnChange.current = onChange;

  const optKey = options.map((o) => `${o.value}:${o.label}`).join('|');
  const selectedIndex = Math.max(
    0,
    options.findIndex((o) => o.value === value)
  );

  useEffect(() => {
    const el = elRef.current;
    if (!el) return;
    if (el.selected !== selectedIndex) {
      el.selected = selectedIndex;
    }
  }, [selectedIndex, optKey]);

  useEffect(() => {
    const el = elRef.current;
    if (!el) return;
    const handler = (e: Event) => {
      const detail = (e as CustomEvent<{ index: number; value: string; label: string }>).detail;
      if (detail) {
        latestOnChange.current(detail.value, detail.index);
      }
    };
    el.addEventListener('change', handler);
    return () => el.removeEventListener('change', handler);
  }, [optKey]);

  return (
    <div className={`sakuga-tabs-fluid ${className}`} key={optKey}>
      <sakuga-tabs ref={elRef} label={label} selected={String(selectedIndex)}>
        {options.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </sakuga-tabs>
    </div>
  );
};

export interface SakugaProgressHandle {
  set: (n: number, instant?: boolean) => void;
  reset: () => void;
}

export interface SakugaProgressProps {
  label: string;
  value?: number;
  doneLabel?: string;
  demo?: boolean;
  width?: string;
  className?: string;
  onDone?: () => void;
}

export const SakugaProgress = forwardRef<SakugaProgressHandle, SakugaProgressProps>(
  ({ label, value = 0, doneLabel = 'Complete ✓', demo = false, width = '100%', className = '', onDone }, ref) => {
    const elRef = useRef<SakugaProgressElement | null>(null);
    const latestOnDone = useRef(onDone);
    latestOnDone.current = onDone;

    useImperativeHandle(ref, () => ({
      set: (n: number, instant?: boolean) => elRef.current?.set?.(n, instant),
      reset: () => elRef.current?.reset?.(),
    }));

    useEffect(() => {
      const el = elRef.current;
      if (!el || demo) return;
      el.set?.(value);
    }, [value, demo]);

    useEffect(() => {
      const el = elRef.current;
      if (!el) return;
      const handler = () => latestOnDone.current?.();
      el.addEventListener('sakuga:done', handler);
      return () => el.removeEventListener('sakuga:done', handler);
    }, []);

    return (
      <div
        className={`w-full ${className}`}
        style={{ '--sk-progress-width': width } as React.CSSProperties}
      >
        <sakuga-progress
          ref={elRef}
          label={label}
          done-label={doneLabel}
          value={String(value)}
          demo={demo ? true : undefined}
        />
      </div>
    );
  }
);
SakugaProgress.displayName = 'SakugaProgress';

export interface SakugaRatingProps {
  label: string;
  value: number;
  disabled?: boolean;
  className?: string;
  onChange: (value: number) => void;
}

export const SakugaRating: React.FC<SakugaRatingProps> = ({
  label,
  value,
  disabled = false,
  className = '',
  onChange,
}) => {
  const elRef = useRef<SakugaRatingElement | null>(null);
  const latestOnChange = useRef(onChange);
  latestOnChange.current = onChange;

  useEffect(() => {
    const el = elRef.current;
    if (!el) return;
    if (Number(el.value) !== value) {
      el.value = value;
    }
    el.disabled = disabled;
  }, [value, disabled]);

  useEffect(() => {
    const el = elRef.current;
    if (!el) return;
    const handler = () => latestOnChange.current(Number(el.value ?? 0));
    el.addEventListener('change', handler);
    return () => el.removeEventListener('change', handler);
  }, []);

  return (
    <span className={`inline-block ${className}`}>
      <sakuga-rating
        ref={elRef}
        label={label}
        value={String(value)}
        disabled={disabled ? true : undefined}
      />
    </span>
  );
};

export interface SakugaToastHandle {
  show: (msg?: string) => void;
  hide: () => void;
}

export const SakugaToast = forwardRef<
  SakugaToastHandle,
  { duration?: number; message?: string; className?: string; style?: React.CSSProperties }
>(({ duration = 2.6, message = 'Saved!', className = '', style }, ref) => {
  const elRef = useRef<SakugaToastElement | null>(null);

  useImperativeHandle(ref, () => ({
    show: (msg?: string) => elRef.current?.show?.(msg),
    hide: () => elRef.current?.hide?.(),
  }));

  return (
    <sakuga-toast
      ref={elRef}
      duration={String(duration)}
      message={message}
      className={className}
      style={style}
    />
  );
});
SakugaToast.displayName = 'SakugaToast';

export interface SakugaTooltipProps {
  text: string;
  label?: string;
  children?: React.ReactNode;
  className?: string;
}

export const SakugaTooltip: React.FC<SakugaTooltipProps> = ({
  text,
  label = 'Help',
  children = '?',
  className = '',
}) => {
  const elRef = useRef<SakugaTooltipElement | null>(null);

  useEffect(() => {
    const el = elRef.current;
    if (el) el.text = text;
  }, [text]);

  return (
    <span className={`inline-block ${className}`}>
      <sakuga-tooltip ref={elRef} text={text} label={label}>
        {children}
      </sakuga-tooltip>
    </span>
  );
};
