import { STYLE_ONLY } from './allowed';
import { elementsOf, referencesOf, type SvgElement } from './read';

export interface ReactOptions {
  name: string;
  typescript: boolean;
}

/** `Casa com chaminé` becomes `CasaComChamine`, which React takes for a component. */
export function componentName(name: string): string {
  const words = name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').split(/[^a-zA-Z0-9]+/).filter(Boolean);
  const joined = words.map((word) => word[0]!.toUpperCase() + word.slice(1)).join('');
  return /^[A-Z]/.test(joined) ? joined : `Icone${joined}`;
}

const camel = (name: string) => name.replace(/[-:]([a-z])/g, (_, letter: string) => letter.toUpperCase());
const nameOf = (name: string) => (name.startsWith('aria-') ? name : camel(name));
/** Anything can be in a JavaScript string. JSX has its own rules for what is between quotes. */
const quoted = (value: string) => (/^[^"&\\{}<>\n]*$/.test(value) ? `"${value}"` : `{${JSON.stringify(value)}}`);

/** A component that takes `size` and all that an `<svg>` does. */
export function toReact(root: SvgElement, { name, typescript }: ReactOptions): string {
  // Two copies in a page would share the ids, and one would paint with the gradient of the other.
  const used = new Set([...elementsOf(root)].flatMap(referencesOf));
  const attribute = ([key, value]: [string, string]): string[] => {
    if (key === 'id') return used.has(value) ? [`id={\`\${id}-${escapeTemplate(value)}\`}`] : [];
    if (key === 'href' && value.startsWith('#')) return [`href={\`#\${id}-${escapeTemplate(value.slice(1))}\`}`];
    if (value.includes('url(#')) return [`${nameOf(key)}={\`${escapeTemplate(value).replaceAll('url(#', 'url(#${id}-')}\`}`];
    // Their ids may be gone.
    if (key === 'aria-labelledby' || key === 'aria-describedby') return [];
    if (key === 'style') return [`style={{ ${value.split(';').map((pair) => pair.split(':')).filter(([property]) => STYLE_ONLY.has(property!)).map(([property, setting]) => `${camel(property!)}: ${JSON.stringify(setting)}`).join(', ')} }}`];
    return [`${nameOf(key)}=${quoted(value)}`];
  };
  const write = (element: SvgElement, indent: string): string => {
    const start = [element.name, ...Object.entries(element.attributes).flatMap(attribute)].join(' ');
    if (!element.children.length) return `${indent}<${start} />`;
    const children = element.children.map((child) => (typeof child === 'string' ? `${indent}  {${JSON.stringify(child)}}` : write(child, `${indent}  `)));
    return `${indent}<${start}>\n${children.join('\n')}\n${indent}</${element.name}>`;
  };
  const { width: _, height: __, id: ___, ...rest } = root.attributes;
  const start = ['svg', 'xmlns="http://www.w3.org/2000/svg"', 'width={size}', 'height={size}', ...Object.entries(rest).flatMap(attribute), '{...props}'].join(' ');
  const body = root.children.map((child) => (typeof child === 'string' ? '' : write(child, '      '))).join('\n');
  const needsId = used.size > 0;
  const imports = [needsId ? "import { useId } from 'react';\n" : '', typescript ? "import type { SVGProps } from 'react';\n" : ''].join('');
  const type = typescript ? `: SVGProps<SVGSVGElement> & { size?: number | string }` : '';
  return `${imports}${imports && '\n'}export function ${componentName(name)}({ size = 24, ...props }${type}) {\n${needsId ? '  const id = useId();\n' : ''}  return (\n    <${start}>\n${body}\n    </svg>\n  );\n}\n`;
}

const escapeTemplate = (value: string) => value.replace(/[`\\]|\$\{/g, '\\$&');
