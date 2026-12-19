import { controlNames } from '../src/engine/combat'
import type { ReactNode } from 'react'
import { ExperimentComparison } from './experiments'
import { statusLabels, strategyDescriptions, type Comparison, type ExperimentStatus } from './experiment'
import { statusLabels as combatStatusLabels } from '../src/engine/effects'
import type { Status } from '../src/engine/types'
import type { Strategy } from '../src/simulation/types'
import { fields, list, number, string, type Fields, type Group, type Report, type RunAnalysis } from './report'

export const tabs = ['Przegląd', 'Walka', 'Karty i talie', 'Ekonomia', 'Eksploracja', 'Jakość botów'] as const
export type Tab = typeof tabs[number]
type Props = { report: Report; group?: Group; runs?: RunAnalysis; path: string; detailStatus?: string; tab: Tab }

const locale = new Intl.NumberFormat('pl-PL', { maximumFractionDigits: 2 })
const format = (value: unknown) => number(value) === undefined ? string(value) ?? '—' : locale.format(number(value)!)
const pct = (value: unknown) => number(value) === undefined ? '—' : format(number(value)! * 100) + '%'
const ratio = (count: unknown, total: unknown) =>
  number(count) === undefined || number(total) === undefined ? '—' : format(count) + ' / ' + format(total)
const divide = (sum: unknown, total: unknown) => number(total) && number(sum) !== undefined ? number(sum)! / number(total)! : undefined
const interval = (value: unknown) => list(value).length === 2 ? list(value).map(pct).join(' – ') : '—'
const time = (value: unknown) => number(value) === undefined ? '—' : format(number(value)! / 1000) + ' s'
const missing = 'Brak danych'
const sorted = (value: unknown) => Object.entries(fields(value)).sort(([a], [b]) => a.localeCompare(b, 'pl'))
const configuration = (value: unknown) => Object.entries(fields(value)).map(([key, val]) =>
  key + ' — ' + (Array.isArray(val) ? val.map(format).join(' – ') : format(val))).join(' · ')
const outcomeName: Record<string, string> = { win: 'Zwycięstwo', defeat: 'Porażka', cycle: 'Cykl', stalled: 'Brak ruchu', invalid: 'Niedozwolona akcja', limit: 'Limit kroków' }

