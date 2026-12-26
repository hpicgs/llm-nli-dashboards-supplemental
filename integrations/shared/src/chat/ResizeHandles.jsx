import { useRef } from 'react';

// The panel stays anchored to the bottom right. CSS constrains its dimensions
// even when the viewport changes between pointer events.
export default function ResizeHandles({ panel }) {
  const drag = useRef(null);

  function start(event) {
    if (!event.isPrimary || event.button !== 0) return;
    const { width, height } = panel.current.getBoundingClientRect();
    const { currentTarget, pointerId, clientX, clientY } = event;
    currentTarget.setPointerCapture(pointerId);
    drag.current = { pointerId, width, height, clientX, clientY };
  }

  function move(event) {
    const from = drag.current;
    if (from?.pointerId !== event.pointerId) return;
    const edge = event.currentTarget.dataset.edge;
    const { style } = panel.current;
    if (edge !== 'top') style.width = Math.max(0, from.width + from.clientX - event.clientX) + 'px';
    if (edge !== 'left') style.height = Math.max(0, from.height + from.clientY - event.clientY) + 'px';
  }

  function reset() {
    panel.current.style.width = '';
    panel.current.style.height = '';
  }

  function onKeyDown(event) {
    const { offsetWidth, offsetHeight, style } = panel.current;
    const step = event.shiftKey ? 64 : 16;
    switch (event.key) {
      case 'ArrowLeft': style.width = offsetWidth + step + 'px'; break;
      case 'ArrowRight': style.width = offsetWidth - step + 'px'; break;
      case 'ArrowUp': style.height = offsetHeight + step + 'px'; break;
      case 'ArrowDown': style.height = offsetHeight - step + 'px'; break;
      case 'Enter': case ' ': reset(); break;
      default: return;
    }
    event.preventDefault();
  }

  const handlers = {
    onPointerDown: start, onPointerMove: move, onDoubleClick: reset,
    onLostPointerCapture: () => { drag.current = null; },
  };
  const label = 'Chatgröße ändern (ziehen oder Pfeiltasten, Doppelklick oder Eingabe zum Zurücksetzen)';
  return <>
    <span className="vc-resize" data-edge="left" {...handlers} />
    <span className="vc-resize" data-edge="top" {...handlers} />
    <button type="button" className="vc-resize" data-edge="corner" {...handlers}
      title={label} aria-label={label} onKeyDown={onKeyDown}>
      <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
        <path d="M3 9 9 3M3 14 14 3" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      </svg>
    </button>
  </>;
}
