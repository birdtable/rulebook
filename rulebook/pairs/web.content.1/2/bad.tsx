export const fail = (el: HTMLElement) => {
  el.textContent = "Something went wrong";
  toast.error("Could not save the list");
  showToast(`Saved ${el.id} to the list`);
};
export const Field = () => <input placeholder="Your name" />;
export const Panel = ({ count }: { count: number }) => (
  <Card title="Your basket" aria-label={`Basket of ${count} items`}>
    {"Nothing here yet"}
  </Card>
);
export const SAVE_BUTTON = <button>SAVE</button>;
