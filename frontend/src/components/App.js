import '../styles/App.css';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chessboard } from 'react-chessboard';
import { Chess } from 'chess.js';
import { getBestMove } from '../game/ai';
import { getHighlightStyles, getLastMoveStyles, BOARD_THEMES } from '../game/boardStyles';
import {
  cloneGame,
  getCapturedPieces,
  getGameStatus,
  getLastMoveFromHistory,
  getLegalMoves,
  getMovePairs,
  isPromotionMove,
} from '../game/chessUtils';
import { fetchRecentGames, fetchMyGames, fetchMyStats, saveGame } from '../api/games';
import { subscribeToAuth, loginWithGoogle, loginAsGuest, logoutUser, isFirebaseConfigured, checkServerGoogleOAuth } from '../firebase';
import GameOverModal from './GameOverModal';
import GameSetup from './GameSetup';
import LoginScreen from './LoginScreen';
import PromotionPicker from './PromotionPicker';
import AuthBar from './AuthBar';
import GameReplayModal from './GameReplayModal';

const logo = `${process.env.PUBLIC_URL || ''}/logo.png`;

const MAX_UNDOS_PER_MATCH = 3;
const INITIAL_UNDOS = { w: MAX_UNDOS_PER_MATCH, b: MAX_UNDOS_PER_MATCH };
const LOCAL_HISTORY_KEY = 'chess-local-match-history';
const PIECE_NAMES = { p: 'Pawn', n: 'Knight', b: 'Bishop', r: 'Rook', q: 'Queen' };
const PIECE_SYMBOLS = {
  white: { p: '♙', n: '♘', b: '♗', r: '♖', q: '♕' },
  black: { p: '♟', n: '♞', b: '♝', r: '♜', q: '♛' },
};

