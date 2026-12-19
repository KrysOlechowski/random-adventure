import { Archive, ArrowRight, Hammer, Layers3 } from 'lucide-react'
import { useState } from 'react'
import type { GameView } from '../engine/game'
import type { Action, Adventure, Item } from '../engine/types'
import { CardRemoval } from './Expedition'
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
  if (view.reward?.kind === 'upgrade') return <UpgradeReward reward={view.reward} view={view} send={send} />
  return <StandardRewards view={view} adventure={adventure} send={send} reward={view.reward!} />
}

function UpgradeReward({ reward, view, send }: {
  reward: Extract<NonNullable<GameView['reward']>, { kind: 'upgrade' }>; view: GameView; send: (action: Action) => void
}) {
  const [picked, setPicked] = useState<number>()
  const [upgrade, setUpgrade] = useState<string>()
  const copy = reward.copies.find(copy => copy.key === picked)
  const option = copy?.options.find(option => option.id === upgrade)
  return <div className={styles.rewards}>
    <header className={styles.stageHeader}>
      <div><Hammer size={17} /><h2>Ulepszenie karty</h2></div>
      <span>{reward.price ? `${reward.price} złota · masz ${view.gold}` : 'Bezpłatne'}</span>
    </header>
    <div className={styles.rewardBody}>
      {copy ? <>
        <h3>Wybierz ulepszenie</h3>
        <div className={styles.upgradeOptions}>{copy.options.map(choice =>
          <button key={choice.id} className={styles.secondary} aria-pressed={upgrade === choice.id}
            onClick={() => setUpgrade(choice.id)}>{choice.name}</button>)}</div>
        <div className={styles.itemComparison}>
          <div><span>Przed</span><CardFace card={copy.card} stats={view.stats} upgradeLevel={copy.upgrades.length} /></div>
          {option && <div><span>Po ulepszeniu</span><CardFace card={option.card} stats={view.stats} upgradeLevel={copy.upgrades.length + 1} /></div>}
        </div>
      </> : <>
        <h3>Wybierz kopię z talii</h3>
        <div className={styles.upgradeCards}>{reward.copies.map(copy => {
          const matching = view.copies.filter(owned => owned.card.id === copy.card.id)
          return <div key={copy.key} data-copy={copy.key}>
            <CardFace card={copy.card} stats={view.stats} upgradeLevel={copy.upgrades.length}
              action={() => { setPicked(copy.key); setUpgrade(undefined) }} />
            {matching.length > 1 && <small>Kopia {matching.findIndex(owned => owned.key === copy.key) + 1}</small>}
          </div>
        })}</div>
      </>}
      {!reward.affordable && <p>Za mało złota na ulepszenie.</p>}
    </div>
    <footer className={styles.rewardFooter}>
      <button className={styles.secondary} onClick={() => send({ type: 'skipReward' })}>Pomiń ulepszenie</button>
      {copy && <button className={styles.secondary} onClick={() => { setPicked(undefined); setUpgrade(undefined) }}>Wybierz inną kartę</button>}
      {copy && <button className={styles.primary} disabled={!option || !reward.affordable}
        onClick={() => option && send({ type: 'upgradeCard', key: copy.key, upgrade: option.id })}>Zatwierdź ulepszenie</button>}
    </footer>
  </div>
}

