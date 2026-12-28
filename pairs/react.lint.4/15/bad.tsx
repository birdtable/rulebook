export const Sum = ({ expression }: { expression: string }) => <p>{String(eval(expression))}</p>;
