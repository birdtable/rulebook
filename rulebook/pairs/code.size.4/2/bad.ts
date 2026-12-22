export function transfer(from: string, to: string, amount: number, currency: string, note: string): string {
  return `${from} to ${to}: ${amount} ${currency} ${note}`;
}
