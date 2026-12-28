import { createContext, use } from 'react';

const ThemeContext = createContext('light');

export function Label() {
  const theme = use(ThemeContext);
  return <span>{theme}</span>;
}
