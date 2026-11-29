// PROTOTYPE — throwaway. Two layouts of the public Exercises page, switchable via ?variant=A|B.
// The catalog below is PLACEHOLDER content; the real catalog is drafted and vetted separately.
import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import Navigation from '../../Components/Navigation/Navigation.jsx';
import PrototypeSwitcher from '../../Components/PrototypeSwitcher/PrototypeSwitcher.jsx';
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

const NotTherapyBanner = () => (
    <p className='exercises-proto__notice'>
        Ejercicios de autorreflexión inspirados en distintas tradiciones. No son terapia ni la sustituyen.
    </p>
);

const ExerciseDetail = ({ exercise }) => (
    <div className='exercises-proto__detail'>
        <ol className='exercises-proto__steps'>
            {exercise.steps.map((step) => (
                <li key={step}>{step}</li>
            ))}
        </ol>
        <p className='exercises-proto__source'>Fuente: {exercise.source}</p>
    </div>
);

// ---------- Variant A: grouped by tradition, expandable rows ----------

const VariantA = ({ openId, setOpenId }) => (
    <div className='exercises-proto__groups'>
        {TRADITIONS.map((tradition) => (
            <section key={tradition} className='journal-summary__section'>
                <h2 className='journal-summary__heading'>{tradition}</h2>
                <ul className='exercises-proto__rows'>
                    {CATALOG.filter((ex) => ex.tradition === tradition).map((ex) => {
                        const open = openId === ex.id;
                        return (
                            <li key={ex.id} id={ex.id} className='exercises-proto__row'>
                                <button
                                    type='button'
                                    className='exercises-proto__row-head'
                                    aria-expanded={open}
                                    onClick={() => setOpenId(open ? null : ex.id)}
                                >
                                    <span className='exercises-proto__row-name'>{ex.name}</span>
                                    <span className='exercises-proto__row-meta'>{ex.minutes} min {open ? '−' : '+'}</span>
                                </button>
                                <p className='exercises-proto__purpose'>{ex.purpose}</p>
                                {open && <ExerciseDetail exercise={ex} />}
                            </li>
                        );
                    })}
                </ul>
            </section>
        ))}
    </div>
);

// ---------- Variant B: filter chips + card grid, detail in a sheet ----------

const VariantB = ({ openId, setOpenId }) => {
    const [filter, setFilter] = useState('all');
    const visible = filter === 'all' ? CATALOG : CATALOG.filter((ex) => ex.tradition === filter);
    const opened = CATALOG.find((ex) => ex.id === openId);

    return (
        <>
            <div className='exercises-proto__chips' role='tablist'>
                {['all', ...TRADITIONS].map((key) => (
                    <button
                        key={key}
                        type='button'
                        className={`exercises-proto__chip${filter === key ? ' exercises-proto__chip--active' : ''}`}
                        onClick={() => setFilter(key)}
                    >
                        {key === 'all' ? 'Todos' : key}
                    </button>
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
            {opened && (
                <div className='modal-overlay exercises-proto__overlay' onClick={() => setOpenId(null)}>
                    <div
                        className='exercises-proto__sheet'
                        role='dialog'
                        aria-modal='true'
                        aria-labelledby='sheet-title'
                        onClick={(e) => e.stopPropagation()}
                    >
                        <span className='exercises-proto__tradition'>{opened.tradition} · {opened.minutes} min</span>
                        <h2 id='sheet-title' className='exercises-proto__sheet-title'>{opened.name}</h2>
                        <p className='exercises-proto__purpose'>{opened.purpose}</p>
                        <ExerciseDetail exercise={opened} />
                        <NotTherapyBanner />
                        <button type='button' onClick={() => setOpenId(null)}>Cerrar</button>
                    </div>
                </div>
            )}
        </>
    );
};

const VARIANTS = [
    { key: 'A', name: 'Por tradición', Component: VariantA },
    { key: 'B', name: 'Filtros + tarjetas', Component: VariantB },
];

const JournalExercisesPrototype = () => {
    const location = useLocation();
    const params = new URLSearchParams(location.search);
    const variant = VARIANTS.find((v) => v.key === params.get('variant')) ?? VARIANTS[0];
    const { Component } = variant;
    const [openId, setOpenId] = useState(null);

    // Deep link from a Monthly Reflection: /journal/prototype-exercises#premeditatio
    useEffect(() => {
        const id = location.hash.slice(1);
        if (!id) return;
        setOpenId(id);
        document.getElementById(id)?.scrollIntoView({ block: 'center' });
    }, [location.hash]);

    return (
        <div className='journal-page journal-page--summary'>
            <Navigation />
            <main className='journal-page__main journal-summary__main exercises-proto__main'>
                <header className='journal-summary__header'>
                    <h1 className='journal-summary__title'>Ejercicios</h1>
                    <p className='journal-summary__lead'>
                        Prácticas breves para conocerte mejor. Tu reflexión mensual te recomendará algunas, pero puedes
                        probar cualquiera cuando quieras.
                    </p>
                    <NotTherapyBanner />
                </header>
                <Component key={variant.key} openId={openId} setOpenId={setOpenId} />
            </main>
            <PrototypeSwitcher variants={VARIANTS} />
        </div>
    );
};

export default JournalExercisesPrototype;
