import { ArrowRight, Crosshair, Droplets, Heart, Info, Shield, Sword, Swords, Users, Zap } from 'lucide-react'
import { controlNames } from '../engine/combat'
import { enemyLevelLabels, intentSteps, statusLabels } from '../engine/effects'
import type { GameView } from '../engine/game'
import { Hint } from './Hint'
import { CardFace, Effects, Health, statusDescription, stepText } from './pieces'
import styles from './game.module.css'

type Battle = NonNullable<GameView['combat']>
type Foe = Battle['foes'][number]

export function attackPreview(card: Battle['hand'][number]) {
  const changes = card.control.map(({ kind, chance, target, ally }) => {
    const effect = kind === 'redirect' ? `pierwsze uderzenie trafi w ${ally} (do 10 obrażeń)`
      : kind === 'stun' ? `${target} straci najbliższą akcję` : `${target} straci zapowiedzianą akcję specjalną`
    return chance ? `${controlNames[kind]} ${chance}% · ${effect}` : `${controlNames[kind]} 0% · efekt niedostępny`
  })
  if (!card.preview?.length) return changes.length ? changes.join(' · ') : undefined
  if (card.damage !== undefined) changes.push(`−${card.damage} PŻ wrogów`)
  const absorbed = card.preview.reduce((sum, event) => sum + (event.blocked ?? 0), 0)
  if (absorbed) changes.push(`${absorbed} pochłonięte przez obronę`)
  for (const event of card.preview) {
    switch (event.kind) {
      case 'breakBlock': changes.push(`−${event.amount} obrony wroga`); break
      case 'block': changes.push(`+${event.amount} obrony`); break
      case 'heal': changes.push(`+${event.amount} PŻ`); break
      case 'cleanse': if (event.amount) changes.push(`Usunięte efekty ${event.amount}`); break
      case 'draw': changes.push(`Dobranie: ${event.amount}`); break
      case 'energy': changes.push(`+${event.amount} energii`); break
      case 'status':
        if (card.preview.filter(other => other.status === event.status).length === 1)
          changes.push(`${statusLabels[event.status!]} ${event.value} · ${event.turns} t.`)
        break
    }
  }
  return changes.length ? `Teraz · ${changes.join(' · ')}` : undefined
}

export function EnemyIntent({ foe }: { foe: Foe }) {
  const { intent } = foe
  if (foe.control === 'stun' || foe.control === 'interrupt' && intent.special) {
    return <><Zap size={14} /> Akcja odwołana</>
  }
  return <>{intent.special && <b>{intent.special}</b>}{intent.prepares && <b>Przygotowanie · {intent.prepares}</b>}
    {foe.control === 'redirect' && foe.ally && <b>Pierwszy cios → {foe.ally}</b>}
    <IntentEffects foe={foe} />
  </>
}

function IntentEffects({ foe }: { foe: Foe }) {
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
    case 'sequence': return <>{intent.effects.map((step, index) => <span key={index}>
      {step.kind === 'summon' && !foe.canSummon ? 'Brak wsparcia'
        : step.target === 'ally' ? foe.ally ? `${stepText(step)} · ${foe.ally}` : 'Brak sojusznika' : stepText(step)}
    </span>)}</>
    case 'summon': return <><Users size={14} /> {foe.canSummon ? 'Wezwanie pomocy' : 'Brak wsparcia'}</>
  }
}

function intentDescription(foe: Foe) {
  const { intent } = foe
  if (foe.control === 'stun' || foe.control === 'interrupt' && intent.special) return 'Przeciwnik pominie tę akcję.'
  if (foe.control === 'redirect' && foe.ally) return `Pierwsze uderzenie trafi w ${foe.ally}, jeżeli wciąż będzie w walce.`
  switch (intent.kind) {
    case 'attack': return `W turze wrogów zaatakuje bohatera za ${intent.amount}. Obrona pochłania obrażenia.`
    case 'block': return `Zyska ${intent.amount} obrony do początku swojej kolejnej tury.`
    case 'heal': return `Przywróci do ${intent.amount} PŻ najbardziej rannemu wrogowi, licząc także siebie.`
    case 'status': return `${intent.target === 'hero' ? 'Nałoży efekt na bohatera.' : 'Nałoży efekt na siebie.'} ${statusDescription(intent.status, intent.amount, intent.duration)}`
    case 'sequence': return intent.effects.map(step => step.kind === 'status'
      ? statusDescription(step.status, step.amount, step.duration) : stepText(step)).join(' · ')
    case 'summon': return foe.canSummon ? 'Przywoła pomocnika, który zacznie działać od kolejnej tury.' : 'Pomocnik został już przywołany lub przeciwnicy zajmują wszystkie miejsca.'
  }
}

