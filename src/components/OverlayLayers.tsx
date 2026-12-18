import styles from './OverlayLayers.module.css';

export default function OverlayLayers() {
  return (
    <div className={styles.layers}>
      <div id="modal" className={`modal-backdrop hidden ${styles.modalBackdrop}`} role="dialog" aria-modal="true"><div className="modal-card"><button id="modalClose" className="modal-close">×</button><div id="modalContent" /></div></div>
      <dialog className={`account-edit-dialog ${styles.accountDialog}`} id="accountEditDialog" aria-labelledby="accountEditTitle">
        <form id="accountEditForm"><header><div><p>帳號設定</p><h2 id="accountEditTitle">編輯帳號</h2></div><button className="account-edit-close" type="button" id="accountEditClose" aria-label="關閉">×</button></header>
          <label className="account-edit-field" htmlFor="accountEditName">顯示名稱<input id="accountEditName" name="name" maxLength={40} autoComplete="name" required /></label>
          <label className="account-edit-field" htmlFor="accountEditEmail">電子郵件<input id="accountEditEmail" name="email" type="email" readOnly aria-describedby="accountEditEmailNote" /></label>
          <small className="account-edit-note" id="accountEditEmailNote">電子郵件與登入方式綁定，目前無法在此修改。</small><p className="account-edit-error" id="accountEditError" role="alert" aria-live="polite" />
          <footer><button type="button" className="account-edit-cancel" id="accountEditCancel">取消</button><button type="submit" className="account-edit-save" id="accountEditSave">儲存變更</button></footer>
        </form>
      </dialog>
      <div id="toast" className="toast" />
    </div>
  );
}
