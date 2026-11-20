/** Only the nonnegative rational operations used by the bond formula. */
export interface Fraction {
  readonly numerator: bigint;
  readonly denominator: bigint;
}

export function fraction(numerator: bigint, denominator = 1n): Fraction {
  if (numerator < 0n || denominator <= 0n) throw new RangeError("Expected a nonnegative fraction");
  let a = numerator;
  let b = denominator;
  while (b !== 0n) [a, b] = [b, a % b];
  return { numerator: numerator / a, denominator: denominator / a };
}

export function decimalFraction(value: string): Fraction {
  if (!/^\d+(?:\.\d+)?$/.test(value)) throw new RangeError("Expected a nonnegative decimal string");
  const [whole, decimals = ""] = value.split(".");
  return fraction(BigInt(whole + decimals), 10n ** BigInt(decimals.length));
}

export function add(left: Fraction, right: Fraction): Fraction {
  return fraction(
    left.numerator * right.denominator + right.numerator * left.denominator,
    left.denominator * right.denominator,
  );
}

export function multiply(left: Fraction, right: Fraction): Fraction {
  return fraction(left.numerator * right.numerator, left.denominator * right.denominator);
}

export function inflationAboveBase(index: string): Fraction {
  const value = decimalFraction(index);
  const excess = value.numerator - 100n * value.denominator;
  return fraction(excess > 0n ? excess : 0n, value.denominator);
}

export function roundPlnToCents(value: Fraction): bigint {
  const scaled = value.numerator * 100n;
  const cents = scaled / value.denominator;
  return cents + ((scaled % value.denominator) * 2n >= value.denominator ? 1n : 0n);
}

export function centsToPln(cents: bigint): string {
  if (cents < 0n) throw new RangeError("Expected nonnegative money");
  return `${(cents / 100n).toString()}.${(cents % 100n).toString().padStart(2, "0")}`;
}
