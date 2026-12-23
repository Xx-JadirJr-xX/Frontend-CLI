import { create } from 'zustand';
import { errorText } from './ui/format';

interface Notice {
  text: string;
  tone: 'info' | 'error';
}

/** What the user has to know but that belongs to no screen in particular. */
export const useNotice = create<{ notice: Notice | null }>()(() => ({ notice: null }));

export const tell = (text: string, tone: Notice['tone'] = 'info') => useNotice.setState({ notice: { text, tone } });

/** Shows why something failed, for actions with no place of their own to say it. */
export function attempt(action: Promise<unknown>): void {
  action.catch((reason: unknown) => tell(errorText(reason), 'error'));
}
