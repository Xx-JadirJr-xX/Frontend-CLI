import { z } from 'zod';

/** What `window-reader.exe` answers. It tells about a program that can be anyone's, so nothing is taken for granted. */
const number = z.number().finite();

export const windows = z.array(z.object({ window: number, title: z.string(), program: z.string(), process: number, width: number, height: number })).max(1000);
export type OpenWindow = z.infer<typeof windows>[number];

const element = z.object({
  id: z.number().int(),
  parent: z.number().int(),
  /** 0 is the window itself. The others are on top of it: menus, lists and dialogs. */
  layer: z.number().int(),
  kind: z.string().max(40),
  name: z.string(),
  /** Where it is among the others, to find it again. */
  path: z.string(),
  x: number,
  y: number,
  width: number,
  height: number,
  enabled: z.boolean(),
  focusable: z.boolean(),
  focused: z.boolean(),
  hidden: z.boolean(),
  secret: z.boolean(),
  className: z.string(),
  framework: z.string(),
  role: z.string(),
  value: z.string(),
  writable: z.boolean(),
  /** Whether a password has something typed. What it is never comes. */
  filled: z.boolean(),
  invoke: z.boolean(),
  /** 0 closed, 1 open, 2 partly, 3 has nothing inside. -1 when it does not open. */
  expand: z.number().int(),
  /** 0 off, 1 on, 2 in between. -1 when it is not something to mark. */
  toggle: z.number().int(),
  selectable: z.boolean(),
  selected: z.boolean(),
  level: z.number().int(),
  font: z.object({ family: z.string(), size: number, weight: number, italic: z.boolean() }).optional(),
});
export type Element = z.infer<typeof element>;

export const view = z.object({ width: number, height: number, scale: number, quiet: z.boolean(), full: z.boolean(), title: z.string(), elements: z.array(element).max(5000), picture: z.string() });
export type View = z.infer<typeof view>;

const spot = z.object({ kind: z.string(), name: z.string(), role: z.string(), path: z.string(), secret: z.boolean(), value: z.string(), writable: z.boolean(), x: number, y: number });
export const watched = z.union([z.object({ do: z.literal('press'), key: z.enum(['Enter', 'Escape', 'ArrowDown', 'ArrowUp']) }), z.object({ do: z.enum(['click', 'type']), on: spot })]);
export type Watched = z.infer<typeof watched>;
