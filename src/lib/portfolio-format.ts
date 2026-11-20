const wholePln = new Intl.NumberFormat("pl-PL", { useGrouping: "always" });

export function formatPln(amount: string): string {
  const [whole, grosze] = amount.split(".");
  return `${wholePln.format(BigInt(whole))},${grosze}\u00a0PLN`;
}

export function formatPortfolioDate(date: string): string {
  const [year, month, day] = date.split("-");
  return `${day}.${month}.${year}`;
}
