import { Craft, altitudeOf } from "../sim/craft";
import { latLonOf } from "../sim/math";
import { elements, predictPath } from "../sim/orbit";

export class OrbitMap {
  readonly el: HTMLCanvasElement;
  private wrap: HTMLElement;
  private ctx: CanvasRenderingContext2D;
  private earth?: HTMLImageElement;
  private open = false;

  constructor(canvas: HTMLCanvasElement, wrap?: HTMLElement) {
    this.el = canvas;
    this.wrap = wrap ?? canvas;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("No 2D context");
    this.ctx = ctx;
    const img = new Image();
    img.src = "/textures/earth.jpg";
    img.onload = () => {
      this.earth = img;
    };
  }

  toggle(): boolean {
    this.open = !this.open;
    this.wrap.classList.toggle("hidden", !this.open);
    return this.open;
  }

  setOpen(v: boolean): void {
    this.open = v;
    this.wrap.classList.toggle("hidden", !this.open);
  }

  isOpen(): boolean {
    return this.open;
  }

  draw(craft: Craft | null, launched: boolean): void {
    if (!this.open || !craft) return;
    const w = this.el.width;
    const h = this.el.height;
    const ctx = this.ctx;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = "#020408";
    ctx.fillRect(0, 0, w, h);

    const cx = w * 0.5;
    const cy = h * 0.52;
    const diskR = Math.min(w, h) * 0.38;

    if (this.earth?.complete) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, diskR, 0, Math.PI * 2);
      ctx.clip();
      ctx.drawImage(this.earth, cx - diskR, cy - diskR, diskR * 2, diskR * 2);
      ctx.restore();
    } else {
      ctx.fillStyle = "#1a4e84";
      ctx.beginPath();
      ctx.arc(cx, cy, diskR, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.strokeStyle = "rgba(255,255,255,0.25)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, diskR, 0, Math.PI * 2);
    ctx.stroke();

    const ll = latLonOf(craft.pos);
    const u = ll.lon / (Math.PI * 2) + 0.5;
    const v = 0.5 - ll.lat / Math.PI;
    const px = cx + (u - 0.5) * diskR * 2;
    const py = cy + (v - 0.5) * diskR * 2;

    if (launched) {
      const pts = altitudeOf(craft) > 90_000 ? predictPath(craft.pos, craft.vel, 400, 3) : predictPath(craft.pos, craft.vel, 160, 2);
      ctx.strokeStyle = "rgba(255, 178, 122, 0.9)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i];
        const pll = latLonOf(p);
        const pu = pll.lon / (Math.PI * 2) + 0.5;
        const pv = 0.5 - pll.lat / Math.PI;
        const x = cx + (pu - 0.5) * diskR * 2;
        const y = cy + (pv - 0.5) * diskR * 2;
        const dx = x - cx;
        const dy = y - cy;
        if (dx * dx + dy * dy > diskR * diskR) continue;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();

    }

    ctx.fillStyle = "#fff";
    ctx.beginPath();
    ctx.arc(px, py, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(231,225,214,0.85)";
    ctx.font = "600 13px Barlow, sans-serif";
    ctx.fillText("Craft", px + 8, py - 6);

    const alt = altitudeOf(craft);
    ctx.fillStyle = "rgba(143,136,126,0.95)";
    ctx.font = "500 12px Barlow, sans-serif";
    ctx.fillText(`Alt ${(alt / 1000).toFixed(1)} km`, 12, h - 28);
    const el = elements(craft.pos, craft.vel);
    ctx.fillText(`Apo ${(el.apoAlt / 1000).toFixed(0)} km · Peri ${el.periAlt < 0 ? "—" : `${(el.periAlt / 1000).toFixed(0)} km`}`, 12, h - 12);
  }

}