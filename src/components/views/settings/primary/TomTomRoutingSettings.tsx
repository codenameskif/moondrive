import { FeatureHelp } from '../../../FeatureHelp';
import { useEffect, useRef, useState } from 'react';
import { KeyRound } from 'lucide-react';
import { t } from '../../../../utils/i18n';
import { getNativeBridge } from '../../../../utils/nativeBridge';
import { normalizeTomTomKey, readTomTomKey, saveTomTomKey, TOMTOM_KEY_GUIDE, TOMTOM_PROVIDER_ID } from '../../../../utils/tomTomKey';
import { testTomTomConnection, type TomTomStatus } from '../../../../utils/tomTomRouting';
import { noteRouteProviderResult } from '../../../../utils/navigationProviders';

export function TomTomRoutingSettings() {
  const [saved,setSaved]=useState(()=>Boolean(readTomTomKey()));
  const [draft,setDraft]=useState('');
  const [checking,setChecking]=useState(false);
  const [status,setStatus]=useState('');
  const pending=useRef<AbortController|null>(null);
  useEffect(()=>()=>pending.current?.abort(),[]);
  const cancelCheck=()=>{
    pending.current?.abort(); pending.current=null; setChecking(false);
  };
  const save=()=>{
    cancelCheck();
    if(!normalizeTomTomKey(draft)){
      setStatus(t('Проверьте формат API-ключа TomTom.'));
      return;
    }
    if(!saveTomTomKey(draft)){
      setStatus(t('Не удалось сохранить API-ключ. OSRM остаётся доступным.'));
      return;
    }
    setDraft('');setSaved(true);
    setStatus(t('Ключ сохранён. TomTom будет использоваться при построении новых маршрутов.'));
  };
  const remove=()=>{
    cancelCheck();
    if(!saveTomTomKey('')){setStatus(t('Не удалось удалить API-ключ.'));return;}
    setDraft('');setSaved(false);
    setStatus(t('Ключ удалён. Новые маршруты строятся через OSRM.'));
  };
  const check=async()=>{
    const key=draft.trim()?normalizeTomTomKey(draft):readTomTomKey();
    if(!key){setStatus(t('Проверьте формат API-ключа TomTom.'));return;}
    cancelCheck();
    const controller=new AbortController();pending.current=controller;
    setChecking(true);setStatus('');
    const result=await testTomTomConnection(key,controller.signal);
    if(controller.signal.aborted||pending.current!==controller)return;
    pending.current=null;setChecking(false);
    const messages:Record<TomTomStatus,string>={
      ok:t('TomTom подключён. Тестовый маршрут получен.'),
      'invalid-key':t('Ключ недействителен или не имеет доступа к Routing API.'),
      limit:t('Лимит запросов TomTom исчерпан.'),
      unavailable:t('Не удалось связаться с TomTom. Проверьте интернет.'),
      'no-route':t('TomTom не вернул подходящий тестовый маршрут.'),
      aborted:'',
    };
    if(result.status==='ok'&&key===readTomTomKey())noteRouteProviderResult(TOMTOM_PROVIDER_ID,true);
    setStatus(messages[result.status]);
  };
  const [beforeSite, afterSite] = t('Откройте my.tomtom.com и создайте аккаунт.').split('my.tomtom.com');
  return (
    <section className="p-4 rounded-xl bg-zinc-50 dark:bg-[#333742] space-y-3.5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-sm font-medium flex items-center gap-1.5 text-zinc-900 dark:text-zinc-100">
            <KeyRound className="w-4 h-4 text-[var(--accent-color)] shrink-0" />
            {t('Маршрутизация TomTom')}<FeatureHelp topic="tom" />
          </h3>
          <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
            {t('Необязательно. Маршруты с учётом пробок; при ошибке — OSRM или локальный граф.')}
          </p>
        </div>
        <span className="text-xs text-zinc-600 dark:text-zinc-300">
          {saved?t('Ключ сохранён'):t('OSRM по умолчанию')}
        </span>
      </div>
      <form onSubmit={e=>{e.preventDefault();save();}} className="space-y-2">
        <label htmlFor="tomtom-api-key" className="text-xs font-medium text-zinc-600 dark:text-zinc-400">{t('API-ключ TomTom')}</label>
        <input
          id="tomtom-api-key"
          type="password"
          value={draft}
          maxLength={256}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
          onChange={e=>{cancelCheck();setDraft(e.target.value);setStatus('');}}
          placeholder={saved?t('Введите новый ключ для замены'):t('Вставьте API-ключ')}
          className="block w-full min-w-0 min-h-[44px] px-3.5 rounded-xl bg-white dark:bg-[#22252D] text-sm focus:outline-none"
        />
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" disabled={checking||(!saved&&!draft.trim())} onClick={()=>void check()} className="min-h-[44px] px-3.5 rounded-xl bg-white dark:bg-zinc-700 text-xs font-medium car-transition cursor-pointer disabled:opacity-50">
            {checking?t('Проверка...'):t('Проверить подключение')}
          </button>
          <button type="submit" disabled={!draft.trim()} className="min-h-[44px] px-4 rounded-xl bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 text-xs font-semibold car-transition cursor-pointer disabled:opacity-50">
            {t('Сохранить')}
          </button>
          {saved&&<button type="button" onClick={remove} className="min-h-[44px] px-3.5 rounded-xl bg-white dark:bg-zinc-700 text-xs font-medium text-rose-600 dark:text-rose-400 car-transition cursor-pointer">
            {t('Удалить ключ')}
          </button>}
        </div>
      </form>
      {status&&<p role="status" className="break-words text-xs text-zinc-600 dark:text-zinc-300">{status}</p>}
      <div className="text-xs text-zinc-500 dark:text-zinc-400 space-y-1.5">
        <div className="font-medium text-zinc-700 dark:text-zinc-200">{t('Как получить API-ключ')}</div>
        <ol className="list-decimal pl-4 space-y-1">
          <li>
            {beforeSite}<a
              href={TOMTOM_KEY_GUIDE}
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold underline underline-offset-2 text-[var(--accent-color)]"
              onClick={event=>{
                const bridge=getNativeBridge();
                if(bridge?.openTomTomKeyGuide?.())event.preventDefault();
              }}
            >my.tomtom.com</a>{afterSite}
          </li>
          <li>{t('В разделе Keys → API & SDK Keys создайте ключ с доступом к Routing API.')}</li>
          <li>{t('Скопируйте ключ в поле выше, проверьте подключение и сохраните ключ.')}</li>
        </ol>
        <p>{t('Проверка расходует один запрос квоты. При использовании TomTom координаты маршрута передаются этому сервису по HTTPS. Проверьте тариф и разрешение на использование маршрутов с картой OSM в условиях вашего аккаунта.')}</p>
        <p>{t('Ключ хранится отдельно от резервных копий и диагностических отчётов.')}</p>
      </div>
    </section>
  );
}
