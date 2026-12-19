import { frame, inspectDecision, preparePlayback, type OpenPlayback } from './playback-data'

type Message = OpenPlayback | { kind: 'frame' | 'inspect'; step: number }
let playback: Awaited<ReturnType<typeof preparePlayback>> | undefined
self.onmessage = async (event: MessageEvent<Message>) => {
  const request = event.data
  try {
    if (request.kind === 'original' || request.kind === 'reconstruction') {
      playback = await preparePlayback(request)
      const { tape, timeline, title, comparison, witness } = playback
      self.postMessage({ kind: 'loaded', title, timeline, comparison, witness, source: tape.source, start: tape.start.kind,
        adventure: { title: tape.adventure.configuration.title, version: tape.adventure.version },
        seeds: playback.states[0].seeds, frame: frame(playback, 0) })
    } else if (playback && Number.isSafeInteger(request.step) && request.step >= 0 && request.step < playback.views.length) {
      self.postMessage(request.kind === 'frame' ? { kind: 'frame', frame: frame(playback, request.step) }
        : { kind: 'inspection', step: request.step, inspection: inspectDecision(playback, request.step) })
    }
  } catch (error) {
    self.postMessage({ kind: 'error', stage: request.kind, problem: (error as Error).message })
  }
}
