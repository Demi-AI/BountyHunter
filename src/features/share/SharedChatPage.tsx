import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import styles from './SharedChatPage.module.css';

type SharedChat = { folderName: string; chatTitle: string; messages: { role: 'user' | 'ai'; text: string }[]; expiresAt?: string };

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
      <section className={styles.messages} aria-label="分享的對話">{share.messages.map((message, index) => <div className={`${styles.message} ${message.role === 'user' ? styles.user : ''}`} key={index}><b>{message.role === 'user' ? '提問' : 'AI 回覆'}</b><p>{message.text}</p></div>)}</section>
      <small className={styles.expiry}>此分享連結將於 30 天後失效。</small>
    </article>}
  </main>;
}
