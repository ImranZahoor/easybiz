/**
 * jsdom polyfills Radix primitives (Select/Dialog/Popover/Tooltip) expect but jsdom doesn't
 * implement: pointer capture and scrollIntoView. Without these, interacting with Radix's
 * Popper-positioned content in tests throws. ResizeObserver is similarly absent.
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
