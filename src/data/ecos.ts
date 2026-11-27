// Небольшой справочник дебютов для разбора партий. Ищется самая длинная линия, с которой начинается партия.
// Ходы записаны в SAN без номеров. Названия русские; id связывает с уроками приложения.

export interface EcoEntry {
  name: string
  moves: string
  /** id дебюта из openings, если в приложении есть урок */
  lesson?: string
}

export const ECOS: EcoEntry[] = [
  // Открытые начала 1.e4 e5
  { name: 'Королевская пешка', moves: 'e4' },
  { name: 'Открытая партия', moves: 'e4 e5' },
  { name: 'Дебют конём', moves: 'e4 e5 Nf3' },
  { name: 'Итальянская партия', moves: 'e4 e5 Nf3 Nc6 Bc4', lesson: 'italian' },
  { name: 'Итальянская партия: Джуоко пиано', moves: 'e4 e5 Nf3 Nc6 Bc4 Bc5', lesson: 'italian' },
  { name: 'Итальянская партия: Джуоко пиано, c3', moves: 'e4 e5 Nf3 Nc6 Bc4 Bc5 c3', lesson: 'italian' },
  { name: 'Защита двух коней', moves: 'e4 e5 Nf3 Nc6 Bc4 Nf6', lesson: 'italian' },
  { name: 'Испанская партия', moves: 'e4 e5 Nf3 Nc6 Bb5', lesson: 'ruy-lopez' },
  { name: 'Испанская партия: вариант Морфи', moves: 'e4 e5 Nf3 Nc6 Bb5 a6', lesson: 'ruy-lopez' },
  { name: 'Испанская партия: Берлинская защита', moves: 'e4 e5 Nf3 Nc6 Bb5 Nf6', lesson: 'ruy-lopez' },
  { name: 'Шотландская партия', moves: 'e4 e5 Nf3 Nc6 d4', lesson: 'scotch' },
  { name: 'Шотландская партия', moves: 'e4 e5 Nf3 Nc6 d4 exd4 Nxd4', lesson: 'scotch' },
  { name: 'Партия четырёх коней', moves: 'e4 e5 Nf3 Nc6 Nc3 Nf6' },
  { name: 'Трёх коней', moves: 'e4 e5 Nf3 Nc6 Nc3' },
  { name: 'Русская партия (защита Петрова)', moves: 'e4 e5 Nf3 Nf6' },
  { name: 'Защита Филидора', moves: 'e4 e5 Nf3 d6' },
  { name: 'Венская партия', moves: 'e4 e5 Nc3' },
  { name: 'Королевский гамбит', moves: 'e4 e5 f4' },
  { name: 'Слоновая партия', moves: 'e4 e5 Bc4' },
  { name: 'Центральная партия', moves: 'e4 e5 d4 exd4' },
  // Полуоткрытые начала
  { name: 'Сицилианская защита', moves: 'e4 c5', lesson: 'sicilian' },
  { name: 'Сицилианская защита: открытая', moves: 'e4 c5 Nf3 d6 d4 cxd4 Nxd4', lesson: 'sicilian' },
  { name: 'Сицилианская защита: вариант Найдорфа', moves: 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6', lesson: 'sicilian' },
  { name: 'Сицилианская защита: вариант Дракона', moves: 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 g6', lesson: 'sicilian' },
  { name: 'Сицилианская защита: 2…Кc6', moves: 'e4 c5 Nf3 Nc6', lesson: 'sicilian' },
  { name: 'Сицилианская защита: вариант Алапина', moves: 'e4 c5 c3', lesson: 'sicilian' },
  { name: 'Сицилианская защита: закрытая', moves: 'e4 c5 Nc3', lesson: 'sicilian' },
  { name: 'Французская защита', moves: 'e4 e6', lesson: 'french' },
  { name: 'Французская защита', moves: 'e4 e6 d4 d5', lesson: 'french' },
  { name: 'Французская защита: классическая', moves: 'e4 e6 d4 d5 Nc3', lesson: 'french' },
  { name: 'Французская защита: вариант продвижения', moves: 'e4 e6 d4 d5 e5', lesson: 'french' },
  { name: 'Французская защита: размен', moves: 'e4 e6 d4 d5 exd5 exd5', lesson: 'french' },
  { name: 'Защита Каро-Канн', moves: 'e4 c6', lesson: 'caro-kann' },
  { name: 'Защита Каро-Канн', moves: 'e4 c6 d4 d5', lesson: 'caro-kann' },
  { name: 'Защита Каро-Канн: классическая', moves: 'e4 c6 d4 d5 Nc3 dxe4 Nxe4', lesson: 'caro-kann' },
  { name: 'Защита Каро-Канн: вариант продвижения', moves: 'e4 c6 d4 d5 e5', lesson: 'caro-kann' },
  { name: 'Скандинавская защита', moves: 'e4 d5', lesson: 'scandinavian' },
  { name: 'Скандинавская защита', moves: 'e4 d5 exd5 Qxd5', lesson: 'scandinavian' },
  { name: 'Скандинавская защита: 2…Кf6', moves: 'e4 d5 exd5 Nf6', lesson: 'scandinavian' },
  { name: 'Защита Алёхина', moves: 'e4 Nf6' },
  { name: 'Защита Пирца-Уфимцева', moves: 'e4 d6 d4 Nf6 Nc3 g6' },
  { name: 'Современная защита', moves: 'e4 g6' },
  // Закрытые начала 1.d4
  { name: 'Ферзевая пешка', moves: 'd4' },
  { name: 'Ферзевый гамбит', moves: 'd4 d5 c4', lesson: 'queens-gambit' },
  { name: 'Ферзевый гамбит принятый', moves: 'd4 d5 c4 dxc4', lesson: 'queens-gambit' },
  { name: 'Ферзевый гамбит отказанный', moves: 'd4 d5 c4 e6', lesson: 'queens-gambit' },
  { name: 'Славянская защита', moves: 'd4 d5 c4 c6', lesson: 'slav' },
  { name: 'Славянская защита', moves: 'd4 d5 c4 c6 Nf3 Nf6', lesson: 'slav' },
  { name: 'Система Лондон', moves: 'd4 d5 Bf4', lesson: 'london' },
  { name: 'Система Лондон', moves: 'd4 d5 Nf3 Nf6 Bf4', lesson: 'london' },
  { name: 'Система Лондон', moves: 'd4 Nf6 Bf4', lesson: 'london' },
  { name: 'Система Лондон', moves: 'd4 Nf6 Nf3 d5 Bf4', lesson: 'london' },
  { name: 'Индийская защита', moves: 'd4 Nf6' },
  { name: 'Староиндийская защита', moves: 'd4 Nf6 c4 g6' },
  { name: 'Защита Нимцовича', moves: 'd4 Nf6 c4 e6 Nc3 Bb4' },
  { name: 'Ферзевая индийская защита', moves: 'd4 Nf6 c4 e6 Nf3 b6' },
  { name: 'Защита Бенони', moves: 'd4 Nf6 c4 c5 d5' },
  { name: 'Голландская защита', moves: 'd4 f5' },
  // Фланговые
  { name: 'Английское начало', moves: 'c4' },
  { name: 'Английское начало: симметричный вариант', moves: 'c4 c5' },
  { name: 'Дебют Рети', moves: 'Nf3' },
  { name: 'Дебют Рети', moves: 'Nf3 d5 c4' },
  { name: 'Дебют Берда', moves: 'f4' },
  { name: 'Дебют Ларсена', moves: 'b3' },
  { name: 'Староиндийская атака', moves: 'Nf3 d5 g3' },
]

export interface EcoMatch {
  name: string
  /** сколько полуходов партии совпало с линией дебюта */
  plies: number
  lesson?: string
}

/** Самое длинное совпадение с началом партии (SAN без символов шаха/мата). */
export function matchOpening(sans: string[]): EcoMatch | null {
  const clean = sans.map((s) => s.replace(/[+#!?]/g, ''))
  let best: EcoMatch | null = null
  for (const e of ECOS) {
    const line = e.moves.split(' ')
    if (line.length > clean.length) continue
    if (line.every((m, i) => m === clean[i]) && (!best || line.length >= best.plies)) {
      best = { name: e.name, plies: line.length, lesson: e.lesson }
    }
  }
  return best
}
