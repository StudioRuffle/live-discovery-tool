// Everything the tool writes goes out in Australian English. The writers are
// asked for it, and this catches what slips through, including the American
// spellings an automatic transcript puts into quotes.

// Stems that take -ise here. Listed one by one so "size", "prize" and "seize" are left alone.
const ISE =
  "apolog|author|capital|categor|central|character|crystall|custom|digit|econom|emphas|energ|final|general|harmon|initial|item|jeopard|legal|local|maxim|memor|minim|mobil|modern|monet|neutral|normal|optim|organ|patron|personal|prioriti?|real|recogn|revolution|serial|social|special|stabil|standard|subsid|summar|symbol|sympath|synchron|theor|util|victim|visual|vocal";

const PAIRS: [RegExp, string][] = [
  [new RegExp(`^((?:un|re|over|under|de|dis)?(?:${ISE}))iz(e|es|ed|er|ers|ing|ation|ations|able)$`), "$1is$2"],
  [/^(anal|paral|catal)yz(e|es|ed|er|ers|ing)$/, "$1ys$2"],
  [/^((?:dis|multi|un)?)(col|fav|behavi|flav|hon|hum|lab|neighb|rum|harb|endeav)or(s|ed|ing|ful|fully|able|ite|ites|al|ally|less)?$/, "$1$2our$3"],
  [/^center(s|ed|ing)?$/, "centre$1"],
  [/^(theat|fib|calib)er(s)?$/, "$1re$2"],
  [/^gray(s|er|est)?$/, "grey$1"],
  [/^(travel|cancel|label|model|signal|level)(ed|ing|er|ers)$/, "$1l$2"],
  [/^(fulfil|enrol|skil)l(s|ment|ments|ful)?$/, "$1$2"],
  [/^(def|off|pret)ense(s)?$/, "$1ence$2"],
  [/^catalog(s)?$/, "catalogue$1"],
  [/^math$/, "maths"],
];

function word(w: string): string {
  const lower = w.toLowerCase();
  for (const [from, to] of PAIRS) {
    if (!from.test(lower)) continue;
    let out = lower.replace(from, to).replace(/^centreed$/, "centred").replace(/^centreing$/, "centring");
    if (w[0] !== lower[0]) out = out[0].toUpperCase() + out.slice(1);
    return out;
  }
  return w;
}

export function toAU(text: string): string {
  return text.replace(/[A-Za-z]+/g, (w, at: number) => {
    if (w === w.toLowerCase()) return word(w);
    // A capital in the middle of a sentence is likely a name ("the Obama Presidential Center").
    const before = text.slice(0, at).replace(/["'“‘(\s]+$/, "");
    const startsSentence = before === "" || /[.!?:\n]$/.test(before);
    return startsSentence && w.slice(1) === w.slice(1).toLowerCase() ? word(w) : w;
  });
}

// The same, for every string inside what a writer returned.
export function toAUDeep<T>(value: T): T {
  if (typeof value === "string") return toAU(value) as T;
  if (Array.isArray(value)) return value.map(toAUDeep) as T;
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, toAUDeep(v)])) as T;
  return value;
}
