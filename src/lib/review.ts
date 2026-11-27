// Полный разбор партии: Stockfish оценивает каждую позицию (MultiPV 2), по падению шансов на выигрыш
// ходы получают категории, из них считаются точность и приблизительный рейтинг игры.

import { Chess } from 'chess.js'
import type { Move, PieceSymbol } from 'chess.js'
import { Engine, scoreToCp } from '../engine/engine'
import type { EngineLine } from '../engine/engine'
import { matchOpening } from '../data/ecos'

export type MoveClass =
  | 'brilliant'
  | 'great'
  | 'best'
  | 'excellent'
  | 'good'
  | 'book'
  | 'inaccuracy'
  | 'mistake'
  | 'miss'
  | 'blunder'

export const CLASS_ORDER: MoveClass[] = [
  'brilliant',
  'great',
  'best',
  'excellent',
  'good',
  'book',
  'inaccuracy',
  'mistake',
  'miss',
  'blunder',
]

export const CLASS_META: Record<MoveClass, { label: string; symbol: string; color: string }> = {
  brilliant: { label: 'Бриллиантовый', symbol: '!!', color: '#22d3c5' },
  great: { label: 'Замечательный', symbol: '!', color: '#5aa9ff' },
  best: { label: 'Лучший', symbol: '★', color: '#5bd25c' },
  excellent: { label: 'Отличный', symbol: '✓', color: '#8fdc5a' },
  good: { label: 'Хороший', symbol: '✓', color: '#b6c26a' },
  book: { label: 'Дебютный', symbol: '♗', color: '#b9a37c' },
  inaccuracy: { label: 'Неточность', symbol: '?!', color: '#ffc94a' },
  mistake: { label: 'Ошибка', symbol: '?', color: '#ff9f43' },
  miss: { label: 'Упущено', symbol: '✗', color: '#ff7a7a' },
  blunder: { label: 'Грубая ошибка', symbol: '??', color: '#ff5b5b' },
}

export interface ReviewMove {
  ply: number // 1-based
  color: 'w' | 'b'
  san: string
  uci: string
  from: string
  to: string
  fenBefore: string
  fenAfter: string
  cls: MoveClass
  /** шансы на выигрыш (0..100) для ходившего: до хода при лучшей игре и после сыгранного хода */
  winBefore: number
  winAfter: number
  /** потеря шансов, процентные пункты */
  loss: number
  /** потеря в сантипешках (для рейтинга) */
  cpLoss: number
  bestSan: string | null
  bestUci: string | null
  /** сильнейший ответ соперника после этого хода (SAN) */
  replySan: string | null
  replyWinsMaterial: boolean
  /** мат в N ходов у лучшей линии (для ходившего) */
  mateIn: number | null
  comment: string
}

export interface SideStats {
  accuracy: number
  rating: number
  acpl: number
  counts: Record<MoveClass, number>
}

export interface GameInfo {
  white: string
  black: string
  whiteElo?: number
  blackElo?: number
  result: string
  eco?: string
  openingHeader?: string
}

export interface Review {
  info: GameInfo
  moves: ReviewMove[]
  /** оценка в сантипешках с точки зрения белых для позиций 0..n */
  evals: number[]
  white: SideStats
  black: SideStats
  opening: { name: string; plies: number; lesson?: string } | null
  depth: number
}

const PIECE_VALUE: Record<PieceSymbol, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 }

/** Шансы на выигрыш (0..100) по оценке в сантипешках (формула lichess). */
export function winPercent(cp: number): number {
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1)
}

function moveAccuracy(loss: number): number {
  return Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * loss) - 3.1669))
}

/** Приблизительная сила игры по средней потере в сантипешках за ход. */
export function ratingFromAcpl(acpl: number): number {
  return Math.round(Math.max(250, Math.min(2800, 3100 * Math.exp(-0.01 * acpl))) / 10) * 10
}

function material(chess: Chess, color: 'w' | 'b'): number {
  let sum = 0
  for (const row of chess.board()) {
    for (const p of row) if (p) sum += (p.color === color ? 1 : -1) * PIECE_VALUE[p.type]
  }
  return sum
}

function uciToMove(chess: Chess, uci: string): Move | null {
  try {
    return chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] })
  } catch {
    return null
  }
}

function uciToSan(fen: string, uci: string): string | null {
  const c = new Chess(fen)
  return uciToMove(c, uci)?.san ?? null
}

function emptyCounts(): Record<MoveClass, number> {
  return Object.fromEntries(CLASS_ORDER.map((c) => [c, 0])) as Record<MoveClass, number>
}

function lineCp(l: EngineLine): number {
  return scoreToCp(l.score)
}

