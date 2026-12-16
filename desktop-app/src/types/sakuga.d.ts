import type { DetailedHTMLProps, HTMLAttributes } from 'react';

export interface SakugaButtonElement extends HTMLElement {
  variant?: 'primary' | 'secondary';
  type?: 'button' | 'submit' | 'reset';
  disabled: boolean;
  done: (ms?: number) => void;
  impact: () => void;
}

export interface SakugaToggleElement extends HTMLElement {
  checked: boolean;
  disabled: boolean;
  label: string;
  name: string;
  value: string;
  flip: () => void;
}

export interface SakugaSliderElement extends HTMLElement {
  value: string;
  valueAsNumber: number;
  min: string;
  max: string;
  step: string;
  unit: string;
  label: string;
  disabled: boolean;
}

export interface SakugaCheckboxElement extends HTMLElement {
  checked: boolean;
  disabled: boolean;
  name: string;
  value: string;
}

export interface SakugaRadioElement extends HTMLElement {
  value: string;
  label: string;
  disabled: boolean;
  name: string;
}

export interface SakugaInputElement extends HTMLElement {
  value: string;
  label: string;
  placeholder: string;
  type: string;
  disabled: boolean;
  name: string;
}

export interface SakugaTabsElement extends HTMLElement {
  selected: number;
  value: string;
  label: string;
}

export interface SakugaProgressElement extends HTMLElement {
  value: number;
  done: boolean;
  label: string;
  set: (n: number, instant?: boolean) => void;
  reset: () => void;
}

export interface SakugaRatingElement extends HTMLElement {
  value: number;
  label: string;
  disabled: boolean;
}

export interface SakugaToastElement extends HTMLElement {
  open: boolean;
  duration: string;
  message: string;
  show: (msg?: string) => void;
  hide: () => void;
}

export interface SakugaTooltipElement extends HTMLElement {
  open: boolean;
  text: string;
  label: string;
  show: () => void;
  hide: () => void;
}

type CustomEl<T> = DetailedHTMLProps<HTMLAttributes<T>, T> & Record<string, unknown>;

declare global {
  namespace JSX {
    interface IntrinsicElements {
      'sakuga-button': CustomEl<SakugaButtonElement>;
      'sakuga-toggle': CustomEl<SakugaToggleElement>;
      'sakuga-slider': CustomEl<SakugaSliderElement>;
      'sakuga-checkbox': CustomEl<SakugaCheckboxElement>;
      'sakuga-radio': CustomEl<SakugaRadioElement>;
      'sakuga-input': CustomEl<SakugaInputElement>;
      'sakuga-tabs': CustomEl<SakugaTabsElement>;
      'sakuga-progress': CustomEl<SakugaProgressElement>;
      'sakuga-rating': CustomEl<SakugaRatingElement>;
      'sakuga-toast': CustomEl<SakugaToastElement>;
      'sakuga-tooltip': CustomEl<SakugaTooltipElement>;
    }
  }
}
