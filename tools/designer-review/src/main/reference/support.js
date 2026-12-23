// Stands in for the `support.js` of the canvas when the prototype came without it. Runs inside the
// page of the prototype, and follows what the format of the `.dc.html` files says in its reference.
(() => {
  const warned = new Set();
  /** What the tool shows to the user as not understood. */
  const warn = (text) => {
    if (warned.has(text)) return;
    warned.add(text);
    console.warn(`[prototype] ${text}`);
  };

  class DCLogic {
    constructor(props) {
      this.props = props;
      this.state = {};
    }
    setState(change, done) {
      const next = typeof change === 'function' ? change(this.state, this.props) : change;
      this.state = { ...this.state, ...next };
      this.forceUpdate(done);
    }
    forceUpdate(done) {
      if (done) (this.$done ??= []).push(done);
      if (this.$queued) return;
      this.$queued = true;
      queueMicrotask(() => {
        this.$queued = false;
        this.$draw?.();
        for (const call of this.$done?.splice(0) ?? []) call();
      });
    }
    renderVals() {
      return {};
    }
  }
  const React = { createRef: () => ({ current: null }), Component: DCLogic };

  // ---- Reading a component

  /** `<template>` is allowed inside tables and lists, where the parser would throw unknown elements out. */
  const parse = (source) => {
    const template = document.createElement('template');
    template.innerHTML = source.replace(/<(\/?)(sc-for|sc-if)(?=[\s>])/gi, (_, slash, name) => (slash ? '</template' : `<template data-control="${name.toLowerCase()}"`));
    return template.content;
  };

  const loaded = new Map();
  function load(url) {
    if (!loaded.has(url)) {
      loaded.set(
        url,
        fetch(url).then(async (response) => {
          if (!response.ok) throw new Error(`O componente ${decodeURIComponent(new URL(url).pathname.slice(1))} não veio no protótipo.`);
          const source = await response.text();
          const markup = /<x-dc[^>]*>([\s\S]*)<\/x-dc>/i.exec(source)?.[1];
          if (markup === undefined) throw new Error('A tela não tem a parte <x-dc>.');
          const script = new DOMParser().parseFromString(source.replace(/<x-dc[^>]*>[\s\S]*<\/x-dc>/i, ''), 'text/html').querySelector('script[data-dc-script]');
          let declared = {};
          try {
            declared = JSON.parse(script?.getAttribute('data-props') || '{}');
          } catch {
            warn('As propriedades de um componente (data-props) não puderam ser lidas.');
          }
          const Logic = script ? new Function('DCLogic', 'React', `${script.textContent}\nreturn typeof Component === 'undefined' ? DCLogic : Component;`)(DCLogic, React) : DCLogic;
          return { url, content: parse(markup), Logic, declared };
        }),
      );
    }
    return loaded.get(url);
  }

  // ---- Values

  const HOLE = /\{\{\s*([^{}]*?)\s*\}\}/g;
  const WHOLE = /^\s*\{\{\s*([^{}]*?)\s*\}\}\s*$/;
  function lookup(path, scope) {
    if (path === 'true') return true;
    if (path === 'false') return false;
    if (path === 'null') return null;
    if (path === 'undefined') return undefined;
    if (/^-?\d+(\.\d+)?$/.test(path)) return Number(path);
    if (/^(['"]).*\1$/.test(path)) return path.slice(1, -1);
    if (!/^[$\w]+(\.[$\w]+)*$/.test(path)) {
      warn(`O valor {{ ${path} }} é uma conta, que o formato não aceita.`);
      return undefined;
    }
    return path.split('.').reduce((value, key) => value?.[key], scope);
  }
  const asText = (value) => (value === null || value === undefined || typeof value === 'boolean' ? '' : Array.isArray(value) ? value.map(asText).join('') : typeof value === 'object' ? (warn('Um valor é um elemento do React, que não é mostrado.'), '') : String(value));
  /** The value itself when the hole is all there is, and otherwise a text with the holes filled. */
  function resolve(text, scope) {
    const whole = WHOLE.exec(text);
    return whole ? lookup(whole[1], scope) : text.replace(HOLE, (_, path) => asText(lookup(path, scope)));
  }
  const camel = (name) => name.replace(/-([a-z0-9])/g, (_, letter) => letter.toUpperCase());

  // ---- From the template to a description of what to draw

  function* describe(nodes, scope, owner) {
    for (const node of nodes) {
      if (node.nodeType === Node.TEXT_NODE) {
        const value = resolve(node.data, scope);
        yield { text: typeof value === 'string' ? value : asText(value) };
      } else if (node.nodeType === Node.ELEMENT_NODE) {
        const control = node.localName === 'template' ? node.dataset.control : null;
        if (control === 'sc-if') {
          if (resolve(node.getAttribute('value') ?? '', scope)) yield* describe(node.content.childNodes, scope, owner);
        } else if (control === 'sc-for') {
          const list = resolve(node.getAttribute('list') ?? '', scope);
          const as = node.getAttribute('as') || 'item';
          let index = 0;
          for (const item of typeof list === 'number' ? Array.from({ length: list }, (_, i) => i) : list?.[Symbol.iterator] ? list : []) yield* describe(node.content.childNodes, { ...scope, [as]: item, $index: index++ }, owner);
        } else if (node.localName === 'helmet') {
          owner.helmet ??= [...node.childNodes].filter(({ nodeType }) => nodeType === Node.ELEMENT_NODE);
        } else if (node.localName === 'dc-import') {
          const props = {};
          for (const { name, value } of node.attributes) if (!/^(name|hint-size)$/.test(name)) props[camel(name)] = resolve(value, scope);
          const name = asText(resolve(node.getAttribute('name') ?? '', scope));
          yield { component: new URL(`${name}.dc.html`, owner.url).href, props };
        } else {
          if (node.localName === 'x-import') warn('Um componente de sistema de design (x-import) não foi montado.');
          const attributes = {};
          for (const { name, value } of node.attributes) attributes[name] = resolve(value, scope);
          yield { tag: node.localName, space: node.namespaceURI, attributes, children: [...describe(node.childNodes, scope, owner)] };
        }
      }
    }
  }

  // ---- From the description to the page

  const EVENTS = { onchange: 'input', ondoubleclick: 'dblclick', onfocus: 'focusin', onblur: 'focusout', onmouseenter: 'mouseenter', onmouseleave: 'mouseleave' };
  function setAttribute(element, name, value, before) {
    if (name === 'ref') {
      if (value === before) return;
      if (typeof value === 'function') value(element);
      else if (value && typeof value === 'object') value.current = element;
    } else if (/^on[a-z]/.test(name)) {
      const handlers = (element.$handlers ??= {});
      const type = name === 'onchange' && /^(select|input)$/.test(element.localName) && !/^(text|search|email|password|number|tel|url|range|)$/.test(element.type ?? '') ? 'change' : EVENTS[name] ?? name.slice(2);
      if (!(name in handlers)) element.addEventListener(type, (event) => handlers[name]?.call(null, event));
      handlers[name] = typeof value === 'function' ? value : null;
    } else if (name === 'style' && value && typeof value === 'object') {
      element.removeAttribute('style');
      for (const [key, part] of Object.entries(value)) {
        const property = key.startsWith('--') ? key : key.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
        const unitless = /^(--.*|opacity|z-index|font-weight|line-height|flex|flex-grow|flex-shrink|order|zoom|grid-(row|column).*)$/.test(property);
        if (part !== null && part !== undefined) element.style.setProperty(property, typeof part === 'number' && part !== 0 && !unitless ? `${part}px` : String(part));
      }
    } else if (value === before) {
      return;
    } else if (value === null || value === undefined || value === false || typeof value === 'function') {
      if (value === false && /^(aria|data)-/.test(name)) element.setAttribute(name, 'false');
      else element.removeAttribute(name);
      if (name === 'checked') element.checked = false;
    } else {
      const text = value === true && !/^(aria|data)-/.test(name) ? '' : asText(value === true ? 'true' : value);
      if (name === 'value' && 'value' in element) {
        if (element.value !== text) element.value = text;
        if (element.localName !== 'input') return;
      }
      if (name === 'checked') element.checked = true;
      element.setAttribute({ classname: 'class', htmlfor: 'for', defaultvalue: 'value', defaultchecked: 'checked' }[name] ?? name, text);
    }
  }

  const fits = (element, next) => {
    const drawn = element?.$drawn;
    return drawn && ('text' in next ? 'text' in drawn : next.component ? drawn.component === next.component : drawn.tag === next.tag);
  };

  function draw(parent, wanted) {
    let place = parent.firstChild;
    for (const next of wanted) {
      let element = place;
      if (!fits(element, next)) {
        element = 'text' in next ? document.createTextNode('') : next.component ? document.createElement('div') : document.createElementNS(next.space, next.tag);
        element.$drawn = null;
        parent.insertBefore(element, place);
      } else place = place.nextSibling;
      const before = element.$drawn;
      element.$drawn = next;
      if ('text' in next) {
        if (element.data !== next.text) element.data = next.text;
      } else if (next.component) {
        if (!before) {
          // Has no box of its own, so the layout of the parent applies to what is inside.
          element.style.display = 'contents';
          mount(element, next.component, next.props).catch((error) => warn(error.message));
        } else if (element.$instance) {
          const { $instance: instance } = element;
          instance.props = next.props;
          instance.$draw();
        }
      } else {
        for (const name of Object.keys(before?.attributes ?? {})) if (!(name in next.attributes)) setAttribute(element, name, undefined, before.attributes[name]);
        const { value, ...others } = next.attributes;
        for (const [name, attribute] of Object.entries(others)) setAttribute(element, name, attribute, before?.attributes[name]);
        draw(element, next.children);
        // After the options of a list exist.
        if (value !== undefined) setAttribute(element, 'value', value, undefined);
      }
    }
    while (place) {
      const next = place.nextSibling;
      unmount(place);
      place.remove();
      place = next;
    }
  }

  function unmount(element) {
    element.$instance?.componentWillUnmount?.();
    if (element.$instance) element.$instance.$draw = null;
    element.childNodes?.forEach(unmount);
  }

  const heads = new Set();
  async function mount(root, url, props) {
    const { content, Logic, declared } = await load(url);
    const isPage = root === page;
    // Only the screen itself starts with what its panel shows. A component gets what is passed to it.
    const given = isPage ? Object.fromEntries(Object.entries(declared).filter(([name, value]) => name !== '$preview' && value?.default !== undefined).map(([name, value]) => [name, value.default])) : props;
    const instance = new Logic(given);
    instance.props = given;
    root.$instance = instance;
    const owner = { url, helmet: null };
    let first = true;
    instance.$draw = () => {
      const previous = instance.$last;
      instance.$last = { props: instance.props, state: instance.state };
      const values = { props: instance.props, state: instance.state, ...instance.renderVals() };
      const wanted = [...describe(content.childNodes, values, owner)];
      if (first && !heads.has(url)) {
        heads.add(url);
        for (const element of owner.helmet ?? []) {
          const copy = document.createElement(element.localName);
          for (const { name, value } of element.attributes) copy.setAttribute(name, asText(resolve(value, values)));
          copy.textContent = asText(resolve(element.textContent, values));
          document.head.append(copy);
        }
      }
      draw(root, wanted);
      if (!first) instance.componentDidUpdate?.(previous.props, previous.state);
    };
    instance.$draw();
    first = false;
    instance.componentDidMount?.();
  }

  const page = document.createElement('div');
  page.style.display = 'contents';
  const start = async () => {
    const source = document.querySelector('x-dc');
    if (!source) return;
    try {
      await mount(page, location.origin + location.pathname, null);
    } catch (error) {
      warn(`A tela não pôde ser montada: ${error.message}`);
    }
    source.replaceWith(page);
    document.documentElement.dataset.dcReady = '';
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else void start();
})();
