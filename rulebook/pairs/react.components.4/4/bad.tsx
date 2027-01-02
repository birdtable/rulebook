declare const Card: (props: { className?: string; style?: object }) => null;
declare const shadow: string;
export const Panel = () => <Card style={{ boxShadow: shadow }} className="ring-2" />;
