// @vitest-environment jsdom
import '../../helpers/pointerShim';   // jsdom has no PointerEvent
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, canvasTestSetup, fireEvent, more, Process, render } from '../../helpers/processCanvas';
import { identityGeometry } from '../../helpers/svgGeometry';

/**
 * 🧩 Process canvas on a touch screen (AGE-130, criteria C2): a finger on an activity that is not selected pans the canvas, two fingers pinch
 * (zoom at their midpoint), a finger on a selected activity drags it, and a press held on an activity (500 ms) opens its menu.
 */
canvasTestSetup();

const frame = () => document.querySelector('.ac-proc-diagram')!;
const canvas = () => frame().querySelector<HTMLElement>('.ac-proc-canvas')!;
/** The view box of the canvas's SVG, as [x, y, w, h]. */
const viewBox = (): number[] => frame().querySelector('.ac-proc-canvas svg')!.getAttribute('viewBox')!.split(' ').map(Number);
/** The group of an activity (its box, and the ⋯ button inside it). */
const activity = (id: string): Element => more(id).parentElement!;

describe('Process canvas touch gestures', { timeout: 90_000 }, () => {
  it('a finger on an activity that is not selected pans the canvas', () => {
    render(<Process />);
    expect(activity('A002').querySelector('rect')).not.toBeNull();   // the finger lands on the activity's box
    expect(frame().querySelector('.ac-proc-live')!.textContent).toBe('No activity selected');
    const x0 = viewBox()[0]!;
    act(() => { fireEvent.pointerDown(activity('A002'), { pointerId: 1, pointerType: 'touch', button: 0, buttons: 1, clientX: 100, clientY: 100 }); });
    act(() => { fireEvent.pointerMove(canvas(), { pointerId: 1, pointerType: 'touch', buttons: 1, clientX: 160, clientY: 100 }); });
    act(() => { fireEvent.pointerUp(canvas(), { pointerId: 1, pointerType: 'touch', clientX: 160, clientY: 100 }); });
    // the finger moved right: the drawing follows it, so the visible window moves left
    expect(viewBox()[0]!).toBeLessThan(x0);
  });

  it('two fingers pinch to zoom at their midpoint, and back to the first zoom when they come back together', () => {
    render(<Process />);
    const w0 = viewBox()[2]!;
    act(() => {
      fireEvent.pointerDown(canvas(), { pointerId: 1, pointerType: 'touch', buttons: 1, clientX: 300, clientY: 200 });
      fireEvent.pointerDown(canvas(), { pointerId: 2, pointerType: 'touch', buttons: 1, clientX: 400, clientY: 200 });
    });
    // the fingers go from 100 px apart to 200 px apart: the zoom doubles, so the visible width halves
    act(() => { fireEvent.pointerMove(canvas(), { pointerId: 2, pointerType: 'touch', buttons: 1, clientX: 500, clientY: 200 }); });
    expect(viewBox()[2]!).toBeCloseTo(w0 / 2, 6);
    // back to 100 px apart: the pinch is measured from the gesture's start, so the zoom returns to where it was
    act(() => { fireEvent.pointerMove(canvas(), { pointerId: 2, pointerType: 'touch', buttons: 1, clientX: 400, clientY: 200 }); });
    expect(viewBox()[2]!).toBeCloseTo(w0, 6);
    act(() => {
      fireEvent.pointerUp(canvas(), { pointerId: 1, pointerType: 'touch', clientX: 300, clientY: 200 });
      fireEvent.pointerUp(canvas(), { pointerId: 2, pointerType: 'touch', clientX: 400, clientY: 200 });
    });
  });
});

describe('Process canvas drag of a selected activity (touch)', { timeout: 90_000 }, () => {
  let undo: () => void;
  beforeEach(() => { undo = identityGeometry(); });
  afterEach(() => { undo(); });
  it('a finger on a selected activity drags it (a ghost follows), the canvas stays put', () => {
    const finger = (x: number) => ({ pointerId: 1, pointerType: 'touch', button: 0, buttons: 1, clientX: x, clientY: 200 });
    const ghost = () => document.querySelector('.ac-bpmn-ghost');
    render(<Process />);
    act(() => { fireEvent.click(activity('A002')); });
    expect(frame().querySelector('.ac-proc-live')!.textContent).toMatch(/^Selected: A002 /);
    const x0 = viewBox()[0]!;
    act(() => { fireEvent.pointerDown(activity('A002'), finger(300)); });
    act(() => { fireEvent.pointerMove(canvas(), finger(400)); });
    expect(ghost()).not.toBeNull();
    expect(viewBox()[0]!).toBe(x0);
    act(() => { fireEvent.pointerCancel(window, finger(400)); });
    expect(ghost()).toBeNull();
  });
});

describe('Process canvas long press (touch)', { timeout: 90_000 }, () => {
  let undo: () => void;
  beforeEach(() => { vi.useFakeTimers(); undo = identityGeometry(); });
  afterEach(() => { undo(); vi.useRealTimers(); });
  it('a press held on an activity for 500 ms opens its menu, and not before', () => {
    render(<Process />);
    act(() => { fireEvent.pointerDown(activity('A002'), { pointerId: 1, pointerType: 'touch', button: 0, buttons: 1, clientX: 450, clientY: 1600 }); });
    act(() => { vi.advanceTimersByTime(499); });
    expect(document.querySelector('[role=menu]')).toBeNull();
    act(() => { vi.advanceTimersByTime(1); });
    expect(document.querySelector('[role=menu]')).not.toBeNull();
  });

  it('a tap shorter than 500 ms does not open the menu', () => {
    render(<Process />);
    act(() => { fireEvent.pointerDown(activity('A002'), { pointerId: 1, pointerType: 'touch', button: 0, buttons: 1, clientX: 450, clientY: 1600 }); });
    act(() => { vi.advanceTimersByTime(499); });
    act(() => { fireEvent.pointerUp(window, { pointerId: 1, pointerType: 'touch', clientX: 450, clientY: 1600 }); });
    act(() => { vi.advanceTimersByTime(1000); });
    expect(document.querySelector('[role=menu]')).toBeNull();
  });
});
