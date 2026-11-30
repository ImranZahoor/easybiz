/**
 * jsdom polyfills Radix primitives (Select/Dialog/Popover/Tooltip) expect but jsdom doesn't
 * implement: pointer capture and scrollIntoView. Without these, interacting with Radix's
 * Popper-positioned content in tests throws. ResizeObserver is similarly absent.
 *
 * Mirrors packages/ui/src/test-setup.ts — duplicated rather than imported across the package
 * boundary (that file isn't part of @easybiz/ui's public API).
 */
if (!Element.prototype.hasPointerCapture) {
  Element.prototype.hasPointerCapture = () => false
}
if (!Element.prototype.setPointerCapture) {
  Element.prototype.setPointerCapture = () => {}
}
if (!Element.prototype.releasePointerCapture) {
  Element.prototype.releasePointerCapture = () => {}
}
if (!Element.prototype.scrollIntoView) {
  Element.prototype.scrollIntoView = () => {}
}
if (typeof window !== 'undefined' && !window.ResizeObserver) {
  window.ResizeObserver = class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
}
