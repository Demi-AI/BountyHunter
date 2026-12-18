import styles from './HomePage.module.css';

export default function HomePage() {
  return (
    <main id="homeView" className={`home-layout ${styles.home}`}>
      <aside className="deadline-rail">
        <div className="rail-head"><span>近期截止</span><div className="deadline-filter-control"><button id="deadlineFilterBtn" type="button" aria-label="篩選近期截止競賽" aria-expanded="false">☷</button><div id="deadlineFilterMenu" className="deadline-filter-menu hidden" role="group" aria-label="截止日期篩選"><button type="button" data-deadline-filter="all">全部即將截止</button><button type="button" data-deadline-filter="3">未來三天截止</button><button type="button" data-deadline-filter="7">未來七天截止</button><button type="button" data-deadline-filter="14">未來兩週截止</button><button type="button" data-deadline-filter="21">未來三週截止</button><button type="button" data-deadline-filter="30">未來一個月截止</button></div></div></div>
        <div id="deadlineList" className="deadline-list" />
        <div className="rail-tip"><span>✦</span><p><b>截止提醒</b><br />建立競賽資料夾後，這裡會顯示近期截止資訊。</p></div>
      </aside>
      <section className="home-content">
        <div className="hero"><div><p className="eyebrow">YOUR COMPETITION WORKSPACE</p><h1>把好點子，<em>送上舞台。</em></h1><p>集中管理簡章、AI 對話與報名任務，不再錯過任何截止日。</p></div><button className="primary-btn" id="createFolderBtn"><span>＋</span>建立競賽資料夾</button></div>
        <div className="section-head"><div><h2>我的競賽</h2><p>依報名截止日期排序</p></div><div className="folder-toolbar"><div className="folder-status-filter"><button id="folderStatusFilterBtn" className="filter-trigger" type="button" aria-expanded="false">全部競賽 <span>⌄</span></button><div id="folderStatusFilterMenu" className="deadline-filter-menu folder-status-filter-menu hidden" role="group" aria-label="資料夾狀態篩選"><button type="button" data-folder-filter="all">全部競賽</button><button type="button" data-folder-filter="active">進行中</button><button type="button" data-folder-filter="expired">已截止</button><button type="button" data-folder-filter="completed">已完成</button></div></div><div className="view-controls"><button id="folderGridView" className="active" type="button" aria-label="圖示檢視">▦</button><button id="folderListView" type="button" aria-label="條列檢視">☰</button></div></div></div>
        <div id="folderGrid" className="folder-grid" />
      </section>
    </main>
  );
}
