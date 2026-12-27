export const OrderLink = ({ id }: { id: string }) => (
  <Link to={orderRoute.to} params={{ id }}>
    Order
  </Link>
);
