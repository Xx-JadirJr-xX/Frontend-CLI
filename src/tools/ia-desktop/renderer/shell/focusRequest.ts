let askedAt = -Infinity;

/** The user went to the editor or the terminal, which takes the caret when it shows up. */
export const askFocus = () => {
  askedAt = performance.now();
};

/** Going to another conversation comes after, and wins. */
export const forgetFocus = () => {
  askedAt = -Infinity;
};

/** False when it shows up for another reason, such as changing conversations: the caret belongs to the message. */
export const focusAsked = () => performance.now() - askedAt < 500;
