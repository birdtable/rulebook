export const fail = (el: HTMLElement, message: string) => {
  el.textContent = message;
  toast.error(message);
  toast.dismiss("list-save");
};
export const Field = ({ label }: { label: string }) => <input placeholder={label} />;
export const Panel = ({ title, count }: { title: string; count: number }) => (
  <Card title={title} aria-label={m.basketItems({ count })} data-testid="basket">
    {m.basketEmpty()}
    {" / "}
  </Card>
);
export const SAVE_BUTTON = <button>{m.save()}</button>;
