// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, appStore, button, canvasTestSetup, doc, fireEvent, more, Process, readProcess, render } from '../../helpers/processCanvas';
import { identityGeometry } from '../../helpers/svgGeometry';

/**
 * 🧩 Process diagram canvas drag (AGE-130, criteria C1 and C3): a drop onto a sub-process box joins it, a drag out of one leaves it, a
 * selection dragged together moves every picked activity. The geometry is the identity (svgGeometry.ts); the drag across lanes needs a real
 * layout (tools/e2e-bpmn-editor.mjs).
 */
canvasTestSetup();

describe('Process diagram canvas drag: sub-processes and selections', { timeout: 90_000 }, () => {
  let undo: () => void;
  beforeEach(() => { undo = identityGeometry(); });
  afterEach(() => undo());
  const svgEl = () => document.querySelector<SVGSVGElement>('.ac-proc-canvas svg')!;
  const box = (el: Element) => {
    const r = el.querySelector('rect')!;
    return { x: +r.getAttribute('x')! + +r.getAttribute('width')! / 2, y: +r.getAttribute('y')! + +r.getAttribute('height')! / 2 };
  };
  /** Drag the activity from its centre so that the ghost lands on `to`; the pointer is released there. */
  const dragTo = (id: string, to: { x: number; y: number }) => {
    const g = more(id).parentElement!, from = box(g);
    act(() => { fireEvent.pointerDown(g, { pointerId: 1, pointerType: 'mouse', button: 0, buttons: 1, clientX: from.x, clientY: from.y }); });
    act(() => { fireEvent.pointerMove(svgEl(), { pointerId: 1, pointerType: 'mouse', buttons: 1, clientX: to.x, clientY: to.y }); });
    act(() => { fireEvent.pointerUp(window, { pointerId: 1, pointerType: 'mouse', clientX: to.x, clientY: to.y }); });
  };
  const subOf = (id: string) => readProcess(doc()).activities.find((a) => a.id === id)!.sub;

  it('an activity dropped on a sub-process box joins it, one undo step', () => {
    render(<Process />);
    act(() => { fireEvent.click(more('A002')); });
    act(() => { fireEvent.click(button('📦 Create a sub-process (1 activity)')); });
    const n = appStore().getState().history.undo.length;
    dragTo('A003', box(svgEl().querySelector('.ac-bpmn-sub')!));
    expect(subOf('A003')).toBe('Sub_1');
    expect(appStore().getState().history.undo.length).toBe(n + 1);
  });

  it('an activity dragged out of its sub-process onto a phase lane leaves it', () => {
    render(<Process />);
    act(() => { fireEvent.click(more('A002')); });
    act(() => { fireEvent.click(button('📦 Create a sub-process (1 activity)')); });
    expect(subOf('A002')).toBe('Sub_1');
    dragTo('A002', box(more('A004').parentElement!));
    expect(subOf('A002')).toBeUndefined();
  });
  it('a selection dragged together moves every picked activity to the phase it is dropped in, one undo step', () => {
    render(<Process />);
    act(() => { fireEvent.click(button('☑ Select several')); });
    for (const id of ['A002', 'A003']) act(() => { fireEvent.click(more(id).parentElement!); });
    const target = readProcess(doc()).activities.find((a) => a.phase !== 'L0' && !a.regulatory)!;
    const n = appStore().getState().history.undo.length;
    dragTo('A003', box(more(target.id).parentElement!));
    expect(['A002', 'A003'].map((id) => readProcess(doc()).activities.find((a) => a.id === id)!.phase)).toEqual([target.phase, target.phase]);
    expect(appStore().getState().history.undo.length).toBe(n + 1);
  });
  it('an activity dropped away from any sub-process stays out of it', () => {
    render(<Process />);
    act(() => { fireEvent.click(more('A002')); });
    act(() => { fireEvent.click(button('📦 Create a sub-process (1 activity)')); });
    dragTo('A003', { x: 0, y: 0 });
    expect(subOf('A003')).toBeUndefined();
  });
});
