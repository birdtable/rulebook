export function PriceList({ prices }: { readonly prices: readonly { id: string; amount: number }[] }) {
  return (
    <ul>
      {prices.map((price) => (
        <li key={price.id}>{price.amount}</li>
      ))}
    </ul>
  );
}