export interface ParsedGame {
  info: GameInfo
  startFen: string
  moves: Move[]
}

export function parsePgn(pgn: string): ParsedGame {
  const loader = new Chess()
  try {
    loader.loadPgn(pgn)
  } catch (e) {
    const bad = e instanceof Error ? e.message.match(/Invalid move in PGN: (\S+)/)?.[1] : undefined
    throw new Error(bad ? `В записи партии неверный ход: ${bad}. Проверь, что PGN скопирован целиком.` : 'Не удалось прочитать запись партии. Вставь PGN целиком.')
  }
  const h = loader.header()
  const startFen = h.FEN && h.SetUp !== '0' ? h.FEN : new Chess().fen()
  const moves = loader.history({ verbose: true })
  if (moves.length === 0) throw new Error('В записи нет ходов')
  const info: GameInfo = {
    white: h.White ?? 'Белые',
    black: h.Black ?? 'Чёрные',
    whiteElo: h.WhiteElo ? Number(h.WhiteElo) : undefined,
    blackElo: h.BlackElo ? Number(h.BlackElo) : undefined,
    result: h.Result ?? '*',
    eco: h.ECO ?? undefined,
    openingHeader: openingFromEcoUrl(h.ECOUrl ?? undefined),
  }
  return { info, startFen, moves }
}

function openingFromEcoUrl(url?: string): string | undefined {
  if (!url) return undefined
  const slug = url.split('/openings/')[1]
  if (!slug) return undefined
  const words = slug.split('-').filter((w) => !/^\d/.test(w) && !w.includes('...'))
  return words.slice(0, 6).join(' ') || undefined
}

export interface ReviewOptions {
  depth?: number
  onProgress?: (done: number, total: number) => void
  signal?: { cancelled: boolean }
}

