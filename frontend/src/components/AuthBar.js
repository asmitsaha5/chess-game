import React, { useEffect, useRef, useState } from 'react';
import { isFirebaseConfigured } from '../firebase';

export default function AuthBar({
  account,
  playerName,
  loading,
  googleAuthEnabled = isFirebaseConfigured,
  myGames,
  myStats,
  recentGames,
  archiveStatus,
  onLoginGoogle,
  onOpenLogin,
  onLogout,
  onSelectReplayGame,
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [historyTab, setHistoryTab] = useState('my');
  const [errorMsg, setErrorMsg] = useState(null);
  const containerRef = useRef(null);

  useEffect(() => {
    if (!menuOpen) return undefined;

    const handleClickOutside = (event) => {
      if (containerRef.current && !containerRef.current.contains(event.target)) {
        setMenuOpen(false);
      }
    };

    const handleEscape = (event) => {
      if (event.key === 'Escape') {
        setMenuOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleEscape);
    };
  }, [menuOpen]);

  const handleGoogleLogin = async () => {
    try {
      setErrorMsg(null);
      await onLoginGoogle();
      setMenuOpen(false);
    } catch (err) {
      setErrorMsg(err?.message || 'Google sign-in failed');
    }
  };

  const handleLogout = async () => {
    setMenuOpen(false);
    setErrorMsg(null);
    await onLogout();
  };

  if (loading) {
    return (
      <div className="auth-bar">
        <span className="auth-status">Checking account…</span>
      </div>
    );
  }

  if (!account) {
    return (
      <div className="auth-bar logged-out">
        <button type="button" className="auth-button account-signin-pill" onClick={onOpenLogin}>
          Log In
        </button>
      </div>
    );
  }

  const isGuest = Boolean(account.isAnonymous || account.isLocalGuest);
  const displayName =
    account.displayName ||
    (isGuest ? (playerName?.trim() || 'Guest Player') : account.email?.split('@')[0] || 'Player');
  const accountSubtitle = isGuest
    ? 'Guest session'
    : account.email || 'Google account';

  return (
    <div className="auth-bar logged-in" ref={containerRef}>
      <button
        type="button"
        className={`account-trigger ${menuOpen ? 'open' : ''}`}
        onClick={() => setMenuOpen((prev) => !prev)}
        aria-expanded={menuOpen}
        aria-haspopup="true"
        aria-label={`Account menu for ${displayName}`}
      >
        {account.photoURL ? (
          <img src={account.photoURL} alt={displayName} className="user-avatar" />
        ) : (
          <div className="user-avatar-placeholder" aria-hidden="true">
            {displayName.charAt(0).toUpperCase()}
          </div>
        )}
        <div className="user-details">
          <span className="user-name">{displayName}</span>
          <span className="guest-tag">{isGuest ? 'Guest' : 'Account'}</span>
        </div>
        <span className="account-chevron" aria-hidden="true">▾</span>
      </button>

      {menuOpen && (
        <div className="account-popover" role="dialog" aria-label="Account details and match history">
          <div className="account-popover-header">
            <div className="user-profile-badge">
              {account.photoURL ? (
                <img src={account.photoURL} alt={displayName} className="user-avatar" />
              ) : (
                <div className="user-avatar-placeholder" aria-hidden="true">
                  {displayName.charAt(0).toUpperCase()}
                </div>
              )}
              <div className="user-details">
                <strong className="user-name">{displayName}</strong>
                <span className="account-subtitle">{accountSubtitle}</span>
              </div>
            </div>

            <div className="account-popover-actions">
              {isGuest && googleAuthEnabled && (
                <button
                  type="button"
                  className="auth-button upgrade-google-btn"
                  onClick={handleGoogleLogin}
                >
                  Log in
                </button>
              )}
              <button
                type="button"
                className="auth-button logout-button"
                onClick={handleLogout}
              >
                Log out
              </button>
            </div>
          </div>

          {errorMsg && <div className="auth-error">{errorMsg}</div>}

          {myStats && (
            <div className="stats-card-mini" aria-label="Player statistics">
              <div className="stats-item">
                <span>Played</span>
                <strong>{myStats.gamesPlayed || 0}</strong>
              </div>
              <div className="stats-item">
                <span>Won</span>
                <strong>{myStats.wins || 0}</strong>
              </div>
              <div className="stats-item">
                <span>Lost</span>
                <strong>{myStats.losses || 0}</strong>
              </div>
              <div className="stats-item">
                <span>Win %</span>
                <strong>{myStats.winRate || 0}%</strong>
              </div>
            </div>
          )}

          <div className="saved-games account-history-section">
            <div className="saved-games-header">
              <span className="label">Match History</span>
              <div className="saved-games-tabs">
                <button
                  type="button"
                  className={historyTab === 'my' ? 'tab-btn active' : 'tab-btn'}
                  onClick={() => setHistoryTab('my')}
                >
                  My Matches
                </button>
                <button
                  type="button"
                  className={historyTab === 'recent' ? 'tab-btn active' : 'tab-btn'}
                  onClick={() => setHistoryTab('recent')}
                >
                  Recent
                </button>
              </div>
            </div>

            {historyTab === 'my' && (
              <>
                {myGames.length ? (
                  <ol>
                    {myGames.map((savedGame) => (
                      <li key={savedGame.id}>
                        <div className="match-row-title">
                          {savedGame.outcome && (
                            <span className={`outcome-tag ${savedGame.outcome}`}>
                              {savedGame.outcome}
                            </span>
                          )}
                          <strong>
                            vs {savedGame.playerColor === 'w' ? savedGame.blackPlayer : savedGame.whitePlayer}
                          </strong>
                        </div>
                        <button
                          type="button"
                          className="replay-btn"
                          onClick={() => {
                            setMenuOpen(false);
                            onSelectReplayGame(savedGame);
                          }}
                        >
                          Replay
                        </button>
                        <small>
                          {savedGame.result} · {savedGame.mode === 'ai' ? `AI (${savedGame.difficulty})` : 'Local'} ·{' '}
                          {new Date(savedGame.createdAt).toLocaleDateString()}
                        </small>
                      </li>
                    ))}
                  </ol>
                ) : (
                  <p className="history-empty-text">
                    No completed games yet. Finish a match to see it here!
                  </p>
                )}
              </>
            )}

            {historyTab === 'recent' && (
              <>
                {archiveStatus === 'loading' && <p className="history-empty-text">Loading saved games…</p>}
                {archiveStatus === 'unavailable' && (
                  <p className="history-empty-text">
                    Public game history is unavailable. Start the API to view shared matches.
                  </p>
                )}
                {archiveStatus === 'save-failed' && (
                  <p className="history-empty-text">
                    Recent cloud matches could not be synced right now.
                  </p>
                )}
                {archiveStatus === 'ready' &&
                  (recentGames.length ? (
                    <ol>
                      {recentGames.map((savedGame) => (
                        <li key={savedGame.id}>
                          <strong>{savedGame.whitePlayer}</strong>
                          <span>vs</span>
                          <strong>{savedGame.blackPlayer}</strong>
                          <button
                            type="button"
                            className="replay-btn"
                            onClick={() => {
                              setMenuOpen(false);
                              onSelectReplayGame(savedGame);
                            }}
                            style={{ gridColumn: '1 / -1', justifySelf: 'start', marginTop: '4px' }}
                          >
                            Replay Match
                          </button>
                          <small>
                            {savedGame.result} · {new Date(savedGame.createdAt).toLocaleDateString()}
                          </small>
                        </li>
                      ))}
                    </ol>
                  ) : (
                    <p className="history-empty-text">Completed games will appear here.</p>
                  ))}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
