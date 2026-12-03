// PROTOTYPE — throwaway. Monthly Reflection: a tap-through story first, then the layout C page underneath.
// ?state= switches the scenario; ?variant= picks the exercise slide background.
// Fake data only; no API calls. Lives on the prototype/monthly-reflection branch.
import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import Navigation from '../../Components/Navigation/Navigation.jsx';
import LoadingStatus from '../../Components/LoadingStatus/LoadingStatus.jsx';
import MonthlyStoryPrototype from '../../Components/MonthlyStoryPrototype/MonthlyStoryPrototype.jsx';
import CompassIcon from '../../Components/CompassIcon/CompassIcon.jsx';
import CompassSuggestions from '../../Components/CompassSuggestions/CompassSuggestions.jsx';
import PrototypeSwitcher from '../../Components/PrototypeSwitcher/PrototypeSwitcher.jsx';
import '../JournalSummary/JournalSummary.css';
import './JournalMonthlyPrototype.css';

// What the page already knows before the model answers (dates + topics are cheap to fetch).
const MONTH_ENTRIES = [
    { day: 2, topic: 'Trabajo', words: 310 },
    { day: 4, topic: 'Trabajo', words: 220 },
    { day: 5, topic: 'Pareja', words: 540 },
    { day: 9, topic: 'Trabajo', words: 410 },
    { day: 11, topic: 'Familia', words: 180 },
    { day: 12, topic: 'Trabajo', words: 260 },
    { day: 14, topic: 'Descanso', words: 300 },
    { day: 16, topic: 'Descanso', words: 150 },
    { day: 19, topic: 'Trabajo', words: 380 },
    { day: 21, topic: 'Familia', words: 90 },
    { day: 23, topic: 'Descanso', words: 270 },
    { day: 25, topic: 'Pareja', words: 330 },
    { day: 27, topic: 'Descanso', words: 240 },
    { day: 29, topic: 'Trabajo', words: 450 },
];

const REFLECTION = {
    month: 'Noviembre 2026',
    entryCount: MONTH_ENTRIES.length,
    weeksCovered: 4,
    mainTopics: ['Trabajo', 'Pareja', 'Descanso', 'Familia'],
    opening:
        'Este mes escribiste catorce veces, y en casi todas aparece algo que vale la pena celebrar: te detuviste a mirar lo que sentías antes de reaccionar. El 9 de noviembre lo dijiste con tus propias palabras: «noté que me estaba adelantando a un problema que todavía no existía».',
    body:
        'Noviembre tuvo dos ritmos. Las dos primeras semanas giraron en torno al proyecto nuevo del trabajo y a la sensación de no estar a la altura; las dos últimas, en torno al descanso y a cómo te cuesta permitírtelo sin culpa.\n\nLo que más se repite no es un problema, sino una forma de pensar: imaginas el peor escenario para prepararte, y esa preparación te deja agotada antes de que pase nada. Tú misma empiezas a verlo, y eso es un avance real, no un detalle.\n\nTambién se nota algo que no se repite pero que pesa: la conversación con tu hermana del día 21. Escribiste poco, pero con mucha intensidad.',
    patterns: [
        {
            id: 'p1',
            title: 'Anticipar el peor escenario',
            detail: 'Aparece antes de reuniones, viajes y conversaciones difíciles. Sueles describirlo como «prepararme».',
            entryDays: [2, 4, 9, 12, 19, 29],
        },
        {
            id: 'p2',
            title: 'El descanso como algo que hay que merecer',
            detail: 'Los fines de semana escribes sobre descansar y, en la misma entrada, sobre lo que «deberías» estar haciendo.',
            entryDays: [14, 16, 23, 27],
        },
        {
            id: 'p3',
            title: 'Cuidar a los demás primero',
            detail: 'Cuando alguien cercano está mal, tus propias necesidades desaparecen de la entrada.',
            entryDays: [5, 11, 21],
        },
    ],
    highlights: [
        { id: 'h1', day: 9, reason: 'pattern', reasonLabel: 'Patrón recurrente', why: 'La primera vez que te viste anticipar. Volviste a ello dos veces más.', quote: 'Noté que me estaba adelantando a un problema que todavía no existía.' },
        { id: 'h2', day: 21, reason: 'stood-out', reasonLabel: 'Destacó', why: 'Escribiste poco, pero con mucha intensidad.', quote: 'No sé cómo decirle que yo también necesito que me escuche.' },
        { id: 'h3', day: 27, reason: 'pattern', reasonLabel: 'Patrón recurrente', why: 'Un descanso sin culpa, por fin. Merece recordarse.', quote: 'Hoy descansé y no pasó nada malo.' },
    ],
    goals: [
        { id: 'g1', label: 'Poner límites en el trabajo', status: 'moved', statusLabel: 'Avanzó', progress: 'Dos entradas cuentan que dijiste que no a tareas extra. Es un paso concreto.', evidence: { day: 12, quote: 'Hoy le dije que no a otro informe, y no se acabó el mundo.' } },
        { id: 'g2', label: 'Leer más por las noches', status: 'quiet', statusLabel: 'Sin noticias', progress: 'No apareció este mes. No pasa nada: quizá no fue prioridad.', evidence: null },
    ],
    socratic:
        'Cuando te preparas para lo peor, ¿qué es exactamente lo que intentas proteger, y lo protege de verdad esa preparación?',
};

