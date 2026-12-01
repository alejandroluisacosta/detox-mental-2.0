// PROTOTYPE — throwaway. Monthly Reflection, layout C (patterns first) chosen in round 1.
// L2 (month facts) is the chosen generating screen; ?state= switches the page state.
// Fake data only; no API calls. Lives on the prototype/monthly-reflection branch.
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import Navigation from '../../Components/Navigation/Navigation.jsx';
import LoadingStatus from '../../Components/LoadingStatus/LoadingStatus.jsx';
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
        { id: 'h1', day: 9, reason: 'pattern', reasonLabel: 'Patrón recurrente', quote: 'Noté que me estaba adelantando a un problema que todavía no existía.' },
        { id: 'h2', day: 21, reason: 'stood-out', reasonLabel: 'Destacó', quote: 'No sé cómo decirle que yo también necesito que me escuche.' },
        { id: 'h3', day: 27, reason: 'pattern', reasonLabel: 'Patrón recurrente', quote: 'Hoy descansé y no pasó nada malo.' },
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
    { id: 'premeditatio', tradition: 'Estoicismo', tone: 'stoic', name: 'Premeditatio malorum, al revés', why: 'Ya anticipas lo peor. Este ejercicio usa esa misma costumbre, pero termina preguntando qué harías y qué seguiría estando bien.', minutes: 10 },
    { id: 'thought-record', tradition: 'Inspirado en TCC', tone: 'cbt', name: 'Registro de pensamientos', why: 'Para las noches antes de una reunión: separar lo que pasó de lo que imaginaste que pasaría.', minutes: 15 },
    { id: 'self-compassion-break', tradition: 'Mindfulness', tone: 'mindful', name: 'Pausa de autocompasión', why: 'Para los domingos en que el descanso viene con culpa.', minutes: 5 },
];

const STATES = [
    { key: 'flow', name: 'Flujo real' },
    { key: 'generating', name: 'Generando' },
    { key: 'exercises-loading', name: 'Cargando ejercicios' },
    { key: 'ready', name: 'Listo' },
    { key: 'concern', name: 'Señal de alerta' },
    { key: 'first-time', name: 'Primera vez' },
];

// Minimum ritual: the reflection is never shown before this, even if the model is faster.
const GENERATING_MS = 30000;

/** ?state=flow plays generating → exercises loading → ready on a timer. */
const usePhase = (state, variant) => {
    const [phase, setPhase] = useState('generating');
    useEffect(() => {
        if (state !== 'flow') return undefined;
        setPhase('generating');
        const a = setTimeout(() => setPhase('exercises-loading'), GENERATING_MS);
        const b = setTimeout(() => setPhase('ready'), GENERATING_MS + 3500);
        return () => {
            clearTimeout(a);
            clearTimeout(b);
        };
    }, [state, variant]);
    return state === 'flow' ? phase : state;
};

const useElapsed = () => {
    const [ms, setMs] = useState(0);
    useEffect(() => {
        const start = Date.now();
        const id = setInterval(() => setMs(Date.now() - start), 100);
        return () => clearInterval(id);
    }, []);
    return ms;
};

// ================= generating screens =================

const STAGES = [
    { until: 7000, text: 'Leyendo tus entradas de noviembre…' },
    { until: 13000, text: 'Buscando lo que se repite…' },
    { until: 19000, text: 'Eligiendo las entradas que vale la pena releer…' },
    { until: Infinity, text: 'Sócrates está pensando su pregunta…', socrates: true },
];
const stageAt = (ms) => STAGES.findIndex((s) => ms < s.until);

const StageLine = ({ ms }) => {
    const stage = STAGES[stageAt(ms)];
    return (
        <p key={stage.text} className='gen__stage'>
            {stage.socrates && <img src='/images/socrates.webp' alt='' className='gen__stage-avatar' />}
            {stage.text}
        </p>
    );
};

/** L2 — true facts about the month, computed in the browser, revealed one by one. */
const MONTH_FACTS = (() => {
    const words = MONTH_ENTRIES.reduce((sum, e) => sum + e.words, 0);
    const longest = MONTH_ENTRIES.reduce((a, b) => (b.words > a.words ? b : a));
    return [
        { big: String(MONTH_ENTRIES.length), small: 'entradas escritas este mes' },
        { big: words.toLocaleString('es-ES'), small: 'palabras, unas 15 páginas de un libro' },
        { big: 'Trabajo', small: 'el tema al que más volviste' },
        { big: `${longest.day} nov`, small: `tu entrada más larga (${longest.words} palabras)` },
        { big: 'Domingo', small: 'el día de la semana que más escribiste' },
        { big: '22:40', small: 'la hora a la que sueles escribir' },
        { big: '4', small: 'temas distintos en tus entradas' },
        { big: '5', small: 'entradas escritas en fin de semana' },
        { big: '6 días', small: 'tu racha más larga escribiendo seguido' },
        { big: '«cansada»', small: 'la palabra que más se repitió, sin contar las pequeñas' },
        { big: '3', small: 'entradas más que en octubre' },
        { big: '9 min', small: 'lo que tardarías en leer todo lo que escribiste' },
    ];
})();