function Panel({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return <section className="panel"><h2>{title}</h2>{note && <p className="panel-note">{note}</p>}{children}</section>
}

function Tactics({ data }: { data: RunAnalysis['stats']['tactics'] }) {
  if (!data) return null
  return <Panel title="Cele walk i zakłócenia">
    <Table columns={['Cel poboczny', 'Sukcesy', 'Spotkania']}
      rows={Object.entries(data.objectives).map(([name, row]) => [name, row.successes, row.offered])} />
    <Table columns={['Efekt', 'Udane', 'Próby', 'Średnia szansa']}
      rows={Object.entries(data.controls).map(([kind, row]) =>
            [controlNames[kind as keyof typeof controlNames], row.successes, row.attempts, pct(row.expected / row.attempts)])} />
  </Panel>
}

function CombatMeasurements({ effects, levels }: { effects: unknown; levels: unknown }) {
  const effectNames: Record<string, string> = { attack: 'Trafienie', poison: 'Trafienie Trucizny', regeneration: 'Takt Regeneracji',
    block: 'Obrona', breakBlock: 'Niszczenie obrony', counter: 'Kontra', heal: 'Leczenie',
    cleanse: 'Oczyszczenie', draw: 'Dobranie', energy: 'Energia', support: 'Wsparcie sojusznika',
    summon: 'Przywołanie', objective: 'Uszkodzenie celu pobocznego', redirectHit: 'Przekierowane trafienie' }
  const effectsRows = sorted(effects)
  const levelRows = sorted(levels)
  return <>
    {effectsRows.length > 0 && <Panel title="Efekty bojowe" note="Łączna wywołana zmiana. Dla statusów jest to przyrost siły, a dla trafień i taktu Trucizny faktyczna utrata PŻ.">
      <Table columns={['Źródło', 'Efekt', 'Wystąpienia', 'Łączna zmiana', 'Pochłonięte przez obronę']} rows={effectsRows.map(([key, value]) => {
        const [side, kind, status] = key.split(':')
        const row = fields(value)
        const label = kind === 'status' ? 'Nałożenie · ' + (combatStatusLabels[status as Status] ?? status) : effectNames[kind] ?? kind
        return [side === 'hero' ? 'Bohater' : 'Wrogowie', label, format(row.occurrences), format(row.amount), format(row.blocked)]
      })} />
    </Panel>}
    {levelRows.length > 0 && <Panel title="Spotkania według poziomu" note="Klasyfikacja według najwyższego poziomu w początkowej grupie. Szczegóły składu są w tabeli spotkań.">
      <Table columns={['Najwyższy poziom', 'Walki', 'Wygrane', 'Śr. utrata PŻ', 'Śr. tury']} rows={levelRows.map(([level, value]) => {
        const row = fields(value)
        return [level, format(row.fights), pct(row.winRate), format(row.averageHpLost), format(row.averageTurns)]
      })} />
    </Panel>}
  </>
}

function CardPlays({ cards, cardName, runs }: {
  cards?: RunAnalysis['stats']['cards']; cardName: (id: string) => string; runs: number
}) {
  const rows = Object.entries(cards ?? {}).sort(([, a], [, b]) => b.uses - a.uses)
  const uses = rows.reduce((sum, [, card]) => sum + card.uses, 0)
  return <Table columns={['Karta', 'Zagrania', 'W ręce', 'Grywalna', '% obecności', '% grywalnych', 'Obr. / użycie', 'Wyprawy']} rows={
    rows.map(([id, card]) => [cardName(id), format(card.uses), format(card.available), format(card.playable),
      pct(card.playRate), pct(card.playableRate), format(card.damagePerUse), ratio(card.runsUsing, runs)])
  } empty={uses ? undefined : 'Brak zarejestrowanych zagrań'} />
}
function Table({ columns, rows, empty = missing }: { columns: string[]; rows: ReactNode[][]; empty?: string }) {
  if (!rows.length) return <p className="empty">{empty}</p>
  return <div className="table-scroll"><table><thead><tr>{columns.map(column => <th scope="col" key={column}>{column}</th>)}</tr></thead>
    <tbody>{rows.map((row, index) => <tr key={index}>{row.map((cell, col) => col === 0
      ? <th scope="row" key={col}>{cell}</th> : <td key={col}>{cell}</td>)}</tr>)}</tbody></table></div>
}

function Upgrades({ data, cardName, names }: {
  data: RunAnalysis['stats']['upgrades']; cardName: (id: string) => string; names?: unknown
}) {
  if (!data) return null
  const labels = new Map(list(names).map(entry => [fields(entry).id, fields(entry).name]))
  const upgradeName = (id: string) => string(labels.get(id)) ?? id
  const byCount = (value: Record<string, number>) => Object.entries(value).sort(([, a], [, b]) => b - a)
  return <>
    <Panel title="Ulepszenia kart">
      <Measures rows={[
        ['Okazje z harmonogramu', data.scheduled],
        ['Dostępne oferty', data.offered],
        ['Oferty w budżecie', data.affordable],
        ['Wykorzystane ulepszenia', data.applied],
        ['Złoto wydane na ulepszenia', data.spent],
        ['Udział ulepszeń na najczęściej ulepszanej kopii', data.runsApplying ? pct(data.largestCopyShare) : undefined,
          data.runsApplying + ' wypraw z co najmniej jednym ulepszeniem'],
        ['Zagrania ulepszonych kart', ratio(data.played, data.appearances), pct(data.playRate) + ' pojawień w ręce'],
        ['Udział ulepszonych kart w zagraniach', pct(data.playedShare)],
      ]} />
    </Panel>
    <div className="two">
      <Panel title="Ulepszane karty">
        <Table columns={['Definicja karty', 'Ulepszenia']} rows={byCount(data.byCard).map(([id, count]) => [cardName(id), format(count)])} />
      </Panel>
      <Panel title="Rodzaje ulepszeń">
        <Table columns={['Ulepszenie', 'Użycia']} rows={byCount(data.byUpgrade).map(([id, count]) => [upgradeName(id), format(count)])} />
      </Panel>
    </div>
    <Panel title="Liczba ulepszeń na kopii na koniec wyprawy">
      <Table columns={['Ulepszenia', 'Kopie']} rows={sorted(data.levels).map(([level, count]) => [level, format(count)])} />
    </Panel>
    <Panel title="Kombinacje ulepszeń" note="Definicja karty i zestaw ulepszeń opisują wariant kopii.">
      <Table columns={['Karta', 'Ulepszenia', 'Kopie na końcu', 'W ręce', 'Zagrania', '% obecności']}
        rows={[...data.combinations].sort((a, b) => b.copies - a.copies || b.uses - a.uses).map(row =>
          [cardName(row.card), row.upgrades.map(upgradeName).join(' · '), format(row.copies), format(row.available),
            format(row.uses), pct(row.playRate)])} />
    </Panel>
  </>
}

function Measures({ rows }: { rows: [string, unknown, string?][] }) {
  return <dl className="measures">{rows.map(([label, value, note]) => <div key={label}>
    <dt title={explanations[label]}>{label}{note && <small>{note}</small>}</dt><dd>{format(value)}</dd>
  </div>)}</dl>
}

const explanations: Record<string, string> = {
  'Przedział ufności 95%': 'Przedział Wilsona szacuje niepewność odsetka zwycięstw przy danej liczbie ukończonych wypraw.',
  'Anomalie techniczne': 'Cykl, brak legalnej komendy, odrzucona akcja lub limit kroków. Porażka w rozgrywce jest osobnym wynikiem.',
  'Czas wykonania serii': 'Czas obliczeń runnera dla tej serii.',
  'PŻ przed bossem': 'Zdrowie przy wejściu do finału. Próba obejmuje wyprawy, które do niego dotarły.',
  'Zakończone tury na wyprawę': 'Liczba komend kończących turę; zwycięstwo w trakcie tury nie dodaje takiej komendy.',
}

function Metric({ label, value, note, tone }: { label: string; value: unknown; note: string; tone?: string }) {
  return <div className="metric"><div title={explanations[label]}>{label}</div><strong className={tone}>{format(value)}</strong><small>{note}</small></div>
}

function Chart({ title, bins }: { title: string; bins?: RunAnalysis['charts']['hp'] }) {
  const max = Math.max(1, ...(bins ?? []).map(bin => bin.count))
  const n = bins?.reduce((sum, bin) => sum + bin.count, 0)
  return <Panel title={title} note={bins?.length ? 'Liczba wypraw w przedziale · n = ' + format(n) : undefined}>
    {!bins?.length ? <p className="empty">{missing}</p> : <div className="chart" role="list" aria-label={title}>
      {bins.map(bin => {
        const label = bin.from === bin.to ? format(bin.from) : format(bin.from) + '–' + format(bin.to)
        return <div className="bin" key={bin.from} role="listitem" aria-label={label + ' — ' + bin.count + ' wypraw'}>
          <div className="bin-track"><div className="bar" style={{ height: 100 * bin.count / max + '%' }}><span>{format(bin.count)}</span></div></div>
          <div className="bin-label">{label}</div>
        </div>
      })}
    </div>}
  </Panel>
}

function Distributions({ source }: { source: Fields }) {
  const names: Record<string, string> = { hpBeforeBoss: 'PŻ przed bossem', hpAtEnd: 'PŻ na końcu',
    endedTurns: 'Zakończone tury', damage: 'Utrata PŻ w walce', cards: 'Końcowa talia',
    rooms: 'Odwiedzone miejsca', goldLeft: 'Pozostałe złoto', goldSpent: 'Wydane złoto', purchases: 'Zakupy' }
  return <Panel title="Rozkłady wyników" note="Ukończone wyprawy. Każdy wiersz podaje własną liczebność.">
    <Table columns={['Miara', 'n', 'Min.', 'Q1', 'Mediana', 'Q3', 'Maks.', 'Średnia']}
      rows={Object.entries(names).flatMap(([key, label]) => {
        const stats = fields(source[key])
        return number(stats.n) === undefined ? [] : [[label, ...['n', 'min', 'q1', 'median', 'q3', 'max', 'mean'].map(key => format(stats[key]))]]
      })} />
  </Panel>
}

function PairTable({ title, base, pairs }: { title: string; base: string; pairs: [string, unknown][] }) {
  return <Panel title={title} note={'Wspólne seedy · punkt odniesienia: ' + base + ' · różnica PŻ: wariant minus punkt odniesienia'}>
    <Table columns={['Wariant', 'Ukończone pary', 'Wygrana tylko bazowa', 'Wygrana tylko wariantu', 'Te same miejsca', 'Śr. Δ PŻ']}
      rows={pairs.flatMap(([label, value]) => {
        const row = fields(value)
        return number(row.pairs) === undefined ? [] : [[label, ratio(row.completedPairs, row.pairs),
          ratio(row.baseOnlyWins, row.completedPairs), ratio(row.alternativeOnlyWins, row.completedPairs),
          ratio(row.sameVisitedSet, row.completedPairs), format(fields(row.finalHpDifference).mean)]]
      })} />
  </Panel>
}

function Groups({ report, group, title, names }: {
  report: Extract<Report, { kind: 'quality' }>; group: Group; title: string; names?: (name: string) => boolean
}) {
  const selected = report.groups.filter(row => row.section === group.section && (!names || names(row.name)))
  return <Panel title={title} note={(group.section === 'synthetic' ? 'Scenariusze syntetyczne. ' : 'Rzeczywista wyprawa. ') +
    'Procent i przedział Wilsona 95% liczone wśród ukończonych wypraw danej serii.'}>
    <Table columns={['Seria', 'Ukończone', 'Wygrane', 'Przedział 95%', 'PŻ stracone / walkę', 'Walki', 'Anomalie']}
      rows={selected.map(row => {
        const stats = fields(row.group.completed)
        const fights = fields(stats.fights)
        return [<span title={strategyDescriptions[row.name.replace('default-', '') as Strategy]?.detail}>{row.name}</span>, ratio(row.completed, row.total), row.completed ? pct(stats.winRate) : '—',
          row.completed ? interval(stats.winInterval95) : '—', number(fights.fights) ? format(fights.averageHpLost) : '—',
          format(fights.fights), format(row.total - row.completed)]
      })} />
  </Panel>
}

function Anomalies({ rows, count, note }: { rows: unknown[]; count?: number; note?: string }) {
  return <Panel title="Anomalie techniczne" note={note}>
    <Table columns={['Wynik', 'Seed mapy', 'Seed walki', 'Seed bota', 'Przyczyna']}
      rows={rows.map(value => {
        const row = fields(value)
        const scenario = fields(row.scenario ?? row)
        return [outcomeName[String(row.outcome)] ?? format(row.outcome), format(scenario.map),
          format(scenario.combat), format(scenario.bot), format(row.cause)]
      })} empty={count === 0 ? 'Nie odnotowano anomalii w tej próbie.' : missing} />
  </Panel>
}

function Quality({ report, group, runs, tab }: Props & { report: Extract<Report, { kind: 'quality' }>; group: Group }) {
  const { data } = report
  const cardName = (id: string) => report.cardNames?.[id] ?? id
  const series = group.group
  const stats = fields(series.completed)
  const fights = fields(stats.fights)
  const economy = fields(stats.economy)
  const dist = fields(series.distributions)
  const diagnostics = fields(series.diagnostics)
  const combat = fields(diagnostics.combat)
  const windows = number(combat.windows)
  const verified = number(combat.verifiedActual) ?? (windows ? 0 : undefined)
  const audit = (key: string) => number(combat[key]) ?? (windows ? 0 : undefined)
  const planning = fields(fields(series.all).planning)
  const observed = fields(series.observed)
  const observedCount = (key: string, denominator: unknown) => number(observed[key]) ?? (number(denominator) ? 0 : undefined)
  const shops = fields(series.visits)
  const total = group.total
  const n = group.completed
  const anomalies = total - n
  const winRate = n ? pct(stats.winRate) : '—'
  const distMean = (key: string) => fields(dist[key]).mean
  const distNote = (key: string) => 'n = ' + format(fields(dist[key]).n)
  const pairs = fields(data.productionPairs)
  const isProduction = group.section === 'production'
  const interactive = Boolean(data.experiment)
  const anomalyPanel = <Anomalies rows={list(series.anomalies)} count={anomalies} note={ratio(anomalies, total) + ' wszystkich uruchomień serii'} />

  if (tab === 'Przegląd') return <>
    <div className="metrics">
      <Metric label="Symulacje" value={total} note={ratio(n, total) + ' ukończonych'} />
      <Metric label="Zwycięstwa" value={winRate} note={ratio(group.wins, n) + ' ukończonych'} tone="good" />
      <Metric label="Porażki" value={group.defeats} note={ratio(group.defeats, n) + ' ukończonych'} />
      <Metric label="Przedział ufności 95%" value={n ? interval(stats.winInterval95) : '—'} note="Metoda Wilsona" />
      <Metric label="PŻ przed bossem" value={distMean('hpBeforeBoss')} note={distNote('hpBeforeBoss') + ' · średnia'} />
      <Metric label="PŻ na końcu" value={distMean('hpAtEnd')} note={distNote('hpAtEnd') + ' · średnia'} />
      <Metric label="Czas wykonania serii" value={time(series.elapsedMs)} note="Pomiar runnera" />
      <Metric label="Anomalie techniczne" value={anomalies} note={ratio(anomalies, total) + ' symulacji'} tone={anomalies ? 'warn' : 'good'} />
    </div>
    <div className="two"><Chart title="Końcowe zdrowie" bins={runs?.charts.hp} /><Chart title="Zdrowie przed bossem" bins={runs?.charts.beforeBoss} /></div>
    <div className="two">
      <Panel title="Przebieg wyprawy"><Measures rows={[
        ['Walki na wyprawę', divide(fights.fights, n), ratio(fights.fights, n) + ' walk / wypraw'],
        ['Zakończone tury na wyprawę', distMean('endedTurns'), distNote('endedTurns')],
        ['Odwiedzone miejsca', distMean('rooms'), distNote('rooms')],
        ['Rozmiar końcowej talii', distMean('cards'), distNote('cards')],
        ['Czas całego raportu', time(data.elapsedMs), format(data.runCount) + ' uruchomień w raporcie'],
      ]} /></Panel>
      {anomalyPanel}
    </div>
    <Distributions source={dist} />
  </>

  if (tab === 'Walka') return <>
    <div className="two"><Chart title="Utrata PŻ na wyprawę" bins={runs?.charts.damage} /><Chart title="Zakończone tury na wyprawę" bins={runs?.charts.turns} /></div>
    <Panel title="Spotkania" note="Wyniki botów w ukończonych wyprawach. Walki grupowane według zestawu przeciwników.">
      <Table columns={['Przeciwnicy', 'Walki', 'Wygrane', 'Śr. utrata PŻ', 'Śr. tury']} rows={sorted(series.byEncounter).map(([id, value]) => {
        const row = fields(value)
        return [id, format(row.fights), pct(row.winRate), format(row.averageHpLost), format(row.averageTurns)]
      })} />
    </Panel>
    <Tactics data={runs?.stats.tactics} />
    <CombatMeasurements effects={series.effects ?? runs?.stats.effects} levels={series.enemyLevels ?? runs?.stats.enemyLevels} />
    <div className="two">
      <Panel title="Przyczyny porażek" note={format(group.defeats) + ' porażek w serii'}>
        <Table columns={['Przyczyna', 'Porażki']} rows={sorted(runs?.stats.deaths).map(([id, count]) => [id, ratio(count, group.defeats)])}
          empty={group.defeats === 0 ? 'Brak porażek w serii.' : missing} />
      </Panel>
      <Panel title="Walka w wybranej serii"><Measures rows={[
        ['Wygrane walki', number(fights.fights) ? pct(fights.winRate) : undefined, format(fights.fights) + ' walk'],
        ['Utrata PŻ na walkę', number(fights.fights) ? fights.averageHpLost : undefined, format(fights.fights) + ' walk'],
        ['Tury na walkę', number(fights.fights) ? fights.averageTurns : undefined, format(fights.fights) + ' walk'],
      ]} /></Panel>
    </div>
    {isProduction && !interactive && <PairTable title="Planer i polityka zachłanna" base="competent (planner)" pairs={[['greedy-combat', data.greedyPairs]]} />}
    <Groups report={report} group={group} title="Wyniki polityk i wariantów" />
  </>

  if (tab === 'Karty i talie') {
    const cards = Object.entries(runs?.stats.cards ?? {}).sort(([, a], [, b]) => b.uses - a.uses)
    const uses = cards.reduce((sum, [, card]) => sum + card.uses, 0)
    const offerDecisions = observed.cardOfferDecisions
    const scored = fields(data.skippedRewards)
    return <>
      <div className="two">
        <Chart title="Rozmiar końcowej talii" bins={runs?.charts.deck} />
        <Panel title="Rozmiar końcowej talii a wynik" note="Ukończone wyprawy. Rozmiar zmierzony na końcu.">
          <Table columns={['Kart', 'Wygrane / wyprawy', '% wygranych']} rows={(runs?.decks ?? []).map(([size, row]) =>
            [format(size), ratio(row.wins, row.runs), pct(divide(row.wins, row.runs))])} />
        </Panel>
      </div>
      <div className="two">
        <Panel title="Nagrody i koncentracja zagrań" note="Decyzje o darmowych kartach liczone na podstawie obserwacji bota.">
          <Measures rows={[
            ['Przyjęte darmowe karty', ratio(observedCount('freeCardsTaken', offerDecisions), offerDecisions)],
            ['Pominięcia darmowych kart', ratio(observedCount('freeCardSkips', offerDecisions), offerDecisions)],
            ['Ponowne zagrania tej samej kopii w walce', ratio(observedCount('repeatInstancePlays', observed.cardPlays), observed.cardPlays)],
            ['Udział trzech najczęściej granych kart', pct(divide(cards.slice(0, 3).reduce((sum, [, card]) => sum + card.uses, 0), uses)), format(uses) + ' zagrań w ukończonych wyprawach'],
            ...(isProduction && group.name === 'competent' ? [
              ['Ocenione pominięte oferty', scored.scored, 'Najlepsza karta z każdej ocenionej oferty'],
              ['Ujemna ocena przed progiem akceptacji', ratio(scored.negativeRawGain, scored.scored)],
            ] as [string, unknown, string?][] : []),
          ]} />
        </Panel>
      </div>
      <Panel title="Zagrania względem dostępności" note="Kopia liczy się raz na pojawienie w ręce. Grywalna kopia była dostępna przy wystarczającej energii.">
        <CardPlays cards={runs?.stats.cards} cardName={cardName} runs={n} />
      </Panel>
      <Upgrades data={runs?.stats.upgrades} cardName={cardName}
        names={fields(fields(fields(data.experiment).effective).upgrades).pool} />
      {runs?.stats.progression && <Panel title="Rozwój w wyprawie">
        <Table columns={['Miara', 'Liczba']} rows={[
          ...Object.entries(runs.stats.progression.finalEnergy).map(([energy, total]) => [
            `Wyprawy zakończone z ${energy} energii na turę`, format(total),
          ]),
          ...Object.entries(runs.stats.progression.sacrifices).map(([id, total]) => [
            `Poświęcenia · ${cardName(id)}`, format(total),
          ]),
        ]} />
      </Panel>}
      {!interactive && (isProduction ? <PairTable title="Polityka darmowych nagród" base="competent" pairs={['take-more', 'skip-free'].map(id => [id, pairs[id]])} /> : <>
        <Groups report={report} group={group} title="Syntetyczne warianty talii" names={name => /^(fixed|controlled|starter)-/.test(name)} />
        <PairTable title="Stały rozmiar talii" base="fixed-5" pairs={sorted(data.fixedPairsWithFive).map(([size, row]) => ['fixed-' + size, row])} />
        <PairTable title="Talia ze wspólnym rdzeniem" base="pierwsza talia w nazwie pary" pairs={sorted(data.controlledPairs)} />
      </>)}
    </>
  }

  if (tab === 'Ekonomia') {
    const quotes = shops.quotes
    const scored = isProduction ? ['competent', 'save', 'spend'].includes(group.name)
      : ['branching', 'branching-low-resources'].includes(group.name)
    const purchases = runs?.stats.purchases
    return <>
      <div className="metrics three">
        <Metric label="Zdobyte złoto" value={economy.averageGoldEarned} note={'Średnia · n = ' + format(n)} />
        <Metric label="Wydane złoto" value={economy.averageGoldSpent} note={'Średnia · n = ' + format(n)} />
        <Metric label="Pozostałe złoto" value={economy.averageGoldLeft} note={'Średnia · n = ' + format(n)} />
      </div>
      <div className="two">
        <Panel title="Zakupy"><Measures rows={[
          ['Zakupy na wyprawę', distMean('purchases'), distNote('purchases')],
          ['Leczenie', purchases?.averageHeal, 'Średnia · n = ' + format(n)],
          ['Karty', purchases?.averageCards, 'Średnia · n = ' + format(n)],
          ['Przedmioty', purchases?.averageItems, 'Średnia · n = ' + format(n)],
          ['Usunięcia kart', purchases?.averageRemovals, 'Średnia · n = ' + format(n)],
        ]} /></Panel>
        <Panel title="Atrakcyjność i powtarzalność ofert" note="Pozycje oferty liczone raz na obserwowaną wizytę. Korzyść pochodzi z oceny polityki."><Measures rows={[
          ['Obserwowane wizyty', shops.observedVisits],
          ['Oferty dostępne do kupienia', ratio(number(shops.affordable) ?? (number(quotes) ? 0 : undefined), quotes)],
          ['Dodatnia korzyść przed ceną', scored ? ratio(number(shops.benefitBeforePrice) ?? 0, quotes) : missing],
          ['Dodatnia korzyść po cenie', scored ? ratio(number(shops.benefitAfterPrice) ?? 0, quotes) : missing],
          ['Kupione pozycje', ratio(number(shops.bought) ?? (number(quotes) ? 0 : undefined), quotes)],
          ['Unikalne asortymenty w obrębie wypraw', ratio(observed.uniqueAssortmentsPerRun, observed.runsWithShop), 'Suma unikalnych zestawów / wyprawy z handlarzem'],
        ]} /></Panel>
      </div>
      {isProduction && !interactive && <PairTable title="Eksperymenty zakupowe" base="competent" pairs={['save', 'spend'].map(id => [id, pairs[id]])} />}
    </>
  }

  if (tab === 'Eksploracja') return <>
    <div className="two">
      <Chart title="Odwiedzone miejsca na wyprawę" bins={runs?.charts.rooms} />
      <Panel title="Trasy i odnogi" note={'Obserwacje z ' + format(total) + ' uruchomień serii.'}><Measures rows={[
        ['Odwiedzone miejsca', distMean('rooms'), distNote('rooms')],
        ['Odwiedzona cała mapa', ratio(observed.allMapVisited, total)],
        ['Odwiedzone komnaty boczne', ratio(observed.sideRoomsVisited, observed.availableSideRooms)],
        ['Rozwidlenia główna trasa / odnoga', ratio(observed.observedMainSideForks, observed.observedForks)],
        ['Rozwidlenia z dostępnym leczeniem', ratio(observed.forksWithAid, observed.observedMainSideForks)],
        ['Wyprawy z powtórzeniami przejść', ratio(runs?.repeatedMoves.length, total)],
        ['Wyprawy zakończone cyklem', ratio(number(fields(fields(series.all).outcomes).cycle) ?? 0, total)],
      ]} /></Panel>
    </div>
    {!interactive && (isProduction ? <PairTable title="Dodatkowa eksploracja" base="competent" pairs={['explore-all', 'legacy'].map(id => [id, pairs[id]])} />
      : <PairTable title="Dodatkowa eksploracja w scenariuszach syntetycznych" base="odpowiadająca grupa bez explore-all"
        pairs={report.groups.filter(row => row.section === 'synthetic' && row.group.explorePairs).map(row => [row.name + '-explore-all', row.group.explorePairs])} />)}
    <Panel title="Realizacja celów" note={format(n) + ' ukończonych wypraw · wyniki misji według identyfikatora'}>
      <Table columns={['Cel', 'Zaoferowany', 'Przyjęty', 'Ukończony', 'Wygasły']} rows={Object.entries(runs?.stats.quests ?? {}).map(([id, quest]) =>
        [id, ratio(quest.offered, n), ratio(quest.accepted, quest.offered), ratio(quest.complete, quest.accepted), ratio(quest.expired, quest.accepted)])}
        empty={runs ? 'Nie odnotowano misji w tej serii.' : missing} />
    </Panel>
    <Panel title="Przykładowe trasy" note="Kolejność pierwszych odwiedzin, do ośmiu uruchomień z zapisu. Powroty do komnat są pominięte.">
      <Table columns={['Seed mapy', 'Kolejność miejsc']} rows={(runs?.visited ?? []).map(row =>
        [format(row.map), <span className="route">{row.rooms.join(' → ')}</span>])} />
    </Panel>
    {anomalyPanel}
  </>

  return <>
    <div className="two">
      <Panel title="Diagnostyka walki" note="Jednostką audytu jest fragment walki. Audyt obejmuje podzbiór wypraw.">
        <Measures rows={[
          ['Wyprawy objęte audytem', ratio(diagnostics.assessedRuns, total)],
          ['Fragmenty ze zweryfikowanym przebiegiem', ratio(verified, windows)],
          ['Fragmenty bez weryfikacji przebiegu', ratio(windows !== undefined && verified !== undefined ? windows - verified : undefined, windows)],
          ['Fragmenty z pełnym pokryciem', ratio(audit('fullyCovered'), windows)],
          ['Świadkowie pominiętej wygranej', ratio(audit('proof_win'), audit('winAvailable')), 'Wśród zweryfikowanych fragmentów z wykrytą możliwością wygranej'],
          ['Możliwe do uniknięcia zgony', ratio(audit('proof_survive'), audit('survivalAvailable')), 'Wśród zweryfikowanych fragmentów z wykrytą możliwością przeżycia'],
          ['Błędy jednoznaczne', ratio(audit('clearError'), verified)],
        ]} />
      </Panel>
      <Panel title="Limity i decyzje poza walką">
        <Measures rows={[
          ['Limit diagnostyki', ratio(audit('limited'), windows), 'Fragmenty walki'],
          ['Limit planera', ratio(planning.limited, planning.decisions), 'Decyzje planera'],
          ['Średnia liczba stanów planera', planning.averageStates, format(planning.decisions) + ' decyzji'],
          ['Zdominowane decyzje poza walką', ratio(observedCount('dominatedExpedition', observed.expeditionDecisions), observed.expeditionDecisions)],
        ]} />
      </Panel>
    </div>
    <Groups report={report} group={group} title="Porównanie serii w raporcie" />
    {anomalyPanel}
  </>
}

function Balance({ report, tab }: Props & { report: Extract<Report, { kind: 'balance' }> }) {
  const { data, details } = report
  const cardName = (id: string) => report.cardNames?.[id] ?? id
  const holdout = fields(data.holdout)
  const n = number(holdout.simulations)
  const results = fields(holdout.outcomes)
  const wins = number(results.win) ?? (n ? 0 : undefined)
  const defeats = number(results.defeat) ?? (n ? 0 : undefined)
  const fights = fields(holdout.fights)
  const economy = fields(holdout.economy)
  const exceptions = list(data.examples).filter(example => !['win', 'defeat'].includes(String(fields(example).outcome)))
  const cycles = fields(data.resourceCheck).cycles
  const strategies = <Panel title="Strategie na zbiorze holdout" note="Wiersze obejmują także strategię losową. Miary główne korzystają z podzbioru bez strategii losowej.">
    <Table columns={['Strategia', 'Wyprawy', '% wygranych', '% dotarcia do bossa']} rows={sorted(data.byStrategy).map(([id, value]) => {
      const row = fields(value)
      return [<span title={strategyDescriptions[id as Strategy]?.detail}>{strategyDescriptions[id as Strategy]?.name ?? id}</span>, format(row.simulations), pct(row.winRate), pct(row.bossRate)]
    })} />
  </Panel>
  const anomalies = <Anomalies rows={exceptions} note={'Przykłady z raportu. Wykryte cykle: ' + format(cycles) + '.'} />
  if (tab === 'Przegląd') return <>
    <div className="metrics">
      <Metric label="Symulacje w raporcie" value={data.simulations} note={'Próba główna · n = ' + format(n)} />
      <Metric label="Zwycięstwa" value={n ? pct(holdout.winRate) : undefined} note={ratio(wins, n) + ' ukończonych'} tone="good" />
      <Metric label="Porażki" value={defeats} note={ratio(defeats, n) + ' ukończonych'} />
      <Metric label="Przedział ufności 95%" value={n ? interval(holdout.winInterval95) : '—'} note="Metoda Wilsona" />
    </div>
    <div className="two">
      <Panel title="Przebieg wyprawy" note={'Ukończone wyprawy głównej próby holdout · n = ' + format(n)}>
        <Measures rows={[
          ['Walki na wyprawę', divide(fights.fights, n), ratio(fights.fights, n) + ' walk / wypraw'],
          ['Odwiedzone miejsca', n ? holdout.averageRooms : undefined],
          ['PŻ przed bossem i na końcu', missing],
          ['Tury na wyprawę i rozmiar końcowej talii', missing],
          ['Czas wykonania i rozkłady wypraw', missing],
        ]} />
      </Panel>
      <Panel title="Kryteria balansu">
        <Measures rows={[
          ['Docelowa wygrywalność', list(fields(data.targets).winRate).length ? interval(fields(data.targets).winRate) : undefined],
          ['Rozpiętość wygrywalności talii', pct(data.deckGap)],
          ['Dopuszczalna rozpiętość', pct(fields(data.targets).maxDeckGap)],
        ]} />
        {list(data.unresolved).length > 0 && <ul className="messages">{list(data.unresolved).map((reason, i) => <li key={i}>{format(reason)}</li>)}</ul>}
      </Panel>
    </div>
    {anomalies}
  </>
  if (tab === 'Walka') return <>
    <div className="two">
      <Panel title="Walka w próbie holdout"><Measures rows={[
        ['Walki', fights.fights],
        ['Wygrane walki', number(fights.fights) ? pct(fights.winRate) : undefined],
        ['Śr. utrata PŻ', number(fights.fights) ? fights.averageHpLost : undefined],
        ['Śr. liczba tur', number(fights.fights) ? fights.averageTurns : undefined],
      ]} /></Panel>
      <Panel title="Przyczyny porażek" note={format(defeats) + ' porażek w głównej próbie holdout'}>
        <Table columns={['Przyczyna', 'Porażki']} rows={sorted(details?.deaths).map(([id, count]) => [id, ratio(count, defeats)])}
          empty={details && defeats === 0 ? 'Brak porażek w próbie.' : missing} />
      </Panel>
    </div>
    <CombatMeasurements effects={details?.effects} levels={details?.enemyLevels} />
    {strategies}
  </>
  if (tab === 'Karty i talie') return <>
    <Panel title="Warianty talii startowych" note="Osobny benchmark raportu prepare. Każdy wariant ma własny mianownik.">
      <Table columns={['Kart', 'Symulacje', '% wygranych', 'Przedział 95%', 'Talie startowe']} rows={sorted(data.decks).map(([id, value]) => {
        const row = fields(value)
        return [id, format(row.simulations), pct(row.winRate), interval(row.winInterval95),
          list(row.starters).map(starter => format(fields(starter).id) + ' (' + list(fields(starter).cards).map(card => cardName(String(card))).join(', ') + ')').join(' · ') || '—']
      })} />
    </Panel>
    <Panel title="Zagrania w próbie holdout" note={'Ukończone wyprawy · n = ' + format(n)}>
      <CardPlays cards={details?.cards} cardName={cardName} runs={n ?? 0} />
    </Panel>
    <Tactics data={details?.tactics} />
    <Upgrades data={details?.upgrades} cardName={cardName} />
    {Boolean(details?.cardRewards?.offered) && <p className="notice">
      Pominięte darmowe nagrody karciane · {pct(details?.cardRewards.skipRate)} z {format(details?.cardRewards.offered)} ofert.
    </p>}
  </>
  if (tab === 'Ekonomia') return <Panel title="Złoto i zakupy w próbie holdout" note={'Średnie na ukończoną wyprawę · n = ' + format(n)}>
    <Measures rows={[
      ['Zdobyte złoto', n ? economy.averageGoldEarned : undefined],
      ['Wydane złoto', n ? economy.averageGoldSpent : undefined],
      ['Pozostałe złoto', n ? economy.averageGoldLeft : undefined],
      ['Przedmioty', details?.purchases.averageItems ?? (n ? economy.averageItemsBought : undefined)],
      ['Karty', details?.purchases.averageCards],
      ['Leczenie', details?.purchases.averageHeal],
      ['Usunięcia kart', details?.purchases.averageRemovals],
      ['Oferty i eksperymenty zakupowe', missing],
    ]} />
  </Panel>
  if (tab === 'Eksploracja') return <>
    <Panel title="Eksploracja i cele w próbie holdout" note={'Ukończone wyprawy · n = ' + format(n)}>
      <Measures rows={[
        ['Odwiedzone miejsca', n ? holdout.averageRooms : undefined, 'Średnia na wyprawę'],
        ['Dotarcie do bossa', n ? pct(holdout.bossRate) : undefined],
        ['Wybór tras i efekty dodatkowej eksploracji', missing],
      ]} />
      <Table columns={['Cel', 'Zaoferowany', 'Przyjęty', 'Ukończony', 'Wygasły']} rows={Object.entries(details?.quests ?? {}).map(([id, row]) =>
        [id, ratio(row.offered, n), ratio(row.accepted, row.offered), ratio(row.complete, row.accepted), ratio(row.expired, row.accepted)])} />
    </Panel>
    {anomalies}
  </>
  const planning = fields(holdout.planning)
  return <>
    <Panel title="Pokrycie diagnostyki"><Measures rows={[
      ['Zweryfikowane i niezweryfikowane fragmenty', missing],
      ['Pominięte wygrane i możliwe do uniknięcia zgony', missing],
      ['Limit planera w próbie holdout', ratio(planning.limited, planning.decisions)],
    ]} /></Panel>
    {strategies}{anomalies}
  </>
}

export function Dashboard(props: Props) {
  const { group, report, runs, path, detailStatus } = props
  const { data } = report
  const experiment = fields(data.experiment)
  const experimentInput = fields(experiment.input)
  const experimentStatus = statusLabels[experiment.status as ExperimentStatus]
  const sample = fields(data.sample)
  const holdout = fields(data.holdout)
  const failedRun = report.kind === 'balance' && number(holdout.simulations) === undefined
  const issueExamples = list(data.examples).filter(example => !['win', 'defeat'].includes(String(fields(example).outcome)))
  const technical = group ? group.total - group.completed ? 'Wykryto anomalie' : 'Bez anomalii w serii'
    : failedRun ? 'Przerwane przygotowanie' : issueExamples.length || number(fields(data.resourceCheck).cycles)
      ? 'Wykryto anomalie' : data.status === 'PASS' ? 'Bez zgłoszonych anomalii' : 'Brak zgłoszonych anomalii'
  const seeds = group && fields(fields(data.seeds)[group.section])
  const scope = experiment.id ? 'Eksperyment' : group ? group.section === 'synthetic' ? 'Scenariusz syntetyczny' : 'Rzeczywista wyprawa' : 'Główna próba holdout'
  return <>
    <div className="context">
      <div className="badges">
        <span className="badge">{scope}</span>
        {experimentStatus && <span className={'badge ' + (experiment.status === 'completed' ? 'good' : 'warn')}>{experimentStatus} · {ratio(experiment.completed, experiment.total)}</span>}
        {(!experiment.id || group) && <span className={'badge ' + (technical.startsWith('Bez') || technical.startsWith('Brak') ? 'good' : 'warn')}>{technical}</span>}
        {report.kind === 'balance' && <span className={'badge ' + (failedRun ? '' : data.status === 'PASS' ? 'good' : 'warn')}>
          Kryteria balansu · {failedRun ? 'brak oceny' : format(data.status)}
        </span>}
      </div>
      {Boolean(experiment.id) && <div className="experiment-summary"><strong>{format(experiment.name)}</strong>
        <span>{strategyDescriptions[experimentInput.strategy as Strategy]?.name} · {time(experiment.elapsedMs)}</span></div>}
      <details className="report-context">
        <summary>Szczegóły raportu</summary>
      <div className="source">Źródło <code>reports/{path}</code>{runs && !experiment.id && <> · <code>runs.jsonl</code></>}{report.kind === 'balance' && report.details && <> · <code>balance-details.json</code></>}</div>
      {group && <div className="source">
        {seeds && number(seeds.start) !== undefined && <>Pula seedów mapy od {format(seeds.start)} · {format(seeds.count)} seedów · </>}
        {format(group.total)} uruchomień serii{data.node ? ' · Node ' + format(data.node) : ''}
        {list(group.group.initialDeck).length > 0 && ' · talia: ' + list(group.group.initialDeck).map(value => report.cardNames?.[String(value)] ?? format(value)).join(', ')}
      </div>}
      {runs && <div className="source">Strategia / walka / wyprawa / stała talia · {runs.policies.map(([policy, count]) => policy + ' (' + count + ')').join(' · ')}
        {runs.sampleSeeds && <> · pierwsza trójka seedów <code>{runs.sampleSeeds.map}/{runs.sampleSeeds.combat}/{runs.sampleSeeds.bot}</code></>}
      </div>}
      {report.kind === 'balance' && <div className="source">
        Seed treningu {format(sample.trainSeed)} · seed holdout {format(sample.holdoutSeed)} · holdout {format(sample.holdout)} ·
        główna próba bez strategii losowej {format(sample.competentHoldout)} · {configuration(sample.policies) || 'polityki — brak metadanych'}
      </div>}
      {Boolean(experiment.id) && <div className="source">
        {list(experiment.changed).length ? list(experiment.changed).map(value => {
          const change = fields(value)
          return format(change.label) + ' ' + format(change.base) + ' → ' + format(change.value)
        }).join(' · ') : 'Parametry bazowe'}
      </div>}
      </details>
    </div>
    {Boolean(experiment.id) && experiment.status !== 'completed' && <p className="notice" role="status">
      {format(experiment.error ?? experimentStatus)}. {group ? 'Wyświetlono dostępne wyniki częściowe.' : 'Brak wyników do analizy.'}
    </p>}
    {(detailStatus || (report.kind === 'balance' && report.detailStatus)) && <p className="notice" role="status">{detailStatus ?? (report.kind === 'balance' && report.detailStatus)}</p>}
    {props.tab === 'Przegląd' && Array.isArray(experiment.comparison) && <ExperimentComparison rows={experiment.comparison as Comparison[]} />}
    {report.kind === 'quality' && group && <Quality {...props} report={report} group={group} />}
    {report.kind === 'balance' && <Balance {...props} report={report} />}
  </>
}
