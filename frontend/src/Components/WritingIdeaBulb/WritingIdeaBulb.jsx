import './WritingIdeaBulb.css';

/**
 * Light bulb next to COMPLETAR. Presentational only: the composer decides the
 * mode ('hidden' | 'dim' | 'save' | 'list') and what a tap does. The dot is
 * always rendered so it can fade in and out; it shows only in 'list' mode.
 */
const WritingIdeaBulb = ({ ref, mode, label, onClick, disabled = false }) => {
  if (mode === 'hidden') return null;
  return (
    <button
      ref={ref}
      type="button"
      className={`writing-idea-bulb writing-idea-bulb--${mode}`}
      onClick={onClick}
      disabled={disabled || mode === 'dim'}
      aria-label={label}
      title={label}
    >
      <span className="writing-idea-bulb__icon" aria-hidden="true" />
      <span className="writing-idea-bulb__dot" aria-hidden="true" />
    </button>
  );
};

export default WritingIdeaBulb;
