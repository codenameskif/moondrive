import type {AutomationAction,GpsReading,LauncherSettings,MediaSource,ObdDiagnosticsState} from '../types/launcher';
import {getNativeBridge} from './nativeBridge';
import {loadParkingSpot,saveParkingSpot} from './parking';
import {loadMapShortcuts} from './mapRouting';
import {saveAutoBackupSnapshot} from './backup';
import {exportObdReport} from './obdDiagnostics';
import {exportDiagnosticReportFile} from './errorLog';
import {usableFix} from '../navigation/position';

const tools=new Map([['tasker','net.dinglisch.android.taskerm'],['macrodroid','com.arlosoft.macrodroid'],['automate','com.llamalab.automate']]);
export function performAutomation(action:AutomationAction,ctx:{
  gps:GpsReading;profile:LauncherSettings;obd:ObdDiagnosticsState;adapter:string|null;
  source:(s:MediaSource)=>void;openMap:()=>void;
}){
  const arg=action.parameter?.trim()??'',bridge=getNativeBridge();
  switch(action.type){
    case 'launch_pkg':
      if(/^[a-zA-Z]\w*(?:\.[a-zA-Z]\w*)+$/.test(arg)&&arg!=='com.moondrive.launcher')bridge?.launchApp?.(arg);
      break;
    case 'audio_source':
      if(['local','usb','bluetooth','fm'].includes(arg))ctx.source(arg as MediaSource);
      break;
    case 'park_save':case 'park_time':{
      const old=loadParkingSpot(),timer=action.type==='park_time',minutes=Number(arg||30);
      if(timer&&(!Number.isInteger(minutes)||minutes<5||minutes>1440))return;
      const ok=usableFix(ctx.gps);
      if(!timer&&!ok)return;
      const recent=old&&Math.abs(Date.now()-old.parkedAt)<10000?old:null;
      saveParkingSpot({parkedAt:Date.now(),automatic:true,lat:ok?ctx.gps.latitude:recent?.lat??null,
        lng:ok?ctx.gps.longitude:recent?.lng??null,streetLabel:recent?.streetLabel??null,note:recent?.note??'',
        paidMinutes:timer?minutes:recent?.paidMinutes??null});
      break;
    }
    case 'route_home':{
      const home=loadMapShortcuts().find(x=>x.kind==='home');
      if(home?.lat==null||home.lng==null)return;
      window.dispatchEvent(new CustomEvent('moondrive:home-route',{detail:{lat:home.lat,lng:home.lng,name:home.label}}));
      ctx.openMap();break;
    }
    case 'backup_now':saveAutoBackupSnapshot(ctx.profile);break;
    case 'obd_report':if(!ctx.obd.demo)exportDiagnosticReportFile(exportObdReport(ctx.adapter,ctx.obd,ctx.profile.mapWeatherSettings.tempUnit),'moondrive-obd-'+Date.now()+'.txt');break;
    case 'external_out':{
      const parts=arg.split(':'),pkg=tools.get(parts[0]);
      if(pkg&&parts.length===2&&/^[a-zA-Z0-9_-]{1,48}$/.test(parts[1]))bridge?.sendAutomationEvent?.(pkg,parts[1]);
    }
  }
}
