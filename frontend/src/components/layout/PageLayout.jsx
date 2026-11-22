/**
 * PageLayout Component
 * 
 * A consistent page wrapper that provides the standard layout structure.
 * Includes the header, main content area, and footer.
 */

import AppHeader from './AppHeader';
import AppFooter from './AppFooter';
import { cn } from '../../utils/cn';

/**
 * PageLayout Component
 * 
 * @param {Object} props
 * @param {string} props.currentView - Currently active view for navigation highlighting
 * @param {function} props.onNavigate - Navigation callback
 * @param {function} props.onSelectSpecies - Callback when a species is selected from search
 * @param {React.ReactNode} props.rightContent - Optional content for header right side
 * @param {boolean} props.showBackButton - Whether to show back button instead of nav
 * @param {function} props.onBack - Callback for back button
 * @param {boolean} props.fullWidth - Whether to remove max-width constraint on main content
 * @param {boolean} props.noPadding - Whether to remove padding from main content
 * @param {string} props.className - Additional classes for the main content area
 * @param {React.ReactNode} props.children - Page content
 */
function PageLayout({ 
  currentView,
  onNavigate,
  onSelectSpecies,
  rightContent,
  showBackButton = false,
  onBack,
  fullWidth = false,
  noPadding = false,
  className = '',
  children 
}) {
  // Main content wrapper classes
  const mainClasses = cn(
    !fullWidth && 'max-w-7xl mx-auto',
    !noPadding && 'px-4 sm:px-6 lg:px-8 py-8',
    className
  );

  return (
    <div className="min-h-screen">
      {/* Header */}
      <AppHeader
        currentView={currentView}
        onNavigate={onNavigate}
        onSelectSpecies={onSelectSpecies}
        rightContent={rightContent}
        showBackButton={showBackButton}
        onBack={onBack}
      />
      
      {/* Main Content */}
      <main className={mainClasses}>
        {children}
      </main>
      
      {/* Footer */}
      <AppFooter />
    </div>
  );
}

export default PageLayout;

