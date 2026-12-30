import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { emitToast } from '../../lib/toastBus.js';
import AuthSessionToast from './AuthSessionToast.jsx';

vi.mock('react-router-dom', () => ({
  useLocation: () => ({ pathname: '/journal' }),
  useNavigate: () => vi.fn(),
  useSearchParams: () => [new URLSearchParams()],
}));

vi.mock('../../Context/AuthContext.jsx', () => ({
  useAuth: () => ({ user: null, status: 'ready' }),
}));

const advance = (ms) =>
  act(() => {
    vi.advanceTimersByTime(ms);
  });

describe('AuthSessionToast', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    render(<AuthSessionToast />);
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  test('a plain toast shows its message and leaves on its own', () => {
    act(() => emitToast('Entry saved in your journal.'));
    expect(screen.getByRole('status')).toHaveTextContent('Entry saved in your journal.');
    expect(screen.queryByRole('button')).toBeNull();

    advance(3000);
    expect(screen.queryByRole('status')).toBeNull();
  });

  test('a toast with an action shows a button that runs it once and closes the toast', () => {
    const onAction = vi.fn();
    act(() => emitToast('Idea saved', { action: { label: 'Undo', onAction } }));

    const undo = screen.getByRole('button', { name: 'Undo' });
    expect(screen.getByRole('status')).toHaveTextContent('Idea saved');

    fireEvent.click(undo);
    fireEvent.click(undo);
    expect(onAction).toHaveBeenCalledTimes(1);

    advance(1000);
    expect(screen.queryByRole('status')).toBeNull();
  });

  test('a toast with a duration stays up for that long, then goes', () => {
    act(() =>
      emitToast('Idea saved', {
        durationMs: 5000,
        action: { label: 'Undo', onAction: () => {} },
      }),
    );

    advance(4900);
    expect(screen.getByRole('button', { name: 'Undo' })).toBeTruthy();

    advance(1000);
    expect(screen.queryByRole('status')).toBeNull();
  });

  test('a newer toast replaces the action of an older one', () => {
    const onAction = vi.fn();
    act(() => emitToast('Idea saved', { action: { label: 'Undo', onAction } }));
    act(() => emitToast('Entry saved in your journal.'));

    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();
    expect(onAction).not.toHaveBeenCalled();
  });
});