export function ObjectivePanel({ objective }: { objective: NonNullable<GameView['objective']> }) {
  const { goal, status, remaining, hp, enemyName } = objective
  const instruction = goal.kind === 'protect' ? `Chroń ${goal.subject === 'npc' ? 'postać' : 'obiekt'}`
    : goal.kind === 'defeat' ? `Pokonaj: ${enemyName}` : `Powstrzymaj „${goal.special}” · ${enemyName}`
  return <section className={styles.battleObjective} aria-label="Cel poboczny">
    <strong>{goal.name}</strong>
    {status === 'active' ? <>
      <div>{instruction} · Pozostałe tury: <b>{remaining}</b>{goal.kind === 'protect' && ` · Wytrzymałość ${hp}/${goal.hp}`}</div>
      <small>Sukces · {goal.success}{goal.gold > 0 && ` +${goal.gold} złota za wygraną walkę.`}</small>
      <small>Porażka · {goal.failure}</small>
    </> : <div role="status">{status === 'success' ? `Sukces · ${goal.success}` : `Porażka · ${goal.failure}`}</div>}
  </section>
}

export function Combat({ combat, objective, stats, log, play, sacrifice, endTurn, target, focus, finale }: {
  combat: Battle; objective: GameView['objective']; stats: GameView['stats']; log: string[]; play: (key: number) => void; endTurn: () => void;
  sacrifice: (key: number) => void; target: (key: number) => void; focus: () => void; finale: boolean
}) {
  const { incomingWeak, state, cost } = combat.focus
  const weak = combat.effects.weak
  const focusDescription = `Kosztuje ${cost} energii. Usuwa aktywne Osłabienie i powstrzymuje pierwsze zapowiedziane Osłabienie w tej turze wrogów. Raz na walkę.`
  return <div className={styles.combat} data-objective={!!objective}>
    <header className={styles.stageHeader}>
      <div><Swords size={17} /><h2>{finale ? 'Walka finałowa' : 'Walka'}</h2></div><span>Tura <b>{combat.turn}</b></span>
    </header>
    {objective && <ObjectivePanel objective={objective} />}
    <div className={styles.arena} data-count={combat.foes.length}>
      {combat.foes.map(foe => <article key={foe.key} className={styles.enemy} data-selected={foe.key === combat.target} data-foe={foe.key}>
        <button className={styles.enemyTarget} aria-label={`Cel: ${foe.name}`} aria-pressed={foe.key === combat.target} onClick={() => target(foe.key)} />
        <img src={foe.art} alt="" />
        <div className={styles.enemyInfo}>
          <Hint className={`${styles.intent} ${intentSteps(foe.intent).some(step => step.kind === 'attack') ? styles.dangerIntent : ''}`}
            description={intentDescription(foe)}><EnemyIntent foe={foe} /></Hint>
          <h3>{foe.name}</h3>
          <div className={styles.enemyHp}><Health hp={foe.hp} max={foe.maxHp} /><span>{foe.hp}/{foe.maxHp} PŻ</span></div>
          <div className={styles.enemyTags}>
            <Hint className={styles.enemyTag} description={enemyLevelLabels[foe.level]}>Poziom {foe.level}</Hint>
            {foe.block > 0 && <Hint className={styles.enemyTag}
              description="Pochłania obrażenia do początku kolejnej tury tego wroga. Trucizna omija obronę.">
              <Shield size={12} /> {foe.block} obrony
            </Hint>}
            {foe.controlUsed && <Hint className={styles.enemyTag} description="Każdego wroga można próbować zakłócić raz na walkę.">
              Próba zakłócenia wykorzystana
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
          description="Odpowiada raz po trafieniach każdego atakującego wroga, jeśli przeżyjesz jego zamiar. Obrona wroga może ją pochłonąć.">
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
      {combat.hand.map(card => <div key={card.key} className={styles.handCard}>
        <CardFace card={card} stats={stats} preview={attackPreview(card)}
          upgradeLevel={card.upgrades.length} used={card.used} disabled={card.cost > combat.energy} action={() => play(card.key)} />
        {card.sacrifice && <button className={styles.secondary} disabled={!card.canSacrifice}
          aria-label={`Poświęć: ${card.name}`} title={combat.sacrificed ? 'Poświęcenie wykorzystane w tej walce'
            : card.canSacrifice ? undefined : 'Talia musi zachować minimum kart, atak i obronę'}
          onClick={() => sacrifice(card.key)}>Poświęć</button>}
      </div>)}
    </div>
    <footer className={styles.combatFooter}>
      <span>Do dobrania {combat.drawCount} · Odrzucone {combat.discardCount}</span>
      <button className={styles.primary} onClick={endTurn}>Zakończ turę <ArrowRight size={16} /></button>
    </footer>
  </div>
}
