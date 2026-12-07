// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, appStore, button, canvasTestSetup, doc, fireEvent, more, Process, readProcess, render } from '../../helpers/processCanvas';
import { identityGeometry } from '../../helpers/svgGeometry';

/**
 * 🧩 Process diagram canvas, the selection (owner's requests 2026-11-05): Select several (taps, no Ctrl), a box drag on the background, the menu
 * acting on the selection (sub-process, scope), how many activities each action acts on. The other canvas edits: process-canvas-edit.test.tsx.
 */
canvasTestSetup();

describe('Process diagram canvas selection', { timeout: 90_000 }, () => {
  it('☑ Select several (a touch screen): taps add activities; any picked one\'s menu groups them; then others join that sub-process', () => {
    render(<Process />);
    const subOf = (id: string) => readProcess(doc()).activities.find((a) => a.id === id)!.sub;
    act(() => { fireEvent.click(button('☑ Select several')); });
    expect(button('☑ Select several').getAttribute('aria-pressed')).toBe('true');
    for (const id of ['A001', 'A002']) act(() => { fireEvent.click(more(id).parentElement!); });   // plain taps, no Ctrl
    expect(button('Clear selection (2)')).toBeDefined();
    act(() => { fireEvent.click(more('A002')); });   // the menu of either picked activity
    act(() => { fireEvent.click(button('📦 Create a sub-process (2 activities)')); });
    expect([subOf('A001'), subOf('A002')]).toEqual(['Sub_1', 'Sub_1']);
    const n = appStore().getState().history.undo.length;
    act(() => { fireEvent.click(button('Clear selection (2)')); });
    for (const id of ['A003', 'A001', 'A004']) act(() => { fireEvent.click(more(id).parentElement!); });
    act(() => { fireEvent.click(more('A004')); });
    act(() => { fireEvent.click(button('📦 Add to Sub_1 (2 activities)')); });
    expect([subOf('A003'), subOf('A004')]).toEqual(['Sub_1', 'Sub_1']);
    expect(appStore().getState().history.undo.length).toBe(n + 1);
    expect(readProcess(doc()).flows.filter((f) => f.container === 'L0' && !f.rework).some((f) => ['A003', 'A004'].includes(f.source))).toBe(false);
  });
  it('the menu toggles the scope of the activity or of the selection, one step each', () => {
    render(<Process />);
    const inScope = (id: string) => readProcess(doc()).activities.find((a) => a.id === id)!.inScope !== false, was = inScope('A002');
    const n = appStore().getState().history.undo.length;
    act(() => { fireEvent.click(more('A002')); });
    act(() => { fireEvent.click(button(was ? '⊘ Set out of scope (1 activity)' : '✅ Set in scope (1 activity)')); });
    expect(inScope('A002')).toBe(!was);
    expect(appStore().getState().history.undo.length).toBe(n + 1);
    act(() => { fireEvent.click(button('☑ Select several')); });
    for (const id of ['A001', 'A002']) act(() => { fireEvent.click(more(id).parentElement!); });
    act(() => { fireEvent.click(more('A001')); });
    const label = [...document.querySelectorAll('[role=menuitem]')].map((b) => b.textContent!).find((t) => /scope \(2 activities\)/.test(t))!;
    act(() => { fireEvent.click(button(label)); });
    const on = label.startsWith('✅');
    expect([inScope('A001'), inScope('A002')]).toEqual([on, on]);
  });
  it('every selection action says how many activities it acts on, one included', () => {
    render(<Process />);
    act(() => { fireEvent.click(more('A001')); });
    const items = [...document.querySelectorAll('[role=menuitem]')].map((b) => b.textContent!);
    expect(items).toContain('📦 Create a sub-process (1 activity)');
    expect(items.some((t) => /scope \(1 activity\)$/.test(t))).toBe(true);
  });
});

describe('Process diagram canvas box selection', { timeout: 90_000 }, () => {
  let undo: () => void;
  beforeEach(() => { undo = identityGeometry(); });
  afterEach(() => undo());
  const frame = () => document.querySelector('.ac-proc-diagram')!;
  const svgEl = () => frame().querySelector<SVGSVGElement>('.ac-proc-canvas svg')!;
  const viewBox = () => svgEl().getAttribute('viewBox');
  /** Each drawn activity with its centre, as the browser draws it. */
  const shapes = () => [...svgEl().querySelectorAll<SVGGElement>('g.ac-bpmn-activity')].map((g) => {
    const r = g.querySelector('rect')!, x = +r.getAttribute('x')!, y = +r.getAttribute('y')!;
    const id = g.querySelector('.ac-bpmn-more title')?.textContent?.replace(/^Actions on (\S+?):.*/, '$1') ?? '';
    return { g, id, cx: x + +r.getAttribute('width')! / 2, cy: y + +r.getAttribute('height')! / 2 };
  });
  const drag = (from: { x: number; y: number }, to: { x: number; y: number }) => {
    act(() => { fireEvent.pointerDown(svgEl(), { pointerId: 1, pointerType: 'mouse', button: 0, buttons: 1, clientX: from.x, clientY: from.y }); });
    // on the SVG: it bubbles to the canvas (the pan) and to the window (the box), as a real pointer does
    act(() => { fireEvent.pointerMove(svgEl(), { pointerId: 1, pointerType: 'mouse', buttons: 1, clientX: to.x, clientY: to.y }); });
    act(() => { fireEvent.pointerUp(svgEl(), { pointerId: 1, pointerType: 'mouse', clientX: to.x, clientY: to.y }); });
  };

  it('with Select several, a drag on the background picks the activities whose centre the box holds, and does not pan', () => {
    render(<Process />);
    act(() => { fireEvent.click(button('☑ Select several')); });
    const first = shapes().find((s) => s.id === 'A002')!, before = viewBox();
    // a box around A002's centre, 40 px each side
    drag({ x: first.cx - 40, y: first.cy - 40 }, { x: first.cx + 40, y: first.cy + 40 });
    const all = shapes(), inside = all.filter((s) => Math.abs(s.cx - first.cx) <= 40 && Math.abs(s.cy - first.cy) <= 40);
    const outside = all.filter((s) => !inside.some((i) => i.id === s.id));
    expect(inside.length).toBeGreaterThan(0);
    expect(outside.length).toBeGreaterThan(0);
    expect(inside.every((s) => s.g.classList.contains('is-picked') || s.g.classList.contains('is-selected'))).toBe(true);
    const picked = (s: { g: Element }) => s.g.classList.contains('is-picked') || s.g.classList.contains('is-selected');
    expect(outside.filter(picked).map((s) => [s.id, s.g.getAttribute('class')])).toEqual([]);
    expect(viewBox()).toBe(before);
  });

  it('without Select several the same drag pans the canvas and picks nothing', () => {
    render(<Process />);
    const first = shapes().find((s) => s.id === 'A002')!, before = viewBox();
    drag({ x: first.cx - 40, y: first.cy - 40 }, { x: first.cx + 40, y: first.cy + 40 });
    expect(viewBox()).not.toBe(before);
    expect(frame().querySelector('.ac-proc-live')!.textContent).toBe('No activity selected');
  });
});
