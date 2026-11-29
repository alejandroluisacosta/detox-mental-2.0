// PROTOTYPE — throwaway. Three layouts of the Monthly Reflection, switchable via ?variant=A|B|C,
// with ?state= for the generating, exercises-loading, ready, concern and first-time states.
// Fake data only; no API calls. Lives on the prototype/monthly-reflection branch.
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import Navigation from '../../Components/Navigation/Navigation.jsx';
import LoadingStatus from '../../Components/LoadingStatus/LoadingStatus.jsx';
import CompassSuggestions from '../../Components/CompassSuggestions/CompassSuggestions.jsx';
import PrototypeSwitcher from '../../Components/PrototypeSwitcher/PrototypeSwitcher.jsx';
import '../JournalSummary/JournalSummary.css';
import './JournalMonthlyPrototype.css';

const REFLECTION = {
    month: 'Noviembre 2026',
    entryCount: 14,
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
            entries: 6,
        },
        {
            id: 'p2',
            title: 'El descanso como algo que hay que merecer',
            detail: 'Los fines de semana escribes sobre descansar y, en la misma entrada, sobre lo que «deberías» estar haciendo.',
            entries: 4,
        },
        {
            id: 'p3',
            title: 'Cuidar a los demás primero',
            detail: 'Cuando alguien cercano está mal, tus propias necesidades desaparecen de la entrada.',
            entries: 3,
        },
    ],
    highlights: [
        {
            id: 'h1',
            date: '9 nov',
            reason: 'pattern',
            reasonLabel: 'Patrón recurrente',
            quote: 'Noté que me estaba adelantando a un problema que todavía no existía.',
            note: 'La primera vez que nombras el patrón mientras ocurre.',
        },
        {
            id: 'h2',
            date: '21 nov',
            reason: 'stood-out',
            reasonLabel: 'Destacó',
            quote: 'No sé cómo decirle que yo también necesito que me escuche.',
            note: 'Escribiste poco, pero con mucha intensidad.',
        },
        {
            id: 'h3',
            date: '27 nov',
            reason: 'pattern',
            reasonLabel: 'Patrón recurrente',
            quote: 'Hoy descansé y no pasó nada malo.',
            note: 'Un contraejemplo a «el descanso hay que merecerlo».',
        },
    ],
    goals: [
        {
            id: 'g1',
            label: 'Poner límites en el trabajo',
            progress: 'Dos entradas cuentan que dijiste que no a tareas extra. Es un paso concreto.',
        },
        {
            id: 'g2',
            label: 'Leer más por las noches',
            progress: 'No apareció este mes. No pasa nada: quizá no fue prioridad.',
        },
    ],
    socratic:
        'Cuando te preparas para lo peor, ¿qué es exactamente lo que intentas proteger, y lo protege de verdad esa preparación?',
};

const SUGGESTIONS = [
    { id: 's1', action: 'add', kind: 'memory', content: 'Empezó un proyecto nuevo en el trabajo en noviembre de 2026.' },
    { id: 's2', action: 'add', kind: 'goal', content: 'Descansar los domingos sin justificarlo.' },
];

const EXERCISES = [
    {
        id: 'premeditatio',
        tradition: 'Estoicismo',
        name: 'Premeditatio malorum, al revés',
        why: 'Ya anticipas lo peor. Este ejercicio usa esa misma costumbre, pero termina preguntando qué harías y qué seguiría estando bien.',
        minutes: 10,
    },
    {
        id: 'thought-record',
        tradition: 'Inspirado en TCC',
        name: 'Registro de pensamientos',
        why: 'Para las noches antes de una reunión: separar lo que pasó de lo que imaginaste que pasaría.',
        minutes: 15,
    },
    {
        id: 'self-compassion-break',
        tradition: 'Mindfulness',
        name: 'Pausa de autocompasión',
        why: 'Para los domingos en que el descanso viene con culpa.',
        minutes: 5,
    },
];

const STATES = [
    { key: 'flow', name: 'Flujo real' },
    { key: 'generating', name: 'Generando' },
    { key: 'exercises-loading', name: 'Cargando ejercicios' },
    { key: 'ready', name: 'Listo' },
    { key: 'concern', name: 'Señal de alerta' },
    { key: 'first-time', name: 'Primera vez' },
];

/** Resolves ?state=flow into a timed sequence: generating → exercises loading → ready. */
const usePhase = (state) => {
    const [phase, setPhase] = useState('generating');
    useEffect(() => {
        if (state !== 'flow') return undefined;
        setPhase('generating');
        const a = setTimeout(() => setPhase('exercises-loading'), 2000);
        const b = setTimeout(() => setPhase('ready'), 5500);
        return () => {
            clearTimeout(a);
            clearTimeout(b);
        };
    }, [state]);
    return state === 'flow' ? phase : state;
};

