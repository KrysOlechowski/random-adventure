import { Archive, Circle, Crosshair, DoorOpen, Droplets, Flame, Heart, HelpCircle, Layers3, RotateCcw, Shield, Shirt, Skull, Sparkles, Sword, Swords, TriangleAlert, UserRound, Zap, type LucideIcon } from 'lucide-react'
import { controlNames } from '../engine/combat'
import { cardSteps, statusLabels } from '../engine/effects'
import type { Card, CombatStep, Item, Rarity, RoomKind, Slot, Status, Statuses } from '../engine/types'
import { Hint } from './Hint'
import styles from './game.module.css'

export const roomIcons: Record<RoomKind, LucideIcon> = {
  entrance: DoorOpen, battle: Swords, rest: Flame, empty: Circle, boss: Skull, chest: Archive, npc: UserRound, trap: TriangleAlert, event: Sparkles,
}
export const roomLabels: Record<RoomKind, string> = {
  entrance: 'Wejście', battle: 'Walka', rest: 'Odpoczynek', empty: 'Pusta komnata', boss: 'Finał', chest: 'Skrzynia', npc: 'NPC', trap: 'Pułapka', event: 'Wydarzenie',
}
const stepIcons: Record<CombatStep['kind'], LucideIcon> = { attack: Sword, breakBlock: Shield, block: Shield, heal: Heart,
  draw: Layers3, energy: Zap, status: Droplets, counter: RotateCcw, cleanse: Droplets, summon: UserRound, stun: Zap, interrupt: Crosshair, redirect: RotateCcw }
const statusIcons = { poison: Droplets, weak: Sword, exposed: Crosshair, might: Zap, regeneration: Heart }

export function statusDescription(status: Status, amount: number, turns: number) {
  const effect: Record<Status, string> = {
    poison: `Cel traci ${amount} PŻ na początku swojej tury. Trucizna omija obronę, a kolejne dawki się kumulują.`,
    weak: `Ataki celu zadają o ${amount} mniej obrażeń.`,
    exposed: `Cel otrzymuje o ${amount} więcej obrażeń od ataków.`,
    might: `Ataki celu zadają o ${amount} więcej obrażeń.`,
    regeneration: `Cel odzyskuje do ${amount} PŻ na początku swojej tury po rozliczeniu Trucizny.`,
  }
  return `${effect[status]} Czas trwania: ${turns} ${turns === 1 ? 'tura' : 'tury'}.`
}
export const slotInfo: Record<Slot, { label: string; Icon: LucideIcon }> = {
  weapon: { label: 'Broń', Icon: Sword }, shield: { label: 'Tarcza', Icon: Shield },
  armor: { label: 'Pancerz', Icon: Shirt }, amulet: { label: 'Amulet', Icon: Flame },
}
export const rarityLabels: Record<Rarity, string> = {
  common: 'Zwykła', uncommon: 'Niezwykła', rare: 'Rzadka', epic: 'Epicka', legendary: 'Legendarna',
}
export const MysteryIcon = HelpCircle

export function itemStats(item: Item): string {
  return [item.attack && `+${item.attack} ataku`, item.defense && `+${item.defense} obrony`, item.hp && `+${item.hp} maks. PŻ`]
    .filter(Boolean).join(' · ')
}

export function Health({ hp, max }: { hp: number; max: number }) {
  return <div className={styles.healthBar} role="progressbar" aria-label="Punkty życia" aria-valuenow={hp} aria-valuemax={max}>
    <span style={{ width: `${hp / max * 100}%` }} />
  </div>
}

export function Effects({ effects }: { effects: Statuses }) {
  const values = Object.keys(effects) as Status[]
  if (!values.length) return null
  return <div className={styles.effects} aria-label="Aktywne efekty">
    {values.map(status => {
      const effect = effects[status]!
      const Icon = statusIcons[status]
      return <Hint key={status} className={styles.effectBadge} description={statusDescription(status, effect.amount, effect.turns)}>
        <Icon size={12} />{statusLabels[status]} <b>{effect.amount}·{effect.turns} t.</b>
      </Hint>
    })}
  </div>
}

