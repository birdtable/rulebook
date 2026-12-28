import { createContext } from 'react';

const ThemeContext = createContext('light');

export function App() {
  return (
    <ThemeContext value="dark">
      <div />
    </ThemeContext>
  );
}