// ---------- shared pieces (content, not layout) ----------

const NotTherapyNote = () => (
    <p className='monthly-proto__notice'>
        Detox Mental es una herramienta de autorreflexión. No es terapia ni la sustituye.
    </p>
);

const ConcernPanel = () => (
    <section className='monthly-proto__concern' aria-labelledby='concern-title'>
        <h2 id='concern-title' className='monthly-proto__concern-title'>Este mes no vamos a proponerte ejercicios</h2>
        <p>
            Algunas de tus entradas hablan de un malestar muy fuerte. Eso merece la atención de una persona, no de una
            app. Si estás pasando por un momento difícil, puedes hablar con alguien ahora mismo:
        </p>
        <ul className='monthly-proto__concern-list'>
            <li><strong>024</strong> · Línea de atención a la conducta suicida (gratuita, 24 h)</li>
            <li><strong>112</strong> · Emergencias</li>
        </ul>
        <p className='monthly-proto__concern-soft'>Tu reflexión sigue aquí arriba, y tus entradas siguen siendo tuyas.</p>
    </section>
);

const ExerciseCards = ({ phase, compact = false }) => {
    if (phase === 'concern') return <ConcernPanel />;
    if (phase === 'exercises-loading') {
        return (
            <section className='monthly-proto__exercises monthly-proto__exercises--loading'>
                <h2 className='journal-summary__heading'>Para el mes que empieza</h2>
                <LoadingStatus>Eligiendo ejercicios para ti…</LoadingStatus>
                <div className='monthly-proto__skeleton' aria-hidden='true' />
                <div className='monthly-proto__skeleton' aria-hidden='true' />
            </section>
        );
    }
    return (
        <section className='monthly-proto__exercises'>
            <h2 className='journal-summary__heading'>Para el mes que empieza</h2>
            <ul className={`monthly-proto__exercise-list${compact ? ' monthly-proto__exercise-list--compact' : ''}`}>
                {EXERCISES.map((ex) => (
                    <li key={ex.id} className='monthly-proto__exercise'>
                        <span className='monthly-proto__tradition'>{ex.tradition} · {ex.minutes} min</span>
                        <h3 className='monthly-proto__exercise-name'>{ex.name}</h3>
                        <p className='monthly-proto__exercise-why'>{ex.why}</p>
                        <Link to={`/journal/prototype-exercises#${ex.id}`} className='monthly-proto__exercise-link'>
                            Ver ejercicio →
                        </Link>
                    </li>
                ))}
            </ul>
            <NotTherapyNote />
        </section>
    );
};

const Suggestions = ({ phase }) => {
    const [items, setItems] = useState(SUGGESTIONS);
    if (phase === 'concern') return null;
    const resolve = (status) => (s) =>
        setItems((prev) => prev.map((x) => (x.id === s.id ? { ...x, status } : x)));
    return (
        <CompassSuggestions
            suggestions={items}
            onAccept={resolve('accepted')}
            onEdit={() => {}}
            onDismiss={resolve('dismissed')}
        />
    );
};

const Socrates = () => (
    <section className='journal-summary__section'>
        <h2 className='journal-summary__heading journal-summary__heading--socratic'>
            <img src='/images/socrates.webp' alt='Sócrates' className='journal-summary__avatar' />
            Sócrates pregunta
        </h2>
        <p className='journal-summary__socratic'>{REFLECTION.socratic}</p>
    </section>
);

const Topics = () => (
    <ul className='journal-summary__topics' aria-label='Temas del mes'>
        {REFLECTION.mainTopics.map((topic) => (
            <li key={topic} className='journal-summary__topic-chip'>{topic}</li>
        ))}
    </ul>
);

// ---------- Variant A: one long letter ----------

const VariantA = ({ phase }) => (
    <div className='journal-summary__result'>
        <section className='journal-summary__section'>
            <h2 className='journal-summary__heading journal-summary__heading--this-week'>Tu mes</h2>
            <Topics />
            <p className='journal-summary__body'>{REFLECTION.opening}</p>
            <p className='journal-summary__body'>{REFLECTION.body}</p>
        </section>

        <section className='journal-summary__section'>
            <h2 className='journal-summary__heading'>Lo que se repitió</h2>
            <ol className='monthly-proto__pattern-list'>
                {REFLECTION.patterns.map((p) => (
                    <li key={p.id}>
                        <strong>{p.title}.</strong> {p.detail}{' '}
                        <span className='monthly-proto__muted'>({p.entries} entradas)</span>
                    </li>
                ))}
            </ol>
        </section>

        <section className='journal-summary__section'>
            <h2 className='journal-summary__heading'>Entradas que vale la pena releer</h2>
            {REFLECTION.highlights.map((h) => (
                <figure key={h.id} className='monthly-proto__highlight'>
                    <blockquote className='journal-summary__quote'>{h.quote}</blockquote>
                    <figcaption className='monthly-proto__muted'>
                        {h.date} · {h.reasonLabel} · {h.note}
                    </figcaption>
                </figure>
            ))}
        </section>

        <section className='journal-summary__section'>
            <h2 className='journal-summary__heading'>Tus metas este mes</h2>
            {REFLECTION.goals.map((g) => (
                <p key={g.id} className='journal-summary__body'>
                    <strong>{g.label}:</strong> {g.progress}
                </p>
            ))}
        </section>

        <Socrates />
        <Suggestions phase={phase} />
        <ExerciseCards phase={phase} />
    </div>
);

