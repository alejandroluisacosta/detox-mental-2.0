import { useId } from 'react';
import { useLocale } from '../../Context/LocaleContext.jsx';
import NotTherapyNotice from '../NotTherapyNotice/NotTherapyNotice.jsx';
import './MonthlyConcern.css';

/**
 * The one calm screen a Monthly Reflection with a Concern Flag shows instead
 * of the story and the analysis. Which support resources appear is copy:
 * each locale fills up to RESOURCE_SLOTS slots, and an empty label leaves one out.
 */
const RESOURCE_SLOTS = ['resource1', 'resource2'];

const MonthlyConcern = () => {
  const { t } = useLocale();
  const titleId = useId();
  const resources = RESOURCE_SLOTS.filter((slot) => t(`monthlyConcern.${slot}.label`) !== '');

  return (
    <section className="monthly-concern" aria-labelledby={titleId}>
      <h2 id={titleId} className="monthly-concern__title">{t('monthlyConcern.title')}</h2>
      <p className="monthly-concern__text">{t('monthlyConcern.body')}</p>
      <p className="monthly-concern__text">{t('monthlyConcern.resourcesLead')}</p>
      <ul className="monthly-concern__resources">
        {resources.map((id) => (
          <li key={id} className="monthly-concern__resource">
            <a className="monthly-concern__link" href={t(`monthlyConcern.${id}.href`)}>
              {t(`monthlyConcern.${id}.label`)}
            </a>
            <span className="monthly-concern__detail">{t(`monthlyConcern.${id}.detail`)}</span>
          </li>
        ))}
      </ul>
      <NotTherapyNotice />
    </section>
  );
};

export default MonthlyConcern;
