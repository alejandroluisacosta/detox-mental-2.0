// PROTOTYPE — throwaway. The Monthly Reflection told as a tap-through story, one idea per slide.
// The fact slides need no model, so they play while the reflection is still being generated.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import CompassIcon from '../CompassIcon/CompassIcon.jsx';
import './MonthlyStoryPrototype.css';

const WEEKDAY_OF_NOV_1 = 0; // November 2026 starts on a Sunday (0 = Sunday)
const weekday = (day) => (WEEKDAY_OF_NOV_1 + day - 1) % 7;
const WEEKDAY_NAMES = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];

/** Everything the fact slides show, derived from per-entry metadata only (no entry text). */
const computeFacts = (entries, extra) => {
    const days = entries.map((e) => e.day);
    const words = entries.reduce((sum, e) => sum + e.words, 0);
    const longest = entries.reduce((a, b) => (b.words > a.words ? b : a));
    const maxGap = days.slice(1).reduce((gap, d, i) => Math.max(gap, d - days[i]), 0);
    const byWeekday = [0, 0, 0, 0, 0, 0, 0];
    days.forEach((d) => { byWeekday[weekday(d)] += 1; });
    const topDay = byWeekday.indexOf(Math.max(...byWeekday));
    const weekend = days.filter((d) => [0, 6].includes(weekday(d))).length;
    const topics = Object.entries(
        entries.reduce((acc, e) => ({ ...acc, [e.topic]: (acc[e.topic] ?? 0) + 1 }), {}),
    ).sort((a, b) => b[1] - a[1]);
    return {
        days,
        count: entries.length,
        words,
        pages: Math.round(words / 400),
        readMinutes: Math.round(words / 230),
        longest,
        maxGap,
        topDay: WEEKDAY_NAMES[topDay],
        topDayCount: byWeekday[topDay],
        weekend,
        topics,
        ...extra,
    };
};

// ================= slides =================

const Cover = () => (
    <div className='story__slide story__cover'>
        <span className='story__shape story__shape--a' />
        <span className='story__shape story__shape--b' />
        <span className='story__shape story__shape--c' />
        <p className='story__kicker'>Reflexión mensual</p>
        <h2 className='story__cover-title'><em>tu</em>Noviembre</h2>
        <p className='story__cover-lead'>Un espejo de lo que escribiste este mes.</p>
        <span className='story__grow' />
        <p className='story__tap'>Toca para empezar →</p>
    </div>
);

const Count = ({ facts }) => (
    <div className='story__slide story__count'>
        <p className='story__kicker'>Constancia</p>
        <p className='story__huge'>{facts.count}</p>
        <p className='story__lead'>veces te sentaste a escribir</p>
        <div className='story__cal' aria-label='Días en que escribiste'>
            {['L', 'M', 'X', 'J', 'V', 'S', 'D'].map((d) => <b key={d}>{d}</b>)}
            {Array.from({ length: 6 }, (_, i) => <span key={`b${i}`} className='story__cal-blank' />)}
            {Array.from({ length: 30 }, (_, i) => i + 1).map((d) => (
                <span key={d} className={facts.days.includes(d) ? 'story__cal-on' : undefined}>{d}</span>
            ))}
        </div>
        <span><span className='story__pill'>{facts.vsLastMonth}</span></span>
        <span className='story__grow' />
        <p className='story__foot'>Nunca pasaste más de {facts.maxGap} días sin escribir.</p>
    </div>
);

const Words = ({ facts }) => (
    <div className='story__slide story__words'>
        <p className='story__kicker'>Lo que escribiste</p>
        <p className='story__words-num'>{facts.words.toLocaleString('es-ES', { useGrouping: 'always' })}</p>
        <p className='story__lead'>palabras. Unas {facts.pages} páginas de libro.</p>
        <div className='story__pages' aria-hidden='true'><i /><i /><i /></div>
        <p className='story__longest'>
            Tu entrada más larga fue la del <b>{facts.longest.day} de noviembre</b>: {facts.longest.words} palabras.
            Leer todo tu mes te llevaría {facts.readMinutes} minutos.
        </p>
    </div>
);