// ---------- Variant B: chapters, one at a time ----------

const CHAPTERS = [
    { key: 'month', label: 'Tu mes' },
    { key: 'patterns', label: 'Patrones' },
    { key: 'moments', label: 'Momentos' },
    { key: 'goals', label: 'Metas' },
    { key: 'next', label: 'Ejercicios' },
];

const VariantB = ({ phase }) => {
    const [chapter, setChapter] = useState('month');
    const index = CHAPTERS.findIndex((c) => c.key === chapter);
    const exercisesBadge =
        phase === 'exercises-loading' ? ' …' : phase === 'concern' ? ' !' : '';

    return (
        <div className='monthly-proto__chapters'>
            <nav className='monthly-proto__tabs' aria-label='Capítulos'>
                {CHAPTERS.map((c) => (
                    <button
                        key={c.key}
                        type='button'
                        className={`monthly-proto__tab${c.key === chapter ? ' monthly-proto__tab--active' : ''}`}
                        onClick={() => setChapter(c.key)}
                    >
                        {c.label}
                        {c.key === 'next' && exercisesBadge}
                    </button>
                ))}
            </nav>

            <div className='monthly-proto__chapter'>
                {chapter === 'month' && (
                    <>
                        <Topics />
                        <p className='journal-summary__body monthly-proto__lede'>{REFLECTION.opening}</p>
                        <p className='journal-summary__body'>{REFLECTION.body}</p>
                        <Socrates />
                    </>
                )}
                {chapter === 'patterns' && (
                    <ul className='monthly-proto__pattern-cards'>
                        {REFLECTION.patterns.map((p) => (
                            <li key={p.id} className='monthly-proto__pattern-card'>
                                <h3>{p.title}</h3>
                                <p>{p.detail}</p>
                            </li>
                        ))}
                    </ul>
                )}
                {chapter === 'moments' &&
                    REFLECTION.highlights.map((h) => (
                        <figure key={h.id} className='monthly-proto__highlight'>
                            <span className={`monthly-proto__reason monthly-proto__reason--${h.reason}`}>{h.reasonLabel}</span>
                            <blockquote className='journal-summary__quote'>{h.quote}</blockquote>
                            <figcaption className='monthly-proto__muted'>{h.date} · {h.note}</figcaption>
                        </figure>
                    ))}
                {chapter === 'goals' && (
                    <>
                        {REFLECTION.goals.map((g) => (
                            <div key={g.id} className='monthly-proto__goal'>
                                <h3>{g.label}</h3>
                                <p>{g.progress}</p>
                            </div>
                        ))}
                        <Suggestions phase={phase} />
                    </>
                )}
                {chapter === 'next' && <ExerciseCards phase={phase} />}
            </div>

            <div className='monthly-proto__pager'>
                <button type='button' disabled={index === 0} onClick={() => setChapter(CHAPTERS[index - 1].key)}>
                    ← Anterior
                </button>
                <button
                    type='button'
                    disabled={index === CHAPTERS.length - 1}
                    onClick={() => setChapter(CHAPTERS[index + 1].key)}
                >
                    Siguiente →
                </button>
            </div>
        </div>
    );
};

// ---------- Variant C: patterns first, timeline of the month ----------

const WEEKS = ['1–7', '8–14', '15–21', '22–30'];
const highlightWeek = (date) => {
    const day = parseInt(date, 10);
    return day <= 7 ? 0 : day <= 14 ? 1 : day <= 21 ? 2 : 3;
};

