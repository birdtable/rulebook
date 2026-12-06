export function L({ xs }: { xs: string[] }) { return <ul>{xs.map((x) => <li key={x}>{x}</li>)}</ul>; }
