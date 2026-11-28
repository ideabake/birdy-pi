/**
 * AppHeader Component
 * 
 * The main sticky header used across all pages.
 * Uses a three-zone layout for consistent positioning:
 * [Bird Icon] [Nav Tabs + Listen Live] ----spacer---- [Right Content Area]
 */

import { useState } from 'react';
import { PiBirdFill } from 'react-icons/pi';
import { useAudio } from '../../contexts/AudioContext';
import { useSite } from '../../site';
import { usePolledJson } from '../../hooks/usePolledJson';
import { wantsAttention } from '../../updates/model';
import { navOptions, getViewLabel } from './NavTabs';
import SpeciesSearch from '../SpeciesSearch';
import MobileSpeciesSearch from '../MobileSpeciesSearch';
import NotificationCentre from '../NotificationCentre';
import ThemeToggle, { ThemeSegmented } from '../ThemeToggle';
import { navigate } from '../../router';
import { cn } from '../../utils/cn';

/** The bird in the corner: a link home to Today, from every page */
function HomeLink() {
  return (
    <a
      href="/"
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return; // new tab or window: let the browser do it
        e.preventDefault();
        navigate({ view: 'today' });
      }}
      className="flex-shrink-0 rounded-full text-ink-2 hover:text-ink transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
      aria-label="Birdy: go to Today"
      title="Today"
    >
      <PiBirdFill className="w-8 h-8" aria-hidden="true" />
    </a>
  );
}

/**
 * AppHeader Component
 * 
 * @param {Object} props
 * @param {string} props.currentView - Currently active view ('today', 'seasons', 'trends'…)
 * @param {function} props.onNavigate - Navigation callback
 * @param {function} props.onSelectSpecies - Callback when a species is selected from search
 * @param {React.ReactNode} props.rightContent - Optional content for the right side (DatePicker, PeriodSelector)
 * @param {boolean} props.showBackButton - Whether to show a back button instead of nav tabs
 * @param {function} props.onBack - Callback for back button click
 * @param {string} props.className - Additional classes
 */
/** Birdy wordmark: green roundel with the bird, bold lowercase name */
function Brand() {
  return (
    <span className="flex items-center gap-2 select-none" aria-label="Birdy">
      <span className="flex items-center justify-center w-9 h-9 rounded-full bg-accent text-on-accent">
        <PiBirdFill className="w-5 h-5" />
      </span>
      <span className="hidden sm:inline text-xl font-semibold tracking-tight text-accent">birdy</span>
    </span>
  );
}

