import { afterEach, beforeEach, vi } from 'vitest'

/**
 * jsdom has no layout, so the virtualizer measures everything as 0 and (with dynamic row
 * measurement) loops forever. Stubs the getters it reads: clientHeight/clientWidth give the
 * scroll element a deterministic viewport, offsetHeight makes each measured row report the
 * estimate — so measurement converges immediately and the window stays small + fixed.
 * Call once per test file (module scope); installs the spies before each test, restores after.
 */
export function setupVirtualizerStub(height = 400, width = 800, rowHeight = 32) {
  let spies: ReturnType<typeof vi.spyOn>[] = []

  beforeEach(() => {
    spies = [
      vi.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(height),
      vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(width),
      vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(rowHeight),
    ]
  })

  afterEach(() => {
    for (const spy of spies) spy.mockRestore()
  })
}
