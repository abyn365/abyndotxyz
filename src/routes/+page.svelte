<script lang="ts">
  import { getContext, onMount, tick, untrack } from "svelte";
  import PanelControls from "#lib/PanelControls.svelte";
  import { copy, localizedWeather, type SiteLocaleContext } from "#lib/i18n";
  import {
    advanceInfinitePhotoCarouselScroll,
    getInfinitePhotoCarouselScrollTarget,
    wrapPhotoCarouselScroll,
  } from "#lib/photo-gallery";
  import type { Activity, Presence, SiteState } from "#lib/site-state";

  type PanelSize = "normal" | "maximized";
  type DensityPoint = {
    hour: number;
    people: number;
    vehicles: number;
    density: number;
  };
  type DensityTick = { minute: number; people: number; vehicles: number; density: number };
  type PreviewPhoto = {
    id: string;
    url: string;
    title?: string;
    description: string;
    aspectRatio?: number;
    location?: string;
    album?: string;
    takenAt?: number;
  };

  const PHOTO_CAROUSEL_DRAG_THRESHOLD = 5;

  const live = getContext<SiteState>("site-live");
  const locale = getContext<SiteLocaleContext>("site-locale");
  let text = $derived(copy[locale.state.language]);
  let sceneSize = $state<PanelSize>("normal");
  let localTime = $state("");
  let selectedSceneMinute = $state<number | null>(null);
  let densityPoints = $state<DensityPoint[]>([]);
  let sceneSkyTicks = $state<string[]>([]);
  let photos = $state<PreviewPhoto[]>([]);
  let photosLoading = $state(true);
  let photosError = $state(false);
  let photosPaused = $state(false);
  let photoCarousel = $state<HTMLDivElement>();
  let photoCarouselManualTarget: number | null = null;
  let photoLoopWidth = 0;
  let photoLoopCopies = $state(1);
  let primaryCopyIndex = $derived(photoLoopCopies >= 3 ? 1 : 0);
  let photoCarouselInitialized = false;
  let photoCarouselScrollPosition = 0;
  let expectedAutoScrollLeft = 0;
  let lastManualScrollLeft = 0;
  let manualScrollMovedAt = 0;
  let photoCarouselPointerActive = false;
  let photoCarouselDragging = $state(false);
  let photoCarouselDragPointerId: number | null = null;
  let photoCarouselDragStartX = 0;
  let photoCarouselDragStartScrollLeft = 0;
  let photoCarouselHasDragged = false;
  let photoCarouselSuppressClick = false;
  let photoCarouselClickResetTimer = 0;
  let lastDragClientX = 0;
  let lastDragMoveTime = 0;
  let photoCarouselDragVelocity = 0;
  let photoCarouselMomentumVelocity = 0;
  let photoCarouselInteractUntil = 0;
  let photoCarouselSettleTimer = 0;
  let prefersReducedMotion = $state(false);
  let photoCarouselFrame = 0;
  let previousPhotoCarouselFrame = 0;
  let showSceneSwipeHint = $state(false);
  let swipeHintTimer = 0;
  let sceneControlsVisible = $state(false);
  let sceneSkyColors = $state({ top: "#1b1e2b", middle: "#272b3b", bottom: "#363b4f" });
  let sceneFrame: HTMLIFrameElement;
  let sceneMinute = $derived(
    selectedSceneMinute ??
      (localTime ? Number(localTime.slice(0, 2)) * 60 + Number(localTime.slice(3, 5)) : 0)
  );
  let sceneTimeLabel = $derived(
    `${String(Math.floor(sceneMinute / 60)).padStart(2, "0")}:${String(sceneMinute % 60).padStart(2, "0")}`
  );
  let sceneMarkerColor = $derived(
    sceneSkyTicks[Math.min(95, Math.floor(sceneMinute / 15))] || "#687083"
  );
  let sceneDaylightMix = $derived.by(() => {
    const parseHour = (value?: string) => {
      const match = value?.match(/T(\d{2}):(\d{2})/);
      return match ? Number(match[1]) + Number(match[2]) / 60 : null;
    };
    const sunrise = parseHour(live.weather?.sunrise);
    const sunset = parseHour(live.weather?.sunset);
    const sunriseMinute = (sunrise ?? 6) * 60;
    const sunsetMinute = (sunset ?? 18) * 60;
    const smoothStep = (value: number) => {
      const progress = Math.max(0, Math.min(1, value));
      return progress * progress * (3 - 2 * progress);
    };
    const fadeMinutes = 40;
    const morning = smoothStep((sceneMinute - (sunriseMinute - fadeMinutes / 2)) / fadeMinutes);
    const evening = 1 - smoothStep((sceneMinute - (sunsetMinute - fadeMinutes / 2)) / fadeMinutes);
    return Math.min(morning, evening);
  });
  let sceneMarkerTint = $derived(
    `color-mix(in srgb, ${sceneMarkerColor} ${30 + sceneDaylightMix * 42}%, color-mix(in srgb, #c9bdf5 ${100 - sceneDaylightMix * 100}%, #e8f0ff))`
  );
  let currentDensity = $derived(
    densityPoints.find((point) => point.hour === Math.floor(sceneMinute / 60))
  );
  let densitySummary = $derived(
    currentDensity
      ? locale.state.language === "id"
        ? `${currentDensity.people} orang · ${currentDensity.vehicles} kendaraan`
        : `${currentDensity.people} people · ${currentDensity.vehicles} vehicles`
      : text.densityUnavailable
  );
  let densityValueText = $derived(
    currentDensity
      ? locale.state.language === "id"
        ? `${sceneTimeLabel}; perkiraan ${currentDensity.people} orang dan ${currentDensity.vehicles} kendaraan`
        : `${sceneTimeLabel}; estimated ${currentDensity.people} people and ${currentDensity.vehicles} vehicles`
      : `${sceneTimeLabel}; ${text.densityUnavailable}`
  );
  let maxDensity = $derived(
    Math.max(1, ...densityPoints.map((point) => point.density))
  );
  let densityTicks = $derived(
    Array.from({ length: 96 }, (_, index): DensityTick => {
      const hour = index / 4;
      const hourIndex = Math.floor(hour);
      const fraction = hour - hourIndex;
      const current = densityPoints.find((point) => point.hour === hourIndex);
      const next = densityPoints.find((point) => point.hour === (hourIndex + 1) % 24) || current;
      const startPeople = current?.people || 0;
      const endPeople = next?.people ?? startPeople;
      const startVehicles = current?.vehicles || 0;
      const endVehicles = next?.vehicles ?? startVehicles;
      const startDensity = current?.density || 0;
      const endDensity = next?.density ?? startDensity;
      return {
        minute: index * 15,
        people: Math.round(startPeople + (endPeople - startPeople) * fraction),
        vehicles: Math.round(startVehicles + (endVehicles - startVehicles) * fraction),
        density: startDensity + (endDensity - startDensity) * fraction,
      };
    })
  );
  let weatherMeta = $derived.by(() => {
    const weather = live.weather;
    if (!weather) return "";
    const parts: string[] = [];

    if (typeof weather.feelsLike === "number" && Number.isFinite(weather.feelsLike)) {
      parts.push(`${text.feelsLike} ${Math.round(weather.feelsLike)}°C`);
    }

    if (selectedSceneMinute !== null) {
      parts.push(`${localTime || "—"} ${text.sceneTimeZone}`);
    } else {
      const temps = (weather.hourly ?? [])
        .map((item) => item.temperature)
        .filter((temp): temp is number => typeof temp === "number" && Number.isFinite(temp));
      if (temps.length) {
        if (typeof weather.temperature === "number" && Number.isFinite(weather.temperature)) {
          temps.push(weather.temperature);
        }
        const low = Math.round(Math.min(...temps));
        const high = Math.round(Math.max(...temps));
        parts.push(low === high ? `${low}°C` : `${low}°–${high}°C`);
      }
    }

    return parts.join(" · ");
  });

  function normalizePhotoCarouselScroll() {
    if (!photoCarousel || photos.length < 2 || photoLoopWidth <= 0) return;
    const maxScroll = Math.max(0, photoCarousel.scrollWidth - photoCarousel.clientWidth);
    if (maxScroll < photoLoopWidth * 2) return;

    const current = photoCarousel.scrollLeft;
    if (current < photoLoopWidth || current >= photoLoopWidth * 2) {
      const wrapped = wrapPhotoCarouselScroll(current, photoLoopWidth, photoLoopWidth);
      if (Math.abs(current - wrapped) > 0.5) {
        photoCarousel.scrollLeft = wrapped;
      }
      photoCarouselScrollPosition = photoCarousel.scrollLeft;
      expectedAutoScrollLeft = photoCarousel.scrollLeft;
    }
  }

  function schedulePhotoCarouselSettle() {
    window.clearTimeout(photoCarouselSettleTimer);
    photoCarouselSettleTimer = window.setTimeout(() => {
      photoCarouselSettleTimer = 0;
      if (
        photoCarouselManualTarget === null &&
        !photoCarouselPointerActive &&
        !photoCarouselDragging &&
        photoCarouselMomentumVelocity === 0 &&
        performance.now() >= photoCarouselInteractUntil
      ) {
        normalizePhotoCarouselScroll();
      }
    }, 550);
  }

  function measurePhotoCarousel() {
    if (!photoCarousel || photos.length < 2) {
      photoLoopWidth = 0;
      photoLoopCopies = 1;
      photoCarouselInitialized = false;
      return;
    }

    const groups = photoCarousel.querySelectorAll<HTMLElement>(".photo-marquee-group");
    const firstGroup = groups[0];
    if (!firstGroup) return;

    // Measure group-to-group offset (unaffected by child rotate transforms)
    const nextWidth = groups[1]
      ? groups[1].getBoundingClientRect().left - firstGroup.getBoundingClientRect().left
      : firstGroup.getBoundingClientRect().width;

    if (!Number.isFinite(nextWidth) || nextWidth <= 0) return;
    photoLoopWidth = nextWidth;

    const step = nextWidth / photos.length;
    const neededCopies = Math.max(
      3,
      2 + Math.ceil((photoCarousel.clientWidth + step) / nextWidth),
    );
    if (neededCopies !== photoLoopCopies) {
      photoLoopCopies = neededCopies;
      void tick().then(() => measurePhotoCarousel());
      return;
    }

    const maxScroll = Math.max(0, photoCarousel.scrollWidth - photoCarousel.clientWidth);
    if (!photoCarouselInitialized && maxScroll >= photoLoopWidth * 2) {
      photoCarouselInitialized = true;
      photoCarousel.scrollLeft = photoLoopWidth;
      photoCarouselScrollPosition = photoCarousel.scrollLeft;
      expectedAutoScrollLeft = photoCarousel.scrollLeft;
    } else if (
      photoCarouselInitialized &&
      photoCarouselManualTarget === null &&
      !photoCarouselPointerActive &&
      !photoCarouselDragging &&
      photoCarouselMomentumVelocity === 0 &&
      performance.now() >= photoCarouselInteractUntil
    ) {
      normalizePhotoCarouselScroll();
    }
  }

  function cancelPhotoCarouselManualScroll() {
    photoCarouselManualTarget = null;
    lastManualScrollLeft = 0;
    manualScrollMovedAt = 0;
    if (photoCarousel) {
      photoCarouselScrollPosition = photoCarousel.scrollLeft;
    }
  }

  function releasePhotoCarouselCapture(pointerId: number | null) {
    if (!photoCarousel || pointerId === null) return;
    try {
      if (photoCarousel.hasPointerCapture(pointerId)) {
        photoCarousel.releasePointerCapture(pointerId);
      }
    } catch {
      // Ignore if pointer capture was already released by the browser
    }
  }

  function onPhotoCarouselDragStart(event: DragEvent) {
    event.preventDefault();
  }

  function onPhotoCarouselClickCapture(event: MouseEvent) {
    if (!photoCarouselSuppressClick) return;
    photoCarouselSuppressClick = false;
    window.clearTimeout(photoCarouselClickResetTimer);
    photoCarouselClickResetTimer = 0;
    event.preventDefault();
    event.stopPropagation();
  }

  function onPhotoCarouselTouchStart() {
    cancelPhotoCarouselManualScroll();
    photoCarouselMomentumVelocity = 0;
    photoCarouselPointerActive = true;
    photoCarouselInteractUntil = performance.now() + 800;
  }

  function onPhotoCarouselPointerDown(event: PointerEvent) {
    if (!photoCarousel || photos.length < 2) return;

    if (event.pointerType === "mouse") {
      if (event.button !== 0) return;

      cancelPhotoCarouselManualScroll();
      photoCarouselMomentumVelocity = 0;
      window.clearTimeout(photoCarouselSettleTimer);
      window.clearTimeout(photoCarouselClickResetTimer);
      photoCarouselClickResetTimer = 0;

      photoCarouselSuppressClick = false;
      photoCarouselHasDragged = false;
      photoCarouselDragPointerId = event.pointerId;
      photoCarouselDragStartX = event.clientX;
      photoCarouselDragStartScrollLeft = photoCarousel.scrollLeft;
      lastDragClientX = event.clientX;
      lastDragMoveTime = performance.now();
      photoCarouselDragVelocity = 0;
      photoCarouselPointerActive = true;
      photoCarouselInteractUntil = performance.now() + 800;
      return;
    }

    onPhotoCarouselTouchStart();
  }

  function onPhotoCarouselPointerMove(event: PointerEvent) {
    if (
      !photoCarousel ||
      photoCarouselDragPointerId === null ||
      event.pointerId !== photoCarouselDragPointerId
    ) {
      return;
    }

    const deltaX = event.clientX - photoCarouselDragStartX;
    if (!photoCarouselHasDragged) {
      if (Math.abs(deltaX) <= PHOTO_CAROUSEL_DRAG_THRESHOLD) return;
      photoCarouselHasDragged = true;
      photoCarouselSuppressClick = true;
      photoCarouselDragging = true;
      try {
        photoCarousel.setPointerCapture(event.pointerId);
      } catch {
        // Window listeners keep dragging working if capture is unavailable
      }
    }

    event.preventDefault();

    const now = performance.now();
    const dt = now - lastDragMoveTime;
    if (dt > 0 && dt < 120) {
      const instantVelocity = (lastDragClientX - event.clientX) / dt;
      photoCarouselDragVelocity = photoCarouselDragVelocity * 0.35 + instantVelocity * 0.65;
    } else if (dt >= 120) {
      photoCarouselDragVelocity = 0;
    }
    lastDragClientX = event.clientX;
    lastDragMoveTime = now;

    let nextScroll = photoCarouselDragStartScrollLeft - deltaX;
    if (photoLoopWidth > 0) {
      const maxScroll = Math.max(0, photoCarousel.scrollWidth - photoCarousel.clientWidth);
      if (maxScroll >= photoLoopWidth * 2) {
        while (nextScroll < photoLoopWidth) {
          nextScroll += photoLoopWidth;
          photoCarouselDragStartScrollLeft += photoLoopWidth;
        }
        while (nextScroll >= photoLoopWidth * 2) {
          nextScroll -= photoLoopWidth;
          photoCarouselDragStartScrollLeft -= photoLoopWidth;
        }
      }
    }

    photoCarousel.scrollLeft = nextScroll;
    photoCarouselScrollPosition = photoCarousel.scrollLeft;
    expectedAutoScrollLeft = photoCarousel.scrollLeft;
    photoCarouselInteractUntil = now + 500;
  }

  function onPhotoCarouselPointerEnd(event?: PointerEvent | TouchEvent) {
    if (event && "pointerId" in event && event.pointerType === "mouse") {
      if (photoCarouselDragPointerId === null || event.pointerId !== photoCarouselDragPointerId) {
        return;
      }

      const pointerId = photoCarouselDragPointerId;
      const wasDragging = photoCarouselHasDragged;
      releasePhotoCarouselCapture(pointerId);

      photoCarouselDragPointerId = null;
      photoCarouselHasDragged = false;
      photoCarouselDragging = false;
      photoCarouselPointerActive = false;

      if (wasDragging) {
        window.clearTimeout(photoCarouselClickResetTimer);
        photoCarouselClickResetTimer = window.setTimeout(() => {
          photoCarouselSuppressClick = false;
          photoCarouselClickResetTimer = 0;
        }, 50);

        const elapsedSinceMove = performance.now() - lastDragMoveTime;
        if (
          !prefersReducedMotion &&
          elapsedSinceMove < 80 &&
          Math.abs(photoCarouselDragVelocity) > 0.08
        ) {
          photoCarouselMomentumVelocity = Math.max(-2.5, Math.min(2.5, photoCarouselDragVelocity));
          photoCarouselInteractUntil = performance.now() + 350;
          startPhotoCarouselAnimation();
        } else {
          photoCarouselInteractUntil = performance.now() + 500;
          schedulePhotoCarouselSettle();
        }
      } else {
        photoCarouselInteractUntil = performance.now() + 500;
        schedulePhotoCarouselSettle();
      }
      photoCarouselDragVelocity = 0;
      return;
    }

    if (photoCarouselDragPointerId !== null && (!event || !("pointerId" in event))) {
      releasePhotoCarouselCapture(photoCarouselDragPointerId);
      const wasDragging = photoCarouselHasDragged;
      photoCarouselDragPointerId = null;
      photoCarouselHasDragged = false;
      photoCarouselDragging = false;
      photoCarouselDragVelocity = 0;
      if (wasDragging) {
        window.clearTimeout(photoCarouselClickResetTimer);
        photoCarouselClickResetTimer = window.setTimeout(() => {
          photoCarouselSuppressClick = false;
          photoCarouselClickResetTimer = 0;
        }, 50);
      }
    }

    if (!photoCarouselPointerActive) return;
    photoCarouselPointerActive = false;
    photoCarouselInteractUntil = performance.now() + 500;
    schedulePhotoCarouselSettle();
  }

  function onPhotoCarouselWheel(event: WheelEvent) {
    if (Math.abs(event.deltaX) > 0 || event.shiftKey) {
      cancelPhotoCarouselManualScroll();
      photoCarouselMomentumVelocity = 0;
      photoCarouselInteractUntil = performance.now() + 500;
      schedulePhotoCarouselSettle();
    }
  }

  function onPhotoCarouselScroll() {
    if (
      !photoCarousel ||
      !photoLoopWidth ||
      photoCarouselManualTarget !== null ||
      photoCarouselDragging ||
      photoCarouselMomentumVelocity !== 0
    ) {
      return;
    }
    const current = photoCarousel.scrollLeft;
    const userInteracting =
      photoCarouselPointerActive || performance.now() < photoCarouselInteractUntil;

    // Ignore programmatic scroll events emitted by the auto-scroll rAF loop
    if (!userInteracting && Math.abs(current - expectedAutoScrollLeft) <= 2.5) {
      return;
    }

    photoCarouselScrollPosition = current;
    photoCarouselInteractUntil = performance.now() + 450;

    // Wrap immediately only if a huge flick reaches either physical end;
    // normal swipes settle silently inside the middle band on scrollend/timeout.
    const maxScroll = Math.max(0, photoCarousel.scrollWidth - photoCarousel.clientWidth);
    if (maxScroll >= photoLoopWidth * 2 && (current <= 4 || current >= maxScroll - 4)) {
      const wrapped = wrapPhotoCarouselScroll(current, photoLoopWidth, photoLoopWidth);
      photoCarousel.scrollLeft = wrapped;
      photoCarouselScrollPosition = photoCarousel.scrollLeft;
      expectedAutoScrollLeft = photoCarousel.scrollLeft;
    }

    schedulePhotoCarouselSettle();
  }

  function animatePhotoCarousel(time: number) {
    if (!photoCarousel) {
      photoCarouselFrame = 0;
      previousPhotoCarouselFrame = 0;
      return;
    }

    if (!photoCarouselInitialized && photos.length > 1) {
      measurePhotoCarousel();
    }

    if (photoCarouselManualTarget !== null) {
      if (manualScrollMovedAt === 0) manualScrollMovedAt = time;
      const current = photoCarousel.scrollLeft;
      const arrived = Math.abs(current - photoCarouselManualTarget) <= 1.5;

      if (Math.abs(current - lastManualScrollLeft) >= 0.1) {
        lastManualScrollLeft = current;
        manualScrollMovedAt = time;
      }

      if (arrived || time - manualScrollMovedAt > 250) {
        cancelPhotoCarouselManualScroll();
        normalizePhotoCarouselScroll();
        previousPhotoCarouselFrame = time;
      }
    } else if (
      photoCarouselInitialized &&
      photoCarouselMomentumVelocity !== 0 &&
      !prefersReducedMotion &&
      photoLoopWidth > 0
    ) {
      const elapsed = previousPhotoCarouselFrame
        ? Math.min(time - previousPhotoCarouselFrame, 50)
        : 16;
      photoCarouselScrollPosition += photoCarouselMomentumVelocity * elapsed;
      const maxScroll = Math.max(0, photoCarousel.scrollWidth - photoCarousel.clientWidth);
      if (maxScroll >= photoLoopWidth * 2) {
        photoCarouselScrollPosition = wrapPhotoCarouselScroll(
          photoCarouselScrollPosition,
          photoLoopWidth,
          photoLoopWidth,
        );
      }
      photoCarousel.scrollLeft = photoCarouselScrollPosition;
      expectedAutoScrollLeft = photoCarousel.scrollLeft;
      photoCarouselMomentumVelocity *= Math.pow(0.94, elapsed / 16);
      photoCarouselInteractUntil = performance.now() + 350;
      if (Math.abs(photoCarouselMomentumVelocity) <= 0.02) {
        photoCarouselMomentumVelocity = 0;
        schedulePhotoCarouselSettle();
      }
    } else if (
      photoCarouselInitialized &&
      !photosPaused &&
      photos.length > 1 &&
      !prefersReducedMotion &&
      photoLoopWidth > 0
    ) {
      const userInteracting =
        photoCarouselPointerActive ||
        photoCarouselDragging ||
        performance.now() < photoCarouselInteractUntil;

      if (userInteracting) {
        // Leave native touch/trackpad dragging and mouse drag untouched
        photoCarouselScrollPosition = photoCarousel.scrollLeft;
      } else {
        const elapsed = previousPhotoCarouselFrame
          ? Math.min(time - previousPhotoCarouselFrame, 50)
          : 0;
        if (Math.abs(photoCarousel.scrollLeft - photoCarouselScrollPosition) > 1.5) {
          photoCarouselScrollPosition = photoCarousel.scrollLeft;
        }
        photoCarouselScrollPosition = advanceInfinitePhotoCarouselScroll(
          photoCarouselScrollPosition,
          photoLoopWidth,
          elapsed,
          photoLoopWidth,
        );
        photoCarousel.scrollLeft = photoCarouselScrollPosition;
        expectedAutoScrollLeft = photoCarousel.scrollLeft;
      }
    }

    previousPhotoCarouselFrame = time;
    if (
      photoCarouselManualTarget !== null ||
      photoCarouselMomentumVelocity !== 0 ||
      (!photosPaused && photos.length > 1 && !prefersReducedMotion)
    ) {
      photoCarouselFrame = window.requestAnimationFrame(animatePhotoCarousel);
    } else {
      photoCarouselFrame = 0;
      previousPhotoCarouselFrame = 0;
    }
  }

  function startPhotoCarouselAnimation() {
    if (
      photoCarouselFrame ||
      !photoCarousel ||
      (photoCarouselManualTarget === null &&
        photoCarouselMomentumVelocity === 0 &&
        (photosPaused || photos.length < 2 || prefersReducedMotion))
    ) {
      return;
    }
    previousPhotoCarouselFrame = 0;
    photoCarouselScrollPosition = photoCarousel.scrollLeft;
    expectedAutoScrollLeft = photoCarousel.scrollLeft;
    photoCarouselFrame = window.requestAnimationFrame(animatePhotoCarousel);
  }

  function togglePhotoCarouselPause() {
    photosPaused = !photosPaused;
    if (!photosPaused) startPhotoCarouselAnimation();
  }

  async function loadHomePhotos() {
    try {
      const response = await fetch("/api/photos");
      if (!response.ok) throw new Error(`Photo list returned ${response.status}`);
      const data: { photos?: unknown } = await response.json();
      if (!Array.isArray(data.photos)) throw new Error("Photo list response is malformed");
      photos = data.photos.filter((photo: unknown): photo is PreviewPhoto =>
        typeof photo === "object" && photo !== null &&
        "id" in photo && typeof photo.id === "string" &&
        "url" in photo && typeof photo.url === "string" &&
        "description" in photo && typeof photo.description === "string" &&
        (!("aspectRatio" in photo) || typeof photo.aspectRatio === "number") &&
        (!("title" in photo) || typeof photo.title === "string") &&
        (!("location" in photo) || typeof photo.location === "string") &&
        (!("takenAt" in photo) || typeof photo.takenAt === "number") &&
        (!("album" in photo) || typeof photo.album === "string")
      );
    } catch (error) {
      console.error("Could not load home photo preview:", error);
      photosError = true;
    } finally {
      photoLoopCopies = photos.length > 1 ? 3 : 1;
      photoCarouselInitialized = false;
      photosLoading = false;
      await tick();
      measurePhotoCarousel();
      startPhotoCarouselAnimation();
    }
  }

  $effect(() => {
    const container = photoCarousel;
    const count = photos.length;
    if (!container || count < 2) {
      photoLoopWidth = 0;
      photoCarouselInitialized = false;
      photoCarouselDragging = false;
      photoCarouselDragPointerId = null;
      photoCarouselHasDragged = false;
      photoCarouselMomentumVelocity = 0;
      return;
    }

    untrack(() => measurePhotoCarousel());
    const observer = new ResizeObserver(() => measurePhotoCarousel());
    observer.observe(container);
    const firstGroup = container.querySelector<HTMLElement>(".photo-marquee-group");
    if (firstGroup) observer.observe(firstGroup);

    const handleScrollEnd = () => {
      if (
        photoCarouselManualTarget === null &&
        !photoCarouselPointerActive &&
        !photoCarouselDragging &&
        photoCarouselMomentumVelocity === 0
      ) {
        normalizePhotoCarouselScroll();
      }
    };
    const passiveOptions: AddEventListenerOptions = { passive: true };

    container.addEventListener("pointerdown", onPhotoCarouselPointerDown, passiveOptions);
    container.addEventListener("touchstart", onPhotoCarouselTouchStart, passiveOptions);
    container.addEventListener("touchend", onPhotoCarouselPointerEnd, passiveOptions);
    container.addEventListener("touchcancel", onPhotoCarouselPointerEnd, passiveOptions);
    container.addEventListener("dragstart", onPhotoCarouselDragStart);
    container.addEventListener("click", onPhotoCarouselClickCapture, true);
    container.addEventListener("scrollend", handleScrollEnd);

    return () => {
      observer.disconnect();
      releasePhotoCarouselCapture(photoCarouselDragPointerId);
      photoCarouselDragging = false;
      photoCarouselDragPointerId = null;
      photoCarouselHasDragged = false;
      photoCarouselMomentumVelocity = 0;
      container.removeEventListener("pointerdown", onPhotoCarouselPointerDown);
      container.removeEventListener("touchstart", onPhotoCarouselTouchStart);
      container.removeEventListener("touchend", onPhotoCarouselPointerEnd);
      container.removeEventListener("touchcancel", onPhotoCarouselPointerEnd);
      container.removeEventListener("dragstart", onPhotoCarouselDragStart);
      container.removeEventListener("click", onPhotoCarouselClickCapture, true);
      container.removeEventListener("scrollend", handleScrollEnd);
    };
  });

  onMount(() => {
    const motionPreference = window.matchMedia("(prefers-reduced-motion: reduce)");
    const updateMotionPreference = () => {
      prefersReducedMotion = motionPreference.matches;
      if (prefersReducedMotion) {
        photoCarouselMomentumVelocity = 0;
        if (photoCarouselFrame) window.cancelAnimationFrame(photoCarouselFrame);
        photoCarouselFrame = 0;
        previousPhotoCarouselFrame = 0;
      } else {
        startPhotoCarouselAnimation();
      }
    };
    updateMotionPreference();
    motionPreference.addEventListener("change", updateMotionPreference);
    const savedSize = sessionStorage.getItem("home-scene-size");
    if (savedSize === "maximized") sceneSize = "maximized";
    const updateTime = () => {
      localTime = new Intl.DateTimeFormat("en", {
        timeZone: live.weather?.timezone || "Asia/Jakarta",
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23",
      }).format(new Date());
    };

    updateTime();
    void loadHomePhotos();
    const clockTimer = window.setInterval(updateTime, 60_000);
    return () => {
      window.clearInterval(clockTimer);
      motionPreference.removeEventListener("change", updateMotionPreference);
      if (photoCarouselFrame) window.cancelAnimationFrame(photoCarouselFrame);
      window.clearTimeout(photoCarouselSettleTimer);
      window.clearTimeout(photoCarouselClickResetTimer);
      window.clearTimeout(swipeHintTimer);
    };
  });

  function movePhotoCarousel(direction: "previous" | "next") {
    if (!photoCarousel || photos.length < 2) return;
    if (!photoLoopWidth || !photoCarouselInitialized) measurePhotoCarousel();
    if (!photoLoopWidth) return;

    const firstGroup = photoCarousel.querySelector<HTMLElement>(".photo-marquee-group");
    const card = firstGroup?.querySelector<HTMLElement>(".photo-marquee-card");
    if (!firstGroup || !card) return;

    photoCarouselMomentumVelocity = 0;
    photoCarouselInteractUntil = 0;
    window.clearTimeout(photoCarouselSettleTimer);

    const gap = Number.parseFloat(getComputedStyle(firstGroup).columnGap) || 18;
    // Use offsetWidth instead of getBoundingClientRect().width so rotation does not inflate the step
    const step = card.offsetWidth + gap;
    const maxScroll = Math.max(0, photoCarousel.scrollWidth - photoCarousel.clientWidth);
    const current = photoCarousel.scrollLeft;
    const { start, target } = getInfinitePhotoCarouselScrollTarget(
      direction,
      current,
      photoLoopWidth,
      step,
      photoCarouselManualTarget ?? current,
      maxScroll,
    );

    if (Math.abs(current - start) > 0.5) {
      photoCarousel.scrollLeft = start;
    }
    photoCarouselScrollPosition = start;
    expectedAutoScrollLeft = start;

    if (prefersReducedMotion) {
      photoCarousel.scrollTo({ left: target, behavior: "auto" });
      normalizePhotoCarouselScroll();
      cancelPhotoCarouselManualScroll();
      return;
    }

    photoCarouselManualTarget = target;
    lastManualScrollLeft = start;
    manualScrollMovedAt = 0;
    startPhotoCarouselAnimation();
    photoCarousel.scrollTo({
      left: target,
      behavior: "smooth",
    });
  }

  function flashSceneSwipeHint() {
    window.clearTimeout(swipeHintTimer);
    showSceneSwipeHint = window.matchMedia("(max-width: 620px)").matches && sceneSize === "maximized";
    if (showSceneSwipeHint) {
      swipeHintTimer = window.setTimeout(() => {
        showSceneSwipeHint = false;
      }, 2600);
    }
  }

  function setSceneSize(size: PanelSize) {
    sceneSize = size;
    sessionStorage.setItem("home-scene-size", size);
    showSceneSwipeHint = false;
    if (size === "maximized") flashSceneSwipeHint();
    else window.clearTimeout(swipeHintTimer);
  }

  function sendSceneState() {
    const timeZone = live.weather?.timezone || "Asia/Jakarta";
    const time = selectedSceneMinute === null
      ? new Intl.DateTimeFormat("en", {
          timeZone,
          hour: "2-digit",
          minute: "2-digit",
          hourCycle: "h23",
        }).format(new Date())
      : `${String(Math.floor(selectedSceneMinute / 60)).padStart(2, "0")}:${String(selectedSceneMinute % 60).padStart(2, "0")}`;
    const [hour, minute] = time.split(":").map(Number);
    sceneFrame?.contentWindow?.postMessage(
      {
        type: "tugu-scene-state",
        hour: hour + minute / 60,
        expanded: sceneSize === "maximized",
        manualTime: selectedSceneMinute !== null,
        language: locale.state.language,
        presence: {
          status: live.presence?.status || "offline",
          activity: live.presence?.activityDescription || null,
        },
        weather: live.weather
          ? {
              weatherCode: live.weather.weatherCode,
              description: localizedWeather(
                locale.state.language,
                live.weather.weatherCode,
                live.weather.weatherDescription
              ),
              timezone: timeZone,
              temperature: live.weather.temperature,
              sunrise: live.weather.sunrise,
              sunset: live.weather.sunset,
              daylightDuration: live.weather.daylightDuration,
              sunshineDuration: live.weather.sunshineDuration,
              hourly: live.weather.hourly?.map(({ hour, temperature, visibility }) => ({
                hour,
                temperature,
                visibility,
              })),
            }
          : null,
      },
      window.location.origin
    );
  }

  function onSceneFrameLoad() {
    sceneControlsVisible = false;
    sendSceneState();
    if (sceneSize === "maximized") flashSceneSwipeHint();
  }

  function onSceneViewportTransitionEnd(event: TransitionEvent) {
    if (event.target !== event.currentTarget || event.propertyName !== "height" || sceneSize !== "maximized") return;
    sceneFrame?.contentWindow?.postMessage({ type: "tugu-scene-center" }, window.location.origin);
  }

  $effect(() => {
    live.presence;
    live.presenceError;
    live.weather;
    sceneSize;
    localTime;
    selectedSceneMinute;
    locale.state.language;
    sendSceneState();
  });

  function onSceneTimeInput(event: Event) {
    selectedSceneMinute = Number((event.currentTarget as HTMLInputElement).value);
  }

  function onSceneMessage(event: MessageEvent<unknown>) {
    if (event.origin !== window.location.origin || event.source !== sceneFrame?.contentWindow) return;
    if (!event.data || typeof event.data !== "object") return;
    const data = event.data as {
      type?: string;
      visible?: unknown;
      points?: unknown;
      colors?: unknown;
      minutes?: unknown;
    };
    if (data.type === "tugu-scene-controls" && typeof data.visible === "boolean") {
      sceneControlsVisible = data.visible;
      return;
    }
    if (data.type === "tugu-scene-live-time") {
      selectedSceneMinute = null;
      return;
    }
    if (data.type === "tugu-scene-time-step" && typeof data.minutes === "number" && Number.isFinite(data.minutes)) {
      selectedSceneMinute = ((sceneMinute + data.minutes) % 1440 + 1440) % 1440;
      return;
    }
    if (data.type === "tugu-scene-sky-ticks" && Array.isArray(data.colors) && data.colors.length === 96) {
      const colors = data.colors.filter(
        (color): color is string => typeof color === "string" && /^#[\da-f]{6}$/i.test(color)
      );
      if (colors.length === 96) sceneSkyTicks = colors;
      return;
    }
    if (data.type === "tugu-scene-sky" && Array.isArray(data.colors) && data.colors.length === 3) {
      const [top, middle, bottom] = data.colors;
      if (
        typeof top === "string" && /^#[\da-f]{6}$/i.test(top) &&
        typeof middle === "string" && /^#[\da-f]{6}$/i.test(middle) &&
        typeof bottom === "string" && /^#[\da-f]{6}$/i.test(bottom)
      ) {
        sceneSkyColors = { top, middle, bottom };
      }
      return;
    }
    if (data.type !== "tugu-scene-density" || !Array.isArray(data.points)) return;
    densityPoints = data.points.filter((point): point is DensityPoint => {
      if (!point || typeof point !== "object") return false;
      const item = point as Partial<DensityPoint>;
      return Number.isInteger(item.hour) && item.hour! >= 0 && item.hour! < 24 &&
        Number.isFinite(item.people) && item.people! >= 0 &&
        Number.isFinite(item.vehicles) && item.vehicles! >= 0 &&
        Number.isFinite(item.density) && item.density! >= 0;
    });
  }

  function activityDescription(activity: Activity): string {
    const action = {
      0: text.playing,
      1: text.streaming,
      2: text.listeningTo,
      3: text.watching,
      5: text.competingIn,
    }[activity.type ?? -1] || text.using;
    const subject = activity.details || activity.name;
    return `${action} ${subject}${activity.state ? ` · ${activity.state}` : ""}`;
  }

  function statusLabel(status?: Presence["status"]): string {
    return {
      online: text.online,
      idle: text.idle,
      dnd: text.doNotDisturb,
      offline: text.offline,
    }[status || "offline"];
  }
