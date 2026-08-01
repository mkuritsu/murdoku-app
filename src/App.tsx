import { useEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties, MouseEvent, PointerEvent } from 'react'
import {
  BrowserRouter,
  Link,
  Navigate,
  Route,
  Routes,
  useParams,
} from 'react-router-dom'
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
}

type HitArea = {
  left: string
  top: string
  width: string
  height: string
}

type GameBoardDefinition = {
  slug: string
  title: string
  subtitle: string
  image: string
  previewPosition: string
  dimensions: string
  suspects: number
  status: string
  theme: 'green' | 'blue' | 'gold'
  solved?: boolean
  storageKey: string
}

const BOARD_SIZE = 12
const HOLD_DURATION = 1050
const HOLD_CIRCLE_DELAY = 200
const STORAGE_KEY = 'murdoku-grid-game-state-v1'
const PDF_PEOPLE_NAMES = [
  'Ana',
  'Bruna',
  'Caio',
  'Daniela',
  'Eduarda',
  'Filipe',
  'Guilherme',
  'Harlow',
  'Inês',
  'Joss',
  'Karina',
  'Verônica',
]

const COLOR_POOL = [
  '#e4584f',
  '#2b78c5',
  '#168c78',
  '#a04f9f',
  '#d49125',
  '#db6592',
  '#5b8c58',
  '#6d62bc',
  '#c8652c',
  '#20869a',
  '#b34b64',
  '#536578',
]

// These hit areas sit over the portrait cards in the supplied PDF image.
const PDF_PEOPLE_HIT_AREAS: HitArea[] = [
  { left: '2.1%', top: '23.2%', width: '9.4%', height: '14.0%' },
  { left: '14.6%', top: '24.5%', width: '9.2%', height: '13.6%' },
  { left: '27.6%', top: '23.1%', width: '9.2%', height: '13.7%' },
  { left: '40.1%', top: '26.0%', width: '9.4%', height: '14.0%' },
  { left: '2.0%', top: '45.6%', width: '9.5%', height: '13.8%' },
  { left: '14.7%', top: '47.8%', width: '9.0%', height: '13.5%' },
  { left: '27.6%', top: '44.1%', width: '9.3%', height: '13.8%' },
  { left: '40.3%', top: '46.9%', width: '9.3%', height: '13.8%' },
  { left: '1.9%', top: '67.2%', width: '9.5%', height: '13.9%' },
  { left: '14.7%', top: '69.8%', width: '9.0%', height: '13.6%' },
  { left: '27.6%', top: '65.8%', width: '9.3%', height: '13.7%' },
  { left: '40.4%', top: '69.4%', width: '9.3%', height: '13.7%' },
]

const BOARD_GAMES: GameBoardDefinition[] = [
  {
    slug: 'green-board',
    title: 'O Jardim Botânico',
    subtitle: 'The Botanical Garden',
    image: '/botanical-garden-board.png',
    previewPosition: '72% center',
    dimensions: '12×12',
    suspects: 12,
    status: 'ESPECIALISTA',
    theme: 'green',
    storageKey: STORAGE_KEY,
  },
  {
    slug: 'main-street',
    title: 'Rua Principal',
    subtitle: 'Main Street',
    image: '/botanical-garden-board.png',
    previewPosition: '58% center',
    dimensions: '12×12',
    suspects: 12,
    status: 'ESPECIALISTA',
    theme: 'blue',
    storageKey: `${STORAGE_KEY}-main-street`,
  },
  {
    slug: 'zoo-board',
    title: 'O zoológico',
    subtitle: 'The Zoo',
    image: '/botanical-garden-board.png',
    previewPosition: '90% center',
    dimensions: '12×12',
    suspects: 12,
    status: 'ESPECIALISTA',
    theme: 'gold',
    solved: true,
    storageKey: `${STORAGE_KEY}-zoo-board`,
  },
]

function personId(index: number) {
  let number = index + 1
  let id = ''

  while (number > 0) {
    const remainder = (number - 1) % 26
    id = String.fromCharCode(65 + remainder) + id
    number = Math.floor((number - 1) / 26)
  }

  return id
}

