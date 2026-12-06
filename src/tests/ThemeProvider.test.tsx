import { afterEach, describe, expect, it } from "bun:test";
import { cleanup, render, screen } from "@testing-library/react";
import { ThemeProvider, useTheme } from "../components/ThemeProvider";

afterEach(cleanup);

function ThemeLabel() {
  const { theme } = useTheme();
  return <span>{theme}</span>;
}

describe("ThemeProvider", () => {
  it("keeps the site in dark mode", () => {
    render(
      <ThemeProvider>
        <ThemeLabel />
      </ThemeProvider>
    );

    expect(screen.getByText("dark")).toBeTruthy();
  });
});
