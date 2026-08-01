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
import { boardDefinitions } from './boards'
import type { BoardDefinition } from './boards/types'
import { COLOR_POOL } from './game/colors'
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
}

const HOLD_DURATION = 1050
const HOLD_CIRCLE_DELAY = 200
function difficultyTone(difficulty: string) {
  const normalized = difficulty
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')

  if (normalized.includes('facil')) return 'easy'
  if (normalized.includes('medio') || normalized.includes('medium')) return 'medium'
  if (normalized.includes('dificil') || normalized.includes('hard')) return 'hard'
  if (normalized.includes('especialista') || normalized.includes('expert')) return 'expert'
  return 'default'
}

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

function createPeople(board: BoardDefinition) {
  const colors = shuffle(COLOR_POOL)

  return board.people.map((person, index) => ({
    id: person.id,
    name: person.name,
    color: colors[index % colors.length],
    image: person.image,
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
  people: Person[]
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

function isPerson(value: unknown): value is Person {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.name === 'string' &&
    typeof value.color === 'string' &&
    typeof value.image === 'string'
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
  const [people] = useState<Person[]>(
    () => savedGame?.people ?? createPeople(game),
  )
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
  const [canUndo, setCanUndo] = useState(false)
  const [holdIndex, setHoldIndex] = useState<number | null>(null)
  const [holdProgress, setHoldProgress] = useState(0)
  const [, setIsDragging] = useState(false)
  const [, setPaintingMode] = useState<'label' | 'cross' | null>(null)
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
    setCanUndo(true)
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

    historyRef.current = historyRef.current.slice(0, -1)
    boardRef.current = previousBoard
    setBoard(previousBoard)
    setCanUndo(historyRef.current.length > 0)
    persistSavedGame(timerElapsedRef.current, { board: previousBoard })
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

  function startPainting(event: PointerEvent<HTMLButtonElement>, index: number) {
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

  function handleTileClick(event: MouseEvent<HTMLButtonElement>, index: number) {
    // Pointer interactions are completed in pointer-up; detail 0 is keyboard activation.
    if (event.detail === 0) toggleCellLabel(index)
  }

  function handleCellContextMenu(event: MouseEvent<HTMLButtonElement>) {
    event.preventDefault()
  }

  function clearBoard() {
    updateBoard(() => createBoard(boardRows(game), boardColumns(game)))
  }

  function selectPerson(personId: string) {
    setActivePersonId(personId)
    persistSavedGame(timerElapsedRef.current, { activePersonId: personId })
  }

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

  function renderTiles() {
    return board.map((cell, index) => {
      const columns = boardColumns(game)
      const row = Math.floor(index / columns) + 1
      const column = (index % columns) + 1
      const labels = people.filter((person) =>
        cell.labels.includes(person.id),
      )
      const placedPerson = people.find(
        (person) => person.id === cell.personId,
      )
      const highlightColor = activePerson?.color ?? '#7d8981'
      const stateClass = cell.personId !== null
        ? 'tile-occupied'
        : cell.crossed
          ? 'tile-crossed'
          : cell.labels.length > 0
            ? 'tile-filled'
            : ''
      const selectedClass =
        activePerson !== undefined &&
        (cell.labels.includes(activePerson.id) ||
          cell.personId === activePerson.id)
          ? 'has-selected-label'
          : ''
      const lockedClass =
        cell.lockedByPerson.length > 0 ? 'tile-locked' : ''
      const densityClass =
        labels.length >= 10
          ? 'labels-10-plus'
          : labels.length >= 5
            ? 'labels-5-plus'
            : ''

      return (
        <button
          type="button"
          className={`case-tile ${stateClass} ${selectedClass} ${lockedClass}`.trim()}
          style={{
            '--highlight-color': highlightColor,
          } as CSSProperties}
          key={index}
          onPointerDown={(event) => startPainting(event, index)}
          onPointerEnter={() => paintTile(index)}
          onPointerUp={() => finishPainting(index)}
          onPointerCancel={() => finishPainting(null)}
          onClick={(event) => handleTileClick(event, index)}
          onContextMenu={handleCellContextMenu}
          aria-label={`Row ${row}, column ${column}${
            placedPerson
              ? `, ${placedPerson.name} placed`
              : cell.crossed
                ? ', crossed'
                : labels.length > 0
                  ? `, labels ${labels.map((person) => person.id).join(', ')}`
                  : ', empty'
          }`}
        >
          {holdIndex === index && (
            <span
              className="hold-progress"
              style={
                {
                  '--hold-progress': `${holdProgress * 100}%`,
                  '--highlight-color': highlightColor,
                } as CSSProperties
              }
              aria-hidden="true"
            />
          )}
          {placedPerson ? (
            <span
              className={
                placedPerson.id === activePerson?.id
                  ? 'person-token selected-person-token'
                  : 'person-token'
              }
              style={{ backgroundColor: placedPerson.color }}
              aria-hidden="true"
            >
              {placedPerson.id}
            </span>
          ) : (
            <span
              className={`tile-labels ${densityClass}`.trim()}
              aria-hidden="true"
            >
              {labels.map((person) => (
                <span
                  className={
                    person.id === activePerson?.id
                      ? 'tile-label selected-label'
                      : 'tile-label'
                  }
                  key={person.id}
                  style={{
                    color: person.color,
                    borderColor: person.color,
                  }}
                >
                  {person.id}
                </span>
              ))}
            </span>
          )}
        </button>
      )
    })
  }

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
            style={{ aspectRatio: `${boardColumns(game)} / ${boardRows(game)}` }}
          >
            <img
              className="board-image"
              src={game.boardImage}
              alt={`${game.title} interactive board`}
              draggable="false"
            />
            <div
              className="case-board-overlay"
              style={{
                top: '0',
                left: '0',
                width: '100%',
                height: '100%',
                aspectRatio: 'auto',
                gridTemplateColumns: `repeat(${boardColumns(game)}, 1fr)`,
                gridTemplateRows: `repeat(${boardRows(game)}, 1fr)`,
              }}
              aria-label={`Interactive ${game.title} game board`}
              onPointerUp={() => finishPainting(null)}
              onPointerCancel={() => finishPainting(null)}
              onPointerLeave={() => finishPainting(null)}
            >
              {renderTiles()}
            </div>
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
          className="tool-button"
          onClick={undoLastAction}
          disabled={!canUndo}
          title="Undo last action"
        >
          <span aria-hidden="true">↶</span>
          <small>Undo</small>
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
  const [showSolved, setShowSolved] = useState(true)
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
    setLibraryReady(true)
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
          <span>
            {showSolved ? 'All case files' : 'Active case files'}
          </span>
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
          <div className="library-data-actions">
            <button type="button" onClick={exportLocalStorage}>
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
            {storageMessage && (
              <span role="status">{storageMessage}</span>
            )}
          </div>
        </div>

        <section
          className={`board-library ${libraryReady ? 'library-ready' : ''}`.trim()}
          aria-label="Game boards"
        >
          {boardDefinitions.map((game, index) => {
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
          {!showSolved &&
            boardDefinitions.every(
              (game) => completedBoards.has(game.slug) || game.solved === true,
            ) && (
              <div className="empty-board-library">
                All available cases are solved.
              </div>
            )}
        </section>
      </main>

      <footer className="library-footer">
        <span>MURDOKU / CASE FILES</span>
        <span>Local games · No account needed</span>
      </footer>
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
