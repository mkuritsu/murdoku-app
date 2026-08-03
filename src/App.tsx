import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import type {
  ChangeEvent,
  CSSProperties,
  MouseEvent,
  PointerEvent,
} from 'react'
import {
  BrowserRouter,
  Link,
  Navigate,
  Route,
  Routes,
  useParams,
} from 'react-router-dom'
import type {
  BoardDefinition,
  BoardPersonDefinition,
} from '../boards/types'
import { COLOR_POOL, PERSON_COLORS } from './game/colors'
import './App.css'

type Cell = {
  labels: string[]
  crossed: boolean
  manualCrossed: boolean
  lockedByPerson: string[]
  personId: string | null
}

type Person = {
  id: string
  name: string
  color: string
  image: string
  avatar: string
}

type SavedPerson = Omit<Person, 'avatar'> & {
  avatar?: string
}

type UndoSmoke = {
  indexes: number[]
  startedAt: number
  id: number
}

function cellsEqual(first: Cell, second: Cell) {
  return (
    first.crossed === second.crossed &&
    first.manualCrossed === second.manualCrossed &&
    first.personId === second.personId &&
    first.labels.length === second.labels.length &&
    first.labels.every((label, index) => label === second.labels[index]) &&
    first.lockedByPerson.length === second.lockedByPerson.length &&
    first.lockedByPerson.every(
      (personId, index) => personId === second.lockedByPerson[index],
    )
  )
}

function changedCellIndexes(currentBoard: Cell[], nextBoard: Cell[]) {
  return nextBoard.reduce<number[]>((indexes, cell, index) => {
    if (!cellsEqual(currentBoard[index], cell)) indexes.push(index)
    return indexes
  }, [])
}

const HOLD_DURATION = 1050
const HOLD_CIRCLE_DELAY = 200
const avatarImageCache = new Map<string, HTMLImageElement>()

function getAvatarImage(source: string) {
  const cachedImage = avatarImageCache.get(source)
  if (cachedImage) return cachedImage

  const image = new Image()
  image.src = source
  avatarImageCache.set(source, image)
  return image
}

function difficultyTone(difficulty: string) {
  const normalized = difficulty
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')

  if (normalized.includes('facil')) return 'easy'
  if (
    normalized.includes('medio') ||
    normalized.includes('media') ||
    normalized.includes('medium')
  ) {
    return 'medium'
  }
  if (normalized.includes('dificil') || normalized.includes('hard')) return 'hard'
  if (normalized.includes('especialista') || normalized.includes('expert')) return 'expert'
  return 'default'
}

function difficultyRank(difficulty: string) {
  const tone = difficultyTone(difficulty)
  if (tone === 'easy') return 0
  if (tone === 'medium') return 1
  if (tone === 'hard') return 2
  if (tone === 'expert') return 3
  return 4
}

type BoardModule = Record<string, unknown>

const boardModules = import.meta.glob('../boards/*.ts', {
  eager: true,
}) as Record<string, BoardModule>

function isBoardPersonDefinition(value: unknown) {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.name === 'string' &&
    typeof value.image === 'string' &&
    (value.avatar === undefined || typeof value.avatar === 'string')
  )
}

function isBoardDefinition(value: unknown): value is BoardDefinition {
  if (!isRecord(value)) return false
  if (
    typeof value.slug !== 'string' ||
    typeof value.title !== 'string' ||
    typeof value.subtitle !== 'string' ||
    typeof value.image !== 'string' ||
    typeof value.boardImage !== 'string' ||
    typeof value.previewPosition !== 'string' ||
    typeof value.size !== 'number' ||
    typeof value.dimensions !== 'string' ||
    typeof value.suspects !== 'number' ||
    typeof value.difficulty !== 'string' ||
    typeof value.status !== 'string' ||
    typeof value.storageKey !== 'string'
  ) {
    return false
  }
  if (
    value.theme !== 'green' &&
    value.theme !== 'blue' &&
    value.theme !== 'gold'
  ) {
    return false
  }
  if (!Array.isArray(value.people) || !value.people.every(isBoardPersonDefinition)) {
    return false
  }
  if (
    value.rows !== undefined &&
    (typeof value.rows !== 'number' || value.rows <= 0)
  ) {
    return false
  }
  if (
    value.columns !== undefined &&
    (typeof value.columns !== 'number' || value.columns <= 0)
  ) {
    return false
  }
  if (
    value.solution !== undefined &&
    (!isRecord(value.solution) ||
      !Object.values(value.solution).every(
        (position) => typeof position === 'number',
      ))
  ) {
    return false
  }

  return true
}

const boardDefinitions: readonly BoardDefinition[] = Object.values(boardModules)
  .flatMap((module) => Object.values(module))
  .filter(isBoardDefinition)

const boardsByDifficulty = [...boardDefinitions].sort(
  (first, second) => difficultyRank(first.difficulty) - difficultyRank(second.difficulty),
)

function shuffle<T>(items: readonly T[]) {
  const shuffled = [...items]

  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const randomIndex = Math.floor(Math.random() * (index + 1))
    ;[shuffled[index], shuffled[randomIndex]] = [
      shuffled[randomIndex],
      shuffled[index],
    ]
  }

  return shuffled
}

function avatarPath(person: BoardPersonDefinition) {
  return person.avatar ?? person.image.replace('/people/', '/avatars/')
}

function createPeople(board: BoardDefinition) {
  const colors = shuffle(COLOR_POOL)

  return board.people.map((person, index) => ({
    id: person.id,
    name: person.name,
    color: PERSON_COLORS[person.id] ?? colors[index % colors.length],
    image: person.image,
    avatar: avatarPath(person),
  }))
}

function boardRows(board: BoardDefinition) {
  return board.rows ?? board.size
}

function boardColumns(board: BoardDefinition) {
  return board.columns ?? board.size
}

function boardCellCount(board: BoardDefinition) {
  return boardRows(board) * boardColumns(board)
}

