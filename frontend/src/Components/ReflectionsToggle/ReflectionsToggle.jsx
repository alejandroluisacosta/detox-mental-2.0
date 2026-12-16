import { Link } from 'react-router-dom';
import { useLocale } from '../../Context/LocaleContext.jsx';
import './ReflectionsToggle.css';

const VIEWS = [
  { key: 'weekly', to: '/journal/summary', labelKey: 'reflections.weekly' },
  { key: 'monthly', to: '/journal/summary/monthly', labelKey: 'reflections.monthly' },
];

/** Switches the Reflections page between the Weekly and Monthly Reflection. */
const ReflectionsToggle = ({ current }) => {
  const { t } = useLocale();
  return (
    <nav className="reflections-toggle" aria-label={t('reflections.periodLabel')}>
      {VIEWS.map((view) => (
        <Link
          key={view.key}
          to={view.to}
          className={`reflections-toggle__option${view.key === current ? ' reflections-toggle__option--current' : ''}`}
          aria-current={view.key === current ? 'page' : undefined}
        >
          {t(view.labelKey)}
        </Link>
      ))}
    </nav>
  );
};

export default ReflectionsToggle;
