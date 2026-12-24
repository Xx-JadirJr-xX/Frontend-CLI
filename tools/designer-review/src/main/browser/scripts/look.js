// Runs inside a page, in a world of its own: the page cannot see it or change it. Everything it
// returns still comes from a page that can be anyone's, so the main process checks it again.
(() => {
  if (globalThis.review) return;

  const MAX_LOOKS = 5000;
  const PICTURES = new Set(['img', 'svg', 'canvas', 'video', 'iframe', 'object', 'embed']);
  const FIELDS = new Set(['input', 'select', 'textarea']);
  const SKIPPED = new Set(['script', 'style', 'noscript', 'template', 'head', 'option', 'optgroup', 'datalist', 'br', 'wbr', 'source', 'track', 'area', 'param']);
  const CONTROLS = 'a[href],button,input:not([type=hidden]),select,textarea,summary,[contenteditable=""],[contenteditable=true],[onclick],[tabindex]:not([tabindex="-1"]),[role=button],[role=link],[role=tab],[role=menuitem],[role=checkbox],[role=radio],[role=switch],[role=option],[role=combobox],[role=textbox]';
  const SECRET = /(^|\s)(current-password|new-password|one-time-code|cc-[a-z-]+)(\s|$)/;

  const tidy = (text, size = 300) => (text ?? '').replace(/\s+/g, ' ').trim().slice(0, size);
  const round = (value) => Math.round(value * 100) / 100;

  // ---- Colours, all in the same notation

  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1;
  const paint = canvas.getContext('2d', { willReadFrequently: true });
  const colors = new Map();
  /** `#RRGGBB`, or `#RRGGBBAA` when something shows through. The page can write colours in a dozen ways. */
  function hex(color) {
    // The usual notation needs no drawing, which would lose some of the colour of what is almost clear.
    const usual = /^rgba?\((\d+), (\d+), (\d+)(?:, ([\d.]+))?\)$/.exec(color);
    if (usual && !colors.has(color)) {
      const parts = [usual[1], usual[2], usual[3], ...(usual[4] === undefined ? [] : [Math.round(Number(usual[4]) * 255)])];
      colors.set(color, `#${parts.map((part) => Number(part).toString(16).padStart(2, '0')).join('').toUpperCase()}`);
    }
    if (!colors.has(color)) {
      paint.clearRect(0, 0, 1, 1);
      paint.fillStyle = '#000';
      paint.fillStyle = color;
      paint.fillRect(0, 0, 1, 1);
      const data = [...paint.getImageData(0, 0, 1, 1).data];
      const text = data.map((value) => value.toString(16).padStart(2, '0')).join('').toUpperCase();
      colors.set(color, `#${data[3] === 255 ? text.slice(0, 6) : text}`);
    }
    return colors.get(color);
  }
  const alpha = (color) => (color.length === 9 ? parseInt(color.slice(7), 16) / 255 : 1);
  const withColors = (text) => text.replace(/(?:rgba?|hsla?|hwb|oklch|oklab|lab|lch|color)\([^()]*\)/g, hex);

  function shadowOf(style) {
    if (style.boxShadow === 'none') return '';
    return withColors(style.boxShadow).split(/,\s*/).filter((part) => alpha(/#[0-9A-F]+/.exec(part)?.[0] ?? '#000000') > 0.01).join(', ');
  }

  // ---- Fonts

  const fonts = new Map();
  const SAMPLE = 'mmMWliI10 @áçg';
  const widthOf = (family) => {
    paint.font = `100px ${family}`;
    return paint.measureText(SAMPLE).width;
  };
  /** The font that is really used, and how wide it writes: the same font can go by several names. */
  function fontOf(list) {
    if (!fonts.has(list)) {
      const families = list.split(/,(?=(?:[^"']*["'][^"']*["'])*[^"']*$)/).map((name) => name.trim());
      const generic = /^(serif|sans-serif|monospace|cursive|fantasy|system-ui|ui-[a-z-]+|math|emoji)$/;
      const used = families.find((name) => generic.test(name) || ['serif', 'monospace'].some((other) => widthOf(`${name}, ${other}`) !== widthOf(other))) ?? families.at(-1);
      fonts.set(list, { family: used.replace(/["']/g, '').replace(/^__(.+?)_[0-9a-f]{6}$/i, '$1').replaceAll('_', ' '), fingerprint: round(widthOf(list)) });
    }
    return fonts.get(list);
  }

  // ---- Roles and names, from Chromium itself

  const roleOf = (element) => element.computedRole || 'generic';
  const secret = (element) => element.localName === 'input' && (element.type === 'password' || SECRET.test(element.autocomplete || element.getAttribute('autocomplete') || ''));
  /** The name of a field never includes what is typed in it. */
  const nameOf = (element) => tidy(element.computedName, 200);

  function pathOf(element) {
    const parts = [];
    for (let node = element; node && node !== document.documentElement; ) {
      if (node.id && /^[A-Za-z][\w-]*$/.test(node.id) && node.getRootNode().querySelectorAll(`#${node.id}`).length === 1) {
        parts.unshift(`#${node.id}`);
        if (node.getRootNode() === document) break;
      } else {
        const same = node.parentNode ? [...node.parentNode.children].filter(({ localName }) => localName === node.localName) : [node];
        parts.unshift(same.length > 1 ? `${CSS.escape(node.localName)}:nth-of-type(${same.indexOf(node) + 1})` : CSS.escape(node.localName));
      }
      const root = node.getRootNode();
      if (!node.parentElement && root instanceof ShadowRoot) {
        parts.unshift('>>>');
        node = root.host;
      } else node = node.parentElement;
    }
    return parts.join(' > ').replaceAll('> >>> >', '>>>').slice(0, 1500);
  }
  function byPath(path) {
    let root = document;
    let found = null;
    for (const part of path.split('>>>')) {
      try {
        found = root?.querySelector(part.trim());
      } catch {
        return null;
      }
      root = found?.shadowRoot;
    }
    return found;
  }

  const boxOf = (element) => {
    const { x, y, width, height } = element.getBoundingClientRect();
    return { x: x + scrollX, y: y + scrollY, width, height };
  };
  const isShown = (element) => {
    const { width, height } = element.getBoundingClientRect();
    return width > 0 && height > 0 && element.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  };
  const childrenOf = (element) => [...(element.shadowRoot ?? (element.localName === 'slot' && element.assignedNodes().length ? { childNodes: element.assignedNodes() } : element)).childNodes];

  // ---- What can be seen, in one flat list

  /** The part of a rectangle that is inside another. */
  function cut(rect, limit) {
    if (!limit) return rect;
    const x = Math.max(rect.x, limit.x);
    const y = Math.max(rect.y, limit.y);
    return { x, y, width: Math.min(rect.x + rect.width, limit.x + limit.width) - x, height: Math.min(rect.y + rect.height, limit.y + limit.height) - y };
  }
  const isEmpty = ({ x, y, width, height }) => width < 1 || height < 1 || width * height < 3 || x + width <= 0 || y + height <= 0;

  function rectOfText(nodes) {
    const range = document.createRange();
    const rects = nodes.flatMap((node) => (range.selectNodeContents(node), [...range.getClientRects()])).filter(({ width, height }) => width > 0 && height > 0);
    if (!rects.length) return null;
    let [left, top, right, bottom, lines, lineEnd] = [Infinity, Infinity, -Infinity, -Infinity, 0, -Infinity];
    for (const rect of rects.sort((a, b) => a.top - b.top)) {
      if (rect.top >= lineEnd - rect.height * 0.35) lines += 1;
      lineEnd = Math.max(lineEnd, rect.bottom);
      left = Math.min(left, rect.left);
      top = Math.min(top, rect.top);
      right = Math.max(right, rect.right);
      bottom = Math.max(bottom, rect.bottom);
    }
    return { rect: { x: left + scrollX, y: top + scrollY, width: right - left, height: bottom - top }, lines };
  }

  const shown = (text, style) => (style.textTransform === 'uppercase' ? text.toUpperCase() : style.textTransform === 'lowercase' ? text.toLowerCase() : text);

  function textStyle(style) {
    const { family, fingerprint } = fontOf(style.fontFamily);
    const clear = hex(style.webkitTextFillColor || style.color);
    return {
      color: clear, fontSize: round(parseFloat(style.fontSize)), fontWeight: Number(style.fontWeight), fontFamily: family.slice(0, 100), fontFingerprint: fingerprint,
      italic: style.fontStyle !== 'normal', decoration: style.textDecorationLine === 'none' ? '' : style.textDecorationLine.slice(0, 60),
      letterSpacing: style.letterSpacing === 'normal' ? 0 : round(parseFloat(style.letterSpacing)), lineHeight: style.lineHeight === 'normal' ? null : round(parseFloat(style.lineHeight)),
    };
  }

  const SIDES = ['Top', 'Right', 'Bottom', 'Left'];
  function boxStyle(style, { width, height }) {
    const borders = SIDES.map((side) => {
      const size = style[`border${side}Style`] === 'none' ? 0 : round(parseFloat(style[`border${side}Width`]));
      const color = hex(style[`border${side}Color`]);
      return size && alpha(color) > 0.01 ? `${size}px ${color}` : '0';
    });
    const picture = style.backgroundImage === 'none' ? '' : withColors(style.backgroundImage).replace(/url\([^)]*\)/g, 'imagem').slice(0, 300);
    // Beyond half the side, more changes nothing.
    const radius = ['TopLeft', 'TopRight', 'BottomRight', 'BottomLeft'].map((corner) => {
      const value = style[`border${corner}Radius`].split(' ')[0];
      return round(Math.min(value.endsWith('%') ? (parseFloat(value) / 100) * width : parseFloat(value), Math.min(width, height) / 2));
    });
    const outline = style.outlineStyle === 'none' || !parseFloat(style.outlineWidth) ? '' : style.outlineStyle === 'auto' ? 'padrão' : `${round(parseFloat(style.outlineWidth))}px ${hex(style.outlineColor)}`;
    return { background: hex(style.backgroundColor), picture, borders, radius, shadow: shadowOf(style).slice(0, 300), outline };
  }
  const NO_BOX = { background: '#00000000', picture: '', borders: ['0', '0', '0', '0'], radius: [0, 0, 0, 0], shadow: '', outline: '' };

  function measure() {
    const looks = [];
    const add = (look) => {
      if (looks.length >= MAX_LOOKS) return -1;
      looks.push(look);
      return looks.length - 1;
    };
    const stateOf = (element) =>
      [element.matches(':disabled') || element.ariaDisabled === 'true' ? 'desativado' : '', element.checked || element.ariaChecked === 'true' ? 'marcado' : '', element.ariaSelected === 'true' ? 'selecionado' : '', element.ariaExpanded === 'true' ? 'aberto' : ''].filter(Boolean).join(', ');

    const pageStyle = getComputedStyle(document.documentElement);
    const bodyStyle = document.body ? getComputedStyle(document.body) : pageStyle;
    // The background of the body covers the page when the page has none of its own.
    const base = [pageStyle, bodyStyle].map((style) => hex(style.backgroundColor)).find((color) => alpha(color) > 0.01) ?? '#FFFFFF';
    const size = pageSize();
    add({ kind: 'page', role: 'document', name: '', text: '', rect: { x: 0, y: 0, ...size }, parent: -1, lines: 0, link: '', state: '', opacity: 1, font: null, box: { ...NO_BOX, background: base } });

    /** `within` is what an element is inside of: the last thing added, the control, the clipping, how clear it is and what is behind. */
    const visit = (element, within) => {
      if (SKIPPED.has(element.localName)) return;
      const style = getComputedStyle(element);
      if (style.display === 'none') return;
      const opacity = within.opacity * Number(style.opacity);
      if (opacity < 0.02) return;
      const isVisible = style.visibility === 'visible';
      let { parent, control, clip, behind } = within;
      const whole = boxOf(element);
      const rect = cut(whole, clip);
      const isPicture = PICTURES.has(element.localName);
      const isField = FIELDS.has(element.localName);
      if (element.matches(CONTROLS) || (element.computedRole && /^(heading|button|link|tab|menuitem)$/.test(element.computedRole))) control = element;
      const common = { state: control === element ? stateOf(element) : '', opacity: round(opacity), link: '' };
      if (control && control.localName === 'a') common.link = control.href.slice(0, 2000);

      if (isPicture || isField) {
        if (!isVisible || isEmpty(rect)) return;
        const box = isPicture ? null : boxStyle(style, whole);
        let text = '';
        let font = null;
        if (isField) {
          const typed = element.localName === 'select' ? element.selectedOptions[0]?.text : /^(checkbox|radio|range|color|file|image)$/.test(element.type) ? '' : element.value;
          text = tidy(secret(element) ? (element.value ? '••••' : element.placeholder) : typed || element.placeholder);
          font = textStyle(typed || element.localName === 'select' ? style : { ...pick(style), color: getComputedStyle(element, '::placeholder').color });
        }
        const name = isPicture && element.localName !== 'svg' && !element.alt ? '' : nameOf(element);
        add({ kind: isPicture ? 'image' : 'field', role: roleOf(element), name, text, rect, parent, lines: 0, ...common, state: isField ? stateOf(element) : '', font, box });
        return;
      }

      const isRoot = element === document.body || element === document.documentElement;
      if (isVisible && !isRoot && !isEmpty(rect)) {
        const box = boxStyle(style, whole);
        const isPainted = alpha(box.background) > 0.01 && box.background !== behind;
        if (isPainted || box.picture || box.shadow || box.outline || box.borders.some((side) => side !== '0')) {
          const around = looks[parent];
          const isSame = around?.kind === 'box' && ['x', 'y', 'width', 'height'].every((key) => Math.abs(around.rect[key] - rect[key]) <= 1);
          if (isSame) {
            // Two elements that draw one thing. What is on top wins.
            if (isPainted) around.box.background = box.background;
            for (const key of ['picture', 'shadow', 'outline']) around.box[key] ||= box[key];
            if (box.borders.some((side) => side !== '0')) around.box.borders = box.borders;
            if (box.radius.some(Boolean)) around.box.radius = box.radius;
            if (control === element) Object.assign(around, { role: roleOf(element), name: nameOf(element), state: common.state, link: common.link });
          } else {
            const at = add({ kind: 'box', role: roleOf(element), name: control === element || element.matches('dialog,nav,main,aside,header,footer,[role],[aria-label]') ? nameOf(element) : '', text: '', rect, parent, lines: 0, ...common, font: null, box });
            if (at >= 0) parent = at;
          }
          if (alpha(box.background) > 0.99) behind = box.background;
          else if (isPainted || box.picture) behind = '';
        }
      }
      if (style.overflowX !== 'visible' || style.overflowY !== 'visible') {
        if (!isRoot) clip = cut(whole, clip);
        if (clip && isEmpty(clip)) return;
      }
      // How text for screen readers only is hidden.
      if (/inset\(50%|inset\(100%/.test(style.clipPath) || (style.position === 'absolute' && /^rect\((0|1)px,? (0|1)px,? (0|1)px,? (0|1)px\)$/.test(style.clip))) return;

      const inside = { parent, control, clip, opacity, behind };
      const nodes = childrenOf(element);
      const written = nodes.filter((node) => node.nodeType === Node.TEXT_NODE && node.data.trim());
      const elements = nodes.filter((node) => node.nodeType === Node.ELEMENT_NODE);
      const isPlain = (child) => {
        if (SKIPPED.has(child.localName)) return true;
        const { display, backgroundColor, borderTopWidth, position } = getComputedStyle(child);
        return display === 'inline' && position !== 'absolute' && !PICTURES.has(child.localName) && !FIELDS.has(child.localName) && child.localName !== 'button' && alpha(hex(backgroundColor)) < 0.01 && parseFloat(borderTopWidth) === 0 && [...child.children].every(isPlain);
      };
      const isParagraph = written.length > 0 && elements.every(isPlain);
      if (written.length && isVisible) {
        const measured = rectOfText(isParagraph ? [element] : written);
        const text = tidy(shown(isParagraph ? element.textContent : written.map(({ data }) => data).join(' '), style), 1000);
        const seen = measured && cut(measured.rect, clip);
        if (seen && text && !isEmpty(seen)) {
          add({ kind: 'text', role: control ? roleOf(control) : 'generic', name: control ? nameOf(control) : '', text, rect: seen, parent, lines: measured.lines, ...common, font: textStyle(style), box: null });
        }
      }
      for (const child of elements) {
        // Part of the text around it. It only counts on its own when it looks different or leads somewhere.
        if (isParagraph && !SKIPPED.has(child.localName)) {
          const own = getComputedStyle(child);
          const differs = child.localName === 'a' || hex(own.color) !== hex(style.color) || own.fontWeight !== style.fontWeight || own.fontSize !== style.fontSize || own.fontStyle !== style.fontStyle;
          if (!differs) continue;
        }
        visit(child, inside);
      }
    };
    if (document.body) visit(document.body, { parent: 0, control: null, clip: null, opacity: 1, behind: base });
    return { size, looks, full: looks.length >= MAX_LOOKS };
  }
  /** What `textStyle` reads, so one of them can be replaced. */
  const pick = ({ color, fontSize, fontWeight, fontFamily, fontStyle, textDecorationLine, letterSpacing, lineHeight }) => ({ color, fontSize, fontWeight, fontFamily, fontStyle, textDecorationLine, letterSpacing, lineHeight });

  function pageSize() {
    const { documentElement: html, body } = document;
    return { width: Math.max(innerWidth, 1), height: Math.max(html.scrollHeight, getComputedStyle(html).overflowY === 'visible' && body ? body.scrollHeight : 0, innerHeight, 1) };
  }

  // ---- Finding elements

  function describe(element) {
    const box = boxOf(element);
    return { role: roleOf(element), name: nameOf(element), text: tidy(element.innerText, 100), path: pathOf(element), x: round(box.x + box.width / 2), y: round(box.y + box.height / 2) };
  }

  function everyElement(root = document, found = []) {
    for (const element of root.querySelectorAll('*')) {
      found.push(element);
      if (element.shadowRoot) everyElement(element.shadowRoot, found);
    }
    return found;
  }

  /** The element and how it was found, or null. */
  function find({ role, name, text, path, x, y }) {
    const shownOnes = everyElement().filter((element) => !SKIPPED.has(element.localName) && isShown(element));
    const nearest = (list) => {
      const same = byPath(path);
      if (list.includes(same)) return same;
      const distance = (element) => {
        const box = boxOf(element);
        return Math.hypot(box.x + box.width / 2 - x, box.y + box.height / 2 - y);
      };
      return list.reduce((best, element) => (distance(element) < distance(best) ? element : best));
    };
    if (name && role !== 'generic') {
      const list = shownOnes.filter((element) => roleOf(element) === role && nameOf(element) === name);
      if (list.length) return { element: nearest(list), by: 'name' };
    }
    const wanted = text || name;
    if (wanted) {
      const list = shownOnes.filter((element) => tidy(element.innerText ?? '', 100) === wanted);
      // The innermost ones: everything around them has the same text.
      const inner = list.filter((element) => !list.some((other) => other !== element && element.contains(other)));
      if (inner.length) return { element: nearest(inner).closest(CONTROLS) ?? nearest(inner), by: 'text' };
    }
    const placed = byPath(path);
    if (placed && isShown(placed) && roleOf(placed) === role) return { element: placed, by: 'path' };
    if (name || text) return null;
    const under = document.elementFromPoint(x - scrollX, y - scrollY);
    return under && under !== document.documentElement && under !== document.body ? { element: under, by: 'place' } : null;
  }

  let found = null;
  /** Where to click. The element stays known to `focus` and `choose`. */
  function locate(locator) {
    const result = find(locator);
    found = result?.element ?? null;
    if (!found) return null;
    // Only when needed: moving the page would change what is under the mouse.
    const whole = found.getBoundingClientRect();
    if (whole.top < 0 || whole.left < 0 || whole.bottom > innerHeight || whole.right > innerWidth) found.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
    // A link in several lines has a middle that is not part of it.
    const rect = [...found.getClientRects()].find(({ width, height }) => width > 0 && height > 0) ?? found.getBoundingClientRect();
    const place = { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
    const top = document.elementFromPoint(place.x, place.y);
    const inTree = (inner, outer) => {
      for (let node = inner; node; node = node.parentNode ?? node.host) if (node === outer) return true;
      return false;
    };
    return { ...place, by: result.by, covered: top !== null && !inTree(top, found) && !inTree(found, top), secret: secret(found), isField: FIELDS.has(found.localName) || found.isContentEditable };
  }

  /** Whether the mouse is over the element that was located last. */
  const isUnder = () => found?.matches(':hover') === true;

  function focus(select) {
    found?.focus({ preventScroll: true });
    if (select && typeof found?.select === 'function') found.select();
    else if (select && found?.isContentEditable) getSelection().selectAllChildren(found);
    return document.activeElement === found || !!found?.shadowRoot?.activeElement;
  }

  function choose(value) {
    if (found?.localName !== 'select') return false;
    const option = [...found.options].find((option) => tidy(option.text) === value) ?? [...found.options].find((option) => option.value === value);
    if (!option) return false;
    found.value = option.value;
    for (const type of ['input', 'change']) found.dispatchEvent(new Event(type, { bubbles: true }));
    return true;
  }

  /** What a person could use on this page. */
  function controls() {
    const list = everyElement().filter((element) => element.matches(CONTROLS) && isShown(element));
    return list.slice(0, 300).map((element) => {
      const { top, bottom } = element.getBoundingClientRect();
      const isSecret = secret(element);
      const isSubmit = (element.localName === 'button' || element.localName === 'input') && element.type === 'submit' && !!element.form;
      return {
        ...describe(element),
        kind: isSecret ? 'secret' : element.localName === 'select' ? 'select' : (FIELDS.has(element.localName) && !/^(checkbox|radio|submit|button|reset|image|file|range|color)$/.test(element.type)) || element.isContentEditable ? 'field' : 'press',
        value: isSecret ? '' : tidy(FIELDS.has(element.localName) && element.type !== 'submit' ? (element.localName === 'select' ? element.selectedOptions[0]?.text : /^(checkbox|radio)$/.test(element.type) ? (element.checked ? 'marcado' : 'desmarcado') : element.value) : '', 200),
        options: element.localName === 'select' ? [...element.options].slice(0, 50).map((option) => tidy(option.text, 100)) : [],
        link: element.localName === 'a' ? element.href.slice(0, 2000) : '',
        submits: isSubmit, near: bottom > 0 && top < innerHeight,
      };
    });
  }

  /** When each style that did not work was seen to have finished. */
  const finished = new WeakMap();
  /** A style put on the page by a script does not count for `readyState`, and its fonts are only asked for once it is there. */
  function isComing(link) {
    if (link.sheet || link.disabled) return false;
    if (!performance.getEntriesByName(link.href).length) return true;
    // Answered, and still no style: it failed, or is about to be ready.
    if (!finished.has(link)) finished.set(link, Date.now());
    return Date.now() - finished.get(link) < 500;
  }
  async function dressed(left, wait) {
    while ([...document.querySelectorAll('link[rel~="stylesheet"][href]')].some(isComing) && left()) await wait(50);
    // The layout is what finds out which fonts are needed.
    void document.documentElement.offsetHeight;
    await Promise.race([document.fonts.ready, wait(left())]);
  }

  /** Resolves once nothing has changed for a moment. A page that never stops is looked at as it is. */
  async function settle(limit) {
    const end = Date.now() + limit;
    const left = () => Math.max(0, end - Date.now());
    const wait = (ms) => new Promise((resolve) => setTimeout(resolve, Math.min(ms, left())));
    while (document.readyState !== 'complete' && left()) await wait(50);
    await dressed(left, wait);
    let changed = Date.now();
    const observer = new MutationObserver(() => (changed = Date.now()));
    observer.observe(document, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['class', 'style', 'src', 'hidden', 'open'] });
    while (Date.now() - changed < 300 && left()) await wait(50);
    const isQuiet = Date.now() - changed >= 300;
    observer.disconnect();
    await Promise.race([Promise.all([...document.images].filter(({ complete, loading }) => !complete && loading !== 'lazy').map((image) => image.decode().catch(() => {}))), wait(limit)]);
    await dressed(left, wait);
    return isQuiet;
  }

  /** Images further down only load when someone gets there. */
  async function wake() {
    const [x, y] = [scrollX, scrollY];
    const { height } = pageSize();
    for (let at = innerHeight; at < Math.min(height, 20_000); at += innerHeight) {
      scrollTo({ top: at, behavior: 'instant' });
      await new Promise((resolve) => setTimeout(resolve, 30));
    }
    scrollTo({ left: x, top: y, behavior: 'instant' });
  }

  /** What moves goes to where it ends. What never ends goes to where it begins. */
  function freeze() {
    for (const animation of document.getAnimations()) {
      try {
        animation.finish();
      } catch {
        animation.currentTime = 0;
        animation.pause();
      }
    }
    for (const video of document.querySelectorAll('video')) video.pause();
  }

  const text = () => tidy(document.body?.innerText, 20_000);
  const top = () => scrollY;
  const toTop = () => scrollTo({ left: 0, top: 0, behavior: 'instant' });

  // ---- Following what the user does

  function record(report) {
    const send = (step) => report(JSON.stringify(step));
    const targetOf = (event) => {
      const [first] = event.composedPath();
      return first instanceof Element ? first : first?.parentElement ?? null;
    };
    const isTyped = (element) => element && ((FIELDS.has(element.localName) && element.localName !== 'select' && !/^(checkbox|radio|submit|button|reset|image|file|range|color)$/.test(element.type)) || element.isContentEditable);
    addEventListener('click', (event) => {
      const element = targetOf(event);
      // Enter in a form and the label of a field also make clicks, which come by themselves again.
      if (!event.isTrusted || !element || (event.detail === 0 && element.type === 'submit' && document.activeElement !== element)) return;
      if (element.closest('label') && !element.closest(CONTROLS)?.closest('label')) return send({ do: 'click', on: describe(element.closest('label').control ?? element) });
      const control = element.closest(CONTROLS) ?? element;
      if (isTyped(control) || control.localName === 'select') return;
      send({ do: 'click', on: describe(control), submits: (control.type === 'submit' && !!control.form) || false });
    }, true);
    addEventListener('input', (event) => {
      const element = targetOf(event);
      if (!event.isTrusted || !element) return;
      if (element.localName === 'select') send({ do: 'select', on: describe(element), value: tidy(element.selectedOptions[0]?.text) });
      else if (isTyped(element)) {
        const isSecret = secret(element);
        // The value of a secret never leaves the page.
        send({ do: 'type', on: describe(element), text: isSecret ? '' : (element.value ?? element.innerText).slice(0, 5000), secret: isSecret });
      }
    }, true);
    addEventListener('keydown', (event) => {
      if (event.isTrusted && !event.isComposing && ['Enter', 'Escape', 'ArrowDown', 'ArrowUp'].includes(event.key) && !(event.key !== 'Escape' && targetOf(event)?.localName === 'textarea')) {
        const element = targetOf(event);
        // On a button it also makes a click, which is what is kept.
        if (event.key === 'Enter' && element && !isTyped(element) && element.matches(CONTROLS)) return;
        send({ do: 'press', key: event.key });
      }
    }, true);
  }

  globalThis.review = { measure, controls, locate, isUnder, focus, choose, settle, wake, freeze, text, top, toTop, pageSize, record, describe };
})();
