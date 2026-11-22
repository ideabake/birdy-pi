/**
 * A spotter's face: their picture when they have one (uploaded in Settings, served from the data
 * folder at /avatars/), otherwise (or if the picture fails to load) their initial on a token colour.
 */

import { useState } from 'react';
import { cn } from '../../utils/cn';

const SIZES = { xs: 'w-5 h-5 text-[10px]', sm: 'w-6 h-6 text-[11px]', md: 'w-9 h-9 text-sm', lg: 'w-11 h-11 text-base' };

export default function SpotterAvatar({ spotter, token = 'above-3', size = 'md', className }) {
  const [broken, setBroken] = useState(false);
  if (!spotter) return null;
  const box = cn('inline-flex items-center justify-center rounded-full overflow-hidden flex-shrink-0 font-semibold', SIZES[size], className);
  if (spotter.avatar && !broken) {
    return <img src={spotter.avatar} alt={spotter.name} title={spotter.name} onError={() => setBroken(true)} className={cn(box, 'object-cover')} />;
  }
  return (
    <span title={spotter.name} aria-label={spotter.name} className={cn(box, 'text-white')} style={{ background: `rgb(var(--${token}))` }}>
      {spotter.name.slice(0, 1).toUpperCase()}
    </span>
  );
}
