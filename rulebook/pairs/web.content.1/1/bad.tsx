// The sentence is written into the markup.
export const Empty = () => <p>Your basket is empty.</p>;

declare const dispatch: (node: unknown) => void;
export const show = () => dispatch(<p>Your order is on its way.</p>);
