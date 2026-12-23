import { translateText, type CompiledDictionary } from './language';

/** Attributes read aloud or shown as tips; their text is translated like any other screen text. */
const ATTRIBUTES = ['aria-label', 'title', 'placeholder', 'alt', 'aria-description'] as const;
/** User content and code never change: notes typed by the owner, file contents and the like. */
const KEEP = 'script, style, textarea, code, pre, [translate="no"], [contenteditable="true"]';

interface Shown { source: string; shown: string }

/**
 * MW-326a: shows the page in another language without touching React's tree. Every text node and text attribute
 * under `root` is replaced by its translation, and kept so as React changes the source text. A run of text nodes
 * that React wrote as one sentence ("Kode ", 3, " dari ", 12) is translated together: the whole sentence goes in the
 * first node and the rest go empty. Only node values change, never the nodes, so React keeps its own bookkeeping.
 * Returns a stop function that puts the Indonesian text back.
 */
export function startDomTranslation(root: Element, dictionary: CompiledDictionary): () => void {
  const texts = new WeakMap<Text, Shown>();
  const attributes = new WeakMap<Element, Map<string, Shown>>();
  const touched = new Set<WeakRef<Text>>();
  const touchedElements = new Set<WeakRef<Element>>();
  const kept = (node: Node) => !!(node.nodeType === Node.TEXT_NODE ? node.parentElement : node as Element)?.closest(KEEP);

  /** The text React last wrote into the node: what we put there counts as unchanged. */
  const sourceOf = (node: Text) => {
    const value = node.nodeValue ?? '';
    const record = texts.get(node);
    return record && record.shown === value ? record.source : value;
  };
  const show = (node: Text, source: string, shown: string) => {
    if (!texts.has(node)) touched.add(new WeakRef(node));
    texts.set(node, { source, shown });
    if (node.nodeValue !== shown) node.nodeValue = shown;
  };

  function translateRun(parent: Element) {
    const run = [...parent.childNodes];
    if (run.length < 2 || !run.every(node => node.nodeType === Node.TEXT_NODE)) return false;
    const nodes = run as Text[];
    const sources = nodes.map(sourceOf);
    const whole = sources.join('');
    const translated = translateText(whole, dictionary);
    if (translated !== whole) nodes.forEach((node, index) => show(node, sources[index], index === 0 ? translated : ''));
    // No sentence fits: each part on its own, which also refills parts a sentence had emptied before.
    else nodes.forEach((node, index) => show(node, sources[index], translateText(sources[index], dictionary)));
    return true;
  }

  function translateNode(node: Text) {
    if (kept(node)) return;
    if (node.parentElement && translateRun(node.parentElement)) return;
    const source = sourceOf(node);
    show(node, source, translateText(source, dictionary));
  }

  function translateAttributes(element: Element) {
    if (element.closest(KEEP)) return;
    for (const name of ATTRIBUTES) {
      const value = element.getAttribute(name);
      if (value === null) continue;
      let records = attributes.get(element);
      const record = records?.get(name);
      const source = record && record.shown === value ? record.source : value;
      const shown = translateText(source, dictionary);
      if (!records) { records = new Map(); attributes.set(element, records); touchedElements.add(new WeakRef(element)); }
      records.set(name, { source, shown });
      if (shown !== value) element.setAttribute(name, shown);
    }
  }

  function walk(node: Node) {
    if (node.nodeType === Node.TEXT_NODE) { translateNode(node as Text); return; }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const element = node as Element;
    if (element.matches(KEEP)) return;
    translateAttributes(element);
    element.childNodes.forEach(walk);
  }

  const observer = new MutationObserver(records => {
    for (const record of records) {
      if (record.type === 'characterData') translateNode(record.target as Text);
      else if (record.type === 'attributes') translateAttributes(record.target as Element);
      else {
        record.addedNodes.forEach(walk);
        // A node taken out of a sentence changes what the rest of it says.
        if (record.removedNodes.length && record.target.nodeType === Node.ELEMENT_NODE) translateRun(record.target as Element);
      }
    }
  });
  walk(root);
  observer.observe(root, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: [...ATTRIBUTES] });

  return () => {
    observer.disconnect();
    for (const ref of touched) {
      const node = ref.deref();
      const record = node && texts.get(node);
      if (node && record && node.nodeValue === record.shown) node.nodeValue = record.source;
    }
    for (const ref of touchedElements) {
      const element = ref.deref();
      attributes.get(element!)?.forEach((record, name) => { if (element!.getAttribute(name) === record.shown) element!.setAttribute(name, record.source); });
    }
  };
}
