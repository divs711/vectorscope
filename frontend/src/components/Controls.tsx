type ControlsProps = {
  liveMode: boolean;
  onReset: () => void;
  onToggleLiveMode: () => void;
};

export function Controls({ liveMode, onReset, onToggleLiveMode }: ControlsProps) {
  return (
    <div className="controls-bar">
      <button className="ghost-button" onClick={onReset} type="button">
        Reset View
      </button>
      <button
        className={`toggle-button ${liveMode ? "is-live" : ""}`}
        onClick={onToggleLiveMode}
        type="button"
      >
        <span className="toggle-indicator" />
        {liveMode ? "Live motion on" : "Live motion off"}
      </button>
    </div>
  );
}

