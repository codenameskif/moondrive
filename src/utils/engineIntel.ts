import type {CustomPidDef} from '../types/launcher';
type Values=Record<string,number|null>;
type Bin={mean:number;n:number};
type Usage={km:number;l:number};
const blank=()=>({factor:1,litres:0,diesel:false,gears:[] as Bin[],boost:{} as Record<string,Bin>,
  load:{} as Record<string,Bin>,city:{km:0,l:0},road:{km:0,l:0},idle:0,
  cycles:[] as number[][],tests:[] as string[]});
const mean=(bin:Bin,x:number)=>{bin.mean+=(x-bin.mean)/Math.min(++bin.n,100)};
function accumulate(u:Usage,km:number,l:number){
  const decay=Math.exp(-km/200);
  u.km=u.km*decay+km;u.l=u.l*decay+l;
}
const keys:Record<string,string>={'DPF REGEN':'regen','DPF SOOT':'soot','DPF DP':'dpfDelta','EGT':'egt','BOOST TARGET':'boostTarget'};
export function sensorKey(name:string){return Object.prototype.hasOwnProperty.call(keys,name.trim().toUpperCase())?keys[name.trim().toUpperCase()]:null}

// ISO 15765 Mode 06 records contain MID, TID, UASID and three big-endian words.
// Preserve raw bit patterns, including signed UASIDs. No generic pass/fail for OEM units.
export function monitorRows(raw:string,mid:string){
  const out:string[]=[];
  const id=parseInt(mid,16);
  if(!/^[A-F0-9]{2}$/.test(mid)||id%32===0)return out;
  const group=id>=1&&id<=16?'O₂':id>=33&&id<=36?'CAT':id>=57&&id<=61?'EVAP':id>=161&&id<=173?'MISFIRE':'MID';
  const lines=raw.toUpperCase().replace(/[ >\t]/g,'').split(/[\r\n]+/);
  for(let i=0;i<lines.length;i++){
    let s=lines[i];
    if(s.startsWith('0:')){
      s=s.slice(2);
      let frame=1;
      while(lines[i+1]?.startsWith(frame.toString(16).toUpperCase()+':')){
        s+=lines[++i].slice(2);frame++;
      }
    }
    if(!s.startsWith('46'+mid)||!/^46(?:[A-F0-9]{18})+$/.test(s))continue;
    for(let j=2;j<s.length;j+=18){
      const row=s.slice(j,j+18);
      if(row.slice(0,2)!==mid)continue;
      out.push([group,mid,'TID',row.slice(2,4),'UASID',row.slice(4,6),'RAW',row.slice(6,10),'MIN',row.slice(10,14),'MAX',row.slice(14)].join(' '));
    }
  }
  return out;
}
export class EngineIntel{
  private model=blank();
  private last:Record<string,[number,number]>={};
  private key:string;
  private tick=0;
  private saved=0;
  private ratio=0;
  private prevLoad=NaN;
  private stable=0;
  private trained=0;
  private streak=0;
  private start=0;
  private regenAt=0;
  private previous:number|null=null;
  private source='';
  private detectedDiesel=false;
  private peak:number|null=null;
  constructor(name:string){
    this.key='moondrive:connected:v1:'+name;
    try{
      const value=JSON.parse(localStorage.getItem(this.key)||'null');
      if(!value)return;
      const m=Object.assign(blank(),value);
      if(![m.factor,m.litres,m.idle,m.city.l,m.city.km,m.road.l,m.road.km].every(x=>Number.isFinite(x)&&x>=0)||
        m.factor<0.5||m.factor>2||m.litres>12||typeof m.diesel!=='boolean'||
        ![m.tests,m.cycles,m.gears].every(Array.isArray)||!m.tests.every((v:unknown)=>typeof v==='string')||
        !m.cycles.every((c:number[])=>Array.isArray(c)&&c.every(Number.isFinite))||
        ![m.load,m.boost].every(o=>o&&typeof o==='object')||
        ![...m.gears,...Object.values(m.load),...Object.values(m.boost)].every((b:any)=>Number.isFinite(b.mean)&&Number.isFinite(b.n)))return;
      this.model=m;
    }catch{/* invalid storage */}
  }
  save(){try{localStorage.setItem(this.key,JSON.stringify(this.model))}catch{/* quota */}}
  reset(){this.save();this.last={};this.tick=this.stable=this.ratio=this.start=this.regenAt=this.streak=0;this.previous=null;this.peak=null;this.source=''}
  record(raw:string,mid:string){
    const rows=monitorRows(raw,mid);
    if(rows.length){
      this.model.tests=[...this.model.tests,...rows.map(r=>new Date().toISOString()+' '+r)].slice(-64);
      this.save();
    }
    return rows;
  }
  command(input:string){
    const [cmd,a,b,...rest]=input.trim().toUpperCase().replace(/,/g,'.').split(/\s+/);
    const m=this.model;
    if(cmd==='MD'&&a==='STATUS')return this.report();
    if(cmd==='FILL'&&Number(a)>=2&&Number(a)<=500&&Number(b)>=2&&Number(b)<=500&&!rest.length){
      const correction=Number(a)/Number(b);
      if(correction<0.7||correction>1.3)return 'Δ > 30%';
      m.factor=Math.min(2,Math.max(.5,m.factor*(1+.35*(correction-1))));
    }else if(cmd==='ENGINE'&&Number(a)>=.3&&Number(a)<=12&&['DIESEL','PETROL'].includes(b)&&!rest.length){
      if(m.diesel!==(b==='DIESEL')){m.load={};m.factor=1}
      m.litres=Number(a);m.diesel=b==='DIESEL';
    }else return 'ENGINE 2.0 PETROL / ENGINE 2.0 DIESEL / FILL 45 42 / MD STATUS';
    this.save();return this.report();
  }
  report(){
    const m=this.model, usage=(u:Usage)=>u.km>=1?(100*u.l/u.km).toFixed(2):'—';
    return ['Connected Intelligence', [m.diesel||this.detectedDiesel?'Diesel':'Petrol',m.litres||'—','L',this.source,'×'+m.factor.toFixed(4)].join(' '),
      'City / Highway L/100km '+usage(m.city)+' / '+usage(m.road),'Idle L '+m.idle.toFixed(3),
      'Peak kPa '+(this.peak??'—'),'RPM/(km/h) '+m.gears.filter(b=>b.n>=10).map(b=>b.mean.toFixed(1)).join(' · '),
      ...m.cycles.map(([a,b])=>'DPF '+new Date(a).toLocaleString()+' → '+Math.round((b-a)/1000)+' s'),...m.tests].join('\n');
  }
  observe(raw:Values,now:number,price:number,custom:CustomPidDef[]=[],diesel=false){
    const m=this.model,out:Values={};
    for(const cp of custom){
      const k=sensorKey(cp.name),v=raw['custom:'+cp.id];
      if(k&&cp.enabled&&v!=null&&Number.isFinite(v))out[k]=v;
    }
    if(out.regen!=null&&out.regen!==1&&out.regen!==0)out.regen=null;
    if(out.soot!=null&&(out.soot<0||out.soot>100))out.soot=null;
    if(out.regen===1||out.regen===0){
      if(now-this.regenAt>90000){this.previous=null;this.start=0}
      if(out.regen===1&&this.previous===0)this.start=now;
      if(out.regen===0&&this.start){
        m.cycles=[...m.cycles,[this.start,now]].slice(-30);this.start=0;this.save();
      }
      this.regenAt=now;this.previous=out.regen;
    }
    for(const [k,x] of Object.entries({...raw,...out})){
      if(x!=null&&Number.isFinite(x))this.last[k]=[x,now];else delete this.last[k];
    }
    const read=(k:string,age=20000)=>{
      const sample=this.last[k];
      return sample&&now>=sample[1]&&now-sample[1]<=age?sample[0]:NaN;
    };
    const rpm=read('rpm',3000),spd=read('spd',3000),map=read('map'),load=read('load'),baro=read('baro',90000),iat=read('iat');
    if(raw.map!=null||raw.baro!=null||raw.spd!=null){
      const boost=map-baro;
      out.boost=map>0&&map<=255&&baro>=50&&baro<=115?boost:null;
      if(out.boost!=null&&rpm>500&&boost>=0)this.peak=out.boostPeak=Math.max(this.peak??0,boost);
      if(raw.map!=null&&out.boost!=null&&load>=65&&load<=100&&rpm>=1500&&rpm<6000){
        const bin=m.boost[Math.floor(rpm/500)+'/'+Math.floor(load/10)]??={mean:0,n:0};
        const target=read('boostTarget');
        const reference=Number.isFinite(target)?target:bin.n>=30?bin.mean:NaN;
        this.streak=reference>25&&boost<reference*.65?this.streak+1:0;
        if(!this.streak)mean(bin,boost);
        out.underboost=this.streak>=3?1:null;
      }else if(load<65||!Number.isFinite(map+load)){this.streak=0;out.underboost=null}
    }
    for(const key of ['regen','soot','egt','dpfDelta']){
      if(this.last[key]&&!Number.isFinite(read(key,60000)))out[key]=null;
    }
    if(raw.spd==null)return out;
    const dt=this.tick ? now-this.tick : 0;
    this.tick=now;
    const ratio=rpm/spd;
    out.gear=null;
    const loadStable=!Number.isFinite(load+this.prevLoad)||Math.abs(this.prevLoad-load)<18;
    this.prevLoad=load;
    if(loadStable&&spd>=10&&spd<=250&&rpm>=800&&rpm<=8000&&ratio>6&&ratio<300&&dt>0&&dt<3500&&Math.abs(ratio/this.ratio-1)<.035){
      this.stable+=dt;
      if(this.stable>=2500){
        let bin=m.gears.find(b=>Math.abs(ratio/b.mean-1)<.07);
        if(!bin&&m.gears.length<16){bin={mean:ratio,n:0};m.gears.push(bin)}
        if(bin&&now-this.trained>=1000){mean(bin,ratio);this.trained=now}
        const learned=m.gears.filter(b=>b.n>=10).sort((a,b)=>b.mean-a.mean);
        if(bin&&learned.length>=3&&learned.length<=10&&learned.includes(bin)&&learned.every((b,i)=>i===0||learned[i-1].mean/b.mean>1.10))out.gear=learned.indexOf(bin)+1;
      }
    }else this.stable=0;
    this.ratio=ratio;
    const direct=read('fuelRate'),maf=read('maf');
    let rate=NaN;
    this.detectedDiesel=diesel;
    const petrol=!diesel&&!m.diesel;
    const band=(petrol?'p':'d')+Math.floor(load/10)+'/'+Math.floor(rpm/500);
    this.source='';
    if(direct>=0&&direct<=300){rate=direct;this.source='PID 5E'}
    else if(petrol&&maf>0&&maf<1000){rate=maf*3600/(14.7*745);this.source='≈ MAF'}
    else if(petrol&&map>0&&map<=255&&iat>=-40&&iat<=150&&m.litres>0&&rpm>0){
      rate=map*m.litres*rpm*.85*30/(.287*(iat+273.15)*14.7*745);this.source='≈ MAP';
    }
    if(load>=0&&load<=100&&rpm>=500&&rpm<=9000){
      const bin=m.load[band]??={mean:0,n:0};
      if(Number.isFinite(rate)&&this.source!=='≈ MAP'&&rate>0&&dt>=100)mean(bin,rate);
      if(!Number.isFinite(rate)&&bin.n>=30){rate=bin.mean;this.source='≈ LOAD'}
    }
    rate*=m.factor;
    if(rpm===0&&this.source!=='PID 5E')rate=0;
    if(!petrol)out.cons=null;
    out.estimatedRate=rate>=0&&rate<=300?rate:null;
    out.costKm=out.estimatedRate!=null&&spd>=5?rate*price/spd:null;
    if(out.estimatedRate!=null&&dt>0&&dt<=10000&&spd>=0&&spd<=300){
      const litres=rate*dt/3600000;
      if(spd<1)m.idle+=litres;
      accumulate(spd<75?m.city:m.road,spd*dt/3600000,litres);
    }
    const km=m.city.km+m.road.km;
    if(km>=5){
      out.recentCons=100*(m.city.l+m.road.l)/km;
      out.costKm=price*out.recentCons/100;
    }
    out.idleL=m.idle;
    if(now-this.saved>30000){this.saved=now;this.save()}
    return out;
  }
}
