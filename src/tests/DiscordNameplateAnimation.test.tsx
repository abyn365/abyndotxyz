import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import DiscordNameplateAnimation from "../components/DiscordNameplateAnimation";

const mediaPrototype = window.HTMLMediaElement.prototype;
const originalPlay = mediaPrototype.play;
const originalPause = mediaPrototype.pause;
const originalPaused = Object.getOwnPropertyDescriptor(
  mediaPrototype,
  "paused"
);

let paused = true;
let playCalls = 0;
let pauseCalls = 0;

beforeEach(() => {
  paused = true;
  playCalls = 0;
  pauseCalls = 0;

  Object.defineProperty(mediaPrototype, "paused", {
    configurable: true,
    get: () => paused,
  });
  mediaPrototype.play = function () {
    playCalls += 1;
    paused = false;
    this.dispatchEvent(new window.Event("play"));
    return Promise.resolve();
  };
  mediaPrototype.pause = function () {
    pauseCalls += 1;
    paused = true;
    this.dispatchEvent(new window.Event("pause"));
  };
});

afterEach(() => {
  cleanup();
  mediaPrototype.play = originalPlay;
  mediaPrototype.pause = originalPause;
  if (originalPaused) {
    Object.defineProperty(mediaPrototype, "paused", originalPaused);
  } else {
    Reflect.deleteProperty(mediaPrototype, "paused");
  }
});

describe("DiscordNameplateAnimation", () => {
  it("loops and toggles playback by activating the animation", () => {
    const { container } = render(
      <DiscordNameplateAnimation
        animationUrl="/nameplate.webm"
        posterUrl="/nameplate.png"
        prefersReducedMotion={false}
      />
    );
    const button = screen.getByRole("button", {
      name: "Pause animated Discord nameplate",
    });
    const video = container.querySelector("video");

    expect(playCalls).toBe(1);
    expect(video?.loop).toBe(true);
    expect(button.textContent).toBe("");

    fireEvent.click(button);
    expect(pauseCalls).toBe(1);
    expect(button.getAttribute("aria-label")).toBe(
      "Play animated Discord nameplate"
    );

    fireEvent.click(button);
    expect(playCalls).toBe(2);
  });

  it("does not autoplay when reduced motion is preferred", () => {
    render(
      <DiscordNameplateAnimation
        animationUrl="/nameplate.webm"
        posterUrl="/nameplate.png"
        prefersReducedMotion={true}
      />
    );

    expect(playCalls).toBe(0);
    expect(pauseCalls).toBe(1);
  });
});
