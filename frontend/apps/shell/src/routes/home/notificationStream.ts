import { useEffect, useRef, useState } from 'react'
import { getAccessToken } from '@easybiz/api-client'

const RECONNECT_MS = 5000

/** Split an event-stream buffer on blank lines; return complete `data:`-bearing event blocks and
 *  the trailing partial. Keep-alive comment blocks (`: ping`) are dropped. */
export function splitEvents(buffer: string): { events: string[]; rest: string } {
  const blocks = buffer.split('\n\n')
  const rest = blocks.pop() ?? ''
  const events = blocks.filter((b) => b.split('\n').some((line) => line.startsWith('data:')))
  return { events, rest }
}

/**
 * Subscribe to the SSE notification stream with the bearer token over `fetch` (EventSource can't
 * send headers). Calls `onEvent` per data event; `connected` drives the caller's polling fallback.
 * On error/end it reconnects after a delay — polling covers the gap. WSGI holds one thread per
 * open stream (fine for dev/modest scale; production real-time wants ASGI).
 */
export function useNotificationStream(onEvent: () => void): { connected: boolean } {
  const [connected, setConnected] = useState(false)
  const onEventRef = useRef(onEvent)
  onEventRef.current = onEvent

  useEffect(() => {
    let cancelled = false
    let controller: AbortController | null = null
    let retry: ReturnType<typeof setTimeout> | null = null

    async function run() {
      controller = new AbortController()
      try {
        const res = await fetch('/api/core/notifications/stream', {
          headers: { Authorization: `Bearer ${getAccessToken() ?? ''}` },
          signal: controller.signal,
        })
        if (cancelled) return
        if (!res.ok || !res.body) throw new Error(`stream ${res.status}`)
        setConnected(true)
        const reader = res.body.getReader()
        const decoder = new TextDecoder()
        let buffer = ''
        while (!cancelled) {
          const { done, value } = await reader.read()
          if (done) break
          buffer += decoder.decode(value, { stream: true })
          const { events, rest } = splitEvents(buffer)
          buffer = rest
          for (let i = 0; i < events.length; i++) onEventRef.current()
        }
      } catch {
        // swallow — the finally block reconnects and polling covers the interval
      } finally {
        if (!cancelled) {
          setConnected(false)
          retry = setTimeout(run, RECONNECT_MS)
        }
      }
    }

    run()
    return () => {
      cancelled = true
      controller?.abort()
      if (retry) clearTimeout(retry)
    }
  }, [])

  return { connected }
}