const VariantC = ({ phase }) => {
    const [open, setOpen] = useState(false);
    return (
        <div className='journal-summary__result'>
            <section className='monthly-proto__hero'>
                <p className='monthly-proto__hero-stat'>
                    <span>{REFLECTION.entryCount}</span> entradas en <span>{REFLECTION.weeksCovered}</span> semanas
                </p>
                <p className='monthly-proto__lede'>{REFLECTION.opening}</p>
                <Topics />
            </section>

            <section className='journal-summary__section'>
                <h2 className='journal-summary__heading'>Lo que se repitió</h2>
                <ul className='monthly-proto__pattern-cards monthly-proto__pattern-cards--meter'>
                    {REFLECTION.patterns.map((p) => (
                        <li key={p.id} className='monthly-proto__pattern-card'>
                            <h3>{p.title}</h3>
                            <div className='monthly-proto__meter' aria-label={`${p.entries} de ${REFLECTION.entryCount} entradas`}>
                                <span style={{ width: `${(p.entries / REFLECTION.entryCount) * 100}%` }} />
                            </div>
                            <p className='monthly-proto__muted'>{p.entries} de {REFLECTION.entryCount} entradas</p>
                            <p>{p.detail}</p>
                        </li>
                    ))}
                </ul>
            </section>

            <section className='journal-summary__section'>
                <h2 className='journal-summary__heading'>Tu mes, semana a semana</h2>
                <ol className='monthly-proto__timeline'>
                    {WEEKS.map((label, week) => (
                        <li key={label} className='monthly-proto__week'>
                            <span className='monthly-proto__week-label'>{label} nov</span>
                            {REFLECTION.highlights
                                .filter((h) => highlightWeek(h.date) === week)
                                .map((h) => (
                                    <div key={h.id} className={`monthly-proto__dot monthly-proto__dot--${h.reason}`}>
                                        <p className='monthly-proto__dot-quote'>«{h.quote}»</p>
                                        <p className='monthly-proto__muted'>{h.date} · {h.reasonLabel}</p>
                                    </div>
                                ))}
                        </li>
                    ))}
                </ol>
            </section>

            <section className='journal-summary__section'>
                <button type='button' className='monthly-proto__expand' onClick={() => setOpen((v) => !v)}>
                    {open ? 'Ocultar la reflexión completa' : 'Leer la reflexión completa'}
                </button>
                {open && <p className='journal-summary__body'>{REFLECTION.body}</p>}
            </section>

            <section className='journal-summary__section'>
                <h2 className='journal-summary__heading'>Tus metas</h2>
                <div className='monthly-proto__goal-row'>
                    {REFLECTION.goals.map((g) => (
                        <div key={g.id} className='monthly-proto__goal'>
                            <h3>{g.label}</h3>
                            <p>{g.progress}</p>
                        </div>
                    ))}
                </div>
            </section>

            <Socrates />
            <ExerciseCards phase={phase} compact />
            <Suggestions phase={phase} />
        </div>
    );
};

// ---------- first-time acknowledgement ----------

const FirstTimeModal = ({ onAccept }) => (
    <div className='modal-overlay monthly-proto__overlay'>
        <div className='monthly-proto__ack' role='dialog' aria-modal='true' aria-labelledby='ack-title'>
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
    { key: 'A', name: 'Carta', Component: VariantA },
    { key: 'B', name: 'Capítulos', Component: VariantB },
    { key: 'C', name: 'Patrones primero', Component: VariantC },
];

const JournalMonthlyPrototype = () => {
    const [params] = useSearchParams();
    const state = params.get('state') ?? 'flow';
    const phase = usePhase(state);
    const [acknowledged, setAcknowledged] = useState(false);
    const variant = VARIANTS.find((v) => v.key === params.get('variant')) ?? VARIANTS[0];
    const { Component } = variant;

    useEffect(() => setAcknowledged(false), [state]);

    const contentPhase = state === 'first-time' ? 'ready' : phase;

    return (
        <div className='journal-page journal-page--summary'>
            <Navigation />
            <main className='journal-page__main journal-summary__main monthly-proto__main'>
                <header className='journal-summary__header'>
                    <div className='journal-summary__header-top'>
                        <h1 className='journal-summary__title'>Reflexión mensual</h1>
                    </div>
                    <div className='monthly-proto__period-switch' role='tablist' aria-label='Periodo'>
                        <span className='monthly-proto__period'>Semanal</span>
                        <span className='monthly-proto__period monthly-proto__period--active'>Mensual</span>
                    </div>
                </header>

                <div className='journal-summary__meta'>
                    <p className='journal-summary__week'>{REFLECTION.month} · {REFLECTION.entryCount} entradas</p>
                    <p className='journal-summary__quota'>Te quedan 1 de 2 este mes</p>
                </div>

                {contentPhase === 'generating' ? (
                    <LoadingStatus>Leyendo tu mes…</LoadingStatus>
                ) : (
                    <Component key={variant.key} phase={contentPhase} />
                )}
            </main>

            {state === 'first-time' && !acknowledged && <FirstTimeModal onAccept={() => setAcknowledged(true)} />}
            <PrototypeSwitcher variants={VARIANTS} states={STATES} />
        </div>
    );
};

export default JournalMonthlyPrototype;
