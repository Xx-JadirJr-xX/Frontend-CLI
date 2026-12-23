/** Puts the caret in the message of the conversation the user is in. */
export function focusComposer(): void {
  document.querySelector<HTMLTextAreaElement>('.session[data-focused] .composer textarea')?.focus();
}
