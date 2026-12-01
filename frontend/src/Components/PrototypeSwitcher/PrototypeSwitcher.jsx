/* global __SHOW_PROTOTYPES__ */
// PROTOTYPE — throwaway. Floating bar that switches ?variant= and ?state= on a prototype route.
import { useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import './PrototypeSwitcher.css';

const isTypingTarget = (el) =>
    el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable);

const PrototypeSwitcher = ({ variants, states = [] }) => {
    const [params, setParams] = useSearchParams();
    const keys = variants.map((v) => v.key);
    const current = keys.includes(params.get('variant')) ? params.get('variant') : keys[0];
    const currentState = params.get('state') ?? states[0]?.key;

    const setParam = (name, value) => {
        const next = new URLSearchParams(params);
        next.set(name, value);
        setParams(next, { replace: true });
    };

    const cycle = (delta) => {
        const index = (keys.indexOf(current) + delta + keys.length) % keys.length;
        setParam('variant', keys[index]);
    };

    useEffect(() => {
        const onKeyDown = (e) => {
            if (isTypingTarget(document.activeElement)) return;
            if (e.key === 'ArrowLeft') cycle(-1);
            if (e.key === 'ArrowRight') cycle(1);
        };
        document.addEventListener('keydown', onKeyDown);
        return () => document.removeEventListener('keydown', onKeyDown);
    });

    // Hidden inside the phone frame (public/prototype-phone.html), which has its own controls.
    if (!__SHOW_PROTOTYPES__ || window.self !== window.top) return null;

    const variant = variants.find((v) => v.key === current);

    return (
        <div className='prototype-switcher' role='toolbar' aria-label='Prototype switcher'>
            {keys.length > 1 && (
                <div className='prototype-switcher__row'>
                    <button type='button' className='prototype-switcher__arrow' onClick={() => cycle(-1)} aria-label='Previous variant'>←</button>
                    <span className='prototype-switcher__label'>{variant.key} · {variant.name}</span>
                    <button type='button' className='prototype-switcher__arrow' onClick={() => cycle(1)} aria-label='Next variant'>→</button>
                </div>
            )}
            {states.length > 0 && (
                <div className='prototype-switcher__row prototype-switcher__states'>
                    {states.map((s) => (
                        <button
                            key={s.key}
                            type='button'
                            className={`prototype-switcher__state${s.key === currentState ? ' prototype-switcher__state--active' : ''}`}
                            onClick={() => setParam('state', s.key)}
                        >
                            {s.name}
                        </button>
                    ))}
                </div>
            )}
        </div>
    );
};

export default PrototypeSwitcher;
