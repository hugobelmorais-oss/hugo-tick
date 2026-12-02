import DOMPurify from 'dompurify'
import { marked } from 'marked'
import { useMemo } from 'react'

marked.setOptions({ gfm: true, breaks: true })

export function Markdown({ text, className = '' }: { text: string; className?: string }) {
  const html = useMemo(() => {
    const raw = marked.parse(text, { async: false }) as string
    return DOMPurify.sanitize(raw, { ADD_ATTR: ['target'] }).replace(/<a /g, '<a target="_blank" rel="noopener noreferrer" ')
  }, [text])
  return <div className={`md-content break-words ${className}`} dangerouslySetInnerHTML={{ __html: html }} />
}
