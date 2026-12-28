import { createContext, useContext } from 'react';

const ThemeContext = createContext('light');

export function Label() {
  const theme = useContext(ThemeContext);
  return <span>{theme}</span>;
}