const LoadingFacts = () => {
    const ms = useElapsed();
    const shown = Math.min(MONTH_FACTS.length, 1 + Math.floor(ms / 2600));
    const visible = MONTH_FACTS.slice(Math.max(0, shown - 4), shown);
    return (
        <section className='gen gen--facts' aria-live='polite'>
            <p className='gen__kicker'>Mientras leemos tu mes…</p>
            <ul className='gen__facts'>
                {visible.map((fact) => (
                    <li key={fact.small} className='gen__fact'>
                        <span className='gen__fact-big'>{fact.big}</span>
                        <span className='gen__fact-small'>{fact.small}</span>
                    </li>
                ))}
            </ul>
            <StageLine ms={ms} />
        </section>
    );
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

/** G2 — each goal is a headline with a stamped status, backed by her own words when it moved. */
const GoalsStamped = () => (
    <ul className='mr__gstamp'>
        {REFLECTION.goals.map((g) => (
            <li key={g.id} className={`mr__gstamp-item mr__gstamp-item--${g.status}`}>
                <span className='mr__gstamp-stamp'>{g.statusLabel}</span>
                <h3 className='mr__gstamp-title'>{g.label}</h3>
                {g.evidence && (
                    <blockquote className='mr__gstamp-quote'>
                        «{g.evidence.quote}»
                        <span>{g.evidence.day} nov</span>
                    </blockquote>
                )}
                <p className='mr__gstamp-note'>{g.progress}</p>
            </li>
        ))}
    </ul>
);

/** G3 — a dark band that bookends the hero: the month at the top, the direction at the bottom. */
const GoalsBand = () => (
    <div className='mr__gband'>
        <CompassIcon size={36} className='mr__gband-icon' />
        <ul className='mr__gband-list'>
            {REFLECTION.goals.map((g) => (
                <li key={g.id} className={`mr__gband-item mr__gband-item--${g.status}`}>
                    <span className='mr__gband-arrow' aria-hidden='true'>{g.status === 'moved' ? '↗' : '·'}</span>
                    <div>
                        <p className='mr__gband-head'>
                            <strong>{g.label}</strong>
                            <span className='mr__gband-status'>{g.statusLabel}</span>
                        </p>
                        <p className='mr__gband-progress'>{g.progress}</p>
                    </div>
                </li>
            ))}
        </ul>
    </div>
);

/** G4 — the first notebook page, on a transparent background with accent-coloured ruling. */
const GoalsNotebook = () => (
    <ul className='mr__gnote'>
        {REFLECTION.goals.map((g) => (
            <li key={g.id} className={`mr__gnote-item mr__gnote-item--${g.status}`}>
                <CompassIcon size={20} className='mr__gnote-icon' />
                <div>
                    <p className='mr__gnote-head'>
                        <strong>{g.label}</strong>
                        <span className='mr__gnote-status'>{g.statusLabel}</span>
                    </p>
                    <p className='mr__gnote-progress'>{g.progress}</p>
                </div>
            </li>
        ))}
    </ul>
);

const GOALS_BY_VARIANT = { G1: GoalsOutlined, G2: GoalsStamped, G3: GoalsBand, G4: GoalsNotebook };

const Goals = ({ variant }) => {
    const Body = GOALS_BY_VARIANT[variant] ?? GoalsOutlined; // G1 (Contorno) chosen
    return (
        <section>
            <SectionTitle kicker='Brújula'>Tus metas este mes</SectionTitle>
            <Body />
        </section>
    );
};

/** Socrates: a centred pull-quote, distinct from every list on the page. */
const Socrates = () => (
    <section className='mr__socrates'>
        <img src='/images/socrates.webp' alt='Sócrates' className='mr__socrates-avatar' />
        <p className='mr__kicker'>Sócrates pregunta</p>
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
    return <CompassSuggestions suggestions={items} onAccept={resolve('accepted')} onEdit={() => {}} onDismiss={resolve('dismissed')} />;
};

const Reflection = ({ phase, variant }) => {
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
            <Goals variant={variant} />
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
    { key: 'G1', name: 'Metas: contorno' },
    { key: 'G2', name: 'Metas: sello y cita' },
    { key: 'G3', name: 'Metas: banda de color' },
    { key: 'G4', name: 'Metas: cuaderno' },
];

const JournalMonthlyPrototype = () => {
    const [params] = useSearchParams();
    const state = params.get('state') ?? 'flow';
    const variant = VARIANTS.find((v) => v.key === params.get('variant')) ?? VARIANTS[0];
    const phase = usePhase(state, variant.key);
    const [acknowledged, setAcknowledged] = useState(false);

    useEffect(() => setAcknowledged(false), [state]);

    const contentPhase = state === 'first-time' ? 'ready' : phase;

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

                {contentPhase === 'generating' ? (
                    <LoadingFacts key={state} />
                ) : (
                    <Reflection key={contentPhase === 'concern' ? 'concern' : 'normal'} phase={contentPhase} variant={variant.key} />
                )}
            </main>

            {state === 'first-time' && !acknowledged && <FirstTimeModal onAccept={() => setAcknowledged(true)} />}
            <PrototypeSwitcher variants={VARIANTS} states={STATES} />
        </div>
    );
};

export default JournalMonthlyPrototype;