function readLocalGames() {
  try {
    const raw = window.localStorage.getItem(LOCAL_HISTORY_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch (_err) {
    return [];
  }
}

function writeLocalGames(games) {
  try {
    window.localStorage.setItem(LOCAL_HISTORY_KEY, JSON.stringify(games.slice(0, 30)));
  } catch (_err) {
    // Ignore storage quota errors
  }
}

function calculateOutcome(playerColor, result) {
  if (!playerColor || !['w', 'b'].includes(playerColor)) return null;
  if (result === '1/2-1/2') return 'draw';
  if ((playerColor === 'w' && result === '1-0') || (playerColor === 'b' && result === '0-1')) {
    return 'win';
  }
  return 'loss';
}

function computeStatsFromGames(games) {
  const gamesPlayed = games.length;
  const wins = games.filter((g) => g.outcome === 'win').length;
  const losses = games.filter((g) => g.outcome === 'loss').length;
  const draws = games.filter((g) => g.outcome === 'draw').length;
  return {
    gamesPlayed,
    wins,
    losses,
    draws,
    winRate: gamesPlayed > 0 ? Math.round((wins / gamesPlayed) * 100) : 0,
  };
}

function CapturedGroup({ title, color, pieces }) {
  return (
    <div className="capture-group">
      <strong>{title}</strong>
      <p>
        {pieces.length
          ? pieces.map((piece, index) => (
              <span
                key={`${piece}-${index}`}
                className="piece-symbol"
                aria-label={`${color} ${PIECE_NAMES[piece]}`}
                title={`${color} ${PIECE_NAMES[piece]}`}
              >
                {PIECE_SYMBOLS[color.toLowerCase()][piece]}
              </span>
            ))
          : 'None'}
      </p>
    </div>
  );
}

function App() {
  const [game, setGame] = useState(new Chess());
  const [isThinking, setIsThinking] = useState(false);
  const [pendingPromotion, setPendingPromotion] = useState(null);
  const [selectedSquare, setSelectedSquare] = useState(null);
  const [lastMove, setLastMove] = useState(null);
  const [boardThemeKey, setBoardThemeKey] = useState('classic');
  const [difficulty, setDifficulty] = useState('easy');
  const [setupDifficulty, setSetupDifficulty] = useState('easy');
  const [mode, setMode] = useState('ai');
  const [setupMode, setSetupMode] = useState('ai');
  const [playerColor, setPlayerColor] = useState(null);
  const [playerName, setPlayerName] = useState(() => window.localStorage.getItem('chess-player-name') || 'Player');
  const [undosRemaining, setUndosRemaining] = useState(INITIAL_UNDOS);
  const [viewMoveIndex, setViewMoveIndex] = useState(null);

  // Auth & Match History states
  const [user, setUser] = useState(null);
  const [guestSession, setGuestSession] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authError, setAuthError] = useState(null);
  const [serverGoogleOAuth, setServerGoogleOAuth] = useState(false);
  const [showLoginModal, setShowLoginModal] = useState(false);
  const [recentGames, setRecentGames] = useState([]);
  const [myGames, setMyGames] = useState([]);
  const [myStats, setMyStats] = useState(null);
  const [localGames, setLocalGames] = useState(() => readLocalGames());
  const [archiveStatus, setArchiveStatus] = useState('loading');
  const [selectedReplayGame, setSelectedReplayGame] = useState(null);

  const [boardWidth, setBoardWidth] = useState(560);
  const computerMoveTimeout = useRef(null);
  const boardContainerRef = useRef(null);
  const moveListRef = useRef(null);
  const savedPgnRef = useRef(null);

  const activeAccount = user || guestSession;
  const computerColor = mode === 'ai' && playerColor ? (playerColor === 'w' ? 'b' : 'w') : null;
  const status = getGameStatus(game, isThinking, playerColor, mode);
  const moveHistory = game.history();
  const movePairs = getMovePairs(moveHistory);
  const capturedPieces = getCapturedPieces(game);
  const boardTheme = BOARD_THEMES[boardThemeKey];

  const isPreviewing = viewMoveIndex !== null && viewMoveIndex < moveHistory.length;
  const activePly = viewMoveIndex !== null ? viewMoveIndex : moveHistory.length;

  const { displayedFen, displayedLastMove } = useMemo(() => {
    if (viewMoveIndex === null || viewMoveIndex >= moveHistory.length) {
      return { displayedFen: game.fen(), displayedLastMove: lastMove };
    }
    const replay = new Chess();
    let moveObj = null;
    for (let i = 0; i < viewMoveIndex; i += 1) {
      if (moveHistory[i]) {
        moveObj = replay.move(moveHistory[i]);
      }
    }
    return {
      displayedFen: replay.fen(),
      displayedLastMove: moveObj ? { from: moveObj.from, to: moveObj.to } : null,
    };
  }, [game, lastMove, moveHistory, viewMoveIndex]);

  const legalMoves = !isPreviewing && selectedSquare ? getLegalMoves(game, selectedSquare) : [];
  const customSquareStyles = {
    ...getLastMoveStyles(displayedLastMove, boardTheme),
    ...(!isPreviewing && selectedSquare ? getHighlightStyles(selectedSquare, legalMoves, boardTheme) : {}),
  };

  const lastMovedSide = moveHistory.length > 0 ? (game.turn() === 'w' ? 'b' : 'w') : null;
  const activeUndoSide = mode === 'local' ? lastMovedSide : playerColor;
  const activeUndosRemaining = activeUndoSide ? undosRemaining[activeUndoSide] : MAX_UNDOS_PER_MATCH;

  const minMovesToUndo = mode === 'ai' && playerColor === 'b' ? 2 : 1;
  const canUndo =
    Boolean(playerColor) &&
    !status.isGameOver &&
    Boolean(activeUndoSide) &&
    activeUndosRemaining > 0 &&
    moveHistory.length >= minMovesToUndo;

  const activeSideLabel = activeUndoSide === 'w' ? 'White' : 'Black';
  const undoTitle =
    mode === 'local'
      ? !activeUndoSide
        ? `No moves to undo yet (White ${undosRemaining.w}/${MAX_UNDOS_PER_MATCH}, Black ${undosRemaining.b}/${MAX_UNDOS_PER_MATCH})`
        : activeUndosRemaining === 0
          ? `${activeSideLabel} has no undo moves remaining in this match`
          : `Undo ${activeSideLabel}'s last move (${activeUndosRemaining} remaining for ${activeSideLabel})`
      : activeUndosRemaining === 0
        ? 'No undo moves remaining in this match'
        : `Undo last move (${activeUndosRemaining} remaining)`;

  // Subscribe to Auth (Backend OAuth session + Firebase fallback)
  useEffect(() => {
    let active = true;
    checkServerGoogleOAuth().then((enabled) => {
      if (active) setServerGoogleOAuth(enabled);
    });

    const unsubscribe = subscribeToAuth(
      (currentUser) => {
        setUser(currentUser);
        setAuthLoading(false);
        if (currentUser) {
          setAuthError(null);
          setGuestSession(null);
          setShowLoginModal(false);
          if (currentUser.displayName) {
            setPlayerName(currentUser.displayName);
          }
        }
      },
      (errMessage) => {
        if (active) setAuthError(errMessage);
      }
    );
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  // Fetch Public Games
  const loadRecentGames = useCallback(async () => {
    try {
      const data = await fetchRecentGames(10);
      setRecentGames(data.games || []);
      setArchiveStatus('ready');
    } catch (_err) {
      setArchiveStatus('unavailable');
    }
  }, []);

  // Fetch User Games & Stats
  const loadMyData = useCallback(async () => {
    if (!user) {
      setMyGames([]);
      setMyStats(null);
      return;
    }
    try {
      const [gamesData, statsData] = await Promise.all([
        fetchMyGames(20).catch(() => ({ games: [] })),
        fetchMyStats().catch(() => ({ stats: null })),
      ]);
      setMyGames(gamesData.games || []);
      setMyStats(statsData.stats);
    } catch (_err) {
      // Non-critical
    }
  }, [user]);

  useEffect(() => {
    loadRecentGames();
  }, [loadRecentGames]);

  useEffect(() => {
    loadMyData();
  }, [loadMyData]);

  // Auto-scroll move history to latest move when live
  useEffect(() => {
    if (moveListRef.current && viewMoveIndex === null) {
      moveListRef.current.scrollTop = moveListRef.current.scrollHeight;
    }
  }, [moveHistory.length, viewMoveIndex]);

  const clearComputerMove = useCallback(() => {
    if (computerMoveTimeout.current) {
      clearTimeout(computerMoveTimeout.current);
      computerMoveTimeout.current = null;
    }
  }, []);

  const scheduleComputerMove = useCallback(() => {
    setIsThinking(true);
    setSelectedSquare(null);
    computerMoveTimeout.current = setTimeout(() => {
      setGame((currentGame) => {
        const nextGame = cloneGame(currentGame);
        const bestMove = getBestMove(nextGame, difficulty, computerColor);
        if (nextGame.game_over() || bestMove === null) return nextGame;
        const move = nextGame.move(bestMove.san);
        setLastMove(move ? { from: move.from, to: move.to } : null);
        return nextGame;
      });
      setIsThinking(false);
      computerMoveTimeout.current = null;
    }, 300);
  }, [computerColor, difficulty]);

  const makeMove = (source, target, promotion = 'q') => {
    const nextGame = cloneGame(game);
    const move = nextGame.move({ from: source, to: target, promotion });
    if (!move) return false;
    setGame(nextGame);
    setLastMove({ from: move.from, to: move.to });
    setSelectedSquare(null);
    setViewMoveIndex(null);
    if (mode === 'ai' && !nextGame.game_over()) scheduleComputerMove();
    return true;
  };

  function onDrop(source, target) {
    const isPlayersTurn = mode === 'local' || game.turn() === playerColor;
    if (
      !playerColor ||
      status.isGameOver ||
      isThinking ||
      pendingPromotion ||
      isPreviewing ||
      !isPlayersTurn
    ) {
      return false;
    }
    if (isPromotionMove(game, source, target, game.turn())) {
      setPendingPromotion({ source, target });
      setSelectedSquare(null);
      return false;
    }
    return makeMove(source, target);
  }

  function choosePromotion(piece) {
    if (!pendingPromotion) return;
    const { source, target } = pendingPromotion;
    setPendingPromotion(null);
    makeMove(source, target, piece);
  }

  function undoTurn() {
    if (!canUndo || !activeUndoSide) return;
    clearComputerMove();
    setIsThinking(false);
    setPendingPromotion(null);
    setSelectedSquare(null);
    setViewMoveIndex(null);
    setGame((currentGame) => {
      const nextGame = cloneGame(currentGame);
      const movesToUndo = mode === 'ai' && nextGame.turn() === playerColor ? 2 : 1;
      for (let index = 0; index < movesToUndo; index += 1) {
        if (!nextGame.undo()) break;
      }
      setLastMove(getLastMoveFromHistory(nextGame));
      return nextGame;
    });
    setUndosRemaining((prev) => ({
      ...prev,
      [activeUndoSide]: Math.max(0, prev[activeUndoSide] - 1),
    }));
  }

  const restartGame = useCallback(() => {
    clearComputerMove();
    savedPgnRef.current = null;
    setGame(new Chess());
    setIsThinking(false);
    setPendingPromotion(null);
    setSelectedSquare(null);
    setLastMove(null);
    setViewMoveIndex(null);
    setUndosRemaining(INITIAL_UNDOS);
    setPlayerColor(null);
    setSetupDifficulty(difficulty);
    setSetupMode(mode);
  }, [clearComputerMove, difficulty, mode]);

  const startGame = useCallback(
    (color) => {
      clearComputerMove();
      savedPgnRef.current = null;
      setMode(setupMode);
      setPlayerColor(color);
      if (setupMode === 'ai') setDifficulty(setupDifficulty);
      setGame(new Chess());
      setIsThinking(false);
      setPendingPromotion(null);
      setSelectedSquare(null);
      setLastMove(null);
      setViewMoveIndex(null);
      setUndosRemaining(INITIAL_UNDOS);
    },
    [clearComputerMove, setupDifficulty, setupMode]
  );

  const handlePlayAsGuest = useCallback(async () => {
    const fallbackName = playerName.trim() || 'Guest';
    if (isFirebaseConfigured) {
      try {
        await loginAsGuest();
        setShowLoginModal(false);
        return;
      } catch (_err) {
        // Fallback to local guest session if anonymous auth is disabled
      }
    }
    setGuestSession({
      uid: null,
      displayName: fallbackName,
      isAnonymous: true,
      isLocalGuest: true,
    });
    setShowLoginModal(false);
  }, [playerName]);

  const handleLogout = useCallback(async () => {
    setGuestSession(null);
    if (user) {
      await logoutUser().catch(() => {});
    }
    restartGame();
    setShowLoginModal(false);
  }, [restartGame, user]);

  function handleSquareClick(square) {
    if (isPreviewing) {
      setViewMoveIndex(null);
      return;
    }
    const isPlayersTurn = mode === 'local' || game.turn() === playerColor;
    if (!playerColor || status.isGameOver || isThinking || pendingPromotion || !isPlayersTurn) return;
    const clickedPiece = game.get(square);
    const existingMove = legalMoves.find((move) => move.to === square);
    if (selectedSquare && existingMove) {
      onDrop(selectedSquare, square);
    } else if (clickedPiece?.color === game.turn()) {
      setSelectedSquare(square);
    } else {
      setSelectedSquare(null);
    }
  }

  useEffect(() => {
    const handleKeyPress = (event) => {
      if (
        event.key === 'Enter' &&
        status.isGameOver &&
        event.target?.tagName !== 'INPUT' &&
        event.target?.tagName !== 'TEXTAREA'
      ) {
        restartGame();
      }
    };
    window.addEventListener('keydown', handleKeyPress);
    return () => window.removeEventListener('keydown', handleKeyPress);
  }, [restartGame, status.isGameOver]);

  useEffect(() => clearComputerMove, [clearComputerMove]);

  useEffect(() => {
    window.localStorage.setItem('chess-player-name', playerName);
  }, [playerName]);

  // Save game on game over (both local history & cloud API)
  useEffect(() => {
    const history = game.history();
    if (!playerColor || !status.isGameOver || history.length === 0) return;
    const pgn = game.pgn();
    if (!pgn || savedPgnRef.current === pgn) return;
    savedPgnRef.current = pgn;

    const aiName = `Chess AI (${difficulty})`;
    const humanName = (user?.displayName || playerName).trim() || 'Player';
    const whitePlayer = mode === 'ai' ? (playerColor === 'w' ? humanName : aiName) : 'White';
    const blackPlayer = mode === 'ai' ? (playerColor === 'b' ? humanName : aiName) : 'Black';
    const result = game.in_checkmate() ? (game.turn() === 'w' ? '0-1' : '1-0') : '1/2-1/2';
    const outcome = calculateOutcome(playerColor, result);

    const localRecord = {
      id: `local-${Date.now()}`,
      whitePlayer,
      blackPlayer,
      playerColor,
      mode,
      difficulty: mode === 'ai' ? difficulty : null,
      result,
      outcome,
      pgn,
      finalFen: game.fen(),
      createdAt: new Date().toISOString(),
    };

    setLocalGames((prev) => {
      const next = [localRecord, ...prev].slice(0, 30);
      writeLocalGames(next);
      return next;
    });

    saveGame({
      whitePlayer,
      blackPlayer,
      playerColor,
      mode,
      difficulty,
      result,
      pgn,
      finalFen: game.fen(),
    })
      .then(() => {
        loadRecentGames();
        loadMyData();
        setArchiveStatus('ready');
      })
      .catch(() => setArchiveStatus('save-failed'));
  }, [
    difficulty,
    game,
    loadMyData,
    loadRecentGames,
    mode,
    playerColor,
    playerName,
    status.isGameOver,
    user,
  ]);

  useEffect(() => {
    if (playerColor && game.history().length === 0 && game.turn() === computerColor && !isThinking) {
      scheduleComputerMove();
    }
  }, [computerColor, game, isThinking, playerColor, scheduleComputerMove]);

  useEffect(() => {
    const container = boardContainerRef.current;
    if (!container) return undefined;
    const updateBoardWidth = () => {
      const width = Math.floor(container.clientWidth);
      const viewportHeightLimit =
        window.innerWidth > 900 ? Math.max(320, window.innerHeight - 170) : 640;
      if (width > 0) setBoardWidth(Math.min(620, width, viewportHeightLimit));
    };
    updateBoardWidth();
    window.addEventListener('resize', updateBoardWidth);
    if (typeof window.ResizeObserver !== 'function') {
      return () => window.removeEventListener('resize', updateBoardWidth);
    }
    const observer = new window.ResizeObserver(updateBoardWidth);
    observer.observe(container);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', updateBoardWidth);
    };
  }, []);

  const displayedMyGames = user && myGames.length > 0 ? myGames : localGames;
  const displayedMyStats =
    user && myStats && myStats.gamesPlayed > 0
      ? myStats
      : computeStatsFromGames(displayedMyGames);

  const googleAuthEnabled = isFirebaseConfigured || serverGoogleOAuth;
  const shouldShowLogin = (!authLoading && !activeAccount) || showLoginModal;
  const shouldShowSetup = !authLoading && activeAccount && !playerColor && !showLoginModal;

  return (
    <div className="app">
      <header className="header">
        <div className="brand">
          <img src={logo} alt="Chess Logo" className="game-image" />
          <div className="game-info">
            <h1>A chess game</h1>
            <span className="game-info-sub">Strategy · AI · Match History</span>
          </div>
        </div>

        <div className="header-right">
          <div className="theme-picker">
            <span className="label">Board colors</span>
            <div className="theme-options">
              {Object.entries(BOARD_THEMES).map(([key, theme]) => (
                <button
                  key={key}
                  type="button"
                  className={key === boardThemeKey ? 'theme-option active' : 'theme-option'}
                  onClick={() => setBoardThemeKey(key)}
                  aria-label={theme.name}
                  aria-pressed={key === boardThemeKey}
                  title={`${theme.name} board theme`}
                >
                  <span
                    className="theme-swatch"
                    style={{ background: `linear-gradient(135deg, ${theme.light} 50%, ${theme.dark} 50%)` }}
                    aria-hidden="true"
                  />
                  {theme.name}
                </button>
              ))}
            </div>
          </div>

          <AuthBar
            account={activeAccount}
            playerName={playerName}
            loading={authLoading}
            googleAuthEnabled={googleAuthEnabled}
            myGames={displayedMyGames}
            myStats={displayedMyStats}
            recentGames={recentGames}
            archiveStatus={archiveStatus}
            onLoginGoogle={loginWithGoogle}
            onOpenLogin={() => setShowLoginModal(true)}
            onLogout={handleLogout}
            onSelectReplayGame={setSelectedReplayGame}
          />
        </div>
      </header>

      <div className="top-actions" aria-label="Game controls">
        <div className="action-row">
          <button type="button" className="restart-button" onClick={restartGame}>
            Restart
          </button>
          <button
            type="button"
            className="undo-button"
            onClick={undoTurn}
            disabled={!canUndo}
            title={undoTitle}
          >
            <span>Undo</span>
            {mode === 'local' ? (
              <span className="undo-badges">
                <span
                  className={`undo-badge ${activeUndoSide === 'w' ? 'active-side' : ''} ${
                    undosRemaining.w === 0 ? 'empty' : ''
                  }`}
                  aria-label={`White undos remaining: ${undosRemaining.w} of ${MAX_UNDOS_PER_MATCH}`}
                >
                  ♔ {undosRemaining.w}/{MAX_UNDOS_PER_MATCH}
                </span>
                <span
                  className={`undo-badge ${activeUndoSide === 'b' ? 'active-side' : ''} ${
                    undosRemaining.b === 0 ? 'empty' : ''
                  }`}
                  aria-label={`Black undos remaining: ${undosRemaining.b} of ${MAX_UNDOS_PER_MATCH}`}
                >
                  ♚ {undosRemaining.b}/{MAX_UNDOS_PER_MATCH}
                </span>
              </span>
            ) : (
              <span className={`undo-badge ${activeUndosRemaining === 0 ? 'empty' : ''}`}>
                {activeUndosRemaining}/{MAX_UNDOS_PER_MATCH}
              </span>
            )}
          </button>
        </div>
        {playerColor && (
          <div className="match-pill">
            <span>{mode === 'ai' ? `vs AI (${difficulty})` : 'Local 2-Player'}</span>
            <span>·</span>
            <span>{playerColor === 'w' ? 'Playing White' : 'Playing Black'}</span>
          </div>
        )}
      </div>

      <main className="game-layout">
        <section className="board-panel" aria-label="Chess board" ref={boardContainerRef}>
          <div className="chessboard-container">
            <Chessboard
              position={displayedFen}
              onPieceDrop={onDrop}
              onSquareClick={handleSquareClick}
              boardWidth={boardWidth}
              customLightSquareStyle={{ backgroundColor: boardTheme.light }}
              customDarkSquareStyle={{ backgroundColor: boardTheme.dark }}
              customSquareStyles={customSquareStyles}
              boardOrientation={playerColor === 'b' ? 'black' : 'white'}
              isDraggablePiece={({ piece }) =>
                Boolean(playerColor) &&
                !isThinking &&
                !status.isGameOver &&
                !pendingPromotion &&
                !isPreviewing &&
                (mode === 'local' ? piece.startsWith(game.turn()) : piece.startsWith(playerColor))
              }
            />
            {status.isGameOver && !isPreviewing && (
              <GameOverModal status={status} onRestart={restartGame} />
            )}
            {pendingPromotion && (
              <PromotionPicker
                onChoose={choosePromotion}
                onCancel={() => setPendingPromotion(null)}
              />
            )}
          </div>
        </section>

        <aside className="side-panel" aria-label="Game details">
          <div className="status-card">
            <span className="label">Status</span>
            <strong>{status.title}</strong>
            <p>{status.detail}</p>
          </div>

          <div className="captured-pieces">
            <span className="label">Captured pieces</span>
            <div className="capture-grid">
              <CapturedGroup title="White captured" color="Black" pieces={capturedPieces.black} />
              <CapturedGroup title="Black captured" color="White" pieces={capturedPieces.white} />
            </div>
          </div>

          <div className="move-history">
            <div className="move-history-header">
              <div className="move-history-title-group">
                <span className="label">Move history</span>
                <span className="move-count-badge">{moveHistory.length}</span>
              </div>

              {moveHistory.length > 0 && (
                <div className="move-nav-controls" aria-label="Move history navigation">
                  <button
                    type="button"
                    className="move-nav-btn"
                    onClick={() => setViewMoveIndex(0)}
                    disabled={activePly === 0}
                    title="Start position"
                    aria-label="Go to start position"
                  >
                    |◀
                  </button>
                  <button
                    type="button"
                    className="move-nav-btn"
                    onClick={() => setViewMoveIndex(Math.max(0, activePly - 1))}
                    disabled={activePly === 0}
                    title="Previous move"
                    aria-label="Previous move"
                  >
                    ◀
                  </button>
                  <button
                    type="button"
                    className="move-nav-btn"
                    onClick={() => {
                      const nextPly = activePly + 1;
                      setViewMoveIndex(nextPly >= moveHistory.length ? null : nextPly);
                    }}
                    disabled={!isPreviewing}
                    title="Next move"
                    aria-label="Next move"
                  >
                    ▶
                  </button>
                  {isPreviewing && (
                    <button
                      type="button"
                      className="move-nav-btn live-btn"
                      onClick={() => setViewMoveIndex(null)}
                      title="Return to live board"
                    >
                      Live
                    </button>
                  )}
                </div>
              )}
            </div>

            {movePairs.length ? (
              <ol ref={moveListRef}>
                {movePairs.map((pair, pairIdx) => {
                  const whitePly = pairIdx * 2 + 1;
                  const blackPly = pairIdx * 2 + 2;
                  return (
                    <li key={pair.turn}>
                      <span className="move-turn-num">{pair.turn}.</span>
                      <button
                        type="button"
                        className={`move-chip ${activePly === whitePly ? 'active' : ''}`}
                        onClick={() =>
                          setViewMoveIndex(whitePly === moveHistory.length ? null : whitePly)
                        }
                      >
                        {pair.white}
                      </button>
                      {pair.black ? (
                        <button
                          type="button"
                          className={`move-chip ${activePly === blackPly ? 'active' : ''}`}
                          onClick={() =>
                            setViewMoveIndex(blackPly === moveHistory.length ? null : blackPly)
                          }
                        >
                          {pair.black}
                        </button>
                      ) : (
                        <span className="move-chip-empty" />
                      )}
                    </li>
                  );
                })}
              </ol>
            ) : (
              <p>No moves yet. Make your opening move!</p>
            )}
          </div>
        </aside>
      </main>

      {shouldShowLogin && (
        <LoginScreen
          loading={authLoading}
          googleAuthEnabled={googleAuthEnabled}
          initialError={authError}
          onLoginGoogle={loginWithGoogle}
          onPlayAsGuest={handlePlayAsGuest}
        />
      )}

      {shouldShowSetup && (
        <GameSetup
          account={activeAccount}
          mode={setupMode}
          difficulty={setupDifficulty}
          playerName={playerName}
          onPlayerNameChange={setPlayerName}
          onModeChange={setSetupMode}
          onDifficultyChange={setSetupDifficulty}
          onStart={startGame}
          onSwitchAccount={handleLogout}
        />
      )}

      {selectedReplayGame && (
        <GameReplayModal
          gameData={selectedReplayGame}
          boardTheme={boardTheme}
          onClose={() => setSelectedReplayGame(null)}
        />
      )}
    </div>
  );
}

export default App;
