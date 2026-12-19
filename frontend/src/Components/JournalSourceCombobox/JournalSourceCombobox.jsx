import { useEffect, useId, useRef, useState } from 'react';
import { filterSavedSources, savedSourceLabel } from '../../utils/journalSource.js';
import './JournalSourceCombobox.css';

const JournalSourceCombobox = ({
  sources,
  value,
  onChange,
  onPick,
  buttonLabel,
  listLabel,
  disabled,
  ...inputProps
}) => {
  const listId = useId();
  const rootRef = useRef(null);
  const inputRef = useRef(null);
  const listRef = useRef(null);
  const [open, setOpen] = useState(false);
  const [filtering, setFiltering] = useState(false);
  const [active, setActive] = useState(-1);

  const hasSaved = sources.length > 0;
  const options = filtering ? filterSavedSources(sources, value) : sources;
  const expanded = open && options.length > 0 && !disabled;

  useEffect(() => {
    if (!expanded) return undefined;
    const closeOnOutsidePress = (event) => {
      if (rootRef.current?.contains(event.target)) return;
      setOpen(false);
      setActive(-1);
    };
    document.addEventListener('pointerdown', closeOnOutsidePress);
    return () => document.removeEventListener('pointerdown', closeOnOutsidePress);
  }, [expanded]);

  useEffect(() => {
    if (expanded && active >= 0) {
      listRef.current?.children[active]?.scrollIntoView?.({ block: 'nearest' });
    }
  }, [expanded, active]);

  const show = (index, withFilter) => {
    setFiltering(withFilter);
    setActive(index);
    setOpen(true);
  };

  const hide = () => {
    setOpen(false);
    setActive(-1);
  };

  const pick = (source) => {
    onPick(source);
    hide();
  };

  const handleChange = (event) => {
    onChange(event.target.value);
    if (hasSaved) show(-1, true);
  };

  const handleKeyDown = (event) => {
    if (!hasSaved) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const down = event.key === 'ArrowDown';
      if (!expanded) {
        show(down ? 0 : sources.length - 1, false);
        return;
      }
      setActive((index) => {
        if (index < 0) return down ? 0 : options.length - 1;
        return (index + (down ? 1 : -1) + options.length) % options.length;
      });
    } else if (event.key === 'Enter' && expanded && active >= 0) {
      event.preventDefault();
      pick(options[active]);
    } else if (event.key === 'Escape' && expanded) {
      event.preventDefault();
      hide();
    }
  };

  const toggle = () => {
    if (expanded) {
      hide();
    } else {
      show(-1, false);
      inputRef.current?.focus();
    }
  };

  const optionId = (index) => `${listId}-${index}`;

  return (
    <div className="journal-source-combobox" ref={rootRef}>
      <div
        className={`journal-source-combobox__field${hasSaved ? ' journal-source-combobox__field--saved' : ''}`}
      >
        <input
          {...inputProps}
          ref={inputRef}
          type="text"
          value={value}
          onChange={handleChange}
          onKeyDown={handleKeyDown}
          onBlur={hide}
          disabled={disabled}
          {...(hasSaved && {
            role: 'combobox',
            'aria-autocomplete': 'list',
            'aria-expanded': expanded,
            'aria-controls': listId,
            'aria-activedescendant': expanded && active >= 0 ? optionId(active) : undefined,
          })}
        />
        {hasSaved && (
          <button
            type="button"
            className={`journal-source-combobox__toggle${expanded ? ' journal-source-combobox__toggle--open' : ''}`}
            aria-label={buttonLabel}
            aria-expanded={expanded}
            aria-controls={listId}
            tabIndex={-1}
            disabled={disabled}
            onMouseDown={(event) => event.preventDefault()}
            onClick={toggle}
          />
        )}
      </div>
      {expanded && (
        <ul className="journal-source-combobox__list" id={listId} role="listbox" aria-label={listLabel} ref={listRef}>
          {options.map((source, index) => {
            const { main, detail } = savedSourceLabel(source);
            return (
              <li
                key={main}
                id={optionId(index)}
                role="option"
                aria-selected={index === active}
                className={`journal-source-combobox__option${index === active ? ' journal-source-combobox__option--active' : ''}`}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => pick(source)}
              >
                <span className="journal-source-combobox__option-main">{main}</span>
                {detail && <span className="journal-source-combobox__option-detail">{` · ${detail}`}</span>}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
};

export default JournalSourceCombobox;
