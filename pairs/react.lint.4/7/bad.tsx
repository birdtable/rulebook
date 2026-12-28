const Ledger = () => <p>ledger</p>;
export const Page = () => {
  try {
    return <Ledger />;
  } catch {
    return <p>failed</p>;
  }
};
