import React from 'react';
import {
  SakugaRadio,
  SakugaTabs,
  SakugaToggle,
} from '../components/sakuga/SakugaComponents';
import { useSakugaToast } from '../components/sakuga/ToastContext';
import { PageHeader, SectionCard, SettingRow } from '../components/ui/SettingRow';
import type { AnimationIntensity, AppConfig, ThemePreset } from '../types/ipc';

interface AppearancePageProps {
  config: AppConfig;
  onUpdateConfig: (patch: Partial<AppConfig>) => Promise<AppConfig | null>;
}

const ACCENT_SWATCHES = [
  { name: 'Sakuga Pink', hex: '#ff5fa8' },
  { name: 'Violet Pulse', hex: '#a855f7' },
  { name: 'Indigo Spark', hex: '#818cf8' },
  { name: 'Magenta Slash', hex: '#ec4899' },
];

export const AppearancePage: React.FC<AppearancePageProps> = ({
  config,
  onUpdateConfig,
}) => {
  const { showToast } = useSakugaToast();

  const updateAppearance = async (patch: Partial<AppConfig['appearance']>) => {
    await onUpdateConfig({
      appearance: { ...config.appearance, ...patch },
    });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Appearance"
        subtitle="Customize dark-first anime themes, Sakuga VFX motion intensity, and accent highlights."
      />

      <SectionCard
        title="Dark Theme Preset"
        description="Every theme preserves high-contrast WCAG AA readability across both React UI and Sakuga Shadow DOM controls."
      >
        <SakugaTabs
          label="Theme preset"
          value={config.appearance.theme}
          options={[
            { value: 'sakuga-dark', label: 'Sakuga Dark' },
            { value: 'midnight-violet', label: 'Midnight Violet' },
            { value: 'ame-noir', label: 'Ame Noir' },
          ]}
          onChange={(val) => {
            void updateAppearance({ theme: val as ThemePreset });
            showToast(`Theme switched to ${val}`);
          }}
        />
      </SectionCard>

      <SectionCard
        title="Sakuga VFX & Motion"
        description="Control spring physics and canvas particle bursts across the interface."
      >
        <div className="space-y-4">
          <SakugaRadio
            label="Animation intensity"
            value={config.appearance.animationIntensity}
            options={[
              {
                value: 'full',
                label: 'Full Sakuga VFX — All canvas bursts, clouds, smears, and transitions',
              },
              {
                value: 'balanced',
                label: 'Balanced — Sakuga control reactions with minimal page transitions',
              },
              {
                value: 'reduced',
                label: 'Reduced Motion — Pauses Sakuga canvas particles for calm operation',
              },
            ]}
            onChange={(val) => {
              void updateAppearance({
                animationIntensity: val as AnimationIntensity,
              });
              showToast(`Motion set to ${val}`);
            }}
          />

          <SettingRow
            label="Collapse Navigation Sidebar"
            description="Switch between labeled sidebar and compact icon rail"
            control={
              <SakugaToggle
                label="Collapse navigation sidebar"
                checked={config.appearance.sidebarCollapsed}
                onChange={(checked) => void updateAppearance({ sidebarCollapsed: checked })}
              />
            }
          />
        </div>
      </SectionCard>

      <SectionCard
        title="Sakuga Accent Color"
        description="Updates --sk-acc for focus rings, progress fills, and active indicators."
      >
        <div className="flex flex-wrap gap-3">
          {ACCENT_SWATCHES.map((swatch) => {
            const selected =
              config.appearance.accentColor.toLowerCase() === swatch.hex.toLowerCase();
            return (
              <button
                key={swatch.hex}
                type="button"
                onClick={() => {
                  void updateAppearance({ accentColor: swatch.hex });
                  showToast(`Accent color: ${swatch.name}`);
                }}
                className={`flex items-center gap-2.5 rounded-xl border px-3.5 py-2.5 text-xs font-semibold transition ${
                  selected
                    ? 'border-white bg-white/10 text-white'
                    : 'border-white/10 bg-white/[0.02] text-[var(--text-secondary)] hover:border-violet-400/50 hover:text-white'
                }`}
              >
                <span
                  className="h-4 w-4 rounded-full border border-white/30"
                  style={{ backgroundColor: swatch.hex }}
                />
                <span>{swatch.name}</span>
              </button>
            );
          })}
        </div>
      </SectionCard>
    </div>
  );
};
