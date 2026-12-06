export function L({ xs }: { xs: string[] }) {
  const Row = ({ x }: { x: string }) => <li>{x}</li>;
  return <ul>{xs.map((x) => <Row key={x} x={x} />)}</ul>;
}
