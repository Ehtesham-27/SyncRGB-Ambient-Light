import React, { useMemo, useRef, useState } from 'react';
import {
  SakugaButton,
  SakugaButtonHandle,
  SakugaCheckbox,
  SakugaInput,
  SakugaProgress,
  SakugaProgressHandle,
  SakugaRadio,
  SakugaRating,
  SakugaSlider,
  SakugaTabs,
  SakugaToggle,
  SakugaTooltip,
} from '../components/sakuga/SakugaComponents';
import { useSakugaToast } from '../components/sakuga/ToastContext';
import { PageHeader, SectionCard, StatusBadge } from '../components/ui/SettingRow';

interface RegistryEntry {
  name: string;
  tag: string;
  script: string;
  vfxSummary: string;
}

const OFFICIAL_COMPONENTS: RegistryEntry[] = [
  { name: 'Button', tag: 'sakuga-button', script: 'button.js', vfxSummary: 'Squash press, impact frame invert, burst + clouds + ドン!, done() check' },
  { name: 'Toggle', tag: 'sakuga-toggle', script: 'toggle.js', vfxSummary: '43-frame painted sprite smear, splash crown, track flood' },
  { name: 'Slider', tag: 'sakuga-slider', script: 'slider.js', vfxSummary: 'Spring-lagging teardrop thumb, cumulus trail on fast drag, シュッ' },
  { name: 'Checkbox', tag: 'sakuga-checkbox', script: 'checkbox.js', vfxSummary: 'Swinging crescents, crystal chips, self-drawing tick, ズザッ' },
  { name: 'Radio', tag: 'sakuga-radio', script: 'radio.js', vfxSummary: 'Spring dot, wedge fan, smoke puffs, hollow ポン' },
  { name: 'Input', tag: 'sakuga-input', script: 'input.js', vfxSummary: 'Focus wedges and caret-tracked dust puffs on every keystroke' },
  { name: 'Tabs', tag: 'sakuga-tabs', script: 'tabs.js', vfxSummary: 'Stretching sliding raised tab, landing wedges, speed lines' },
  { name: 'Progress', tag: 'sakuga-progress', script: 'progress.js', vfxSummary: 'Storm cloud edge rider, lifting pebbles, ゴゴゴゴ, completion ドン!' },
  { name: 'Rating', tag: 'sakuga-rating', script: 'rating.js', vfxSummary: 'Sequential star pop, wedges, 5-star burst celebration' },
  { name: 'Toast', tag: 'sakuga-toast', script: 'toast.js', vfxSummary: 'Horizontal smear arrival, dust landing + ズザッ, shrink exit' },
  { name: 'Tooltip', tag: 'sakuga-tooltip', script: 'tooltip.js', vfxSummary: 'Speech bubble spring pop, puffs, カチッ lettering, Escape close' },
];

