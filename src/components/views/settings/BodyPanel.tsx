import { SettingsChoice } from '../../SettingsChoice';
import {useContext,useState} from 'react';
import {bodyLabels,signals,sanitizeBody,validId,type Signal,type Rule} from '../../../utils/bodySignals';
import {BodyContext} from '../../../hooks/useBody';
import {FeatureHelp} from '../../FeatureHelp';
import type {LauncherSettings} from '../../../types/launcher';
import {t} from '../../../utils/i18n';

const control="max-w-full min-w-0 p-2 min-h-[44px] rounded-xl bg-zinc-100 dark:bg-zinc-800";
type Props={settings:LauncherSettings;update:(fn:(p:LauncherSettings)=>LauncherSettings)=>void};
export function BodyPanel({settings,update}:Props){
  const values=useContext(BodyContext);
  const labels=bodyLabels();
  const yes=t('Да'), no=t('Нет');
  const [selected,select]=useState<Signal>('doorFL');
  const config=sanitizeBody(settings.bodyControl);
  return <div className="space-y-2 pt-4 border-t border-zinc-200 dark:border-zinc-700 text-sm" data-setting="body">
    <strong>{t('Состояние кузова')}<FeatureHelp topic="body"/></strong>
    <label className="flex items-center min-h-[44px] gap-3">
      <input type="checkbox" checked={config.enabled} onChange={e=>{
        const enabled=e.target.checked;
        update(p=>({...p,bodyControl:{...config,enabled}}));
      }}/>{t('Показывать состояние и предупреждения')}
    </label>
    {config.enabled && <>
      <div className="grid gap-2 grid-cols-1 lg:grid-cols-2">
        {signals.map(k=><button key={k} type="button" aria-pressed={k===selected}
          className={control+' flex gap-2 items-center justify-between text-left '+(selected===k?'text-[var(--accent-color)]':'')}
          onClick={()=>select(k)}>
          <span>{labels[k]}</span><span className="text-xs shrink-0">{config.rules[k]?.source.toUpperCase()??'MCU'} · {values[k]==null?'—':values[k]?yes:no}</span>
        </button>)}
      </div>
      <SignalEditor key={selected+JSON.stringify(config.rules[selected])} id={selected} settings={settings} update={update}/>
    </>}
  </div>;
}
function SignalEditor({id,settings,update}:Props&{id:Signal}){
  const cfg=sanitizeBody(settings.bodyControl);
  const rule=cfg.rules[id];
  const [source,choose]=useState(rule?.source??'mcu');
  const [can,setCan]=useState(rule?.source==='can'?rule.id:'');
  const [pid,setPid]=useState(rule?.source==='pid'?rule.id:'');
  const [byte,setByte]=useState(rule?.source==='can'?rule.byte:0);
  const [bit,setBit]=useState(rule?.source==='can'?rule.bit:0);
  const [invert,setInvert]=useState(rule?.invert??false);
  const available=settings.customPids.filter(p=>p.enabled);
  const valid=source==='mcu'||(source==='can'?validId(can):available.some(p=>p.id===pid));
  const save=()=>{
    if(!valid)return;
    const next:Rule|undefined=source==='can'?{source,id:can,byte,bit,invert}:source==='pid'?{source,id:pid,invert}:undefined;
    update(p=>{
      const current=sanitizeBody(p.bodyControl);
      if(next)current.rules[id]=next;
      else delete current.rules[id];
      return {...p,bodyControl:current};
    });
  };
  return <div className="space-y-2">
    <strong>{bodyLabels()[id]}</strong>
    <div className="flex gap-2 flex-wrap items-center">
      <SettingsChoice aria-label={t('Источник сигнала')} className={control} value={source} onValue={choice=>choose(choice)}>
        <option value="mcu">MCU</option><option value="can">CAN · SLCAN RX</option><option value="pid">OBD · PID</option>
      </SettingsChoice>
      {source==='can'&&<>
        <input aria-label="CAN ID" placeholder="CAN ID · HEX" className={control+' w-36'} value={can} maxLength={8} onChange={e=>setCan(e.target.value.trim().toUpperCase())}/>
        {[t('Байт'),t('Бит')].map((label,i)=><label key={i}>{label} <SettingsChoice className={control} value={i?bit:byte} onValue={choice=>(i?setBit:setByte)(Number(choice))}>
          {Array.from({length:8},(_,n)=><option key={n}>{n}</option>)}
        </SettingsChoice></label>)}
      </>}
      {source==='pid'&&<SettingsChoice aria-label="PID" className={control} value={pid} onValue={choice=>setPid(choice)}>
        <option value="">{t('Выберите активный PID')}</option>
        {available.map(p=><option key={p.id} value={p.id}>{p.name} · {p.cmd}</option>)}
      </SettingsChoice>}
      {source!=='mcu'&&<label className="flex gap-2 items-center min-h-[44px]"><input type="checkbox" checked={invert} onChange={e=>setInvert(e.target.checked)}/>{t('Активен при 0')}</label>}
      <button type="button" className={control+' disabled:opacity-40'} disabled={!valid} onClick={save}>{t('Сохранить')}</button>
    </div>
    <p className="text-xs opacity-75">{source==='mcu'?t('Только явно переданные сигналы магнитолы.'):source==='can'?t('Укажите 3 или 8 шестнадцатеричных цифр CAN ID. Адаптер должен работать в режиме приёма.') :
      t('Используются уже полученные данные PID. Дополнительные запросы в автомобиль не отправляются.')}</p>
  </div>
}
