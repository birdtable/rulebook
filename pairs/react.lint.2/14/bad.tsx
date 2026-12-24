import ReactDOM from "react-dom";
export function mount(el: HTMLElement) {
  const root = ReactDOM.render(<p>a</p>, el);
  return root;
}
