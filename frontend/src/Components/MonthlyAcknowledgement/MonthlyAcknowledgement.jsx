import { useLocale } from '../../Context/LocaleContext.jsx';
import './MonthlyAcknowledgement.css';

/**
 * One-time notice before the first Monthly Reflection: reflections are not
 * therapy. It has no close button; the only way on is to acknowledge it.
 */
const MonthlyAcknowledgement = ({ onAcknowledge, pending, failed }) => {
  const { t } = useLocale();
  return (
    <div className="modal-overlay monthly-acknowledgement__overlay">
      <div
        className="monthly-acknowledgement modal-fade-in"
        role="dialog"
        aria-modal="true"
        aria-labelledby="monthly-acknowledgement-title"
      >
        <h2 id="monthly-acknowledgement-title" className="monthly-acknowledgement__title">
          {t('monthlyAcknowledgement.title')}
        </h2>
        <p className="monthly-acknowledgement__text">
          {t('monthlyAcknowledgement.intro')}{' '}
          <strong>{t('monthlyAcknowledgement.notTherapy')}</strong>{' '}
          {t('monthlyAcknowledgement.help')}
        </p>
        {failed && (
          <p className="monthly-acknowledgement__error" role="alert">
            {t('monthlyAcknowledgement.failed')}
          </p>
        )}
        <button
          type="button"
          className="monthly-acknowledgement__button"
          onClick={onAcknowledge}
          disabled={pending}
        >
          {t('monthlyAcknowledgement.confirm')}
        </button>
      </div>
    </div>
  );
};

export default MonthlyAcknowledgement;