/** Главная функция: анализирует всю партию. */
export async function reviewGame(pgn: string, engine: Engine, opts: ReviewOptions = {}): Promise<Review> {
  const depth = opts.depth ?? 12
  const parsed = parsePgn(pgn)
  const { moves } = parsed
  const n = moves.length

  // позиции 0..n
  const fens: string[] = [parsed.startFen, ...moves.map((m) => m.after)]
  const lines: EngineLine[][] = []
  for (let i = 0; i <= n; i++) {
    if (opts.signal?.cancelled) throw new Error('cancelled')
    const chess = new Chess(fens[i])
    if (chess.isCheckmate()) {
      lines.push([{ multipv: 1, depth, score: { mate: 0 }, pv: [] }])
    } else if (chess.isDraw() || chess.isStalemate()) {
      lines.push([{ multipv: 1, depth, score: { cp: 0 }, pv: [] }])
    } else {
      lines.push(await engine.analyse(fens[i], { depth, multipv: i < n ? 2 : 1 }))
    }
    opts.onProgress?.(i + 1, n + 1)
  }

  // оценка позиции с точки зрения стороны, чей ход
  const cpTop = (i: number): number => {
    const chess = new Chess(fens[i])
    if (chess.isCheckmate()) return -1500
    const l = lines[i][0]
    return l ? lineCp(l) : 0
  }

  const evals = fens.map((fen, i) => (fen.split(' ')[1] === 'w' ? 1 : -1) * cpTop(i))

  const sans = moves.map((m) => m.san)
  const opening = matchOpening(sans)
  const bookPlies = opening?.plies ?? 0

  const topCp = (fen: string, ls: EngineLine[]) => (new Chess(fen).isCheckmate() ? -1500 : ls[0] ? lineCp(ls[0]) : 0)

  const build = (i: number, before: EngineLine[], after: EngineLine[], prev: ReviewMove | undefined): ReviewMove => {
    const m = moves[i]
    const mover = m.color
    const uci = m.from + m.to + (m.promotion ?? '')
    const best = before[0]
    const second = before[1]
    const bestUci = best?.pv[0] ?? null
    const cpBest = topCp(fens[i], before)

    // оценка сыгранного хода: если он совпал с линией MultiPV, берём её, иначе оценку следующей позиции
    let cpPlayed: number
    const matchLine = before.find((l) => l.pv[0] === uci)
    if (matchLine) cpPlayed = lineCp(matchLine)
    else cpPlayed = -topCp(fens[i + 1], after)
    if (new Chess(fens[i + 1]).isCheckmate()) cpPlayed = 1500

    const winBefore = winPercent(cpBest)
    const winAfter = winPercent(cpPlayed)
    const isBest = bestUci === uci
    const loss = isBest ? 0 : Math.max(0, winBefore - winAfter)
    const cpLoss = isBest ? 0 : Math.max(0, Math.min(cpBest - cpPlayed, 500))
    const secondGap = second ? winPercent(cpBest) - winPercent(lineCp(second)) : 0
    const mate = best?.score.mate !== undefined && best.score.mate > 0 ? best.score.mate : null

    // сильнейший ответ соперника
    const replyUci = after[0]?.pv[0] ?? null
    const replySan = replyUci ? uciToSan(fens[i + 1], replyUci) : null
    let replyWinsMaterial = false
    if (replyUci) {
      const sim = new Chess(fens[i + 1])
      const mb = material(sim, mover)
      if (uciToMove(sim, replyUci)) replyWinsMaterial = material(sim, mover) <= mb - 2
    }

    // категория
    let cls: MoveClass
    if (isBest) cls = 'best'
    else if (loss <= 2) cls = 'excellent'
    else if (loss <= 5) cls = 'good'
    else if (loss <= 10) cls = 'inaccuracy'
    else if (loss <= 20) cls = 'mistake'
    else cls = 'blunder'

    const isRecapture = !!prev && !!m.captured && prev.to === m.to
    if ((cls === 'best' || cls === 'excellent') && isBest && secondGap >= 12 && winBefore < 92 && !isRecapture) {
      cls = 'great'
    }
    if ((cls === 'best' || cls === 'excellent' || cls === 'great') && loss <= 2 && isSacrifice(fens[i], uci, after[0]?.pv ?? [], mover)) {
      const stillOk = winAfter >= 45
      const notTrivial = winBefore <= 96 || mate !== null
      if (stillOk && notTrivial) cls = 'brilliant'
    }
    if ((cls === 'inaccuracy' || cls === 'mistake') && prev && (prev.cls === 'mistake' || prev.cls === 'blunder') && winBefore >= 60) {
      cls = 'miss'
    }
    if (i < bookPlies && loss <= 10) cls = 'book'

    const mv: ReviewMove = {
      ply: i + 1,
      color: mover,
      san: m.san,
      uci,
      from: m.from,
      to: m.to,
      fenBefore: fens[i],
      fenAfter: fens[i + 1],
      cls,
      winBefore,
      winAfter,
      loss,
      cpLoss,
      bestSan: bestUci ? uciToSan(fens[i], bestUci) : null,
      bestUci,
      replySan,
      replyWinsMaterial,
      mateIn: mate,
      comment: '',
    }
    mv.comment = buildComment(mv, opening?.name ?? null)
    return mv
  }

  const out: ReviewMove[] = []
  for (let i = 0; i < n; i++) out.push(build(i, lines[i], lines[i + 1], out[i - 1]))

  // Второй проход: жертвы на малой глубине часто выглядят как ошибки. Проверяем такие ходы глубже.
  const deep = Math.min(depth + 4, 18)
  for (let i = 0; i < n; i++) {
    if (opts.signal?.cancelled) throw new Error('cancelled')
    const cur = out[i]
    if (cur.cls === 'brilliant' || cur.cls === 'book' || cur.loss > 25) continue
    if (!looksLikeSacrifice(fens[i], cur.uci, lines[i + 1][0]?.pv ?? [], cur.color)) continue
    const before2 = await engine.analyse(fens[i], { depth: deep, multipv: 2 })
    const after2 = new Chess(fens[i + 1]).isGameOver()
      ? lines[i + 1]
      : await engine.analyse(fens[i + 1], { depth: deep, multipv: 1 })
    const upd = build(i, before2, after2, out[i - 1])
    if (upd.cls === 'brilliant' || upd.loss < cur.loss - 2) {
      out[i] = upd
      if (i + 1 < n) out[i + 1] = build(i + 1, lines[i + 1], lines[i + 2], out[i])
    }
  }

  return {
    info: parsed.info,
    moves: out,
    evals,
    white: sideStats(out, 'w'),
    black: sideStats(out, 'b'),
    opening: opening ? { name: opening.name, plies: opening.plies, lesson: opening.lesson } : null,
    depth,
  }
}

/** Жертва: после хода и лучшей линии соперника (до 4 полуходов) ходящий теряет ≥2 пункта материала или получает мат. */
function isSacrifice(fenBefore: string, uci: string, replyPv: string[], mover: 'w' | 'b'): boolean {
  const sim = new Chess(fenBefore)
  const start = material(sim, mover)
  if (!uciToMove(sim, uci)) return false
  if (sim.isCheckmate()) return false // сам мат — не жертва
  let worst = 0
  for (const u of replyPv.slice(0, 6)) {
    if (!uciToMove(sim, u)) break
    worst = Math.min(worst, material(sim, mover) - start)
  }
  const final = material(sim, mover) - start
  // фигура должна остаться «отданной» к концу короткой линии (или привести к мату), а не вернуться разменом
  return worst <= -2 && (final <= -2 || sim.isCheckmate())
}

