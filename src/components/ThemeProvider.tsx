import { createContext, useContext } from "react";
import type { ReactNode } from "react";

type ThemeContextType = { theme: "dark" };

const ThemeContext = createContext<ThemeContextType>({ theme: "dark" });
export const useTheme = () => useContext(ThemeContext);

export const ThemeProvider = ({ children }: { children: ReactNode }) => (
  <ThemeContext.Provider value={{ theme: "dark" }}>
    {children}
  </ThemeContext.Provider>
);
