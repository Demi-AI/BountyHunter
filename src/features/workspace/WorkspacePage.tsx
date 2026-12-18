import styles from './WorkspacePage.module.css';

export default function WorkspacePage() {
  return (
    <main id="workspaceView" className={`workspace hidden ${styles.workspace}`}>
      <aside className="workspace-left">
        <button className="back-btn" data-go-home>← 所有競賽</button>
        <section className="panel files-panel"><div className="panel-title"><div><span className="panel-icon lavender">▱</span><b>競賽檔案</b></div><button className="mini-add" id="fileUploadBtn">＋</button></div><input id="fileInput" type="file" multiple accept=".pdf,.docx,.txt,.md,.csv,.json,.png,.jpg,.jpeg,.tif,.tiff,.heic" hidden /><div id="fileList" className="file-list" /><button id="showAllFiles" className="text-btn">顯示所有檔案 <span>→</span></button></section>
        <section className="panel chats-panel"><div className="panel-title"><div><span className="panel-icon mint">◫</span><b>對話紀錄</b></div></div><button className="new-chat-btn" id="newChatBtn">＋ 新增對話</button><div id="chatHistory" className="chat-history" /><button className="text-btn" id="showAllChats">查看所有對話 <span>→</span></button></section>
      </aside>
      <section className="chat-main">
        <header className="chat-header"><div className="chat-heading"><button className="workspace-mobile-back" data-go-home aria-label="返回首頁">←</button><div className="chat-title-copy"><p id="workspaceEyebrow">競賽工作區</p><h2 id="workspaceTitle" /></div></div><div className="chat-actions"><button className="icon-btn" id="editFolderBtn" title="編輯競賽資料夾">✎</button><button className="icon-btn" id="shareChatBtn" title="分享對話">↗</button><button className="icon-btn" id="moreChatBtn" title="下載對話紀錄">•••</button></div></header>
        <div id="chatMessages" className="messages" />
        <div className="suggestions" id="suggestions"><button>整理報名資格與重要日期</button><button>依簡章建立待辦事項</button><button>比較上傳檔案的差異</button></div>
        <div className="composer-wrap"><div id="selectedFile" className="selected-file hidden" /><div className="composer"><button id="attachBtn" title="上傳檔案">＋</button><button id="libraryBtn" title="從檔案庫選擇">▱</button><textarea id="messageInput" rows={1} placeholder="詢問關於這個競賽的任何問題…" /><button id="sendBtn" className="send-btn">↑</button></div><small>AI 可能會出錯，重要資訊請以官方簡章為準。</small></div>
      </section>
      <aside className="workspace-right">
        <section className="panel todo-panel"><div className="panel-title"><div><span className="panel-icon coral">✓</span><b>待辦事項</b><span id="todoCount" className="count" /></div><button className="mini-add" id="addTodoBtn">＋</button></div><div id="todoList" className="todo-list" /><button className="text-btn" id="showAllTodos">查看所有待辦 <span>→</span></button></section>
        <section className="panel notes-panel"><div className="panel-title"><div><span className="panel-icon yellow">✎</span><b>快速筆記</b></div><span id="savedStatus">尚未建立</span></div><textarea id="quickNoteInput" placeholder="先在這裡快速記下報名連結、聯絡窗口或靈感…" /><button className="text-btn create-note-btn" id="addNoteBtn">建立筆記 <span>＋</span></button><button className="text-btn" id="showAllNotes">查看所有筆記 <span>→</span></button></section>
      </aside>
    </main>
  );
}
