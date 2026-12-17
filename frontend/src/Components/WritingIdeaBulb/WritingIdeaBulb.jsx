import './WritingIdeaBulb.css';

/**
 * Light bulb next to COMPLETAR. Presentational only: the composer decides the
 * mode ('hidden' | 'dim' | 'save') and what a tap does.
 */
const WritingIdeaBulb = ({ mode, label, onClick, disabled = false }) => {
  if (mode === 'hidden') return null;
  return (
    <button
      type="button"
      className={`writing-idea-bulb writing-idea-bulb--${mode}`}
      onClick={onClick}
      disabled={disabled || mode === 'dim'}
      aria-label={label}
      title={label}
    >
      <span className="writing-idea-bulb__icon" aria-hidden="true" />
    </button>
  );
};

export default WritingIdeaBulb;
