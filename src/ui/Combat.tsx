import { ArrowRight, Crosshair, Droplets, Heart, Info, Shield, Sword, Swords, Users, Zap } from 'lucide-react'
import { statusLabels } from '../engine/effects'
import type { GameView } from '../engine/game'
import { Hint } from './Hint'
import { CardFace, Effects, Health, statusDescription } from './pieces'
import styles from './game.module.css'

type Battle = NonNullable<GameView['combat']>
type Foe = Battle['foes'][number]

export function attackPreview(card: Battle['hand'][number]) {
  if (card.damage === undefined) return
  if (card.target === 'all') return `Wrogowie tracą łącznie ${card.damage} PŻ`
  return `Teraz: −${card.damage} PŻ`
}

export function EnemyIntent({ foe }: { foe: Foe }) {
  const { intent } = foe
  switch (intent.kind) {
    case 'attack': return <><Sword size={14} /> Atak <b>{intent.amount}</b></>
    case 'block': return <><Shield size={14} /> Obrona <b>{intent.amount}</b></>
    case 'heal': return <><Heart size={14} /> Leczenie <b>{intent.amount}</b></>
    case 'status': {
      if (intent.status === 'weak' && intent.target === 'hero') return <>
        <Droplets size={14} /> Osłabienie <b>−{intent.amount} do ataków · {intent.duration} t.</b>
      </>
      return <><Droplets size={14} /> {statusLabels[intent.status]} <b>{intent.amount} · {intent.duration} t.</b></>
    }
    case 'summon': return <><Users size={14} /> {foe.canSummon ? 'Wezwanie pomocy' : 'Brak wsparcia'}</>
  }
}

function intentDescription(foe: Foe) {
  const { intent } = foe
  switch (intent.kind) {
    case 'attack': return `W turze wrogów zaatakuje bohatera za ${intent.amount}. Obrona pochłania obrażenia.`
    case 'block': return `Zyska ${intent.amount} obrony do początku swojej kolejnej tury.`
    case 'heal': return `Przywróci do ${intent.amount} PŻ najbardziej rannemu wrogowi, licząc także siebie.`
    case 'status': return `${intent.target === 'hero' ? 'Nałoży efekt na bohatera.' : 'Nałoży efekt na siebie.'} ${statusDescription(intent.status, intent.amount, intent.duration)}`
    case 'summon': return foe.canSummon ? 'Przywoła pomocnika, który zacznie działać od kolejnej tury.' : 'Pomocnik został już przywołany lub przeciwnicy zajmują wszystkie miejsca.'
  }
}

export function Combat({ combat, stats, log, play, endTurn, target, focus, finale }: {
  combat: Battle; stats: GameView['stats']; log: string[]; play: (key: number) => void; endTurn: () => void;
  target: (key: number) => void; focus: () => void; finale: boolean
}) {
  const { incomingWeak, state, cost } = combat.focus
  const weak = combat.effects.weak
  const focusDescription = `Kosztuje ${cost} energii. Usuwa aktywne Osłabienie i powstrzymuje pierwsze zapowiedziane Osłabienie w tej turze wrogów. Raz na walkę.`
  return <div className={styles.combat}>
    <header className={styles.stageHeader}>
      <div><Swords size={17} /><h2>{finale ? 'Walka finałowa' : 'Walka'}</h2></div><span>Tura <b>{combat.turn}</b></span>
    </header>
    <div className={styles.arena} data-count={combat.foes.length}>
      {combat.foes.map(foe => <article key={foe.key} className={styles.enemy} data-selected={foe.key === combat.target} data-foe={foe.key}>
        <button className={styles.enemyTarget} aria-label={`Cel: ${foe.name}`} aria-pressed={foe.key === combat.target} onClick={() => target(foe.key)} />
        <img src={foe.art} alt="" />
        <div className={styles.enemyInfo}>
          <Hint className={`${styles.intent} ${foe.intent.kind === 'attack' ? styles.dangerIntent : ''}`}
            description={intentDescription(foe)}><EnemyIntent foe={foe} /></Hint>
          <h3>{foe.name}</h3>
          <div className={styles.enemyHp}><Health hp={foe.hp} max={foe.maxHp} /><span>{foe.hp}/{foe.maxHp} PŻ</span></div>
          <div className={styles.enemyTags}>
            {foe.block > 0 && <Hint className={styles.enemyTag}
              description="Pochłania obrażenia do początku kolejnej tury tego wroga. Trucizna omija obronę.">
              <Shield size={12} /> {foe.block} obrony
            </Hint>}
            {foe.secondPhase && <Hint className={`${styles.enemyTag} ${styles.enraged}`}
              description="Wróg przeszedł do drugiej fazy i używa nowego zestawu zamiarów.">Szał</Hint>}
            {foe.key === combat.target && <Hint className={`${styles.enemyTag} ${styles.targetChip}`} label="Wybrany cel"
              description="Karty na pojedynczy cel trafią tego wroga. Kliknij innego przeciwnika, aby zmienić cel.">
              <Crosshair size={12} aria-hidden="true" />
            </Hint>}
          </div>
          <Effects effects={foe.effects} />
        </div>
      </article>)}
    </div>
    <div>
      <div className={styles.combatStats}>
        <Hint className={styles.combatStat} description="Wydajesz ją na karty i zdolności. Odnawia się na początku twojej tury.">
          <Zap size={17} /> <b>{combat.energy}</b> energii
        </Hint>
        <Hint className={styles.combatStat} description="Pochłania obrażenia od ataków. Reszta obrony znika na początku twojej tury.">
          <Shield size={16} /> <b>{combat.block}</b> obrony
        </Hint>
        {combat.counter > 0 && <Hint className={styles.combatStat}
          description="Zadaje obrażenia każdemu wrogowi, który zaatakuje w najbliższej turze. Obrona wroga może je pochłonąć.">
          <Sword size={16} /> <b>{combat.counter}</b> kontry
        </Hint>}
        <div className={styles.combatLog} aria-live="polite">{log.at(-1)}</div>
      </div>
      {(incomingWeak || weak || state === 'prepared') && <div className={styles.combatAdvice}>
        <span>{weak ? `Osłabienie · −${weak.amount} do ataków` : 'Zapowiedziane Osłabienie'}</span>
        {state
          ? <Hint description={state === 'prepared' ? 'Skupienie powstrzyma pierwsze Osłabienie w tej turze.' : 'Skupienia można użyć ponownie w kolejnej walce.'}>
            {state === 'prepared' ? 'Skupienie gotowe' : 'Skupienie wykorzystane'}
          </Hint>
          : <Hint description={focusDescription} className={styles.hintIcon} label="Opis Skupienia"
            action={<button className={styles.secondary} onClick={focus} disabled={combat.energy < cost}>Skupienie · {cost} energii</button>}>
            <Info size={15} aria-hidden="true" />
          </Hint>}
      </div>}
    </div>
    <div className={styles.hand} aria-label="Karty na ręce">
      {combat.hand.map(card => <CardFace key={card.key} card={card} stats={stats} preview={attackPreview(card)}
        used={card.used} disabled={card.cost > combat.energy} action={() => play(card.key)} />)}
    </div>
    <footer className={styles.combatFooter}>
      <span>Do dobrania {combat.drawCount} · Odrzucone {combat.discardCount}</span>
      <button className={styles.primary} onClick={endTurn}>Zakończ turę <ArrowRight size={16} /></button>
    </footer>
  </div>
}
