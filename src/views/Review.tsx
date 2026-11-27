import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Board, HL_YELLOW } from '../components/Board'
import { Engine } from '../engine/engine'
import { fetchRecentGames } from '../lib/chesscom'
import type { GameSummary } from '../lib/chesscom'
import { CLASS_META, CLASS_ORDER, cacheKey, loadCached, reviewGame, saveCached, winPercent } from '../lib/review'
import type { MoveClass, Review as ReviewData, ReviewMove, SideStats } from '../lib/review'
import type { ProgressApi } from '../lib/storage'

interface Props {
  progress: ProgressApi
  /** Партия, пришедшая из другого экрана (например, из профиля) */
  initial?: { pgn: string; color?: 'white' | 'black' } | null
  onOpenOpening: (id: string) => void
}

// «Опера Морфи» (Париж, 1858): Морфи против герцога Брауншвейгского и графа Изуара, партия-классика с жертвой ферзя
const SAMPLE_PGN = `[Event "Paris Opera"]
[Site "Paris FRA"]
[Date "1858.??.??"]
[White "Paul Morphy"]
[Black "Duke Karl / Count Isouard"]
[Result "1-0"]

1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7 8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7 14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8# 1-0`

const DEPTHS = [
  { depth: 10, label: 'Быстро' },
  { depth: 12, label: 'Обычно' },
  { depth: 15, label: 'Глубоко' },
]

const BAD: MoveClass[] = ['inaccuracy', 'mistake', 'miss', 'blunder']

type Phase = 'pick' | 'running' | 'result'

