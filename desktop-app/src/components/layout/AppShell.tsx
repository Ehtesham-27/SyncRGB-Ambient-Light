import React, { useState } from 'react';
import {
  Activity,
  ChevronLeft,
  ChevronRight,
  Cpu,
  Info,
  Keyboard,
  Minus,
  Music,
  Palette,
  Settings,
  Smartphone,
  Sparkles,
  Square,
  X,
} from 'lucide-react';
import type { KeyboardSyncState, MusicSyncState, NavPage, PhoneSyncState } from '../../types/ipc';

interface AppShellProps {
  activePage: NavPage;
  onSelectPage: (page: NavPage) => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
  appVersion: string;
  keyboard: KeyboardSyncState | null;
  music: MusicSyncState | null;
  phone: PhoneSyncState | null;
  children: React.ReactNode;
}

interface NavItem {
  id: NavPage;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  group: 'Control' | 'Customize' | 'System';
}

const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', icon: Activity, group: 'Control' },
  { id: 'keyboard', label: 'Keyboard Sync', icon: Keyboard, group: 'Control' },
  { id: 'music', label: 'Music Sync', icon: Music, group: 'Control' },
  { id: 'phone', label: 'Phone Sync', icon: Smartphone, group: 'Control' },
  { id: 'appearance', label: 'Appearance', icon: Palette, group: 'Customize' },
  { id: 'settings', label: 'Settings', icon: Settings, group: 'Customize' },
  { id: 'automation', label: 'Automation', icon: Cpu, group: 'Customize' },
  { id: 'playground', label: 'Component Playground', icon: Sparkles, group: 'System' },
  { id: 'about', label: 'About', icon: Info, group: 'System' },
];

