import React from 'react';
import { User } from 'firebase/auth';
import { OfflineIndicator } from './OfflineIndicator';
import { PWAInstallButton } from './PWAInstallButton';

export type AppRoute = 'simulator' | 'editor' | 'peripherals' | 'labs';

interface ShellProps {
  activeRoute: AppRoute;
  onNavigate: (route: AppRoute) => void;
  title: string;
  isRunning: boolean;
  user: User | null;
  authReady: boolean;
  onSignIn: () => void;
  onSignOut: () => void;
  children: React.ReactNode;
}

const NAV_ITEMS: { id: AppRoute; label: string; icon: string }[] = [
  { id: 'simulator', label: 'Simulator', icon: 'play_circle' },
  { id: 'editor', label: 'Editor', icon: 'code' },
  { id: 'peripherals', label: 'Peripherals', icon: 'developer_board' },
  { id: 'labs', label: 'Labs', icon: 'science' },
];

export const Shell: React.FC<ShellProps> = ({
  activeRoute,
  onNavigate,
  title,
  isRunning,
  user,
  authReady,
  onSignIn,
  onSignOut,
  children,
}) => {
  return (
    <div className="min-h-screen bg-light-surface text-light-on-surface font-body flex flex-col pb-20 md:pb-8">
      {/* Top App Bar */}
      <header className="h-14 px-4 md:px-6 bg-light-surface-container-lowest border-b border-light-outline-variant sticky top-0 z-30">
        <div className="max-w-6xl mx-auto h-full flex items-center justify-between gap-4 md:gap-8">
          {/* Zone 1: Brand / View Title */}
          <div className="flex items-center gap-2 whitespace-nowrap shrink-0">
            <span className="px-2 py-1 rounded-sm bg-light-primary text-light-on-primary font-mono text-[12px] leading-4 font-medium tabular-nums">
              8051
            </span>
            <h1 className="font-headline text-[16px] leading-[22px] font-semibold text-light-on-surface">
              {title}
            </h1>
          </div>

          {/* Zone 2: Desktop Navigation Links */}
          <nav aria-label="Primary Navigation" className="hidden md:flex items-center gap-6">
            {NAV_ITEMS.map((item) => {
              const active = activeRoute === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onNavigate(item.id)}
                  aria-current={active ? 'page' : undefined}
                  className={`py-1.5 text-[14px] font-medium whitespace-nowrap shrink-0 border-b-2 transition-colors duration-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-light-primary ${
                    active
                      ? 'text-light-primary border-light-primary font-semibold'
                      : 'text-light-on-surface-variant border-transparent hover:text-light-on-surface'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Auth + Install App + Crystal Clock */}
          <div className="flex items-center gap-2 shrink-0">
            {authReady && (
              user ? (
                <button
                  type="button"
                  onClick={onSignOut}
                  title={`Signed in as ${user.displayName || user.email || 'User'} — Click to sign out`}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded bg-light-surface-container text-light-on-surface border border-light-outline-variant hover:bg-light-surface-container-high transition-colors font-body text-[12px] font-semibold whitespace-nowrap shrink-0"
                >
                  <span className="material-symbols-outlined text-[15px] text-success" aria-hidden="true">
                    cloud_done
                  </span>
                  <span className="hidden sm:inline max-w-[110px] truncate">
                    {user.displayName?.split(' ')[0] || 'Account'}
                  </span>
                  <span className="text-light-on-surface-variant font-normal">Sign out</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onSignIn}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container transition-colors font-body text-[12px] font-semibold whitespace-nowrap shrink-0"
                >
                  <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                    login
                  </span>
                  <span>Sign in</span>
                </button>
              )
            )}
            <PWAInstallButton />
            <div className="hidden sm:flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-light-surface-container border border-light-outline-variant shrink-0">
              <span
                className={`w-2 h-2 rounded-full bg-success ${isRunning ? 'animate-pulse' : ''}`}
                aria-hidden="true"
              />
              <span className="font-mono text-[12px] leading-4 font-medium text-light-on-surface-variant tabular-nums whitespace-nowrap">
                11.0592 MHz
              </span>
            </div>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-4 md:px-6 py-4 md:py-6">
        {children}
      </main>

      <OfflineIndicator />

      {/* Bottom Navigation Bar (Mobile Shell) */}
      <nav
        aria-label="Mobile Navigation"
        className="md:hidden fixed bottom-0 inset-x-0 h-16 bg-light-surface-container-lowest border-t border-light-outline-variant grid grid-cols-4 z-30"
      >
        {NAV_ITEMS.map((item) => {
          const active = activeRoute === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigate(item.id)}
              aria-current={active ? 'page' : undefined}
              className={`flex flex-col items-center justify-center gap-1 min-h-[44px] transition-colors duration-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-light-primary ${
                active
                  ? 'text-light-primary'
                  : 'text-light-on-surface-variant hover:text-light-on-surface'
              }`}
            >
              <span
                className={`px-3 py-1 rounded-full flex items-center justify-center ${
                  active ? 'bg-light-secondary-container' : ''
                }`}
              >
                <span
                  className="material-symbols-outlined text-[20px]"
                  style={active ? { fontVariationSettings: "'FILL' 1" } : undefined}
                  aria-hidden="true"
                >
                  {item.icon}
                </span>
              </span>
              <span className="font-body text-[11px] leading-[14px] font-semibold tracking-[0.3px] whitespace-nowrap">
                {item.label}
              </span>
            </button>
          );
        })}
      </nav>
    </div>
  );
};