export function Review({ progress, initial, onOpenOpening }: Props) {
  const [phase, setPhase] = useState<Phase>('pick')
  const [review, setReview] = useState<ReviewData | null>(null)
  const [orientation, setOrientation] = useState<'white' | 'black'>('white')
  const [pgnText, setPgnText] = useState('')
  const [depth, setDepth] = useState(12)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState({ n: 0, total: 1 })
  const [games, setGames] = useState<GameSummary[]>([])
  const [loadingGames, setLoadingGames] = useState(false)
  const [gamesError, setGamesError] = useState<string | null>(null)
  const engineRef = useRef<Engine | null>(null)
  const cancelRef = useRef({ cancelled: false })
  const user = progress.progress.chesscomUser

  // при смене экрана (выбор → анализ → результат) возвращаемся к началу страницы, иначе она «съезжает» вниз
  useEffect(() => {
    window.scrollTo(0, 0)
    document.querySelector('.main')?.scrollTo?.(0, 0)
  }, [phase])

  useEffect(() => {
    return () => {
      cancelRef.current.cancelled = true
      engineRef.current?.destroy()
      engineRef.current = null
    }
  }, [])

  const start = useCallback(
    async (pgn: string, color: 'white' | 'black' = 'white') => {
      setError(null)
      setOrientation(color)
      const key = cacheKey(pgn, depth)
      const cached = loadCached(key)
      if (cached) {
        setReview(cached)
        setPhase('result')
        return
      }
      cancelRef.current = { cancelled: false }
      setDone({ n: 0, total: 1 })
      setPhase('running')
      try {
        engineRef.current ??= new Engine({ Hash: 32 })
        const r = await reviewGame(pgn, engineRef.current, {
          depth,
          signal: cancelRef.current,
          onProgress: (n, total) => setDone({ n, total }),
        })
        saveCached(key, r)
        progress.addXp(10)
        setReview(r)
        setPhase('result')
      } catch (e) {
        if (cancelRef.current.cancelled) return
        engineRef.current?.destroy()
        engineRef.current = null
        setError(e instanceof Error ? e.message : 'Не удалось разобрать партию')
        setPhase('pick')
      }
    },
    [depth, progress],
  )

  // партия, открытая из профиля
  const startedFor = useRef<string | null>(null)
  useEffect(() => {
    if (initial && startedFor.current !== initial.pgn) {
      startedFor.current = initial.pgn
      void start(initial.pgn, initial.color)
    }
  }, [initial, start])

  const loadGames = async () => {
    setLoadingGames(true)
    setGamesError(null)
    try {
      setGames(await fetchRecentGames(user, 20))
    } catch (e) {
      setGamesError(e instanceof Error ? e.message : 'Не удалось загрузить партии')
    } finally {
      setLoadingGames(false)
    }
  }

  const cancel = () => {
    cancelRef.current.cancelled = true
    engineRef.current?.destroy()
    engineRef.current = null
    setPhase('pick')
  }

  if (phase === 'running') {
    return (
      <>
        <h1 className="page-title">Разбираю партию…</h1>
        <p className="page-sub">Stockfish проверяет каждую позицию: в браузере это занимает от четверти минуты до пары минут.</p>
        <div className="card" style={{ maxWidth: 560 }}>
          <div className="row" style={{ justifyContent: 'space-between', marginBottom: 10 }}>
            <span className="phase-tag">Позиция {Math.min(done.n, done.total)} из {done.total}</span>
            <span className="spinner" />
          </div>
          <div className="meter"><div style={{ width: `${(done.n / done.total) * 100}%` }} /></div>
          <button className="btn ghost sm" style={{ marginTop: 18 }} onClick={cancel}>Отмена</button>
        </div>
      </>
    )
  }

  if (phase === 'result' && review) {
    return (
      <ReviewResult
        review={review}
        orientation={orientation}
        onBack={() => setPhase('pick')}
        onOpenOpening={onOpenOpening}
      />
    )
  }

  return (
    <>
      <h1 className="page-title">Разбор партии</h1>
      <p className="page-sub">
        Приложение проверит каждый ход движком: покажет бриллиантовые, лучшие и хорошие ходы, неточности и ошибки,
        оценит силу игры и назовёт дебют.
      </p>

      <div className="row" style={{ marginBottom: 20 }}>
        <span className="hint">Глубина анализа:</span>
        {DEPTHS.map((d) => (
          <button key={d.depth} className={`btn sm ${depth === d.depth ? '' : 'ghost'}`} onClick={() => setDepth(d.depth)}>
            {d.label}
          </button>
        ))}
      </div>
      {error && <div className="feedback bad" style={{ marginBottom: 16 }}>{error}</div>}

      <div className="card" style={{ marginBottom: 16 }}>
        <div className="phase-tag">Пример</div>
        <h3 style={{ margin: '6px 0' }}>Опера Морфи, 1858</h3>
        <p className="hint" style={{ marginBottom: 14 }}>
          Знаменитая партия с жертвой ферзя и матом на 17 ходу: хороший способ увидеть, как выглядит разбор.
        </p>
        <button className="btn blue" onClick={() => void start(SAMPLE_PGN, 'white')}>Разобрать пример</button>
      </div>

      <div className="section-head"><h2>Мои партии с chess.com</h2><div className="line" /></div>
      <div className="card" style={{ marginBottom: 16 }}>
        {!user ? (
          <p className="hint">Подключи аккаунт на вкладке «Профиль», и здесь появятся твои последние партии.</p>
        ) : (
          <>
            <div className="row" style={{ marginBottom: games.length ? 14 : 0 }}>
              <span className="hint">Аккаунт: <b>{user}</b></span>
              <button className="btn sm blue" disabled={loadingGames} onClick={() => void loadGames()}>
                {games.length ? 'Обновить' : 'Загрузить партии'}
              </button>
              {loadingGames && <span className="spinner" />}
            </div>
            {gamesError && <div className="feedback bad">{gamesError}</div>}
            {games.length > 0 && (
              <div style={{ overflowX: 'auto' }}>
                <table className="table">
                  <tbody>
                    {games.map((g) => (
                      <tr key={g.url}>
                        <td className={g.outcome}>
                          {g.outcome === 'win' ? 'Победа' : g.outcome === 'loss' ? 'Поражение' : 'Ничья'}
                        </td>
                        <td>{g.color === 'white' ? '⬜' : '⬛'} {g.opponent} ({g.opponentRating})</td>
                        <td>{g.opening}</td>
                        <td><button className="btn sm ghost" onClick={() => void start(g.pgn, g.color)}>Разобрать</button></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </div>

      <div className="section-head"><h2>Вставить запись партии</h2><div className="line" /></div>
      <div className="card">
        <textarea
          className="input"
          style={{ width: '100%', minHeight: 120, resize: 'vertical', fontFamily: 'inherit' }}
          placeholder="Вставь PGN: например, из chess.com (Поделиться → PGN) или lichess"
          value={pgnText}
          onChange={(e) => setPgnText(e.target.value)}
        />
        <button className="btn" style={{ marginTop: 12 }} disabled={!pgnText.trim()} onClick={() => void start(pgnText.trim())}>
          Разобрать запись
        </button>
      </div>
    </>
  )
}

// ---------------------------------------------------------------------------------------------

function ReviewResult({
  review,
  orientation,
  onBack,
  onOpenOpening,
}: {
  review: ReviewData
  orientation: 'white' | 'black'
  onBack: () => void
  onOpenOpening: (id: string) => void
}) {
  const { moves } = review
  const [cur, setCur] = useState(0) // 0 = начальная позиция, k = после k-го полухода
  const [showBest, setShowBest] = useState(true)
  const [flip, setFlip] = useState(orientation === 'black')
  const listRef = useRef<HTMLDivElement>(null)

  const move: ReviewMove | null = cur > 0 ? moves[cur - 1] : null
  const fen = cur === 0 ? moves[0].fenBefore : moves[cur - 1].fenAfter

  const go = useCallback((n: number) => setCur(Math.max(0, Math.min(moves.length, n))), [moves.length])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLInputElement) return
      if (e.key === 'ArrowRight') go(cur + 1)
      else if (e.key === 'ArrowLeft') go(cur - 1)
      else if (e.key === 'Home') go(0)
      else if (e.key === 'End') go(moves.length)
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [cur, go, moves.length])

  useEffect(() => {
    // прокручиваем только список ходов, а не всю страницу
    const box = listRef.current
    const el = box?.querySelector<HTMLElement>('[data-active="true"]')
    if (!box || !el) return
    const top = el.offsetTop - box.offsetTop
    if (top < box.scrollTop) box.scrollTop = top - 8
    else if (top + el.offsetHeight > box.scrollTop + box.clientHeight) box.scrollTop = top + el.offsetHeight - box.clientHeight + 8
  }, [cur])

  const squareStyles = useMemo(() => {
    if (!move) return {}
    const c = CLASS_META[move.cls].color
    return {
      [move.from]: { ...HL_YELLOW, boxShadow: 'none', backgroundColor: `${c}55` },
      [move.to]: { boxShadow: `inset 0 0 0 5px ${c}`, backgroundColor: `${c}55` },
    }
  }, [move])

  const arrows = useMemo(() => {
    if (!move || !showBest || !move.bestUci || !BAD.includes(move.cls)) return []
    return [{ startSquare: move.bestUci.slice(0, 2), endSquare: move.bestUci.slice(2, 4), color: '#5bd25c' }]
  }, [move, showBest])

  const evalWhite = review.evals[cur] ?? 0
  const whiteShare = winPercent(evalWhite)
  const info = review.info
  const openingName = review.opening?.name ?? info.openingHeader ?? 'Дебют не определён'

  const keyMoments = moves.filter((m) => m.cls === 'brilliant' || m.cls === 'great' || m.cls === 'blunder' || m.cls === 'mistake' || m.cls === 'miss')

  return (
    <>
      <div className="topbar">
        <button className="x-btn" onClick={onBack} aria-label="Назад">←</button>
        <h1 className="page-title" style={{ margin: 0 }}>Разбор партии</h1>
      </div>

      <div className="card" style={{ marginBottom: 18 }}>
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <div>
            <h3 style={{ marginBottom: 2 }}>
              ⬜ {info.white}{info.whiteElo ? ` (${info.whiteElo})` : ''} · ⬛ {info.black}{info.blackElo ? ` (${info.blackElo})` : ''}
            </h3>
            <p className="hint">Результат: {info.result} · глубина анализа {review.depth}</p>
          </div>
          <div className="row">
            <span className="chip">📖 {openingName}</span>
            {review.opening?.lesson && (
              <button className="btn sm blue" onClick={() => onOpenOpening(review.opening!.lesson!)}>Изучить дебют</button>
            )}
          </div>
        </div>
      </div>

      <div className="stage">
        <div>
          <div className="row" style={{ alignItems: 'stretch', flexWrap: 'nowrap', gap: 10 }}>
            <div className="eval-bar" title={`Оценка: ${(evalWhite / 100).toFixed(1)}`}>
              <div className="eval-fill" style={{ height: `${flip ? 100 - whiteShare : whiteShare}%`, [flip ? 'top' : 'bottom']: 0 } as React.CSSProperties} />
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <Board fen={fen} orientation={flip ? 'black' : 'white'} disabled squareStyles={squareStyles} arrows={arrows} />
            </div>
          </div>
          <div className="row" style={{ marginTop: 16, justifyContent: 'center' }}>
            <button className="btn ghost sm" onClick={() => go(0)} aria-label="В начало">⏮</button>
            <button className="btn ghost sm" onClick={() => go(cur - 1)} aria-label="Назад">◀</button>
            <button className="btn sm" onClick={() => go(cur + 1)} aria-label="Вперёд">▶</button>
            <button className="btn ghost sm" onClick={() => go(moves.length)} aria-label="В конец">⏭</button>
            <button className="btn ghost sm" onClick={() => setFlip((f) => !f)} aria-label="Перевернуть доску">⇅</button>
          </div>
          <EvalGraph review={review} cur={cur} onPick={go} />
        </div>

        <div className="side">
          <div className="feedback" style={{ borderColor: move ? CLASS_META[move.cls].color : 'var(--line)', background: 'var(--panel)' }}>
            {move ? (
              <>
                <div className="row" style={{ gap: 10, marginBottom: 6 }}>
                  <Badge cls={move.cls} />
                  <b style={{ fontSize: 18 }}>
                    {Math.ceil(move.ply / 2)}{move.color === 'w' ? '.' : '...'} {move.san}
                  </b>
                  <span style={{ color: CLASS_META[move.cls].color, fontWeight: 900 }}>{CLASS_META[move.cls].label}</span>
                </div>
                <p>{move.comment}</p>
                {BAD.includes(move.cls) && move.bestUci && (
                  <label className="hint" style={{ display: 'inline-flex', gap: 8, marginTop: 8, cursor: 'pointer' }}>
                    <input type="checkbox" checked={showBest} onChange={(e) => setShowBest(e.target.checked)} />
                    Показать лучший ход стрелкой
                  </label>
                )}
              </>
            ) : (
              <p className="hint">Листай ходы стрелками ← → или кликай по ходам и по графику.</p>
            )}
          </div>

          <SummaryCard review={review} />

          {keyMoments.length > 0 && (
            <div className="card">
              <div className="phase-tag" style={{ marginBottom: 8 }}>Ключевые моменты</div>
              <div className="chips">
                {keyMoments.slice(0, 14).map((m) => (
                  <button key={m.ply} className="chip moment" style={{ borderColor: CLASS_META[m.cls].color }} onClick={() => go(m.ply)}>
                    <span style={{ color: CLASS_META[m.cls].color }}>{CLASS_META[m.cls].symbol}</span>{' '}
                    {Math.ceil(m.ply / 2)}{m.color === 'w' ? '.' : '...'} {m.san}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="card">
            <div className="phase-tag" style={{ marginBottom: 8 }}>Ходы</div>
            <div className="review-moves" ref={listRef}>
              {pairs(moves).map((p) => (
                <div key={p.no} className="review-row">
                  <span className="review-no">{p.no}.</span>
                  {[p.w, p.b].map((m, i) =>
                    m ? (
                      <button
                        key={m.ply}
                        data-active={cur === m.ply}
                        className={`review-move ${cur === m.ply ? 'active' : ''}`}
                        onClick={() => go(m.ply)}
                      >
                        {m.san} <Badge cls={m.cls} small />
                      </button>
                    ) : (
                      <span key={i} />
                    ),
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </>
  )
}

function pairs(moves: ReviewMove[]) {
  const rows: { no: number; w?: ReviewMove; b?: ReviewMove }[] = []
  for (const m of moves) {
    const no = Math.ceil(m.ply / 2)
    let row = rows[rows.length - 1]
    if (!row || row.no !== no) {
      row = { no }
      rows.push(row)
    }
    if (m.color === 'w') row.w = m
    else row.b = m
  }
  return rows
}

function Badge({ cls, small }: { cls: MoveClass; small?: boolean }) {
  const meta = CLASS_META[cls]
  return (
    <span
      className={`badge ${small ? 'small' : ''}`}
      style={{ background: meta.color }}
      title={meta.label}
      aria-label={meta.label}
    >
      {meta.symbol}
    </span>
  )
}

function SummaryCard({ review }: { review: ReviewData }) {
  const rows = CLASS_ORDER.filter((c) => review.white.counts[c] + review.black.counts[c] > 0)
  return (
    <div className="card">
      <div className="phase-tag" style={{ marginBottom: 10 }}>Итоги партии</div>
      <div className="summary-grid">
        <span />
        <SideHead label={`⬜ ${review.info.white}`} />
        <SideHead label={`⬛ ${review.info.black}`} />
        <span className="hint">Точность</span>
        <b className="big">{review.white.accuracy}%</b>
        <b className="big">{review.black.accuracy}%</b>
        <span className="hint">Оценка игры</span>
        <RatingCell s={review.white} />
        <RatingCell s={review.black} />
        {rows.map((c) => (
          <Row key={c} cls={c} w={review.white.counts[c]} b={review.black.counts[c]} />
        ))}
      </div>
      <p className="hint" style={{ marginTop: 12 }}>
        Оценка игры приблизительная: считается по средней потере за ход (чем она меньше, тем выше рейтинг). В коротких
        партиях она колеблется сильнее.
      </p>
    </div>
  )
}

function SideHead({ label }: { label: string }) {
  return <span className="summary-head">{label}</span>
}

function RatingCell({ s }: { s: SideStats }) {
  return (
    <span>
      <b className="big">≈ {s.rating}</b>
      <span className="hint" style={{ display: 'block' }}>потеря {s.acpl} за ход</span>
    </span>
  )
}

function Row({ cls, w, b }: { cls: MoveClass; w: number; b: number }) {
  return (
    <>
      <span className="row" style={{ gap: 8, flexWrap: 'nowrap' }}>
        <Badge cls={cls} small />
        <span style={{ color: CLASS_META[cls].color, fontWeight: 800 }}>{CLASS_META[cls].label}</span>
      </span>
      <b>{w}</b>
      <b>{b}</b>
    </>
  )
}

function EvalGraph({ review, cur, onPick }: { review: ReviewData; cur: number; onPick: (n: number) => void }) {
  const W = 600
  const H = 110
  const n = review.evals.length - 1
  const x = (i: number) => (n === 0 ? 0 : (i / n) * W)
  const y = (cp: number) => H - (winPercent(cp) / 100) * H
  const line = review.evals.map((cp, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(cp).toFixed(1)}`).join(' ')
  const area = `${line} L${W},${H} L0,${H} Z`
  const pick = (e: React.PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    onPick(Math.round(((e.clientX - r.left) / r.width) * n))
  }
  const marks = review.moves.filter((m) => m.cls === 'brilliant' || m.cls === 'great' || m.cls === 'blunder')
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="eval-graph" onPointerDown={pick} role="img" aria-label="График оценки партии">
      <rect width={W} height={H} fill="#10161d" />
      <path d={area} fill="#e8edf3" opacity="0.92" />
      <line x1="0" x2={W} y1={H / 2} y2={H / 2} stroke="#4aa8ff" strokeWidth="1" strokeDasharray="4 4" opacity="0.7" />
      {marks.map((m) => (
        <circle key={m.ply} cx={x(m.ply)} cy={y(review.evals[m.ply])} r="4.5" fill={CLASS_META[m.cls].color} stroke="#0e1319" strokeWidth="1.5" />
      ))}
      <line x1={x(cur)} x2={x(cur)} y1="0" y2={H} stroke="#ffc94a" strokeWidth="2" />
    </svg>
  )
}
