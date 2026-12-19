import { BookOpen, Check, Clock3, Coins, Heart, LockKeyhole, ScrollText, ShoppingBag, Sparkles } from 'lucide-react'
import { useState } from 'react'
import type { GameView } from '../engine/game'
import type { Action, Adventure } from '../engine/types'
import { CardFace, itemStats, slotInfo } from './pieces'
import styles from './game.module.css'

export type ExpeditionView = NonNullable<GameView['expedition']>

export function StoryJournal({ story }: { story: NonNullable<GameView['story']> }) {
  return <section className={styles.storyJournal} aria-label="Historia wyprawy">
    <p>{story.intro}</p>
    {story.completed.map(chapter => <div key={chapter.id} className={styles.expeditionRow}>
      <Check size={15} /><div><strong>{chapter.title}</strong><p>{chapter.recap}</p>
        {chapter.choice && <small>{chapter.choice.label}</small>}
      </div>
    </div>)}
    {story.next ? <div className={styles.storyChapter}>
      <span>Rozdział {story.completed.length + 1} z {story.total}</span>
      <strong>{story.next.title}</strong>
      <p>{story.next.objective}</p>
    </div> : <div className={styles.storyChapter}><strong>Droga do finału</strong><p>{story.briefing}</p></div>}
  </section>
}

export function QuestList({ expedition, detailed = false }: { expedition: ExpeditionView; detailed?: boolean }) {
  const rows = expedition.quests.map(quest => {
    const active = quest.status === 'active'
    const complete = quest.status === 'complete'
    const status = active ? 'W toku' : complete ? 'Ukończono' : 'Termin minął'
    const count = `${quest.progress}/${quest.total}`
    const goal = quest.goal.kind === 'wins' ? 'Wygrane walki' : 'Odkrycie komnaty'
    const remaining = active && quest.remaining !== undefined ? `${quest.clock === 'moves' ? 'Pozostałe ruchy' : 'Pozostałe odkrycia'}: ${quest.remaining}` : ''
    const progress = [
      (detailed || !active) && status,
      active && (detailed ? `${goal} ${count}` : count),
      remaining,
    ].filter(Boolean).join(' · ')
    return <div key={quest.id} className={styles.expeditionRow}>
      {complete ? <Check size={15} /> : quest.limit !== undefined ? <Clock3 size={15} /> : <BookOpen size={15} />}
      <div>
        <strong>{quest.name}</strong>
        {detailed && <p>{quest.description}</p>}
        <small>{progress}</small>
        {quest.status === 'expired' && quest.missed && <p>{quest.missed}</p>}
        {detailed && quest.gold > 0 && (active || complete) && <small className={styles.questReward}>
          {complete ? 'Zdobyto' : 'Nagroda'} {quest.gold} złota
        </small>}
        {active && quest.goal.kind === 'visit' && <small className={styles.questHint}><ScrollText size={12} /> Ślad na mapie</small>}
      </div>
    </div>
  })

  return <div className={styles.expeditionList}>
    {expedition.gate && <div className={styles.expeditionRow}>
      <LockKeyhole size={15} /><div><strong>Finał zamknięty</strong><small>{expedition.gateLabels.join(' · ') || 'Ukończ rozdziały wyprawy'}</small></div>
    </div>}
    {detailed ? <section className={styles.questJournal} aria-labelledby="accepted-quests">
      <h3 id="accepted-quests">Przyjęte misje</h3>
      {rows.length ? rows : <p>Nie przyjęto jeszcze żadnej misji.</p>}
    </section> : rows}
  </div>
}

export function WorldEffects({ expedition }: { expedition: ExpeditionView }) {
  if (!expedition.modifiers.length) return null
  return <section className={styles.quest}><h3>Modyfikatory świata</h3>
    <div className={styles.expeditionList}>
      {expedition.modifiers.map(effect => <div className={styles.expeditionRow} key={effect.id}>
        <Sparkles size={15} /><div><strong>{effect.name}</strong>
          <small>{effect.detail} · Pozostałe nowe komnaty: {effect.remaining}</small></div>
      </div>)}
    </div>
  </section>
}