function formatTimer(elapsedMs: number) {
  const totalSeconds = Math.max(0, Math.floor(elapsedMs / 1000))
  const hours = Math.floor(totalSeconds / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const seconds = totalSeconds % 60

  return hours > 0
    ? `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
    : `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
}

function createBoard(rows: number, columns = rows) {
  return Array.from({ length: rows * columns }, () => ({
    labels: [],
    crossed: false,
    manualCrossed: false,
    lockedByPerson: [],
    personId: null,
  }))
}

type SavedGame = {
  people: SavedPerson[]
  activePersonId: string | null
  board: Cell[]
  solved: boolean
  elapsedMs: number
}

type CheckResult = 'correct' | 'incorrect'

type LocalStorageBackup = {
  version: 1
  exportedAt: string
  storage: Record<string, string>
}

function isLocalStorageBackup(value: unknown): value is LocalStorageBackup {
  if (!isRecord(value)) return false
  if (value.version !== 1 || typeof value.exportedAt !== 'string') return false
  if (!isRecord(value.storage)) return false

  return Object.values(value.storage).every(
    (storedValue) => typeof storedValue === 'string',
  )
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isPerson(value: unknown): value is SavedPerson {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.name === 'string' &&
    typeof value.color === 'string' &&
    typeof value.image === 'string' &&
    (value.avatar === undefined || typeof value.avatar === 'string')
  )
}

function isCell(value: unknown): value is Cell {
  return (
    isRecord(value) &&
    Array.isArray(value.labels) &&
    value.labels.every((label) => typeof label === 'string') &&
    typeof value.crossed === 'boolean' &&
    typeof value.manualCrossed === 'boolean' &&
    Array.isArray(value.lockedByPerson) &&
    value.lockedByPerson.every((id) => typeof id === 'string') &&
    (value.personId === null || typeof value.personId === 'string')
  )
}

function readSavedGame(storageKey: string, boardCellCount: number) {
  try {
    const saved = window.localStorage.getItem(storageKey)
    if (saved === null) return null

    const parsed: unknown = JSON.parse(saved)
    if (!isRecord(parsed)) return null
    if (!Array.isArray(parsed.people) || !parsed.people.every(isPerson)) {
      return null
    }
    if (
      !Array.isArray(parsed.board) ||
      parsed.board.length !== boardCellCount ||
      !parsed.board.every(isCell)
    ) {
      return null
    }
    if (
      parsed.activePersonId !== null &&
      typeof parsed.activePersonId !== 'string'
    ) {
      return null
    }
    if (
      parsed.activePersonId !== null &&
      !parsed.people.some((person) => person.id === parsed.activePersonId)
    ) {
      return null
    }

    const placedPeople = new Set(
      parsed.board.flatMap((cell) =>
        cell.personId === null ? [] : [cell.personId],
      ),
    )
    const elapsedMs =
      typeof parsed.elapsedMs === 'number' &&
      Number.isFinite(parsed.elapsedMs) &&
      parsed.elapsedMs >= 0
        ? parsed.elapsedMs
        : 0

    return {
      people: parsed.people,
      activePersonId:
        parsed.activePersonId !== null &&
        placedPeople.has(parsed.activePersonId)
          ? null
          : parsed.activePersonId,
      board: parsed.board,
      solved: parsed.solved === true,
      elapsedMs,
    } satisfies SavedGame
  } catch {
    return null
  }
}

function GameBoard({ game }: { game: BoardDefinition }) {
  const [savedGame] = useState<SavedGame | null>(() =>
    readSavedGame(game.storageKey, boardCellCount(game)),
  )
  const [people] = useState<Person[]>(() => {
    if (!savedGame) return createPeople(game)

    const avatarByPersonId = new Map(
      game.people.map((person) => [person.id, avatarPath(person)]),
    )
    return savedGame.people.map((person) => ({
      ...person,
      color: PERSON_COLORS[person.id] ?? person.color,
      avatar:
        person.avatar ?? avatarByPersonId.get(person.id) ?? person.image,
    }))
  })
  const [activePersonId, setActivePersonId] = useState<string | null>(
    () => savedGame?.activePersonId ?? 'A',
  )
  const [solved, setSolved] = useState(
    () => savedGame?.solved ?? game.solved === true,
  )
  const initialElapsedMs = savedGame?.elapsedMs ?? 0
  const [elapsedMs, setElapsedMs] = useState(initialElapsedMs)
  const [checkResult, setCheckResult] = useState<CheckResult | null>(null)
  const timerElapsedRef = useRef(initialElapsedMs)
  const timerStartedAtRef = useRef<number | null>(null)
  const boardRef = useRef<Cell[]>([])
  const [board, setBoard] = useState<Cell[]>(() => {
    const initialBoard =
      savedGame?.board ?? createBoard(boardRows(game), boardColumns(game))
    boardRef.current = initialBoard
    return initialBoard
  })
  const latestGameRef = useRef({ people, activePersonId, board, solved })
  latestGameRef.current = { people, activePersonId, board, solved }
  const historyRef = useRef<Cell[][]>([])
  const redoHistoryRef = useRef<Cell[][]>([])
  const [canUndo, setCanUndo] = useState(false)
  const [canRedo, setCanRedo] = useState(false)
  const [previewAction, setPreviewAction] = useState<'undo' | 'redo' | null>(null)
  const [undoSmoke, setUndoSmoke] = useState<UndoSmoke | null>(null)
  const undoSmokeIdRef = useRef(0)
  const [holdIndex, setHoldIndex] = useState<number | null>(null)
  const [holdProgress, setHoldProgress] = useState(0)
  const [, setIsDragging] = useState(false)
  const [, setPaintingMode] = useState<'label' | 'cross' | null>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null)
  const [labelAnimationProgress, setLabelAnimationProgress] = useState(1)
  const labelTransitionRef = useRef({
    from: activePersonId,
    to: activePersonId,
  })
  const isPointerDown = useRef(false)
  const pointerMode = useRef<'label' | 'cross' | null>(null)
  const dragStarted = useRef(false)
  const dragStartIndex = useRef<number | null>(null)
  const labelDragAction = useRef<'add' | 'remove'>('add')
  const crossDragAction = useRef<'add' | 'remove'>('add')
  const longPressTriggered = useRef(false)
  const rightPersonHoldTriggered = useRef(false)
  const longPressTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const holdCircleTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const holdAnimationFrame = useRef<number | null>(null)
  const dragStartBoard = useRef<Cell[] | null>(null)

  const activePerson = people.find((person) => person.id === activePersonId)

  const { placedLabels, crossedTiles } = useMemo(
    () =>
      board.reduce(
        (totals, cell) => ({
          placedLabels: totals.placedLabels + cell.labels.length,
          crossedTiles: totals.crossedTiles + (cell.crossed ? 1 : 0),
        }),
        { placedLabels: 0, crossedTiles: 0 },
      ),
    [board],
  )
  const placedPeople = useMemo(
    () =>
      new Set(
        board.flatMap((cell) =>
          cell.personId === null ? [] : [cell.personId],
        ),
      ),
    [board],
  )
  const previewBoard =
    previewAction === 'undo' && canUndo
      ? historyRef.current.at(-1) ?? null
      : previewAction === 'redo' && canRedo
        ? redoHistoryRef.current.at(-1) ?? null
        : null
  const previewAffectedIndexes = useMemo(
    () =>
      previewBoard === null ? [] : changedCellIndexes(board, previewBoard),
    [board, previewBoard],
  )
  const isUndoPreview = previewAction === 'undo' && previewBoard !== null
  const persistSavedGame = useCallback(
    (duration = timerElapsedRef.current, overrides: Partial<SavedGame> = {}) => {
      try {
        window.localStorage.setItem(
          game.storageKey,
          JSON.stringify({
            ...latestGameRef.current,
            ...overrides,
            elapsedMs: duration,
          } satisfies SavedGame),
        )
      } catch {
        // Local storage can be unavailable or full; the in-memory board still works.
      }
    },
    [game.storageKey],
  )

  const startTimer = useCallback(() => {
    if (
      latestGameRef.current.solved ||
      document.visibilityState !== 'visible' ||
      timerStartedAtRef.current !== null
    ) {
      return
    }

    timerStartedAtRef.current = Date.now()
  }, [])

  const updateTimer = useCallback((now = Date.now()) => {
    const startedAt = timerStartedAtRef.current
    if (startedAt === null) return timerElapsedRef.current

    timerElapsedRef.current += Math.max(0, now - startedAt)
    timerStartedAtRef.current = now
    setElapsedMs(timerElapsedRef.current)
    return timerElapsedRef.current
  }, [])

  const pauseTimer = useCallback(() => {
    if (timerStartedAtRef.current === null) return timerElapsedRef.current
    const elapsed = updateTimer()
    timerStartedAtRef.current = null
    return elapsed
  }, [updateTimer])

  useEffect(() => {
    setCheckResult(null)
  }, [board])

  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        startTimer()
      } else {
        pauseTimer()
        persistSavedGame()
      }
    }

    const handlePageHide = () => {
      pauseTimer()
      persistSavedGame()
    }

    startTimer()
    const interval = window.setInterval(() => {
      if (timerStartedAtRef.current !== null) {
        updateTimer()
      }
    }, 1000)
    document.addEventListener('visibilitychange', handleVisibilityChange)
    window.addEventListener('pagehide', handlePageHide)

    return () => {
      window.clearInterval(interval)
      document.removeEventListener('visibilitychange', handleVisibilityChange)
      window.removeEventListener('pagehide', handlePageHide)
      pauseTimer()
      persistSavedGame()
    }
  }, [pauseTimer, persistSavedGame, startTimer, updateTimer])

  useEffect(() => {
    if (checkResult === null) return

    const timeout = window.setTimeout(() => {
      setCheckResult(null)
    }, 1800)

    return () => window.clearTimeout(timeout)
  }, [checkResult])

  useLayoutEffect(() => {
    const from = labelTransitionRef.current.to
    const to = activePersonId
    labelTransitionRef.current = { from, to }

    if (from === to) {
      setLabelAnimationProgress(1)
      return
    }

    let animationFrame: number | null = null
    const startedAt = performance.now()
    const duration = 220

    const animate = (now: number) => {
      const progress = Math.min(1, (now - startedAt) / duration)
      setLabelAnimationProgress(progress)
      if (progress < 1) {
        animationFrame = requestAnimationFrame(animate)
      }
    }

    animationFrame = requestAnimationFrame(animate)
    return () => {
      if (animationFrame !== null) cancelAnimationFrame(animationFrame)
    }
  }, [activePersonId])

  useEffect(() => {
    try {
      window.localStorage.setItem(
        game.storageKey,
        JSON.stringify({
          people,
          activePersonId,
          board,
          solved,
          elapsedMs,
        } satisfies SavedGame),
      )
    } catch {
      // Local storage can be unavailable or full; the in-memory board still works.
    }
  }, [game.storageKey, people, activePersonId, board, solved, elapsedMs])

  function clearLongPressTimer() {
    if (longPressTimer.current !== null) {
      clearTimeout(longPressTimer.current)
      longPressTimer.current = null
    }
    if (holdCircleTimer.current !== null) {
      clearTimeout(holdCircleTimer.current)
      holdCircleTimer.current = null
    }
    if (holdAnimationFrame.current !== null) {
      cancelAnimationFrame(holdAnimationFrame.current)
      holdAnimationFrame.current = null
    }
    setHoldIndex(null)
    setHoldProgress(0)
  }

  function beginHoldAction(
    index: number,
    mode: 'label' | 'cross',
    complete: () => void,
  ) {
    holdCircleTimer.current = setTimeout(() => {
      if (
        !isPointerDown.current ||
        pointerMode.current !== mode ||
        dragStarted.current ||
        dragStartIndex.current !== index
      ) {
        return
      }

      setHoldIndex(index)
      setHoldProgress(0)
      const circleStartedAt = performance.now()

      const animateHold = (now: number) => {
        if (
          !isPointerDown.current ||
          pointerMode.current !== mode ||
          dragStarted.current ||
          dragStartIndex.current !== index
        ) {
          return
        }

        const progress = Math.min(
          1,
          (now - circleStartedAt) / (HOLD_DURATION - HOLD_CIRCLE_DELAY),
        )
        setHoldProgress(progress)
        if (progress < 1) {
          holdAnimationFrame.current = requestAnimationFrame(animateHold)
        }
      }

      holdAnimationFrame.current = requestAnimationFrame(animateHold)
    }, HOLD_CIRCLE_DELAY)

    longPressTimer.current = setTimeout(() => {
      if (
        isPointerDown.current &&
        pointerMode.current === mode &&
        !dragStarted.current &&
        dragStartIndex.current === index
      ) {
        setHoldProgress(1)
        complete()
        clearLongPressTimer()
        setIsDragging(false)
        setPaintingMode(null)
      }
    }, HOLD_DURATION)
  }

  function recordBoardSnapshot(snapshot: Cell[]) {
    historyRef.current = [...historyRef.current, snapshot].slice(-100)
    redoHistoryRef.current = []
    setCanUndo(true)
    setCanRedo(false)
  }

  function updateBoard(
    updater: (currentBoard: Cell[]) => Cell[],
    recordHistory = true,
  ) {
    const currentBoard = boardRef.current
    const nextBoard = updater(currentBoard)

    if (recordHistory) recordBoardSnapshot(currentBoard)
    boardRef.current = nextBoard
    setBoard(nextBoard)
    persistSavedGame(timerElapsedRef.current, { board: nextBoard })
  }

  function undoLastAction() {
    const previousBoard = historyRef.current.at(-1)
    if (!previousBoard) return

    const affectedIndexes = changedCellIndexes(boardRef.current, previousBoard)
    if (affectedIndexes.length > 0) {
      undoSmokeIdRef.current += 1
      setUndoSmoke({
        indexes: affectedIndexes,
        startedAt: performance.now(),
        id: undoSmokeIdRef.current,
      })
    }

    redoHistoryRef.current = [
      ...redoHistoryRef.current,
      boardRef.current,
    ].slice(-100)
    historyRef.current = historyRef.current.slice(0, -1)
    boardRef.current = previousBoard
    setBoard(previousBoard)
    setCanUndo(historyRef.current.length > 0)
    setCanRedo(true)
    persistSavedGame(timerElapsedRef.current, { board: previousBoard })
  }

  function redoLastAction() {
    const nextBoard = redoHistoryRef.current.at(-1)
    if (!nextBoard) return

    historyRef.current = [...historyRef.current, boardRef.current].slice(-100)
    redoHistoryRef.current = redoHistoryRef.current.slice(0, -1)
    boardRef.current = nextBoard
    setBoard(nextBoard)
    setCanUndo(true)
    setCanRedo(redoHistoryRef.current.length > 0)
    persistSavedGame(timerElapsedRef.current, { board: nextBoard })
  }

  function toggleCellLabel(index: number) {
    if (!activePerson) return

    updateBoard((currentBoard) =>
      currentBoard.map((cell, cellIndex) => {
        if (cellIndex !== index || cell.personId !== null) return cell
        if (cell.crossed) return cell

        return cell.labels.includes(activePerson.id)
          ? {
              labels: cell.labels.filter((label) => label !== activePerson.id),
              crossed: false,
              manualCrossed: false,
              lockedByPerson: [],
              personId: null,
            }
          : {
              labels: [...cell.labels, activePerson.id],
              crossed: false,
              manualCrossed: false,
              lockedByPerson: [],
              personId: null,
            }
      }),
    )
  }

  function paintLabelOnCell(
    index: number,
    action = labelDragAction.current,
    recordHistory = true,
  ) {
    if (!activePerson) return

    updateBoard(
      (currentBoard) =>
        currentBoard.map((cell, cellIndex) => {
          if (
            cellIndex !== index ||
            cell.personId !== null ||
            cell.crossed ||
            cell.lockedByPerson.length > 0
          ) {
            return cell
          }

          const hasLabel = cell.labels.includes(activePerson.id)
          const shouldHaveLabel = action === 'add'
          if (hasLabel === shouldHaveLabel) return cell

          return {
            labels: shouldHaveLabel
              ? [...cell.labels, activePerson.id]
              : cell.labels.filter((label) => label !== activePerson.id),
            crossed: shouldHaveLabel ? false : cell.crossed,
            manualCrossed: shouldHaveLabel ? false : cell.manualCrossed,
            lockedByPerson: [],
            personId: null,
          }
        }),
      recordHistory,
    )
  }

  function paintCrossOnCell(
    index: number,
    action = crossDragAction.current,
    recordHistory = true,
  ) {
    updateBoard(
      (currentBoard) =>
        currentBoard.map((cell, cellIndex) => {
          if (
            cellIndex !== index ||
            cell.personId !== null ||
            cell.lockedByPerson.length > 0
          ) {
            return cell
          }

          if (action === 'remove') {
            return cell.manualCrossed
              ? { ...cell, crossed: false, manualCrossed: false }
              : cell
          }

          return {
            labels: [],
            crossed: true,
            manualCrossed: true,
            lockedByPerson: [],
            personId: null,
          }
        }),
      recordHistory,
    )
  }

  function toggleCrossOnCell(index: number) {
    updateBoard((currentBoard) =>
      currentBoard.map((cell, cellIndex) =>
        cellIndex === index &&
        cell.personId === null &&
        cell.lockedByPerson.length === 0
          ? {
              labels: [],
              crossed: !cell.crossed,
              manualCrossed: !cell.crossed,
              lockedByPerson: [],
              personId: null,
            }
          : cell,
      ),
    )
  }

  function placePerson(index: number) {
    if (!activePerson || boardRef.current[index]?.crossed) return false

    const columns = boardColumns(game)
    const targetRow = Math.floor(index / columns)
    const targetColumn = index % columns

    updateBoard((currentBoard) =>
      currentBoard.map((cell, cellIndex) => {
        const row = Math.floor(cellIndex / columns)
        const column = cellIndex % columns
        const isTarget = cellIndex === index
        const isSameLine = row === targetRow || column === targetColumn
        const isOldPosition = cell.personId === activePerson.id
        const remainingLocks = cell.lockedByPerson.filter(
          (ownerId) => ownerId !== activePerson.id,
        )
        const hadActiveLock =
          remainingLocks.length !== cell.lockedByPerson.length

        if (isTarget) {
          return {
            labels: [],
            crossed: false,
            manualCrossed: false,
            lockedByPerson: [],
            personId: activePerson.id,
          }
        }

        if (isOldPosition) {
          return {
            labels: [],
            crossed: false,
            manualCrossed: false,
            lockedByPerson: [],
            personId: null,
          }
        }

        if (cell.personId !== null) return cell

        if (isSameLine) {
          return {
            labels: [],
            crossed: true,
            manualCrossed: cell.manualCrossed,
            lockedByPerson: Array.from(
              new Set([...remainingLocks, activePerson.id]),
            ),
            personId: null,
          }
        }

        if (hadActiveLock) {
          return {
            ...cell,
            crossed: cell.manualCrossed || remainingLocks.length > 0,
            lockedByPerson: remainingLocks,
          }
        }

        return cell.labels.includes(activePerson.id)
          ? {
              ...cell,
              labels: cell.labels.filter((label) => label !== activePerson.id),
            }
          : cell
      }),
    )
    setActivePersonId(null)
    persistSavedGame(timerElapsedRef.current, {
      board: boardRef.current,
      activePersonId: null,
    })
    return true
  }

  function removePlacedPerson(index: number) {
    const personId = boardRef.current[index]?.personId
    if (personId === null || personId === undefined) return

    updateBoard((currentBoard) =>
      currentBoard.map((cell) => {
        const remainingLocks = cell.lockedByPerson.filter(
          (ownerId) => ownerId !== personId,
        )

        if (cell.personId === personId) {
          return {
            ...cell,
            personId: null,
            crossed: false,
            manualCrossed: false,
            lockedByPerson: [],
          }
        }

        if (remainingLocks.length !== cell.lockedByPerson.length) {
          return {
            ...cell,
            crossed: cell.manualCrossed || remainingLocks.length > 0,
            lockedByPerson: remainingLocks,
          }
        }

        return cell
      }),
    )
  }

  function startPainting(event: PointerEvent<HTMLCanvasElement>, index: number) {
    if (event.button !== 0 && event.button !== 2) return
    if (event.button === 0 && !activePerson) return

    event.preventDefault()
    rightPersonHoldTriggered.current = false
    isPointerDown.current = true
    pointerMode.current = event.button === 2 ? 'cross' : 'label'
    dragStarted.current = false
    dragStartIndex.current = index
    dragStartBoard.current = boardRef.current
    labelDragAction.current =
      pointerMode.current === 'label' && activePerson
        ? boardRef.current[index].labels.includes(activePerson.id)
          ? 'remove'
          : 'add'
        : 'add'
    crossDragAction.current =
      pointerMode.current === 'cross' &&
      boardRef.current[index].crossed &&
      boardRef.current[index].lockedByPerson.length === 0
        ? boardRef.current[index].crossed
          ? 'remove'
          : 'add'
        : 'add'
    longPressTriggered.current = false
    setIsDragging(true)
    setPaintingMode(pointerMode.current)

    if (pointerMode.current === 'label') {
      beginHoldAction(index, 'label', () => {
        longPressTriggered.current = true
        placePerson(index)
      })
    } else if (
      pointerMode.current === 'cross' &&
      boardRef.current[index].personId !== null
    ) {
      beginHoldAction(index, 'cross', () => {
        rightPersonHoldTriggered.current = true
        removePlacedPerson(index)
      })
    }
  }

  function paintTile(index: number) {
    if (!isPointerDown.current || dragStartIndex.current === null) return
    if (index === dragStartIndex.current || longPressTriggered.current) return

    if (pointerMode.current === 'cross') {
      clearLongPressTimer()
      if (rightPersonHoldTriggered.current) return
      if (!dragStarted.current) {
        dragStarted.current = true
        paintCrossOnCell(dragStartIndex.current, crossDragAction.current, false)
      }
      paintCrossOnCell(index, crossDragAction.current, false)
      return
    }

    clearLongPressTimer()
    if (!dragStarted.current) {
      dragStarted.current = true
      paintLabelOnCell(dragStartIndex.current, labelDragAction.current, false)
    }

    paintLabelOnCell(index, labelDragAction.current, false)
  }

  function finishPainting(index: number | null) {
    if (!isPointerDown.current) return

    clearLongPressTimer()
    const startIndex = dragStartIndex.current

    if (
      startIndex !== null &&
      !longPressTriggered.current &&
      !rightPersonHoldTriggered.current
    ) {
      if (pointerMode.current === 'cross') {
        if (!dragStarted.current) {
          toggleCrossOnCell(startIndex)
        } else if (index !== null) {
          paintCrossOnCell(index, crossDragAction.current, false)
        }
      } else if (!dragStarted.current) {
        toggleCellLabel(startIndex)
      } else if (index !== null) {
        paintLabelOnCell(index, labelDragAction.current, false)
      }

      if (dragStarted.current && dragStartBoard.current !== null) {
        recordBoardSnapshot(dragStartBoard.current)
      }
    }

    isPointerDown.current = false
    pointerMode.current = null
    dragStarted.current = false
    dragStartIndex.current = null
    dragStartBoard.current = null
    longPressTriggered.current = false
    rightPersonHoldTriggered.current = false
    setIsDragging(false)
    setPaintingMode(null)
  }

  function getCanvasTileIndex(event: PointerEvent<HTMLCanvasElement>) {
    const rect = event.currentTarget.getBoundingClientRect()
    const columns = boardColumns(game)
    const rows = boardRows(game)
    const column = Math.floor(((event.clientX - rect.left) / rect.width) * columns)
    const row = Math.floor(((event.clientY - rect.top) / rect.height) * rows)

    if (column < 0 || column >= columns || row < 0 || row >= rows) {
      return null
    }

    return row * columns + column
  }

  function handleCanvasPointerDown(event: PointerEvent<HTMLCanvasElement>) {
    const index = getCanvasTileIndex(event)
    if (index === null) return
    event.currentTarget.setPointerCapture(event.pointerId)
    startPainting(event, index)
  }

  function handleCanvasPointerMove(event: PointerEvent<HTMLCanvasElement>) {
    const index = getCanvasTileIndex(event)
    setHoveredIndex(index)
    if (index !== null) paintTile(index)
  }

  function handleCanvasPointerUp(event: PointerEvent<HTMLCanvasElement>) {
    const index = getCanvasTileIndex(event)
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }
    finishPainting(index)
  }

  function handleCanvasPointerCancel(event: PointerEvent<HTMLCanvasElement>) {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }
    setHoveredIndex(null)
    finishPainting(null)
  }

  function handleCanvasPointerLeave() {
    setHoveredIndex(null)
    finishPainting(null)
  }

  function handleCanvasContextMenu(event: MouseEvent<HTMLCanvasElement>) {
    event.preventDefault()
  }

  function clearBoard() {
    updateBoard(() => createBoard(boardRows(game), boardColumns(game)))
  }

  const selectPerson = useCallback(
    (personId: string) => {
      setActivePersonId(personId)
      persistSavedGame(timerElapsedRef.current, { activePersonId: personId })
    },
    [persistSavedGame],
  )

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (
        event.defaultPrevented ||
        event.repeat ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey
      ) {
        return
      }

      const target = event.target
      if (
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement ||
        (target instanceof HTMLElement && target.isContentEditable)
      ) {
        return
      }

      const pressedKey = event.code.startsWith('Key')
        ? event.code.slice(3).toUpperCase()
        : event.key.length === 1
          ? event.key.toUpperCase()
          : ''
      const person = people.find(
        (candidate) => candidate.id.toUpperCase() === pressedKey,
      )
      if (!person || placedPeople.has(person.id)) return

      event.preventDefault()
      selectPerson(person.id)
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [people, placedPeople, selectPerson])

  function toggleSolved() {
    if (solved) {
      latestGameRef.current.solved = false
      setSolved(false)
      startTimer()
      persistSavedGame(timerElapsedRef.current, { solved: false })
    } else {
      pauseTimer()
      latestGameRef.current.solved = true
      setSolved(true)
      persistSavedGame(timerElapsedRef.current, { solved: true })
    }
  }

  function resetTimer() {
    pauseTimer()
    timerElapsedRef.current = 0
    setElapsedMs(0)
    if (!solved) startTimer()
    persistSavedGame(0)
  }

  function checkSolution() {
    if (!game.solution || placedPeople.size !== people.length) return

    const positions = new Map<string, number>()
    board.forEach((cell, index) => {
      if (cell.personId !== null) positions.set(cell.personId, index)
    })

    const isCorrect = people.every(
      (person) => positions.get(person.id) === game.solution?.[person.id],
    )
    if (isCorrect) {
      pauseTimer()
      latestGameRef.current.solved = true
      setSolved(true)
      persistSavedGame(timerElapsedRef.current, { solved: true })
    }
    setCheckResult(isCorrect ? 'correct' : 'incorrect')
  }

  useLayoutEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    const drawRoundedRect = (
      context: CanvasRenderingContext2D,
      x: number,
      y: number,
      width: number,
      height: number,
      radius: number,
    ) => {
      const safeRadius = Math.min(radius, width / 2, height / 2)
      context.beginPath()
      context.moveTo(x + safeRadius, y)
      context.arcTo(x + width, y, x + width, y + height, safeRadius)
      context.arcTo(x + width, y + height, x, y + height, safeRadius)
      context.arcTo(x, y + height, x, y, safeRadius)
      context.arcTo(x, y, x + width, y, safeRadius)
      context.closePath()
    }

    const toRgba = (color: string, alpha: number) => {
      const hex = color.replace('#', '')
      if (hex.length !== 6) return color
      const red = Number.parseInt(hex.slice(0, 2), 16)
      const green = Number.parseInt(hex.slice(2, 4), 16)
      const blue = Number.parseInt(hex.slice(4, 6), 16)
      return `rgba(${red}, ${green}, ${blue}, ${alpha})`
    }

    const avatarImages = new Map(
      people.map((person) => [person.id, getAvatarImage(person.avatar)]),
    )

    const draw = (now = performance.now()) => {
      const rect = canvas.getBoundingClientRect()
      if (rect.width === 0 || rect.height === 0) return

      const devicePixelRatio = window.devicePixelRatio || 1
      const pixelWidth = Math.round(rect.width * devicePixelRatio)
      const pixelHeight = Math.round(rect.height * devicePixelRatio)
      if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
        canvas.width = pixelWidth
        canvas.height = pixelHeight
      }

      const context = canvas.getContext('2d')
      if (!context) return
      context.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0)
      context.clearRect(0, 0, rect.width, rect.height)

      const rows = boardRows(game)
      const columns = boardColumns(game)
      const tileWidth = rect.width / columns
      const tileHeight = rect.height / rows
      const personById = new Map(people.map((person) => [person.id, person]))
      const transition = labelTransitionRef.current
      const easedProgress =
        1 - Math.pow(1 - labelAnimationProgress, 3)
      const previewAffectedSet = new Set(previewAffectedIndexes)

      const drawPersonToken = (
        person: Person,
        tileX: number,
        tileY: number,
      ) => {
        const tokenSize = Math.min(tileWidth * 0.88, tileHeight * 0.88)
        const tokenX = tileX + (tileWidth - tokenSize) / 2
        const tokenY = tileY + (tileHeight - tokenSize) / 2
        const avatarImage = avatarImages.get(person.id)

        context.save()
        drawRoundedRect(
          context,
          tokenX,
          tokenY,
          tokenSize,
          tokenSize,
          Math.max(4, tokenSize * 0.22),
        )
        context.fillStyle = person.color
        context.shadowColor = 'rgba(20, 43, 44, 0.3)'
        context.shadowBlur = 6
        context.shadowOffsetY = 2
        context.fill()
        context.shadowColor = 'transparent'
        context.shadowBlur = 0
        context.shadowOffsetY = 0

        if (avatarImage?.complete && avatarImage.naturalWidth > 0) {
          const sourceSize = Math.min(
            avatarImage.naturalWidth,
            avatarImage.naturalHeight,
          )
          const sourceX = (avatarImage.naturalWidth - sourceSize) / 2
          const sourceY = (avatarImage.naturalHeight - sourceSize) / 2
          context.save()
          drawRoundedRect(
            context,
            tokenX,
            tokenY,
            tokenSize,
            tokenSize,
            Math.max(4, tokenSize * 0.22),
          )
          context.clip()
          context.drawImage(
            avatarImage,
            sourceX,
            sourceY,
            sourceSize,
            sourceSize,
            tokenX,
            tokenY,
            tokenSize,
            tokenSize,
          )
          context.restore()
        } else {
          context.fillStyle = '#fff'
          context.font = `900 ${Math.max(8, tokenSize * 0.48)}px Inter, sans-serif`
          context.textAlign = 'center'
          context.textBaseline = 'middle'
          context.fillText(person.id, tileX + tileWidth / 2, tileY + tileHeight / 2)
        }

        drawRoundedRect(
          context,
          tokenX,
          tokenY,
          tokenSize,
          tokenSize,
          Math.max(4, tokenSize * 0.22),
        )
        context.strokeStyle = '#fff'
        context.lineWidth = 2
        context.stroke()

        const badgeSize = Math.max(9, tokenSize * 0.38)
        const badgeCenterX = tokenX + tokenSize - badgeSize * 0.18
        const badgeCenterY = tokenY + badgeSize * 0.18
        context.fillStyle = person.color
        context.shadowColor = 'rgba(20, 43, 44, 0.35)'
        context.shadowBlur = 3
        context.shadowOffsetY = 1
        context.beginPath()
        context.arc(badgeCenterX, badgeCenterY, badgeSize / 2, 0, Math.PI * 2)
        context.fill()
        context.shadowColor = 'transparent'
        context.shadowBlur = 0
        context.shadowOffsetY = 0
        context.strokeStyle = '#fff'
        context.lineWidth = Math.max(1, badgeSize * 0.13)
        context.stroke()
        context.fillStyle = '#fff'
        context.font = `900 ${Math.max(5, badgeSize * 0.52)}px Inter, sans-serif`
        context.textAlign = 'center'
        context.textBaseline = 'middle'
        context.fillText(person.id, badgeCenterX, badgeCenterY + 0.5)
        context.restore()
      }

      const drawUndoPreviewCell = (cell: Cell, index: number) => {
        const row = Math.floor(index / columns)
        const column = index % columns
        const tileX = column * tileWidth
        const tileY = row * tileHeight

        context.save()
        context.globalAlpha = 0.5

        if (cell.crossed) {
          context.strokeStyle = '#7d3832'
          context.lineWidth = Math.max(4, Math.min(7, tileWidth * 0.11))
          context.lineCap = 'round'
          const crossPadding = 2 + context.lineWidth / 2
          context.beginPath()
          context.moveTo(tileX + crossPadding, tileY + crossPadding)
          context.lineTo(
            tileX + tileWidth - crossPadding,
            tileY + tileHeight - crossPadding,
          )
          context.moveTo(
            tileX + tileWidth - crossPadding,
            tileY + crossPadding,
          )
          context.lineTo(tileX + crossPadding, tileY + tileHeight - crossPadding)
          context.stroke()
          context.lineCap = 'butt'
        } else if (cell.personId !== null) {
          const person = personById.get(cell.personId)
          if (person) drawPersonToken(person, tileX, tileY)
        } else {
          const labels = cell.labels
            .map((id) => personById.get(id))
            .filter((person): person is Person => person !== undefined)
          const labelColumns = labels.length >= 10 ? 4 : labels.length >= 5 ? 3 : 2
          const labelRows = Math.max(1, Math.ceil(labels.length / labelColumns))
          const gap = Math.max(1, Math.min(2, tileWidth * 0.02))
          const gridWidth = tileWidth - 4
          const gridHeight = tileHeight - 4
          const slotWidth =
            (gridWidth - gap * (labelColumns - 1)) / labelColumns
          const slotHeight =
            (gridHeight - gap * (labelRows - 1)) / labelRows
          const labelSize = Math.min(28, slotWidth * 0.7, slotHeight * 0.7)

          labels.forEach((person, labelIndex) => {
            const labelColumn = labelIndex % labelColumns
            const labelRow = Math.floor(labelIndex / labelColumns)
            const size = labelSize
            const centerX =
              tileX +
              2 +
              labelColumn * (slotWidth + gap) +
              slotWidth / 2
            const centerY =
              tileY +
              2 +
              labelRow * (slotHeight + gap) +
              slotHeight / 2

            drawRoundedRect(
              context,
              centerX - size / 2,
              centerY - size / 2,
              size,
              size,
              Math.max(3, size * 0.18),
            )
            context.fillStyle = 'rgba(255, 255, 255, 0.95)'
            context.fill()
            context.strokeStyle = person.color
            context.lineWidth = 2
            context.stroke()
            context.fillStyle = person.color
            context.font = `900 ${Math.max(7, size * 0.5)}px Inter, sans-serif`
            context.textAlign = 'center'
            context.textBaseline = 'middle'
            context.fillText(person.id, centerX, centerY)
          })
        }

        context.restore()
      }

      board.forEach((cell, index) => {
        const row = Math.floor(index / columns)
        const column = index % columns
        const tileX = column * tileWidth
        const tileY = row * tileHeight
        const selected =
          activePerson !== undefined &&
          (cell.labels.includes(activePerson.id) ||
            cell.personId === activePerson.id)
        const isHovered = hoveredIndex === index
        const isLocked = cell.lockedByPerson.length > 0
        const isPreviewAffected = previewAffectedSet.has(index)

        context.save()
        if (isPreviewAffected) context.globalAlpha = 0.42

        if (cell.labels.length > 0 && !cell.crossed) {
          context.fillStyle = 'rgba(255, 253, 246, 0.14)'
          context.fillRect(tileX, tileY, tileWidth, tileHeight)
        }
        if (cell.personId !== null) {
          context.fillStyle = 'rgba(255, 255, 255, 0.12)'
          context.fillRect(tileX, tileY, tileWidth, tileHeight)
        }
        if (selected && activePerson) {
          context.fillStyle = toRgba(activePerson.color, 0.3)
          context.fillRect(tileX, tileY, tileWidth, tileHeight)
          context.strokeStyle = toRgba(activePerson.color, 0.88)
          context.lineWidth = 3
          context.strokeRect(tileX + 1.5, tileY + 1.5, tileWidth - 3, tileHeight - 3)
        }
        if (isHovered && !isLocked && !cell.crossed) {
          context.fillStyle = 'rgba(239, 111, 79, 0.24)'
          context.fillRect(tileX, tileY, tileWidth, tileHeight)
          context.strokeStyle = 'rgba(239, 111, 79, 0.9)'
          context.lineWidth = 2
          context.strokeRect(tileX + 1, tileY + 1, tileWidth - 2, tileHeight - 2)
        }

        if (cell.crossed) {
          context.strokeStyle = '#111817'
          context.lineWidth = Math.max(6, Math.min(9, tileWidth * 0.135))
          context.lineCap = 'round'
          const crossPadding = 2 + context.lineWidth / 2
          context.beginPath()
          context.moveTo(tileX + crossPadding, tileY + crossPadding)
          context.lineTo(
            tileX + tileWidth - crossPadding,
            tileY + tileHeight - crossPadding,
          )
          context.moveTo(
            tileX + tileWidth - crossPadding,
            tileY + crossPadding,
          )
          context.lineTo(tileX + crossPadding, tileY + tileHeight - crossPadding)
          context.stroke()
          context.lineCap = 'butt'
        } else if (cell.personId !== null) {
          const person = personById.get(cell.personId)
          if (person) drawPersonToken(person, tileX, tileY)
        } else {
          const labels = cell.labels
            .map((id) => personById.get(id))
            .filter((person): person is Person => person !== undefined)
          const labelColumns = labels.length >= 10 ? 4 : labels.length >= 5 ? 3 : 2
          const labelRows = Math.max(1, Math.ceil(labels.length / labelColumns))
          const gap = Math.max(1, Math.min(2, tileWidth * 0.02))
          const gridWidth = tileWidth - 4
          const gridHeight = tileHeight - 4
          const slotWidth =
            (gridWidth - gap * (labelColumns - 1)) / labelColumns
          const slotHeight =
            (gridHeight - gap * (labelRows - 1)) / labelRows
          const labelSize = Math.min(28, slotWidth * 0.7, slotHeight * 0.7)

          labels
            .slice()
            .sort((first, second) =>
              Number(second.id === activePerson?.id) -
              Number(first.id === activePerson?.id),
            )
            .forEach((person) => {
              const sourceIndex = labels.indexOf(person)
              const labelColumn = sourceIndex % labelColumns
              const labelRow = Math.floor(sourceIndex / labelColumns)
              const isSelected = person.id === activePerson?.id
              const isTransitioningOut =
                person.id === transition.from && transition.from !== transition.to
              const scale = isSelected
                ? 1 + 0.4 * easedProgress
                : isTransitioningOut
                  ? 1.4 - 0.4 * easedProgress
                  : 1
              const isEmphasized = isSelected || isTransitioningOut
              const size = labelSize * scale
              const centerX =
                tileX +
                2 +
                labelColumn * (slotWidth + gap) +
                slotWidth / 2
              const centerY =
                tileY +
                2 +
                labelRow * (slotHeight + gap) +
                slotHeight / 2

              drawRoundedRect(
                context,
                centerX - size / 2,
                centerY - size / 2,
                size,
                size,
                Math.max(3, size * 0.18),
              )
              context.fillStyle = 'rgba(255, 255, 255, 0.95)'
              context.shadowColor = 'rgba(20, 43, 44, 0.22)'
              context.shadowBlur = isEmphasized ? 6 : 4
              context.shadowOffsetY = 1
              context.fill()
              context.shadowColor = 'transparent'
              context.shadowBlur = 0
              context.shadowOffsetY = 0
              context.strokeStyle = person.color
              context.lineWidth = isEmphasized ? 3 : 2
              context.stroke()
              context.fillStyle = person.color
              context.font = `900 ${Math.max(7, size * 0.5)}px Inter, sans-serif`
              context.textAlign = 'center'
              context.textBaseline = 'middle'
              context.fillText(person.id, centerX, centerY)
            })
        }

        if (holdIndex === index) {
          const radius = Math.min(tileWidth, tileHeight) * 0.36
          const centerX = tileX + tileWidth / 2
          const centerY = tileY + tileHeight / 2
          context.strokeStyle = 'rgba(255, 255, 255, 0.55)'
          context.lineWidth = Math.max(3, radius * 0.18)
          context.beginPath()
          context.arc(centerX, centerY, radius, 0, Math.PI * 2)
          context.stroke()
          context.strokeStyle = toRgba(activePerson?.color ?? '#7d8981', 0.95)
          context.beginPath()
          context.arc(
            centerX,
            centerY,
            radius,
            -Math.PI / 2,
            -Math.PI / 2 + holdProgress * Math.PI * 2,
          )
          context.stroke()
          context.fillStyle = 'rgba(20, 43, 44, 0.82)'
          context.beginPath()
          context.arc(centerX, centerY, Math.max(2, radius - 4), 0, Math.PI * 2)
          context.fill()
        }

        context.restore()
      })

      if (previewBoard !== null) {
        previewAffectedIndexes.forEach((index) => {
          const row = Math.floor(index / columns)
          const column = index % columns
          const tileX = column * tileWidth
          const tileY = row * tileHeight

          context.fillStyle = isUndoPreview
            ? 'rgba(207, 54, 48, 0.3)'
            : 'rgba(63, 155, 91, 0.3)'
          context.fillRect(tileX, tileY, tileWidth, tileHeight)
          context.strokeStyle = isUndoPreview
            ? 'rgba(182, 43, 37, 0.96)'
            : 'rgba(43, 124, 70, 0.96)'
          context.lineWidth = Math.max(2, Math.min(4, tileWidth * 0.07))
          context.strokeRect(
            tileX + context.lineWidth / 2,
            tileY + context.lineWidth / 2,
            tileWidth - context.lineWidth,
            tileHeight - context.lineWidth,
          )

          const previewCell = previewBoard[index]
          if (previewCell) drawUndoPreviewCell(previewCell, index)
        })
      }

      if (undoSmoke !== null) {
        const progress = Math.min(
          1,
          Math.max(0, (now - undoSmoke.startedAt) / 720),
        )
        undoSmoke.indexes.forEach((index) => {
          const row = Math.floor(index / columns)
          const column = index % columns
          const centerX = column * tileWidth + tileWidth / 2
          const centerY = row * tileHeight + tileHeight / 2
          const baseRadius = Math.min(tileWidth, tileHeight) * 0.13
          const puffShape = [
            { x: -0.2, y: 0.13, scale: 0.72 },
            { x: 0, y: 0.16, scale: 0.9 },
            { x: 0.2, y: 0.1, scale: 0.72 },
            { x: -0.11, y: -0.03, scale: 0.86 },
            { x: 0.1, y: -0.06, scale: 0.88 },
            { x: 0, y: -0.25, scale: 0.64 },
          ]

          context.lineJoin = 'round'
          puffShape.forEach((puff, puffIndex) => {
            const puffStart = puffIndex * 0.065
            const puffProgress = Math.min(
              1,
              Math.max(0, (progress - puffStart) / (1 - puffStart)),
            )
            if (puffProgress === 0) return

            const popProgress = 1 - Math.pow(1 - puffProgress, 3)
            const angle = index * 0.71 + puffIndex * 1.83
            const wobble = Math.sin(angle + progress * 5) * tileWidth * 0.025
            const puffX = centerX + puff.x * tileWidth + wobble
            const puffY =
              centerY +
              puff.y * tileHeight -
              popProgress * tileHeight * (0.2 + puffIndex * 0.012)
            const radius = baseRadius * puff.scale * (0.55 + popProgress * 0.9)
            const alpha = (1 - progress) * 0.82

            context.fillStyle = `rgba(255, 246, 216, ${alpha})`
            context.strokeStyle = `rgba(62, 57, 50, ${alpha * 0.72})`
            context.lineWidth = Math.max(1.5, Math.min(3, tileWidth * 0.045))
            context.beginPath()
            context.arc(puffX, puffY, radius, 0, Math.PI * 2)
            context.fill()
            context.stroke()
          })

          const dotProgress = Math.min(1, progress * 1.8)
          if (dotProgress > 0) {
            const dotAlpha = (1 - progress) * 0.7
            context.fillStyle = `rgba(62, 57, 50, ${dotAlpha})`
            ;[-0.2, 0.2].forEach((offset, dotIndex) => {
              const dotRadius = Math.max(1.2, baseRadius * 0.24 * dotProgress)
              const dotX =
                centerX +
                offset * tileWidth +
                Math.sin(index + dotIndex) * tileWidth * 0.02
              const dotY =
                centerY + tileHeight * 0.22 -
                dotProgress * tileHeight * (0.16 + dotIndex * 0.04)
              context.beginPath()
              context.arc(dotX, dotY, dotRadius, 0, Math.PI * 2)
              context.fill()
            })
          }
        })
      }
    }

    let isActive = true
    let animationFrame: number | null = null
    const avatarImageSet = new Set(avatarImages.values())
    const redrawOnAvatarLoad = () => draw(performance.now())
    avatarImageSet.forEach((image) =>
      image.addEventListener('load', redrawOnAvatarLoad),
    )
    draw(performance.now())
    if (undoSmoke !== null) {
      const smokeAnimation = undoSmoke
      const animateSmoke = (now: number) => {
        if (!isActive) return
        draw(now)
        if (now - smokeAnimation.startedAt < 720) {
          animationFrame = requestAnimationFrame(animateSmoke)
        } else {
          setUndoSmoke((currentSmoke) =>
            currentSmoke?.id === smokeAnimation.id ? null : currentSmoke,
          )
        }
      }
      animationFrame = requestAnimationFrame(animateSmoke)
    }

    const observer = new ResizeObserver(() => draw(performance.now()))
    observer.observe(canvas)
    return () => {
      isActive = false
      if (animationFrame !== null) cancelAnimationFrame(animationFrame)
      avatarImageSet.forEach((image) =>
        image.removeEventListener('load', redrawOnAvatarLoad),
      )
      observer.disconnect()
    }
  }, [
    activePerson,
    board,
    game,
    holdIndex,
    holdProgress,
    hoveredIndex,
    labelAnimationProgress,
    people,
    isUndoPreview,
    previewAffectedIndexes,
    previewBoard,
    undoSmoke,
  ])

  return (
    <div className="game-layout">
      <aside className="people-panel">
        <div className="people-panel-header">
          <Link className="game-back-button" to="/" aria-label="Back to all boards">
            <span aria-hidden="true">←</span>
            <span>All boards</span>
          </Link>
          <div className="game-wordmark">
            <span className="brand-mark" aria-hidden="true">
              <span />
              <span />
              <span />
              <span />
            </span>
            <span>
              <strong>MURDOKU</strong>
              <small>by Manuel Garand</small>
            </span>
          </div>
          <div className="game-clock" aria-live="polite">
            {game.dimensions}
          </div>
        </div>

        <div className="game-title-block">
          <p>{game.subtitle}</p>
          <h1>{game.title}</h1>
        </div>

        {game.note && (
          <div className="board-note" role="note">
            <span className="board-note-icon" aria-hidden="true">!</span>
            <span>
              <strong>Nota</strong>
              {game.note}
            </span>
          </div>
        )}

        <div className="suspects-heading">
          <h2>Suspects</h2>
          <p>Click to select · hold a tile to place · placed suspects lock</p>
        </div>

        <div
          className={`suspect-list ${people.length > 12 ? 'suspect-list-dense' : ''}`.trim()}
          aria-label="Select a suspect"
        >
          {people.map((person) => {
            const isActive = person.id === activePersonId
            const isPlaced = placedPeople.has(person.id)

            return (
              <button
                type="button"
                className={`suspect-card ${isActive ? 'active' : ''} ${isPlaced ? 'placed' : ''}`.trim()}
                style={{ '--person-color': person.color } as CSSProperties}
                key={person.id}
                onClick={() => {
                  if (!isPlaced) selectPerson(person.id)
                }}
                disabled={isPlaced}
                aria-pressed={isActive}
                aria-label={`Select ${person.name}, label ${person.id}`}
              >
                <span className="suspect-portrait">
                  <img src={person.image} alt={person.name} draggable="false" />
                  <span
                    className="suspect-letter"
                    style={{ backgroundColor: person.color }}
                    aria-hidden="true"
                  >
                    {isPlaced ? '✓' : person.id}
                  </span>
                  {isPlaced && <span className="placed-wash" aria-hidden="true" />}
                </span>
              </button>
            )
          })}
        </div>
      </aside>

      <main
        className="game-board-stage"
        onPointerUp={() => finishPainting(null)}
        onPointerCancel={() => finishPainting(null)}
      >
        <div className="board-stage-header board-object-header">
          {game.occupiableObjectsImage && game.nonOccupiableObjectsImage && (
            <div className="board-object-reference">
              <img
                src={game.occupiableObjectsImage}
                alt="Objects that can be occupied"
              />
              <img
                src={game.nonOccupiableObjectsImage}
                alt="Objects that cannot be occupied"
              />
            </div>
          )}
        </div>

        <div className="board-canvas-shell">
          <div
            className="board-canvas"
            style={{
              aspectRatio: `${boardColumns(game)} / ${boardRows(game)}`,
              width: `min(100%, calc((100dvh - 135px) * ${boardColumns(game) / boardRows(game)} * 0.996))`,
              height: 'auto',
            }}
          >
            <img
              className="board-image"
              src={game.boardImage}
              alt={`${game.title} interactive board`}
              draggable="false"
            />
            <canvas
              ref={canvasRef}
              className="case-board-overlay"
              aria-label={`Interactive ${game.title} game board`}
              role="application"
              onPointerDown={handleCanvasPointerDown}
              onPointerMove={handleCanvasPointerMove}
              onPointerUp={handleCanvasPointerUp}
              onPointerCancel={handleCanvasPointerCancel}
              onPointerLeave={handleCanvasPointerLeave}
              onContextMenu={handleCanvasContextMenu}
            />
          </div>
        </div>
      </main>

      <aside className="game-tools" aria-label="Game tools">
        <p className="tools-label">Tools</p>
        <div className="game-timer" aria-live="polite">
          <span>Time</span>
          <strong>{formatTimer(elapsedMs)}</strong>
        </div>
        <button
          type="button"
          className="tool-button timer-reset-tool"
          onClick={resetTimer}
          title="Reset timer"
        >
          <span aria-hidden="true">↻</span>
          <small>Reset time</small>
        </button>
        <button
          type="button"
          className="tool-button clear-tool"
          onClick={clearBoard}
          title="Clear all marks"
        >
          <span aria-hidden="true">×</span>
          <small>Clear all</small>
        </button>
        <button
          type="button"
          className={`tool-button undo-tool ${previewAction === 'undo' ? 'previewing' : ''}`.trim()}
          onClick={undoLastAction}
          onMouseEnter={() => setPreviewAction('undo')}
          onMouseLeave={() => setPreviewAction(null)}
          onFocus={() => setPreviewAction('undo')}
          onBlur={() => setPreviewAction(null)}
          disabled={!canUndo}
          title="Undo last action"
        >
          <span aria-hidden="true">↶</span>
          <small>Undo</small>
        </button>
        <button
          type="button"
          className={`tool-button redo-tool ${previewAction === 'redo' ? 'previewing' : ''}`.trim()}
          onClick={redoLastAction}
          onMouseEnter={() => setPreviewAction('redo')}
          onMouseLeave={() => setPreviewAction(null)}
          onFocus={() => setPreviewAction('redo')}
          onBlur={() => setPreviewAction(null)}
          disabled={!canRedo}
          title="Redo last undone action"
        >
          <span aria-hidden="true">↷</span>
          <small>Redo</small>
        </button>
        <button
          type="button"
          className={`tool-button solved-tool ${solved ? 'checked' : ''}`.trim()}
          onClick={toggleSolved}
          aria-pressed={solved}
          title="Mark this board as solved"
        >
          <span className="solved-checkbox" aria-hidden="true">
            {solved ? '✓' : ''}
          </span>
          <small>{solved ? 'Solved' : 'Mark solved'}</small>
        </button>
        {game.solution && (
          <button
            type="button"
            className="tool-button check-tool"
            onClick={checkSolution}
            disabled={placedPeople.size !== people.length}
            title="Check the solution"
          >
            <span aria-hidden="true">✓</span>
            <small>Check</small>
          </button>
        )}
        <div className="tools-spacer" />
        <div className="tools-stats" aria-live="polite">
          <strong>{placedPeople.size}</strong>
          <span>placed</span>
          <strong>{placedLabels}</strong>
          <span>labels</span>
          <strong>{crossedTiles}</strong>
          <span>crossed</span>
        </div>
      </aside>
      {checkResult && (
        <div
          className={`solution-result-overlay solution-result-${checkResult}`}
          role="status"
          aria-live="assertive"
        >
          <div className="solution-result-card">
            <span>{checkResult === 'correct' ? 'CORRECT' : 'INCORRECT'}</span>
          </div>
        </div>
      )}
    </div>
  )
}

