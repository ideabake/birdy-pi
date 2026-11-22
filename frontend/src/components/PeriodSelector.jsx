/**
 * PeriodSelector Component
 * 
 * A styled dropdown for selecting time periods.
 * Used on Trends and Species pages for filtering data by time range.
 */

import { useState, useEffect, useRef } from 'react';
import { cn } from '../utils/cn';

/**
 * Default period options
 */
const defaultOptions = [
  { value: 7, label: 'Last 7 days' },
  { value: 14, label: 'Last 14 days' },
  { value: 30, label: 'Last 30 days' },
  { value: 90, label: 'Last 90 days' },
  { value: 365, label: 'Last year' },
  { value: 0, label: 'All time' },
];

/**
 * PeriodSelector Component
 * 
 * @param {Object} props
 * @param {number} props.value - Currently selected period value (in days)
 * @param {function} props.onChange - Callback when selection changes, receives the new value
 * @param {Array} props.options - Optional custom options array, defaults to standard periods
 * @param {string} props.className - Additional classes for the container
 */
function PeriodSelector({ 
  value, 
  onChange, 
  options = defaultOptions,
  className = '' 
}) {
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef(null);
  
  // Get the label for current value
  const currentOption = options.find(opt => opt.value === value);
  const currentLabel = currentOption ? currentOption.label : options[0].label;
  
  // Close dropdown when clicking outside
  useEffect(() => {
    if (!isOpen) return;
    
    function handleClickOutside(event) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
        setIsOpen(false);
      }
    }
    
    const timeoutId = setTimeout(() => {
      document.addEventListener('mousedown', handleClickOutside);
    }, 100);
    
    return () => {
      clearTimeout(timeoutId);
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isOpen]);
  
  const handleSelect = (optionValue) => {
    onChange(optionValue);
    setIsOpen(false);
  };
  
  return (
    <div className={cn('relative', className)} ref={dropdownRef}>
      {/* Toggle button */}
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="flex items-center justify-center sm:justify-start gap-2 bg-surface border border-line rounded-lg p-2 sm:px-3 sm:py-2.5 text-sm text-ink-2 hover:border-accent hover:bg-sunken transition-colors"
        title={currentLabel}
      >
        {/* Icon - always visible */}
        <svg className="w-5 h-5 sm:w-4 sm:h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
        </svg>
        {/* Text - hidden on mobile */}
        <span className="font-medium whitespace-nowrap hidden sm:inline">{currentLabel}</span>
        {/* Chevron */}
        <svg 
          className={cn('w-4 h-4 transition-transform hidden sm:block', isOpen && 'rotate-180')} 
          fill="none" 
          stroke="currentColor" 
          viewBox="0 0 24 24"
        >
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
        </svg>
      </button>
      
      {/* Dropdown menu */}
      {isOpen && (
        <>
          {/* Mobile backdrop */}
          <div className="fixed inset-0 z-40 sm:hidden bg-black/20" onClick={() => setIsOpen(false)} />
          
          {/* Menu */}
          <div className="fixed sm:absolute left-4 right-4 sm:left-auto sm:right-0 top-16 sm:top-auto mt-0 sm:mt-2 bg-surface rounded-lg shadow-xl border border-line z-50 py-1 w-auto sm:w-48">
            {options.map((option) => (
              <button
                key={option.value}
                onClick={() => handleSelect(option.value)}
                className={cn(
                  'w-full text-left px-4 py-2.5 text-sm transition-colors',
                  value === option.value
                    ? 'bg-sunken text-ink font-medium'
                    : 'text-ink-2 hover:bg-sunken'
                )}
              >
                {option.label}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

// Export default options for reuse
export { defaultOptions as periodOptions };

export default PeriodSelector;