/** Грубая проверка «возможно, это жертва»: сразу после хода соперник по лучшей линии берёт материал. */
function looksLikeSacrifice(fenBefore: string, uci: string, replyPv: string[], mover: 'w' | 'b'): boolean {
  const sim = new Chess(fenBefore)
  const start = material(sim, mover)
  if (!uciToMove(sim, uci) || sim.isGameOver()) return false
  if (replyPv[0] && uciToMove(sim, replyPv[0])) return material(sim, mover) - start <= -2
  return false
}

function sideStats(moves: ReviewMove[], color: 'w' | 'b'): SideStats {
  const mine = moves.filter((m) => m.color === color)
  const counts = emptyCounts()
  for (const m of mine) counts[m.cls]++
  const played = mine.filter((m) => m.cls !== 'book')
  const accPool = mine.length ? mine : played
  const accuracy = accPool.length ? accPool.reduce((s, m) => s + moveAccuracy(m.loss), 0) / accPool.length : 0
  const acpl = played.length ? played.reduce((s, m) => s + m.cpLoss, 0) / played.length : 0
  return {
    accuracy: Math.round(accuracy * 10) / 10,
    acpl: Math.round(acpl),
    rating: ratingFromAcpl(acpl),
    counts,
  }
}

function pct(x: number) {
  return `${Math.round(x)}%`
}

function buildComment(m: ReviewMove, openingName: string | null): string {
  const best = m.bestSan ? `Лучше всего было ${m.bestSan}.` : ''
  const reply =
    m.replySan && m.cls !== 'best' && m.cls !== 'great' && m.cls !== 'brilliant'
      ? m.replyWinsMaterial
        ? ` Теперь соперник отвечает ${m.replySan} и выигрывает материал.`
        : ` Сильнейший ответ соперника: ${m.replySan}.`
      : ''
  switch (m.cls) {
    case 'brilliant':
      return m.mateIn
        ? `Бриллиантовый ход! Жертва материала ведёт к мату в ${m.mateIn}.`
        : 'Бриллиантовый ход! Вы жертвуете материал, и позиция от этого только выигрывает: движок подтверждает, что жертва верна.'
    case 'great':
      return 'Замечательный ход! Это единственный (или почти единственный) ход, который сохраняет позицию: другие продолжения заметно хуже.'
    case 'best':
      return 'Лучший ход: совпадает с выбором движка.'
    case 'excellent':
      return `Отличный ход, почти не уступает лучшему.${m.bestSan && m.bestSan !== m.san ? ` Движок предпочёл ${m.bestSan}.` : ''}`
    case 'good':
      return `Хороший ход, но можно было точнее. ${best}`.trim()
    case 'book':
      return openingName ? `Теоретический ход дебюта «${openingName}».` : 'Теоретический ход дебюта.'
    case 'inaccuracy':
      return `Неточность: вы теряете около ${pct(m.loss)} шансов. ${best}${reply}`.trim()
    case 'mistake':
      return `Ошибка: вы теряете около ${pct(m.loss)} шансов. ${best}${reply}`.trim()
    case 'miss':
      return `Упущенный шанс: соперник только что ошибся, а вы не воспользовались этим. ${best}${reply}`.trim()
    case 'blunder':
      return `Грубая ошибка: вы теряете около ${pct(m.loss)} шансов. ${best}${reply}`.trim()
  }
}

// ---------- кэш в localStorage ----------

const CACHE_INDEX = 'chess-academy:review-index'

function hash(s: string): string {
  let h = 5381
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0
  return (h >>> 0).toString(36)
}

export function cacheKey(pgn: string, depth: number) {
  return `chess-academy:review:${hash(pgn)}:${pgn.length}:${depth}`
}

export function loadCached(key: string): Review | null {
  try {
    const raw = localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as Review) : null
  } catch {
    return null
  }
}

export function saveCached(key: string, review: Review) {
  try {
    const idx: string[] = JSON.parse(localStorage.getItem(CACHE_INDEX) ?? '[]')
    const next = [key, ...idx.filter((k) => k !== key)]
    for (const old of next.slice(8)) localStorage.removeItem(old)
    localStorage.setItem(CACHE_INDEX, JSON.stringify(next.slice(0, 8)))
    localStorage.setItem(key, JSON.stringify(review))
  } catch {
    /* хранилище недоступно — не страшно */
  }
}
