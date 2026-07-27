const isBrowser = typeof window !== 'undefined';

if (isBrowser) {
  class ClickSpark extends HTMLElement {
    private svg: SVGElement | null = null;

    constructor() {
      super();
      this.attachShadow({ mode: "open" });
    }

    connectedCallback() {
      this.shadowRoot!.innerHTML = this.createSpark();
      this.svg = this.shadowRoot!.querySelector("svg");
      document.addEventListener("click", this.handleEvent.bind(this));
    }

    disconnectedCallback() {
      document.removeEventListener("click", this.handleEvent.bind(this));
    }

    handleEvent(e: MouseEvent) {
      this.setSparkPosition(e);
      this.animateSpark();
    }

    private animateSpark() {
      if (!this.svg) return;
      
      const sparks = Array.from(this.svg.children);
      const size = 18;
      const offset = size / 2 + "px";

      const keyframes = (i: number) => {
        const deg = `calc(${i} * (360deg / ${sparks.length}))`;

        return [
          {
            strokeDashoffset: size * 2.5,
            opacity: 1,
            transform: `rotate(${deg}) translateY(${offset}) scale(0.6)`,
          },
          {
            strokeDashoffset: 0,
            opacity: 0,
            transform: `rotate(${deg}) translateY(0) scale(1.2)`,
          },
        ];
      };

      const options: KeyframeAnimationOptions = {
        duration: 380,
        easing: "cubic-bezier(0.16, 1, 0.3, 1)",
        fill: "forwards",
      };

      sparks.forEach((spark, i) => spark.animate(keyframes(i), options));
    }

    private setSparkPosition(e: MouseEvent) {
      const x = e.clientX;
      const y = e.clientY;
      this.style.left = `${x}px`;
      this.style.top = `${y}px`;
    }

    private createSpark() {
      return `
        <style>
          :host {
            position: fixed;
            top: 0;
            left: 0;
            pointer-events: none;
            z-index: 99999;
            transform: translate(-50%, -50%);
          }
          svg {
            overflow: visible;
          }
        </style>
        <svg width="24" height="24" viewBox="0 0 80 80" fill="none" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" stroke="var(--click-spark-color, currentColor)">
          ${Array.from(
            { length: 10 },
            () => `<line x1="40" y1="24" x2="40" y2="4" stroke-dasharray="20" stroke-dashoffset="20" style="transform-origin: center" />`
          ).join("")}
        </svg>
      `;
    }
  }

  if (!customElements.get('click-spark')) {
    customElements.define("click-spark", ClickSpark);
  }
}

export class ClickSpark {}