const CONCERN_REFLECTION = {
    opening:
        'Antes que nada: algunas de tus entradas de este mes hablan de un malestar muy fuerte, y queremos reconocerlo. Escribirlo ya fue un gesto valiente.',
    body:
        'Este mes no vamos a buscar patrones ni a medir metas. Lo que escribiste merece la atención de una persona que pueda acompañarte de verdad, no de una app.\n\nTus entradas siguen aquí, y siguen siendo tuyas. Cuando quieras volver a escribir, este espacio te espera.',
};

const SUGGESTIONS = [
    { id: 's1', action: 'add', kind: 'memory', content: 'Empezó un proyecto nuevo en el trabajo en noviembre de 2026.' },
    { id: 's2', action: 'add', kind: 'goal', content: 'Descansar los domingos sin justificarlo.' },
];

const EXERCISES = [
    { id: 'premeditatio', tradition: 'Estoicismo', tone: 'stoic', name: 'Premeditatio malorum, al revés', why: 'Ya anticipas lo peor. Este ejercicio usa esa misma costumbre, pero termina preguntando qué harías y qué seguiría estando bien.', minutes: 10, firstStep: 'Nombra lo que temes que pase. Después: si pasara, ¿qué harías en las primeras 24 horas?' },
    { id: 'thought-record', tradition: 'Inspirado en TCC', tone: 'cbt', name: 'Registro de pensamientos', why: 'Para las noches antes de una reunión: separar lo que pasó de lo que imaginaste que pasaría.', minutes: 15, firstStep: 'Piensa en la última noche antes de una reunión. ¿Qué pasó, y qué te dijiste a ti misma?' },
    { id: 'self-compassion-break', tradition: 'Mindfulness', tone: 'mindful', name: 'Pausa de autocompasión', why: 'Para los domingos en que el descanso viene con culpa.', minutes: 5, firstStep: 'Piensa en un domingo de este mes. ¿Qué necesitabas oír ese día? Escríbetelo.' },
];

// Facts the story shows that per-entry metadata alone can't give in this fake (time of day, last month, top word).
const STORY_FACTS = {
    vsLastMonth: '+3 que en octubre',
    usualTime: '22:40',
    repeatedWord: 'cansada',
    dayparts: [
        { label: 'Mañana', count: 2 },
        { label: 'Tarde', count: 3 },
        { label: 'Noche', count: 8 },
        { label: 'Madrug.', count: 1 },
    ],
};

const STATES = [
    { key: 'flow', name: 'Generar (flujo real)' },
    { key: 'ready', name: 'Al volver a la página' },
    { key: 'page', name: 'Solo la página' },
    { key: 'concern', name: 'Señal de alerta' },
    { key: 'first-time', name: 'Primera vez' },
];

// Fake model latency for ?state=flow: the fact slides play while this runs.
const REFLECTION_MS = 15000;
const EXERCISES_MS = 8000;