export function InteractionOptions({ expedition, room, fullHealth, send, close, result }: {
  expedition: ExpeditionView; room: GameView['room']; fullHealth: boolean; send: (action: Action) => void; close: () => void; result?: string
}) {
  const [chose, setChose] = useState(false)
  function choose(action: Action) {
    send(action)
    if (room.preview && (action.type === 'event' || action.type === 'trap')) setChose(true)
    else close()
  }
  if (chose) return <div className={styles.interactionOptions}>
    <p role="status">{result}</p>
    <button className={styles.primary} onClick={close}>Wróć na mapę</button>
  </div>
  if (room.kind === 'npc' && expedition.npc) {
    const { npc } = expedition
    return <div className={styles.interactionOptions}>
      {npc.quest && <div className={styles.dialogQuest}>
        <h3>{npc.quest.name}</h3>
        <p>{npc.quest.description}</p>
        <small>+{npc.quest.gold} złota{npc.quest.limit ? ` · Limit ${npc.quest.clock === 'moves' ? 'ruchów' : 'odkryć'}: ${npc.quest.limit}` : ''}</small>
        {!npc.status
          ? <button className={styles.primary} onClick={() => choose({ type: 'acceptQuest' })}><ScrollText size={15} /> Przyjmij misję</button>
          : <p>{npc.status === 'complete' ? 'Misja ukończona' : npc.status === 'expired' ? 'Termin minął' : 'Misja w toku'}</p>}
      </div>}
      {npc.heal && <button className={styles.starter} disabled={fullHealth} onClick={() => choose({ type: 'npcHeal' })}>
        <Heart size={16} /><span><b>Przyjmij pomoc</b><small>+{npc.heal} PŻ</small></span>
      </button>}
    </div>
  }
  if (room.kind === 'trap') return <div className={styles.interactionOptions}>
    {expedition.trapClue && <div className={styles.dialogQuest}>
      <p>{expedition.trapClue}</p>
      <small>Właściwy ruch rozbroi pułapkę. Pomyłka ją uruchomi.</small>
    </div>}
    {expedition.trap.map(option => <button key={option.id} className={styles.starter} disabled={!option.allowed}
      onClick={() => choose({ type: 'trap', choice: option.id })}>
      <LockKeyhole size={16} /><span><b>{option.label}</b>{option.detail && <small>{option.detail}</small>}</span>
    </button>)}
  </div>
  return <div className={styles.interactionOptions}>
    {(room.chapter || room.preview) && <p>{room.description}</p>}
    {expedition.event.map(option => option.requiresCard ? <div key={option.id} className={styles.fieldChoice}>
      <strong>{option.label}</strong><small>{option.detail}</small>
      {option.uses.length ? option.uses.map(copy => <button key={copy.key} className={styles.secondary} disabled={!option.allowed}
        onClick={() => choose({ type: 'event', choice: option.id, card: copy.key })}>{copy.name} · kopia {copy.key + 1}</button>)
        : <small>Brak dostępnej karty.</small>}
    </div> : <button key={option.id} className={styles.starter} disabled={!option.allowed}
      onClick={() => choose({ type: 'event', choice: option.id })}>
      <Sparkles size={16} /><span><b>{option.label}</b><small>{option.detail}</small></span>
    </button>)}
  </div>
}

export function CardRemoval({ adventure, copies, choices, price, allowed, confirm, cancel }: {
  adventure: Adventure; copies: GameView['copies']; choices: { index: number }[]; price: number; allowed: boolean
  confirm: (index: number) => void; cancel?: () => void
}) {
  const [picked, setPicked] = useState<number>()
  return <div className={styles.replaceList}>
    <h4>Wybierz kartę do usunięcia</h4>
    <div className={styles.removalCards}>{copies.map(({ key, card, upgrades }, index) => <CardFace key={key}
      card={card} upgradeLevel={upgrades.length} selected={picked === index}
      disabled={!choices.some(choice => choice.index === index)} action={() => setPicked(index)} />)}</div>
    <p>W talii muszą zostać co najmniej {adventure.rules.deck?.min ?? 3} karty, w tym atak i obrona.</p>
    <div className={styles.removalActions}>
      {cancel && <button className={styles.secondary} onClick={cancel}>Anuluj usuwanie</button>}
      <button className={styles.primary} disabled={!allowed || !choices.some(choice => choice.index === picked)} onClick={() => {
        if (picked !== undefined) confirm(picked)
      }}>Usuń kartę za {price} złota</button>
    </div>
  </div>
}

export function Shop({ adventure, view, send, close }: {
  adventure: Adventure; view: GameView; send: (action: Action) => void; close: () => void
}) {
  const [removing, setRemoving] = useState<string>()
  const [showDeck, setShowDeck] = useState(false)
  const merchant = view.expedition?.merchant
  if (!merchant) return null
  const removal = merchant.offers.find(offer => offer.id === removing)

  return <div className={styles.interactionOptions}>
    <div className={styles.shopBalance}><Coins size={16} /> {view.gold} złota
      <button className={styles.secondary} aria-expanded={showDeck} onClick={() => setShowDeck(!showDeck)}>Twoja talia · {view.deck.length}</button>
    </div>
    {showDeck && <div className={styles.shopDeck} aria-label="Twoja talia">
      {view.copies.map(copy => <CardFace key={copy.key} card={copy.card} upgradeLevel={copy.upgrades.length} />)}
    </div>}
    <div className={styles.shopOffers}>{merchant.offers.map(offer => {
      const item = offer.equipment
      const current = item && view.equipment.find(entry => entry.slot === item.slot)
      return <section className={styles.shopOffer} key={offer.id}>
        {offer.cardChoices && <CardFace card={offer.cardChoices.card} />}
        {item && <div className={styles.shopComparison}>
          <strong>{slotInfo[item.slot].label}</strong>
          <span>Oferta · {itemStats(item)}</span>
          <span>Założone · {current ? `${current.name} · ${itemStats(current)}` : 'Pusty slot'}</span>
        </div>}
        <button className={styles.starter} disabled={!offer.allowed}
      onClick={() => {
        if (offer.kind === 'remove') {
          setRemoving(offer.id)
          return
        }
        send({ type: 'visitShop', offer: offer.id })
        if (offer.kind === 'card' || offer.kind === 'item') close()
      }}>
      <ShoppingBag size={16} /><span><b>{offer.name}</b><small>{offer.detail}</small></span>
      <span className={styles.shopPrice}>{offer.price} <Coins size={13} /></span>
        </button>
      </section>
    })}</div>
    {removal && <CardRemoval key={removal.id} adventure={adventure} copies={view.copies}
      choices={merchant.removeChoices} price={removal.price} allowed={removal.allowed}
      cancel={() => setRemoving(undefined)} confirm={index => {
        send({ type: 'visitShop', offer: removal.id, remove: index })
        setRemoving(undefined)
      }} />}
    {!merchant.offers.length && <p>Asortyment wyczerpany.</p>}
  </div>
}
