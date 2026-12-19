import { routesFrom } from '../generator/paths.ts'
import type { Adventure, Game } from './types.ts'

function progress(adventure: Adventure, game: Game) {
  const story = adventure.expedition?.story
  if (!story) return null
  const resolved = new Set(game.resolved)
  const chapters = story.chapters.map(({ id, title, objective, recap, room }) => {
    const location = game.rooms.find(room => room.chapter === id)
    const choiceId = game.world?.storyChoices?.[id]
    return { id, title, objective, recap, roomId: location?.id, complete: !!location && resolved.has(location.id),
      choice: room.event?.find(choice => choice.id === choiceId) }
  })
  return { story, chapters, next: chapters.find(chapter => !chapter.complete) }
}

export function pendingChapter(adventure: Adventure, game: Game) {
  const story = adventure.expedition?.story
  return story?.chapters.some(chapter => !game.rooms.some(room => room.chapter === chapter.id && game.resolved.includes(room.id))) ?? false
}

export function storyFinaleEffects(adventure: Adventure, game: Game) {
  return adventure.expedition?.story?.chapters.reduce((total, chapter) => {
    const used = game.world?.storyChoices?.[chapter.id]
    const effect = chapter.room.event?.find(choice => choice.id === used)?.finale
    return { bossHp: total.bossHp + (effect?.bossHp ?? 0), startBlock: total.startBlock + (effect?.startBlock ?? 0) }
  }, { bossHp: 0, startBlock: 0 }) ?? { bossHp: 0, startBlock: 0 }
}

export function observeStory(adventure: Adventure, game: Game) {
  const state = progress(adventure, game)
  if (!state) return null
  const { story, chapters, next } = state
  const boss = game.rooms.find(room => room.kind === 'boss')!
  const origin = next?.roomId ?? boss.id
  const trail = routesFrom(game.rooms, game.roomId).get(origin)?.[1]?.id
  const consequences = game.phase === 'victory' ? [
    ...(adventure.expedition?.quests ?? []).map(quest => game.world?.quests[quest.id]?.status === 'complete' ? quest.finale?.epilogue : quest.missed),
    ...game.rooms.flatMap(room => {
      const effect = room.objective?.finale
      return effect ? [game.objectives?.[room.id] === 'success' ? effect.success : effect.failure] : []
    }),
  ] : []
  return {
    intro: story.intro, briefing: story.briefing,
    next: next && { id: next.id, title: next.title, objective: next.objective,
      roomId: next.roomId && game.visited.includes(next.roomId) ? next.roomId : undefined },
    trail,
    completed: chapters.filter(chapter => chapter.complete).map(({ id, title, recap, roomId, choice }) =>
      ({ id, title, recap, roomId, choice: choice && { label: choice.label } })),
    total: chapters.length,
    ending: game.phase === 'victory'
      ? [story.epilogue, ...chapters.map(chapter => chapter.choice?.finale?.epilogue), ...consequences].filter(Boolean).join(' ') : undefined,
  }
}
