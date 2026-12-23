// MW-326a (ide 49): mengumpulkan teks layar berbahasa Indonesia dari kode, sebagai sumber kamus Inggris dan Turki.
// Dipakai src/i18n/kamus.test.ts dan `npm run -s teks-layar` (mencetak teks yang belum diterjemahkan).
import ts from 'typescript';
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = fileURLToPath(new URL('../src', import.meta.url));
/** Props whose text is shown or read aloud. */
const TEXT_PROPS = new Set(['title', 'aria-label', 'placeholder', 'alt', 'aria-description', 'label', 'subtitle', 'summary', 'hint', 'description', 'text', 'message', 'note', 'heading', 'help', 'empty']);
const CODE_PROPS = new Set(['className', 'class', 'id', 'key', 'type', 'name', 'role', 'href', 'src', 'data-testid', 'htmlFor', 'value', 'inputMode', 'autoComplete', 'pattern', 'accept', 'rel', 'target', 'lang', 'd', 'viewBox', 'fill', 'stroke', 'transform', 'points', 'aria-describedby', 'aria-labelledby', 'aria-controls', 'aria-owns', 'aria-activedescendant', 'aria-errormessage', 'aria-invalid', 'aria-live', 'aria-current', 'aria-haspopup', 'aria-expanded', 'aria-pressed', 'aria-hidden', 'aria-modal', 'aria-busy', 'aria-sort', 'aria-orientation', 'aria-autocomplete', 'enterKeyHint']);
const ENTITIES = { amp: '&', nbsp: '\u00a0', lt: '<', gt: '>', quot: '"', apos: "'" };
const decodeEntities = text => text.replace(/&(amp|nbsp|lt|gt|quot|apos);/g, (_, name) => ENTITIES[name]);
const CODE_CALLS = /^(querySelector(All)?|closest|matches|getItem|setItem|removeItem|addEventListener|removeEventListener|matchMedia|createElement|getElementById|getAttribute|setAttribute|startsWith|endsWith|includes|indexOf|split|test|replace|replaceAll|match|matchAll|RegExp|describe|it|require|import|Symbol|localeCompare|toLocaleString|toLocaleDateString|Intl|DateTimeFormat|NumberFormat|postMessage|dispatchEvent|Event|CustomEvent|has|get|delete)$/;

/** Files whose strings are data, not screen text: synthetic test documents and the ISO currency list (English names). */
const NOT_SCREEN = /^lib\/testing\/|^lib\/currencyCatalogData\.ts$/;

function files(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap(entry => entry.isDirectory() ? files(join(dir, entry.name))
    : /\.tsx?$/.test(entry.name) && !/\.(test|d)\.tsx?$/.test(entry.name) ? [join(dir, entry.name)] : []);
}

