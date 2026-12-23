import { useCallback, useState } from 'react';
import { FORMATS, PRESETS, QUALITIES, type ConversionSettings } from '@tool/shared/convert';

const KEY = 'video.conversion';
/** What the presets do not cover. */
export const CUSTOM = 'custom';

interface Choice {
  preset: string;
  settings: ConversionSettings;
}

function read(): Choice {
  const first = { preset: PRESETS[0]!.id, settings: PRESETS[0]!.settings };
  try {
    const { preset, settings } = JSON.parse(localStorage.getItem(KEY) ?? '') as Choice;
    const known = PRESETS.find(({ id }) => id === preset);
    // A preset may have changed since it was chosen.
    if (known) return { preset, settings: { ...known.settings, hardware: settings.hardware } };
    return FORMATS.includes(settings.format) && QUALITIES.includes(settings.quality) ? { preset: CUSTOM, settings: { ...first.settings, ...settings } } : first;
  } catch {
    return first;
  }
}

/** What was chosen last, which is still there the next time. */
export function useChoice() {
  const [choice, setChoice] = useState(read);
  const choose = useCallback((next: Choice) => {
    setChoice(next);
    localStorage.setItem(KEY, JSON.stringify(next));
  }, []);
  return { ...choice, choose };
}
