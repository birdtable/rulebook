// A script writes the style past every class.
export const paint = (el: HTMLElement) => {
  el.style.color = "red";
  el.style.setProperty("margin", "0");
};
