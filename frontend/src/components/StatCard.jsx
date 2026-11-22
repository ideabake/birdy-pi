/**
 * StatCard Component
 * 
 * A unified stat display component that merges the Dashboard's StatCard 
 * (with icons) and Species' StatBox (with sublabels).
 * 
 * Use this for displaying key statistics and metrics throughout the app.
 */

import { cn } from '../utils/cn';

/**
 * Icon definitions for different stat types
 */
const icons = {
  sound: (
    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.536 8.464a5 5 0 010 7.072m2.828-9.9a9 9 0 010 12.728M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z" />
    </svg>
  ),
  bird: (
    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8" />
    </svg>
  ),
  star: (
    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11.049 2.927c.3-.921 1.603-.921 1.902 0l1.519 4.674a1 1 0 00.95.69h4.915c.969 0 1.371 1.24.588 1.81l-3.976 2.888a1 1 0 00-.363 1.118l1.518 4.674c.3.922-.755 1.688-1.538 1.118l-3.976-2.888a1 1 0 00-1.176 0l-3.976 2.888c-.783.57-1.838-.197-1.538-1.118l1.518-4.674a1 1 0 00-.363-1.118l-3.976-2.888c-.784-.57-.38-1.81.588-1.81h4.914a1 1 0 00.951-.69l1.519-4.674z" />
    </svg>
  ),
  clock: (
    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
    </svg>
  ),
  calendar: (
    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
    </svg>
  ),
  chart: (
    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
    </svg>
  ),
};

/**
 * StatCard Component
 * 
 * @param {Object} props
 * @param {string} props.label - The label/title for the stat
 * @param {string|number} props.value - The main value to display
 * @param {string} props.icon - Optional icon key ('sound', 'bird', 'star', 'clock', 'calendar', 'chart')
 * @param {string} props.sublabel - Optional sublabel below the value
 * @param {boolean} props.isText - Whether value is text (uses smaller font)
 * @param {'default' | 'compact'} props.variant - Visual variant
 * @param {string} props.className - Additional classes
 */
function StatCard({ 
  label, 
  value, 
  icon, 
  sublabel,
  isText = false,
  variant = 'default',
  className = '' 
}) {
  // Variant styles
  const variantStyles = {
    // Default - white card with border (Dashboard style)
    default: 'trail-card p-4',
    // Compact - subtle background, centered (Species page style)
    compact: 'bg-sunken rounded-xl p-3 text-center',
  };
  
  // Value text size based on variant and isText
  const valueStyles = {
    default: isText ? 'text-lg truncate' : 'text-3xl',
    compact: isText ? 'text-sm' : 'text-2xl',
  };

  return (
    <div className={cn(variantStyles[variant], className)}>
      {/* Label with optional icon */}
      <div className={cn(
        'flex items-center gap-2 text-accent mb-2',
        variant === 'compact' && 'justify-center'
      )}>
        {icon && icons[icon]}
        <span className="text-[11px] font-semibold uppercase tracking-wider">{label}</span>
      </div>
      
      {/* Main value (no count-up animation: DESIGN_SYSTEM.md, section 7) */}
      <p className={cn(
        'font-sans font-semibold text-ink tabular',
        valueStyles[variant]
      )}>
        {!isText && typeof value === 'number' ? (
          value.toLocaleString('en-GB')
        ) : (
          value
        )}
      </p>
      
      {/* Optional sublabel */}
      {sublabel && (
        <p className="text-xs text-ink-3 mt-0.5">{sublabel}</p>
      )}
    </div>
  );
}

export default StatCard;

