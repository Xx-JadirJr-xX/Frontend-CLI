import type { PanelTab } from './layout';

let asked: PanelTab | null = null;

/** The user went to a tab of the panel. What is in it takes the caret when it shows up, however long that takes. */
export const askFocus = (tab: PanelTab) => {
  asked = tab;
};

/** Going to another conversation, or moving along the tabs with the arrows, comes after and wins. */
export const forgetFocus = () => {
  asked = null;
};

/**
 * Whether the user asked for it. Answers once: when it shows up again for another reason, such as
 * changing conversations, the caret belongs to the message.
 */
export function focusAsked(tab: PanelTab): boolean {
  if (asked !== tab) return false;
  // Not at once: in development React runs each effect twice in a row, and the second one is the one that stays.
  setTimeout(() => {
    if (asked === tab) asked = null;
  });
  return true;
}
