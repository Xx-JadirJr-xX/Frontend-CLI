let asked = false;

/** The user went to the editor or the terminal, which takes the caret when it shows up, however long that takes. */
export const askFocus = () => {
  asked = true;
};

/** Going to another conversation comes after, and wins. */
export const forgetFocus = () => {
  asked = false;
};

/**
 * Whether the user asked for it. Answers once: when it shows up again for another reason, such as
 * changing conversations, the caret belongs to the message.
 */
export function focusAsked(): boolean {
  const answer = asked;
  asked = false;
  return answer;
}
