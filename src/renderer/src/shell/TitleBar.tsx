import { Logo } from './Logo';

/** Takes the place of the system title bar. Windows draws its own buttons on the right. */
export function TitleBar() {
  return (
    <header className="titlebar">
      <span className="titlebar-name">
        <Logo size={18} /> IA Desktop
      </span>
    </header>
  );
}
