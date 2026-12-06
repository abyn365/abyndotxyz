import { afterEach, describe, expect, it } from "bun:test";
import { cleanup, render } from "@testing-library/react";
import InteractiveBackground from "../components/InteractiveBackground";

afterEach(cleanup);

function dispatchPointer(
  type: string,
  { pointerType, clientX, clientY }: {
    pointerType: string;
    clientX: number;
    clientY: number;
  }
) {
  const event = new window.Event(type);
  Object.assign(event, { pointerType, clientX, clientY });
  window.dispatchEvent(event);
}

describe("InteractiveBackground", () => {
  it("tracks mouse movement and hides when the pointer leaves", () => {
    const { container } = render(<InteractiveBackground />);
    const glow = container.querySelector(".interactive-background__glow") as HTMLSpanElement;

    dispatchPointer("pointermove", {
      pointerType: "mouse",
      clientX: 120,
      clientY: 240,
    });

    expect(glow.dataset.active).toBe("true");
    expect(glow.style.getPropertyValue("--pointer-x")).toBe("120px");
    expect(glow.style.getPropertyValue("--pointer-y")).toBe("240px");

    window.dispatchEvent(new window.Event("pointerleave"));
    expect(glow.dataset.active).toBe("false");
  });

  it("responds to touch taps without tracking touch movement", () => {
    const { container } = render(<InteractiveBackground />);
    const glow = container.querySelector(".interactive-background__glow") as HTMLSpanElement;

    dispatchPointer("pointermove", {
      pointerType: "touch",
      clientX: 120,
      clientY: 240,
    });
    expect(glow.dataset.active).toBeUndefined();

    dispatchPointer("pointerdown", {
      pointerType: "touch",
      clientX: 120,
      clientY: 240,
    });
    expect(glow.dataset.active).toBe("true");

    window.dispatchEvent(new window.Event("pointerup"));
    expect(glow.dataset.active).toBe("false");
  });
});