const Rhythm = ({ facts }) => {
    const max = Math.max(...facts.dayparts.map((p) => p.count));
    return (
        <div className='story__slide story__rhythm'>
            <span className='story__moon' aria-hidden='true' />
            <p className='story__kicker'>Tu ritmo</p>
            <h2 className='story__rhythm-title'>Escribes de noche</h2>
            <p className='story__rhythm-sub'>
                {max} de {facts.count} entradas, casi siempre hacia las <b>{facts.usualTime}</b>.
            </p>
            <div className='story__daybars'>
                {facts.dayparts.map((p) => (
                    <div key={p.label} className={p.count === max ? 'story__daybar--hi' : undefined}>
                        <em>{p.count}</em>
                        <i style={{ height: `${(p.count / max) * 100}%` }} />
                        <span>{p.label}</span>
                    </div>
                ))}
            </div>
            <div className='story__chipline'>
                <span>{facts.topDay}, tu día: {facts.topDayCount} entradas</span>
                <span>{facts.weekend} en fin de semana</span>
            </div>
        </div>
    );
};

const Topics = ({ facts }) => {
    const max = facts.topics[0][1];
    return (
        <div className='story__slide story__topics'>
            <p className='story__kicker'>El tema del mes</p>
            <h2 className='story__topics-title'>{facts.topics[0][0]}</h2>
            <div className='story__tbars'>
                {facts.topics.map(([topic, n], i) => (
                    <div key={topic} className={`story__tbar${i ? ' story__tbar--dim' : ''}`}>
                        <span>{topic}</span>
                        <i style={{ width: `${(n / max) * 100}%` }} />
                        <b>{n}</b>
                    </div>
                ))}
            </div>
            <div className='story__word'>
                La palabra que más repetiste:<strong>«{facts.repeatedWord}»</strong>
            </div>
        </div>
    );
};

const Bridge = ({ ready }) => (
    <div className='story__slide story__bridge'>
        <div className='story__rings' aria-hidden='true'><i /><i /><i /></div>
        <h2>Ahora, lo que hay entre líneas</h2>
        <p>
            {ready
                ? 'Lo que se repitió, lo que destacó y hacia dónde vas.'
                : 'Estamos leyendo tus entradas. Un momento…'}
        </p>
        <div className={`story__dots${ready ? '' : ' story__dots--wait'}`} aria-hidden='true'><i /><i /><i /></div>
    </div>
);

const Pattern = ({ pattern, index, total, entries }) => (
    <div className='story__slide story__pattern'>
        <p className='story__kicker'>Lo que se repitió</p>
        <p className='story__pattern-idx'>{index + 1}<small>de {total}</small></p>
        <h2>{pattern.title}</h2>
        <p className='story__pattern-detail'>{pattern.detail}</p>
        <div className='story__strip'>
            <div className='story__strip-row' style={{ gridTemplateColumns: `repeat(${entries.length}, 1fr)` }}>
                {entries.map((e) => (
                    <i key={e.day} className={pattern.entryDays.includes(e.day) ? 'story__strip-on' : undefined} />
                ))}
            </div>
            <span>En {pattern.entryDays.length} de tus {entries.length} entradas</span>
        </div>
    </div>
);

const Highlight = ({ highlight }) => (
    <div className='story__slide story__entry'>
        <p className='story__kicker'>Una entrada que destacó</p>
        <p className='story__entry-mark' aria-hidden='true'>“</p>
        <blockquote>{highlight.quote}</blockquote>
        <div className='story__entry-meta'>
            <b>{highlight.day} de noviembre</b>
            <span>{highlight.why}</span>
        </div>
        <span className='story__grow' />
        <button type='button' className='story__textlink'>Leer la entrada completa</button>
    </div>
);

/** The full reflection text, as a letter: the one slide that scrolls. */
const Letter = ({ reflection }) => (
    <div className='story__slide story__letter'>
        <p className='story__kicker'>Tu reflexión completa</p>
        <div className='story__letter-body'>
            {[reflection.opening, ...reflection.body.split('\n\n')].map((paragraph) => (
                <p key={paragraph.slice(0, 24)}>{paragraph}</p>
            ))}
        </div>
        <p className='story__letter-hint'>Desliza hacia arriba para leer · toca el borde derecho para seguir →</p>
    </div>
);

const Goals = ({ goals, suggestionCount }) => (
    <div className='story__slide story__goals'>
        <p className='story__kicker'>Brújula</p>
        <h2 className='story__title'>Tus metas este mes</h2>
        {goals.map((g) => (
            <div key={g.id} className={`story__goal story__goal--${g.status}`}>
                <p className='story__goal-head'>
                    <CompassIcon size={18} className='story__goal-icon' />
                    <strong>{g.label}</strong>
                    <span className='story__goal-status'>{g.statusLabel}</span>
                </p>
                <p className='story__goal-text'>{g.progress}</p>
                {g.evidence && <q className='story__goal-quote'>{g.evidence.quote}</q>}
            </div>
        ))}
        <span className='story__grow' />
        <p className='story__compass-note'>✦ {suggestionCount} sugerencias para tu Brújula al final</p>
    </div>
);

