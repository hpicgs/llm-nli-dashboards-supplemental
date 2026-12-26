import { memo } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

const plugins = [remarkGfm];
const components = {
  a: ({ href, children }) => /^https?:\/\//i.test(href)
    ? <a href={href} target="_blank" rel="noopener noreferrer">{children}</a>
    : <>{children}</>,
  img: ({ alt }) => alt || null,
  table: ({ children }) => <div className="vc-table"><table>{children}</table></div>,
};

export default memo(function Markdown({ text }) {
  return <div className="vc-markdown">
    <ReactMarkdown remarkPlugins={plugins} components={components} skipHtml>{text}</ReactMarkdown>
  </div>;
});
