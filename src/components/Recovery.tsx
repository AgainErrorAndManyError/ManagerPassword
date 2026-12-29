import { useState } from "react";
import { KeyRound } from "lucide-react";
import { ConfirmButton, TextField } from "./ui";

/** Короче этого пароль подбирается перебором — предупреждаем, но не запрещаем */
const WEAK_LENGTH = 10;

/** Поле пароля восстановления с кнопкой: при запуске и при импорте чужого vault.dat */
export function RecoveryPrompt({ action, onSubmit, onCancel }: {
  action: string;
  onSubmit: (password: string) => Promise<void>;
  onCancel?: () => void;
}) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    if (!password || busy) return;
    setBusy(true);
    setError("");
    try {
      await onSubmit(password);
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="recovery-form">
      <TextField label="Пароль восстановления" type="password" value={password} onChange={setPassword} autoFocus onEnter={() => void submit()} />
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="catalog-add-actions">
        {onCancel && (
          <button className="btn btn-ghost btn-sm" onClick={onCancel}>
            Отмена
          </button>
        )}
        <button className="btn btn-primary btn-sm" disabled={!password || busy} onClick={() => void submit()}>
          {busy ? "Проверяем…" : action}
        </button>
      </div>
    </div>
  );
}

/** Настройки: задать, сменить или убрать пароль восстановления */
export function RecoverySettings({ enabled, onSet, onClear }: {
  enabled: boolean;
  onSet: (password: string) => Promise<void>;
  onClear: () => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState("");
  const [repeat, setRepeat] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const close = () => {
    setOpen(false);
    setPassword("");
    setRepeat("");
    setError("");
  };
  const run = async (fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await fn();
      close();
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  };
  const submit = () => {
    if (!password) return;
    if (password !== repeat) {
      setError("Пароли не совпадают.");
      return;
    }
    void run(() => onSet(password));
  };

  return (
    <div className="set-row is-stack">
      <div className="set-row">
        <div className="set-row-text">
          <span className="set-row-title">
            Пароль восстановления
            <span className={`set-state${enabled ? " is-on" : ""}`}>{enabled ? "задан" : "не задан"}</span>
          </span>
          <span className="set-row-hint">
            {enabled
              ? "С ним vault.dat откроется в любой Windows. Здесь он не спрашивается."
              : "Без него данные не открыть после переустановки Windows или на другом компьютере."}
          </span>
        </div>
        {!open && (
          <div className="set-row-actions">
            <button className="btn btn-sm" onClick={() => setOpen(true)}>
              <KeyRound size={14} /> {enabled ? "Сменить" : "Задать пароль"}
            </button>
            {enabled && (
              <ConfirmButton className="btn btn-ghost btn-sm danger-hover" confirmText="Убрать пароль?" onConfirm={() => void run(onClear)}>
                Убрать
              </ConfirmButton>
            )}
          </div>
        )}
      </div>
      {open && (
        <div className="recovery-form">
          <TextField label="Новый пароль" type="password" value={password} onChange={setPassword} autoFocus onEnter={submit} />
          <TextField label="Повторите пароль" type="password" value={repeat} onChange={setRepeat} onEnter={submit} />
          {password.length > 0 && password.length < WEAK_LENGTH && (
            <p className="set-row-hint recovery-weak">
              Короткий пароль легко подобрать, если файл попадёт в чужие руки. Лучше несколько слов.
            </p>
          )}
        </div>
      )}
      {error && <p className="form-error" role="alert">{error}</p>}
      {open && (
        <div className="catalog-add-actions">
          <button className="btn btn-ghost btn-sm" onClick={close}>
            Отмена
          </button>
          <button className="btn btn-primary btn-sm" disabled={!password || !repeat || busy} onClick={submit}>
            {busy ? "Сохраняем…" : "Сохранить пароль"}
          </button>
        </div>
      )}
    </div>
  );
}
