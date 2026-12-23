export function Total({ count }: { count: number }) {
  return <div>{count > 0 && <span>{count}</span>}</div>;
}
