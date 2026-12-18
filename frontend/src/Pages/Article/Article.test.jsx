import fs from 'node:fs';
import path from 'node:path';
import { cleanup, render, screen } from '@testing-library/react';
import { vi } from 'vitest';
import Article from './Article.jsx';

vi.mock('react-router-dom', () => ({ useNavigate: () => vi.fn() }));
vi.mock('../../Components/Navigation/Navigation', () => ({ default: () => null }));

// Vite bundles every page's CSS into the whole app, so a rule in Article.css
// that is not scoped under `.article` restyles every other route. Load the
// real stylesheet and compare the theory page with markup from another page.
const articleCss = fs.readFileSync(path.join(__dirname, 'Article.css'), 'utf8');

const style = (element, property) => getComputedStyle(element).getPropertyValue(property);
const otherPage = (id) => document.getElementById(id);

beforeEach(() => {
  const sheet = document.createElement('style');
  sheet.textContent = articleCss;
  document.head.appendChild(sheet);

  const other = document.createElement('div');
  other.className = 'other-page';
  other.innerHTML = `
    <h2 id="other-h2">Title</h2>
    <h3 id="other-h3">Title</h3>
    <h4 id="other-h4">Title</h4>
    <ul><li id="other-ul-li">Item</li></ul>
    <ol><li id="other-ol-li">Item</li></ol>
    <blockquote id="other-quote">Quote</blockquote>
  `;
  document.body.appendChild(other);

  render(<Article />);
});

afterEach(() => {
  cleanup();
  document.head.innerHTML = '';
  document.body.innerHTML = '';
  localStorage.clear();
});

const articleHeading = (name) => screen.getByRole('heading', { name });
const articleListItem = (text) => screen.getByText(text, { exact: false }).closest('li');
const articleQuote = () => screen.getByText('“¿Cómo se sentirá tener una muerte dolorosa?”');

describe('Article.css on other pages', () => {
  it('does not add article spacing to headings', () => {
    for (const id of ['other-h2', 'other-h3', 'other-h4']) {
      expect(style(otherPage(id), 'margin-top')).toBe('');
      expect(style(otherPage(id), 'margin-bottom')).toBe('');
    }
  });

  it('does not restyle list items', () => {
    for (const id of ['other-ul-li', 'other-ol-li']) {
      expect(style(otherPage(id), 'font-size')).toBe('');
      expect(style(otherPage(id), 'margin-bottom')).toBe('');
      expect(style(otherPage(id), 'margin-left')).toBe('');
      expect(style(otherPage(id), 'list-style')).toBe('');
    }
  });

  it('does not restyle blockquotes', () => {
    expect(style(otherPage('other-quote'), 'font-style')).toBe('');
    expect(style(otherPage('other-quote'), 'border-left')).toBe('');
  });
});

describe('Article.css on the theory page', () => {
  it('still styles the article headings, lists and quotes', () => {
    expect(style(articleHeading('El inicio'), 'margin-top')).not.toBe('');
    expect(style(articleHeading('¿Cuál es la utilidad de los PQAs?'), 'margin-bottom')).not.toBe('');
    expect(style(articleListItem('Cometer un error y machacarte'), 'font-size')).not.toBe('');
    expect(style(articleQuote(), 'font-style')).toBe('italic');
  });
});