function StandardRewards({ view, adventure, send, reward }: {
  view: GameView; adventure: Adventure; send: (action: Action) => void
  reward: Exclude<NonNullable<GameView['reward']>, { kind: 'upgrade' }>
}) {
  const price = view.expedition?.price
  const [picked, setPicked] = useState<string | undefined>(() => reward.kind === 'cards' && price !== undefined ? reward.offers[0].card.id : undefined)
  const [removing, setRemoving] = useState(false)
  const offer = reward.kind === 'cards' ? reward.offers.find(offer => offer.card.id === picked) : undefined
  const removal = reward.kind === 'cards' ? reward.removal : null
  const full = view.deckLimit !== undefined && view.deck.length >= view.deckLimit
  const take = <button className={styles.primary} disabled={!offer?.add} onClick={() => {
    if (offer) send({ type: 'takeCard', card: offer.card.id })
  }}>
    {price === undefined ? 'Dodaj do talii' : 'Kup kartę'} <ArrowRight size={16} />
  </button>
  return <div className={styles.rewards}>
    <header className={styles.stageHeader}>
      {reward.kind === 'cards'
        ? <><div><Layers3 size={17} /><h2>{price === undefined ? 'Nagroda za walkę' : 'Karta handlarza'}</h2></div>
          <span>Kart w talii · {view.deck.length}{view.deckLimit === undefined ? ' · bez limitu' : ` / ${view.deckLimit} (limit)`}</span></>
        : <div><Archive size={17} /><h2>{price === undefined ? 'Znalezisko w skrzyni' : 'Wyposażenie handlarza'}</h2></div>}
    </header>
    <div className={styles.rewardBody}>
      <p className={styles.rewardLog}>{price !== undefined ? `Cena: ${price} złota`
        : reward.kind === 'cards' ? (reward.battleGold === undefined ? 'Złoto za walkę jest już w sakiewce.'
          : `Zdobyte złoto trafiło do sakiewki (+${reward.battleGold}).`) : view.log.at(-1)}</p>
      {reward.kind === 'cards' ? <>
        {reward.taken ? <p role="status">Dodano do talii · <strong>{reward.taken.name}</strong></p> : <>
          <h3>{price === undefined ? 'Opcjonalna karta' : 'Wybierz kartę'}</h3>
          {full && <p>Talia osiągnęła limit {view.deckLimit} kart. Aby wziąć nową kartę, wybierz kartę do wymiany.</p>}
          <div className={styles.offers}>
            {reward.offers.map(({ card }) => <CardFace key={card.id} card={card}
              selected={picked === card.id} action={() => setPicked(card.id)} />)}
          </div>
          {removal && take}
        </>}
        {offer && !offer.add && <div className={styles.replaceList}>
          <h4>Wybierz kartę do wymiany</h4>
          <div>{view.copies.map(({ key, card, upgrades }, index) => {
            const allowed = offer.replace.some(entry => entry.index === index)
            return <button key={key} className={styles.secondary} disabled={!allowed}
              title={allowed ? undefined : 'Talia potrzebuje karty ataku i karty obrony'}
              onClick={() => send({ type: 'takeCard', card: offer.card.id, replace: index })}>
              Wymień: {card.name}{upgrades.length > 0 && ` +${upgrades.length}`}
            </button>
          })}</div>
        </div>}
        {removal && <section className={styles.rewardRemoval} aria-label="Opcjonalne usunięcie karty">
          {reward.removed ? <p role="status">Usunięto z talii · <strong>{reward.removed.name}</strong> · −{removal.price} złota</p>
            : <>
              <button className={styles.secondary} aria-expanded={removing} disabled={!removal.affordable || !removal.choices.length}
                onClick={() => setRemoving(!removing)}>Wybierz kartę do usunięcia za {removal.price} złota</button>
              <p className={styles.rewardLog}>{view.gold} złota w sakiewce</p>
              {!removal.affordable ? <p>Za mało złota.</p> : !removal.choices.length &&
                <p>W talii muszą zostać co najmniej {adventure.rules.deck?.min ?? 3} karty, w tym atak i obrona.</p>}
              {removing && <CardRemoval adventure={adventure} copies={view.copies} price={removal.price}
                choices={removal.choices} allowed={removal.affordable} cancel={() => setRemoving(false)}
                confirm={index => send({ type: 'removeCard', index })} />}
            </>}
        </section>}
      </> : <>
        <h3>{slotInfo[reward.item.slot].label}</h3>
        <div className={styles.itemComparison}>
          <div><span>Obecne wyposażenie</span>{reward.current ? <ItemFace item={reward.current} /> : <div className={styles.itemFace}>Pusty slot</div>}</div>
          <div><span>Znalezisko</span><ItemFace item={reward.item} /></div>
        </div>
      </>}
    </div>
    <footer className={styles.rewardFooter}>
      <button className={removal ? styles.primary : styles.secondary} onClick={() => send({ type: 'skipReward' })}>
        {price !== undefined ? 'Anuluj zakup' : reward.kind === 'item' ? 'Zachowaj obecne' : reward.taken ? 'Dalej' : 'Dalej bez karty'}
      </button>
      {reward.kind === 'item'
        ? <button className={styles.primary} onClick={() => send({ type: 'equip' })}>{price === undefined ? 'Załóż' : 'Kup i załóż'} <ArrowRight size={16} /></button>
        : !removal && offer?.add && take}
    </footer>
  </div>
}
