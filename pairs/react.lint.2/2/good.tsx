const Row = ({ x }: { x: string }) => <li>{x}</li>;
export function L({ xs }: { xs: string[] }) { return <ul>{xs.map((x) => <Row key={x} x={x} />)}</ul>; }
