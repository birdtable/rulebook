import { createContext } from 'react';

const ThemeContext = createContext('light');

export function App() {
  return (
    <ThemeContext.Provider value="dark">
      <div />
    </ThemeContext.Provider>
  );
}
