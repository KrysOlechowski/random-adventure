import { Archive, ArrowRight, Layers3 } from 'lucide-react'
import { useState } from 'react'
import type { GameView } from '../engine/game'
import type { Action, Adventure, Item } from '../engine/types'
import { CardFace, itemStats, rarityLabels, slotInfo } from './pieces'
import styles from './game.module.css'

function ItemFace({ item }: { item: Item }) {
  const { Icon, label } = slotInfo[item.slot]
  return <div className={styles.itemFace} data-rarity={item.rarity}>
    <Icon size={37} strokeWidth={1.35} />
    <strong>{item.name}</strong>
    <small>{label} · {rarityLabels[item.rarity]}</small>
    <b>{itemStats(item)}</b>
  </div>
}

export function Rewards({ view, adventure, send }: { view: GameView; adventure: Adventure; send: (action: Action) => void }) {
  const reward = view.reward!
  const price = view.expedition?.price
  const [picked, setPicked] = useState<string | undefined>(() => reward.kind === 'cards' && price !== undefined ? reward.offers[0].card.id : undefined)
  const offer = reward.kind === 'cards' && reward.offers.find(offer => offer.card.id === picked)
  return <div className={styles.rewards}>
    <header className={styles.stageHeader}>
      {reward.kind === 'cards'
        ? <><div><Layers3 size={17} /><h2>{price === undefined ? 'Nagroda za walkę' : 'Karta handlarza'}</h2></div><span>{view.deck.length} / {adventure.rules.deck!.max} kart</span></>
        : <div><Archive size={17} /><h2>{price === undefined ? 'Znalezisko w skrzyni' : 'Wyposażenie handlarza'}</h2></div>}
    </header>
    <div className={styles.rewardBody}>
      <p className={styles.rewardLog}>{price !== undefined ? `Cena: ${price} złota`
        : reward.kind === 'cards' ? (reward.battleGold === undefined ? 'Złoto za walkę jest już w sakiewce.'
          : `Zdobyte złoto trafiło do sakiewki (+${reward.battleGold}).`) : view.log.at(-1)}</p>
      {reward.kind === 'cards' ? <>
        <h3>{price === undefined ? 'Opcjonalna karta' : 'Wybierz kartę'}</h3>
        <div className={styles.offers}>
          {reward.offers.map(({ card }) => <CardFace key={card.id} card={card}
            selected={picked === card.id} action={() => setPicked(card.id)} />)}
        </div>
        {offer && !offer.add && <div className={styles.replaceList}>
          <h4>Wybierz kartę do wymiany</h4>
          <div>{view.deck.map((id, index) => {
            const card = adventure.cards.find(card => card.id === id)!
            const allowed = offer.replace.some(entry => entry.index === index)
            return <button key={index} className={styles.secondary} disabled={!allowed}
              title={allowed ? undefined : 'Talia potrzebuje karty ataku i karty obrony'}
              onClick={() => send({ type: 'takeCard', card: offer.card.id, replace: index })}>Wymień: {card.name}</button>
          })}</div>
        </div>}
      </> : <>
        <h3>{slotInfo[reward.item.slot].label}</h3>
        <div className={styles.itemComparison}>
          <div><span>Obecne wyposażenie</span>{reward.current ? <ItemFace item={reward.current} /> : <div className={styles.itemFace}>Pusty slot</div>}</div>
          <div><span>Znalezisko</span><ItemFace item={reward.item} /></div>
        </div>
      </>}
    </div>
    <footer className={styles.rewardFooter}>
      <button className={styles.secondary} onClick={() => send({ type: 'skipReward' })}>{price !== undefined ? 'Anuluj zakup' : reward.kind === 'cards' ? 'Dalej bez karty' : 'Zachowaj obecne'}</button>
      {reward.kind === 'item'
        ? <button className={styles.primary} onClick={() => send({ type: 'equip' })}>{price === undefined ? 'Załóż' : 'Kup i załóż'} <ArrowRight size={16} /></button>
        : offer && offer.add && <button className={styles.primary} onClick={() => send({ type: 'takeCard', card: offer.card.id })}>{price === undefined ? 'Dodaj do talii' : 'Kup kartę'} <ArrowRight size={16} /></button>}
    </footer>
  </div>
}