const Socrates = ({ question, onWrite }) => (
    <div className='story__slide story__socrates'>
        <div className='story__socrates-portrait'>
            <img src='/images/socrates.webp' alt='Sócrates' />
        </div>
        <p className='story__kicker'>La pregunta de Sócrates</p>
        <blockquote>{question}</blockquote>
        <button type='button' className='story__cta' onClick={onWrite}>Escribir sobre esto</button>
    </div>
);

const Exercise = ({ exercise, index, total, ready, onWrite }) => (
    <div className={`story__slide story__ex story__ex--${exercise.tone}`}>
        <span className='story__ex-shape' aria-hidden='true' />
        <p className='story__kicker'>Para diciembre · {index + 1} de {total}</p>
        {ready ? (
            <>
                <span className='story__ex-spacer' />
                <p className='story__ex-tradition'>{exercise.tradition} · {exercise.minutes} min</p>
                <h2 className='story__ex-name'>{exercise.name}</h2>
                <p className='story__ex-why'>{exercise.why}</p>
                <div className='story__ex-start'>
                    <span>Para empezar</span>
                    <p>{exercise.firstStep}</p>
                </div>
                <span className='story__grow' />
                <div className='story__ex-actions'>
                    <button type='button' className='story__cta' onClick={onWrite}>Escribir</button>
                    <Link className='story__textlink' to={`/journal/prototype-exercises#${exercise.id}`}>Ver el ejercicio</Link>
                </div>
                <p className='story__nt'>Ejercicio de autorreflexión. No es terapia ni la sustituye.</p>
            </>
        ) : (
            <div className='story__ex-loading'>
                <p>Eligiendo ejercicios para ti…</p>
                <i /><i /><i />
            </div>
        )}
    </div>
);

const End = ({ suggestionCount, onFinish, onSuggestions, onReplay }) => (
    <div className='story__slide story__end'>
        <span className='story__shape story__shape--end' />
        <p className='story__kicker'>Hasta diciembre</p>
        <h2 className='story__end-title'>Así fue tu noviembre</h2>
        <p className='story__end-lead'>Este mes te miraste con más calma que el anterior. Eso también cuenta.</p>
        <span className='story__grow' />
        <div className='story__end-actions'>
            <button type='button' className='story__btn' onClick={onSuggestions}>
                Revisar sugerencias de la Brújula <span className='story__badge'>{suggestionCount}</span>
            </button>
            <button type='button' className='story__btn story__btn--ghost' onClick={onFinish}>Ver todo en una página</button>
            <button type='button' className='story__btn story__btn--ghost' onClick={onReplay}>Volver a ver</button>
        </div>
    </div>
);

/** A fake new-entry sheet, prefilled with the question the slide asked. */
const Compose = ({ prompt, onClose }) => {
    const [saved, setSaved] = useState(false);
    return (
        <div className='story__compose' role='dialog' aria-modal='true' aria-labelledby='compose-title'>
            <p className='story__kicker'>Nueva entrada</p>
            <h2 id='compose-title'>{prompt}</h2>
            <textarea id='story-compose' placeholder='Escribe lo que te venga…' autoFocus />
            {saved ? (
                <p className='story__compose-saved'>Guardada en tu diario.</p>
            ) : (
                <button type='button' className='story__btn' onClick={() => { setSaved(true); setTimeout(onClose, 900); }}>
                    Guardar entrada
                </button>
            )}
            <button type='button' className='story__textlink' onClick={onClose}>Volver a la historia</button>
        </div>
    );
};

// ================= the story =================

