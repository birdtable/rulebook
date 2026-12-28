export function Total({ count }: { count: number }) {
  return <div>{count && <span>{count}</span>}</div>;
}
