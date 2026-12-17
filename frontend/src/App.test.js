import { fireEvent, render, screen, within } from '@testing-library/react';
import App from './components/App';

jest.mock('react-chessboard', () => ({
  Chessboard: ({ onPieceDrop }) => {
    const React = require('react');
    return React.createElement(
      'div',
      { role: 'img', 'aria-label': 'Chessboard' },
      React.createElement(
        'button',
        {
          type: 'button',
          'data-testid': 'mock-drop-move',
          onClick: () => onPieceDrop && onPieceDrop('e2', 'e4'),
        },
        'Make move'
      )
    );
  },
}));

jest.mock('chess.js', () => ({
  Chess: class {
    constructor() {
      this._moves = [];
    }

    fen() {
      return `fen-${this._moves.length}`;
    }

    pgn() {
      return this._moves.map((m) => m.san).join(' ');
    }

    load() {}

    load_pgn(pgn) {
      if (!pgn) return;
      this._moves = pgn
        .split(/\s+/)
        .filter(Boolean)
        .map((san, idx) => ({
          san,
          from: idx % 2 === 0 ? 'e2' : 'e7',
          to: idx % 2 === 0 ? 'e4' : 'e5',
          color: idx % 2 === 0 ? 'w' : 'b',
          piece: 'p',
        }));
    }

    history(options) {
      if (options?.verbose) return [...this._moves];
      return this._moves.map((m) => m.san);
    }

    get(square) {
      if (square === 'e2') {
        return { type: 'p', color: 'w' };
      }
      return null;
    }

    turn() {
      return this._moves.length % 2 === 0 ? 'w' : 'b';
    }

    moves(options) {
      if (options?.square === 'e2') {
        return [{ from: 'e2', to: 'e4', piece: 'p', color: 'w', san: 'e4' }];
      }
      return [{ from: 'e7', to: 'e5', piece: 'p', color: 'b', san: 'e5' }];
    }

    board() {
      return Array.from({ length: 8 }, () => Array.from({ length: 8 }, () => null));
    }

    move(moveArg) {
      const color = this.turn();
      const san = typeof moveArg === 'string' ? moveArg : color === 'w' ? 'e4' : 'e5';
      const created = {
        san,
        from: color === 'w' ? 'e2' : 'e7',
        to: color === 'w' ? 'e4' : 'e5',
        color,
        piece: 'p',
      };
      this._moves.push(created);
      return created;
    }

    game_over() {
      return false;
    }

    in_checkmate() {
      return false;
    }

    in_stalemate() {
      return false;
    }

    insufficient_material() {
      return false;
    }

    in_threefold_repetition() {
      return false;
    }

    in_draw() {
      return false;
    }

    in_check() {
      return false;
    }

    undo() {
      return this._moves.pop() || null;
    }
  },
}));

test('shows Chess.com-style login screen first, then side/difficulty setup, and account menu with logout & match history', () => {
  render(<App />);

  expect(screen.getByRole('heading', { name: /a chess game/i })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /play as guest/i })).toBeInTheDocument();

  // Proceed as Guest -> Setup dialog
  fireEvent.click(screen.getByRole('button', { name: /play as guest/i }));

  expect(screen.getByText(/choose difficulty & side/i)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /play as white/i })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /play as black/i })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /easy/i })).toHaveAttribute('aria-pressed', 'true');
  expect(screen.getByRole('button', { name: /classic/i })).toHaveAttribute('aria-pressed', 'true');

  // Account button visible in top-right corner
  const accountBtn = screen.getByRole('button', { name: /account menu/i });
  expect(accountBtn).toBeInTheDocument();

  // Click account icon -> shows Match History and Log out
  fireEvent.click(accountBtn);
  const accountDialog = screen.getByRole('dialog', { name: /account details and match history/i });
  expect(within(accountDialog).getByText(/^match history$/i)).toBeInTheDocument();
  expect(within(accountDialog).getByRole('button', { name: /log out/i })).toBeInTheDocument();

  // Click Log out -> returns to login screen
  fireEvent.click(within(accountDialog).getByRole('button', { name: /log out/i }));
  expect(screen.getByRole('button', { name: /play as guest/i })).toBeInTheDocument();
});