/** ?state=flow plays generating → exercises loading → ready on a timer. */
const usePhase = (state) => {
    const [phase, setPhase] = useState('generating');
    useEffect(() => {
        if (state !== 'flow') return undefined;
        setPhase('generating');
        const a = setTimeout(() => setPhase('exercises-loading'), REFLECTION_MS);
        const b = setTimeout(() => setPhase('ready'), REFLECTION_MS + EXERCISES_MS);
        return () => {
            clearTimeout(a);
            clearTimeout(b);
        };
    }, [state]);
    if (state === 'flow') return phase;
    return state === 'concern' ? 'concern' : 'ready';
};

// ================= sections =================

const Divider = () => (
    <div className='mr__divider' aria-hidden='true'>
        <span />
        <svg width='14' height='14' viewBox='0 0 14 14'><path d='M7 0 9 5 14 7 9 9 7 14 5 9 0 7 5 5Z' fill='currentColor' /></svg>
        <span />
    </div>
);

const SectionTitle = ({ children, kicker }) => (
    <header className='mr__section-head'>
        {kicker && <p className='mr__kicker'>{kicker}</p>}
        <h2 className='mr__section-title'>{children}</h2>
    </header>
);

const Hero = ({ concern }) => (
    <section className={`mr__hero${concern ? ' mr__hero--concern' : ''}`}>
        <p className='mr__hero-stat'>
            <span>{REFLECTION.entryCount}</span> entradas en <span>{REFLECTION.weeksCovered}</span> semanas
        </p>
        <p className='mr__lede'>{concern ? CONCERN_REFLECTION.opening : REFLECTION.opening}</p>
        {!concern && (
            <ul className='journal-summary__topics' aria-label='Temas del mes'>
                {REFLECTION.mainTopics.map((topic) => (
                    <li key={topic} className='mr__hero-chip'>{topic}</li>
                ))}
            </ul>
        )}
    </section>
);

/** Patterns: numbered list on the page background; a dot per entry of the month shows where it appeared. */
const Patterns = () => (
    <section>
        <SectionTitle kicker='Patrones'>Lo que se repitió</SectionTitle>
        <ol className='mr__patterns'>
            {REFLECTION.patterns.map((p, i) => (
                <li key={p.id} className='mr__pattern'>
                    <span className='mr__pattern-num'>{i + 1}</span>
                    <div className='mr__pattern-body'>
                        <h3>{p.title}</h3>
                        <div className='mr__dots' aria-label={`En ${p.entryDays.length} de ${REFLECTION.entryCount} entradas`}>
                            {MONTH_ENTRIES.map((e) => (
                                <span key={e.day} className={p.entryDays.includes(e.day) ? 'mr__dot mr__dot--on' : 'mr__dot'} title={`${e.day} nov`} />
                            ))}
                            <span className='mr__dots-label'>{p.entryDays.length} de {REFLECTION.entryCount} entradas</span>
                        </div>
                        <p>{p.detail}</p>
                    </div>
                </li>
            ))}
        </ol>
    </section>
);

const WEEKS = [[1, 7], [8, 14], [15, 21], [22, 30]];

const Timeline = () => (
    <section>
        <SectionTitle kicker='Momentos'>Tu mes, semana a semana</SectionTitle>
        <ol className='mr__timeline'>
            {WEEKS.map(([from, to]) => (
                <li key={from} className='mr__week'>
                    <span className='mr__week-label'>{from}–{to} nov</span>
                    {REFLECTION.highlights
                        .filter((h) => h.day >= from && h.day <= to)
                        .map((h) => (
                            <div key={h.id} className={`mr__moment mr__moment--${h.reason}`}>
                                <p className='mr__moment-quote'>«{h.quote}»</p>
                                <p className='mr__muted'>{h.day} nov · {h.reasonLabel}</p>
                            </div>
                        ))}
                </li>
            ))}
        </ol>
    </section>
);

const FullReflection = ({ concern }) => {
    const [open, setOpen] = useState(concern);
    return (
        <section>
            {!concern && (
                <button type='button' className='mr__expand' onClick={() => setOpen((v) => !v)}>
                    {open ? 'Ocultar la reflexión completa' : 'Leer la reflexión completa'}
                </button>
            )}
            {open && <p className='journal-summary__body mr__full'>{concern ? CONCERN_REFLECTION.body : REFLECTION.body}</p>}
        </section>
    );
};

