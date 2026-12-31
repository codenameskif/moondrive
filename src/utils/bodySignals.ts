import { t } from './i18n';
import type { DetectedProblem } from './driverBriefing';

export const bodyLabels = () => ({
  doorFL:t('Передняя левая дверь открыта'), doorFR:t('Передняя правая дверь открыта'),
  doorRL:t('Задняя левая дверь открыта'), doorRR:t('Задняя правая дверь открыта'),
  hood:t('Капот открыт'), trunk:t('Багажник открыт'), locked:t('Центральный замок закрыт'),
  driverBelt:t('Ремень водителя не пристёгнут'), passengerBelt:t('Ремень пассажира не пристёгнут'),
  parkBrake:t('Стояночный тормоз включён'), lowBeam:t('Ближний свет'), highBeam:t('Дальний свет'),
  left:t('Левый поворотник'), right:t('Правый поворотник'), hazard:t('Аварийная сигнализация'),
  reverse:t('Задняя передача'), washerLow:t('Мало омывающей жидкости'),
});
export type Signal = keyof ReturnType<typeof bodyLabels>;
export const signals = ['doorFL','doorFR','doorRL','doorRR','hood','trunk','locked','driverBelt',
  'passengerBelt','parkBrake','lowBeam','highBeam','left','right','hazard','reverse','washerLow'] as const satisfies readonly Signal[];
export type Rule = { source:'can'; id:string; byte:number; bit:number; invert:boolean } |
  {source:'pid';id:string;invert:boolean};
export type BodyConfig={enabled:boolean;rules:Partial<Record<Signal,Rule>>};
export type BodyValues=Partial<Record<Signal,boolean>>;
export const validId=(id:string)=>/^(?:[0-7][0-9A-F]{2}|[01][0-9A-F]{7})$/.test(id);
export function sanitizeBody(input:unknown): BodyConfig {
  const c=input as BodyConfig | undefined;
  const out:BodyConfig={enabled:c?.enabled===true,rules:{}};
  for (const k of signals) {
    const r=c?.rules?.[k];
    if(!r||typeof r.id!=='string')continue;
    const invert=r.invert===true;
    if(r.source==='can' && validId(r.id) && [r.byte,r.bit].every(v=>Number.isInteger(v)&&v>=0&&v<8))
      out.rules[k]={source:'can',id:r.id,byte:r.byte,bit:r.bit,invert};
    if(r.source==='pid' && /^[a-zA-Z0-9_.:-]{1,48}$/.test(r.id))
      out.rules[k]={source:'pid',id:r.id,invert};
  }
  return out;
}

type Source='can'|'pid'|'mcu';
type Observation={at:number;value:boolean;source:Source};
const ttl={can:3000,pid:10000,mcu:15000};
export class BodyMonitor {
  private readings:Partial<Record<Signal,Observation>>={};
  constructor(private config:BodyConfig) {}
  forget(source:Source) {
    for(const k of signals)if(this.readings[k]?.source===source)delete this.readings[k];
  }
  observe(source:Source,at:number,data:Record<string,unknown>,now=Date.now()) {
    if(!this.config.enabled||!Number.isFinite(at)||at>now+500||now-at>=ttl[source])return;
    for(const k of signals){
      const rule=this.config.rules[k];
      if((rule?.source??'mcu')!==source || (this.readings[k]?.at??0)>at)continue;
      let raw:unknown;
      if(!rule){
        if(!Object.prototype.hasOwnProperty.call(data,k))continue;
        raw=data[k];
      } else if(rule.source==='pid'){
        if(!Object.prototype.hasOwnProperty.call(data,rule.id))continue;
        raw=data[rule.id];
      } else {
        if(rule.id!==data.id)continue;
        const hex=data.data;
        if(typeof hex==='string' && /^(?:[0-9A-F]{2}){1,8}$/i.test(hex) && hex.length>rule.byte*2)
          raw=(parseInt(hex.slice(rule.byte*2,rule.byte*2+2),16)>>rule.bit)&1;
      }
      if(raw!==true&&raw!==false&&raw!==0&&raw!==1){ delete this.readings[k];continue }
      this.readings[k]={source,at,value:Boolean(raw)!==Boolean(rule?.invert)};
    }
  }
  snapshot(now=Date.now()): BodyValues {
    const result:BodyValues={};
    for(const k of signals){
      const sample=this.readings[k];
      if(!sample)continue;
      if(now-sample.at>=ttl[sample.source]||now<sample.at-500)delete this.readings[k];
      else result[k]=sample.value;
    }
    return result;
  }
}
export function bodyWarnings(state:BodyValues,speed:number|null):DetectedProblem[] {
  const moving=speed!=null&&Number.isFinite(speed)&&speed>=5;
  const names=bodyLabels();
  const always:Signal[]=['doorFL','doorFR','doorRL','doorRR','hood','trunk','washerLow'];
  const inMotion:Signal[]=['driverBelt','passengerBelt','parkBrake'];
  return signals.filter(k=>state[k]===true && (always.includes(k)||moving&&inMotion.includes(k))).map(k=>({
    id:'body-'+k,category:t('Состояние кузова'),icon:'alert',title:names[k],
    detail:t('Сверьте показание со штатной индикацией автомобиля.'),
    level:moving&&k!=='washerLow'?'crit':'warn',
  }));
}