export const PlaygroundPage: React.FC = () => {
  const { showToast } = useSakugaToast();
  const primaryBtnRef = useRef<SakugaButtonHandle>(null);
  const progressRef = useRef<SakugaProgressHandle>(null);

  const [disableControls, setDisableControls] = useState(false);
  const [toggleValue, setToggleValue] = useState(true);
  const [sliderValue, setSliderValue] = useState(40);
  const [checkboxChecked, setCheckboxChecked] = useState(true);
  const [radioValue, setRadioValue] = useState('vibrant');
  const [inputValue, setInputValue] = useState('#8b5cf6');
  const [activeTab, setActiveTab] = useState('effects');
  const [progressValue, setProgressValue] = useState(0.45);
  const [progressCompleted, setProgressCompleted] = useState(false);
  const [ratingValue, setRatingValue] = useState(4);
  const [toastText, setToastText] = useState('Sakuga impact confirmed!');
  const [lastInteraction, setLastInteraction] = useState('Interact with any control to inspect live events.');

  const registrationStatus = useMemo(
    () =>
      OFFICIAL_COMPONENTS.map((c) => ({
        ...c,
        registered: typeof customElements !== 'undefined' && Boolean(customElements.get(c.tag)),
      })),
    []
  );

  const installedCount = registrationStatus.filter((c) => c.registered).length;

  const inputValidationError = useMemo(() => {
    if (!inputValue.trim()) return 'Hex color cannot be empty.';
    if (!/^#[0-9a-fA-F]{6}$/.test(inputValue.trim())) {
      return 'Expected 6-digit hex color (for example #ff5fa8).';
    }
    return null;
  }, [inputValue]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Component Playground"
        subtitle="Interactive verification of all 11 official Sakuga VFX Web Components integrated with React and TypeScript."
        actions={
          <div className="flex items-center gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 py-1.5">
            <span className="text-xs font-medium text-[var(--text-secondary)]">
              Disabled State Test
            </span>
            <SakugaToggle
              label="Toggle disabled state for playground controls"
              checked={disableControls}
              onChange={(next) => {
                setDisableControls(next);
                setLastInteraction(`Disabled state set to ${next}`);
              }}
            />
          </div>
        }
      />

      {/* Registry Verification Banner */}
      <SectionCard
        title="Official Sakuga VFX Registry Status"
        description="Verified directly against finktheartist/sakuga-vfx registry.json: 11 installable components exist (no 12th installable component exists in the upstream repository)."
        headerRight={
          <StatusBadge
            status={installedCount === 11 ? 'ok' : 'warn'}
            label={`${installedCount} / 11 Registered`}
          />
        }
      >
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {registrationStatus.map((item) => (
            <div
              key={item.tag}
              className="flex items-start justify-between gap-2 rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-2.5"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold text-white">{item.name}</span>
                  <code className="rounded bg-violet-500/15 px-1.5 py-0.5 text-[11px] text-violet-300">
                    &lt;{item.tag}&gt;
                  </code>
                </div>
                <p className="mt-1 text-xs text-[var(--text-secondary)]">{item.vfxSummary}</p>
              </div>
              <StatusBadge
                status={item.registered ? 'ok' : 'error'}
                label={item.registered ? 'Active' : 'Missing'}
              />
            </div>
          ))}
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-violet-500/20 bg-violet-500/5 px-3 py-2 text-xs text-violet-200">
          <span>
            <strong>Last Event:</strong> {lastInteraction}
          </span>
          <span className="text-[var(--text-muted)]">
            Keyboard: Tab to focus, Enter/Space to activate, Arrow keys for Radio/Tabs/Rating/Slider, Escape to close Tooltip.
          </span>
        </div>
      </SectionCard>

      {/* Interactive Component Grid */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* 1. Button */}
        <SectionCard
          title="1. Button (<sakuga-button>)"
          description="Primary impact-burst confirm button, quiet secondary variant, and programmatic .done() / .impact() triggers."
        >
          <div className="flex flex-wrap items-center gap-4 pt-2">
            <SakugaButton
              ref={primaryBtnRef}
              disabled={disableControls}
              onClick={() => {
                setLastInteraction('Button primary clicked -> calling .done()');
                setTimeout(() => primaryBtnRef.current?.done(1600), 120);
              }}
            >
              Confirm Hit
            </SakugaButton>
            <SakugaButton
              variant="secondary"
              disabled={disableControls}
              onClick={() => {
                setLastInteraction('Button secondary clicked');
                showToast('Secondary action triggered');
              }}
            >
              Secondary
            </SakugaButton>
            <SakugaButton
              variant="secondary"
              compact
              disabled={disableControls}
              onClick={() => {
                primaryBtnRef.current?.impact();
                setLastInteraction('Programmatic impact() fired on primary button');
              }}
            >
              Trigger Impact
            </SakugaButton>
          </div>
        </SectionCard>

        {/* 2. Toggle */}
        <SectionCard
          title="2. Toggle (<sakuga-toggle>)"
          description="43-frame painted sprite flip with splash crown. Shown at native 1:1 scale so the full splash clears surrounding UI."
        >
          <div className="flex flex-wrap items-center justify-between gap-4">
            <SakugaToggle
              label="Anime Toggle Demo"
              compact={false}
              checked={toggleValue}
              disabled={disableControls}
              onChange={(next) => {
                setToggleValue(next);
                setLastInteraction(`Toggle changed -> ${next}`);
              }}
            />
            <div className="space-y-1 text-right">
              <div className="text-xs text-[var(--text-muted)]">Current State</div>
              <div className="text-sm font-semibold text-white">
                {toggleValue ? 'ON (Flooded)' : 'OFF (At rest)'}
              </div>
            </div>
          </div>
        </SectionCard>

        {/* 3. Slider */}
        <SectionCard
          title="3. Slider (<sakuga-slider>)"
          description="Spring-lagging teardrop thumb. Drag quickly to spawn cumulus clouds and release crescent."
        >
          <div className="pt-4">
            <SakugaSlider
              label="Playground FPS Rate"
              min={5}
              max={60}
              step={1}
              unit=" fps"
              value={sliderValue}
              disabled={disableControls}
              onInput={(v) => setSliderValue(v)}
              onChange={(v) => {
                setSliderValue(v);
                setLastInteraction(`Slider committed -> ${v} fps`);
              }}
            />
          </div>
        </SectionCard>

        {/* 4. Checkbox & 5. Radio */}
        <SectionCard
          title="4. Checkbox & 5. Radio (<sakuga-checkbox>, <sakuga-radio>)"
          description="Slash-tick checkbox with crystal chips and spring-dot radio group (supports Arrow Up/Down keys)."
        >
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
            <div className="space-y-3">
              <div className="text-xs font-semibold tracking-wide text-[var(--text-muted)] uppercase">
                Checkbox
              </div>
              <SakugaCheckbox
                checked={checkboxChecked}
                disabled={disableControls}
                onChange={(next) => {
                  setCheckboxChecked(next);
                  setLastInteraction(`Checkbox -> ${next}`);
                }}
              >
                Enable Sakuga VFX
              </SakugaCheckbox>
            </div>

            <div className="space-y-3">
              <div className="text-xs font-semibold tracking-wide text-[var(--text-muted)] uppercase">
                Radio Group ({radioValue})
              </div>
              <SakugaRadio
                label="Detection Mode"
                value={radioValue}
                disabled={disableControls}
                options={[
                  { value: 'vibrant', label: 'Vibrant Accent' },
                  { value: 'average', label: 'Average Screen' },
                ]}
                onChange={(val) => {
                  setRadioValue(val);
                  setLastInteraction(`Radio selected -> ${val}`);
                }}
              />
            </div>
          </div>
        </SectionCard>

        {/* 6. Input */}
        <SectionCard
          title="6. Input (<sakuga-input>)"
          description="Kicks up dust at the text caret on every keystroke, paired with live hex validation feedback."
        >
          <div className="space-y-2">
            <SakugaInput
              label="Hex Color Validation Test"
              placeholder="#ff5fa8"
              value={inputValue}
              disabled={disableControls}
              error={inputValidationError}
              onInput={(val) => {
                setInputValue(val);
                setLastInteraction(`Input typed -> "${val}"`);
              }}
            />
            <div className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
              <span
                className="inline-block h-4 w-4 rounded border border-white/20"
                style={{
                  backgroundColor: inputValidationError ? '#000000' : inputValue,
                }}
              />
              <span>
                {inputValidationError
                  ? 'Validation error state active'
                  : `Valid 6-digit hex color: ${inputValue}`}
              </span>
            </div>
          </div>
        </SectionCard>

        {/* 7. Tabs */}
        <SectionCard
          title="7. Tabs (<sakuga-tabs>)"
          description="Raised tab stretches and slides across options. Supports Left/Right Arrow, Home, and End keys."
        >
          <div className="space-y-4">
            <SakugaTabs
              label="Playground Tab Switcher"
              value={activeTab}
              options={[
                { value: 'effects', label: 'Effects' },
                { value: 'springs', label: 'Springs' },
                { value: 'keyboard', label: 'Keyboard' },
              ]}
              onChange={(val, idx) => {
                setActiveTab(val);
                setLastInteraction(`Tabs switched -> ${val} (index ${idx})`);
              }}
            />
            <div
              role="tabpanel"
              className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-3 text-xs text-[var(--text-secondary)]"
            >
              {activeTab === 'effects' &&
                'All canvas particles draw in two flat tones + outline on one shared overlay canvas.'}
              {activeTab === 'springs' &&
                'Every motion uses underdamped spring physics (Spring class) rather than linear CSS easings.'}
              {activeTab === 'keyboard' &&
                'Use ArrowLeft / ArrowRight / Home / End while focused on the tab bar.'}
            </div>
          </div>
        </SectionCard>

        {/* 8. Progress */}
        <SectionCard
          title="8. Progress (<sakuga-progress>)"
          description="Storm cloud rides the leading edge; hitting 100% triggers a burst, ドン!, and sakuga:done event."
        >
          <div className="space-y-4">
            <SakugaProgress
              ref={progressRef}
              label="Sync Calibration Progress"
              value={progressValue}
              doneLabel="Calibrated ✓"
              onDone={() => {
                setProgressCompleted(true);
                setLastInteraction('Progress fired sakuga:done event!');
                showToast('Calibration complete!');
              }}
            />
            <div className="flex flex-wrap items-center gap-2">
              <SakugaButton
                variant="secondary"
                compact
                disabled={disableControls}
                onClick={() => {
                  setProgressCompleted(false);
                  setProgressValue((v) => Math.min(1, Number((v + 0.25).toFixed(2))));
                }}
              >
                +25%
              </SakugaButton>
              <SakugaButton
                compact
                disabled={disableControls}
                onClick={() => {
                  setProgressCompleted(false);
                  setProgressValue(1);
                }}
              >
                Finish (100%)
              </SakugaButton>
              <SakugaButton
                variant="secondary"
                compact
                disabled={disableControls}
                onClick={() => {
                  setProgressCompleted(false);
                  setProgressValue(0);
                  progressRef.current?.reset();
                  setLastInteraction('Progress reset to 0%');
                }}
              >
                Reset
              </SakugaButton>
              {progressCompleted && <StatusBadge status="ok" label="sakuga:done fired" />}
            </div>
          </div>
        </SectionCard>

        {/* 9. Rating, 10. Toast, 11. Tooltip */}
        <SectionCard
          title="9. Rating, 10. Toast & 11. Tooltip"
          description="5-star burst rating, smear-landing toast notification, and speech-bubble tooltip (hover, focus, or tap; Escape closes)."
        >
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <div className="mb-1 text-xs font-medium text-[var(--text-secondary)]">
                  Sakuga Rating ({ratingValue} / 5)
                </div>
                <SakugaRating
                  label="Rate Sakuga VFX"
                  value={ratingValue}
                  disabled={disableControls}
                  onChange={(v) => {
                    setRatingValue(v);
                    setLastInteraction(`Rating changed -> ${v} stars`);
                  }}
                />
              </div>

              <div className="flex items-center gap-3">
                <span className="text-xs font-medium text-[var(--text-secondary)]">
                  Tooltip trigger:
                </span>
                <SakugaTooltip
                  text="Opens on hover, focus, or click. Press Escape to dismiss."
                  label="Playground Tooltip Help"
                >
                  ?
                </SakugaTooltip>
              </div>
            </div>

            <div className="flex flex-wrap items-end gap-3 border-t border-white/[0.06] pt-4">
              <div className="min-w-[200px] flex-1">
                <SakugaInput
                  label="Toast Notification Message"
                  value={toastText}
                  disabled={disableControls}
                  onInput={(v) => setToastText(v)}
                />
              </div>
              <SakugaButton
                compact
                disabled={disableControls}
                onClick={() => {
                  showToast(toastText || 'Saved successfully!');
                  setLastInteraction(`Toast triggered -> "${toastText}"`);
                }}
              >
                Fire Toast
              </SakugaButton>
            </div>
          </div>
        </SectionCard>
      </div>
    </div>
  );
};