const humanText = text => /\p{L}{2}/u.test(text)
  && (/\s/.test(text) || /^\p{Lu}\p{Ll}/u.test(text) || /[“”…]/.test(text))
  && !/^[a-z0-9]+([-_:/.][a-z0-9{}]+)+$/i.test(text) && !/^(https?:|\.\/|#\/|uangku:|data:|mailto:)/.test(text)
  && !/^[\w.{}-]+\.(ts|tsx|css|json|png|svg|csv|xlsx|pdf|txt|html)$/.test(text) && !/^[A-Z0-9_]+$/.test(text)
  && !/^use (no )?memo$/.test(text) && !/^\((max|min)-(width|height)|^\(prefers-|^\(hover|^\(pointer/.test(text);

/** The first non-expression ancestor decides whether a literal is screen text. */
function isCode(node) {
  let current = node;
  let parent = node.parent;
  while (parent && (ts.isParenthesizedExpression(parent) || ts.isConditionalExpression(parent) || ts.isBinaryExpression(parent) && [ts.SyntaxKind.BarBarToken, ts.SyntaxKind.QuestionQuestionToken, ts.SyntaxKind.AmpersandAmpersandToken, ts.SyntaxKind.PlusToken].includes(parent.operatorToken.kind) || ts.isJsxExpression(parent) || ts.isTemplateSpan(parent) || ts.isAsExpression(parent) || ts.isArrayLiteralExpression(parent) && ts.isJsxExpression(parent.parent ?? parent))) {
    if (ts.isConditionalExpression(parent) && parent.condition === current) return true;
    current = parent; parent = parent.parent;
  }
  if (!parent) return false;
  if (ts.isImportDeclaration(parent) || ts.isExportDeclaration(parent) || ts.isExternalModuleReference(parent) || ts.isImportTypeNode?.(parent)) return true;
  if (ts.isJsxAttribute(parent)) { const name = parent.name.getText(); return CODE_PROPS.has(name) || name.startsWith('data-') || !TEXT_PROPS.has(name) && !/^aria-/.test(name) && !/(label|title|text|message|hint|help|caption|placeholder|summary|description|note)$/i.test(name); }
  if ((ts.isPropertyAssignment(parent) || ts.isPropertyDeclaration(parent) || ts.isPropertySignature?.(parent)) && parent.name === current) return true;
  if (ts.isPropertyAssignment(parent) && CODE_PROPS.has(parent.name.getText())) return true;
  if (ts.isElementAccessExpression(parent) || ts.isLiteralTypeNode(parent) || ts.isCaseClause(parent) || ts.isEnumMember(parent)) return true;
  if (ts.isBinaryExpression(parent) && [ts.SyntaxKind.EqualsEqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsEqualsToken, ts.SyntaxKind.EqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsToken, ts.SyntaxKind.InKeyword].includes(parent.operatorToken.kind)) return true;
  if (ts.isCallExpression(parent) || ts.isNewExpression(parent)) {
    const callee = parent.expression.getText().split('.').pop();
    if (CODE_CALLS.test(callee)) return true;
  }
  if (ts.isTaggedTemplateExpression(parent)) return true;
  return false;
}

/** Map of screen text → files it comes from. A template or a JSX sentence becomes a key with {0}, {1}… slots. */
export function collectScreenText() {
  const found = new Map();
  const add = (text, file) => {
    const clean = text.replace(/\s+/g, ' ').trim();
    if (!clean || !humanText(clean)) return;
    if (!found.has(clean)) found.set(clean, new Set());
    found.get(clean).add(file);
  };
  for (const path of files(SRC)) {
    const file = relative(SRC, path);
    if (NOT_SCREEN.test(file)) continue;
    const source = ts.createSourceFile(path, readFileSync(path, 'utf8'), ts.ScriptTarget.Latest, true, path.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
    const visit = node => {
      if ((ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) && !isCode(node)) add(node.text, file);
      else if (ts.isTemplateExpression(node) && !isCode(node)) {
        let text = node.head.text;
        node.templateSpans.forEach((span, index) => { text += `{${index}}${span.literal.text}`; });
        add(text, file);
      } else if (ts.isJsxText(node)) add(decodeEntities(node.text), file);
      if (ts.isJsxElement(node) || ts.isJsxFragment(node)) {
        const parts = node.children.filter(child => !(ts.isJsxText(child) && !child.text.trim()));
        if (parts.length > 1 && parts.some(ts.isJsxText) && parts.every(child => ts.isJsxText(child) || ts.isJsxExpression(child) && child.expression)) {
          let text = ''; let slot = 0;
          for (const child of parts) text += ts.isJsxText(child) ? decodeEntities(child.text) : `{${slot++}}`;
          add(text, file);
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
  }
  return found;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const { readFileSync: read } = await import('node:fs');
  const found = collectScreenText();
  const file = process.argv[2];
  for (const language of ['en', 'tr']) {
    const dictionary = JSON.parse(read(new URL(`../src/i18n/${language}.json`, import.meta.url), 'utf8'));
    const missing = [...found].filter(([text]) => !(text in dictionary));
    console.log(`${language}: ${found.size - missing.length}/${found.size} teks layar punya terjemahan`);
    if (file) for (const [text, from] of missing) if ([...from].some(name => name.includes(file))) console.log(JSON.stringify(text));
  }
}
