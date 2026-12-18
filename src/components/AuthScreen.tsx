import { useState } from 'react';
import styles from './AuthScreen.module.css';

export default function AuthScreen() {
  const [showPassword, setShowPassword] = useState(false);

  return (
    <section className={`auth-screen ${styles.screen}`} id="authScreen" aria-labelledby="authTitle">
      <div className="auth-card">
        <div className="auth-brand"><span className="brand-mark">獎</span><b>獎金獵人</b></div>
        <p className="auth-eyebrow">YOUR COMPETITION WORKSPACE</p>
        <h1 id="authTitle">歡迎回來</h1>
        <p className="auth-description" id="authDescription">登入帳號，繼續整理你的競賽進度。</p>
        <div className="google-auth-block">
          <div id="googleSignInButton" className="google-signin-button" aria-label="使用 Google 帳號登入" />
          <div className="auth-divider"><span>或使用電子郵件</span></div>
        </div>
        <form id="authForm">
          <div className="auth-field hidden" id="authNameField"><label htmlFor="authName">顯示名稱</label><input id="authName" name="name" autoComplete="name" placeholder="你的名字" maxLength={40} /></div>
          <div className="auth-field"><label htmlFor="authEmail">電子郵件</label><input id="authEmail" name="email" type="email" autoComplete="email" placeholder="name@example.com" required /></div>
          <div className="auth-field"><label htmlFor="authPassword">密碼</label><div className="auth-password-input"><input id="authPassword" name="password" type={showPassword ? 'text' : 'password'} autoComplete="current-password" placeholder="至少 8 個字元" minLength={8} required /><button className="auth-password-toggle" type="button" aria-label={showPassword ? '隱藏密碼' : '顯示密碼'} aria-pressed={showPassword} title={showPassword ? '隱藏密碼' : '顯示密碼'} onClick={() => setShowPassword((visible) => !visible)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2.2 12s3.5-6.2 9.8-6.2 9.8 6.2 9.8 6.2-3.5 6.2-9.8 6.2S2.2 12 2.2 12Z"/><circle cx="12" cy="12" r="2.8"/></svg></button></div></div>
          <p className="auth-error" id="authError" role="alert" aria-live="polite" />
          <button className="auth-submit" id="authSubmit" type="submit">登入</button>
        </form>
        <p className="auth-switch"><span id="authSwitchText">還沒有帳號？</span> <button id="authModeToggle" type="button">建立帳號</button></p>
        <p className="auth-privacy">你的競賽資料會依帳號分開保存。</p>
      </div>
    </section>
  );
}
