/** Classes and values that go around the scale in `src/app/globals.css`. */
const PATTERNS = {
  arbitraryValue: /-\[[^\]]*\](?!:)/,
  arbitraryProperty: /(?:^|[\s:])\[[^\]]+:[^\]]+\](?!:)/,
  hexColour: /#[0-9a-fA-F]{3,8}\b/,
  defaultPalette:
    /\b(?:bg|text|border|ring|fill|stroke|outline|decoration)-(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\d/,
  defaultTextSize: /\btext-(?:xs|sm|base|lg|[2-9]?xl)\b/,
};

const FIX = 'Use a token or a named utility from src/app/globals.css.';

/** @type {import('eslint').Rule.RuleModule} */
const noDrift = {
  meta: {
    type: 'problem',
    docs: { description: 'Allow only the sizes and colours of the design system' },
    schema: [],
    messages: {
      arbitraryValue: `"{{found}}" is a size or colour of its own. ${FIX}`,
      arbitraryProperty: `"{{found}}" is a style of its own. ${FIX}`,
      hexColour: `"{{found}}" is a colour of its own. ${FIX}`,
      defaultPalette: `"{{found}}…" is not a colour of the design system. ${FIX}`,
      defaultTextSize: `"{{found}}" is not a text size of the design system. ${FIX}`,
    },
  },
  create(context) {
    /** @param {import('estree').Node} node @param {string} text */
    function check(node, text) {
      for (const [messageId, pattern] of Object.entries(PATTERNS)) {
        const found = pattern.exec(text)?.[0].trim();
        if (found) context.report({ node, messageId, data: { found } });
      }
    }
    return {
      Literal(node) {
        if (typeof node.value === 'string') check(node, node.value);
      },
      TemplateElement(node) {
        check(node, node.value.raw);
      },
    };
  },
};

export default noDrift;