function AppHeader({ 
  currentView, 
  onNavigate, 
  onSelectSpecies,
  rightContent,
  showBackButton = false,
  onBack,
  className = '' 
}) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const { playLiveStream, isLive, isPlaying } = useAudio();
  const { features } = useSite();
  // A newer Birdy is out (or one step is left on the Pi): a dot on the menu, a note by Settings
  const { data: updates } = usePolledJson('/api/updates', { pollMs: 30 * 60 * 1000 });
  const updateWaiting = wantsAttention(updates);
  
  // Get the current view label for mobile dropdown
  const currentViewLabel = getViewLabel(currentView);
  
  // Handle mobile navigation
  const handleMobileNav = (viewId) => {
    onNavigate(viewId);
    setMobileMenuOpen(false);
  };

  return (
    <header className={cn('bg-surface border-b border-line sticky top-0 z-40', className)}>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center gap-4 min-h-[68px]">
          
          {/* Zone 1: Left - Bird icon + mobile nav (and back button on detail pages) */}
          {showBackButton ? (
            <div className="flex items-center gap-3 flex-shrink-0">
              <button
                onClick={onBack}
                className="flex items-center gap-2 text-ink-2 hover:text-ink transition-colors"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
                </svg>
                <span className="font-medium">Back</span>
              </button>
              <HomeLink />
            </div>
          ) : (
            <div className="flex items-center gap-3 flex-shrink-0">
              <HomeLink />
              
              {/* Page menu (every width): the pages, plus Listen Live and the theme on phones */}
              <div className="relative">
                <button
                  onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
                  className="flex items-center gap-2 bg-surface border border-line hover:border-ink rounded-full px-4 py-2 text-sm font-semibold text-ink transition-colors"
                >
                  {currentViewLabel}
                  {updateWaiting && <span className="w-2 h-2 rounded-full bg-accent" title="A Birdy update is available" aria-hidden="true" />}
                  <svg 
                    className={cn('w-4 h-4 transition-transform', mobileMenuOpen && 'rotate-180')} 
                    fill="none" 
                    stroke="currentColor" 
                    viewBox="0 0 24 24"
                  >
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                  </svg>
                </button>
                
                {/* Page menu */}
                {mobileMenuOpen && (
                  <>
                    {/* Backdrop */}
                    <div 
                      className="fixed inset-0 z-40" 
                      onClick={() => setMobileMenuOpen(false)}
                    />
                    <div className="absolute left-0 mt-2 w-56 bg-surface rounded-lg shadow-lg border border-line py-1 z-50">
                      {navOptions.map((option) => (
                        <button
                          key={option.id}
                          onClick={() => handleMobileNav(option.id)}
                          className={cn(
                            'w-full text-left px-4 py-2 text-sm transition-colors',
                            currentView === option.id
                              ? 'bg-sunken text-ink font-medium'
                              : 'text-ink-2 hover:bg-sunken'
                          )}
                        >
                          {option.label}
                        </button>
                      ))}
                      <div className="border-t border-line mt-1 pt-1">
                        <button
                          onClick={() => handleMobileNav('settings')}
                          className={cn('w-full text-left px-4 py-2 text-sm transition-colors', currentView === 'settings' ? 'bg-sunken text-ink font-medium' : 'text-ink-2 hover:bg-sunken')}
                        >
                          Settings
                          {updateWaiting && <span className="float-right t-caption font-medium text-accent">Update available</span>}
                        </button>
                      </div>
                      {/* Listen Live in the menu on phones (a button beside it from md) */}
                      {features.liveStream !== false && <div className="border-t border-line mt-1 pt-1 md:hidden">
                        <button
                          onClick={() => {
                            playLiveStream();
                            setMobileMenuOpen(false);
                          }}
                          className={cn(
                            'w-full text-left px-4 py-2 text-sm transition-colors',
                            isLive && isPlaying
                              ? 'text-live font-medium'
                              : 'text-ink-2 hover:bg-sunken'
                          )}
                        >
                          {isLive && isPlaying ? 'Listening' : 'Listen Live'}
                        </button>
                      </div>}
                      {/* Theme (phones: the header has no room for the icon) */}
                      <div className="border-t border-line mt-1 px-3 py-2 md:hidden">
                        <p className="t-caption text-ink-3 mb-1.5">Theme</p>
                        <ThemeSegmented />
                      </div>
                    </div>
                  </>
                )}
              </div>
            </div>
          )}
          
          {/* Zone 2: Listen Live (from md; on phones it's in the page menu) */}
          {!showBackButton && features.liveStream !== false && (
            <div className="hidden md:flex items-center gap-3 flex-shrink-0">
              {/* Listen Live button */}
              <button
                onClick={playLiveStream}
                className={cn(
                  'trail-btn flex items-center gap-2 px-3.5 lg:px-5',
                  isLive && isPlaying
                    ? 'trail-btn-live'
                    : 'trail-btn-outline'
                )}
              >
                {isLive && isPlaying ? (
                  <span className="w-2 h-2 bg-white rounded-full animate-pulse" />
                ) : (
                  <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M8 5v14l11-7z" />
                  </svg>
                )}
                <span className="sr-only lg:not-sr-only">{isLive && isPlaying ? 'Listening' : 'Listen Live'}</span>
              </button>
            </div>
          )}
          
          {/* Zone 3: Spacer - Pushes right content to the edge */}
          <div className="flex-1" />
          
          {/* Zone 4: Right - Notifications + Search + page-specific content */}
          <div className="flex items-center gap-1.5 sm:gap-3 flex-shrink-0">
            <ThemeToggle className="hidden md:inline-flex" />
            {/* Notification centre: birds of note, with the unread count */}
            {onSelectSpecies && <NotificationCentre />}
            
            {/* Species search - desktop */}
            {onSelectSpecies && (
              <SpeciesSearch 
                onSelectSpecies={onSelectSpecies} 
                className="hidden lg:block w-56"
              />
            )}
            
            {/* Species search - mobile */}
            {onSelectSpecies && (
              <MobileSpeciesSearch onSelectSpecies={onSelectSpecies} />
            )}
            
            {/* Page-specific right content (DatePicker, PeriodSelector, etc.) */}
            {rightContent}
          </div>
        </div>
      </div>
    </header>
  );
}

export default AppHeader;
