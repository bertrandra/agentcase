// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { downloadBlob, downloadText } from '@/ui/sections/refshare/download';
import { exportDiagram } from '@/ui/sections/scope/process/exportDiagram';

vi.mock('@/ui/sections/refshare/download', () => ({ downloadText: vi.fn(), downloadBlob: vi.fn() }));

/**
 * 🧩 Process diagram image export (AGE-130, criterion C4): the PNG is drawn through a canvas at twice the drawing's size and downloaded; the SVG
 * is downloaded as text. jsdom has no canvas and no image decoding, so both are stubbed: the test checks what is drawn and handed to the browser,
 * not the pixels.
 */
const ns = 'http://www.w3.org/2000/svg';
const box = { x: 10, y: 20, w: 300, h: 200 };
const svgEl = (): SVGSVGElement => {
  const svg = document.createElementNS(ns, 'svg') as SVGSVGElement;
  svg.appendChild(document.createElementNS(ns, 'rect'));
  document.body.appendChild(svg);
  return svg;
};

let imageSrc = '';
const ctx = { fillStyle: '', fillRect: vi.fn(), drawImage: vi.fn(), canvas: null as HTMLCanvasElement | null };

class ImageStub {
  onload: (() => void) | null = null;
  set src(v: string) { imageSrc = v; this.onload?.(); }
}

function stubCanvas(): void {
  vi.stubGlobal('Image', ImageStub);
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
    ctx.canvas = this;
    return ctx as unknown as CanvasRenderingContext2D;
  });
  Object.defineProperty(HTMLCanvasElement.prototype, 'toBlob', {
    configurable: true,
    value: (cb: BlobCallback) => cb(new Blob(['png'], { type: 'image/png' })),
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.mocked(downloadBlob).mockClear();
  vi.mocked(downloadText).mockClear();
  ctx.fillRect.mockClear();
  ctx.drawImage.mockClear();
  delete (HTMLCanvasElement.prototype as Partial<HTMLCanvasElement>).toBlob;
  document.body.innerHTML = '';
});

describe('Process diagram image export', () => {
  it('PNG: the whole drawing at twice its size, on the canvas background, downloaded as a PNG file', async () => {
    stubCanvas();
    exportDiagram(svgEl(), box, 'Delivery process', 'png');
    await vi.waitFor(() => expect(downloadBlob).toHaveBeenCalledTimes(1));
    expect(downloadBlob).toHaveBeenCalledWith('delivery-process.png', expect.any(Blob));
    expect(ctx.canvas!.width).toBe(600);
    expect(ctx.canvas!.height).toBe(400);
    expect(ctx.fillRect).toHaveBeenCalledWith(0, 0, 600, 400);
    expect(ctx.drawImage.mock.calls[0]!.slice(1)).toEqual([0, 0, 600, 400]);
    const svg = decodeURIComponent(imageSrc.replace('data:image/svg+xml;charset=utf-8,', ''));
    expect(imageSrc.startsWith('data:image/svg+xml;charset=utf-8,')).toBe(true);
    expect(svg).toContain('viewBox="10 20 300 200"');
  });

  it('SVG: the whole drawing as text, downloaded as an SVG file; no canvas is used', () => {
    stubCanvas();
    exportDiagram(svgEl(), box, 'Delivery process', 'svg');
    expect(downloadText).toHaveBeenCalledTimes(1);
    const [file, text, mime] = vi.mocked(downloadText).mock.calls[0]!;
    expect(file).toBe('delivery-process.svg');
    expect(mime).toBe('image/svg+xml');
    expect(text).toContain('viewBox="10 20 300 200"');
    expect(ctx.fillRect).not.toHaveBeenCalled();
  });
});