function BoardLibrary() {
  const [showSolved, setShowSolved] = useState(() => {
    try {
      const stored = window.sessionStorage.getItem('murdoku-show-solved')
      return stored === null ? true : stored === 'true'
    } catch {
      return true
    }
  })
  const [completedBoards] = useState(() =>
    new Map(
      boardDefinitions.flatMap((board) => {
        const savedGame = readSavedGame(
          board.storageKey,
          boardCellCount(board),
        )
        return savedGame?.solved
          ? [[board.slug, savedGame] as const]
          : []
      }),
    ),
  )
  const [libraryReady, setLibraryReady] = useState(false)
  const [storageMessage, setStorageMessage] = useState('')
  const [isExportConfirmOpen, setIsExportConfirmOpen] = useState(false)

  useEffect(() => {
    if (storageMessage === '') return

    const timeout = window.setTimeout(() => {
      setStorageMessage('')
    }, 3000)

    return () => window.clearTimeout(timeout)
  }, [storageMessage])

  useEffect(() => {
    try {
      window.sessionStorage.setItem('murdoku-show-solved', String(showSolved))
    } catch {
      // Session storage can be unavailable; the preference still works in memory.
    }
  }, [showSolved])
  const importInputRef = useRef<HTMLInputElement>(null)
  const cardRefs = useRef(new Map<string, HTMLAnchorElement>())
  const cardRects = useRef(new Map<string, DOMRect>())

  function exportLocalStorage() {
    try {
      const storage: Record<string, string> = {}
      for (let index = 0; index < window.localStorage.length; index += 1) {
        const key = window.localStorage.key(index)
        if (key === null) continue
        const value = window.localStorage.getItem(key)
        if (value !== null) storage[key] = value
      }

      const backup: LocalStorageBackup = {
        version: 1,
        exportedAt: new Date().toISOString(),
        storage,
      }
      const blob = new Blob([JSON.stringify(backup, null, 2)], {
        type: 'application/json',
      })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `murdoku-local-storage-${new Date().toISOString().slice(0, 10)}.json`
      document.body.appendChild(link)
      link.click()
      link.remove()
      window.setTimeout(() => URL.revokeObjectURL(url), 0)
      setStorageMessage('Data exported')
    } catch {
      setStorageMessage('Could not export data')
    }
  }

  async function importLocalStorage(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return

    try {
      const parsed: unknown = JSON.parse(await file.text())
      if (!isLocalStorageBackup(parsed)) {
        setStorageMessage('Invalid backup file')
        return
      }

      window.localStorage.clear()
      Object.entries(parsed.storage).forEach(([key, value]) => {
        window.localStorage.setItem(key, value)
      })
      window.location.reload()
    } catch {
      setStorageMessage('Could not import data')
    }
  }

  useEffect(() => {
    const timeout = window.setTimeout(() => {
      setLibraryReady(true)
    }, 900)

    return () => window.clearTimeout(timeout)
  }, [])

  useLayoutEffect(() => {
    const currentRects = new Map<string, DOMRect>()

    cardRefs.current.forEach((element, slug) => {
      const rect = element.getBoundingClientRect()
      if (rect.width > 0 && rect.height > 0) {
        currentRects.set(slug, rect)
      }
    })

    if (cardRects.current.size > 0) {
      currentRects.forEach((currentRect, slug) => {
        const element = cardRefs.current.get(slug)
        const previousRect = cardRects.current.get(slug)
        if (!element) return

        if (!previousRect) {
          const animation = element.animate(
            [
              { opacity: 0, transform: 'translateY(18px) scale(0.96)' },
              { opacity: 1, transform: 'translateY(0) scale(1)' },
            ],
            { duration: 360, easing: 'cubic-bezier(0.2, 0.8, 0.25, 1)' },
          )
          animation.addEventListener('finish', () => animation.cancel(), {
            once: true,
          })
          return
        }

        const deltaX = previousRect.left - currentRect.left
        const deltaY = previousRect.top - currentRect.top
        if (Math.abs(deltaX) < 1 && Math.abs(deltaY) < 1) return

        const animation = element.animate(
          [
            { transform: `translate(${deltaX}px, ${deltaY}px)` },
            { transform: 'translate(0, 0)' },
          ],
          { duration: 420, easing: 'cubic-bezier(0.2, 0.8, 0.25, 1)' },
        )
        animation.addEventListener('finish', () => animation.cancel(), {
          once: true,
        })
      })
    }

    cardRects.current = currentRects
  }, [showSolved])

  return (
    <div className="library-page">
      <header className="library-header">
        <Link className="library-brand" to="/" aria-label="Murdoku home">
          <span className="brand-mark" aria-hidden="true">
            <span />
            <span />
            <span />
            <span />
          </span>
          <span>
            <strong>MURDOKU</strong>
            <small>CASE FILES</small>
          </span>
        </Link>
        <div className="library-header-note">
          <span className="library-dot" />
          <span>Choose your board</span>
        </div>
      </header>

      <main className="library-main">
        <section className="library-intro">
          <div>
            <p className="library-kicker">YOUR CASE FILES</p>
            <h1>
              Pick a board.
              <br />
              <em>Start solving.</em>
            </h1>
          </div>
          <p>
            Choose a case to open its board. Every game keeps its own clues,
            placements, and progress right here in your browser.
          </p>
        </section>

        <div className="board-library-toolbar">
          <label className="solved-filter">
            <input
              type="checkbox"
              checked={showSolved}
              onChange={(event) => setShowSolved(event.target.checked)}
            />
            <span className="filter-toggle" aria-hidden="true">
              <span />
            </span>
            <span>Show solved cases</span>
          </label>
          <span>
            {showSolved ? 'All case files' : 'Active case files'}
          </span>
          <div className="library-data-actions">
            <button
              type="button"
              onClick={() => setIsExportConfirmOpen(true)}
            >
              Export
            </button>
            <button
              type="button"
              onClick={() => importInputRef.current?.click()}
            >
              Import
            </button>
            <input
              ref={importInputRef}
              type="file"
              accept="application/json,.json"
              onChange={importLocalStorage}
              hidden
            />
          </div>
        </div>

        <section
          className={`board-library ${libraryReady ? 'library-ready' : ''}`.trim()}
          aria-label="Game boards"
        >
          {boardsByDifficulty.map((game, index) => {
            const savedGame = completedBoards.get(game.slug)
            const isSolved = savedGame !== undefined || game.solved === true
            const isFilteredOut = !showSolved && isSolved

            return (
              <Link
                className={`board-card board-card-${game.theme} ${isSolved ? 'is-solved' : ''} ${isFilteredOut ? 'is-filtered-out' : ''}`.trim()}
                to={`/${game.slug}`}
                key={game.slug}
                ref={(element) => {
                  if (element) {
                    cardRefs.current.set(game.slug, element)
                  } else {
                    cardRefs.current.delete(game.slug)
                  }
                }}
                aria-hidden={isFilteredOut}
                tabIndex={isFilteredOut ? -1 : undefined}
                style={{
                  '--card-index': index,
                  '--card-delay': `${index * 90}ms`,
                } as CSSProperties}
              >
              <span className="card-pin" aria-hidden="true" />
              <div className="card-preview">
                <img
                  src={game.image}
                  alt=""
                  style={{ objectPosition: game.previewPosition }}
                />
                <span className="card-tape card-tape-left" aria-hidden="true" />
                <span className="card-tape card-tape-right" aria-hidden="true" />
                {isSolved && (
                  <span className="solved-stamp" aria-label="Solved">
                    CASE
                    <br />
                    SOLVED
                  </span>
                )}
              </div>
              <div className="card-content">
                <div className="card-title-row">
                  <h2>{game.title}</h2>
                  <span className="card-arrow" aria-hidden="true">
                    ↗
                  </span>
                </div>
                <div className="card-meta">
                  <span
                    className={`card-status difficulty-${difficultyTone(game.difficulty)}`}
                  >
                    {game.difficulty}
                  </span>
                  <span>{game.dimensions}</span>
                  <span>{game.suspects} suspects</span>
                </div>
                {isSolved ? (
                  <span className="solved-time">
                    ✓ SOLVED
                    {savedGame && ` · ${formatTimer(savedGame.elapsedMs)}`}
                  </span>
                ) : (
                  <span className="card-open">OPEN CASE</span>
                )}
              </div>
            </Link>
          )
          })}
          {boardsByDifficulty.length === 0 ? (
            <div className="empty-board-library">
              No case files are available yet.
            </div>
          ) : (
            !showSolved &&
            boardsByDifficulty.every(
              (game) => completedBoards.has(game.slug) || game.solved === true,
            ) && (
              <div className="empty-board-library">
                All available cases are solved.
              </div>
            )
          )}
        </section>
      </main>

      <footer className="library-footer">
        <span>MURDOKU / CASE FILES</span>
        <span>Local games · No account needed</span>
      </footer>
      {storageMessage && (
        <div className="storage-toast" role="status" aria-live="polite">
          {storageMessage}
        </div>
      )}
      {isExportConfirmOpen && (
        <div
          className="export-confirm-backdrop"
          onClick={(event) => {
            if (event.target === event.currentTarget) {
              setIsExportConfirmOpen(false)
            }
          }}
        >
          <div
            className="export-confirm-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="export-confirm-title"
          >
            <h2 id="export-confirm-title">Download your game data?</h2>
            <p>This will download a JSON backup of your local game data.</p>
            <div className="export-confirm-actions">
              <button
                type="button"
                className="export-cancel-button"
                onClick={() => setIsExportConfirmOpen(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="export-confirm-button"
                onClick={() => {
                  setIsExportConfirmOpen(false)
                  exportLocalStorage()
                }}
              >
                Download JSON
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function BoardRoute() {
  const { boardSlug } = useParams()
  const game = boardDefinitions.find((board) => board.slug === boardSlug)

  if (!game) return <Navigate to="/" replace />
  return <GameBoard key={game.slug} game={game} />
}

function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<BoardLibrary />} />
        <Route path="/:boardSlug" element={<BoardRoute />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  )
}

export default App
