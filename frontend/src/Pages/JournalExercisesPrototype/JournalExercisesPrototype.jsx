// PROTOTYPE — throwaway. Public Exercises page, layout B (filters + cards) chosen in round 1.
// The catalog below is PLACEHOLDER content; the real catalog is drafted and vetted separately.
import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import Navigation from '../../Components/Navigation/Navigation.jsx';
import '../JournalSummary/JournalSummary.css';
import './JournalExercisesPrototype.css';

const CATALOG = [
    {
        id: 'dichotomy-of-control',
        tradition: 'Estoicismo',
        name: 'Dicotomía del control',
        purpose: 'Separar lo que depende de ti de lo que no, para dejar de gastar energía en lo segundo.',
        minutes: 10,
        steps: [
            'Escribe la situación que te preocupa en una frase.',
            'Haz dos columnas: «depende de mí» y «no depende de mí».',
            'Reparte cada parte de la situación en una columna.',
            'Elige una sola acción de la primera columna para hoy.',
        ],
        source: 'Epicteto, Enquiridión, 1',
    },
    {
        id: 'premeditatio',
        tradition: 'Estoicismo',
        name: 'Premeditatio malorum, al revés',
        purpose: 'Mirar de frente lo que temes, y terminar en lo que harías y en lo que seguiría estando bien.',
        minutes: 10,
        steps: [
            'Nombra lo que temes que pase.',
            'Pregúntate: si pasara, ¿qué haría en las primeras 24 horas?',
            'Escribe tres cosas que seguirían estando bien.',
        ],
        source: 'Séneca, Cartas a Lucilio, 24',
    },
    {
        id: 'evening-review',
        tradition: 'Estoicismo',
        name: 'Examen de la noche',
        purpose: 'Repasar el día sin juzgarte, como lo haría un amigo justo.',
        minutes: 5,
        steps: [
            '¿Qué hice bien hoy?',
            '¿Qué haría distinto?',
            '¿Qué me llevo para mañana?',
        ],
        source: 'Séneca, Sobre la ira, III.36',
    },
    {
        id: 'thought-record',
        tradition: 'Inspirado en TCC',
        name: 'Registro de pensamientos',
        purpose: 'Separar lo que pasó de lo que tu mente dijo que pasó.',
        minutes: 15,
        steps: [
            'Situación: ¿qué pasó, dónde y con quién?',
            'Pensamiento automático: ¿qué te dijiste?',
            'Emoción: ¿qué sentiste y con qué intensidad (0–10)?',
            'Evidencia a favor y en contra del pensamiento.',
            'Una forma más equilibrada de verlo.',
        ],
        source: 'Adaptado de Beck, Cognitive Therapy of Depression (1979)',
    },
    {
        id: 'decatastrophizing',
        tradition: 'Inspirado en TCC',
        name: 'Descatastrofizar',
        purpose: 'Bajar el volumen de una predicción muy negativa preguntándole por su probabilidad.',
        minutes: 10,
        steps: [
            '¿Qué es lo peor que podría pasar?',
            '¿Qué es lo más probable que pase?',
            '¿Qué es lo mejor que podría pasar?',
            'Si pasara lo más probable, ¿cómo lo afrontarías?',
        ],
        source: 'Adaptado de Ellis y Beck',
    },
    {
        id: 'three-minute-breathing',
        tradition: 'Mindfulness',
        name: 'Espacio de respiración de 3 minutos',
        purpose: 'Una pausa corta para volver al cuerpo antes de reaccionar.',
        minutes: 3,
        steps: [
            'Minuto 1: nota qué piensas y sientes, sin cambiarlo.',
            'Minuto 2: lleva la atención a la respiración.',
            'Minuto 3: amplía la atención a todo el cuerpo.',
        ],
        source: 'Segal, Williams y Teasdale, MBCT (2002)',
    },
    {
        id: 'self-compassion-break',
        tradition: 'Mindfulness',
        name: 'Pausa de autocompasión',
        purpose: 'Tratarte en un momento difícil como tratarías a alguien que quieres.',
        minutes: 5,
        steps: [
            'Reconoce: «esto es un momento difícil».',
            'Recuerda: «a otras personas también les pasa».',
            'Pregúntate: «¿qué necesito oír ahora?», y dítelo.',
        ],
        source: 'Kristin Neff, Self-Compassion (2011)',
    },
    {
        id: 'defusion',
        tradition: 'ACT',
        name: '«Estoy teniendo el pensamiento de que…»',
        purpose: 'Tomar distancia de un pensamiento sin discutir con él.',
        minutes: 3,
        steps: [
            'Escribe el pensamiento tal cual: «no estoy a la altura».',
            'Reescríbelo: «estoy teniendo el pensamiento de que no estoy a la altura».',
            'Nota si cambia algo en cómo lo sientes.',
        ],
        source: 'Hayes, Strosahl y Wilson, ACT (1999)',
    },
];

const TRADITIONS = [...new Set(CATALOG.map((ex) => ex.tradition))];