const MonthlyStoryPrototype = ({
    entries, facts: extraFacts, reflection, exercises, suggestionCount,
    reflectionReady, exercisesReady, exerciseBg, onClose, onSuggestions, initialSlide = 0,
}) => {
    const facts = useMemo(() => computeFacts(entries, extraFacts), [entries, extraFacts]);
    const [index, setIndex] = useState(initialSlide);
    const [direction, setDirection] = useState(1);
    const [compose, setCompose] = useState(null);
    const pointer = useRef(null);

    const slides = useMemo(() => [
        { key: 'cover', render: () => <Cover /> },
        { key: 'count', render: () => <Count facts={facts} /> },
        { key: 'words', light: true, render: () => <Words facts={facts} /> },
        { key: 'rhythm', render: () => <Rhythm facts={facts} /> },
        { key: 'topics', render: () => <Topics facts={facts} /> },
        { key: 'bridge', light: true, gate: true, render: () => <Bridge ready={reflectionReady} /> },
        ...reflection.patterns.map((p, i, all) => ({
            key: p.id, light: true, render: () => <Pattern pattern={p} index={i} total={all.length} entries={entries} />,
        })),
        ...reflection.highlights.map((h) => ({ key: h.id, render: () => <Highlight highlight={h} /> })),
        { key: 'letter', light: true, render: () => <Letter reflection={reflection} /> },
        { key: 'goals', light: true, render: () => <Goals goals={reflection.goals} suggestionCount={suggestionCount} /> },
        { key: 'socrates', render: () => <Socrates question={reflection.socratic} onWrite={() => setCompose(reflection.socratic)} /> },
        ...exercises.map((ex, i, all) => ({
            key: ex.id,
            light: true,
            render: () => (
                <Exercise exercise={ex} index={i} total={all.length} ready={exercisesReady} onWrite={() => setCompose(ex.firstStep)} />
            ),
        })),
        {
            key: 'end',
            render: () => (
                <End
                    suggestionCount={suggestionCount}
                    onFinish={onClose}
                    onSuggestions={onSuggestions}
                    onReplay={() => { setDirection(-1); setIndex(0); }}
                />
            ),
        },
    ], [facts, entries, reflection, exercises, suggestionCount, reflectionReady, exercisesReady, onClose, onSuggestions]);

    const go = useCallback((delta) => {
        setIndex((i) => {
            // The bridge holds the story until the reflection exists.
            if (delta > 0 && slides[i].gate && !reflectionReady) return i;
            const next = Math.min(slides.length - 1, Math.max(0, i + delta));
            setDirection(delta);
            return next;
        });
    }, [slides, reflectionReady]);

    // Waiting on the bridge: move on by itself as soon as the reflection arrives.
    const waitingOnBridge = slides[index].gate && !reflectionReady;
    const wasWaiting = useRef(false);
    useEffect(() => {
        if (waitingOnBridge) wasWaiting.current = true;
        else if (wasWaiting.current && slides[index].gate) {
            wasWaiting.current = false;
            const id = setTimeout(() => go(1), 900);
            return () => clearTimeout(id);
        }
        return undefined;
    }, [waitingOnBridge, index, slides, go]);

    useEffect(() => {
        const onKey = (e) => {
            if (compose) return;
            if (e.key === 'ArrowRight' || e.key === ' ') { e.stopPropagation(); e.preventDefault(); go(1); }
            if (e.key === 'ArrowLeft') { e.stopPropagation(); go(-1); }
            if (e.key === 'Escape') onClose();
        };
        // Capture on window so the prototype switcher's own arrow keys don't fire too.
        window.addEventListener('keydown', onKey, true);
        return () => window.removeEventListener('keydown', onKey, true);
    }, [go, onClose, compose]);

    useEffect(() => {
        const previous = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        return () => { document.body.style.overflow = previous; };
    }, []);

    const onPointerDown = (e) => {
        if (e.target.closest('button, a, textarea')) return;
        pointer.current = { x: e.clientX, y: e.clientY };
    };
    const onPointerUp = (e) => {
        const start = pointer.current;
        pointer.current = null;
        if (!start || compose) return;
        const dx = e.clientX - start.x;
        const dy = e.clientY - start.y;
        if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) {
            go(dx < 0 ? 1 : -1);
            return;
        }
        if (Math.abs(dy) > 12) return; // a vertical drag is reading, not a tap
        const { left, width } = e.currentTarget.getBoundingClientRect();
        const x = e.clientX - left;
        // Inside the scrolling letter only the outer edges navigate, so a tap while reading does nothing.
        if (e.target.closest('.story__letter-body') && x > width * 0.15 && x < width * 0.85) return;
        go(x < width * 0.3 ? -1 : 1);
    };

    const slide = slides[index];

    return (
        <div className='story' role='dialog' aria-modal='true' aria-label='Tu noviembre'>
            <div
                className={`story__stage story__stage--${exerciseBg}${slide.light ? ' story__stage--light' : ''}`}
                onPointerDown={onPointerDown}
                onPointerUp={onPointerUp}
            >
                <div className='story__bars' aria-hidden='true'>
                    {slides.map((s, i) => <i key={s.key} className={i <= index ? 'story__bar--on' : undefined} />)}
                </div>
                <button type='button' className='story__close' onClick={onClose} aria-label='Cerrar'>×</button>
                <div key={slide.key} className={`story__frame story__frame--${direction > 0 ? 'fwd' : 'back'}`} aria-live='polite'>
                    {slide.render()}
                </div>
                {compose && <Compose prompt={compose} onClose={() => setCompose(null)} />}
            </div>
        </div>
    );
};

export default MonthlyStoryPrototype;
