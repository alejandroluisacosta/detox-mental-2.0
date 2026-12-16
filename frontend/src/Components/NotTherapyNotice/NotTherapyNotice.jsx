import { useLocale } from '../../Context/LocaleContext.jsx';
import './NotTherapyNotice.css';

/**
 * The subtle "not therapy" line shown on every monthly reflection surface.
 * `tone="light"` is for dark backgrounds such as the story's end slide.
 */
const NotTherapyNotice = ({ tone = 'muted' }) => {
  const { t } = useLocale();
  return (
    <p className={`not-therapy-notice not-therapy-notice--${tone}`}>
      {t('notTherapy.notice')}
    </p>
  );
};

export default NotTherapyNotice;
