export const fail = (el: HTMLElement, message: string) => {
  el.textContent = message;
};
export const Field = ({ label }: { label: string }) => <input placeholder={label} />;
