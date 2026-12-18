import styles from './AppHeader.module.css';

export default function AppHeader() {
  return (
    <header className={`topbar ${styles.header}`}>
      <button className="brand" data-go-home aria-label="回到首頁"><span className="brand-mark">獎</span><span><b>獎金獵人</b></span></button>
      <div className="top-actions">
        <button className="icon-btn notification-trigger" id="notificationBtn" type="button" title="通知" aria-label="通知" aria-expanded="false" aria-controls="notificationPanel">♢<span className="dot" id="notificationDot" /></button>
        <section className="notification-panel hidden" id="notificationPanel" aria-label="通知中心">
          <div className="notification-heading"><div><b>通知</b><small id="notificationSummary">近期截止提醒</small></div><button type="button" id="markNotificationsRead">全部標示已讀</button></div>
          <div id="notificationList" className="notification-list" />
        </section>
        <button className="profile" id="profileBtn" type="button" aria-expanded="false" aria-controls="accountMenu"><span id="profileInitial">獎</span><span className="profile-copy"><b id="profileName">帳號</b><small id="profileEmail" /></span><i>⌄</i></button>
        <section className="account-menu hidden" id="accountMenu"><div><b id="accountMenuName" /><small id="accountMenuEmail" /></div><button type="button" id="editAccountBtn">編輯帳號</button><button type="button" id="exportDataBtn">下載資料備份</button><button type="button" id="importDataBtn">還原資料備份</button><input id="dataBackupInput" type="file" accept="application/json,.json" hidden /><button type="button" id="logoutBtn">登出</button></section>
      </div>
    </header>
  );
}
