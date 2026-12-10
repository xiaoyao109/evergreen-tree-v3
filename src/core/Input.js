import * as THREE from 'three';

/**
 * Pointer plumbing only. Hit testing lives in the app so that the same
 * raycast can be reused by tests and by the a11y photo buttons.
 */
export class Input {
  constructor(canvas, handlers = {}) {
    this.canvas = canvas;
    this.handlers = handlers;
    this.pointers = new Map();
    this.dragging = false;
    this.pinchDistance = 0;
    this.pressX = 0;
    this.pressY = 0;
    this.lastX = 0;
    this.lastY = 0;
    this.pointerNorm = new THREE.Vector2();
    this.suppressTap = false;

    this.abort = new AbortController();
    this.bind();
  }

  bind() {
    const signal = this.abort.signal;
    const canvas = this.canvas;

    canvas.addEventListener(
      'pointerdown',
      (event) => {
        if (event.pointerType === 'mouse' && event.button !== 0) return;
        this.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
        this.suppressTap = false;

        if (this.pointers.size === 1) {
          this.dragging = true;
          this.pressX = event.clientX;
          this.pressY = event.clientY;
          this.lastX = event.clientX;
          this.lastY = event.clientY;
          try {
            canvas.setPointerCapture(event.pointerId);
          } catch {
            /* pointer capture is a nicety, not a requirement */
          }
          canvas.classList.add('is-dragging');
          this.handlers.onPointerDown?.();
        } else if (this.pointers.size === 2) {
          this.dragging = false;
          this.suppressTap = true;
          this.pinchDistance = this.distanceBetweenPointers();
        }
      },
      { signal },
    );

    canvas.addEventListener(
      'pointermove',
      (event) => {
        const rect = canvas.getBoundingClientRect();
        this.pointerNorm.set(
          ((event.clientX - rect.left) / rect.width) * 2 - 1,
          ((event.clientY - rect.top) / rect.height) * 2 - 1,
        );
        this.handlers.onPointerMove?.(this.pointerNorm.x, this.pointerNorm.y, event.clientX, event.clientY, event.pointerType);

        if (!this.pointers.has(event.pointerId)) return;
        this.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });

        if (this.pointers.size === 2) {
          const next = this.distanceBetweenPointers();
          if (this.pinchDistance > 0) {
            this.handlers.onZoom?.(this.pinchDistance - next);
          }
          this.pinchDistance = next;
          return;
        }

        if (!this.dragging) return;
        const dx = event.clientX - this.lastX;
        const dy = event.clientY - this.lastY;
        this.lastX = event.clientX;
        this.lastY = event.clientY;

        const moved = Math.hypot(event.clientX - this.pressX, event.clientY - this.pressY);
        if (moved > 7) this.suppressTap = true;
        if (moved > 2) this.handlers.onDrag?.(dx, dy);
      },
      { signal },
    );

    const endHandler = (event) => {
      const had = this.pointers.has(event.pointerId);
      this.pointers.delete(event.pointerId);
      try {
        canvas.releasePointerCapture(event.pointerId);
      } catch {
        /* noop */
      }

      if (this.pointers.size === 0) {
        canvas.classList.remove('is-dragging');
        const wasDragging = this.dragging;
        this.dragging = false;
        if (had && !this.suppressTap && wasDragging) {
          this.handlers.onTap?.(event.clientX, event.clientY);
        }
        this.handlers.onPointerUp?.();
      } else if (this.pointers.size === 1) {
        const only = this.pointers.values().next().value;
        this.lastX = only.x;
        this.lastY = only.y;
        this.pressX = only.x;
        this.pressY = only.y;
        this.dragging = true;
      }
      this.pinchDistance = 0;
    };

    canvas.addEventListener('pointerup', endHandler, { signal });
    canvas.addEventListener('pointercancel', endHandler, { signal });

    canvas.addEventListener(
      'pointerleave',
      () => {
        this.handlers.onPointerLeave?.();
      },
      { signal },
    );

    canvas.addEventListener(
      'wheel',
      (event) => {
        event.preventDefault();
        this.handlers.onZoom?.(event.deltaY * 0.9);
      },
      { passive: false, signal },
    );

    canvas.addEventListener(
      'contextmenu',
      (event) => event.preventDefault(),
      { signal },
    );
  }

  distanceBetweenPointers() {
    const points = Array.from(this.pointers.values());
    if (points.length < 2) return 0;
    return Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y);
  }

  destroy() {
    this.abort.abort();
    this.canvas.classList.remove('is-dragging');
    this.pointers.clear();
  }
}
