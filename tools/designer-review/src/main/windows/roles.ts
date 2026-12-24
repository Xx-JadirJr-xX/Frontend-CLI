import type { Element } from './schema';

/** The names that sites use, so both sides speak of the same things. */
const ROLES: Record<string, string> = {
  button: 'button',
  splitbutton: 'button',
  checkbox: 'checkbox',
  radio: 'radio',
  combobox: 'combobox',
  edit: 'textbox',
  document: 'textbox',
  spinner: 'spinbutton',
  slider: 'slider',
  progress: 'progressbar',
  link: 'link',
  image: 'image',
  menuitem: 'menuitem',
  menu: 'menu',
  menubar: 'menubar',
  tab: 'tab',
  tabs: 'tablist',
  listitem: 'listitem',
  list: 'list',
  treeitem: 'treeitem',
  dataitem: 'row',
  headeritem: 'columnheader',
  toolbar: 'toolbar',
};

export function roleOf({ kind, role, toggle, level }: Pick<Element, 'kind' | 'role'> & Partial<Pick<Element, 'toggle' | 'level'>>): string {
  if (level) return 'heading';
  // Programs made as a site tell their own.
  if (role && /^(button|link|heading|tab|menuitem|checkbox|radio|switch|textbox|searchbox|combobox|option)$/.test(role)) return role;
  if (kind === 'button' && toggle !== undefined && toggle >= 0) return 'button';
  return ROLES[kind] ?? 'generic';
}

/** Whether a person could use it. */
export const isControl = ({ kind, invoke, toggle, selectable, expand, writable, secret }: Element) => kind !== 'scrollbar' && kind !== 'thumb' && (invoke || toggle >= 0 || (selectable && kind !== 'text') || (expand >= 0 && expand !== 3) || writable || secret);
