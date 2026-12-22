export interface Transfer { from: string; to: string; amount: number; currency: string; note: string }

export function transfer(request: Transfer): string {
  return `${request.from} to ${request.to}: ${request.amount} ${request.currency} ${request.note}`;
}