const TRADITION_INFO = {
    Estoicismo:
        'Filosofía griega y romana (Epicteto, Séneca, Marco Aurelio). Propone distinguir lo que depende de ti de lo que no, y vivir de acuerdo con tus valores.',
    'Inspirado en TCC':
        'Ejercicios inspirados en la terapia cognitivo-conductual: observar cómo un pensamiento cambia lo que sientes y haces. Aquí son prácticas de autorreflexión, no tratamiento.',
    Mindfulness:
        'Atención plena: notar lo que pasa en tu mente y tu cuerpo, aquí y ahora, sin juzgarlo.',
    ACT:
        'Inspirado en la terapia de aceptación y compromiso: hacer sitio a pensamientos difíciles sin pelearte con ellos, y actuar según lo que te importa.',
};

const NotTherapyBanner = () => (
    <p className='exercises-proto__notice'>
        Ejercicios de autorreflexión inspirados en distintas tradiciones. No son terapia ni la sustituyen.
    </p>
);

const TraditionHelp = ({ tradition, openTip, setOpenTip }) => {
    const open = openTip === tradition;
    return (
        <span className='exercises-proto__help'>
            <button
                type='button'
                className='exercises-proto__help-button'
                aria-label={`¿Qué es ${tradition}?`}
                aria-expanded={open}
                onClick={(e) => {
                    e.stopPropagation();
                    setOpenTip(open ? null : tradition);
                }}
            >
                ?
            </button>
            {open && (
                <span role='tooltip' className='exercises-proto__tooltip'>
                    <strong>{tradition}</strong>
                    {TRADITION_INFO[tradition]}
                </span>
            )}
        </span>
    );
};

const JournalExercisesPrototype = () => {
    const location = useLocation();
    const [filter, setFilter] = useState('all');
    const [openId, setOpenId] = useState(null);
    const [openTip, setOpenTip] = useState(null);
    const visible = filter === 'all' ? CATALOG : CATALOG.filter((ex) => ex.tradition === filter);
    const opened = CATALOG.find((ex) => ex.id === openId);

    // Deep link from a Monthly Reflection: /journal/prototype-exercises#premeditatio
    useEffect(() => {
        const id = location.hash.slice(1);
        if (id) setOpenId(id);
    }, [location.hash]);

    useEffect(() => {
        if (!openTip) return undefined;
        const close = () => setOpenTip(null);
        document.addEventListener('click', close);
        return () => document.removeEventListener('click', close);
    }, [openTip]);

    return (
        <div className='journal-page journal-page--summary'>
            <Navigation />
            <main className='journal-page__main journal-summary__main exercises-proto__main'>
                <header className='journal-summary__header'>
                    <h1 className='journal-summary__title'>Ejercicios</h1>
                    <p className='exercises-proto__lead'>
                        Prácticas breves para conocerte mejor. Tu reflexión mensual te recomendará algunas, pero puedes
                        probar cualquiera cuando quieras.
                    </p>
                    <NotTherapyBanner />
                </header>

                <div className='exercises-proto__chips'>
                    <button
                        type='button'
                        className={`exercises-proto__chip${filter === 'all' ? ' exercises-proto__chip--active' : ''}`}
                        onClick={() => setFilter('all')}
                    >
                        Todos
                    </button>
                    {TRADITIONS.map((tradition) => (
                        // One pill, two sibling buttons: a button may not contain another button.
                        <span
                            key={tradition}
                            className={`exercises-proto__chip exercises-proto__chip--split${filter === tradition ? ' exercises-proto__chip--active' : ''}`}
                        >
                            <button type='button' className='exercises-proto__chip-label' onClick={() => setFilter(tradition)}>
                                {tradition}
                            </button>
                            <TraditionHelp tradition={tradition} openTip={openTip} setOpenTip={setOpenTip} />
                        </span>
                    ))}
                </div>

                <ul className='exercises-proto__grid'>
                    {visible.map((ex) => (
                        <li key={ex.id} id={ex.id}>
                            <button type='button' className='exercises-proto__card' onClick={() => setOpenId(ex.id)}>
                                <span className='exercises-proto__tradition'>{ex.tradition}</span>
                                <span className='exercises-proto__card-name'>{ex.name}</span>
                                <span className='exercises-proto__purpose'>{ex.purpose}</span>
                                <span className='exercises-proto__row-meta'>{ex.minutes} min</span>
                            </button>
                        </li>
                    ))}
                </ul>
            </main>

            {opened && (
                <div className='modal-overlay exercises-proto__overlay' onClick={() => setOpenId(null)}>
                    <div
                        className='exercises-proto__dialog'
                        role='dialog'
                        aria-modal='true'
                        aria-labelledby='dialog-title'
                        onClick={(e) => e.stopPropagation()}
                    >
                        <span className='exercises-proto__tradition'>{opened.tradition} · {opened.minutes} min</span>
                        <h2 id='dialog-title' className='exercises-proto__dialog-title'>{opened.name}</h2>
                        <p className='exercises-proto__purpose'>{opened.purpose}</p>
                        <ol className='exercises-proto__steps'>
                            {opened.steps.map((step) => (
                                <li key={step}>{step}</li>
                            ))}
                        </ol>
                        <p className='exercises-proto__source'>Fuente: {opened.source}</p>
                        <NotTherapyBanner />
                        <button type='button' onClick={() => setOpenId(null)}>Cerrar</button>
                    </div>
                </div>
            )}
        </div>
    );
};

export default JournalExercisesPrototype;