test('gives each side 3 independent undos in vs Human (local) mode and updates interactive move history', () => {
  render(<App />);

  // Enter as Guest and choose Local 2-Player so moves are synchronous
  fireEvent.click(screen.getByRole('button', { name: /play as guest/i }));
  fireEvent.click(screen.getByRole('button', { name: /vs human \(local\)/i }));
  fireEvent.click(screen.getByRole('button', { name: /white at bottom/i }));

  const undoBtn = screen.getByRole('button', { name: /undo/i });
  const whiteUndoBadge = screen.getByLabelText(/white undos remaining/i);
  const blackUndoBadge = screen.getByLabelText(/black undos remaining/i);

  expect(undoBtn).toBeDisabled();
  expect(whiteUndoBadge).toHaveTextContent('3/3');
  expect(blackUndoBadge).toHaveTextContent('3/3');

  const makeMoveBtn = screen.getByTestId('mock-drop-move');

  // White makes a move and uses all 3 of White's undos
  for (let remaining = 2; remaining >= 0; remaining -= 1) {
    fireEvent.click(makeMoveBtn);
    expect(screen.getAllByRole('button', { name: 'e4' }).length).toBeGreaterThan(0);
    expect(undoBtn).toBeEnabled();
    fireEvent.click(undoBtn);
    expect(whiteUndoBadge).toHaveTextContent(`${remaining}/3`);
    expect(blackUndoBadge).toHaveTextContent('3/3');
  }

  // White has 0 undos left, so White cannot undo their next move
  fireEvent.click(makeMoveBtn);
  expect(undoBtn).toBeDisabled();

  // Black makes a move and still has all 3 of Black's undos
  fireEvent.click(makeMoveBtn);
  expect(undoBtn).toBeEnabled();

  for (let remaining = 2; remaining >= 0; remaining -= 1) {
    fireEvent.click(undoBtn);
    expect(whiteUndoBadge).toHaveTextContent('0/3');
    expect(blackUndoBadge).toHaveTextContent(`${remaining}/3`);
    if (remaining > 0) {
      expect(undoBtn).toBeDisabled(); // White's move is now on top with 0 undos left
      fireEvent.click(makeMoveBtn); // Black moves again
      expect(undoBtn).toBeEnabled();
    }
  }

  expect(undoBtn).toBeDisabled();
});

test('limits player to 3 undos in vs Computer mode', () => {
  jest.useFakeTimers();
  try {
    render(<App />);

    fireEvent.click(screen.getByRole('button', { name: /play as guest/i }));
    fireEvent.click(screen.getByRole('button', { name: /play as white/i }));

    const undoBtn = screen.getByRole('button', { name: /undo/i });
    expect(undoBtn).toBeDisabled();
    expect(undoBtn).toHaveTextContent('3/3');

    const makeMoveBtn = screen.getByTestId('mock-drop-move');

    for (let remaining = 2; remaining >= 0; remaining -= 1) {
      fireEvent.click(makeMoveBtn);
      expect(undoBtn).toBeEnabled();
      fireEvent.click(undoBtn);
      expect(undoBtn).toHaveTextContent(`${remaining}/3`);
    }

    fireEvent.click(makeMoveBtn);
    expect(undoBtn).toBeDisabled();
  } finally {
    jest.useRealTimers();
  }
});

function makeUnsignedTestJwt(payload) {
  const encode = (obj) =>
    btoa(JSON.stringify(obj)).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
  return `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode(payload)}.sig`;
}

test('shows Google login when server OAuth is enabled and signs in from #auth_token hash', async () => {
  const originalFetch = global.fetch;
  const futureExp = Math.floor(Date.now() / 1000) + 3600;
  const token = makeUnsignedTestJwt({
    purpose: 'session',
    uid: 'oauth-uid-1',
    email: 'ada@example.com',
    name: 'Ada Lovelace',
    picture: null,
    exp: futureExp,
  });

  global.fetch = jest.fn(async (url) => {
    if (String(url).includes('/api/auth/status')) {
      return { ok: true, status: 200, json: async () => ({ googleOAuth: true }) };
    }
    if (String(url).includes('/api/auth/me')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          user: { uid: 'oauth-uid-1', email: 'ada@example.com', displayName: 'Ada Lovelace', photoURL: null },
        }),
      };
    }
    return { ok: true, status: 200, json: async () => ({ games: [] }) };
  });

  window.history.replaceState(null, '', `/#auth_token=${encodeURIComponent(token)}`);

  try {
    render(<App />);
    expect(await screen.findByRole('button', { name: /account menu for ada lovelace/i })).toBeInTheDocument();
    expect(window.location.hash).toBe('');
  } finally {
    window.localStorage.removeItem('chess-auth-token');
    global.fetch = originalFetch;
  }
});

test('displays OAuth redirect errors from #auth_error hash on login screen', async () => {
  window.history.replaceState(null, '', '/#auth_error=Google%20sign-in%20was%20cancelled.');
  render(<App />);

  expect(await screen.findByRole('alert')).toHaveTextContent('Google sign-in was cancelled.');
  expect(window.location.hash).toBe('');
});
