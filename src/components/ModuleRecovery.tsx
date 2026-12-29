import { Component, type ReactNode, type ErrorInfo } from 'react';
import { recordAppError } from '../utils/errorLog';
import { t } from '../utils/i18n';
import { isHostForeground } from '../hooks/useHostForeground';

/** A single in-place remount after a render error; keep the rest of the launcher
 * mounted. Subsequent errors stay isolated until the user leaves/reopens the module. */
export class ModuleRecovery extends Component<{children:ReactNode;fallback?:ReactNode;name:string},{failed:boolean;attempt:number}> {
  state={failed:false,attempt:0};
  private timer:ReturnType<typeof setTimeout>|undefined;
  static getDerivedStateFromError(){return {failed:true};}
  componentDidCatch(error:Error,info:ErrorInfo){
    recordAppError({level:'error',source:'react',code:'MODULE_RENDER_FAILURE',message:error.message,location:this.props.name,componentStack:info.componentStack??undefined});
    if(this.state.attempt===0&&isHostForeground()){
      this.timer=setTimeout(()=>{this.timer=undefined;if(isHostForeground())this.setState({attempt:1,failed:false});},750);
    }
  }
  componentWillUnmount(){if(this.timer!==undefined)clearTimeout(this.timer);}
  render(){
    if(this.state.failed)return this.props.fallback??<div role="status" className="p-3 text-sm opacity-70">{t('Сбой модуля MoonDrive')}</div>;
    return this.props.children;
  }
}
