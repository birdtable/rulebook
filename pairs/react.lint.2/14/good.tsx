import { createRoot } from "react-dom/client";
export function mount(el: HTMLElement) {
  const root = createRoot(el);
  root.render(<p>a</p>);
  return root;
}
