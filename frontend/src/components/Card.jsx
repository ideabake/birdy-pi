/**
 * Card Component
 * 
 * A flexible card container component using design tokens for consistent styling.
 * Use this as the base for all card-like containers in the app.
 */

import { cn } from '../utils/cn';
import Emphasised from './ui/Emphasised';
import InfoTip from './ui/InfoTip';

/**
 * Card variants define the visual style of the card
 */
const variants = {
  // Default card - white background with subtle shadow and border
  default: 'trail-card',
  
  // Compact card - slightly smaller border radius for tighter layouts
  compact: 'trail-card',
  
  // Subtle card - muted background, no shadow (for nested cards or stat boxes)
  subtle: 'bg-sunken rounded-xl',
  
  // Ghost card - transparent with border only
  ghost: 'bg-transparent rounded-xl border border-line',
};

/**
 * Padding presets for different card sizes
 */
const paddings = {
  none: '',
  sm: 'p-3',
  md: 'p-4',
  // Card padding: 16 on phones, 20 from 700px (DESIGN_SYSTEM.md, section 4)
  lg: 'p-4 min-[700px]:p-5',
};

/**
 * Card Component
 * 
 * @param {Object} props
 * @param {'default' | 'compact' | 'subtle' | 'ghost'} props.variant - Visual style variant
 * @param {'none' | 'sm' | 'md' | 'lg'} props.padding - Internal padding size
 * @param {boolean} props.hover - Whether to add hover effects (shadow and border)
 * @param {boolean} props.clickable - Whether the card should appear clickable
 * @param {string} props.className - Additional CSS classes to apply
 * @param {React.ReactNode} props.children - Card content
 * @param {function} props.onClick - Click handler (makes card interactive)
 * @param {Object} props.rest - Any additional props to pass to the div
 */
function Card({ 
  variant = 'default', 
  padding = 'lg',
  hover = false,
  clickable = false,
  className = '',
  children,
  onClick,
  ...rest
}) {
  // Determine if card should have interactive styles
  const isInteractive = hover || clickable || onClick;
  
  // Build the class string
  const cardClasses = cn(
    // Base variant styles
    variants[variant] || variants.default,
    
    // Padding
    paddings[padding] || paddings.lg,
    
    // Interactive styles
    isInteractive && 'trail-card-hover',
    clickable && 'cursor-pointer',
    
    // Additional classes
    className
  );
  
  return (
    <div 
      className={cardClasses} 
      onClick={onClick}
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      {...rest}
    >
      {children}
    </div>
  );
}

/**
 * Card.Header - A styled header section for cards
 * Typically used for card titles with optional actions
 */
Card.Header = function CardHeader({ className = '', children, ...rest }) {
  return (
    <div 
      className={cn('border-b border-line px-6 py-4', className)} 
      {...rest}
    >
      {children}
    </div>
  );
};

/**
 * Card.Body - The main content area of a card
 */
Card.Body = function CardBody({ className = '', children, ...rest }) {
  return (
    <div className={cn('p-6', className)} {...rest}>
      {children}
    </div>
  );
};

/**
 * Card.Footer - A styled footer section for cards
 * Typically used for metadata, actions, or summary info
 */
Card.Footer = function CardFooter({ className = '', children, ...rest }) {
  return (
    <div 
      className={cn('bg-sunken px-6 py-3 border-t border-line rounded-b-2xl', className)} 
      {...rest}
    >
      {children}
    </div>
  );
};

/**
 * Card.Title - Styled title for cards
 */
Card.Title = function CardTitle({ as: Component = 'h3', className = '', children, ...rest }) {
  return (
    <Component 
      className={cn('font-display text-lg font-semibold text-ink', className)} 
      {...rest}
    >
      {children}
    </Component>
  );
};

/**
 * Card.Eyebrow - small uppercase kicker above the title. `action` (e.g. the share button) and
 * `info` (how to read the card, behind an ⓘ) sit at the top right, level with it. Explanations go
 * in `info`, not in a subtitle under the title.
 */
Card.Eyebrow = function CardEyebrow({ className = '', action, info, children }) {
  if (!action && !info) return <p className={cn('t-eyebrow text-ink-3 mb-1', className)}>{children}</p>;
  return (
    <div className="flex items-center justify-between gap-2 mb-1">
      <p className={cn('t-eyebrow text-ink-3', className)}>{children}</p>
      <div className="flex items-center gap-1 flex-shrink-0">
        {action}
        {info && <InfoTip>{info}</InfoTip>}
      </div>
    </div>
  );
};

/** Card.Takeaway - the finding as a sentence, in the serif (use instead of Title on charts); its numbers in the accent */
Card.Takeaway = function CardTakeaway({ as: Component = 'h3', className = '', children }) {
  return <Component className={cn('t-takeaway text-ink', className)}><Emphasised>{children}</Emphasised></Component>;
};

/** Card.Note - a line of data under the title (counts, who); explanations belong in Eyebrow `info` */
Card.Note = function CardNote({ className = '', children }) {
  return <p className={cn('t-small text-ink-2 mt-1', className)}>{children}</p>;
};

export default Card;

