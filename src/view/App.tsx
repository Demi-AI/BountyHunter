import { useEffect } from 'react';
import AuthScreen from '../components/AuthScreen';
import AppHeader from '../components/AppHeader';
import OverlayLayers from '../components/OverlayLayers';
import HomePage from '../features/home/HomePage';
import WorkspacePage from '../features/workspace/WorkspacePage';
import styles from './App.module.css';

type AppUser = { id: string; email: string; name: string };
type GoogleApi = {
  accounts: { id: {
    initialize(options: { client_id: string; callback(response: { credential: string }): void }): void;
    renderButton(element: HTMLElement, options: { theme: 'outline'; size: 'large'; text: 'signin_with' | 'signup_with'; shape: 'rectangular'; width: number }): void;
  } };
};

export default function App() {
  useEffect(() => {
    let started = false;
    let active = true;
    const listenerController = new AbortController();
    let signedInUser: AppUser | null = null;
    const api = `${import.meta.env.VITE_API_BASE_URL || ''}/api`;
    const authScreen = document.querySelector<HTMLElement>('#authScreen')!;
    const appShell = document.querySelector<HTMLElement>('#appShell')!;
    const authForm = document.querySelector<HTMLFormElement>('#authForm')!;
    const authError = document.querySelector<HTMLElement>('#authError')!;
    const modeToggle = document.querySelector<HTMLButtonElement>('#authModeToggle')!;
    const googleButton = document.querySelector<HTMLElement>('#googleSignInButton')!;
    let mode: 'login' | 'register' = 'login';
    let googleReady = false;
    const google = () => (window as Window & { google?: GoogleApi }).google;

    const hydrateCloudData = async (user: AppUser) => {
      const storageKey = `bounty-hunter-state:${user.id}`;
      const existingLocal = localStorage.getItem(storageKey) || localStorage.getItem('bounty-hunter-state');
      const localUpdatedAtKey = `bounty-hunter-updated:${user.id}`;
      const response = await fetch(`${api}/data`, { credentials: 'include' });
      if (!response.ok) throw new Error('無法讀取雲端競賽資料');
      const result = await response.json() as { state: unknown | null; updatedAt: string | null };
      if (result.state) {
        const localUpdatedAt = Date.parse(localStorage.getItem(localUpdatedAtKey) || '');
        const cloudUpdatedAt = Date.parse(result.updatedAt || '');
        if (existingLocal && Number.isFinite(localUpdatedAt) && Number.isFinite(cloudUpdatedAt) && localUpdatedAt > cloudUpdatedAt) {
          const localSync = await fetch(`${api}/data`, { method: 'PUT', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ state: JSON.parse(existingLocal), expectedUpdatedAt: result.updatedAt }) });
          if (!localSync.ok) throw new Error('無法同步此裝置較新的競賽資料');
          const synced = await localSync.json() as { updatedAt?: string };
          if (synced.updatedAt) localStorage.setItem(localUpdatedAtKey, synced.updatedAt);
          return;
        }
        localStorage.setItem(storageKey, JSON.stringify(result.state));
        if (result.updatedAt) localStorage.setItem(localUpdatedAtKey, result.updatedAt);
        return;
      }
      if (result.updatedAt) localStorage.setItem(localUpdatedAtKey, result.updatedAt);
      if (existingLocal) {
        const localState = JSON.parse(existingLocal);
        const migration = await fetch(`${api}/data`, {
          method: 'PUT',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ state: localState }),
        });
        if (!migration.ok) throw new Error('無法將此裝置的競賽資料匯入雲端');
        const migrated = await migration.json() as { updatedAt?: string };
        if (migrated.updatedAt) localStorage.setItem(localUpdatedAtKey, migrated.updatedAt);
      }
    };

    const startApp = async (user: AppUser) => {
      if (!active) return;
      signedInUser = user;
      (window as Window & { __APP_USER?: AppUser }).__APP_USER = user;
      document.querySelector('#profileName')!.textContent = user.name;
      document.querySelector('#profileEmail')!.textContent = user.email;
      document.querySelector('#accountMenuName')!.textContent = user.name;
      document.querySelector('#accountMenuEmail')!.textContent = user.email;
      document.querySelector('#profileInitial')!.textContent = [...user.name][0] || '獎';
      if (!started) {
        // Do not start the editor when cloud hydration fails. The legacy controller
        // persists on render, so opening it with stale or empty local data could
        // overwrite the account's cloud copy.
        try {
          await hydrateCloudData(user);
        } catch {
          throw new Error('目前無法確認雲端資料，請檢查網路後重新整理再試。為避免覆蓋資料，暫時無法開啟工作區。');
        }
        if (!active) return;
        started = true;
        await import('../legacy/legacyController');
      }
      authScreen.classList.add('hidden');
      appShell.classList.remove('hidden');
    };

    const renderGoogle = () => {
      const client = google();
      if (!client || googleReady) return;
      googleReady = true;
      client.accounts.id.initialize({
        client_id: '997833592060-rucgjao05ie75qovd9k5f9ciev5nbs8d.apps.googleusercontent.com',
        callback: async ({ credential }) => {
          try {
            const response = await fetch(`${api}/auth/google`, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ credential }) });
            const result = await response.json();
            if (!response.ok) throw new Error(result.error || 'Google 登入失敗');
            await startApp(result.user as AppUser);
          } catch (error) {
            authError.textContent = error instanceof Error ? error.message : '無法連線到登入服務，請稍後再試。';
          }
        },
      });
      client.accounts.id.renderButton(googleButton, { theme: 'outline', size: 'large', text: mode === 'login' ? 'signin_with' : 'signup_with', shape: 'rectangular', width: Math.min(400, Math.max(240, Math.floor(googleButton.clientWidth))) });
    };

    const googleScript = document.createElement('script');
    googleScript.src = 'https://accounts.google.com/gsi/client';
    googleScript.async = true;
    googleScript.defer = true;
    googleScript.onload = renderGoogle;
    googleScript.onerror = () => { authError.textContent = '無法載入 Google 登入，請確認網路連線後重新整理。'; };
    document.head.appendChild(googleScript);

    modeToggle.onclick = () => {
      mode = mode === 'login' ? 'register' : 'login';
      document.querySelector('#authTitle')!.textContent = mode === 'login' ? '歡迎回來' : '建立你的帳號';
      document.querySelector('#authDescription')!.textContent = mode === 'login' ? '登入帳號，繼續整理你的競賽進度。' : '建立帳號，開始管理競賽資料與進度。';
      document.querySelector('#authNameField')!.classList.toggle('hidden', mode === 'login');
      document.querySelector('#authPassword')!.setAttribute('autocomplete', mode === 'login' ? 'current-password' : 'new-password');
      document.querySelector('#authSubmit')!.textContent = mode === 'login' ? '登入' : '建立帳號';
      document.querySelector('#authSwitchText')!.textContent = mode === 'login' ? '還沒有帳號？' : '已經有帳號？';
      modeToggle.textContent = mode === 'login' ? '建立帳號' : '返回登入';
      authError.textContent = '';
      if (googleReady) { googleReady = false; googleButton.replaceChildren(); renderGoogle(); }
    };

    authForm.onsubmit = async (event) => {
      event.preventDefault();
      const submit = document.querySelector<HTMLButtonElement>('#authSubmit')!;
      submit.disabled = true;
      submit.textContent = mode === 'login' ? '登入中…' : '建立帳號中…';
      authError.textContent = '';
      const form = new FormData(authForm);
      const payload = { name: String(form.get('name') || ''), email: String(form.get('email') || ''), password: String(form.get('password') || '') };
      try {
        const response = await fetch(`${api}/auth/${mode}`, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || '帳號驗證失敗');
        await startApp(result.user as AppUser);
      } catch (error) {
        authError.textContent = error instanceof Error ? error.message : '無法連線到登入服務，請確認後端服務已啟動。';
      } finally {
        submit.disabled = false;
        submit.textContent = mode === 'login' ? '登入' : '建立帳號';
      }
    };

    const profileBtn = document.querySelector<HTMLButtonElement>('#profileBtn')!;
    const accountMenu = document.querySelector<HTMLElement>('#accountMenu')!;
    const editDialog = document.querySelector<HTMLDialogElement>('#accountEditDialog')!;
    const editForm = document.querySelector<HTMLFormElement>('#accountEditForm')!;
    const editError = document.querySelector<HTMLElement>('#accountEditError')!;
    const save = document.querySelector<HTMLButtonElement>('#accountEditSave')!;
    profileBtn.onclick = () => {
      const open = accountMenu.classList.contains('hidden');
      accountMenu.classList.toggle('hidden', !open);
      profileBtn.setAttribute('aria-expanded', String(open));
    };
    document.querySelector('#editAccountBtn')!.addEventListener('click', () => {
      if (!signedInUser) return;
      document.querySelector<HTMLInputElement>('#accountEditName')!.value = signedInUser.name;
      document.querySelector<HTMLInputElement>('#accountEditEmail')!.value = signedInUser.email;
      editError.textContent = '';
      accountMenu.classList.add('hidden');
      profileBtn.setAttribute('aria-expanded', 'false');
      editDialog.showModal();
    }, { signal: listenerController.signal });
    document.querySelector('#accountEditClose')!.addEventListener('click', () => editDialog.close(), { signal: listenerController.signal });
    document.querySelector('#accountEditCancel')!.addEventListener('click', () => editDialog.close(), { signal: listenerController.signal });
    editForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      editError.textContent = '';
      save.disabled = true;
      save.textContent = '儲存中…';
      const name = document.querySelector<HTMLInputElement>('#accountEditName')!.value.trim();
      try {
        const response = await fetch(`${api}/auth/profile`, { method: 'PATCH', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name }) });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || '帳號資料更新失敗');
        await startApp(result.user as AppUser);
        editDialog.close();
      } catch (error) {
        editError.textContent = error instanceof Error ? error.message : '無法儲存帳號資料，請稍後再試。';
      } finally {
        save.disabled = false;
        save.textContent = '儲存變更';
      }
    }, { signal: listenerController.signal });
    document.querySelector('#logoutBtn')!.addEventListener('click', async () => { await fetch(`${api}/auth/logout`, { method: 'POST', credentials: 'include' }).catch(() => {}); location.reload(); }, { signal: listenerController.signal });
    document.addEventListener('click', (event) => {
      if (!(event.target as Element).closest('#accountMenu') && !(event.target as Element).closest('#profileBtn')) {
        accountMenu.classList.add('hidden');
        profileBtn.setAttribute('aria-expanded', 'false');
      }
    }, { signal: listenerController.signal });
    void fetch(`${api}/auth/me`, { credentials: 'include' }).then(async (response) => {
      if (!response.ok) throw new Error('signed out');
      const result = await response.json();
      await startApp(result.user as AppUser);
    }).catch((error) => {
      authScreen.classList.remove('hidden');
      appShell.classList.add('hidden');
      if (error instanceof Error && error.message !== 'signed out') authError.textContent = error.message;
    });
    return () => {
      active = false;
      listenerController.abort();
      googleScript.remove();
      modeToggle.onclick = null;
      authForm.onsubmit = null;
      profileBtn.onclick = null;
      (window as Window & { __APP_USER?: AppUser }).__APP_USER = undefined;
    };
  }, []);

  return <><AuthScreen /><div className={`app-shell hidden ${styles.appShell}`} id="appShell"><AppHeader /><HomePage /><WorkspacePage /></div><OverlayLayers /></>;
}