/** G1 — outlined list; a filled compass when the goal moved, a faint one when it was quiet. */
const GoalsOutlined = () => (
    <ul className='mr__goals'>
        {REFLECTION.goals.map((g) => (
            <li key={g.id} className={`mr__goal mr__goal--${g.status}`}>
                <span className='mr__goal-badge'>
                    <CompassIcon size={22} />
                </span>
                <div className='mr__goal-text'>
                    <p className='mr__goal-head'>
                        <strong>{g.label}</strong>
                        <span className='mr__goal-status'>{g.statusLabel}</span>
                    </p>
                    <p className='mr__goal-progress'>{g.progress}</p>
                </div>
            </li>
        ))}
    </ul>
);

const Goals = () => (
    <section>
        <SectionTitle kicker='Brújula'>Tus metas este mes</SectionTitle>
        <GoalsOutlined />
    </section>
);

/** Socrates: a centred pull-quote, distinct from every list on the page. */
const Socrates = () => (
    <section className='mr__socrates'>
        <img src='/images/socrates.webp' alt='Sócrates' className='mr__socrates-avatar' />
        <p className='mr__kicker'>La pregunta de Sócrates</p>
        <p className='mr__socrates-q'>{REFLECTION.socratic}</p>
    </section>
);

const NotTherapyNote = () => (
    <p className='mr__notice'>Detox Mental es una herramienta de autorreflexión. No es terapia ni la sustituye.</p>
);

const ConcernPanel = () => (
    <section className='mr__concern' aria-labelledby='concern-title'>
        <h2 id='concern-title' className='mr__concern-title'>Puedes hablar con alguien ahora mismo</h2>
        <ul className='mr__concern-list'>
            <li><strong>024</strong> · Línea de atención a la conducta suicida (gratuita, 24 h)</li>
            <li><strong>112</strong> · Emergencias</li>
        </ul>
        <p className='mr__muted'>Este mes no te proponemos ejercicios ni cambios en tu brújula.</p>
    </section>
);

/** Exercises: tickets with a coloured tradition stub and a minutes badge, one per row. */
const Exercises = ({ phase }) => (
    <section>
        <SectionTitle kicker='Ejercicios de journaling'>Para el mes que empieza</SectionTitle>
        {phase === 'exercises-loading' ? (
            <div className='mr__exercises'>
                <LoadingStatus>Eligiendo ejercicios para ti…</LoadingStatus>
                <div className='mr__skeleton' aria-hidden='true' />
                <div className='mr__skeleton' aria-hidden='true' />
            </div>
        ) : (
            <>
                <ul className='mr__exercises'>
                    {EXERCISES.map((ex) => (
                        <li key={ex.id} className={`mr__ticket mr__ticket--${ex.tone}`}>
                            <span className='mr__ticket-stub'>{ex.tradition}</span>
                            <div className='mr__ticket-body'>
                                <h3 className='mr__ticket-title'>
                                    {ex.name}
                                    <span className='mr__ticket-time'>{ex.minutes} min</span>
                                </h3>
                                <p>{ex.why}</p>
                                <Link to={`/journal/prototype-exercises#${ex.id}`}>Ver ejercicio →</Link>
                            </div>
                        </li>
                    ))}
                </ul>
                <NotTherapyNote />
            </>
        )}
    </section>
);

const Suggestions = () => {
    const [items, setItems] = useState(SUGGESTIONS);
    const resolve = (status) => (s) =>
        setItems((prev) => prev.map((x) => (x.id === s.id ? { ...x, status } : x)));
    return <div id='mr-suggestions'><CompassSuggestions suggestions={items} onAccept={resolve('accepted')} onEdit={() => {}} onDismiss={resolve('dismissed')} /></div>;
};

const Reflection = ({ phase }) => {
    if (phase === 'concern') {
        return (
            <div className='mr'>
                <Hero concern />
                <FullReflection concern />
                <ConcernPanel />
                <NotTherapyNote />
            </div>
        );
    }
    return (
        <div className='mr'>
            <Hero />
            <Divider />
            <Patterns />
            <Divider />
            <Timeline />
            <FullReflection />
            <Divider />
            <Goals />
            <Divider />
            <Socrates />
            <Divider />
            <Exercises phase={phase} />
            <Suggestions />
        </div>
    );
};

