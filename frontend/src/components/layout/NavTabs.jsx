/**
 * NavTabs Component
 * 
 * The segmented control navigation for switching between the main pages.
 * Used in the header across main pages.
 */

import { cn } from '../../utils/cn';

/**
 * Navigation options configuration
 */
const navOptions = [
  { id: 'today', label: 'Today' },
  { id: 'seasons', label: 'Seasons' },
  { id: 'trends', label: 'Insights' },
  { id: 'learn', label: 'Learning' },
  { id: 'watchlist', label: 'Watchlist' },
];

/**
 * NavTabs Component
 * 
 * @param {Object} props
 * @param {string} props.currentView - Currently active view ('today', 'seasons', 'trends'…)
 * @param {function} props.onNavigate - Callback when a tab is clicked, receives view id
 * @param {string} props.className - Additional classes to apply to the container
 */
function NavTabs({ currentView, onNavigate, className = '' }) {
  return (
    <div className={cn('hidden md:flex items-stretch self-stretch gap-1', className)}>
      {navOptions.map((option) => (
        <button
          key={option.id}
          onClick={() => onNavigate(option.id)}
          className={cn(
            'relative px-2.5 lg:px-4 text-[15px] font-semibold transition-colors',
            'after:absolute after:left-3 after:right-3 after:bottom-0 after:h-[3px] after:rounded-t-full after:transition-colors',
            currentView === option.id
              ? 'text-ink after:bg-accent'
              : 'text-ink-3 hover:text-ink after:bg-transparent hover:after:bg-sunken'
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

/**
 * Get the label for a given view
 * @param {string} viewId - The view identifier
 * @returns {string} The human-readable label
 */
export function getViewLabel(viewId) {
  const option = navOptions.find(opt => opt.id === viewId);
  if (viewId === 'settings') return 'Settings';
  return option?.label || 'Today';
}

/**
 * Export nav options for use in mobile menus
 */
export { navOptions };

export default NavTabs;

