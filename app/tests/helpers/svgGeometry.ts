import { act, fireEvent } from '@testing-library/react';
import { afterEach, beforeEach } from 'vitest';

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

/** `identityGeometry` around each test of the describe block that calls it. */
export function useIdentityGeometry(): void {
  let undo: () => void;
  beforeEach(() => { undo = identityGeometry(); });
  afterEach(() => { undo(); });
}
type At = { x: number; y: number };
/** A mouse drag: pressed on `down`, moved over `svg` (it bubbles to the canvas and to the window, as a real pointer does), released on `up`. */
export function mouseDrag({ down, svg, up }: { down: Element; svg: Element; up: Element | Window }, from: At, to: At): void {
  const mouse = (at: At) => ({ pointerId: 1, pointerType: 'mouse', clientX: at.x, clientY: at.y });
  act(() => { fireEvent.pointerDown(down, { ...mouse(from), button: 0, buttons: 1 }); });
  act(() => { fireEvent.pointerMove(svg, { ...mouse(to), buttons: 1 }); });
  act(() => { fireEvent.pointerUp(up, mouse(to)); });
}