const FirstTimeModal = ({ onAccept }) => (
    <div className='modal-overlay mr__overlay'>
        <div className='mr__ack' role='dialog' aria-modal='true' aria-labelledby='ack-title'>
            <h2 id='ack-title'>Antes de tu primera reflexión mensual</h2>
            <p>
                La reflexión mensual y los ejercicios están pensados para ayudarte a conocerte mejor. <strong>No son
                terapia ni la sustituyen.</strong> Si estás pasando por un momento muy difícil, habla con un profesional
                o llama al 024.
            </p>
            <button type='button' onClick={onAccept}>Entendido</button>
        </div>
    </div>
);

const VARIANTS = [
    { key: 'E1', name: 'Ejercicios: tinte de su tradición' },
    { key: 'E2', name: 'Ejercicios: papel y círculo de color' },
    { key: 'E3', name: 'Ejercicios: arena con banda' },
    { key: 'E4', name: 'Ejercicios: crema (mockup)' },
];

const JournalMonthlyPrototype = () => {
    const [params] = useSearchParams();
    const state = params.get('state') ?? 'flow';
    const variant = VARIANTS.find((v) => v.key === params.get('variant')) ?? VARIANTS[0];
    const phase = usePhase(state);
    const [acknowledged, setAcknowledged] = useState(false);
    // The story opens every time the page is visited; the Concern Flag never gets one.
    const [storyOpen, setStoryOpen] = useState(false);

    useEffect(() => {
        setAcknowledged(false);
        setStoryOpen(['flow', 'ready'].includes(state));
    }, [state]);

    const closeStory = useCallback(() => setStoryOpen(false), []);
    const openSuggestions = useCallback(() => {
        setStoryOpen(false);
        setTimeout(() => document.getElementById('mr-suggestions')?.scrollIntoView({ behavior: 'smooth' }), 50);
    }, []);

    return (
        <div className='journal-page journal-page--summary'>
            <Navigation />
            <main className='journal-page__main journal-summary__main monthly-proto__main'>
                <header className='journal-summary__header'>
                    <div className='journal-summary__header-top'>
                        <h1 className='journal-summary__title'>Reflexiones</h1>
                    </div>
                    <div className='mr__period-switch' role='tablist' aria-label='Periodo'>
                        <span className='mr__period'>Semanal</span>
                        <span className='mr__period mr__period--active'>Mensual</span>
                    </div>
                </header>

                <div className='journal-summary__meta'>
                    <p className='journal-summary__week'>{REFLECTION.month} · {REFLECTION.entryCount} entradas</p>
                    <p className='journal-summary__quota'>Te quedan 1 de 2 este mes</p>
                </div>

                {phase !== 'concern' && (
                    <button type='button' className='mr__replay' onClick={() => setStoryOpen(true)}>
                        ▶ Ver tu noviembre en historias
                    </button>
                )}

                {phase === 'generating' ? (
                    <LoadingStatus>Preparando tu reflexión…</LoadingStatus>
                ) : (
                    <Reflection key={phase === 'concern' ? 'concern' : 'normal'} phase={phase} />
                )}
            </main>

            {state === 'first-time' && !acknowledged && (
                <FirstTimeModal onAccept={() => { setAcknowledged(true); setStoryOpen(true); }} />
            )}
            {storyOpen && (
                <MonthlyStoryPrototype
                    entries={MONTH_ENTRIES}
                    facts={STORY_FACTS}
                    reflection={REFLECTION}
                    exercises={EXERCISES}
                    suggestionCount={SUGGESTIONS.length}
                    reflectionReady={phase !== 'generating'}
                    exercisesReady={phase === 'ready'}
                    exerciseBg={variant.key}
                    onClose={closeStory}
                    onSuggestions={openSuggestions}
                    initialSlide={Number(params.get('slide')) || 0}
                />
            )}
            <PrototypeSwitcher variants={VARIANTS} states={STATES} />
        </div>
    );
};

export default JournalMonthlyPrototype;
