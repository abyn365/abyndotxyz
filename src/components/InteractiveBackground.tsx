import { useEffect, useRef } from "react";
import type { CSSProperties } from "react";
import useDiscordProfile from "../hooks/useDiscordProfile";
import {
  getDiscordProfileBackgroundColor,
  getDiscordProfileBannerUrl,
  getDiscordNameplateUrl,
} from "../lib/discord-profile";

export default function InteractiveBackground() {
  const glowRef = useRef<HTMLSpanElement>(null);
  const { data: profile } = useDiscordProfile();
  const profileColor = getDiscordProfileBackgroundColor(profile);
  const profileBanner =
    getDiscordProfileBannerUrl(profile) ??
    getDiscordNameplateUrl(profile?.user.collectibles?.nameplate);

  useEffect(() => {
    const glow = glowRef.current;
    if (!glow) return;

    const showAtPointer = (event: PointerEvent) => {
      if (event.pointerType === "touch" && event.type === "pointermove") return;

      glow.style.setProperty("--pointer-x", `${event.clientX}px`);
      glow.style.setProperty("--pointer-y", `${event.clientY}px`);
      glow.dataset.active = "true";
    };
    const hide = () => {
      glow.dataset.active = "false";
    };

    window.addEventListener("pointermove", showAtPointer, { passive: true });
    window.addEventListener("pointerdown", showAtPointer, { passive: true });
    window.addEventListener("pointerleave", hide);
    window.addEventListener("pointerup", hide);
    window.addEventListener("pointercancel", hide);
    window.addEventListener("blur", hide);

    return () => {
      window.removeEventListener("pointermove", showAtPointer);
      window.removeEventListener("pointerdown", showAtPointer);
      window.removeEventListener("pointerleave", hide);
      window.removeEventListener("pointerup", hide);
      window.removeEventListener("pointercancel", hide);
      window.removeEventListener("blur", hide);
    };
  }, []);

  return (
    <div
      aria-hidden="true"
      className="interactive-background"
      style={
        profileColor
          ? ({ "--profile-accent": profileColor } as CSSProperties)
          : undefined
      }
    >
      {profileBanner && (
        <span
          className="interactive-background__profile"
          data-source={profile?.user.banner ? "banner" : "nameplate"}
          style={{ backgroundImage: `url("${profileBanner}")` }}
        />
      )}
      <span ref={glowRef} className="interactive-background__glow" />
    </div>
  );
}
