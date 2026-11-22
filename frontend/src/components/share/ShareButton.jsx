/**
 * The share icon on a card. Opens the share sheet; `variants` (or `build`, called on open so
 * nothing is computed until someone taps) are the card's possible contents as payloads.
 *
 * <ShareButton kind="fact" variants={[{ label: 'Swifts', data: factPayload(f) }]} filename="birdy-swifts" />
 */

import { useState } from 'react';
import { PiExportBold } from 'react-icons/pi';
import ShareSheet from './ShareSheet';
import { cn } from '../../utils/cn';

export default function ShareButton({ kind, variants, build, label = 'Share as image', className, ...sheet }) {
  const [open, setOpen] = useState(null);
  const show = (e) => {
    e.stopPropagation();
    setOpen(variants || build());
  };
  return (
    <>
      <button
        type="button"
        onClick={show}
        className={cn('inline-flex items-center justify-center w-8 h-8 -m-1 rounded-full text-ink-3 hover:text-ink hover:bg-sunken focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent', className)}
        aria-label={label}
        title={label}
      >
        <PiExportBold className="w-[18px] h-[18px]" aria-hidden="true" />
      </button>
      {open && <ShareSheet kind={kind} variants={open} onClose={() => setOpen(null)} {...sheet} />}
    </>
  );
}
