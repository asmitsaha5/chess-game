const COLOR_OPTIONS = [
  { key: 'w', label: 'White', icon: '♔' },
  { key: 'b', label: 'Black', icon: '♚' },
];
const DIFFICULTY_OPTIONS = [
  { key: 'easy', label: 'Easy' },
  { key: 'medium', label: 'Medium' },
  { key: 'hard', label: 'Hard' },
];
const GAME_MODE_OPTIONS = [
  { key: 'ai', label: 'vs Computer' },
  { key: 'local', label: 'vs Human (local)' },
];

function OptionButtons({ options, selected, onSelect }) {
  return (
    <div className="welcome-difficulty-options">
      {options.map((option) => (
        <button
          key={option.key}
          type="button"
          className={option.key === selected ? 'welcome-difficulty-option active' : 'welcome-difficulty-option'}
          onClick={() => onSelect(option.key)}
          aria-pressed={option.key === selected}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

export default function GameSetup({
  mode,
  difficulty,
  playerName,
  onPlayerNameChange,
  onModeChange,
  onDifficultyChange,
  onStart,
}) {
  return (
    <div className="welcome-backdrop">
      <div className="welcome-card" role="dialog" aria-modal="true" aria-label="Choose player color">
        <span className="label">Welcome</span>
        <p>Set up your game</p>

        <div className="welcome-section">
          <label className="label" htmlFor="player-name">
            Your display name
          </label>
          <input
            id="player-name"
            className="player-name-input"
            maxLength={32}
            value={playerName}
            onChange={(event) => onPlayerNameChange(event.target.value)}
            placeholder="Player"
          />
          <small className="privacy-note">This name appears in the public game history.</small>
        </div>

        <div className="welcome-section">
          <span className="label">Game mode</span>
          <OptionButtons options={GAME_MODE_OPTIONS} selected={mode} onSelect={onModeChange} />
        </div>

        {mode === 'ai' && (
          <div className="welcome-section">
            <span className="label">Computer level</span>
            <OptionButtons options={DIFFICULTY_OPTIONS} selected={difficulty} onSelect={onDifficultyChange} />
          </div>
        )}

        <div className="welcome-section">
          <span className="label">{mode === 'local' ? 'Board orientation' : 'Play as'}</span>
          <div className="welcome-options">
            {COLOR_OPTIONS.map((option) => (
              <button
                key={option.key}
                type="button"
                className={`side-choice-btn side-${option.key}`}
                onClick={() => onStart(option.key)}
              >
                <span className="side-choice-icon" aria-hidden="true">
                  {option.icon}
                </span>
                <span>
                  {mode === 'local' ? `Start (${option.label} at bottom)` : `Play as ${option.label}`}
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
