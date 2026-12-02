/**
 * Live preview of invoice line maths. The server computes the real totals; this mirrors
 * apps/core/domain/receivables.py exactly using integer paise (BigInt), never floats:
 *   taxable = round_half_up(qty × rate), tax = round_half_up(taxable × tax_rate / 100)
 */
const QTY_RE = /^\d{1,9}(\.\d{1,3})?$/;
const RATE_RE = /^\d{1,12}(\.\d{1,2})?$/;
const TAX_RE = /^\d{1,3}(\.\d{1,2})?$/;

/** "12.5" with scale 2 -> 1250n */
function toScaled(value: string, scale: number): bigint {
  const [whole, frac = ""] = value.split(".");
  return BigInt(whole + frac.padEnd(scale, "0"));
}

/** Divide and round half up (inputs are never negative here). */
function divRound(n: bigint, d: bigint): bigint {
  return (n * 2n + d) / (2n * d);
}

/** "1250.5" -> 125050n; null if not a valid rupee amount. */
export function inrToPaise(value: string): bigint | null {
  const v = value.trim();
  return RATE_RE.test(v) ? toScaled(v, 2) : null;
}

export function paiseToInr(paise: bigint): string {
  const negative = paise < 0n;
  const abs = negative ? -paise : paise;
  const whole = abs / 100n;
  const frac = (abs % 100n).toString().padStart(2, "0");
  return `${negative ? "-" : ""}${whole}.${frac}`;
}

export interface LinePreview {
  taxablePaise: bigint;
  taxPaise: bigint;
}

/** null when any input is not a valid number yet (the form shows no total for that line). */
export function previewLine(quantity: string, rate: string, taxRate: string): LinePreview | null {
  const q = quantity.trim();
  const r = rate.trim();
  const t = taxRate.trim() || "0";
  if (!QTY_RE.test(q) || !RATE_RE.test(r) || !TAX_RE.test(t)) return null;
  const qty = toScaled(q, 3); // thousandths
  const ratePaise = toScaled(r, 2);
  const tax = toScaled(t, 2); // hundredths of a percent
  if (qty === 0n || tax > 10000n) return null;
  const taxablePaise = divRound(qty * ratePaise, 1000n);
  return { taxablePaise, taxPaise: divRound(taxablePaise * tax, 10000n) };
}

export function sumLines(lines: (LinePreview | null)[]): {
  subtotal: string;
  tax: string;
  total: string;
} {
  let subtotal = 0n;
  let tax = 0n;
  for (const line of lines) {
    if (!line) continue;
    subtotal += line.taxablePaise;
    tax += line.taxPaise;
  }
  return {
    subtotal: paiseToInr(subtotal),
    tax: paiseToInr(tax),
    total: paiseToInr(subtotal + tax),
  };
}
