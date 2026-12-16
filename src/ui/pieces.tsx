import { Archive, Circle, Crosshair, DoorOpen, Droplets, Flame, Heart, HelpCircle, Layers3, RotateCcw, Shield, Shirt, Skull, Sparkles, Sword, Swords, TriangleAlert, UserRound, Zap, type LucideIcon } from 'lucide-react'
import { statusLabels } from '../engine/effects'
import type { Card, Item, Rarity, RoomKind, Slot, Status, Statuses } from '../engine/types'
import { Hint } from './Hint'
import styles from './game.module.css'

export const roomIcons: Record<RoomKind, LucideIcon> = {
  entrance: DoorOpen, battle: Swords, rest: Flame, empty: Circle, boss: Skull, chest: Archive, npc: UserRound, trap: TriangleAlert, event: Sparkles,
}
export const roomLabels: Record<RoomKind, string> = {
  entrance: 'Wejście', battle: 'Walka', rest: 'Odpoczynek', empty: 'Pusta komnata', boss: 'Finał', chest: 'Skrzynia', npc: 'NPC', trap: 'Pułapka', event: 'Wydarzenie',
}
const cardIcons = { attack: Sword, block: Shield, heal: Heart, draw: Layers3, energy: Zap, status: Droplets, counter: RotateCcw }
const statusIcons = { poison: Droplets, weak: Sword, exposed: Crosshair, might: Zap }

export function statusDescription(status: Status, amount: number, turns: number) {
  const effect = {
    poison: `Cel traci ${amount} PŻ na początku swojej tury. Trucizna omija obronę, a kolejne dawki się kumulują.`,
    weak: `Ataki celu zadają o ${amount} mniej obrażeń.`,
    exposed: `Cel otrzymuje o ${amount} więcej obrażeń od ataków.`,
    might: `Ataki celu zadają o ${amount} więcej obrażeń.`,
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

export function CardFace({ card, action, disabled, used = 0, selected, stats, preview }: {
  card: Card; action?: () => void; disabled?: boolean; used?: number; selected?: boolean; stats?: { attack: number; defense: number }
  preview?: string
}) {
  const Art = card.status ? statusIcons[card.status] : cardIcons[card.effect]
  let text: string
  switch (card.effect) {
    case 'attack': {
      const damage = card.hits ? `${card.hits} × ${card.amount}` : card.amount
      text = `Atak za ${damage}${stats?.attack ? ` + ${stats.attack}` : ''} obr.${card.target === 'all' ? ' · wszyscy' : ''}`
      if (card.guard) text += ` · ${card.guard + (stats?.defense ?? 0)} obrony`
      if (card.piercing) text += ' · omija blok'
      break
    }
    case 'block':
      text = `${card.amount + (stats?.defense ?? 0)} obrony`
      if (card.riposte) text += ` · ${card.riposte} kontry`
      break
    case 'heal': text = `+${card.amount} PŻ`; break
    case 'draw': text = `Dobierz ${card.amount}`; break
    case 'energy': text = `+${card.amount} energii`; break
    case 'counter': text = `${card.amount} obr. przy ataku wroga`; break
    case 'status':
      text = `${statusLabels[card.status!]} ${card.amount} · ${card.duration} t.${card.target === 'self' ? ' · sobie' : card.target === 'all' ? ' · wszyscy' : ''}`
      break
  }
  const rarity = card.rarity ?? 'common'
  const rarityLabel = rarityLabels[rarity]
  const title = card.status ? `${rarityLabel} · ${statusDescription(card.status, card.amount, card.duration!)}` : rarityLabel
  const content = <>
    <span className={styles.cardCost} title="Koszt energii">{card.cost}</span>
    <div className={styles.cardArt}><Art size={30} strokeWidth={1.45} /></div>
    <strong>{card.name}</strong>
    <span className={styles.cardEffect}>{text}</span>
    {preview && <span className={styles.cardPreview}>{preview}</span>}
    {card.uses !== undefined && <span className={styles.cardLimit}>Użycia: {card.uses - used}/{card.uses}</span>}
  </>
  return action
    ? <button className={styles.card} data-effect={card.effect} data-card={card.id} data-rarity={rarity}
      aria-pressed={selected} disabled={disabled} onClick={action} title={title}>{content}</button>
    : <div className={styles.card} data-effect={card.effect} data-card={card.id} data-rarity={rarity} title={title}>{content}</div>
}