export function stepText(step: CombatStep, stats = { attack: 0, defense: 0 }): string {
  const area = step.target === 'all' ? ' · wszyscy' : ''
  switch (step.kind) {
    case 'attack': {
      const first = step.amount + stats.attack
      const damage = step.hits && step.hits > 1
        ? stats.attack ? `${first} + ${step.hits - 1} × ${step.amount}` : `${step.hits} × ${step.amount}`
        : first
      return `Atak ${damage}${step.piercing ? ' · omija blok' : ''}${step.target === 'objective' ? ' · cel poboczny' : area}`
    }
    case 'breakBlock': return `Usuń do ${step.amount} obrony${area}`
    case 'block': return `${step.amount + stats.defense} obrony${step.target === 'ally' ? ' dla sojusznika' : ''}`
    case 'heal': return `+${step.amount} PŻ${step.target === 'injured' ? ' rannemu wrogowi' : ''}`
    case 'draw': return `Dobierz ${step.amount}`
    case 'energy': return `+${step.amount} energii`
    case 'counter': return `${step.amount} kontry`
    case 'cleanse': return 'Oczyszczenie'
    case 'status': return `${statusLabels[step.status]} ${step.amount} · ${step.duration} t.${step.target === 'self' ? ' · sobie' : step.target === 'ally' ? ' · sojusznikowi' : area}`
    case 'interrupt':
    case 'stun':
    case 'redirect': return controlNames[step.kind]
    case 'summon': return 'Wezwanie pomocy'
  }
}

export function CardFace({ card, action, disabled, used = 0, selected, stats, preview, upgradeLevel = 0 }: {
  card: Card; action?: () => void; disabled?: boolean; used?: number; selected?: boolean; stats?: { attack: number; defense: number }
  preview?: string
  upgradeLevel?: number
}) {
  const steps = cardSteps(card)
  const first = steps[0]
  const Art = first?.kind === 'status' ? statusIcons[first.status] : first ? stepIcons[first.kind] : HelpCircle
  const rarity = card.rarity ?? 'common'
  const rarityLabel = rarityLabels[rarity]
  const title = [rarityLabel, ...(card.sacrifice
    ? [`Poświęcenie · ${card.sacrifice.map(step => stepText(step, stats)).join(' · ')}`] : []), ...steps.flatMap(step => {
    switch (step.kind) {
      case 'status': return [statusDescription(step.status, step.amount, step.duration)]
      case 'cleanse': return ['Usuwa Truciznę, Osłabienie i Podatność.']
      case 'breakBlock': return ['Zmniejsza obronę przed wykonaniem następnego efektu.']
      case 'attack': return step.hits ? ['Obrona i modyfikatory działają na każde trafienie. Premia broni zwiększa pierwszy cios.'] : []
      default: return []
    }
  })].join(' · ')
  const content = <>
    <span className={styles.cardCost} title="Koszt energii">{card.cost}</span>
    <div className={styles.cardArt}><Art size={30} strokeWidth={1.45} /></div>
    <strong>{card.name}{upgradeLevel > 0 && <span className={styles.cardUpgrade}> +{upgradeLevel}</span>}</strong>
    <span className={styles.cardEffect}>{steps.map(step => stepText(step, stats)).join(' · ')}</span>
    {preview && <span className={styles.cardPreview}>{preview}</span>}
    {card.sacrifice && <span className={styles.cardLimit}>Poświęcenie</span>}
    {card.uses !== undefined && <span className={styles.cardLimit}>Użycia: {card.uses - used}/{card.uses}</span>}
  </>
  return action
    ? <button className={styles.card} data-effect={card.effect} data-card={card.id} data-rarity={rarity}
      aria-pressed={selected} disabled={disabled} onClick={action} title={title}>{content}</button>
    : <div className={styles.card} data-effect={card.effect} data-card={card.id} data-rarity={rarity} title={title}>{content}</div>
}
