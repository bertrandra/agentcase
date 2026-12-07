/**
 * jsdom has no layout: `getScreenCTM` and `DOMPoint` are missing, so the canvas's pointer gestures that map the screen to the drawing (the long press,
 * the box selection) do nothing. This gives them the identity transform: screen pixels are drawing units. Returns the function that undoes it.
 */
export function identityGeometry(): () => void {
  const ctm = { inverse: () => ctm };
  const hadCtm = Object.getOwnPropertyDescriptor(SVGElement.prototype, 'getScreenCTM');
  const hadPoint = Object.getOwnPropertyDescriptor(globalThis, 'DOMPoint');
  class Point {
    constructor(public x = 0, public y = 0) {}
    matrixTransform(): Point { return new Point(this.x, this.y); }
  }
  Object.defineProperty(SVGElement.prototype, 'getScreenCTM', { value: () => ctm, configurable: true, writable: true });
  Object.defineProperty(globalThis, 'DOMPoint', { value: Point, configurable: true, writable: true });
  return () => {
    if (hadCtm) Object.defineProperty(SVGElement.prototype, 'getScreenCTM', hadCtm);
    else delete (SVGElement.prototype as { getScreenCTM?: unknown }).getScreenCTM;
    if (hadPoint) Object.defineProperty(globalThis, 'DOMPoint', hadPoint); else delete (globalThis as { DOMPoint?: unknown }).DOMPoint;
  };
}