export const AppShell: React.FC<AppShellProps> = ({
  activePage,
  onSelectPage,
  collapsed,
  onToggleCollapse,
  appVersion,
  keyboard,
  music,
  phone,
  children,
}) => {
  const [maximized, setMaximized] = useState(false);

  const kbActive = keyboard?.status === 'running' || keyboard?.status === 'starting';
  const musicActive = music?.status === 'running' || music?.status === 'starting';
  const phoneActive = phone?.status === 'running' || phone?.status === 'starting';
  const anyError =
    keyboard?.status === 'error' || music?.status === 'error' || phone?.status === 'error';

  const activeHex = musicActive
    ? music?.hex || '#ec4899'
    : kbActive
      ? keyboard?.hex || '#8b5cf6'
      : '#8b5cf6';

  const globalStatusText = anyError
    ? 'Attention needed'
    : musicActive && phoneActive
      ? 'Music + Phone Active'
      : kbActive && phoneActive
        ? 'Both Syncs Active'
        : musicActive
          ? 'Music Sync Active'
          : kbActive
            ? 'Keyboard Sync Active'
            : phoneActive
              ? 'Phone Server Active'
              : 'Idle';

  const groups: Array<'Control' | 'Customize' | 'System'> = ['Control', 'Customize', 'System'];

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Top Window Titlebar */}
      <header className="titlebar-drag flex h-10 shrink-0 items-center justify-between border-b border-[var(--border-subtle)] bg-[var(--bg-sidebar)] px-3 select-none">
        <div className="flex items-center gap-2.5">
          <div className="flex h-5 w-5 items-center justify-center rounded-md border border-violet-400/50 bg-violet-600/30">
            <span
              className="h-2.5 w-2.5 rounded-full"
              style={{
                backgroundColor: kbActive || musicActive ? activeHex : '#8b5cf6',
              }}
            />
          </div>
          <span className="text-xs font-semibold tracking-wide text-[var(--text-primary)]">
            SyncRGB Control Center
          </span>
          <span className="rounded bg-violet-500/15 px-1.5 py-0.5 text-[10px] font-medium text-violet-300">
            v{appVersion}
          </span>
        </div>

        <div className="titlebar-no-drag flex items-center gap-1">
          <button
            type="button"
            onClick={() => void window.syncrgb?.minimizeWindow()}
            aria-label="Minimize window"
            className="flex h-7 w-8 items-center justify-center rounded-md text-[var(--text-secondary)] transition hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:outline-violet-400"
          >
            <Minus className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={async () => {
              const next = await window.syncrgb?.toggleMaximizeWindow();
              setMaximized(Boolean(next));
            }}
            aria-label={maximized ? 'Restore window' : 'Maximize window'}
            className="flex h-7 w-8 items-center justify-center rounded-md text-[var(--text-secondary)] transition hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:outline-violet-400"
          >
            <Square className="h-3 w-3" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => void window.syncrgb?.closeWindow()}
            aria-label="Close window"
            className="flex h-7 w-8 items-center justify-center rounded-md text-[var(--text-secondary)] transition hover:bg-rose-500/80 hover:text-white focus-visible:outline-2 focus-visible:outline-rose-400"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </header>

      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* Persistent Left Sidebar */}
        <aside
          className={`flex shrink-0 flex-col border-r border-[var(--border-subtle)] bg-[var(--bg-sidebar)] transition-[width] duration-200 ${
            collapsed ? 'w-[72px]' : 'w-60'
          }`}
        >
          {/* App Brand + Collapse Toggle */}
          <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-3 py-3">
            {!collapsed && (
              <div className="flex min-w-0 items-center gap-2.5">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-violet-400/40 bg-violet-600/20">
                  <span
                    className="h-3.5 w-3.5 rounded-full border border-white/40"
                    style={{
                      backgroundColor: kbActive || musicActive ? activeHex : '#a855f7',
                    }}
                  />
                </div>
                <div className="min-w-0">
                  <div className="truncate text-sm font-bold text-white">SyncRGB</div>
                  <div className="truncate text-[11px] text-[var(--text-muted)]">
                    Control Center
                  </div>
                </div>
              </div>
            )}
            <button
              type="button"
              onClick={onToggleCollapse}
              aria-expanded={!collapsed}
              aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-transparent text-[var(--text-secondary)] transition hover:border-[var(--border-subtle)] hover:bg-white/5 hover:text-white focus-visible:outline-2 focus-visible:outline-violet-400"
            >
              {collapsed ? (
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              ) : (
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          </div>

          {/* Navigation Groups */}
          <nav aria-label="Primary navigation" className="flex-1 space-y-4 overflow-y-auto px-2.5 py-3">
            {groups.map((group) => {
              const items = NAV_ITEMS.filter((i) => i.group === group);
              return (
                <div key={group}>
                  {!collapsed && (
                    <div className="mb-1.5 px-2.5 text-[11px] font-semibold tracking-wider text-[var(--text-muted)] uppercase">
                      {group}
                    </div>
                  )}
                  <ul className="space-y-1">
                    {items.map((item) => {
                      const Icon = item.icon;
                      const isActive = activePage === item.id;
                      return (
                        <li key={item.id}>
                          <button
                            type="button"
                            onClick={() => onSelectPage(item.id)}
                            aria-current={isActive ? 'page' : undefined}
                            aria-label={item.label}
                            title={collapsed ? item.label : undefined}
                            className={`group relative flex min-h-[40px] w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left text-sm font-medium transition focus-visible:outline-2 focus-visible:outline-violet-400 ${
                              isActive
                                ? 'border border-violet-400/45 bg-violet-500/20 text-white shadow-[0_0_16px_-6px_rgba(139,92,246,0.75)]'
                                : 'border border-transparent text-[var(--text-secondary)] hover:bg-white/5 hover:text-white'
                            } ${collapsed ? 'justify-center px-0' : ''}`}
                          >
                            {isActive && (
                              <span
                                aria-hidden="true"
                                className="absolute left-0 top-2 bottom-2 w-1 rounded-r-full bg-[#ff5fa8]"
                              />
                            )}
                            <Icon
                              className={`h-4 w-4 shrink-0 ${
                                isActive
                                  ? 'text-violet-300'
                                  : 'text-[var(--text-muted)] group-hover:text-violet-300'
                              }`}
                              aria-hidden="true"
                            />
                            {!collapsed && <span className="truncate">{item.label}</span>}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              );
            })}
          </nav>

          {/* Global Service Status Footer */}
          <div className="border-t border-[var(--border-subtle)] p-2.5">
            <div
              className={`flex items-center gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 py-2 ${
                collapsed ? 'justify-center px-0' : ''
              }`}
              title={globalStatusText}
            >
              <span
                aria-hidden="true"
                className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                    anyError
                    ? 'bg-rose-400'
                    : kbActive || musicActive || phoneActive
                      ? 'bg-emerald-400'
                      : 'bg-slate-500'
                }`}
              />
              {!collapsed && (
                <div className="min-w-0 flex-1">
                  <div className="truncate text-xs font-semibold text-[var(--text-primary)]">
                    {globalStatusText}
                  </div>
                  <div className="truncate text-[11px] text-[var(--text-muted)]">
                    v{appVersion} · Windows x64
                  </div>
                </div>
              )}
            </div>
          </div>
        </aside>

        {/* Main Content Viewport */}
        <main className="min-w-0 flex-1 overflow-y-auto px-7 py-6">
          <div key={activePage} className="page-enter mx-auto max-w-6xl space-y-6 pb-8">
            {children}
          </div>
        </main>
      </div>
    </div>
  );
};
