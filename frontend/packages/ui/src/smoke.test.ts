import { describe, it, expect } from 'vitest'
import { version } from './index'
describe('ui', () => { it('exports a version', () => { expect(version).toBe('0.0.0') }) })
