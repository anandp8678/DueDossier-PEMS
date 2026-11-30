/**
 * Money is a STRING in the API ("1234.50"). Never parse it to a JS number for arithmetic.
 * Formatting only: integer arithmetic on the digit string, so no float is ever involved.
 */
const MONEY_RE = /^-?\d{1,12}(\.\d{2})?$/;

export function formatInr(amount: string): string {
  if (!MONEY_RE.test(amount)) throw new Error(`Invalid money string: ${amount}`);
  const negative = amount.startsWith("-");
  const [whole, frac = "00"] = amount.replace("-", "").split(".");
  let grouped = whole;
  if (whole.length > 3) {
    let head = whole.slice(0, -3);
    const tail = whole.slice(-3);
    const parts: string[] = [];
    while (head.length > 2) {
      parts.unshift(head.slice(-2));
      head = head.slice(0, -2);
    }
    if (head) parts.unshift(head);
    grouped = [...parts, tail].join(",");
  }
  return `${negative ? "-" : ""}₹${grouped}.${frac}`;
}
