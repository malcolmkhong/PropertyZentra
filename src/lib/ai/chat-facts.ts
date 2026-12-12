/**
 * Superlatives in the answer checked against the blocks of the same message (qa-genui c1_02,
 * c1_09): "Mont Kiara is the most expensive of the eight" while KLCC is dearer in the area table,
 * "Metro Emerald is the lowest at RM 330,000" while a RM 315,000 listing is in the cards. Only
 * the clear cases are checked — one item named (or one RM amount of an item), price or psf — so a
 * correct answer is never sent back. Pure.
 */
import type { UiBlock } from "@/lib/genui/types";

type Item = { name: string; price: number | null; psf: number | null };
type Metric = "price" | "psf";

const CHEAPEST = /\b(?:cheapest|lowest|least expensive|most affordable)\b|最便宜|最低|paling murah|terendah|termurah/i;
const DEAREST = /\b(?:most expensive|priciest|dearest|highest)\b|最贵|最高|paling mahal|tertinggi|termahal/i;
/** Superlatives that are about price by themselves ("cheapest"); "lowest" / "highest" may be about anything. */
const PRICE_WORD = /\b(?:cheapest|least expensive|most affordable|most expensive|priciest|dearest)\b|最便宜|最贵|paling murah|paling mahal|termurah|termahal/i;
/** A neutral superlative about something else than price (yield, activity, size …) is not checked. */
const OTHER_MEASURE = /\b(?:yields?|rental|rent|transactions?|volume|busiest|listings? count|views?|enquir|growth|bedrooms?|built-up|size|largest|smallest)\b|回报|成交|hasil|transaksi/i;
const PSF = /\bpsf\b|per ?sq(?:uare)? ?f(?:oo)?t|sqft|平方尺|kaki persegi/i;
const RM_AMOUNT = /RM\s?(\d[\d,]*(?:\.\d+)?)\s?(k|m|mil|million|juta)?\b/gi;

const num = (value: unknown): number | null => (typeof value === "number" && Number.isFinite(value) ? value : null);

/** The comparable items of a block (one group per block; listings of one listing type only). */
function itemsOf(block: Pick<UiBlock, "component" | "props">): Item[] {
  const props = block.props as { rows?: unknown; items?: unknown } | null;
  if (block.component === "area-compare" && Array.isArray(props?.rows)) {
    return (props.rows as { name?: unknown; price?: unknown; psf?: unknown }[]).flatMap((row) => (typeof row.name === "string" ? [{ name: row.name, price: num(row.price), psf: num(row.psf) }] : []));
  }
  if (block.component === "listing-cards" && Array.isArray(props?.items)) {
    const items = props.items as { title?: unknown; priceValue?: unknown; psf?: unknown; listingType?: unknown }[];
    if (new Set(items.map((item) => item.listingType)).size > 1) return [];
    // "Metro Emerald Kajang 2 — Corner Unit…": the model names the part before the dash
    return items.flatMap((item) => (typeof item.title === "string" ? [{ name: item.title.split(/\s+[—–-]\s+/)[0].trim(), price: num(item.priceValue), psf: num(item.psf) }] : []));
  }
  return [];
}

function amounts(sentence: string): number[] {
  return [...sentence.matchAll(RM_AMOUNT)].map((match) => {
    const value = Number(match[1].replace(/,/g, ""));
    const unit = (match[2] ?? "").toLowerCase();
    return unit === "k" ? value * 1_000 : unit ? value * 1_000_000 : value;
  });
}

const money = (value: number, metric: Metric) => (metric === "psf" ? `RM ${Math.round(value).toLocaleString("en-MY")} psf` : `RM ${Math.round(value).toLocaleString("en-MY")}`);

/** Monthly loan figures ("about RM 1,990 a month", "RM2,350/month", "sebulan", "每月"). */
const LOAN_FIGURES = /RM\s?[\d,.]+\s?(?:k|m)?\s*(?:a|per|\/|each)\s?month|\bmonthly (?:payment|instal+ments?|repayments?)\b|\bsebulan\b|\bbayaran bulanan\b|每月(?:还款|供款|付款)?/i;
/** Price comparisons and deal judgements ("a good deal", "below the area median", "overpriced"). */
const DEAL_JUDGEMENT = /\b(?:good|great|best|better|fair|bad|poor) (?:deal|value|buy)\b|\bvalue for money\b|\bover-?priced\b|\bunder-?priced\b|\bbargain\b|\bworth (?:it|the price|buying)\b|\b(?:below|above|under|over) (?:the )?(?:area(?:'s)? )?median\b|\bcheaper per (?:sq|square)|\b(?:under|over)-?valued\b|\bberbaloi\b|\bharga (?:berpatutan|murah berbanding)\b|划算|性价比|低于(?:区域)?中位|高于(?:区域)?中位/i;

/**
 * The answer judges prices or gives loan figures from this message's data (SMALL-GAPS G7): it gets
 * the short "not a valuation or financial advice" note. Small talk and plain listings do not.
 */
export function givesPriceOrLoanAdvice(text: string, lookedUp: boolean): boolean {
  return lookedUp && (LOAN_FIGURES.test(text) || DEAL_JUDGEMENT.test(text));
}

/** One correction per wrong sentence ("…is not the cheapest in the block on screen: X (RM …) is."), at most 2. */
export function wrongSuperlatives(text: string, blocks: readonly Pick<UiBlock, "component" | "props">[]): string[] {
  const groups = blocks.map(itemsOf).filter((items) => items.length >= 2);
  if (groups.length === 0) return [];
  const corrections: string[] = [];
  for (const sentence of text.split(/(?<=[.!?。！？])\s+|\n+/)) {
    const lowest = CHEAPEST.test(sentence);
    const highest = DEAREST.test(sentence);
    if (lowest === highest || /\bnot\b|n't\b|\bbukan\b|不是/i.test(sentence) || (!PRICE_WORD.test(sentence) && OTHER_MEASURE.test(sentence)) || /[?？]\s*$/.test(sentence)) continue;
    const metric: Metric = PSF.test(sentence) ? "psf" : "price";
    const lower = sentence.toLowerCase();
    const said = amounts(sentence);
    let wrong: string | null = null;
    let right = false;
    for (const items of groups) {
      const valued = items.filter((item) => item[metric] !== null);
      if (valued.length < 2) continue;
      const best = valued.reduce((a, b) => ((lowest ? b[metric]! < a[metric]! : b[metric]! > a[metric]!) ? b : a));
      const named = valued.filter((item) => item.name.length >= 3 && lower.includes(item.name.toLowerCase()));
      const amount = named.length === 0 && said.length === 1 && valued.some((item) => item[metric] === said[0]) ? said[0] : null;
      if (named.length !== 1 && amount === null) continue;
      if ((named.length === 1 ? named[0][metric] : amount) === best[metric]) {
        right = true; // "the cheapest listing, Setapak Danau Kota" is right in the listings even if Setapak is not the cheapest AREA
        continue;
      }
      wrong ??= `${named.length === 1 ? `"${named[0].name}"` : money(amount!, metric)} is not the ${lowest ? "lowest" : "highest"} ${metric === "psf" ? "price per sqft" : "price"} in the block on screen: ${best.name} (${money(best[metric]!, metric)}) is.`;
    }
    if (wrong && !right) corrections.push(wrong);
    if (corrections.length >= 2) break;
  }
  return corrections;
}
