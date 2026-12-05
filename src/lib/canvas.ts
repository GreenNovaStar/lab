export interface Surface {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  /** CSS pixel size; the backing store is scaled for devicePixelRatio. */
  width: number;
  height: number;
  destroy(): void;
}

/** Backing-store scale for canvases: device pixel ratio, capped so 3×+ screens stay affordable. */
export function pixelRatio(): number {
  return Math.min(window.devicePixelRatio || 1, 2);
}

/** A canvas that fills `host` and stays sharp and sized as the host resizes. */
export function createSurface(
  host: HTMLElement,
  onResize?: (
    width: number,
    height: number,
    ctx: CanvasRenderingContext2D,
  ) => void,
): Surface {
  const canvas = document.createElement("canvas");
  canvas.className = "lab-canvas";
  host.append(canvas);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("2D canvas is not supported");

  const resize = () => {
    const dpr = pixelRatio();
    surface.width = host.clientWidth;
    surface.height = host.clientHeight;
    canvas.width = Math.max(1, Math.round(surface.width * dpr));
    canvas.height = Math.max(1, Math.round(surface.height * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    onResize?.(surface.width, surface.height, ctx);
  };

  const observer =
    typeof ResizeObserver === "undefined"
      ? undefined
      : new ResizeObserver(resize);

  const surface: Surface = {
    canvas,
    ctx,
    width: 0,
    height: 0,
    destroy() {
      observer?.disconnect();
      canvas.remove();
    },
  };

  resize();
  observer?.observe(host);
  return surface;
}
