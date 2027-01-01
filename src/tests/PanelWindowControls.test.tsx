import { afterEach, describe, expect, it } from "bun:test";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import PanelWindowControls from "../components/PanelWindowControls";

afterEach(cleanup);

describe("PanelWindowControls", () => {
  it("starts minimized and toggles the live scene with one control", () => {
    render(
      <PanelWindowControls panelId="scene" label="Live pixel scene">
        <iframe title="Live pixel-art scene" width="1600" height="680" />
      </PanelWindowControls>
    );

    const expand = screen.getByRole("button", {
      name: "Maximize Live pixel scene",
    });

    expect(expand.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByTitle("Live pixel-art scene")).toBeNull();

    fireEvent.click(expand);
    expect(
      screen.getByRole("button", { name: "Minimize Live pixel scene" })
        .getAttribute("aria-expanded")
    ).toBe("true");
    expect(screen.getByTitle("Live pixel-art scene")).toBeTruthy();

    fireEvent.click(
      screen.getByRole("button", { name: "Minimize Live pixel scene" })
    );
    expect(screen.getByTitle("Live pixel-art scene")).toBeTruthy();
    expect(
      screen.getByTitle("Live pixel-art scene").parentElement?.hidden
    ).toBe(true);
  });
});
