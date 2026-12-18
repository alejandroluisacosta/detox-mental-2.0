import fs from 'node:fs';
import path from 'node:path';

// Vite bundles every page's CSS into the whole app, so a rule in Article.css
// that is not scoped under `.article` restyles every other route.
const articleCss = fs.readFileSync(path.join(__dirname, 'Article.css'), 'utf8');

const style = (id, property) =>
  getComputedStyle(document.getElementById(id)).getPropertyValue(property);

const markup = (prefix) => `
  <h2 id="${prefix}-h2">Title</h2>
  <h3 id="${prefix}-h3">Title</h3>
  <h4 id="${prefix}-h4">Title</h4>
  <ul><li id="${prefix}-ul-li">Item</li></ul>
  <ol><li id="${prefix}-ol-li">Item</li></ol>
  <blockquote id="${prefix}-quote">Quote</blockquote>
`;

beforeEach(() => {
  const sheet = document.createElement('style');
  sheet.textContent = articleCss;
  document.head.appendChild(sheet);
  document.body.innerHTML = `
    <div class="other-page">${markup('other')}</div>
    <div class="article">${markup('article')}</div>
  `;
});

afterEach(() => {
  document.head.innerHTML = '';
  document.body.innerHTML = '';
});

describe('Article.css', () => {
  it('does not add article spacing to headings on other pages', () => {
    for (const tag of ['h2', 'h3', 'h4']) {
      expect(style(`other-${tag}`, 'margin-top')).toBe('');
      expect(style(`other-${tag}`, 'margin-bottom')).toBe('');
    }
  });

  it('does not restyle list items on other pages', () => {
    for (const id of ['other-ul-li', 'other-ol-li']) {
      expect(style(id, 'font-size')).toBe('');
      expect(style(id, 'margin-bottom')).toBe('');
      expect(style(id, 'margin-left')).toBe('');
      expect(style(id, 'list-style')).toBe('');
    }
  });

  it('does not restyle blockquotes on other pages', () => {
    expect(style('other-quote', 'font-style')).toBe('');
    expect(style('other-quote', 'border-left')).toBe('');
  });

  it('keeps the article typography inside the article', () => {
    expect(style('article-h2', 'margin-top')).toBe('20px');
    expect(style('article-h4', 'margin-bottom')).toBe('15px');
    expect(style('article-ul-li', 'font-size')).toBe('1.15rem');
    expect(style('article-ul-li', 'list-style')).toBe('none');
    expect(style('article-ol-li', 'margin-left')).toBe('1.5rem');
    expect(style('article-quote', 'font-style')).toBe('italic');
  });
});
