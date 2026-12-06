import { useEffect, useRef, useState } from "react";

interface DiscordNameplateAnimationProps {
  animationUrl: string;
  posterUrl: string | null;
  prefersReducedMotion: boolean | null;
}

export default function DiscordNameplateAnimation({
  animationUrl,
  posterUrl,
  prefersReducedMotion,
}: DiscordNameplateAnimationProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    if (prefersReducedMotion === true) {
      video.pause();
      setPlaying(false);
    } else if (prefersReducedMotion === false) {
      video.play().catch((error) => {
        console.error("Failed to play the Discord nameplate animation:", error);
      });
    }
  }, [animationUrl, prefersReducedMotion]);

  const toggleAnimation = () => {
    const video = videoRef.current;
    if (!video) return;

    if (video.paused) {
      video.play().catch((error) => {
        console.error("Failed to play the Discord nameplate animation:", error);
      });
    } else {
      video.pause();
    }
  };

  return (
    <button
      type="button"
      onClick={toggleAnimation}
      aria-label={
        playing
          ? "Pause animated Discord nameplate"
          : "Play animated Discord nameplate"
      }
      aria-pressed={playing}
      className="absolute right-0 top-1/2 z-0 max-w-[65%] -translate-y-1/2 cursor-pointer overflow-hidden rounded-xl bg-transparent p-0 transition-[filter] hover:brightness-110 focus-visible:z-20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] active:brightness-90"
      style={{ width: "min(16rem, 65%)" }}
    >
      <video
        ref={videoRef}
        src={animationUrl}
        poster={posterUrl ?? undefined}
        width={320}
        height={80}
        muted
        loop
        playsInline
        preload="metadata"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        aria-hidden="true"
        className="pointer-events-none block h-auto w-full object-contain object-right opacity-90"
      />
    </button>
  );
}
