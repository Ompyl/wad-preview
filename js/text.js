// Texts: written in English in the code, German comes from js/de.js
(() => {
const W = globalThis.W ??= {}; W.ui = 'en'; W.de = {};
W.say = (key, args = []) => ((W.ui === 'de' ? W.de[key] : null) ?? key).replace(/\{(\d)\}/g, (m, i) => args[i] ?? m);
W.t = (parts, ...args) => W.say(parts.reduce((s, p, i) => s + `{${i - 1}}` + p), args);
W.locale = () => W.ui === 'de' ? 'de-AT' : 'en-GB';
})();
