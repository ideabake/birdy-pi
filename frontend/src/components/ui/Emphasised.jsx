/**
 * Numbers picked out in the accent colour inside a sentence, as on the share cards
 * (backend/services/shareCard/frame.js, emphasised()). Strings are split; other children pass through.
 *
 * <Emphasised>About a usual day so far: 1,272 detections by 19:45</Emphasised>
 */

import { Children } from 'react';

const NUMBER = /(\d(?:[\d,.:]*\d)?)/;

const MONTH = '(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*';
const DAY_BEFORE_MONTH = new RegExp(`^\\s${MONTH}\\b`);
const MONTH_BEFORE_YEAR = new RegExp(`\\b${MONTH}\\s$`);

/**
 * "Swifts stayed 109 days" → [{ part: 'Swifts stayed ', number: false }, { part: '109', number: true }, …].
 * Dates stay plain ("28 Apr", "June 2026"): picked out, they read as noise rather than findings.
 */
export function emphasiseNumbers(text) {
  const parts = String(text).split(NUMBER).filter(Boolean);
  return parts.map((part, i) => {
    if (!/^\d/.test(part)) return { part, number: false };
    const date = DAY_BEFORE_MONTH.test(parts[i + 1] ?? '') || (part.length === 4 && MONTH_BEFORE_YEAR.test(parts[i - 1] ?? ''));
    return { part, number: !date };
  });
}

export default function Emphasised({ children, className = 'text-accent' }) {
  return Children.map(children, (child) => {
    if (typeof child !== 'string' && typeof child !== 'number') return child;
    return emphasiseNumbers(child).map(({ part, number }, i) => (
      number ? <span key={i} className={`${className} tabular`}>{part}</span> : part
    ));
  });
}