function shuffle<T>(items: T[]) {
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

function createPeople() {
  const colors = shuffle(COLOR_POOL)

  return PDF_PEOPLE_NAMES.map((name, index) => ({
    id: index === PDF_PEOPLE_NAMES.length - 1 ? 'V' : personId(index),
    name,
    color: colors[index],
  }))
}

function createBoard() {
  return Array.from({ length: BOARD_SIZE * BOARD_SIZE }, () => ({
    labels: [],
    crossed: false,
    manualCrossed: false,
    lockedByPerson: [],
    personId: null,
  }))
}

type SavedGame = {
  people: Person[]
  activePersonId: string
  board: Cell[]
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isPerson(value: unknown): value is Person {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.name === 'string' &&
    typeof value.color === 'string'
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

function readSavedGame(storageKey: string) {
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
      parsed.board.length !== BOARD_SIZE * BOARD_SIZE ||
      !parsed.board.every(isCell)
    ) {
      return null
    }
    if (typeof parsed.activePersonId !== 'string') return null
    if (!parsed.people.some((person) => person.id === parsed.activePersonId)) {
      return null
    }

    return {
      people: parsed.people,
      activePersonId: parsed.activePersonId,
      board: parsed.board,
    } satisfies SavedGame
  } catch {
    return null
  }
}

function GameBoard({ game }: { game: GameBoardDefinition }) {
  const [savedGame] = useState<SavedGame | null>(() =>
    readSavedGame(game.storageKey),
  )
  const [people] = useState<Person[]>(
    () => savedGame?.people ?? createPeople(),
  )
  const [activePersonId, setActivePersonId] = useState(
    () => savedGame?.activePersonId ?? 'A',
  )
  const boardRef = useRef<Cell[]>([])
  const [board, setBoard] = useState<Cell[]>(() => {
    const initialBoard = savedGame?.board ?? createBoard()
    boardRef.current = initialBoard
    return initialBoard
  })
  const historyRef = useRef<Cell[][]>([])
  const [canUndo, setCanUndo] = useState(false)
  const [holdIndex, setHoldIndex] = useState<number | null>(null)
  const [holdProgress, setHoldProgress] = useState(0)
  const [isDragging, setIsDragging] = useState(false)
  const [paintingMode, setPaintingMode] = useState<'label' | 'cross' | null>(
    null,
  )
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

  const activePerson =
    people.find((person) => person.id === activePersonId) ?? people[0]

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

  useEffect(() => {
    try {
      window.localStorage.setItem(
        game.storageKey,
        JSON.stringify({ people, activePersonId, board } satisfies SavedGame),
      )
    } catch {
      // Local storage can be unavailable or full; the in-memory board still works.
    }
  }, [game.storageKey, people, activePersonId, board])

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
  }

  function undoLastAction() {
    const previousBoard = historyRef.current.at(-1)
    if (!previousBoard) return

    historyRef.current = historyRef.current.slice(0, -1)
    boardRef.current = previousBoard
    setBoard(previousBoard)
    setCanUndo(historyRef.current.length > 0)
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
    if (!activePerson || boardRef.current[index]?.crossed) return

    const targetRow = Math.floor(index / BOARD_SIZE)
    const targetColumn = index % BOARD_SIZE

    updateBoard((currentBoard) =>
      currentBoard.map((cell, cellIndex) => {
        const row = Math.floor(cellIndex / BOARD_SIZE)
        const column = cellIndex % BOARD_SIZE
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
    updateBoard(() => createBoard())
  }

  function renderTiles() {
    return board.map((cell, index) => {
      const row = Math.floor(index / BOARD_SIZE) + 1
      const column = (index % BOARD_SIZE) + 1
      const labels = people.filter((person) =>
        cell.labels.includes(person.id),
      )
      const placedPerson = people.find(
        (person) => person.id === cell.personId,
      )
      const stateClass = cell.personId !== null
        ? 'tile-occupied'
        : cell.crossed
          ? 'tile-crossed'
          : cell.labels.length > 0
            ? 'tile-filled'
            : ''
      const selectedClass =
        cell.labels.includes(activePerson.id) || cell.personId === activePerson.id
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
            '--highlight-color': activePerson.color,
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
          title="Click to toggle · hold to place person · right-click to cross or remove person"
        >
          {holdIndex === index && (
            <span
              className="hold-progress"
              style={
                {
                  '--hold-progress': `${holdProgress * 100}%`,
                  '--highlight-color': activePerson.color,
                } as CSSProperties
              }
              aria-hidden="true"
            />
          )}
          {placedPerson ? (
            <span
              className={
                placedPerson.id === activePerson.id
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
                    person.id === activePerson.id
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
    <div className="full-screen-app">
      <aside className="side-toolbar">
        <div className="toolbar-brand">
          <span className="brand-mark" aria-hidden="true">
            <span />
            <span />
            <span />
            <span />
          </span>
          <span>
            <strong>MURDOKU</strong>
            <small>{game.title}</small>
          </span>
        </div>

        <div className="toolbar-center" aria-live="polite">
          <span className="selected-caption">SELECTED</span>
          <span
            className="selected-letter"
            style={{ backgroundColor: activePerson.color }}
          >
            {activePerson.id}
          </span>
          <strong>{activePerson.name}</strong>
          <span className="toolbar-divider" />
          <span className="toolbar-instruction">
            {isDragging
              ? paintingMode === 'cross'
                ? 'Painting crosses…'
                : 'Painting labels…'
              : placedPeople.has(activePerson.id)
                ? 'Placed · hold a tile to move'
                : 'Click to label · hold to place person'}
          </span>
        </div>

        <div className="toolbar-actions">
          <span className="board-counts">
            {placedPeople.size} placed · {placedLabels} labels · {crossedTiles} crossed
          </span>
          <button
            type="button"
            className="undo-button"
            onClick={undoLastAction}
            disabled={!canUndo}
            aria-label="Undo last action"
          >
            <span aria-hidden="true">↶</span>
            Undo
          </button>
          <button type="button" className="clear-button" onClick={clearBoard}>
            Clear marks
          </button>
        </div>
      </aside>

      <Link className="game-back-button" to="/">
        <span aria-hidden="true">←</span>
        <span>All boards</span>
      </Link>

      <main
        className="case-viewport"
        onPointerUp={() => finishPainting(null)}
        onPointerCancel={() => finishPainting(null)}
      >
        <div className="case-canvas">
          <img
            className="case-sheet-image"
            src={game.image}
            alt={`${game.title} game board and suspect list`}
            draggable="false"
          />

          <div className="people-select-layer" aria-label="Select a person">
            {people.map((person, index) => {
              const hitArea = PDF_PEOPLE_HIT_AREAS[index]
              const isActive = person.id === activePersonId
              const isPlaced = placedPeople.has(person.id)
              const hitClassName = [
                'person-hit',
                isActive ? 'active' : '',
                isPlaced ? 'placed' : '',
              ]
                .filter(Boolean)
                .join(' ')

              return (
                <button
                  type="button"
                  className={hitClassName}
                  key={person.id}
                  style={
                    {
                      ...hitArea,
                      '--person-color': person.color,
                      borderColor: isActive ? person.color : undefined,
                    } as CSSProperties
                  }
                  onClick={() => setActivePersonId(person.id)}
                  aria-label={`Select ${person.name}, label ${person.id}`}
                  aria-pressed={isActive}
                  title={`Select ${person.name} (${person.id})`}
                >
                  {isActive && (
                    <span
                      className="person-hit-badge"
                      style={{ backgroundColor: person.color }}
                      aria-hidden="true"
                    >
                      {isPlaced ? '✓' : person.id}
                    </span>
                  )}
                </button>
              )
            })}
          </div>

          <div
            className="case-board-overlay"
            style={{
              gridTemplateColumns: `repeat(${BOARD_SIZE}, 1fr)`,
              gridTemplateRows: `repeat(${BOARD_SIZE}, 1fr)`,
            }}
            aria-label={`Interactive ${game.title} game board`}
            onPointerUp={() => finishPainting(null)}
            onPointerCancel={() => finishPainting(null)}
            onPointerLeave={() => finishPainting(null)}
          >
            {renderTiles()}
          </div>
        </div>
      </main>

    </div>
  )
}

function BoardLibrary() {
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

        <section className="board-library" aria-label="Game boards">
          {BOARD_GAMES.map((game) => (
            <Link
              className={`board-card board-card-${game.theme}`}
              to={`/${game.slug}`}
              key={game.slug}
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
                {game.solved && (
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
                  <span className="card-status">{game.status}</span>
                  <span>{game.dimensions}</span>
                  <span>{game.suspects} suspects</span>
                </div>
                {game.solved ? (
                  <span className="solved-time">↻ 1:00:18</span>
                ) : (
                  <span className="card-open">OPEN CASE</span>
                )}
              </div>
            </Link>
          ))}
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
  const game = BOARD_GAMES.find((board) => board.slug === boardSlug)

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
