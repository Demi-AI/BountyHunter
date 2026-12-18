import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import styles from './SharedChatPage.module.css';

type SharedChat = { folderName: string; chatTitle: string; messages: { role: 'user' | 'ai'; text: string }[]; expiresAt?: string };

function renderMarkdown(text: string): string {
  const escape = (value: string) => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
  const inline = (value: string) => value.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/`([^`]+)`/g, '<code>$1</code>');
  const lines = text.replace(/\r/g, '').split('\n').map(line => line.trim());
  const blocks: string[] = [];
  let rows: string[][] = [];
  const flush = () => {
    if (!rows.length) return;
    if (rows.length === 1) blocks.push(`<p>${inline(escape(rows[0].join('　·　')))}</p>`);
    else {
      const [head, ...body] = rows;
      blocks.push(`<div class="${styles.tableWrap}"><table><thead><tr>${head.map(cell => `<th>${inline(escape(cell))}</th>`).join('')}</tr></thead><tbody>${body.map(row => `<tr>${head.map((_, index) => `<td>${inline(escape(row[index] || ''))}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`);
    }
    rows = [];
  };
  for (const line of lines) {
    if (!line) continue;
    if (/^\|?\s*:?-{3,}[-|:\s]*\|?$/.test(line)) continue;
    if (line.includes('|')) {
      const cells = line.replace(/^\|/, '').replace(/\|$/, '').split('|').map(cell => cell.trim());
      if (cells.length > 1) { rows.push(cells); continue; }
    }
    flush();
    const heading = line.match(/^(#{1,3})\s+(.+)$/);
    blocks.push(heading ? `<h3>${inline(escape(heading[2]))}</h3>` : `<p>${inline(escape(line))}</p>`);
  }
  flush();
  return blocks.join('');
}

export default function SharedChatPage() {
  const { token = '' } = useParams();
  const [share, setShare] = useState<SharedChat | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    fetch(`/api/shares/${encodeURIComponent(token)}`, { cache: 'no-store' })
      .then(async response => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || '無法讀取分享內容');
        if (active) setShare(data as SharedChat);
      })
      .catch(reason => { if (active) setError(reason instanceof Error ? reason.message : '無法讀取分享內容'); });
    return () => { active = false; };
  }, [token]);

  return <main className={styles.page}>
    <header className={styles.header}><Link to="/" className={styles.brand}><span>獎</span><b>獎金獵人</b></Link><span>唯讀分享</span></header>
    {error ? <section className={styles.notice}><h1>無法開啟分享</h1><p>{error}</p><Link to="/">返回首頁</Link></section> : !share ? <p className={styles.loading}>正在載入分享內容…</p> : <article className={styles.content}>
      <p className={styles.eyebrow}>{share.folderName}・唯讀分享</p><h1>{share.chatTitle}</h1>
      <section className={styles.messages} aria-label="分享的對話">{share.messages.map((message, index) => <div className={`${styles.message} ${message.role === 'user' ? styles.user : ''}`} key={index}><b>{message.role === 'user' ? '提問' : 'AI 回覆'}</b>{message.role === 'ai' ? <div className={styles.markdown} dangerouslySetInnerHTML={{ __html: renderMarkdown(message.text) }} /> : <p>{message.text}</p>}</div>)}</section>
      <small className={styles.expiry}>此分享連結將於 30 天後失效。</small>
    </article>}
  </main>;
}