</script>

<svelte:head>
  <title>Abyan | Hi</title>
  <meta
    name="description"
    content="Abyan is a student developer in Indonesia. A home for work, writing, photographs, and small experiments."
  />
</svelte:head>

<section class="intro">
  <h1>{text.homeGreeting}</h1>
  <p class="intro-copy">{text.homeIntro}</p>
  <div class="text-links" aria-label={text.findMe}>
    <a href="/github">GitHub ↗</a>
    <a href="/discord">Discord ↗</a>
    <a href="mailto:yanb@waifu.club">Email ↗</a>
  </div>
</section>

<section
  class={`scene-panel${sceneSize === "maximized" ? " panel-maximized" : ""}`}
  aria-labelledby="scene-title"
>
  <div class="panel-heading">
    <h2 id="scene-title">{text.sceneTitle}</h2>
  </div>
  <div class="scene-viewport" ontransitionend={onSceneViewportTransitionEnd}>
    <iframe
      class="scene-frame"
      src="/tugu-yogyakarta.html"
      title="Live pixel-art scene of Yogyakarta"
      loading="lazy"
      allow="fullscreen"
      bind:this={sceneFrame}
      onload={onSceneFrameLoad}
    ></iframe>
    <div class="scene-size-control" class:controls-visible={sceneControlsVisible}>
      <PanelControls
        size={sceneSize}
        expandLabel={text.sceneExpand}
        restoreLabel={text.sceneRestore}
        onChange={(size) => {
          if (size !== "minimized") setSceneSize(size);
        }}
      />
    </div>
    {#if showSceneSwipeHint}
      <div class="scene-swipe-hint" aria-hidden="true"><span>‹</span><span>›</span></div>
    {/if}
  </div>
  <div class="scene-timeline" aria-label={text.sceneTimeline}>
    <div class="timeline-control">
      <div class="density-chart" aria-hidden="true">
        {#each densityTicks as point (point.minute)}
          <span
            class={point.minute === Math.floor(sceneMinute / 15) * 15 ? "active" : ""}
            style={`height:${Math.max(3, (point.density / maxDensity) * 22)}px;--tick-sky:${sceneSkyTicks[point.minute / 15] || "#687083"}`}
          ></span>
        {/each}
        <span
          class="time-marker"
          style={`left:${Math.min(100, sceneMinute / 1439 * 100)}%;--marker-sky:${sceneMarkerTint}`}
          aria-hidden="true"
        >
          <svg class="marker-sun" style={`opacity:${sceneDaylightMix};transform:translateY(${(1 - sceneDaylightMix) * 1.5}px) scale(${0.82 + sceneDaylightMix * 0.18})`} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <circle cx="12" cy="12" r="4"></circle>
            <path d="M12 2v2"></path><path d="M12 20v2"></path>
            <path d="m4.93 4.93 1.41 1.41"></path><path d="m17.66 17.66 1.41 1.41"></path>
            <path d="M2 12h2"></path><path d="M20 12h2"></path>
            <path d="m6.34 17.66-1.41 1.41"></path><path d="m19.07 4.93-1.41 1.41"></path>
          </svg>
          <svg class="marker-moon" style={`opacity:${1 - sceneDaylightMix};transform:translateY(${-sceneDaylightMix * 1.5}px) scale(${1 - sceneDaylightMix * 0.18})`} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M20.985 12.486a9 9 0 1 1-9.473-9.472c.405-.022.617.46.402.803a6 6 0 0 0 8.268 8.268c.344-.215.825-.004.803.401"></path>
          </svg>
        </span>
      </div>
      <label class="sr-only" for="scene-time">{text.chooseSceneTime}</label>
      <input
        id="scene-time"
        class="scene-time-slider"
        type="range"
        min="0"
        max="1439"
        step="15"
        value={sceneMinute}
        oninput={onSceneTimeInput}
        aria-valuetext={densityValueText}
      />
    </div>
    <details class="scene-time-details">
      <summary
        class="scene-time-toggle"
        aria-label={`Scene time ${sceneTimeLabel} ${text.sceneTimeZone} ${text.gmtOffset} (${selectedSceneMinute === null ? text.sceneLocalTime : text.sceneTimePreview}); show details`}
      >
        {#if selectedSceneMinute === null}
          <span class="scene-time-marker" title={text.sceneLocalTime} aria-hidden="true"></span>
        {/if}
        <span>{sceneTimeLabel} <small>{text.sceneTimeZone}</small></span>
        <span class="scene-time-chevron" aria-hidden="true"></span>
      </summary>
      <div
        class="scene-time-popover"
        style={`--scene-sky-top:${sceneSkyColors.top};--scene-sky-middle:${sceneSkyColors.middle};--scene-sky-bottom:${sceneSkyColors.bottom}`}
      >
        <div class="scene-dial" style={`--dial-angle:${(sceneMinute / 1440) * 360}deg`}>
          <div class="scene-dial-inner">
            <strong>{sceneTimeLabel}</strong>
            <span>{selectedSceneMinute === null ? text.sceneLocalTime : text.sceneTimePreview}</span>
            <small>{text.sceneTimeZone} {text.gmtOffset}</small>
          </div>
        </div>
        <div class="scene-density-summary">
          <span>{text.estimatedDensity}</span>
          {#if currentDensity}
            <strong>{densitySummary}</strong>
          {:else}
            <strong>{text.densityUnavailable}</strong>
          {/if}
          <small>{text.densityLegend}</small>
        </div>
        {#if selectedSceneMinute !== null}
          <button class="scene-time-reset" onclick={() => (selectedSceneMinute = null)}>{text.useLocalTime}</button>
        {/if}
      </div>
    </details>
  </div>
</section>

<section class="now-section" id="live-status" aria-labelledby="live-status-title">
  <div class="section-heading">
    <h2 id="live-status-title">{text.rightNow}</h2>
  </div>
  <div class="now-grid">
    <div>
      <p class="eyebrow">{text.discord}</p>
      {#if !live.presence && live.presenceError}
        <p class="muted">{text.presenceUnavailable}</p>
      {:else if !live.presence}
        <p class="muted">{text.checkingPresence}</p>
      {:else}
        <p class="presence-state">
          <span class="status-dot status-{live.presence.status}"></span>
          {statusLabel(live.presence.status)}
          {#if live.presence.activeDevice}<span class="muted">· {live.presence.activeDevice}</span>{/if}
        </p>
        {#each live.presence.activities || [] as activity}
          {#if activity.detailsUrl}
            <a class="activity-link" aria-label={activityDescription(activity)} href={activity.detailsUrl} target="_blank" rel="noopener noreferrer">
              <span class="activity-copy">{activityDescription(activity)}</span>
              <span aria-hidden="true">↗</span>
            </a>
          {:else}
            <p class="activity-description" title={activityDescription(activity)}>{activityDescription(activity)}</p>
          {/if}
        {/each}
        {#if !live.presence.activities?.length}
          <p class="muted">{text.noActivities}</p>
        {/if}
      {/if}
    </div>
    <div>
      <p class="eyebrow">{text.weatherLabel}</p>
      {#if live.weatherError}
        <p class="muted">{text.weatherUnavailable}</p>
        {#if selectedSceneMinute !== null}
          <p class="muted">{localTime || "—"} {text.sceneTimeZone}</p>
        {/if}
      {:else if live.weather}
        <p>
          {localizedWeather(locale.state.language, live.weather.weatherCode, live.weather.weatherDescription)}
          {#if typeof live.weather.temperature === "number"} · {Math.round(live.weather.temperature)}°C{/if}
        </p>
        {#if weatherMeta}
          <p class="muted weather-meta" title={weatherMeta}>{weatherMeta}</p>
        {/if}
      {:else}
        <p class="muted">{text.checkingConditions}</p>
        {#if selectedSceneMinute !== null}
          <p class="muted">{localTime || "—"} {text.sceneTimeZone}</p>
        {/if}
      {/if}
    </div>
  </div>
</section>

<section class="home-photos" aria-labelledby="home-photos-title">
  <div class="section-heading">
    <h2 id="home-photos-title"><a class="photo-heading-link" href="/photos">{text.photoPreview}</a></h2>
    {#if photos.length > 1}
      <div class="photo-carousel-controls" aria-label={text.photoPreview}>
        <button class="photo-carousel-control" aria-label={text.previousPhotos} onclick={() => movePhotoCarousel("previous")}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m14 5-7 7 7 7" /></svg>
        </button>
        <button class="photo-carousel-control" aria-label={photosPaused ? text.resumePhotos : text.pausePhotos} aria-pressed={photosPaused} onclick={togglePhotoCarouselPause}>
          {#if photosPaused}
            <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5 3.5v9l7-4.5-7-4.5Z" /></svg>
          {:else}
            <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5 3.5v9M11 3.5v9" /></svg>
          {/if}
        </button>
        <button class="photo-carousel-control" aria-label={text.nextPhotos} onclick={() => movePhotoCarousel("next")}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m10 5 7 7-7 7" /></svg>
        </button>
      </div>
    {/if}
  </div>
  {#if photosLoading}
    <p class="muted">{text.loadingPhotoPreview}</p>
  {:else if photosError}
    <p class="muted">{text.photoPreviewUnavailable}</p>
  {:else if photos.length}
    <div
      class={photos.length > 1
        ? photoCarouselDragging
          ? "photo-marquee is-draggable is-dragging"
          : "photo-marquee is-draggable"
        : "photo-marquee"}
      bind:this={photoCarousel}
      onscroll={onPhotoCarouselScroll}
      onwheel={onPhotoCarouselWheel}
    >
      <div class="photo-marquee-track">
        {#each Array.from({ length: photoLoopCopies }, (_, copyIndex) => copyIndex) as copyIndex (copyIndex)}
          <div
            class={photos.length > 1 ? "photo-marquee-group is-looping" : "photo-marquee-group"}
            aria-hidden={copyIndex !== primaryCopyIndex ? "true" : undefined}
          >
            {#each photos as photo (photo.id)}
              <a
                class="photo-marquee-card"
                href={`/photos#${encodeURIComponent(photo.id)}`}
                draggable={false}
                tabindex={copyIndex !== primaryCopyIndex ? -1 : undefined}
                aria-label={copyIndex === primaryCopyIndex ? `${text.viewPhoto}: ${photo.description || photo.id}` : undefined}
              >
                <img
                  src={photo.url}
                  alt=""
                  draggable={false}
                  loading="lazy"
                  decoding="async"
                  style={`aspect-ratio: ${typeof photo.aspectRatio === "number" && Number.isFinite(photo.aspectRatio) && photo.aspectRatio > 0 ? photo.aspectRatio : "auto"}`}
                />
                <span>{photo.title || photo.description || text.viewPhoto}</span>
                {#if photo.location || photo.album}<small>{photo.location || photo.album}</small>{/if}
              </a>
            {/each}
          </div>
        {/each}
      </div>
    </div>
  {/if}
</section>

<section class="home-links" aria-label={text.exploreSite}>
  <a href="/blog"><span>{text.homeWriting}</span><span class="muted">{text.homeWritingDescription}</span><b>↗</b></a>
  <a href="/uses"><span>{text.homeUses}</span><span class="muted">{text.homeUsesDescription}</span><b>↗</b></a>
</section>

<svelte:window
  onmessage={onSceneMessage}
  onpointermove={onPhotoCarouselPointerMove}
  onpointerup={onPhotoCarouselPointerEnd}
  onpointercancel={onPhotoCarouselPointerEnd}
  ontouchend={onPhotoCarouselPointerEnd}
  ontouchcancel={onPhotoCarouselPointerEnd}
  onblur={() => onPhotoCarouselPointerEnd()}
/>

<style>
  .scene-timeline { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; gap: 14px; padding: 14px 0 2px; }
  .scene-size-control { opacity: 0; pointer-events: none; transform: translateY(-2px); transition: opacity 0.22s ease, transform 0.2s ease; }
  .scene-size-control.controls-visible,
  .scene-size-control:hover,
  .scene-size-control:has(:focus-visible) { opacity: 1; pointer-events: auto; transform: translateY(0); }
  .scene-swipe-hint { position: absolute; z-index: 4; inset: 0; display: flex; align-items: center; justify-content: space-between; padding: 14px; pointer-events: none; animation: scene-swipe-hint 2.6s ease-out both; }
  .scene-swipe-hint span { display: grid; width: 34px; height: 34px; place-items: center; border: 1px solid #ffffff44; border-radius: 50%; background: #08090bd9; color: var(--ink); box-shadow: 0 4px 16px #0008; font-size: 23px; line-height: 1; }
  @keyframes scene-swipe-hint { 0%, 15% { opacity: 0; } 28%, 68% { opacity: 1; } 100% { opacity: 0; } }
  .timeline-control { position: relative; min-width: 72px; height: 40px; }
  .timeline-control::before { position: absolute; top: 50%; right: 0; left: 0; height: 1px; background: var(--line); content: ""; }
  .density-chart { position: absolute; z-index: 3; inset: 6px 0; display: flex; align-items: center; justify-content: space-between; pointer-events: none; }
  .density-chart > span:not(.time-marker) { width: 1px; min-height: 3px; flex: 0 0 1px; background: color-mix(in srgb, var(--tick-sky, #687083) 45%, #85858b); opacity: .62; transition: height .2s ease, opacity .2s ease; }
  .density-chart > span.active { opacity: .9; }
  .density-chart .time-marker { position: absolute; z-index: 2; top: 50%; display: grid; width: 24px; height: 24px; min-height: 24px; flex: 0 0 24px; place-items: center; border: 1px solid color-mix(in srgb, var(--marker-sky) 24%, transparent); border-radius: 50%; background: #101115c2; box-shadow: 0 0 0 1px #09090955, 0 0 10px color-mix(in srgb, var(--marker-sky) 20%, transparent); transform: translate(-50%, -50%); transition: left .18s cubic-bezier(.2, .8, .2, 1), border-color .2s ease, box-shadow .2s ease; }
  .time-marker svg { grid-area: 1 / 1; display: block; width: 15px; height: 15px; overflow: visible; transition: opacity .3s ease, transform .3s cubic-bezier(.2, .8, .2, 1); }
  .time-marker .marker-sun { color: var(--marker-sky); }
  .time-marker .marker-moon { color: var(--marker-sky); }
  .time-marker.day .marker-sun, .time-marker.night .marker-moon { opacity: 1; transform: scale(1); }
  .time-marker.day .marker-moon, .time-marker.night .marker-sun { opacity: 0; transform: scale(.7); }
  .scene-time-slider { position: absolute; z-index: 2; top: -2px; left: 0; width: 100%; height: 44px; margin: 0; -webkit-appearance: none; appearance: none; background: transparent; cursor: ew-resize; }
  .scene-time-slider::-webkit-slider-runnable-track { height: 44px; background: transparent; }
  .scene-time-slider::-moz-range-track { height: 44px; background: transparent; }
  .scene-time-slider::-webkit-slider-thumb { width: 12px; height: 12px; margin-top: 16px; box-sizing: border-box; -webkit-appearance: none; appearance: none; border: 0; border-radius: 50%; background: transparent; box-shadow: none; opacity: 0; }
  .scene-time-slider::-moz-range-thumb { width: 12px; height: 12px; box-sizing: border-box; appearance: none; border: 0; border-radius: 50%; background: transparent; box-shadow: none; opacity: 0; }
  .scene-time-slider:focus-visible { outline: 1px solid var(--accent); outline-offset: 3px; }
  .scene-time-details { position: relative; }
  .scene-time-toggle { display: flex; align-items: center; gap: 7px; color: var(--muted); cursor: pointer; font-size: 12px; font-variant-numeric: tabular-nums; list-style: none; white-space: nowrap; }
  .scene-time-toggle::-webkit-details-marker { display: none; }
  .scene-time-toggle small { font-size: 10px; }
  .scene-time-marker { width: 7px; height: 7px; border-radius: 50%; background: #ef4444; box-shadow: 0 0 8px rgb(239 68 68 / 55%); }
  .scene-time-chevron { display: inline-block; flex: 0 0 7px; width: 7px; height: 7px; margin-left: 3px; border-right: 1px solid currentColor; border-bottom: 1px solid currentColor; transform: translateY(-1px) rotate(45deg); transition: transform .18s ease; }
  .scene-time-details[open] .scene-time-chevron { transform: translateY(1px) rotate(225deg); }
  .scene-time-popover { position: absolute; z-index: 20; right: 0; bottom: calc(100% + 12px); display: grid; justify-items: center; gap: 16px; width: min(270px, calc(100vw - 40px)); padding: 18px; border: 1px solid var(--line); border-radius: 16px; background: linear-gradient(145deg, rgb(17 18 22 / 65%), rgb(17 18 22 / 82%)), linear-gradient(145deg, var(--scene-sky-top), var(--scene-sky-middle) 55%, var(--scene-sky-bottom)); box-shadow: 0 18px 48px #0009; }
  .scene-dial { display: grid; width: 132px; aspect-ratio: 1; place-items: center; border-radius: 50%; background: conic-gradient(from -90deg, var(--accent) var(--dial-angle), #333632 0); }
  .scene-dial-inner { display: grid; width: calc(100% - 12px); height: calc(100% - 12px); place-content: center; gap: 2px; border-radius: 50%; background: linear-gradient(145deg, rgb(23 24 23 / 82%), rgb(23 24 23 / 92%)), linear-gradient(145deg, var(--scene-sky-top), var(--scene-sky-middle), var(--scene-sky-bottom)); text-align: center; }
  .scene-dial-inner strong { font-size: 25px; font-variant-numeric: tabular-nums; font-weight: 500; letter-spacing: -.04em; }
  .scene-dial-inner span { color: var(--muted); font-size: 11px; }
  .scene-dial-inner small { color: var(--muted); font-size: 9.5px; font-variant-numeric: tabular-nums; }
  .scene-density-summary { display: grid; gap: 4px; width: 100%; text-align: center; }
  .scene-density-summary span { color: var(--muted); font-size: 11px; }
  .scene-density-summary strong { font-size: 12px; font-weight: 500; }
  .scene-density-summary small { color: var(--muted); font-size: 10px; }
  .scene-time-reset { padding: 5px 0; border: 0; background: none; color: var(--accent); cursor: pointer; font-size: 11px; }
  .now-grid > div { min-width: 0; }
  .activity-link { display: flex; align-items: baseline; gap: 5px; width: fit-content; max-width: 100%; color: inherit; text-decoration-color: var(--line); text-underline-offset: 3px; }
  .activity-copy, .activity-description, .weather-meta { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .activity-copy { display: inline-block; }
  .activity-description { max-width: 100%; }
  .activity-link:hover { color: var(--accent); }
  .home-photos { margin-top: 54px; }
  .photo-heading-link { color: inherit; }
  .photo-heading-link:hover { text-decoration: underline; text-decoration-color: var(--line); text-underline-offset: 4px; }
  .photo-carousel-controls { display: flex; align-items: center; gap: 4px; }
  .photo-carousel-control { display: grid; width: 34px; height: 34px; box-sizing: border-box; place-items: center; padding: 0; border: 1px solid var(--line); border-radius: 50%; background: transparent; color: var(--muted); cursor: pointer; }
  .photo-carousel-control:hover { border-color: #555; color: var(--ink); }
  .photo-carousel-control svg { display: block; width: 14px; height: 14px; fill: none; stroke: currentColor; stroke-linecap: round; stroke-linejoin: round; stroke-width: 1.7; }
  .photo-marquee { overflow-x: auto; overscroll-behavior-inline: contain; scrollbar-width: none; scroll-behavior: auto; }
  .photo-marquee.is-draggable { cursor: grab; user-select: none; -webkit-user-select: none; }
  .photo-marquee.is-dragging { cursor: grabbing; }
  .photo-marquee.is-dragging .photo-marquee-card { pointer-events: none; }
  .photo-marquee::-webkit-scrollbar { display: none; }
  .photo-marquee-track { display: flex; align-items: flex-start; width: max-content; padding: 14px 10px 24px; }
  .photo-marquee-group { display: flex; align-items: flex-start; flex: 0 0 auto; gap: 18px; }
  .photo-marquee-group.is-looping { padding-right: 18px; }
  .photo-marquee-card { position: relative; display: grid; flex: 0 0 clamp(175px, 23vw, 230px); gap: 6px; padding: 9px 9px 11px; border: 1px solid #222; border-radius: 11px; background: #141414; -webkit-user-drag: none; transition: transform .24s cubic-bezier(.2, .8, .2, 1), border-color .2s ease; }
  .photo-marquee-card:nth-child(4n + 1) { transform: translateY(8px) rotate(-1deg); }
  .photo-marquee-card:nth-child(4n + 2) { transform: translateY(-3px) rotate(.8deg); }
  .photo-marquee-card:nth-child(4n + 3) { transform: translateY(5px) rotate(-.7deg); }
  .photo-marquee-card:nth-child(4n) { transform: translateY(-5px) rotate(1deg); }
  .photo-marquee-card:hover, .photo-marquee-card:focus-visible { z-index: 1; transform: translateY(-2px) rotate(0); border-color: #444; }
  .photo-marquee-card img { display: block; width: 100%; height: auto; object-fit: contain; border-radius: 4px; background: #202020; -webkit-user-drag: none; }
  .photo-marquee-card span { overflow: hidden; color: var(--ink); font-size: 12px; text-overflow: ellipsis; white-space: nowrap; }
  .photo-marquee-card small { overflow: hidden; color: var(--muted); font-size: 10px; text-overflow: ellipsis; white-space: nowrap; }
  .sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0; }
  @media (max-width: 520px) {
    .scene-timeline { gap: 10px; }
    .scene-time-toggle { gap: 5px; font-size: 11px; }
    .scene-time-toggle small { font-size: 9px; }
    .photo-marquee-card { flex-basis: min(78vw, 250px); }
  }
  @media (max-width: 620px) {
    .panel-maximized .scene-viewport { height: min(62vh, 500px); height: min(62dvh, 500px); }
  }
  @media (min-width: 621px) { .scene-swipe-hint { display: none; } }
  @media (prefers-reduced-motion: reduce) { .photo-marquee { scroll-behavior: auto; } }
</style>