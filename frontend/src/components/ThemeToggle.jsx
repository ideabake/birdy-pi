/**
 * Theme switch: one icon button that cycles Light → Dark → Auto (follow the system).
 * The choice is stored per device (src/theme.js).
 */

import { MdLightMode, MdDarkMode, MdBrightnessAuto } from 'react-icons/md';
import { useTheme, THEMES } from '../theme';

const META = {
  light: { Icon: MdLightMode, label: 'Light' },
  dark: { Icon: MdDarkMode, label: 'Dark' },
  auto: { Icon: MdBrightnessAuto, label: 'Auto (follows your device)' },
};

/** Segmented Light / Dark / Auto control, for menus (the phone header has no room for the icon). */
export function ThemeSegmented({ className = '' }) {
  const [theme, setTheme] = useTheme();
  return (
    <div role="radiogroup" aria-label="Theme" className={`flex gap-1 p-1 rounded-full bg-sunken ${className}`}>
      {THEMES.map((t) => (
        <button
          key={t}
          type="button"
          role="radio"
          aria-checked={theme === t}
          onClick={() => setTheme(t)}
          className={`flex-1 min-h-[32px] px-2 rounded-full t-caption font-semibold transition-colors ${
            theme === t ? 'bg-surface text-ink shadow-sm' : 'text-ink-3 hover:text-ink'
          }`}
        >
          {t === 'auto' ? 'Auto' : META[t].label}
        </button>
      ))}
    </div>
  );
}

export default function ThemeToggle({ className = '' }) {
  const [theme, setTheme] = useTheme();
  const next = THEMES[(THEMES.indexOf(theme) + 1) % THEMES.length];
  const { Icon, label } = META[theme];
  return (
    <button
      type="button"
      onClick={() => setTheme(next)}
      className={`relative p-2 text-ink-2 hover:text-ink hover:bg-sunken rounded-lg transition-colors ${className}`}
      aria-label={`Theme: ${label}. Switch to ${META[next].label.split(' ')[0]}`}
      title={`Theme: ${label}`}
    >
      <Icon className="w-6 h-6" aria-hidden="true" />
    </button>
  );
}
